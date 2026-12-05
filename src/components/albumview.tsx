import Image from "next/image";
import type { RouterOutputs } from "~/utils/api";
import Link from "next/link";
import { useState } from "react";

type Album = RouterOutputs["music"]["getMostListenedToAlbums"][0];
const estimatedTime = (milliseconds: number | null) => {
  if (milliseconds === null) return "Time unavailable";
  const minutes = Math.round(milliseconds / 60000);
  if (minutes < 1) return "<1 min";
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
};

export const AlbumView = (props: Album & {
  listening?: { milliseconds: number | null; matchedPlays: number };
}) => {
  const album = props;
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const albumCoverUrl =
    album.imageUrl && failedSource !== album.imageUrl
      ? album.imageUrl
      : "/empty-poster.png";

  return (
    <div key={album.url} className="relative col-span-4 sm:col-span-3">
      <Link href={album.url} rel="noopener noreferrer" target="_blank">
        <Image
          src={albumCoverUrl}
          alt="Album cover"
          unoptimized
          onError={() => setFailedSource(album.imageUrl)}
          sizes="100vw"
          style={{
            width: "100%",
            height: "auto",
            aspectRatio: "1 / 1",
            objectFit: "cover",
          }}
          width={200}
          height={200}
        />
      </Link>
      <div>
        <p className="opacity-88 line-clamp-1 pt-1 text-xs leading-4 text-black">
          {album.name}
        </p>
        <p className="opacity-56 pt-0005 line-clamp-1 text-xs leading-4 text-black">
          {album.artist}
        </p>
        <p className="opacity-88 pt-0005 opacity-56 text-xs text-black">
          {album.listening ? estimatedTime(album.listening.milliseconds) : `${album.playcount} Song Plays`}
        </p>
        {typeof album.listening?.milliseconds === "number" && album.listening.matchedPlays < Number(album.playcount) && (
          <p className="text-xs leading-4 text-neutral-600">
            {album.listening.matchedPlays} of {album.playcount} plays timed
          </p>
        )}
      </div>
    </div>
  );
};
