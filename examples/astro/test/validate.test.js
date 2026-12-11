'use strict';

const fs = require('fs');
const path = require('path');

const exampleRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(exampleRoot, '../..');

// Use the in-repo linter implementation directly so the test is runnable
// without a network install and stays in sync with the monorepo.
const { lint } = require(path.join(repoRoot, 'packages/ai-attribution-lint/src/index.js'));

const attrPath = path.join(exampleRoot, 'public/.well-known/ai-attribution.txt');

test('example ships an ai-attribution.txt in the Astro public/ location', () => {
  expect(fs.existsSync(attrPath)).toBe(true);
});

test('ai-attribution.txt passes ai-attribution-lint with no errors/warnings', async () => {
  const result = await lint(attrPath);
  expect(result.errors).toEqual([]);
  expect(result.warnings).toEqual([]);
  expect(result.fetchedUrl).toBeNull(); // local file, not a URL fetch
});

test('ai-attribution.txt declares the expected AIACTA fields', () => {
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
    expect(raw).toContain(field);
  }
});

test('index.astro advertises the attribution file via link rel', () => {
  const index = fs.readFileSync(path.join(exampleRoot, 'src/pages/index.astro'), 'utf8');
  expect(index).toMatch(/<link\s+rel="ai-attribution"\s+href="\/\.well-known\/ai-attribution\.txt"\s*\/?>/);
});

test('README documents serve, lint, and crawl-purpose logging', () => {
  const readme = fs.readFileSync(path.join(exampleRoot, 'README.md'), 'utf8');
  expect(readme).toMatch(/ai-attribution-lint/);
  expect(readme).toMatch(/AIACTA-Crawl-Purpose/);
  expect(readme).toMatch(/validate-ai-attribution\.yml/);
  expect(readme).toMatch(/public\/\.well-known\/ai-attribution\.txt/);
});
