const electron = require('electron');
if (typeof electron === 'string') {
  const { spawn } = require('child_process');
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  const child = spawn(electron.trim(), process.argv.slice(1), { env, stdio: 'inherit' });
  child.on('exit', code => process.exit(code ?? 0));
  return;
}
const { app, BrowserWindow, ipcMain, screen, Tray, Menu, nativeImage, globalShortcut, clipboard, powerSaveBlocker, session, shell, dialog, net, safeStorage, desktopCapturer } = electron;
const { spawn, execFile } = require('child_process');
const path = require('path'), os = require('os'), fs = require('fs'), crypto = require('crypto');
const L = require('./lib');
const Updates = require('./updater');
const Agents = require('./agents');
const { createHeyBuddyController } = require('./HeyBuddy/controller');
const { KeyStore } = require('./HeyBuddy/keyStore');
const { createWallpaperManager } = require('./wallpapers');
const { createTrackpadManager } = require('./trackpad');

if (!app.requestSingleInstanceLock()) app.quit();
app.setName('Dynamic Notch');
if (process.platform === 'win32' && !process.windowsStore && app.setAppUserModelId) {
  app.setAppUserModelId('com.pranjal.dynamicnotch');
}
try {
  const newDir = path.join(app.getPath('appData'), 'Dynamic Notch');
  const legacyDir1 = path.join(app.getPath('appData'), 'WINOTCH');
  const legacyDir2 = path.join(app.getPath('appData'), 'WinIsland');
  if (!fs.existsSync(newDir)) {
    if (fs.existsSync(legacyDir1)) app.setPath('userData', legacyDir1);
    else if (fs.existsSync(legacyDir2)) app.setPath('userData', legacyDir2);
    else app.setPath('userData', newDir);
  } else {
    app.setPath('userData', newDir);
  }
} catch {}

let tray, media, quitting = false, blockerId = null, clips = [], lastClip = '', prevCpu = os.cpus(), updater = null, update = { text: 'Updates are checked when the app starts', action: 'check', notes: '' }, sys = {};
let calSources = [], calData = new Map(), calErrors = new Map();   // connected calendar / reminders feeds and what they returned
const wins = new Map();   // BrowserWindow -> display id (one window per screen it is shown on)
const open = new Set();   // windows that are currently expanded
const shapes = new Map(), ignoring = new Map(), inside = new Map(), dwell = new Map();   // per window: island size, click-through state, pointer on the island, ticks the pointer has rested at the top edge
const hidden = new Set(); // windows whose notch is tucked away (they shrink to a thin hot strip at the top edge)
const cmdFile = path.join(os.tmpdir(), 'winisland-cmd.txt');
const helperDir = app.isPackaged ? path.join(process.resourcesPath, 'helpers') : path.join(__dirname, 'helpers');
const iconPath = path.join(__dirname, 'assets', 'icon.png');
const getWindowIcon = () => {
  const icoPath = path.join(__dirname, 'assets', 'icon.ico');
  const p = process.platform === 'win32' && fs.existsSync(icoPath) ? icoPath : iconPath;
  const img = nativeImage.createFromPath(p);
  if (img && typeof img.isEmpty === 'function' && img.isEmpty()) {
    const fallback = nativeImage.createFromPath(iconPath);
    return fallback && typeof fallback.isEmpty === 'function' && !fallback.isEmpty() ? fallback : iconPath;
  }
  return img || p;
};
const settingsPath = () => path.join(app.getPath('userData'), 'settings.json');
const notesPath = () => path.join(app.getPath('userData'), 'notes.html');
let settings = { ...L.DEFAULTS };

/* ---------- windows: one per target screen ---------- */
const allWins = () => [...wins.keys()].filter(w => !w.isDestroyed());
const leadWin = () => allWins().find(w => wins.get(w) === screen.getPrimaryDisplay().id) || allWins()[0];
const displayById = id => screen.getAllDisplays().find(d => d.id === id);
const targets = () => {
  const all = screen.getAllDisplays();
  return settings.display === 'all' ? all : [all.find(d => d.id === settings.display) || screen.getPrimaryDisplay()];
};
const displayList = () => [{ id: 'primary', label: 'Main display' }, { id: 'all', label: 'All displays' }, ...L.displayLabels(screen.getAllDisplays(), screen.getPrimaryDisplay().id)];
const payload = w => ({ settings, dims: (settings.layout === 'elongated' ? L.WIDE : L.DIMS)[settings.size], displays: displayList(), lead: w === leadWin(), update: update.text, updateAction: update.action, updateNotes: update.notes || '' });
const send = (ch, d) => allWins().forEach(w => w.webContents.send(ch, d));
const relay = (from, ch, d) => allWins().forEach(w => { if (w.webContents !== from) w.webContents.send(ch, d); });
let settingsWin = null, awakeT = null;
const settingsPayload = () => ({ ...payload(leadWin()), version: app.getVersion(), hooks: ['claude', 'cursor', 'codex', 'copilot', 'antigravity'] });
const broadcastSettings = () => { allWins().forEach(w => w.webContents.send('settings', payload(w))); if (settingsWin && !settingsWin.isDestroyed()) settingsWin.webContents.send('settings', settingsPayload()); };
const fit = w => { const d = w && !w.isDestroyed() && displayById(wins.get(w)); if (d) w.setBounds(L.windowBounds(d.bounds, settings.size, open.has(w), hidden.has(w), settings.layout)); };

function createWindow(d) {
  const tucked = !!settings.autoHide;   // the buddy rides along with the notch: tucked away when idle, back when you hover (the renderer starts tucked away too and un-tucks itself if something is going on)
  const w = new BrowserWindow({
    ...L.windowBounds(d.bounds, settings.size, false, tucked, settings.layout),
    frame: false, transparent: true, backgroundColor: '#00000000', alwaysOnTop: true, skipTaskbar: true, resizable: false,
    hasShadow: false, focusable: false, show: false, type: 'toolbar', icon: getWindowIcon(),
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  });
  wins.set(w, d.id); if (tucked) hidden.add(w);
  w.setAlwaysOnTop(true, 'screen-saver');
  w.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  w.once('ready-to-show', () => w.showInactive());
  w.webContents.on('will-navigate', e => e.preventDefault());
  w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  w.setIgnoreMouseEvents(true);   // click-through until the pointer is on the island (see pointerTick)
  w.on('closed', () => { wins.delete(w); open.delete(w); hidden.delete(w); shapes.delete(w); ignoring.delete(w); inside.delete(w); dwell.delete(w); });
  return w;
}
/* ---------- the transparent margin never blocks other apps ----------
   The window is bigger than the island (room for the spring), and a transparent window still swallows clicks. So the main process watches the cursor:
   on the island the window takes the mouse; anywhere else it is click-through. Tucked away, the window is only a trigger strip that never takes the mouse,
   and resting the pointer at the top-centre of the screen brings the notch back down. */
const REVEAL_TICKS = 3;
function setIgnore(w, v) { if (ignoring.get(w) === v) return; ignoring.set(w, v); w.setIgnoreMouseEvents(v); }
function pointerTick() {
  let pt; try { pt = screen.getCursorScreenPoint(); } catch { return; }
  for (const w of allWins()) {
    const d = displayById(wins.get(w)); if (!d) continue;
    if (hidden.has(w) && !open.has(w)) {
      setIgnore(w, true);
      const n = L.inHotZone(d.bounds, pt) ? (dwell.get(w) || 0) + 1 : 0; dwell.set(w, n);
      if (n === REVEAL_TICKS) { inside.set(w, true); w.webContents.send('pointer', true); }   // once it comes down, the normal enter/leave tracking takes over
      continue;
    }
    dwell.set(w, 0);
    const on = L.shapeHit(w.getBounds(), shapes.get(w), pt, open.has(w));
    setIgnore(w, !on);
    if (on !== !!inside.get(w)) { inside.set(w, on); w.webContents.send('pointer', on); }
  }
}
function syncWindows() {
  const want = targets(), ids = new Set(want.map(d => d.id));
  for (const [w, id] of [...wins]) if (w.isDestroyed() || !ids.has(id)) { wins.delete(w); open.delete(w); hidden.delete(w); if (!w.isDestroyed()) w.destroy(); }
  const have = new Set(wins.values());
  want.forEach(d => { if (!have.has(d.id)) createWindow(d); });
  allWins().forEach(fit);
}
// Global shortcuts open the island on the screen where the cursor is.
function openOn(tab) {
  if (tab === 'settings') { openSettingsWindow(); return; }   // Settings is its own window now
  const near = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const w = allWins().find(x => wins.get(x) === near.id) || leadWin();
  if (!w) return;
  open.add(w); hidden.delete(w); shapes.delete(w); fit(w); w.setFocusable(true);
  if (w.setSkipTaskbar) {
    w.setSkipTaskbar(true);
    setTimeout(() => { if (!w.isDestroyed() && w.setSkipTaskbar) w.setSkipTaskbar(true); }, 50);
  }
  w.webContents.send('goto', tab);
}

