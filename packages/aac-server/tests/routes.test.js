/**
 * AAC Server route tests.
 * better-sqlite3 uses an in-memory DB (:memory:) during tests via AAC_DB_PATH env.
 *
 * IMPORTANT: env vars must be set BEFORE requiring the app, because apiKey.js reads process.env at module-load time.
 */
process.env.AAC_DB_PATH        = ':memory:';
process.env.PROVENANCE_API_KEY = 'test-provenance-key';
// Set the API key so requireApiKey middleware passes in tests.
// Name matches whatever env var apiKey.js reads — update if you renamed it.
process.env.AIACTA_API_KEY     = 'test-api-key';

const request = require('supertest');
const { app, initDb } = require('../src/index');


/**
 * Attach the API key header to any request that hits a protected route.
 * Header name must match what apiKey.js reads — AIACTA-API-Key.
 */
function withApiKey(req) {
  return req.set('AIACTA-API-Key', process.env.AIACTA_API_KEY);
}

beforeAll(() => { initDb(); });

// ── Health ─────────────────────────────────────────────────────────────────
describe('Health', () => {
  test('GET /health returns ok', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.spec).toBe('AIACTA/1.0');
  });
});

// ── Auth guard ─────────────────────────────────────────────────────────────
describe('Auth middleware', () => {
  test('enrollment rejects request with no API key', async () => {
    const res = await request(app)
      .post('/v1/enrollment/providers')
      .send({ name: 'Unauthed', contribution_mode: 'pcf', pcf_rate: 0.001 });
    // 401 = key configured but not provided; 503 = key not configured at all
    expect([401, 503]).toContain(res.status);
  });
});

// ── Provider enrollment ────────────────────────────────────────────────────
describe('Enrollment — providers', () => {
  test('creates a provider with PCF contribution mode', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'Test Provider', contribution_mode: 'pcf', pcf_rate: 0.001 });
    expect([200, 201]).toContain(res.status);
    expect(res.body.provider_id).toBeDefined();
    expect(res.body.status).toBe('active');
  });

  test('creates a provider with RPA contribution mode', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'RPA Provider', contribution_mode: 'rpa', rpa_rate: 0.01 });
    expect([200, 201]).toContain(res.status);
  });

  test('rejects invalid contribution_mode', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'Bad', contribution_mode: 'invalid' });
    expect(res.status).toBe(400);
  });

  test('requires name field', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ contribution_mode: 'pcf' });
    expect(res.status).toBe(400);
  });
});

// ── Publisher enrollment ───────────────────────────────────────────────────
describe('Enrollment — publishers', () => {
  test('creates a publisher', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/publishers'))
      .send({ domain: 'test-pub.com', reward_tier: 'standard', content_license: 'CC-BY-SA-4.0' });
    expect([200, 201]).toContain(res.status);
    expect(res.body.publisher_id).toBeDefined();
    expect(res.body.status).toBe('pending');
    expect(res.body.verification_txt_record).toBeDefined();
  });
});

