const assert = require('assert');
const path = require('path');
const fs = require('fs');
const os = require('os');
const W = require('../wallpapers');

// 1. Live scenes & natural numeric sorting
assert.strictEqual(W.LIVE_SCENES.length, 3, 'three built-in live scenes');
assert.deepStrictEqual(
  W.LIVE_SCENES.map(s => s.title),
  ['Notchy Glow', 'Aurora', 'Waves of Light']
);

const sorted = ['wallpaper 10.jpg', 'wallpaper 2.jpg', 'wallpaper 1.jpg', 'wallpaper 17.jpg'].sort(W.naturalNameCompare);
assert.deepStrictEqual(sorted, ['wallpaper 1.jpg', 'wallpaper 2.jpg', 'wallpaper 10.jpg', 'wallpaper 17.jpg']);

// 2. Built-in wallpapers scan in assets/wallpapers
const builtIn = W.scanBuiltInWallpapers(path.join(__dirname, '..', 'assets', 'wallpapers'));
assert.ok(builtIn.length >= 16, `expected >= 16 pre-installed wallpapers, got ${builtIn.length}`);
assert.strictEqual(builtIn[0].title, 'Wallpaper 1');
assert.strictEqual(builtIn[1].title, 'Wallpaper 2');
assert.strictEqual(builtIn[builtIn.length - 1].title, 'Wallpaper 17');

// 3. Manager state, custom add, next cycling & stop
(async () => {
  const tmpUser = fs.mkdtempSync(path.join(os.tmpdir(), 'dn-wp-test-'));
  const customImg = path.join(tmpUser, 'my-pic.png');
  fs.writeFileSync(customImg, 'fake-png');

  const handlers = {};
  const ipcMain = {
    handle: (ch, fn) => { handlers[ch] = fn; },
    on: (ch, fn) => { handlers[ch] = fn; }
  };
  let lastBroadcast = null;
  const mgr = W.createWallpaperManager({
    appDir: path.join(__dirname, '..'),
    userDataDir: tmpUser,
    BrowserWindow: null,
    screen: null,
    dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [customImg] }) },
    shell: { openPath: () => {} },
    ipcMain,
    send: (_, data) => { lastBroadcast = data; }
  });
  mgr.registerIpc();

  const initial = handlers['wp-list']();
  assert.strictEqual(initial.activeId, null);
  assert.strictEqual(initial.activeTitle, 'Your Windows wallpaper');
  assert.strictEqual(initial.items.length, 3 + builtIn.length);

  // Add custom wallpaper via wp-add
  const added = await handlers['wp-add']({});
  assert.strictEqual(added.items.length, 4 + builtIn.length);
  assert.strictEqual(added.activeTitle, 'My Pic');
  assert.strictEqual(added.canStop, true);

  // Next cycles to Notchy Glow
  const next1 = await handlers['wp-next']();
  assert.strictEqual(next1.activeId, 'live:notchy-glow');
  assert.ok(lastBroadcast && lastBroadcast.activeId === 'live:notchy-glow');

  // Stop restores idle state
  const stopped = await handlers['wp-stop']();
  assert.strictEqual(stopped.activeId, null);
  assert.strictEqual(stopped.activeTitle, 'Your Windows wallpaper');
  assert.strictEqual(stopped.canStop, false);

  fs.rmSync(tmpUser, { recursive: true, force: true });
  console.log('wallpapers.test.js: all assertions passed');
})();
