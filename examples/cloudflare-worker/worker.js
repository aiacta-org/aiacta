/**
 * AIACTA Cloudflare Worker — serve ai-attribution.txt from KV and log AI crawls.
 *
 * For publishers who cannot edit their origin but can add a Worker:
 *
 *  1. Serves `/.well-known/ai-attribution.txt` (and the `/ai-attribution.txt`
 *     fallback) from a Workers KV namespace — Proposal 4 §5 (File Location).
 *  2. Adds the `Link` discovery header on every response
 *     (`rel="ai-attribution"`, the same rel as examples/html-meta-tag.html).
 *  3. Logs `AIACTA-Crawl-Purpose` / `AIACTA-Crawl-Session` together with the
 *     user agent (docs/headers.md). Emitters send only the canonical names;
 *     receivers accept the legacy `X-AIACTA-*` name when the canonical one is
 *     absent and prefer the canonical name when both are present (§2.4).
 *
 * Deploy with wrangler — see README.md and wrangler.toml.
 */

/** Proposal 4 §5: preferred well-known path plus the documented fallback. */
export const ATTRIBUTION_PATHS = [
  '/.well-known/ai-attribution.txt',
  '/ai-attribution.txt',
];

/** KV key the file content is stored under (see wrangler.toml). */
export const KV_KEY = 'ai-attribution.txt';

/** Discovery Link header added to every response. */
export const DISCOVERY_LINK = '</.well-known/ai-attribution.txt>; rel="ai-attribution"';

/**
 * Log AI crawl headers with the user agent (docs/headers.md).
 * Nothing is logged for ordinary requests that carry no AIACTA headers,
 * mirroring the nginx example's bot-gated access log.
 */
export function logCrawlHeaders(request, pathname) {
  const purpose =
    request.headers.get('AIACTA-Crawl-Purpose') ??
    request.headers.get('X-AIACTA-Crawl-Purpose');
  const session =
    request.headers.get('AIACTA-Crawl-Session') ??
    request.headers.get('X-AIACTA-Crawl-Session');
  if (purpose === null && session === null) return;

  console.log(
    JSON.stringify({
      event: 'aiacta_crawl',
      time:     new Date().toISOString(),
      method:   request.method,
      path:     pathname,
      purpose,
      session,
      user_agent: request.headers.get('User-Agent'),
    })
  );
}

/** Read the file from KV and build the response (Proposal 4 §5). */
export async function handleAttributionTxt(env) {
  const content = await env.AI_ATTRIBUTION.get(KV_KEY);
  if (content === null || content === undefined) {
    return new Response('ai-attribution.txt is not configured in Workers KV\n', {
      status:  404,
      headers: {
        'Content-Type': 'text/plain; charset=utf-8',
        'Link':         DISCOVERY_LINK,
      },
    });
  }
  return new Response(content, {
    headers: {
      'Content-Type':  'text/plain; charset=utf-8',
      // Cache for 24 hours — AI crawlers respect Cache-Control (§5.2)
      'Cache-Control': 'public, max-age=86400',
      'Link':          DISCOVERY_LINK,
    },
  });
}

// ── Cloudflare Worker fetch handler ──────────────────────────────────────
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // Log AI crawl headers for every path the Worker fronts (§2.4).
    logCrawlHeaders(request, url.pathname);

    if (ATTRIBUTION_PATHS.includes(url.pathname)) {
      return handleAttributionTxt(env);
    }

    // Proxy to origin and add discovery Link header
    const originResponse = await fetch(request);
    const response = new Response(originResponse.body, originResponse);
    response.headers.append('Link', DISCOVERY_LINK);
    return response;
  },
};