/* ---------- the Settings window (opened from the gear in the notch, the tray menu or Ctrl+Alt+G) ---------- */
function openSettingsWindow(page) {
  if (settingsWin && !settingsWin.isDestroyed()) { if (settingsWin.isMinimized()) settingsWin.restore(); settingsWin.show(); settingsWin.focus(); if (page) settingsWin.webContents.send('settings-page', page); return; }
  const lead = leadWin(), d = (lead && displayById(wins.get(lead))) || screen.getPrimaryDisplay(), W = 1000, H = 720;
  const wa = d.workArea || d.bounds; const w = Math.min(W, wa.width - 40), h = Math.min(H, wa.height - 40);
  const winIcon = getWindowIcon();
  settingsWin = new BrowserWindow({
    x: Math.round(wa.x + (wa.width - w) / 2), y: Math.round(wa.y + (wa.height - h) / 2), width: w, height: h, minWidth: 760, minHeight: 520,
    frame: false, backgroundColor: '#1c1c1e', show: false, title: 'Dynamic Notch Settings', icon: winIcon,
    webPreferences: { preload: path.join(__dirname, 'settings', 'preload.js') }
  });
  const win = settingsWin;
  if (win.setIcon) win.setIcon(winIcon);
  win.setMenuBarVisibility(false);
  win.loadFile(path.join(__dirname, 'settings', 'settings.html'), page ? { hash: page } : undefined);
  win.once('ready-to-show', () => { if (win.setIcon) win.setIcon(winIcon); win.show(); win.focus(); });
  win.webContents.on('will-navigate', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('closed', () => { if (settingsWin === win) settingsWin = null; });
}
ipcMain.on('open-settings', (_, page) => openSettingsWindow(typeof page === 'string' ? page : undefined));
ipcMain.handle('settings-get', () => settingsPayload());
ipcMain.on('settings-win', (e, cmd) => { const w = BrowserWindow.fromWebContents(e.sender); if (!w || w !== settingsWin) return; if (cmd === 'min') w.minimize(); else if (cmd === 'max') (w.isMaximized() ? w.unmaximize() : w.maximize()); else if (cmd === 'close') w.close(); });
ipcMain.on('copy-hook', (_, name) => { if (['claude', 'cursor', 'codex', 'copilot', 'antigravity'].includes(name)) clipboard.writeText(hookCommand(name)); });
ipcMain.on('open-startup-settings', () => { Promise.resolve(shell.openExternal('ms-settings:startupapps')).catch(() => {}); });

/* ---------- settings ---------- */
function loadSettings() { try { settings = L.cleanSettings(JSON.parse(fs.readFileSync(settingsPath(), 'utf8'))); } catch {} }
// A slider in the Settings window sends many changes a second: write once it settles, and replace the file in one step so it can never be half-written.
let saveT = null;
function saveSettingsNow() { clearTimeout(saveT); saveT = null; try { const f = settingsPath(); fs.writeFileSync(f + '.tmp', JSON.stringify(settings)); fs.renameSync(f + '.tmp', f); } catch {} }
function saveSettingsSoon() { clearTimeout(saveT); saveT = setTimeout(saveSettingsNow, 150); }
function applySettings() {
  saveSettingsSoon();
  if (app.isPackaged) app.setLoginItemSettings({ openAtLogin: settings.openAtLogin });
  if (settings.keepAwake && blockerId === null) blockerId = powerSaveBlocker.start('prevent-display-sleep');
  if (!settings.keepAwake && blockerId !== null) { powerSaveBlocker.stop(blockerId); blockerId = null; }
  clearTimeout(awakeT);   // "Keep Awake duration": switch itself off after the chosen time
  if (settings.keepAwake && settings.awakeFor > 0) awakeT = setTimeout(() => { settings.keepAwake = false; applySettings(); send('alert', 'Keep awake ended'); }, settings.awakeFor * 60000);
  syncWindows();
  broadcastSettings();
  buildTrayMenu();
}

/* ---------- helpers: media (all players), system levels ---------- */
const mediaIconCache = new Map(), mediaIconPending = new Set();
let lastMediaMsg = null;
function attachMediaIcons(m) {
  if (!m || !Array.isArray(m.sessions)) return m;
  let need = false;
  const sessions = m.sessions.map(s => {
    if (!s || typeof s.id !== 'string' || !s.id) return s;
    const cached = mediaIconCache.get(s.id);
    if (cached === undefined) { need = true; resolveMediaAppIcon(s.id); }
    return cached ? { ...s, icon: cached } : s;
  });
  return need || sessions.some((s, i) => s !== m.sessions[i]) ? { ...m, sessions } : m;
}
function resolveMediaAppIcon(id) {
  if (!id || mediaIconCache.has(id) || mediaIconPending.has(id)) return;
  if (typeof app.getFileIcon !== 'function') { mediaIconCache.set(id, ''); return; }
  mediaIconPending.add(id);
  const done = icon => {
    mediaIconPending.delete(id);
    mediaIconCache.set(id, icon || '');
    if (icon && lastMediaMsg) send('media', attachMediaIcons(lastMediaMsg));
  };
  if (appsCache) {
    const stem = path.basename(id, path.extname(id)).toLowerCase();
    const label = L.appName(id).toLowerCase();
    const hit = appsCache.find(a => a.icon && (path.basename(a.target, path.extname(a.target)).toLowerCase() === stem || a.name.toLowerCase() === label));
    if (hit) return done(hit.icon);
  }
  const safeStem = path.basename(id, path.extname(id)).replace(/[^\w.\-]/g, '');
  if (!safeStem) return done('');
  const ps = `$n='${safeStem}';$p=(Get-Process -Name $n -EA 0|Where-Object{$_.Path}|Select-Object -First 1 -Expand Path);if(-not $p){$p=(Get-ItemProperty "HKLM:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$n.exe" -EA 0).'(default)'};if(-not $p){$p=(Get-ItemProperty "HKCU:\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\App Paths\\$n.exe" -EA 0).'(default)'};if($p){Write-Output $p}`;
  execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 4000 }, async (err, out) => {
    const exe = !err && String(out || '').trim().split(/\r?\n/)[0];
    if (exe && fs.existsSync(exe)) {
      try {
        const img = await app.getFileIcon(exe, { size: 'large' });
        if (img && (!img.isEmpty || !img.isEmpty())) return done(img.toDataURL());
      } catch {}
    }
    done('');
  });
}
function startMedia() {
  media = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'media.ps1'), '-CmdFile', cmdFile], { windowsHide: true });
  let buf = '';
  media.stdout.on('data', d => {
    buf += d.toString();
    let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      try { lastMediaMsg = JSON.parse(line); send('media', attachMediaIcons(lastMediaMsg)); } catch {}
    }
  });
  media.on('error', () => {});
  media.on('exit', () => { if (!quitting) setTimeout(startMedia, 3000); });
}

