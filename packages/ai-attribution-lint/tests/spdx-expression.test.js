'use strict';
const { parseSpdx } = require('../src/spdx-expression');

describe('valid expressions', () => {
  test('single id', () => expect(parseSpdx('MIT')).toEqual({ license: 'MIT' }));
  test('or-later "+"', () => expect(parseSpdx('GPL-2.0+')).toEqual({ license: 'GPL-2.0', plus: true }));
  test('OR / AND', () => {
    expect(parseSpdx('MIT OR Apache-2.0')).toEqual({ left: { license: 'MIT' }, conjunction: 'or', right: { license: 'Apache-2.0' } });
    expect(parseSpdx('MIT AND Apache-2.0').conjunction).toBe('and');
  });
  test('AND binds tighter than OR', () => {
    const t = parseSpdx('MIT OR Apache-2.0 AND ISC');
    expect(t.conjunction).toBe('or');
    expect(t.right.conjunction).toBe('and');
  });
  test('parentheses override precedence', () => {
    const t = parseSpdx('(MIT OR Apache-2.0) AND ISC');
    expect(t.conjunction).toBe('and');
    expect(t.left.conjunction).toBe('or');
  });
  test('WITH exception (syntax only)', () => {
    expect(parseSpdx('GPL-2.0-only WITH Classpath-exception-2.0')).toEqual({ license: 'GPL-2.0-only', exception: 'Classpath-exception-2.0' });
  });
  test('LicenseRef and DocumentRef', () => {
    expect(parseSpdx('LicenseRef-MyTerms')).toEqual({ license: 'LicenseRef-MyTerms' });
    expect(parseSpdx('DocumentRef-doc:LicenseRef-x').license).toBe('DocumentRef-doc:LicenseRef-x');
  });
  test('extra whitespace is fine', () => {
    expect(parseSpdx('  MIT   OR   ISC ').conjunction).toBe('or');
  });
});

describe('invalid expressions', () => {
  test.each([
    ['', /empty/],
    ['CC-BY', /unknown license identifier/],
    ['cc-by-4.0', /unknown license identifier/],
    ['MIT OR', /unexpected end/],
    ['OR MIT', /unexpected "OR"/],
    ['MIT AND AND ISC', /unexpected "AND"/],
    ['(MIT', /missing closing parenthesis/],
    ['MIT)', /unexpected "\)"/],
    ['MIT WITH', /missing exception/],
    ['MIT WITH ()', /missing exception/],
    ['LicenseRef-x+', /cannot follow/],
    ['MIT ISC', /unexpected "ISC"/],
  ])('%j', (text, msg) => {
    expect(() => parseSpdx(text)).toThrow(msg);
  });
});
