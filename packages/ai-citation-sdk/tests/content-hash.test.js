const fs = require('fs');
const path = require('path');
const { contentHash, isValidContentHash } = require('../src/node/content-hash');

const vectorsPath = path.join(__dirname, '../../../shared/test-vectors/content-hash.json');
const { vectors } = JSON.parse(fs.readFileSync(vectorsPath, 'utf8'));

test.each(vectors)('matches shared D-012 vector: $name', ({ input, expected_hash }) => {
  const actual = contentHash(input);
  expect(actual).toBe(expected_hash);
  expect(isValidContentHash(actual)).toBe(true);
});

test('isValidContentHash rejects malformed hashes', () => {
  expect(isValidContentHash('sha256:1234')).toBe(false);
  expect(isValidContentHash('sha256:' + 'A'.repeat(64))).toBe(false);
});
