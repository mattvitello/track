import { getStaticCatalogProps } from "~/server/static-catalog";
import { ALL_MUSIC_ALBUM_LIMIT, DEFAULT_MUSIC_ORDER, YEARLY_MUSIC_ALBUM_LIMIT, getCatalogYears, type CatalogPageProps } from "~/utils/catalog";
import { useState, type ComponentProps, type ReactElement } from "react";
import { PageLayout } from "~/components/layout";
import { LoadingPage } from "~/components/loading";
import { AlbumGenreEditor } from "~/components/album-genre-editor";
import { AlbumView } from "~/components/albumview";
import { ErrorView } from "~/components/errorview";
import { api } from "~/utils/api";
import { musicGenres, type MusicGenre } from "~/utils/music-genres";

type Order = "plays" | "time";
type Period = number | "All";

const MIN_ALBUM_PLAYS = 10;
const MIN_ALBUM_LISTENING_MS = 30 * 60 * 1000;

const chip = "min-h-8 rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-100 aria-pressed:border-neutral-300 aria-pressed:bg-neutral-200 aria-pressed:text-neutral-800";

function AlbumRankingToggle({ name, order, onChange }: {
  name: string;
  order: Order;
  onChange: (order: Order) => void;
}) {
  return (
    <fieldset className="inline-flex gap-0.5 rounded-full bg-neutral-100 p-0.5">
      <legend className="sr-only">Rank albums by</legend>
      {([
        { value: "time", label: "Hours" },
        { value: "plays", label: "Plays" },
      ] as const).map(({ value, label }) => (
        <label key={value} className="cursor-pointer">
          <input
            className="peer sr-only"
            type="radio"
            name={name}
            value={value}
            checked={order === value}
            onChange={() => onChange(value)}
          />
          <span className="block min-w-14 rounded-full px-3 py-1.5 text-center text-sm text-neutral-600 peer-checked:bg-neutral-200 peer-checked:font-medium peer-checked:text-neutral-800 peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-neutral-500">
            {label}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

const MusicPage = ({ initialYear }: CatalogPageProps) => {
  const supportedYears = getCatalogYears(2022, initialYear);
  const [selectedYear, setSelectedYear] = useState<Period>(initialYear);
  const [order, setOrder] = useState<Order>(DEFAULT_MUSIC_ORDER);
  const [genre, setGenre] = useState<MusicGenre>();
  const [editedAlbum, setEditedAlbum] = useState<{ artist: string; name: string }>();
  const [genreRevision, setGenreRevision] = useState<string>();
  const { data: permission } = api.cooking.isAllowed.useQuery(undefined, { retry: false });
  const all = selectedYear === "All";
  const useHistory = order === "time" || genre !== undefined;

  const yearly = api.music.getMostListenedToAlbumsByYear.useQuery(
    { year: all ? initialYear : selectedYear, limit: YEARLY_MUSIC_ALBUM_LIMIT },
    { enabled: !all && !useHistory },
  );
  const allTime = api.music.getMostListenedToAlbums.useQuery(
    { limit: ALL_MUSIC_ALBUM_LIMIT },
    { enabled: all && !useHistory },
  );
  const history = api.music.getAlbumRanking.useQuery(
    { year: all ? undefined : selectedYear, order, genre, genreRevision: genre ? genreRevision : undefined },
    { enabled: useHistory },
  );

  const chart = all ? allTime : yearly;
  const historyAlbums = Array.isArray(history.data) ? history.data : undefined;
  const rankedAlbums: ComponentProps<typeof AlbumView>[] | undefined = useHistory
    ? historyAlbums?.map(album => ({
      ...album,
      listening: order === "time" ? { milliseconds: album.listeningMs, matchedPlays: album.matchedPlays } : undefined,
    }))
    : chart.data?.map(album => ({ ...album, listening: undefined }));
  const albums = rankedAlbums?.filter(album =>
    order === "time"
      ? (album.listening?.milliseconds ?? 0) >= MIN_ALBUM_LISTENING_MS
      : Number(album.playcount) >= MIN_ALBUM_PLAYS,
  );
  const active = useHistory ? history : chart;
  const loading = active.isFetching || active.isInitialLoading;
  const retry = () => void active.refetch();

  return (
    <PageLayout mobileHeaderAction={<AlbumRankingToggle name="album-ranking-mobile" order={order} onChange={setOrder} />}>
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
        <div className="hidden shrink-0 md:block">
          <AlbumRankingToggle name="album-ranking-desktop" order={order} onChange={setOrder} />
        </div>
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
        <div className={`container:none grid grid-cols-12 gap-y-12 gap-x-4 pt-9 pb-12 ${all
          ? "[&>*:nth-child(n+31)]:hidden sm:[&>*:nth-child(n+31)]:block"
          : "[&>*:nth-child(n+19)]:hidden sm:[&>*:nth-child(n+19)]:block"
        }`}>
          {albums.map(album => (
            <AlbumView {...album} key={album.url}
              onEditGenres={permission?.isAllowed ? () => setEditedAlbum({ artist: album.artist, name: album.name }) : undefined}
            />
          ))}
        </div>
      )}
      {editedAlbum && (
        <AlbumGenreEditor album={editedAlbum} onClose={() => setEditedAlbum(undefined)} onSaved={() => {
          setGenreRevision(crypto.randomUUID());
          setEditedAlbum(undefined);
        }} />
      )}
    </PageLayout>
  );
};

MusicPage.getLayout = (page: ReactElement) => page;

export const getStaticProps = () => getStaticCatalogProps("music");

export default MusicPage;
