#!/usr/bin/env node
/**
 * ai-attribution-lint CLI — §5.7
 *
 *   $ npx @aiacta-org/ai-attribution-lint https://example.com
 *
 *   ai-attribution.txt validator v1.0.16
 *
 *   Fetching: https://example.com/.well-known/ai-attribution.txt ... OK
 *   Schema-Version: 1.0 ... OK
 *   Contact: licensing@example.com ... OK (valid email)
 *   Allow-Purpose: rag ... OK (real-time retrieval-augmented generation)
 *   Content-License: CC-BY-SA-4.0 ... OK (valid SPDX identifier)
 *   Citation-Webhook: https://example.com/hooks ... WARN (endpoint not reachable (HTTP 404))
 *
 *   Result: 1 warning, 0 errors
 *
 * Every finding is printed exactly once. Uses ANSI colour only when stdout is a TTY.
 *
 * Exit codes (documented in the README):
 *   0 — passed (no errors; warnings allowed unless --strict)
 *   1 — failed (errors present, or warnings in --strict mode)
 *   2 — the file could not be fetched, read or decoded, or the command line was invalid
 */
'use strict';
const yargs   = require('yargs');
const { lint } = require('./index');
const { version } = require('../package.json');

const RESET  = '\x1b[0m';
const GREEN  = '\x1b[32m';
const YELLOW = '\x1b[33m';
const RED    = '\x1b[31m';
const BOLD   = '\x1b[1m';
const DIM    = '\x1b[2m';

const isTTY = process.stdout.isTTY;
const col = (code, str) => isTTY ? `${code}${str}${RESET}` : str;

const ok   = s => col(GREEN,  s);
const warn = s => col(YELLOW, s);
const err  = s => col(RED,    s);
const bold = s => col(BOLD,   s);
const dim  = s => col(DIM,    s);

const argv = yargs
  .scriptName('ai-attribution-lint')
  .usage('Usage: $0 <domain|url|path> [options]')
  .example('$0 https://example.com', 'Validate a live domain (fetches /.well-known/ai-attribution.txt)')
  .example('$0 ./ai-attribution.txt --json', 'Validate a local file, JSON output')
  .option('json',   { type: 'boolean', description: 'Output results as JSON (for CI/scripts)' })
  .option('strict', { type: 'boolean', description: 'Treat warnings as errors (exit 1)' })
  .option('check-webhook', {
    type: 'boolean',
    description: 'Send a HEAD request to Citation-Webhook to check it responds (off by default)',
  })
  .option('allow-private-network', {
    type: 'boolean',
    description: 'Allow --check-webhook to contact private/loopback addresses (for staging or intranet)',
  })
  .demandCommand(1, 'Please provide a domain, URL or file path to validate.')
  .strict()
  .help()
  .fail((msg, e) => {
    if (e) throw e;
    process.stderr.write(`${msg}\nRun with --help for usage.\n`);
    process.exit(2);
  })
  .argv;

const target = String(argv._[0]);
const opts = {
  checkWebhook:        Boolean(argv['check-webhook']),
  allowPrivateNetwork: Boolean(argv['allow-private-network']),
};

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

lint(target, opts)
  .then(result => {
    const errorCount   = result.errors.length;
    const warningCount = result.warnings.length;
    const failed = errorCount > 0 || (argv.strict && warningCount > 0);

    if (argv.json) {
      console.log(JSON.stringify(result, null, 2));
      process.exit(failed ? 1 : 0);
      return;
    }

    console.log('');
    console.log(bold(`ai-attribution.txt validator v${version}`));
    console.log('');

    if (result.fetchedUrl) {
      console.log(`${dim('Fetching:')} ${result.fetchedUrl} ... ${ok('OK')}`);
    }

    // One line per finding, in whitepaper field order
    for (const f of result.findings) {
      const label  = `${f.field}: ${f.value}`;
      const detail = f.detail ? ` (${f.detail})` : '';
      if (f.status === 'ok')         console.log(`${label} ... ${ok('OK')}${dim(detail)}`);
      else if (f.status === 'warn')  console.log(`${label} ... ${warn('WARN')}${dim(detail)}`);
      else if (f.status === 'error') console.log(`${label} ... ${err('ERROR')}${dim(detail)}`);
      else if (f.status === 'info')  console.log(`${label} ... ${dim('INFO')}${dim(detail)}`);
    }

    // Messages that have no per-field line (never duplicates of a finding)
    for (const m of result.messages) {
      const tag = m.level === 'error' ? err('ERROR') : m.level === 'warn' ? warn('WARN') : dim('INFO');
      console.log(`${tag} ${m.text}`);
    }

    console.log('');
    const parts = `${plural(warningCount, 'warning')}, ${plural(errorCount, 'error')}`;
    const clean = errorCount === 0 && warningCount === 0;
    console.log(`Result: ${clean ? ok(parts + ' ✓') : errorCount > 0 ? err(parts) : warn(parts)}`);
    console.log('');

    process.exit(failed ? 1 : 0);
  })
  .catch(e => {
    if (argv.json) {
      console.log(JSON.stringify({ error: e.message, code: e.code || 'ERROR', exit: 2 }));
    } else {
      process.stderr.write(`\n${e.message}\nExit: 2 (could not fetch or read the file)\n\n`);
    }
    process.exit(2);
  });
