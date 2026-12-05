export const musicGenres = [
  { id: "pop", label: "Pop" },
  { id: "jazz", label: "Jazz" },
  { id: "country", label: "Country" },
  { id: "folk", label: "Folk" },
  { id: "indie rock", label: "Indie Rock" },
  { id: "hip hop", label: "Hip hop" },
  { id: "r&b & soul", label: "R&B & soul" },
  { id: "rock", label: "Rock" },
  { id: "electronic", label: "Electronic" },
  { id: "shoegaze", label: "Shoegaze" },
] as const;

export type MusicGenre = (typeof musicGenres)[number]["id"];
