import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exampleRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(exampleRoot, '../..');
const require = createRequire(import.meta.url);

// Use the in-repo linter implementation directly so the test is runnable
// without a network install and stays in sync with the monorepo.
const { lint } = require(path.join(repoRoot, 'packages/ai-attribution-lint/src/index.js'));

const attrPath = path.join(exampleRoot, 'public/.well-known/ai-attribution.txt');

test('example ships an ai-attribution.txt in the Astro public/ location', () => {
  assert.ok(fs.existsSync(attrPath), `missing ${attrPath}`);
});

test('ai-attribution.txt passes ai-attribution-lint with no errors/warnings', async () => {
  const result = await lint(attrPath);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.warnings, []);
  assert.equal(result.fetchedUrl, null); // local file, not a URL fetch
});

test('ai-attribution.txt declares the expected AIACTA fields', async () => {
  const raw = fs.readFileSync(attrPath, 'utf8');
  for (const field of [
    'Schema-Version: 1.0',
    'Contact:',
    'Preferred-Attribution:',
    'Allow-Purpose: rag',
    'Allow-Purpose: index',
    'Disallow-Purpose: training',
    'Require-Citation: true',
    'Require-Source-Link: true',
    'Citation-Format:',
    'Recrawl-After:',
    'Reward-Tier:',
    'Content-License:',
  ]) {
    assert.ok(raw.includes(field), `expected field "${field}" in ai-attribution.txt`);
  }
});

test('index.astro advertises the attribution file via link rel', () => {
  const index = fs.readFileSync(path.join(exampleRoot, 'src/pages/index.astro'), 'utf8');
  assert.match(index, /<link\s+rel="ai-attribution"\s+href="\/\.well-known\/ai-attribution\.txt"\s*\/?>/);
});

test('README documents serve, lint, and crawl-purpose logging', () => {
  const readme = fs.readFileSync(path.join(exampleRoot, 'README.md'), 'utf8');
  assert.match(readme, /ai-attribution-lint/);
  assert.match(readme, /AIACTA-Crawl-Purpose/);
  assert.match(readme, /validate-ai-attribution\.yml/);
  assert.match(readme, /public\/\.well-known\/ai-attribution\.txt/);
});
