# AIACTA examples

Publisher integration examples for serving `/.well-known/ai-attribution.txt` (Proposal 4), receiving citation webhooks (Proposal 2), and logging `AIACTA-Crawl-Purpose` (Proposal 1).

| Example | What it shows |
|---|---|
| [`ai-attribution.txt.example`](./ai-attribution.txt.example) | Fully commented reference `ai-attribution.txt` |
| [`for-publishers/`](./for-publishers/) | Minimal Node/Express publisher server (attribution file + webhook receiver) |
| [`nginx-config/`](./nginx-config/) | nginx log format for `AIACTA-Crawl-Purpose` crawl logging |
| [`wordpress-plugin/`](./wordpress-plugin/) | WordPress REST endpoint for signed citation webhooks |
| [`ghost-integration/`](./ghost-integration/) | Ghost webhook handler |
| [`substack-integration/`](./substack-integration/) | Substack/custom-domain Cloudflare Worker (attribution file + webhook) |
| [`node-middleware.js`](./node-middleware.js) | Standalone Node middleware snippet |
| [`html-meta-tag.html`](./html-meta-tag.html) | HTML `<link rel="ai-attribution">` discovery tag |
| [`json-response-example.json`](./json-response-example.json) | Example citation webhook payload |
| [`astro/`](./astro/) | Astro static site: `public/.well-known/ai-attribution.txt`, CI lint validation, crawl-purpose logging notes |

Each example is self-contained. Pick the one closest to your stack; see the [publisher guide](../docs/for-publishers/CREATOR-GUIDE.md) for the full walkthrough.
