import { Prisma, type PrismaClient } from "@prisma/client";
import { cachedQuery } from "../query-cache";
import { getStoredAlbumChart } from "./charts";
import { accountName } from "./history";
import { coreGenreTags } from "./core-genres";
import { automaticAlbumGenres, albumIdentity, type AlbumGenres } from "./album-genres";
import type { MusicGenre } from "../../utils/music-genres";

import { ALL_MUSIC_ALBUM_LIMIT, YEARLY_MUSIC_ALBUM_LIMIT } from "../../utils/catalog";
const CACHE_MS = 15 * 60 * 1000;

type ListeningAlbum = {
  artist: string;
  name: string;
  plays: number;
  matchedPlays: number;
  listeningMs: number | null;
  genre: MusicGenre | null;
  appleGenre?: string | null;
};

function lastFmAlbumUrl(artist: string, name: string) {
  const segment = (value: string) => encodeURIComponent(value).replace(/%20/g, "+");
  return `https://www.last.fm/music/${segment(artist)}/${segment(name)}`;
}

async function loadListeningAlbums(db: PrismaClient, year?: number, album?: { artist: string; name: string }) {
  const account = accountName();
  const range = year === undefined ? Prisma.empty : Prisma.sql`
    AND played_at >= ${new Date(Date.UTC(year, 0, 1))}
    AND played_at < ${new Date(Date.UTC(year + 1, 0, 1))}
  `;

  const identity = album ? Prisma.sql`
    AND lower(btrim(artist)) = ${album.artist.trim().toLowerCase()}
    AND lower(btrim(album)) = ${album.name.trim().toLowerCase()}
  ` : Prisma.empty;

  // Group each recording/album pair before joining its metadata. Treat each
  // tagged album edition or recording as one vote, regardless of play count.
  // Shoegaze requires a leading album tag so track influences and lower-ranked
  // tags don't qualify an entire release for the narrower filter.
  const rows = await db.$queryRaw<ListeningAlbum[]>(Prisma.sql`
    WITH genre_map AS (
      SELECT key AS tag, value AS genre FROM jsonb_each_text(${JSON.stringify(coreGenreTags)}::jsonb)
    ), plays AS (
      SELECT lower(btrim(artist)) AS artist_key, lower(btrim(album)) AS album_name_key,
             min(artist) AS artist, min(album) AS name, recording_key, album_key,
             count(*)::int AS plays
      FROM music_play_metadata_keys
      WHERE account = ${account} AND album_key IS NOT NULL ${range} ${identity}
      GROUP BY lower(btrim(artist)), lower(btrim(album)), recording_key, album_key
    ),
    enriched AS (
      SELECT p.*, r.duration_ms,
             a.genres AS album_tags, r.genres AS recording_tags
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
    ), evidence AS (
      SELECT DISTINCT artist_key, album_name_key, level, metadata_key, pick.genre
      FROM enriched
      CROSS JOIN LATERAL (VALUES
        (1, album_key, album_tags), (2, recording_key, recording_tags)
      ) AS source(level, metadata_key, tags)
      CROSS JOIN LATERAL (
        SELECT genre_map.genre
        FROM unnest(source.tags) WITH ORDINALITY AS tag(name, position)
        JOIN genre_map ON genre_map.tag = lower(btrim(tag.name))
        WHERE genre_map.genre <> 'shoegaze' OR (source.level = 1 AND tag.position = 1)
        ORDER BY tag.position
        LIMIT 1
      ) AS pick
    ), votes AS (
      SELECT artist_key, album_name_key, level, genre, count(*) AS votes
      FROM evidence
      GROUP BY artist_key, album_name_key, level, genre
    ), winners AS (
      SELECT *, sum(votes) OVER (PARTITION BY artist_key, album_name_key, level) AS total_votes
      FROM votes
    ), primary_genres AS (
      SELECT DISTINCT ON (artist_key, album_name_key) artist_key, album_name_key, genre
      FROM winners
      WHERE votes * 2 > total_votes
      ORDER BY artist_key, album_name_key, level
    )
    SELECT totals.artist, totals.name, totals.plays, totals."matchedPlays", totals."listeningMs",
           primary_genres.genre, catalog.apple_genre AS "appleGenre"
    FROM totals
    LEFT JOIN primary_genres USING (artist_key, album_name_key)
    LEFT JOIN music_album_catalog_genre catalog USING (artist_key, album_name_key)
  `);
  return rows;
}

export async function getAlbumGenres(db: PrismaClient, album: { artist: string; name: string }) {
  const [row] = await loadListeningAlbums(db, undefined, album);
  const manual = await db.music_album_genre_override.findUnique({
    where: { account_artist_key_album_name_key: albumGenreKey(album) },
  });
  return {
    genres: manual ? readOverride(manual) : automaticAlbumGenres(album.artist, album.name, row?.genre ?? null, row?.appleGenre),
    overridden: manual !== null,
  };
}

export function albumGenreKey({ artist, name }: { artist: string; name: string }) {
  return { account: accountName(), artist_key: artist.trim().toLowerCase(), album_name_key: name.trim().toLowerCase() };
}

function readOverride(row: { primary_genre: string | null; extra_genres: string[] }): AlbumGenres {
  return { primary: row.primary_genre as MusicGenre | null, additional: row.extra_genres as MusicGenre[] };
}

export function selectListeningAlbums(
  rows: ListeningAlbum[],
  order: "plays" | "time",
  genre?: MusicGenre,
  overrides?: ReadonlyMap<string, AlbumGenres>,
  limit = YEARLY_MUSIC_ALBUM_LIMIT,
) {
  return rows
    .filter(row => {
      if (!genre) return true;
      const genres = overrides?.get(albumIdentity(row.artist, row.name))
        ?? automaticAlbumGenres(row.artist, row.name, row.genre, row.appleGenre);
      return genres.primary === genre || genres.additional.includes(genre);
    })
    .sort((a, b) =>
      (order === "time" ? (b.listeningMs ?? -1) - (a.listeningMs ?? -1) : 0) ||
      b.plays - a.plays || a.artist.localeCompare(b.artist) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export async function getListeningAlbumRanking(
  db: PrismaClient,
  { year, order, genre }: { year?: number; order: "plays" | "time"; genre?: MusicGenre },
) {
  const [rows, chart, manual] = await Promise.all([
    cachedQuery(`music:listening-catalog:${year ?? "all"}`, () => loadListeningAlbums(db, year), CACHE_MS),
    getStoredAlbumChart(db, 100, year),
    genre ? db.music_album_genre_override.findMany({ where: { account: accountName() } }) : [],
  ]);
  const chartByName = new Map(chart?.map(album => [albumIdentity(album.artist, album.name), album]));
  const overrides = new Map(manual.map(row => [albumIdentity(row.artist_key, row.album_name_key), readOverride(row)]));
  const limit = year === undefined ? ALL_MUSIC_ALBUM_LIMIT : YEARLY_MUSIC_ALBUM_LIMIT;
  return selectListeningAlbums(rows, order, genre, overrides, limit).map(album => {
    const canonical = chartByName.get(albumIdentity(album.artist, album.name));
    return {
      artist: canonical?.artist ?? album.artist,
      name: canonical?.name ?? album.name,
      url: canonical?.url ?? lastFmAlbumUrl(album.artist, album.name),
      playcount: String(album.plays),
      listeningMs: album.listeningMs,
      matchedPlays: album.matchedPlays,
    };
  });
}
