const crypto = require('crypto');
const { readHeader } = require('../../../packages/ai-citation-sdk/src/node/headers');
const { createExpressMiddleware } = require('../../../packages/ai-citation-sdk/src/node/middleware');

function makeSignedBody(body, secret) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  return { ts, sig, body };
}

const SECRET = 'test-secret';
const body = JSON.stringify({ idempotency_key: 'k', event_type: 'citation.generated' });

describe('express example middleware', () => {
  test('readHeader recognizes AIACTA-Crawl-Purpose', () => {
    const r = readHeader(
      { 'aiacta-crawl-purpose': 'rag' },
      'Crawl-Purpose'
    );
    expect(r.value).toBe('rag');
    expect(r.conflict).toBe(false);
  });

  test('readHeader falls back to X- prefix', () => {
    const r = readHeader(
      { 'x-aiacta-crawl-purpose': 'training' },
      'Crawl-Purpose'
    );
    expect(r.value).toBe('training');
    expect(r.legacy).toBe(true);
  });

  test('readHeader flags conflicting values', () => {
    const r = readHeader(
      { 'aiacta-crawl-purpose': 'rag', 'x-aiacta-crawl-purpose': 'training' },
      'Crawl-Purpose'
    );
    expect(r.conflict).toBe(true);
    expect(r.value).toBe('rag');
  });

  test('createExpressMiddleware verifies valid signature', async () => {
    const { ts, sig, body: signedBody } = makeSignedBody(body, SECRET);

    const mw = createExpressMiddleware({
      secret: SECRET,
      store: { exists: async () => false, set: async () => {} },
      onEvent: async () => {},
    });

    const req = {
      headers: {
        'aiacta-webhook-timestamp': ts,
        'aiacta-webhook-signature': sig,
        'aiacta-crawl-purpose': 'rag',
      },
      body: Buffer.from(signedBody),
    };
    const res = { statusCode: null, body: null,
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; } };

    await mw(req, res);
    expect(res.statusCode).toBe(200);
  });

  test('createExpressMiddleware rejects invalid signature', async () => {
    const { ts, body: signedBody } = makeSignedBody(body, SECRET);

    const mw = createExpressMiddleware({
      secret: SECRET,
      store: { exists: async () => false, set: async () => {} },
      onEvent: async () => {},
    });

    const req = {
      headers: {
        'aiacta-webhook-timestamp': ts,
        'aiacta-webhook-signature': 'sha256=' + '0'.repeat(64),
      },
      body: Buffer.from(signedBody),
    };
    const res = { statusCode: null, body: null,
      status(c) { this.statusCode = c; return this; },
      json(b) { this.body = b; return this; } };

    await mw(req, res);
    expect(res.statusCode).toBe(401);
  });
});
