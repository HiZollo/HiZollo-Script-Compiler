import assert from 'node:assert/strict';
import test from 'node:test';
import { assertContainsError, compile, createCompiler, Errors } from '../helpers.js';

const cases = [{
  name: 'UnknownStatement',
  source: '?',
  error: Errors.UnknownStatement
}, {
  name: 'CantImportCoreModule',
  source: '>>> "core"',
  error: Errors.CantImportCoreModule
}, {
  name: 'AlreadyImported',
  source: `
>>> "Math"
>>> "Math"
`,
  error: Errors.AlreadyImported
}, {
  name: 'LateImport',
  source: `
a := 1
>>> "Math"
`,
  error: Errors.LateImport
}, {
  name: 'MissingModuleName',
  source: '>>>',
  error: Errors.MissingModuleName
}, {
  name: 'ModuleNotFound',
  source: '>>> "MissingModule"',
  error: Errors.ModuleNotFound
}, {
  name: 'MissingIdentifier',
  source: `
a := 1
b := 2
a <->
`,
  error: Errors.MissingIdentifier
}, {
  name: 'IdentifierNotDefined',
  source: `
<<< missing
`,
  error: Errors.IdentifierNotDefined
}, {
  name: 'RedeclareIdentifier',
  source: `
a := 1
a := 2
`,
  error: Errors.RedeclareIdentifier
}, {
  name: 'MissingLeftBracketInIf',
  source: `
{ 1 == 1 } 1
`,
  error: Errors.MissingLeftBracket
}, {
  name: 'MissingLeftBracketInLoop',
  source: `
[ -> ] 1
`,
  error: Errors.MissingLeftBracket
}, {
  name: 'MissingLeftBracketInElse',
  source: `
{ 1 == 1 } () / 1
`,
  error: Errors.MissingLeftBracket
}, {
  name: 'MissingRightBracketInFunction',
  source: `
foo(1
`,
  error: Errors.MissingRightBracket
}, {
  name: 'MissingRightBracketInIf',
  source: `
{ 1 == 1 } (
<<< 1
`,
  error: Errors.MissingRightBracket
}, {
  name: 'MissingRightSquareBracket',
  source: '[i = 1 -> 2',
  error: Errors.MissingRightSquareBracket
}, {
  name: 'MissingRightCurlyBracketInIf',
  source: '{ 1 == 1',
  error: Errors.MissingRightCurlyBracket
}, {
  name: 'MissingAssignOperator',
  source: '[i -> 2] ()',
  error: Errors.MissingAssignOperator
}, {
  name: 'MissingArrow',
  source: '[i = 1] ()',
  error: Errors.MissingArrow
}, {
  name: 'InappropriateBreakStatement',
  source: '->',
  error: Errors.InappropriateBreakStatement
}, {
  name: 'UnknownLoopSyntax',
  source: '[1] ()',
  error: Errors.UnknownLoopSyntax
}, {
  name: 'UseDisabledModuleFunction',
  source: 'eval()',
  compiler: createCompiler({ disabledFunctions: ['eval'] }),
  error: Errors.UseDisabledModuleFunction
}, {
  name: 'FunctionNotDefined',
  source: '$missing()',
  error: Errors.FunctionNotDefined
}, {
  name: 'OverloadNotFound',
  source: `
$test := () ()
$test(1)
`,
  error: Errors.OverloadNotFound
}, {
  name: 'RedeclareFunction',
  source: '$test := () () $test := () ()',
  error: Errors.RedeclareFunction
}, {
  name: 'RedeclareParameter',
  source: '$test := (a, a) ()',
  error: Errors.RedeclareParameter
}, {
  name: 'ReturnOutsideFunction',
  source: '$ <- 1',
  error: Errors.ReturnOutsideFunction
}, {
  name: 'InvalidReferenceArgument',
  source: `
$test := (*a) ()
$test(1)
`,
  error: Errors.InvalidReferenceArgument
}, {
  name: 'InvalidFunctionParameter',
  source: '$test := (1) ()',
  error: Errors.InvalidFunctionParameter
}, {
  name: 'InvalidAssignmentTarget',
  source: '1=1',
  error: Errors.InvalidAssignmentTarget
}, {
  name: 'MissingExpression',
  source: '1+',
  error: Errors.MissingExpression
}, {
  name: 'InvalidStringLiteral: unknown escape',
  source: '<<< "\\q"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: backtick escape',
  source: '<<< "\\`"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: empty hex',
  source: '<<< "\\x"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: hex out of range',
  source: '<<< "\\x100"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: octal out of range',
  source: '<<< "\\777"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: digit 8',
  source: '<<< "\\8"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: short UCN',
  source: '<<< "\\u12"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: empty delimited',
  source: '<<< "\\u{}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: unterminated delimited',
  source: '<<< "\\u{12"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: delimited hex out of range',
  source: '<<< "\\x{100}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: delimited octal out of range',
  source: '<<< "\\o{400}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: non-octal digit in \\o',
  source: '<<< "\\o{8}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: \\o without braces',
  source: '<<< "\\o101"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: named character',
  source: '<<< "\\N{LATIN SMALL LETTER E}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: delimited surrogate',
  source: '<<< "\\u{D800}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: delimited above 10FFFF',
  source: '<<< "\\u{110000}"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: surrogate UCN',
  source: '<<< "\\uD800"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: UCN above 10FFFF',
  source: '<<< "\\U00110000"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: lone CR',
  source: '<<< "a\rb"',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: in function argument',
  source: '>>> "Util"\nx := choose("\\q")',
  error: Errors.InvalidStringLiteral
}, {
  name: 'InvalidStringLiteral: in return',
  source: '$f := () (\n  $ <- "\\q"\n)',
  error: Errors.InvalidStringLiteral
}, {
  name: 'NestingTooDeep: parentheses',
  source: `x := ${'('.repeat(1000)}1${')'.repeat(1000)}`,
  error: Errors.NestingTooDeep
}, {
  name: 'NestingTooDeep: unary chain',
  source: `x := ${'-'.repeat(20000)}1`,
  error: Errors.NestingTooDeep
}, {
  name: 'NestingTooDeep: blocks',
  source: '{1}(\n'.repeat(3000) + ')\n'.repeat(3000),
  error: Errors.NestingTooDeep
}, {
  name: 'NestingTooDeep: lowered maxNestingDepth',
  source: 'x := ((((1))))',
  compiler: createCompiler({ maxNestingDepth: 3 }),
  error: Errors.NestingTooDeep
}, {
  name: 'ProgramTooComplex: long binary chain',
  source: `x := 1${'+1'.repeat(50000)}`,
  error: Errors.ProgramTooComplex
}];

for (const item of cases) {
  test(`diagnostic: ${item.name}`, () => {
    const result = compile(item.source, item.compiler ?? createCompiler());
    assertContainsError(result, item.error, item.name);
  });
}

test('diagnostic: nesting within the default limit compiles', () => {
  const result = compile(`x := ${'('.repeat(200)}1${')'.repeat(200)}`);
  assert.equal(result.errorCount, 0, result.errorMessages.textify);
});

test('diagnostic: maxNestingDepth can be raised', () => {
  const source = `x := ${'('.repeat(300)}1${')'.repeat(300)}`;
  assert.equal(compile(source).errorCount, 1);
  assert.equal(compile(source, createCompiler({ maxNestingDepth: 400 })).errorCount, 0);
});
