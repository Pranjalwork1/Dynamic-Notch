const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawn, execFile } = require('child_process');
const { qrSvg } = require('./qr');

function getLanIp() {
  const nets = os.networkInterfaces();
  let fallback = '127.0.0.1';
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        if (/wi-?fi|wlan|ethernet/i.test(name)) return net.address;
        if (fallback === '127.0.0.1') fallback = net.address;
      }
    }
  }
  return fallback;
}

function encodeWsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.from([0x81, len]);
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrames(buf, onMsg, onClose) {
  let offset = 0;
  while (offset + 2 <= buf.length) {
    const b0 = buf[offset];
    const b1 = buf[offset + 1];
    const opcode = b0 & 0x0f;
    const masked = (b1 & 0x80) !== 0;
    let len = b1 & 0x7f;
    let pos = offset + 2;

    if (len === 126) {
      if (pos + 2 > buf.length) break;
      len = buf.readUInt16BE(pos);
      pos += 2;
    } else if (len === 127) {
      if (pos + 8 > buf.length) break;
      len = Number(buf.readBigUInt64BE(pos));
      pos += 8;
    }

    const maskLen = masked ? 4 : 0;
    if (pos + maskLen + len > buf.length) break;

    let payload = buf.subarray(pos + maskLen, pos + maskLen + len);
    if (masked) {
      const mask = buf.subarray(pos, pos + 4);
      const out = Buffer.allocUnsafe(len);
      for (let i = 0; i < len; i++) out[i] = payload[i] ^ mask[i & 3];
      payload = out;
    }

    offset = pos + maskLen + len;
    if (opcode === 0x8) {
      onClose();
      return buf.subarray(offset);
    }
    if (opcode === 0x1 || opcode === 0x2) {
      onMsg(payload.toString('utf8'));
    }
  }
  return buf.subarray(offset);
}

