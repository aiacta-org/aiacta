'use strict';
const rule = require('../src/rules/webhook-reachability');
const { classifyProbeStatus } = rule;

const hook = url => ({ 'Citation-Webhook': url });

describe('webhook rule: static checks (no network)', () => {
  test('not a URL is an error', async () => {
    const r = await rule(hook('not a url'), null, {});
    expect(r.errors).toHaveLength(1);
    expect(r.findings[0].status).toBe('error');
  });
  test('http:// is an error', async () => {
    const r = await rule(hook('http://example.com/h'), null, {});
    expect(r.findings[0]).toMatchObject({ status: 'error', detail: 'must use HTTPS' });
  });
  test('cross-domain endpoint is a warning', async () => {
    const r = await rule(hook('https://hooks.other.com/h'), 'https://example.com/.well-known/ai-attribution.txt', {});
    expect(r.findings[0].status).toBe('warn');
    expect(r.findings[0].detail).toMatch(/cross-domain/);
  });
  test('subdomain of the publisher is accepted', async () => {
    const r = await rule(hook('https://hooks.example.com/h'), 'https://example.com/.well-known/ai-attribution.txt', {});
    expect(r.findings[0].status).toBe('ok');
  });
  test('without --check-webhook no request is sent and the finding says so', async () => {
    // .invalid never resolves; an actual probe would turn this into a WARN
    const r = await rule(hook('https://webhook.invalid/h'), null, {});
    expect(r.warnings).toHaveLength(0);
    expect(r.findings[0]).toMatchObject({ status: 'ok' });
    expect(r.findings[0].detail).toMatch(/not checked/);
  });
});

describe('probe status classification', () => {
  test.each([200, 204, 301, 400, 401, 403, 405, 415])('HTTP %i means the server is up', s => {
    expect(classifyProbeStatus(s).ok).toBe(true);
  });
  test.each([404, 410, 500, 502, 503])('HTTP %i is not reachable', s => {
    const v = classifyProbeStatus(s);
    expect(v.ok).toBe(false);
    expect(v.detail).toBe(`endpoint not reachable: HTTP ${s}`);
  });
});

describe('webhook rule: --check-webhook', () => {
  test('DNS failure is a warning', async () => {
    const r = await rule(hook('https://webhook.invalid/h'), null, { checkWebhook: true });
    expect(r.findings[0].status).toBe('warn');
    expect(r.findings[0].detail).toBe('endpoint not reachable: DNS resolution failed');
  });
  test('loopback literal is blocked by default', async () => {
    const r = await rule(hook('https://127.0.0.1:9/h'), null, { checkWebhook: true });
    expect(r.findings[0].status).toBe('warn');
    expect(r.findings[0].detail).toMatch(/blocked/);
  });
  test('metadata address is blocked by default', async () => {
    const r = await rule(hook('https://169.254.169.254/latest/meta-data'), null, { checkWebhook: true });
    expect(r.findings[0].detail).toMatch(/blocked/);
  });
  test('localhost resolving to loopback is blocked at connect time', async () => {
    const r = await rule(hook('https://localhost:9/h'), null, { checkWebhook: true });
    expect(r.findings[0].detail).toMatch(/blocked/);
  });
  test('--allow-private-network lets the probe through (here: nothing listens, so refused)', async () => {
    const r = await rule(hook('https://127.0.0.1:9/h'), null, { checkWebhook: true, allowPrivateNetwork: true });
    expect(r.findings[0].detail).toBe('endpoint not reachable: connection refused');
  });
});
