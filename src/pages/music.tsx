import { getStaticCatalogProps } from "~/server/static-catalog";
import { getCatalogYears, type CatalogPageProps } from "~/utils/catalog";
import { type NextPage } from "next/types";
import { useState } from "react";
import { LoadingPage } from "~/components/loading";
import { AlbumView } from "~/components/albumview";
import { ErrorView } from "~/components/errorview";
import { api } from "~/utils/api";
import { musicGenres, type MusicGenre } from "~/utils/music-genres";

type Order = "plays" | "time";
type Period = number | "All";

const chip = "min-h-8 rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-100 aria-pressed:border-neutral-300 aria-pressed:bg-neutral-200 aria-pressed:text-neutral-800";

const MusicPage: NextPage<CatalogPageProps> = ({ initialYear }) => {
  const supportedYears = getCatalogYears(2022, initialYear);
  const [selectedYear, setSelectedYear] = useState<Period>(initialYear);
  const [order, setOrder] = useState<Order>("plays");
  const [genre, setGenre] = useState<MusicGenre>();
  const all = selectedYear === "All";
  const useHistory = order === "time" || genre !== undefined;

  const yearly = api.music.getMostListenedToAlbumsByYear.useQuery(
    { year: all ? initialYear : selectedYear, limit: 24 },
    { enabled: !all && !useHistory },
  );
  const allTime = api.music.getMostListenedToAlbums.useQuery(
    { limit: 24 },
    { enabled: all && !useHistory },
  );
  const history = api.music.getAlbumRanking.useQuery(
    { year: all ? undefined : selectedYear, order, genre },
    { enabled: useHistory },
  );

  const chart = all ? allTime : yearly;
  const historyAlbums = Array.isArray(history.data) ? history.data : undefined;
  const albums = useHistory
    ? historyAlbums?.map(album => ({
      ...album,
      listening: order === "time" ? { milliseconds: album.listeningMs, matchedPlays: album.matchedPlays } : undefined,
    }))
    : chart.data?.map(album => ({ ...album, listening: undefined }));
  const active = useHistory ? history : chart;
  const loading = active.isFetching || active.isInitialLoading;
  const retry = () => void active.refetch();

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1 sm:gap-x-8" role="group" aria-label="Listening period">
          {supportedYears.map(year => (
            <button key={year} type="button"
              className="py-1 hover:bg-highlight"
              aria-pressed={year === selectedYear}
              onClick={() => setSelectedYear(year)}
            >
              <span className={year === selectedYear ? "bg-highlight" : ""}>{year}</span>
            </button>
          ))}
        </div>
        {/* Offset the wrapped toggle by the chip outset plus the toggle's inner padding. */}
        <fieldset className="relative -left-1 -mr-1 inline-flex shrink-0 gap-0.5 rounded-full bg-neutral-100 p-0.5">
          <legend className="sr-only">Rank albums by</legend>
          {([
            { value: "plays", label: "Plays" },
            { value: "time", label: "Hours" },
          ] as const).map(({ value, label }) => (
            <label key={value} className="cursor-pointer">
              <input
                className="peer sr-only"
                type="radio"
                name="album-ranking"
                value={value}
                checked={order === value}
                onChange={() => setOrder(value)}
              />
              <span className="block min-w-14 rounded-full px-3 py-1.5 text-center text-sm text-neutral-600 peer-checked:bg-neutral-200 peer-checked:font-medium peer-checked:text-neutral-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-neutral-500">
                {label}
              </span>
            </label>
          ))}
        </fieldset>
      </div>

      <div className="relative -left-0.5 mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by genre">
        <button type="button" className={chip} aria-pressed={genre === undefined} onClick={() => setGenre(undefined)}>All genres</button>
        {musicGenres.map(({ id, label }) => (
          <button key={id} type="button" className={chip} aria-pressed={genre === id} onClick={() => setGenre(genre === id ? undefined : id)}>
            {label}
          </button>
        ))}
      </div>

      {!albums && !loading ? <ErrorView onRetry={retry} /> : !albums ? (
        <div className="flex grow py-12" role="status" aria-label="Loading albums"><LoadingPage /></div>
      ) : albums.length === 0 ? (
        <p className="py-12 text-sm text-neutral-600" role="status">No albums match this selection.</p>
      ) : (
        <div className="container:none grid grid-cols-12 gap-y-12 gap-x-4 pt-9 pb-12">
          {albums.map(album => <AlbumView {...album} key={album.url} />)}
        </div>
      )}
    </div>
  );
};

export const getStaticProps = () => getStaticCatalogProps("music");

export default MusicPage;
