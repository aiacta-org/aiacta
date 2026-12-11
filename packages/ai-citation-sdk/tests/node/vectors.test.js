'use strict';
const crypto = require('crypto');
const path = require('path');
const vectors = require(path.resolve(__dirname, '../../../../shared/test-vectors.json'));
const { verifyWebhookSignature } = require('../../src/node');

describe('shared cross-language test vectors (Node.js)', () => {
  const { secret, payload, cases } = vectors.webhook_signature;

  function sign(ts, body, sec = secret) {
    return 'sha256=' + crypto.createHmac('sha256', sec).update(`${ts}.${body}`).digest('hex');
  }

  test('verifies valid signature at current timestamp', () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = sign(ts, payload);
    expect(verifyWebhookSignature(Buffer.from(payload), ts, sig, secret)).toBe(true);
  });

  test('rejects uppercase hex signature', () => {
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = sign(ts, payload).toUpperCase();
    expect(verifyWebhookSignature(Buffer.from(payload), ts, sig, secret)).toBe(false);
  });

  test('throws on replay-window boundary (> 300s old) and future timestamp (> 300s ahead)', () => {
    const now = Math.floor(Date.now() / 1000);
    const oldTs = String(now - 301);
    const futureTs = String(now + 301);
    expect(() => verifyWebhookSignature(Buffer.from(payload), oldTs, sign(oldTs, payload), secret)).toThrow();
    expect(() => verifyWebhookSignature(Buffer.from(payload), futureTs, sign(futureTs, payload), secret)).toThrow();
  });

  test.each(cases)('vector case: $name', ({ sig_header, secret: caseSecret, expected_valid, expected_error }) => {
    const ts = String(Math.floor(Date.now() / 1000));
    const sec = caseSecret !== undefined ? caseSecret : secret;
    const sig = sig_header !== undefined ? sig_header : sign(ts, payload, sec || 'fallback');
    if (expected_error) {
      expect(() => verifyWebhookSignature(Buffer.from(payload), ts, sig, sec)).toThrow();
    } else {
      expect(verifyWebhookSignature(Buffer.from(payload), ts, sig, sec)).toBe(expected_valid);
    }
  });
});
