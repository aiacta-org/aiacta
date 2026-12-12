# AIACTA HTTP header names

This page is the single source of truth for every HTTP header the AIACTA specification and reference implementation use. Header names are case-insensitive on the wire (RFC 9110); they are written below in their canonical form.

## Naming rule

- Every header is namespaced `AIACTA-` and has **no `X-` prefix**.
- The `AIACTA-` namespace belongs to this project, so a generic name such as `X-AI-Crawl-Purpose` cannot collide with another vendor or a future standard.
- The `X-` convention was deprecated by [RFC 6648](https://www.rfc-editor.org/rfc/rfc6648). Unprefixed names stay eligible for IANA registration if the spec moves to the IETF or W3C (whitepaper §10.4).
- Purpose values are lowercase: `training`, `rag`, `index`, `quality-eval`.

## Headers

| Used on | Header | Value |
|---|---|---|
| Crawler → publisher | `AIACTA-Crawl-Purpose` | `training` \| `rag` \| `index` \| `quality-eval` |
| Crawler → publisher | `AIACTA-Crawl-Session` | session UUID |
| Provider → vwp-gateway | `AIACTA-Provider` | provider id (e.g. `anthropic`) |
| Provider → vwp-gateway | `AIACTA-Timestamp` | Unix seconds |
| Provider → vwp-gateway | `AIACTA-Signature` | `sha256=<hex>` or `ed25519=<hex>` |
| Gateway / provider → publisher | `AIACTA-Webhook-Timestamp` | Unix seconds (±300 s tolerance) |
| Gateway / provider → publisher | `AIACTA-Webhook-Signature` | `sha256=<hex>` over `timestamp.rawBody` |
| API responses | `AIACTA-Version` | spec version |
| Reference server (not part of the interop spec) | `AIACTA-API-Key`, `AIACTA-Internal-Key`, `AIACTA-Provenance-Key`, `AIACTA-Audit-Key` | deployment secrets |

The two signature pairs exist because the reference architecture has two hops signed with different secrets. The `Webhook-` infix marks the publisher-facing hop that the ai-citation-sdk verifies.

## Legacy `X-AIACTA-*` names

Releases up to 1.0.15 used `X-AIACTA-*`; the v1.0 whitepaper used `X-AI-Crawl-Purpose`, `X-AI-Crawl-Session`, `X-AIACTA-Signature` and `X-AIACTA-Timestamp`. See [publications/ERRATA.md](../publications/ERRATA.md).

- **Emitters** send only the canonical names.
- **Receivers** accept the legacy `X-AIACTA-*` name when the canonical one is absent.
  - ai-citation-sdk (Node middleware) and vwp-gateway log a one-time deprecation warning, and reject a request with 400 if both names are present and differ.
  - honeypot-verifier falls back silently and prefers the canonical name when both are present.
- The legacy fallback will be removed in the next major version.
- The reference-server key headers (`*-Key`) were renamed with no fallback, so that a credential is never accepted from two places. Update any client or deployment that sends `X-AIACTA-API-Key` and the other key headers.

## nginx

A header becomes a variable by lowercasing it and replacing hyphens with underscores: `AIACTA-Crawl-Purpose` → `$http_aiacta_crawl_purpose`. See `examples/nginx-config/ai-crawl-logging.conf`, which matches known AI crawler user-agents (including `OAI-SearchBot`, `ChatGPT-User`, `Claude-User`, `Claude-SearchBot`, `Applebot-Extended`, `CCBot`, and `Bytespider`) and also logs requests where `AIACTA-Crawl-Purpose` is non-empty.
