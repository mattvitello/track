import type { PrismaClient } from "@prisma/client";
import { z } from "zod";
import { accountName, SyncPaused } from "./history";

const chartAlbum = z.object({ artist: z.string(), name: z.string(), playcount: z.string().regex(/^\d+$/), url: z.string().url() });
const chartSchema = z.array(chartAlbum);
export type ChartAlbum = z.infer<typeof chartAlbum>;
export type ChartReader = (year: number) => Promise<ChartAlbum[]>;
const FIRST_CHART_YEAR = 2022;

export async function getStoredAlbumChart(db: PrismaClient, limit: number, year = 0) {
  const account = accountName();
  const state = await db.music_sync_state.findUnique({ where: { account }, select: { import_completed_at: true } });
  if (!state?.import_completed_at) return null;
  const snapshot = await db.music_chart.findUnique({ where: { account_year: { account, year } }, select: { albums: true } });
  if (!snapshot) return year > new Date().getUTCFullYear() ? [] : null;
  return chartSchema.parse(snapshot.albums).slice(0, limit);
}

export function createChartReader(deadline = Infinity): ChartReader {
  const key = process.env.LASTFM_API_KEY;
  const user = accountName();
  if (!key) throw new Error("LASTFM_API_KEY is required.");
  let previousRequest = 0;
  return async year => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (Date.now() + 8500 > deadline) throw new SyncPaused("Chart refresh will continue next time.");
      await new Promise(resolve => setTimeout(resolve, Math.max(0, previousRequest + 300 - Date.now())));
      const params: Record<string, string> = { api_key: key, user, format: "json" };
      if (year === 0) Object.assign(params, { method: "user.gettopalbums", limit: "100" });
      else Object.assign(params, {
        method: "user.getweeklyalbumchart",
        from: String(Date.UTC(year, 0, 1) / 1000), to: String(Date.UTC(year + 1, 0, 1) / 1000),
      });
      const url = new URL("https://ws.audioscrobbler.com/2.0/");
      url.search = new URLSearchParams(params).toString();
      previousRequest = Date.now();
      try {
        const response = await fetch(url, { signal: AbortSignal.timeout(8000) });
        const data: unknown = await response.json().catch(() => null);
        if (response.ok) return parseChartResponse(data, year);
      } catch (error) {
        if (error instanceof SyncPaused) throw error;
      }
      if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
    }
    throw new Error("Last.fm chart refresh failed; the saved charts were retained.");
  };
}

export function parseChartResponse(data: unknown, year: number): ChartAlbum[] {
  const album = z.object({ name: z.string(), playcount: z.string().regex(/^\d+$/), url: z.string().url() });
  if (year === 0) {
    const parsed = z.object({ topalbums: z.object({ album: z.array(album.extend({ artist: z.object({ name: z.string() }) })) }) }).safeParse(data);
    if (!parsed.success) throw new Error("Last.fm returned an invalid album chart.");
    return parsed.data.topalbums.album.slice(0, 100).map(entry => ({ ...entry, artist: entry.artist.name }));
  }
  const parsed = z.object({ weeklyalbumchart: z.object({ album: z.array(album.extend({ artist: z.object({ "#text": z.string() }) })) }) }).safeParse(data);
  if (!parsed.success) throw new Error("Last.fm returned an invalid yearly album chart.");
  return parsed.data.weeklyalbumchart.album.slice(0, 100).map(entry => ({ ...entry, artist: entry.artist["#text"] }));
}

export async function refreshStoredCharts(db: PrismaClient, read: ChartReader) {
  const account = accountName();
  const currentYear = new Date().getUTCFullYear();
  // Reconcile older chart totals after Last.fm edits, too. Persist the entire
  // small set atomically so failures retain the previous chart snapshot.
  const snapshots: Array<{ account: string; year: number; albums: ChartAlbum[] }> = [];
  for (const year of [0, ...Array.from({ length: currentYear - FIRST_CHART_YEAR + 1 }, (_, i) => FIRST_CHART_YEAR + i)]) {
    snapshots.push({ account, year, albums: chartSchema.parse(await read(year)) });
  }
  await db.$transaction(snapshots.map(snapshot => db.music_chart.upsert({
    where: { account_year: { account, year: snapshot.year } }, create: snapshot, update: { albums: snapshot.albums },
  })));
}
