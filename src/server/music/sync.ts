import { randomUUID } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { createChartReader, refreshStoredCharts, type ChartReader } from "./charts";
import {
  accountName, asDate, completedTimestamp, createHistoryReader, historyRows,
  previousMonthStart, readHistoryWindow, seconds, SyncPaused, type HistoryReader,
} from "./history";

const DAY = 86400;
const LEASE_MS = 10 * 60 * 1000;
export class SyncBusy extends Error {}

type SyncOptions = {
  mode: "import" | "daily";
  restart?: boolean;
  deadline?: number;
  now?: Date;
  read?: HistoryReader;
  readCharts?: ChartReader;
  onProgress?: (progress: { from: string; to: string; plays: number }) => void;
};

export async function syncMusicHistory(db: PrismaClient, options: SyncOptions) {
  const account = accountName();
  const token = randomUUID();
  const deadline = options.deadline ?? Infinity;
  const read = options.read ?? createHistoryReader(deadline);
  // Let a just-submitted scrobble settle before freezing the end of a window.
  const through = seconds(options.now ?? new Date()) - 120;
  await db.music_sync_state.upsert({ where: { account }, create: { account }, update: {} });
  const lease = await db.music_sync_state.updateMany({
    where: { account, OR: [{ lease_expires_at: null }, { lease_expires_at: { lt: new Date() } }] },
    data: { lease_token: token, lease_expires_at: new Date(Date.now() + LEASE_MS) },
  });
  if (!lease.count) throw new SyncBusy("Another music sync is already running.");

  let windows = 0;
  let saved = 0;
  const commit = async (from: number, to: number, checkpoint: Prisma.music_sync_stateUpdateManyMutationInput) => {
    const renewed = await db.music_sync_state.updateMany({
      where: { account, lease_token: token },
      data: { lease_expires_at: new Date(Date.now() + LEASE_MS) },
    });
    if (!renewed.count) throw new Error("Music sync lease was lost.");
    const tracks = await readHistoryWindow(read, from, to);
    const rows = historyRows(account, tracks, from, to);
    await db.$transaction(async tx => {
      // Lock this state row before replacing data; expired workers cannot commit
      // over a newer worker. The rows and checkpoint commit together.
      const locked = await tx.music_sync_state.updateMany({
        where: { account, lease_token: token, lease_expires_at: { gt: new Date() } },
        data: { lease_expires_at: new Date(Date.now() + LEASE_MS) },
      });
      if (!locked.count) throw new Error("Music sync lease expired before saving.");
      await tx.music_play.deleteMany({ where: { account, played_at: { gte: asDate(from), lt: asDate(to) } } });
      for (let offset = 0; offset < rows.length; offset += 500) {
        await tx.music_play.createMany({ data: rows.slice(offset, offset + 500) });
      }
      await tx.music_sync_state.update({ where: { account }, data: { ...checkpoint, last_error: null } });
    }, { timeout: 20000 });
    windows++;
    saved += rows.length;
    options.onProgress?.({ from: asDate(from).toISOString(), to: asDate(to).toISOString(), plays: rows.length });
  };

  try {
    let state = await db.music_sync_state.findUniqueOrThrow({ where: { account } });
    if (options.mode === "daily" && !state.import_completed_at) {
      return { status: "needs_import", windows, saved };
    }
    if (options.mode === "import" && (!state.import_through || options.restart)) {
      const first = await read(0, through, 1);
      const last = first.pages > 1 ? await read(0, through, first.pages) : first;
      const timestamps = last.tracks.map(completedTimestamp).filter((t): t is number => t !== null);
      if (first.total && !timestamps.length) throw new Error("Could not find the oldest completed play.");
      // Include existing older rows when reconciling deletions from Last.fm.
      const existing = await db.music_play.aggregate({ where: { account }, _min: { played_at: true } });
      const oldest = Math.min(...timestamps, existing._min.played_at ? seconds(existing._min.played_at) : through, through);
      const from = previousMonthStart(oldest + 1);
      state = await db.music_sync_state.update({
        where: { account },
        data: {
          import_from: asDate(from), import_through: asDate(through), import_cursor: asDate(through),
          import_completed_at: null, synced_through: null, last_error: null,
        },
      });
    }

    if (!state.import_completed_at) {
      if (!state.import_cursor || !state.import_from || !state.import_through) throw new Error("Import checkpoints are missing.");
      let cursor = seconds(state.import_cursor);
      const start = seconds(state.import_from);
      while (cursor > start) {
        if (Date.now() + 9000 > deadline) return { status: "pending", windows, saved };
        const from = Math.max(start, previousMonthStart(cursor));
        await commit(from, cursor, { import_cursor: asDate(from) });
        cursor = from;
      }
      const importTo = seconds(state.import_through);
      const verification = await read(0, importTo, 1);
      const boundary = verification.tracks.filter(track => {
        const timestamp = completedTimestamp(track);
        return timestamp !== null && timestamp >= importTo;
      }).length;
      const count = await db.music_play.count({ where: { account, played_at: { lt: state.import_through } } });
      if (count !== verification.total - boundary) {
        throw new Error("Imported play count differs from Last.fm. Run music:import -- --restart to reconcile history before switching charts.");
      }
      state = await db.music_sync_state.update({
        where: { account }, data: { import_completed_at: new Date(), synced_through: state.import_through, last_error: null },
      });
    }

    // Reconcile the recent week, including edits and deletions. After downtime,
    // catch up in bounded windows instead of skipping to the current date.
    let cursor = Math.max(0, seconds(state.synced_through ?? state.import_through!) - 7 * DAY);
    while (cursor < through) {
      if (Date.now() + 9000 > deadline) return { status: "pending", windows, saved };
      const to = Math.min(through, cursor + 8 * DAY);
      await commit(cursor, to, { synced_through: asDate(to) });
      cursor = to;
    }
    await refreshStoredCharts(db, options.readCharts ?? createChartReader(deadline));
    return { status: "complete", windows, saved };
  } catch (error) {
    if (error instanceof SyncPaused) return { status: "pending", windows, saved };
    // Never persist an upstream URL or a database connection string.
    const message = error instanceof Error && (error.message.startsWith("Last.fm") || error.message.startsWith("Imported play count"))
      ? error.message : "Music sync failed; the last complete windows and charts were retained.";
    await db.music_sync_state.updateMany({ where: { account, lease_token: token }, data: { last_error: message } });
    throw new Error(message);
  } finally {
    await db.music_sync_state.updateMany({
      where: { account, lease_token: token }, data: { lease_token: null, lease_expires_at: null },
    });
  }
}
