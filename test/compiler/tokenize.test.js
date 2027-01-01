import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, esm } from '../helpers.js';

const { tokenize, Tokens } = esm;

// 回傳 [種類, 文字, 行, 欄]，並確認位置確實對應到原始碼中的文字
function scan(source) {
  const lines = source.split(/\r?\n/);
  return tokenize(source).map(({ token, value, line, column, length }) => {
    assert.equal(lines[line - 1].slice(column - 1, column - 1 + length), value);
    return [Tokens[token], value, line, column];
  });
}

test('tokenize: kinds and 1-based locations', () => {
  assert.deepEqual(scan('$add := (a)\r\n  <<< 1.5 # note'), [
    ['Dollar', '$', 1, 1],
    ['Identifier', 'add', 1, 2],
    ['Declare', ':=', 1, 6],
    ['LeftBracket', '(', 1, 9],
    ['Identifier', 'a', 1, 10],
    ['RightBracket', ')', 1, 11],
    ['Write', '<<<', 2, 3],
    ['Number', '1.5', 2, 7],
    ['Comments', '# note', 2, 11]
  ]);
  assert.deepEqual(scan(''), []);
});

test('tokenize: all comment markers', () => {
  assert.deepEqual(scan("' a\n; b\n# c").map(([kind]) => kind), ['Comments', 'Comments', 'Comments']);
});

test('tokenize: multi-line raw string is split per line', () => {
  assert.deepEqual(scan('<<< R"x(a)"\n\n  b)x" + 1'), [
    ['Write', '<<<', 1, 1],
    ['String', 'R"x(a)"', 1, 5],
    ['String', '  b)x"', 3, 1],
    ['Plus', '+', 3, 8],
    ['Number', '1', 3, 10]
  ]);
});

test('tokenize: unterminated raw string extends to the end of the source', () => {
  assert.deepEqual(scan('<<< R"(a\nb := 1\n'), [
    ['Write', '<<<', 1, 1],
    ['String', 'R"(a', 1, 5],
    ['String', 'b := 1', 2, 1]
  ]);
});

test('tokenize: malformed input becomes ERROR tokens', () => {
  assert.deepEqual(scan('"a\\"b\n中 & 1'), [
    ['ERROR', '"a\\"b', 1, 1],
    ['ERROR', '中', 2, 1],
    ['ERROR', '&', 2, 3],
    ['Number', '1', 2, 5]
  ]);
  // 分隔符號不合法的 raw string 視為一般字串
  assert.deepEqual(scan('R"a b(c)"'), [['String', 'R"a b(c)"', 1, 1]]);
});

test('tokenize: locations match compile error locations', () => {
  const source = 'a := 1\n<<< missing';
  const { line, column, length } = tokenize(source).at(-1);
  assert.deepEqual(compile(source).errorMessages.errors[0].location, { line, column, length });
});
