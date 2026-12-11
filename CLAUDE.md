# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

AIACTA (AI Architecture for Content Transparency and Attribution) is an open specification (Apache 2.0) plus a reference-implementation monorepo. It implements five proposals from the v1.0 whitepaper (`publications/`): crawl manifests, citation webhooks, referrer headers, `ai-attribution.txt`, and the AAC fair-reward framework. Code comments and package READMEs reference spec sections (e.g. §3.4, §5.7); the normative text lives in `docs/proposals/`.

## Commands

npm workspaces monorepo (root `package.json` lists the 9 packages). Run from the repo root:

```bash
npm ci                 # install all workspaces
npm test               # jest/vitest in every workspace (CI uses: npm test -- --forceExit)
npm run build          # only aac-dashboard-lite has a real build (vite)
npm run lint           # eslint across workspaces that define lint
npm run sync-versions  # node scripts/sync-versions.js (keeps package versions aligned)
```

Single package / single test:

```bash
npm test -w packages/aac-server
npm test -w packages/ai-attribution-lint -- tests/some.test.js
npx jest -t "test name" --rootDir packages/vwp-gateway
```

Per-package extras: `aac-server` has `npm start`, `npm run dev` (nodemon), `npm run migrate` (SQLite schema). `aac-dashboard-lite` uses `vite` (`dev`, `build`, `preview`) and `vitest`. Non-Node SDKs: Go in `packages/ai-citation-sdk/src/go` (`go test -race ./...`, `go vet ./...`), Python in `packages/ai-citation-sdk/src/python` and `referrer-middleware` (see `requirements.txt`; CI installs them separately).

## Architecture

Data flow: an AI crawler sends `X-AIACTA-Crawl-Purpose` and honors the publisher's `.well-known/ai-attribution.txt` → provider logs crawls and exposes a **crawl manifest** pull API → on inference, the provider emits a **citation event** → **vwp-gateway** signs/verifies/routes it as a webhook → the publisher's endpoint (built with **ai-citation-sdk**) receives it → **aac-server** holds the citation ledger, distribution engine, and provenance API.

Packages (`packages/`):
- `ai-attribution-lint` – CLI + library validating `ai-attribution.txt` (`parser.js`, per-field `rules/`, `runner.js` emitting OK/WARN/ERROR findings, `fetcher.js` for remote files).
- `ai-citation-sdk` – webhook receiver, implemented in parallel in Node (`src/node`: signature, timestamp, retry, express middleware), Python, and Go. Behavior must stay consistent across all three languages.
- `crawl-manifest-client` – Node/Python client for the manifest API.
- `vwp-gateway` – Verifiable Webhook Protocol: provider-signature verification, velocity throttling, proof-of-inference, webhook forwarding.
- `aac-server` – Express 5 + better-sqlite3 reference server (`routes/`, `services/`, `middleware/`, `db/`).
- `referrer-middleware` (Node/Python), `honeypot-verifier`, `aac-dashboard-lite` (React/Vite), `attribution-test-harness` (Docker E2E sandbox with `scenarios/` and `fixtures/`).

`shared/schemas/` holds the JSON Schemas (`ai-attribution-txt`, `citation-webhook`, `crawl-manifest`) that are the contract between packages; CI validates them with ajv-cli. `shared/types/index.d.ts` has the shared TypeScript types. Change schemas, types, and every language implementation together.

## Conventions

- Conventional Commits (`feat:`, `fix:`, `security:`, `perf:`, `docs:`, `chore:`) — release-please generates the changelog and version PRs from them (`.release-please-config.json`). All package versions are synced to the root version by CI (`version-sync.yml`); don't bump versions by hand.
- Contributions require agreeing to `CLA.md`; see `CONTRIBUTING.md` for workflow.
