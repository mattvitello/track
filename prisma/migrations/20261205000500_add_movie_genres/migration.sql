ALTER TABLE "movie"
  ADD COLUMN "catalog_genres" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "catalog_primary_genre" TEXT,
  ADD COLUMN "manual_primary_genre" TEXT,
  ADD COLUMN "genres_checked_at" TIMESTAMP(3);
