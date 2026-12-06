import { type PrismaClient } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { accountName } from "./history";

const REQUEST_INTERVAL_MS = 3300;
const REQUEST_TIMEOUT_MS = 8000;
const normalize = (value: string) => value.normalize("NFC").trim().toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ");
const orderedCredits = (value: string) => normalize(value).split(/\s+&\s+/).sort().join(" & ");

type Candidate = {
  artist_key: string; album_name_key: string; artist: string; album: string;
  apple_id: string | null; needs_genre: boolean; needs_duration: boolean;
};
const appleAlbum = z.object({
  wrapperType: z.literal("collection"),
  collectionType: z.literal("Album"),
  collectionId: z.number().int().positive(),
  artistName: z.string(),
  collectionName: z.string(),
  collectionCensoredName: z.string().optional(),
  primaryGenreName: z.string().trim().min(1).optional(),
});
const appleResponse = z.object({ results: z.array(z.unknown()) });
const appleTrack = z.object({
  wrapperType: z.literal("track"),
  collectionId: z.number(),
  trackName: z.string(),
  trackTimeMillis: z.number().int().positive().max(2147483647),
});

export function matchAppleTrackDuration(results: unknown[], releaseId: string, title: string) {
  const tracks = results.flatMap(item => {
    const parsed = appleTrack.safeParse(item);
    return parsed.success && String(parsed.data.collectionId) === releaseId ? [parsed.data] : [];
  });
  const exact = tracks.filter(track => normalize(track.trackName) === normalize(title));
  const remaster = (value: string) => normalize(value).replace(/\s*\([^)]*\bremaster(?:ed)?\b[^)]*\)$/, "");
  const matches = exact.length ? exact : tracks.filter(track => remaster(track.trackName) === remaster(title));
  return matches.length === 1 ? matches[0]?.trackTimeMillis ?? null : null;
}

export function matchAppleAlbum(data: unknown, artist: string, album: string) {
  const { results } = appleResponse.parse(data);
  const matches = results.flatMap(item => {
    const entry = appleAlbum.safeParse(item);
    if (!entry.success) return [];
    const candidate = entry.data;
    const titles = [candidate.collectionName, candidate.collectionCensoredName ?? candidate.collectionName];
    return orderedCredits(candidate.artistName) === orderedCredits(artist) &&
      titles.some(title => normalize(title) === normalize(album)) ? [candidate] : [];
  });
  const labels = new Set(matches.map(match => match.primaryGenreName?.toLowerCase()));
  const first = matches[0];
  if (!first) return { status: "unmatched", apple_id: null, apple_genre: null };
  if (labels.size > 1) return { status: "ambiguous", apple_id: null, apple_genre: null };
  return {
    status: first.primaryGenreName ? "matched" : "missing_genre",
    apple_id: String(first.collectionId),
    apple_genre: first.primaryGenreName ?? null,
  };
}

