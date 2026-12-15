const assert = require('assert'), L = require('../lib');
const cpu = (i, t) => ({ times: { user: t, nice: 0, sys: 0, idle: i, irq: 0 } });
assert.strictEqual(L.cpuPercent([cpu(0, 0)], [cpu(50, 50)]), 50);
assert.strictEqual(L.cpuPercent([cpu(5, 5)], [cpu(5, 5)]), 0);
let c = []; for (let i = 0; i < 25; i++) c = L.pushClip(c, 'x' + i);
assert.strictEqual(c.length, 20); assert.strictEqual(c[0], 'x24');
assert.deepStrictEqual(L.pushClip(['a', 'b'], 'b'), ['b', 'a']);
assert.deepStrictEqual(L.pushClip(['a'], '   '), ['a']); assert.deepStrictEqual(L.pushClip(['a'], 'z'.repeat(2001)), ['a']); assert.deepStrictEqual(L.pushClip(['a'], 42), ['a']);
const area = { x: 0, y: 0, width: 1920, height: 1080 };
const col = L.windowBounds(area, 'medium', false), ex = L.windowBounds(area, 'large', true);
assert.strictEqual(col.x + col.width / 2, 960); assert.strictEqual(ex.x + ex.width / 2, 960); assert.ok(ex.width > col.width && ex.height > col.height);
assert.strictEqual(L.windowBounds(area, 'bogus', true).width, L.DIMS.medium[0] + 2 * L.PAD);
const tuck = L.windowBounds(area, 'medium', false, true); assert.strictEqual(tuck.height, 4, 'tucked away = thin hot strip'); assert.strictEqual(tuck.y, 0, 'flush with the top edge'); assert.strictEqual(tuck.x + tuck.width / 2, 960);
assert.ok(L.windowBounds(area, 'medium', true, true).height > 100, 'open wins over tucked');
assert.strictEqual(L.DEFAULTS.openMode, 'click'); assert.strictEqual(L.DEFAULTS.autoHide, true); assert.strictEqual(L.cleanSettings({ autoHide: false }).autoHide, false); assert.strictEqual(L.cleanSettings({ autoHide: 'no' }).autoHide, true);
assert.deepStrictEqual(L.normalizeCall({ id: '7:99:active', app: 'WhatsApp', exe: 'whatsapp.exe', name: 'Aanya Sharma', video: false }), { id: '7:99:active', exe: 'whatsapp.exe', label: 'WhatsApp', color: '#25d366', name: 'Aanya Sharma', initials: 'AS', video: false }, 'a call going on, cleaned up');
assert.strictEqual(L.normalizeCall({ id: '1:2:active', app: 'Zoom', exe: 'zoom.exe', name: '' }).name, '', 'no caller name stays empty'); assert.strictEqual(L.normalizeCall(null), null); assert.strictEqual(L.normalizeCall({ app: 'Zoom' }), null, 'no id: not a call');
assert.strictEqual(L.DEFAULTS.buddy, true, 'the buddy is on by default'); assert.strictEqual(L.cleanSettings({ buddy: false }).buddy, false); assert.strictEqual(L.cleanSettings({ buddy: 'no' }).buddy, true, 'only a real boolean turns the buddy off');
// calendar feeds
assert.strictEqual(L.calUrl('webcal://x.example/a.ics'), 'https://x.example/a.ics'); assert.strictEqual(L.calUrl('http://x.example/a.ics'), null); assert.strictEqual(L.calUrl('https://u:p@x.example/a'), null); assert.strictEqual(L.calUrl('file:///c:/a.ics'), null); assert.strictEqual(L.calUrl('https://localhost/a'), null);
assert.strictEqual(L.cleanCalSources([{ id: 'a', kind: 'url', value: 'https://x.example/a.ics' }, { id: 'b', kind: 'url', value: 'http://bad.example' }, { id: 'c', kind: 'file', value: 'C:\\a.ics' }, 5]).length, 2);
const ics = ['BEGIN:VCALENDAR', 'X-WR-CALNAME:Work', 'BEGIN:VEVENT', 'UID:a', 'DTSTART:20261101T090000Z', 'DTEND:20261101T100000Z', 'SUMMARY:Stand\\, up', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:b', 'DTSTART;TZID=Asia/Calcutta:20261102T100000', 'RRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=4', 'EXDATE;TZID=Asia/Calcutta:20261104T100000', 'SUMMARY:Sync', 'DURATION:PT30M', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:c', 'DTSTART;VALUE=DATE:20261105', 'SUMMARY:Holiday', 'END:VEVENT',
  'BEGIN:VTODO', 'UID:t', 'DUE:20261102T170000Z', 'SUMMARY:Pay rent', 'END:VTODO', 'BEGIN:VTODO', 'UID:t2', 'DUE:20261102T170000Z', 'STATUS:COMPLETED', 'SUMMARY:Done', 'END:VTODO', 'END:VCALENDAR'].join('\r\n');
