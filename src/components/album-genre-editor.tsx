import { useEffect, useRef, useState } from "react";
import { api, type RouterInputs, type RouterOutputs } from "~/utils/api";
import { musicGenres, type MusicGenre } from "~/utils/music-genres";

type Album = RouterInputs["music"]["getAlbumGenres"];
type CurrentGenres = RouterOutputs["music"]["getAlbumGenres"];

const textButton = "rounded px-2 py-1 text-sm text-neutral-700 hover:bg-neutral-100 disabled:opacity-50";

function GenreForm({ album, current, onCancel, onSaved }: {
  album: Album;
  current: CurrentGenres;
  onCancel: () => void;
  onSaved: () => void;
}) {
  const [primary, setPrimary] = useState(current.genres.primary);
  const [additional, setAdditional] = useState(current.genres.additional);
  const save = api.music.setAlbumGenres.useMutation({ onSuccess: onSaved });

  return (
    <form onSubmit={(event) => {
      event.preventDefault();
      save.mutate({ ...album, genres: { primary, additional } });
    }}>
      <label className="mt-5 block text-sm font-medium">
        Primary genre
        <select
          className="mt-2 block w-full rounded-md border border-neutral-300 bg-white p-2 font-normal"
          value={primary ?? ""}
          disabled={save.isLoading}
          onChange={(event) => {
            const next = (event.target.value || null) as MusicGenre | null;
            setPrimary(next);
            setAdditional(tags => tags.filter(tag => tag !== next));
          }}
        >
          <option value="">None</option>
          {musicGenres.filter(genre => genre.id !== "shoegaze").map(genre => (
            <option key={genre.id} value={genre.id}>{genre.label}</option>
          ))}
        </select>
      </label>

      <fieldset className="mt-5 flex flex-wrap gap-2" disabled={save.isLoading}>
        <legend className="mb-2 text-sm font-medium">Additional genres</legend>
        {musicGenres.filter(genre => genre.id !== primary).map(({ id, label }) => (
          <label key={id} className="cursor-pointer">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={additional.includes(id)}
              onChange={(event) => setAdditional(event.target.checked
                ? [...additional, id]
                : additional.filter(tag => tag !== id))}
            />
            <span className="block rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-700 hover:bg-neutral-100 peer-checked:border-neutral-400 peer-checked:bg-neutral-200 peer-focus-visible:outline">
              {label}
            </span>
          </label>
        ))}
      </fieldset>

      {save.isError && <p role="alert" className="mt-4 text-sm text-red-700">{save.error.message}</p>}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2">
        {current.overridden && (
          <button className={`${textButton} mr-auto`} type="button" disabled={save.isLoading}
            onClick={() => save.mutate({ ...album, genres: null })}>
            Reset to automatic
          </button>
        )}
        <button className={textButton} type="button" onClick={onCancel}>Cancel</button>
        <button className="rounded-md bg-neutral-800 px-3 py-1.5 text-sm text-white disabled:opacity-50" disabled={save.isLoading}>
          {save.isLoading ? "Saving…" : "Save genres"}
        </button>
      </div>
    </form>
  );
}

export function AlbumGenreEditor({ album, onClose, onSaved }: {
  album: Album;
  onClose: () => void;
  onSaved: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const current = api.music.getAlbumGenres.useQuery(album, { staleTime: 0, cacheTime: 0, retry: false });

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog ref={dialog} aria-labelledby="edit-album-genres" className="w-[calc(100%-2rem)] max-w-md rounded-xl p-5 shadow-xl backdrop:bg-black/30"
      onCancel={(event) => { event.preventDefault(); onClose(); }}>
      <h2 id="edit-album-genres" className="font-medium">Edit genres</h2>
      <p className="mt-1 text-sm text-neutral-600">{album.name} · {album.artist}</p>
      {current.isError ? (
        <div className="mt-5">
          <p role="alert" className="text-sm text-red-700">{current.error.message}</p>
          <button type="button" className={textButton} onClick={onClose}>Close</button>
        </div>
      ) : current.data ? (
        <GenreForm album={album} current={current.data} onCancel={onClose} onSaved={onSaved} />
      ) : (
        <div className="mt-5">
          <p role="status" className="text-sm text-neutral-600">Loading genres…</p>
          <button type="button" className={textButton} onClick={onClose}>Cancel</button>
        </div>
      )}
    </dialog>
  );
}
