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
  assert.deepEqual(parseLetterboxdGenres(unknown), { genres: [], primary: null });
  for (const genre of movieGenres) {
    assert.equal(parseLetterboxdGenres('<a href="/films/genre/' + genre.replaceAll(' ', '-') + '/">Genre</a>').primary, genre);
  }
});