// ── Citations ──────────────────────────────────────────────────────────────
describe('Citations', () => {
  test('ingests a single citation event', async () => {
    const event = {
      schema_version: '1.0', provider: 'test-provider',
      event_type: 'citation.generated',
      event_id: 'evt_test_001', idempotency_key: 'idem_test_001',
      timestamp: '2026-03-24T09:14:00Z',
      citation: {
        url: 'https://test-pub.com/article', citation_type: 'factual_source',
        query_category_l1: 'technology', model: 'test-model', user_country: 'US',
      },
      attribution: { display_type: 'inline_link', user_interface: 'chat' },
    };
    const res = await request(app).post('/v1/citations/ingest').send(event);
    expect([200, 202]).toContain(res.status);
    expect(res.body.accepted).toBe(1);
    expect(res.body.duplicates).toBe(0);
    expect(res.body.total_received).toBe(1);
  });

  test('returns 400 if from/to missing in summary', async () => {
    const res = await request(app).get('/v1/citations/summary');
    expect(res.status).toBe(400);
  });

  test('reports duplicate ingests honestly', async () => {
    const event = {
      schema_version: '1.0', provider: 'test-provider',
      event_type: 'citation.generated',
      event_id: 'evt_duplicate_001', idempotency_key: 'idem_duplicate_001',
      timestamp: '2026-03-24T09:14:00Z',
      citation: { url: 'https://test-pub.com/duplicate', citation_type: 'factual_source',
                  query_category_l1: 'technology' },
    };
    const first  = await request(app).post('/v1/citations/ingest').send(event);
    const second = await request(app).post('/v1/citations/ingest').send(event);

    expect(first.status).toBe(202);
    expect(first.body.accepted).toBe(1);
    expect(first.body.duplicates).toBe(0);
    expect(first.body.classifications[0].status).toBe('inserted');

    expect(second.status).toBe(202);
    expect(second.body.accepted).toBe(0);
    expect(second.body.duplicates).toBe(1);
    expect(second.body.classifications[0].status).toBe('duplicate');
  });

  test('pull API applies since filtering', async () => {
    // Enrollment is a protected route — must use withApiKey()
    await withApiKey(request(app)
      .post('/v1/enrollment/publishers'))
      .send({ domain: 'since-filter.com', reward_tier: 'standard' });

    const oldEvent = {
      schema_version: '1.0', provider: 'test-provider',
      event_type: 'citation.generated',
      event_id: 'evt_since_old', idempotency_key: 'idem_since_old',
      timestamp: '2026-03-10T00:00:00Z',
      citation: { url: 'https://since-filter.com/old', citation_type: 'factual_source',
                  query_category_l1: 'technology' },
    };
    const newEvent = {
      schema_version: '1.0', provider: 'test-provider',
      event_type: 'citation.generated',
      event_id: 'evt_since_new', idempotency_key: 'idem_since_new',
      timestamp: '2026-03-25T00:00:00Z',
      citation: { url: 'https://since-filter.com/new', citation_type: 'factual_source',
                  query_category_l1: 'technology' },
    };

    await request(app).post('/v1/citations/ingest').send(oldEvent);
    await request(app).post('/v1/citations/ingest').send(newEvent);

    const res = await request(app)
      .get('/v1/citations/pull')
      .query({ domain: 'since-filter.com', since: '2026-03-20T00:00:00Z' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.events[0].idempotency_key).toBe('idem_since_new');
  });
});

// ── Provenance ─────────────────────────────────────────────────────────────
describe('Provenance', () => {
  test('query returns stored event rows using valid schema columns', async () => {
    const event = {
      schema_version: '1.0', provider: 'test-provider',
      event_type: 'citation.generated',
      event_id: 'evt_prov_001', idempotency_key: 'poi_lookup_key_001',
      timestamp: '2026-03-26T09:14:00Z',
      citation: { url: 'https://test-pub.com/provenance', citation_type: 'factual_source',
                  query_category_l1: 'technology', model: 'test-model' },
    };
    await request(app).post('/v1/citations/ingest').send(event);

    const res = await request(app)
      .post('/v1/provenance/query')
      .set('AIACTA-Provenance-Key', process.env.PROVENANCE_API_KEY)
      .send({ poi_token: 'poi_lookup_key_001' });

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.matched_events[0].id).toBeDefined();
    expect(res.body.matched_events[0].idempotency_key).toBe('poi_lookup_key_001');
  });

  test('audit trail includes idempotency_key for event correlation', async () => {
    const event = {
      schema_version: '1.0', provider: 'test-provider',
      event_type: 'citation.generated',
      event_id: 'evt_prov_002', idempotency_key: 'audit_lookup_key_001',
      timestamp: '2026-03-27T09:14:00Z',
      citation: { url: 'https://test-pub.com/audit-trail', citation_type: 'factual_source',
                  query_category_l1: 'technology', model: 'test-model' },
    };
    await request(app).post('/v1/citations/ingest').send(event);

    const encodedUrl = encodeURIComponent('https://test-pub.com/audit-trail');
    const res = await request(app)
      .get(`/v1/provenance/audit-trail/${encodedUrl}`)
      .set('AIACTA-Provenance-Key', process.env.PROVENANCE_API_KEY);

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(1);
    expect(res.body.audit_trail[0].id).toBeDefined();
    expect(res.body.audit_trail[0].idempotency_key).toBe('audit_lookup_key_001');
  });
});

describe('Per-provider idempotency scoping (§3.2, #268)', () => {
  test('allows same idempotency_key across different providers while deduplicating same provider', async () => {
    const base = {
      schema_version: '1.0',
      event_type: 'citation.generated',
      idempotency_key: 'shared_key_001',
      timestamp: '2026-03-28T12:00:00Z',
      citation: {
        url: 'https://example.com/article',
        citation_type: 'factual_source',
        query_category_l1: 'technology',
      },
    };

    const r1 = await request(app).post('/v1/citations/ingest').send({
      ...base,
      provider: 'provider-a',
      event_id: 'evt_a_1',
    });
    expect(r1.status).toBe(202);
    expect(r1.body.accepted).toBe(1);

    const r2 = await request(app).post('/v1/citations/ingest').send({
      ...base,
      provider: 'provider-b',
      event_id: 'evt_b_1',
    });
    expect(r2.status).toBe(202);
    expect(r2.body.accepted).toBe(1);
    expect(r2.body.duplicates).toBe(0);

    const r3 = await request(app).post('/v1/citations/ingest').send({
      ...base,
      provider: 'provider-a',
      event_id: 'evt_a_2',
    });
    expect(r3.status).toBe(202);
    expect(r3.body.accepted).toBe(0);
    expect(r3.body.duplicates).toBe(1);
  });
});
