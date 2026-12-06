// @ts-nocheck
require("@next/env").loadEnvConfig(process.cwd());
require("./register-typescript.cjs");
const { execFileSync } = require("node:child_process");
const { PrismaClient } = require("@prisma/client");
const { accountName } = require("../src/server/music/history.ts");

const readLibrary = `
  const tracks = Application('Music').libraryPlaylists()[0].tracks;
  const titles = tracks.name();
  const artists = tracks.artist();
  const albums = tracks.album();
  const durations = tracks.duration();
  if ([artists, albums, durations].some(values => values.length !== titles.length)) {
    throw Error('Apple Music library changed during the read');
  }
  JSON.stringify(titles.map((title, i) => [artists[i], albums[i], title, durations[i]]));
`;
const normalize = value => value.normalize("NFC").trim().toLowerCase()
  .replace(/[‘’]/g, "'").replace(/\s+/g, " ");
const identity = (artist, album, title) => JSON.stringify([artist, album, title].map(normalize));
const db = new PrismaClient();

async function main() {
  const library = JSON.parse(execFileSync("/usr/bin/osascript", ["-l", "JavaScript", "-e", readLibrary], {
    encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024,
  }));
  const index = new Map();
  for (const [artist, album, title, seconds] of library) {
    const length = Math.round(seconds * 1000);
    if (!artist || !title || !Number.isInteger(length) || length <= 0 || length > 2147483647) continue;
    const key = identity(artist, album, title);
    index.set(key, index.has(key) && index.get(key) !== length ? null : length);
  }
  const rows = await db.$queryRaw`
    WITH missing AS (
      SELECT DISTINCT recording_key FROM music_play_enriched
      WHERE account = ${accountName()} AND duration_ms IS NULL
    )
    SELECT DISTINCT p.recording_key AS id, p.artist, COALESCE(p.album, '') AS album, p.track AS title
    FROM music_play_metadata_keys p JOIN missing USING (recording_key)
  `;
  const grouped = new Map();
  for (const row of rows) {
    const length = index.get(identity(row.artist, row.album, row.title)) ?? null;
    if (!grouped.has(row.id)) grouped.set(row.id, { ...row, length });
    else if (grouped.get(row.id).length !== length) grouped.get(row.id).length = null;
  }
  const matches = [...grouped.values()].filter(row => row.length !== null);
  if (!process.argv.includes("--apply") || !matches.length) {
    console.log({ matches: matches.length, saved: 0 });
    return;
  }
  const saved = await db.$executeRaw`
    INSERT INTO music_metadata (id, kind, artist, title, duration_ms, genres, sources)
    SELECT id, 'recording', artist, title, length, ARRAY[]::text[], '{"duration":"local apple music"}'::jsonb
    FROM jsonb_to_recordset(${JSON.stringify(matches)}::jsonb) AS m(id text, artist text, title text, length int)
    ON CONFLICT (id) DO UPDATE SET duration_ms = EXCLUDED.duration_ms,
      sources = music_metadata.sources || EXCLUDED.sources
    WHERE music_metadata.duration_ms IS NULL
  `;
  console.log({ matches: matches.length, saved });
}

main().catch(error => {
  console.error("Local duration recovery failed.", error.code ?? error.name);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
