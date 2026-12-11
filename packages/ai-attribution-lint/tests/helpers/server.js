'use strict';
const http = require('http');

/**
 * Tiny local HTTP server for tests (no external network).
 * routes: { '/path': { status, headers, body } | (req) => same }
 * Records every requested path in `requests`.
 */
function serve(routes) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push(req.url);
    let r = routes[req.url];
    if (typeof r === 'function') r = r(req);
    if (!r) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('not found'); }
    res.writeHead(r.status || 200, { 'Content-Type': 'text/plain; charset=utf-8', ...(r.headers || {}) });
    res.end(r.body === undefined ? '' : r.body);
  });
  return new Promise(resolve => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({
        url: `http://127.0.0.1:${port}`,
        port,
        requests,
        close: () => new Promise(r => server.close(r)),
      });
    });
  });
}

module.exports = { serve };