function createTrackpadManager({ appDir, desktopCapturer, screen, ipcMain, send }) {
  const phoneHtmlPath = path.join(appDir, 'renderer', 'phone-trackpad.html');
  const helperPath = path.join(appDir, 'helpers', 'trackpad.ps1');

  let server = null;
  let helper = null;
  let tunnel = null;
  let streaming = false;
  let screenLoopActive = false;
  let clients = new Set();

  let state = {
    running: false,
    mode: 'wifi', // 'wifi' | 'any'
    port: 0,
    token: '',
    url: '',
    qrSvg: '',
    connected: false,
    statusText: 'Stopped',
    tunnelUrl: '',
    error: ''
  };

  function getSnapshot() {
    return { ...state };
  }

  function broadcast() {
    if (typeof send === 'function') send('trackpad-state', getSnapshot());
  }

  function startHelper() {
    if (helper || process.platform !== 'win32' || !fs.existsSync(helperPath)) return;
    try {
      helper = spawn('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', helperPath
      ], { windowsHide: true, stdio: ['pipe', 'ignore', 'ignore'] });
      helper.on('exit', () => { helper = null; });
    } catch {
      helper = null;
    }
  }

  function stopHelper() {
    if (helper) {
      try { helper.kill(); } catch {}
      helper = null;
    }
  }

  function sendHelperLine(line) {
    if (!helper || !helper.stdin || helper.stdin.destroyed) return;
    try { helper.stdin.write(line + '\n'); } catch {}
  }

  function getNormalizedCursor() {
    if (!screen) return { cx: 0.5, cy: 0.5 };
    try {
      const pt = screen.getCursorScreenPoint();
      const disp = screen.getPrimaryDisplay();
      const b = (disp && disp.bounds) || { x: 0, y: 0, width: 1920, height: 1080 };
      const cx = Math.max(0, Math.min(1, (pt.x - b.x) / Math.max(1, b.width)));
      const cy = Math.max(0, Math.min(1, (pt.y - b.y) / Math.max(1, b.height)));
      return { cx, cy };
    } catch {
      return { cx: 0.5, cy: 0.5 };
    }
  }

  function sendToClients(text) {
    if (!clients.size) return;
    const frame = encodeWsFrame(text);
    for (const sock of clients) {
      try {
        if (!sock.destroyed && sock.writableLength < 384 * 1024) sock.write(frame);
      } catch {}
    }
  }

  function handlePhoneMsg(raw) {
    if (!raw) return;
    // Fast-path plain text protocol for ~0ms mouse/scroll latency
    const c0 = raw.charCodeAt(0);
    if (c0 !== 123 /* '{' */) {
      if (raw === 'S 1') { startScreenStream(); return; }
      if (raw === 'S 0') { stopScreenStream(); return; }
      if (c0 === 65 || c0 === 77 || c0 === 67 || c0 === 68 || c0 === 87 || c0 === 90 || c0 === 75 || c0 === 84) {
        sendHelperLine(raw);
        return;
      }
    }

    let msg;
    try { msg = JSON.parse(raw); } catch { return; }
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'move':
        sendHelperLine(`M ${Number(msg.dx) || 0} ${Number(msg.dy) || 0}`);
        if (streaming) {
          const { cx, cy } = getNormalizedCursor();
          sendToClients(`P ${cx.toFixed(4)} ${cy.toFixed(4)}`);
        }
        break;
      case 'click':
        sendHelperLine(`C ${msg.b === 'R' ? 'R' : 'L'}`);
        break;
      case 'drag':
        sendHelperLine(`D ${msg.on ? '1' : '0'}`);
        break;
      case 'scroll':
        sendHelperLine(`W ${Number(msg.dx) || 0} ${Number(msg.dy) || 0}`);
        break;
      case 'zoom':
        sendHelperLine(`Z ${Number(msg.dz) || 0}`);
        break;
      case 'key':
        if (typeof msg.k === 'string') sendHelperLine(`K ${msg.k.replace(/\s+/g, '')}`);
        break;
      case 'text':
        if (typeof msg.v === 'string' && msg.v.length <= 200) {
          sendHelperLine(`T ${msg.v.replace(/[\r\n]/g, ' ')}`);
        }
        break;
      case 'screen':
        if (msg.on) startScreenStream();
        else stopScreenStream();
        break;
    }
  }

  async function runScreenLoop() {
    if (screenLoopActive || !desktopCapturer) return;
    screenLoopActive = true;
    while (streaming && clients.size) {
      const t0 = Date.now();
      try {
        let capW = 1920, capH = 1080;
        if (screen) {
          const d = screen.getPrimaryDisplay();
          if (d && d.bounds) {
            const sf = d.scaleFactor || 1;
            capW = Math.max(1920, Math.round(d.bounds.width * sf));
            capH = Math.max(1080, Math.round(d.bounds.height * sf));
          }
        }
        const sources = await desktopCapturer.getSources({
          types: ['screen'],
          thumbnailSize: { width: capW, height: capH }
        });
        if (sources && sources[0] && sources[0].thumbnail && !sources[0].thumbnail.isEmpty()) {
          const jpeg = sources[0].thumbnail.toJPEG(92);
          const dataUrl = 'data:image/jpeg;base64,' + jpeg.toString('base64');
          sendToClients(JSON.stringify({ t: 'frame', d: dataUrl }));
        }
      } catch {}
      const elapsed = Date.now() - t0;
      const wait = Math.max(8, 33 - elapsed);
      await new Promise(r => setTimeout(r, wait));
    }
    screenLoopActive = false;
  }

  function startScreenStream() {
    streaming = true;
    runScreenLoop();
  }

  function stopScreenStream() {
    streaming = false;
  }

  function stopTunnel() {
    if (tunnel) {
      try { tunnel.kill(); } catch {}
      tunnel = null;
    }
    state.tunnelUrl = '';
  }

  function startTunnel() {
    stopTunnel();
    if (!state.port) return;
    state.statusText = 'Starting secure tunnel…';
    state.error = '';
    broadcast();
    try {
      tunnel = spawn('cloudflared', ['tunnel', '--url', `http://127.0.0.1:${state.port}`], {
        windowsHide: true, stdio: ['ignore', 'pipe', 'pipe']
      });
      const onData = chunk => {
        const txt = String(chunk || '');
        const m = txt.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
        if (m && !state.tunnelUrl) {
          state.tunnelUrl = m[0];
          state.url = `${state.tunnelUrl}/t/${state.token}`;
          state.qrSvg = qrSvg(state.url);
          state.statusText = state.connected ? 'Phone connected (any network)' : 'Waiting for your phone (any network)…';
          broadcast();
        }
      };
      tunnel.stdout.on('data', onData);
      tunnel.stderr.on('data', onData);
      tunnel.on('error', () => {
        state.mode = 'wifi';
        state.error = 'cloudflared not found — using Same Wi-Fi';
        const ip = getLanIp();
        state.url = `http://${ip}:${state.port}/t/${state.token}`;
        state.qrSvg = qrSvg(state.url);
        state.statusText = state.connected ? 'Phone connected (same Wi-Fi)' : 'Waiting for your phone (same Wi-Fi)…';
        broadcast();
      });
    } catch {
      state.mode = 'wifi';
      broadcast();
    }
  }

  async function start(mode) {
    if (mode === 'wifi' || mode === 'any') state.mode = mode;
    if (server) {
      if (state.mode === 'any' && !state.tunnelUrl) startTunnel();
      else if (state.mode === 'wifi') {
        stopTunnel();
        const ip = getLanIp();
        state.url = `http://${ip}:${state.port}/t/${state.token}`;
        state.qrSvg = qrSvg(state.url);
        state.statusText = state.connected ? 'Phone connected (same Wi-Fi)' : 'Waiting for your phone (same Wi-Fi)…';
        broadcast();
      }
      return getSnapshot();
    }

    state.token = crypto.randomBytes(12).toString('base64url').slice(0, 16);
    state.connected = false;
    state.error = '';

    server = http.createServer((req, res) => {
      const u = (req.url || '').split('?')[0];
      if (u === `/t/${state.token}` || u === `/t/${state.token}/`) {
        fs.readFile(phoneHtmlPath, 'utf8', (err, html) => {
          if (err) { res.writeHead(500); return res.end('Error loading trackpad'); }
          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
          res.end(html);
        });
        return;
      }
      if (u === '/t/manifest.json') {
        res.writeHead(200, { 'Content-Type': 'application/manifest+json' });
        res.end(JSON.stringify({
          name: 'Dynamic Notch Trackpad',
          short_name: 'Trackpad',
          start_url: `/t/${state.token}`,
          display: 'standalone',
          background_color: '#08090d',
          theme_color: '#08090d'
        }));
        return;
      }
      res.writeHead(404);
      res.end('Not found');
    });

    server.on('upgrade', (req, socket) => {
      try {
        const reqUrl = new URL(req.url || '/', 'http://localhost');
        if (reqUrl.pathname !== '/ws' || reqUrl.searchParams.get('t') !== state.token) {
          socket.destroy();
          return;
        }
        const key = req.headers['sec-websocket-key'];
        if (!key) { socket.destroy(); return; }
        const accept = crypto
          .createHash('sha1')
          .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
          .digest('base64');
        socket.write(
          'HTTP/1.1 101 Switching Protocols\r\n' +
          'Upgrade: websocket\r\n' +
          'Connection: Upgrade\r\n' +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
        );

        socket.setNoDelay(true);
        clients.add(socket);
        state.connected = true;
        state.statusText = state.mode === 'any' ? 'Phone connected (any network)' : 'Phone connected (same Wi-Fi)';
        broadcast();

        let carry = Buffer.alloc(0);
        socket.on('data', chunk => {
          carry = decodeWsFrames(
            Buffer.concat([carry, chunk]),
            handlePhoneMsg,
            () => { try { socket.end(); } catch {} }
          );
        });
        const cleanup = () => {
          clients.delete(socket);
          if (!clients.size) {
            stopScreenStream();
            state.connected = false;
            if (state.running) {
              state.statusText = state.mode === 'any' ? 'Waiting for your phone (any network)…' : 'Waiting for your phone (same Wi-Fi)…';
              broadcast();
            }
          }
        };
        socket.on('close', cleanup);
        socket.on('error', cleanup);
      } catch {
        try { socket.destroy(); } catch {}
      }
    });

    await new Promise(resolve => {
      server.once('error', () => {
        server.listen(0, '0.0.0.0', resolve);
      });
      server.listen(52700, '0.0.0.0', resolve);
    });

    const addr = server.address();
    state.port = typeof addr === 'object' && addr ? addr.port : 52700;
    state.running = true;
    startHelper();

    const ip = getLanIp();
    state.url = `http://${ip}:${state.port}/t/${state.token}`;
    state.qrSvg = qrSvg(state.url);
    state.statusText = 'Waiting for your phone (same Wi-Fi)…';
    broadcast();

    if (state.mode === 'any') startTunnel();
    return getSnapshot();
  }

  function stop() {
    stopScreenStream();
    stopTunnel();
    stopHelper();
    for (const sock of clients) {
      try { sock.destroy(); } catch {}
    }
    clients.clear();
    if (server) {
      try { server.close(); } catch {}
      server = null;
    }
    state = {
      running: false,
      mode: state.mode,
      port: 0,
      token: '',
      url: '',
      qrSvg: '',
      connected: false,
      statusText: 'Stopped',
      tunnelUrl: '',
      error: ''
    };
    broadcast();
    return getSnapshot();
  }

  function firewallHelp() {
    if (process.platform !== 'win32' || !state.port) return false;
    const ps = `Start-Process -FilePath 'netsh' -ArgumentList 'advfirewall firewall add rule name="Dynamic Notch Trackpad" dir=in action=allow protocol=TCP localport=${state.port}' -Verb RunAs -WindowStyle Hidden`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true }, () => {});
    return true;
  }

  function registerIpc() {
    ipcMain.handle('tp-get', () => getSnapshot());
    ipcMain.handle('tp-start', (_, mode) => start(mode));
    ipcMain.handle('tp-stop', () => stop());
    ipcMain.handle('tp-firewall', () => firewallHelp());
  }

  return { registerIpc, start, stop, getSnapshot };
}

module.exports = { getLanIp, createTrackpadManager };
