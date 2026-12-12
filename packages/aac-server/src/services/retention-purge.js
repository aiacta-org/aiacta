/**
 * Data retention purge service for citation_events (§3.3 GDPR storage limitation, §3.7).
 *
 * Deletes citation_events older than the configured maximum retention period
 * (default: 365 days, matching the longest §3.7 retention tier).
 */
'use strict';

const { getDb } = require('../db/database');

const DEFAULT_MAX_RETENTION_DAYS = 365;
const MS_PER_DAY = 86_400_000;

function parseRetentionDays(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return DEFAULT_MAX_RETENTION_DAYS;
  }
  const days = Number(raw);
  if (!Number.isFinite(days) || days <= 0) {
    throw new Error(`Invalid retention days: ${raw}. Expected a positive number.`);
  }
  return days;
}

function resolveNowMs(now) {
  if (now === undefined || now === null) return Date.now();
  if (now instanceof Date) return now.getTime();
  if (typeof now === 'number') return now;
  const parsed = Date.parse(String(now));
  if (Number.isNaN(parsed)) {
    throw new Error(`Invalid clock timestamp: ${now}`);
  }
  return parsed;
}

/**
 * Format a JS timestamp in milliseconds into SQLite's `YYYY-MM-DD HH:MM:SS` UTC format
 * so string comparisons match SQLite `datetime('now')` values as well as ISO 8601 strings.
 */
function toSqliteUtcTimestamp(ms) {
  return new Date(ms).toISOString().replace('T', ' ').replace(/\.\d{3}Z$/, '');
}

/**
 * Purge expired citation_events older than `retentionDays` relative to `now`.
 *
 * @param {object} [options]
 * @param {number} [options.retentionDays] Retention window in days (defaults to AAC_RETENTION_MAX_DAYS or 365)
 * @param {boolean} [options.dryRun]       When true, counts matching rows without deleting them
 * @param {Date|number|string} [options.now] Reference clock timestamp (supports fake clocks in tests)
 * @param {object} [options.db]            Optional better-sqlite3 Database instance
 * @returns {{ dryRun: boolean, retentionDays: number, cutoff: string, matched: number, deleted: number }}
 */
function purgeExpiredCitations(options = {}) {
  const retentionDays = parseRetentionDays(
    options.retentionDays ?? process.env.AAC_RETENTION_MAX_DAYS
  );
  const dryRun = Boolean(
    options.dryRun ?? (String(process.env.AAC_PURGE_DRY_RUN || '').toLowerCase() === 'true')
  );
  const nowMs = resolveNowMs(options.now);
  const cutoffMs = nowMs - retentionDays * MS_PER_DAY;
  const cutoffIso = new Date(cutoffMs).toISOString();
  const cutoffSqlite = toSqliteUtcTimestamp(cutoffMs);

  const db = options.db || getDb();
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS cnt
       FROM citation_events
       WHERE datetime(received_at) < datetime(?)`
    )
    .get(cutoffSqlite);

  const matched = countRow ? countRow.cnt : 0;
  let deleted = 0;

  if (!dryRun && matched > 0) {
    const info = db
      .prepare(
        `DELETE FROM citation_events
         WHERE datetime(received_at) < datetime(?)`
      )
      .run(cutoffSqlite);
    deleted = info.changes;
  }

  return {
    dryRun,
    retentionDays,
    cutoff: cutoffIso,
    matched,
    deleted,
  };
}

/**
 * Start an optional in-process interval timer that periodically runs purgeExpiredCitations.
 * Controlled via `AAC_PURGE_INTERVAL_MINUTES` (or explicit `intervalMs`).
 *
 * @param {object} [options]
 * @returns {NodeJS.Timeout|null}
 */
function startRetentionPurgeTimer(options = {}) {
  const rawMinutes = process.env.AAC_PURGE_INTERVAL_MINUTES;
  const intervalMs =
    options.intervalMs ??
    (rawMinutes !== undefined && rawMinutes !== '' ? Number(rawMinutes) * 60_000 : 0);

  if (!Number.isFinite(intervalMs) || intervalMs <= 0) {
    return null;
  }

  const timer = setInterval(() => {
    try {
      const result = purgeExpiredCitations({
        retentionDays: options.retentionDays,
        dryRun: options.dryRun,
        now: options.getNow ? options.getNow() : undefined,
        db: options.db,
      });
      console.log(
        `[aac-server] Retention purge (${result.dryRun ? 'dry-run' : 'live'}): matched=${result.matched} deleted=${result.deleted} cutoff=${result.cutoff}`
      );
    } catch (err) {
      console.error('[aac-server] Retention purge error:', err);
    }
  }, intervalMs);

  if (typeof timer.unref === 'function') {
    timer.unref();
  }
  return timer;
}

module.exports = {
  purgeExpiredCitations,
  startRetentionPurgeTimer,
  DEFAULT_MAX_RETENTION_DAYS,
  parseRetentionDays,
};
