/**
 * Fetches ai-attribution.txt from a domain, a URL or a local path (§5.2, §5.7).
 *
 * Accepted targets
 *   https://example.com            domain root; /.well-known/ai-attribution.txt is requested
 *   example.com                    same, https:// is assumed
 *   https://example.com/.well-known/ai-attribution.txt   exact file URL
 *   ./ai-attribution.txt           local file
 *
 * Behaviour follows the conventions of RFC 8615 (well-known URIs), RFC 9116
 * (security.txt) and RFC 9309 (robots.txt): the well-known location is
 * authoritative, the legacy /ai-attribution.txt is used only when the well-known
 * path is absent (404/410), at most 5 redirects are followed and never from
 * https to http, the body is capped, and it must be UTF-8 plain text.
 *
 * Failures are reported with a specific code (see FetchError) instead of one
 * generic message, so users and CI logs can tell a 404 from a TLS or DNS problem.
 */
'use strict';
const axios = require('axios');
const fs    = require('fs');
const path  = require('path');
const { version } = require('../package.json');

const MAX_BYTES     = 512 * 1024;   // RFC 9309 requires parsers to read at least 500 KiB
const MAX_REDIRECTS = 5;
const TIMEOUT_MS    = 10_000;
const WELL_KNOWN    = '/.well-known/ai-attribution.txt';
const LEGACY        = '/ai-attribution.txt';
const USER_AGENT    = `ai-attribution-lint/${version} (+https://github.com/aiacta-org/aiacta)`;

class FetchError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FetchError';
    this.code = code;
  }
}

const TLS_CODES = new Set([
  'CERT_HAS_EXPIRED', 'DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN',
  'UNABLE_TO_VERIFY_LEAF_SIGNATURE', 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY',
  'ERR_TLS_CERT_ALTNAME_INVALID', 'CERT_NOT_YET_VALID', 'EPROTO',
]);

function toFetchError(e, url) {
  const code = e.code || e.cause?.code;
  if (/maxContentLength|maxBodyLength/i.test(e.message || '')) {
    return new FetchError('TOO_LARGE', `${url} is larger than ${MAX_BYTES / 1024} KiB`);
  }
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') {
    return new FetchError('DNS', `DNS lookup failed for ${new URL(url).hostname}`);
  }
  if (['ECONNREFUSED', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code)) {
    return new FetchError('CONNECT', `Could not connect to ${new URL(url).host} (${code})`);
  }
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT' || /timeout/i.test(e.message || '')) {
    return new FetchError('TIMEOUT', `Timed out after ${TIMEOUT_MS / 1000}s fetching ${url}`);
  }
  if (TLS_CODES.has(code)) {
    return new FetchError('TLS', `TLS certificate problem for ${new URL(url).host} (${code})`);
  }
  return new FetchError('NETWORK', `Request to ${url} failed: ${e.message}`);
}

/** One HTTP GET with manual redirect handling (https never downgrades to http). */
async function get(urlStr) {
  let current = new URL(urlStr);
  const redirects = [];
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    let res;
    try {
      res = await axios.get(current.href, {
        responseType: 'arraybuffer',
        timeout: TIMEOUT_MS,
        maxRedirects: 0,
        maxContentLength: MAX_BYTES,
        maxBodyLength: MAX_BYTES,
        validateStatus: () => true,
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/plain, */*;q=0.1' },
      });
    } catch (e) {
      throw toFetchError(e, current.href);
    }

    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.location) {
      if (hop === MAX_REDIRECTS) {
        throw new FetchError('TOO_MANY_REDIRECTS', `More than ${MAX_REDIRECTS} redirects starting at ${urlStr}`);
      }
      let next;
      try { next = new URL(res.headers.location, current); }
      catch (_) { throw new FetchError('BAD_REDIRECT', `Invalid redirect location from ${current.href}`); }
      if (next.protocol !== 'http:' && next.protocol !== 'https:') {
        throw new FetchError('BAD_REDIRECT', `Redirect to unsupported scheme ${next.protocol}`);
      }
      if (current.protocol === 'https:' && next.protocol === 'http:') {
        throw new FetchError('INSECURE_REDIRECT',
          `${current.href} redirects to ${next.href}, which downgrades HTTPS to HTTP; refusing to follow`);
      }
      redirects.push({ status: res.status, from: current.href, to: next.href });
      current = next;
      continue;
    }
    return { status: res.status, headers: res.headers, body: Buffer.from(res.data), finalUrl: current.href, redirects };
  }
  /* istanbul ignore next */
  throw new FetchError('TOO_MANY_REDIRECTS', `Too many redirects for ${urlStr}`);
}

function decodeUtf8(buf, what) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf); // strips a leading BOM
  } catch (_) {
    throw new FetchError('NOT_UTF8', `${what} is not valid UTF-8`);
  }
}

