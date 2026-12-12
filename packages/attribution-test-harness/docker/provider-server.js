/**
 * Mock AI provider server for the AIACTA test harness.
 *
 * Implements all provider-side endpoints from the whitepaper:
 *  GET  /crawl-manifest/v1   — Crawl Manifest API (§2.2, §2.3)
 *  POST /citations/dispatch  — Fires citation webhook to publisher (§3.4)
 *  GET  /citations/v1        — Pull API for publishers (§3.7)
 *  GET  /health
 *
 * Rate limits are simulated: 60 requests/hour per domain; X-RateLimit-Remaining
 * decrements per request and X-RateLimit-Reset reports seconds until reset.
 */
'use strict';
const http   = require('http');
const crypto = require('crypto');
const { URL } = require('url');

const PORT          = parseInt(process.env.PORT || '3000', 10);
const SECRET        = process.env.WEBHOOK_HMAC_SECRET || 'test-secret-do-not-use-in-prod';
const PUBLISHER_URL = process.env.PUBLISHER_URL       || 'http://localhost:8081';

const ALLOWED_PURPOSES = new Set(['training', 'rag', 'index', 'quality-eval']);
const RATE_LIMIT_MAX   = 60;
const RATE_WINDOW_SEC  = 3600;

function sha256Hash(label) {
  return 'sha256:' + crypto.createHash('sha256').update(label).digest('hex');
}

// ── Fixtures ──────────────────────────────────────────────────────────────
const CRAWL_MANIFEST = {
  provider: 'mock-provider',
  domain: 'example.com',
  schema_version: '1.0',
  period: { from: '2026-01-01T00:00:00Z', to: '2026-03-24T00:00:00Z' },
  total_crawled_urls: 3,
  next_cursor: null,
  urls: [
    {
      url: 'https://example.com/articles/how-transformers-work',
      last_crawled: '2026-03-10T14:22:05Z',
      crawl_count_30d: 3,
      purpose: ['rag'],
      http_status_at_crawl: 200,
      content_hash: sha256Hash('how-transformers-work'),
    },
    {
      url: 'https://example.com/articles/gradient-descent',
      last_crawled: '2026-03-15T09:00:00Z',
      crawl_count_30d: 1,
      purpose: ['training'],
      http_status_at_crawl: 200,
      content_hash: sha256Hash('gradient-descent'),
    },
    {
      url: 'https://example.com/about',
      last_crawled: '2026-02-01T00:00:00Z',
      crawl_count_30d: 0,
      purpose: ['index'],
      http_status_at_crawl: 200,
      content_hash: sha256Hash('about'),
    },
  ],
};

const SAMPLE_CITATION_EVENT = {
  schema_version: '1.0',
  provider: 'mock-provider',
  event_type: 'citation.generated',
  event_id: 'evt_01TEST000000000000000000',
  idempotency_key: 'idem_01TEST_fixture',
  timestamp: new Date(Math.floor(Date.now() / 60000) * 60000).toISOString().slice(0, 16) + ':00Z', // minute precision §3.2
  citation: {
    url: 'https://example.com/articles/how-transformers-work',
    citation_type: 'factual_source',
    context_summary: 'Used to answer question about self-attention mechanism',
    query_category_l1: 'technology',
    query_category_l2: 'machine_learning',
    model: 'mock-model-v1',
    response_locale: 'en-US',
    user_country: 'US',
  },
  attribution: { display_type: 'inline_link', user_interface: 'chat' },
};

// Stored citation events for the pull API (§3.7)
const citationStore = [SAMPLE_CITATION_EVENT];

// Per-bucket rate-limit state (seconds-until-reset semantics per §2.2)
const rateLimits = new Map();

function getRateLimitHeaders(bucket = 'default') {
  const now = Date.now();
  let state = rateLimits.get(bucket);
  if (!state || now >= state.resetAtMs) {
    state = {
      remaining: RATE_LIMIT_MAX,
      resetAtMs: now + RATE_WINDOW_SEC * 1000,
    };
  }
  const limited = state.remaining <= 0;
  if (!limited) {
    state.remaining -= 1;
  }
  rateLimits.set(bucket, state);
  const resetSeconds = Math.max(1, Math.ceil((state.resetAtMs - now) / 1000));
  return {
    limited,
    headers: {
      'X-RateLimit-Remaining': String(state.remaining),
      'X-RateLimit-Reset': String(resetSeconds),
    },
  };
}

