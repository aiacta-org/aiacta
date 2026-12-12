/**
 * SQLite database initialisation for the AAC reference server.
 * better-sqlite3 is fully SYNCHRONOUS — do not use async/await here.
 * In production, swap for PostgreSQL by replacing the driver and
 * converting queries to async (pg or kysely recommended).
 */
'use strict';
const Database = require('better-sqlite3');
const path     = require('path');

const DB_PATH = process.env.AAC_DB_PATH || path.join(__dirname, '../../aac.db');
let db;

function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma('journal_mode = WAL');  // better concurrency for web servers
    db.pragma('foreign_keys = ON');
  }
  return db;
}

/**
 * Ensures `citation_events` enforces idempotency per `(provider_id, idempotency_key)` (§3.2)
 * rather than globally across all providers, migrating existing tables if needed.
 */
function migrateCitationEventsPerProviderIdempotency(d) {
  const tableInfo = d
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'citation_events'")
    .get();
  if (!tableInfo || !tableInfo.sql) {
    return;
  }

  const indexList = d.prepare("PRAGMA index_list('citation_events')").all();
  let hasGlobalIdempotencyUnique = false;
  let hasCompositeUnique = false;

  for (const idx of indexList) {
    if (!idx.unique) continue;
    const cols = d.prepare(`PRAGMA index_info('${idx.name}')`).all().map((c) => c.name);
    if (cols.length === 1 && cols[0] === 'idempotency_key') {
      hasGlobalIdempotencyUnique = true;
    }
    if (cols.length === 2 && cols.includes('provider_id') && cols.includes('idempotency_key')) {
      hasCompositeUnique = true;
    }
  }

  const hasGlobalUniqueInSql =
    /idempotency_key\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i.test(tableInfo.sql) ||
    /UNIQUE\s*\(\s*idempotency_key\s*\)/i.test(tableInfo.sql);

  if (!hasGlobalIdempotencyUnique && !hasGlobalUniqueInSql && hasCompositeUnique) {
    return;
  }

  d.pragma('foreign_keys = OFF');
  try {
    d.exec(`
      BEGIN TRANSACTION;
      CREATE TABLE citation_events_new (
        id              TEXT PRIMARY KEY,
        idempotency_key TEXT NOT NULL,
        provider_id     TEXT NOT NULL,
        publisher_id    TEXT REFERENCES publishers(id),
        cited_url       TEXT NOT NULL,
        citation_type   TEXT NOT NULL,
        query_category  TEXT,
        query_type      TEXT CHECK(query_type IN ('content_dependent','logical_utility') OR query_type IS NULL),
        model           TEXT,
        user_country    TEXT,
        content_hash    TEXT,
        event_timestamp TEXT NOT NULL,
        received_at     TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(provider_id, idempotency_key)
      );
      INSERT INTO citation_events_new
        (id, idempotency_key, provider_id, publisher_id, cited_url, citation_type,
         query_category, query_type, model, user_country, content_hash, event_timestamp, received_at)
      SELECT
        id, idempotency_key, provider_id, publisher_id, cited_url, citation_type,
        query_category, query_type, model, user_country, content_hash, event_timestamp, received_at
      FROM citation_events;
      DROP TABLE citation_events;
      ALTER TABLE citation_events_new RENAME TO citation_events;
      CREATE INDEX IF NOT EXISTS idx_citation_provider   ON citation_events(provider_id);
      CREATE INDEX IF NOT EXISTS idx_citation_publisher  ON citation_events(publisher_id);
      CREATE INDEX IF NOT EXISTS idx_citation_timestamp  ON citation_events(event_timestamp);
      CREATE INDEX IF NOT EXISTS idx_citation_query_type ON citation_events(query_type);
      COMMIT;
    `);
  } catch (err) {
    d.exec('ROLLBACK');
    throw err;
  } finally {
    d.pragma('foreign_keys = ON');
  }
}

/**
 * Creates all tables if they do not already exist.
 * Synchronous — safe to call at startup before app.listen().
 */
function initDb() {
  const d = getDb();
  d.exec(`
    CREATE TABLE IF NOT EXISTS providers (
      id                TEXT PRIMARY KEY,
      name              TEXT NOT NULL,
      contribution_mode TEXT NOT NULL CHECK(contribution_mode IN ('rpa','pcf')),
      rpa_rate          REAL,
      pcf_rate          REAL,
      enrolled_at       TEXT NOT NULL DEFAULT (datetime('now')),
      status            TEXT NOT NULL DEFAULT 'active'
        CHECK(status IN ('active','suspended','non-compliant'))
    );

    CREATE TABLE IF NOT EXISTS publishers (
      id              TEXT PRIMARY KEY,
      domain          TEXT NOT NULL UNIQUE,
      reward_tier     TEXT NOT NULL DEFAULT 'standard',
      content_license TEXT NOT NULL DEFAULT 'All-Rights-Reserved',
      webhook_url     TEXT,
      verified_at     TEXT,
      status          TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','verified','suspended'))
    );

    CREATE TABLE IF NOT EXISTS domain_verification_tokens (
      publisher_id TEXT NOT NULL REFERENCES publishers(id),
      token        TEXT NOT NULL,
      created_at   TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (publisher_id)
    );

    CREATE TABLE IF NOT EXISTS citation_events (
      id              TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL,
      provider_id     TEXT NOT NULL,
      publisher_id    TEXT REFERENCES publishers(id),
      cited_url       TEXT NOT NULL,
      citation_type   TEXT NOT NULL,
      query_category  TEXT,
      query_type      TEXT CHECK(query_type IN ('content_dependent','logical_utility') OR query_type IS NULL),
      model           TEXT,
      user_country    TEXT,
      content_hash    TEXT,
      event_timestamp TEXT NOT NULL,
      received_at     TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE(provider_id, idempotency_key)
    );

    CREATE TABLE IF NOT EXISTS distribution_runs (
      id           TEXT PRIMARY KEY,
      period_from  TEXT NOT NULL,
      period_to    TEXT NOT NULL,
      pool_balance REAL NOT NULL,
      status       TEXT NOT NULL DEFAULT 'pending'
        CHECK(status IN ('pending','completed','failed')),
      run_at       TEXT,
      payouts      TEXT  -- JSON array of {publisher_id, domain, citation_count, weight, amount}
    );

    CREATE TABLE IF NOT EXISTS hold_queue (
      id            TEXT PRIMARY KEY,
      domain        TEXT NOT NULL,
      reason        TEXT NOT NULL,
      accrued_fees  REAL NOT NULL DEFAULT 0,
      created_at    TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at   TEXT,
      resolution    TEXT
    );

    CREATE INDEX IF NOT EXISTS idx_citation_provider   ON citation_events(provider_id);
    CREATE INDEX IF NOT EXISTS idx_citation_publisher  ON citation_events(publisher_id);
    CREATE INDEX IF NOT EXISTS idx_citation_timestamp  ON citation_events(event_timestamp);
    CREATE INDEX IF NOT EXISTS idx_citation_query_type ON citation_events(query_type);
  `);

  const cols = d.prepare("PRAGMA table_info(citation_events)").all();
  if (!cols.some((c) => c.name === 'content_hash')) {
    d.exec('ALTER TABLE citation_events ADD COLUMN content_hash TEXT');
  }
  migrateCitationEventsPerProviderIdempotency(d);

  console.log('[aac-server] Database ready at', DB_PATH);
}

module.exports = { getDb, initDb, migrateCitationEventsPerProviderIdempotency };
