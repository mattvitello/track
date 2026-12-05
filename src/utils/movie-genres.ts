export const movieGenres = [
  "action", "adventure", "animation", "comedy", "crime", "documentary", "drama",
  "fantasy", "history", "horror", "music", "mystery", "romance", "science fiction",
  "thriller", "war", "western",
] as const;

export type MovieGenre = (typeof movieGenres)[number];

export function movieGenreLabel(genre: MovieGenre) {
  return genre === "science fiction" ? "Sci-fi" : genre[0]?.toUpperCase() + genre.slice(1);
}
