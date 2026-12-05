require('../scripts/register-typescript.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { historyRows, readHistoryWindow, parseHistoryPage, previousMonthStart } = require('../src/server/music/history.ts');
const { isMusicCronAuthorized } = require('../src/server/music/cron-auth.ts');
const { parseChartResponse } = require('../src/server/music/charts.ts');

const track = (uts, overrides = {}) => ({
  name: 'Song', artist: { '#text': 'Artist', mbid: '' }, album: { '#text': 'Album', mbid: '' },
  date: { uts: String(uts) }, ...overrides,
});

test('half-open UTC windows include the first second and exclude the next window', () => {
  const rows = historyRows('listener', [track(99), track(100), track(199), track(200)], 100, 200);
  assert.deepEqual(rows.map(row => row.played_at.getTime() / 1000), [100, 199]);
});
test('identical plays in the same second are retained with stable distinct IDs', () => {
  const tracks = [track(100), track(100), track(101)];
  const rows = historyRows('listener', tracks, 100, 200);
  assert.equal(rows.length, 3);
  assert.equal(new Set(rows.map(row => row.id)).size, 3);
  assert.deepEqual(historyRows('listener', tracks, 100, 200), rows);
  assert.notEqual(historyRows('other', tracks, 100, 200)[0].id, rows[0].id);
});
test('Now Playing is excluded but malformed completed plays fail instead of disappearing', () => {
  const now = track(100, { date: undefined, '@attr': { nowplaying: 'true' } });
  assert.deepEqual(historyRows('listener', [now], 0, 200), []);
  assert.throws(() => historyRows('listener', [track(100, { date: undefined })], 0, 200), /incomplete/);
});
test('plays without album metadata are retained for future analysis', () => {
  assert.equal(historyRows('listener', [track(100, { album: { '#text': '' } })], 0, 200)[0].album, '');
});
test('all pages are collected before a history window can be committed', async () => {
  const tracks = await readHistoryWindow(async (_from, _to, page) => ({
    tracks: [track(page + 100)], total: 2, pages: 2,
  }), 0, 200);
  assert.equal(tracks.length, 2);
  await assert.rejects(readHistoryWindow(async (_from, _to, page) => {
    if (page === 2) throw Error('offline');
    return { tracks: [track(100)], total: 2, pages: 2 };
  }, 0, 200), /offline/);
});
test('changing or truncated pagination is rejected', async () => {
  await assert.rejects(readHistoryWindow(async (_from, _to, page) => ({
    tracks: [track(100)], total: page === 1 ? 2 : 3, pages: 2,
  }), 0, 200), /changed during pagination/);
  await assert.rejects(readHistoryWindow(async () => ({ tracks: [track(100)], total: 2, pages: 1 }), 0, 200), /incomplete history window/);
});
test('invalid Last.fm pagination and error responses are rejected', () => {
  assert.throws(() => parseHistoryPage({ error: 33 }, 1), /invalid history response/);
  assert.throws(() => parseHistoryPage({ recenttracks: { track: [], '@attr': { total: 'NaN', totalPages: '1', page: '1' } } }, 1), /invalid pagination/);
});
test('month checkpoints advance across year boundaries without gaps', () => {
  const timestamp = value => Date.parse(value) / 1000;
  assert.equal(previousMonthStart(timestamp('2026-01-01T00:00:00Z')), timestamp('2025-12-01T00:00:00Z'));
  assert.equal(previousMonthStart(timestamp('2026-01-05T00:00:00Z')), timestamp('2026-01-01T00:00:00Z'));
});
test('empty valid charts are accepted, but upstream errors never replace saved charts', () => {
  assert.deepEqual(parseChartResponse({topalbums:{album:[]}},0),[]);
  assert.deepEqual(parseChartResponse({weeklyalbumchart:{album:[]}},2026),[]);
  assert.throws(()=>parseChartResponse({error:33,message:'Pro required'},0),/invalid album chart/);
  assert.throws(()=>parseChartResponse({weeklyalbumchart:{}},2026),/invalid yearly album chart/);
});
test('scheduled writes fail closed with missing, short, or incorrect credentials', () => {
  const secret = 'a'.repeat(64);
  assert.equal(isMusicCronAuthorized(undefined, undefined), false);
  assert.equal(isMusicCronAuthorized('Bearer undefined', undefined), false);
  assert.equal(isMusicCronAuthorized('Bearer short', 'short'), false);
  assert.equal(isMusicCronAuthorized(`Bearer ${'b'.repeat(64)}`, secret), false);
  assert.equal(isMusicCronAuthorized('wrong length', secret), false);
  assert.equal(isMusicCronAuthorized(`Bearer ${secret}`, secret), true);
});
