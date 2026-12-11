# AIACTA decision log: guide for the next paper version

The v1.0 whitepaper (2026-03-24) is immutable. This file records every decision and every proposed change that affects it, so the next version of the paper (errata, v1.1 or later; see D-018) can be written from one place.

- **Short public corrections** live in [ERRATA.md](ERRATA.md). **Reasons, options and open questions** live here.
- Normative text lives in [`docs/proposals/`](../docs/proposals/) and [`docs/headers.md`](../docs/headers.md); where they differ from the PDF, those win.
- Entries were drafted with AI assistance from a whitepaper-vs-code audit and need maintainer review before they are final.

**Statuses:** `Decided` (implemented or settled by the maintainer), `Open` (needs a maintainer decision; recommendation given), `Proposed` (new idea open for community work or comment), `Rejected` (considered, not adopted).

**How to add an entry:** next free `D-NNN`, one decision per entry, always fill "Paper change". Link the issue, PR or discussion. Do not delete entries; change the status and add the outcome.

---

## Decided

### D-001 Unprefixed `AIACTA-*` header names
- **Status:** Decided (PR #220, issue #206). Supersedes #78 (`X-AIACTA-` standardisation).
- **Paper sections:** §2.4 (crawl headers, nginx sample), §3.2 (webhook headers), §3.4A (verification sample), §5.2/§4.3 where headers are mentioned.
- **Decision:** every custom header uses the project-owned `AIACTA-` namespace and no `X-` prefix. Reasons: RFC 6648 deprecates `X-`; unprefixed names stay IANA-registrable if the spec goes to IETF/W3C (§10.4); a project namespace cannot collide with a generic `X-AI-*` name; nothing implemented the paper's names.
- **Paper change:** replace `X-AI-Crawl-Purpose`, `X-AI-Crawl-Session`, `X-AIACTA-Signature`, `X-AIACTA-Timestamp` with the names in `docs/headers.md`; nginx variable becomes `$http_aiacta_crawl_purpose`.

### D-002 Two signed hops, two header pairs
- **Status:** Decided (PR #220).
- **Paper sections:** §3.2, §3.4.
- **Decision:** provider to gateway uses `AIACTA-Provider`, `AIACTA-Timestamp`, `AIACTA-Signature`; what publishers and the SDKs verify is `AIACTA-Webhook-Timestamp` and `AIACTA-Webhook-Signature`. They are signed with different secrets, so the names differ.
- **Paper change:** §3.2 shows one hop. Describe both and say which one a publisher implements (the `Webhook-` pair). Note the gateway is optional in a direct provider-to-publisher deployment, in which case the provider emits the `Webhook-` pair.

### D-003 Crawl purpose values are lowercase
- **Status:** Decided (docs/headers.md, schema).
- **Paper sections:** §2.4 comment list (`RAG`), §5.4 `Allow-Purpose` table, §5.7 sample output (`RAG`).
- **Decision:** `training`, `rag`, `index`, `quality-eval`, lowercase only. The linter currently accepts any case; tightening is tracked in #205.
- **Paper change:** use lowercase everywhere in text and samples.

### D-004 Legacy `X-AIACTA-*` accepted for one minor release
- **Status:** Decided (PR #220).
- **Paper sections:** none (implementation policy), but the migration note belongs in the release notes.
- **Decision:** emitters send only the new names; the Node SDK middleware, gateway and honeypot accept the old names when the new one is absent. Removal in the next major version. Conflicting old and new values are rejected by the SDK middleware and gateway.

### D-005 Reference-server key headers renamed with no fallback
- **Status:** Decided (PR #220).
- **Paper sections:** none (reference implementation only).
- **Decision:** `AIACTA-API-Key`, `AIACTA-Internal-Key`, `AIACTA-Provenance-Key`, `AIACTA-Audit-Key`: a credential is never accepted from two places. Breaking for existing deployments of the reference server.

### D-006 Fix the proposal numbering in the paper's priority table
- **Status:** Decided in ERRATA.md; the tier wording is open under D-016.
- **Paper sections:** §14 table, §8.4.
- **Decision:** the referrer proposal is Proposal 3 and `ai-attribution.txt` is Proposal 4 everywhere; do not renumber the body (the numbers are used throughout code and docs).
- **Paper change:** correct the table text.

### D-007 Do not adopt the "Validator" PKI prototype or build a CA now
- **Status:** Rejected (evaluation, 2026-12).
- **Paper sections:** §8.4, §3.4C.
- **Reasons:** the prototype (two folders, about 210 lines) trusts a public key supplied in the same request, has an unauthenticated issuer, fetches caller-supplied hosts, and its README claims a CA hierarchy, revocation and a transparency log that do not exist in code. A home-grown CA would need a trust anchor (the Foundation/AAC) that does not exist yet (§13).
- **Kept as ideas:** a minimal certificate payload; a public badge-verification endpoint; RFC 8785 canonical JSON; binding a credential to the hash of a published file; an append-only log. See D-020 to D-022.

---

## Open: need a maintainer decision

### D-010 Ed25519: required, optional or later
- **Status:** Open, #207 (recommendation: HMAC required, Ed25519 optional).
- **Paper sections:** §3.4A ("HMAC-SHA256 or Ed25519").
- **Facts:** all three SDKs verify HMAC only; the gateway has no key loading for Ed25519.
- **Paper change (if recommended):** "receivers MUST verify HMAC-SHA256 and SHOULD verify Ed25519".

### D-011 Re-sign every retry attempt
- **Status:** Open, #208.
- **Paper sections:** §3.4A (300 s tolerance), §3.5 (retries up to 12 h).
- **Problem:** a retry 12 hours later is rejected by the 300 s window unless re-signed. The paper does not say so.
- **Recommendation:** each delivery attempt is signed with a fresh timestamp. **Paper change:** add one sentence to §3.5.

### D-012 `content_hash` normalization
- **Status:** Open, #209.
- **Paper sections:** §2.3 (`content_hash`), §3.4B (Proof-of-Inference).
- **Problem:** "UTF-8 normalized, whitespace collapsed" is underspecified; Node and Python differ on U+001C, U+FEFF, U+0085.
- **Recommendation:** NFC, then collapse ASCII whitespace only, body text only. **Paper change:** write the rule precisely and publish test vectors.

### D-013 Proposal 3: origin only or path in `Referer`
- **Status:** Open, #210.
- **Paper sections:** §4.2 (examples with paths), §4.4 (policy value).
- **Problem:** `Referrer-Policy: origin` cannot send `https://claude.ai/chat`.
- **Recommendation:** specify origin only, with the surface available through the opt-in UTM parameters (§4.3).

### D-014 Reward formula details
- **Status:** Open, #195.
- **Paper sections:** §7.5.
- **Points:** license keys should be SPDX IDs with an alias table; unknown license is held, not paid at 1.0; "content age" needs a defined publication-date field; remove or document extra weights in the reference server (NC 0.6, MIT 0.3, technology 1.5). Related correctness bugs: #192, #193, #194.

### D-015 Retention vs dead-letter periods
- **Status:** Open (no issue yet; raise under #232).
- **Paper sections:** §3.5 (dead-letter 30 days, events retained 90 days), §3.7 (90/365 days).
- **Problem:** two retention numbers for similar data; the pull API implementation uses 90/365 only.
- **Paper change:** state which clock applies to which data.

### D-016 Compliance tier mapping
- **Status:** Open, #211.
- **Paper sections:** §8.4, §14.
- **Recommendation:** define tiers by name and content, as in `docs/compliance-tiers.md`: Bronze = referrer + ai-attribution.txt parsing; Silver = Bronze + manifest + `AIACTA-Crawl-Purpose`; Gold = Silver + citation webhook or pull API; Platinum = Gold + AAC.

### D-017 Webhook same-domain rule (§6.3)
- **Status:** Open, #231 (recommendation: MUST, with a verified delegation record for hosted receivers).
- **Paper sections:** §6.3, §5.4 (`Citation-Webhook`).
- **Facts:** the linter only warns on a cross-domain endpoint; the schema says "must".

### D-018 Scope and version of the next paper
- **Status:** Open, #232 (recommendation: v1.1 with backwards-compatible additions, after D-010 to D-017).

### D-019 Normative text vs reference implementation status
- **Status:** Open, raise under #232.
- **Paper sections:** §3.4B-D, §3.5, §3.7, §9.4, §12.
- **Problem:** the paper reads as if these exist. In the reference implementation (1.0.16): Proof-of-Inference is a stub, hold/escrow and the fraud-pattern engine are not wired into the pipeline, no retry/dead-letter queue exists in the gateway, Ed25519 is unused (#208, #207). The toolkit table in §12 describes features partly implemented (#217).
- **Paper change:** mark each mechanism as normative, reference-implemented, or planned.

---

## Proposed: new work for the community

### D-020 `policy_hash` in crawl manifest entries
- **Status:** Proposed, #227 (RFC #250 for the signed variant).
- **Paper sections:** §2.3.
- **Idea:** providers record SHA-256 of the raw `ai-attribution.txt` bytes they saw at crawl time, giving durable evidence of the policy in force (supports §9.2). Optional, backwards compatible.

### D-021 Signed crawl purpose and crawler identity
- **Status:** Proposed, discussion #248.
- **Paper sections:** §2.4, §6.4 (header self-reporting limitation).
- **Idea:** crawlers sign the purpose and session headers with HTTP Message Signatures (RFC 9421) and publish a key directory. Check the status of related industry drafts before citing them in the paper.

### D-022 AIACTA-Certified credential
- **Status:** Proposed, discussion #249. Blocked on a governance body (§13).
- **Paper sections:** §8.4, §3.4B (suspension of the "AIACTA-Certified" status).
- **Idea:** a standards-based credential (JWS or Verifiable Credentials, JWKS discovery, an existing transparency-log design) with a public status endpoint. Not a custom CA.

### D-023 `Canonical-URL` field
- **Status:** Proposed, #228. **Paper sections:** §6.5 (already "proposed for v1.2"), §5.4.

### D-024 `C2PA-Endpoint` field
- **Status:** Proposed, #229. **Paper sections:** §10.1, §5.4.

### D-025 OpenAPI definitions
- **Status:** Proposed, #230. **Paper sections:** §2.2, §3.7, §7.3 (endpoint definitions become normative artifacts).

### D-026 Validator hardening and tooling
- **Status:** Proposed, #233 (json/sarif, exit codes), #234 (GitHub Action), #235 (rules from schema), #205 (parser fixes), #236 (conformance CLI).
- **Paper sections:** §5.7 (validation tooling), §12 (toolkit table). **Paper change:** update the sample output and describe the conformance CLI once it exists.

### D-027 Crawler-side libraries, Go manifest client, integrations
- **Status:** Proposed, #237-#239, #240, #243-#246. **Paper sections:** §12.1 toolkit table, §12.2 plugin market.

### D-028 Reference server and classifier
- **Status:** Proposed, #241 (PostgreSQL), #242 (query classifier). **Paper sections:** §7.4 (content-dependent vs logical queries), §7.5 (`query_value_weight`).

### D-029 Working Group process documents
- **Status:** Proposed, #247. **Paper sections:** §8.1-§8.3.

---

## Checklist for the next paper version
Tick when the paper text matches the decision.

- [ ] §2.3: add `policy_hash` if D-020 is accepted
- [ ] §2.4, §3.2, §3.4, nginx sample: header names (D-001, D-002)
- [ ] §2.4, §5.4, §5.7: lowercase purpose values (D-003)
- [ ] §2.3, §3.4B: precise `content_hash` rule and vectors (D-012)
- [ ] §3.4A: Ed25519 wording (D-010)
- [ ] §3.4B-D, §3.5, §3.7: implementation status of each mechanism (D-019); retention clocks (D-015); re-signing on retry (D-011)
- [ ] §4.2, §4.4: referrer examples match the mechanism (D-013)
- [ ] §5.4: new optional fields (D-023, D-024)
- [ ] §6.3: same-domain rule wording (D-017)
- [ ] §6.4, §2.4: self-reporting limitation and any signing profile (D-021)
- [ ] §7.5: license keys, content age, unknown license handling, weights (D-014)
- [ ] §8.4, §14: tier definitions and numbering (D-006, D-016); certification credential if accepted (D-022)
- [ ] §12: toolkit table matches shipped packages (D-026, D-027)
- [ ] Cover page and abstract: new version number and date (D-018)
