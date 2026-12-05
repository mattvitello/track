-- CreateTable
CREATE TABLE "music_metadata" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "artist" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "mbid" TEXT,
    "duration_ms" INTEGER,
    "release_date" TEXT,
    "genres" TEXT[],
    "sources" JSONB NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "music_metadata_pkey" PRIMARY KEY ("id")
);


-- Resolve metadata without updating historical play rows. The view always
-- includes new plays from the daily sync.
CREATE VIEW music_play_metadata_keys AS
SELECT id, account, artist, track, album, played_at,
       CASE WHEN track_mbid ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
            THEN 'recording:' || lower(track_mbid)
            ELSE 'recording:' || md5(jsonb_build_array(lower(btrim(artist)), lower(btrim(track)))::text) END AS recording_key,
       CASE WHEN btrim(album) = '' THEN NULL
            WHEN album_mbid ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
            THEN 'album:' || lower(album_mbid)
            ELSE 'album:' || md5(jsonb_build_array(lower(btrim(artist)), lower(btrim(album)))::text) END AS album_key,
       track_mbid, album_mbid
FROM music_play;

CREATE VIEW music_play_enriched AS
SELECT p.*, r.duration_ms, r.release_date AS recording_first_release_date,
       a.release_date AS album_first_release_date,
       COALESCE(NULLIF(r.genres, ARRAY[]::text[]), NULLIF(a.genres, ARRAY[]::text[]), ARRAY[]::text[]) AS genres,
       CASE WHEN cardinality(r.genres) > 0 THEN 'recording'
            WHEN cardinality(a.genres) > 0 THEN 'album' END AS genre_level,
       r.sources AS recording_metadata_sources, a.sources AS album_metadata_sources
FROM music_play_metadata_keys p
LEFT JOIN music_metadata r ON r.id = p.recording_key
LEFT JOIN music_metadata a ON a.id = p.album_key;
