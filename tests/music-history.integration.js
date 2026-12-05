// Explicit opt-in: creates isolated test accounts in the configured Postgres DB,
// and deletes only those accounts in afterEach. Never contacts Last.fm.
require('@next/env').loadEnvConfig(process.cwd());
require('../scripts/register-typescript.cjs');
const { test, beforeEach, afterEach, after } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { PrismaClient } = require('@prisma/client');
const { syncMusicHistory: runSync, SyncBusy } = require('../src/server/music/sync.ts');
const { getStoredAlbumChart } = require('../src/server/music/charts.ts');
const { historyRows } = require('../src/server/music/history.ts');
const db = new PrismaClient();
const originalUser = process.env.LASTFM_USER;
const now = new Date('2026-01-10T12:02:00Z');
const through = new Date('2026-01-10T12:00:00Z');
let account;
const track = (date, album = 'Album', artist = 'Artist') => ({
  name: 'Song', artist: { '#text': artist }, album: { '#text': album }, date: { uts: String(Date.parse(date) / 1000) },
});
const syncMusicHistory = (db, options) => runSync(db, {
  ...options, readCharts: options.readCharts ?? options.read?.charts ?? (async () => []),
});
function reader(tracks) {
  const read = async (from, to, page) => {
    const matching = tracks.filter(t => Number(t.date.uts) >= Math.max(0, from - 1) && Number(t.date.uts) <= to).sort((a,b) => Number(b.date.uts) - Number(a.date.uts));
    return { tracks: matching.slice((page - 1) * 200, page * 200), total: matching.length, pages: Math.ceil(matching.length / 200) };
  };
  read.charts = async year => {
    const matching = tracks.filter(t => !year || new Date(Number(t.date.uts) * 1000).getUTCFullYear() === year);
    if (!matching.length) return [];
    return [{ artist: 'Artist', name: 'Album', playcount: String(matching.length), url: 'https://www.last.fm/music/Artist/Album' }];
  };
  return read;
}
async function ready() {
  return db.music_sync_state.create({ data: {
    account, import_completed_at: now, import_through: through, synced_through: through,
  } });
}
beforeEach(() => { account = `track-sync-test-${randomUUID()}`; process.env.LASTFM_USER = account; });
afterEach(async () => {
  await db.music_play.deleteMany({ where: { account } });
  await db.music_chart.deleteMany({ where: { account } });
  await db.music_sync_state.deleteMany({ where: { account } });
  process.env.LASTFM_USER = originalUser;
});
after(() => db.$disconnect());

