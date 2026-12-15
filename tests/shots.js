// Screenshots of the new v0.8 looks: NODE_PATH=$(npm root -g) SHOTS=dir node tests/shots.js
const path = require('path'), { chromium } = require('playwright'), { makeMock } = require('./ui.cases');
const url = 'file://' + path.join(__dirname, '..', 'renderer', 'index.html'), out = process.env.SHOTS || '.';
(async () => {
  const b = await chromium.launch();
  const shot = async (name, w, h, dims, extra, look, layout) => {
    const p = await b.newPage({ viewport: { width: w + 48, height: h + 24 }, deviceScaleFactor: 2 });
    await p.addInitScript(`(${makeMock})(window)`); await p.goto(url);
    await p.evaluate(({ dims, look, layout }) => {
      const i = document.getElementById('island'); i.style.setProperty('--ew', dims[0] + 'px'); i.style.setProperty('--eh', dims[1] + 'px');
      document.body.style.background = 'linear-gradient(135deg,#3a5ba0,#b8527a 60%,#e59a5c)';
      window.__cbs.Settings({ settings: { size: 'medium', openMode: 'click', hoverDelay: 0.2, autoHide: true, showStats: false, openAtLogin: true, keepAwake: false, display: 'primary', shortcuts: [], look, layout, lyrics: true, musicMode: 'all', musicApps: [], nav: ['tray', 'clips'] }, dims, displays: [], lead: true });
      window.__island.expand('home');
      window.__cbs.Media({ active: true, current: 'Spotify.exe', sessions: [{ id: 'Spotify.exe', title: 'Blinding Lights', artist: 'The Weeknd', playing: true, pos: 30, end: 200 }] });
      window.__cbs.Cal({ sources: [{ id: 's', name: 'Work', kind: 'url', count: 1, error: '' }], events: [{ id: 'x', title: 'Design review', at: Date.now() + 3600e3, end: Date.now() + 7200e3, kind: 'event', cal: 'Work' }, { id: 't', title: 'Pay rent', at: Date.now() + 7200e3, kind: 'todo', cal: 'Work' }] });
      window.__cbs.Sys({ vol: 62, muted: false, bright: 80, micMuted: false }); window.__cbs.Wifi({ ssid: 'Home', signal: 80 });
    }, { dims, look, layout });
    await p.waitForTimeout(1200); await p.evaluate(extra); await p.waitForTimeout(900);
    await p.screenshot({ path: path.join(out, name + '.png') }); await p.close();
  };
  await shot('glass-home', 660, 330, [660, 330], '0', 'glass', 'compact');
  await shot('call-downloads', 660, 330, [660, 330], `window.__cbs.Call('WhatsApp'); window.__cbs.Downloads([{ name: 'movie.mp4.crdownload', label: 'movie.mp4', size: 5e6, speed: 1.2e6, path: 'x' }])`, 'black', 'compact');
  await shot('ask', 660, 330, [660, 330], `window.__cbs.Agent({ id: 'a', agent: 'claude', name: 'Claude Code', title: 'Claude Code wants to use Bash', detail: 'npm run build && npm test -- --coverage\\n'.repeat(12), cwd: 'C:\\\\Users\\\\me\\\\project' })`, 'glass', 'compact');
  await shot('elongated', 1040, 254, [1040, 254], `window.__island.showTab('home')`, 'glass', 'elongated');
  await b.close();
})();
