import assert from 'node:assert/strict';
import test from 'node:test';
import { assertContainsError, compile, compileAndRun, createCompiler, Errors } from '../helpers.js';

test('module preamble: #require resolves dependencies before the importing module', async () => {
  const compiler = createCompiler({
    includes: {
      Base: `code:globalThis.__baseLoadCount = (globalThis.__baseLoadCount ?? 0) + 1;

function baseLoadCount() {
  return globalThis.__baseLoadCount;
}

__hzs_export("Base", { baseLoadCount });`,

      Middle: `code:// #require "Base"
function middleLoadCount() {
  return baseLoadCount();
}

__hzs_export("Middle", { middleLoadCount });`,

      Feature: `code:

// Feature module metadata
// #require "Base"

// #require "Middle"
// #require "Base"

globalThis.__featureSnapshot = middleLoadCount();

function featureLoadCount() {
  return globalThis.__featureSnapshot;
}

__hzs_export("Feature", { featureLoadCount });`
    }
  });

  const result = await compileAndRun(`
>>> "Feature"
>>> "Base"

<<< featureLoadCount()
`, { compiler });

  assert.equal(result.stdout, '1');
});


test('module preamble: #noimport prevents explicit imports', () => {
  const compiler = createCompiler({
    includes: {
      Private: `code:// #noimport

function secret() {
  return "secret";
}

__hzs_export("Private", { secret });`
    }
  });

  const result = compile(`
>>> "Private"
`, compiler);

  assertContainsError(result, Errors.CantImportNoImportModule, '#noimport explicit import');
});


test('module preamble: #noimport modules can still be imported as dependencies', async () => {
  const compiler = createCompiler({
    includes: {
      Private: `code:// #noimport

function secret() {
  return "secret";
}

__hzs_export("Private", { secret });`,

      Public: `code:// #require "Private"

function reveal() {
  return secret();
}

__hzs_export("Public", { reveal });`
    }
  });

  const result = await compileAndRun(`
>>> "Public"

<<< reveal()
`, { compiler });

  assert.equal(result.stdout, 'secret');
});


test('module preamble: directives after the module body starts are ignored', async () => {
  const compiler = createCompiler({
    includes: {
      Feature: `code:function answer() {
  return 42;
}

// #require "Missing"

__hzs_export("Feature", { answer });`
    }
  });

  const result = await compileAndRun(`
>>> "Feature"

<<< answer()
`, { compiler });

  assert.equal(result.stdout, '42');
});


test('module preamble: #require reports missing dependencies', () => {
  const compiler = createCompiler({
    includes: {
      Feature: `code:// #require "Missing"

function answer() {
  return 42;
}

__hzs_export("Feature", { answer });`
    }
  });

  const result = compile(`
>>> "Feature"
`, compiler);

  assertContainsError(result, Errors.DependencyNotFound, '#require missing dependency');
  const error = result.errorMessages.errors.find(item => item.error === Errors.DependencyNotFound);
  assert.deepEqual(error.details.dependencyChain, ['Feature', 'Missing']);
});


test('module preamble: #require detects circular dependencies', () => {
  const compiler = createCompiler({
    includes: {
      A: `code:// #require "B"

function fromA() {
  return "A";
}`,

      B: `code:// #require "A"

function fromB() {
  return "B";
}`
    }
  });

  const result = compile(`
>>> "A"
`, compiler);

  assertContainsError(result, Errors.CircularDependency, '#require circular dependency');
  const error = result.errorMessages.errors.find(item => item.error === Errors.CircularDependency);
  assert.deepEqual(error.details.cycle, ['A', 'B', 'A']);
});

test('module preamble: #require detects implicit circular dependencies', () => {
  const compiler = createCompiler({
    includes: {
      A: `code:// #require "B"

function fromA() {
  return "A";
}`,
      B: `code:// #require "A"

function fromB() {
  return "B";
}`,
      C: `code:// #require "A"

function fromC() {
  return "C"
}`
    }
  });

  const result = compile(`
>>> "C"
`, compiler);

  assertContainsError(result, Errors.CircularDependency, '#require circular dependency'
  );
  const error = result.errorMessages.errors.find(item => item.error === Errors.CircularDependency);
  assert.deepEqual(error.details.cycle, ['A', 'B', 'A']);
});

test('module errors: each import reports failures with its own dependency chain', () => {
  const requires = name => `code:// #require "${name}"\n`;
  const report = (includes, source) => compile(source, createCompiler({ includes })).errorMessages.errors
    .map(({ error, location, details }) => [error, location.line, details?.dependencyChain ?? details?.cycle]);

  // 共用的依賴 C 失敗
  assert.deepEqual(
    report({ A: requires('C'), B: requires('C'), C: requires('Missing') }, '>>> "A"\n>>> "B"'),
    [
      [Errors.DependencyNotFound, 1, ['A', 'C', 'Missing']],
      [Errors.DependencyNotFound, 2, ['B', 'C', 'Missing']]
    ]
  );

  // 依賴找不到之後再直接引入同一個模組
  assert.deepEqual(
    report({ A: requires('Missing'), B: requires('Missing') }, '>>> "A"\n>>> "B"\n>>> "Missing"'),
    [
      [Errors.DependencyNotFound, 1, ['A', 'Missing']],
      [Errors.DependencyNotFound, 2, ['B', 'Missing']],
      [Errors.ModuleNotFound, 3, undefined]
    ]
  );

  // 循環依賴
  assert.deepEqual(
    report({ A: requires('B'), B: requires('A') }, '>>> "A"\n>>> "B"'),
    [
      [Errors.CircularDependency, 1, ['A', 'B', 'A']],
      [Errors.CircularDependency, 2, ['B', 'A', 'B']]
    ]
  );

  // 同一次引入中，共用的失敗依賴只回報一次
  assert.deepEqual(
    report({ A: 'code:// #require "B"\n// #require "C"\n', B: requires('Missing'), C: requires('Missing') }, '>>> "A"'),
    [[Errors.DependencyNotFound, 1, ['A', 'B', 'Missing']]]
  );
});

test('module import: module names are decoded as string literals', () => {
  const errorsOf = source => compile(source).errorMessages.errors.map(error => error.error);

  for (const literal of ['R"(Math)"', 'R"x(Math)x"', String.raw`"\x{4d}ath"`]) {
    assert.deepEqual(errorsOf(`>>> ${literal}\n<<< add(1, 2)`), [], literal);
  }

  assert.deepEqual(errorsOf('>>> "Math"\n>>> R"(Math)"'), [Errors.AlreadyImported]);
  assert.deepEqual(errorsOf('>>> R"(core)"'), [Errors.CantImportCoreModule]);

  for (const literal of [String.raw`"\q"`, 'R"(Math']) {
    assert.deepEqual(errorsOf(`>>> ${literal}`), [Errors.InvalidStringLiteral], literal);
  }
});
