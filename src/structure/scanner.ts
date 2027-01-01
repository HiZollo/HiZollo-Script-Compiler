import { Token, Tokens } from '../constant/token';
import { rawStringDelimiter } from './string-literal';

type textIdType = string | -1;

const rawStringPrefix = new RegExp(rawStringDelimiter, 'y');

class Scanner {
  private source: string[] = [];
  private nextWord: textIdType = '';
  private linePosition: number = 0;
  private charPosition: number = 0;
  private currentLine: string = '';

  constructor() {}

  public init(): void {
    this.source = [];
    this.nextWord = '';
    this.linePosition = 0;
    this.charPosition = 0;
    this.currentLine = '';
  }

  public read(text: string): void {
    this.source = [...this.source, ...text.split(/\r?\n/g)];
  }

  // 將指標移至下一個字元的函式
  private advance(): void {
    // 往前移動一格
    this.charPosition++;

    // 如果還沒到行尾，回傳當下字元
    if (this.charPosition < this.currentLine.length) {
      this.nextWord = this.currentLine[this.charPosition]!;
      return;
    }

    // 如果已經到了檔案結尾，結束
    if (this.linePosition === this.source.length) {
      this.currentLine = '';
      this.nextWord = -1;
      return;
    }

    // 走到這代表 1. 已經到該行結尾 2. 這行不是最後一行
    // 將指標移動至下一行，如果下一行是空行那就繼續往下，直到碰到有東西
    do {
      const line = this.source[this.linePosition++];
      // 碰到 undefined 就代表走到底了，結束
      if (line === undefined) {
        this.charPosition = 0;
        this.currentLine = '';
        this.nextWord = -1;
        return;
      }

      this.currentLine = line;
    } while (!this.currentLine.length);

    // 重設指標位置至行首並讀取
    this.charPosition = 0;
    this.nextWord = this.currentLine[this.charPosition]!;
  }

  // 解析下一個 token 的函式
  public nextToken(): Token | null {
    // 這個 token 的值
    let tokenValue: string = '';

    while (true) {
      // 如果下個字是 -1，代表已到檔案結尾
      if (this.nextWord === -1) return null;

      const nowLine = this.linePosition;
      // 檢查是否為 Identifier
      if (typeof this.nextWord === 'string' && /[A-Za-z]/.test(this.nextWord)) {
        // 繼續往下讀取直到碰到非識別字可用字符
        do {
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === -1) break;
        } while (/[A-Za-z0-9]/.test(this.nextWord) && nowLine === this.linePosition);

        // R" 開頭為 raw string；分隔符號不合法時當成一般字串掃描，由 decodeStringLiteral 回報錯誤
        if (tokenValue === 'R' && this.nextWord === '"' && nowLine === this.linePosition) {
          const rawString = this.scanRawString();
          if (rawString) return rawString;
          continue;
        }

        // 回傳
        return this.makeToken(Tokens.Identifier, tokenValue);
      }
      // 檢查是否為數字
      if (typeof this.nextWord === 'string' && /\d+/.test(this.nextWord)) {
        // 讀取整數部分
        do {
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === -1) break;
        } while (/\d+/.test(this.nextWord) && nowLine === this.linePosition);

        // 檢查是否有小數點
        if (this.nextWord === '.') {
          tokenValue += this.nextWord; // 吃掉小數點
          this.advance();

          // 讀取小數部分
          // @ts-ignore
          while (this.nextWord !== -1 && /\d+/.test(this.nextWord) && nowLine === this.linePosition) {
            tokenValue += this.nextWord;
            this.advance();
          }
        }

        // 回傳
        return this.makeToken(Tokens.Number, tokenValue)
      }

      // 檢查
      switch(this.nextWord) {
        // . 開頭
        // 可能是忽略整數部分的小數
        case '.':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord !== -1 && /\d+/.test(this.nextWord)) {
            // 讀取小數部分
            // @ts-ignore
            while (this.nextWord !== -1 && /\d+/.test(this.nextWord) && nowLine === this.linePosition) {
              tokenValue += this.nextWord;
              this.advance();
            }
            return this.makeToken(Tokens.Number, tokenValue);
          }
          return this.makeToken(Tokens.ERROR, tokenValue);

