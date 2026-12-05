import { z } from "zod";
import { createTRPCRouter, protectedIpProcedure, publicProcedure } from "~/server/api/trpc";
import axios from "axios";
import { type TopAlbumsResponse } from "~/server/api/models/topalbumsresponse";
import { type WeeklyAlbumChartResponse } from "~/server/api/models/weeklyalbumchartresponse";
import { buildLastFmUrl } from "~/server/music/lastfm";
import { getAlbumCoverUrls } from "~/server/music/covers";
import { cachedQuery } from "~/server/query-cache";
import { getStoredAlbumChart } from "~/server/music/charts";
import { albumGenreKey, getAlbumGenres, getListeningAlbumRanking } from "~/server/music/listening-albums";
import { musicGenres, type MusicGenre } from "~/utils/music-genres";

const genreIds = musicGenres.map(genre => genre.id) as [MusicGenre, ...MusicGenre[]];

const albumGenreInput = z.object({ artist: z.string().trim().min(1).max(500), name: z.string().trim().min(1).max(1000) });
const albumGenreSelection = z.object({
  primary: z.enum(genreIds).refine(genre => genre !== "shoegaze", "Choose Shoegaze as an additional genre.").nullable(),
  additional: z.array(z.enum(genreIds)).max(genreIds.length),
});

export const musicRouter = createTRPCRouter({
  getAlbumGenres: protectedIpProcedure
    .input(albumGenreInput)
    .query(({ ctx, input }) => getAlbumGenres(ctx.prisma, input)),

  setAlbumGenres: protectedIpProcedure
    .input(albumGenreInput.extend({ genres: albumGenreSelection.nullable() }))
    .mutation(async ({ ctx, input }) => {
      const key = albumGenreKey(input);
      const selection = input.genres;
      if (!selection) {
        await ctx.prisma.music_album_genre_override.deleteMany({ where: key });
      } else {
        const genres = {
          primary_genre: selection.primary,
          extra_genres: [...new Set(selection.additional)].filter(genre => genre !== selection.primary),
        };
        await ctx.prisma.music_album_genre_override.upsert({
          where: { account_artist_key_album_name_key: key },
          create: { ...key, ...genres },
          update: genres,
        });
      }
    }),

  getAlbumRanking: publicProcedure
    .input(z.object({
      year: z.number().int().min(2022).max(2100).optional(),
      order: z.enum(["plays", "time"]),
      genreRevision: z.string().uuid().optional(),
      genre: z.union([z.enum(genreIds), z.literal("indie rock")])
        .transform(genre => genre === "indie rock" ? "rock" : genre)
        .optional(),
    }))
    .query(async ({ ctx, input }) => {
      const albums = await getListeningAlbumRanking(ctx.prisma, input);
      return getAlbumCoverUrls(ctx.prisma, albums);
    }),

  getMostListenedToAlbums: publicProcedure
    .input(z.object({ limit: z.number().int().min(1).max(100) }))
    .query(({ ctx, input }) =>
      cachedQuery(
        `music:all:${input.limit}`,
        async () => {
          const stored = await getStoredAlbumChart(ctx.prisma, input.limit);
          if (stored !== null) return getAlbumCoverUrls(ctx.prisma, stored);
          const topAlbumsResponse = await axios.get<TopAlbumsResponse>(
            buildLastFmUrl({ method: "user.gettopalbums", limit: input.limit }),
            { timeout: 8000 }
          );

          const albums = topAlbumsResponse.data.topalbums.album.map((album) => {
            return {
              artist: album.artist.name,
              name: album.name,
              imageUrl: album.image[3] ? album.image[3]["#text"] : "",
              playcount: album.playcount,
              url: album.url,
            };
          });
          return getAlbumCoverUrls(ctx.prisma, albums);
        },
        5 * 60 * 1000
      )
    ),

  getMostListenedToAlbumsByYear: publicProcedure
    .input(
      z.object({
        limit: z.number().int().min(1).max(100),
        year: z.number().int().min(2022).max(2100),
      })
    )
    .query(({ ctx, input }) =>
      cachedQuery(
        `music:${input.year}:${input.limit}`,
        async () => {
          const stored = await getStoredAlbumChart(ctx.prisma, input.limit, input.year);
          if (stored !== null) return getAlbumCoverUrls(ctx.prisma, stored);
          const startDate = new Date(`${input.year}-01-01T00:00:00Z`);
          const startDateAsUnixTimestamp = Math.round(
            startDate.getTime() / 1000
          );

          const endDate = new Date(`${input.year + 1}-01-01T00:00:00Z`);
          const endDateAsUnixTimestamp = Math.round(endDate.getTime() / 1000);

          const topAlbumsOfYear = (
            await axios.get<WeeklyAlbumChartResponse>(
              buildLastFmUrl({
                method: "user.getweeklyalbumchart",
                from: startDateAsUnixTimestamp,
                to: endDateAsUnixTimestamp,
              }),
              { timeout: 8000 }
            )
          ).data.weeklyalbumchart.album.slice(0, input.limit);

          const albums = topAlbumsOfYear.map((album) => ({
            artist: album.artist["#text"],
            name: album.name,
            playcount: album.playcount,
            url: album.url,
          }));
          return getAlbumCoverUrls(ctx.prisma, albums);
        },
        5 * 60 * 1000
      )
    ),
});
