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
  {
    artist: "Mariachi de la Ciudad de Mexico",
    albums: ["Sabes una Cosa... Gracias Mamá"],
    genre: "folk",
  },
];

export const albumIdentity = (artist: string, album: string) =>
  JSON.stringify([artist.trim().toLowerCase(), album.trim().toLowerCase()]);

const reviewedGenres = new Map(corrections.flatMap(({ artist, albums, genre }) =>
  albums.map(album => [albumIdentity(artist, album), genre] as const),
));

const reviewedSoundtracks = new Map<string, MusicGenre>([
  [albumIdentity("Mikis Theodorakis", "Serpico"), "soundtrack"],
  [albumIdentity("Angelo Badalamenti", "Twin Peaks: Season Two Music and More"), "soundtrack"],
  [albumIdentity("Chai Bhatana", "Metaphors - Selected Soundworks from the Cinema of Apichatpong Weerasethakul"), "soundtrack"],
  [albumIdentity("Stevie Wonder", "Journey Through the Secret Life of Plants"), "r&b & soul"],
  [albumIdentity("Pink Floyd", "More (original film soundtrack)"), "rock"],
  [albumIdentity("Bob Dylan", "Pat Garrett & Billy the Kid (Remastered) [Soundtrack from the Motion Picture]"), "folk"],
  [albumIdentity("Curtis Mayfield", "Superfly (Soundtrack from the Motion Picture)"), "r&b & soul"],
  [albumIdentity("Vince Guaraldi Trio", "A Charlie Brown Christmas (Original 1965 TV Soundtrack) [2022 Mix]"), "jazz"],
  [albumIdentity("Roy Ayers", "Coffy (Soundtrack from the Motion Picture)"), "r&b & soul"],
  [albumIdentity("Piero Piccioni", "Colpo rovente (Original Motion Picture Sountrack)"), "jazz"],
  [albumIdentity("Tangerine Dream", "Sorcerer (Music From The Original Motion Picture Soundtrack)"), "electronic"],
  [albumIdentity("Rodriguez", "Searching for Sugar Man (Original Motion Picture Soundtrack)"), "folk"],
]);

const reviewedScoreTitles = new Set([
  "kajillionaire (original motion picture soundtrack)",
  "oppenheimer (original motion picture soundtrack)",
  "synecdoche, new york (original motion picture soundtrack)",
  "la planète sauvage (original motion picture soundtrack)",
  "coraline (original motion picture soundtrack)",
  "drive my car original soundtrack",
  "minari (original motion picture soundtrack)",
  "the thin red line (original motion picture soundtrack)",
]);

// An undefined result identifies a soundtrack whose musical style can supply its primary genre.
function soundtrackGenre(artist: string, album: string, appleGenre?: string | null) {
  const reviewed = reviewedSoundtracks.get(albumIdentity(artist, album));
  if (reviewed) return reviewed;
  const title = album.trim().toLowerCase();
  const label = appleGenre?.trim().toLowerCase() ?? "";
  if (artist.trim().toLowerCase() === "sound effects library" || /\bsound effects\b/.test(title)) return null;
  if (title === "the harder they come (original motion picture soundtrack)") return "reggae";
  if (reviewedScoreTitles.has(title) || /\boriginal (?:\w+ ){0,3}score\b/.test(title) ||
      label === "original score") return "soundtrack";
  if (["soundtrack", "soundtracks"].includes(label) ||
      /\((?:music from the )?soundtrack(?: \d+)?\)$/.test(title) ||
      /\b(?:original (?:[\w-]+ ){0,4}sound?track|(?:short film|motion picture|movie|series|video game|tv) sound?track|sound?track (?:from|recording)|colonna sonora|music from (?:and inspired by )?the (?:motion picture|movie|film|(?:hbo|netflix) (?:original )?(?:series|film)))\b/.test(title) ||
      /\bsound?track\s*$/.test(title) ||
      /\bblack panther the album music from and inspired by\b/.test(title)) return undefined;
  return null;
}

const appleGenres = new Map<string, MusicGenre>([
  ["alternative", "rock"], ["rock", "rock"], ["alternative rock", "rock"],
  ["hard rock", "rock"], ["indie rock", "rock"], ["hip-hop/rap", "hip hop"],
  ["hip hop", "hip hop"], ["folk", "folk"], ["traditional folk", "folk"],
  ["r&b/soul", "r&b & soul"], ["soul", "r&b & soul"], ["electronic", "electronic"],
  ["electronica", "electronic"], ["dance", "electronic"], ["house", "electronic"], ["techno", "electronic"],
  ["pop", "pop"], ["indie pop", "pop"], ["alternative rap", "hip hop"], ["rap", "hip hop"],
  ["punk", "rock"], ["alternative folk", "folk"], ["mariachi", "folk"],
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
  const soundtrack = soundtrackGenre(artist, name, appleGenre);
  const genre = soundtrack ?? albumGenre(artist, name, inferred, appleGenre);
  const primary = genre === "shoegaze" ? "rock" : genre ?? (soundtrack !== null ? "soundtrack" : null);
  const additional: MusicGenre[] = genre === "shoegaze" ? ["shoegaze"] : [];
  if (soundtrack !== null && primary !== "soundtrack") additional.push("soundtrack");
  return { primary, additional };
}
