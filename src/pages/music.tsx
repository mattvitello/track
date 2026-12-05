import { getStaticCatalogProps } from "~/server/static-catalog";
import { getCatalogYears, type CatalogPageProps } from "~/utils/catalog";
import { type NextPage } from "next/types";
import { useState } from "react";
import { LoadingPage } from "~/components/loading";
import { AlbumView } from "~/components/albumview";
import { ErrorView } from "~/components/errorview";
import { api } from "~/utils/api";

type Order = "plays" | "time";
type Period = number | "All";

const segment = "min-h-9 px-2.5 py-1.5 text-sm hover:bg-neutral-100 aria-pressed:bg-neutral-800 aria-pressed:text-white";
const chip = "rounded-full border border-neutral-300 px-3 py-1 text-sm hover:bg-neutral-100 aria-pressed:border-neutral-800 aria-pressed:bg-neutral-800 aria-pressed:text-white";
const genreLabel = (genre: string) => genre.charAt(0).toUpperCase() + genre.slice(1);

const MusicPage: NextPage<CatalogPageProps> = ({ initialYear }) => {
  const supportedYears = getCatalogYears(2022, initialYear);
  const [selectedYear, setSelectedYear] = useState<Period>(initialYear);
  const [order, setOrder] = useState<Order>("plays");
  const [genre, setGenre] = useState<string>();
  const all = selectedYear === "All";
  const useHistory = order === "time" || (all && genre !== undefined);

  const yearly = api.music.getMostListenedToAlbumsByYear.useQuery(
    { year: all ? initialYear : selectedYear, limit: 24 },
    { enabled: !all && !useHistory },
  );
  const allTime = api.music.getMostListenedToAlbums.useQuery(
    { limit: 24 },
    { enabled: all && !useHistory },
  );
  // Fetch genre options on All even when its default grid uses canonical chart totals.
  const history = api.music.getListeningAlbums.useQuery(
    { year: all ? undefined : selectedYear, order, genre: all ? genre : undefined },
    { enabled: all || useHistory, keepPreviousData: true },
  );

  const chart = all ? allTime : yearly;
  const historyAlbums = history.isPreviousData ? undefined : history.data?.albums;
  const albums = useHistory
    ? historyAlbums?.map(album => ({
      ...album,
      listening: order === "time" ? { milliseconds: album.listeningMs, matchedPlays: album.matchedPlays } : undefined,
    }))
    : chart.data?.map(album => ({ ...album, listening: undefined }));
  const failed = useHistory ? history.isError : chart.isError;
  const genres = all ? history.data?.genres : undefined;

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
        <div className="inline-flex divide-x divide-neutral-300 whitespace-nowrap border border-neutral-300" role="group" aria-label="Rank albums by">
          <button type="button" className={segment} aria-pressed={order === "plays"} onClick={() => setOrder("plays")}>Plays</button>
          <button type="button" className={segment} aria-pressed={order === "time"} onClick={() => setOrder("time")}>Listening Time</button>
        </div>
      </div>

      {genres && genres.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by genre">
          <button type="button" className={chip} aria-pressed={genre === undefined} onClick={() => setGenre(undefined)}>All genres</button>
          {genres.map(value => (
            <button key={value} type="button" className={chip} aria-pressed={genre === value} onClick={() => setGenre(value)}>
              {genreLabel(value)}
            </button>
          ))}
        </div>
      )}
      {all && history.isError && !genres && (
        <button type="button" className="mt-4 text-sm underline" onClick={() => void history.refetch()}>Retry genre filters</button>
      )}
      {order === "time" && (
        <p className="mt-4 text-xs text-neutral-600">Estimated from tracks with known lengths. Albums without time data appear last.</p>
      )}

      {failed && !albums ? <ErrorView /> : !albums ? (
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