function pollWifi() {
  execFile('netsh', ['wlan', 'show', 'interfaces'], { windowsHide: true }, (err, out) => {
    const ssid = /^\s*SSID\s*:\s*(.+)$/m.exec(out || ''), sig = /Signal\s*:\s*(\d+)%/.exec(out || '');
    send('wifi', ssid ? { ssid: ssid[1].trim(), signal: sig ? +sig[1] : 0 } : null);
  });
}
let prevNet = null, netRate = null;
function pollNet() {   // bytes received/sent since boot, from `netstat -e`; the difference is the speed
  execFile('netstat', ['-e'], { windowsHide: true }, (err, out) => {
    const m = /Bytes\s+(\d+)\s+(\d+)/.exec(out || ''); if (err || !m) return;
    const now = Date.now(), cur = { rx: +m[1], tx: +m[2], t: now };
    if (prevNet && now > prevNet.t) { const dt = (now - prevNet.t) / 1000; netRate = { down: Math.max(0, (cur.rx - prevNet.rx) / dt), up: Math.max(0, (cur.tx - prevNet.tx) / dt) }; }
    prevNet = cur;
  });
}
function pollStats() {
  pollNet();
  const cur = os.cpus(), cpu = L.cpuPercent(prevCpu, cur); prevCpu = cur;
  const mem = Math.round((1 - os.freemem() / os.totalmem()) * 100);
  let disk = null;
  try { const s = fs.statfsSync(process.env.SystemDrive ? process.env.SystemDrive + '\\' : '/'); disk = { free: s.bavail * s.bsize, total: s.blocks * s.bsize }; } catch {}
  send('stats', { cpu, mem, disk, net: netRate });
}
let lastImgHash = '';
function pollClipboard() {
  try {
    if (clipboard.availableFormats().some(f => /exclude/i.test(f))) return; // password managers flag secrets this way
    const t = clipboard.readText();
    if (t && t !== lastClip) {
      lastClip = t;
      const n = L.pushClip(clips, t);
      if (n !== clips) { clips = n; send('clips', clips); }
    } else if (!t && clipboard.availableFormats().some(f => f.includes('image'))) {
      const img = clipboard.readImage();
      if (!img.isEmpty()) {
        const png = img.toPNG();
        const hash = crypto.createHash('md5').update(png).digest('hex');
        if (hash !== lastImgHash) {
          lastImgHash = hash;
          const tmp = path.join(os.tmpdir(), `dn_ocr_${Date.now()}.png`);
          fs.writeFileSync(tmp, png);
          const ocrScript = `Add-Type -AssemblyName System.Drawing; [Windows.Media.Ocr.OcrEngine, Windows.Foundation.UniversalApiContract, ContentType = WindowsRuntime] | Out-Null; $lang = [Windows.Globalization.Language]::new('en-US'); $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromLanguage($lang); if (-not $engine) { $engine = [Windows.Media.Ocr.OcrEngine]::TryCreateFromUserProfileLanguages() }; $file = [Windows.Storage.StorageFile]::GetFileFromPathAsync('${tmp.replace(/'/g, "''")}').GetAwaiter().GetResult(); $stream = $file.OpenAsync([Windows.Storage.FileAccessMode]::Read).GetAwaiter().GetResult(); $decoder = [Windows.Graphics.Imaging.BitmapDecoder]::CreateAsync($stream).GetAwaiter().GetResult(); $bmp = $decoder.GetSoftwareBitmapAsync().GetAwaiter().GetResult(); $res = $engine.RecognizeAsync($bmp).GetAwaiter().GetResult(); [Console]::Out.Write($res.Text)`;
          execFile('powershell.exe', ['-NoProfile', '-Command', ocrScript], { windowsHide: true, timeout: 6000 }, (err, stdout) => {
            try { fs.unlinkSync(tmp); } catch {}
            const txt = String(stdout || '').trim();
            if (txt && txt.length > 2 && txt !== lastClip) {
              lastClip = txt;
              const n = L.pushClip(clips, txt);
              if (n !== clips) {
                clips = n;
                send('clips', clips);
                send('alert', 'Copied text from screenshot');
              }
            }
          });
        }
      }
    }
  } catch {}
}

const KEYS = { P: 'grid', H: 'home', F: 'tray', N: 'notes', V: 'clips', T: 'timer', K: 'calendar', M: 'mirror', S: 'stats', G: 'settings' };

const eventsPath = () => path.join(app.getPath('userData'), 'events.json');
const readJson = (p, d) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch { return d; } };

let sysProc; const sysFile = path.join(os.tmpdir(), 'winisland-sys.txt');
function sysCmd(c) {
  const m = /^(vol|bright) (\d{1,3})$/.exec(c);
  if (m) c = m[1] + ' ' + Math.min(100, Math.max(m[1] === 'bright' ? 5 : 0, +m[2]));
  else if (c !== 'mute' && c !== 'mic') return;
  fs.appendFile(sysFile, c + '\n', () => {});
}
function startSys() {
  sysProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'sys.ps1'), '-CmdFile', sysFile], { windowsHide: true });
  let buf = '';
  sysProc.stdout.on('data', d => {
    buf += d.toString(); let i;
    while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); try { sys = JSON.parse(line); send('sys', sys); buildTrayMenu(); } catch {} }
  });
  sysProc.on('error', () => {});
  sysProc.on('exit', () => { if (!quitting) setTimeout(startSys, 5000); });
}
// Headphones connecting and calls (an app using the microphone) show up in the notch.
let devProc, lastDevices = null, lastMic = '';
// A WhatsApp voice note also uses the microphone, but only for a moment: WhatsApp counts as a call after 10 seconds of continuous use. (Best effort: a long voice note can still look like a call.)
const micSince = new Map(); let ringSeenAt = 0;
function realCalls(apps) {
  const now = Date.now(), list = (Array.isArray(apps) ? apps : []).filter(a => typeof a === 'string');
  for (const k of [...micSince.keys()]) if (!list.includes(k)) micSince.delete(k);
  return list.filter(a => { if (!micSince.has(a)) micSince.set(a, now); return !/whatsapp/i.test(a) || now - micSince.get(a) >= 10000 || now - ringSeenAt < 120000; });   // a WhatsApp call we saw ringing is a call at once (no 10 s wait)
}
// An app lets go of the microphone for a moment now and then (muting inside Teams or Zoom, a reconnect): keep the call going for a few seconds so its timer does not restart at 0:00.
const MIC_HOLD = 4000;
let lastMicSeen = 0, lastSince = 0, simCall = null;
function pushCall(label, since) {
  if (label !== lastMic) { lastMic = label; send('call', label); }
  const s = label && Number.isFinite(since) && since > 0 ? Math.round(since) : 0;
  if (s !== lastSince) { lastSince = s; send('call-since', s); }
}
// What the notch knows about the call that is going on: who it is with, whether it came in or you placed it. Sent to the notch whenever it changes.
let lastMicMsg = null, callUi = null, callMeta = null, lastRing = null, lastAnswered = null;
const uiSince = new Map(), hangGuard = { until: 0, at: 0, id: '' };
// The call screen (an End button on show) counts as a call straight away for apps where the microphone alone cannot tell a call from a voice note (WhatsApp),
// and for any other app when the microphone agrees. Right after a Hang Up the window may linger for a moment: it does not count.
function uiCall(mic) {
  if (!callUi || (Date.now() < hangGuard.until && callUi.id === hangGuard.id)) return null;
  return /whatsapp/i.test(callUi.label) || (Array.isArray(mic) ? mic : []).some(a => L.callLabel([a]) === callUi.label) ? callUi : null;
}
function syncMeta(label) {
  let meta = null;
  if (label) {
    const ui = callUi && callUi.label === label ? callUi : null, ans = lastAnswered && lastAnswered.label === label ? lastAnswered : null, ring = lastRing && lastRing.label === label ? lastRing : null;
    const was = callMeta && callMeta.label === label ? callMeta : null;
    // it came in if a ring was on the notch (or its app's pop-up) just before the microphone opened; otherwise you placed it
    const dir = was ? was.dir : (ans || (ring && Date.now() - ring.at < 120000) ? 'in' : 'out');
    const who = (ans && ans.name) || (ui && ui.name) || (ring && dir === 'in' && ring.name) || (was && was.name) || '';
    const pick = k => (ans && ans[k]) || (ui && ui[k]) || (was && was[k]) || '';
    meta = { label, dir, name: who === 'Unknown caller' ? '' : who, initials: who && who !== 'Unknown caller' ? (pick('initials') || (ring && ring.initials) || '') : '', video: !!((ans && ans.video) || (ui && ui.video) || (was && was.video)) };
  } else lastAnswered = null;
  if (JSON.stringify(meta) !== JSON.stringify(callMeta)) { callMeta = meta; send('call-info', meta); }
}
function onMic(m) {
  if (m) lastMicMsg = m;
  if (simCall) return;   // a test call from the tray menu is on: ignore the real microphone until it ends
  const msg = lastMicMsg || {}, starts = msg.micStart && typeof msg.micStart === 'object' ? msg.micStart : {}, now = Date.now();
  let real = realCalls(msg.mic);
  if (now < hangGuard.until) real = real.filter(a => (+starts[a] || 0) > hangGuard.at);   // just hung up: the microphone log can lag a moment, so wait for an app to open it afresh
  const ui = uiCall(msg.mic);
  if (ui) { if (!uiSince.has(ui.id)) uiSince.set(ui.id, now); if (!real.some(a => L.callLabel([a]) === ui.label)) real = real.concat(ui.exe); }
  for (const k of [...uiSince.keys()]) if (!ui || k !== ui.id) uiSince.delete(k);
  if (real.length) { lastMicSeen = now; lastMicApps = real; }
  else if (!(lastMicApps.length && now - lastMicSeen < MIC_HOLD)) lastMicApps = [];
  // the call began when the microphone was opened (Windows stamps it); fall back to when we first saw it
  const t = lastMicApps.map(a => { const v = +starts[a]; return v > 0 && v <= now ? v : (ui && a === ui.exe ? uiSince.get(ui.id) : micSince.get(a)) || now; });
  const label = L.callLabel(lastMicApps);
  pushCall(label, t.length ? Math.min(...t) : 0); syncMeta(label);
}
function startDevices() {
  devProc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'devices.ps1')], { windowsHide: true });
  let buf = '';
  devProc.stdout.on('data', d => {
    buf += d.toString(); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      try {
        const m = JSON.parse(line);
        const fresh = L.newDevices(lastDevices, m.devices); if (Array.isArray(m.devices)) lastDevices = m.devices;
        if (fresh.length) send('alert', 'Connected ' + fresh[0]);
        onMic(m);
      } catch {}
    }
  });
  devProc.on('error', () => {});
  devProc.on('exit', () => { if (!quitting) setTimeout(startDevices, 8000); });
}
// Downloads: finished ones get a heads-up; ones in progress show size and speed (browsers only tell us the partial file's size, not the total).
let dlPrev = new Map(), dlList = [], dlDismissed = new Set();
function watchDownloads() {
  let dir; try { dir = app.getPath('downloads'); } catch { return; }
  const done = new Map();
  const announce = name => {
    if (L.isPartial(name) || /\.(tmp)$/i.test(name) || /^(\.|~\$)/.test(name) || Date.now() - (done.get(name) || 0) < 8000) return;
    setTimeout(() => fs.stat(path.join(dir, name), (e, st) => {
      if (e || !st.isFile() || st.size === 0 || Date.now() - st.mtimeMs > 20000 || Date.now() - (done.get(name) || 0) < 8000) return;
      done.set(name, Date.now()); send('alert', { text: 'Downloaded ' + name, file: path.join(dir, name) });
    }), 1500);
  };
  try { fs.watch(dir, (ev, name) => { if (name) announce(name); }); } catch {}
  const tick = () => fs.readdir(dir, (e, names) => {
    if (e) return;
    const part = names.filter(L.isPartial);
    if (!part.length && !dlList.length) return;
    let n = 0, cur = [];
    part.forEach(name => fs.stat(path.join(dir, name), (er, st) => {
      if (!er && st.isFile()) cur.push({ name, size: st.size });
      if (++n === part.length) finishTick(cur);
    }));
    if (!part.length) finishTick([]);
  });
  const finishTick = cur => {
    dlList = L.dlUpdate(dlPrev, cur.filter(c => !dlDismissed.has(c.name)), Date.now()).map(d => ({ ...d, path: path.join(dir, d.name) }));
    for (const k of [...dlDismissed]) if (!cur.some(c => c.name === k)) dlDismissed.delete(k);
    send('downloads', dlList);
  };
  setInterval(tick, 1000).unref();
}
ipcMain.on('dl-show', (_, p) => { if (typeof p === 'string' && fs.existsSync(p)) shell.showItemInFolder(p); });
// We can't stop a browser's download from outside the browser; "Stop" removes it from the notch and leaves the download alone.
ipcMain.on('dl-dismiss', (_, name) => { if (typeof name === 'string') { dlDismissed.add(name); dlList = dlList.filter(d => d.name !== name); send('downloads', dlList); } });