function resetRateLimits() {
  rateLimits.clear();
}

// ── Helpers ───────────────────────────────────────────────────────────────
function readBody(req) {
  return new Promise(resolve => {
    let data = '';
    req.on('data', c => { data += c; });
    req.on('end', () => resolve(data));
  });
}

function json(res, statusCode, obj, extraHeaders = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json',
    'AIACTA-Version': '1.0',
    ...extraHeaders,
  });
  res.end(body);
}

function hasValidBearerAuth(req) {
  const auth = req.headers['authorization'];
  if (!auth || typeof auth !== 'string') return false;
  const match = auth.match(/^Bearer\s+(\S+)$/i);
  return Boolean(match && match[1].trim().length > 0);
}

function encodeCursor(offset) {
  return Buffer.from(JSON.stringify({ offset }), 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  try {
    const parsed = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (parsed && Number.isInteger(parsed.offset) && parsed.offset >= 0) {
      return parsed.offset;
    }
  } catch (_) {
    // fall through
  }
  return null;
}

async function dispatchWebhook(url, event) {
  const payload   = JSON.stringify(event);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const sig = 'sha256=' + crypto.createHmac('sha256', SECRET).update(`${timestamp}.${payload}`).digest('hex');
  return new Promise((resolve, reject) => {
    const u   = new URL(url);
    const req = http.request({
      hostname: u.hostname,
      port: u.port || 80,
      path: u.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(payload),
        'AIACTA-Webhook-Signature': sig,
        'AIACTA-Webhook-Timestamp': timestamp,
      },
    }, res => { res.resume(); res.on('end', resolve); });
    req.setTimeout(10_000, () => reject(new Error('Publisher webhook timeout (§3.5: 10s limit)')));
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

// ── Route handlers ────────────────────────────────────────────────────────
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  // GET /crawl-manifest/v1  — §2.2
  if (req.method === 'GET' && url.pathname === '/crawl-manifest/v1') {
    const domain    = url.searchParams.get('domain');
    const rl        = getRateLimitHeaders(`manifest:${domain || 'global'}`);

    if (!hasValidBearerAuth(req)) {
      return json(res, 401, { error: 'Missing or invalid Bearer token' }, rl.headers);
    }

    if (rl.limited) {
      return json(res, 429, { error: 'Rate limit exceeded (60 requests/hour per domain)' }, rl.headers);
    }

    const from      = url.searchParams.get('from');
    const to        = url.searchParams.get('to');
    const format    = url.searchParams.get('format');
    const purposeQs = url.searchParams.get('purpose');
    const cursor    = url.searchParams.get('cursor');
    const limitRaw  = url.searchParams.get('limit');

    if (!domain || !from || !to) {
      return json(res, 400, { error: 'domain, from, and to are required' }, rl.headers);
    }

    if (format !== null && format.toLowerCase() !== 'json') {
      return json(res, 400, { error: `Unsupported format '${format}'; only 'json' is supported` }, rl.headers);
    }

    const fromDate = new Date(from);
    const toDate   = new Date(to);
    if (Number.isNaN(fromDate.getTime()) || Number.isNaN(toDate.getTime())) {
      return json(res, 400, { error: 'from and to must be valid ISO 8601 timestamps' }, rl.headers);
    }
    if (toDate < fromDate) {
      return json(res, 400, { error: "'from' must be before or equal to 'to'" }, rl.headers);
    }

    // Enforce 90-day range limit (§2.2)
    const rangeDays = (toDate - fromDate) / 86400_000;
    if (rangeDays > 90) {
      return json(res, 400, { error: 'Date range exceeds 90-day maximum (§2.2)' }, rl.headers);
    }

    let purposes = null;
    if (purposeQs !== null) {
      purposes = purposeQs.split(',').map(p => p.trim()).filter(Boolean);
      if (purposes.length === 0 || purposes.some(p => !ALLOWED_PURPOSES.has(p))) {
        return json(
          res,
          400,
          { error: 'Invalid purpose; allowed values: training, rag, index, quality-eval' },
          rl.headers
        );
      }
    }

    let offset = 0;
    if (cursor !== null) {
      const decoded = decodeCursor(cursor);
      if (decoded === null) {
        return json(res, 400, { error: 'Invalid pagination cursor' }, rl.headers);
      }
      offset = decoded;
    }

    let pageSize = null;
    if (limitRaw !== null) {
      pageSize = parseInt(limitRaw, 10);
      if (!Number.isInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
        return json(res, 400, { error: 'limit must be an integer between 1 and 1000' }, rl.headers);
      }
    }

    // Filter fixture URLs by requested period and optional purpose
    let matchingUrls = CRAWL_MANIFEST.urls.filter(entry => {
      const crawledAt = new Date(entry.last_crawled);
      return crawledAt >= fromDate && crawledAt <= toDate;
    });

    if (purposes) {
      matchingUrls = matchingUrls.filter(u => u.purpose.some(p => purposes.includes(p)));
    }

    const totalCrawledUrls = matchingUrls.length;
    const effectiveLimit   = pageSize !== null ? pageSize : Math.max(totalCrawledUrls, 1);
    const pageUrls         = matchingUrls.slice(offset, offset + effectiveLimit);
    const nextOffset       = offset + pageUrls.length;
    const nextCursor       = nextOffset < totalCrawledUrls ? encodeCursor(nextOffset) : null;

    return json(
      res,
      200,
      {
        provider: CRAWL_MANIFEST.provider,
        domain,
        schema_version: '1.0',
        period: { from, to },
        total_crawled_urls: totalCrawledUrls,
        next_cursor: nextCursor,
        urls: pageUrls,
      },
      rl.headers
    );
  }

  // POST /citations/dispatch  — fire webhook to publisher (test helper)
  if (req.method === 'POST' && url.pathname === '/citations/dispatch') {
    const rl    = getRateLimitHeaders('dispatch');
    const body  = await readBody(req);
    const event = body ? { ...SAMPLE_CITATION_EVENT, ...JSON.parse(body) } : SAMPLE_CITATION_EVENT;
    const dest  = `${PUBLISHER_URL}/webhooks/ai-citations`;
    citationStore.push(event);
    try {
      await dispatchWebhook(dest, event);
      return json(res, 202, { status: 'dispatched', event_id: event.event_id }, rl.headers);
    } catch (e) {
      return json(res, 502, { error: `Failed to dispatch to publisher: ${e.message}` }, rl.headers);
    }
  }

  // GET /citations/v1  — Pull API §3.7
  if (req.method === 'GET' && url.pathname === '/citations/v1') {
    const domain = url.searchParams.get('domain');
    const rl     = getRateLimitHeaders(`citations:${domain || 'global'}`);
    const since  = url.searchParams.get('since');
    const cursor = url.searchParams.get('cursor');
    const limit  = Math.min(parseInt(url.searchParams.get('limit') || '1000', 10), 1000);

    if (!domain) return json(res, 400, { error: 'domain is required' }, rl.headers);

    let events = citationStore
      .filter(e => !since || e.timestamp >= since)
      .filter(e => e.citation.url.includes(domain));

    let startIdx = 0;
    if (cursor) {
      const idx = events.findIndex(e => e.event_id === cursor);
      if (idx !== -1) startIdx = idx + 1;
    }

    const page    = events.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < events.length;

    return json(
      res,
      200,
      {
        schema_version: '1.0',
        domain,
        events: page,
        next_cursor: hasMore ? page[page.length - 1].event_id : null,
        count: page.length,
        retention_note: 'Events retained for 90 days (standard) or 365 days (enterprise tier) per §3.7',
      },
      rl.headers
    );
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    const rl = getRateLimitHeaders('health');
    return json(res, 200, { status: 'ok', proposals_implemented: ['1', '2', '3'] }, rl.headers);
  }

  const rl = getRateLimitHeaders('not-found');
  json(res, 404, { error: 'Not found' }, rl.headers);
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`[mock-provider] Listening on :${PORT}`));
}

server.resetRateLimits = resetRateLimits;
server.encodeCursor    = encodeCursor;
module.exports = server; // for testing
