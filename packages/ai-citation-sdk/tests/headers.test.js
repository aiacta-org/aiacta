const crypto = require('crypto');
const { readHeader } = require('../src/node/headers');
const { createExpressMiddleware } = require('../src/node/middleware');

const SECRET = 'test-secret';

function signed(body) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = 'sha256=' + crypto.createHmac('sha256', SECRET).update(`${ts}.${body}`).digest('hex');
  return { ts, sig };
}

function call(headers, body) {
  const mw = createExpressMiddleware({
    secret: SECRET,
    store: {},
    onEvent: async () => {},
  });
  const res = { statusCode: null, body: null,
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; } };
  return mw({ headers, body: Buffer.from(body) }, res).then(() => res);
}

describe('readHeader', () => {
  let warn;
  beforeEach(() => { warn = jest.spyOn(console, 'warn').mockImplementation(() => {}); });
  afterEach(() => warn.mockRestore());

  test('returns canonical header', () => {
    expect(readHeader({ 'aiacta-webhook-signature': 'a' }, 'Webhook-Signature'))
      .toEqual({ value: 'a', legacy: false, conflict: false });
  });
  test('falls back to legacy X- header', () => {
    const r = readHeader({ 'x-aiacta-webhook-timestamp': '1' }, 'Webhook-Timestamp');
    expect(r).toEqual({ value: '1', legacy: true, conflict: false });
  });
  test('flags conflicting values, prefers canonical', () => {
    const r = readHeader({ 'aiacta-crawl-purpose': 'rag', 'x-aiacta-crawl-purpose': 'training' }, 'Crawl-Purpose');
    expect(r.conflict).toBe(true);
    expect(r.value).toBe('rag');
  });
  test('missing header', () => {
    expect(readHeader({}, 'Signature').value).toBeUndefined();
  });
});

describe('express middleware header handling', () => {
  const body = JSON.stringify({ idempotency_key: 'k', event_type: 'citation.generated' });

  test('accepts canonical AIACTA-Webhook-* headers', async () => {
    const { ts, sig } = signed(body);
    const res = await call({ 'aiacta-webhook-timestamp': ts, 'aiacta-webhook-signature': sig }, body);
    expect(res.statusCode).toBe(200);
  });
  test('still accepts legacy X-AIACTA-Webhook-* headers', async () => {
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    const { ts, sig } = signed(body);
    const res = await call({ 'x-aiacta-webhook-timestamp': ts, 'x-aiacta-webhook-signature': sig }, body);
    expect(res.statusCode).toBe(200);
  });
  test('rejects conflicting canonical and legacy signatures', async () => {
    const { ts, sig } = signed(body);
    const res = await call({
      'aiacta-webhook-timestamp': ts, 'aiacta-webhook-signature': sig,
      'x-aiacta-webhook-signature': 'sha256=' + '0'.repeat(64),
    }, body);
    expect(res.statusCode).toBe(400);
  });
});
