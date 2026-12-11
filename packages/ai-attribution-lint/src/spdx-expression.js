/**
 * Minimal SPDX license-expression parser (SPDX spec Annex D).
 *
 *   expression = term { "OR" term }          lowest precedence
 *   term       = factor { "AND" factor }
 *   factor     = "(" expression ")" | simple [ "WITH" exception-id ]
 *   simple     = license-id [ "+" ]  |  [ "DocumentRef-x:" ] "LicenseRef-x"
 *
 * Licence ids are checked against the `spdx-license-ids` list (CC0-1.0), exactly and
 * case-sensitively. Exception ids after WITH are checked for syntax only: the official
 * exception list ships under CC-BY-3.0, which this project's dependency review does not
 * allow, so it is deliberately not bundled.
 *
 * Returns a tree: { license, plus?, exception? } or { left, conjunction: 'and'|'or', right }.
 * Throws an Error with a short reason when the expression is invalid.
 */
'use strict';
// Current and deprecated identifiers are both valid SPDX; the rule warns about deprecated ones.
const ids = new Set([...require('spdx-license-ids'), ...require('spdx-license-ids/deprecated')]);

const IDSTRING = /^[A-Za-z0-9.-]+$/;
const LICENSE_REF = /^(DocumentRef-[A-Za-z0-9.-]+:)?LicenseRef-[A-Za-z0-9.-]+$/;

function tokenize(text) {
  const tokens = [];
  const re = /\s*(\(|\)|[^\s()]+)/y;
  let m;
  let last = 0;
  while ((m = re.exec(text)) !== null) { tokens.push(m[1]); last = re.lastIndex; }
  if (text.slice(last).trim() !== '') throw new Error('unexpected characters');
  return tokens;
}

function parseSpdx(text) {
  const tokens = tokenize(String(text));
  if (tokens.length === 0) throw new Error('empty expression');
  let pos = 0;
  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function expression() {
    let left = term();
    while (peek() === 'OR') { next(); left = { left, conjunction: 'or', right: term() }; }
    return left;
  }
  function term() {
    let left = factor();
    while (peek() === 'AND') { next(); left = { left, conjunction: 'and', right: factor() }; }
    return left;
  }
  function factor() {
    const t = next();
    if (t === undefined) throw new Error('unexpected end of expression');
    if (t === '(') {
      const inner = expression();
      if (next() !== ')') throw new Error('missing closing parenthesis');
      return inner;
    }
    if (t === ')' || t === 'AND' || t === 'OR' || t === 'WITH') throw new Error(`unexpected "${t}"`);
    let id = t, plus = false;
    if (id.endsWith('+')) { plus = true; id = id.slice(0, -1); }
    let node;
    if (LICENSE_REF.test(id)) {
      if (plus) throw new Error('"+" cannot follow a LicenseRef');
      node = { license: id };
    } else if (ids.has(id)) {
      node = plus ? { license: id, plus: true } : { license: id };
    } else {
      throw new Error(`unknown license identifier "${id}"`);
    }
    if (peek() === 'WITH') {
      next();
      const ex = next();
      if (ex === undefined || !IDSTRING.test(ex) || ex === 'AND' || ex === 'OR') throw new Error('missing exception identifier after WITH');
      node.exception = ex;
    }
    return node;
  }

  const tree = expression();
  if (pos < tokens.length) throw new Error(`unexpected "${tokens[pos]}"`);
  return tree;
}

module.exports = { parseSpdx };
