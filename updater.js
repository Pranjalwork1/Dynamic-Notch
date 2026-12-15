// Signed, verified updates. Wraps electron-updater so the policy is testable without Electron.
//
// What protects the user (all enforced by electron-updater, configured in package.json):
//  1. The update feed lists a sha512 for the installer; a download that doesn't match is discarded.
//  2. On Windows, before the installer is accepted its Authenticode signature is checked against
//     build.win.publisherName. A package that isn't signed by that publisher is deleted, never installed.
//  3. Downgrades are refused, pre-releases are ignored, and nothing installs until the user quits the app
//     or presses "Install and Relaunch".
// "update-downloaded" is only emitted after 1 and 2 pass, so that's the only event we treat as ready.
//
// Every status line comes with the action the update button should offer:
//   'check'    Check now                  (idle, up to date, or a failed check you can retry)
//   'busy'     Checking... / Downloading  (button disabled)
//   'install'  Install and Relaunch       (a verified update is waiting)
//   'download' Download                   (this copy can't update itself: dev build, portable copy, Store copy,
//                                          read-only install, or a package that failed verification)
const HOURS = 3600e3;

// Where "Download" goes. Returns null until build.publish points at a real GitHub repo.
function releasesUrl(pkg) {
  const p = pkg && pkg.build && Array.isArray(pkg.build.publish) ? pkg.build.publish[0] : null;
  if (!p || p.provider !== 'github' || !/^[\w.-]+$/.test(p.owner || '') || /REPLACE/i.test(p.owner) || !/^[\w.-]+$/.test(p.repo || '')) return null;
  return `https://github.com/${p.owner}/${p.repo}/releases/latest`;
}

function setup({ isPackaged, autoUpdater, onStatus = () => {}, notify = () => {}, portable = false }) {
  const idle = { check() {}, install() {}, enabled: false };
  if (!isPackaged) { onStatus('Updates are off in development builds', 'download'); return { ...idle, action: 'download' }; }
  if (!autoUpdater) { onStatus('Updates unavailable', 'download'); return { ...idle, action: 'download' }; }
  if (portable) {
    const text = (typeof process !== 'undefined' && process.windowsStore)
      ? 'Updates are managed automatically by the Microsoft Store'
      : "This copy can't update itself. Download the latest version";
    onStatus(text, 'download');
    return { ...idle, action: 'download' };
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;
  autoUpdater.allowPrerelease = false;
  let busy = false, ready = false, lastPct = -10, version = '', releaseNotes = '';
  const api = { enabled: true, intervalMs: 6 * HOURS, action: 'check' };
  const say = (t, a, notes) => { api.action = a; if (notes !== undefined) releaseNotes = notes; onStatus(t, a, releaseNotes); };
  autoUpdater.on('checking-for-update', () => say('Checking for updates', 'busy'));
  autoUpdater.on('update-not-available', () => { busy = false; say('You have the latest version', ready ? 'install' : 'check'); });
  autoUpdater.on('update-available', i => {
    version = i && i.version ? i.version : '';
    const notes = i && i.releaseNotes ? (Array.isArray(i.releaseNotes) ? i.releaseNotes.map(n => n.note).join('\n') : String(i.releaseNotes)) : '';
    lastPct = -10;
    say(`Downloading ${version ? 'version ' + version : 'an update'}`, 'busy', notes);
  });
  autoUpdater.on('download-progress', p => {
    const pct = Math.floor((p && p.percent) || 0);
    if (pct - lastPct >= 5 || pct === 100) { lastPct = pct; say(`Downloading ${version ? 'version ' + version : 'an update'} (${pct}%)`, 'busy'); }
  });
  autoUpdater.on('update-downloaded', i => {
    busy = false; ready = true;
    const v = i && i.version ? ' ' + i.version : '';
    const notes = i && i.releaseNotes ? (Array.isArray(i.releaseNotes) ? i.releaseNotes.map(n => n.note).join('\n') : String(i.releaseNotes)) : releaseNotes;
    say(`Update${v} signed and verified. It installs when you quit`, 'install', notes);
    notify(`Update${v} ready, installs on quit`);
  });
  autoUpdater.on('error', e => {
    busy = false;
    const msg = String((e && e.message) || e || '');
    if (/sign|publisher|sha512|checksum|integrity/i.test(msg)) say('An update failed verification and was not installed', 'download');
    else if (/app-update\.yml|EACCES|EPERM|read-only|not writable/i.test(msg)) say("This copy can't update itself. Download the latest version", 'download');
    else say('Could not check for updates', ready ? 'install' : 'check');
  });
  api.check = () => {
    if (busy || ready) return;   // once an update is verified and waiting there is nothing more to look for
    busy = true;
    Promise.resolve().then(() => autoUpdater.checkForUpdates()).catch(() => { busy = false; say('Could not check for updates', 'check'); });
  };
  // Only offered after "update-downloaded", so what gets installed has already passed both checks above.
  api.install = () => { if (ready) autoUpdater.quitAndInstall(false, true); };
  return api;
}
module.exports = { setup, releasesUrl };
