import assert from 'node:assert/strict';
import test from 'node:test';
import { compile, compileAndRun, createCompiler, CORE, ExecutionWorker } from '../helpers.js';

// runtime bootstrap（__hzs_invoke / __hzs_export）的行為：錯誤會經由 _panic 丟出，成為 ExecutionWorker 的 reject
const rejectsWith = (promise, code) => assert.rejects(promise, error => error.message === code);

test('runtime: calling an unknown module function', async () => {
  await rejectsWith(compileAndRun('<<< hello()'), 'MODULE_FUNCTION_NOT_FOUND');
});

test('runtime: Object.prototype names are not module functions', async () => {
  // 函式表以 Object.create(null) 建立，使用者碰不到原型鏈上的 constructor 等
  for (const call of ['constructor("return process")', 'toString()', 'hasOwnProperty(1)', 'valueOf()', '__proto__()']) {
    const result = compile(`<<< ${call}`);
    if (result.errorCount) continue; // 不是合法的識別字時，編譯期就擋下了
    await rejectsWith(new ExecutionWorker(result.build.full).execute({ maxExecutionTime: 3000 }), 'MODULE_FUNCTION_NOT_FOUND');
  }
});

test('runtime: exported non-function values cannot be called', async () => {
  const compiler = createCompiler({ includes: { Data: 'code:__hzs_export("Data", { answer: 42 });' } });
  await rejectsWith(compileAndRun('>>> "Data"\n<<< answer()', { compiler }), 'NOT_A_MODULE_FUNCTION');
});

test('runtime: disabled functions are also blocked at runtime', async () => {
  // 編譯期會回報 UseDisabledModuleFunction；即使 host 仍執行了 build，runtime 也會擋下
  const result = compile('>>> "Util"\n<<< choose(1)', createCompiler({ disabledFunctions: ['choose'] }));
  assert.equal(result.errorCount, 1);
  await rejectsWith(new ExecutionWorker(result.build.full).execute({ maxExecutionTime: 3000 }), 'MODULE_FUNCTION_DISABLED');
});

test('runtime: later module wins a function name collision and records a warning', async () => {
  const core = CORE.replace('function _end() {}', `function _end() {
  process.stdout.write("|" + JSON.stringify(globalThis.__hzs__.__warnings__.map(w => [w.code, w.data])));
}`);
  const compiler = createCompiler({
    includes: {
      core: `code:${core}`,
      A: 'code:__hzs_export("A", { same: () => "A" });',
      B: 'code:__hzs_export("B", { same: () => "B" });'
    }
  });

  const result = await compileAndRun('>>> "A"\n>>> "B"\n<<< same()', { compiler });
  assert.equal(result.stdout, 'B|' + JSON.stringify([['FUNCTION_COLLISION', { fn: 'same', oldNs: 'A', newNs: 'B' }]]));
});

test('runtime: user identifiers cannot reach runtime internals', async () => {
  // 識別字必須以英文字母開頭，_write、__hzs__ 這類名稱在編譯期就會被擋下
  for (const source of ['_write := 1', '__hzs__ := 1', '$_end := () (\n)']) {
    assert.ok(compile(source).errorCount > 0, source);
  }

  // 與 runtime 函式同名的合法名稱會加上前綴，不會覆蓋 runtime
  const result = await compileAndRun(`
write := 1
panic := 2
constructor := 3
$start := () (
  $<- 4
)
<<< write + panic + constructor + $start()
`);
  assert.equal(result.stdout, '10');
});
