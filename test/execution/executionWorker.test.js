import assert from 'node:assert/strict';
import test from 'node:test';
import { createServer } from 'node:net';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';

import { ExecutionWorker, ExecutionError, ExecutionTimeoutError, ExecutionOutputExceededLimitError, ExecutionErrorCode } from '../helpers.js';

function execute(code, options = {}) {
  return new ExecutionWorker(code).execute({
    maxExecutionTime: 1000,
    ...options
  });
}

test('executionWorker: stdout', async () => {
  const result = await new ExecutionWorker(`process.stdout.write("hello");`)
    .execute({ maxExecutionTime: 1000 });

  assert.equal(result.stdout, 'hello');
  assert.equal(result.stderr, '');
  assert.equal(result.exitCode, 0);
});

test('executionWorker: stderr', async () => {
  const result = await new ExecutionWorker(`process.stderr.write("warning");`)
    .execute({ maxExecutionTime: 1000 });

  assert.equal(result.stderr, 'warning');
  assert.equal(result.exitCode, 0);
});

test('executionWorker: argv', async () => {
  const result = await new ExecutionWorker(`process.stdout.write(process.argv.slice(2).join(","));`)
    .execute({ maxExecutionTime: 1000, argv: ['foo', 'bar'] });

  assert.equal(result.stdout, 'foo,bar');
  assert.equal(result.exitCode, 0);
});

test('executionWorker: worker failures become ExecutionError', async () => {
  await assert.rejects(
    () => new ExecutionWorker(`throw new Error("boom");`).execute({ maxExecutionTime: 1000 }),
    error => error instanceof ExecutionError && error.code === ExecutionErrorCode.WORKER_ERROR && error.message.includes('boom')
  );
});

test('executionWorker rejects when execution exceeds the limit', async () => {
  await assert.rejects(
    () => new ExecutionWorker(`while (true) {}`).execute({ maxExecutionTime: 50 }),
    error => error instanceof ExecutionTimeoutError && error.code === ExecutionErrorCode.EXCEED_RUNTIME_LIMIT && error.maxExecutionTime === 50
  );
});

// --------------------------------------------------
// Sandbox
// --------------------------------------------------

test('executionWorker: entry internals are not visible to user code', async () => {
  const result = await execute(`process.stdout.write([typeof send, typeof vm, typeof process.send].join(","));`);

  assert.equal(result.stdout, 'undefined,undefined,undefined');
});

test('executionWorker: host environment variables are not inherited', async () => {
  process.env.HZS_TEST_SECRET = 'secret';
  try {
    const result = await execute(`process.stdout.write(String(process.env.HZS_TEST_SECRET));`);
    assert.equal(result.stdout, 'undefined');
  } finally {
    delete process.env.HZS_TEST_SECRET;
  }
});

test('executionWorker: env option is injected', async () => {
  const result = await execute(`process.stdout.write(process.env.FOO);`, { env: { FOO: 'bar' } });
  assert.equal(result.stdout, 'bar');
});

