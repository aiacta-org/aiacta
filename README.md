# AIACTA: AI Architecture for Content Transparency and Attribution

> **Open standard for AI content attribution.** Crawl manifests, signed citation webhooks, referrer headers and an `ai-attribution.txt` file, so publishers can see, verify and be credited for how AI systems use their content.

**Open Specification · Apache 2.0** · Founding Author: Eric Michel, PhD · Contact: contact@aiacta.org · Current version: **v1.0**

[![CI](https://github.com/aiacta-org/aiacta/actions/workflows/ci.yml/badge.svg)](https://github.com/aiacta-org/aiacta/actions)
[![npm](https://img.shields.io/npm/v/@aiacta-org/ai-attribution-lint.svg?label=ai-attribution-lint)](https://www.npmjs.com/package/@aiacta-org/ai-attribution-lint)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](./LICENSE)
[![Spec Version](https://img.shields.io/badge/spec-AIACTA%2F1.0-orange.svg)](./docs/proposals/)
[![Discussions](https://img.shields.io/badge/discussions-join-blue.svg)](https://github.com/aiacta-org/aiacta/discussions)
[![Contributions Welcome](https://img.shields.io/badge/contributions-welcome-brightgreen.svg)](./CONTRIBUTING.md)

---

## Why this matters

AI systems use web content without standardized attribution. A publisher whose article is crawled, retrieved and cited by an AI assistant today usually gets no notification, no verifiable record and no credit.

AIACTA is a set of interoperable, engineering-level mechanisms, built on standard web infrastructure, that let you:

- Declare content origin, usage preferences and attribution requirements (`ai-attribution.txt`)
- See which of your pages AI providers crawled, when and for what purpose (crawl manifests)
- Receive a signed notification each time your content is cited (citation webhooks)
- Measure AI-referred traffic (referrer headers)
- Support fair, proportional rewards (the AAC framework)

## Try it in 30 seconds

Validate any site's `ai-attribution.txt` (or a local file) with the linter:

```bash
npx @aiacta-org/ai-attribution-lint https://aiacta.org
```

```text
ai-attribution.txt validator v1.0.15

Schema-Version: 1.0 ... OK
Contact: contact@aiacta.org ... OK (valid email)
Allow-Purpose: rag ... OK (real-time retrieval-augmented generation)
Allow-Purpose: index ... OK (general search indexing)
Content-License: Apache-2.0 ... OK (valid SPDX identifier)
Reward-Tier: none ... OK (opted out of AAC distributions)

Result: no warnings, no errors ✓
```

(Output shortened. Run it yourself for every field.)

## Who is this for?

| You are... | Start here |
|---|---|
| **A publisher or site owner** | [Getting started](./docs/getting-started.md) · [Creator guide](./docs/for-publishers/CREATOR-GUIDE.md) · [Publisher quick start](#for-publishers) |
| **An AI provider or crawler operator** | [Implementation guide](./docs/for-ai-providers/IMPLEMENTATION-GUIDE.md) · [Compliance tiers](./docs/compliance-tiers.md) · [Provider quick start](#for-ai-providers) |
| **A developer or contributor** | [CONTRIBUTING.md](./CONTRIBUTING.md) · [good first issues](https://github.com/aiacta-org/aiacta/labels/good%20first%20issue) · [Developer quick start](#for-developers--contributors) |

New to the project? See the [FAQ](./docs/FAQ.md).

---

## The AIACTA Specification

This monorepo contains the complete reference implementation of all five proposals
from the [AIACTA v1.0 whitepaper](./publications/AIACTA_FrameworkV1_0_EricMichel_2026March24.pdf).
The normative text lives in [`docs/proposals/`](./docs/proposals/). HTTP header names are defined in [`docs/headers.md`](./docs/headers.md).

| # | Proposal | Implementation Cost |
|---|----------|---------------------|
| 1 | Structured Crawl Manifests (`AIACTA-Crawl-Purpose` + pull API) | ~6–12 weeks |
| 2 | Standardised Publisher Citation Webhook API | ~12–20 weeks |
| 3 | Referrer Header Standardisation | Near-zero (config change) |
| 4 | `ai-attribution.txt` Open Standard | Low (spec adoption + parser) |
| 5 | Fair Reward & Incentivised Attribution Framework (AAC) | Organisational + legal |

---

## Architecture

```
┌─────────────────────────────────────────────────────────────────────┐
│                         AI Provider                                 │
│  ┌─────────────┐   AIACTA-Crawl-Purpose    ┌──────────────────────┐   │
│  │  AI Crawler │ ──────────────────────▶ │  Publisher Site      │   │
│  └─────────────┘                         │  .well-known/ai-     │   │
│  ┌─────────────┐                         │  attribution.txt     │   │
│  │  Crawl Log  │ ◀── logs purpose ──     └──────────────────────┘   │
│  └──────┬──────┘                                                    │
│         │ builds                                                    │
│  ┌──────▼──────────┐      pull API (§2.2)                           │
│  │ Crawl Manifest  │ ◀────────────────────── Publisher              │
│  │     API         │                                                │
│  └──────┬──────────┘                                                │
│         │ cites                                                     │
│  ┌──────▼────────┐  citation event   ┌─────────────────────┐        │
│  │  AI Inference │ ────────────────▶ │   VWP Gateway       │        │
│  │  Engine       │                   │ (sign+verify+route) │        │
│  └───────────────┘                   └──────────┬──────────┘        │
└─────────────────────────────────────────────────┼───────────────────┘
                                                  │ signed webhook POST
                                    ┌─────────────▼───────────────┐
                                    │  Publisher Webhook Endpoint │
                                    │  (ai-citation-sdk)          │
                                    └─────────────────────────────┘
                                                  │
                                    ┌─────────────▼───────────────┐
                                    │      AAC Server             │
                                    │  citation ledger            │
                                    │  distribution engine        │
                                    │  provenance API (LE)        │
                                    └─────────────────────────────┘
```


---

## Packages

| Package | Lang | Spec Section | Description |
|---------|------|-------------|-------------|
| [`ai-attribution-lint`](./packages/ai-attribution-lint) | Node.js | §5.7 | CLI validator for `ai-attribution.txt` |
| [`ai-citation-sdk`](./packages/ai-citation-sdk) | Node / Python / Go | §3.4 | Webhook receiver SDK |
| [`crawl-manifest-client`](./packages/crawl-manifest-client) | Node / Python | §2.2 | Crawl Manifest API client |
| [`aac-dashboard-lite`](./packages/aac-dashboard-lite) | React | §3.7, §9.4 | No-code citation analytics dashboard |
| [`attribution-test-harness`](./packages/attribution-test-harness) | Docker | §12.1 | E2E sandbox for AI providers |
| [`aac-server`](./packages/aac-server) | Node.js | §7.3–7.5 | AAC Reference Server |
| [`vwp-gateway`](./packages/vwp-gateway) | Node.js | §3.4A-D | Verifiable Webhook Protocol gateway |
| [`referrer-middleware`](./packages/referrer-middleware) | Node / Python | §4 | Referrer-Policy enforcement middleware |
| [`honeypot-verifier`](./packages/honeypot-verifier) | Node.js | §2.4.1 | Crawl-purpose audit verification nodes |

---

## Examples

Ready-to-copy integrations live in [`examples/`](./examples/):

| Example | Description |
|---------|-------------|
| [`cloudflare-worker`](./examples/cloudflare-worker) | Serve `/.well-known/ai-attribution.txt` from Workers KV, `Link` discovery header, AI crawl logging (§5, §2.4) |
| [`substack-integration`](./examples/substack-integration) | Cloudflare Worker for Substack authors with citation webhooks |
| [`nginx-config`](./examples/nginx-config) | nginx logging of `AIACTA-Crawl-Purpose` / `AIACTA-Crawl-Session` (§2.4) |
| [`wordpress-plugin`](./examples/wordpress-plugin) | PHP citation webhook receiver plugin |
| [`ghost-integration`](./examples/ghost-integration) | Ghost CMS integration |
| [`ai-attribution.txt.example`](./examples/ai-attribution.txt.example) | Annotated sample `ai-attribution.txt` (§5) |

---

## Quick Start

### For Publishers

**Step 1 — Create your `ai-attribution.txt`**

```bash
# Minimal valid file (served from https://yourdomain.com/.well-known/ai-attribution.txt)
cat > .well-known/ai-attribution.txt << 'EOF'
Schema-Version: 1.0
Contact: licensing@yourdomain.com
Preferred-Attribution: Your Site (yourdomain.com)
Allow-Purpose: rag
Allow-Purpose: index
Disallow-Purpose: training
Require-Citation: true
Require-Source-Link: true
Citation-Webhook: https://yourdomain.com/webhooks/ai-citations
Reward-Tier: standard
Content-License: CC-BY-SA-4.0
EOF
```

**Step 2 — Validate it**

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com --json
# or from a local file:
npx @aiacta-org/ai-attribution-lint ./path/to/ai-attribution.txt --strict
```

**Step 3 — Receive citation webhooks**

```bash
npm install @aiacta-org/ai-citation-sdk
```

```js
const express = require('express');
const { createExpressMiddleware } = require('@aiacta-org/ai-citation-sdk');

const app = express();
app.use(express.raw({ type: 'application/json' })); // raw body required for HMAC

app.post('/webhooks/ai-citations',
  createExpressMiddleware({
    secret:  process.env.AIACTA_WEBHOOK_SECRET,
    store:   myRedisOrDbStore,   // { exists(key), set(key) }
    onEvent: async (event) => {
      console.log(`Citation from ${event.provider}: ${event.citation.url}`);
      // → store in your analytics DB
    },
  })
);
```

Using Python? Copy the runnable [Django](./examples/django/) or
[Flask](./examples/flask/) receiver. Both verify the signature on the raw body,
handle idempotency, and acknowledge within 10 seconds (§3.5) before processing.

**Step 4 — Query crawl history**

```js
const { CrawlManifestClient } = require('@aiacta-org/crawl-manifest-client');

const client = new CrawlManifestClient({
  provider: 'anthropic',
  apiKey:   process.env.CRAWL_API_KEY,
});

for await (const url of client.fetchAll({
  domain: 'yourdomain.com',
  from:   '2026-01-01T00:00:00Z',
  to:     '2026-03-31T00:00:00Z', // max 90-day range
})) {
  console.log(url.url, url.purpose, url.crawl_count_30d);
}
```

---

### For AI Providers

See the [Compliance Tiers guide](./docs/compliance-tiers.md) for full
implementation requirements. The fastest path to Tier Bronze:

1. Set `Referrer-Policy: origin` on all outbound link responses.
2. Fetch and parse `/.well-known/ai-attribution.txt` at crawl time.
3. Send `AIACTA-Crawl-Purpose` and `AIACTA-Crawl-Session` headers with every crawl.

To test your implementation end-to-end before deploying (requires Docker):

```bash
cd packages/attribution-test-harness
npm run up            # starts mock publisher + mock provider in Docker
npm run test:e2e      # runs all 4 proposal scenarios
```

---

### For Developers / Contributors

```bash
git clone https://github.com/aiacta-org/aiacta.git
cd aiacta
npm ci                # installs all workspace packages
npm test              # runs all test suites

# Run the AAC server locally
cd packages/aac-server
cp .env.example .env  # fill in values
npm start             # listens on :3100
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for the contribution guide (it starts with
a 5-minute quick start). Browse [good first issues](https://github.com/aiacta-org/aiacta/labels/good%20first%20issue)
or [help wanted](https://github.com/aiacta-org/aiacta/labels/help%20wanted).
High-priority areas: **Go SDK**, **CMS plugins**, **PostgreSQL adapter**,
**ML query classifier**.

> **Using Claude Code?** Please install the `better-oss` plugin and run `/better-oss:init` before you contribute. Its checks (including `/better-oss:ship-gate`, which runs the repo's tests and reviews your PR description against the issue) help you send higher-quality pull requests. It is optional, and AI-assisted PRs should say how AI was used.

---

## Compliance Tiers

| Tier | Badge | Requirements |
|------|-------|-------------|
| 🥉 Bronze | `AIACTA-Bronze` | Referrer headers + `ai-attribution.txt` parsing |
| 🥈 Silver | `AIACTA-Silver` | Bronze + Crawl Manifest API + `AIACTA-Crawl-Purpose` |
| 🥇 Gold   | `AIACTA-Gold`   | Silver + Citation Webhook API |
| 💎 Platinum | `AIACTA-Platinum` | Gold + AAC participation + annual audit |

Full requirements: [docs/compliance-tiers.md](./docs/compliance-tiers.md)

---

## Community & Governance

- 📧 Contact the Author: contact@aiacta.org
- ❓ Questions: [Discussions](https://github.com/aiacta-org/aiacta/discussions) · [SUPPORT.md](./SUPPORT.md)
- 🐛 Issues: [github.com/aiacta-org/aiacta/issues](https://github.com/aiacta-org/aiacta/issues)
- 🔒 Security: security@aiacta.org (see [SECURITY.md](./SECURITY.md))
- 📋 Governance: [docs/governance/aac-governance.md](./docs/governance/aac-governance.md)
- 🗺️ Roadmap: [ROADMAP.md](./ROADMAP.md)

The AIACTA Foundation is being formed as a neutral non-profit to govern
the specification, certification, and AAC distributions. 

Founding Partners, Sponsors, and Board member advisors are welcome and encouraged at: [foundation@aiacta.org]

## Join the Global Standard

We are seeking a "Founding Class" of contributors to refine the V2.0 Reference Implementation.

1. **Star this [AIACTA](https://github.com/aiacta-org/aiacta) repo** to show support for AI transparency.
2. **Review the specs:** open an issue or start a discussion about architectural improvements or edge cases.
3. **Contribute:** pick a [good first issue](https://github.com/aiacta-org/aiacta/labels/good%20first%20issue) and follow [CONTRIBUTING.md](./CONTRIBUTING.md).
4. **Become a partner:** if you represent an AI lab or a major publisher, contact the Founder for early-access pilot programs.

> "We are not just building a protocol; we are designing the incentives that will allow human brilliance to scale alongside its greatest invention." — **Eric Michel, PhD**

---

## How to cite this work:

```bash
The AI Architecture for Content Transparency and Attribution (AIACTA) Framework
Creator: Eric Michel, PhD
Date: March, 2026
Copyright © 2026 Eric Michel  
Licensed under the Apache License, Version 2.0
```

---

## License and Intellectual Property  

### AIACTA™
AI Architecture for Content Transparency and Attribution

Apache License 2.0 · Copyright © 2026 Eric Michel

The AIACTA™ name and associated certification marks are trademarks of the
Author. Any "AIACTA-Compliant" designation requires explicit authorization
from the Author or the future governance body.

---
