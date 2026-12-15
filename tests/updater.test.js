const assert = require('assert'), { EventEmitter } = require('events'), { setup } = require('../updater');
const tick = () => new Promise(r => setImmediate(r));
(async () => {
  const status = [], notes = [], opts = au => ({ isPackaged: true, autoUpdater: au, onStatus: s => status.push(s), notify: t => notes.push(t) });
  // dev builds never update
  let u = setup({ isPackaged: false, autoUpdater: new EventEmitter(), onStatus: s => status.push(s) }); assert.strictEqual(u.enabled, false); u.check(); assert.match(status.pop(), /off in development/);
  u = setup({ isPackaged: true, autoUpdater: null, onStatus: s => status.push(s) }); assert.strictEqual(u.enabled, false); assert.match(status.pop(), /unavailable/);
  // safe defaults
  const au = Object.assign(new EventEmitter(), { checks: 0, checkForUpdates() { this.checks++; return Promise.resolve(); } });
  u = setup(opts(au)); assert.ok(u.enabled && u.intervalMs === 6 * 3600e3);
  assert.strictEqual(au.autoDownload, true); assert.strictEqual(au.autoInstallOnAppQuit, true); assert.strictEqual(au.allowDowngrade, false, 'no downgrades'); assert.strictEqual(au.allowPrerelease, false, 'no pre-releases');
  // one check at a time
  u.check(); u.check(); await tick(); assert.strictEqual(au.checks, 1, 'overlapping checks ignored');
  au.emit('checking-for-update'); assert.match(status.pop(), /Checking/);
  au.emit('update-not-available'); assert.match(status.pop(), /latest version/); u.check(); await tick(); assert.strictEqual(au.checks, 2, 'can check again');
  // nothing is called "verified" until the updater says the download passed its checks
  au.emit('update-available', { version: '1.2.3' }); assert.match(status.pop(), /Downloading version 1\.2\.3/); assert.strictEqual(notes.length, 0);
  au.emit('download-progress', { percent: 50 }); assert.strictEqual(notes.length, 0);
  au.emit('update-downloaded', { version: '1.2.3' }); assert.match(status.pop(), /signed and verified.*installs when you quit/i); assert.match(notes[0], /1\.2\.3 ready/);
  // failed verification is reported as such and nothing is announced as ready
  u.check(); await tick();
  au.emit('error', new Error('New version 9.9.9 is not signed by the application owner: publisherNames: Foo')); assert.match(status.pop(), /failed verification and was not installed/); assert.strictEqual(notes.length, 1);
  u.check(); await tick(); au.emit('error', new Error('sha512 checksum mismatch, expected a, got b')); assert.match(status.pop(), /failed verification/);
  u.check(); await tick(); au.emit('error', new Error('net::ERR_INTERNET_DISCONNECTED')); assert.match(status.pop(), /Could not check/);
  // a rejected check does not wedge the updater
  const bad = Object.assign(new EventEmitter(), { n: 0, checkForUpdates() { this.n++; return Promise.reject(new Error('offline')); } });
  u = setup(opts(bad)); u.check(); await tick(); await tick(); assert.match(status.pop(), /Could not check/); u.check(); await tick(); assert.strictEqual(bad.n, 2);
  const thrower = Object.assign(new EventEmitter(), { checkForUpdates() { throw new Error('sync boom'); } });
  u = setup(opts(thrower)); u.check(); await tick(); await tick(); assert.match(status.pop(), /Could not check/);
  // the update button: what it offers in each state
  const acts = [], o2 = au2 => ({ isPackaged: true, autoUpdater: au2, onStatus: (s, a) => acts.push(a), notify() {} });
  const a3 = Object.assign(new EventEmitter(), { quit: 0, checkForUpdates() { return Promise.resolve(); }, quitAndInstall(...x) { this.quit = x; } });
  u = setup(o2(a3)); a3.emit('update-not-available'); assert.strictEqual(acts.pop(), 'check'); a3.emit('checking-for-update'); assert.strictEqual(acts.pop(), 'busy');
  u.install(); assert.strictEqual(a3.quit, 0, 'nothing to install before a verified download'); a3.emit('update-available', { version: '2.0.0' }); a3.emit('download-progress', { percent: 40 }); assert.strictEqual(acts.pop(), 'busy');
  a3.emit('update-downloaded', { version: '2.0.0' }); assert.strictEqual(acts.pop(), 'install'); assert.strictEqual(u.action, 'install'); u.install(); assert.deepStrictEqual(a3.quit, [false, true], 'Install and Relaunch');
  u = setup(o2(a3)); a3.emit('error', new Error('sha512 checksum mismatch')); assert.strictEqual(acts.pop(), 'download', 'failed verification: get it yourself');
  u = setup(o2(a3)); a3.emit('error', new Error("ENOENT: app-update.yml")); assert.strictEqual(acts.pop(), 'download', 'copy that cannot update itself'); a3.emit('error', new Error('net::ERR_FAILED')); assert.strictEqual(acts.pop(), 'check');
  u = setup({ ...o2(a3), portable: true }); assert.strictEqual(acts.pop(), 'download'); assert.strictEqual(u.enabled, false);
  u = setup({ isPackaged: false, autoUpdater: a3, onStatus: (s, a) => acts.push(a) }); assert.strictEqual(acts.pop(), 'download');
  const { releasesUrl } = require('../updater');
  assert.strictEqual(releasesUrl({ build: { publish: [{ provider: 'github', owner: 'me', repo: 'win-island' }] } }), 'https://github.com/me/win-island/releases/latest'); assert.strictEqual(releasesUrl({ build: { publish: [{ provider: 'github', owner: 'REPLACE_WITH_GITHUB_USER', repo: 'x' }] } }), null); assert.strictEqual(releasesUrl({}), null);
  console.log('updater tests passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
