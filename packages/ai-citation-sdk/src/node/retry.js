/**
 * Retry schedule constants and helper for outbound webhook delivery
 * (used by senders such as vwp-gateway and AI provider outbound delivery — §3.5).
 */
'use strict';

/** Delays in seconds matching the spec's retry schedule (§3.5). */
const RETRY_DELAYS_SECONDS = [0, 30, 300, 1800, 7200, 43200];

/** Default per-attempt timeout in milliseconds (§3.5: 10s limit). */
const DEFAULT_ATTEMPT_TIMEOUT_MS = 10_000;

/**
 * Extracts an HTTP status code from common error shapes, if present.
 * @param {any} err
 * @returns {number|null}
 */
function getStatusCode(err) {
  if (!err || typeof err !== 'object') return null;
  const raw = err.status ?? err.statusCode ?? err.response?.status ?? err.response?.statusCode;
  const code = Number(raw);
  return Number.isInteger(code) && code >= 100 && code <= 599 ? code : null;
}

/**
 * Parses a Retry-After header value (seconds or HTTP-date) into milliseconds.
 * @param {any} err
 * @param {number} [nowMs]
 * @returns {number|null}
 */
function parseRetryAfterMs(err, nowMs = Date.now()) {
  if (!err || typeof err !== 'object') return null;
  const headers = err.headers || err.response?.headers;
  let headerVal = err.retryAfter ?? err.retry_after;
  if (headerVal == null && headers) {
    if (typeof headers.get === 'function') {
      headerVal = headers.get('retry-after') ?? headers.get('Retry-After');
    } else if (typeof headers === 'object') {
      headerVal = headers['retry-after'] ?? headers['Retry-After'];
    }
  }
  if (headerVal == null) return null;

  const str = String(headerVal).trim();
  if (!str) return null;

  if (/^\d+(\.\d+)?$/.test(str)) {
    const secs = Number(str);
    return Number.isFinite(secs) && secs >= 0 ? Math.round(secs * 1000) : null;
  }

  const parsedDate = Date.parse(str);
  if (!Number.isNaN(parsedDate)) {
    return Math.max(0, parsedDate - nowMs);
  }
  return null;
}

/**
 * Default retry predicate: skips permanent 4xx client errors except 408 and 429.
 * @param {any} err
 * @returns {boolean}
 */
function defaultShouldRetry(err) {
  if (!err) return true;
  if (err.name === 'AbortError' || err.code === 'ABORT_ERR') return false;
  const status = getStatusCode(err);
  if (status !== null && status >= 400 && status < 500) {
    return status === 408 || status === 429;
  }
  return true;
}

function createAbortError(signal) {
  if (signal?.reason instanceof Error) return signal.reason;
  const err = new Error('Retry operation aborted');
  err.name = 'AbortError';
  err.code = 'ABORT_ERR';
  return err;
}

function defaultSleep(ms, signal) {
  if (ms <= 0) {
    return signal?.aborted ? Promise.reject(createAbortError(signal)) : Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError(signal));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(createAbortError(signal));
    };
    const timer = setTimeout(() => {
      if (signal) signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
  });
}

async function runWithAttemptTimeout(fn, timeoutMs, signal) {
  if (signal?.aborted) throw createAbortError(signal);

  const attemptController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  let onParentAbort;
  if (signal && attemptController) {
    onParentAbort = () => attemptController.abort(signal.reason);
    signal.addEventListener('abort', onParentAbort, { once: true });
  }

  let timer = null;
  try {
    const fnPromise = Promise.resolve().then(() =>
      fn({ signal: attemptController ? attemptController.signal : signal })
    );

    if (!timeoutMs || timeoutMs <= 0) {
      return await fnPromise;
    }

    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const timeoutErr = new Error(`Attempt timed out after ${timeoutMs}ms (§3.5)`);
        timeoutErr.name = 'TimeoutError';
        timeoutErr.code = 'ETIMEDOUT';
        if (attemptController) attemptController.abort(timeoutErr);
        reject(timeoutErr);
      }, timeoutMs);
    });

    return await Promise.race([fnPromise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
    if (signal && onParentAbort) signal.removeEventListener('abort', onParentAbort);
  }
}

/**
 * Executes fn with the AIACTA delivery retry schedule (§3.5).
 *
 * @param {Function} fn  Async function receiving `{ signal }` and throwing on failure
 * @param {object}   [options]
 * @param {Function} [options.shouldRetry]     Predicate `(err) => boolean` (default skips 4xx except 408/429)
 * @param {boolean}  [options.jitter=false]    Apply full jitter to retry delays (default false to preserve §3.5 schedule)
 * @param {number}   [options.timeoutMs=10000] Per-attempt timeout in ms (0 disables)
 * @param {AbortSignal} [options.signal]       Optional AbortSignal to cancel pending retries
 * @param {number[]} [options.delaysSeconds]   Custom delay schedule in seconds
 * @param {number}   [options.maxDelaySeconds] Optional cap on computed backoff / Retry-After delay
 * @param {Function} [options.sleep]           Custom sleep `(ms, signal) => Promise<void>` for testing
 */
async function withRetry(fn, options = {}) {
  const {
    shouldRetry = defaultShouldRetry,
    jitter = false,
    timeoutMs = DEFAULT_ATTEMPT_TIMEOUT_MS,
    signal,
    delaysSeconds = RETRY_DELAYS_SECONDS,
    maxDelaySeconds = Infinity,
    sleep = defaultSleep,
  } = options;

  let lastErr = null;
  for (let attempt = 0; attempt < delaysSeconds.length; attempt++) {
    if (signal?.aborted) throw createAbortError(signal);

    if (attempt > 0) {
      let delayMs = delaysSeconds[attempt] * 1000;
      if (jitter && delayMs > 0) {
        delayMs = Math.floor(Math.random() * delayMs);
      }
      const retryAfterMs = parseRetryAfterMs(lastErr);
      if (retryAfterMs !== null) {
        delayMs = Math.max(delayMs, retryAfterMs);
      }
      if (Number.isFinite(maxDelaySeconds)) {
        delayMs = Math.min(delayMs, Math.max(0, maxDelaySeconds * 1000));
      }
      await sleep(delayMs, signal);
    }

    try {
      return await runWithAttemptTimeout(fn, timeoutMs, signal);
    } catch (err) {
      lastErr = err;
      if (signal?.aborted || err?.name === 'AbortError' || err?.code === 'ABORT_ERR') {
        throw err;
      }
      if (!shouldRetry(err)) {
        throw err;
      }
      if (attempt === delaysSeconds.length - 1) {
        throw new Error(`Dead-lettered after ${delaysSeconds.length} attempts: ${err.message}`);
      }
    }
  }
}

module.exports = {
  withRetry,
  RETRY_DELAYS_SECONDS,
  DEFAULT_ATTEMPT_TIMEOUT_MS,
  defaultShouldRetry,
  parseRetryAfterMs,
};