const from = Date.UTC(2026, 9, 31), pr = L.parseICS(ics, { from, to: from + 30 * 864e5, sourceId: 's' });
assert.strictEqual(pr.name, 'Work'); assert.strictEqual(pr.events.find(e => e.title === 'Stand, up').end - Date.UTC(2026, 10, 1, 9), 36e5, 'escapes + DTEND');
assert.deepStrictEqual(pr.events.filter(e => e.title === 'Sync').map(e => new Date(e.at).toISOString()), ['2026-11-02T04:30:00.000Z', '2026-11-09T04:30:00.000Z', '2026-11-11T04:30:00.000Z'], 'weekly repeat in its own time zone, count and EXDATE honoured');
assert.ok(pr.events.find(e => e.title === 'Holiday').allDay); assert.ok(pr.events.find(e => e.title === 'Pay rent' && e.kind === 'todo'), 'open reminder kept'); assert.ok(!pr.events.some(e => e.title === 'Done'), 'completed reminder dropped');
assert.deepStrictEqual(L.parseICS('garbage', {}).events, []); assert.deepStrictEqual(L.parseICS(null).events, []);
assert.ok(L.isSafeUrl('https://a.com')); assert.ok(!L.isSafeUrl('javascript:alert(1)')); assert.ok(!L.isSafeUrl('file:///c:/x')); assert.ok(!L.isSafeUrl('nope'));
assert.strictEqual(L.cleanSettings({ hoverDelay: 9 }).hoverDelay, 0.5); assert.strictEqual(L.cleanSettings({ hoverDelay: 0 }).hoverDelay, 0.1);
assert.strictEqual(L.cleanSettings({ size: 'huge', openMode: 'x', showStats: 'yes' }).size, 'medium');
assert.strictEqual(L.cleanSettings({ openMode: 'click' }).openMode, 'click');
const sc = L.cleanSettings({ shortcuts: [1, null, { name: ' A ', target: 'https://a.com' }, { name: '', target: 'x' }, ...Array(6).fill({ name: 'n', target: 't' })], display: 3 });
assert.strictEqual(sc.shortcuts.length, 4); assert.strictEqual(sc.shortcuts[0].name, 'A'); assert.strictEqual(sc.display, 3);
assert.strictEqual(L.cleanSettings({ display: 'zzz' }).display, 'primary'); assert.deepStrictEqual(L.cleanSettings({ shortcuts: 'no' }).shortcuts, []);

