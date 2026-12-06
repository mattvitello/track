export const musicGenres = [
  { id: "rock", label: "Rock" },
  { id: "hip hop", label: "Hip hop" },
  { id: "folk", label: "Folk" },
  { id: "r&b & soul", label: "R&B & soul" },
  { id: "electronic", label: "Electronic" },
  { id: "pop", label: "Pop" },
  { id: "jazz", label: "Jazz" },
  { id: "country", label: "Country" },
  { id: "reggae", label: "Reggae" },
  { id: "classical", label: "Classical" },
  { id: "soundtrack", label: "Soundtrack" },
  { id: "shoegaze", label: "Shoegaze" },
] as const;

export type MusicGenre = (typeof musicGenres)[number]["id"];
