'use strict';
const { execFile } = require('child_process');
const fs   = require('fs');
const os   = require('os');
const path = require('path');
const { serve } = require('./helpers/server');
const SAMPLE = require('./fixtures-sample');
const { version } = require('../package.json');

const CLI = path.join(__dirname, '..', 'src', 'cli.js');

function run(args) {
  return new Promise(resolve => {
    execFile(process.execPath, [CLI, ...args], { env: { ...process.env, NO_COLOR: '1' } }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });
  });
}

let dir;
const write = (name, text) => { const p = path.join(dir, name); fs.writeFileSync(p, text); return p; };
beforeAll(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aal-')); });
afterAll(() => { fs.rmSync(dir, { recursive: true, force: true }); });

describe('whitepaper §5.7 output (golden)', () => {
  test('per-field output for the sample file, in the paper\'s order', async () => {
    const file = write('sample.txt', SAMPLE);
    const { code, stdout } = await run([file, '--check-webhook']);
    // Differences from the paper's printed sample are intentional and recorded in
    // publications/DECISIONS.md: validator version, extra OK details,
    // the paper's own sample spells the enum "RAG" (canonical form is lowercase, so WARN),
    // and the webhook probe being opt-in (here .invalid never resolves).
    expect(stdout).toBe([
      '',
      `ai-attribution.txt validator v${version}`,
      '',
      'Schema-Version: 1.0 ... OK',
      'Contact: licensing@example.com ... OK (valid email)',
      'Allow-Purpose: RAG ... WARN (non-canonical case; use "rag")',
      'Disallow-Purpose: training ... OK (use for model training)',
      'Content-License: CC-BY-SA-4.0 ... OK (valid SPDX identifier)',
      'Reward-Tier: standard ... OK (opt-in to AAC distributions)',
      'Citation-Webhook: https://webhook.invalid/ai-citations ... WARN (endpoint not reachable: DNS resolution failed)',
      '',
      'Result: 2 warnings, 0 errors',
      '',
      '',
    ].join('\n'));
    expect(code).toBe(0);
  });

  test('a warning is printed once (no duplicate WARN line)', async () => {
    const { stdout } = await run([write('s2.txt', SAMPLE), '--check-webhook']);
    expect(stdout.match(/Citation-Webhook/g)).toHaveLength(1);
  });

  test('clean file prints 0 warnings, 0 errors', async () => {
    const f = write('clean.txt', 'Schema-Version: 1.0\nContact: a@example.com\nContent-License: CC-BY-4.0\n');
    const { code, stdout } = await run([f]);
    expect(stdout).toMatch(/Result: 0 warnings, 0 errors ✓/);
    expect(code).toBe(0);
  });
});

describe('URL mode', () => {
  test('domain root: fetches the well-known path and prints the Fetching line', async () => {
    const srv = await serve({ '/.well-known/ai-attribution.txt': { body: SAMPLE } });
    try {
      const { code, stdout } = await run([srv.url]);
      expect(stdout).toContain(`Fetching: ${srv.url}/.well-known/ai-attribution.txt ... OK`);
      expect(stdout).toContain('Location: http://127.0.0.1');   // plain-http warning
      expect(code).toBe(0);
    } finally { await srv.close(); }
  });

  test('not found: exit 2 with a specific message', async () => {
    const srv = await serve({});
    try {
      const { code, stderr } = await run([srv.url]);
      expect(code).toBe(2);
      expect(stderr).toMatch(/Could not find ai-attribution.txt/);
    } finally { await srv.close(); }
  });
});

describe('exit codes and flags', () => {
  test('errors exit 1', async () => {
    const f = write('bad.txt', 'Schema-Version: 1.0\nAllow-Purpose: bogus\n');
    const { code, stdout } = await run([f]);
    expect(code).toBe(1);
    expect(stdout).toMatch(/Allow-Purpose: bogus ... ERROR/);
  });

  test('--strict turns warnings into exit 1', async () => {
    const f = write('warn.txt', 'Schema-Version: 1.0\n');   // no Contact, no Content-License
    expect((await run([f])).code).toBe(0);
    expect((await run([f, '--strict'])).code).toBe(1);
  });

  test('missing file exits 2', async () => {
    const { code, stderr } = await run([path.join(dir, 'nope.txt')]);
    expect(code).toBe(2);
    expect(stderr).toMatch(/File not found/);
  });

  test('--json exposes findings with ids, messages and counts', async () => {
    const f = write('j.txt', SAMPLE);
    const { stdout, code } = await run([f, '--json']);
    const j = JSON.parse(stdout);
    expect(j.findings[0]).toMatchObject({ id: 'schema-version.ok', field: 'Schema-Version', status: 'ok' });
    expect(Array.isArray(j.messages)).toBe(true);
    expect(code).toBe(0);
  });

  test('--json fetch failure is machine readable with exit 2', async () => {
    const { stdout, code } = await run([path.join(dir, 'nope.txt'), '--json']);
    expect(JSON.parse(stdout)).toMatchObject({ code: 'FILE_NOT_FOUND', exit: 2 });
    expect(code).toBe(2);
  });

  test('unknown flags are rejected', async () => {
    const { code, stderr } = await run(['x.txt', '--no-such-flag']);
    expect(code).toBe(2);
    expect(stderr).toMatch(/Unknown argument/);
  });
});
