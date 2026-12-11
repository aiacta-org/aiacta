/**
 * Header lookup with legacy fallback (see docs/headers.md).
 *
 * Canonical names are unprefixed (AIACTA-*). For one minor release the
 * deprecated X-AIACTA-* names are still accepted, with a one-time warning.
 * If both are present and their values differ, `conflict` is true and the
 * caller must reject the request.
 */
'use strict';

const warned = new Set();

/**
 * @param {Object} headers  Node/Express lowercase header map (req.headers)
 * @param {string} name     Canonical name without prefix, e.g. 'Webhook-Signature'
 * @returns {{ value: string|undefined, legacy: boolean, conflict: boolean }}
 */
function readHeader(headers, name) {
  const canonical = `aiacta-${name}`.toLowerCase();
  const legacyName = `x-${canonical}`;
  const current = headers[canonical];
  const old = headers[legacyName];
  if (current !== undefined && old !== undefined) {
    return { value: current, legacy: false, conflict: current !== old };
  }
  if (current !== undefined) return { value: current, legacy: false, conflict: false };
  if (old !== undefined) {
    if (!warned.has(legacyName)) {
      warned.add(legacyName);
      console.warn(`[aiacta] Deprecated header X-AIACTA-${name} received; use AIACTA-${name} (docs/headers.md).`);
    }
    return { value: old, legacy: true, conflict: false };
  }
  return { value: undefined, legacy: false, conflict: false };
}

module.exports = { readHeader };
