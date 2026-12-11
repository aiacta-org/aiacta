/**
 * Next.js example — citation webhook receiver with crawl-purpose logging
 *
 * Demonstrates using @aiacta-org/ai-citation-sdk functions in a Next.js
 * app router route handler with raw-body handling, signature verification,
 * idempotent storage, and AIACTA-Crawl-Purpose header logging.
 *
 * FILE: examples/nextjs/route.js
 * Place this at: /app/api/citations/route.js in a Next.js project
 *
 * USAGE:
 *   npx create-next-app@latest --typescript
 *   copy examples/nextjs/route.js to app/api/citations/route.js
 *   npm run dev
 *   POST to http://localhost:3000/api/citations
 *
 * The handler:
 *   1. Parses raw body for signature verification (§3.4 — HMAC over raw bytes)
 *   2. Verifies AIACTA-Webhook-Timestamp and AIACTA-Webhook-Signature headers
 *   3. Logs AIACTA-Crawl-Purpose header for analytics (Proposal 1 §2.1)
 *   4. Handles idempotent storage to avoid duplicate processing (§3.2)
 *   5. Responds 200 immediately, processes event asynchronously (§3.5)
 */

'use strict';
const crypto = require('crypto');
const {
  verifyWebhookSignature,
  processEvent,
} = require('../../packages/ai-citation-sdk/src/node/index');
const { Readable } = require('stream');

// Idempotency store — replace with Redis/DynamoDB in production
const idempotencyStore = new Set();

const TIMESTAMP_TOLERANCE_SECONDS = 300;

/**
 * POST /api/citations — receive signed citation events from AI providers.
 *
 * The AI provider POSTs a JSON body signed with the shared secret in the
 * AIACTA-Webhook-Signature header, with a timestamp in
 * AIACTA-Webhook-Timestamp. The body must be sent as raw bytes (Next.js
 * default behaves like express.raw() when content-type is application/json).
 */
export async function POST(request) {
  const headers = request.headers;

  // 1. Read headers
  const tsHeader = headers['aiacta-webhook-timestamp'];
  const sigHeader = headers['aiacta-webhook-signature'];
  const crawlPurpose =
    headers['aiacta-crawl-purpose'] ||
    headers['x-aiacta-crawl-purpose'] ||
    'unknown';

  // Log crawl-purpose for analytics
  console.log('[aiacta] Crawl-Purpose:', crawlPurpose);

  if (!tsHeader || !sigHeader) {
    return new Response(
      JSON.stringify({ error: 'Missing AIACTA-Webhook-Timestamp or Signature header' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 2. Verify timestamp is within tolerance window (§3.4 — replay attack prevention)
  const parsedTimestamp = parseInt(tsHeader, 10);
  if (!Number.isFinite(parsedTimestamp)) {
    return new Response(
      JSON.stringify({ error: 'Invalid timestamp format' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  const now = Math.floor(Date.now() / 1000);
  if (Math.abs(now - parsedTimestamp) > TIMESTAMP_TOLERANCE_SECONDS) {
    return new Response(
      JSON.stringify({ error: 'Timestamp outside 5-minute tolerance window' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 3. Read raw body bytes — signature is computed over raw bytes, not parsed JSON
  const rawBytes = await request.body;
  if (!rawBytes || rawBytes.length === 0) {
    return new Response(
      JSON.stringify({ error: 'Empty body' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // Ensure Buffer
  const bodyBuffer = Buffer.isBuffer(rawBytes) ? rawBytes : Buffer.from(rawBytes);

  // 4. Verify HMAC-SHA256 signature (§3.4A)
  const secret = process.env.WEBHOOK_SECRET || 'dev-secret-change-in-production';
  const valid = verifyWebhookSignature(bodyBuffer, tsHeader, sigHeader, secret);
  if (!valid) {
    return new Response(
      JSON.stringify({ error: 'Invalid signature' }),
      { status: 401, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 5. Parse the JSON body
  let payload;
  try {
    payload = JSON.parse(bodyBuffer.toString('utf-8'));
  } catch (e) {
    return new Response(
      JSON.stringify({ error: 'Invalid JSON body' }),
      { status: 400, headers: { 'Content-Type': 'application/json' } }
    );
  }

  // 6. Respond immediately (§3.5 — publisher must respond within 10 seconds)
  const res = new Response(
    JSON.stringify({ status: 'accepted' }),
    { status: 200, headers: { 'Content-Type': 'application/json' } }
  );

  // 7. Process event asynchronously (idempotency + onEvent handler)
  await processEvent(payload, {
    isProcessed: async (k) => idempotencyStore.has(k),
    markProcessed: async (k) => idempotencyStore.add(k),
    onEvent: async (event) => {
      console.log('[aiacta] Citation received:', {
        event_id: event.event_id,
        provider: event.provider,
        crawl_purpose: crawlPurpose,
        cited_url: event.citation?.url,
        event_type: event.event_type,
      });
      // TODO: persist to database, trigger notifications, etc.
    },
  }).catch((err) =>
    console.error('[aiacta] handler error:', err)
  );

  return res;
}
