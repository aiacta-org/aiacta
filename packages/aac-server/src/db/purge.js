/**
 * CLI runner for citation retention purge — run with:
 *   npm run purge
 *   npm run purge -- --dry-run
 *   npm run purge -- --retention-days=365
 */
'use strict';

const { initDb } = require('./database');
const { purgeExpiredCitations } = require('../services/retention-purge');

function parseCliArgs(argv) {
  const opts = {};
  for (const arg of argv) {
    if (arg === '--dry-run') {
      opts.dryRun = true;
    } else if (arg.startsWith('--retention-days=')) {
      opts.retentionDays = Number(arg.split('=')[1]);
    } else if (arg.startsWith('--now=')) {
      opts.now = arg.split('=')[1];
    }
  }
  return opts;
}

if (require.main === module) {
  try {
    initDb();
    const cliOpts = parseCliArgs(process.argv.slice(2));
    const result = purgeExpiredCitations(cliOpts);
    console.log(
      `Purge complete (${result.dryRun ? 'dry-run' : 'live'}): retentionDays=${result.retentionDays}, cutoff=${result.cutoff}, matched=${result.matched}, deleted=${result.deleted}`
    );
    process.exit(0);
  } catch (err) {
    console.error('Purge failed:', err.message);
    process.exit(1);
  }
}

module.exports = { parseCliArgs };
