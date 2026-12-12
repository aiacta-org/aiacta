/**
 * Unit tests for retention purge job using a deterministic fake clock (§3.3, §3.7).
 */
'use strict';

process.env.AAC_DB_PATH = ':memory:';

const { initDb, getDb } = require('../src/db/database');
const {
  purgeExpiredCitations,
  startRetentionPurgeTimer,
  DEFAULT_MAX_RETENTION_DAYS,
} = require('../src/services/retention-purge');

beforeAll(() => {
  initDb();
});

beforeEach(() => {
  getDb().exec('DELETE FROM citation_events');
});

function insertEventWithReceivedAt(id, receivedAtIso) {
  getDb()
    .prepare(
      `INSERT INTO citation_events
        (id, idempotency_key, provider_id, cited_url, citation_type, event_timestamp, received_at)
       VALUES (?, ?, 'test-provider', 'https://example.com/a', 'factual_source', ?, ?)`
    )
    .run(id, `idem_${id}`, receivedAtIso, receivedAtIso);
}

describe('Data retention purge job (§3.3, §3.7)', () => {
  test('deletes events older than 365 days using fake clock while retaining recent rows', () => {
    const fakeNow = new Date('2027-04-01T00:00:00Z');
    // 400 days old -> expired (> 365 days)
    insertEventWithReceivedAt('evt_expired_1', '2026-02-25T00:00:00Z');
    // 366 days old -> expired
    insertEventWithReceivedAt('evt_expired_2', '2026-03-31T00:00:00Z');
    // 100 days old -> retained
    insertEventWithReceivedAt('evt_retained_1', '2026-12-22T00:00:00Z');
    // 10 days old -> retained
    insertEventWithReceivedAt('evt_retained_2', '2027-03-22T00:00:00Z');

    expect(DEFAULT_MAX_RETENTION_DAYS).toBe(365);

    const res = purgeExpiredCitations({ now: fakeNow });
    expect(res.dryRun).toBe(false);
    expect(res.retentionDays).toBe(365);
    expect(res.matched).toBe(2);
    expect(res.deleted).toBe(2);

    const remaining = getDb()
      .prepare('SELECT id FROM citation_events ORDER BY id ASC')
      .all()
      .map((r) => r.id);
    expect(remaining).toEqual(['evt_retained_1', 'evt_retained_2']);
  });

  test('supports dry-run mode without deleting any rows', () => {
    const fakeNow = new Date('2027-04-01T00:00:00Z');
    insertEventWithReceivedAt('evt_old_dry', '2026-01-01T00:00:00Z');
    insertEventWithReceivedAt('evt_new_dry', '2027-03-15T00:00:00Z');

    const res = purgeExpiredCitations({ now: fakeNow, dryRun: true });
    expect(res.dryRun).toBe(true);
    expect(res.matched).toBe(1);
    expect(res.deleted).toBe(0);

    const total = getDb().prepare('SELECT COUNT(*) AS cnt FROM citation_events').get().cnt;
    expect(total).toBe(2);
  });

  test('supports configurable retentionDays and in-process timer', async () => {
    const fakeNow = new Date('2026-06-01T00:00:00Z');
    insertEventWithReceivedAt('evt_100d', '2026-02-20T00:00:00Z'); // 101 days old
    insertEventWithReceivedAt('evt_30d', '2026-05-02T00:00:00Z');  // 30 days old

    const timer = startRetentionPurgeTimer({
      intervalMs: 15,
      retentionDays: 90,
      getNow: () => fakeNow,
    });
    expect(timer).not.toBeNull();

    await new Promise((r) => setTimeout(r, 40));
    clearInterval(timer);

    const remaining = getDb()
      .prepare('SELECT id FROM citation_events ORDER BY id ASC')
      .all()
      .map((r) => r.id);
    expect(remaining).toEqual(['evt_30d']);
  });
});
