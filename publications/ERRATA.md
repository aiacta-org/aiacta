# Errata — AIACTA Framework v1.0 whitepaper

The published PDF (March 24, 2026) is immutable. Where the reference implementation and specification now differ from it, the specification in `docs/` and this errata file take precedence.

| Whitepaper | Correction | Reason |
|---|---|---|
| §2.4 `X-AI-Crawl-Purpose`, `X-AI-Crawl-Session` | `AIACTA-Crawl-Purpose`, `AIACTA-Crawl-Session` | Project-owned namespace, no `X-` prefix (RFC 6648). See [docs/headers.md](../docs/headers.md). |
| §3.2, §3.4 `X-AIACTA-Signature`, `X-AIACTA-Timestamp` (publisher-facing) | `AIACTA-Webhook-Signature`, `AIACTA-Webhook-Timestamp` | Same. The provider → gateway hop uses `AIACTA-Signature` / `AIACTA-Timestamp`. |
| §2.4 and §5.4 purpose values written as `RAG` and `rag` | Lowercase only: `training`, `rag`, `index`, `quality-eval` | Matches the JSON schema. |
| §14 priority table calls referrer headers and ai-attribution.txt "Proposals 1 and 2" | They are Proposals 3 and 4 | Numbering matches §2–§7. |
| §5.7 command `npx ai-attribution-lint https://example.com/.well-known/ai-attribution.txt` | `npx @aiacta-org/ai-attribution-lint https://example.com` (domain root; the tool appends `/.well-known/ai-attribution.txt`) | The unscoped package does not exist on npm. See D-030. |
| §5.7 sample output (`Allow-Purpose: RAG ... OK`, `Citation-Webhook ... WARN (endpoint not reachable)`, `validator v1.0.0`) | Real output differs: lowercase is canonical (`RAG` warns), reachability is checked only with `--check-webhook`, the result line is `Result: N warnings, N errors`, and the version is the package version | D-031, D-034, D-039. |
| §5.6 "semantic versioning (MAJOR.MINOR)" | `Schema-Version` is a `MAJOR.MINOR` version, not SemVer | D-032. |
| §5.4 `Content-License` default `All-Rights-Reserved` described as SPDX | `All-Rights-Reserved` is not an SPDX identifier; it is an AIACTA value | D-035. |

Reasons, open questions and planned changes for the next paper version are in [DECISIONS.md](DECISIONS.md).
