import { type MovieGenre, movieGenres } from "../../utils/movie-genres";

// Letterboxd lists genres alphabetically. Prefer more specific styles to broad
// tags such as Drama. An explicit edit can replace this inference.
const preferredGenres: readonly MovieGenre[] = [
  "documentary", "animation", "horror", "science fiction", "action",
  "thriller", "drama",
];

const broaderGenres: ReadonlyMap<string, MovieGenre> = new Map([
  ["war", "drama"], ["western", "action"], ["music", "drama"],
  ["history", "drama"], ["crime", "thriller"], ["adventure", "action"],
  ["romance", "drama"], ["fantasy", "drama"], ["mystery", "thriller"],
]);

// These films have mixed catalog tags. Their primary genre was reviewed by title.
const reviewedGenres: ReadonlyMap<string, MovieGenre> = new Map([
  ["being-john-malkovich", "comedy"],
  ["donnie-darko", "science fiction"],
  ["jojo-rabbit", "comedy"],
  ["official-competition", "comedy"],
  ["the-invite-2026", "comedy"],
  ["the-kid-detective", "thriller"],
  ["triangle-of-sadness", "comedy"],
]);

export function primaryMovieGenre(genres: readonly string[], letterboxdId?: string) {
  const reviewed = letterboxdId ? reviewedGenres.get(letterboxdId) : undefined;
  if (reviewed) return reviewed;
  return preferredGenres.find(genre => genres.includes(genre))
    ?? genres.map(genre => broaderGenres.get(genre)).find(genre => genre !== undefined)
    ?? (genres.includes("comedy") ? "comedy" : null);
}

export function parseLetterboxdGenres(html: string, letterboxdId?: string) {
  const seen = new Set(Array.from(html.matchAll(/href=["']\/films\/genre\/([a-z-]+)\/["']/g),
    match => match[1]?.replace(/-/g, " ") ?? ""));
  const genres = [...movieGenres, ...broaderGenres.keys()].filter(genre => seen.has(genre)).sort();
  return { genres, primary: primaryMovieGenre(genres, letterboxdId) };
}

export async function fetchLetterboxdGenres(url: string) {
  // Follow only the site's short links and public film pages.
  let next = new URL(url);
  for (let redirects = 0; redirects <= 4; redirects++) {
    if (next.username || next.password || (!(next.origin === "https://boxd.it" && /^\/[A-Za-z0-9]+\/?$/.test(next.pathname)) &&
        !(next.origin === "https://letterboxd.com" && /^\/film\/[\w-]+\/?$/.test(next.pathname)))) {
      throw new Error("Unexpected Letterboxd film URL.");
    }
    const response = await fetch(next, {
      redirect: "manual",
      headers: { "User-Agent": "Track/1.0 (https://track.mattvitello.com)" },
      signal: AbortSignal.timeout(4000),
    });
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location");
      if (!location) break;
      next = new URL(location, next);
      continue;
    }
    if (response.status === 404 || response.status === 410) return { genres: [], primary: null };
    if (!response.ok) throw new Error(`Letterboxd returned HTTP ${response.status}.`);
    if (next.origin !== "https://letterboxd.com") break;
    const html = await response.text();
    if (!/<body[^>]+data-type=["']film["']/.test(html)) {
      throw new Error("Letterboxd did not return a film page.");
    }
    return parseLetterboxdGenres(html, next.pathname.split("/")[2]);
  }
  throw new Error("Could not resolve the Letterboxd film page.");
}
