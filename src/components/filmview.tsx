import Image from "next/image";
import type { RouterOutputs } from "~/utils/api";
import Link from "next/link";

type Film = RouterOutputs["movie"]["getAllByMinimumRating"][number];
export const FilmView = ({ onEditGenre, ...film }: Film & { onEditGenre?: () => void }) => {
  const posterImageUrl = film.poster_image_url
    ? film.poster_image_url
    : "/empty-poster.png";

  return (
    <div className="relative col-span-4 sm:col-span-3 lg:col-span-2"
      onContextMenu={onEditGenre && ((event) => {
        event.preventDefault();
        onEditGenre();
      })}>
      <Link href={film.letterboxd_url} rel="noopener noreferrer" target="_blank">
        <Image
          src={posterImageUrl}
          alt={film.title}
          width={130}
          height={195}
          sizes="130px"
          className="-mt-5"
        />
      </Link>
      {onEditGenre && (
        <button type="button" aria-label={`Edit genre for ${film.title}`} title="Edit genre"
          className="absolute -top-4 right-1 rounded-full bg-white/90 px-2 py-0.5 text-sm leading-5 text-neutral-800 shadow-sm [@media(hover:hover)]:pointer-events-none [@media(hover:hover)]:opacity-0 focus-visible:opacity-100"
          onClick={onEditGenre}>
          <span aria-hidden="true">⋯</span>
        </button>
      )}
    </div>
  );
};
