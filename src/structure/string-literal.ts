// HZS 字串字面值採用 C++23（[lex.ccon]、[lex.string]）的跳脫規則，但不支援 \N{...}；char 視為 0x00–0xFF
const simpleEscapes: Record<string, string> = Object.assign(Object.create(null), {
  "'": "'", '"': '"', '?': '?', '\\': '\\',
  a: '\x07', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t', v: '\v'
});

const octal = /[0-7]{1,3}/y;
const hex = /[0-9A-Fa-f]+/y;
const ucn4 = /[0-9A-Fa-f]{4}/y;
const ucn8 = /[0-9A-Fa-f]{8}/y;
const delimitedOctal = /\{([0-7]+)\}/y;
const delimitedHex = /\{([0-9A-Fa-f]+)\}/y;

function matchAt(pattern: RegExp, text: string, index: number): RegExpExecArray | null {
  pattern.lastIndex = index;
  return pattern.exec(text);
}

function isUnicodeScalarValue(code: number): boolean {
  return code <= 0x10FFFF && (code < 0xD800 || code > 0xDFFF);
}

// C++23 [lex.string] 的 d-char：基本字元集中除了空白、括號、反斜線與控制字元外的字元，最多 16 個
const rawStringDelimiter = `"([A-Za-z0-9_{}\\[\\]#<>%:;.?*+\\-/^&|~!=,"']{0,16})\\(`;
const rawStringPrefix = new RegExp(`^R${rawStringDelimiter}`);

/** 解碼 raw string R"delim(...)delim"：內容不處理跳脫，單獨的 CR 視為換行 */
function decodeRawStringLiteral(raw: string): string | null {
  const prefix = rawStringPrefix.exec(raw);
  if (!prefix) return null;
  const terminator = `)${prefix[1]}"`;
  if (raw.length < prefix[0].length + terminator.length || !raw.endsWith(terminator)) return null;
  return raw.slice(prefix[0].length, raw.length - terminator.length).replace(/\r/g, '\n');
}

/** 將含雙引號的字串 token 解碼成實際值；不合法時回傳 null */
function decodeStringLiteral(raw: string): string | null {
  if (raw[0] === 'R') return decodeRawStringLiteral(raw);
  let result = '';

  for (let i = 1; i < raw.length - 1; i++) {
    const char = raw[i]!;

    // 單獨的 CR 在原始碼中是換行，字串內不可出現
    if (char === '\r') return null;
    if (char !== '\\') {
      result += char;
      continue;
    }

    const next = raw[++i]!;
    const simple = simpleEscapes[next];
    if (simple !== undefined) {
      result += simple;
      continue;
    }

    let match: RegExpExecArray | null;
    let base: number;
    if ((match = matchAt(octal, raw, i))) {
      base = 8;
      i += match[0].length - 1;
    } else if (next === 'o' && (match = matchAt(delimitedOctal, raw, i + 1))) {
      base = 8;
      i += match[0].length;
    } else if (next === 'x' && (match = matchAt(delimitedHex, raw, i + 1) ?? matchAt(hex, raw, i + 1))) {
      base = 16;
      i += match[0].length;
    } else if (next === 'u' || next === 'U') {
      match = next === 'U'
        ? matchAt(ucn8, raw, i + 1)
        : matchAt(delimitedHex, raw, i + 1) ?? matchAt(ucn4, raw, i + 1);
      if (!match) return null;
      const code = parseInt(match[1] ?? match[0], 16);
      if (!isUnicodeScalarValue(code)) return null;
      result += String.fromCodePoint(code);
      i += match[0].length;
      continue;
    } else {
      return null;
    }

    const code = parseInt(match[1] ?? match[0], base);
    if (code > 0xFF) return null;
    result += String.fromCharCode(code);
  }

  return result;
}

export { decodeStringLiteral, rawStringDelimiter };
