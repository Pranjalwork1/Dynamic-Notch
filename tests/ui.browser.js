// Real-Chromium run of the same UI cases, plus layout checks that jsdom can't do.
// Needs Playwright with Chromium:  NODE_PATH=$(npm root -g) node tests/ui.browser.js
const path = require('path');
const { chromium } = require('playwright');
const { makeMock, makeAssert, runCases } = require('./ui.cases');
const url = 'file://' + path.join(__dirname, '..', 'renderer', 'index.html');
const SHOTS = process.env.SHOTS;

(async () => {
  const browser = await chromium.launch();
  const fail = [];

  // 1. behaviour
  const page = await browser.newPage({ viewport: { width: 700, height: 420 } });
  const errors = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(`(${makeMock})(window)`);
  await page.goto(url);
  try { await page.evaluate(`(async () => { const assert = (${makeAssert})(); return (${runCases})(window, assert); })()`); console.log('behaviour cases passed'); }
  catch (e) { fail.push('behaviour: ' + e.message); }
  if (errors.length) fail.push('page errors: ' + errors.join(' | '));
  await page.close();

  // 2. layout at all three sizes: nothing may overflow, grid is roomy, calendar and home are tidy
  for (const [size, [ew, eh]] of Object.entries({ small: [580, 300], medium: [660, 330], large: [740, 370] })) {
    const p = await browser.newPage({ viewport: { width: ew + 48, height: eh + 24 }, deviceScaleFactor: 2 });
    await p.addInitScript(`(${makeMock})(window)`);
    await p.goto(url);
    await p.evaluate(({ ew, eh }) => {
      const i = document.getElementById('island'); i.style.setProperty('--ew', ew + 'px'); i.style.setProperty('--eh', eh + 'px');
      window.__island.expand('home');
      window.__cbs.Cal({ sources: [{ id: 's', name: 'Work', kind: 'url', count: 1, error: '' }], events: [{ id: 'x', title: 'Design review', at: Date.now() + 3600e3, end: Date.now() + 7200e3, kind: 'event', cal: 'Work' }] });
      window.__cbs.Media({ active: true, current: 'Spotify.exe', sessions: [{ id: 'Spotify.exe', title: 'Blinding Lights', artist: 'The Weeknd', playing: true, pos: 60, end: 200 }, { id: 'MSEdge', title: 'Lofi stream', artist: 'YouTube', playing: true, pos: 5, end: 100 }] });
      window.__cbs.Sys({ vol: 62, muted: false, bright: 80, micMuted: false });
      window.__cbs.Wifi({ ssid: 'Home', signal: 80 });
      window.__cbs.Settings({ settings: { size: 'medium', openMode: 'hover', hoverDelay: 0.2, autoHide: true, showStats: false, openAtLogin: true, keepAwake: false, display: 'primary', shortcuts: [{ name: 'Start Work', target: 'https://a.com' }, { name: 'Notes', target: 'x' }] }, dims: [ew, eh], displays: [], lead: true });
    }, { ew, eh });
    await p.waitForTimeout(900);
    const measure = async tab => { await p.evaluate(t => window.__island.showTab(t), tab); await p.waitForTimeout(500); return p.evaluate(t => {
      const tabEl = document.getElementById('tab-' + t), panel = document.querySelector('.panel').getBoundingClientRect(), isl = document.getElementById('island').getBoundingClientRect();
      const kids = Array.from(tabEl.querySelectorAll('*')).filter(e => e.offsetParent !== null && !e.closest('[hidden]'));
      const out = kids.filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.right > isl.right - 8 || r.left < isl.left + 8); }).map(e => e.id || e.className || e.tagName);
      const cols = getComputedStyle(document.querySelector('.gpage')).gridTemplateColumns.split(' ').length;
      const tile = document.querySelector('.tile') && document.querySelector('.tile').getBoundingClientRect();
      return { sideOverflow: out, scrollX: tabEl.scrollWidth > tabEl.clientWidth + 1, scrollY: tabEl.scrollHeight - tabEl.clientHeight, cols, tileH: tile && Math.round(tile.height), tileW: tile && Math.round(tile.width) };
    }, tab); };
    const home = await measure('home'), grid = await measure('grid'), cal = await measure('calendar'), set = await measure('settings');
    console.log(size, JSON.stringify({ home: [home.sideOverflow, home.scrollX, home.scrollY], grid: { cols: grid.cols, tile: grid.tileW + 'x' + grid.tileH, scrollY: grid.scrollY }, cal: [cal.sideOverflow, cal.scrollX, cal.scrollY] }));
    if (home.sideOverflow.length || home.scrollX) fail.push(`${size} home overflows sideways: ${home.sideOverflow}`);
    if (size !== 'small' && home.scrollY > 0) fail.push(`${size} home scrolls vertically by ${home.scrollY}px`);
    if (grid.cols !== 5) fail.push(`${size} grid has ${grid.cols} columns`);
    if (grid.tileH < 60 || grid.tileW < 80) fail.push(`${size} grid tiles too small ${grid.tileW}x${grid.tileH}`);
    if (size !== 'small' && grid.scrollY > 0) fail.push(`${size} grid scrolls by ${grid.scrollY}px`);
    if (cal.sideOverflow.length || cal.scrollX) fail.push(`${size} calendar overflows sideways: ${cal.sideOverflow}`);
    if (size !== 'small' && cal.scrollY > 0) fail.push(`${size} calendar scrolls vertically by ${cal.scrollY}px`);
    if (SHOTS && size === 'medium') {
      for (const t of ['home', 'grid', 'calendar', 'settings', 'timer', 'tray']) { await p.evaluate(t => window.__island.showTab(t), t); await p.waitForTimeout(450); await p.screenshot({ path: path.join(SHOTS, `medium-${t}.png`) }); }
      await p.evaluate(() => window.__island.collapse()); await p.waitForTimeout(900);
      await p.evaluate(() => window.__cbs.Alert('Downloaded Report.pdf')); await p.waitForTimeout(700);
      await p.setViewportSize({ width: 420, height: 70 }); await p.screenshot({ path: path.join(SHOTS, 'notch-download.png') });
    }
    await p.close();
  }
  await browser.close();
  if (fail.length) { console.error('FAIL\n- ' + fail.join('\n- ')); process.exit(1); }
  console.log('browser tests passed');
})().catch(e => { console.error('FAIL', e); process.exit(1); });
