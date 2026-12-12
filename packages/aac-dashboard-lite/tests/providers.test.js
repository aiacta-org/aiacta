import { describe, expect, test } from 'vitest';
import { deduplicateEvents, fetchAllProviderCitations } from '../src/api/providers';

describe('Pull API contract & cross-provider deduplication (§3.7, §9.4)', () => {
  test('deduplicateEvents removes duplicates by event_id while preserving order', () => {
    const events = [
      { event_id: 'evt_1', idempotency_key: 'idem_1', provider: 'anthropic' },
      { event_id: 'evt_2', idempotency_key: 'idem_2', provider: 'openai' },
      { event_id: 'evt_1', idempotency_key: 'idem_1', provider: 'openai' },
      { idempotency_key: 'idem_3', provider: 'google' },
      { idempotency_key: 'idem_3', provider: 'perplexity' },
    ];

    const deduped = deduplicateEvents(events);
    expect(deduped).toHaveLength(3);
    expect(deduped.map(e => e.event_id ?? e.idempotency_key)).toEqual([
      'evt_1',
      'evt_2',
      'idem_3',
    ]);
  });

  test('fetchAllProviderCitations queries with Authorization Bearer, paginates via cursor, and deduplicates across providers', async () => {
    const calls = [];
    const mockFetch = async (url, init) => {
      calls.push({ url, auth: init?.headers?.Authorization });
      const parsed = new URL(url);
      const cursor = parsed.searchParams.get('cursor');

      if (parsed.hostname === 'api.anthropic.com') {
        if (!cursor) {
          return {
            ok: true,
            json: async () => ({
              schema_version: '1.0',
              domain: 'example.com',
              events: [{ event_id: 'evt_shared', idempotency_key: 'idem_1', provider: 'anthropic' }],
              next_cursor: 'cur_2',
              count: 1,
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            schema_version: '1.0',
            domain: 'example.com',
            events: [{ event_id: 'evt_anthropic_only', idempotency_key: 'idem_2', provider: 'anthropic' }],
            next_cursor: null,
            count: 1,
          }),
        };
      }

      return {
        ok: true,
        json: async () => ({
          schema_version: '1.0',
          domain: 'example.com',
          events: [
            { event_id: 'evt_shared', idempotency_key: 'idem_1', provider: 'openai' },
            { event_id: 'evt_openai_only', idempotency_key: 'idem_3', provider: 'openai' },
          ],
          next_cursor: null,
          count: 2,
        }),
      };
    };

    const providers = [
      { id: 'anthropic', name: 'Anthropic', baseUrl: 'https://api.anthropic.com/citations/v1' },
      { id: 'openai', name: 'OpenAI', baseUrl: 'https://api.openai.com/citations/v1' },
    ];

    const results = await fetchAllProviderCitations({
      providers,
      domain: 'example.com',
      since: '2026-01-01T00:00:00Z',
      apiKeys: { anthropic: 'key-anth', openai: 'key-oai' },
      fetchImpl: mockFetch,
    });

    expect(calls).toHaveLength(3);
    expect(calls[0].auth).toBe('Bearer key-anth');
    expect(calls[2].auth).toBe('Bearer key-oai');
    expect(results.map(e => e.event_id)).toEqual([
      'evt_shared',
      'evt_anthropic_only',
      'evt_openai_only',
    ]);
  });
});
