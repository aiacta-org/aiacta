/**
 * Runs all validation rules and aggregates results.
 *
 * Each rule may return:
 *   errors[]   — blocking issues (exit 1)
 *   warnings[] — advisory issues (exit 0, or 1 with --strict)
 *   info[]     — informational notes
 *   findings[] — per-field structured results for the CLI display:
 *                { field, value, status: 'ok'|'warn'|'error'|'info', detail? }
 *
 * Output contract (stable for CI consumers):
 *   - `findings` is sorted in the whitepaper's field order and every finding has a
 *     stable `id` ("<rule>.<status>", e.g. "webhook-reachability.warn").
 *   - Rules push a human-readable string to errors/warnings/info *and* a finding for
 *     the same issue. `messages` holds only strings that have no finding (rules that
 *     return no findings at all), so a CLI can print findings + messages with no duplicates.
 *   - `errors`, `warnings` and `info` still contain every string, so counts stay exact.
 */
'use strict';
const rules = require('./rules');

// Whitepaper §5.7 sample order, then the remaining §5.4 fields, then derived checks.
const FIELD_ORDER = [
  'Location', 'Content-Type', 'Cache-Control',
  'Schema-Version', 'Contact', 'Allow-Purpose', 'Disallow-Purpose',
  'Content-License', 'Reward-Tier', 'Citation-Webhook',
  'Preferred-Attribution', 'Canonical-Author', 'Require-Citation', 'Require-Source-Link',
  'Citation-Format', 'Allow-UTM-Append', 'Preferred-UTM-Source', 'Recrawl-After',
  'Licensing-Contact', 'Licensing-URL', 'robots.txt',
];

const rank = f => {
  const i = FIELD_ORDER.indexOf(f.field);
  return i === -1 ? FIELD_ORDER.length : i;
};

const kebab = name => name.replace(/^rule/, '').replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

const LEVEL_KEY = { error: 'errors', warn: 'warnings', info: 'info' };

async function runRules(parsed, target, opts = {}, notes = []) {
  const errors   = [];
  const warnings = [];
  const info     = [];
  const findings = [];
  const messages = [];

  const collect = (idBase, r) => {
    errors.push(...(r.errors || []));
    warnings.push(...(r.warnings || []));
    info.push(...(r.info || []));
    const own = (r.findings || []).map(f => ({ id: `${idBase}.${f.status}`, ...f }));
    findings.push(...own);
    if (own.length === 0) {
      for (const [level, key] of Object.entries(LEVEL_KEY)) {
        for (const text of (r[key] || [])) messages.push({ level, text });
      }
    }
  };

  // Notes produced while fetching the file (location, content type, cache headers)
  collect('fetch', {
    errors:   notes.filter(n => n.level === 'error').map(n => `${n.field}: ${n.detail}`),
    warnings: notes.filter(n => n.level === 'warn').map(n => `${n.field}: ${n.detail}`),
    info:     notes.filter(n => n.level === 'info').map(n => `${n.field}: ${n.detail}`),
    findings: notes.map(n => ({ id: n.id, field: n.field, value: n.value, status: n.level, detail: n.detail })),
  });

  for (const rule of rules) {
    collect(kebab(rule.name), await rule(parsed, target, opts));
  }

  // Stable sort: whitepaper field order, then original order
  const sorted = findings
    .map((f, i) => ({ f, i }))
    .sort((a, b) => rank(a.f) - rank(b.f) || a.i - b.i)
    .map(x => x.f);

  return { errors, warnings, info, findings: sorted, messages };
}

module.exports = { runRules, FIELD_ORDER };