/* ---------- pins: clipboard (up to 20) and Tray files, both kept across restarts ---------- */
const pinsPath = () => path.join(app.getPath('userData'), 'pins.json'), trayPinsPath = () => path.join(app.getPath('userData'), 'traypins.json');
let pins = [], trayPins = [], trayFiles = [];
ipcMain.on('clip-pin', (_, t) => { pins = L.togglePin(pins, t); try { fs.writeFileSync(pinsPath(), JSON.stringify(pins)); } catch {} send('pins', pins); });
ipcMain.on('tray-pins-save', (e, list) => {
  const all = L.cleanTray(Array.isArray(list) ? list : []) || [];
  trayFiles = all.filter(x => x.kind === 'file');
  const clean = trayFiles.filter(x => x.pinned);
  trayPins = clean; try { fs.writeFileSync(trayPinsPath(), JSON.stringify(clean)); } catch {}
});

/* ---------- lyrics (timed, from LRCLIB) ---------- */
const lyricCache = new Map();
ipcMain.handle('lyrics-get', async (_, s) => {
  const key = L.lyricKey(s); if (!key || settings.lyrics === false) return null;
  if (lyricCache.has(key)) return lyricCache.get(key);
  let lines = null;
  try {
    const q = new URLSearchParams({ track_name: String(s.title).slice(0, 150), artist_name: String(s.artist || '').slice(0, 150) });
    if (s.end > 0) q.set('duration', String(Math.round(s.end)));
    const res = await net.fetch('https://lrclib.net/api/get?' + q, { signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'DynamicLedge/0.8' } });
    if (res.ok) { const j = await res.json(); lines = L.parseLRC(j && j.syncedLyrics); if (!lines.length) lines = null; }
  } catch {}
  if (lyricCache.size > 60) lyricCache.clear();
  lyricCache.set(key, lines); return lines;
});

/* ---------- Hang Up (Zoom, Teams, Webex, WhatsApp) ---------- */
let lastMicApps = [];
ipcMain.handle('hang-up', () => new Promise(res => {
  if (simCall) { endSimCall(); return res({ ok: true, why: 'Test call' }); }
  // everything we know is on a call: the apps using the microphone, and the app whose call screen (End button) is open
  const apps = [...new Set([...lastMicApps, ...(callUi ? [callUi.exe] : [])])].filter(Boolean);
  if (!apps.length) return res({ ok: false, why: 'No call' });
  const hw = callUi && /^\d+:(\d+):/.exec(callUi.id), args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'hangup.ps1'), '-Apps', apps.join(',')];
  if (hw && +hw[1]) args.push('-Hwnd', hw[1]);
  execFile('powershell.exe', args, { windowsHide: true, timeout: 15000 }, (err, out) => {
    let r = { ok: false, why: 'Could not hang up' }; try { r = JSON.parse(String(out).trim().split('\n').pop()); } catch {}
    if (r.ok) {   // the call is over: the timer stops now, not when Windows notices the microphone is free (which can take a few seconds, so ignore it until an app opens it afresh)
      Object.assign(hangGuard, { until: Date.now() + 8000, at: Date.now(), id: callUi ? callUi.id : '' });
      lastMicApps = []; lastMicSeen = 0; micSince.clear(); uiSince.clear(); pushCall('', 0); syncMeta('');
    }
    res(r);
  });
}));

