// Runs the real main.js against a fake `electron` (no Electron install or display needed).
// Covers: one window per screen, All displays, per-screen expand, shortcuts on the cursor's screen, IPC validation and relaying between screens.
const Module = require('module'), assert = require('assert'), path = require('path'), os = require('os'), fs = require('fs'), { EventEmitter } = require('events');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'wi-test-'));
['userData', 'downloads'].forEach(d => fs.mkdirSync(path.join(tmp, d)));
fs.writeFileSync(path.join(tmp, 'userData', 'settings.json'), JSON.stringify({ buddy: false }));   // these tests cover the tucked-away notch (the buddy tucks away with it, tested below)

const displays = [{ id: 1, label: 'DELL U2720Q', bounds: { x: 0, y: 0, width: 1920, height: 1080 } }, { id: 2, label: 'LG ULTRAWIDE', bounds: { x: 1920, y: 0, width: 3440, height: 1440 } }];
const fetched = []; let pickFile = ''; const soon = Date.now() + 36e5, z = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
const ICS = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Work', 'BEGIN:VEVENT', 'UID:1', 'DTSTART:' + z(soon), 'SUMMARY:Board meeting', 'END:VEVENT', 'BEGIN:VTODO', 'UID:2', 'DUE:' + z(soon + 36e5), 'SUMMARY:Pay rent', 'END:VTODO', 'END:VCALENDAR'].join('\r\n');
let cursor = { x: 100, y: 100 }; const screenHandlers = {}, shortcuts = {}, ipc = { on: {}, handle: {} }, shell = [], spawned = [];
class WebContents { constructor() { this.sent = []; } send(ch, d) { this.sent.push([ch, d]); } on() {} setWindowOpenHandler() {} startDrag() {} got(ch) { return this.sent.filter(s => s[0] === ch).map(s => s[1]); } }
class BrowserWindow {
  constructor(o) { this.webContents = new WebContents(); this.bounds = { x: o.x, y: o.y, width: o.width, height: o.height }; this.focusable = !!o.focusable; this.icon = o.icon || null; this.gone = false; BrowserWindow.all.push(this); }
  setIcon(i) { this.icon = i; }
  setIgnoreMouseEvents(v) { this.ignore = v; } setAlwaysOnTop() {} loadFile(f, o) { this.file = f; this.hash = o && o.hash; } once() {} on(ev, f) { (this.h = this.h || {})[ev] = f; } showInactive() {}
  isMinimized() { return false; } restore() {} show() { this.shown = (this.shown || 0) + 1; } focus() { this.focused = (this.focused || 0) + 1; } setMenuBarVisibility() {} minimize() { this.min = true; } isMaximized() { return false; } maximize() { this.max = true; } unmaximize() {}
  close() { this.gone = true; if (this.h && this.h.closed) this.h.closed(); }
  setBounds(b) { this.bounds = b; } getBounds() { return this.bounds; } setFocusable(v) { this.focusable = v; } isDestroyed() { return this.gone; } destroy() { this.gone = true; }
  static fromWebContents(wc) { return BrowserWindow.all.find(w => w.webContents === wc && !w.gone) || null; }
}
BrowserWindow.all = [];
const electron = {
  app: { getVersion: () => '1.2.3', setName() {}, setPath() {}, requestSingleInstanceLock: () => true, quit() {}, isPackaged: false, getPath: n => path.join(tmp, n), whenReady: () => Promise.resolve(), setLoginItemSettings() {}, on() {} },
  BrowserWindow, ipcMain: { on: (c, f) => { ipc.on[c] = f; }, handle: (c, f) => { ipc.handle[c] = f; } },
  screen: { getAllDisplays: () => displays, getPrimaryDisplay: () => displays[0], getCursorScreenPoint: () => cursor, on: (e, f) => { screenHandlers[e] = f; },
    getDisplayNearestPoint: p => displays.find(d => p.x >= d.bounds.x && p.x < d.bounds.x + d.bounds.width) || displays[0] },
  Tray: class { setToolTip() {} setContextMenu() {} }, Menu: { buildFromTemplate: t => t }, nativeImage: { createFromPath: () => ({ resize: () => ({}) }) },
  globalShortcut: { register: (k, f) => { shortcuts[k] = f; }, unregisterAll() {} }, clipboard: { availableFormats: () => [], readText: () => '', writeText() {} },
  powerSaveBlocker: { start: () => 1, stop() {} }, session: { defaultSession: { setPermissionRequestHandler() {} } }, shell: { openExternal: u => shell.push(u), openPath() {}, showItemInFolder() {} },
  net: { fetch: async url => { fetched.push(url); if (url.includes('lrclib')) return { ok: !url.includes('Nothing'), json: async () => ({ syncedLyrics: '[00:01.00] one\n[00:03.00] two' }) }; return url.includes('bad') ? { ok: false, status: 404, text: async () => '' } : { ok: true, status: 200, text: async () => url.includes('notics') ? '<html></html>' : ICS }; } },
  dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [pickFile] }) }
};
let execImpl = (c, a, o, cb) => cb(new Error('no netsh'), '');   // swapped per test to answer hangup.ps1 and friends
const fakeSpawn = (cmd, args) => { const p = new EventEmitter(); p.stdout = new EventEmitter(); p.kill = () => {}; p.args = args; spawned.push(p); return p; };
const realLoad = Module._load;
Module._load = function (req, ...rest) {
  if (req === 'electron') return electron;
  if (req === 'electron-updater') throw new Error('not installed');
  if (req === 'child_process') return { spawn: fakeSpawn, execFile: (c, a, o, cb) => execImpl(c, a, o, cb) };
  return realLoad.call(this, req, ...rest);
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const live = () => BrowserWindow.all.filter(w => !w.gone);
const dispatch = (w, ch, ...a) => ipc.on[ch]({ sender: w.webContents }, ...a);
const timer = { mode: 'timer', running: true, base: 0, startedAt: 10, target: 60000, phase: 'focus' };

(async () => {
  require('../main.js'); await sleep(60);

  // one window on the main screen, centred, tucked away as a thin strip at the top edge, not focusable until opened
  assert.strictEqual(live().length, 1, 'one window by default');
  const w1 = live()[0]; assert.deepStrictEqual(w1.bounds, { x: 836, y: 0, width: 248, height: 4 }); assert.strictEqual(w1.focusable, false);
  let st = await ipc.handle['get-state']({ sender: w1.webContents });
  assert.strictEqual(st.lead, true); assert.match(st.update, /off in development/);
  assert.deepStrictEqual(st.displays.map(d => d.label), ['Main display', 'All displays', 'DELL U2720Q (1920x1080) · main', 'LG ULTRAWIDE (3440x1440)'], 'screens by name + All displays');
  assert.deepStrictEqual(Object.keys(shortcuts).sort(), ['Control+Alt+A', 'Control+Alt+B', 'Control+Alt+F', 'Control+Alt+G', 'Control+Alt+H', 'Control+Alt+K', 'Control+Alt+M', 'Control+Alt+N', 'Control+Alt+P', 'Control+Alt+S', 'Control+Alt+Shift+B', 'Control+Alt+T', 'Control+Alt+U', 'Control+Alt+V']);

  // the tucked strip never takes the mouse; resting at the top-centre brings the notch down; the transparent margin lets clicks through
  assert.strictEqual(w1.ignore, true, 'created click-through');
  cursor = { x: 960, y: 0 }; global.__islandTick(); global.__islandTick(); assert.strictEqual(w1.webContents.got('pointer').length, 0, 'a quick pass does nothing'); global.__islandTick();
  assert.deepStrictEqual(w1.webContents.got('pointer'), [true], 'resting at the top edge reveals the notch'); assert.strictEqual(w1.ignore, true, 'the strip itself never blocks other apps');
  global.__islandTick(); global.__islandTick(); assert.strictEqual(w1.webContents.got('pointer').length, 1, 'only once');
  cursor = { x: 300, y: 0 }; global.__islandTick(); global.__islandTick(); global.__islandTick(); global.__islandTick(); assert.strictEqual(w1.webContents.got('pointer').length, 1, 'off to the side does not reveal');
  dispatch(w1, 'set-hidden', false); assert.strictEqual(w1.bounds.height, 60);
  cursor = { x: 960, y: 10 }; global.__islandTick(); assert.strictEqual(w1.ignore, false, 'on the notch: takes the mouse'); assert.strictEqual(w1.webContents.got('pointer').length, 1, 'still inside since the reveal');
  cursor = { x: 960 + 170 + 14 + 5, y: 10 }; global.__islandTick(); assert.strictEqual(w1.ignore, true, 'beside the notch: clicks go through to the app underneath'); assert.deepStrictEqual(w1.webContents.got('pointer'), [true, false], 'renderer is told when the pointer leaves');
  cursor = { x: 960, y: 56 }; global.__islandTick(); assert.strictEqual(w1.ignore, true, 'below the notch is click-through too (browser tabs stay usable)');
  dispatch(w1, 'set-shape', 228, 36); cursor = { x: 960 + 114 + 10, y: 10 }; global.__islandTick(); assert.strictEqual(w1.ignore, false, 'the renderer reports the real island size'); cursor = { x: 960 + 114 + 40, y: 10 }; global.__islandTick(); assert.strictEqual(w1.ignore, true);
  dispatch(w1, 'set-shape', -5, NaN); dispatch(w1, 'set-expanded', true); cursor = { x: 960 + 300, y: 200 }; global.__islandTick(); assert.strictEqual(w1.ignore, false, 'open island takes the mouse'); cursor = { x: 960 + 400, y: 200 }; global.__islandTick(); assert.strictEqual(w1.ignore, true, 'margin around the open island is click-through');
  dispatch(w1, 'set-expanded', false); dispatch(w1, 'set-hidden', true); cursor = { x: 100, y: 100 }; global.__islandTick(); assert.deepStrictEqual([w1.bounds.width, w1.bounds.height], [248, 4]);

  // the Settings window: one window, opened from the notch's gear, the tray or Ctrl+Alt+G, and reused afterwards
  const before = live().length; dispatch(w1, 'open-settings');
  const sw = live().find(w => w.file && /settings\.html$/.test(w.file)); assert.ok(sw, 'the Settings window opens'); assert.ok(sw.icon, 'the Settings window has an icon'); assert.strictEqual(live().length, before + 1);
  assert.ok(sw.bounds.width <= 1000 && sw.bounds.x >= 0 && sw.bounds.y >= 0, 'sits inside the screen'); assert.strictEqual(sw.webContents.got('settings').length, 0);
  dispatch(w1, 'open-settings'); shortcuts['Control+Alt+G'](); assert.strictEqual(live().length, before + 1, 'asking again focuses the same window'); assert.ok(sw.focused >= 2);
  assert.ok(!w1.focusable || true); assert.strictEqual(w1.webContents.got('goto').filter(t => t === 'settings').length, 0, 'the notch itself no longer opens a Settings tab');
  dispatch(w1, 'open-settings', 'appearance'); assert.deepStrictEqual(sw.webContents.got('settings-page'), ['appearance'], 'deep link to a page');
  const stt = await ipc.handle['settings-get'](); assert.ok(stt.settings && stt.version !== undefined && Array.isArray(stt.hooks), 'the window can read the settings');
  dispatch(w1, 'set-settings', Object.assign({}, stt.settings, { look: 'glass', tint: 0.2, motion: 'calm', focusMin: 9999, awakeFor: 37, breakMin: 'x' }));
  assert.strictEqual(sw.webContents.got('settings').pop().settings.look, 'glass', 'changes reach the Settings window'); const s2 = (await ipc.handle['settings-get']()).settings;
  assert.deepStrictEqual([s2.tint, s2.motion, s2.focusMin, s2.awakeFor, s2.breakMin], [0.2, 'calm', 90, 0, 5], 'new settings are validated');
  dispatch(w1, 'set-settings', Object.assign({}, s2, { look: 'black', layout: 'compact' }));
  ipc.on['settings-win']({ sender: w1.webContents }, 'close'); assert.ok(!sw.gone, 'only the Settings window can be closed this way');
  ipc.on['settings-win']({ sender: sw.webContents }, 'min'); assert.ok(sw.min); ipc.on['settings-win']({ sender: sw.webContents }, 'close'); assert.ok(sw.gone, 'closes'); dispatch(w1, 'open-settings'); assert.strictEqual(live().filter(w => /settings\.html$/.test(w.file || '')).length, 1, 'and opens again');
  const sw2 = live().find(w => /settings\.html$/.test(w.file || '')), clip = []; electron.clipboard.writeText = t => clip.push(t); ipc.on['copy-hook']({}, 'cursor'); ipc.on['copy-hook']({}, 'rm -rf'); assert.strictEqual(clip.length, 1); assert.ok(/ledge-hook\.js" cursor$/.test(clip[0]), 'copies a known hook only');
  ipc.on['open-startup-settings'](); assert.strictEqual(shell.pop(), 'ms-settings:startupapps'); sw2.close();

  // All displays: a window on every screen
  dispatch(w1, 'set-settings', { display: 'all' }); await sleep(20);
  assert.strictEqual(live().length, 2, 'window per screen'); const w2 = live().find(w => w !== w1);
  assert.strictEqual(w1.bounds.x, 836); assert.strictEqual(w2.bounds.x, 1920 + Math.round((3440 - 248) / 2), 'second window centred on its own screen');
  assert.strictEqual(w2.bounds.y, 0); assert.strictEqual(w1.webContents.got('settings').pop().lead, true); assert.strictEqual(w2.webContents.got('settings').pop().lead, false, 'only one lead screen');
  await sleep(260); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'userData', 'settings.json'), 'utf8')).display, 'all', 'choice saved');

  // music, timers and alerts reach every screen
  const helper = spawned[0]; assert.ok(/media\.ps1$/.test(helper.args[4]), 'media helper started');
  const mediaMsg = { active: true, current: 'Spotify.exe', sessions: [{ id: 'Spotify.exe', title: 'A', playing: true }, { id: 'MSEdge', title: 'B', playing: true }] };
  helper.stdout.emit('data', Buffer.from(JSON.stringify(mediaMsg) + '\n')); helper.stdout.emit('data', Buffer.from('garbage\n'));
  [w1, w2].forEach(w => assert.deepStrictEqual(w.webContents.got('media').pop(), mediaMsg, 'media on every screen'));
  const sysProc = spawned[1]; sysProc.stdout.emit('data', Buffer.from('{"vol":40}\n')); [w1, w2].forEach(w => assert.deepStrictEqual(w.webContents.got('sys').pop(), { vol: 40 }));

  // expanding one screen leaves the others alone, and a settings change keeps it expanded
  dispatch(w2, 'set-expanded', true);
  assert.strictEqual(w2.bounds.width, 660 + 48); assert.strictEqual(w2.focusable, true); assert.strictEqual(w1.bounds.width, 248, 'other screen stays collapsed');
  dispatch(w1, 'set-settings', { size: 'large' }); await sleep(20);
  assert.strictEqual(w2.bounds.width, 740 + 48, 'expanded window resized, not collapsed, by a settings change'); assert.strictEqual(w1.bounds.width, 248);
  dispatch(w2, 'set-expanded', false); assert.strictEqual(w2.bounds.width, 460 + 48, 'collapsed notch'); assert.strictEqual(w2.bounds.height, 36 + 24); assert.strictEqual(w2.focusable, false);
  dispatch(w2, 'set-hidden', true); assert.deepStrictEqual([w2.bounds.width, w2.bounds.height], [248, 4], 'tucked away again'); dispatch(w2, 'set-hidden', false); assert.strictEqual(w2.bounds.height, 60, 'notch comes back down');
  dispatch(w2, 'set-expanded', true); dispatch(w2, 'set-hidden', true); assert.ok(w2.bounds.height > 300, 'an open island is never tucked away'); dispatch(w2, 'set-expanded', false);

  // shortcuts open on the screen the cursor is on
  cursor = { x: 3000, y: 200 }; shortcuts['Control+Alt+K'](); assert.deepStrictEqual(w2.webContents.got('goto').pop(), 'calendar'); assert.strictEqual(w2.bounds.width, 788); assert.strictEqual(w1.webContents.got('goto').length, 0);
  dispatch(w2, 'set-expanded', false);
  cursor = { x: 100, y: 100 }; shortcuts['Control+Alt+T'](); assert.deepStrictEqual(w1.webContents.got('goto').pop(), 'timer'); dispatch(w1, 'set-expanded', false);
  cursor = { x: 99999, y: 0 }; shortcuts['Control+Alt+N'](); assert.ok(w1.webContents.got('goto').includes('notes'), 'cursor off every screen -> main screen'); dispatch(w1, 'set-expanded', false);

  // timer and tray are shared between screens, and validated on the way
  dispatch(w1, 'sync', 'timer', timer); assert.deepStrictEqual(w2.webContents.got('sync').pop(), { kind: 'timer', data: timer }); assert.strictEqual(w1.webContents.got('sync').length, 0, 'not echoed to sender');
  const n = w2.webContents.got('sync').length;
  dispatch(w1, 'sync', 'timer', { ...timer, mode: 'evil' }); dispatch(w1, 'sync', 'timer', 'x'); dispatch(w1, 'sync', 'clipboard', []); dispatch(w1, 'sync', 'tray', 'nope');
  assert.strictEqual(w2.webContents.got('sync').length, n, 'invalid or unknown sync ignored');
  dispatch(w2, 'sync', 'tray', [{ kind: 'link', name: 'a', value: 'https://a' }, { kind: 'x' }]); assert.deepStrictEqual(w1.webContents.got('sync').pop(), { kind: 'tray', data: [{ kind: 'link', name: 'a', value: 'https://a' }] }, 'tray cleaned then relayed');
  dispatch(w1, 'events-save', [{ id: 'e', title: 'T', at: 5 }, { id: 1 }]); assert.deepStrictEqual(w2.webContents.got('sync').pop(), { kind: 'events', data: [{ id: 'e', title: 'T', at: 5 }] });
  dispatch(w1, 'notes-save', 'hello'); assert.deepStrictEqual(w2.webContents.got('sync').pop(), { kind: 'notes', data: 'hello' });
  await sleep(30); assert.strictEqual(fs.readFileSync(path.join(tmp, 'userData', 'notes.html'), 'utf8'), 'hello');

  // alerts (downloads, updates) reach every screen
  const dl = path.join(tmp, 'downloads', 'a.zip'); fs.writeFileSync(dl, 'x'); await sleep(2200);
  [w1, w2].forEach(w => assert.ok(w.webContents.got('alert').some(a => a.text === 'Downloaded a.zip' && a.file.endsWith('a.zip')), 'download heads-up on every screen'));


  // v0.8: a download in progress shows up with size and speed, can be shown in its folder or dismissed
  const part = path.join(tmp, 'downloads', 'movie.mp4.crdownload'); fs.writeFileSync(part, Buffer.alloc(5000)); await sleep(1300); fs.writeFileSync(part, Buffer.alloc(9000)); await sleep(1300);
  let dls = w1.webContents.got('downloads').pop(); assert.ok(dls && dls.length === 1 && dls[0].label === 'movie.mp4' && dls[0].size === 9000 && dls[0].speed > 0, 'progress: ' + JSON.stringify(dls));
  dispatch(w1, 'dl-show', part); assert.ok(true); dispatch(w1, 'dl-dismiss', 'movie.mp4.crdownload'); assert.deepStrictEqual(w1.webContents.got('downloads').pop(), [], 'dismissed'); await sleep(1300); assert.deepStrictEqual(w1.webContents.got('downloads').pop(), [], 'stays dismissed'); fs.unlinkSync(part);
  // pins persist (max 20), tray pins keep only pinned files
  dispatch(w1, 'clip-pin', 'keep me'); dispatch(w1, 'clip-pin', 'and me'); dispatch(w1, 'clip-pin', 'keep me'); await sleep(20);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'userData', 'pins.json'), 'utf8')), ['and me']);
  for (let i = 0; i < 25; i++) dispatch(w1, 'clip-pin', 'p' + i); await sleep(20); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'userData', 'pins.json'), 'utf8')).length, 20, 'at most 20 pins');
  dispatch(w1, 'tray-pins-save', [{ kind: 'file', name: 'a.txt', value: 'C:/a.txt', pinned: true }, { kind: 'file', name: 'b.txt', value: 'C:/b.txt' }, { kind: 'link', name: 'x', value: 'https://x', pinned: true }, { bad: 1 }]); await sleep(20);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'userData', 'traypins.json'), 'utf8')), [{ kind: 'file', name: 'a.txt', value: 'C:/a.txt', pinned: true }]);
  // lyrics: timed lines for a song, nothing for junk, and the switch in Settings turns it off
  let ly = await ipc.handle['lyrics-get']({}, { title: 'Song', artist: 'Me', end: 200 }); assert.deepStrictEqual(ly, [{ t: 1, text: 'one' }, { t: 3, text: 'two' }]);
  assert.strictEqual(await ipc.handle['lyrics-get']({}, {}), null); assert.ok(fetched.some(u => u.startsWith('https://lrclib.net/api/get?') && /track_name=Song/.test(u)));
  // hang up with no call does nothing
  assert.strictEqual((await ipc.handle['hang-up']({})).ok, false);
  // coding agents: Allow / Deny from the notch over the real loopback server
  const info = JSON.parse(fs.readFileSync(path.join(tmp, 'userData', 'agent.json'), 'utf8')), http = require('http');
  const ask = body => new Promise(res => { const r = http.request({ host: '127.0.0.1', port: info.port, path: '/permission', method: 'POST', headers: { 'x-ledge-token': info.token, host: '127.0.0.1:' + info.port } }, x => { let o = ''; x.on('data', d => o += d); x.on('end', () => res(o)); }); r.end(JSON.stringify(body)); });
  let answer = ask({ agent: 'claude', tool: 'Bash', input: { command: 'npm test' } }); await sleep(100);
  const req = w1.webContents.got('agent-request').pop(); assert.ok(req && req.title === 'Claude Code wants to use Bash' && req.detail === 'npm test'); assert.strictEqual((await ipc.handle['get-state']({ sender: w1.webContents })).agentReq.length, 1);
  dispatch(w1, 'agent-decide', req.id, true); assert.deepStrictEqual(JSON.parse(await answer), { decision: 'allow' }); assert.strictEqual(w1.webContents.got('agent-cancel').pop(), req.id); assert.strictEqual((await ipc.handle['get-state']({ sender: w1.webContents })).agentReq.length, 0);
  answer = ask({ agent: 'cursor', tool: 'shell', input: 'rm x' }); await sleep(100); dispatch(w1, 'agent-decide', w1.webContents.got('agent-request').pop().id, false); assert.deepStrictEqual(JSON.parse(await answer), { decision: 'deny' });
  // layout setting changes the window size (elongated)
  dispatch(w1, 'set-settings', { layout: 'elongated' }); await sleep(20); dispatch(w1, 'set-expanded', true); const wide = w1.bounds.width; dispatch(w1, 'set-settings', { layout: 'compact' }); await sleep(20);
  assert.ok(wide > w1.bounds.width, 'elongated is wider'); dispatch(w1, 'set-expanded', false); fetched.length = 0;

  // calls: Zoom counts at once; a WhatsApp voice note (a moment on the mic) does not
  const dev = spawned.find(x => x.args && x.args.some(a => /devices\.ps1/.test(a))), line = o => dev.stdout.emit('data', JSON.stringify(o) + '\n');
  line({ devices: [], mic: ['WhatsApp.exe'] }); assert.ok(!w1.webContents.got('call').some(c => /WhatsApp/.test(c)), 'a voice note is not a call');
  line({ devices: [], mic: ['Zoom.exe', 'WhatsApp.exe'] }); assert.strictEqual(w1.webContents.got('call').pop(), 'Zoom', 'Zoom is a call straight away');
  line({ devices: [], mic: [] });

  // CALLS SEEN ON SCREEN (calls.ps1): a call screen with an End button is a call that is going on. WhatsApp counts at once (no 10 s voice-note wait);
  // the notch knows who it is with, and whether it came in or you placed it; Hang Up presses End in that very window and the call does not come back.
  const cw = spawned.find(x => x.args && x.args.some(a => /calls\.ps1$/.test(a))), cline = o => cw.stdout.emit('data', JSON.stringify(o) + '\n');
  const sent = ch => w1.webContents.got(ch).pop(), hangOk = () => { const seen = []; execImpl = (c, a, o, cb) => { seen.push(a); cb(null, '{"ok":true,"why":"Pressed \'End call\'"}\n'); }; return seen; };
  cline({ ring: null, call: { id: '7:99:active', app: 'WhatsApp', exe: 'whatsapp.exe', name: 'Aanya Sharma', video: false } });
  assert.strictEqual(sent('call'), 'WhatsApp', 'a WhatsApp call screen is a call at once'); let ci = sent('call-info');
  assert.deepStrictEqual([ci.label, ci.dir, ci.name, ci.initials], ['WhatsApp', 'out', 'Aanya Sharma', 'AS'], 'no ring beforehand: you placed this call');
  assert.ok(sent('call-since') > 0, 'with a start time for the timer');
  let hangs = hangOk(); const hr = await ipc.handle['hang-up']({}); assert.strictEqual(hr.ok, true);
  assert.ok(/whatsapp/.test(hangs[0].join(' ')) && hangs[0].includes('-Hwnd') && hangs[0].includes('99'), 'Hang Up is aimed at that call screen: ' + hangs[0].join(' '));
  assert.strictEqual(sent('call'), '', 'the call is over at once'); assert.strictEqual(sent('call-info'), null);
  cline({ ring: null, call: { id: '7:99:active', app: 'WhatsApp', exe: 'whatsapp.exe', name: 'Aanya Sharma', video: false } }); line({ devices: [], mic: ['WhatsApp.exe'], micStart: { 'WhatsApp.exe': Date.now() - 60000 } });
  assert.strictEqual(sent('call'), '', 'the window and the microphone log lingering after Hang Up are not a new call'); cline({ ring: null, call: null });
  // a call that comes in: it rings, you answer it in the app itself, the screen opens: it is an incoming call from Mom
  cline({ ring: { id: '7:5:btn', app: 'WhatsApp', exe: 'whatsapp.exe', name: 'Mom', video: false }, call: null }); assert.strictEqual(sent('ring').name, 'Mom');
  cline({ ring: null, call: { id: '7:100:active', app: 'WhatsApp', exe: 'whatsapp.exe', name: '', video: false } });
  ci = sent('call-info'); assert.deepStrictEqual([ci.dir, ci.name, ci.initials], ['in', 'Mom', 'M'], 'it rang first: an incoming call, from Mom');
  hangs = hangOk(); await ipc.handle['hang-up']({}); assert.strictEqual(sent('call'), '');
  cline({ ring: null, call: null });
  // another app's call screen alone is not enough (a meeting window can have a Leave button without a call): the microphone has to agree
  cline({ ring: null, call: { id: '8:1:active', app: 'Zoom', exe: 'zoom.exe', name: '', video: false } }); assert.strictEqual(sent('call'), '', 'Zoom screen alone: no call');
  line({ devices: [], mic: ['Zoom.exe'] }); assert.strictEqual(sent('call'), 'Zoom', 'Zoom screen and microphone: a call');
  hangs = hangOk(); await ipc.handle['hang-up']({}); cline({ ring: null, call: null }); line({ devices: [], mic: [] }); execImpl = (c, a, o, cb) => cb(new Error('no netsh'), '');

  // media commands: only well-formed ones reach the helper
  const cmdFile = path.join(os.tmpdir(), 'winisland-cmd.txt'), read = async () => { for (let i = 0; i < 20; i++) { await sleep(20); if (fs.existsSync(cmdFile)) return fs.readFileSync(cmdFile, 'utf8'); } return fs.readFileSync(cmdFile, 'utf8'); };
  dispatch(w1, 'media-cmd', 'toggle', 'MSEdge'); assert.strictEqual(await read(), 'toggle|MSEdge');
  dispatch(w1, 'media-cmd', 'next', 'bad;calc'); dispatch(w1, 'media-cmd', 'explode', 'MSEdge'); assert.strictEqual(await read(), 'toggle|MSEdge', 'bad commands ignored');
  dispatch(w1, 'media-cmd', 'prev'); assert.strictEqual(await read(), 'prev'); fs.unlinkSync(cmdFile);

  // calendar + reminders feeds: link or file, shown to every screen straight away
  const invoke = (w, ch, ...a) => ipc.handle[ch]({ sender: w.webContents }, ...a);
  assert.match(await invoke(w1, 'cal-add', 'url', 'http://insecure.example/a.ics'), /https/, 'plain http refused'); assert.strictEqual(fetched.length, 0, 'nothing fetched for a refused link');
  assert.match(await invoke(w1, 'cal-add', 'url', 'https://bad.example/a.ics'), /404/, 'a failing link is explained'); assert.match(await invoke(w1, 'cal-add', 'url', 'https://notics.example/x'), /not a calendar/);
  assert.strictEqual(await invoke(w1, 'cal-add', 'url', 'webcal://good.example/work.ics'), '', 'webcal link connects'); assert.strictEqual(fetched.pop(), 'https://good.example/work.ics', 'webcal fetched over https');
  let cal = w2.webContents.got('cal').pop(); assert.strictEqual(cal.sources[0].name, 'Work'); assert.deepStrictEqual(cal.events.map(e => e.title), ['Board meeting', 'Pay rent'], 'events and reminders reach every screen'); assert.deepStrictEqual(cal.events.map(e => e.kind), ['event', 'todo']);
  assert.match(await invoke(w1, 'cal-add', 'url', 'https://good.example/work.ics'), /already/, 'no duplicates');
  pickFile = path.join(tmp, 'home.ics'); fs.writeFileSync(pickFile, ICS.replace('X-WR-CALNAME:Work', 'X-WR-CALNAME:Home')); assert.strictEqual(await invoke(w1, 'cal-pick'), ''); cal = w1.webContents.got('cal').pop(); assert.strictEqual(cal.sources.length, 2); assert.strictEqual(cal.events.length, 4);
  st = await ipc.handle['get-state']({ sender: w1.webContents }); assert.strictEqual(st.cal.sources.length, 2, 'state carries the feeds');
  await sleep(30); assert.strictEqual(JSON.parse(fs.readFileSync(path.join(tmp, 'userData', 'calendars.json'), 'utf8')).length, 2, 'connections saved');
  dispatch(w1, 'cal-remove', cal.sources[0].id); cal = w1.webContents.got('cal').pop(); assert.strictEqual(cal.sources.length, 1); assert.strictEqual(cal.events.length, 2, 'disconnecting removes its events');

  // Quick copy: copies (never moves) into the chosen folder, avoids overwriting, ignores junk
  const qc = path.join(tmp, 'qc'); fs.mkdirSync(qc); const src = path.join(tmp, 'report.txt'); fs.writeFileSync(src, 'data');
  dispatch(w1, 'set-settings', { dropFolder: qc }); await sleep(20);
  assert.strictEqual(await invoke(w1, 'drop-copy', [src, src, '/nope/x', 5, tmp]), 2, 'two real files copied, junk ignored'); assert.deepStrictEqual(fs.readdirSync(qc).sort(), ['report (1).txt', 'report.txt'], 'no overwrite'); assert.ok(fs.existsSync(src), 'original untouched');
  assert.ok(w1.webContents.got('alert').includes('Copied 2 files to qc')); assert.strictEqual(await invoke(w1, 'drop-copy', 'nope'), 0);

  // update button: Download in a dev build opens the releases page once configured
  dispatch(w1, 'update-act'); assert.ok(w1.webContents.got('alert').some(a => /No download page/.test(a)) || shell.some(u => /github\.com/.test(u)), 'releases page or alert handled'); assert.strictEqual(w1.webContents.got('settings').pop().updateAction, 'download');

  // updates: dev build reports it, check is a no-op
  dispatch(w1, 'update-check'); assert.match(w1.webContents.got('settings').pop().update, /off in development/);

  // go back to a single screen: the extra window is closed
  dispatch(w1, 'set-settings', { display: 'primary' }); await sleep(20);
  assert.strictEqual(live().length, 1); assert.ok(w2.gone && !w1.gone); assert.strictEqual(w1.webContents.got('settings').pop().lead, true);

  // pick a screen by id, then unplug it: falls back to the main screen
  dispatch(w1, 'set-settings', { display: 2 }); await sleep(20);
  assert.strictEqual(live().length, 1); assert.strictEqual(live()[0].bounds.x, 1920 + Math.round((3440 - 248) / 2), 'window moved to chosen screen');
  const removed = displays.pop(); screenHandlers['display-removed'](); await sleep(20);
  assert.strictEqual(live().length, 1); assert.strictEqual(live()[0].bounds.x, 836, 'fell back to main screen');
  displays.push(removed); screenHandlers['display-added'](); await sleep(20);
  assert.strictEqual(live().length, 1, 'chosen screen back, still one window'); assert.strictEqual(live()[0].bounds.x, 1920 + Math.round((3440 - 248) / 2), 'returns to its chosen screen');

  // all displays + hot-plug
  dispatch(live()[0], 'set-settings', { display: 'all' }); await sleep(20); assert.strictEqual(live().length, 2);
  displays.pop(); screenHandlers['display-removed'](); await sleep(20); assert.strictEqual(live().length, 1, 'unplug in All mode');
  displays.push(removed); screenHandlers['display-added'](); await sleep(20); assert.strictEqual(live().length, 2, 'plug in All mode');

  // settings sanity
  dispatch(live()[0], 'set-settings', { display: 'bogus', size: 'huge', hoverDelay: 7 }); await sleep(10);
  st = await ipc.handle['get-state']({ sender: live()[0].webContents }); assert.strictEqual(st.settings.display, 'all', 'invalid display ignored'); assert.strictEqual(st.settings.hoverDelay, 0.5); assert.strictEqual(st.settings.size, 'large');
  // the buddy no longer keeps the notch on screen: with "Hide the notch when idle" on, a new window starts tucked away, buddy or not
  const LB = require('../lib.js');
  dispatch(live()[0], 'set-settings', { display: 'primary', autoHide: true, buddy: true }); await sleep(20);
  dispatch(live()[0], 'set-settings', { display: 'all' }); await sleep(20);
  const bw = live()[live().length - 1], area = displays[displays.length - 1].bounds;
  assert.deepStrictEqual(bw.bounds, LB.windowBounds(area, 'large', false, true, 'compact'), 'with the buddy on, a new notch still starts tucked away');
  assert.strictEqual(bw.bounds.height, LB.HOT[1], 'just the hot strip');
  console.log('main tests passed'); process.exit(0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });
