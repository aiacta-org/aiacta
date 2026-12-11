/**
 * Express example — citation webhook receiver with crawl-purpose logging
 *
 * Demonstrates using @aiacta-org/ai-citation-sdk createExpressMiddleware
 * with raw-body handling, signature verification, idempotent storage,
 * and AIACTA-Crawl-Purpose header logging (Proposal 1 §2.1).
 *
 * USAGE:
 *   npm install express
 *   WEBHOOK_SECRET=your-secret node server.js
 *
 * The server:
 *   1. Parses raw body with express.raw() — required for signature verification (§3.4)
 *   2. Logs AIACTA-Crawl-Purpose header for analytics
 *   3. Uses createExpressMiddleware for signature verification + idempotency
 *   4. Responds 200 immediately, processes event asynchronously (§3.5)
 */

'use strict';
const express = require('express');
const { createExpressMiddleware } = require('../../packages/ai-citation-sdk/src/node/middleware');

const app = express();
const PORT = process.env.PORT || 3000;

// In-memory idempotency store — replace with Redis/DynamoDB in production
const idempotencyStore = new Set();

const store = {
  exists: async (k) => idempotencyStore.has(k),
  set: async (k) => idempotencyStore.add(k),
};

// Crawl-purpose logging middleware (runs before the SDK middleware)
const crawlPurposeLogger = (req, res, next) => {
  const crawlPurpose =
    req.headers['aiacta-crawl-purpose'] ||
    req.headers['x-aiacta-crawl-purpose'] ||
    'unknown';
  console.log('[aiacta] Crawl-Purpose:', crawlPurpose);
  next();
};

// Main middleware: signature verification + idempotency
const sdkMiddleware = createExpressMiddleware({
  secret: process.env.WEBHOOK_SECRET || 'dev-secret-change-in-production',
  store,
  onEvent: async (event) => {
    console.log('[aiacta] Citation received:', {
      event_id: event.event_id,
      provider: event.provider,
      cited_url: event.citation?.url,
      event_type: event.event_type,
    });
    // TODO: persist to database, trigger notifications, etc.
  },
});

// Raw-body parser + crawl-purpose logger + SDK middleware
app.use(
  '/webhooks/ai-citations',
  express.raw({ type: 'application/json' }),
  crawlPurposeLogger,
  sdkMiddleware,
);

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    endpoint: 'POST /webhooks/ai-citations',
    aiacta_proposals: ['2 (webhooks)', '1 (crawl-purpose)'],
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`Express example running on port ${PORT}`);
  console.log(`  Test: curl -X POST http://localhost:${PORT}/webhooks/ai-citations`);
  console.log(`  Health: curl http://localhost:${PORT}/health`);
});

module.exports = app; // exported for testing
