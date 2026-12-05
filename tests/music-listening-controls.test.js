require('../scripts/register-typescript.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { selectListeningAlbums } = require('../src/server/music/listening-albums.ts');
const album = (name, plays, listeningMs, genres) => ({ artist: 'Artist', name, plays, listeningMs, genres });

test('listening time reorders albums and puts missing durations last', () => {
  const albums = [
    album('Most played', 30, 3000, ['soul']),
    album('Longest time', 12, 10000, ['soul', 'funk']),
    album('Unknown time', 40, null, []),
  ];
  assert.deepEqual(selectListeningAlbums(albums, 'plays').albums.map(a => a.name),
    ['Unknown time', 'Most played', 'Longest time']);
  assert.deepEqual(selectListeningAlbums(albums, 'time').albums.map(a => a.name),
    ['Longest time', 'Most played', 'Unknown time']);
  assert.deepEqual(selectListeningAlbums(albums, 'time', 'soul').albums.map(a => a.name),
    ['Longest time', 'Most played']);
  assert.deepEqual(selectListeningAlbums(albums, 'plays', 'unknown').albums.map(a => a.name),
    ['Unknown time']);
});

test('genre filtering happens before capping an album ranking at 24', () => {
  const popular = Array.from({ length: 30 }, (_, i) => album('Popular ' + i, 50, 90000, ['rock']));
  const result = selectListeningAlbums([...popular, album('Only soul album', 1, 1, ['soul'])], 'plays', 'soul');
  assert.deepEqual(result.genres, ['rock', 'soul']);
  assert.deepEqual(result.albums.map(a => a.name), ['Only soul album']);
});
