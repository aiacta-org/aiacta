'use strict';
const rule = require('../src/rules/robots-txt-conflict');
const { parseRobots, analyse, isAllowed, rulesFor } = rule;
const { serve } = require('./helpers/server');

describe('robots.txt parsing (RFC 9309)', () => {
  test('stacked user-agent lines share one group', () => {
    const g = parseRobots('User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /');
    expect(g).toHaveLength(1);
    expect(g[0].agents).toEqual(['gptbot', 'claudebot']);
  });
  test('comments, blank lines and unknown lines do not end a group', () => {
    const g = parseRobots('User-agent: GPTBot\n# note\n\nSitemap: https://x/s.xml\nCrawl-delay: 5\nDisallow: /private');
    expect(g).toHaveLength(1);
    expect(g[0].rules).toEqual([{ allow: false, path: '/private' }]);
  });
  test('a rule line ends the agent stack: the next User-agent starts a new group', () => {
    const g = parseRobots('User-agent: a\nDisallow: /x\nUser-agent: b\nDisallow: /y');
    expect(g).toHaveLength(2);
  });
  test('inline comments and CRLF', () => {
    const g = parseRobots('User-agent: GPTBot # the bot\r\nDisallow: / # all\r\n');
    expect(g[0].agents).toEqual(['gptbot']);
    expect(g[0].rules[0].path).toBe('/');
  });
});

describe('matching', () => {
  const rules = (...r) => r.map(([allow, path]) => ({ allow, path }));
  test('longest match wins', () => {
    expect(isAllowed(rules([false, '/'], [true, '/public']), '/public/a')).toBe(true);
    expect(isAllowed(rules([false, '/'], [true, '/public']), '/other')).toBe(false);
  });
  test('Allow wins a tie', () => {
    expect(isAllowed(rules([false, '/a'], [true, '/a']), '/a')).toBe(true);
  });
  test('empty Disallow allows everything', () => {
    expect(isAllowed(rules([false, '']), '/')).toBe(true);
  });
  test('wildcards and end anchor', () => {
    expect(isAllowed(rules([false, '/*.pdf$']), '/files/x.pdf')).toBe(false);
    expect(isAllowed(rules([false, '/*.pdf$']), '/files/x.pdf?download=1')).toBe(true);
    expect(isAllowed(rules([false, '/*']), '/')).toBe(false);
  });
});

describe('which AI bots are blocked', () => {
  test('User-agent * Disallow / blocks every bot that has no group of its own', () => {
    const r = analyse('User-agent: *\nDisallow: /');
    expect(r.blocked).toContain('GPTBot');
    expect(r.blocked).toContain('ClaudeBot');
  });
  test('a bot with its own Allow group is NOT blocked by the * group', () => {
    const r = analyse('User-agent: *\nDisallow: /\n\nUser-agent: GPTBot\nAllow: /');
    expect(r.blocked).not.toContain('GPTBot');
    expect(r.blocked).toContain('ClaudeBot');
  });
  test('matches the product token exactly, not by substring', () => {
    const r = analyse('User-agent: GPTBot-Custom\nDisallow: /');
    expect(r.blocked).not.toContain('GPTBot');
  });
  test('a comment inside a group does not drop the rule that follows', () => {
    const r = analyse('User-agent: GPTBot\n# comment\nDisallow: /');
    expect(r.blocked).toContain('GPTBot');
  });
  test('stacked agents are all blocked', () => {
    const r = analyse('User-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /');
    expect(r.blocked).toEqual(expect.arrayContaining(['GPTBot', 'ClaudeBot']));
  });
  test('groups naming the same agent are merged', () => {
    const g = parseRobots('User-agent: GPTBot\nDisallow: /a\n\nUser-agent: gptbot\nDisallow: /b');
    expect(rulesFor(g, 'GPTBot').map(r => r.path)).toEqual(['/a', '/b']);
  });
  test('partial restrictions are reported per path', () => {
    const r = analyse('User-agent: GPTBot\nDisallow: /private\nAllow: /');
    expect(r.blocked).toHaveLength(0);
    expect(r.partial[0]).toEqual({ bot: 'GPTBot', paths: ['/private'] });
  });
});

describe('rule (against a local server)', () => {
  let srv;
  afterEach(async () => { if (srv) await srv.close(); srv = null; });
  const run = (parsed, srvUrl) => rule(parsed, `${srvUrl}/.well-known/ai-attribution.txt`);

  test('warns when an AI bot is blocked site-wide', async () => {
    srv = await serve({ '/robots.txt': { body: 'User-agent: GPTBot\nDisallow: /\n' } });
    const r = await run({ 'Allow-Purpose': ['rag'] }, srv.url);
    expect(r.findings[0]).toMatchObject({ field: 'robots.txt', status: 'warn' });
    expect(r.warnings[0]).toMatch(/GPTBot/);
  });
  test('ok when there are no AI-bot rules', async () => {
    srv = await serve({ '/robots.txt': { body: 'User-agent: Googlebot\nDisallow: /tmp\n' } });
    const r = await run({ 'Allow-Purpose': ['rag'] }, srv.url);
    expect(r.findings[0]).toMatchObject({ status: 'ok', value: 'no AI-bot Disallow rules' });
  });
  test('404 robots.txt means nothing is restricted (informational only)', async () => {
    srv = await serve({});
    const r = await run({ 'Allow-Purpose': ['rag'] }, srv.url);
    expect(r.findings).toHaveLength(0);
    expect(r.info[0]).toMatch(/not found/);
  });
  test('5xx robots.txt means crawlers assume full disallow: warn', async () => {
    srv = await serve({ '/robots.txt': { status: 503, body: 'down' } });
    const r = await run({ 'Allow-Purpose': ['rag'] }, srv.url);
    expect(r.findings[0].status).toBe('warn');
    expect(r.warnings[0]).toMatch(/assume the whole site is disallowed/);
  });
  test('only runs when Allow-Purpose is set', async () => {
    srv = await serve({ '/robots.txt': { body: 'User-agent: *\nDisallow: /' } });
    const r = await run({}, srv.url);
    expect(r.findings).toHaveLength(0);
    expect(srv.requests).toHaveLength(0);
  });
});
