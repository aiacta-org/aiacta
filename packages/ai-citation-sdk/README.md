# @aiacta-org/ai-citation-sdk

> Webhook receiver SDK for [AIACTA](https://github.com/mobeloper/aiacta/blob/main/publications/AIACTA_FrameworkV1_0_EricMichel_2026March24.pdf) citation events. Verifies signatures, handles idempotency, and provides ready-to-use Express middleware (Proposal 2, §3.4).

[![npm version](https://img.shields.io/npm/v/@aiacta-org/ai-citation-sdk.svg)](https://www.npmjs.com/package/@aiacta-org/ai-citation-sdk)
[![PyPI version](https://img.shields.io/pypi/v/ai-citation-sdk.svg)](https://pypi.org/project/ai-citation-sdk/)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](../../LICENSE)
[![AIACTA Spec](https://img.shields.io/badge/spec-AIACTA%2F1.0-orange.svg)](../../docs/proposals/proposal-2-citation-webhooks.md)

Available in **Node.js**, **Python**, and **Go**.

---

## What is this?

When an AI provider (Anthropic, OpenAI, Google, etc.) cites your content in a response, they POST a signed event to your `Citation-Webhook` endpoint. This SDK handles the security and plumbing so you can focus on what to do with the data.

It provides:
- **Signature verification** — HMAC-SHA256 with constant-time comparison (prevents timing attacks)
- **Replay attack prevention** — timestamps validated within a ±5-minute window
- **Idempotency** — duplicate events are safely ignored
- **Express middleware** — drop-in handler for Node.js servers
- **Retry schedule** — implements the §3.5 six-attempt delivery retry

---

## Install

**Node.js**
```bash
npm install @aiacta-org/ai-citation-sdk
pip install "git+[https://github.com/aiacta-org/aiacta.git#subdirectory=packages/ai-citation-sdk/src/python](https://github.com/aiacta-org/aiacta.git#subdirectory=packages/ai-citation-sdk/src/python)"
go get [github.com/aiacta-org/aiacta/packages/ai-citation-sdk/src/go](https://github.com/aiacta-org/aiacta/packages/ai-citation-sdk/src/go)
const express = require('express');
const { createExpressMiddleware } = require('@aiacta-org/ai-citation-sdk');

const app = express();

// IMPORTANT: express.raw() must come before the middleware.
// Signature verification requires the raw bytes, not parsed JSON.
app.post(
  '/webhooks/ai-citations',
  express.raw({ type: 'application/json' }),
  createExpressMiddleware({
    secret: process.env.WEBHOOK_SECRET,

    // Idempotency store — prevents processing the same event twice.
    // Replace with your database in production.
    store: {
      exists: async (key) => await db.citations.exists({ idempotency_key: key }),
      set:    async (key) => await db.citations.markProcessed(key),
    },

    // Called once per unique, verified event
    onEvent: async (event) => {
      console.log('Citation received:', event.citation.url);
      await db.citations.insert(event);
    },
  })
);

app.listen(3000);
import os
from aiacta import verify_webhook_signature, process_event, with_retry

@app.route('/webhooks/ai-citations', methods=['POST'])
async def citation_webhook():
    raw_body  = request.get_data()
    timestamp = request.headers.get('AIACTA-Webhook-Timestamp')
    sig       = request.headers.get('AIACTA-Webhook-Signature')
    secret    = os.environ['WEBHOOK_SECRET']

    try:
        valid = verify_webhook_signature(raw_body, timestamp, sig, secret)
    except ValueError as e:
        return {'error': str(e)}, 400

    if not valid:
        return {'error': 'Invalid signature'}, 401

    payload = request.get_json(force=True)
    await process_event(
        payload,
        is_processed=db.citations.exists,
        mark_processed=db.citations.mark_processed,
        on_event=db.citations.insert,
    )
    return {'status': 'accepted'}, 200
import (
	"encoding/json"
	"io"
	"net/http"
	"os"

	aiacta "[github.com/aiacta-org/aiacta/packages/ai-citation-sdk/src/go](https://github.com/aiacta-org/aiacta/packages/ai-citation-sdk/src/go)"
)

const maxWebhookBodyBytes = 1 << 20 // 1 MiB

func webhookHandler(w http.ResponseWriter, r *http.Request) {
	r.Body = http.MaxBytesReader(w, r.Body, maxWebhookBodyBytes)
	body, err := io.ReadAll(r.Body)
	if err != nil {
		http.Error(w, "Invalid or oversized payload", http.StatusBadRequest)
		return
	}

	timestamp := r.Header.Get("AIACTA-Webhook-Timestamp")
	sig       := r.Header.Get("AIACTA-Webhook-Signature")
	secret    := os.Getenv("WEBHOOK_SECRET")

	ok, err := aiacta.VerifyWebhookSignature(body, timestamp, sig, secret)
	if err != nil {
		http.Error(w, err.Error(), http.StatusBadRequest)
		return
	}
	if !ok {
		http.Error(w, "Invalid signature", http.StatusUnauthorized)
		return
	}

	var event aiacta.CitationEvent
	if err := json.Unmarshal(body, &event); err != nil {
		http.Error(w, "Malformed JSON", http.StatusBadRequest)
		return
	}

	if err := aiacta.ProcessEvent([]aiacta.CitationEvent{event}, store, handleEvent); err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	w.WriteHeader(http.StatusOK)
}
{
  "schema_version": "1.0",
  "provider": "anthropic",
  "event_type": "citation.generated",
  "event_id": "evt_01J4KXQN2QP7HBW8FMYRC3T5VZ",
  "idempotency_key": "idem_01J4KXQN_f3a9b2c1",
  "timestamp": "2026-03-24T09:14:00Z",
  "citation": {
    "url": "[https://yourdomain.com/articles/your-article](https://yourdomain.com/articles/your-article)",
    "citation_type": "factual_source",
    "context_summary": "Used to answer question about ...",
    "query_category_l1": "technology",
    "model": "claude-3-5-sonnet",
    "user_country": "US"
  },
  "attribution": {
    "display_type": "inline_link",
    "user_interface": "chat"
  }
}
