import type { MusicGenre } from "../../utils/music-genres";
import { coreGenreTags } from "./core-genres";

type GenreCorrection = {
  artist: string;
  albums: readonly string[];
  genre: MusicGenre;
};

// Reviewed classifications take precedence over source tags for these releases.
const corrections: GenreCorrection[] = [
  {
    artist: "Turnstile",
    albums: ["Never Enough"],
    genre: "rock",
  },
  {
    artist: "Radiohead",
    albums: ["Kid A"],
    genre: "rock",
  },
  {
    artist: "Elliott Smith",
    albums: [
      "Roman Candle", "Elliott Smith", "Either/Or", "Either/Or: Expanded Edition",
      "XO", "Figure 8", "From a Basement on the Hill", "New Moon",
    ],
    genre: "rock",
  },
  {
    artist: "Alex G",
    albums: ["House of Sugar", "RACE"],
    genre: "rock",
  },
  {
    artist: "Songs: Ohia",
    albums: ["Magnolia Electric Co.", "Magnolia Electric Co. (Deluxe Edition)"],
    genre: "folk",
  },
  {
    artist: "Arthur Russell",
    albums: ["Love Is Overtaking Me", "Love Is Overtaking Me (Redux)"],
    genre: "folk",
  },
  {
    artist: "Olivia Rodrigo",
    albums: ["GUTS", "GUTS (spilled)"],
    genre: "pop",
  },
  {
    artist: "Drake",
    albums: ["Honestly, Nevermind"],
    genre: "electronic",
  },
  {
    artist: "Bon Iver",
    albums: ["22, a Million"],
    genre: "electronic",
  },
  {
    artist: "Bon Iver",
    albums: ["SABLE, - EP"],
    genre: "folk",
  },
  {
    artist: "Drake",
    albums: ["Her Loss"],
    genre: "hip hop",
  },
];

export const albumIdentity = (artist: string, album: string) =>
  JSON.stringify([artist.trim().toLowerCase(), album.trim().toLowerCase()]);

const reviewedGenres = new Map(corrections.flatMap(({ artist, albums, genre }) =>
  albums.map(album => [albumIdentity(artist, album), genre] as const),
));

const appleGenres = new Map<string, MusicGenre>([
  ["alternative", "rock"], ["rock", "rock"], ["alternative rock", "rock"],
  ["hard rock", "rock"], ["indie rock", "rock"], ["hip-hop/rap", "hip hop"],
  ["hip hop", "hip hop"], ["folk", "folk"], ["traditional folk", "folk"],
  ["r&b/soul", "r&b & soul"], ["soul", "r&b & soul"], ["electronic", "electronic"],
  ["electronica", "electronic"], ["dance", "electronic"], ["house", "electronic"], ["techno", "electronic"],
  ["pop", "pop"], ["indie pop", "pop"], ["alternative rap", "hip hop"], ["rap", "hip hop"],
  ["punk", "rock"], ["alternative folk", "folk"],
  ["shoegaze", "shoegaze"], ["jazz", "jazz"], ["country", "country"],
]);

export function albumGenre(
  artist: string,
  album: string,
  inferred: MusicGenre | null,
  appleGenre?: string | null,
) {
  const reviewed = reviewedGenres.get(albumIdentity(artist, album));
  if (reviewed) return reviewed;
  const label = appleGenre?.trim().toLowerCase() ?? "";
  const mapped = Object.hasOwn(coreGenreTags, label) ? coreGenreTags[label] : undefined;
  const primary = appleGenres.get(label) ?? (mapped === "reggae" || mapped === "classical" ? mapped : undefined);
  if (primary === "rock" && inferred === "shoegaze") return "shoegaze";
  return primary ?? inferred;
}

export type AlbumGenres = { primary: MusicGenre | null; additional: MusicGenre[] };

export function automaticAlbumGenres(
  artist: string, name: string, inferred: MusicGenre | null, appleGenre?: string | null,
): AlbumGenres {
  const genre = albumGenre(artist, name, inferred, appleGenre);
  return genre === "shoegaze"
    ? { primary: "rock", additional: ["shoegaze"] }
    : { primary: genre, additional: [] };
}
