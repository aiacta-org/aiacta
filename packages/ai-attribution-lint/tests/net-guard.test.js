'use strict';
const { isBlockedAddress, guardedLookup, assertPublicLiteral } = require('../src/net-guard');

describe('isBlockedAddress', () => {
  test.each([
    '127.0.0.1', '10.1.2.3', '172.16.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1',
    '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1',
    '[::1]', 'not-an-ip',
  ])('%s is blocked', ip => expect(isBlockedAddress(ip)).toBe(true));

  test.each(['8.8.8.8', '93.184.216.34', '2606:4700:4700::1111', '::ffff:8.8.8.8'])(
    '%s is allowed', ip => expect(isBlockedAddress(ip)).toBe(false));
});

describe('guardedLookup', () => {
  test('rejects a hostname that resolves to loopback', done => {
    guardedLookup('localhost', {}, err => {
      expect(err).toBeTruthy();
      expect(err.code).toBe('EBLOCKED');
      done();
    });
  });
  test('passes DNS errors through', done => {
    guardedLookup('no-such-host.invalid', {}, err => {
      expect(['ENOTFOUND', 'EAI_AGAIN']).toContain(err.code);
      done();
    });
  });
});

describe('assertPublicLiteral', () => {
  test('throws for private IP literals', () => {
    expect(() => assertPublicLiteral('127.0.0.1')).toThrow(/private or reserved/);
    expect(() => assertPublicLiteral('[::1]')).toThrow();
  });
  test('ignores hostnames', () => {
    expect(() => assertPublicLiteral('example.com')).not.toThrow();
  });
});
