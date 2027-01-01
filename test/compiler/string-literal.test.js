import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, compileAndRun, Errors } from '../helpers.js';

const errorsOf = result => result.errorMessages.errors.map(error => error.error);

// 所有合法字面值放進同一支程式執行，以分隔字元切開後逐一比對
const SEPARATOR = '\uFDD0';

async function runLiterals(cases) {
  const source = ['>>> "Util"', ...cases.flatMap(([, literal]) => [`<<< ${literal}`, `<<< "${SEPARATOR}"`])].join('\n');
  const result = await compileAndRun(source);
  const actual = result.stdout.split(SEPARATOR).slice(0, -1);
  assert.deepEqual(
    cases.map(([name], index) => [name, actual[index]]),
    cases.map(([name, , expected]) => [name, expected])
  );
}

test('string literal: ordinary characters and simple escapes', () => runLiterals([
  ['empty', '""', ''],
  ['plain', '"hello world"', 'hello world'],
  ['non-ASCII', '"é😀中"', 'é😀中'],
  ['comment characters', `"a;b#c'd"`, `a;b#c'd`],
  ['JS template characters', '"${x}`"', '${x}`'],
  ['JS line terminators', '"a\u2028b\u2029c"', 'a\u2028b\u2029c'],
  ['quote and backslash escapes', String.raw`"\"\'\?\\"`, `"'?\\`],
  ['backslash at end', String.raw`"a\\"`, 'a\\'],
  ['escaped quote at end', String.raw`"a\""`, 'a"'],
  ['control escapes', String.raw`"\a\b\f\n\r\t\v"`, '\x07\b\f\n\r\t\v'],
]));

test('string literal: numeric escapes', () => runLiterals([
  ['octal', String.raw`"\0\7\101"`, '\0\x07A'],
  ['octal reads at most 3 digits', String.raw`"\0123\1234"`, '\n3S4'],
  ['octal max', String.raw`"\377"`, '\xff'],
  ['hex', String.raw`"\x41\xAb\xff"`, 'A\xab\xff'],
  ['hex stops at non-hex', String.raw`"\x41g"`, 'Ag'],
  ['hex reads all digits', String.raw`"\x0041\x00000041"`, 'AA'],
  ['delimited octal', String.raw`"\o{0}\o{105}\o{377}"`, '\0E\xff'],
  ['delimited hex', String.raw`"\x{43}\x{0000FF}"`, 'C\xff'],
]));

test('string literal: universal character names', () => runLiterals([
  ['\\u', String.raw`"\u00e9\u0024\u0000"`, 'é$\0'],
  ['\\U', String.raw`"\U0001F600\U0010FFFF"`, '\u{1F600}\u{10FFFF}'],
  ['delimited', String.raw`"\u{41}\u{000000041}\u{1F600}\u{10FFFF}"`, 'AA\u{1F600}\u{10FFFF}'],
  ['around the surrogate range', String.raw`"\uD7FF\uE000\uFFFF"`, '\uD7FF\uE000\uFFFF'],
]));

test('string literal: raw strings', () => runLiterals([
  ['empty', 'R"()"', ''],
  ['escapes are not processed', String.raw`R"(\n\x41\)"`, '\\n\\x41\\'],
  ['quotes inside', 'R"("quoted")"', '"quoted"'],
  ['parentheses inside', 'R"((a))"', '(a)'],
  ['delimiter allows )" inside', 'R"x()" )x"', ')" '],
  ['delimiter of symbols', 'R"-+(a)-+"', 'a'],
  ['delimiter of 16 characters', 'R"abcdefghijklmnop(a)abcdefghijklmnop"', 'a'],
  ['ends at the first terminator', 'R"x(a)"x)x"', 'a)"x'],
  ['multi-line with empty line', 'R"(line1\n\nline3)"', 'line1\n\nline3'],
  ['leading and trailing newlines', 'R"(\nabc\n)"', '\nabc\n'],
  ['backslash at line end', 'R"(a\\\nb)"', 'a\\\nb'],
  ['lone CR becomes LF', 'R"(a\rb)"', 'a\nb'],
  ['function argument', 'choose(R"(\\x)")', '\\x'],
  ['multi-line function argument', 'choose(R"(a\nb)")', 'a\nb'],
]));

test('string literal: raw string in return statement', async () => {
  const result = await compileAndRun('$f := () (\n$<- R"(a\nb)"\n)\n<<< $f()');
  assert.equal(result.stdout, 'a\nb');
});

test('string literal: R stays usable as an identifier', async () => {
  const result = await compileAndRun('R := 1\n<<< R\n<<< R + 1');
  assert.equal(result.stdout, '12');
});

