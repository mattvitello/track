require('../scripts/register-typescript.cjs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const { selectListeningAlbums } = require('../src/server/music/listening-albums.ts');
const { coreGenreTags } = require('../src/server/music/core-genres.ts');
const { musicGenres } = require('../src/utils/music-genres.ts');
const album = (name, plays, listeningMs, genre) => ({ artist: 'Artist', name, plays, listeningMs, genre });

test('listening time reorders albums and puts missing durations last', () => {
  const albums = [
    album('Most played', 30, 3000, 'r&b & soul'),
    album('Longest time', 12, 10000, 'r&b & soul'),
    album('Unknown time', 40, null, null),
  ];
  assert.deepEqual(selectListeningAlbums(albums, 'plays').map(a => a.name),
    ['Unknown time', 'Most played', 'Longest time']);
  assert.deepEqual(selectListeningAlbums(albums, 'time').map(a => a.name),
    ['Longest time', 'Most played', 'Unknown time']);
  assert.deepEqual(selectListeningAlbums(albums, 'time', 'r&b & soul').map(a => a.name),
    ['Longest time', 'Most played']);
  assert.deepEqual(selectListeningAlbums(albums, 'plays', 'jazz').map(a => a.name),
    []);
});

test('genre filtering happens before capping an album ranking at 24', () => {
  const popular = Array.from({ length: 30 }, (_, i) => album('Popular ' + i, 50, 90000, 'rock'));
  const result = selectListeningAlbums([...popular, album('Only soul album', 1, 1, 'r&b & soul')], 'plays', 'r&b & soul');
  assert.deepEqual(result.map(a => a.name), ['Only soul album']);
});

test('core genres have a fixed order and only close tag variants contribute', () => {
  assert.deepEqual(musicGenres.map(g => g.label), [
    'Pop', 'Jazz', 'Country', 'Folk', 'Indie Rock', 'Hip hop', 'R&B & soul', 'Rock', 'Electronic', 'Shoegaze',
  ]);
  assert.equal(coreGenreTags.soul, 'r&b & soul');
  assert.equal(coreGenreTags.trap, undefined);
  assert.equal(coreGenreTags['singer-songwriter'], undefined);
});
