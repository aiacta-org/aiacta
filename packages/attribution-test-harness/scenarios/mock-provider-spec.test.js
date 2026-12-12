/**
 * Unit / contract tests for docker/provider-server.js (§2.2 & §2.3 spec alignment).
 */
const axios = require('axios');
const fs = require('fs');
const path = require('path');
const server = require('../docker/provider-server');

const SHA256_PATTERN = /^sha256:[a-f0-9]{64}$/;

let baseUrl;

beforeAll(done => {
  server.listen(0, '127.0.0.1', () => {
    const { port } = server.address();
    baseUrl = `http://127.0.0.1:${port}`;
    done();
  });
});

afterAll(done => {
  server.close(done);
});

beforeEach(() => {
  server.resetRateLimits();
});

test('returns 401 when Bearer Authorization header is missing', async () => {
  const res = await axios.get(`${baseUrl}/crawl-manifest/v1`, {
    params: { domain: 'example.com', from: '2026-01-01T00:00:00Z', to: '2026-03-24T00:00:00Z' },
    validateStatus: () => true,
  });
  expect(res.status).toBe(401);
});

test('validates format and purpose query parameters', async () => {
  const badFormat = await axios.get(`${baseUrl}/crawl-manifest/v1`, {
    params: {
      domain: 'example.com',
      from: '2026-01-01T00:00:00Z',
      to: '2026-03-24T00:00:00Z',
      format: 'xml',
    },
    headers: { Authorization: 'Bearer test-key' },
    validateStatus: () => true,
  });
  expect(badFormat.status).toBe(400);

  const badPurpose = await axios.get(`${baseUrl}/crawl-manifest/v1`, {
    params: {
      domain: 'example.com',
      from: '2026-01-01T00:00:00Z',
      to: '2026-03-24T00:00:00Z',
      purpose: 'rag,invalid-purpose',
    },
    headers: { Authorization: 'Bearer test-key' },
    validateStatus: () => true,
  });
  expect(badPurpose.status).toBe(400);
});

test('echoes requested period and emits schema-valid 64-hex SHA-256 content_hash values', async () => {
  const reqFrom = '2026-02-01T00:00:00Z';
  const reqTo = '2026-03-20T00:00:00Z';

  const res = await axios.get(`${baseUrl}/crawl-manifest/v1`, {
    params: { domain: 'example.com', from: reqFrom, to: reqTo, format: 'json' },
    headers: { Authorization: 'Bearer test-key' },
  });

  expect(res.status).toBe(200);
  expect(res.data.period).toEqual({ from: reqFrom, to: reqTo });
  expect(res.data.urls.length).toBeGreaterThan(0);
  for (const entry of res.data.urls) {
    expect(entry.content_hash).toMatch(SHA256_PATTERN);
  }

  const fixturePath = path.join(__dirname, '../fixtures/crawl-manifest/sample.json');
  const fixture = JSON.parse(fs.readFileSync(fixturePath, 'utf8'));
  for (const entry of fixture.urls) {
    expect(entry.content_hash).toMatch(SHA256_PATTERN);
  }
});

test('supports cursor pagination across pages until next_cursor is null', async () => {
  const params = {
    domain: 'example.com',
    from: '2026-01-01T00:00:00Z',
    to: '2026-03-24T00:00:00Z',
    limit: 2,
  };
  const headers = { Authorization: 'Bearer test-key' };

  const page1 = await axios.get(`${baseUrl}/crawl-manifest/v1`, { params, headers });
  expect(page1.status).toBe(200);
  expect(page1.data.total_crawled_urls).toBe(3);
  expect(page1.data.urls).toHaveLength(2);
  expect(typeof page1.data.next_cursor).toBe('string');

  const page2 = await axios.get(`${baseUrl}/crawl-manifest/v1`, {
    params: { ...params, cursor: page1.data.next_cursor },
    headers,
  });
  expect(page2.status).toBe(200);
  expect(page2.data.urls).toHaveLength(1);
  expect(page2.data.next_cursor).toBeNull();

  const badCursor = await axios.get(`${baseUrl}/crawl-manifest/v1`, {
    params: { ...params, cursor: 'not-a-valid-cursor' },
    headers,
    validateStatus: () => true,
  });
  expect(badCursor.status).toBe(400);
});

test('decrements X-RateLimit-Remaining and returns seconds-until-reset in X-RateLimit-Reset', async () => {
  const params = { domain: 'example.com', from: '2026-01-01T00:00:00Z', to: '2026-03-24T00:00:00Z' };
  const headers = { Authorization: 'Bearer test-key' };

  const r1 = await axios.get(`${baseUrl}/crawl-manifest/v1`, { params, headers });
  const r2 = await axios.get(`${baseUrl}/crawl-manifest/v1`, { params, headers });

  const rem1 = parseInt(r1.headers['x-ratelimit-remaining'], 10);
  const rem2 = parseInt(r2.headers['x-ratelimit-remaining'], 10);
  const reset = parseInt(r1.headers['x-ratelimit-reset'], 10);

  expect(rem1).toBe(59);
  expect(rem2).toBe(58);
  expect(reset).toBeGreaterThan(0);
  expect(reset).toBeLessThanOrEqual(3600);
});