function looksLikeHtml(contentType, text) {
  if (/text\/html|application\/xhtml/i.test(contentType || '')) return true;
  return /^\s*(<!doctype\s+html|<html[\s>])/i.test(text.slice(0, 512));
}

function looksLikeHost(t) {
  if (/\.(txt|md|text)$/i.test(t)) return false;            // a file name, not a host
  if (/^(localhost|\[[0-9a-f:]+\])(:\d+)?(\/\S*)?$/i.test(t)) return true;
  return /^[^\s/\\.][^\s/\\]*\.[^\s/\\]+(:\d+)?(\/\S*)?$/u.test(t);
}

function classifyTarget(target) {
  const t = String(target).trim();
  if (/^https?:\/\//i.test(t)) {
    try { return { kind: 'url', url: new URL(t) }; }
    catch (_) { throw new FetchError('INVALID_TARGET', `"${t}" is not a valid URL`); }
  }
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t)) {
    throw new FetchError('INVALID_TARGET', `Unsupported scheme in "${t}"; use https:// (or http://)`);
  }
  if (fs.existsSync(t)) return { kind: 'file', path: path.resolve(t) };
  if (looksLikeHost(t)) {
    try { return { kind: 'url', url: new URL(`https://${t}`) }; }
    catch (_) { throw new FetchError('INVALID_TARGET', `"${t}" is not a valid domain or URL`); }
  }
  return { kind: 'file', path: path.resolve(t) };
}

function readLocalFile(p) {
  let buf;
  try {
    buf = fs.readFileSync(p);
  } catch (e) {
    if (e.code === 'ENOENT') throw new FetchError('FILE_NOT_FOUND', `File not found: ${p}`);
    throw new FetchError('FILE_READ', `Could not read ${p}: ${e.message}`);
  }
  if (buf.length > MAX_BYTES) {
    throw new FetchError('TOO_LARGE', `${p} is larger than ${MAX_BYTES / 1024} KiB`);
  }
  return { raw: decodeUtf8(buf, p), resolvedUrl: null, notes: [] };
}

/** Judge one HTTP response for a candidate location. */
function judge(res) {
  const ct = String(res.headers['content-type'] || '');
  if (res.status === 404 || res.status === 410) return { kind: 'missing', reason: `HTTP ${res.status}` };
  if (res.status >= 200 && res.status < 300) {
    if (res.body.length === 0) throw new FetchError('EMPTY', `${res.finalUrl} returned an empty file`);
    const text = decodeUtf8(res.body, res.finalUrl);
    if (looksLikeHtml(ct, text)) {
      return { kind: 'missing', reason: 'served a web page (HTTP 200 HTML), not ai-attribution.txt' };
    }
    return { kind: 'ok', text, contentType: ct };
  }
  if (res.status === 401 || res.status === 403) {
    throw new FetchError('HTTP_4XX',
      `${res.finalUrl} returned HTTP ${res.status}; the server may be blocking automated clients (User-Agent: ${USER_AGENT})`);
  }
  if (res.status >= 500) throw new FetchError('HTTP_5XX', `${res.finalUrl} returned HTTP ${res.status}; try again later`);
  throw new FetchError('HTTP_ERROR', `${res.finalUrl} returned HTTP ${res.status}`);
}

