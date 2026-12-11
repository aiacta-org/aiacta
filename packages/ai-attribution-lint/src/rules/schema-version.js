/**
 * Rule: Schema-Version (§5.4, §5.6).
 *
 * The version has the form MAJOR.MINOR (note: not SemVer, which has three parts).
 *   missing            WARN   the spec's default is 1.0, so parsers assume it
 *   not MAJOR.MINOR    ERROR
 *   unsupported MAJOR  ERROR  a parser cannot know the field semantics of another major version
 *   newer MINOR        WARN   additive changes only: unknown fields are ignored (§5.6)
 */
'use strict';
const SUPPORTED = { 1: 0 };   // major -> highest minor this linter knows

module.exports = function ruleSchemaVersion(parsed) {
  const errors   = [];
  const warnings = [];
  const findings = [];

  const ver = parsed['Schema-Version'];
  const add = (status, detail) => {
    const list = status === 'error' ? errors : warnings;
    if (status !== 'ok') list.push(`Schema-Version "${ver}" — ${detail}`);
    findings.push({ field: 'Schema-Version', value: ver, status, ...(detail ? { detail } : {}) });
  };

  if (!ver) {
    warnings.push('Schema-Version field missing; assuming 1.0');
    findings.push({ field: 'Schema-Version', value: '(missing)', status: 'warn', detail: 'field missing; assuming 1.0' });
    return { errors, warnings, findings };
  }

  const m = /^(\d+)\.(\d+)$/.exec(ver);
  if (!m) {
    add('error', 'not a valid MAJOR.MINOR version (e.g. 1.0)');
  } else {
    const major = Number(m[1]), minor = Number(m[2]);
    if (!(major in SUPPORTED)) {
      add('error', `unsupported major version; this linter supports ${Object.keys(SUPPORTED).join(', ')}.x`);
    } else if (minor > SUPPORTED[major]) {
      add('warn', 'newer minor version than this linter knows; newer fields may not be checked');
    } else {
      add('ok');
    }
  }
  return { errors, warnings, findings };
};
