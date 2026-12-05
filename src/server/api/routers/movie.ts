import { z } from "zod";
import {
  createTRPCRouter,
  publicProcedure,
  protectedZapierAuthenticatedProcedure,
  protectedIpProcedure,
} from "~/server/api/trpc";
import { cachedQuery, invalidateQueries } from "~/server/query-cache";
import { revalidateCatalog } from "~/server/revalidate-catalog";
import { fetchLetterboxdGenres } from "~/server/movie/genres";
import { movieGenres } from "~/utils/movie-genres";

export const movieRouter = createTRPCRouter({
  setPrimaryGenre: protectedIpProcedure
    .input(z.object({ id: z.string().min(1), genre: z.enum(movieGenres).nullable() }))
    .mutation(async ({ ctx, input }) => {
      const movie = await ctx.prisma.movie.update({
        where: { id: input.id },
        data: { manual_primary_genre: input.genre },
      });
      invalidateQueries("movie:");
      await revalidateCatalog(ctx, "movies");
      return movie;
    }),

  getByLetterboxdId: publicProcedure
    .input(z.object({ letterboxdId: z.string() }))
    .query(({ ctx, input }) => {
      return ctx.prisma.movie.findFirst({
        where: {
          letterboxd_id: input.letterboxdId,
        },
      });
    }),

  getCount: publicProcedure.query(({ ctx }) => {
    return ctx.prisma.movie.count();
  }),

  getCountWhereRated: publicProcedure.query(({ ctx }) => {
    return ctx.prisma.movie.count({
      where: {
        my_rating: {
          not: null,
        },
      },
    });
  }),

  getAllByMinimumRating: publicProcedure
    .input(z.object({ rating: z.number() }))
    .query(({ ctx, input }) =>
      cachedQuery(`movie:rating:${input.rating}`, () =>
        ctx.prisma.movie.findMany({
          where: {
            my_rating: {
              gte: input.rating,
            },
          },
          orderBy: {
            my_rating: "desc",
          },
        })
      )
    ),

  getByMinimumRatingAndWatchedYear: publicProcedure
    .input(z.object({ rating: z.number(), year: z.number() }))
    .query(({ ctx, input }) =>
      cachedQuery(`movie:rating:${input.rating}:year:${input.year}`, () => {
        const startDate = new Date(`${input.year}-01-01T00:00:00Z`);
        const endDate = new Date(`${input.year + 1}-01-01T00:00:00Z`);

        return ctx.prisma.movie.findMany({
          where: {
            my_rating: {
              gte: input.rating,
            },
            watched_at: {
              gte: startDate,
              lt: endDate,
            },
          },
          orderBy: {
            my_rating: "desc",
          },
        });
      })
    ),

  create: protectedZapierAuthenticatedProcedure
    .input(
      z.object({
        title: z.string(),
        myRating: z.number().nullable(),
        posterImageUrl: z.string().nullable(),
        letterboxdUrl: z.string(),
        releaseYear: z.number(),
        watchedAt: z.date(),
        letterboxdId: z.string(),
      })
    )
    .query(async ({ ctx, input }) => {
      const catalog = await fetchLetterboxdGenres(input.letterboxdUrl).catch(() => null);
      const movie = await ctx.prisma.movie.create({
        data: {
          title: input.title,
          my_rating: input.myRating,
          my_review: null,
          poster_image_url: input.posterImageUrl,
          letterboxd_url: input.letterboxdUrl,
          release_year: input.releaseYear,
          watched_at: input.watchedAt,
          letterboxd_id: input.letterboxdId,
          ...(catalog && {
            catalog_genres: catalog.genres,
            catalog_primary_genre: catalog.primary,
            genres_checked_at: new Date(),
          }),
        },
      });
      invalidateQueries("movie:");
      await revalidateCatalog(ctx, "movies");
      return movie;
    }),

  update: protectedZapierAuthenticatedProcedure
    .input(
      z.object({
        id: z.string(),
        myRating: z.number().nullable(),
      })
    )
    .query(async ({ ctx, input }) => {
      const movie = await ctx.prisma.movie.update({
        where: {
          id: input.id,
        },
        data: {
          my_rating: input.myRating,
        },
      });
      invalidateQueries("movie:");
      await revalidateCatalog(ctx, "movies");
      return movie;
    }),
});
