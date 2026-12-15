// Real Electron smoke test: node_modules/.bin/electron --no-sandbox tests/smoke-main.js
const electron = require('electron');
if (typeof electron === 'string') {
  const { spawn } = require('child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electron.trim(), process.argv.slice(1), { env, stdio: 'inherit' });
  child.on('exit', code => process.exit(code ?? 0));
  return;
}
const { app, BrowserWindow } = electron;
const errors = [];
app.commandLine.appendSwitch('no-sandbox');
require('../main.js');
app.whenReady().then(() => setTimeout(async () => {
  const w = BrowserWindow.getAllWindows()[0];
  w.webContents.on('console-message', (_, lvl, msg) => { if (lvl >= 3) errors.push(msg); });
  const run = c => w.webContents.executeJavaScript(c);
  const out = {};
  out.collapsed = w.getBounds();
  out.api = await run('Object.keys(window.island).length');
  await run("window.__island.expand('notes')"); await new Promise(r => setTimeout(r, 800));
  out.expanded = w.getBounds(); out.focusable = w.isFocusable();
  out.tab = await run('window.__island.tab');
  out.state = await run('window.island.getState().then(s => s.dims)');
  await run('window.__island.collapse()'); await new Promise(r => setTimeout(r, 900));
  out.after = w.getBounds();
  const ok = out.api >= 10 && out.expanded.width > out.collapsed.width && out.focusable && out.tab === 'notes' && out.after.width === out.collapsed.width && errors.length === 0;
  console.log(JSON.stringify({ ok, out, errors }));
  app.exit(ok ? 0 : 1);
}, 3000));
