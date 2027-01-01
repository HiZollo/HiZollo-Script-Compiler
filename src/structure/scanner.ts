import { Token, Tokens } from '../constant/token';
import { rawStringDelimiter } from './string-literal';

// 運算子與符號，由長到短比對（最長匹配）；不完整的多字元運算子為 ERROR
const operators = ([
  ['<<<', Tokens.Write], ['<->', Tokens.Swap], ['>>>', Tokens.Import],
  [':=', Tokens.Declare], ['==', Tokens.Equal], ['!=', Tokens.Inequal],
  ['<=', Tokens.LessOrEqual], ['<-', Tokens.ReturnArrow], ['<<', Tokens.ERROR],
  ['>=', Tokens.GreaterOrEqual], ['>>', Tokens.ERROR], ['->', Tokens.Arrow],
  ['&&', Tokens.LogicalAnd], ['||', Tokens.LogicalOr],
  [':', Tokens.Colon], ['=', Tokens.Assign], ['!', Tokens.ERROR], ['<', Tokens.LessThan], ['>', Tokens.GreaterThan],
  ['+', Tokens.Plus], ['-', Tokens.Minus], ['*', Tokens.Multiply], ['/', Tokens.Divide], ['%', Tokens.Modulo], ['^', Tokens.Power],
  ['{', Tokens.LeftCurlyBracket], ['}', Tokens.RightCurlyBracket], ['[', Tokens.LeftSquareBracket], [']', Tokens.RightSquareBracket],
  ['(', Tokens.LeftBracket], [')', Tokens.RightBracket],
  ['?', Tokens.Question], [',', Tokens.Comma], ['&', Tokens.ERROR], ['|', Tokens.Bar], ['$', Tokens.Dollar], ['@', Tokens.At],
] as const).slice().sort((a, b) => b[0].length - a[0].length);

const identifier = /[A-Za-z][A-Za-z0-9]*/y;
const number = /\d+(?:\.\d*)?|\.\d+/y;
const rawStringPrefix = new RegExp(rawStringDelimiter, 'y');

function matchAt(pattern: RegExp, text: string, index: number): string | null {
  pattern.lastIndex = index;
  return pattern.exec(text)?.[0] ?? null;
}

// 所有 token 都不跨行，只有 raw string 例外
class Scanner {
  private source: string[] = [];
  private line: number = 0;
  private column: number = 0;

  public init(): void {
    this.source = [];
    this.line = 0;
    this.column = 0;
  }

  public read(text: string): void {
    this.source = this.source.concat(text.split(/\r?\n/g));
  }

  public getSource(): readonly string[] {
    return this.source;
  }

  // 解析下一個 token，檔案結尾時回傳 null
  public nextToken(): Token | null {
    while (this.line < this.source.length) {
      const text = this.source[this.line]!;
      const char = text[this.column];

      if (char === undefined) {
        this.line++;
        this.column = 0;
      } else if (char === ' ' || char === '\t' || char === '\r' || char === '\0') {
        this.column++;
      } else {
        return this.scanToken(text, this.column, char);
      }
    }
    return null;
  }

  private scanToken(text: string, start: number, char: string): Token {
    const word = matchAt(identifier, text, start);
    if (word) {
      // R" 開頭為 raw string；分隔符號不合法時當成一般字串掃描，由 decodeStringLiteral 回報錯誤
      if (word === 'R' && text[start + 1] === '"') {
        return this.scanRawString(text, start) ?? this.scanString(text, start, start + 1);
      }
      return this.makeToken(Tokens.Identifier, text, start, start + word.length);
    }

    const numeral = matchAt(number, text, start);
    if (numeral) return this.makeToken(Tokens.Number, text, start, start + numeral.length);

    // 註解，直接拉到行末，Parser 會將其忽略
    if (char === "'" || char === ';' || char === '#') {
      return this.makeToken(Tokens.Comments, text, start, text.length);
    }

    if (char === '"') return this.scanString(text, start, start);

    for (const [operator, token] of operators) {
      if (text.startsWith(operator, start)) {
        return this.makeToken(token, text, start, start + operator.length);
      }
    }

    return this.makeToken(Tokens.ERROR, text, start, start + 1);
  }

  // 一般字串：到同一行的下一個未跳脫雙引號為止；沒有結尾時為 ERROR
  private scanString(text: string, start: number, quote: number): Token {
    for (let i = quote + 1; i < text.length; i++) {
      if (text[i] === '\\') i++;
      else if (text[i] === '"') return this.makeToken(Tokens.String, text, start, i + 1);
    }
    return this.makeToken(Tokens.ERROR, text, start, text.length);
  }

  // C++ 風格的 raw string R"delim(...)delim"，可跨行
  private scanRawString(text: string, start: number): Token | null {
    rawStringPrefix.lastIndex = start + 1;
    const prefix = rawStringPrefix.exec(text);
    if (!prefix) return null;

    const terminator = `)${prefix[1]}"`;
    const startLine = this.line;
    const contentStart = start + 1 + prefix[0].length;
    let value = text.slice(start, contentStart);
    let lineText = text;
    let from = contentStart;

    // 終止符不含換行，逐行搜尋即可
    for (let line = startLine; line < this.source.length; line++) {
      if (line > startLine) {
        value += '\n';
        lineText = this.source[line]!;
        from = 0;
      }
      const end = lineText.indexOf(terminator, from);
      if (end !== -1) {
        value += lineText.slice(from, end + terminator.length);
        this.line = line;
        this.column = end + terminator.length;
        return new Token({ token: Tokens.String, left: startLine + 1, right: start + value.length, value });
      }
      value += lineText.slice(from);
    }

    // 沒有終止符：如同 C++ 吞掉檔案剩餘部分，錯誤標在 R"delim( 上
    this.line = this.source.length;
    this.column = 0;
    return new Token({ token: Tokens.String, left: startLine + 1, right: contentStart, value: text.slice(start, contentStart) });
  }

  // 建立 [start, end) 的 token 並前進到 end；left 為行號，right 為結尾欄位
  private makeToken(token: Tokens, text: string, start: number, end: number): Token {
    this.column = end;
    return new Token({ token, left: this.line + 1, right: end, value: text.slice(start, end) });
  }
}

export { Scanner };
