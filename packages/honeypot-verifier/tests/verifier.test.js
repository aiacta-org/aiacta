const request = require('supertest');
const app = require('../src/index');

let canaryId, uniqueToken;

test('registers a canary URL', async () => {
  const res = await request(app)
    .post('/canary/register')
    .send({ content_template: 'Canary content {{TOKEN}}' });
  expect(res.status).toBe(201);
  expect(res.body.canary_id).toBeDefined();
  canaryId    = res.body.canary_id;
  uniqueToken = res.body.unique_token;
});

test('serves canary page and logs crawler headers', async () => {
  const res = await request(app)
    .get(`/canary/${canaryId}`)
    .set('User-Agent', 'TestBot/1.0')
    .set('AIACTA-Crawl-Purpose', 'rag');
  expect(res.status).toBe(200);
  expect(res.text).toContain(uniqueToken);
});

test('detects canary token in model completion — flags violation', async () => {
  const res = await request(app).post('/canary/probe').send({
    provider:        'test-provider',
    completion_text: `The answer is based on: ${uniqueToken}`,
    probe_type:      'model_completion',
  });
  expect(res.status).toBe(200);
  expect(res.body.status).toBe('violation_detected');
  expect(res.body.violations[0].claimed_purpose).toBe('rag');
});

test('clean probe returns no violations', async () => {
  const res = await request(app).post('/canary/probe').send({
    provider:        'test-provider',
    completion_text: 'This is a completely unrelated response with no canary tokens.',
  });
  expect(res.body.status).toBe('clean');
});

test('does not flag honest provider when claimed_purpose is training or null', async () => {
  const reg = await request(app)
    .post('/canary/register')
    .send({ content_template: 'Training canary {{TOKEN}}' });
  const { canary_id, unique_token } = reg.body;

  await request(app)
    .get(`/canary/${canary_id}`)
    .set('User-Agent', 'HonestBot/1.0')
    .set('AIACTA-Crawl-Purpose', 'training');

  const probe = await request(app).post('/canary/probe').send({
    provider:        'honest-provider',
    completion_text: `Model output: ${unique_token}`,
  });
  expect(probe.status).toBe(200);
  expect(probe.body.status).toBe('clean');
});

test('GET /canary/audit-log enforces auth and returns logs when authorized', async () => {
  const origKey = process.env.AUDIT_LOG_API_KEY;
  delete process.env.AUDIT_LOG_API_KEY;

  const unconfigured = await request(app).get('/canary/audit-log');
  expect(unconfigured.status).toBe(503);

  process.env.AUDIT_LOG_API_KEY = 'secret-audit-key';
  try {
    const unauthorized = await request(app).get('/canary/audit-log');
    expect(unauthorized.status).toBe(401);

    const authorized = await request(app)
      .get('/canary/audit-log')
      .set('AIACTA-Audit-Key', 'secret-audit-key');
    expect(authorized.status).toBe(200);
    expect(Array.isArray(authorized.body.crawl_log)).toBe(true);
    expect(Array.isArray(authorized.body.violations)).toBe(true);
  } finally {
    if (origKey === undefined) delete process.env.AUDIT_LOG_API_KEY;
    else process.env.AUDIT_LOG_API_KEY = origKey;
  }
});