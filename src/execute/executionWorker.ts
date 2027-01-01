import { spawn } from 'node:child_process';
import { parse, resolve } from 'node:path';
import type { ExecutionPermissions, ExecuteOptions, ExecutionResult, ExecutionOutputLimitOptions } from '../types/interfaces';
import entryCodeTemplate from 'virtual:hzscript-entry';
import { ExecutionError, ExecutionErrorCode } from './executionError';
import { captureOutput, createOutputCapture, ExecutionOutputExceededLimitError, type ExecutionOutputCapture } from './outputCapture';

class ExecutionTimeoutError extends ExecutionError {
  constructor(public readonly maxExecutionTime: number) {
    super(`Execution exceeded the maximum execution time of ${maxExecutionTime}ms`, ExecutionErrorCode.EXCEED_RUNTIME_LIMIT);
  }
}

function makeEntry(code: string, env: Record<string, string>): string {
  // 一次取代完，避免 env 或程式碼的內容剛好含有另一個佔位符
  return entryCodeTemplate.replace(/__HZS_(ENV|USER_CODE)__/g, (_, name) => JSON.stringify(name === 'ENV' ? env : code));
}

const OOM_MESSAGE = 'JavaScript heap out of memory';

// 子行程的 cwd 是磁碟根目錄，所以相對路徑要先以宿主的 cwd 解析；'*' 代表全部，原樣保留
const toPermissionPath = (path: string) => path === '*' ? path : resolve(path);

function toPermissionFlags({ net, fsRead = [], fsWrite = [] }: ExecutionPermissions = {}): string[] {
  return [
    ...(net ? ['--allow-net'] : []),
    ...fsRead.map(path => `--allow-fs-read=${toPermissionPath(path)}`),
    ...fsWrite.map(path => `--allow-fs-write=${toPermissionPath(path)}`)
  ];
}

function toNodeFlags(limits: ExecuteOptions['resourceLimits'] = {}): string[] {
  const flags: string[] = [];
  if (limits.maxOldGenerationSizeMb) flags.push(`--max-old-space-size=${limits.maxOldGenerationSizeMb}`);
  if (limits.maxYoungGenerationSizeMb) flags.push(`--max-semi-space-size=${Math.max(1, Math.floor(limits.maxYoungGenerationSizeMb / 3))}`);
  if (limits.stackSizeMb) flags.push(`--stack-size=${Math.floor(limits.stackSizeMb * 1024)}`);
  return flags;
}

class ExecutionWorker {
  private code: string;

  constructor(code: string) {
    this.code = code;
  }

  execute(options: ExecuteOptions): Promise<ExecutionResult> {
    return new Promise((resolve, reject) => {
      const startTime = Date.now();

      function getOutputConfig(value: number | ExecutionOutputLimitOptions | undefined, name: string): Pick<ExecutionOutputCapture, 'limit' | 'onLimit'> {
        if (value === undefined) return { limit: undefined, onLimit: 'stop'};


        const maxOutputSize = typeof value === 'number' ? value : value.maxOutputSize;
        const onLimit = typeof value === 'number'
          ? 'stop'
          : value.onLimit ?? 'stop';

        if (onLimit !== 'halt' && onLimit !== 'stop' && onLimit !== 'roll') {
          throw new TypeError(`INVALID_${name.toUpperCase()}_LIMIT_BEHAVIOR`);
        }

        if (maxOutputSize < 0 || isNaN(maxOutputSize)) {
          return { limit: undefined, onLimit };
        }

        return { limit: Math.floor(maxOutputSize), onLimit };
      };

      const stdout = createOutputCapture({
        name: 'stdout',
        code: ExecutionErrorCode.EXCEED_STDOUT_LIMIT,
        ...getOutputConfig(options.stdout, 'stdout')
      })

      const stderr = createOutputCapture({
        name: 'stderr',
        code: ExecutionErrorCode.EXCEED_STDERR_LIMIT,
        ...getOutputConfig(options.stderr, 'stderr')
      })

      // --permission 下沒有任何 --allow-*：禁止讀寫檔案、網路、子行程、worker
      const child = spawn(process.execPath, ['--permission', ...toPermissionFlags(options.permissions), ...toNodeFlags(options.resourceLimits), '-', ...(options.argv ?? [])], {
        cwd: parse(process.cwd()).root,
        env: {}, // 使用者的 env 由 entry 在啟動後寫入，否則 NODE_OPTIONS 之類的變數可以解除沙箱
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
        windowsHide: true
      });

      let terminationRequested = false;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      let errorMessage: string | undefined;
      let outOfMemory = false;
      let stderrTail = '';

      function terminate(error: ExecutionError) {
        if (terminationRequested) return;
        terminationRequested = true;
        if (timeout) clearTimeout(timeout);
        reject(error);
        child.kill('SIGKILL');
      }

      function onHalt(target: ExecutionOutputCapture) {
        terminate(new ExecutionOutputExceededLimitError(target));
      }

      child.stdin!.on('error', () => {}); // 子行程提早結束時的 EPIPE
      child.stdin!.end(makeEntry(this.code, options.env ?? {}));

      child.stdout!.on('data', chunk => {
        if (!terminationRequested) captureOutput(stdout, chunk, onHalt);
      })

      child.stderr!.on('data', (chunk: Buffer) => {
        if (terminationRequested) return;
        // 保留尾端，讓跨 chunk 的訊息也找得到
        const text = stderrTail + chunk.toString('latin1');
        if (text.includes(OOM_MESSAGE)) outOfMemory = true;
        stderrTail = text.slice(-OOM_MESSAGE.length);
        captureOutput(stderr, chunk, onHalt);
      })

      child.on('message', (message: any) => {
        // 子行程開始執行使用者程式碼時才計時，不含 Node 的啟動時間
        if (message?.ready) {
          if (options.maxExecutionTime > 0 && !timeout && !terminationRequested) {
            timeout = setTimeout(() => {
              terminate(new ExecutionTimeoutError(options.maxExecutionTime));
            }, options.maxExecutionTime);
          }
          return;
        }
        errorMessage ??= String(message?.error);
      });

      child.once('error', (err: Error) => {
        terminate(new ExecutionError(err.message, ExecutionErrorCode.WORKER_ERROR));
      });

      child.once('close', (exitCode: number | null, signal: NodeJS.Signals | null) => {
        if (terminationRequested) return;
        if (timeout) clearTimeout(timeout);

        if (outOfMemory) {
          return reject(new ExecutionError('Execution exceeded the memory limit', ExecutionErrorCode.EXCEED_MEMORY_LIMIT));
        }
        if (errorMessage !== undefined) {
          return reject(new ExecutionError(errorMessage, ExecutionErrorCode.WORKER_ERROR));
        }
        if (exitCode === null) {
          return reject(new ExecutionError(`Execution terminated by ${signal}`, ExecutionErrorCode.WORKER_ERROR));
        }

        captureOutput(stdout, null, onHalt);
        captureOutput(stderr, null, onHalt);
        resolve({
          stdout: stdout.output,
          stderr: stderr.output,
          exitCode,
          executionTime: Date.now() - startTime,
          outputLimitExceeded: {
            stdout: stdout.exceeded,
            stderr: stderr.exceeded
          }
        });
      });

    });
  }

}

export type { ExecutionOutputCapture }
export { ExecutionError, ExecutionTimeoutError, ExecutionOutputExceededLimitError, ExecutionWorker, ExecutionErrorCode }
