-- CreateTable
CREATE TABLE "music_play" (
    "id" VARCHAR(64) NOT NULL,
    "account" TEXT NOT NULL,
    "played_at" TIMESTAMPTZ(0) NOT NULL,
    "artist" TEXT NOT NULL,
    "track" TEXT NOT NULL,
    "album" TEXT NOT NULL,
    "artist_mbid" TEXT,
    "track_mbid" TEXT,
    "album_mbid" TEXT,

    CONSTRAINT "music_play_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "music_sync_state" (
    "account" TEXT NOT NULL,
    "import_from" TIMESTAMPTZ(0),
    "import_through" TIMESTAMPTZ(0),
    "import_cursor" TIMESTAMPTZ(0),
    "import_completed_at" TIMESTAMP(3),
    "synced_through" TIMESTAMPTZ(0),
    "lease_token" UUID,
    "lease_expires_at" TIMESTAMP(3),
    "last_error" TEXT,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "music_sync_state_pkey" PRIMARY KEY ("account")
);

-- CreateIndex
CREATE INDEX "music_play_account_played_at_idx" ON "music_play"("account", "played_at");

