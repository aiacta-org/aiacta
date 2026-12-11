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

## Maintainer decisions (decided and still open)

### D-010 Ed25519: required, optional or later
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #207.
- **Outcome:** HMAC-SHA256 is required; Ed25519 is optional. Receivers MUST verify HMAC-SHA256 and SHOULD verify Ed25519. SDKs stay HMAC-only in v1.x; the gateway may load Ed25519 keys when configured.
- **Paper sections:** §3.4A ("HMAC-SHA256 or Ed25519").
- **Facts:** all three SDKs verify HMAC only; the gateway has no key loading for Ed25519.
- **Paper change (if recommended):** "receivers MUST verify HMAC-SHA256 and SHOULD verify Ed25519".

### D-011 Re-sign every retry attempt
- **Status:** Open, #208.
- **Paper sections:** §3.4A (300 s tolerance), §3.5 (retries up to 12 h).
- **Problem:** a retry 12 hours later is rejected by the 300 s window unless re-signed. The paper does not say so.
- **Recommendation:** each delivery attempt is signed with a fresh timestamp. **Paper change:** add one sentence to §3.5.

### D-012 `content_hash` normalization
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #209.
- **Outcome:** Normalize with Unicode NFC, then collapse ASCII whitespace (space, \t, \n, \r, \f, \v) to one space and trim; hash body text only (no `<head>`), after decoding HTML entities. Publish shared test vectors (#215). The paper text must state this rule exactly.
- **Paper sections:** §2.3 (`content_hash`), §3.4B (Proof-of-Inference).
- **Problem:** "UTF-8 normalized, whitespace collapsed" is underspecified; Node and Python differ on U+001C, U+FEFF, U+0085.
- **Recommendation:** NFC, then collapse ASCII whitespace only, body text only. **Paper change:** write the rule precisely and publish test vectors.

### D-013 Proposal 3: origin only or path in `Referer`
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #210.
- **Outcome:** Specify the `Referer` as origin only. The surface (chat, search, assistant) is learned from the opt-in UTM parameters (§4.3), not from the path.
- **Paper sections:** §4.2 (examples with paths), §4.4 (policy value).
- **Problem:** `Referrer-Policy: origin` cannot send `https://claude.ai/chat`.
- **Recommendation:** specify origin only, with the surface available through the opt-in UTM parameters (§4.3).

### D-014 Reward formula details
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #195.
- **Outcome:** License keys in the spec are SPDX IDs with a documented alias table (CC-BY -> CC-BY-4.0). An unknown license is held, not paid at 1.0. Content age is the publisher-declared publication date (new optional field); the freshness bonus is dropped when it is absent. Weights not in the paper (NC 0.6, MIT 0.3, technology 1.5) are removed from the reference server or added to the paper.
- **Paper sections:** §7.5.
- **Points:** license keys should be SPDX IDs with an alias table; unknown license is held, not paid at 1.0; "content age" needs a defined publication-date field; remove or document extra weights in the reference server (NC 0.6, MIT 0.3, technology 1.5). Related correctness bugs: #192, #193, #194.

### D-015 Retention vs dead-letter periods
- **Status:** Open (no issue yet; raise under #232).
- **Paper sections:** §3.5 (dead-letter 30 days, events retained 90 days), §3.7 (90/365 days).
- **Problem:** two retention numbers for similar data; the pull API implementation uses 90/365 only.
- **Paper change:** state which clock applies to which data.

### D-016 Compliance tier mapping
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #211.
- **Outcome:** Tiers are defined by name and content as in `docs/compliance-tiers.md` (Bronze = referrer + ai-attribution.txt parsing; Silver = Bronze + manifest + `AIACTA-Crawl-Purpose`; Gold = Silver + citation webhook or pull API; Platinum = Gold + AAC). The paper's table text is fixed; body numbering stays.
- **Paper sections:** §8.4, §14.
- **Recommendation:** define tiers by name and content, as in `docs/compliance-tiers.md`: Bronze = referrer + ai-attribution.txt parsing; Silver = Bronze + manifest + `AIACTA-Crawl-Purpose`; Gold = Silver + citation webhook or pull API; Platinum = Gold + AAC.

### D-017 Webhook same-domain rule (§6.3)
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #231.
- **Outcome:** MUST: the webhook endpoint is on the publisher's registered domain or a verified subdomain, or a verified delegation record (DNS TXT) authorizes a hosted receiver. The linter should treat a cross-domain endpoint without delegation as an error once the delegation record format is specified.
- **Paper sections:** §6.3, §5.4 (`Citation-Webhook`).
- **Facts:** the linter only warns on a cross-domain endpoint; the schema says "must".

### D-018 Scope and version of the next paper
- **Status:** Decided 2026-12 (maintainer accepted the recommendation), #232.
- **Outcome:** Publish v1.1 with backwards-compatible additions, after the decisions in this log. Errata-only (v1.0.1) is not enough.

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

## Validator and file-format decisions (ai-attribution-lint review)

The reference validator was reviewed against §5 and §5.7 and brought up to industry conventions (RFC 8615, 9116, 9309, SPDX). Where the paper and the standards disagree, the implementation follows the standard and the paper must change. Implemented in the linter branches `fix/lint-fetch-and-output` (`8530f75`) and `fix/lint-rules` (`a4b4926`).

### D-030 The §5.7 command must use the scoped package name and the domain root
- **Status:** Decided (implemented).
- **Paper sections:** §5.7 (command and sample output).
- **Objection:** `npx ai-attribution-lint` does not exist on npm (the registry answers 404). Whoever registers that name later gets their code run by every reader. The package is `@aiacta-org/ai-attribution-lint`.
- **Decision:** `npx @aiacta-org/ai-attribution-lint https://example.com` (a bare domain works too). The tool always requests `/.well-known/ai-attribution.txt` from the domain root and ignores any path in the input.
- **Paper change:** use the scoped name and the domain-root form; replace the sample output with real output (see D-031, D-034, D-039).

### D-031 The linter must not contact URLs found inside the file by default
- **Status:** Decided (implemented).
- **Paper sections:** §5.7 (`Citation-Webhook ... WARN (endpoint not reachable)`), §12.1 ("checks webhook reachability").
- **Objection:** a validator that sends requests to URLs taken from the file it checks is an SSRF and privacy risk when CI lints untrusted files, and makes results non-deterministic. A `HEAD` probe is also a weak signal: webhook endpoints usually accept only `POST`, so 404, 401 and 405 on `HEAD` are common.
- **Decision:** the probe is opt-in (`--check-webhook`); when used it refuses loopback, private, link-local and reserved addresses (checked at connect time, no redirects) unless `--allow-private-network` is given. Any answer other than 404, 410 or 5xx counts as "the server is up".
- **Paper change:** drop the default "not reachable" warning from the sample; describe reachability as an opt-in check. Replace "reachable" with a real ownership proof (DNS TXT or a signed ping), which §6.3 already implies (see D-017).

### D-032 `Schema-Version` is MAJOR.MINOR, not SemVer
- **Status:** Decided (implemented).
- **Paper sections:** §5.6, §5.4.
- **Objection:** §5.6 calls it "semantic versioning (MAJOR.MINOR)"; SemVer has three parts.
- **Decision:** the value must match `MAJOR.MINOR`. An unsupported major is an error; a newer minor of a supported major is a warning; a missing value is a warning because the spec's default is 1.0.
- **Paper change:** call it a `MAJOR.MINOR` version and state these three behaviours. The JSON Schema currently lists only `"1.0"` and marks the field required; align it with the paper's default (open question in #212).

### D-033 Consumers ignore unknown fields; validators must report them
- **Status:** Decided (implemented).
- **Paper sections:** §5.6 ("unknown fields must be silently ignored").
- **Objection:** correct for crawlers, wrong for a validator: a typo such as `Allow-Purposes:` silently disables a preference.
- **Decision:** the parser stays tolerant. The linter reports unknown fields as `INFO`, and as `WARN` with "did you mean ...?" when they are close to a known field. It also warns on malformed lines, empty values and duplicated single-value fields (the last value wins).
- **Paper change:** split the rule: parsers MUST ignore unknown fields; validators SHOULD report them. Define duplicate and malformed-line behaviour.

### D-034 Enumerated values: case-insensitive, canonical form lowercase
- **Status:** Decided (implemented; extends D-003).
- **Paper sections:** §5.4, §5.7 sample (`Allow-Purpose: RAG`), §2.4.
- **Decision:** `RAG`, `Standard`, `True` are accepted but warn "use lowercase". Never an error.
- **Paper change:** state "case-insensitive, canonical lowercase" and fix the sample. Consequence: the paper's own sample file produces a warning.

### D-035 `Content-License`: SPDX expressions, and `All-Rights-Reserved` is not SPDX
- **Status:** Decided (implemented); wording open under D-014.
- **Paper sections:** §5.4 (default `All-Rights-Reserved`), §7.5 (multiplier table), §10.3.
- **Objection:** `All-Rights-Reserved` is not an SPDX identifier, yet §5.4 and §10.3 present the field as SPDX. SPDX defines `LicenseRef-...` for custom terms, and expressions (`CC-BY-4.0 OR MIT`, `WITH`).
- **Decision:** validate with a real SPDX expression parser; warn on deprecated identifiers (`GPL-2.0`); accept `All-Rights-Reserved` as a documented AIACTA value; recommend `LicenseRef-` for custom terms.
- **Paper change:** say it is an AIACTA extension value, define how compound expressions map to the §7.5 multiplier, and use SPDX IDs (`CC-BY-4.0`) in the table (D-014).

### D-036 The well-known location is authoritative; the root fallback is legacy
- **Status:** Decided (implemented); spec change proposed.
- **Paper sections:** §5.2.
- **Decision:** `/.well-known/ai-attribution.txt` (RFC 8615, the pattern of RFC 9116) is requested first. `/ai-attribution.txt` is tried only on 404 or 410 and produces a warning. A 5xx or timeout on the well-known path does not trigger the fallback. A `200` HTML page is treated as "not found".
- **Paper change:** deprecate the root fallback (two locations fragment caching and adoption); say what a client does on 4xx/5xx.

### D-037 `Contact` values should be URIs
- **Status:** Proposed (spec wording); implementation accepts both.
- **Paper sections:** §5.3, §5.4.
- **Reason:** RFC 9116 uses URIs (`mailto:`, `https:`). A bare email is ambiguous.
- **Implementation:** accepts a bare email, a `mailto:` URI or an http(s) URL.
- **Paper change:** recommend `mailto:`/`https:` URIs and show them in examples.

### D-038 The paper must specify file requirements
- **Status:** Decided (implemented).
- **Paper sections:** new subsection in §5.2.
- **Gap:** the paper is silent on encoding, size and transport.
- **Decision:** UTF-8, LF or CRLF line endings; at most 512 KiB (RFC 9309 requires parsers to read at least 500 KiB); `Content-Type: text/plain; charset=utf-8` expected (warning otherwise); HTTPS expected (warning for http); at most 5 redirects, never from HTTPS to HTTP; a short `Cache-Control` max-age is reported (crawlers honour a 1 hour minimum, §5.2).
- **Paper change:** add these as normative requirements.

### D-039 Machine-readable results and exit codes
- **Status:** Decided (implemented); SARIF is Proposed (#233).
- **Paper sections:** §5.7, §12.1.
- **Decision:** findings carry stable ids (for example `webhook-reachability.warn`), `--json` is supported, and exit codes are `0` (no errors), `1` (errors, or warnings with `--strict`), `2` (file could not be fetched, read or decoded, or invalid command line). Fetch failures say why: DNS, connection, TLS, timeout, 403, 5xx, too large, not UTF-8.
- **Paper change:** document the exit codes and the finding format as part of the validator contract.

### D-040 robots.txt precedence must reference RFC 9309
- **Status:** Decided (implemented).
- **Paper sections:** §5.5.
- **Objection:** "robots.txt Disallow takes precedence" is not enough to implement. Real files use stacked user-agents, wildcards and per-bot groups.
- **Decision:** evaluate robots.txt per RFC 9309: a crawler uses its own group, else `*`; longest match wins, `Allow` wins a tie; 4xx means unrestricted; 5xx or unreachable means fully disallowed. Allowing and disallowing the same purpose in one `ai-attribution.txt` is an error.
- **Paper change:** reference RFC 9309 for group selection and matching, and state the contradiction rule.

### D-041 The paper must give a grammar for every field
- **Status:** Proposed.
- **Paper sections:** §5.3, §5.4.
- **Gap:** only some fields have defined syntax. The validator uses the JSON Schema patterns (`Recrawl-After` is `^[0-9]+(h|d|w)$`; booleans are `true|false`; `Citation-Format` is a four-value enum; `Preferred-UTM-Source` must be URL-safe).
- **Paper change:** add an ABNF or a table with the exact grammar and constraints for each field, and keep it identical to `shared/schemas/ai-attribution-txt.schema.json`. Rules derived from the schema are tracked in #235.

---

## Decisions from the proposal-by-proposal review

All ten were made on 2026-12 by the maintainer accepting the recommendation on the issue. Each issue has the options that were considered.

### D-050 Anti-fraud semantics (§3.4C/D)
- **Status:** Decided, #257.
- **Outcome:** amend the paper to what exists: anomaly against a domain's own baseline (no traffic ratio, no niche grouping). Collusion/ring detection stays "planned". Normalize hostnames to the registered domain before counting; align the gateway and server windows (#224).
- **Paper change:** rewrite §3.4C; mark §3.4D as planned.

### D-051 Publisher identity proof (§3.4C)
- **Status:** Decided, #258.
- **Outcome:** verified domain control (DNS TXT, already built) is the baseline; a DID is optional; EV certificates are dropped (browsers removed EV indicators).
- **Paper change:** replace "DID or EV certificate" with "verified domain control, optionally a DID".

### D-052 Payout and holds (§7.6 step 4, §3.4C)
- **Status:** Decided, #259.
- **Outcome:** the reference server computes and exports distributions (CSV/JSON); payment execution is out of scope and handled by the AAC operator. Hold rules apply only to unverified or unregistered domains.
- **Paper change:** state that payment execution is outside the reference implementation.

### D-053 Query intent taxonomy (§7.5)
- **Status:** Decided, #260.
- **Outcome:** keep `query_category_l1/l2` as an informational topic taxonomy; add a separate enum `query_intent` = commercial | informational | navigation that drives the weight. Unknown intent is stored as `unknown`, weighted 1.0 and flagged.
- **Paper change:** §3.2 example and §7.5 name the field.

### D-054 Provenance API and Proof-of-Inference token (§9.5.1)
- **Status:** Decided, #261.
- **Outcome:** the PoI token is the §3.4B content hash plus the event id, stored with the event and queried by hash. Access is per agency (own credentials) and every query is logged.
- **Paper change:** define the token and the access/audit model in §9.5.1. Depends on D-012.

### D-055 What "verified" means for compliance tiers (§8.4)
- **Status:** Decided, #262.
- **Outcome:** two statuses: self-declared and verified. Verified means passed by a published conformance tool (#236) or an auditor; the tool checks only what is externally observable (Bronze, Silver, and Gold through a test webhook).
- **Paper change:** state which tiers are machine-verifiable.

### D-056 Referer values for AI platforms (§4.2)
- **Status:** Decided, #263.
- **Outcome:** no closed list in the spec. The value is the platform's current primary origin; a versioned registry file (`shared/referrers.json`) is the source for the middleware; former domains are accepted aliases.
- **Paper change:** examples become illustrative.

### D-057 Authority of `Reward-Tier` and onboarding preconditions (§6.3, §7.6)
- **Status:** Decided, #264.
- **Outcome:** the `ai-attribution.txt` file is authoritative; the server reads it at verification and periodically. A file that passes the linter without errors is a precondition for enrollment.
- **Paper change:** §7.6 onboarding lists the file check.

### D-058 UTM semantics (§4.3, §5.3)
- **Status:** Decided, #265.
- **Outcome:** the provider chooses `utm_medium` and `utm_campaign` per link, validated against the enums; `utm_source` stays the provider key; `Preferred-UTM-Source` is sent as `utm_content` (or dropped from the spec if that proves unworkable in the implementation PR).
- **Paper change:** define the API-level choice and the meaning of `Preferred-UTM-Source`.

### D-059 Honeypot provider attribution (§2.4.1)
- **Status:** Decided, #266.
- **Outcome:** attribute by crawler User-Agent plus published IP ranges from the crawl log now; require signed crawler identity when the RFC 9421 work (discussion #248) settles.
- **Paper change:** §2.4.1 says how a violation is tied to a provider.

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
- [ ] §5.7: scoped command, domain-root input, real sample output, exit codes (D-030, D-039)
- [ ] §5.7, §12.1: webhook reachability becomes opt-in; ownership proof via DNS or signed ping (D-031)
- [ ] §5.6: MAJOR.MINOR (not SemVer); unknown fields: parsers ignore, validators report (D-032, D-033)
- [ ] §5.4, §5.7: enum case, `Content-License` SPDX expressions and the `All-Rights-Reserved` extension (D-034, D-035)
- [ ] §5.2: well-known location authoritative, deprecate the root fallback, add file requirements (D-036, D-038)
- [ ] §5.3, §5.4: contact URIs and a grammar for every field (D-037, D-041)
- [ ] §5.5: RFC 9309 matching rules for robots.txt precedence (D-040)
- [ ] §3.4C/D, §3.4: anti-fraud wording, domain-control identity (D-050, D-051)
- [ ] §7.5, §7.6, §3.2: `query_intent`, payout scope, onboarding file check (D-053, D-052, D-057)
- [ ] §9.5.1, §8.4: PoI token and verified-tier statuses (D-054, D-055)
- [ ] §4.2, §4.3, §5.3: referrer registry, UTM semantics (D-056, D-058)
- [ ] §2.4.1: honeypot attribution (D-059)
