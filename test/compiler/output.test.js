import assert from 'node:assert/strict';
import test from 'node:test';
import { createRequire } from 'node:module';
import { compile, createCompiler, CORE, esm } from '../helpers.js';

test('output: build.partial is the user program only', () => {
  const source = '>>> "Util"\nx := choose(1)\n<<< x';
  const result = compile(source);
  const { partial, full } = result.build;

  assert.equal(result.errorCount, 0);
  assert.ok(full.endsWith(partial), 'full ends with partial');
  assert.ok(partial.startsWith('_start();try{'), partial);
  assert.ok(!partial.includes('__hzs_export'), 'no module code in partial');
  assert.ok(full.includes('__hzs_export("Util"'), 'imported module code in full');

  // partial 不受模組的實作內容影響
  const other = createCompiler({ includes: { Util: 'code:function choose(x) { return x; }\n__hzs_export("Util", { choose });' } });
  assert.equal(other.compile(source).build.partial, partial);
});

test('output: textify format', () => {
  assert.equal(
    compile('x := 1\n<<< q').errorMessages.textify,
    '   2 <<< q\n****     ~ 變數未宣告\n'
  );

  // 多個錯誤依序輸出；行號超過 9 時縮排跟著調整
  const many = compile('<<< a\n'.repeat(10) + '<<< b').errorMessages.textify.split('\n');
  assert.equal(many[0], '   1 <<< a');
  assert.equal(many[18], '  10 <<< a');
  assert.equal(many[20], '  11 <<< b');
  assert.equal(many[21], '****     ~ 變數未宣告');

  // 帶有 details 的錯誤
  const cyclic = createCompiler({
    includes: {
      A: 'code:// #require "B"\n__hzs_export("A", {});',
      B: 'code:// #require "A"\n__hzs_export("B", {});'
    }
  });
  assert.equal(cyclic.compile('>>> "A"').errorMessages.textify, '   1 >>> "A"\n****     ~~~ 模組有循環依賴：A -> B -> A\n');
});

test('output: CommonJS build has the same API and output', async () => {
  const cjs = createRequire(import.meta.url)('../../dist/index.cjs');
  assert.deepEqual(Object.keys(cjs).sort(), Object.keys(esm).sort());

  const compiler = new cjs.Compiler({ includes: { core: `code:${CORE}` } });
  const result = compiler.compile('x := 40 + 2\n<<< x');
  assert.equal(result.errorCount, 0);
  assert.equal(result.build.full, new esm.Compiler({ includes: { core: `code:${CORE}` } }).compile('x := 40 + 2\n<<< x').build.full);

  const output = await new cjs.ExecutionWorker(result.build.full).execute({ maxExecutionTime: 3000 });
  assert.equal(output.stdout, '42');
});
