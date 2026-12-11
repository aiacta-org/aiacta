# Errata — AIACTA Framework v1.0 whitepaper

The published PDF (March 24, 2026) is immutable. Where the reference implementation and specification now differ from it, the specification in `docs/` and this errata file take precedence.

| Whitepaper | Correction | Reason |
|---|---|---|
| §2.4 `X-AI-Crawl-Purpose`, `X-AI-Crawl-Session` | `AIACTA-Crawl-Purpose`, `AIACTA-Crawl-Session` | Project-owned namespace, no `X-` prefix (RFC 6648). See [docs/headers.md](../docs/headers.md). |
| §3.2, §3.4 `X-AIACTA-Signature`, `X-AIACTA-Timestamp` (publisher-facing) | `AIACTA-Webhook-Signature`, `AIACTA-Webhook-Timestamp` | Same. The provider → gateway hop uses `AIACTA-Signature` / `AIACTA-Timestamp`. |
| §2.4 and §5.4 purpose values written as `RAG` and `rag` | Lowercase only: `training`, `rag`, `index`, `quality-eval` | Matches the JSON schema. |
| §14 priority table calls referrer headers and ai-attribution.txt "Proposals 1 and 2" | They are Proposals 3 and 4 | Numbering matches §2–§7. |

Reasons, open questions and planned changes for the next paper version are in [DECISIONS.md](DECISIONS.md).
