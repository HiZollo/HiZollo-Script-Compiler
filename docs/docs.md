# 文件
## 目錄
- [Compiler](#Compiler)
- [ExecutionWorker](#ExecutionWorker)
- [ExecutionError](#ExecutionError)
- [ExecutionTimeoutError](#ExecutionTimeoutError)
- [ExecutionErrorCode](#ExecutionErrorCode)
- [ExecutionOutputExceededLimitError](#ExecutionOutputExceededLimitError)
- [Errors](#Errors)
- [Tokens](#Tokens)
- [tokenize](#tokenize)
- [類別定義](#類別定義)

## Compiler
### 說明
最主要的類別，會呼叫 `Scanner` 和 `Parser` 來對輸入的 HiZollo Script 程式進行解析和建碼。

### 建構子
```ts
const compiler = new Compiler(options: CompilerOptions)
```
- `options`: 一個 [`CompilerOptions`](#compileroptions) 物件

### 成員函式
- `compile(source: string)`：編譯給定的 HiZollo Script 程式碼。回傳一個 [`CompileResult`](#compileresult) 物件。

## ExecutionWorker
### 說明
一個以獨立 Node.js 子行程（啟用 [`--permission`](https://nodejs.org/api/permissions.html)，禁止讀寫檔案、網路、子行程與 worker）執行程式碼的類別，介面與 Worker 相近，可以設定程式執行時間上限，輔助安全執行編譯後的 HiZollo Script。這個子行程不會繼承宿主的環境變數，且工作目錄為宿主目前所在磁碟的根目錄。

完整功能需要 Node.js 26 以上。permission model 從 Node.js 25 起才會限制網路（`--allow-net`），在更舊的版本上仍然可以執行，但子行程會可以連網。

### 建構子
```ts
const ew = new ExecutionWorker(code: string)
```
- `code`: 要執行的程式。

### 成員函式
- `execute(options: `[`ExecuteOptions`](#executeoptions)`)`：執行程式。回傳一個 `Promise<ExecutionResult>` 表示成功結束。

## ExecutionError
### 說明
[`ExecutionWorker`](#executionworker) 拋出例外時的自訂類別，繼承了 [`Error`](https://nodejs.org/api/errors.html)。

### 屬性
- `message`：錯誤訊息，是一個字串
- `code`：錯誤代號，是一個 [`ExecutionErrorCode`](#executionerrorcode) 列舉

## ExecutionTimeoutError
### 說明
[`ExecutionWorker`](#executionworker) 超時時拋出的自訂例外類別，繼承了 [`ExecutionError`](#executionerror)。

### 屬性
- `maxExecutionTime`：數字，代表設定的時間上限。

## ExecutionOutputExceededLimitError
### 說明
[`ExecutionWorker`](#executionworker) 的 stdout 或是 stderr 輸出過長時拋出的自訂例外類別，繼承了 [`ExecutionError`](#executionerror)。

### 屬性
- `capture`：一個 [`ExecutionOutputCapture`](#executionoutputcapture) 物件。

## ExecutionErrorCode
一個表示 [`ExecutionWorker`](#executionworker) 例外狀態的代號列舉，內容如下：
- `WORKER_ERROR`：Worker 運行本身的錯誤
- `EXCEED_RUNTIME_LIMIT`：程式運行超過 ExecutionWorker 設定的時間上限
- `EXCEED_MEMORY_LIMIT`：程式使用資源超過 ExecutionWorker 設定的上限
- `EXCEED_STDOUT_LIMIT`：程式輸出的 stdout 超過 ExecutionWorker 設定的上限
- `EXCEED_STDERR_LIMIT`：程式輸出的 stderr 超過 ExecutionWorker 設定的上限

## Errors
一個表示錯誤內容的列舉，內容與對應中文敘述如下：
- `UnknownStatement`：未知敘述
- `CantImportCoreModule`：不能手動引入核心模組
- `AlreadyImported`：已經引入此模組
- `LateImport`：匯入敘述應該放在程式開頭
- `MissingModuleName`：遺漏模組名稱
- `ModuleNotFound`：找不到模組
- `ModuleLoadFailed`：載入模組時發生錯誤
- `CircularDependency`：模組有循環依賴
- `DependencyNotFound`：找不到模組依賴
- `MissingNumber`：遺漏數字
- `MissingString`：遺漏字串
- `MissingIdentifier`：遺漏識別字
- `IdentifierNotDefined`：變數未宣告
- `RedeclareIdentifier`：變數重複宣告
- `MissingLeftBracket`：遺漏左括號
- `MissingRightBracket`：遺漏右括號
- `MissingRightSquareBracket`：遺漏右中括號
- `MissingRightCurlyBracket`：遺漏右大括號
- `MissingAssignOperator`：遺漏指定運算符
- `MissingArrow`：遺漏箭頭
- `InappropriateBreakStatement`：跳出敘述只能出現在迴圈內
- `UnknownLoopSyntax`：未知的迴圈語法
- `UseDisabledModuleFunction`：使用被禁用的模組函數
- `FunctionNotDefined`：函式未宣告
- `OverloadNotFound`：找不到符合參數數量的函式重載
- `RedeclareFunction`：函式重複宣告
- `RedeclareParameter`：函數參數重複宣告
- `ReturnOutsideFunction`：返回敘述只能出現在函式內
- `InvalidReferenceArgument`：參考參數必須傳入已宣告的識別字
- `InvalidFunctionParameter`：函式參數宣告錯誤
- `InvalidAssignmentTarget`：無效的指定目標
- `MissingExpression`：遺漏運算式
- `InvalidStringLiteral`：無效的字串字面值
- `NestingTooDeep`：巢狀層數超過上限
- `ProgramTooComplex`：程式結構過於複雜，超出編譯器的處理能力

## Tokens
一個表示所有 Token 種類的列舉，請參考[原始碼](../src/constant/token.ts)。

## tokenize
```ts
tokenize(source: string): ScannedToken[]
```
將 HiZollo Script 原始碼切成 token，依出現順序回傳 [`ScannedToken`](#scannedtoken) 陣列，可以用來製作語法上色等工具。

- 只做詞法分析，不會檢查語法，也不會因為原始碼有錯誤而拋出例外。
- 結果包含註解（`Tokens.Comments`），不包含空白。
- 無法辨識的內容與沒有結尾的一般字串，種類為 `Tokens.ERROR`。
- 每個 token 只佔一行。跨行的 raw string 會拆成每行一個 `Tokens.String`，其中的空行沒有 token。沒有結尾的 raw string 會延伸到原始碼結尾。

## 類別定義

### CompilerOptions
一個物件，有以下的鍵值對：
- `includes`：[`PathMap`](#pathmap) 物件，必須包含 `core` 核心模組。
- `disabledFunctions`：`string[]`，列出被禁用的函式。可選，預設為 `[]`。
- `maxNestingDepth`：`number`，括號、運算子與區塊合計的最大巢狀層數，超過時回報 `NestingTooDeep` 並中止編譯。可選，預設為 `256`。

### PathMap
一個鍵值都為字串的物件，其鍵表示套件之名稱，值為套件程式之路徑或程式碼。有關套件之詳細敘述請看[此](./guide.md#模組)。

路徑形式的模組在編譯時透過 `process.getBuiltinModule('fs')` 讀取。在沒有這個 API 的環境（例如瀏覽器）中只能使用 `code:` 形式：路徑形式的模組會得到 `ModuleLoadFailed` 編譯錯誤，`core` 使用路徑形式則會讓 `compile` 拋出例外。

### CompileResult
一個物件，有以下的鍵值對：
- `errorCount`：編譯錯誤數量。
- `errorMessages`：編譯錯誤訊息，是一個 [`ErrorOutput`](#erroroutput) 物件。
- `build`：建碼，是一個 [`BuildResult`](#buildresult) 物件。

### BuildResult
一個物件，有以下的鍵值對：
- `full`：完整的建碼。在編譯錯誤數量不為 0 時不保證建碼可運作或運作結果符合預期。
- `partial`：除去模組和 runtime bootstraps 以外的建碼。

### ErrorOutput
一個物件，有以下的鍵值對：
- `textify`：格式化好的編譯錯誤訊息。
- `errors`：一個 [`CompileError`](#compileerror)`[]` 物件。

### CompileError
一個物件，有以下的鍵值對：
- `error`：[`Errors`](#errors) 列舉的值，對應到此錯誤編號。
- `errorText`：字串，對應到此錯誤中文敘述。
- `location`：一個 [`DiagnosticLocation`](#diagnosticlocation) 物件，表示錯誤在原始程式碼中的位置。
- `details`：額外的錯誤資訊。只有部分錯誤類型會包含此屬性，具體內容請參考 [`CompileErrorDetailsMap`](#compileerrordetailsmap)。

### DiagnosticLocation
一個物件，有以下的鍵值對：
- `line`：數字，行號，從 1 開始。
- `column`：數字，在該行的起始欄位，從 1 開始，以 UTF-16 code unit 計。
- `length`：數字，涵蓋的長度，以 UTF-16 code unit 計。

### ScannedToken
一個物件，包含 [`DiagnosticLocation`](#diagnosticlocation) 的所有鍵值對，以及：
- `token`：[`Tokens`](#tokens) 列舉的值，表示 token 的種類。
- `value`：字串，此 token 在原始碼中的文字。

### CompileErrorDetailsMap
依據錯誤類型（[`Errors`](#errors)）提供額外資訊，內容如下：
- `CircularDependency`：包含 `cycle`，是一個 `string[]`，表示循環依賴的模組路徑。
- `DependencyNotFound`：包含 `dependencyChain`，是一個 `string[]`，表示找不到依賴時的模組依賴路徑。
其他錯誤類型不包含 `details` 屬性，所以沒有對應的值。

### ExecutionOutputCapture
一個物件，有以下的鍵值對：
- `output`：字串，目前擷取到的輸出內容。
- `decoder`：[`StringDecoder`](https://nodejs.org/api/string_decoder.html) 物件，用於處理 UTF-8 輸出資料。
- `stopped`：布林值，表示是否停止擷取輸出。
- `exceeded`：布林值，表示是否超出擷取上限。
- `name`：字串，此串流的名稱。
- `code`：一個 [`ExecutionErrorCode`](#executionerrorcode) 所列舉的值，表示如果行為設置為 `'halt'` 的話串流超出上限要拋出的錯誤類型。
- `limit`：此串流的輸出上限長度，有上限會是一個數字，無上限則是 `undefined`。
- `onLimit`：一個 [`ExecutionOutputLimitBehavior`](#executionoutputlimitbehavior)
- `pending`：字串，尚未完成處理的輸出內容。
- `segments`：字串陣列，儲存已擷取的輸出片段。
- `segmentHead`：數字，表示循環輸出緩衝區目前的起始位置。

### ExecutionOutputLimitBehavior
用來指示 [`ExecutionWorker`](#executionworker) 輸出到達限制時採取的策略，可以是以下三種字串：
- `'halt'`：直接結束並拋出錯誤。
- `'stop'`：停止繼續輸出，但不會結束執行。
- `'roll'`：丟棄最舊的輸出，只保留最後面的字元剛剛好在上限。

### ExecutionOutputLimitOptions
一個物件，有以下的鍵值對：
- `maxOutputSize`：輸出的上限，單位是一個形素，也就是顯示出來佔一格字的東西。
- `onLimit`：超過上限時採取的行動，是一個 [`ExecutionOutputLimitBehavior`](#executionoutputlimitbehavior)。

### ExecuteOptions
一個物件，有以下的鍵值對：
- `maxExecutionTime`：此程式的最大執行時間，以毫秒計，從子行程開始執行程式時起算，不含 Node.js 啟動的時間。輸入 0 以下的數字來表示無限制。
- `resourceLimits`：可選。是一個物件，有以下的鍵值對：
  - `maxOldGenerationSizeMb`：數字，可選。
  - `maxYoungGenerationSizeMb`：數字，可選。
  - `stackSizeMb`：數字，可選。
- `stdout`：可選。控制 stdout 的輸出文字上限。是一個數字或是 [`ExecutionOutputLimitOptions`](#executionoutputlimitoptions)。是數字時，上限視作那個數字，超過上限採取的行動則是 `'stop'`。
- `stderr`：可選。控制 stderr 的輸出文字上限。是一個數字或是 [`ExecutionOutputLimitOptions`](#executionoutputlimitoptions)。是數字時，上限視作那個數字，超過上限採取的行動則是 `'stop'`。
- `argv`：可選。傳給底下程式的命令列參數，是一個字串陣列。
- `env`：可選。子行程的環境變數，是一個字串對字串的物件，預設為 `{}`（不繼承宿主的環境變數）。這些變數在 Node.js 啟動後才會設定，因此 `NODE_OPTIONS`、`LANG` 等只在啟動時讀取的變數不會生效；`TZ` 仍然有效。
- `permissions`：可選。開放給子行程的權限，是一個 [`ExecutionPermissions`](#executionpermissions) 物件。預設全部禁止。

### ExecutionPermissions
一個物件，有以下的鍵值對，各自對應 Node.js permission model 的參數：
- `net`：布林值，可選。對應 `--allow-net`，開放所有網路連線。無法限定主機或連接埠，開放後子行程也能連到宿主的 localhost 與內網。
- `fsRead`：字串陣列，可選。每個路徑對應一個 `--allow-fs-read`。相對路徑以宿主的工作目錄解析；`*` 代表全部；路徑結尾的 `*` 為萬用字元。
- `fsWrite`：字串陣列，可選。每個路徑對應一個 `--allow-fs-write`，規則同 `fsRead`。

permission model 會跟隨 symlink，因此授權路徑內的 symlink 可能讓子行程存取到授權範圍外的檔案。詳見 [Node.js 文件](https://nodejs.org/api/permissions.html)。

### ExecutionResult
一個物件，有以下的鍵值對：
- `stdout`：[`ExecutionWorker`](#executionworker) 執行後輸出到標準輸出的內容。
- `stderr`：ExecutionWorker 執行後輸出到標準錯誤的內容。
- `exitCode`：ExecutionWorker 執行的程式的結束狀態。
- `executionTime`：ExecutionWorker 執行程式的總運行時間，包含子行程啟動的時間。
- `outputLimitExceeded`：一個物件，有以下的鍵值對：
  - `stdout`：布林值，表示執行過程中，stdout 輸出超過了上限。
  - `stderr`：布林值，表示執行過程中，stderr 輸出超過了上限。
