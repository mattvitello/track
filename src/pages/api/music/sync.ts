import type { NextApiRequest, NextApiResponse } from "next";
import { prisma } from "~/server/db";
import { syncMusicHistory, SyncBusy } from "~/server/music/sync";
import { invalidateQueries } from "~/server/query-cache";
import { revalidateCatalog } from "~/server/revalidate-catalog";
import { isMusicCronAuthorized } from "~/server/music/cron-auth";

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader("Cache-Control", "private, no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed" });
  }
  if (!isMusicCronAuthorized(req.headers.authorization, process.env.CRON_SECRET)) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  try {
    const result = await syncMusicHistory(prisma, { mode: "daily", deadline: Date.now() + 45000 });
    if (result.windows) {
      invalidateQueries("music:");
      await revalidateCatalog({ revalidateCatalog: path => res.revalidate(path) }, "music");
    }
    return res.status(result.status === "needs_import" ? 409 : 200).json(result);
  } catch (error) {
    if (error instanceof SyncBusy) return res.status(409).json({ error: "Another music sync is running" });
    console.error("Music sync failed; see music:status for its safe error summary.");
    return res.status(502).json({ error: "Music sync failed; saved history was retained" });
  }
}
