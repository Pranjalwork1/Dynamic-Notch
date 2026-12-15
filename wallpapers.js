const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { execFile } = require('child_process');

const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.bmp']);
const VIDEO_EXTS = new Set(['.mp4', '.webm', '.mov', '.m4v']);

const LIVE_SCENES = [
  { id: 'live:notchy-glow', title: 'Notchy Glow', kind: 'live', scene: 'notchy-glow', label: 'Built in' },
  { id: 'live:aurora', title: 'Aurora', kind: 'live', scene: 'aurora', label: 'Built in' },
  { id: 'live:waves', title: 'Waves of Light', kind: 'live', scene: 'waves', label: 'Built in' }
];

function naturalNameCompare(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

function formatWallpaperTitle(filename) {
  const stem = path.basename(filename, path.extname(filename));
  return stem.replace(/[_-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
}

function scanBuiltInWallpapers(dir) {
  try {
    if (!fs.existsSync(dir)) return [];
    const files = fs.readdirSync(dir)
      .filter(f => IMAGE_EXTS.has(path.extname(f).toLowerCase()))
      .sort(naturalNameCompare);
    return files.map(f => {
      const full = path.join(dir, f);
      return {
        id: `builtin:${f}`,
        title: formatWallpaperTitle(f),
        kind: 'image',
        label: 'Built in',
        path: full,
        url: pathToFileURL(full).href
      };
    });
  } catch {
    return [];
  }
}

function setWindowsStaticWallpaper(filePath) {
  return new Promise(resolve => {
    if (process.platform !== 'win32' || !filePath || !fs.existsSync(filePath)) {
      return resolve(false);
    }
    const safe = String(filePath).replace(/'/g, "''");
    const ps = [
      "Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public class WP { [DllImport(\"user32.dll\", CharSet=CharSet.Unicode)] public static extern int SystemParametersInfo(int uAction, int uParam, string lpvParam, int fuWinIni); }'",
      `[WP]::SystemParametersInfo(20, 0, '${safe}', 3) | Out-Null`
    ].join('; ');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true }, err => {
      resolve(!err);
    });
  });
}

function getWindowsCurrentWallpaper() {
  return new Promise(resolve => {
    if (process.platform !== 'win32') return resolve('');
    const ps = "(Get-ItemProperty -Path 'HKCU:\\Control Panel\\Desktop' -Name Wallpaper -ErrorAction SilentlyContinue).Wallpaper";
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true }, (err, stdout) => {
      if (err) return resolve('');
      resolve(String(stdout || '').trim());
    });
  });
}

function sendWindowToBottom(hwndBuf) {
  if (process.platform !== 'win32' || !hwndBuf || hwndBuf.length < 4) return;
  try {
    const hwnd = hwndBuf.length >= 8 ? hwndBuf.readBigInt64LE(0).toString() : hwndBuf.readInt32LE(0).toString();
    const ps = [
      "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class ZOrd { [DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int cx, int cy, uint flags); }'",
      `[ZOrd]::SetWindowPos([IntPtr]${hwnd}, [IntPtr]1, 0, 0, 0, 0, 0x0013) | Out-Null`
    ].join('; ');
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps], { windowsHide: true }, () => {});
  } catch {}
}