/* ---------- Incoming calls: WhatsApp, Teams, Zoom, Telegram ... ring in the notch; Accept / Decline press the app's own buttons and the call screen comes forward ---------- */
let callProc, ring = null, ringSuppress = { id: '', until: 0 }, simT;
function setRing(r) {
  if (r && (settings.callsOn === false || (r.id === ringSuppress.id && Date.now() < ringSuppress.until))) r = null;   // right after you answer or decline, the app's pop-up may linger for a moment
  if ((!r && !ring) || (r && ring && r.id === ring.id)) return;
  ring = r; send('ring', ring); if (ring) { ringSeenAt = Date.now(); if (!ring.sim) lastRing = { label: ring.label, name: ring.name, initials: ring.initials, at: ringSeenAt }; wakeNotch(); }
}
// Two watchers tell us about a ringing call: calls.ps1 (the app's own pop-up, with its Accept / Decline buttons) and notifs.ps1 (the Windows notification of the call).
// The pop-up wins when both see the call, because only it can be answered from the notch.
let ringUi = null, ringToast = null, toastAccess = '';
function mergeRing() { if (ring && ring.sim) return; setRing(ringUi || ringToast); }
function watchRings(script, apply, key) {
  const proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, script)], { windowsHide: true });
  let buf = '';
  proc.stdout.on('data', d => {
    buf += d.toString(); let i;
    while ((i = buf.indexOf('\n')) >= 0) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      try { const m = JSON.parse(line); if (typeof m.access === 'string') toastAccess = m.access; if ('ring' in m || 'call' in m) { apply('ring' in m ? L.normalizeRing(m.ring) : undefined, 'call' in m ? L.normalizeCall(m.call) : undefined); mergeRing(); } } catch {}
    }
  });
  proc.on('error', () => {});
  proc.on('exit', () => { if (!quitting) setTimeout(() => { procs[key] = watchRings(script, apply, key); }, 8000); });
  return proc;
}
const procs = {};
function startCalls() {
  procs.ui = watchRings('calls.ps1', (r, c) => { if (r !== undefined) ringUi = r; if (c !== undefined) { callUi = c; onMic(); } }, 'ui');   // r: a call coming in (Accept / Decline on screen); c: a call going on (End on screen)
  procs.toast = watchRings('notifs.ps1', r => { ringToast = r; }, 'toast');
  callProc = { kill() { for (const k of Object.keys(procs)) try { procs[k].kill(); } catch {} } };
}
// A pretend caller, from the tray menu, so the notch can be tried without a real call.
function simulateCall(video) {
  clearTimeout(simT);
  setRing({ ...L.normalizeRing({ id: 'sim-' + Date.now(), app: 'WhatsApp', exe: 'WhatsApp.exe', name: 'Aanya Sharma', video: !!video }), sim: true });
  simT = setTimeout(() => { if (ring && ring.sim) setRing(null); }, 30000);   // an unanswered call stops ringing
}
// Answering a test call carries on as a test call: the timer runs and End hangs up, until you press End.
function startSimCall(r) { simCall = { app: r.label || 'WhatsApp', start: Date.now() }; lastMicApps = [simCall.app + '.exe']; pushCall(simCall.app, simCall.start); callMeta = { label: simCall.app, dir: 'in', name: r.name === 'Unknown caller' ? '' : r.name, initials: r.initials || '', video: !!r.video }; send('call-info', callMeta); }
function endSimCall() { simCall = null; lastMicApps = []; lastMicSeen = 0; pushCall('', 0); syncMeta(''); }
ipcMain.handle('call-action', (_, action) => new Promise(res => {
  if (!['accept', 'decline', 'focus'].includes(action)) return res({ ok: false, why: 'Unknown action' });
  const r = ring, exe = (r && r.exe) || (lastMicApps[0] || '');
  if (action !== 'focus') {
    if (!r) return res({ ok: false, why: 'The call is no longer ringing' });
    ringSuppress = { id: r.id, until: Date.now() + 5000 }; setRing(null);
    if (r.sim) { clearTimeout(simT); if (action === 'accept') startSimCall(r); return res({ ok: true, why: 'Test call' }); }
    if (action === 'accept') lastAnswered = { label: r.label, name: r.name, initials: r.initials, video: r.video, at: Date.now() };
  } else if (!exe) return res({ ok: false, why: 'No call' });
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'callact.ps1'), '-Action', action];
  if (action === 'focus') args.push('-Apps', exe); else { args.push('-Id', r.id, '-Apps', r.exe || ''); if (r.video) args.push('-Video', '1'); }
  execFile('powershell.exe', args, { windowsHide: true, timeout: 20000 }, (err, out) => {
    let o = { ok: false, why: 'Could not reach the app' }; try { o = JSON.parse(String(out).trim().split('\n').pop()); } catch {}
    res(o);
  });
}));

/* ---------- Allow / Deny for coding agents ---------- */
let agentSrv = null, agentQueue = [];
const sharedAgentDir = () => path.join(os.homedir(), '.dynamic-notch');
function syncSharedHook() {
  try {
    const dir = sharedAgentDir(); fs.mkdirSync(dir, { recursive: true });
    const src = path.join(app.isPackaged ? process.resourcesPath : __dirname, 'hooks', 'ledge-hook.js');
    if (fs.existsSync(src)) fs.copyFileSync(src, path.join(dir, 'ledge-hook.js'));
  } catch {}
}
async function startAgents() {
  syncSharedHook();
  agentSrv = Agents.create({
    onRequest: r => { agentQueue.push(r); send('agent-request', r); wakeNotch(); },
    onCancel: id => { agentQueue = agentQueue.filter(r => r.id !== id); send('agent-cancel', id); },
    onDone: name => { send('alert', `${name} finished`); }
  });
  try {
    const info = await agentSrv.start();
    const raw = JSON.stringify(info);
    fs.writeFileSync(path.join(app.getPath('userData'), 'agent.json'), raw, { mode: 0o600 });
    try { fs.mkdirSync(sharedAgentDir(), { recursive: true }); fs.writeFileSync(path.join(sharedAgentDir(), 'agent.json'), raw, { mode: 0o600 }); } catch {}
  } catch {}
}
function wakeNotch() { const w = leadWin(); if (w) { hidden.delete(w); fit(w); } }
ipcMain.on('agent-decide', (_, id, allow) => { if (agentSrv && agentSrv.decide(id, !!allow)) { agentQueue = agentQueue.filter(r => r.id !== id); send('agent-cancel', id); } });
// Copies the one-line hook command so it can be pasted into an agent's hook settings (stable path across dev, portable, and Store builds).
const hookCommand = name => {
  const stable = path.join(sharedAgentDir(), 'ledge-hook.js');
  const p = fs.existsSync(stable) ? stable : path.join(app.isPackaged ? process.resourcesPath : __dirname, 'hooks', 'ledge-hook.js');
  return `node "${p}" ${name}`;
};

/* ---------- Tray Quick Actions, Wi-Fi/Bluetooth & Sound Settings ---------- */
ipcMain.on('open-sound-settings', () => { shell.openExternal('ms-settings:sound'); });
ipcMain.on('open-bt-settings', () => { shell.openExternal('ms-settings:bluetooth'); });
const runNetBt = (action, target = '') => new Promise(res => {
  const args = ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'netbt.ps1'), '-Action', action];
  if (target) args.push('-Target', String(target).slice(0, 200));
  execFile('powershell.exe', args, { windowsHide: true, timeout: 12000 }, (err, out) => {
    try { res(JSON.parse(String(out || '').trim().split('\n').pop())); } catch { res({ ok: false, msg: err ? err.message : 'Helper failed' }); }
  });
});
ipcMain.handle('wifi-scan', () => runNetBt('wifi-scan'));
ipcMain.handle('wifi-connect', async (_, ssid) => {
  const r = await runNetBt('wifi-connect', ssid);
  if (r && r.needProfile) shell.openExternal('ms-availablenetworks:');
  return r;
});
ipcMain.handle('wifi-disconnect', () => runNetBt('wifi-disconnect'));
ipcMain.handle('bt-status', () => runNetBt('bt-status'));
ipcMain.handle('bt-toggle', (_, want) => runNetBt('bt-toggle', want === 'on' || want === 'off' ? want : ''));

let appsCache = null, appsPending = null;
ipcMain.handle('apps-list', () => {
  if (appsCache) return appsCache;
  if (appsPending) return appsPending;
  appsPending = new Promise(res => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'apps.ps1')], { windowsHide: true, timeout: 15000 }, async (err, out) => {
      let list = [];
      try { const raw = JSON.parse(String(out || '[]').trim()); list = Array.isArray(raw) ? raw : raw ? [raw] : []; } catch {}
      const enriched = await Promise.all(list.slice(0, 60).map(async a => {
        let icon = typeof a.icon === 'string' && a.icon.startsWith('data:image/') ? a.icon : '';
        if (!icon) {
          try { const img = await app.getFileIcon(a.target, { size: 'normal' }); if (img && !img.isEmpty()) icon = img.toDataURL(); } catch {}
        }
        return { name: String(a.name || '').slice(0, 60), target: String(a.target || ''), icon };
      }));
      appsCache = enriched.filter(a => a.name && a.target);
      appsPending = null;
      res(appsCache);
    });
  });
  return appsPending;
});
ipcMain.on('launch-app', (_, target) => {
  if (typeof target === 'string' && /\.exe$/i.test(target) && fs.existsSync(target)) shell.openPath(target);
});

