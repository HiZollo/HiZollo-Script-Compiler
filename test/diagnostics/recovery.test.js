import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, createCompiler, Errors } from '../helpers.js';

// 錯誤恢復：一個錯誤不應連鎖報出其他錯誤，但彼此獨立的錯誤都要回報
const cases = [
  ['if head missing expression', 'x := 1\n{ x == } (\n<<< x\n)', [Errors.MissingExpression]],
  ['for head missing upper bound', '[i = 1 -> ] (\n<<< i\n)', [Errors.MissingExpression]],
  ['for head missing assign', '[i 1 -> 3] (\n<<< i\n)', [Errors.MissingAssignOperator]],
  ['for head missing arrow still declares variable', '[i = 1 3] (\n<<< i\n)', [Errors.MissingArrow]],
  ['loop missing ] before block', '[i = 1 -> 3 (\n<<< i\n)', [Errors.MissingRightSquareBracket]],
  ['loop missing ( still parses the body', '[i = 1 -> 3]\n<<< i\n)', [Errors.MissingLeftBracket]],
  ['function missing ( still parses the body', '$f := (a)\n<<< a\n)\n<<< $f(1)', [Errors.MissingLeftBracket]],
  ['unclosed parenthesis', 'x := (1 +\n<<< x', [Errors.MissingExpression]],
  ['if head missing }', '{ 1 == 1 (\n<<< 1\n)', [Errors.MissingRightCurlyBracket]],
  ['unknown statements in a row', '@ @ @\n<<< 1', [Errors.UnknownStatement]],
  ['independent statements each report', 'x := @\ny := @\n<<< z', [Errors.MissingExpression, Errors.MissingExpression, Errors.IdentifierNotDefined]],
  ['semantic error does not hide later syntax error', '{ 1 == 1 } (\n<<< q', [Errors.IdentifierNotDefined, Errors.MissingRightBracket]],
  ['redeclared function body is still parsed', '$g := (a) (\n)\n$g := (b) (\n<<< b\n)', [Errors.RedeclareFunction]],
  ['duplicate parameter keeps other parameters', '$g := (a, a, b) (\n<<< b\n)', [Errors.RedeclareParameter]],
  ['break outside loop', '->|\n<<< 1', [Errors.InappropriateBreakStatement]],
  ['return outside function', '$<- 1 + 2\n<<< 1', [Errors.ReturnOutsideFunction]],
];

for (const [name, source, expected] of cases) {
  test(`recovery: ${name}`, () => {
    const result = compile(source);
    assert.deepEqual(result.errorMessages.errors.map(error => error.error), expected, result.errorMessages.textify);
  });
}

test('recovery: disabled module function call is parsed as a whole', () => {
  const result = compile('>>> "Util"\nchoose(1)\n<<< 1', createCompiler({ disabledFunctions: ['choose'] }));
  assert.deepEqual(result.errorMessages.errors.map(error => error.error), [Errors.UseDisabledModuleFunction], result.errorMessages.textify);
});
