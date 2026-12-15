// jsdom harness (this is what `npm test` runs). Real-browser version: tests/ui.browser.js
const assert = require('assert'), fs = require('fs'), path = require('path');
const { JSDOM } = require('jsdom');
const { makeMock, runCases } = require('./ui.cases');
const root = path.join(__dirname, '..', 'renderer');
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script src="[^"]+"><\/script>/g, '');
const dom = new JSDOM(html, { runScripts: 'outside-only', pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window;
makeMock(w);
// jsdom has no CSS.escape (Electron's Chromium does); renderer.js uses it for [data-name="..."] selectors.
if (!w.CSS) w.CSS = { escape: s => String(s).replace(/[^\w\u0080-\uFFFF-]/g, c => '\\' + c) };
w.eval(fs.readFileSync(path.join(__dirname, '..', 'lib.js'), 'utf8'));
w.eval(fs.readFileSync(path.join(root, 'renderer.js'), 'utf8'));
runCases(w, assert).then(() => { console.log('ui tests passed'); process.exit(0); }).catch(e => { console.error('FAIL', e); process.exit(1); });