function buildNotes(res, verdict, { legacy, requested }) {
  const notes = [];
  const finalUrl = new URL(res.finalUrl);

  if (legacy) {
    notes.push({ id: 'location.legacy', level: 'warn', field: 'Location', value: finalUrl.pathname,
      detail: 'legacy location; serve the file at /.well-known/ai-attribution.txt (RFC 8615)' });
  }
  if (finalUrl.protocol === 'http:') {
    notes.push({ id: 'location.http', level: 'warn', field: 'Location', value: `http://${finalUrl.host}`,
      detail: 'served over plain HTTP; use HTTPS' });
  }
  if (res.redirects.length > 0) {
    const sameHost = new URL(requested).host === finalUrl.host;
    notes.push({ id: 'location.redirect', level: 'info', field: 'Location', value: res.finalUrl,
      detail: `redirected ${res.redirects.length} time(s)${sameHost ? '' : ` to another host (${finalUrl.host})`}` });
  }
  const ct = verdict.contentType;
  const mt = ct.split(';')[0].trim().toLowerCase();
  const charset = /charset=([^;\s]+)/i.exec(ct)?.[1]?.replace(/"/g, '').toLowerCase();
  if (mt && mt !== 'text/plain') {
    notes.push({ id: 'content-type.media', level: 'warn', field: 'Content-Type', value: ct,
      detail: 'expected text/plain; charset=utf-8' });
  } else if (charset && charset !== 'utf-8') {
    notes.push({ id: 'content-type.charset', level: 'warn', field: 'Content-Type', value: ct,
      detail: 'expected charset=utf-8' });
  }
  const cc = String(res.headers['cache-control'] || '');
  const maxAge = /max-age=(\d+)/i.exec(cc)?.[1];
  if (maxAge !== undefined && Number(maxAge) < 3600) {
    notes.push({ id: 'cache.short', level: 'info', field: 'Cache-Control', value: cc,
      detail: 'crawlers honour a 1 hour minimum (§5.2); a shorter max-age has no extra effect' });
  }
  return notes;
}

/**
 * @param {string} target  domain, URL or file path
 * @returns {Promise<{raw: string, resolvedUrl: string|null, notes: Array}>}
 */
async function fetchContent(target) {
  const t = classifyTarget(target);
  if (t.kind === 'file') return readLocalFile(t.path);

  const explicitFile = /\/ai-attribution\.txt$/i.test(t.url.pathname);
  const candidates = explicitFile
    ? [t.url.href]
    : [`${t.url.origin}${WELL_KNOWN}`, `${t.url.origin}${LEGACY}`];

  const misses = [];
  for (let i = 0; i < candidates.length; i++) {
    const res = await get(candidates[i]);      // network errors propagate: no fallback
    const verdict = judge(res);
    if (verdict.kind === 'ok') {
      const legacy = explicitFile ? t.url.pathname === LEGACY : i === 1;
      return {
        raw: verdict.text,
        resolvedUrl: res.finalUrl,
        notes: buildNotes(res, verdict, { legacy, requested: candidates[i] }),
      };
    }
    misses.push(`  ${candidates[i]}  (${verdict.reason})`);
  }

  throw new FetchError('NOT_FOUND',
    `Could not find ai-attribution.txt for ${t.url.host}\nTried:\n${misses.join('\n')}\n\n` +
    'Serve the file at /.well-known/ai-attribution.txt with Content-Type: text/plain; charset=utf-8');
}

module.exports = { fetchContent, classifyTarget, FetchError, USER_AGENT, MAX_BYTES };
