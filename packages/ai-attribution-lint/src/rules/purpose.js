/**
 * Rule: Allow-Purpose and Disallow-Purpose must use valid enum values (§5.4).
 *
 * Valid values: training | rag | index | quality-eval
 *
 * Values are case-insensitive but the canonical form is lowercase (see
 * publications/DECISIONS.md D-003); any other case is accepted with a WARN.
 * The same purpose in both fields is a contradiction and is an ERROR.
 */
'use strict';
const VALID       = new Set(['training', 'rag', 'index', 'quality-eval']);
const DESCRIPTION = {
  training:     'use for model training',
  rag:          'real-time retrieval-augmented generation',
  index:        'general search indexing',
  'quality-eval': 'benchmark / RLHF evaluation',
};

function validatePurposeField(values, fieldName, findings, errors, warnings) {
  for (const v of (values || [])) {
    const norm = v.toLowerCase();
    if (!VALID.has(norm)) {
      errors.push(`Invalid ${fieldName} value "${v}"; allowed: ${[...VALID].join(', ')}`);
      findings.push({
        field:  fieldName,
        value:  v,
        status: 'error',
        detail: `invalid — allowed: ${[...VALID].join(', ')}`,
      });
    } else if (v !== norm) {
      warnings.push(`${fieldName} "${v}" — non-canonical case; use "${norm}"`);
      findings.push({ field: fieldName, value: v, status: 'warn', detail: `non-canonical case; use "${norm}"` });
    } else {
      findings.push({ field: fieldName, value: v, status: 'ok', detail: DESCRIPTION[norm] || null });
    }
  }
}

module.exports = function rulePurpose(parsed) {
  const errors   = [];
  const warnings = [];
  const findings = [];
  validatePurposeField(parsed['Allow-Purpose'],    'Allow-Purpose',    findings, errors, warnings);
  validatePurposeField(parsed['Disallow-Purpose'], 'Disallow-Purpose', findings, errors, warnings);

  const allowed    = new Set((parsed['Allow-Purpose'] || []).map(v => v.toLowerCase()));
  for (const v of new Set((parsed['Disallow-Purpose'] || []).map(v => v.toLowerCase()))) {
    if (allowed.has(v) && VALID.has(v)) {
      errors.push(`"${v}" is listed in both Allow-Purpose and Disallow-Purpose`);
      findings.push({ field: 'Disallow-Purpose', value: v, status: 'error', detail: 'also listed in Allow-Purpose — contradictory' });
    }
  }
  return { errors, warnings, findings };
};