// all displays + screens by name
assert.strictEqual(L.cleanSettings({ display: 'all' }).display, 'all');
const lbl = L.displayLabels([{ id: 1, label: 'DELL U2720Q', bounds: { width: 2560, height: 1440 } }, { id: 2, label: 'LG ULTRAWIDE', bounds: { width: 3440, height: 1440 } }, { id: 3, label: '', bounds: { width: 1920, height: 1080 } }], 1);
assert.deepStrictEqual(lbl.map(x => x.label), ['DELL U2720Q (2560x1440) \u00B7 main', 'LG ULTRAWIDE (3440x1440)', 'Display 3 (1920x1080)']);
const twin = L.displayLabels([{ id: 1, label: 'Acer', bounds: { width: 1, height: 1 } }, { id: 2, label: 'Acer', bounds: { width: 1, height: 1 } }], 9);
assert.deepStrictEqual(twin.map(x => x.label), ['Acer #1 (1x1)', 'Acer #2 (1x1)'], 'identical monitors stay distinguishable');
// several players at once
assert.strictEqual(L.appName('Spotify.exe'), 'Spotify'); assert.strictEqual(L.appName('MSEdge'), 'Edge'); assert.strictEqual(L.appName('Chrome'), 'Chrome');
assert.strictEqual(L.appName('Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic'), 'Media Player'); assert.strictEqual(L.appName('C:\\Apps\\foobar2000.exe'), 'Foobar2000'); assert.strictEqual(L.appName(''), 'Player'); assert.strictEqual(L.appName(null), 'Player');
const nm = L.normalizeMedia({ active: true, current: 'a', sessions: [{ id: 'a', title: 'T', playing: 1 }, null, { id: 'MSEdge', title: 'V' }] });
assert.strictEqual(nm.sessions.length, 2); assert.strictEqual(nm.sessions[1].app, 'Edge'); assert.strictEqual(nm.sessions[0].playing, true);
assert.strictEqual(L.normalizeMedia({ active: true, title: 'Old', artist: 'A' }).sessions[0].title, 'Old', 'legacy single-player payload');
assert.deepStrictEqual(L.normalizeMedia(null), { active: false, sessions: [], current: null }); assert.strictEqual(L.normalizeMedia({ sessions: Array(20).fill({ id: 'x' }) }).sessions.length, 8);
const ss = [{ id: 'a', playing: false }, { id: 'b', playing: true }, { id: 'c', playing: true }];
assert.strictEqual(L.pickSession(ss, 'a', 'c').id, 'a', 'your choice wins'); assert.strictEqual(L.pickSession(ss, null, 'c').id, 'c', 'current if playing');
assert.strictEqual(L.pickSession(ss, null, 'a').id, 'b', 'else one that plays'); assert.strictEqual(L.pickSession(ss, 'gone', null).id, 'b', 'chosen player closed');
assert.strictEqual(L.pickSession([{ id: 'z', playing: false }], null, null).id, 'z'); assert.strictEqual(L.pickSession([], 'a', 'b'), null);
assert.strictEqual(L.mediaCmdLine('toggle'), 'toggle'); assert.strictEqual(L.mediaCmdLine('next', 'Spotify.exe'), 'next|Spotify.exe');
assert.strictEqual(L.mediaCmdLine('prev', 'Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic'), 'prev|Microsoft.ZuneMusic_8wekyb3d8bbwe!Microsoft.ZuneMusic');
assert.strictEqual(L.mediaCmdLine('boom'), null); assert.strictEqual(L.mediaCmdLine('toggle', 'a;calc'), null); assert.strictEqual(L.mediaCmdLine('toggle', 'a|b'), null); assert.strictEqual(L.mediaCmdLine('toggle', 'x'.repeat(201)), null); assert.strictEqual(L.mediaCmdLine('toggle', 5), null);
assert.strictEqual(L.mediaCmdLine('seek', null, 42.35), 'seek|42.4'); assert.strictEqual(L.mediaCmdLine('seek', 'chrome.exe', 90), 'seek|90|chrome.exe'); assert.strictEqual(L.mediaCmdLine('seek', 'chrome.exe', -5), null); assert.strictEqual(L.mediaCmdLine('seek', 'chrome.exe', 'bad'), null);
assert.strictEqual(L.normalizeMedia({ sessions: [{ id: 'chrome.exe', icon: 'data:image/png;base64,AAA' }] }).sessions[0].icon, 'data:image/png;base64,AAA');
assert.strictEqual(L.normalizeMedia({ sessions: [{ id: 'chrome.exe', icon: 'javascript:alert(1)' }] }).sessions[0].icon, undefined);
// tray
let tr = []; for (let i = 0; i < 40; i++) tr = L.addToTray(tr, { kind: 'link', name: 'n' + i, value: 'https://x/' + i });
assert.strictEqual(tr.length, 30); assert.strictEqual(tr[0].value, 'https://x/29', 'newest first'); assert.strictEqual(L.addToTray(tr, { kind: 'link', name: 'n', value: 'https://new' }), tr, 'full tray unchanged');
assert.strictEqual(L.addToTray([], { kind: 'bogus', name: 'a', value: 'b' }).length, 0); assert.strictEqual(L.addToTray([{ kind: 'file', name: 'a', value: 'v' }], { kind: 'file', name: 'a', value: 'v' }).length, 1, 'no duplicates');
assert.strictEqual(L.cleanTray(Array(50).fill(0).map((_, i) => ({ kind: 'file', name: 'f', value: 'p' + i }))).length, 30); assert.strictEqual(L.cleanTray('x'), null); assert.deepStrictEqual(L.cleanTray([1, { kind: 'file', name: 'f', value: 'p' }]).length, 1);
assert.deepStrictEqual(L.extractLinks({ uriList: '# c\r\nhttps://a.com\r\nfile:///c:/x\r\nhttps://a.com' }).map(x => x.url), ['https://a.com']);
assert.deepStrictEqual(L.extractLinks({ mozUrl: 'https://m.com\nTitle' }), [{ url: 'https://m.com', title: 'Title' }]);
assert.deepStrictEqual(L.extractLinks({ plain: 'hello\nhttps://p.com/x\njavascript:alert(1)' }).map(x => x.url), ['https://p.com/x']);
assert.deepStrictEqual(L.extractLinks({ html: '<a href="https://h.com/a">a</a>' }).map(x => x.url), ['https://h.com/a']); assert.deepStrictEqual(L.extractLinks({ plain: 'no links', html: '<a href="javascript:x">x</a>' }), []); assert.deepStrictEqual(L.extractLinks(), []);
// timer shared between screens
const tt = { mode: 'timer', running: true, base: 0, startedAt: 5, target: 60000, phase: 'focus' };
assert.deepStrictEqual(L.cleanTimer(tt), tt); assert.strictEqual(L.cleanTimer({ ...tt, mode: 'x' }), null); assert.strictEqual(L.cleanTimer({ ...tt, target: NaN }), null); assert.strictEqual(L.cleanTimer({ ...tt, base: -1 }), null); assert.strictEqual(L.cleanTimer(null), null); assert.strictEqual(L.cleanTimer({ ...tt, target: 1e12 }).target, 86400000);
// v0.7: stats lines, devices, calls, tray preview, live streams
assert.deepStrictEqual(L.statsLines({ cpu: 5, mem: 40, disk: { free: 100e9, total: 200e9 }, net: { down: 2.5e6, up: 40e3 } }), ['CPU 5% \u00B7 RAM 40%', 'Disk 100 GB free', '\u2193 2.5 MB/s \u2191 40 KB/s']); assert.deepStrictEqual(L.statsLines(null), []); assert.strictEqual(L.statsLines({ cpu: 1, mem: 2 }).length, 1);
assert.strictEqual(L.fmtRate(NaN), '0 KB/s'); assert.deepStrictEqual(L.newDevices(null, ['A']), [], 'first scan only records'); assert.deepStrictEqual(L.newDevices(['A'], ['A', 'Headphones (X)']), ['Headphones (X)']); assert.deepStrictEqual(L.newDevices(['A'], 'bad'), []);
assert.strictEqual(L.callLabel(['Zoom.exe', 'Teams.exe', 'Zoom.exe']), 'Zoom + Teams'); assert.strictEqual(L.callLabel([]), ''); assert.strictEqual(L.callLabel(null), '');
const tp = L.trayPreview([1, 2, 3, 4, 5, 6]); assert.deepStrictEqual([tp.shown.length, tp.more], [4, 2]); assert.deepStrictEqual(L.trayPreview(null), { shown: [], more: 0 });
for (const bad of [Infinity, NaN, -5, 1e12, 'x']) { const m = L.normalizeMedia({ sessions: [{ id: 'a', pos: bad, end: bad, playing: true }] }).sessions[0]; assert.strictEqual(m.pos, 0); assert.strictEqual(m.end, 0, 'live stream length ' + bad); }
assert.strictEqual(L.normalizeMedia({ sessions: [{ id: 'a', end: Infinity }] }).sessions[0].live, true); assert.strictEqual(L.normalizeMedia({ sessions: [{ id: 'a', end: 100, pos: 5 }] }).sessions[0].live, false);
assert.strictEqual(L.cleanSettings({ dropFolder: ' C:\\Drop ' }).dropFolder, 'C:\\Drop'); assert.strictEqual(L.DEFAULTS.dropFolder, '');
console.log('lib tests passed');

