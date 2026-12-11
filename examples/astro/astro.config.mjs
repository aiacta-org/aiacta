import { defineConfig } from 'astro/config';

// Astro copies everything in public/ to dist/ as-is, so
// public/.well-known/ai-attribution.txt is served at
// /.well-known/ai-attribution.txt with no extra plugins.
//
// The `headers` block below is used by `astro preview` and by adapters
// that support static headers (e.g. @astrojs/vercel, @astrojs/cloudflare).
// For plain static hosting, configure the same headers at your CDN/host
// (see README.md) — the file itself works everywhere.
export default defineConfig({
  site: 'https://example.com',
});
