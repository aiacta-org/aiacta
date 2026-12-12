/**
 * Content hash helper for AIACTA citation events (§3.4B, D-012).
 *
 * Normalization rule (D-012):
 *   1. Unicode NFC normalization
 *   2. Collapse ASCII whitespace ([ \t\n\r\f\v]+) to a single space
 *   3. Trim leading and trailing ASCII whitespace
 *   4. Compute SHA-256 hex digest of UTF-8 body text prefixed with "sha256:"
 */
'use strict';
const crypto = require('crypto');

const CONTENT_HASH_PATTERN = /^sha256:[a-f0-9]{64}$/;

/**
 * Normalize body text per D-012 (NFC, collapse ASCII whitespace, trim).
 * @param {string} bodyText
 * @returns {string}
 */
function normalizeBodyText(bodyText) {
  if (typeof bodyText !== 'string') {
    throw new TypeError('bodyText must be a string');
  }
  return bodyText
    .normalize('NFC')
    .replace(/[ \t\n\r\f\v]+/g, ' ')
    .replace(/^[ \t\n\r\f\v]+|[ \t\n\r\f\v]+$/g, '');
}

/**
 * Compute the §3.4B content_hash ("sha256:<64-hex>") for normalized body text.
 * @param {string} bodyText
 * @returns {string}
 */
function contentHash(bodyText) {
  const normalized = normalizeBodyText(bodyText);
  const digest = crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
  return `sha256:${digest}`;
}

/**
 * Validate whether a string conforms to ^sha256:[a-f0-9]{64}$.
 * @param {unknown} value
 * @returns {boolean}
 */
function isValidContentHash(value) {
  return typeof value === 'string' && CONTENT_HASH_PATTERN.test(value);
}

module.exports = {
  contentHash,
  normalizeBodyText,
  isValidContentHash,
  CONTENT_HASH_PATTERN,
};
