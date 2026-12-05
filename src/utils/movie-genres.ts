export const movieGenres = [
  "drama", "horror", "science fiction", "romance", "comedy", "thriller",
  "documentary", "action", "animation", "fantasy", "mystery",
] as const;

export type MovieGenre = (typeof movieGenres)[number];

export function movieGenreLabel(genre: MovieGenre) {
  return genre === "science fiction" ? "Sci-fi" : genre[0]?.toUpperCase() + genre.slice(1);
}
