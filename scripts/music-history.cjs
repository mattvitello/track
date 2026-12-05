// @ts-nocheck
require("@next/env").loadEnvConfig(process.cwd());
require("./register-typescript.cjs");
const { PrismaClient } = require("@prisma/client");
const { syncMusicHistory } = require("../src/server/music/sync.ts");
const { accountName } = require("../src/server/music/history.ts");
const { createWriteStream } = require("node:fs");
const { Readable } = require("node:stream");
const { pipeline } = require("node:stream/promises");
const db = new PrismaClient();

async function main() {
  const command = process.argv[2];
  if (!["import", "sync", "status", "export"].includes(command)) {
    throw new Error("Use music:import [-- --restart], music:sync, music:status, or music:export -- <output.jsonl>.");
  }
  const account = accountName();
  if (command === "status") {
    const state = await db.music_sync_state.findUnique({ where: { account } });
    const plays = await db.music_play.count({ where: { account } });
    const charts = await db.music_chart.findMany({ where: { account }, select: { year: true, updated_at: true }, orderBy: { year: "asc" } });
    const storage = await db.$queryRaw`SELECT pg_database_size(current_database())::text AS database_bytes, pg_total_relation_size('music_play')::text AS plays_bytes`;
    console.log(JSON.stringify({ state, plays, charts, storage }, null, 2));
  } else if (command === "export") {
    const filename = process.argv[3];
    if (!filename || filename.startsWith("--")) throw new Error("Provide an output filename; exports contain your listening history.");
    let count = 0;
    async function* exportRows() {
      let cursor;
      for (;;) {
        const rows = await db.music_play.findMany({
          where: { account }, orderBy: { id: "asc" }, take: 1000,
          ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
        });
        if (!rows.length) break;
        for (const row of rows) yield JSON.stringify({ source: "lastfm", ...row }) + "\n";
        count += rows.length;
        cursor = rows[rows.length - 1].id;
      }
    }
    await pipeline(Readable.from(exportRows()), createWriteStream(filename, { flags: "wx", mode: 0o600 }));
    console.log(JSON.stringify({ exported: count, filename }));
  } else {
    const result = await syncMusicHistory(db, {
      mode: command === "import" ? "import" : "daily",
      restart: process.argv.includes("--restart"),
      onProgress: progress => console.log(JSON.stringify(progress)),
    });
    console.log(JSON.stringify(result));
    if (result.status !== "complete") process.exitCode = 1;
  }
}

main().catch(error => {
  // Do not print Prisma/HTTP errors: they may include secrets in connection URLs.
  console.error(error instanceof Error && (error.message.startsWith("Last.fm") || error.message.startsWith("Imported play count"))
    ? error.message : "Music history command failed. Check music:status and the command arguments.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());
