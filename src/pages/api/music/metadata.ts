import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "~/server/db";
import { isMusicCronAuthorized } from "~/server/music/cron-auth";
import { backfillMusicMetadata, MetadataPaused } from "~/server/music/metadata";
import { auditAppleAlbumGenres } from "~/server/music/apple-album-genres";
import { invalidateQueries } from "~/server/query-cache";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isMusicCronAuthorized(req.headers.authorization, process.env.CRON_SECRET)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  const started = Date.now();
  const results = [];
  for (const source of ["lastfm", "musicbrainz"] as const) {
    try {
      const result = await backfillMusicMetadata(prisma, { source, limit: 24, deadline: Date.now() + 17000 });
      results.push({ source, ...result });
    } catch (error) {
      if (!(error instanceof MetadataPaused)) console.error("Music metadata refresh failed for " + source);
      results.push({ source, pending: true });
    }
  }
  try {
    const result = await auditAppleAlbumGenres(prisma, {
      limit: 10, taggedOnly: false, durations: true, deadline: started + 52000,
    });
    results.push({ source: "apple", ...result });
  } catch {
    console.error("Music metadata refresh failed for Apple catalog");
    results.push({ source: "apple", pending: true });
  }
  invalidateQueries("music:");
  return res.status(200).json(results);
}
