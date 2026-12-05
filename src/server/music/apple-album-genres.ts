import { type PrismaClient } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { accountName } from "./history";

const REQUEST_INTERVAL_MS = 3300;
const REQUEST_TIMEOUT_MS = 8000;
const normalize = (value: string) => value.normalize("NFC").trim().toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ");

type Candidate = { artist_key: string; album_name_key: string; artist: string; album: string };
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

export function matchAppleAlbum(data: unknown, artist: string, album: string) {
  const { results } = appleResponse.parse(data);
  const matches = results.flatMap(item => {
    const entry = appleAlbum.safeParse(item);
    if (!entry.success) return [];
    const candidate = entry.data;
    const titles = [candidate.collectionName, candidate.collectionCensoredName ?? candidate.collectionName];
    return normalize(candidate.artistName) === normalize(artist) &&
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
  { limit = 50, taggedOnly = true, deadline = Infinity }: {
    limit?: number; taggedOnly?: boolean; deadline?: number;
  } = {},
) {
  const candidates = await db.$queryRaw<Candidate[]>`
    SELECT lower(btrim(p.artist)) AS artist_key, lower(btrim(p.album)) AS album_name_key,
           min(p.artist) AS artist, min(p.album) AS album
    FROM music_play_metadata_keys p
    LEFT JOIN music_metadata a ON p.album_key = a.id
    LEFT JOIN music_metadata r ON p.recording_key = r.id
    LEFT JOIN music_album_catalog_genre g
      ON g.artist_key = lower(btrim(p.artist)) AND g.album_name_key = lower(btrim(p.album))
    WHERE p.account = ${accountName()} AND p.album_key IS NOT NULL AND g.artist_key IS NULL
    GROUP BY lower(btrim(p.artist)), lower(btrim(p.album))
    HAVING NOT ${taggedOnly} OR bool_or(cardinality(a.genres) > 0 OR cardinality(r.genres) > 0)
    ORDER BY count(*) DESC, artist_key, album_name_key
    LIMIT ${limit}
  `;
  let checked = 0;
  let lastRequest = 0;
  for (const candidate of candidates) {
    const wait = Math.max(0, lastRequest + REQUEST_INTERVAL_MS - Date.now());
    if (Date.now() + wait + REQUEST_TIMEOUT_MS + 1500 >= deadline) break;
    await delay(wait);
    const url = new URL("https://itunes.apple.com/search");
    url.search = new URLSearchParams({
      term: `${candidate.artist} ${candidate.album}`, entity: "album", country: "US", limit: "30",
    }).toString();
    lastRequest = Date.now();
    const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
    // A provider error leaves this album pending so the next batch can retry it.
    if (!response.ok) throw new Error(`Apple catalog returned HTTP ${response.status}.`);
    const match = matchAppleAlbum(await response.json(), candidate.artist, candidate.album);
    const { artist_key, album_name_key } = candidate;
    await db.music_album_catalog_genre.upsert({
      where: { artist_key_album_name_key: { artist_key, album_name_key } },
      create: { artist_key, album_name_key, ...match },
      update: {},
    });
    checked++;
  }
  return { checked, pending: checked < candidates.length || candidates.length === limit };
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