// pointer tests in the main process
const bnd = { x: 766, y: 0, width: 388, height: 60 };
assert.ok(L.shapeHit(bnd, null, { x: 960, y: 10 }, false), 'default collapsed shape'); assert.ok(!L.shapeHit(bnd, null, { x: 960, y: 58 }, false), 'below the notch is outside');
assert.ok(!L.shapeHit(bnd, [228, 36], { x: 960 + 114 + 15, y: 10 }, false), 'beside a narrow notch is outside'); assert.ok(L.shapeHit(bnd, [228, 36], { x: 960 + 114 + 10, y: 10 }, false), 'spring slop');
assert.ok(L.shapeHit({ x: 0, y: 0, width: 708, height: 354 }, null, { x: 300, y: 300 }, true), 'open default covers the island'); assert.ok(!L.shapeHit({ x: 0, y: 0, width: 708, height: 354 }, null, { x: 4, y: 300 }, true), 'open: padding is outside');
const scr = { x: 0, y: 0, width: 1920, height: 1080 };
assert.ok(L.inHotZone(scr, { x: 960, y: 0 }) && L.inHotZone(scr, { x: 1050, y: 1 }), 'top edge, centred'); assert.ok(!L.inHotZone(scr, { x: 960, y: 40 }) && !L.inHotZone(scr, { x: 400, y: 0 }) && !L.inHotZone(scr, { x: 1100, y: 0 }), 'elsewhere is not');
console.log('pointer tests ok');

