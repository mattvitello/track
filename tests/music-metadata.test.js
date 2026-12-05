require('../scripts/register-typescript.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { exactMatch, filterGenres } = require('../src/server/music/metadata.ts');

test('genre tags are filtered, normalized, and deduplicated', () => {
  const tags = [
    { name: 'Hip-Hop' }, { name: 'hip hop' }, { name: 'favorites' },
    { name: 'jazz', count: -1 }, { name: 'SOUL', count: 3 },
  ];
  assert.deepEqual(filterGenres(tags, new Set(['hip hop', 'jazz', 'soul'])), ['hip hop', 'soul']);
});

test('matching needs the full artist credit and rejects ambiguous versions', () => {
  const entry = {
    id: 'recording',
    title: 'Title',
    'artist-credit': [{ name: 'A', joinphrase: ' & ' }, { name: 'B' }],
  };
  assert.equal(exactMatch([entry], 'title', 'A & B'), entry);
  assert.equal(exactMatch([entry], 'title', 'A'), undefined);
  assert.equal(exactMatch([entry, { ...entry, id: 'another' }], 'Title', 'A & B'), undefined);
});
