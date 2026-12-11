/**
 * VWP Gateway — validates outbound citation webhook events before
 * they are dispatched to publisher endpoints.
 *
 * Pipeline:
 *  1. Verify provider identity (HMAC or Ed25519 signature)
 *  2. Proof-of-Inference (PoI) check
 *  3. Anti-Sybil velocity throttle
 *  4. Fraud Pattern Engine scan (async, non-blocking)
 *  5. Forward to publisher webhook endpoint
 */
'use strict';
const express   = require('express');
const axios     = require('axios');
const { verifyProviderSignature } = require('./verify-provider-signature');
const { checkPoI }                = require('./proof-of-inference');
const { checkVelocityGateway }    = require('./velocity-throttle');
const { forwardWebhook }          = require('./webhook-forwarder');
const { readHeader }               = require('./headers');

const app = express();
app.use(express.raw({ type: 'application/json' }));

const AAC_SERVER_URL   = process.env.AAC_SERVER_URL || 'http://localhost:3100';
const AIACTA_INTERNAL_KEY = process.env.AIACTA_INTERNAL_KEY || '';

function resolvePublisherWebhookUrl(event) {
  return event._publisher_webhook_url
    || event.publisher_webhook_url
    || event.publisher?.webhook_url
    || null;
}

async function resolvePublisherWebhook(domain) {
  if (!domain) return null;

  try {
    const res = await axios.get(
      `${AAC_SERVER_URL}/internal/publishers/${encodeURIComponent(domain)}/webhook`,
      {
        headers: AIACTA_INTERNAL_KEY ? { 'AIACTA-Internal-Key': AIACTA_INTERNAL_KEY } : {},
        timeout: 3_000,
      }
    );
    return res.data?.webhook_url ?? null;
  } catch (err) {
    console.warn(`[vwp-gateway] Could not resolve webhook for ${domain}: ${err.message}`);
    return null;
  }
}

app.post('/gateway/dispatch', async (req, res) => {
  const tsHeader  = readHeader(req.headers, 'Timestamp');
  const sigHeader = readHeader(req.headers, 'Signature');
  const provHeader = readHeader(req.headers, 'Provider');
  if (tsHeader.conflict || sigHeader.conflict || provHeader.conflict) {
    return res.status(400).json({ error: 'Conflicting AIACTA-* and X-AIACTA-* headers' });
  }
  const timestamp  = tsHeader.value;
  const signature  = sigHeader.value;
  const providerId = provHeader.value;
  const rawBody    = req.body;

  // Step 1: Verify provider identity
  const sigOk = verifyProviderSignature(rawBody, timestamp, signature, providerId);
  if (!sigOk) return res.status(401).json({ error: 'Provider signature invalid' });

  const event = JSON.parse(rawBody.toString());

  // Step 2: Proof-of-Inference check
  const poi = await checkPoI(event);
  if (!poi.valid) return res.status(422).json({ error: `PoI check failed: ${poi.reason}` });

  // Step 3: Anti-Sybil velocity check
  const domain = event.citation?.url ? new URL(event.citation.url).hostname : null;
  if (domain) {
    const velocity = checkVelocityGateway(domain);
    if (!velocity.allowed) {
      // Move to Hold/Escrow — do not reject, just flag
      event._hold = true;
      event._hold_reason = velocity.reason;
    }
  }

  let publisherWebhookUrl = resolvePublisherWebhookUrl(event);
  if (!event._hold && !publisherWebhookUrl && domain) {
    publisherWebhookUrl = await resolvePublisherWebhook(domain);
  }

  // Step 4: Forward to publisher (async)
  if (publisherWebhookUrl) {
    event._publisher_webhook_url = publisherWebhookUrl;
  } else if (!event._hold) {
    event._hold = true;
    event._hold_reason = domain
      ? `No webhook URL registered for publisher domain: ${domain}`
      : 'Publisher webhook destination missing';
  }

  res.status(202).json({ status: event._hold ? 'hold' : 'dispatched', hold_reason: event._hold_reason });
  if (!event._hold) {
    forwardWebhook(event, providerId).catch(err =>
      console.error('[vwp-gateway] forward error:', err.message));
  }
});

app.get('/health', (_, res) => res.json({ status: 'ok' }));

module.exports = app;
if (require.main === module) app.listen(process.env.PORT || 3200, () => console.log('VWP Gateway :3200'));
