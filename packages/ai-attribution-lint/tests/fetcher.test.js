'use strict';
const { fetchContent, classifyTarget, FetchError, MAX_BYTES } = require('../src/fetcher');
const { serve } = require('./helpers/server');
const SAMPLE = require('./fixtures-sample');

const WK = '/.well-known/ai-attribution.txt';
let srv;
afterEach(async () => { if (srv) await srv.close(); srv = null; });

describe('target classification', () => {
  test('bare domain gets https:// and is a url target', () => {
    const t = classifyTarget('example.com');
    expect(t.kind).toBe('url');
    expect(t.url.href).toBe('https://example.com/');
  });
  test('domain with port and path', () => {
    expect(classifyTarget('example.com:8443/blog').url.origin).toBe('https://example.com:8443');
  });
  test('a missing .txt name is a file, not a host', () => {
    expect(classifyTarget('ai-attribution.txt').kind).toBe('file');
  });
  test('unsupported schemes are rejected', () => {
    expect(() => classifyTarget('ftp://example.com')).toThrow(FetchError);
    try { classifyTarget('file:///etc/passwd'); } catch (e) { expect(e.code).toBe('INVALID_TARGET'); }
  });
});

describe('fetching from a domain', () => {
  test('domain root requests /.well-known/ai-attribution.txt', async () => {
    srv = await serve({ [WK]: { body: SAMPLE } });
    const r = await fetchContent(srv.url);
    expect(r.raw).toBe(SAMPLE);
    expect(r.resolvedUrl).toBe(srv.url + WK);
    expect(srv.requests).toEqual([WK]);
  });

  test('a path on the domain is ignored: discovery uses the origin', async () => {
    srv = await serve({ [WK]: { body: SAMPLE } });
    const r = await fetchContent(`${srv.url}/blog/post/`);
    expect(r.resolvedUrl).toBe(srv.url + WK);
    expect(srv.requests).toEqual([WK]);
  });

  test('an explicit file URL is fetched as given', async () => {
    srv = await serve({ '/custom/ai-attribution.txt': { body: SAMPLE } });
    const r = await fetchContent(`${srv.url}/custom/ai-attribution.txt`);
    expect(r.resolvedUrl).toBe(`${srv.url}/custom/ai-attribution.txt`);
  });

  test('plain http is flagged', async () => {
    srv = await serve({ [WK]: { body: SAMPLE } });
    const r = await fetchContent(srv.url);
    expect(r.notes.map(n => n.id)).toContain('location.http');
  });

  test('legacy location is used only on 404 and is flagged', async () => {
    srv = await serve({ '/ai-attribution.txt': { body: SAMPLE } });
    const r = await fetchContent(srv.url);
    expect(r.resolvedUrl).toBe(srv.url + '/ai-attribution.txt');
    expect(r.notes.map(n => n.id)).toContain('location.legacy');
    expect(srv.requests).toEqual([WK, '/ai-attribution.txt']);
  });

  test('a 500 on the well-known path does NOT fall back', async () => {
    srv = await serve({ [WK]: { status: 500, body: 'oops' }, '/ai-attribution.txt': { body: SAMPLE } });
    await expect(fetchContent(srv.url)).rejects.toMatchObject({ code: 'HTTP_5XX' });
    expect(srv.requests).toEqual([WK]);
  });

  test('403 explains that the server may block automated clients', async () => {
    srv = await serve({ [WK]: { status: 403, body: 'denied' } });
    await expect(fetchContent(srv.url)).rejects.toThrow(/blocking automated clients/);
  });

  test('both locations missing gives NOT_FOUND listing each attempt', async () => {
    srv = await serve({});
    const e = await fetchContent(srv.url).catch(x => x);
    expect(e.code).toBe('NOT_FOUND');
    expect(e.message).toContain(WK);
    expect(e.message).toContain('/ai-attribution.txt');
    expect(e.message).toContain('HTTP 404');
  });

  test('a 200 HTML page (soft 404) is not treated as the file', async () => {
    srv = await serve({
      [WK]: { headers: { 'Content-Type': 'text/html' }, body: '<!doctype html><html><body>Not found</body></html>' },
    });
    const e = await fetchContent(srv.url).catch(x => x);
    expect(e.code).toBe('NOT_FOUND');
    expect(e.message).toMatch(/web page/);
  });

  test('HTML detected from the body even with a text/plain header', async () => {
    srv = await serve({ [WK]: { body: '<html><head></head><body>hi</body></html>' } });
    await expect(fetchContent(srv.url)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  test('oversized files are rejected', async () => {
    srv = await serve({ [WK]: { body: 'a: b\n'.repeat(MAX_BYTES / 5 + 1000) } });
    await expect(fetchContent(srv.url)).rejects.toMatchObject({ code: 'TOO_LARGE' });
  });

  test('empty files are rejected', async () => {
    srv = await serve({ [WK]: { body: '' } });
    await expect(fetchContent(srv.url)).rejects.toMatchObject({ code: 'EMPTY' });
  });

  test('invalid UTF-8 is rejected', async () => {
    srv = await serve({ [WK]: { body: Buffer.from([0x53, 0xff, 0xfe, 0x0a]) } });
    await expect(fetchContent(srv.url)).rejects.toMatchObject({ code: 'NOT_UTF8' });
  });

  test('non-utf8 charset and non-text media type are flagged', async () => {
    srv = await serve({ [WK]: { headers: { 'Content-Type': 'text/plain; charset=iso-8859-1' }, body: SAMPLE } });
    let r = await fetchContent(srv.url);
    expect(r.notes.map(n => n.id)).toContain('content-type.charset');
    await srv.close();
    srv = await serve({ [WK]: { headers: { 'Content-Type': 'application/octet-stream' }, body: SAMPLE } });
    r = await fetchContent(srv.url);
    expect(r.notes.map(n => n.id)).toContain('content-type.media');
  });

  test('a short Cache-Control max-age is reported as info', async () => {
    srv = await serve({ [WK]: { headers: { 'Cache-Control': 'max-age=60' }, body: SAMPLE } });
    const r = await fetchContent(srv.url);
    expect(r.notes.find(n => n.id === 'cache.short').level).toBe('info');
  });

  test('redirects are followed and reported', async () => {
    srv = await serve({
      [WK]: { status: 302, headers: { Location: '/real.txt' } },
      '/real.txt': { body: SAMPLE },
    });
    const r = await fetchContent(srv.url);
    expect(r.resolvedUrl).toBe(srv.url + '/real.txt');
    expect(r.notes.map(n => n.id)).toContain('location.redirect');
  });

  test('a redirect loop stops after 5 hops', async () => {
    srv = await serve({
      [WK]: { status: 302, headers: { Location: '/loop' } },
      '/loop': { status: 302, headers: { Location: '/loop' } },
    });
    await expect(fetchContent(srv.url)).rejects.toMatchObject({ code: 'TOO_MANY_REDIRECTS' });
  });

  test('connection refused is reported as CONNECT', async () => {
    srv = await serve({});
    const url = srv.url;
    await srv.close(); srv = null;
    await expect(fetchContent(url)).rejects.toMatchObject({ code: 'CONNECT' });
  });

  test('DNS failure is reported as DNS', async () => {
    await expect(fetchContent('https://no-such-host.invalid')).rejects.toMatchObject({ code: 'DNS' });
  });
});

describe('local files', () => {
  test('missing file', async () => {
    await expect(fetchContent('./definitely-missing.txt')).rejects.toMatchObject({ code: 'FILE_NOT_FOUND' });
  });
});
