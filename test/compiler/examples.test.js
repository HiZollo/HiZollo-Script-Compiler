import assert from 'node:assert/strict';
import test from 'node:test';
import { readdir, readFile } from 'node:fs/promises';
import { compileAndRun, createCompiler } from '../helpers.js';

const examplesDir = new URL('../../examples/', import.meta.url);

// 測試用的 Math 模組中 randomInt(a) 回傳 a，所以迴圈次數是固定的
const expected = {
  'assignment.hzs': '',
  'comments.hzs': 'I want to eat pineapple pizza',
  'declaration.hzs': '',
  'for.hzs': '1 2 3 4 5 6 7 8 9 10 \n',
  'function.hzs': '33',
  'if-else.hzs': '2 >= 1 !',
  'if-elseif-else.hzs': '1 == 1',
  'if.hzs': '',
  'import.hzs': '',
  'infinite-loop.hzs': 'Infinite Loop!\n',
  'logic-operators.hzs': 'a > b or b positive',
  'module-functions.hzs': '1 到 100 間的質數：' + [2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37, 41, 43, 47, 53, 59, 61, 67, 71, 73, 79, 83, 89, 97].map(n => `${n} `).join(''),
  'swap.hzs': '',
  'while.hzs': '',
  // 範例最後呼叫了不存在的 hello()，示範執行期錯誤
  'write.hzs': { rejects: 'MODULE_FUNCTION_NOT_FOUND' },
};

test('example: every bundled example has an expected output', async () => {
  const files = (await readdir(examplesDir)).filter(name => name.endsWith('.hzs')).sort();
  assert.deepEqual(files, Object.keys(expected).sort());
});

for (const [file, output] of Object.entries(expected)) {
  test(`example: ${file}`, async () => {
    const source = await readFile(new URL(file, examplesDir), 'utf8');
    const run = compileAndRun(source, { compiler: createCompiler() });

    if (typeof output === 'string') assert.equal((await run).stdout, output);
    else await assert.rejects(run, error => error.message === output.rejects);
  });
}
