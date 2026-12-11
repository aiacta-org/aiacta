# @aiacta-org/ai-attribution-lint

> CLI validator for `ai-attribution.txt` files, the AIACTA open standard for AI content attribution and publisher rights (Proposal 4, §5.7).

[![npm version](https://img.shields.io/npm/v/@aiacta-org/ai-attribution-lint.svg)](https://www.npmjs.com/package/@aiacta-org/ai-attribution-lint)
[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](../../LICENSE)
[![AIACTA Spec](https://img.shields.io/badge/spec-AIACTA%2F1.0-orange.svg)](../../docs/proposals/proposal-4-ai-attribution-txt.md)

---

## What is this?

`@aiacta-org/ai-attribution-lint` validates your `ai-attribution.txt` file, the plain-text file publishers place on their website to declare their preferences to AI systems. It checks every field line by line and tells you exactly what passed, what needs attention, and what is broken.

Think of it as `eslint` for the AIACTA standard.

---

## Install

```bash
# Run once without installing (recommended for quick checks)
npx @aiacta-org/ai-attribution-lint https://yourdomain.com

# Install globally
npm install -g @aiacta-org/ai-attribution-lint

# Install as a dev dependency in a project
npm install --save-dev @aiacta-org/ai-attribution-lint
```

---

## Usage

### Check a live website

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com
```

A bare domain is enough (`example.com` and `https://example.com` behave the same; `https://` is assumed). The linter requests `/.well-known/ai-attribution.txt` from the **domain root**: any path you add (for example `https://example.com/blog`) is ignored. You can also pass the exact file URL. The legacy `/ai-attribution.txt` is only tried when the well-known path returns 404 or 410, and using it produces a warning.

Fetching follows the conventions of RFC 8615, RFC 9116 and RFC 9309: at most 5 redirects (never from HTTPS to HTTP), a 512 KiB size limit, UTF-8 plain text expected, HTTPS expected, and a `User-Agent` of `ai-attribution-lint/<version> (+https://github.com/aiacta-org/aiacta)`. A server that answers `200` with an HTML page is reported as "file not found", not parsed. Every fetch failure says why: DNS, connection refused, TLS certificate, timeout, `403` (the server may block automated clients), `5xx`, too large, not UTF-8.

### Check a local file

```bash
npx @aiacta-org/ai-attribution-lint ./ai-attribution.txt
npx @aiacta-org/ai-attribution-lint ./public/.well-known/ai-attribution.txt
```

### JSON output (for CI pipelines and scripts)

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com --json
```

### Strict mode (treat warnings as errors, exit 1)

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com --strict
```

### Check that the webhook endpoint responds (opt-in)

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com --check-webhook
```

The linter makes **no request to URLs found inside the file** unless you ask. When you do, it sends one `HEAD` request (no redirects) and refuses loopback, private, link-local and reserved addresses, so linting a file from an untrusted pull request cannot be used to probe your network. Pass `--allow-private-network` to lint a staging or intranet webhook. Any answer except `404`, `410` or `5xx` counts as "the server is up", because webhook endpoints commonly accept only `POST` (`405`, `401` and `403` on `HEAD` are normal).

Domain targets also fetch `/robots.txt` from the same origin to check for conflicts (§5.5).

| Option | Meaning |
|--------|---------|
| `--json` | Machine-readable output (findings have stable `id`s such as `webhook-reachability.warn`) |
| `--strict` | Warnings fail the run (exit 1) |
| `--check-webhook` | Probe the `Citation-Webhook` endpoint |
| `--allow-private-network` | Allow that probe to reach private/loopback addresses |

---

## Example output

Running the linter against a well-configured domain produces per-field results
for every field checked, in the order of the AIACTA whitepaper (§5.7). Each finding is printed once. (The webhook line appears with `--check-webhook`; without it the line reads `... OK (valid HTTPS URL; reachability not checked ...)`.)

```
ai-attribution.txt validator v1.0.16

Fetching: https://example.com/.well-known/ai-attribution.txt ... OK
Schema-Version: 1.0 ... OK
Contact: licensing@example.com ... OK (valid email)
Contact: https://example.com/ai-licensing ... OK (valid URL)
Allow-Purpose: rag ... OK (real-time retrieval-augmented generation)
Allow-Purpose: index ... OK (general search indexing)
Disallow-Purpose: training ... OK (use for model training)
Content-License: CC-BY-SA-4.0 ... OK (valid SPDX identifier)
Reward-Tier: standard ... OK (opt-in to AAC distributions)
Citation-Webhook: https://example.com/webhooks/ai-citations ... WARN (endpoint not reachable: HTTP 404)
robots.txt: no AI-bot Disallow rules ... OK (no conflicts with Allow-Purpose)

Result: 1 warning, 0 errors
```

**Colour coding in terminal:**
- `OK` - green - field is present and valid
- `WARN` - yellow - advisory issue; does not fail the build unless `--strict` is used
- `ERROR` - red - blocking issue; always exits with code 1

---

## What it checks

Field names are case-insensitive. For enumerated values the canonical form is **lowercase**: another case is accepted with a `WARN` so files converge on one spelling.

### File syntax (§5.3, §5.6)

| Check | Result |
|-------|--------|
| Line that is not `Field: value` | `WARN` (with line number), line ignored |
| Field with an empty value | `WARN`, field ignored |
| Single-value field that appears more than once | `WARN` ("only the last value is used") |
| Unknown field close to a known one (`Allow-Purposes`) | `WARN` with "did you mean ...?" |
| Other unknown field | `INFO`, ignored (a newer spec version may define it) |

Crawlers must ignore unknown fields (§5.6); a validator reports them because a typo silently disables a preference.

### Schema-Version

| Value | Result |
|-------|--------|
| missing | `WARN`, 1.0 is assumed (§5.4) |
| `1.0` | OK |
| `1.1` (newer minor of a supported major) | `WARN`: newer fields may not be checked |
| `2.0` (unsupported major) or not `MAJOR.MINOR` | `ERROR` |

### Strongly recommended fields

| Field | Rule |
|-------|------|
| `Contact` | Should be present. Each value must be an email address, a `mailto:` URI or an `http(s)://` URL. |
| `Content-License` | Should be present. Must be a valid SPDX identifier or expression (`CC-BY-SA-4.0`, `CC-BY-4.0 OR MIT`, `LicenseRef-MyTerms`), written in full (not `CC-BY-SA`). Deprecated identifiers (`GPL-2.0`) warn. Licence ids are checked against the SPDX list; exception names after `WITH` (e.g. `Classpath-exception-2.0`) are checked for syntax only. `All-Rights-Reserved` is accepted as an AIACTA value; it is not an SPDX identifier. |

### Optional fields

| Field | Rule |
|-------|------|
| `Allow-Purpose`, `Disallow-Purpose` | Each value: `training`, `rag`, `index` or `quality-eval`. The same purpose in both fields is an `ERROR`. |
| `Reward-Tier` | `standard`, `premium`, `licensing-only` or `none`. |
| `Require-Citation`, `Require-Source-Link`, `Allow-UTM-Append` | `true` or `false`. |
| `Citation-Format` | `title-only`, `url-only`, `title-and-url` or `author-title-url` (the last needs `Canonical-Author`). |
| `Recrawl-After` | A number followed by `h`, `d` or `w` (`24h`, `7d`). `0` warns. |
| `Licensing-URL` | A valid URL; `http://` warns. |
| `Licensing-Contact` | Same shapes as `Contact`. |
| `Preferred-UTM-Source` | Letters, digits, `.`, `_`, `-` only; ignored unless `Allow-UTM-Append: true`. |
| `Citation-Webhook` | Must be a valid `https://` URL. Cross-domain webhooks trigger a warning (DNS verification required by AAC). With `--check-webhook` a `HEAD` request checks the endpoint responds; unreachable = warning, not error. |

### Conflict detection (robots.txt, §5.5)

`robots.txt` takes precedence over `Allow-Purpose`. For domain targets the linter fetches `/robots.txt` and evaluates it per RFC 9309 for these crawlers: GPTBot, ClaudeBot, Google-Extended, PerplexityBot, Grok-Bot, CCBot, Bytespider, Diffbot.

- A crawler uses the group that names it exactly; only if there is none does it use `User-agent: *`. Stacked `User-agent` lines share a group, and comments or unknown lines do not end one.
- The longest matching `Allow`/`Disallow` wins (`Allow` wins a tie); `*` and `$` work as wildcards.
- A crawler blocked from the whole site gives a `WARN`; partial path restrictions are reported as OK.
- `404` means no restrictions. A `5xx` (or unreachable server) means crawlers must assume the whole site is disallowed, so it gives a `WARN`.

---

## Exit codes

| Code | Meaning |
|------|---------|
| `0` | Passed - no errors. Warnings present but not in strict mode. |
| `1` | Failed - one or more errors, or warnings in `--strict` mode. |
| `2` | The file could not be fetched, read or decoded (DNS, TLS, timeout, 404, too large, not UTF-8, missing file), or the command line was invalid. |

---

## JSON output format

The `--json` flag produces a machine-readable result suitable for CI scripts:

```json
{
  "fetchedUrl": "https://example.com/.well-known/ai-attribution.txt",
  "errors": [],
  "warnings": [
    "Citation-Webhook endpoint not reachable: https://example.com/webhooks/ai-citations (connection refused)"
  ],
  "info": [],
  "findings": [
    { "field": "Schema-Version", "value": "1.0", "status": "ok" },
    { "field": "Contact", "value": "licensing@example.com", "status": "ok", "detail": "valid email" },
    { "field": "Allow-Purpose", "value": "rag", "status": "ok", "detail": "real-time retrieval-augmented generation" },
    { "field": "Content-License", "value": "CC-BY-SA-4.0", "status": "ok", "detail": "valid SPDX identifier" },
    { "field": "Citation-Webhook", "value": "https://example.com/webhooks/ai-citations", "status": "warn", "detail": "endpoint not reachable (connection refused)" }
  ]
}
```

Each entry in `findings` has:
- `field` - the `ai-attribution.txt` field name
- `value` - the value found in the file
- `status` - `"ok"`, `"warn"`, or `"error"`
- `detail` - optional human-readable explanation

---

## Use in CI/CD

### GitHub Actions - validate before deploying

```yaml
- name: Validate ai-attribution.txt
  run: npx @aiacta-org/ai-attribution-lint ./public/.well-known/ai-attribution.txt
```

### GitHub Actions - validate against live site after deploy

```yaml
- name: Validate live ai-attribution.txt
  run: npx @aiacta-org/ai-attribution-lint https://yourdomain.com --json
```

### GitHub Actions - strict mode (warnings fail the build)

```yaml
- name: Validate ai-attribution.txt (strict)
  run: npx @aiacta-org/ai-attribution-lint https://yourdomain.com --strict
```

---

## Node.js API

```javascript
const { lint } = require('@aiacta-org/ai-attribution-lint');

// Validate a live domain
const result = await lint('https://yourdomain.com');

// Validate a local file
const result = await lint('./ai-attribution.txt');

// result shape:
console.log(result.errors);    // string[] - blocking issues
console.log(result.warnings);  // string[] - advisory issues
console.log(result.info);      // string[] - informational notes
console.log(result.findings);  // { field, value, status, detail? }[] - per-field results
console.log(result.fetchedUrl); // string | null - the URL actually fetched

if (result.errors.length > 0) {
  process.exit(1);
}
```

---

## Example ai-attribution.txt file

```
# ai-attribution.txt - AIACTA Publisher Preferences
# Spec: https://aiacta.org/spec/v1.0
# Validate: npx @aiacta-org/ai-attribution-lint https://yourdomain.com

Schema-Version: 1.0

Contact: ai-licensing@yourdomain.com
Contact: https://yourdomain.com/ai-licensing

Preferred-Attribution: Your Publication Name (yourdomain.com)

# What AI uses you permit
Allow-Purpose: rag
Allow-Purpose: index

# Block training without a separate licence
Disallow-Purpose: training

# Require citation when your content is used
Require-Citation: true
Require-Source-Link: true
Citation-Format: title-and-url

# Real-time citation notifications
Citation-Webhook: https://yourdomain.com/webhooks/ai-citations

# How often crawlers should re-visit
Recrawl-After: 24h

# AAC reward framework
Reward-Tier: standard

# Content licence (full SPDX identifier - not short form)
Content-License: All-Rights-Reserved
```

Place this file at `https://yourdomain.com/.well-known/ai-attribution.txt`.

---

## Common errors and how to fix them

**`Content-License "CC-BY" is not a valid SPDX identifier`**
Short-form SPDX names are not valid. Use the full versioned identifier:
- ❌ `CC-BY` → ✅ `CC-BY-4.0`
- ❌ `CC-BY-SA` → ✅ `CC-BY-SA-4.0`
- ❌ `CC0` → ✅ `CC0-1.0`

**`Allow-Purpose value "RAG" is invalid`**
Purpose values are validated as lowercase. Write them in lowercase in the file:
- ❌ `Allow-Purpose: RAG` → ✅ `Allow-Purpose: rag`

**`Could not fetch ai-attribution.txt`**
The file is not accessible. Check:
1. The file exists at `/.well-known/ai-attribution.txt` on your server
2. Your server is not blocking the path (check `.htaccess` or CDN rules)
3. The file is served with `Content-Type: text/plain`

**`Citation-Webhook ... WARN (endpoint not reachable)`**
The linter sends a HEAD request to your webhook endpoint. A warning here means:
- The server is down or the URL is wrong, check the URL is correct and the server is running
- The server blocks HEAD requests, this is fine at runtime since AI providers send POST, but the linter cannot verify it

---

## Related packages

| Package | Purpose |
|---------|---------|
| [`@aiacta-org/ai-citation-sdk`](https://www.npmjs.com/package/@aiacta-org/ai-citation-sdk) | Receive and verify citation webhook events in your server |
| [`@aiacta-org/crawl-manifest-client`](https://www.npmjs.com/package/@aiacta-org/crawl-manifest-client) | Query AI providers' crawl history for your domain |

---

## License & Copyright

Copyright © 2026 Eric Michel, PhD. Licensed under the [Apache License 2.0](../../LICENSE).

Part of the [AIACTA open standard](https://github.com/aiacta-org/aiacta).
