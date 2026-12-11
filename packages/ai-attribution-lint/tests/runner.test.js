'use strict';
const { runRules, FIELD_ORDER } = require('../src/runner');
const { parse } = require('../src/parser');
const SAMPLE = require('./fixtures-sample');

describe('runRules', () => {
  test('findings follow the whitepaper field order, with stable ids', async () => {
    const r = await runRules(parse(SAMPLE), './ai-attribution.txt', {});
    expect(r.findings.map(f => f.field)).toEqual([
      'Schema-Version', 'Contact', 'Allow-Purpose', 'Disallow-Purpose',
      'Content-License', 'Reward-Tier', 'Citation-Webhook',
    ]);
    expect(r.findings.every(f => /^[a-z-]+\.(ok|warn|error|info)$/.test(f.id))).toBe(true);
    expect(r.findings[0].id).toBe('schema-version.ok');
  });

  test('no message is repeated: strings that have a finding are not in `messages`', async () => {
    const r = await runRules(parse('Contact: not-valid'), './f.txt', {});
    expect(r.warnings.length).toBeGreaterThan(0);          // counted
    expect(r.messages).toEqual([]);                         // but not printed twice
  });

  test('fetch notes appear first and count in the totals', async () => {
    const notes = [{ id: 'location.http', level: 'warn', field: 'Location', value: 'http://x', detail: 'served over plain HTTP; use HTTPS' }];
    const r = await runRules(parse(SAMPLE), 'http://x/.well-known/ai-attribution.txt', {}, notes);
    expect(r.findings[0].field).toBe('Location');
    expect(r.warnings).toContain('Location: served over plain HTTP; use HTTPS');
  });

  test('every field named in FIELD_ORDER is unique', () => {
    expect(new Set(FIELD_ORDER).size).toBe(FIELD_ORDER.length);
  });
});