const invalid = [
  // 跳脫序列
  ['unknown escape', String.raw`<<< "\q"`],
  ['backtick escape', '<<< "\\`"'],
  ['GNU \\e escape', String.raw`<<< "\e"`],
  ['escaped space', String.raw`<<< "\ "`],
  ['digit 8', String.raw`<<< "\8"`],
  ['octal out of range', String.raw`<<< "\777"`],
  ['empty hex', String.raw`<<< "\x"`],
  ['hex out of range', String.raw`<<< "\x100"`],
  ['empty delimited hex', String.raw`<<< "\x{}"`],
  ['non-hex in delimited hex', String.raw`<<< "\x{g}"`],
  ['unterminated delimited hex', String.raw`<<< "\x{41"`],
  ['delimited hex out of range', String.raw`<<< "\x{100}"`],
  ['\\o without braces', String.raw`<<< "\o101"`],
  ['empty delimited octal', String.raw`<<< "\o{}"`],
  ['non-octal digit in \\o', String.raw`<<< "\o{8}"`],
  ['delimited octal out of range', String.raw`<<< "\o{400}"`],
  ['short UCN', String.raw`<<< "\u12"`],
  ['short \\U', String.raw`<<< "\U1F600"`],
  ['empty delimited UCN', String.raw`<<< "\u{}"`],
  ['unterminated delimited UCN', String.raw`<<< "\u{12"`],
  ['surrogate UCN', String.raw`<<< "\uD800"`],
  ['high surrogate end', String.raw`<<< "\uDFFF"`],
  ['delimited surrogate', String.raw`<<< "\u{D800}"`],
  ['UCN above 10FFFF', String.raw`<<< "\U00110000"`],
  ['delimited above 10FFFF', String.raw`<<< "\u{110000}"`],
  ['named character', String.raw`<<< "\N{LATIN SMALL LETTER E}"`],
  ['lone CR', '<<< "a\rb"'],
  // raw string
  ['unterminated raw string', '<<< R"(abc'],
  ['raw string with wrong closing delimiter', '<<< R"x(abc)y"'],
  ['raw string delimiter longer than 16', '<<< R"aaaaaaaaaaaaaaaaa(x)aaaaaaaaaaaaaaaaa"'],
  ['raw string delimiter with space', '<<< R"a b(x)a b"'],
  ['raw string delimiter with $', '<<< R"$(a)$"'],
  ['raw string delimiter with @', '<<< R"@(a)@"'],
  // 其他位置
  ['in function argument', '>>> "Util"\nx := choose("\\q")'],
  ['in return', '$f := () (\n  $<- "\\q"\n)'],
];

for (const [name, source] of invalid) {
  test(`string literal: InvalidStringLiteral: ${name}`, () => {
    const result = compile(source);
    assert.deepEqual(errorsOf(result), [Errors.InvalidStringLiteral], result.errorMessages.textify);
  });
}

test('string literal: unterminated raw string swallows the rest of the file', () => {
  const result = compile('<<< R"x(abc)"\n<<< q\n@@@');
  assert.deepEqual(errorsOf(result), [Errors.InvalidStringLiteral], result.errorMessages.textify);
});

test('string literal: unterminated raw string in function argument also swallows the )', () => {
  // 與 GCC 相同：右括號被吞進字串，檔案結尾處再回報缺少 )
  const result = compile('>>> "Util"\nx := choose(R"(a)")\ny := choose(R"x(a)")');
  assert.deepEqual(errorsOf(result), [Errors.InvalidStringLiteral, Errors.MissingRightBracket], result.errorMessages.textify);
});

test('string literal: unterminated ordinary string', () => {
  for (const source of ['<<< "abc', '<<< "abc\\', String.raw`<<< R"\(a)\"`]) {
    const result = compile(source);
    assert.deepEqual(errorsOf(result), [Errors.MissingExpression], `${source}\n${result.errorMessages.textify}`);
  }
});

test('string literal: not a raw string without an adjacent R', () => {
  for (const source of ['<<< R "(a)"', '<<< xR"(a)"', '<<< u8R"(a)"', '<<< LR"(a)"']) {
    const result = compile(source);
    assert.ok(result.errorCount > 0, source);
    assert.ok(!errorsOf(result).includes(Errors.InvalidStringLiteral), `${source}\n${result.errorMessages.textify}`);
  }
});

test('string literal: error locations', () => {
  const escape = compile('x := 1\n<<< "\\q"').errorMessages.errors[0];
  assert.deepEqual(escape.location, { line: 2, column: 5, length: 4 });

  const unterminated = compile('x := 1\n<<< R"x(abc').errorMessages.errors[0];
  assert.deepEqual(unterminated.location, { line: 2, column: 5, length: 4 });

  // 跨行 raw string 之後的行號要正確
  const after = compile('<<< R"(a\n\nb)"\n<<< q').errorMessages.errors[0];
  assert.equal(after.error, Errors.IdentifierNotDefined);
  assert.deepEqual(after.location, { line: 4, column: 5, length: 1 });
});