let weatherCache = { at: 0, data: null };
function getWinCoords() {
  return new Promise(res => {
    execFile('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(helperDir, 'loc.ps1')], { windowsHide: true, timeout: 2500 }, (err, out) => {
      try { const j = JSON.parse(String(out || '').trim()); if (j && isFinite(j.lat) && isFinite(j.lon)) return res(j); } catch {}
      res(null);
    });
  });
}
async function getIpGeo() {
  const providers = [
    ['https://ipwho.is/', g => g && g.success !== false && isFinite(g.latitude) && isFinite(g.longitude) ? { lat: +g.latitude, lon: +g.longitude, city: g.city || '' } : null],
    ['https://ipapi.co/json/', g => g && isFinite(g.latitude) && isFinite(g.longitude) ? { lat: +g.latitude, lon: +g.longitude, city: g.city || '' } : null],
    ['https://get.geojs.io/v1/ip/geo.json', g => g && isFinite(+g.latitude) && isFinite(+g.longitude) ? { lat: +g.latitude, lon: +g.longitude, city: g.city || '' } : null]
  ];
  try {
    return await Promise.any(providers.map(async ([url, pick]) => {
      const r = await net.fetch(url, { signal: AbortSignal.timeout(3500), headers: { 'user-agent': 'DynamicNotch/2.0.0' } });
      if (!r.ok) throw new Error('bad status');
      const hit = pick(await r.json());
      if (!hit) throw new Error('empty');
      return hit;
    }));
  } catch {
    return null;
  }
}
ipcMain.handle('get-weather', async (_, force) => {
  if (force === 'grant' && settings.weatherPerm !== 'granted') { settings = L.cleanSettings({ weatherPerm: 'granted' }, settings); applySettings(); }
  if (settings.weatherPerm !== 'granted') return { perm: settings.weatherPerm || 'ask' };
  if (!force && weatherCache.data && Date.now() - weatherCache.at < 15 * 60e3) return weatherCache.data;
  try {
    const [winRes, ipRes] = await Promise.allSettled([getWinCoords(), getIpGeo()]);
    const winLoc = winRes.status === 'fulfilled' ? winRes.value : null;
    const ipLoc = ipRes.status === 'fulfilled' ? ipRes.value : null;
    const loc = winLoc || ipLoc;
    let city = (ipLoc && ipLoc.city) ? String(ipLoc.city).slice(0, 40) : '';
    if (!loc) return weatherCache.data || { perm: 'granted', error: 'Could not determine location' };
    if (!city) {
      try {
        const rev = await net.fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${loc.lat}&longitude=${loc.lon}&localityLanguage=en`, { signal: AbortSignal.timeout(3500) });
        if (rev.ok) { const r = await rev.json(); city = String(r.city || r.locality || r.principalSubdivision || '').slice(0, 40); }
      } catch {}
    }
    let data = null;
    try {
      const wRes = await net.fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,relative_humidity_2m,precipitation_probability,wind_speed_10m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto&forecast_days=1`, { signal: AbortSignal.timeout(6000) });
      if (wRes.ok) {
        const wj = await wRes.json(), cur = (wj && wj.current) || {}, daily = (wj && wj.daily) || {};
        const info = L.weatherLabel(cur.weather_code, cur.is_day);
        data = {
          perm: 'granted',
          temp: Math.round(Number(cur.temperature_2m ?? 0)),
          high: Array.isArray(daily.temperature_2m_max) && isFinite(daily.temperature_2m_max[0]) ? Math.round(daily.temperature_2m_max[0]) : null,
          low: Array.isArray(daily.temperature_2m_min) && isFinite(daily.temperature_2m_min[0]) ? Math.round(daily.temperature_2m_min[0]) : null,
          city: city || 'Local',
          cond: info.cond,
          icon: info.icon,
          wind: Math.round(Number(cur.wind_speed_10m ?? 0)),
          precip: Math.round(Number(cur.precipitation_probability ?? 0)),
          humidity: Math.round(Number(cur.relative_humidity_2m ?? 0)),
          isDay: cur.is_day !== 0
        };
      }
    } catch {}
    if (!data) {
      try {
        const wt = await net.fetch(`https://wttr.in/${loc.lat},${loc.lon}?format=j1`, { signal: AbortSignal.timeout(5000), headers: { 'user-agent': 'DynamicNotch/2.0.0' } });
        if (wt.ok) {
          const wj = await wt.json(), cur = (wj && wj.current_condition && wj.current_condition[0]) || {}, day = (wj && wj.weather && wj.weather[0]) || {};
          const desc = (cur.weatherDesc && cur.weatherDesc[0] && cur.weatherDesc[0].value) || 'Clear';
          data = {
            perm: 'granted',
            temp: Math.round(Number(cur.temp_C ?? 0)),
            high: isFinite(+day.maxtempC) ? Math.round(+day.maxtempC) : null,
            low: isFinite(+day.mintempC) ? Math.round(+day.mintempC) : null,
            city: city || 'Local',
            cond: String(desc).slice(0, 24),
            icon: /rain|drizzle|shower/i.test(desc) ? 'rain' : /snow|sleet|ice/i.test(desc) ? 'snow' : /thunder|storm/i.test(desc) ? 'storm' : /fog|mist|haze/i.test(desc) ? 'fog' : /cloud|overcast/i.test(desc) ? 'cloud' : 'sun',
            wind: Math.round(Number(cur.windspeedKmph ?? 0)),
            precip: 0,
            humidity: Math.round(Number(cur.humidity ?? 0)),
            isDay: true
          };
        }
      } catch {}
    }
    if (!data) return weatherCache.data || { perm: 'granted', error: 'Weather service unavailable' };
    weatherCache = { at: Date.now(), data };
    return data;
  } catch {
    return weatherCache.data || { perm: 'granted', error: 'Could not load weather' };
  }
});

ipcMain.handle('tray-zip', async () => {
  const dir = settings.dropFolder || app.getPath('downloads');
  const src = trayFiles.length ? trayFiles : trayPins;
  const files = (src || []).map(p => p.value).filter(p => fs.existsSync(p));
  if (!files.length) return { ok: false, msg: 'No files in Tray to zip' };
  const zipName = `Tray_Archive_${Date.now().toString().slice(-4)}.zip`;
  const zipPath = path.join(dir, zipName);
  const psFiles = files.map(f => `'${f.replace(/'/g, "''")}'`).join(',');
  return new Promise(res => {
    execFile('powershell.exe', ['-NoProfile', '-Command', `Compress-Archive -Path ${psFiles} -DestinationPath '${zipPath.replace(/'/g, "''")}' -Force`], { windowsHide: true, timeout: 15000 }, (err) => {
      if (err) return res({ ok: false, msg: err.message });
      send('alert', 'Created ' + zipName);
      res({ ok: true, path: zipPath, name: zipName });
    });
  });
});

ipcMain.handle('tray-merge-pdf', async () => {
  const dir = settings.dropFolder || app.getPath('downloads');
  const src = trayFiles.length ? trayFiles : trayPins;
  const files = (src || []).map(p => p.value).filter(p => fs.existsSync(p));
  const docs = files.filter(f => /\.(pdf|png|jpe?g|bmp|webp)$/i.test(f));
  if (!docs.length) return { ok: false, msg: 'No PDFs or images in Tray' };
  const outName = `Merged_${Date.now().toString().slice(-4)}.pdf`;
  const outPath = path.join(dir, outName);
  try {
    if (docs.length === 1 && /\.pdf$/i.test(docs[0])) {
      fs.copyFileSync(docs[0], outPath);
    } else {
      const imgs = docs.filter(f => !/\.pdf$/i.test(f)).map(f => {
        const im = nativeImage.createFromPath(f);
        if (im.isEmpty()) return null;
        const sz = im.getSize();
        return { width: sz.width || 612, height: sz.height || 792, jpeg: im.toJPEG(90) };
      }).filter(Boolean);
      const pdf = L.imagesToPdf(imgs);
      if (!pdf) return { ok: false, msg: 'Add images (PNG/JPG) to create a merged PDF' };
      fs.writeFileSync(outPath, pdf);
    }
    send('alert', 'Created ' + outName);
    return { ok: true, path: outPath, name: outName };
  } catch (e) {
    return { ok: false, msg: e.message };
  }
});

ipcMain.handle('tray-convert-image', async (_, filePath, format) => {
  try {
    if (!fs.existsSync(filePath)) return { ok: false, msg: 'File not found' };
    const img = nativeImage.createFromPath(filePath);
    if (img.isEmpty()) return { ok: false, msg: 'Invalid image file' };
    const fmt = String(format || 'png').toLowerCase();
    if (fmt === 'webp') return { ok: false, msg: 'WebP export is not supported' };
    const ext = fmt === 'jpeg' || fmt === 'jpg' ? '.jpg' : '.png';
    const hasExt = /\.[^.\\/]+$/.test(filePath);
    const outPath = hasExt ? filePath.replace(/\.[^.\\/]+$/, ext) : filePath + ext;
    const buf = ext === '.jpg' ? img.toJPEG(90) : img.toPNG();
    fs.writeFileSync(outPath, buf);
    send('alert', 'Converted image to ' + ext.replace('.', '').toUpperCase());
    return { ok: true, path: outPath, name: path.basename(outPath) };
  } catch (e) {
    return { ok: false, msg: e.message };
  }
});

/* ---------- updates (signed + verified, see updater.js) ---------- */
function startUpdates() {
  let au = null;
  try { au = require('electron-updater').autoUpdater; } catch {}
  // A portable copy (electron-builder's portable target) or a Store copy can't replace itself: its button says Download.
  updater = Updates.setup({ isPackaged: app.isPackaged, autoUpdater: au, portable: !!(process.env.PORTABLE_EXECUTABLE_FILE || process.windowsStore),
    onStatus: (text, action, notes) => { update = { text, action: action || 'check', notes: notes || '' }; broadcastSettings(); buildTrayMenu(); }, notify: t => send('alert', t) });
  if (updater.enabled) { updater.check(); setInterval(updater.check, updater.intervalMs).unref(); }
  else broadcastSettings();
}
// What the update button does depends on its label: Check now, Install and Relaunch, or Download.
function updateAct() {
  if (update.action === 'install' && updater) updater.install();
  else if (update.action === 'download') {
    let url = null; try { url = Updates.releasesUrl(require('./package.json')); } catch {}
    if (url) shell.openExternal(url); else send('alert', 'No download page is set yet (build.publish in package.json)');
  } else if (update.action === 'check' && updater) updater.check();
}
const updateLabel = () => ({ install: 'Install and Relaunch', download: 'Download', busy: 'Checking for updates...', check: 'Check for updates' })[update.action] || 'Check for updates';

