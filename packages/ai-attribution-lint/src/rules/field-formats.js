/**
 * Rule: format of the optional fields in §5.4 that have a fixed vocabulary or pattern.
 * The patterns come from shared/schemas/ai-attribution-txt.schema.json.
 *
 * Enum-like values are case-insensitive but the canonical form is lowercase: another
 * case is accepted with a WARN so publishers converge on one spelling.
 */
'use strict';
const { classifyContact } = require('./_util');

const BOOLEANS = ['Require-Citation', 'Require-Source-Link', 'Allow-UTM-Append'];
const CITATION_FORMATS = ['title-only', 'url-only', 'title-and-url', 'author-title-url'];
const RECRAWL_RE = /^[0-9]+(h|d|w)$/;
const UTM_SOURCE_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

module.exports = function ruleFieldFormats(parsed) {
  const errors = [], warnings = [], info = [], findings = [];
  const ok   = (field, value, detail) => findings.push({ field, value, status: 'ok', detail });
  const warn = (field, value, detail) => { warnings.push(`${field} "${value}" — ${detail}`); findings.push({ field, value, status: 'warn', detail }); };
  const err  = (field, value, detail) => { errors.push(`${field} "${value}" — ${detail}`); findings.push({ field, value, status: 'error', detail }); };

  // Enumerations (true|false and Citation-Format)
  const enumCheck = (field, allowed) => {
    const v = parsed[field];
    if (v === undefined) return;
    const norm = v.toLowerCase();
    if (!allowed.includes(norm)) return err(field, v, `invalid — allowed: ${allowed.join(', ')}`);
    if (v !== norm) return warn(field, v, `non-canonical case; use "${norm}"`);
    ok(field, v);
  };
  for (const f of BOOLEANS) enumCheck(f, ['true', 'false']);
  enumCheck('Citation-Format', CITATION_FORMATS);

  if (parsed['Citation-Format'] && parsed['Citation-Format'].toLowerCase() === 'author-title-url' && !parsed['Canonical-Author']) {
    warn('Citation-Format', parsed['Citation-Format'], 'author-title-url needs Canonical-Author to be set');
  }

  // Recrawl-After: <number>(h|d|w)
  const ra = parsed['Recrawl-After'];
  if (ra !== undefined) {
    if (!RECRAWL_RE.test(ra.toLowerCase())) {
      err('Recrawl-After', ra, 'expected a number followed by h, d or w (e.g. 24h, 7d)');
    } else if (!RECRAWL_RE.test(ra)) {
      warn('Recrawl-After', ra, `non-canonical case; use "${ra.toLowerCase()}"`);
    } else if (parseInt(ra, 10) === 0) {
      warn('Recrawl-After', ra, 'an interval of 0 has no effect');
    } else {
      ok('Recrawl-After', ra);
    }
  }

  // Licensing-URL: absolute URL, https preferred
  const lu = parsed['Licensing-URL'];
  if (lu !== undefined) {
    let u = null;
    try { u = new URL(lu); } catch (_) { /* handled below */ }
    if (!u || !/^https?:$/.test(u.protocol)) err('Licensing-URL', lu, 'not a valid http(s) URL');
    else if (u.protocol === 'http:')        warn('Licensing-URL', lu, 'use https://');
    else                                    ok('Licensing-URL', lu, 'valid URL');
  }

  // Licensing-Contact: same shapes as Contact
  const lc = parsed['Licensing-Contact'];
  if (lc !== undefined) {
    const c = classifyContact(lc);
    if (c.valid) ok('Licensing-Contact', lc, c.detail);
    else         warn('Licensing-Contact', lc, c.detail);
  }

  // Preferred-UTM-Source: becomes a utm_source value, so it must be URL-safe
  const us = parsed['Preferred-UTM-Source'];
  if (us !== undefined) {
    if (!UTM_SOURCE_RE.test(us)) warn('Preferred-UTM-Source', us, 'use letters, digits, ".", "_" or "-" only (it is placed in a URL)');
    else if ((parsed['Allow-UTM-Append'] || '').toLowerCase() !== 'true') {
      info.push('Preferred-UTM-Source is ignored unless Allow-UTM-Append is true');
      findings.push({ field: 'Preferred-UTM-Source', value: us, status: 'info', detail: 'ignored unless Allow-UTM-Append is true' });
    } else ok('Preferred-UTM-Source', us);
  }

  return { errors, warnings, info, findings };
};
