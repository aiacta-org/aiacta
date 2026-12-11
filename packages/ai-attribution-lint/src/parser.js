/**
 * Parses the key: value line format of ai-attribution.txt (§5.3).
 *
 * Rules:
 *  - Lines starting with # are comments; blank lines are skipped.
 *  - Field names are case-insensitive (normalised to the spec's capitalisation).
 *  - Multi-value fields (Contact, Allow-Purpose, Disallow-Purpose) accumulate
 *    into arrays; all other fields take the last occurrence.
 *  - Unknown fields are kept in the result and otherwise ignored, so consumers stay
 *    forward compatible (§5.6). The *linter* still reports them (see rules/syntax.js).
 *
 * The returned object is a plain field map. Parse diagnostics (line numbers, unknown
 * fields, duplicates, malformed and empty lines) are attached as a NON-enumerable
 * `__meta` property, so existing code that treats the result as a map is unaffected.
 */
'use strict';

// Fields that may appear multiple times and accumulate as arrays (§5.3)
const MULTI_VALUE_FIELDS = new Set([
  'Contact',
  'Allow-Purpose',
  'Disallow-Purpose',
]);

// Canonical field names — normalises alternate casings to the spec names
const CANONICAL = {
  'schema-version':       'Schema-Version',
  'contact':              'Contact',
  'preferred-attribution':'Preferred-Attribution',
  'canonical-author':     'Canonical-Author',
  'allow-purpose':        'Allow-Purpose',
  'disallow-purpose':     'Disallow-Purpose',
  'require-citation':     'Require-Citation',
  'require-source-link':  'Require-Source-Link',
  'citation-format':      'Citation-Format',
  'allow-utm-append':     'Allow-UTM-Append',
  'preferred-utm-source': 'Preferred-UTM-Source',
  'citation-webhook':     'Citation-Webhook',
  'recrawl-after':        'Recrawl-After',
  'licensing-contact':    'Licensing-Contact',
  'licensing-url':        'Licensing-URL',
  'reward-tier':          'Reward-Tier',
  'content-license':      'Content-License',
};

/**
 * Parse raw ai-attribution.txt content into a structured object.
 *
 * @param {string} raw  Raw file content
 * @returns {object}    Parsed key/value map (with non-enumerable `__meta`)
 */
function parse(raw) {
  const result = {};
  const meta = { lines: {}, unknown: [], duplicates: [], malformed: [], empty: [] };

  raw.split('\n').forEach((line, idx) => {
    const lineNo  = idx + 1;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) return;

    const colon = trimmed.indexOf(':');
    if (colon <= 0) { meta.malformed.push({ line: lineNo, text: trimmed }); return; }

    const rawKey = trimmed.slice(0, colon).trim();
    const value  = trimmed.slice(colon + 1).trim();
    const known  = CANONICAL[rawKey.toLowerCase()];
    const key    = known || rawKey;

    if (!value) { meta.empty.push({ line: lineNo, key }); return; }
    if (!known) meta.unknown.push({ key: rawKey, line: lineNo });

    (meta.lines[key] = meta.lines[key] || []).push(lineNo);

    if (MULTI_VALUE_FIELDS.has(key)) {
      result[key] = result[key] ? [...result[key], value] : [value];
    } else {
      result[key] = value;
    }
  });

  for (const [key, lines] of Object.entries(meta.lines)) {
    if (CANONICAL[key.toLowerCase()] && !MULTI_VALUE_FIELDS.has(key) && lines.length > 1) {
      meta.duplicates.push({ key, lines });
    }
  }

  Object.defineProperty(result, '__meta', { value: meta, enumerable: false });
  return result;
}

module.exports = { parse, MULTI_VALUE_FIELDS, CANONICAL };