/* ---------- calendar + reminders feeds (.ics link or file) ---------- */
const calPath = () => path.join(app.getPath('userData'), 'calendars.json');
const calPayload = () => ({
  sources: calSources.map(s => ({ id: s.id, name: s.name, kind: s.kind, count: (calData.get(s.id) || []).length, error: calErrors.get(s.id) || '' })),
  events: [...calData.values()].flat().sort((a, b) => a.at - b.at).slice(0, 2000)
});
const sendCal = () => send('cal', calPayload());
function saveCal() { fs.writeFile(calPath(), JSON.stringify(calSources), () => {}); }
async function readSource(s) {
  if (s.kind === 'file') { const st = fs.statSync(s.value); if (st.size > 5e6) throw new Error('File is too big'); return fs.readFileSync(s.value, 'utf8'); }
  const url = L.calUrl(s.value); if (!url) throw new Error('Not an https calendar link');
  const res = await net.fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error('The calendar answered ' + res.status);
  const t = await res.text(); if (t.length > 5e6) throw new Error('Calendar is too big'); return t;
}
async function loadSource(s) {
  try {
    const text = await readSource(s);
    if (!/BEGIN:VCALENDAR/i.test(text)) throw new Error('That is not a calendar (.ics) feed');
    const r = L.parseICS(text, { sourceId: s.id });
    if (!s.name && r.name) { s.name = r.name; saveCal(); }
    calData.set(s.id, r.events.map(e => ({ ...e, cal: s.name || '' }))); calErrors.delete(s.id);
  } catch (e) { calErrors.set(s.id, String((e && e.message) || e).slice(0, 120)); }
}
const refreshCalendars = () => Promise.all(calSources.map(loadSource)).then(sendCal);
// Returns '' on success, otherwise a short reason that the renderer shows next to the Connect box.
async function addSource(kind, value) {
  if (calSources.length >= 8) return 'You can connect up to 8 calendars';
  if (kind === 'url' && !L.calUrl(value)) return 'Paste an https:// or webcal:// calendar link';
  if (kind === 'file' && !(typeof value === 'string' && /\.(ics|ical|ifb)$/i.test(value) && fs.existsSync(value))) return 'Choose an .ics file';
  const value2 = kind === 'url' ? L.calUrl(value) : value;
  if (calSources.some(s => s.value === value2)) return 'That calendar is already connected';
  const s = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 5), kind, value: value2, name: kind === 'file' ? path.basename(value2).replace(/\.[^.]+$/, '') : '' };
  await loadSource(s);
  if (calErrors.get(s.id)) { const why = calErrors.get(s.id); calErrors.delete(s.id); return why; }
  calSources.push(s); saveCal(); sendCal(); return '';
}
setInterval(() => { if (calSources.length) refreshCalendars(); }, 15 * 60e3).unref();

/* ---------- tray icon menu ---------- */
function buildTrayMenu() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Home', click: () => openOn('home') },
    { label: 'Settings', click: () => openOn('settings') },
    { type: 'separator' },
    { label: 'Mute microphone', type: 'checkbox', checked: !!sys.micMuted, click: () => sysCmd('mic') },
    { label: 'Keep awake', type: 'checkbox', checked: !!settings.keepAwake, click: () => { settings.keepAwake = !settings.keepAwake; applySettings(); } },
    { label: 'Test incoming call', click: () => simulateCall(false) },
    { label: 'Test incoming video call', click: () => simulateCall(true) },
    { type: 'separator' },
    { label: updateLabel(), enabled: update.action !== 'busy', click: updateAct },
    { label: 'Copy agent hook (Claude Code)', click: () => clipboard.writeText(hookCommand('claude')) },
    { label: 'Quit Dynamic Notch', click: () => app.quit() }]));
}

/* ---------- IPC ---------- */
const winOf = e => BrowserWindow.fromWebContents(e.sender);
ipcMain.handle('get-state', e => ({
  ...payload(winOf(e)), call: lastMic, callInfo: callMeta, callSince: lastSince, ring, clips, pins, trayPins, downloads: dlList, agentReq: agentQueue, events: readJson(eventsPath(), []), cal: calPayload(),
  notes: (() => { try { return fs.readFileSync(notesPath(), 'utf8'); } catch { return ''; } })()
}));
ipcMain.on('set-shape', (e, sw, sh) => { const w = winOf(e); if (!w || !wins.has(w)) return; if (Number.isFinite(sw) && Number.isFinite(sh) && sw > 0 && sh > 0) shapes.set(w, [Math.min(sw, 2400), Math.min(sh, 1200)]); });
ipcMain.on('set-expanded', (e, v, focusable) => {
  const w = winOf(e); if (!w || !wins.has(w)) return;
  shapes.delete(w);
  if (v) { open.add(w); hidden.delete(w); } else open.delete(w);
  fit(w);
  w.setFocusable(!!v && focusable !== false);   // a ringing call opens the window without taking the keyboard from what you are typing in
  if (w.setSkipTaskbar) {
    w.setSkipTaskbar(true);
    setTimeout(() => { if (!w.isDestroyed() && w.setSkipTaskbar) w.setSkipTaskbar(true); }, 50);
    setTimeout(() => { if (!w.isDestroyed() && w.setSkipTaskbar) w.setSkipTaskbar(true); }, 150);
  }
});
// The notch tucks itself away when nothing is going on: the window shrinks to a thin hot strip so it never covers anything.
ipcMain.on('set-hidden', (e, v) => { const w = winOf(e); if (!w || !wins.has(w) || open.has(w)) return; if (v) hidden.add(w); else hidden.delete(w); fit(w); });
ipcMain.on('set-settings', (_, s) => { const prevW = settings.weatherPerm; settings = L.cleanSettings(s, settings); if (settings.weatherPerm !== prevW) weatherCache = { at: 0, data: null }; applySettings(); });
ipcMain.on('sys-cmd', (_, c) => sysCmd(String(c)));
ipcMain.on('events-save', (e, list) => {
  if (!Array.isArray(list)) return;
  const ok = list.slice(0, 200).filter(x => x && typeof x.id === 'string' && typeof x.title === 'string' && typeof x.at === 'number' && isFinite(x.at)).map(x => ({ id: x.id.slice(0, 40), title: x.title.slice(0, 80), at: x.at }));
  fs.writeFile(eventsPath(), JSON.stringify(ok), () => {});
  relay(e.sender, 'sync', { kind: 'events', data: ok });
});
// Timer and tray are shared by every screen's island; everything is validated before it is passed on.
ipcMain.on('sync', (e, kind, data) => {
  const clean = kind === 'timer' ? L.cleanTimer(data) : kind === 'tray' ? L.cleanTray(data) : null;
  if (kind === 'tray' && clean) trayFiles = clean.filter(x => x.kind === 'file');
  if (clean) relay(e.sender, 'sync', { kind, data: clean });
});
// "Quick copy": a second drop target next to the Tray. Copies (never moves) dropped files into the chosen folder, Desktop by default.
// (AirDrop is Apple-only; this is the Windows equivalent of a second place to drop to.)
const dropDir = () => (settings.dropFolder && fs.existsSync(settings.dropFolder) ? settings.dropFolder : app.getPath('desktop'));
ipcMain.handle('drop-copy', async (e, paths) => {
  if (!Array.isArray(paths)) return 0;
  const dir = dropDir(); let n = 0;
  for (const p of paths.slice(0, 30)) {
    try {
      if (typeof p !== 'string' || !fs.statSync(p).isFile()) continue;
      const ext = path.extname(p), base = path.basename(p, ext); let dest = path.join(dir, base + ext), i = 1;
      while (fs.existsSync(dest)) dest = path.join(dir, `${base} (${i++})${ext}`);
      await fs.promises.copyFile(p, dest, fs.constants.COPYFILE_EXCL); n++;
    } catch {}
  }
  if (n) send('alert', `Copied ${n} file${n > 1 ? 's' : ''} to ${path.basename(dir)}`);
  return n;
});
ipcMain.handle('pick-drop-folder', async e => {
  const r = await dialog.showOpenDialog(winOf(e) || undefined, { title: 'Folder for quick copy', properties: ['openDirectory', 'createDirectory'] });
  if (!r.canceled && r.filePaths[0]) { settings = L.cleanSettings({ dropFolder: r.filePaths[0] }, settings); applySettings(); }
});
ipcMain.on('run-shortcut', (_, i) => {
  const s = settings.shortcuts[i]; if (!s) return;
  if (L.isSafeUrl(s.target)) shell.openExternal(s.target); else if (fs.existsSync(s.target)) shell.openPath(s.target);
});
ipcMain.on('notes-save', (e, html) => { if (typeof html === 'string' && html.length < 2e6) { fs.writeFile(notesPath(), html, () => {}); relay(e.sender, 'sync', { kind: 'notes', data: html }); } });
ipcMain.on('clip-copy', (_, t) => { if (typeof t === 'string') { lastClip = t; clipboard.writeText(t); clips = L.pushClip(clips, t); send('clips', clips); } });
ipcMain.on('media-cmd', (_, c, id, arg) => { const line = L.mediaCmdLine(c, id, arg); if (line) fs.writeFile(cmdFile, line, () => {}); });
ipcMain.on('update-check', () => { if (updater) updater.check(); });
ipcMain.on('update-act', () => updateAct());
ipcMain.handle('cal-add', (_, kind, value) => addSource(kind === 'file' ? 'file' : 'url', String(value || '').slice(0, 1000)));
ipcMain.handle('cal-pick', async e => {
  const r = await dialog.showOpenDialog(winOf(e) || undefined, { title: 'Choose a calendar or reminders file', properties: ['openFile'], filters: [{ name: 'Calendar', extensions: ['ics', 'ical'] }] });
  return r.canceled || !r.filePaths[0] ? 'cancelled' : addSource('file', r.filePaths[0]);
});
ipcMain.on('cal-remove', (_, id) => { calSources = calSources.filter(s => s.id !== id); calData.delete(id); calErrors.delete(id); saveCal(); sendCal(); });
ipcMain.on('cal-refresh', () => { refreshCalendars(); });
ipcMain.on('drag-out', (e, p) => {
  if (typeof p === 'string' && fs.existsSync(p)) e.sender.startDrag({ file: p, icon: nativeImage.createFromPath(iconPath).resize({ width: 32 }) });
});
// Second drop zone: copies (never moves) dropped files to the Desktop. Only existing regular files are accepted.
ipcMain.on('copy-to-desktop', (e, paths) => {
  if (!Array.isArray(paths)) return;
  const dir = app.getPath('desktop'); let n = 0;
  for (const p of paths.slice(0, 30)) {
    try {
      if (typeof p !== 'string' || !fs.statSync(p).isFile()) continue;
      const ext = path.extname(p), stem = path.basename(p, ext); let to = path.join(dir, stem + ext), k = 1;
      while (fs.existsSync(to)) to = path.join(dir, `${stem} (${++k})${ext}`);
      fs.copyFileSync(p, to, fs.constants.COPYFILE_EXCL); n++;
    } catch {}
  }
  send('alert', n ? `Copied ${n} file${n > 1 ? 's' : ''} to Desktop` : 'Nothing was copied');
});
ipcMain.on('open-item', (_, it) => {
  if (!it || typeof it.value !== 'string') return;
  if (it.kind === 'link' && L.isSafeUrl(it.value)) shell.openExternal(it.value);
  else if (it.kind === 'file' && fs.existsSync(it.value)) shell.showItemInFolder(it.value);
});