function createWallpaperManager({ appDir, userDataDir, BrowserWindow, screen, dialog, shell, ipcMain, send }) {
  const builtInDir = path.join(appDir, 'assets', 'wallpapers');
  const stateFile = path.join(userDataDir, 'wallpapers.json');
  const liveHtml = path.join(appDir, 'renderer', 'live-wallpaper.html');

  let state = { custom: [], activeId: null, originalPath: '', shuffling: false };
  let liveWins = [];
  let shuffleTimer = null;

  function loadState() {
    try {
      const raw = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        state = {
          custom: Array.isArray(raw.custom) ? raw.custom.filter(c => c && c.path && fs.existsSync(c.path)) : [],
          activeId: typeof raw.activeId === 'string' ? raw.activeId : null,
          originalPath: typeof raw.originalPath === 'string' ? raw.originalPath : '',
          shuffling: Boolean(raw.shuffling)
        };
      }
    } catch {}
  }

  function saveState() {
    try {
      fs.mkdirSync(path.dirname(stateFile), { recursive: true });
      fs.writeFileSync(stateFile, JSON.stringify(state, null, 2));
    } catch {}
  }

  function getAllItems() {
    const customItems = state.custom.map(c => ({
      id: c.id,
      title: c.title,
      kind: c.kind,
      label: 'Custom',
      path: c.path,
      url: pathToFileURL(c.path).href
    }));
    return [
      ...customItems,
      ...LIVE_SCENES.map(s => ({ ...s })),
      ...scanBuiltInWallpapers(builtInDir)
    ];
  }

  function getSnapshot() {
    const items = getAllItems();
    const active = items.find(i => i.id === state.activeId) || null;
    return {
      items,
      activeId: active ? active.id : null,
      activeTitle: active ? active.title : 'Your Windows wallpaper',
      shuffling: state.shuffling,
      canStop: Boolean(active || state.shuffling || liveWins.length)
    };
  }

  function broadcast() {
    if (typeof send === 'function') send('wallpaper-state', getSnapshot());
  }

  function closeLiveWindows() {
    for (const w of liveWins) {
      try { if (!w.isDestroyed()) w.close(); } catch {}
    }
    liveWins = [];
  }

  function openLiveWindows(item) {
    closeLiveWindows();
    if (!BrowserWindow || !screen) return;
    const displays = screen.getAllDisplays();
    for (const d of displays) {
      const { x, y, width, height } = d.bounds;
      const bw = new BrowserWindow({
        x, y, width, height,
        frame: false,
        transparent: false,
        backgroundColor: '#04050a',
        focusable: false,
        skipTaskbar: true,
        hasShadow: false,
        resizable: false,
        movable: false,
        show: false,
        webPreferences: { contextIsolation: true, nodeIntegration: false }
      });
      bw.setIgnoreMouseEvents(true);
      const q = item.kind === 'live'
        ? `?kind=live&scene=${encodeURIComponent(item.scene)}`
        : `?kind=video&src=${encodeURIComponent(item.url)}`;
      bw.loadFile(liveHtml, { search: q }).catch(() => {});
      bw.once('ready-to-show', () => {
        if (bw.isDestroyed()) return;
        bw.showInactive();
        sendWindowToBottom(bw.getNativeWindowHandle());
      });
      bw.on('focus', () => sendWindowToBottom(bw.getNativeWindowHandle()));
      liveWins.push(bw);
    }
  }

  async function applyById(id) {
    const items = getAllItems();
    const item = items.find(i => i.id === id);
    if (!item) return getSnapshot();

    if (!state.originalPath) {
      const cur = await getWindowsCurrentWallpaper();
      if (cur && fs.existsSync(cur)) state.originalPath = cur;
    }

    state.activeId = item.id;
    saveState();

    if (item.kind === 'image') {
      closeLiveWindows();
      await setWindowsStaticWallpaper(item.path);
    } else {
      openLiveWindows(item);
    }
    broadcast();
    return getSnapshot();
  }

  async function nextWallpaper() {
    const items = getAllItems();
    if (!items.length) return getSnapshot();
    const idx = items.findIndex(i => i.id === state.activeId);
    const next = items[(idx + 1) % items.length];
    return applyById(next.id);
  }

  async function pickRandomWallpaper() {
    const items = getAllItems();
    if (!items.length) return getSnapshot();
    const pool = items.length > 1 ? items.filter(i => i.id !== state.activeId) : items;
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return applyById(pick.id);
  }

  function startShuffleTimer() {
    clearInterval(shuffleTimer);
    if (state.shuffling) {
      shuffleTimer = setInterval(() => { pickRandomWallpaper(); }, 5 * 60 * 1000);
    }
  }

  async function toggleShuffle() {
    state.shuffling = !state.shuffling;
    saveState();
    startShuffleTimer();
    if (state.shuffling) await pickRandomWallpaper();
    else broadcast();
    return getSnapshot();
  }

  async function stopWallpaper() {
    state.shuffling = false;
    clearInterval(shuffleTimer);
    shuffleTimer = null;
    closeLiveWindows();
    const orig = state.originalPath;
    state.activeId = null;
    saveState();
    if (orig && fs.existsSync(orig)) {
      await setWindowsStaticWallpaper(orig);
    }
    broadcast();
    return getSnapshot();
  }

  async function addCustomPaths(paths) {
    if (!Array.isArray(paths) || !paths.length) return getSnapshot();
    let lastAdded = null;
    for (const p of paths) {
      if (typeof p !== 'string' || !fs.existsSync(p)) continue;
      const ext = path.extname(p).toLowerCase();
      const kind = VIDEO_EXTS.has(ext) ? 'video' : IMAGE_EXTS.has(ext) ? 'image' : null;
      if (!kind) continue;
      const existing = state.custom.find(c => c.path.toLowerCase() === p.toLowerCase());
      if (existing) { lastAdded = existing; continue; }
      const item = {
        id: `custom:${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        title: formatWallpaperTitle(p),
        kind,
        path: p
      };
      state.custom.unshift(item);
      lastAdded = item;
    }
    saveState();
    if (lastAdded) return applyById(lastAdded.id);
    broadcast();
    return getSnapshot();
  }

  async function pickAndAddCustom(parentWin) {
    const r = await dialog.showOpenDialog(parentWin || undefined, {
      title: 'Choose a picture or video wallpaper',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Pictures & Videos', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'mp4', 'webm', 'mov', 'm4v'] }
      ]
    });
    if (r.canceled || !r.filePaths.length) return getSnapshot();
    return addCustomPaths(r.filePaths);
  }

  function registerIpc(winOf) {
    loadState();
    if (state.shuffling) startShuffleTimer();

    ipcMain.handle('wp-list', () => getSnapshot());
    ipcMain.handle('wp-apply', (_, id) => applyById(id));
    ipcMain.handle('wp-next', () => nextWallpaper());
    ipcMain.handle('wp-shuffle', () => toggleShuffle());
    ipcMain.handle('wp-stop', () => stopWallpaper());
    ipcMain.handle('wp-add', e => pickAndAddCustom(winOf ? winOf(e) : undefined));
    ipcMain.handle('wp-add-paths', (_, paths) => addCustomPaths(paths));
    ipcMain.on('wp-open-library', () => {
      try {
        fs.mkdirSync(builtInDir, { recursive: true });
        shell.openPath(builtInDir);
      } catch {}
    });
  }

  return {
    registerIpc,
    getSnapshot,
    closeLiveWindows,
    applyById,
    nextWallpaper,
    stopWallpaper
  };
}

module.exports = {
  LIVE_SCENES,
  naturalNameCompare,
  formatWallpaperTitle,
  scanBuiltInWallpapers,
  createWallpaperManager
};