test('executionWorker: env cannot change how the child process starts', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hzs-'));
  try {
    const preload = join(directory, 'preload.cjs');
    await writeFile(preload, `process.stdout.write('preloaded,');`);
    const result = await execute(`
      let code = 'ok';
      try { process.getBuiltinModule('fs').readFileSync(${JSON.stringify(import.meta.filename)}); } catch (e) { code = e.code; }
      process.stdout.write(code);
    `, { env: { NODE_OPTIONS: `--allow-fs-read=* --require=${JSON.stringify(preload)}` } });
    assert.equal(result.stdout, 'ERR_ACCESS_DENIED');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('executionWorker: TZ in env sets the time zone', async () => {
  const code = `process.stdout.write(String(new Date(0).getHours()));`;
  assert.equal((await execute(code, { env: { TZ: 'Asia/Taipei' } })).stdout, '8');
  assert.equal((await execute(code, { env: { TZ: 'America/New_York' } })).stdout, '19');
});

test('executionWorker: env values are passed through verbatim', async () => {
  const env = { A: '__HZS_USER_CODE__', B: '__HZS_ENV__', C: `"'\`\${1}$&\\\n\u2028你😩` };
  const result = await execute(`process.stdout.write(JSON.stringify([process.env.A, process.env.B, process.env.C]));`, { env });
  assert.deepEqual(JSON.parse(result.stdout), Object.values(env));
});

test('executionWorker: filesystem, network and child processes are denied', async () => {
  const result = await execute(`
    const codes = [];
    const tryCode = fn => { try { fn(); codes.push('ok'); } catch (e) { codes.push(e.code); } };
    tryCode(() => process.getBuiltinModule('fs').readFileSync(${JSON.stringify(import.meta.filename)}));
    tryCode(() => process.getBuiltinModule('fs').writeFileSync('hzs-test.txt', 'x'));
    tryCode(() => process.getBuiltinModule('child_process').spawnSync(process.execPath));
    process.getBuiltinModule('net').connect(80, '127.0.0.1')
      .on('connect', () => process.stdout.write('connected'))
      .on('error', e => process.stdout.write(codes.join(',') + ',' + e.code + ',' + typeof require));
  `);
  assert.equal(result.stdout, 'ERR_ACCESS_DENIED,ERR_ACCESS_DENIED,ERR_ACCESS_DENIED,ERR_ACCESS_DENIED,undefined');
});

test('executionWorker: net permission allows connections', async () => {
  const server = createServer(socket => socket.end());
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const result = await execute(`
      process.getBuiltinModule('net').connect(${server.address().port}, '127.0.0.1')
        .on('connect', function () { process.stdout.write('connected'); this.destroy(); })
        .on('error', e => process.stdout.write(e.code));
    `, { permissions: { net: true } });
    assert.equal(result.stdout, 'connected');
  } finally {
    server.close();
  }
});

test('executionWorker: fs permissions only cover the granted paths', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'hzs-'));
  try {
    const result = await execute(`
      const fs = process.getBuiltinModule('fs');
      const codes = [];
      const tryCode = fn => { try { fn(); codes.push('ok'); } catch (e) { codes.push(e.code); } };
      tryCode(() => fs.readFileSync(${JSON.stringify(import.meta.filename)}));
      tryCode(() => fs.writeFileSync(${JSON.stringify(join(directory, 'out.txt'))}, 'x'));
      tryCode(() => fs.readFileSync(${JSON.stringify(join(import.meta.dirname, '..', 'helpers.js'))}));
      process.stdout.write(codes.join(','));
    `, {
      permissions: {
        fsRead: [relative(process.cwd(), import.meta.filename)],
        fsWrite: [directory]
      }
    });
    assert.equal(result.stdout, 'ok,ok,ERR_ACCESS_DENIED');
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test('executionWorker: APIs that reach other processes are removed', async () => {
  const result = await execute(`
    const os = process.getBuiltinModule('os');
    process.stdout.write([process.kill, process._kill, process._debugProcess, process._debugEnd, os.setPriority].map(v => typeof v).join(','));
  `);
  assert.equal(result.stdout, 'undefined,undefined,undefined,undefined,undefined');
});

test('executionWorker: exceeding the heap limit rejects with EXCEED_MEMORY_LIMIT', async () => {
  await assert.rejects(
    () => execute(`const a = []; while (true) a.push({ x: a.length });`, {
      maxExecutionTime: 10000,
      resourceLimits: { maxOldGenerationSizeMb: 16 }
    }),
    error => error instanceof ExecutionError && error.code === ExecutionErrorCode.EXCEED_MEMORY_LIMIT
  );
});

test('executionWorker: process.exit code is returned', async () => {
  const result = await execute(`process.exit(3);`);
  assert.equal(result.exitCode, 3);
});

// --------------------------------------------------
// Output limit: stop
// --------------------------------------------------

test('executionWorker: stdout stop truncates output at the grapheme limit', async () => {
  const result = await execute(`process.stdout.write("A你😩B");`, {
    stdout: {
      maxOutputSize: 3,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, 'A你😩');
  assert.equal(result.stderr, '');
  assert.equal(result.exitCode, 0);
  assert.equal(result.outputLimitExceeded.stdout, true);
});

test('executionWorker: output exactly at the limit is not exceeded', async () => {
  const result = await execute(`process.stdout.write("A你😩");`, {
    stdout: {
      maxOutputSize: 3,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, 'A你😩');
  assert.equal(result.outputLimitExceeded.stdout, false);
});

test('executionWorker: numeric output limit defaults to stop', async () => {
  const result = await execute(`process.stdout.write("abcdef");`, { stdout: 3 });

  assert.equal(result.stdout, 'abc');
  assert.equal(result.outputLimitExceeded.stdout, true);
});

test('executionWorker: stdout and stderr limits are independent', async () => {
  const result = await execute(`process.stdout.write("abcdef"); process.stderr.write("uvwxyz");`, {
    stdout: 2,
    stderr: {
      maxOutputSize: 3,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, 'ab');
  assert.equal(result.stderr, 'uvw');

  assert.equal(result.outputLimitExceeded.stdout, true);
  assert.equal(result.outputLimitExceeded.stderr, true);
});

test('executionWorker: zero output limit with stop', async () => {
  const result = await execute(`process.stdout.write("hello");`, {
    stdout: {
      maxOutputSize: 0,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, '');
  assert.equal(result.outputLimitExceeded.stdout, true);
});

// --------------------------------------------------
// Output limit: roll
// --------------------------------------------------

test('executionWorker: roll keeps the latest graphemes after multiple wraps', async () => {
  const result = await execute(`process.stdout.write("A你😩BC");`, {
    stdout: {
      maxOutputSize: 3,
      onLimit: 'roll'
    }
  });

  assert.equal(result.stdout, '😩BC');
  assert.equal(result.exitCode, 0);
  assert.equal(result.outputLimitExceeded.stdout, true);
});

test('executionWorker: roll does not mark output exceeded at the exact limit', async () => {
  const result = await execute(`process.stdout.write("A你😩");`, {
    stdout: {
      maxOutputSize: 3,
      onLimit: 'roll'
    }
  });

  assert.equal(result.stdout, 'A你😩');
  assert.equal(result.outputLimitExceeded.stdout, false);
});

test('executionWorker: zero output limit with roll', async () => {
  const result = await execute(`process.stdout.write("hello");`, {
    stdout: {
      maxOutputSize: 0,
      onLimit: 'roll'
    }
  });

  assert.equal(result.stdout, '');
  assert.equal(result.outputLimitExceeded.stdout, true);
});

// --------------------------------------------------
// Output limit: halt
// --------------------------------------------------

test('executionWorker: stdout halt rejects with ExecutionOutputExceededLimitError', async () => {
  await assert.rejects(
    () => execute(`
      process.stdout.write("overflow");
      setTimeout(() => process.stdout.write("later"), 500);
    `, {
      stdout: {
        maxOutputSize: 3,
        onLimit: 'halt'
      }
    }),
    error =>
      error instanceof ExecutionOutputExceededLimitError &&
      error.code === ExecutionErrorCode.EXCEED_STDOUT_LIMIT &&
      error.capture.name === 'stdout' &&
      error.capture.output === 'ove' &&
      error.capture.exceeded === true
  );

  await assert.rejects(
    () => execute(`
      process.stdout.write("overflow");
      setTimeout(() => process.stdout.write("later"), 500);
    `, {
      stdout: {
        maxOutputSize: 10,
        onLimit: 'halt'
      }
    }),
    error =>
      error instanceof ExecutionOutputExceededLimitError &&
      error.code === ExecutionErrorCode.EXCEED_STDOUT_LIMIT &&
      error.capture.name === 'stdout' &&
      error.capture.output === 'overflowla' &&
      error.capture.exceeded === true
  );
});

test('executionWorker: stderr halt rejects with the stderr error code', async () => {
  await assert.rejects(
    () => execute(`
      process.stderr.write("warning");
      setTimeout(() => {}, 500);
    `, {
      stderr: {
        maxOutputSize: 4,
        onLimit: 'halt'
      }
    }),
    error =>
      error instanceof ExecutionOutputExceededLimitError &&
      error.code === ExecutionErrorCode.EXCEED_STDERR_LIMIT &&
      error.capture.name === 'stderr' &&
      error.capture.output === 'warn' &&
      error.capture.exceeded === true
  );
});

// --------------------------------------------------
// Unicode and chunk boundaries
// --------------------------------------------------

test('executionWorker: StringDecoder handles UTF-8 characters split across chunks', async () => {
  const result = await execute(`
    process.stdout.write(Buffer.from([0xE4]));

    setTimeout(() => {
      process.stdout.write(Buffer.from([0xBD, 0xA0]));

      setTimeout(() => {
        process.stdout.write("!");
      }, 10);
    }, 10);
  `, {
    stdout: {
      maxOutputSize: 1,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, '你');
  assert.equal(result.outputLimitExceeded.stdout, true);
});

test('executionWorker: combining marks split across chunks remain one grapheme', async () => {
  const result = await execute(`
    process.stdout.write("e");

    setTimeout(() => {
      process.stdout.write("\\u0301!");
    }, 10);
  `, {
    stdout: {
      maxOutputSize: 1,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, 'e\u0301');
  assert.equal(result.outputLimitExceeded.stdout, true);
});

test('executionWorker: ZWJ emoji split across chunks remain one grapheme', async () => {
  const result = await execute(`
    process.stdout.write("👨‍");

    setTimeout(() => {
      process.stdout.write("👩‍👧‍👦!");
    }, 10);
  `, {
    stdout: {
      maxOutputSize: 1,
      onLimit: 'stop'
    }
  });

  assert.equal(result.stdout, '👨‍👩‍👧‍👦');
  assert.equal(result.outputLimitExceeded.stdout, true);
});

test('executionWorker: an overlong grapheme is clamped', async () => {
  const result = await execute(`process.stdout.write("a" + "\\u0301".repeat(100) + "b");`, { stdout: 5 });

  assert.equal(result.stdout, 'a' + '\u0301'.repeat(31) + 'b');
});

test('executionWorker: output ending in a force-committed grapheme is kept', async () => {
  const result = await execute(`process.stdout.write("a" + "\\u0301".repeat(100));`, { stdout: { maxOutputSize: 5, onLimit: 'roll' } });

  assert.equal(result.stdout, 'a' + '\u0301'.repeat(31));
});

test('executionWorker: combining mark flood cannot bypass the limit or stall the host', async () => {
  const started = Date.now();
  const result = await execute(`
    const marks = "\\u0301".repeat(200);
    for (let i = 0; i < 20000; i++) process.stdout.write(marks);
  `, {
    maxExecutionTime: 10000,
    stdout: { maxOutputSize: 1000, onLimit: 'roll' }
  });

  assert.ok(result.stdout.length > 0 && result.stdout.length <= 1000 * 32, `stdout length ${result.stdout.length}`);
  assert.ok(/^\u0301+$/.test(result.stdout));
  assert.ok(Date.now() - started < 3000, `took ${Date.now() - started}ms`);
});

// --------------------------------------------------
// Invalid options
// --------------------------------------------------

test('executionWorker: invalid output limit behavior is rejected', async () => {
  await assert.rejects(
    () => execute(`process.stdout.write("hello");`, {
      stdout: {
        maxOutputSize: 3,
        onLimit: 'invalid'
      }
    }),
    error => error instanceof TypeError && error.message === 'INVALID_STDOUT_LIMIT_BEHAVIOR'
  );

  await assert.rejects(
    () => execute(`process.stderr.write("hello");`, {
        stderr: {
          maxOutputSize: 3,
          onLimit: 'invalid'
        }
      }),
    error => error instanceof TypeError && error.message === 'INVALID_STDERR_LIMIT_BEHAVIOR'
  );
});
