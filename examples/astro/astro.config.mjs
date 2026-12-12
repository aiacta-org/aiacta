import { defineConfig } from 'astro/config';

// Astro copies everything in public/ to dist/ as-is, so
// public/.well-known/ai-attribution.txt is served at
// /.well-known/ai-attribution.txt with no extra plugins.
//
// Response headers (Content-Type, Link) must be set at your host/CDN;
// see README.md. The file itself works everywhere.
export default defineConfig({
  site: 'https://example.com',
});
