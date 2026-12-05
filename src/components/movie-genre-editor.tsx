import { useEffect, useRef, useState } from "react";
import { api, type RouterOutputs } from "~/utils/api";
import { movieGenres, movieGenreLabel, type MovieGenre } from "~/utils/movie-genres";

type Film = RouterOutputs["movie"]["getAllByMinimumRating"][number];

export function MovieGenreEditor({ film, onClose, onSaved }: {
  film: Film;
  onClose: () => void;
  onSaved: (film: Film) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [genre, setGenre] = useState(film.manual_primary_genre ?? film.catalog_primary_genre ?? "");
  const save = api.movie.setPrimaryGenre.useMutation({ onSuccess: onSaved });

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="edit-movie-genre" className="w-[calc(100%-2rem)] max-w-md rounded-xl p-5 shadow-xl backdrop:bg-black/30"
      onCancel={(event) => { event.preventDefault(); if (!save.isLoading) onClose(); }}>
      <h2 id="edit-movie-genre" className="font-medium">Edit primary genre</h2>
      <p className="mt-1 text-sm text-neutral-600">{film.title} · {film.release_year}</p>
      <form onSubmit={(event) => {
        event.preventDefault();
        if (genre) save.mutate({ id: film.id, genre: genre as MovieGenre });
      }}>
        <label className="mt-5 block text-sm font-medium">
          Primary genre
          <select className="mt-2 block w-full rounded-md border border-neutral-300 bg-white p-2 font-normal"
            value={genre} onChange={event => setGenre(event.target.value)} disabled={save.isLoading}>
            <option value="" disabled>Choose a genre</option>
            {movieGenres.map(value => <option key={value} value={value}>{movieGenreLabel(value)}</option>)}
          </select>
        </label>
        {!!film.catalog_genres?.length && (
          <p className="mt-3 text-sm text-neutral-600">
            Letterboxd genres · {movieGenres.filter(value => film.catalog_genres.includes(value)).map(movieGenreLabel).join(", ")}
          </p>
        )}
        {save.isError && <p role="alert" className="mt-4 text-sm text-red-700">{save.error.message}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
          {film.manual_primary_genre && (
            <button type="button" className="mr-auto rounded px-2 py-1 text-sm hover:bg-neutral-100"
              onClick={() => save.mutate({ id: film.id, genre: null })} disabled={save.isLoading}>
              Reset to automatic
            </button>
          )}
          <button type="button" className="rounded px-2 py-1 text-sm hover:bg-neutral-100" onClick={onClose} disabled={save.isLoading}>Cancel</button>
          <button className="rounded-md bg-neutral-800 px-3 py-1.5 text-sm text-white disabled:opacity-50" disabled={!genre || save.isLoading}>
            {save.isLoading ? "Saving…" : "Save genre"}
          </button>
        </div>
      </form>
    </dialog>
  );
}
