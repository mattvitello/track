import { createHash } from "node:crypto";
import { z } from "zod";

const text = z.string();
const trackSchema = z.object({
  name: text,
  artist: z.object({ "#text": text, mbid: text.optional() }),
  album: z.object({ "#text": text, mbid: text.optional() }),
  mbid: text.optional(),
  date: z.object({ uts: text }).optional(),
  "@attr": z.object({ nowplaying: z.union([text, z.boolean()]).optional() }).optional(),
});
const responseSchema = z.object({
  recenttracks: z.object({
    track: z.union([z.array(trackSchema), trackSchema]),
    "@attr": z.object({ total: text, totalPages: text, page: text }),
  }),
});

export type HistoryTrack = z.infer<typeof trackSchema>;
export type HistoryPage = { tracks: HistoryTrack[]; total: number; pages: number };
export type HistoryReader = (from: number, to: number, page: number) => Promise<HistoryPage>;
const optionalMbid = (value: string | undefined) => value === "" ? null : value ?? null;
export const seconds = (date: Date) => Math.floor(date.getTime() / 1000);
export const asDate = (timestamp: number) => new Date(timestamp * 1000);
export const accountName = () => {
  const account = process.env.LASTFM_USER?.trim().toLowerCase();
  if (!account) throw new Error("LASTFM_USER is required.");
  return account;
};

export function parseHistoryPage(data: unknown, expectedPage: number): HistoryPage {
  const parsed = responseSchema.safeParse(data);
  if (!parsed.success) throw new Error("Last.fm returned an invalid history response.");
  const { track, "@attr": attr } = parsed.data.recenttracks;
  const total = Number(attr.total);
  const pages = Number(attr.totalPages);
  if (![total, pages].every(n => Number.isSafeInteger(n) && n >= 0) || Number(attr.page) !== expectedPage) {
    throw new Error("Last.fm returned invalid pagination.");
  }
  return { tracks: Array.isArray(track) ? track : [track], total, pages };
}

export class SyncPaused extends Error {}

// Errors deliberately omit upstream request objects/URLs, which contain the API key.
export function createHistoryReader(deadline = Infinity): HistoryReader {
  const key = process.env.LASTFM_API_KEY;
  const user = accountName();
  if (!key) throw new Error("LASTFM_API_KEY is required.");
  let previousRequest = 0;
  return async (from, to, page) => {
    for (let attempt = 0; attempt < 3; attempt++) {
      if (Date.now() + 8500 > deadline) throw new SyncPaused("Sync will continue on the next run.");
      await new Promise(resolve => setTimeout(resolve, Math.max(0, previousRequest + 300 - Date.now())));
      const url = new URL("https://ws.audioscrobbler.com/2.0/");
      url.search = new URLSearchParams({
        method: "user.getRecentTracks", user, api_key: key, format: "json",
        limit: "200", page: String(page), from: String(Math.max(0, from - 1)), to: String(to),
      }).toString();
      previousRequest = Date.now();
      let response: Response;
      try {
        response = await fetch(url, { signal: AbortSignal.timeout(8000) });
      } catch {
        if (attempt === 2) throw new Error("Last.fm history request timed out or could not connect.");
        continue;
      }
      const data: unknown = await response.json().catch(() => null);
      const error = data && typeof data === "object" && "error" in data ? Number(data.error) : undefined;
      if (error === 33) throw new Error("Last.fm history requires Pro on the API key owner's account.");
      if (response.status === 429 || response.status >= 500 || [8, 11, 16, 29].includes(error ?? 0)) {
        if (attempt === 2) throw new Error("Last.fm is temporarily unavailable or rate limiting history reads.");
        await new Promise(resolve => setTimeout(resolve, 1000 * 2 ** attempt));
        continue;
      }
      if (!response.ok || error) throw new Error(`Last.fm history request failed (HTTP ${response.status}, code ${error ?? "unknown"}).`);
      return parseHistoryPage(data, page);
    }
    throw new Error("Last.fm history request failed.");
  };
}

export function completedTimestamp(track: HistoryTrack): number | null {
  if (track["@attr"]?.nowplaying === "true" || track["@attr"]?.nowplaying === true) return null;
  const timestamp = Number(track.date?.uts);
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0 || !track.name || !track.artist["#text"]) {
    throw new Error("Last.fm returned an incomplete completed play; the sync window was not saved.");
  }
  return timestamp;
}

export function historyRows(account: string, tracks: HistoryTrack[], from: number, to: number) {
  const occurrences = new Map<string, number>();
  return tracks.flatMap(track => {
    const timestamp = completedTimestamp(track);
    if (timestamp === null || timestamp < from || timestamp >= to) return [];
    const identity = JSON.stringify([account, timestamp, track.artist["#text"], track.name, track.album["#text"]]);
    const occurrence = occurrences.get(identity) ?? 0;
    occurrences.set(identity, occurrence + 1);
    return [{
      id: createHash("sha256").update(`${identity}:${occurrence}`).digest("hex"),
      account, played_at: asDate(timestamp), artist: track.artist["#text"],
      track: track.name, album: track.album["#text"],
      artist_mbid: optionalMbid(track.artist.mbid), track_mbid: optionalMbid(track.mbid), album_mbid: optionalMbid(track.album.mbid),
    }];
  });
}

// Fetch the entire fixed window before touching saved data. A failure on page N
// must never turn an incomplete response into deletions or an advanced checkpoint.
export async function readHistoryWindow(read: HistoryReader, from: number, to: number) {
  const first = await read(from, to, 1);
  const tracks = [...first.tracks];
  for (let page = 2; page <= first.pages; page++) {
    const next = await read(from, to, page);
    if (next.total !== first.total || next.pages !== first.pages) {
      throw new Error("Last.fm history changed during pagination; retry this window.");
    }
    tracks.push(...next.tracks);
  }
  const completed = tracks.filter(track => completedTimestamp(track) !== null);
  if (completed.length !== first.total) throw new Error("Last.fm returned an incomplete history window; retry this window.");
  return completed;
}

export function previousMonthStart(to: number) {
  const date = asDate(to - 1);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1) / 1000;
}

