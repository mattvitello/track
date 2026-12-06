import type { PrismaClient } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { accountName } from "./history";

type Kind = "recording" | "album";
type Candidate = { id: string; artist: string; title: string; mbid: string | null };
type Tag = { name: string; count?: number };
type Entry = {
  id?: string; title?: string; name?: string; mbid?: string;
  length?: number; duration?: string; "first-release-date"?: string;
  "artist-credit"?: Array<{ name: string; joinphrase?: string }>;
  "release-group"?: { id: string };
  tags?: { tag?: Tag[] } | Tag[]; toptags?: { tag?: Tag[] };
  artist?: string | { name: string };
};
type ResponseData = {
  error?: number | string; track?: Entry; album?: Entry;
  recordings?: Entry[]; releases?: Entry[]; "release-groups"?: Entry[];
};
type Source = "musicbrainz" | "lastfm";

const mbidPattern = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const normalize = (value: string) => value.normalize("NFC").trim().toLowerCase();
const dateValue = (value?: string) => value && /^\d{4}(-\d{2}){0,2}$/.test(value) ? value : null;
const positiveLength = (value: unknown) => {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 && number <= 2147483647 ? number : null;
};
const aliases: Record<string, string> = { "hip-hop": "hip hop", hiphop: "hip hop", "rnb": "rhythm and blues", "r&b": "rhythm and blues" };
export function filterGenres(tags: Tag[] | undefined, vocabulary: Set<string>) {
  if (!Array.isArray(tags)) return [];
  const accepted = tags.filter(tag =>
    typeof tag?.name === "string" && (tag.count === undefined || tag.count > 0),
  );
  return [...new Set(accepted.map(tag => {
    const name = normalize(tag.name);
    const alias = aliases[name];
    return alias && vocabulary.has(alias) ? alias : name;
  }).filter(name => vocabulary.has(name)))].slice(0, 12);
}

