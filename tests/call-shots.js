// Screenshots of the incoming-call banner and the active call: NODE_PATH=$(npm root -g) SHOTS=dir node tests/call-shots.js
const path = require('path'), { chromium } = require('playwright'), { makeMock } = require('./ui.cases');
const url = 'file://' + path.join(__dirname, '..', 'renderer', 'index.html'), out = process.env.SHOTS || '.';
(async () => {
  const b = await chromium.launch();
  const shot = async (name, w, h, steps) => {
    const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 2 });
    await p.addInitScript(`(${makeMock})(window)`); await p.goto(url);
    await p.evaluate(() => {
      document.body.style.background = 'linear-gradient(135deg,#3a5ba0,#b8527a 60%,#e59a5c)';
      window.__cbs.Settings({ settings: { size: 'medium', openMode: 'click', hoverDelay: 0.2, autoHide: true, showStats: false, openAtLogin: true, keepAwake: false, display: 'primary', shortcuts: [], look: 'black', layout: 'compact', lyrics: true, musicMode: 'all', musicApps: [], nav: ['tray', 'clips'] }, dims: [660, 330], displays: [], lead: true });
    });
    await p.waitForTimeout(500); await p.evaluate(steps); await p.waitForTimeout(1300);
    await p.screenshot({ path: path.join(out, name + '.png') }); await p.close();
  };
  const ring = o => `window.__cbs.Ring(Object.assign({ id: 'r', exe: 'whatsapp.exe', label: 'WhatsApp', color: '#25d366', name: 'Aanya Sharma', initials: 'AS', video: false }, ${JSON.stringify(o || {})}))`;
  await shot('ring-audio', 520, 160, ring());
  await shot('ring-video', 520, 160, ring({ video: true, label: 'Microsoft Teams', color: '#5b5fc7', name: 'Rohan Mehta', initials: 'RM' }));
  await shot('ring-unknown', 520, 160, ring({ name: '+91 98765 43210', initials: '' }));
  await shot('ring-over-open', 740, 400, `window.__island.expand('home'); ${ring()}`);
  await shot('call-compact', 520, 100, `${ring()}; document.getElementById('ringAccept').click()`);
  await shot('call-home', 740, 400, `${ring()}; document.getElementById('ringAccept').click(); window.__island.expand('home')`);
  await b.close();
})();
