import { getStaticCatalogProps } from "~/server/static-catalog";
import { getCatalogYears, type CatalogPageProps } from "~/utils/catalog";
import { type NextPage } from "next";
import { useState } from "react";
import { FilmView } from "~/components/filmview";
import { MovieGenreEditor } from "~/components/movie-genre-editor";
import { LoadingPage } from "~/components/loading";
import { StarRating } from "~/components/stars";
import { ErrorView } from "~/components/errorview";
import { type RouterOutputs, api } from "~/utils/api";
import { movieGenreLabel, movieGenres, type MovieGenre } from "~/utils/movie-genres";

type Film = RouterOutputs["movie"]["getAllByMinimumRating"][number];
const chip = "min-h-8 rounded-full border border-neutral-200 px-3 py-1 text-sm text-neutral-600 hover:bg-neutral-100 aria-pressed:border-neutral-300 aria-pressed:bg-neutral-200 aria-pressed:text-neutral-800";

const FilmPage: NextPage<CatalogPageProps> = ({ initialYear }) => {
  const supportedYears = getCatalogYears(2022, initialYear);
  const [selectedYear, setSelectedYear] = useState<number | "All">(initialYear);
  const [genre, setGenre] = useState<MovieGenre>();
  const [editing, setEditing] = useState<Film>();
  const [edited, setEdited] = useState<Record<string, Pick<Film, "manual_primary_genre">>>({});
  const all = selectedYear === "All";
  const yearly = api.movie.getByMinimumRatingAndWatchedYear.useQuery(
    { year: all ? initialYear : selectedYear, rating: 4 }, { enabled: !all },
  );
  const allFilms = api.movie.getAllByMinimumRating.useQuery({ rating: 4 }, { enabled: all });
  const { data: permission } = api.cooking.isAllowed.useQuery(undefined, { retry: false });
  const utils = api.useContext();
  const active = all ? allFilms : yearly;
  const films = active.data?.map(film => ({ ...film, ...edited[film.id] }))
    .filter(film => !genre || (film.manual_primary_genre ?? film.catalog_primary_genre) === genre);
  const groups = [5, 4.5, 4].map(rating => ({
    rating,
    films: films?.filter(film => Number(film.my_rating) === rating) ?? [],
  })).filter(group => group.films.length > 0);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1 sm:gap-x-8" role="group" aria-label="Watched year">
        {supportedYears.map(year => (
          <button key={year} type="button" className="py-1 hover:bg-highlight" aria-pressed={year === selectedYear}
            onClick={() => setSelectedYear(year)}>
            <span className={year === selectedYear ? "bg-highlight" : ""}>{year}</span>
          </button>
        ))}
      </div>
      <div className="relative -left-0.5 mt-4 flex flex-wrap gap-2" role="group" aria-label="Filter by movie genre">
        <button type="button" className={chip} aria-pressed={genre === undefined} onClick={() => setGenre(undefined)}>All genres</button>
        {movieGenres.map(value => (
          <button key={value} type="button" className={chip} aria-pressed={genre === value}
            onClick={() => setGenre(genre === value ? undefined : value)}>
            {movieGenreLabel(value)}
          </button>
        ))}
      </div>

      {!films && active.isLoading ? (
        <div className="flex grow py-12" role="status" aria-label="Loading films"><LoadingPage /></div>
      ) : !films ? (
        <ErrorView onRetry={() => void active.refetch()} />
      ) : groups.length === 0 ? (
        <p className="py-12 text-sm text-neutral-600" role="status">No movies match this selection.</p>
      ) : (
        <div className="py-12">
          {groups.map(({ rating, films: entries }, index) => (
            <section key={rating} className={index ? "mt-10 border-t border-neutral-200 pt-10" : ""}>
              <div className="grid max-w-4xl grid-cols-12 gap-x-4 gap-y-9">
                <h2 className="col-span-12 mb-4 text-xl opacity-80 md:text-2xl" aria-label={`${rating} stars`}>
                  <span aria-hidden="true"><StarRating rating={rating} /></span>
                </h2>
                {entries.map(film => (
                  <FilmView {...film} key={film.id} onEditGenre={permission?.isAllowed ? () => setEditing(film) : undefined} />
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
      {editing && (
        <MovieGenreEditor film={editing} onClose={() => setEditing(undefined)} onSaved={(film) => {
          setEdited(current => ({ ...current, [film.id]: { manual_primary_genre: film.manual_primary_genre } }));
          void utils.movie.invalidate();
          setEditing(undefined);
        }} />
      )}
    </div>
  );
};

export const getStaticProps = () => getStaticCatalogProps("movies");

export default FilmPage;
