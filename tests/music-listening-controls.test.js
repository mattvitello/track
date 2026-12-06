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
    'Rock', 'Hip hop', 'Folk', 'R&B & soul', 'Electronic', 'Pop', 'Jazz', 'Country', 'Reggae', 'Classical', 'Soundtrack', 'Shoegaze',
  ]);
  assert.equal(coreGenreTags.soul, 'r&b & soul');
  assert.equal(coreGenreTags['indie rock'], 'rock');
  assert.equal(coreGenreTags['indie-rock'], 'rock');
  assert.equal(musicGenres.some(g => g.id === 'trap'), false);
  const punkTags = ['trap', 'folk', 'punk'];
  assert.equal(punkTags.map(tag => coreGenreTags[tag]).find(Boolean), 'hip hop');
  assert.equal(coreGenreTags['singer-songwriter'], undefined);
  assert.equal(coreGenreTags['roots reggae'], 'reggae');
  assert.equal(coreGenreTags['modern classical'], 'classical');
  assert.equal(coreGenreTags.reggaeton, undefined);
  assert.equal(coreGenreTags['baroque pop'], undefined);
});

test('soundtrack filters include original scores and albums with a separate primary style', () => {
  const { automaticAlbumGenres } = require('../src/server/music/album-genres.ts');
  const classify = automaticAlbumGenres;
  assert.deepEqual(classify('Emile Mosseri', 'Kajillionaire (Original Motion Picture Soundtrack)', 'classical'),
    { primary: 'soundtrack', additional: [] });
  assert.deepEqual(classify('Curtis Mayfield', 'Superfly (Soundtrack from the Motion Picture)', null, 'Soundtrack'),
    { primary: 'r&b & soul', additional: ['soundtrack'] });
  assert.deepEqual(classify('Swans', 'Soundtracks for the Blind', 'rock'), { primary: 'rock', additional: [] });
  assert.deepEqual(classify('Sound Effects Library', 'Footsteps - Winter (Sound Effects)', null, 'Soundtrack'),
    { primary: null, additional: [] });
  assert.equal(classify('Mariachi de la Ciudad de Mexico', 'Sabes una Cosa... Gracias Mamá', null, 'Música Mexicana').primary, 'folk');
  assert.equal(classify('Artist', 'Record', null, 'Mariachi').primary, 'folk');
});

test('reviewed album genres keep editions together and allow distinct releases', () => {
  const sm = (artist, name, genre) => ({ ...album(name, 10, 1000, genre), artist });
  const rows = [
    sm('Elliott Smith', 'Either/Or', 'folk'),
    sm('Elliott Smith', 'Either/Or: Expanded Edition', 'rock'),
    sm('Elliott Smith', 'Figure 8', null),
    sm('Radiohead', 'Kid A', 'electronic'),
    sm('Radiohead', 'OK Computer', 'rock'),
    sm('Drake', 'Honestly, Nevermind', 'pop'),
    sm('Drake', 'Her Loss', 'pop'),
    sm('Bon Iver', '22, A Million', 'folk'),
    sm('Bon Iver', 'For Emma, Forever Ago', 'folk'),
    sm('Another artist', 'Either/Or', 'folk'),
  ];
  const names = genre => selectListeningAlbums(rows, 'plays', genre).map(a => a.name);
  assert.deepEqual(names('rock'), ['Either/Or', 'Either/Or: Expanded Edition', 'Figure 8', 'Kid A', 'OK Computer']);
  assert.deepEqual(names('folk'), ['Either/Or', 'For Emma, Forever Ago']);
  assert.deepEqual(names('electronic'), ['22, A Million', 'Honestly, Nevermind']);
  assert.deepEqual(names('hip hop'), ['Her Loss']);
});

