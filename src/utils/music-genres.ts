export const musicGenres = [
  { id: "indie rock", label: "Indie rock" },
  { id: "hip hop", label: "Hip hop" },
  { id: "folk", label: "Folk" },
  { id: "r&b & soul", label: "R&B & soul" },
  { id: "electronic", label: "Electronic" },
  { id: "rock", label: "Rock" },
  { id: "pop", label: "Pop" },
  { id: "shoegaze", label: "Shoegaze" },
  { id: "jazz", label: "Jazz" },
  { id: "country", label: "Country" },
] as const;

export type MusicGenre = (typeof musicGenres)[number]["id"];
