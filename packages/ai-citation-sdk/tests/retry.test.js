const sdk = require('../src/node');
const { withRetry, RETRY_DELAYS_SECONDS } = sdk;

test('withRetry and RETRY_DELAYS_SECONDS are exported from package root', () => {
  expect(typeof sdk.withRetry).toBe('function');
  expect(Array.isArray(sdk.RETRY_DELAYS_SECONDS)).toBe(true);
});

test('retry schedule has 6 attempts', () => {
  expect(RETRY_DELAYS_SECONDS).toHaveLength(6);
});

test('first attempt is immediate', () => {
  expect(RETRY_DELAYS_SECONDS[0]).toBe(0);
});

test('last delay is 12 hours', () => {
  expect(RETRY_DELAYS_SECONDS[5]).toBe(43200);
});

test('withRetry preserves original error as cause when dead-lettered', async () => {
  jest.useFakeTimers();
  const rootCause = new Error('upstream 503');
  const fn = jest.fn().mockRejectedValue(rootCause);

  const promise = withRetry(fn);
  const assertion = expect(promise).rejects.toMatchObject({
    message: 'Dead-lettered after 6 attempts: upstream 503',
    cause: rootCause,
  });

  await jest.runAllTimersAsync();
  await assertion;
  expect(fn).toHaveBeenCalledTimes(6);
  jest.useRealTimers();
});
