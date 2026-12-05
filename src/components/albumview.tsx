import Image from "next/image";
import type { RouterOutputs } from "~/utils/api";
import Link from "next/link";
import { useState } from "react";

type Album = RouterOutputs["music"]["getMostListenedToAlbums"][0];
const estimatedTime = (milliseconds: number | null) => {
  if (milliseconds === null) return "Time unavailable";
  const hours = (milliseconds / 3_600_000).toFixed(1);
  return hours === "0.0" && milliseconds > 0 ? "<0.1 hours" : `${hours} hours`;
};

export const AlbumView = (props: Album & {
  onEditGenres?: () => void;
  listening?: { milliseconds: number | null; matchedPlays: number };
}) => {
  const album = props;
  const [failedSource, setFailedSource] = useState<string | null>(null);
  const albumCoverUrl =
    album.imageUrl && failedSource !== album.imageUrl
      ? album.imageUrl
      : "/empty-poster.png";

  return (
    <div key={album.url} className="relative col-span-4 sm:col-span-3"
      onContextMenu={props.onEditGenres && ((event) => {
        event.preventDefault();
        props.onEditGenres?.();
      })}>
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
      {props.onEditGenres && (
        <button type="button" aria-label={`Edit genres for ${album.name}`} title="Edit genres"
          className="absolute right-1 top-1 rounded-full bg-white/90 px-2 py-0.5 text-sm leading-5 text-neutral-800 shadow-sm [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 focus-visible:opacity-100"
          onClick={props.onEditGenres}>
          <span aria-hidden="true">⋯</span>
        </button>
      )}
      <div>
        <p className="opacity-88 line-clamp-1 pt-1 text-xs leading-4 text-black">
          {album.name}
        </p>
        <p className="opacity-56 pt-0005 line-clamp-1 text-xs leading-4 text-black">
          {album.artist}
        </p>
        <p className="opacity-88 pt-0005 opacity-56 text-xs text-black">
          {album.listening ? estimatedTime(album.listening.milliseconds) : `${album.playcount} song plays`}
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
