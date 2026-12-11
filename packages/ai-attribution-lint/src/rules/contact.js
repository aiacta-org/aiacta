/**
 * Rule: At least one Contact field should be present (§5.4).
 * Contact values should be a valid email address or URL.
 */
'use strict';

const { classifyContact } = require('./_util');

module.exports = function ruleContact(parsed) {
  const errors   = [];
  const warnings = [];
  const findings = [];

  const contacts = parsed['Contact'];

  if (!contacts || contacts.length === 0) {
    warnings.push('No Contact field found; publishers should provide a licensing contact');
    findings.push({ field: 'Contact', value: '(missing)', status: 'warn', detail: 'publishers should provide a licensing contact' });
    return { errors, warnings, findings };
  }

  for (const value of contacts) {
    const { valid: isValid, detail } = classifyContact(value);
    findings.push({
      field:  'Contact',
      value,
      status: isValid ? 'ok' : 'warn',
      detail,
    });
    if (!isValid) {
      warnings.push(`Contact "${value}" — ${detail}`);
    }
  }

  return { errors, warnings, findings };
};
