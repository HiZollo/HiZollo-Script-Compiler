// 包在區塊內，使用者程式碼看不到 send 等變數
{
  const send = process.send.bind(process);
  delete process.send;

  process.on('uncaughtException', e => {
    let message;
    try {
      message = String(e && e.message !== undefined ? e.message : e);
    } catch {
      message = 'Unknown error';
    }

    try {
      send({ error: message }, () => process.exit(1));
    } catch {
      process.exit(1);
    }
  });

  const vm = require('node:vm');

  // --permission 管不到這些會影響其他行程的 API
  delete require('node:os').setPriority;
  for (const key of ['kill', '_kill', '_debugProcess', '_debugEnd']) delete process[key];

  // 與 Worker eval 一致：使用者程式碼看不到 CJS 全域變數
  for (const key of ['require', 'module', 'exports', '__filename', '__dirname']) delete globalThis[key];

  // 通知宿主開始計時；確定訊息送出後才執行使用者程式碼
  send({ ready: true }, () => vm.runInThisContext(__HZS_USER_CODE__, { filename: '[worker eval]' }));
}
