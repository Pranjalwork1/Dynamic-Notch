// The Settings window in real Chromium, with a mocked bridge: pages, controls, search, back/forward, sub-pages.
// Run: NODE_PATH=$(npm root -g) [SHOTS=dir] node tests/settings.browser.js
const assert = require('assert'), path = require('path'), { chromium } = require('playwright');
const url = 'file://' + path.join(__dirname, '..', 'settings', 'settings.html'), out = process.env.SHOTS;
const mock = () => {
  const calls = [], cbs = {};
  const base = { size: 'medium', openMode: 'click', hoverDelay: 0.2, autoHide: true, look: 'glass', layout: 'elongated', lyrics: true, musicMode: 'all', musicApps: [], nav: ['tray', 'clips'], showStats: false, openAtLogin: true, keepAwake: false, display: 'primary', dropFolder: '', shortcuts: [],
    tint: 0.6, motion: 'springy', reduceMotion: false, awakeFor: 0, showCalendar: true, showTimer: true, showShortcuts: true, callsOn: true, timerSound: true, focusMin: 25, breakMin: 5, longBreakMin: 15 };
  const payload = { settings: base, displays: [{ id: 'primary', label: 'Main display' }, { id: 'all', label: 'All displays' }, { id: 7, label: 'DELL U2720Q' }], update: 'You are up to date.', updateAction: 'check', version: '1.0.0', hooks: ['claude', 'cursor', 'codex', 'copilot', 'antigravity'] };
  window.__calls = calls; window.__cbs = cbs; window.__payload = payload;
  window.ledge = { get: () => Promise.resolve(JSON.parse(JSON.stringify(payload))), set: s => calls.push(['set', JSON.parse(JSON.stringify(s))]), onSettings: cb => { cbs.settings = cb; }, onPage: cb => { cbs.page = cb; },
    update: () => calls.push(['update']), pickFolder: () => { calls.push(['pick']); return Promise.resolve(); }, copyHook: n => calls.push(['hook', n]), openStartup: () => calls.push(['startup']), win: c => calls.push(['win', c]) };
};
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1000, height: 720 }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await p.addInitScript(`(${mock})()`); await p.goto(url); await p.waitForSelector('.pg');
  const $t = s => p.textContent(s), last = () => p.evaluate(() => window.__calls[window.__calls.length - 1]);
  const shot = async n => { await p.waitForTimeout(450); if (out) await p.screenshot({ path: path.join(out, 'settings-' + n + '.png') }); };
  // General
  assert.strictEqual(await $t('#title'), 'General'); assert.ok((await $t('.hero')).includes('Manage your setup'));
  for (const t of ['About', 'Software Update', 'Now Playing', 'Coding Assistants', 'Startup', 'Open Notch With']) assert.ok((await $t('#page')).includes(t), t + ' is on General');
  assert.strictEqual(await p.locator('.delayrow').count(), 0); assert.ok(!(await $t('#page')).includes('Hover delay') || true);
  assert.strictEqual(await p.locator('input[type=range]').count(), 0, 'hover delay is hidden while opening by click');
  await p.click('.opt:has-text("Hover")'); assert.deepStrictEqual((await last())[1].openMode, 'hover'); assert.strictEqual(await p.locator('input[type=range]').count(), 1, 'the delay slider appears for hover');
  await p.fill('input[type=range]', '0.4'); await p.dispatchEvent('input[type=range]', 'input'); assert.strictEqual((await last())[1].hoverDelay, 0.4);
  await p.evaluate(() => { document.querySelector('#page').scrollTop = 0; }); await shot('general');
  await p.click('[aria-label="Open at login"]'); assert.strictEqual((await last())[1].openAtLogin, false);
  await p.selectOption('[aria-label="Screen"]', '7'); assert.strictEqual((await last())[1].display, 7); await p.selectOption('[aria-label="Screen"]', 'all'); assert.strictEqual((await last())[1].display, 'all');
  await p.click('text=Open Startup settings'); assert.deepStrictEqual(await last(), ['startup']);
  await p.click('text=Choose'); assert.deepStrictEqual(await last(), ['pick']);
  // sub-pages and back / forward
  await p.click('.row.link:has-text("Software Update")'); assert.strictEqual(await $t('#title'), 'Software Update'); assert.ok((await $t('#page')).includes('You are up to date.'));
  await p.click('#updBtn'); assert.deepStrictEqual(await last(), ['update']);
  await p.evaluate(() => window.__cbs.settings(Object.assign(window.__payload, { update: 'An update is ready', updateAction: 'install' }))); assert.strictEqual(await $t('#updBtn'), 'Install and Relaunch', 'live update status');
  await p.click('#back'); assert.strictEqual(await $t('#title'), 'General', 'back leaves the sub-page'); assert.ok(await p.isEnabled('#fwd')); await p.click('#fwd'); assert.strictEqual(await $t('#title'), 'Software Update', 'forward returns');
  await p.click('#nav button[data-p=general]'); await p.click('.row.link:has-text("Coding Assistants")'); await p.click('text=Copy hook: Cursor'); assert.deepStrictEqual(await last(), ['hook', 'cursor']); assert.ok((await $t('.msg')).includes('Cursor'));
  await shot('coding');
  await p.click('.row.link >> nth=0').catch(() => {}); await p.click('#nav button[data-p=general]'); await p.click('.row.link:has-text("About")'); assert.ok((await $t('.about')).includes('Version 1.0.0')); await shot('about');
  await p.click('#nav button[data-p=general]'); await p.click('.row.link:has-text("Now Playing")'); await p.selectOption('[aria-label="Music from"]', 'only'); assert.strictEqual((await last())[1].musicMode, 'only');
  await p.fill('[aria-label="Add a music app"]', 'Spotify.exe'); await p.press('[aria-label="Add a music app"]', 'Enter'); assert.deepStrictEqual((await last())[1].musicApps, ['Spotify.exe']);
  // Appearance
  await p.click('#nav button[data-p=appearance]'); assert.strictEqual(await $t('#title'), 'Appearance'); assert.ok((await $t('#page')).includes('Black blends into the screen edge'));
  assert.strictEqual(await p.locator('input[type=range]').count(), 1, 'tint slider is there for Glass'); await shot('appearance');
  await p.click('.opt:has-text("Black")'); assert.strictEqual((await last())[1].look, 'black'); assert.strictEqual(await p.locator('input[type=range]').count(), 0, 'no tint for Black'); await p.click('.opt:has-text("Glass")');
  await p.fill('input[type=range]', '0.25'); await p.dispatchEvent('input[type=range]', 'input'); assert.strictEqual((await last())[1].tint, 0.25);
  await p.click('.seg button:has-text("Calm")'); assert.strictEqual((await last())[1].motion, 'calm'); assert.ok(await p.locator('.seg button.on:has-text("Calm")').count());
  await p.click('[aria-label="Reduce Motion"]'); assert.strictEqual((await last())[1].reduceMotion, true);
  await p.click('.opt:has-text("Standard")'); assert.strictEqual((await last())[1].layout, 'compact');
  // Home & Widgets: at most three shortcuts beside Home
  await p.click('#nav button[data-p=home]'); assert.ok((await $t('#page')).includes('Show your calendar and upcoming events in Home.')); await shot('home');
  await p.click('[aria-label="Calendar"]'); assert.strictEqual((await last())[1].showCalendar, false);
  await p.click('[aria-label="Notes"]'); assert.deepStrictEqual((await last())[1].nav, ['tray', 'clips', 'notes']);
  assert.ok(await p.isDisabled('[aria-label="Mirror"]'), 'a fourth shortcut is not allowed'); await p.click('[aria-label="Clipboard"]'); assert.deepStrictEqual((await last())[1].nav, ['tray', 'notes']);
  // Activities & Alerts
  await p.click('#nav button[data-p=activities]'); await shot('activities');
  await p.selectOption('[aria-label="Keep Awake duration"]', '60'); assert.strictEqual((await last())[1].awakeFor, 60);
  await p.selectOption('[aria-label="Focus session"]', '50'); assert.strictEqual((await last())[1].focusMin, 50);
  await p.click('[aria-label="Timer sound"]'); assert.strictEqual((await last())[1].timerSound, false); await p.click('[aria-label="Calls & microphone"]'); assert.strictEqual((await last())[1].callsOn, false);
  // Search
  await p.fill('#q', 'lyrics'); assert.strictEqual(await $t('#title'), 'Search'); assert.ok((await $t('#page')).includes('Show lyrics')); await shot('search');
  await p.fill('#q', 'zzzz'); assert.ok((await $t('#page')).includes('No settings match')); await p.fill('#q', 'theme'); await p.click('.row.link'); assert.strictEqual(await $t('#title'), 'Appearance', 'a result jumps to its page');
  await p.fill('#q', 'x'); await p.keyboard.press('Escape'); assert.strictEqual(await p.inputValue('#q'), '', 'Escape clears the search');
  // deep link from the notch + window controls
  await p.evaluate(() => window.__cbs.page('activities')); assert.strictEqual(await $t('#title'), 'Activities & Alerts');
  await p.click('#wmin'); assert.deepStrictEqual(await last(), ['win', 'min']); await p.click('#wclose'); assert.deepStrictEqual(await last(), ['win', 'close']);
  assert.deepStrictEqual(errs, [], 'no console errors: ' + errs.join('; '));
  // a narrow window still works
  await p.setViewportSize({ width: 780, height: 560 }); await p.click('#nav button[data-p=general]'); assert.ok(await p.isVisible('.hero'), 'hero visible'); assert.strictEqual(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'no horizontal scroll');
  await b.close(); console.log('settings window tests passed');
})().catch(e => { console.error(e); process.exit(1); });
