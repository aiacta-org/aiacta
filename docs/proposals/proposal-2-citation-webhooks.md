# Proposal 2 — Standardised Publisher Citation Webhook API

**Status:** Open Specification v1.0
**Section:** §3
**Headers:** names are defined in [docs/headers.md](../headers.md) (`AIACTA-*`, no `X-` prefix).

## Summary

A standardised webhook protocol that pushes citation events from AI providers to publisher-controlled endpoints in near real time.

## Event Schema

See [`shared/schemas/citation-webhook.schema.json`](../../shared/schemas/citation-webhook.schema.json).

## Security Model (VWP — §3.4)

| Protection | Mechanism |
|---|---|
| Replay attacks | Timestamp tolerance window (±5 min) |
| MITM | HMAC-SHA256 or Ed25519 signature |
| Ghost citations | Proof-of-Inference hash spot-audit |
| Sybil / fake domains | DID or EV-SSL identity validation + velocity throttling |
| Citation rings | FPA graph analysis engine |

## Reference Implementation

- SDK (Node.js/Python/Go): [`packages/ai-citation-sdk`](../../packages/ai-citation-sdk)
- VWP Gateway: [`packages/vwp-gateway`](../../packages/vwp-gateway)
- Express middleware example: [`packages/ai-citation-sdk/src/node/middleware.js`](../../packages/ai-citation-sdk/src/node/middleware.js)

## Retry Schedule

| Attempt | Delay |
|---|---|
| 1 | Immediate |
| 2 | 30 seconds |
| 3 | 5 minutes |
| 4 | 30 minutes |
| 5 | 2 hours |
| 6 | 12 hours |

Dead-lettered after attempt 6, retained for 30 days in pull API.

## Pull API Fallback Contract (§3.7, §9.4)

When a publisher cannot host a real-time webhook receiver, AI providers (`GET /citations/v1`) and the AAC reference server (`GET /v1/citations/pull`) expose a single canonical pull-API contract (see [`docs/pull-api-contract.yaml`](../pull-api-contract.yaml)):

- **Authentication:** `Authorization: Bearer <api_key>` (AAC server also accepts `AIACTA-API-Key` for backward compatibility; malformed/empty credentials return `401`).
- **Query Parameters:**
  - `domain` *(required)* — publisher hostname (e.g. `example.com`)
  - `since` *(optional)* — inclusive ISO 8601 timestamp lower bound
  - `cursor` *(optional)* — opaque cursor from the prior page `next_cursor`
  - `limit` *(optional)* — page size in `1..1000` (default `1000`)
- **Retention:** Determined server-side from the publisher's registered tier (`90` days for `standard`, `365` days for `enterprise`) rather than a client-supplied query parameter.
- **Error Codes:** `400` (invalid `domain`, `since`, `cursor`, or `limit`), `401` (invalid credentials), `404` (unregistered publisher domain).
- **Cross-Provider Deduplication (§9.4):** Aggregating clients (such as `aac-dashboard-lite`) deduplicate events across providers by `event_id` (falling back to `idempotency_key` / `id` if absent).
