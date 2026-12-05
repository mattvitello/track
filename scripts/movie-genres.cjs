// @ts-nocheck
require("@next/env").loadEnvConfig(process.cwd());
require("./register-typescript.cjs");
const { PrismaClient } = require("@prisma/client");
const { setTimeout: delay } = require("node:timers/promises");
const { fetchLetterboxdGenres, primaryMovieGenre } = require("../src/server/movie/genres.ts");
const db = new PrismaClient();

async function main() {
  if (process.argv.includes("--reclassify")) {
    const films = await db.movie.findMany({
      where: { genres_checked_at: { not: null } },
      select: { id: true, catalog_genres: true, catalog_primary_genre: true, letterboxd_id: true },
    });
    let changed = 0;
    for (const film of films) {
      const primary = primaryMovieGenre(film.catalog_genres, film.letterboxd_id);
      if (primary === film.catalog_primary_genre) continue;
      const result = await db.movie.updateMany({
        where: { id: film.id, catalog_primary_genre: film.catalog_primary_genre },
        data: { catalog_primary_genre: primary },
      });
      changed += result.count;
    }
    console.log({ checked: films.length, recategorized: changed });
    return;
  }

  const pending = await db.movie.findMany({
    where: { genres_checked_at: null },
    orderBy: [{ my_rating: { sort: "desc", nulls: "last" } }, { watched_at: "desc" }],
    select: { id: true, title: true, letterboxd_url: true },
  });
  let checked = 0;
  let failed = 0;
  let consecutiveErrors = 0;
  for (const film of pending) {
    try {
      const { genres, primary } = await fetchLetterboxdGenres(film.letterboxd_url);
      await db.movie.updateMany({
        where: { id: film.id, genres_checked_at: null },
        data: { catalog_genres: genres, catalog_primary_genre: primary, genres_checked_at: new Date() },
      });
      checked++;
      consecutiveErrors = 0;
    } catch (error) {
      console.warn(film.title, error.message);
      failed++;
      if (++consecutiveErrors >= 6) throw new Error("Letterboxd is unavailable. Rerun to resume.");
    }
    if ((checked + failed) % 25 === 0) console.log({ checked, failed, total: pending.length });
    await delay(250);
  }
  console.log({ checked, failed });
  if (failed) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
}).finally(() => db.$disconnect());
