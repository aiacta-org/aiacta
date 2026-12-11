# Roadmap

> This roadmap lists directions the project has already named in its own docs. Items are **proposed, not committed**: timing depends on contributors, Working Group review and early-adoption feedback. Dates are intentionally omitted.

Discuss or claim an item in [Discussions](https://github.com/aiacta-org/aiacta/discussions) or an issue labelled [`help wanted`](https://github.com/aiacta-org/aiacta/labels/help%20wanted). Spec changes follow [GOVERNANCE.md](./docs/governance/GOVERNANCE.md).

## Now: v1.0 hardening

- Keep the Node, Python and Go citation SDKs behaviourally identical.
- Improve linter coverage for `ai-attribution.txt` fields and clearer findings (OK / WARN / ERROR).
- Better onboarding: issue forms, a short contributing quick-start, FAQ and examples.

## Next: v1.1 (backwards-compatible)

Based on early-adoption feedback, as described in the [admin guide](./docs/governance/ADMIN-GUIDE.md):

- Clarifications and fixes to the v1.0 proposals found during implementation.
- More publisher integrations in [`examples/`](./examples/) (existing: Ghost, WordPress, Substack, nginx, Cloudflare Worker; wanted: static-site generators and other CMSes).
- A PostgreSQL adapter for `aac-server` (the reference server uses SQLite; the admin guide already recommends PostgreSQL before production).

## Later: v1.2 and beyond

Fields already called out as planned in the docs:

- `C2PA-Endpoint` in `ai-attribution.txt` ([C2PA integration](./docs/integration/c2pa-integration.md)).
- `Canonical-URL` in `ai-attribution.txt` ([implementation guide](./docs/for-ai-providers/IMPLEMENTATION-GUIDE.md)).

Breaking changes (v2.0) require a Working Group vote.

## Ideas welcome

The README lists the Go SDK, CMS plugins, the PostgreSQL adapter and an ML query classifier as high-priority areas. Open a discussion before starting large work.