function lucene(value: string) {
  return '"' + value.replace(/[\\"]/g, "\\$&") + '"';
}

export function exactMatch(entries: Entry[], title: string, artist: string) {
  const matches = entries.filter(entry => {
    const credit = entry["artist-credit"]?.map(part => part.name + (part.joinphrase ?? "")).join("");
    return normalize(entry.title ?? "") === normalize(title) && normalize(credit ?? "") === normalize(artist);
  });
  return matches.length === 1 ? matches[0] : undefined;
}

export function createMetadataReader(deadline = Infinity) {
  const previous = { musicbrainz: 0, lastfm: 0 };
  async function request(source: Source, url: URL, allowMissing = false): Promise<Response | null> {
    for (let attempt = 0; attempt < 4; attempt++) {
      const wait = Math.max(0, previous[source] + (source === "musicbrainz" ? 1150 : 350) - Date.now());
      if (Date.now() + wait + 9500 > deadline) throw new MetadataPaused();
      await delay(wait);
      previous[source] = Date.now();
      const response = await fetch(url, {
        headers: { "User-Agent": "Track/1.0 (https://track.mattvitello.com)" },
        signal: AbortSignal.timeout(9000),
      }).catch(() => null);
      if (response?.ok) return response;
      if (allowMissing && response?.status === 404) return null;
      if (response && response.status !== 429 && response.status < 500) {
        throw new Error(source + " metadata request failed (HTTP " + response.status + ").");
      }
      if (attempt < 3) {
        const retryAfter = Number(response?.headers.get("retry-after"));
        const backoff = Math.max(1000 * 2 ** attempt, Number.isFinite(retryAfter) ? Math.min(retryAfter * 1000, 60000) : 0);
        if (Date.now() + backoff + 9500 > deadline) throw new MetadataPaused();
        await delay(backoff);
      }
    }
    throw new Error(source + " is temporarily unavailable. Completed batches were saved.");
  }

  async function musicBrainz(path: string, params: Record<string, string>, allowMissing = false) {
    const url = new URL("https://musicbrainz.org/ws/2/" + path);
    url.search = new URLSearchParams(params).toString();
    return request("musicbrainz", url, allowMissing);
  }

  async function search(path: string, query: string) {
    const response = await musicBrainz(path, { fmt: "json", query, limit: "100" });
    return await response?.json() as ResponseData;
  }

  async function lastFm(candidate: Candidate, kind: Kind) {
    const key = process.env.LASTFM_API_KEY;
    if (!key) throw new Error("LASTFM_API_KEY is required for metadata fallback.");
    const url = new URL("https://ws.audioscrobbler.com/2.0/");
    url.search = new URLSearchParams({
      method: kind === "recording" ? "track.getInfo" : "album.getInfo",
      format: "json", api_key: key, artist: candidate.artist,
      [kind === "recording" ? "track" : "album"]: candidate.title,
    }).toString();
    const response = await request("lastfm", url, true);
    if (!response) return undefined;
    const data = await response.json() as ResponseData;
    if (Number(data.error) === 6 || Number(data.error) === 7) return undefined;
    if (data.error) throw new Error("Last.fm returned metadata error " + Number(data.error) + ".");
    const entry = kind === "recording" ? data.track : data.album;
    const artist = typeof entry?.artist === "string" ? entry.artist : entry?.artist?.name;
    if (normalize(entry?.name ?? "") !== normalize(candidate.title) || normalize(artist ?? "") !== normalize(candidate.artist)) return undefined;
    return entry;
  }

  return {
    async vocabulary() {
      const response = await musicBrainz("genre/all", { fmt: "txt" });
      const genres = (await response?.text() ?? "").split(/\r?\n/).map(normalize).filter(Boolean);
      if (genres.length < 100) throw new Error("MusicBrainz returned an incomplete genre vocabulary.");
      return new Set(genres);
    },
    async batch(kind: Kind, candidates: Candidate[]) {
      const known = candidates.flatMap(c => c.mbid ? [c.mbid] : []);
      const names = candidates.filter(c => !c.mbid);
      let indexed: Entry[] = [];
      const groups: Entry[] = [];
      if (kind === "recording" && known.length) {
        indexed = (await search("recording", "rid:(" + known.join(" OR ") + ")")).recordings ?? [];
      }
      if (kind === "album" && known.length) {
        indexed = (await search("release", "reid:(" + known.join(" OR ") + ")")).releases ?? [];
        const ids = [...new Set(indexed.flatMap(entry => entry["release-group"]?.id ? [entry["release-group"].id] : []))];
        if (ids.length) groups.push(...((await search("release-group", "rgid:(" + ids.join(" OR ") + ")"))["release-groups"] ?? []));
      }
      for (let offset = 0; offset < names.length; offset += 4) {
        const group = names.slice(offset, offset + 4);
        const field = kind === "recording" ? "recording" : "releasegroup";
        const path = kind === "recording" ? "recording" : "release-group";
        const clause = (candidate: Candidate) =>
          "(" + field + ":" + lucene(candidate.title) + " AND artist:" + lucene(candidate.artist) + ")";
        const entries = (data: ResponseData) => kind === "recording" ? data.recordings ?? [] : data["release-groups"] ?? [];
        const shared = entries(await search(path, group.map(clause).join(" OR ")));
        for (const candidate of group) {
          const matches = shared.length === 100 && group.length > 1
            ? entries(await search(path, clause(candidate))) : shared;
          const exact = matches.length < 100 ? exactMatch(matches, candidate.title, candidate.artist) : undefined;
          if (exact) indexed.push({ ...exact, name: candidate.id });
        }
      }
      return candidates.map(candidate => {
        if (!candidate.mbid) return indexed.find(entry => entry.name === candidate.id);
        const entry = indexed.find(entry => entry.id === candidate.mbid);
        return kind === "recording" ? entry : groups.find(group => group.id === entry?.["release-group"]?.id);
      });
    },
    lastFm,
  };
}

export class MetadataPaused extends Error {}

export async function backfillMusicMetadata(
  db: PrismaClient,
  { source, limit = Infinity, deadline = Infinity, onProgress }: {
    source: Source;
    limit?: number;
    deadline?: number;
    onProgress?: (result: { saved: number; kind: Kind }) => void;
  },
) {
  const read = createMetadataReader(deadline);
  const vocabulary = await read.vocabulary();
  const account = accountName();
  const completionKey = source + "Checked";
  let saved = 0;
  let deferred = 0;
  const queues = await Promise.all((["recording", "album"] as const).map(async kind => {
    const isRecording = kind === "recording";
    const queue = await db.$queryRaw<Candidate[]>`
      WITH candidates AS (
        SELECT CASE WHEN ${isRecording} THEN recording_key ELSE album_key END AS id,
               artist, CASE WHEN ${isRecording} THEN track ELSE album END AS title,
               CASE WHEN ${isRecording} THEN track_mbid ELSE album_mbid END AS mbid
        FROM music_play_metadata_keys WHERE account = ${account}
      )
      SELECT c.id, min(c.artist) AS artist, min(c.title) AS title, min(lower(c.mbid)) AS mbid
      FROM candidates c LEFT JOIN music_metadata m ON m.id = c.id
      WHERE c.id IS NOT NULL AND (m.sources ->> ${completionKey}) IS DISTINCT FROM 'true'
      GROUP BY c.id ORDER BY count(*) DESC, c.id
    `;
    return { kind, queue, offset: 0 };
  }));

  while (saved < limit && queues.some(({ offset, queue }) => offset < queue.length)) {
    for (const work of queues) {
      const { kind, queue, offset } = work;
      if (saved >= limit) break;
      const size = Math.min(source === "lastfm" ? 4 : 12, Math.ceil((limit - saved) / 2));
      const batch = queue.slice(offset, offset + size).map(candidate => ({
        ...candidate, mbid: candidate.mbid && mbidPattern.test(candidate.mbid) ? candidate.mbid : null,
      }));
      if (!batch.length) continue;
      if (Date.now() + 9500 > deadline) return { saved, deferred, pending: true };
      try {
        const indexed = source === "musicbrainz" ? await read.batch(kind, batch) : [];
        for (const [index, candidate] of batch.entries()) {
          const entry = source === "lastfm" ? await read.lastFm(candidate, kind) : indexed[index];
          const tags = entry?.toptags?.tag ?? (Array.isArray(entry?.tags) ? entry?.tags : entry?.tags?.tag);
          const genres = filterGenres(tags, vocabulary);
          const duration = kind === "recording" ? positiveLength(entry?.length ?? entry?.duration) : null;
          const releaseDate = dateValue(entry?.["first-release-date"]);
          const sources = JSON.stringify({
            [completionKey]: true,
            ...(duration !== null ? { duration: source } : {}),
            ...(releaseDate ? { releaseDate: source } : {}),
            ...(genres.length ? { genres: source } : {}),
          });
          // Merge both sources atomically. Missing results preserve existing values.
          await db.$executeRaw`
            INSERT INTO music_metadata (id, kind, artist, title, mbid, duration_ms, release_date, genres, sources)
            VALUES (${candidate.id}, ${kind}, ${candidate.artist}, ${candidate.title},
                    ${candidate.mbid ?? entry?.id ?? null}, ${duration}, ${releaseDate}, ${genres}::text[], ${sources}::jsonb)
            ON CONFLICT (id) DO UPDATE SET
              mbid = COALESCE(music_metadata.mbid, EXCLUDED.mbid),
              duration_ms = CASE WHEN music_metadata.sources->>'duration' IN ('musicbrainz', 'apple', 'local apple music')
                THEN music_metadata.duration_ms ELSE COALESCE(EXCLUDED.duration_ms, music_metadata.duration_ms) END,
              release_date = COALESCE(EXCLUDED.release_date, music_metadata.release_date),
              genres = CASE WHEN music_metadata.sources->>'genres' = 'lastfm' OR cardinality(EXCLUDED.genres) = 0
                THEN music_metadata.genres ELSE EXCLUDED.genres END,
              sources = music_metadata.sources || (
                EXCLUDED.sources
                - CASE WHEN music_metadata.sources->>'duration' IN ('musicbrainz', 'apple', 'local apple music')
                    THEN 'duration' ELSE '' END
                - CASE WHEN music_metadata.sources->>'genres' = 'lastfm' THEN 'genres' ELSE '' END
              ),
              checked_at = CURRENT_TIMESTAMP
          `;
          saved++;
          work.offset++;
        }
        onProgress?.({ saved, kind });
      } catch (error) {
        if (error instanceof MetadataPaused) return { saved, deferred, pending: true };
        if (source !== "musicbrainz" || !(error instanceof Error) || !error.message.startsWith("musicbrainz is temporarily")) throw error;
        const skipped = batch.length - (work.offset - offset);
        deferred += skipped;
        work.offset += skipped;
        if (deferred >= 72 && saved < deferred / 4) return { saved, deferred, pending: true };
      }
    }
  }
  return { saved, deferred, pending: deferred > 0 || queues.some(({ offset, queue }) => offset < queue.length) };
}
