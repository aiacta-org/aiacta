/**
 * Rule: Content-License must be a valid SPDX license identifier or expression (§5.4, §10.3).
 *
 * Accepted:
 *   CC-BY-SA-4.0                      a single identifier
 *   CC-BY-4.0 OR MIT                  an SPDX expression (AND / OR / WITH, parentheses, "+")
 *   LicenseRef-MyTerms                a custom licence reference
 *   All-Rights-Reserved               NOT an SPDX identifier; an AIACTA extension (the
 *                                     spec's default). Prefer LicenseRef-... for custom terms.
 *
 * Full identifiers are required (CC-BY-SA-4.0, not CC-BY-SA) because the distribution engine
 * looks licences up by exact key; short forms would silently get the default multiplier.
 * Deprecated identifiers (e.g. GPL-2.0) are valid but produce a WARN.
 * Exception ids after WITH are checked for syntax only (see src/spdx-expression.js).
 */
'use strict';
const { parseSpdx } = require('../spdx-expression');
const spdxIds   = require('spdx-license-ids');
const deprecated = new Set(require('spdx-license-ids/deprecated'));

function licensesIn(node, out = []) {
  if (!node) return out;
  if (node.license) out.push(node.license);
  licensesIn(node.left, out);
  licensesIn(node.right, out);
  return out;
}

module.exports = function ruleSpdxLicense(parsed) {
  const errors   = [];
  const warnings = [];
  const findings = [];

  const lic = parsed['Content-License'];
  if (!lic) {
    warnings.push('Content-License not specified; AAC distribution calculations will use the default multiplier');
    findings.push({ field: 'Content-License', value: '(missing)', status: 'warn', detail: 'recommended — affects AAC distribution multiplier' });
    return { errors, warnings, findings };
  }

  if (lic === 'All-Rights-Reserved') {
    findings.push({ field: 'Content-License', value: lic, status: 'ok',
      detail: 'all rights reserved — AIACTA value, not an SPDX identifier; highest distribution multiplier' });
    return { errors, warnings, findings };
  }

  let tree;
  try {
    tree = parseSpdx(lic);
  } catch (_) {
    const ci = spdxIds.find(id => id.toLowerCase() === lic.toLowerCase());
    const hint = ci ? ` Did you mean "${ci}"? (identifiers are case-sensitive in the official list)` : '';
    errors.push(`Content-License "${lic}" is not a valid SPDX identifier or expression. Use full identifiers like CC-BY-SA-4.0 (not CC-BY-SA). See https://spdx.org/licenses/${hint}`);
    findings.push({
      field:  'Content-License',
      value:  lic,
      status: 'error',
      detail: `not a valid SPDX identifier — use full form e.g. CC-BY-SA-4.0${ci ? `; did you mean ${ci}?` : ''}`,
    });
    return { errors, warnings, findings };
  }

  const dep = licensesIn(tree).filter(id => deprecated.has(id));
  if (dep.length) {
    const detail = `deprecated SPDX identifier ${dep.join(', ')}; use the current -only/-or-later form`;
    warnings.push(`Content-License "${lic}" — ${detail}`);
    findings.push({ field: 'Content-License', value: lic, status: 'warn', detail });
    return { errors, warnings, findings };
  }

  const detail = tree.conjunction ? 'valid SPDX expression'
    : /^LicenseRef-/.test(tree.license || '') ? 'custom license reference'
    : 'valid SPDX identifier';
  findings.push({ field: 'Content-License', value: lic, status: 'ok', detail });
  return { errors, warnings, findings };
};
