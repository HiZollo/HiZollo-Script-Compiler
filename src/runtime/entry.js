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

  Object.assign(process.env, __HZS_ENV__);

  const vm = require('node:vm');

  delete require('node:os').setPriority;
  for (const key of ['kill', '_kill', '_debugProcess', '_debugEnd']) delete process[key];
  for (const key of ['require', 'module', 'exports', '__filename', '__dirname']) delete globalThis[key];
  send({ ready: true }, () => vm.runInThisContext(__HZS_USER_CODE__, { filename: '[worker eval]' }));
}
