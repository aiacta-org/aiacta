export const PROVIDERS = [
  { id: 'anthropic',  name: 'Anthropic',  baseUrl: 'https://api.anthropic.com/citations/v1' },
  { id: 'openai',     name: 'OpenAI',     baseUrl: 'https://api.openai.com/citations/v1'    },
  { id: 'google',     name: 'Google',     baseUrl: 'https://api.google.com/citations/v1'    },
  { id: 'perplexity', name: 'Perplexity', baseUrl: 'https://api.perplexity.ai/citations/v1' },
  { id: 'meta',       name: 'Meta',       baseUrl: 'https://api.meta.ai/citations/v1'       },
  { id: 'microsoft',  name: 'Microsoft',  baseUrl: 'https://api.microsoft.com/citations/v1' },
  { id: 'xai',        name: 'xAI',        baseUrl: 'https://api.grok.com/citations/v1'      },
];

export async function* fetchCitations({ provider, domain, since, apiKey, limit = 1000, fetchImpl = fetch }) {
  let cursor = null;
  do {
    const params = new URLSearchParams({ domain, since, limit: String(limit) });
    if (cursor) params.set('cursor', cursor);
    const res = await fetchImpl(`${provider.baseUrl}?${params}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`${provider.name} API error: ${res.status}`);
    const page = await res.json();
    for (const event of (page.events || [])) yield event;
    cursor = page.next_cursor || null;
  } while (cursor);
}

/**
 * Deduplicate citation events across providers by canonical `event_id` (§9.4),
 * falling back to `idempotency_key` or `id` when `event_id` is absent.
 */
export function deduplicateEvents(events) {
  const seen = new Set();
  const unique = [];
  for (const event of events) {
    const key = event?.event_id ?? event?.idempotency_key ?? event?.id;
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    unique.push(event);
  }
  return unique;
}

/**
 * Fetch and deduplicate citation events across all configured providers.
 */
export async function fetchAllProviderCitations({
  providers = PROVIDERS,
  domain,
  since = '2026-01-01T00:00:00Z',
  apiKeys = {},
  fetchImpl = fetch,
  onError = (provider, err) => console.warn(provider.name, err.message),
}) {
  const collected = [];
  for (const provider of providers) {
    const apiKey = apiKeys[provider.id];
    if (!apiKey) continue;
    try {
      for await (const event of fetchCitations({ provider, domain, since, apiKey, fetchImpl })) {
        collected.push(event);
      }
    } catch (err) {
      onError(provider, err);
    }
  }
  return deduplicateEvents(collected);
}