const heyBuddyKeys = new KeyStore({
  filePath: path.join(app.getPath('userData'), 'heybuddy-keys.json'),
  safeStorage
});
const heyBuddy = createHeyBuddyController({
  BrowserWindow, ipcMain, screen, getWindowIcon, globalShortcut,
  keyStore: heyBuddyKeys,
  loadPrefs: () => readJson(path.join(app.getPath('userData'), 'heybuddy-prefs.json'), null),
  savePrefs: o => { try { fs.writeFileSync(path.join(app.getPath('userData'), 'heybuddy-prefs.json'), JSON.stringify(o)); } catch {} },
  onBroadcast: evt => send('heybuddy-state', evt),
  toolDeps: {
    onSetTimer: timer => send('sync', { kind: 'timer', data: timer }),
    onAddEvent: ev => {
      const list = [...readJson(eventsPath(), []), ev].slice(-100);
      try { fs.writeFileSync(eventsPath(), JSON.stringify(list)); } catch {}
      send('sync', { kind: 'events', data: list });
    },
    getWeather: async () => {
      if (weatherCache && weatherCache.data && !weatherCache.data.error) return weatherCache.data;
      try {
        const loc = (await getWinCoords()) || (await getIpGeo());
        if (!loc) return { error: 'Could not determine location.' };
        const wr = await net.fetch(`https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,weather_code,is_day&timezone=auto`);
        if (!wr.ok) return { error: 'Weather service unavailable.' };
        const wj = await wr.json(), cur = (wj && wj.current) || {};
        return { city: loc.city || 'Local', tempC: Math.round(Number(cur.temperature_2m || 0)), condition: L.weatherLabel(cur.weather_code, cur.is_day).cond };
      } catch { return { error: 'Offline or weather unavailable.' }; }
    },
    openApp: async q => {
      const list = appsCache || [];
      const hit = list.find(a => a.name.toLowerCase().includes(q));
      if (hit && hit.target && fs.existsSync(hit.target)) { shell.openPath(hit.target); return { ok: true, opened: hit.name }; }
      return { error: `Could not find installed app "${q}".` };
    },
    onConfirmAction: async pa => {
      if (!pa) return false;
      if (pa.setting === 'mic_mute') { sysCmd('mic'); return true; }
      if (pa.setting === 'wifi') { shell.openExternal('ms-settings:network-wifi'); return true; }
      if (pa.setting === 'bluetooth') {
        if (pa.state === 'on' || pa.state === 'off') { await runNetBt('bt-toggle', pa.state); return true; }
        shell.openExternal('ms-settings:bluetooth'); return true;
      }
      return false;
    }
  }
});
heyBuddy.registerIpc();
const wallpaperMgr = createWallpaperManager({
  appDir: __dirname,
  userDataDir: app.getPath('userData'),
  BrowserWindow,
  screen,
  dialog,
  shell,
  ipcMain,
  send
});
wallpaperMgr.registerIpc(winOf);
const trackpadMgr = createTrackpadManager({
  appDir: __dirname,
  desktopCapturer,
  screen,
  ipcMain,
  send
});
trackpadMgr.registerIpc();

app.whenReady().then(() => {
  setInterval(pointerTick, 70).unref(); global.__islandTick = pointerTick;
  loadSettings(); pins = L.cleanPins(readJson(pinsPath(), [])); trayPins = (L.cleanTray(readJson(trayPinsPath(), [])) || []).filter(x => x.pinned).map(x => ({ ...x, pinned: true })); trayFiles = trayPins; startAgents(); calSources = L.cleanCalSources(readJson(calPath(), []));
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(perm === 'media'));
  syncWindows(); applySettings();
  heyBuddy.applySavedPrefs();
  startMedia(); startSys(); startDevices(); startCalls(); watchDownloads(); pollWifi(); pollStats(); pollClipboard(); startUpdates(); refreshCalendars();
  setInterval(pollWifi, 4000); setInterval(pollStats, 2000); setInterval(pollClipboard, 700);
  for (const [k, tab] of Object.entries(KEYS)) globalShortcut.register('Control+Alt+' + k, () => openOn(tab));
  globalShortcut.register('Control+Alt+U', () => sysCmd('mic'));
  globalShortcut.register('Control+Alt+A', () => { settings.keepAwake = !settings.keepAwake; applySettings(); });
  globalShortcut.register('Control+Alt+B', () => heyBuddy.triggerPTT());
  globalShortcut.register('Control+Alt+Shift+B', () => heyBuddy.openDebugPanel());
  tray = new Tray(nativeImage.createFromPath(iconPath).resize({ width: 16 }));
  tray.setToolTip('Dynamic Notch');
  buildTrayMenu();
  tray.on && tray.on('click', () => openOn('home'));
  ['display-metrics-changed', 'display-added', 'display-removed'].forEach(ev => screen.on(ev, () => { syncWindows(); broadcastSettings(); }));
});
app.on('before-quit', () => { quitting = true; heyBuddy.dispose(); wallpaperMgr.closeLiveWindows(); trackpadMgr.stop(); if (saveT) saveSettingsNow(); if (media) media.kill(); if (sysProc) sysProc.kill(); if (devProc) devProc.kill(); if (callProc) callProc.kill(); if (agentSrv) agentSrv.stop(); });
app.on('will-quit', () => globalShortcut.unregisterAll());
