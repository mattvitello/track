import { Prisma, type PrismaClient } from "@prisma/client";
import { cachedQuery } from "../query-cache";
import { getStoredAlbumChart } from "./charts";
import { accountName } from "./history";

export const UNKNOWN_GENRE = "unknown";
const LIMIT = 24;
const CACHE_MS = 15 * 60 * 1000;

type ListeningAlbum = {
  artist: string;
  name: string;
  plays: number;
  matchedPlays: number;
  listeningMs: number | null;
  genres: string[];
};

const identity = (artist: string, name: string) =>
  JSON.stringify([artist.trim().toLowerCase(), name.trim().toLowerCase()]);

function lastFmAlbumUrl(artist: string, name: string) {
  const segment = (value: string) => encodeURIComponent(value).replace(/%20/g, "+");
  return `https://www.last.fm/music/${segment(artist)}/${segment(name)}`;
}

async function loadListeningAlbums(db: PrismaClient, year?: number) {
  const account = accountName();
  const range = year === undefined ? Prisma.empty : Prisma.sql`
    AND played_at >= ${new Date(Date.UTC(year, 0, 1))}
    AND played_at < ${new Date(Date.UTC(year + 1, 0, 1))}
  `;

  // Group each recording/album pair first. Repeated plays share the same
  // metadata, so the metadata joins and genre expansion only happen once.
  const rows = await db.$queryRaw<ListeningAlbum[]>(Prisma.sql`
    WITH plays AS (
      SELECT lower(btrim(artist)) AS artist_key, lower(btrim(album)) AS album_name_key,
             min(artist) AS artist, min(album) AS name, recording_key, album_key,
             count(*)::int AS plays
      FROM music_play_metadata_keys
      WHERE account = ${account} AND album_key IS NOT NULL ${range}
      GROUP BY lower(btrim(artist)), lower(btrim(album)), recording_key, album_key
    ),
    enriched AS (
      SELECT p.*, r.duration_ms,
             COALESCE(NULLIF(r.genres, ARRAY[]::text[]), a.genres, ARRAY[]::text[]) AS genres
      FROM plays p
      LEFT JOIN music_metadata r ON r.id = p.recording_key
      LEFT JOIN music_metadata a ON a.id = p.album_key
    ), totals AS (
      SELECT artist_key, album_name_key, min(artist) AS artist, min(name) AS name,
             sum(plays)::int AS plays,
             COALESCE(sum(plays) FILTER (WHERE duration_ms IS NOT NULL), 0)::int AS "matchedPlays",
             sum(duration_ms::bigint * plays)::float8 AS "listeningMs"
      FROM enriched
      GROUP BY artist_key, album_name_key
    ), tags AS (
      SELECT artist_key, album_name_key, array_agg(DISTINCT genre ORDER BY genre) AS genres
      FROM enriched CROSS JOIN LATERAL unnest(genres) AS genre
      GROUP BY artist_key, album_name_key
    )
    SELECT totals.artist, totals.name, totals.plays, totals."matchedPlays", totals."listeningMs",
           COALESCE(tags.genres, ARRAY[]::text[]) AS genres
    FROM totals LEFT JOIN tags USING (artist_key, album_name_key)
  `);
  return rows;
}

export function selectListeningAlbums(
  rows: ListeningAlbum[],
  order: "plays" | "time",
  genre?: string,
) {
  const frequency = new Map<string, number>();
  for (const row of rows) {
    for (const label of row.genres.length ? row.genres : [UNKNOWN_GENRE]) {
      frequency.set(label, (frequency.get(label) ?? 0) + row.plays);
    }
  }
  const genres = [...frequency]
    .filter(([label]) => label !== UNKNOWN_GENRE)
    .sort(([a, aCount], [b, bCount]) => bCount - aCount || a.localeCompare(b))
    .slice(0, 8)
    .map(([label]) => label);
  if (frequency.has(UNKNOWN_GENRE)) genres.push(UNKNOWN_GENRE);
  const albums = rows
    .filter(row => !genre || (genre === UNKNOWN_GENRE ? !row.genres.length : row.genres.includes(genre)))
    .sort((a, b) =>
      (order === "time" ? (b.listeningMs ?? -1) - (a.listeningMs ?? -1) : 0) ||
      b.plays - a.plays || a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name))
    .slice(0, LIMIT);
  return { genres, albums };
}

export async function getListeningAlbumRanking(
  db: PrismaClient,
  { year, order, genre }: { year?: number; order: "plays" | "time"; genre?: string },
) {
  const [rows, chart] = await Promise.all([
    cachedQuery(`music:listening-data:${year ?? "all"}`, () => loadListeningAlbums(db, year), CACHE_MS),
    getStoredAlbumChart(db, 100, year),
  ]);
  const chartByName = new Map(chart?.map(album => [identity(album.artist, album.name), album]));
  const { genres, albums } = selectListeningAlbums(rows, order, genre);
  return {
    genres: year === undefined ? genres : [],
    albums: albums.map(album => {
      const canonical = chartByName.get(identity(album.artist, album.name));
      return {
        artist: canonical?.artist ?? album.artist,
        name: canonical?.name ?? album.name,
        url: canonical?.url ?? lastFmAlbumUrl(album.artist, album.name),
        playcount: String(album.plays),
        listeningMs: album.listeningMs,
        matchedPlays: album.matchedPlays,
      };
    }),
  };
}
