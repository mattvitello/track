// @ts-nocheck
require("@next/env").loadEnvConfig(process.cwd());
require("./register-typescript.cjs");
const { PrismaClient } = require("@prisma/client");
const { accountName } = require("../src/server/music/history.ts");
const { backfillMusicMetadata } = require("../src/server/music/metadata.ts");
const { auditAppleAlbumGenres, appleAlbumGenreStatus } = require("../src/server/music/apple-album-genres.ts");
const db = new PrismaClient();

async function main() {
  const source = process.argv[2];
  if (source === "apple-status") {
    console.log(JSON.stringify(await appleAlbumGenreStatus(db), null, 2));
    return;
  }
  if (source === "apple") {
    const limit = Number(process.argv[3] ?? 50);
    if (!Number.isSafeInteger(limit) || limit < 1 || limit > 5000) throw new Error("Pass an Apple audit limit from 1 to 5000.");
    console.log(JSON.stringify(await auditAppleAlbumGenres(db, { limit, taggedOnly: !process.argv.includes("--all") })));
    return;
  }
  if (source === "status") {
    const account = accountName();
    const coverage = await db.$queryRaw`
      SELECT count(*)::int AS plays,
             count(duration_ms)::int AS plays_with_duration,
             count(recording_first_release_date)::int AS plays_with_recording_date,
             count(album_first_release_date)::int AS plays_with_album_date,
             count(*) FILTER (WHERE cardinality(genres) > 0)::int AS plays_with_genres
      FROM music_play_enriched WHERE account = ${account}
    `;
    const queue = await db.$queryRaw`
      WITH keys AS (
        SELECT recording_key AS id FROM music_play_metadata_keys WHERE account = ${account}
        UNION
        SELECT album_key AS id FROM music_play_metadata_keys WHERE account = ${account} AND album_key IS NOT NULL
      )
      SELECT count(*)::int AS items,
             count(*) FILTER (WHERE m.sources->>'lastfmChecked' IS DISTINCT FROM 'true')::int AS lastfm_pending,
             count(*) FILTER (WHERE m.sources->>'musicbrainzChecked' IS DISTINCT FROM 'true')::int AS musicbrainz_pending
      FROM keys LEFT JOIN music_metadata m USING (id)
    `;
    console.log(JSON.stringify({ coverage: coverage[0], queue: queue[0] }, null, 2));
    return;
  }
  if (!["lastfm", "musicbrainz"].includes(source)) throw new Error("Pass lastfm, musicbrainz, apple, apple-status, or status.");
  const limit = process.argv[3] === undefined ? Infinity : Number(process.argv[3]);
  if (limit !== Infinity && (!Number.isSafeInteger(limit) || limit < 2)) {
    throw new Error("Pass a batch limit of at least two, or omit it for the full backfill.");
  }
  console.log(await backfillMusicMetadata(db, { source, limit, onProgress: progress => console.log(JSON.stringify(progress)) }));
}

main().catch(error => {
  const message = error instanceof Error && /^(Apple catalog|musicbrainz|lastfm|MusicBrainz|Last\.fm|LASTFM_API_KEY|Pass )/.test(error.message)
    ? error.message : "Metadata backfill interrupted. Run it again to resume saved work.";
  const code = typeof error?.code === "string" && /^[A-Z0-9]+$/.test(error.code) ? error.code : undefined;
  const sqlState = typeof error?.meta?.code === "string" && /^[A-Z0-9]+$/.test(error.meta.code) ? error.meta.code : undefined;
  console.error(message, { type: error?.name, code, sqlState });
  process.exitCode = 1;
}).finally(() => db.$disconnect());
