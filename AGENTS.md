# AGENTS.md

Guidance for AI coding agents (and a fast orientation for humans) working in this repository. See also `CLAUDE.md` and `CONTRIBUTING.md`.

## What this is

AIACTA is an open specification (Apache 2.0) plus a reference-implementation monorepo of five proposals: crawl manifests, citation webhooks, referrer headers, `ai-attribution.txt`, and the AAC fair-reward framework. The normative text is in `docs/proposals/`. Code comments cite spec sections (for example §3.4).

## Commands (repo root)

```bash
npm ci                     # install all workspaces
npm test -- --forceExit    # run every workspace's tests (what CI uses)
npm run lint               # eslint in workspaces that define lint
npm test -w packages/aac-server              # one package
npm test -w packages/ai-attribution-lint -- tests/some.test.js
```

Go SDK: `cd packages/ai-citation-sdk/src/go && go test -race ./... && go vet ./...`. Python SDK and `referrer-middleware`: install their `requirements.txt` separately and run pytest.

## Rules that matter

- **Contract first.** `shared/schemas/` (JSON Schema) and `shared/types/index.d.ts` are the contract between packages. Change schemas, types and every language implementation together.
- **Keep SDKs consistent.** `ai-citation-sdk` is implemented in Node, Python and Go and must behave the same in all three.
- **Do not bump versions by hand.** release-please and CI sync all package versions.
- **Conventional Commits** (`feat:`, `fix:`, `docs:`, `chore:`, `security:`, `perf:`) drive the changelog.
- **Cite the spec.** When behaviour follows a spec section, reference it in comments and in the PR description.
- Contributors agree to `CLA.md`.

## Pull requests

Use the PR template: a summary, a linked issue, the spec reference, test results you actually ran, and an honest statement of what you did not verify. State how AI was used. Keep PRs focused on one change; unrelated cleanup goes in a separate PR. Never commit secrets, `.env` files or local scratch files.

Claude Code users: install the `better-oss` plugin, run `/better-oss:init`, and run `/better-oss:ship-gate` before opening a PR.

## Where things are

`packages/` holds the nine packages (`ai-attribution-lint`, `ai-citation-sdk`, `crawl-manifest-client`, `vwp-gateway`, `aac-server`, `aac-dashboard-lite`, `referrer-middleware`, `honeypot-verifier`, `attribution-test-harness`). `docs/` has the proposals and guides. `examples/` has publisher integrations. `.github/workflows/` has CI, security and release automation.
