# track.mattvitello.com

System for tracking and visualizing my data.

## Stack

- [Next.js](https://nextjs.org)
- [tRPC](https://trpc.io)
- [Prisma](https://prisma.io)
- [Tailwind CSS](https://tailwindcss.com)

## Album covers

Music stores a durable copy of each cover in the existing Neon database. The
`album.cover_art_image_url` text field accepts either a legacy Last.fm URL or a
self-contained `data:image/...;base64,...` image. No schema migration or extra
storage account is required.

- Both yearly charts and All return `/api/music/cover/<album-id>` URLs. Chart
  responses select only album IDs, URLs, and update times, keeping image bytes out
  of the JSON. Image URLs include the stored cover's update time, so replacing a
  cover automatically bypasses an older cached image.
- On the first image request, the server downloads the existing Last.fm cover.
  If it is missing or broken, it asks Last.fm for the current album artwork.
  Only known Last.fm image hosts are fetched; redirects, large downloads, and
  invalid images are rejected.
- Covers are resized to 300×300 WebP with Sharp and stored once, capped at 96 KiB
  per image (128 KiB including base64). Once saved, they survive upstream URL
  changes and Last.fm outages. Existing covers are migrated as they are viewed.
  Static artwork is preferred over GIFs when Last.fm supplies both. JPEG, PNG,
  WebP, and GIF sources are supported; an animated source is saved as a still
  image using its first frame when no static source is available. The site never
  displays animated covers, keeping storage and transfer small.
- Successful responses are cached by browsers for one day and Vercel's CDN for
  seven days. Music images use `unoptimized` because they are already resized,
  avoiding Vercel image transformation usage.
- Missing artwork uses the local placeholder and is retried after 24 hours.
  Only an album response that confirms no artwork is available is saved as
  `missing:v1`. Download failures and Last.fm errors preserve the existing source
  and can retry on the next page load. Placeholder responses are never cached.
  Legacy empty entries retry immediately.
  An individual cover failure does not prevent the album grid from rendering.

This uses the existing free Neon and Vercel plans, with no paid image service,
or extra artwork credentials. Storage and traffic still count toward those
plans' quotas; 1,000 covers use about 125 MiB of image text at the size cap, before database
overhead, and typically much less. Check total database usage in Neon as the
library grows. Current plan limits are listed at
[Neon pricing](https://neon.com/pricing) and
[Vercel Hobby](https://vercel.com/docs/plans/hobby).

Use Node.js 20.9 or later (verified on Node 22). To verify locally, run
`npm install` and `npm run dev` with the existing `.env`,
then open Music → 2026. A second request for a saved image should return its
bytes without contacting Last.fm. Deploy normally; no database migration is
needed. `vercel.json` allows up to 30 seconds for an initial cover download and
recovery; subsequent requests use the stored image or CDN cache.

## Loading and caching

The current-year music, movie, and cooking lists are rendered into HTML during
`npm run build`. A first-time visitor gets the list and its image URLs in the
initial response, without first downloading JavaScript and calling the list API.
The generated snapshot remains available across function cold starts and database
sleep. Other years and All load on first selection and then use the query cache.

Next.js regenerates movie and cooking pages in the background on the first visit
after 15 minutes. Music has a 24-hour fallback interval and is also regenerated
by its daily history sync. Successful movie creates/updates and cooking creates
also await on-demand regeneration of their page. A failed regeneration retains
the last successful snapshot and does not turn a committed write into a failed
save. A failed initial generation fails the build instead of deploying an empty
list. Existing deployments remain available when a new build fails. After the
history import completes, music chart reads need only the database; Last.fm is
used by the daily sync and by artwork recovery.

Public lists stay fresh in React Query for 15 minutes, avoiding duplicate reads on
initial hydration. A whitelist persists public lists locally for up to 24 hours;
restoration happens after React hydration to avoid mismatched HTML. Dates survive
restoration. Permissions and writes are never persisted. Storage failures fall
back to ordinary loading. The initial selected year comes from the snapshot, so
server and browser markup stay consistent across New Year.

Music chart API responses additionally use Vercel's CDN: five minutes fresh and
up to one hour stale while refreshing. Only successful music-only query batches
receive shared cache headers. Movie and cooking API responses remain uncached by
the CDN so a post-save refetch can read current data; their generated pages still
use ISR. Permission checks, protected operations, mutations, mixed batches, and
errors use `private, no-store`.

A bounded server process cache shares concurrent reads and retains music charts
for five minutes and movie/cooking lists for one minute. On upstream failures it
can reuse results up to 24 hours old. This opportunistic cache resets on restart;
ISR supplies the durable page snapshot. Regeneration clears its catalog's process
cache before reading, so a warm process cannot regenerate from an old result.

Recipe thumbnails use responsive sizes and Cloudinary square crops with automatic
format/quality. Other image hosts use Next's image optimizer with a seven-day
minimum cache TTL. `vercel.json` sets the single function region to `cle1`
(`us-east-2`), matching the current Neon database. Update it if the database moves.
The music history feature below adds three database tables and a daily job, using
the existing database and hosting. Existing build, transfer, ISR and compute
allowances still apply. CDN cache behavior and the region setting take effect on
Vercel deployment.

Validate with `node --test tests/cache.test.js`, `npx tsc --noEmit`, and
`npm run build`. Start the production build with `npm run start`; `next dev` does
not exercise production ISR caching. With Chrome's cache disabled and API requests
blocked, each default list should still render from its HTML. Unblock the API to
check year filters and All. Check Cooking at desktop/mobile widths for thumbnail
requests. The normal Add permission check remains client-specific.

## Deployment bundle check

`npm run build` also runs `npm run check:bundle`. It copies only each API
function's traced dependencies to an isolated temporary directory, then imports
Sharp through both ESM and CommonJS and converts a tiny image to WebP. This catches
missing runtime files that a normal local build with complete `node_modules` can
hide. The fixture excludes `.env` and is deleted after the check.

Next.js 13 needs explicit tracing includes for the complete Sharp and `@img`
runtimes. The route groups intentionally use distinct glob strings: this Next.js
version caches include paths relative to the first matching route directory, so
reusing one include glob across different directory depths produces broken paths.
Sharp is loaded only when converting a downloaded cover, keeping image processing
out of chart and permission API startup.

## Owned music history

`music_play` stores one completed Last.fm scrobble per row: the original artist,
track, album, UTC timestamp, account and optional MusicBrainz IDs. Missing albums
are retained in history but excluded from album charts. Images and full API JSON
are not copied into play rows. The account identifies the configured Last.fm
source; exports label it `lastfm` explicitly.

`music_sync_state` stores resumable import checkpoints, the last completed sync,
and a lease to prevent overlapping workers. Last.fm has no per-play identifier:
IDs hash the account, timestamp and original metadata plus an occurrence number,
so even identical same-second entries are preserved. This mirrors the source;
it does not attempt to guess whether two scrobblers submitted the same listen.

### Initial setup

Use the existing `.env` with `DATABASE_URL`, `LASTFM_USER`, and `LASTFM_API_KEY`.
The API key owner's Last.fm account needs active Pro for history reads.

```sh
npm ci
npx prisma migrate deploy
npm run music:import
npm run music:status
```

The migrations only add history, checkpoint and chart tables. The import finds the
oldest source scrobble and works backwards through fixed UTC calendar months.
Each complete window replaces just that account's matching rows and advances its
checkpoint in the same transaction. Interruptions restart the unfinished month;
completed months are not fetched again. Upstream pagination changes, truncated
responses and malformed completed plays abort a window without changing it.
Now Playing entries are never saved. The final stored total must match Last.fm
before charts switch to database queries; partial imports keep the previous
Last.fm chart path. No artwork is downloaded during the import.

`music_chart` stores canonical Last.fm All/yearly charts (up to 100 albums each)
and their refresh times. Individual scrobbles expose track artists but not the
album-artist attribution used by Last.fm charts: grouping those raw artists would
split collaborative albums and change their counts. Keeping both original plays
and chart snapshots preserves history and existing displayed counts without
guessing attribution. Custom play-level analysis can use `music_play` directly.
Calendar charts retain the existing UTC boundaries. All and yearly chart reads
come from the database after import and snapshot creation, with existing HTML,
CDN and process caching. Saved history and charts remain available if Last.fm
goes down or Pro expires; new syncing and artwork recovery still need API access.

### Daily sync and deployment

Set `CRON_SECRET` in **Vercel Production** to a random value of at least 32
characters (for example, generate it with `openssl rand -hex 32`). Do not commit
it. Deploy after applying the migration and completing the import. `vercel.json`
runs `GET /api/music/sync` daily at **10:00 UTC**; Vercel sends the secret as a
Bearer token. Missing/incorrect credentials fail closed. Preview deployments do
not run scheduled jobs. Check the Vercel Cron dashboard after production deploy.

The daily job rechecks the last seven days, replacing complete windows to capture
late scrobbles, metadata edits and deletions. After downtime it starts from the
last successful checkpoint and catches up in bounded windows. A 45-second work
budget leaves time for cache invalidation and regenerating `/music` within the
60-second function limit. An unfinished window is retried next time; the old
chart remains available. A sync before the initial import returns `needs_import`.
After syncing plays, it refreshes All and each supported year's canonical chart
in a few small API requests. The entire chart set is committed atomically, so an
upstream chart failure preserves the previous snapshots. Older chart totals are
refreshed too; original play edits older than seven days still need explicit
history reconciliation. Successful writes invalidate the process cache and regenerate Music; existing
CDN chart responses can remain cached under their five-minute/one-hour policies.

For a manual incremental run, use `npm run music:sync`. Changes older than the
overlap window require a full reconciliation with
`npm run music:import -- --restart`; it preserves saved history while replacing
and checking each historical window. Use `music:status` to inspect checkpoints,
safe error summaries, row counts and Postgres storage size. Database and HTTP
error objects containing credentials are never printed by the CLI or sync route.

Daily short batches allow Neon to scale to zero instead of keeping it awake with
frequent polls. Storage, compute and transfer still count toward the shared
project limits. Monitor the actual Neon dashboard; Postgres-reported sizes are
useful estimates, not the provider's complete billing usage.

### Export and verification

```sh
mkdir -p .local
npm run music:export -- .local/music-history.jsonl
npm test
node --test tests/music-history.integration.js
npx tsc --noEmit
npm run build
```

Exports contain every saved play and its source, stream in bounded batches, and
refuse to overwrite an existing file. `.local` is gitignored. Copy exports to
your own backup location to keep a copy independent of both Last.fm and Neon.
For a consistent export, run it after a sync with no other importer active.

Unit tests do not access the network. The explicit integration test command uses
the configured Postgres database, creates unique test accounts, never contacts
Last.fm, and removes only its own test rows afterwards. It verifies import resume,
atomic reconciliation, duplicate preservation, UTC charts, and concurrent-worker
protection.

### Music metadata

Apply the new Prisma migration before deploying. The metadata job runs daily at
11:00 UTC using the existing `CRON_SECRET`. Its budget is separate from the
history and chart refresh. The full historical backfill can run from a CLI with
the existing database and Last.fm credentials:

```sh
npm run music:metadata -- lastfm
npm run music:metadata -- musicbrainz
npm run music:metadata -- status
```

Append a number to limit either command. Each completed lookup is saved, including
confirmed misses. Temporary MusicBrainz failures stay eligible for retry. The
stored MusicBrainz identifier takes precedence over a name search, which only
accepts a unique exact title and artist credit. MusicBrainz supplies first release
dates and preferred durations. Last.fm supplies preferred genre tags and
fallback durations. The MusicBrainz genre vocabulary filters out unrelated tags.
Missing or ambiguous matches can leave dates, durations or genres empty.

Query `music_play_enriched` for per-play metadata. It prefers recording genres
and falls back to album genres, with source fields and date precision preserved.
Durations describe recordings and can only estimate total listening time.

Apple's iTunes catalog supplies a primary genre where the artist and album title
match and Apple results agree. The album's original community tags are retained.
Existing album corrections take priority. Apple Alternative maps to Rock, with
specific Shoegaze evidence retained where available. Shoegaze is included in
both the Shoegaze and Rock filters; the other visible genres do not inherit
membership from one another.

The daily metadata job checks Apple for album genres and fills missing track
durations from verified releases. It prioritizes recently played albums and
requires a unique track match on the same release, preserving existing durations.
On the Mac that has the Music library, run
`node scripts/music-local-durations.cjs --apply` for exact local matches,
including tracks with a blank album field. Omit `--apply` to preview the count.
Schedule this command in the signed-in macOS user session after the daily sync
if the Mac should contribute durations automatically. The hosted job uses the
public catalog.

For an audit of
albums that already have genre tags, run `npm run music:metadata -- apple 50`.
Use `npm run music:metadata -- apple-status` to see coverage. Apple lookups are
paced below its approximate 20 requests per minute limit. Successful searches
are saved as they finish, so rerunning the audit resumes from pending albums.
Unmatched releases, ambiguous results and labels outside the filter vocabulary
fall back to the original classification.
