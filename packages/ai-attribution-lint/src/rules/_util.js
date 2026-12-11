'use strict';

/** Levenshtein distance (small inputs only: field names). */
function distance(a, b) {
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/** Closest candidate within `max` edits (case-insensitive), or null. */
function closest(word, candidates, max = 2) {
  let best = null, bestD = Infinity;
  for (const c of candidates) {
    const d = distance(word.toLowerCase(), c.toLowerCase());
    if (d < bestD) { best = c; bestD = d; }
  }
  return bestD <= max ? best : null;
}

const EMAIL_RE  = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAILTO_RE = /^mailto:[^\s@]+@[^\s@]+\.[^\s@]+$/i;
const URL_RE    = /^https?:\/\/\S+$/i;

/** Classify a contact-like value; returns { valid, detail }. */
function classifyContact(value) {
  if (MAILTO_RE.test(value)) return { valid: true,  detail: 'valid mailto URI' };   // before EMAIL_RE, which also matches it
  if (EMAIL_RE.test(value))  return { valid: true,  detail: 'valid email' };
  if (URL_RE.test(value))    return { valid: true,  detail: 'valid URL' };
  return { valid: false, detail: 'unrecognised format — expected email, mailto: URI or https:// URL' };
}

module.exports = { distance, closest, classifyContact };