test('full import crosses month/year boundaries, verifies counts, and saves all/year chart snapshots', async () => {
  assert.equal(await getStoredAlbumChart(db, 24), null);
  const tracks = [track('2025-12-31T23:59:59Z'), track('2026-01-01T00:00:00Z'), track('2026-01-09T00:00:00Z')];
  const result = await syncMusicHistory(db, { mode: 'import', now, read: reader(tracks) });
  assert.equal(result.status, 'complete');
  assert.equal(await db.music_play.count({ where: { account } }), 3);
  assert.equal((await getStoredAlbumChart(db, 24, 2026))[0].playcount, '2');
  assert.equal((await getStoredAlbumChart(db, 24, 2025))[0].playcount, '1');
  assert.equal((await getStoredAlbumChart(db, 24))[0].playcount, '3');
});
test('daily sync is idempotent and reconciles edits, deletions, and identical same-second plays', async () => {
  await ready();
  let tracks = [track('2026-01-09T00:00:00Z'), track('2026-01-09T00:00:00Z')];
  await syncMusicHistory(db, { mode: 'daily', now, read: reader(tracks) });
  await syncMusicHistory(db, { mode: 'daily', now, read: reader(tracks) });
  assert.equal(await db.music_play.count({ where: { account } }), 2);
  tracks = [track('2026-01-09T00:00:00Z', 'Edited Album')];
  await syncMusicHistory(db, { mode: 'daily', now, read: reader(tracks) });
  assert.equal(await db.music_play.count({ where: { account } }), 1);
  assert.equal((await db.music_play.findFirst({ where: { account } })).album, 'Edited Album');
  await syncMusicHistory(db, { mode: 'daily', now, read: reader([]) });
  assert.equal(await db.music_play.count({ where: { account } }), 0);
});
test('a failed later page preserves existing rows and the last successful checkpoint', async () => {
  await ready();
  await db.music_play.createMany({ data: historyRows(account, [track('2026-01-09T00:00:00Z')], 0, Infinity) });
  await assert.rejects(syncMusicHistory(db, { mode: 'daily', now, read: async (_from, _to, page) => {
    if (page === 2) throw Error('Last.fm unavailable');
    return { tracks: [track('2026-01-09T00:00:00Z')], total: 2, pages: 2 };
  } }));
  const state = await db.music_sync_state.findUnique({ where: { account } });
  assert.equal(state.synced_through.getTime(), through.getTime());
  assert.equal(state.lease_token, null);
  assert.equal(await db.music_play.count({ where: { account } }), 1);
});
test('paused import resumes from its committed month and never exposes partial charts', async () => {
  const tracks = [track('2025-12-15T00:00:00Z'), track('2026-01-09T00:00:00Z')];
  const read = reader(tracks);
  let fail = true;
  await assert.rejects(syncMusicHistory(db, { mode: 'import', now, read: async (from, to, page) => {
    if (to === Date.parse('2026-01-01T00:00:00Z') / 1000 && fail) throw Error('Last.fm offline');
    return read(from, to, page);
  } }));
  assert.equal(await getStoredAlbumChart(db, 24), null);
  assert.equal(await db.music_play.count({ where: { account } }), 1);
  fail = false;
  await syncMusicHistory(db, { mode: 'import', now, read });
  assert.equal(await db.music_play.count({ where: { account } }), 2);
  assert.equal((await getStoredAlbumChart(db, 24))[0].playcount, '2');
});
test('daily sync refuses incomplete imports and concurrent workers', async () => {
  const result = await syncMusicHistory(db, { mode: 'daily', now, read: async () => { throw Error('must not fetch'); } });
  assert.equal(result.status, 'needs_import');
  await db.music_sync_state.update({ where: { account }, data: { lease_token: randomUUID(), lease_expires_at: new Date(Date.now() + 60000) } });
  await assert.rejects(syncMusicHistory(db, { mode: 'daily', now, read: reader([]) }), SyncBusy);
});
test('a database insertion failure rolls back both window deletion and checkpoint changes', async () => {
  await ready();
  await db.music_play.createMany({ data: historyRows(account, [track('2026-01-09T00:00:00Z')], 0, Infinity) });
  const failingDb = {
    music_sync_state: db.music_sync_state,
    music_play: db.music_play,
    $transaction: (callback, options) => db.$transaction(tx => callback({
      ...tx,
      music_play: { ...tx.music_play, createMany: async () => { throw Error('simulated insertion failure'); } },
    }), options),
  };
  await assert.rejects(syncMusicHistory(failingDb, { mode: 'daily', now, read: reader([track('2026-01-09T00:00:00Z', 'Replacement')]) }));
  assert.equal((await db.music_play.findFirst({ where: { account } })).album, 'Album');
  const state = await db.music_sync_state.findUnique({ where: { account } });
  assert.equal(state.synced_through.getTime(), through.getTime());
});
test('canonical album chart counts survive collaborative artists in original scrobbles', async () => {
  await ready();
  const tracks = [track('2026-01-09T00:00:00Z'), track('2026-01-09T01:00:00Z', 'Album', 'Artist & Guest')];
  await syncMusicHistory(db, { mode: 'daily', now, read: reader(tracks) });
  const rows = await db.music_play.findMany({ where: { account }, orderBy: { artist: 'asc' } });
  assert.deepEqual(rows.map(row => row.artist), ['Artist', 'Artist & Guest']);
  assert.equal((await getStoredAlbumChart(db, 24, 2026))[0].playcount, '2');
});
test('failed chart refresh retains the entire previous set of chart snapshots', async () => {
  await ready();
  const read = reader([track('2026-01-09T00:00:00Z')]);
  await syncMusicHistory(db, { mode: 'daily', now, read });
  await assert.rejects(syncMusicHistory(db, { mode: 'daily', now, read, readCharts: async year => {
    if (year === 2023) throw Error('Last.fm unavailable');
    return [{artist:'Artist',name:'Album',playcount:'999',url:'https://www.last.fm/music/Artist/Album'}];
  } }));
  assert.equal((await getStoredAlbumChart(db, 24, 2026))[0].playcount, '1');
  assert.equal((await getStoredAlbumChart(db, 24))[0].playcount, '1');
});
