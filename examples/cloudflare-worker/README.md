# AIACTA Cloudflare Worker

For publishers who **cannot edit their origin but can add a Worker**: serve
`/.well-known/ai-attribution.txt` from Workers KV, advertise it with the `Link`
discovery header, and log `AIACTA-Crawl-Purpose` / `AIACTA-Crawl-Session` with
the user agent on every AI crawl.

Spec references: Proposal 4 §5 (file location), `docs/headers.md` (header
names, legacy `X-AIACTA-*` fallback), §2.4 (crawl purpose/session).

## What it does

| Behaviour | Detail |
|---|---|
| Serve the file | `GET /.well-known/ai-attribution.txt` and the `/ai-attribution.txt` fallback are read from KV (`ai-attribution.txt` key), `text/plain; charset=utf-8`, `Cache-Control: public, max-age=86400` (§5.2) |
| Discovery header | Every response carries `Link: </.well-known/ai-attribution.txt>; rel="ai-attribution"` (same `rel` as `examples/html-meta-tag.html`). All other requests are proxied unchanged to the origin with the Link header appended. |
| Crawl logging | Requests carrying `AIACTA-Crawl-Purpose` / `AIACTA-Crawl-Session` are logged as one JSON line with method, path and user agent. Legacy `X-AIACTA-*` names are accepted as fallback; the canonical name wins when both are present (`docs/headers.md`). Ordinary requests are proxied to the origin and logged if they carry AIACTA headers. |

## Files

```
worker.js       Worker code (ES module, export default { fetch })
wrangler.toml   Worker config with the KV binding
test/           Local test suite (node:test, zero dependencies)
```

## Deploy

Prerequisites: a Cloudflare account and [`wrangler`](https://developers.cloudflare.com/workers/wrangler/) (`npx wrangler` works too).

```bash
# 1. Create the KV namespace and paste its id into wrangler.toml
npx wrangler kv namespace create AI_ATTRIBUTION

# 2. Store your ai-attribution.txt in KV (start from ../ai-attribution.txt.example)
npx wrangler kv key put \
  --namespace-id <your-namespace-id> \
  ai-attribution.txt \
  --path ../ai-attribution.txt.example

# 3. Deploy
npx wrangler deploy
```

Then either attach a route for your domain (`yourdomain.com/*`) in the
Cloudflare dashboard. Because the Worker now proxies all non-attribution
traffic through to the origin, this route is safe — no pages become 404.
Alternatively, a `/.well-known/*`-only route limits logging and the Link
header to that path alone.

```bash
npx @aiacta-org/ai-attribution-lint https://yourdomain.com --json
```

Update the file later with step 2 repeated — no code change needed.

## Local test

No dependencies, no wrangler required (Node ≥ 18):

```bash
npm test
```

The suite covers: serving from KV at both paths, the `Link` header on 200 and
origin responses, missing-KV handling, crawl logging (canonical names, legacy
`X-AIACTA-*` fallback, canonical preferred when both present), and origin
passthrough for ordinary requests.

## Log output

One JSON line per request that carries an AIACTA crawl header:

```json
{"event":"aiacta_crawl","time":"2026-01-15T12:00:00.000Z","method":"GET","path":"/.well-known/ai-attribution.txt","purpose":"rag","session":"3f1d2a4c-8b7e-4f9a-a6d5-1c2e3b4a5c6d","user_agent":"GPTBot/1.0"}
```

Ship these lines to Workers Logs, a `console.log` drain, or your SIEM — the
nginx example (`examples/nginx-config/ai-crawl-logging.conf`) logs the same
fields.
