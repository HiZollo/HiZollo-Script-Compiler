import { Tokens } from './constant/token';
import { Scanner } from './structure/scanner';
import type { ScannedToken } from './types/interfaces';

/** 將原始碼切成 token，包含註解與 ERROR；每個 token 只佔一行，跨行的 raw string 每行一個 */
export function tokenize(source: string): ScannedToken[] {
  const scanner = new Scanner();
  scanner.init();
  scanner.read(source);

  const lines = scanner.getSource();
  const tokens: ScannedToken[] = [];

  for (let scanned = scanner.nextToken(); scanned; scanned = scanner.nextToken()) {
    const { token, left, right, value } = scanned;
    const start = right - value.length;

    // 沒有結尾的 raw string 的 value 只有 R"delim(，實際上涵蓋檔案剩餘部分
    const unterminated = token === Tokens.String && !value.endsWith('"');
    const parts = unterminated
      ? [lines[left - 1]!.slice(start), ...lines.slice(left)]
      : value.split('\n');

    parts.forEach((part, i) => {
      // raw string 中的空行
      if (!part) return;
      tokens.push({ token, value: part, line: left + i, column: i ? 1 : start + 1, length: part.length });
    });
  }

  return tokens;
}
