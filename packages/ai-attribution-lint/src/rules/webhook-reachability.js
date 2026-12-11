/**
 * Rule: Citation-Webhook must be a valid HTTPS URL, on the publisher's domain (§3.4, §6.3).
 *
 * Reachability is NOT checked by default. A linter must be deterministic and must not
 * send requests to URLs found inside the file it validates (SSRF / privacy risk when CI
 * lints untrusted files, flaky output). Use --check-webhook to opt in. The probe:
 *   - refuses loopback/private/link-local/reserved addresses unless
 *     --allow-private-network is given (checked at connect time, so redirects and
 *     DNS rebinding are covered; redirects are not followed),
 *   - treats any answer other than 404/410/5xx as "server is up": webhook endpoints
 *     often accept only POST, so 405/401/403 on HEAD are normal.
 */
'use strict';
const axios   = require('axios');
const { URL } = require('url');
const { guardedLookup, assertPublicLiteral } = require('../net-guard');
const { USER_AGENT } = require('../fetcher');

const FIELD = 'Citation-Webhook';

/** Pure: map an HTTP status of the HEAD probe to a result. */
function classifyProbeStatus(status) {
  if (status === 404 || status === 410) return { ok: false, detail: `endpoint not reachable: HTTP ${status}` };
  if (status >= 500)                    return { ok: false, detail: `endpoint not reachable: HTTP ${status}` };
  return { ok: true, detail: `endpoint responded (HTTP ${status})` };
}

function describeNetworkError(e) {
  const code = e.code || e.cause?.code;
  if (code === 'EBLOCKED')                         return 'blocked: resolves to a private or reserved address (use --allow-private-network to allow)';
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'DNS resolution failed';
  if (code === 'ECONNREFUSED')                     return 'connection refused';
  if (code === 'ECONNABORTED' || code === 'ETIMEDOUT') return 'timed out after 5s';
  return e.message;
}

async function probe(endpoint, opts) {
  const url = new URL(endpoint);
  if (!opts.allowPrivateNetwork) assertPublicLiteral(url.hostname);
  const res = await axios.head(endpoint, {
    timeout: 5_000,
    maxRedirects: 0,
    validateStatus: () => true,
    headers: { 'User-Agent': USER_AGENT },
    ...(opts.allowPrivateNetwork ? {} : { lookup: guardedLookup }),
  });
  return res.status;
}

module.exports = async function ruleWebhookReachability(parsed, target, opts = {}) {
  const errors   = [];
  const warnings = [];
  const findings = [];

  const endpoint = parsed['Citation-Webhook'];
  if (!endpoint) return { errors, warnings, findings };

  let webhookUrl;
  try {
    webhookUrl = new URL(endpoint);
  } catch (_) {
    errors.push(`Citation-Webhook "${endpoint}" is not a valid URL`);
    findings.push({ field: FIELD, value: endpoint, status: 'error', detail: 'not a valid URL' });
    return { errors, warnings, findings };
  }

  if (webhookUrl.protocol !== 'https:') {
    errors.push(`Citation-Webhook must use HTTPS (got ${webhookUrl.protocol})`);
    findings.push({ field: FIELD, value: endpoint, status: 'error', detail: 'must use HTTPS' });
    return { errors, warnings, findings };
  }

  // Cross-domain check (§6.3): the webhook should be on the publisher's own domain
  if (target && /^https?:\/\//i.test(target)) {
    try {
      const targetHost  = new URL(target).hostname;
      const webhookHost = webhookUrl.hostname;
      if (webhookHost !== targetHost && !webhookHost.endsWith(`.${targetHost}`)) {
        warnings.push(
          `Citation-Webhook host "${webhookHost}" differs from publisher domain "${targetHost}" — ` +
          'DNS verification will be required by the AAC (§6.3)'
        );
        findings.push({
          field: FIELD, value: endpoint, status: 'warn',
          detail: `cross-domain webhook (${webhookHost} ≠ ${targetHost}) — DNS verification required`,
        });
        return { errors, warnings, findings };
      }
    } catch (_) { /* target is not a URL */ }
  }

  if (!opts.checkWebhook) {
    findings.push({
      field: FIELD, value: endpoint, status: 'ok',
      detail: 'valid HTTPS URL; reachability not checked (use --check-webhook)',
    });
    return { errors, warnings, findings };
  }

  try {
    const status = await probe(endpoint, opts);
    const verdict = classifyProbeStatus(status);
    if (verdict.ok) {
      findings.push({ field: FIELD, value: endpoint, status: 'ok', detail: verdict.detail });
    } else {
      warnings.push(`Citation-Webhook ${verdict.detail}: ${endpoint}`);
      findings.push({ field: FIELD, value: endpoint, status: 'warn', detail: verdict.detail });
    }
  } catch (e) {
    const reason = describeNetworkError(e);
    warnings.push(`Citation-Webhook endpoint not reachable: ${endpoint} (${reason})`);
    findings.push({ field: FIELD, value: endpoint, status: 'warn', detail: `endpoint not reachable: ${reason}` });
  }

  return { errors, warnings, findings };
};

module.exports.classifyProbeStatus = classifyProbeStatus;
