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

vm.runInThisContext(__HZS_USER_CODE__, { filename: '[worker eval]' });
