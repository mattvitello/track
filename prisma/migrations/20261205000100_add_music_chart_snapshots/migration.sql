CREATE TABLE "music_chart" (
    "account" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "albums" JSONB NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "music_chart_pkey" PRIMARY KEY ("account", "year")
);
