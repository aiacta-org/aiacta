# Astro example — `ai-attribution.txt` + crawl logging

Minimal [Astro](https://astro.build) integration for AIACTA (Proposal 4, §5) showing how to:

1. Serve `/.well-known/ai-attribution.txt`
2. Advertise it with a `<link rel="ai-attribution">` discovery hint
3. Validate the file with `ai-attribution-lint` in CI
4. Log `AIACTA-Crawl-Purpose` when your host supports it

This is a static-site pattern: no server code is required for the attribution file itself.

## 1. Serve `/.well-known/ai-attribution.txt`

Astro copies everything in `public/` to `dist/` unchanged, so this file:

```
public/.well-known/ai-attribution.txt
```

is published at:

```
https://yourdomain.com/.well-known/ai-attribution.txt
```

Edit [`public/.well-known/ai-attribution.txt`](./public/.well-known/ai-attribution.txt) with your real contact, attribution name, and license. The file format is plain `Key: Value` text (see [`../ai-attribution.txt.example`](../ai-attribution.txt.example) for a fully commented template).

### Content-Type / `Link` header (where the host allows it)

The file must be served as `text/plain; charset=utf-8`. Proposal 4 (§5.2) also recommends a `Link: <.../ai-attribution.txt>; rel="ai-attribution"` response header. Configure these at your host/CDN:

**Netlify** (`public/_headers`, copied to `dist/`):

```text
/.well-known/ai-attribution.txt
  Content-Type: text/plain; charset=utf-8
  Access-Control-Allow-Origin: *
  Link: </.well-known/ai-attribution.txt>; rel="ai-attribution"
```

**Vercel** (`vercel.json` in the project root):

```json
{
  "headers": [
    {
      "source": "/.well-known/ai-attribution.txt",
      "headers": [
        { "key": "Content-Type", "value": "text/plain; charset=utf-8" },
        { "key": "Access-Control-Allow-Origin", "value": "*" },
        { "key": "Link", "value": "</.well-known/ai-attribution.txt>; rel=\"ai-attribution\"" }
      ]
    }
  ]
}
```

**Cloudflare Pages** (`public/_headers`, same format as Netlify).

**nginx** (self-hosted / reverse proxy in front of static output):

```nginx
location = /.well-known/ai-attribution.txt {
    default_type text/plain;
    charset utf-8;
    add_header Access-Control-Allow-Origin "*";
    add_header Link '</.well-known/ai-attribution.txt>; rel="ai-attribution"';
}
```

> The HTML `<link rel="ai-attribution" href="/.well-known/ai-attribution.txt">` in [`src/pages/index.astro`](./src/pages/index.astro) provides discovery for crawlers that read HTML even when you cannot set response headers.

## 2. Validate with `ai-attribution-lint` in CI

Run the linter against the local file (no network required):

```bash
npx @aiacta-org/ai-attribution-lint ./public/.well-known/ai-attribution.txt
```

A GitHub Actions workflow that validates on every push/PR:

```yaml
# .github/workflows/validate-ai-attribution.yml
name: Validate ai-attribution.txt
on:
  pull_request:
  push:
    branches: [main]

jobs:
  validate:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
      - name: Validate ai-attribution.txt
        run: npx @aiacta-org/ai-attribution-lint ./public/.well-known/ai-attribution.txt
```

This repo also ships a ready-to-copy workflow at [`.github/workflows/validate-ai-attribution.yml`](./.github/workflows/validate-ai-attribution.yml).

## 3. Log `AIACTA-Crawl-Purpose` (when the host supports it)

The `AIACTA-Crawl-Purpose` request header (Proposal 1, §2.4) tells you why an AI crawler fetched a page (`index`, `rag`, `training`, ...). Static file hosts do not expose request logs, but you can capture it where you control the edge/server:

- **nginx / reverse proxy:** see [`../nginx-config/ai-crawl-logging.conf`](../nginx-config/ai-crawl-logging.conf) for a drop-in `log_format` that records `$http_aiacta_crawl_purpose`.
- **Cloudflare:** use a Worker/Logpush rule to emit `request.headers.get('AIACTA-Crawl-Purpose')`.
- **Vercel / Netlify edge functions:** read `request.headers.get('AIACTA-Crawl-Purpose')` in an edge middleware and forward to your log sink.

Example (Cloudflare Worker-style snippet):

```js
export default {
  async fetch(request, env) {
    const purpose = request.headers.get('AIACTA-Crawl-Purpose') || '-';
    const ua = request.headers.get('user-agent') || '-';
    console.log(JSON.stringify({ path: new URL(request.url).pathname, ua, purpose }));
    return env.ASSETS.fetch(request);
  },
};
```

If your host does not expose request headers/logs, you can still serve `ai-attribution.txt` and use the VWP/citation webhook flow for attribution — crawl-purpose logging is additive.

## Local dev

```bash
npm install
npm run dev      # serves /.well-known/ai-attribution.txt locally
npm run validate:attribution
```

## Spec references

- Proposal 4 (ai-attribution.txt): [`docs/proposals/04-ai-attribution-txt.md`](../../docs/proposals/04-ai-attribution-txt.md) (§5.2 discovery, §5.7 lint)
- Proposal 1 (crawl purpose header): [`docs/proposals/01-crawl-manifests.md`](../../docs/proposals/01-crawl-manifests.md) (§2.4)
- Header registry: [`docs/headers.md`](../../docs/headers.md)
