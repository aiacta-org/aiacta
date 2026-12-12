# docs/

Documentation for the AIACTA specification and reference implementation.

| Start here | For |
|---|---|
| [`getting-started.md`](./getting-started.md) | Everyone — first steps |
| [`FAQ.md`](./FAQ.md) | Everyone — common questions |
| [`compliance-tiers.md`](./compliance-tiers.md) | Everyone — what each tier requires |
| [`headers.md`](./headers.md) | Implementers — single source of truth for HTTP header names |

## By audience

- **AI providers** — [`for-ai-providers/IMPLEMENTATION-GUIDE.md`](./for-ai-providers/IMPLEMENTATION-GUIDE.md)
- **Publishers** — [`for-publishers/CREATOR-GUIDE.md`](./for-publishers/CREATOR-GUIDE.md)
- **Maintainers** — [`for-maintainers/REPO-MAINTENANCE.md`](./for-maintainers/REPO-MAINTENANCE.md)
- **AAC admins** — [`governance/ADMIN-GUIDE.md`](./governance/ADMIN-GUIDE.md)
- **Governance** — [`governance/GOVERNANCE.md`](./governance/GOVERNANCE.md)

## The specification

The five proposals in [`proposals/`](./proposals/):

1. [Crawl Manifests](./proposals/proposal-1-crawl-manifests.md) (§2)
2. [Citation Webhooks](./proposals/proposal-2-citation-webhooks.md) (§3)
3. [Referrer Headers](./proposals/proposal-3-referrer-headers.md) (§4)
4. [The ai-attribution.txt Standard](./proposals/proposal-4-ai-attribution-txt.md) (§5)
5. [AAC Reward Framework](./proposals/proposal-5-reward-framework.md) (§7)

Integration guides for [C2PA](./integration/c2pa-integration.md) and
[schema.org](./integration/schema-org.md) live in [`integration/`](./integration/).

Working code examples — including a Cloudflare Worker that serves
`/.well-known/ai-attribution.txt` from KV and logs AI crawl headers — live in
[`../examples/`](../examples/).
