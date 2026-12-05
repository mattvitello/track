CREATE TABLE "music_album_genre_override" (
    "account" TEXT NOT NULL,
    "artist_key" TEXT NOT NULL,
    "album_name_key" TEXT NOT NULL,
    "primary_genre" TEXT,
    "extra_genres" TEXT[] NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "music_album_genre_override_pkey" PRIMARY KEY ("account", "artist_key", "album_name_key")
);
