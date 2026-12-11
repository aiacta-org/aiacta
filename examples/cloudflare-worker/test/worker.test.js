/**
 * Local tests for the AIACTA Cloudflare Worker example (issue #245).
 * Runs on plain Node >= 18 with node:test — no dependencies, no wrangler.
 *
 *   npm test   (from examples/cloudflare-worker/)
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

import worker, {
  ATTRIBUTION_PATHS,
  DISCOVERY_LINK,
  KV_KEY,
} from '../worker.js';

const SAMPLE = 'Schema-Version: 1.0\nContact: licensing@example.com\n';

/** Minimal stand-in for the Workers KV binding. */
function makeEnv(kvContent) {
  return {
    AI_ATTRIBUTION: {
      async get(key) {
        assert.equal(key, KV_KEY);
        return kvContent;
      },
    },
  };
}

/** Run fn with console.log captured; returns { result, lines }. */
async function captureLogs(fn) {
  const lines    = [];
  const original = console.log;
  console.log = (...args) => lines.push(args.join(' '));
  try {
    const result = await fn();
    return { result, lines };
  } finally {
    console.log = original;
  }
}

test('serves ai-attribution.txt from KV at /.well-known/', async () => {
  const request = new Request('https://example.com/.well-known/ai-attribution.txt');
  const response = await worker.fetch(request, makeEnv(SAMPLE));

  assert.equal(response.status, 200);
  assert.equal(await response.text(), SAMPLE);
  assert.equal(response.headers.get('Content-Type'), 'text/plain; charset=utf-8');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=86400');
  assert.equal(response.headers.get('Link'), DISCOVERY_LINK);
});

test('serves the documented /ai-attribution.txt fallback path', async () => {
  const response = await worker.fetch(
    new Request('https://example.com/ai-attribution.txt'),
    makeEnv(SAMPLE)
  );

  assert.equal(response.status, 200);
  assert.equal(await response.text(), SAMPLE);
  assert.equal(response.headers.get('Link'), DISCOVERY_LINK);
});

test('both attribution paths are covered (Proposal 4 §5)', () => {
  assert.deepEqual(ATTRIBUTION_PATHS, [
    '/.well-known/ai-attribution.txt',
    '/ai-attribution.txt',
  ]);
});

test('returns 404 when the KV key is missing', async () => {
  const response = await worker.fetch(
    new Request('https://example.com/.well-known/ai-attribution.txt'),
    makeEnv(null)
  );

  assert.equal(response.status, 404);
  assert.equal(response.headers.get('Link'), DISCOVERY_LINK);
});

test('returns 404 for unknown paths but keeps the Link header', async () => {
  const response = await worker.fetch(
    new Request('https://example.com/some/page'),
    makeEnv(SAMPLE)
  );

  assert.equal(response.status, 404);
  assert.equal(response.headers.get('Link'), DISCOVERY_LINK);
});

test('logs purpose, session and user agent on AI crawl requests', async () => {
  const request = new Request('https://example.com/.well-known/ai-attribution.txt', {
    headers: {
      'AIACTA-Crawl-Purpose': 'rag',
      'AIACTA-Crawl-Session': '3f1d2a4c-8b7e-4f9a-a6d5-1c2e3b4a5c6d',
      'User-Agent':           'GPTBot/1.0 (+https://example.com/gptbot)',
    },
  });

  const { result, lines } = await captureLogs(() =>
    worker.fetch(request, makeEnv(SAMPLE))
  );

  assert.equal(result.status, 200);
  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.event, 'aiacta_crawl');
  assert.equal(entry.purpose, 'rag');
  assert.equal(entry.session, '3f1d2a4c-8b7e-4f9a-a6d5-1c2e3b4a5c6d');
  assert.equal(entry.user_agent, 'GPTBot/1.0 (+https://example.com/gptbot)');
  assert.equal(entry.path, '/.well-known/ai-attribution.txt');
  assert.ok(entry.time);
});

test('falls back to legacy X-AIACTA-* names (docs/headers.md)', async () => {
  const request = new Request('https://example.com/', {
    headers: {
      'X-AIACTA-Crawl-Purpose': 'index',
      'X-AIACTA-Crawl-Session': '9e8d7c6b-5a4f-4e3d-9c8b-7a6f5e4d3c2b',
      'User-Agent':             'ClaudeBot/1.0',
    },
  });

  const { lines } = await captureLogs(() =>
    worker.fetch(request, makeEnv(SAMPLE))
  );

  assert.equal(lines.length, 1);
  const entry = JSON.parse(lines[0]);
  assert.equal(entry.purpose, 'index');
  assert.equal(entry.session, '9e8d7c6b-5a4f-4e3d-9c8b-7a6f5e4d3c2b');
  assert.equal(entry.user_agent, 'ClaudeBot/1.0');
});

test('prefers canonical names when both names are present', async () => {
  const request = new Request('https://example.com/', {
    headers: {
      'AIACTA-Crawl-Purpose': 'rag',
      'X-AIACTA-Crawl-Purpose': 'training',
      'AIACTA-Crawl-Session': '11111111-2222-4333-8444-555555555555',
      'User-Agent': 'GPTBot/1.0',
    },
  });

  const { lines } = await captureLogs(() =>
    worker.fetch(request, makeEnv(SAMPLE))
  );

  const entry = JSON.parse(lines[0]);
  assert.equal(entry.purpose, 'rag');
  assert.equal(entry.session, '11111111-2222-4333-8444-555555555555');
});

test('does not log ordinary requests without AIACTA headers', async () => {
  const { result, lines } = await captureLogs(() =>
    worker.fetch(new Request('https://example.com/'), makeEnv(SAMPLE))
  );

  assert.equal(result.status, 404);
  assert.equal(lines.length, 0);
});
