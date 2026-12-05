export const movieGenres = [
  "drama", "science fiction", "horror", "thriller", "documentary", "action",
  "comedy", "animation",
] as const;

export type MovieGenre = (typeof movieGenres)[number];

export function movieGenreLabel(genre: MovieGenre) {
  return genre === "science fiction" ? "Sci-fi" : genre[0]?.toUpperCase() + genre.slice(1);
}
