/**
 * Hostname normalization and publisher attribution helpers (§7.4, #267).
 *
 * - Lowercases and converts IDN/Unicode hostnames to ASCII punycode via URL.
 * - Strips leading `www.` so `www.example.com` matches `example.com`.
 * - Matches a hostname against registered domains or parent subdomains,
 *   preferring the most specific (longest) matching domain.
 */
'use strict';

function normalizeHostname(input) {
  if (!input || typeof input !== 'string') return null;
  let raw = input.trim();
  if (!raw) return null;

  let hostname = '';
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(raw) ? raw : `https://${raw}`;
    hostname = new URL(withScheme).hostname;
  } catch (_) {
    hostname = raw
      .replace(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//, '')
      .replace(/[/?#].*$/, '');
  }

  hostname = hostname.toLowerCase().replace(/\.+$/, '');
  if (!hostname) return null;

  if (hostname.startsWith('www.')) {
    hostname = hostname.slice(4);
  }

  return hostname || null;
}

/**
 * Resolve a publisher row for a cited URL or hostname by checking exact match
 * and parent domain segments (most specific / longest domain first).
 *
 * @param {string} urlOrHost
 * @param {object} db better-sqlite3 database instance
 * @returns {{ id: string, domain: string } | null}
 */
function resolvePublisherForUrl(urlOrHost, db) {
  const host = normalizeHostname(urlOrHost);
  if (!host || !db) return null;

  const parts = host.split('.').filter(Boolean);
  if (parts.length < 2) return null;

  const stmt = db.prepare('SELECT id, domain FROM publishers WHERE domain = ?');
  for (let i = 0; i <= parts.length - 2; i++) {
    const candidate = parts.slice(i).join('.');
    const row = stmt.get(candidate);
    if (row) return row;
  }

  return null;
}

module.exports = {
  normalizeHostname,
  resolvePublisherForUrl,
};