export async function auditAppleAlbumGenres(
  db: PrismaClient,
  { limit = 50, taggedOnly = true, deadline = Infinity, durations = false }: {
    limit?: number; taggedOnly?: boolean; deadline?: number; durations?: boolean;
  } = {},
) {
  const candidates = await db.$queryRaw<Candidate[]>`
    SELECT lower(btrim(p.artist)) AS artist_key, lower(btrim(p.album)) AS album_name_key,
           min(p.artist) AS artist, min(p.album) AS album,
           g.apple_id, g.artist_key IS NULL AS needs_genre,
           ${durations} AND bool_or(r.duration_ms IS NULL AND
             (r.sources -> 'appleDurationsChecked' ->> g.apple_id) IS DISTINCT FROM 'true') AS needs_duration
    FROM music_play_metadata_keys p
    LEFT JOIN music_metadata a ON p.album_key = a.id
    LEFT JOIN music_metadata r ON p.recording_key = r.id
    LEFT JOIN music_album_catalog_genre g
      ON g.artist_key = lower(btrim(p.artist)) AND g.album_name_key = lower(btrim(p.album))
    WHERE p.account = ${accountName()} AND p.album_key IS NOT NULL
      AND (g.artist_key IS NULL OR (${durations} AND g.apple_id IS NOT NULL AND r.duration_ms IS NULL
        AND (r.sources -> 'appleDurationsChecked' ->> g.apple_id) IS DISTINCT FROM 'true'))
    GROUP BY lower(btrim(p.artist)), lower(btrim(p.album)), g.artist_key, g.apple_id
    HAVING NOT ${taggedOnly} OR bool_or(cardinality(a.genres) > 0 OR cardinality(r.genres) > 0)
    ORDER BY (${durations} AND max(p.played_at) >= CURRENT_TIMESTAMP - interval '7 days') DESC,
      count(*) DESC, artist_key, album_name_key
    LIMIT ${limit}
  `;
  let checked = 0;
  let durationsSaved = 0;
  let lastRequest = 0;
  async function request(path: string, params: Record<string, string>) {
    const wait = Math.max(0, lastRequest + REQUEST_INTERVAL_MS - Date.now());
    if (Date.now() + wait + REQUEST_TIMEOUT_MS + 1500 >= deadline) return null;
    await delay(wait);
    const url = new URL(path, "https://itunes.apple.com");
    url.search = new URLSearchParams({ country: "US", ...params }).toString();
    lastRequest = Date.now();
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    // A provider error leaves this album pending so the next batch can retry it.
    if (!response.ok) throw new Error(`Apple catalog returned HTTP ${response.status}.`);
    return appleResponse.parse(await response.json());
  }
  for (const { artist, album, artist_key, album_name_key, apple_id, needs_genre, needs_duration } of candidates) {
    let matchedId = apple_id;
    if (needs_genre) {
      const response = await request("/search", { term: `${artist} ${album}`, entity: "album", limit: "30" });
      if (!response) break;
      const match = matchAppleAlbum(response, artist, album);
      const saved = await db.music_album_catalog_genre.upsert({
        where: { artist_key_album_name_key: { artist_key, album_name_key } },
        create: { artist_key, album_name_key, ...match },
        update: {},
      });
      matchedId = saved.apple_id;
    }
    const releaseId = matchedId;
    if (releaseId && needs_duration) {
      const response = await request("/lookup", { id: releaseId, entity: "song" });
      if (!response) break;
      const release = response.results.find(item => {
        const parsed = appleAlbum.safeParse(item);
        return parsed.success && String(parsed.data.collectionId) === releaseId;
      });
      const missing = await db.$queryRaw<Array<{ id: string; title: string; unique_title: boolean }>>`
        SELECT p.recording_key AS id, min(p.track) AS title,
          count(DISTINCT lower(btrim(p.track))) = 1 AS unique_title
        FROM music_play_metadata_keys p
        LEFT JOIN music_metadata r ON r.id = p.recording_key
        WHERE p.account = ${accountName()} AND lower(btrim(p.artist)) = ${artist_key}
          AND lower(btrim(p.album)) = ${album_name_key} AND r.duration_ms IS NULL
          AND (r.sources -> 'appleDurationsChecked' ->> ${releaseId}) IS DISTINCT FROM 'true'
        GROUP BY p.recording_key
      `;
      const verified = release !== undefined &&
        matchAppleAlbum({ results: [release] }, artist, album).apple_id === releaseId;
      const tracks = missing.map(({ id, title, unique_title }) => ({
        id, title, length: verified && unique_title ? matchAppleTrackDuration(response.results, releaseId, title) : null,
      }));
      if (tracks.length) {
        const saved = await db.$queryRaw<Array<{ duration_ms: number | null }>>`
          INSERT INTO music_metadata (id, kind, artist, title, duration_ms, genres, sources)
          SELECT id, 'recording', ${artist}, title, length, ARRAY[]::text[],
            jsonb_build_object('appleDurationsChecked', jsonb_build_object(${releaseId}::text, true))
              || CASE WHEN length IS NULL THEN '{}'::jsonb ELSE '{"duration":"apple"}'::jsonb END
          FROM jsonb_to_recordset(${JSON.stringify(tracks)}::jsonb) AS track(id text, title text, length int)
          ON CONFLICT (id) DO UPDATE SET duration_ms = EXCLUDED.duration_ms,
            sources = music_metadata.sources || EXCLUDED.sources || jsonb_build_object(
              'appleDurationsChecked', COALESCE(music_metadata.sources -> 'appleDurationsChecked', '{}'::jsonb)
                || (EXCLUDED.sources -> 'appleDurationsChecked'))
          WHERE music_metadata.duration_ms IS NULL
          RETURNING duration_ms
        `;
        durationsSaved += saved.filter(row => row.duration_ms !== null).length;
      }
    }
    checked++;
  }
  return { checked, durationsSaved, pending: checked < candidates.length || candidates.length === limit };
}

export async function appleAlbumGenreStatus(db: PrismaClient) {
  return db.$queryRaw<Array<{ status: string; albums: number }>>`
    WITH tagged AS (
      SELECT DISTINCT lower(btrim(p.artist)) AS artist_key, lower(btrim(p.album)) AS album_name_key
      FROM music_play_metadata_keys p
      LEFT JOIN music_metadata a ON p.album_key = a.id
      LEFT JOIN music_metadata r ON p.recording_key = r.id
      WHERE p.account = ${accountName()} AND p.album_key IS NOT NULL
        AND (cardinality(a.genres) > 0 OR cardinality(r.genres) > 0)
    )
    SELECT COALESCE(g.status, 'pending') AS status, count(*)::int AS albums
    FROM tagged LEFT JOIN music_album_catalog_genre g USING (artist_key, album_name_key)
    GROUP BY COALESCE(g.status, 'pending') ORDER BY status
  `;
}