        // : 開頭
        // 可能識別符：「:」Colon、「:=」Declare
        case ':':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '=') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.Declare, tokenValue);
          }
          return this.makeToken(Tokens.Colon, tokenValue);

        // = 開頭
        // 可能識別符：「=」Assign、「==」Equal
        case '=':
          tokenValue += this.nextWord;
          this.advance();
          if (this.nextWord === '=') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.Equal, tokenValue);
          }
          return this.makeToken(Tokens.Assign, tokenValue);

        // ! 開頭
        // 可能識別符：「!=」Inequal
        case '!':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '=') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.Inequal, tokenValue);
          }

          return this.makeToken(Tokens.ERROR, tokenValue);

        // < 開頭
        // 可能識別符：「<」LessThan、「<=」LessOrEqual、「<<<」Write、「<->」Swap、「<-」ReturnArrow
        case '<':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '=') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.LessOrEqual, tokenValue);
          }

          // @ts-ignore
          if (this.nextWord === '-') {
            tokenValue += this.nextWord;
            this.advance();
            if (this.nextWord === '>') {
              tokenValue += this.nextWord;
              this.advance();
              return this.makeToken(Tokens.Swap, tokenValue);
            }
            return this.makeToken(Tokens.ReturnArrow, tokenValue);
          }

          if (this.nextWord === '<') {
            tokenValue += this.nextWord;
            this.advance();
            if (this.nextWord === '<') {
              tokenValue += this.nextWord;
              this.advance();
              return this.makeToken(Tokens.Write, tokenValue);
            }
            return this.makeToken(Tokens.ERROR, tokenValue);
          }

          return this.makeToken(Tokens.LessThan, tokenValue);

        // > 開頭
        // 可能識別符：「>」GreaterThan、「>=」GreaterOrEqual、「>>>」Import
        case '>':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '=') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.GreaterOrEqual, tokenValue);
          }
          if (this.nextWord === '>') {
            tokenValue += this.nextWord;
            this.advance();
            if (this.nextWord === '>') {
              tokenValue += this.nextWord;
              this.advance();
              return this.makeToken(Tokens.Import, tokenValue);
            }
            return this.makeToken(Tokens.ERROR, tokenValue);
          }
          return this.makeToken(Tokens.GreaterThan, tokenValue);

        // " 開頭，為字串字面常數
        // 從雙引號開始，一路往下讀，不可換行，直到下一個雙引號
        case '"':
            tokenValue += this.nextWord;
            this.advance();
            // @ts-ignore
            while (this.nextWord !== -1 && nowLine === this.linePosition) {
              // 遇到跳脫字元 \ 就強制把下一個字吃進去
              // @ts-ignore
              if (this.nextWord === '\\') {
                tokenValue += this.nextWord;
                this.advance();
                if (this.nextWord !== -1 && nowLine === this.linePosition) {
                  tokenValue += this.nextWord;
                  this.advance();
                }
                continue;
              }

              // 結尾雙引號
              if (this.nextWord === '"') {
                tokenValue += this.nextWord;
                this.advance();
                return this.makeToken(Tokens.String, tokenValue);
              }

              // 一般字串內容
              tokenValue += this.nextWord;
              this.advance();
            }
            return this.makeToken(Tokens.ERROR, tokenValue);

        // + 開頭
        // 可能識別符：「+」Plus
        case '+':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Plus, tokenValue);

        // - 開頭
        // 可能識別符：「-」Minus、「->」Arrow
        case '-':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '>') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.Arrow, tokenValue);
          }
          return this.makeToken(Tokens.Minus, tokenValue);

        // * 開頭
        // 可能識別符：「*」Multiply
        case '*':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Multiply, tokenValue);

        // / 開頭
        // 可能識別符：「/」Divide
        case '/':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Divide, tokenValue);

        // % 開頭
        // 可能識別符：「%」Modulo
          case '%':
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.Modulo, tokenValue);

        // ^ 開頭
        // 可能識別符：「^」Power
        case '^':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Power, tokenValue);

        // { 開頭
        // 可能識別符：「{」LeftCurlyBracket
        case '{':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.LeftCurlyBracket, tokenValue);

        // } 開頭
        // 可能識別符：「}」RightCurlyBracket
        case '}':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.RightCurlyBracket, tokenValue);

        // [ 開頭
        // 可能識別符：「[」LeftSquareBracket
        case '[':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.LeftSquareBracket, tokenValue);

        // ] 開頭
        // 可能識別符：「]」RightSquareBracket
        case ']':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.RightSquareBracket, tokenValue);

        // ( 開頭
        // 可能識別符：「(」LeftBracket
        case '(':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.LeftBracket, tokenValue);

        // ) 開頭
        // 可能識別符：「)」RightBracket
        case ')':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.RightBracket, tokenValue);

        // ? 開頭
        // 可能識別符：「?」Question
        case '?':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Question, tokenValue);

        // , 開頭
        // 可能識別符：「,」Comma
        case ',':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Comma, tokenValue);

        case '&':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '&') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.LogicalAnd, tokenValue);
          }
          return this.makeToken(Tokens.ERROR, tokenValue);

        // | 開頭
        // 可能識別符：「|」Bar
        case '|':
          tokenValue += this.nextWord;
          this.advance();
          // @ts-ignore
          if (this.nextWord === '|') {
            tokenValue += this.nextWord;
            this.advance();
            return this.makeToken(Tokens.LogicalOr, tokenValue);
          }
          return this.makeToken(Tokens.Bar, tokenValue);

        // $ 開頭
        // 可能識別符：「$」Dollar
        case '$':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.Dollar, tokenValue);

        // @ 開頭
        // 可能識別符：「@」At
        case '@':
          tokenValue += this.nextWord;
          this.advance();
          return this.makeToken(Tokens.At, tokenValue);

        // '／;／# 開頭
        // 註解，直接拉到行末並宣成註解 Token，Parser 會將其忽略
        case "'": case ";": case "#":
          do {
            tokenValue += this.nextWord;
            this.advance();
            // @ts-ignore
            if (this.nextWord === -1) break;
          } while (nowLine === this.linePosition);
          return this.makeToken(Tokens.Comments, tokenValue);


        // 被略過的字元
        case ' ': case '\0': case '\t':
        case '\r': case '\n': case '':
          this.advance(); break;

        // 其他
        default:
          tokenValue = this.nextWord;
          this.advance();
          return this.makeToken(Tokens.ERROR, tokenValue);
      }

    }
  }

  // 讀取 C++ 風格的 raw string R"delim(...)delim"，可跨行；目前指標位於 R 後面的雙引號
  private scanRawString(): Token | null {
    rawStringPrefix.lastIndex = this.charPosition;
    const prefix = rawStringPrefix.exec(this.currentLine);
    if (!prefix) return null;

    const terminator = `)${prefix[1]}"`;
    let value = 'R' + prefix[0];
    let line = this.currentLine;
    let nextLineIndex = this.linePosition;
    let from = this.charPosition + prefix[0].length;

    // 終止符不含換行，逐行搜尋即可
    while (true) {
      const end = line.indexOf(terminator, from);
      if (end !== -1) {
        value += line.slice(from, end + terminator.length);
        this.currentLine = line;
        this.linePosition = nextLineIndex;
        this.charPosition = end + terminator.length - 1;
        this.advance();
        // shortcut: 跨行的 raw string 回報錯誤時欄位會是 0，之後若 token 記錄起點再改
        return this.makeToken(Tokens.String, value);
      }
      if (nextLineIndex === this.source.length) break;
      value += line.slice(from) + '\n';
      line = this.source[nextLineIndex++]!;
      from = 0;
    }

    // 沒有終止符：如同 C++ 吞掉檔案剩餘部分，錯誤標在 R"delim( 上
    this.charPosition += prefix[0].length;
    const token = this.makeToken(Tokens.String, 'R' + prefix[0]);
    this.linePosition = this.source.length;
    this.currentLine = '';
    this.nextWord = -1;
    return token;
  }

  private makeToken(token: Tokens, text: string): Token {
    return new Token(this, {
      token: token,
      left: this.linePosition,
      right: this.charPosition,
      value: text
    });
  }

  public getSource(): string[] {
    return [...this.source];
  }
}

export { Scanner }
