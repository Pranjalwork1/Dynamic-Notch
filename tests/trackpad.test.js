const assert = require('assert');
const http = require('http');
const path = require('path');
const { qrSvg, buildMatrix } = require('../qr');
const { createTrackpadManager, getLanIp } = require('../trackpad');

// 1. QR matrix & SVG generation
const mat = buildMatrix('http://192.168.1.7:52700/t/k7Qm2xV9dE4pLsWn');
assert.ok(mat.length >= 21, 'valid QR matrix size');
const svg = qrSvg('http://192.168.1.7:52700/t/k7Qm2xV9dE4pLsWn');
assert.ok(svg.startsWith('<svg') && svg.includes('<path d="'), 'QR SVG output');

// 2. LAN IP helper
const ip = getLanIp();
assert.ok(typeof ip === 'string' && ip.length >= 7);

// 3. Trackpad server start / serve / stop
(async () => {
  const handlers = {};
  const ipcMain = {
    handle: (ch, fn) => { handlers[ch] = fn; },
    on: (ch, fn) => { handlers[ch] = fn; }
  };
  let lastState = null;
  const mgr = createTrackpadManager({
    appDir: path.join(__dirname, '..'),
    desktopCapturer: null,
    ipcMain,
    send: (_, d) => { lastState = d; }
  });
  mgr.registerIpc();

  const st = await handlers['tp-start']('wifi');
  assert.strictEqual(st.running, true);
  assert.ok(st.port > 0);
  assert.ok(st.url.includes(`/t/${st.token}`));
  assert.ok(st.qrSvg.startsWith('<svg'));
  assert.ok(lastState && lastState.running === true);

  // Fetch tokenized phone trackpad page
  const status = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${st.port}/t/${st.token}`, res => {
      let body = '';
      res.on('data', c => { body += c; });
      res.on('end', () => resolve({ code: res.statusCode, body }));
    }).on('error', reject);
  });
  assert.strictEqual(status.code, 200);
  assert.ok(status.body.includes('Apple-Style Trackpad'));

  // Wrong token returns 404
  const bad = await new Promise((resolve, reject) => {
    http.get(`http://127.0.0.1:${st.port}/t/wrongtoken`, res => {
      res.resume();
      resolve(res.statusCode);
    }).on('error', reject);
  });
  assert.strictEqual(bad, 404);

  const stopped = handlers['tp-stop']();
  assert.strictEqual(stopped.running, false);
  assert.strictEqual(stopped.url, '');
  console.log('trackpad.test.js: all assertions passed');
})();
