/**
 * Rule: robots.txt conflict checker (§5.5).
 *
 * robots.txt Disallow takes precedence over ai-attribution.txt Allow-Purpose (§5.5).
 * This rule fetches /robots.txt from the same origin and reports AI crawlers that are
 * blocked from the whole site (WARN) or restricted on some paths (OK, informational).
 *
 * The robots.txt handling follows RFC 9309:
 *   - a group is one or more consecutive User-agent lines followed by its rules; comments,
 *     blank lines and unknown lines (Sitemap, Crawl-delay, ...) do not end a group
 *   - a crawler uses the group naming its product token exactly (case-insensitive);
 *     only if there is none does it use the "*" group; groups naming the same token are merged
 *   - the longest matching Allow/Disallow path wins, Allow wins a tie, "*" and "$" are wildcards
 *   - 4xx: no restrictions; 5xx or unreachable: crawlers must assume the whole site is disallowed
 */
'use strict';
const axios   = require('axios');
const { URL } = require('url');
const { USER_AGENT } = require('../fetcher');

const KNOWN_AI_BOTS = [
  'GPTBot', 'ClaudeBot', 'Google-Extended', 'PerplexityBot',
  'Grok-Bot', 'CCBot', 'Bytespider', 'Diffbot',
];

const MAX_ROBOTS_BYTES = 512 * 1024;

/** Parse robots.txt into groups: [{ agents: ['gptbot'], rules: [{ allow, path }] }] */
function parseRobots(text) {
  const groups = [];
  let current = null;
  let lastWasAgent = false;

  for (const rawLine of String(text).split(/\r\n|\n|\r/)) {
    const line = rawLine.replace(/#.*$/, '').trim();
    if (!line) continue;
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();

    if (field === 'user-agent') {
      if (!current || !lastWasAgent) { current = { agents: [], rules: [] }; groups.push(current); }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else if (field === 'allow' || field === 'disallow') {
      if (current) current.rules.push({ allow: field === 'allow', path: value });
      lastWasAgent = false;
    }
    // any other line is ignored and does not end the group
  }
  return groups;
}

/** Rules that apply to a crawler product token (RFC 9309 §2.2.1). */
function rulesFor(groups, token) {
  const t = token.toLowerCase();
  let matched = groups.filter(g => g.agents.includes(t));
  if (matched.length === 0) matched = groups.filter(g => g.agents.includes('*'));
  return matched.flatMap(g => g.rules);
}

function toRegex(pattern) {
  const anchored = pattern.endsWith('$');
  const body = (anchored ? pattern.slice(0, -1) : pattern)
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*');
  return new RegExp(`^${body}${anchored ? '$' : ''}`);
}

/** Is `urlPath` allowed for these rules? Longest match wins; Allow wins ties; no match = allowed. */
function isAllowed(rules, urlPath) {
  let best = null;
  for (const r of rules) {
    if (!r.path) continue;                         // empty Disallow/Allow has no effect
    if (!toRegex(r.path).test(urlPath)) continue;
    if (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow)) best = r;
  }
  return best ? best.allow : true;
}

/** Summarise how a robots.txt treats the known AI crawlers. */
function analyse(text, bots = KNOWN_AI_BOTS) {
  const groups = parseRobots(text);
  const blocked = [];
  const partial = [];
  for (const bot of bots) {
    const rules = rulesFor(groups, bot);
    if (!isAllowed(rules, '/')) { blocked.push(bot); continue; }
    const paths = rules.filter(r => !r.allow && r.path).map(r => r.path);
    if (paths.length) partial.push({ bot, paths });
  }
  return { blocked, partial };
}

module.exports = async function ruleRobotsTxtConflict(parsed, target) {
  const warnings = [];
  const info     = [];
  const findings = [];

  const allowPurpose = parsed['Allow-Purpose'] || [];
  if (allowPurpose.length === 0) return { errors: [], warnings, info, findings };
  if (!target || !/^https?:\/\//i.test(target)) return { errors: [], warnings, info, findings };

  let origin;
  try { origin = new URL(target).origin; } catch (_) { return { errors: [], warnings, info, findings }; }

  let res;
  try {
    res = await axios.get(`${origin}/robots.txt`, {
      timeout: 8_000,
      responseType: 'text',
      maxContentLength: MAX_ROBOTS_BYTES,
      headers: { 'User-Agent': USER_AGENT },
      validateStatus: () => true,
    });
  } catch (e) {
    info.push(`Could not fetch robots.txt for conflict check: ${e.message}`);
    return { errors: [], warnings, info, findings };
  }

  if (res.status >= 500) {
    const msg = `robots.txt returned HTTP ${res.status}; crawlers must assume the whole site is disallowed (RFC 9309), which overrides Allow-Purpose: ${allowPurpose.join(', ')}`;
    warnings.push(msg);
    findings.push({ field: 'robots.txt', value: `HTTP ${res.status}`, status: 'warn', detail: 'unreachable — crawlers assume the site is fully disallowed' });
    return { errors: [], warnings, info, findings };
  }
  if (res.status < 200 || res.status >= 300) {
    info.push(`robots.txt not found (HTTP ${res.status}); nothing restricts the crawlers (RFC 9309)`);
    return { errors: [], warnings, info, findings };
  }

  const { blocked, partial } = analyse(res.data);

  if (blocked.length > 0) {
    warnings.push(
      `robots.txt Disallow: / blocks ${blocked.join(', ')} from the whole site, overriding Allow-Purpose: ${allowPurpose.join(', ')} — ` +
      'robots.txt takes precedence (§5.5)'
    );
    findings.push({ field: 'robots.txt', value: `Disallow: / for ${blocked.join(', ')}`, status: 'warn',
      detail: 'overrides Allow-Purpose — these AI bots are blocked site-wide' });
  } else if (partial.length > 0) {
    const all = [...new Set(partial.flatMap(p => p.paths))];
    const shown = all.slice(0, 3).join(', ') + (all.length > 3 ? '...' : '');
    info.push(`robots.txt restricts AI bots from ${all.length} path(s): ${shown}. These paths override Allow-Purpose (§5.5).`);
    findings.push({ field: 'robots.txt', value: `${all.length} restricted path(s)`, status: 'ok', detail: 'partial restrictions apply — see robots.txt' });
  } else {
    findings.push({ field: 'robots.txt', value: 'no AI-bot Disallow rules', status: 'ok', detail: 'no conflicts with Allow-Purpose' });
  }

  return { errors: [], warnings, info, findings };
};

module.exports.parseRobots = parseRobots;
module.exports.analyse = analyse;
module.exports.isAllowed = isAllowed;
module.exports.rulesFor = rulesFor;