// incoming calls
assert.deepStrictEqual(L.callBrand('WhatsApp.exe'), { label: 'WhatsApp', color: '#25d366' }); assert.strictEqual(L.callBrand('ms-teams.exe').label, 'Microsoft Teams'); assert.strictEqual(L.callBrand('CiscoCollabHost.exe').label, 'Webex'); assert.strictEqual(L.callBrand('').label, 'Call');
assert.strictEqual(L.initials('Aanya Sharma'), 'AS'); assert.strictEqual(L.initials('mom'), 'M'); assert.strictEqual(L.initials('Dr. Ravi K Singh'), 'DS'); assert.strictEqual(L.initials('+91 98765 43210'), ''); assert.strictEqual(L.initials(null), '');
const rg = L.normalizeRing({ id: '12:34:x', app: 'WhatsApp', exe: 'whatsapp.exe', name: '  Aanya\u0007 Sharma ', video: true });
assert.deepStrictEqual(rg, { id: '12:34:x', exe: 'whatsapp.exe', label: 'WhatsApp', color: '#25d366', name: 'Aanya  Sharma', initials: 'AS', video: true });
assert.strictEqual(L.normalizeRing({ id: 'x', name: '+91 98765 43210' }).initials, '', 'a number has no initials'); assert.strictEqual(L.normalizeRing({ id: 'x' }).name, 'Unknown caller'); assert.strictEqual(L.normalizeRing({ id: 'x', video: 'yes' }).video, false, 'only true / 1 / "true" mean video');
assert.strictEqual(L.normalizeRing(null), null); assert.strictEqual(L.normalizeRing({ name: 'no id' }), null); assert.strictEqual(L.normalizeRing({ id: 'x', name: 'n'.repeat(500) }).name.length, 60);
assert.strictEqual(L.fmtCallTime(7000), '0:07'); assert.strictEqual(L.fmtCallTime(725000), '12:05'); assert.strictEqual(L.fmtCallTime(3729000), '1:02:09'); assert.strictEqual(L.fmtCallTime(-5), '0:00'); assert.strictEqual(L.fmtCallTime('x'), '0:00');
console.log('call lib tests passed');

// meeting URL extraction & image-to-PDF builder
assert.strictEqual(L.extractMeetingUrl('Join https://meet.google.com/abc-defg-hij now'), 'https://meet.google.com/abc-defg-hij');
assert.strictEqual(L.extractMeetingUrl('https://us02web.zoom.us/j/123456789?pwd=xyz'), 'https://us02web.zoom.us/j/123456789?pwd=xyz');
assert.strictEqual(L.extractMeetingUrl('http://meet.google.com/abc-defg-hij'), '');
const pdfBuf = L.imagesToPdf([{ width: 100, height: 80, jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xd9]) }]);
assert.ok(Buffer.isBuffer(pdfBuf) && pdfBuf.toString('latin1').startsWith('%PDF-1.4') && pdfBuf.toString('latin1').includes('/DCTDecode'));
assert.strictEqual(L.imagesToPdf([]), null);
console.log('meeting and pdf lib tests passed');

// weather helpers
assert.deepStrictEqual(L.weatherLabel(0, 1), { cond: 'Clear sky', icon: 'sun' });
assert.deepStrictEqual(L.weatherLabel(0, 0), { cond: 'Clear night', icon: 'moon' });
assert.deepStrictEqual(L.weatherLabel(63, 1), { cond: 'Rain', icon: 'rain' });
assert.strictEqual(L.cleanSettings({ weatherPerm: 'granted' }).weatherPerm, 'granted');
assert.strictEqual(L.cleanSettings({ weatherPerm: 'bad' }).weatherPerm, 'ask');
assert.deepStrictEqual(L.greetingFor(8), { text: 'Good morning', icon: 'sun' });
assert.deepStrictEqual(L.greetingFor(14), { text: 'Good afternoon', icon: 'sun' });
assert.deepStrictEqual(L.greetingFor(19), { text: 'Good evening', icon: 'moon' });
assert.deepStrictEqual(L.greetingFor(2), { text: 'Good night', icon: 'moon' });
console.log('weather lib tests passed');
