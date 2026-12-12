const { withRetry, RETRY_DELAYS_SECONDS, defaultShouldRetry, parseRetryAfterMs } = require('../src/node/retry');

test('retry schedule has 6 attempts', () => {
  expect(RETRY_DELAYS_SECONDS).toHaveLength(6);
});

test('first attempt is immediate', () => {
  expect(RETRY_DELAYS_SECONDS[0]).toBe(0);
});

test('last delay is 12 hours', () => {
  expect(RETRY_DELAYS_SECONDS[5]).toBe(43200);
});

test('default schedule passes exact §3.5 delays without jitter', async () => {
  const recordedDelays = [];
  let attempts = 0;

  await expect(
    withRetry(
      async () => {
        attempts++;
        throw Object.assign(new Error('Service Unavailable'), { status: 503 });
      },
      {
        sleep: async (ms) => {
          recordedDelays.push(ms);
        },
      }
    )
  ).rejects.toThrow('Dead-lettered after 6 attempts');

  expect(attempts).toBe(6);
  expect(recordedDelays).toEqual([30_000, 300_000, 1_800_000, 7_200_000, 43_200_000]);
});

test('does not retry permanent 4xx errors except 408 and 429', async () => {
  let attempts400 = 0;
  await expect(
    withRetry(
      async () => {
        attempts400++;
        throw Object.assign(new Error('Bad Request'), { status: 400 });
      },
      { sleep: async () => {} }
    )
  ).rejects.toThrow('Bad Request');
  expect(attempts400).toBe(1);

  let attempts429 = 0;
  const result = await withRetry(
    async () => {
      attempts429++;
      if (attempts429 < 2) {
        throw Object.assign(new Error('Too Many Requests'), { status: 429 });
      }
      return 'ok';
    },
    { sleep: async () => {} }
  );
  expect(result).toBe('ok');
  expect(attempts429).toBe(2);
  expect(defaultShouldRetry({ status: 408 })).toBe(true);
  expect(defaultShouldRetry({ status: 404 })).toBe(false);
});

test('honours Retry-After header and jitter option', async () => {
  const delays = [];
  let calls = 0;

  const res = await withRetry(
    async () => {
      calls++;
      if (calls === 1) {
        throw Object.assign(new Error('Rate limited'), {
          status: 429,
          headers: { 'retry-after': '120' },
        });
      }
      return 'recovered';
    },
    {
      jitter: true,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }
  );

  expect(res).toBe('recovered');
  expect(delays[0]).toBeGreaterThanOrEqual(120_000);
  expect(parseRetryAfterMs({ headers: { 'Retry-After': '45' } })).toBe(45_000);
});

test('enforces per-attempt timeout and AbortSignal cancellation', async () => {
  await expect(
    withRetry(
      async () => new Promise(() => {}),
      {
        timeoutMs: 25,
        delaysSeconds: [0],
      }
    )
  ).rejects.toThrow('Dead-lettered after 1 attempts');

  const controller = new AbortController();
  controller.abort();
  let called = false;
  await expect(
    withRetry(
      async () => {
        called = true;
      },
      { signal: controller.signal }
    )
  ).rejects.toThrow('aborted');
  expect(called).toBe(false);
});
