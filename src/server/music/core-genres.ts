import { musicGenres, type MusicGenre } from "../../utils/music-genres";

// Map close variants only. A tag like "trap" or "singer-songwriter" does
// not supply enough evidence to classify an album by itself.
export const coreGenreTags: Record<string, MusicGenre> = Object.fromEntries([
  ...musicGenres.map(({ id }) => [id, id] as const),
  ["hip-hop", "hip hop"],
  ["hiphop", "hip hop"],
  ["rap", "hip hop"],
  ["r&b", "r&b & soul"],
  ["rnb", "r&b & soul"],
  ["rhythm and blues", "r&b & soul"],
  ["soul", "r&b & soul"],
  ["neo soul", "r&b & soul"],
  ["neo-soul", "r&b & soul"],
  ["contemporary r&b", "r&b & soul"],
  ["indie-rock", "indie rock"],
  ["electronica", "electronic"],
  ["shoe gaze", "shoegaze"],
] as const);
