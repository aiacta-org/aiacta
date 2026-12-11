/**
 * Rule: file syntax (§5.3, §5.6).
 *
 * Consumers (crawlers) must silently ignore what they do not understand, for forward
 * compatibility. A *validator* has the opposite job: a typo such as "Allow-Purposes:"
 * silently disables a publisher's preference. So this rule reports:
 *   - lines that are not "Field: value"                  (WARN)
 *   - fields with an empty value                         (WARN)
 *   - single-value fields that appear more than once     (WARN, the last value wins)
 *   - unknown fields close to a known one                (WARN, "did you mean ...?")
 *   - other unknown fields                               (INFO, ignored: may be newer than this linter)
 */
'use strict';
const { CANONICAL } = require('../parser');
const { closest }   = require('./_util');

const KNOWN = Object.values(CANONICAL);

module.exports = function ruleSyntax(parsed) {
  const warnings = [];
  const info     = [];
  const findings = [];
  const meta = parsed.__meta;
  if (!meta) return { errors: [], warnings, info, findings };

  for (const m of meta.malformed) {
    const detail = 'not in "Field: value" form; ignored';
    warnings.push(`Line ${m.line}: "${m.text}" — ${detail}`);
    findings.push({ field: `Line ${m.line}`, value: m.text, status: 'warn', detail });
  }

  for (const e of meta.empty) {
    const detail = `line ${e.line}: empty value; the field is ignored`;
    warnings.push(`${e.key} — ${detail}`);
    findings.push({ field: e.key, value: '(empty)', status: 'warn', detail });
  }

  for (const d of meta.duplicates) {
    const detail = `appears ${d.lines.length} times (lines ${d.lines.join(', ')}); only the last value is used`;
    warnings.push(`${d.key} ${detail}`);
    findings.push({ field: d.key, value: String(parsed[d.key]), status: 'warn', detail });
  }

  for (const u of meta.unknown) {
    const guess = u.key.length >= 4 ? closest(u.key, KNOWN, 2) : null;
    if (guess) {
      const detail = `line ${u.line}: unknown field; did you mean "${guess}"?`;
      warnings.push(`${u.key} — ${detail}`);
      findings.push({ field: u.key, value: String(parsed[u.key]), status: 'warn', detail });
    } else {
      const detail = `line ${u.line}: unknown field; ignored (newer spec versions may define it, §5.6)`;
      info.push(`${u.key} — ${detail}`);
      findings.push({ field: u.key, value: String(parsed[u.key]), status: 'info', detail });
    }
  }

  return { errors: [], warnings, info, findings };
};
