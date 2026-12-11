/**
 * Enrollment validation & uniqueness tests (§7.4, §7.6).
 */
process.env.AAC_DB_PATH        = ':memory:';
process.env.PROVENANCE_API_KEY = 'test-provenance-key';
process.env.AIACTA_API_KEY     = 'test-api-key';

const request = require('supertest');
const { app, initDb } = require('../src/index');

function withApiKey(req) {
  return req.set('AIACTA-API-Key', process.env.AIACTA_API_KEY);
}

beforeAll(() => { initDb(); });

describe('Enrollment validation & constraints', () => {
  test('rejects duplicate provider names with 409', async () => {
    const first = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'Unique Provider', contribution_mode: 'pcf', pcf_rate: 0.0005 });
    expect(first.status).toBe(201);

    const dup = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'Unique Provider', contribution_mode: 'pcf', pcf_rate: 0.0005 });
    expect(dup.status).toBe(409);
  });

  test('rejects out-of-range or non-numeric rpa_rate and pcf_rate with 400', async () => {
    const negRpa = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'Neg RPA', contribution_mode: 'rpa', rpa_rate: -5 });
    expect(negRpa.status).toBe(400);

    const highRpa = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'High RPA', contribution_mode: 'rpa', rpa_rate: 0.05 });
    expect(highRpa.status).toBe(400);

    const lowPcf = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'Low PCF', contribution_mode: 'pcf', pcf_rate: 0.00001 });
    expect(lowPcf.status).toBe(400);

    const highPcf = await withApiKey(request(app)
      .post('/v1/enrollment/providers'))
      .send({ name: 'High PCF', contribution_mode: 'pcf', pcf_rate: 0.01 });
    expect(highPcf.status).toBe(400);
  });

  test('rejects non-string domain with 400 instead of 500', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/publishers'))
      .send({ domain: 12345 });
    expect(res.status).toBe(400);
  });

  test('rejects invalid reward_tier and content_license values with 400', async () => {
    const badTier = await withApiKey(request(app)
      .post('/v1/enrollment/publishers'))
      .send({ domain: 'tier-test.com', reward_tier: 'vip-gold' });
    expect(badTier.status).toBe(400);

    const badLicense = await withApiKey(request(app)
      .post('/v1/enrollment/publishers'))
      .send({ domain: 'license-test.com', content_license: 'invalid license!' });
    expect(badLicense.status).toBe(400);
  });

  test('accepts valid reward_tier and content_license values', async () => {
    const res = await withApiKey(request(app)
      .post('/v1/enrollment/publishers'))
      .send({ domain: 'valid-enum.com', reward_tier: 'licensing-only', content_license: 'none' });
    expect(res.status).toBe(201);
  });
});
