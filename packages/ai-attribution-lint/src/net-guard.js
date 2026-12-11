/**
 * Network guard for requests whose destination comes from file *content*
 * (e.g. the Citation-Webhook URL).
 *
 * A linter may be run in CI against files from untrusted contributors. Without
 * a guard, a file could make the linter probe loopback, cloud metadata
 * (169.254.169.254) or internal hosts (SSRF). Addresses are checked at
 * connection time, so DNS rebinding between a check and the request does not help.
 *
 * Targets the user types on the command line are NOT guarded: linting
 * http://localhost:3000 or a staging host is a legitimate use.
 */
'use strict';
const dns = require('dns');
const net = require('net');

const blocked = new net.BlockList();

// IPv4 special-purpose ranges (RFC 6890 and friends)
for (const [addr, prefix] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24],
  ['224.0.0.0', 4], ['240.0.0.0', 4],
]) blocked.addSubnet(addr, prefix, 'ipv4');

// IPv6: unspecified, loopback, unique-local, link-local, multicast, documentation, NAT64
for (const [addr, prefix] of [
  ['::', 128], ['::1', 128], ['fc00::', 7], ['fe80::', 10], ['ff00::', 8],
  ['2001:db8::', 32], ['64:ff9b::', 96],
]) blocked.addSubnet(addr, prefix, 'ipv6');

/** Unwrap IPv4-mapped IPv6 (::ffff:a.b.c.d and ::ffff:xxxx:xxxx) to dotted IPv4. */
function unmap(ip) {
  let m = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (m) return m[1];
  m = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(ip);
  if (m) {
    const hi = parseInt(m[1], 16);
    const lo = parseInt(m[2], 16);
    return `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  }
  return ip;
}

/** True if the address is loopback, private, link-local, CGNAT, multicast or otherwise non-public. */
function isBlockedAddress(ip) {
  const addr = unmap(String(ip).replace(/^\[|\]$/g, ''));
  const family = net.isIP(addr);
  if (!family) return true; // not an IP: refuse rather than guess
  return blocked.check(addr, family === 4 ? 'ipv4' : 'ipv6');
}

/**
 * dns.lookup replacement for axios `lookup`: resolves normally and rejects if any
 * resulting address is non-public. Because it runs when the socket connects, it also
 * covers redirects and DNS rebinding.
 */
function guardedLookup(hostname, options, callback) {
  if (typeof options === 'function') { callback = options; options = {}; }
  dns.lookup(hostname, options, (err, address, family) => {
    if (err) return callback(err);
    const list = Array.isArray(address) ? address.map(a => a.address) : [address];
    if (list.some(isBlockedAddress)) {
      const e = new Error(`${hostname} resolves to a private or reserved address`);
      e.code = 'EBLOCKED';
      return callback(e);
    }
    return callback(null, address, family);
  });
}

/** Throw early for IP-literal hosts (Node skips `lookup` for those). */
function assertPublicLiteral(hostname) {
  const bare = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bare) && isBlockedAddress(bare)) {
    const e = new Error(`${hostname} is a private or reserved address`);
    e.code = 'EBLOCKED';
    throw e;
  }
}

module.exports = { isBlockedAddress, guardedLookup, assertPublicLiteral };
