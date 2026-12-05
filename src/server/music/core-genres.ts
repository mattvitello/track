import { musicGenres, type MusicGenre } from "../../utils/music-genres";

// Map close variants and clear subgenres to the visible core genres.
// Broad descriptors such as "singer-songwriter" are ignored.
export const coreGenreTags: Record<string, MusicGenre> = Object.fromEntries([
  ...musicGenres.map(({ id }) => [id, id] as const),
  ["hip-hop", "hip hop"],
  ["hiphop", "hip hop"],
  ["rap", "hip hop"],
  ["trap", "hip hop"],
  ["r&b", "r&b & soul"],
  ["rnb", "r&b & soul"],
  ["rhythm and blues", "r&b & soul"],
  ["soul", "r&b & soul"],
  ["neo soul", "r&b & soul"],
  ["neo-soul", "r&b & soul"],
  ["contemporary r&b", "r&b & soul"],
  ["indie rock", "rock"],
  ["indie-rock", "rock"],
  ["alternative rock", "rock"],
  ["alternative/indie rock", "rock"],
  ["electronica", "electronic"],
  ["shoe gaze", "shoegaze"],
] as const);
