CREATE TABLE "music_album_catalog_genre" (
    "artist_key" TEXT NOT NULL,
    "album_name_key" TEXT NOT NULL,
    "apple_id" TEXT,
    "apple_genre" TEXT,
    "status" TEXT NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "music_album_catalog_genre_pkey" PRIMARY KEY ("artist_key", "album_name_key")
);
