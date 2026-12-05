import type { MusicGenre } from "../../utils/music-genres";

type GenreCorrection = {
  artist: string;
  albums: readonly string[];
  genre: MusicGenre;
};

// Reviewed classifications take precedence over source tags for these releases.
const corrections: GenreCorrection[] = [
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

export function albumGenre(artist: string, album: string, inferred: MusicGenre | null) {
  return reviewedGenres.get(albumIdentity(artist, album)) ?? inferred;
}
