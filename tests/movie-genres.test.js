const assert = require('node:assert/strict');
const test = require('node:test');
require('../scripts/register-typescript.cjs');
const { parseLetterboxdGenres } = require('../src/server/movie/genres.ts');
const { movieGenres } = require('../src/utils/movie-genres.ts');

test('Letterboxd genres produce one core classification independent of link order', () => {
  const drama = '<a href="/films/genre/drama/">Drama</a>';
  const horror = '<a href="/films/genre/horror/">Horror</a>';
  const documentary = '<a href="/films/genre/documentary/">Documentary</a>';
  const unknown = '<a href="/films/genre/tv-movie/">TV Movie</a>';
  assert.deepEqual(parseLetterboxdGenres(drama + horror + unknown + horror), {
    genres: ['drama', 'horror'],
    primary: 'horror',
  });
  assert.equal(parseLetterboxdGenres(horror + drama).primary, 'horror');
  assert.equal(parseLetterboxdGenres(drama + documentary).primary, 'documentary');
  const genreTag = slug => '<a href="/films/genre/' + slug + '/">Genre</a>';
  assert.equal(parseLetterboxdGenres(genreTag('war') + genreTag('action')).primary, 'action');
  assert.equal(parseLetterboxdGenres(genreTag('western') + genreTag('adventure') + drama).primary, 'drama');
  assert.equal(parseLetterboxdGenres(genreTag('adventure')).primary, 'action');
  assert.equal(parseLetterboxdGenres(genreTag('adventure') + genreTag('fantasy') + genreTag('action')).primary, 'action');
  assert.equal(parseLetterboxdGenres(genreTag('romance') + drama).primary, 'drama');
  assert.equal(parseLetterboxdGenres(genreTag('mystery')).primary, 'thriller');
  assert.equal(parseLetterboxdGenres(genreTag('comedy') + drama).primary, 'drama');
  assert.equal(parseLetterboxdGenres(genreTag('comedy') + drama, 'official-competition').primary, 'comedy');
  assert.equal(parseLetterboxdGenres(drama + genreTag('fantasy'), 'donnie-darko').primary, 'science fiction');
  assert.equal(parseLetterboxdGenres(genreTag('crime') + drama).primary, 'drama');
  assert.equal(parseLetterboxdGenres(genreTag('crime')).primary, 'thriller');
  assert.equal(parseLetterboxdGenres(genreTag('history')).primary, 'drama');
  assert.deepEqual(parseLetterboxdGenres(unknown), { genres: [], primary: null });
  for (const genre of movieGenres) {
    assert.equal(parseLetterboxdGenres('<a href="/films/genre/' + genre.replaceAll(' ', '-') + '/">Genre</a>').primary, genre);
  }
});
