const crypto = require('crypto');
const { verifyWebhookSignature } = require('../../../packages/ai-citation-sdk/src/node/signature');

function makeSignedPayload(body, secret) {
  const ts = String(Math.floor(Date.now() / 1000));
  const sig = 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
  return { ts, sig, body };
}

const SECRET = 'test-secret';
const payload = JSON.stringify({
  schema_version: '1.0',
  provider: 'test-provider',
  event_type: 'citation.generated',
  event_id: 'test-event-123',
  idempotency_key: 'idem-test-456',
  timestamp: new Date().toISOString(),
  citation: {
    url: 'https://example.com/article',
    citation_type: 'factual_source',
  },
  attribution: {
    display_type: 'inline_link',
    user_interface: 'chat',
  },
});

describe('nextjs example route', () => {
  test('verifies valid signature', async () => {
    const { ts, sig, body } = makeSignedPayload(payload, SECRET);
    const valid = verifyWebhookSignature(
      Buffer.from(body),
      ts,
      sig,
      SECRET
    );
    expect(valid).toBe(true);
  });

  test('rejects invalid signature', async () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const invalidSig = 'sha256=' + '0'.repeat(64);
    const valid = verifyWebhookSignature(
      Buffer.from(payload),
      ts,
      invalidSig,
      SECRET
    );
    expect(valid).toBe(false);
  });

  test('verifyWebhookSignature throws for old timestamp', () => {
    const oldTs = String(Math.floor(Date.now() / 1000) - 400);
    expect(() => verifyWebhookSignature(
      Buffer.from(payload),
      oldTs,
      'sha256=' + crypto.createHmac('sha256', SECRET).update(`${oldTs}.${payload}`).digest('hex'),
      SECRET
    )).toThrow('Timestamp outside tolerance window');
  });
});
