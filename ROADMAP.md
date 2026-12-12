# Roadmap

> This roadmap lists directions the project has already named in its own docs. Items are **proposed, not committed**: timing depends on contributors, Working Group review and early-adoption feedback. Dates are intentionally omitted.

Discuss or claim an item in [Discussions](https://github.com/aiacta-org/aiacta/discussions) or an issue labelled [`help wanted`](https://github.com/aiacta-org/aiacta/labels/help%20wanted). Spec changes follow [GOVERNANCE.md](./docs/governance/GOVERNANCE.md).

## Now: v1.0 hardening

- Keep the Node, Python and Go citation SDKs behaviourally identical.
- Improve linter coverage for `ai-attribution.txt` fields and clearer findings (OK / WARN / ERROR).
- Better onboarding: issue forms, a short contributing quick-start, FAQ and examples.
- Linter output for CI: JSON/SARIF and documented exit codes ([#233](https://github.com/aiacta-org/aiacta/issues/233)), an official GitHub Action ([#234](https://github.com/aiacta-org/aiacta/issues/234)), rules derived from the JSON Schema ([#235](https://github.com/aiacta-org/aiacta/issues/235)).

## Next: v1.1 (backwards-compatible)

Based on early-adoption feedback, as described in the [admin guide](./docs/governance/ADMIN-GUIDE.md):

- Clarifications and fixes to the v1.0 proposals found during implementation.
- More publisher integrations in [`examples/`](./examples/) (existing: Ghost, WordPress, Substack, nginx, Cloudflare Worker; wanted: static-site generators and other CMSes).
- A PostgreSQL adapter for `aac-server` (the reference server uses SQLite; the admin guide already recommends PostgreSQL before production).

Proposed additions (see [`publications/DECISIONS.md`](./publications/DECISIONS.md) and the [tracking issue](https://github.com/aiacta-org/aiacta/issues/251)):

- `policy_hash` in crawl manifest entries ([#227](https://github.com/aiacta-org/aiacta/issues/227)).
- OpenAPI 3.1 definitions for the manifest, pull and AAC APIs ([#230](https://github.com/aiacta-org/aiacta/issues/230)).
- `aiacta-conformance`, a provider self-test for Bronze/Silver/Gold ([#236](https://github.com/aiacta-org/aiacta/issues/236)).
- Crawler-side helper libraries in Node, Python and Go ([#237](https://github.com/aiacta-org/aiacta/issues/237), [#238](https://github.com/aiacta-org/aiacta/issues/238), [#239](https://github.com/aiacta-org/aiacta/issues/239)) and a Go crawl-manifest client ([#240](https://github.com/aiacta-org/aiacta/issues/240)).
- Publisher examples: static-site generators, Next.js/Express, Cloudflare Worker, Django/Flask ([#243](https://github.com/aiacta-org/aiacta/issues/243)-[#246](https://github.com/aiacta-org/aiacta/issues/246)).

## Later: v1.2 and beyond

Fields already called out as planned in the docs:

- `C2PA-Endpoint` in `ai-attribution.txt` ([C2PA integration](./docs/integration/c2pa-integration.md)).
- `Canonical-URL` in `ai-attribution.txt` ([implementation guide](./docs/for-ai-providers/IMPLEMENTATION-GUIDE.md)).

Proposed, open for discussion before any code (no commitment):

- Signed crawl purpose and crawler identity with HTTP Message Signatures ([discussion #248](https://github.com/aiacta-org/aiacta/discussions/248)).
- An AIACTA-Certified credential format and verification (§8.4), blocked on a governance body ([discussion #249](https://github.com/aiacta-org/aiacta/discussions/249)).
- An attested, signed `ai-attribution.txt` ([discussion #250](https://github.com/aiacta-org/aiacta/discussions/250)).
- ML query classifier and evaluation set ([#242](https://github.com/aiacta-org/aiacta/issues/242)).
- Working Group nomination and spec-comment process documents ([#247](https://github.com/aiacta-org/aiacta/issues/247)).

Breaking changes (v2.0) require a Working Group vote.

## Ideas welcome

The README lists the Go SDK, CMS plugins, the PostgreSQL adapter and an ML query classifier as high-priority areas. Open a discussion before starting large work.
