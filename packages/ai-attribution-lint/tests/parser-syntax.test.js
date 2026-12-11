'use strict';
const { parse } = require('../src/parser');
const ruleSyntax = require('../src/rules/syntax');
const ruleFormats = require('../src/rules/field-formats');

describe('parser metadata', () => {
  test('__meta is not enumerable and does not change the field map', () => {
    const p = parse('Schema-Version: 1.0\nContact: a@example.com');
    expect(Object.keys(p)).toEqual(['Schema-Version', 'Contact']);
    expect(p).toEqual({ 'Schema-Version': '1.0', Contact: ['a@example.com'] });
    expect(p.__meta).toBeDefined();
  });
  test('records line numbers', () => {
    const p = parse('# c\n\nSchema-Version: 1.0\nContact: a@example.com\nContact: b@example.com');
    expect(p.__meta.lines['Schema-Version']).toEqual([3]);
    expect(p.__meta.lines.Contact).toEqual([4, 5]);
  });
  test('handles CRLF and a BOM-free first line', () => {
    const p = parse('Schema-Version: 1.0\r\nContact: a@example.com\r\n');
    expect(p['Schema-Version']).toBe('1.0');
    expect(p.Contact).toEqual(['a@example.com']);
  });
  test('values may contain colons', () => {
    expect(parse('Citation-Webhook: https://example.com:8443/h')['Citation-Webhook']).toBe('https://example.com:8443/h');
  });
  test('multi-value fields are not duplicates', () => {
    expect(parse('Contact: a@example.com\nContact: b@example.com').__meta.duplicates).toEqual([]);
  });
});

describe('syntax rule', () => {
  test('duplicate scalar field warns and says the last value wins', () => {
    const r = ruleSyntax(parse('Reward-Tier: standard\nReward-Tier: none'));
    expect(r.warnings[0]).toMatch(/appears 2 times \(lines 1, 2\); only the last value is used/);
    expect(parse('Reward-Tier: standard\nReward-Tier: none')['Reward-Tier']).toBe('none');
  });
  test('malformed line warns with the line number', () => {
    const r = ruleSyntax(parse('Schema-Version: 1.0\nthis is not a field'));
    expect(r.findings[0]).toMatchObject({ field: 'Line 2', status: 'warn' });
  });
  test('empty value warns', () => {
    const r = ruleSyntax(parse('Contact:'));
    expect(r.findings[0]).toMatchObject({ field: 'Contact', value: '(empty)', status: 'warn' });
  });
  test('a typo is caught with a suggestion', () => {
    const r = ruleSyntax(parse('Allow-Purposes: rag'));
    expect(r.findings[0]).toMatchObject({ status: 'warn' });
    expect(r.findings[0].detail).toMatch(/did you mean "Allow-Purpose"\?/);
  });
  test('an unrelated unknown field is only informational', () => {
    const r = ruleSyntax(parse('X-Future-Field: yes'));
    expect(r.warnings).toHaveLength(0);
    expect(r.findings[0].status).toBe('info');
  });
  test('field names are case-insensitive and not reported as unknown', () => {
    const r = ruleSyntax(parse('allow-purpose: rag\nCONTACT: a@example.com'));
    expect(r.findings).toHaveLength(0);
  });
  test('a clean file has no findings', () => {
    expect(ruleSyntax(parse('Schema-Version: 1.0')).findings).toHaveLength(0);
  });
});

describe('field-formats rule', () => {
  const run = text => ruleFormats(parse(text));

  test('valid optional fields are ok', () => {
    const r = run([
      'Require-Citation: true', 'Require-Source-Link: false', 'Citation-Format: title-and-url',
      'Allow-UTM-Append: true', 'Preferred-UTM-Source: example-media', 'Recrawl-After: 24h',
      'Licensing-URL: https://example.com/licensing', 'Licensing-Contact: licensing@example.com',
    ].join('\n'));
    expect(r.errors).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
    expect(r.findings.every(f => f.status === 'ok')).toBe(true);
  });
  test.each(['yes', '1', 'maybe'])('boolean "%s" is an error', v => {
    expect(run(`Require-Citation: ${v}`).errors).toHaveLength(1);
  });
  test('boolean in another case warns', () => {
    const r = run('Allow-UTM-Append: True');
    expect(r.errors).toHaveLength(0);
    expect(r.findings[0].detail).toBe('non-canonical case; use "true"');
  });
  test('invalid Citation-Format is an error', () => {
    expect(run('Citation-Format: whatever').errors).toHaveLength(1);
  });
  test('author-title-url without Canonical-Author warns', () => {
    expect(run('Citation-Format: author-title-url').warnings).toHaveLength(1);
    expect(run('Citation-Format: author-title-url\nCanonical-Author: Jane').warnings).toHaveLength(0);
  });
  test.each(['24', 'daily', '1m', '-5h'])('Recrawl-After "%s" is an error', v => {
    expect(run(`Recrawl-After: ${v}`).errors).toHaveLength(1);
  });
  test('Recrawl-After 0h and 24H warn', () => {
    expect(run('Recrawl-After: 0h').warnings).toHaveLength(1);
    expect(run('Recrawl-After: 24H').warnings).toHaveLength(1);
  });
  test('Licensing-URL: invalid is an error, http warns', () => {
    expect(run('Licensing-URL: not a url').errors).toHaveLength(1);
    expect(run('Licensing-URL: ftp://example.com').errors).toHaveLength(1);
    expect(run('Licensing-URL: http://example.com/x').warnings).toHaveLength(1);
  });
  test('Preferred-UTM-Source must be URL-safe and is informational without Allow-UTM-Append', () => {
    expect(run('Preferred-UTM-Source: a b&c').warnings).toHaveLength(1);
    const r = run('Preferred-UTM-Source: media');
    expect(r.findings[0].status).toBe('info');
  });
});