test('Apple supplies a primary genre while shoegaze is included in both rock filters', () => {
  const { albumGenre } = require('../src/server/music/album-genres.ts');
  assert.equal(albumGenre('Artist', 'Dub album', 'rock', 'Dub'), 'reggae');
  assert.equal(albumGenre('Artist', 'Classical album', null, 'Classical Crossover'), 'classical');
  assert.equal(albumGenre('Young Thug', 'PUNK', 'folk', 'Hip-Hop/Rap'), 'hip hop');
  assert.equal(albumGenre('Radiohead', 'Kid A', 'electronic', 'Alternative'), 'rock');
  assert.equal(albumGenre('Turnstile', 'NEVER ENOUGH', 'shoegaze', 'Alternative'), 'rock');
  assert.equal(albumGenre('Artist', 'Album', 'folk', 'Music'), 'folk');
  assert.equal(albumGenre('Artist', 'Album', 'shoegaze', 'Alternative'), 'shoegaze');
  assert.equal(albumGenre('Artist', 'Album', 'shoegaze', 'Jazz'), 'jazz');
  const rows = [album('Shoegaze album', 12, 100, 'shoegaze'), album('Rock album', 8, 100, 'rock')];
  assert.deepEqual(selectListeningAlbums(rows, 'plays', 'rock').map(a => a.name), ['Shoegaze album', 'Rock album']);
  assert.deepEqual(selectListeningAlbums(rows, 'plays', 'shoegaze').map(a => a.name), ['Shoegaze album']);
});

test('Apple matches the artist and title and leaves conflicting genres ambiguous', () => {
  const { matchAppleAlbum } = require('../src/server/music/apple-album-genres.ts');
  const exact = { wrapperType: 'collection', collectionType: 'Album', collectionId: 1, artistName: 'Radiohead', collectionName: 'Kid A', primaryGenreName: 'Alternative' };
  const deluxe = { ...exact, collectionId: 2, collectionName: 'Kid A (Deluxe)', primaryGenreName: 'Electronic' };
  const wrongArtist = { ...exact, collectionId: 3, artistName: 'Other', primaryGenreName: 'Jazz' };
  assert.deepEqual(matchAppleAlbum({ results: [deluxe, wrongArtist, exact] }, 'Radiohead', 'kid a'),
    { status: 'matched', apple_id: '1', apple_genre: 'Alternative' });
  assert.equal(matchAppleAlbum({ results: [wrongArtist, deluxe] }, 'Radiohead', 'Kid A').status, 'unmatched');
  assert.equal(matchAppleAlbum({ results: [exact, { ...exact, primaryGenreName: 'Electronic' }] }, 'Radiohead', 'Kid A').status, 'ambiguous');
  assert.throws(() => matchAppleAlbum({ error: 'unavailable' }, 'Radiohead', 'Kid A'));
  assert.equal(matchAppleAlbum({ results: [{ ...exact, artistName: 'Artist B & Artist A' }] },
    'Artist A & Artist B', 'kid a').status, 'matched');
});

test('Apple durations require a unique track on the verified release', () => {
  const { matchAppleTrackDuration } = require('../src/server/music/apple-album-genres.ts');
  const track = { wrapperType: 'track', collectionId: 1, trackName: 'Song', trackTimeMillis: 210000 };
  const deluxe = { ...track, collectionId: 2, trackTimeMillis: 240000 };
  const live = { ...track, trackName: 'Song (Live)', trackTimeMillis: 260000 };
  assert.equal(matchAppleTrackDuration([track, deluxe, live], '1', 'Song'), 210000);
  assert.equal(matchAppleTrackDuration([track], '1', 'Song (Remastered)'), 210000);
  assert.equal(matchAppleTrackDuration([track, deluxe], '1', 'Song (Live)'), null);
  assert.equal(matchAppleTrackDuration([track, { ...track, trackTimeMillis: 220000 }], '1', 'Song'), null);
  assert.equal(matchAppleTrackDuration([deluxe], '1', 'Song'), null);
});

test('manual album genres replace automatic primary and subgenre tags', () => {
  const { albumIdentity } = require('../src/server/music/album-genres.ts');
  const row = album('Album', 12, 100, 'shoegaze');
  const key = albumIdentity(row.artist, row.name);
  const manual = new Map([[key, { primary: 'folk', additional: ['pop'] }]]);
  assert.equal(selectListeningAlbums([row], 'plays', 'folk', manual).length, 1);
  assert.equal(selectListeningAlbums([row], 'plays', 'pop', manual).length, 1);
  assert.equal(selectListeningAlbums([row], 'plays', 'shoegaze', manual).length, 0);
  assert.equal(selectListeningAlbums([row], 'plays', 'rock', manual).length, 0);
  manual.set(key, { primary: 'rock', additional: ['shoegaze'] });
  assert.equal(selectListeningAlbums([row], 'plays', 'shoegaze', manual).length, 1);
  manual.set(key, { primary: null, additional: [] });
  assert.equal(selectListeningAlbums([row], 'plays', 'shoegaze', manual).length, 0);
  manual.delete(key);
  assert.equal(selectListeningAlbums([row], 'plays', 'shoegaze', manual).length, 1);
});
