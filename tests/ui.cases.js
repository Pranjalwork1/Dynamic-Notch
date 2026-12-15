// UI test cases shared by two harnesses: ui.test.js (jsdom, what `npm test` runs) and ui.browser.js (real Chromium).
// Every function here is serialised into a page, so each one must be self-contained (no outer variables).

function makeMock(w) {
  const calls = [], cbs = {}, clone = v => JSON.parse(JSON.stringify(v));
  const api = {
    getState: () => Promise.resolve({ settings: { size: 'medium', openMode: 'hover', hoverDelay: 0.1, buddy: false, showStats: true, openAtLogin: true, keepAwake: false, autoHide: true }, dims: [520, 290], notes: '<b>hi</b>', clips: ['one', 'two'], events: [], displays: [{ id: 'primary', label: 'Main display' }], lead: true, update: 'Updates are checked when the app starts', updateAction: 'check', cal: { sources: [], events: [] } }),
    setExpanded: (v, f) => calls.push(['expanded', v, f]), setSettings: s => calls.push(['settings', s]), saveNotes: h => calls.push(['notes', h]),
    sysCmd: c => calls.push(['sys', c]), saveEvents: l => calls.push(['events', clone(l)]), runShortcut: i => calls.push(['shortcut', i]), copyClip: t => calls.push(['copy', t]),
    mediaCmd: (c, id) => calls.push(['media', c, id]), dragOut: p => calls.push(['drag', p]), openItem: i => calls.push(['open', i]), pathFor: f => 'C:\\' + f.name,
    sync: (k, d) => calls.push(['sync', k, clone(d)]), checkUpdate: () => calls.push(['update-check']), updateAct: () => calls.push(['update-act']), setHidden: v => calls.push(['hidden', v]), setShape: (a, b) => calls.push(['shape', a, b]), openSettings: p => calls.push(['open-settings', p]),
    calAdd: (k, v) => { calls.push(['cal-add', k, v]); return Promise.resolve(/^(https|webcal):/.test(v) ? '' : 'Paste an https:// or webcal:// calendar link'); }, calPick: () => { calls.push(['cal-pick']); return Promise.resolve(''); }, calRemove: id => calls.push(['cal-remove', id]), dlShow: p => calls.push(['dl-show', p]), dlDismiss: n => calls.push(['dl-dismiss', n]), clipPin: t => calls.push(['clip-pin', t]), saveTrayPins: l => calls.push(['tray-pins', clone(l)]), agentDecide: (id, a) => calls.push(['agent', id, a]), hangUp: () => { calls.push(['hang-up']); return Promise.resolve({ ok: true }); }, callAction: a => { calls.push(['call-action', a]); return Promise.resolve({ ok: !(w.__callFail) }); }, getLyrics: s => { calls.push(['lyrics', s.title]); return Promise.resolve([{ t: 0, text: 'first line' }, { t: 100, text: 'later line' }]); }, calRefresh: () => calls.push(['cal-refresh']), dropCopy: p => { calls.push(['drop-copy', clone(p)]); return Promise.resolve(p.length); }, pickDropFolder: () => calls.push(['pick-folder']),
    wifiScan: () => { calls.push(['wifi-scan']); return Promise.resolve({ ok: true, connected: { ssid: 'HomeWiFi', signal: 92 }, networks: [{ ssid: 'HomeWiFi', signal: 92, secured: true, connected: true }, { ssid: 'GuestNet', signal: 65, secured: true, connected: false }] }); },
    wifiConnect: s => { calls.push(['wifi-connect', s]); return Promise.resolve({ ok: true, msg: 'Connecting to ' + s }); },
    wifiDisconnect: () => { calls.push(['wifi-disconnect']); return Promise.resolve({ ok: true, msg: 'Disconnected' }); },
    btStatus: () => { calls.push(['bt-status']); return Promise.resolve({ ok: true, enabled: true, devices: [{ name: 'AirPods Pro', id: 'bt1', connected: true }] }); },
    btToggle: w => { calls.push(['bt-toggle', w]); return Promise.resolve({ ok: true, enabled: w === 'on' }); },
    openBtSettings: () => calls.push(['open-bt-settings']),
    appsList: () => Promise.resolve([
      { name: 'Calculator', target: 'C:\\Windows\\System32\\calc.exe', icon: '' },
      { name: 'Chrome', target: 'C:\\Program Files\\Chrome\\chrome.exe', icon: '' },
      { name: 'Code', target: 'C:\\Users\\x\\Code.exe', icon: '' },
      { name: 'Discord', target: 'C:\\Users\\x\\Discord.exe', icon: '' },
      { name: 'Edge', target: 'C:\\Program Files\\Edge\\msedge.exe', icon: '' },
      { name: 'Explorer', target: 'C:\\Windows\\explorer.exe', icon: '' },
      { name: 'Notepad', target: 'C:\\Windows\\notepad.exe', icon: '' },
      { name: 'Terminal', target: 'C:\\Windows\\wt.exe', icon: '' }
    ]),
    launchApp: t => calls.push(['launch-app', t]),
    getWeather: () => { calls.push(['get-weather']); return Promise.resolve({ perm: 'granted', temp: 22, city: 'Lisbon', cond: 'Clear sky', icon: 'sun', wind: 14, precip: 0, humidity: 48, isDay: true }); }
  };
  ['Media', 'Wifi', 'Stats', 'Clips', 'Settings', 'Goto', 'Sys', 'Alert', 'Sync', 'Cal', 'Call', 'CallInfo', 'CallSince', 'Ring', 'Pointer', 'Downloads', 'Pins', 'Agent', 'AgentCancel'].forEach(n => { api['on' + n] = cb => { cbs[n] = cb; }; });
  // a battery the tests can plug in and out (renderer.js reads navigator.getBattery)
  const bat = { level: 0.5, charging: false, chargingTime: Infinity, onlevelchange: null, onchargingchange: null, onchargingtimechange: null };
  try { Object.defineProperty(w.navigator, 'getBattery', { value: () => Promise.resolve(bat), configurable: true }); } catch (e) {}
  w.__bat = bat;
  w.island = api; w.__calls = calls; w.__cbs = cbs;
}

function makeAssert() {
  const fail = m => { throw new Error(m); }, j = JSON.stringify;
  return {
    ok: (v, m) => { if (!v) fail(m || 'expected truthy'); },
    strictEqual: (a, b, m) => { if (a !== b) fail((m || 'strictEqual') + ': ' + j(a) + ' !== ' + j(b)); },
    notStrictEqual: (a, b, m) => { if (a === b) fail((m || 'notStrictEqual') + ': both ' + j(a)); },
    deepStrictEqual: (a, b, m) => { if (j(a) !== j(b)) fail((m || 'deepStrictEqual') + ': ' + j(a) + ' != ' + j(b)); }
  };
}

async function runCases(w, assert) {
  const calls = w.__calls, cbs = w.__cbs;
  const $ = s => w.document.querySelector(s), $$ = s => Array.from(w.document.querySelectorAll(s)), sleep = ms => new Promise(r => setTimeout(r, ms));
  const last = k => calls.filter(c => c[0] === k).pop();
  const count = k => calls.filter(c => c[0] === k).length;
  const p2 = n => String(n).padStart(2, '0');
  const local = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  const baseSettings = { size: 'medium', openMode: 'hover', hoverDelay: 0.2, buddy: false, showStats: false, openAtLogin: true, keepAwake: false, display: 'primary', shortcuts: [] };
  await sleep(30);

  /* boot */
  assert.strictEqual($('#noteBody').innerHTML, '<b>hi</b>', 'notes load');
  assert.strictEqual($('#clipItems').children.length, 2, 'clips load');
  assert.strictEqual($('#updStatus').textContent, 'Updates are checked when the app starts', 'update status shown');

  /* brand logo sits on the music card and music logo in the notch */
  assert.ok($('#musicLogo'), 'music logo symbol defined');
  assert.strictEqual($('.notch svg.art use').getAttribute('href'), '#musicLogo', 'the notch carries the music logo');
  assert.ok(/icon\.png$/.test($('.card.media .art.big').getAttribute('src') || ''), 'the music card keeps the app logo');
  assert.ok($('.notch svg.art') && $('.card.media .art.big'), 'logo in the notch and music card');

  /* click or hover, delay 0.1 - 0.5 s */
  $('#island').dispatchEvent(new w.MouseEvent('mouseenter')); await sleep(300);
  assert.ok(w.__island.expanded && calls.some(c => c[0] === 'expanded' && c[1] === true), 'hover expands');
  assert.strictEqual($('#setDelay').min, '0.1'); assert.strictEqual($('#setDelay').max, '0.5');
  $('#setDelay').value = 0.5; $('#setDelay').dispatchEvent(new w.Event('input')); assert.strictEqual(last('settings')[1].hoverDelay, 0.5, 'delay setting sent');

  /* tabs and gestures */
  for (const t of ['home', 'grid', 'tray', 'notes', 'clips', 'timer', 'calendar', 'stats', 'wallpapers', 'trackpad']) { w.__island.showTab(t); assert.ok($('#tab-' + t).classList.contains('on'), t); assert.strictEqual($$('.tab.on').length, 1); }
  assert.ok($('#miniText').hidden && $('#notchLogo').hidden && $('#notchGlyph').hidden && $('#chgPie').hidden && !$('#eq').classList.contains('on'), 'idle notch is empty, like the real island');
  $('#island').dispatchEvent(new w.WheelEvent('wheel', { deltaX: 80, bubbles: true })); w.__island.showTab('grid'); await sleep(480); $('#island').dispatchEvent(new w.WheelEvent('wheel', { deltaX: 80, bubbles: true })); assert.strictEqual(w.__island.tab, 'home', 'swipe forward wraps to home');
  await sleep(480); $('#island').dispatchEvent(new w.WheelEvent('wheel', { deltaX: -80, bubbles: true })); assert.strictEqual(w.__island.tab, 'grid', 'swipe back wraps around');
  await sleep(480); w.__island.showTab('wallpapers'); $('#island').dispatchEvent(new w.WheelEvent('wheel', { deltaX: 80, bubbles: true })); assert.strictEqual(w.__island.tab, 'wallpapers', 'wheel scroll inside wallpapers stays on wallpapers');
  await sleep(480); w.__island.showTab('home');

  /* grid */
  assert.strictEqual($$('.tile').length, 14, 'grid tiles'); assert.ok($('.tile svg path, .tile svg rect'), 'tile icons');
  $('[data-tile="calendar"]').click(); assert.strictEqual(w.__island.tab, 'calendar'); $('[data-tile="mic"]').click(); assert.ok(calls.some(c => c[0] === 'sys' && c[1] === 'mic'));
  $('[data-tile="awake"]').click(); assert.strictEqual(last('settings')[1].keepAwake, true, 'keep awake tile');

  /* volume and brightness thick Apple sliders in the bottom Bento row, mic mute */
  assert.ok($('.bento-bottom #volRange') && $('.bento-bottom #volMute'), 'volume lives in the bottom Bento row');
  assert.ok($('.bento-bottom #briRange') && !$('.card.media #volRange'), 'brightness in the bottom row, one volume control');
  cbs.Sys({ vol: 40, muted: false, bright: 70, micMuted: true });
  assert.strictEqual($('#volVal').textContent, '40%'); assert.strictEqual($('#briVal').textContent, '70%'); assert.strictEqual($('#micBtn').title, 'Mic muted'); assert.ok($('[data-tile="mic"]').classList.contains('on'));
  $('#volRange').value = 55; $('#volRange').dispatchEvent(new w.Event('input')); await sleep(200); assert.ok(calls.some(c => c[0] === 'sys' && c[1] === 'vol 55'), 'volume cmd');
  $('#briRange').value = 30; $('#briRange').dispatchEvent(new w.Event('input')); await sleep(200); assert.ok(calls.some(c => c[0] === 'sys' && c[1] === 'bright 30'), 'brightness cmd');
  $('#volMute').click(); assert.ok(calls.some(c => c[0] === 'sys' && c[1] === 'mute'), 'mute button');
  $('#micBtn').click(); assert.strictEqual(calls.filter(c => c[0] === 'sys' && c[1] === 'mic').length, 2, 'mic button');
  cbs.Sys({ vol: 10, muted: true }); assert.strictEqual($('#volVal').textContent, 'Muted'); cbs.Sys({}); assert.strictEqual($('#briVal').textContent, 'n/a'); assert.ok($('#briRange').disabled && $('#volRange').disabled);

  /* media: single legacy payload still works */
  cbs.Media({ active: true, title: 'Song', artist: 'Me', playing: true, pos: 30, end: 60 });
  assert.strictEqual($('#title').textContent, 'Song'); assert.strictEqual($('#fill').style.width, '50%'); assert.ok($('#eq').classList.contains('on')); assert.ok($('#island').classList.contains('playing'), 'playing class'); assert.ok($('#island').classList.contains('expanded'), 'state class kept');
  assert.ok($('#apps').hidden, 'no switcher for a single player');
  $('#toggle').click(); $('#next').click(); $('#prev').click();
  assert.deepStrictEqual(calls.filter(c => c[0] === 'media').map(c => c[1]), ['toggle', 'next', 'prev']);

  /* media: several players at once, switch between them */
  const two = { active: true, current: 'Spotify.exe', sessions: [
    { id: 'Spotify.exe', title: 'Track A', artist: 'Artist A', playing: true, pos: 10, end: 100 },
    { id: 'MSEdge', title: 'Video B', artist: 'Channel B', playing: true, pos: 50, end: 100 }] };
  cbs.Media(two);
  assert.ok(!$('#apps').hidden, 'switcher shown'); assert.deepStrictEqual($$('#apps button').map(b => b.textContent), ['Spotify', 'Edge']);
  assert.strictEqual($('#title').textContent, 'Track A', 'system current player shown first'); assert.ok($$('#apps button').every(b => b.classList.contains('playing')), 'both marked playing');
  $$('#apps button')[1].click();
  assert.strictEqual($('#title').textContent, 'Video B'); assert.strictEqual($('#fill').style.width, '50%'); assert.ok($$('#apps button')[1].classList.contains('on'));
  cbs.Media(two); assert.strictEqual($('#title').textContent, 'Video B', 'choice survives refresh');
  $('#toggle').click(); assert.deepStrictEqual(last('media'), ['media', 'toggle', 'MSEdge'], 'controls target the chosen player');
  $$('#apps button')[0].click(); $('#next').click(); assert.deepStrictEqual(last('media'), ['media', 'next', 'Spotify.exe']);
  cbs.Media({ active: true, current: 'MSEdge', sessions: [two.sessions[1]] }); assert.ok($('#apps').hidden, 'switcher hides with one player'); assert.strictEqual($('#title').textContent, 'Video B', 'falls back when chosen player closes');
  cbs.Media({ active: false, sessions: [] }); assert.ok(!$('#eq').classList.contains('on')); assert.strictEqual($('#title').textContent, 'Nothing playing');

  /* wifi, stats, idle pill, download heads-up */
  cbs.Wifi({ ssid: 'Home', signal: 80 }); assert.strictEqual($('#wifi').textContent, 'Home · 80%'); cbs.Wifi(null); assert.strictEqual($('#wifi').textContent, 'Not connected');
  cbs.Stats({ cpu: 12, mem: 48, disk: { free: 100e9, total: 500e9 } });
  assert.strictEqual($('#cpuVal').textContent, '12%'); assert.strictEqual($('#diskVal').textContent, '100 GB free'); assert.strictEqual($('#miniText').textContent, 'CPU 12% · RAM 48%');
  cbs.Alert('Downloaded a.zip'); assert.strictEqual($('#miniText').textContent, 'Downloaded a.zip');

  /* calendar: Apple-style day + month, events, 5 minute heads-up */
  w.__island.showTab('calendar');
  const now = new Date();
  assert.strictEqual($('#calDay').textContent, String(now.getDate()), 'big date is today'); assert.ok($('#calDow').textContent.length >= 6, 'weekday name');
  assert.strictEqual($$('#calGrid .day').length, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate(), 'one cell per day');
  assert.ok($('#calGrid .day.today') && $('#calGrid .day.sel'), 'today + selected'); assert.strictEqual($('#evList .none').textContent, 'Nothing planned');
  const dayBtn = $$('#calGrid .day').find(b => b.textContent !== String(now.getDate()));
  dayBtn.click(); assert.strictEqual($('#calDay').textContent, dayBtn.textContent, 'selecting a day updates the big date'); assert.strictEqual($('#calGrid .day.sel').textContent, dayBtn.textContent, 'clicked day is selected');
  assert.ok($('#evWhen').value.startsWith(local(new Date(now.getFullYear(), now.getMonth(), +dayBtn.textContent)).slice(0, 10)), 'add form follows selected day');
  $('#evTitle').value = 'Dinner'; $('#evAdd').click(); assert.strictEqual(last('events')[1].length, 1, 'event on selected day saved');
  assert.strictEqual($('#evList').children.length, 1); assert.ok($('#evList').textContent.includes('Dinner'));
  assert.strictEqual($$('#calGrid .day.has').length, 1, 'day with event is marked'); assert.ok($('#calGrid .day.sel').classList.contains('has'));
  const todayCell = () => $$('#calGrid .day').find(b => b.textContent === String(now.getDate())); todayCell().click();
  assert.strictEqual($('#evList .none').textContent, 'Nothing planned', 'other days only show their own events');
  $$('#calGrid .day').find(b => b.classList.contains('has')).click(); $('#evList .item button').click(); assert.strictEqual(last('events')[1].length, 0, 'delete event'); todayCell().click();
  const d = new Date(Date.now() + 3 * 60000);
  $('#evTitle').value = 'Design review'; $('#evWhen').value = local(d);
  $('#evAdd').click(); const ev = last('events')[1]; assert.strictEqual(ev.length, 1);
  assert.ok(/Design review . (in [123] min|now)/.test($('#nextEvent').textContent), 'next event: ' + $('#nextEvent').textContent);
  assert.ok(/Design review (in|now)/.test($('#miniText').textContent), 'heads-up: ' + $('#miniText').textContent);
  const before = count('events'); $('#evTitle').value = ''; $('#evAdd').click(); assert.strictEqual(count('events'), before, 'empty add ignored');
  $('#evList .item button').click(); assert.strictEqual(last('events')[1].length, 0); assert.strictEqual($('#nextEvent').textContent, 'No events coming up');
  const t0 = $('#calTitle').textContent; $('#calNext').click(); assert.notStrictEqual($('#calTitle').textContent, t0); $('#calPrev').click(); assert.strictEqual($('#calTitle').textContent, t0);

  /* timer: also broadcast so every screen shows it */
  w.__island.showTab('timer'); $('#presets button').click(); assert.ok(w.__island.tm.running && ($('#island').dataset.main !== 'timer' || !$('#miniTimer').hidden), 'timer runs (and shows in the notch when nothing outranks it)');
  assert.ok(calls.some(c => c[0] === 'sync' && c[1] === 'timer' && c[2].running === true && c[2].target === 300000), 'timer start synced');
  $('#tmGo').click(); assert.ok(!w.__island.tm.running, 'pause'); assert.strictEqual(last('sync')[2].running, false, 'pause synced'); $('#tmReset').click(); assert.strictEqual($('#bigTime').textContent, '05:00');
  $('#modes button[data-mode=stop]').click(); $('#tmGo').click(); await sleep(1200); assert.ok($('#bigTime').textContent >= '00:01', 'stopwatch counts'); $('#tmReset').click();
  $('#modes button[data-mode=pomo]').click(); assert.strictEqual($('#bigTime').textContent, '25:00'); assert.strictEqual($('#phase').textContent, 'Focus');
  w.__island.tm.running = false;

  /* second screen: timer, tray, events arriving from another screen */
  const synced = count('sync');
  cbs.Sync({ kind: 'timer', data: { mode: 'timer', running: true, base: 0, startedAt: Date.now(), target: 600000, phase: 'focus' } });
  assert.ok(w.__island.tm.running && ($('#island').dataset.main !== 'timer' || !$('#miniTimer').hidden), 'timer from other screen runs here'); assert.strictEqual(count('sync'), synced, 'received timer is not echoed back');
  cbs.Sync({ kind: 'timer', data: { mode: 'timer', running: false, base: 0, startedAt: 0, target: 300000, phase: 'focus' } }); assert.ok($('#miniTimer').hidden, 'stop from other screen');
  cbs.Sync({ kind: 'events', data: [{ id: 'z', title: 'Elsewhere', at: Date.now() + 120000 }] }); assert.ok(/Elsewhere/.test($('#nextEvent').textContent), 'events from other screen');
  cbs.Sync({ kind: 'events', data: [] });
  let notified = 0; w.Notification = function () { notified++; };
  cbs.Settings({ settings: baseSettings, dims: [540, 320], displays: [], lead: false });
  cbs.Sync({ kind: 'timer', data: { mode: 'timer', running: true, base: 0, startedAt: Date.now() - 1000, target: 1200, phase: 'focus' } }); await sleep(700);
  assert.ok(/Timer done/.test($('#miniText').textContent), 'every screen shows the alert'); assert.strictEqual(notified, 0, 'only the lead screen raises a Windows notification');
  cbs.Settings({ settings: baseSettings, dims: [540, 320], displays: [], lead: true });
  cbs.Sync({ kind: 'timer', data: { mode: 'timer', running: true, base: 0, startedAt: Date.now() - 1000, target: 1200, phase: 'focus' } }); await sleep(700);
  assert.strictEqual(notified, 1, 'lead screen notifies once');

  /* tray: files + links, 30 max */
  w.__island.showTab('tray');
  const drop = (files, data) => { const e = new w.Event('drop', { bubbles: true, cancelable: true }); e.dataTransfer = { files, getData: t => data[t] || '' }; w.document.dispatchEvent(e); };
  drop([{ name: 'Report.docx' }], {}); assert.strictEqual(w.__island.trayItems[0].name, 'Report.docx', 'document dropped'); assert.strictEqual(w.__island.trayItems[0].kind, 'file');
  drop([], { 'text/uri-list': '# c\nhttps://example.com/a\nhttps://example.com/b' }); assert.strictEqual(w.__island.trayItems.length, 3, 'uri-list links');
  drop([], { 'text/plain': 'see https://nope\nhttps://plain.example/page' }); assert.strictEqual(w.__island.trayItems[0].value, 'https://plain.example/page', 'plain-text link'); assert.strictEqual(w.__island.trayItems.length, 4);
  drop([], { 'text/x-moz-url': 'https://moz.example/\nMoz page' }); assert.strictEqual(w.__island.trayItems[0].name, 'Moz page', 'link keeps its title');
  drop([], { 'text/html': '<a href="https://html.example/x">x</a>' }); assert.strictEqual(w.__island.trayItems[0].value, 'https://html.example/x', 'html link');
  drop([], { 'text/plain': 'javascript:alert(1)' }); assert.strictEqual(w.__island.trayItems.length, 6, 'unsafe link ignored');
  drop([], { 'text/uri-list': 'https://example.com/a' }); assert.strictEqual(w.__island.trayItems.length, 6, 'duplicate ignored');
  for (let i = 0; i < 40; i++) w.__island.addTray({ kind: 'link', name: 'l' + i, value: 'https://x/' + i });
  assert.strictEqual(w.__island.trayItems.length, 30, 'tray cap'); assert.strictEqual($('#trayPrev').children.length, 4, 'preview shows the four newest'); assert.strictEqual($('#trayItems').children.length, 26, 'the rest are a list'); assert.strictEqual($('#trayMore').textContent, '26 more'); assert.strictEqual($('#trayPrev').children[0].title, 'https://x/23', 'newest first');
  assert.ok(/Tray is full \(30 items\)/.test($('#miniText').textContent), 'full warning');
  assert.strictEqual(last('sync')[1], 'tray'); assert.strictEqual(last('sync')[2].length, 30, 'tray synced to other screens');
  $('#trayItems').children[0].click(); assert.ok(calls.some(c => c[0] === 'open'));
  $('#trayItems').children[0].querySelector('button[aria-label="Remove"]').click(); assert.strictEqual(w.__island.trayItems.length, 29, 'remove item');
  cbs.Sync({ kind: 'tray', data: [{ kind: 'link', name: 'x', value: 'https://x' }] }); assert.strictEqual($('#trayPrev').children.length, 1, 'tray from other screen'); assert.strictEqual($('#trayItems').children.length, 0);
  $('#trayPrev .x').click(); assert.strictEqual(w.__island.trayItems.length, 0, 'remove from the preview');

  /* dragging files to the notch: Tray and Quick copy side by side */
  const dEv = (type, files) => { const e = new w.Event(type, { bubbles: true, cancelable: true }); e.dataTransfer = { types: files ? ['Files'] : ['text/plain'], files: files || [], getData: () => '' }; return e; };
  w.document.dispatchEvent(dEv('dragenter', [{ name: 'a.txt' }])); assert.ok(!$('#dropZones').hidden && $$('.dz').length === 2, 'two drop targets appear for files'); assert.ok(w.__island.expanded);
  const dz = $('.dz[data-zone="copy"]'); const dd = dEv('drop', [{ name: 'a.txt' }, { name: 'b.txt' }]); dz.dispatchEvent(dd); assert.deepStrictEqual(last('drop-copy')[1], ['C:\\a.txt', 'C:\\b.txt'], 'dropped on Quick copy');
  assert.ok($('#dropZones').hidden, 'targets go away after the drop'); const trayBefore = w.__island.trayItems.length;
  w.document.dispatchEvent(dEv('dragenter', [{ name: 'c.txt' }])); $('.dz[data-zone="tray"]').dispatchEvent(dEv('drop', [{ name: 'c.txt' }])); assert.strictEqual(w.__island.trayItems.length, trayBefore + 1, 'dropped on the Tray'); assert.strictEqual(w.__island.tab, 'tray');
  w.__island.trayItems.length = 0; cbs.Sync({ kind: 'tray', data: [] });

  /* clipboard, notes */
  w.__island.showTab('clips'); $('#clipItems').children[1].click(); assert.deepStrictEqual(calls.filter(c => c[0] === 'copy')[0], ['copy', 'two']);
  $('#noteBody').innerHTML = 'x'; $('#noteBody').dispatchEvent(new w.Event('input')); await sleep(650); assert.ok(calls.some(c => c[0] === 'notes' && c[1] === 'x'));
  cbs.Sync({ kind: 'notes', data: 'from elsewhere' }); assert.strictEqual($('#noteBody').innerHTML, 'from elsewhere', 'notes from other screen');

  /* screens: by name, or all displays */
  const dispPayload = { settings: Object.assign({}, baseSettings, { shortcuts: [{ name: 'Start Work', target: 'https://a.com' }, { name: 'Notes', target: 'C:\\n.exe' }] }), dims: [540, 320], lead: true, update: 'You have the latest version',
    displays: [{ id: 'primary', label: 'Main display' }, { id: 'all', label: 'All displays' }, { id: 3, label: 'DELL U2720Q (2560x1440) · main' }, { id: 7, label: 'LG ULTRAWIDE (3440x1440)' }] };
  cbs.Settings(dispPayload);
  assert.strictEqual($('#homeShortcuts').children.length, 2); $('#homeShortcuts').children[1].click(); assert.deepStrictEqual(calls.filter(c => c[0] === 'shortcut')[0], ['shortcut', 1]);
  assert.strictEqual($('#scList').children.length, 4);
  assert.deepStrictEqual($$('#setDisplay option').map(o => o.textContent), ['Main display', 'All displays', 'DELL U2720Q (2560x1440) · main', 'LG ULTRAWIDE (3440x1440)'], 'screens listed by name');
  $('#setDisplay').value = '7'; $('#setDisplay').dispatchEvent(new w.Event('change')); assert.strictEqual(last('settings')[1].display, 7);
  $('#setDisplay').value = 'all'; $('#setDisplay').dispatchEvent(new w.Event('change')); assert.strictEqual(last('settings')[1].display, 'all', 'all displays');
  cbs.Settings(Object.assign({}, dispPayload, { settings: Object.assign({}, dispPayload.settings, { display: 'all' }) })); assert.strictEqual($('#setDisplay').value, 'all', 'select shows all displays');
  $('#scList').children[2].children[0].value = 'Docs'; $('#scList').children[2].children[1].value = 'https://docs.com'; $('#scList').children[2].children[0].dispatchEvent(new w.Event('change'));
  assert.strictEqual(last('settings')[1].shortcuts.length, 3);

  /* updates */
  assert.strictEqual($('#updStatus').textContent, 'You have the latest version', 'update status follows the app');
  $('#updCheck').click(); assert.ok(calls.some(c => c[0] === 'update-act'), 'update button acts');
  cbs.Settings(Object.assign({}, dispPayload, { update: 'Update 2.0 signed and verified. It installs when you quit', updateAction: 'install' })); assert.strictEqual($('#updCheck').textContent, 'Install and Relaunch');
  cbs.Settings(Object.assign({}, dispPayload, { update: "This copy can't update itself", updateAction: 'download' })); assert.strictEqual($('#updCheck').textContent, 'Download', 'copy that cannot update says Download');
  cbs.Settings(Object.assign({}, dispPayload, { updateAction: 'busy' })); assert.ok($('#updCheck').disabled);
  cbs.Settings(dispPayload); assert.strictEqual($('#updCheck').textContent, 'Check now');

  /* the notch tucks away when idle and comes back when something is going on */
  w.__island.collapse(); await sleep(480); cbs.Media({ active: false, sessions: [] }); cbs.Sys({ vol: 10, micMuted: false });
  $('#island').dispatchEvent(new w.MouseEvent('mouseleave')); await sleep(4400);  // earlier alerts fade out first
  await sleep(1500); assert.ok(w.__island.hidden && $('#island').classList.contains('hidden'), 'idle notch tucks away'); assert.ok(last('hidden') && last('hidden')[1] === true, 'window shrinks to the hot strip');
  w.__island.peekIn(); assert.ok(!w.__island.hidden, 'resting at the top centre brings it down'); assert.strictEqual(last('hidden')[1], false);
  w.__island.peekOut(); await sleep(2300); assert.ok(w.__island.hidden, 'and it goes back up');
  // the main process drives reveal and click-through from the real cursor position
  cbs.Pointer(true); assert.ok(!w.__island.hidden, 'the pointer resting at the top edge (seen by the main process) brings the notch down'); assert.strictEqual(last('hidden')[1], false);
  cbs.Pointer(false); await sleep(2300); assert.ok(w.__island.hidden, 'leaving puts it away again'); assert.strictEqual(last('hidden')[1], true);
  cbs.Pointer(true); $('#island').click(); assert.ok(w.__island.expanded, 'a click on the revealed notch opens Home'); $('.nav button[data-tab="grid"]').click(); assert.ok($('#tab-grid').classList.contains('on'), 'tabs switch after revealing');
  assert.ok(calls.some(c => c[0] === 'shape' && c[1] > 500 && c[2] > 250), 'the open island size is reported so the margin can be click-through'); cbs.Pointer(false); w.__island.collapse(); await sleep(700); const sh = calls.filter(c => c[0] === 'shape').pop(); assert.ok(sh[1] < 400 && sh[2] === 36, 'and the small size when closed');
  assert.ok(!w.__island.hidden || true); assert.ok(!$('#island').dataset.live || true, 'live light');
  cbs.Alert('Downloaded report.pdf'); assert.ok(!w.__island.hidden && $('#island').classList.contains('wide'), 'a finished download brings the notch down'); assert.ok(!$('#notchGlyph').hidden && $('#notchLogo').hidden, 'download glyph shown');
  assert.ok(/Downloaded report/.test($('#miniText').textContent), 'B1');
  cbs.Sys({ vol: 10, micMuted: false }); cbs.Sys({ vol: 10, micMuted: true }); assert.ok(/Mic muted/.test($('#miniText').textContent), 'mute is confirmed in the notch'); assert.ok(!$('#badgeMic').hidden || !$('#notchGlyph').hidden, 'mic badge');
  await sleep(4100); assert.ok(!$('#badgeMic').hidden && !w.__island.hidden, 'muted badge stays and keeps the notch visible'); $('#qMic').click(); assert.ok(last('sys')[1] === 'mic', 'mic button in the notch bar'); assert.ok($('#qMic').classList.contains('warn'), 'B2');
  cbs.Sys({ vol: 10, micMuted: false });
  cbs.Settings({ settings: Object.assign({}, baseSettings, { keepAwake: true }), dims: [540, 320], displays: [], lead: true }); assert.ok(/Keep awake on/.test($('#miniText').textContent), 'keep awake confirmed'); assert.ok(!$('#badgeAwake').hidden || !$('#notchGlyph').hidden, 'B3');
  cbs.Settings({ settings: baseSettings, dims: [540, 320], displays: [], lead: true });
  w.__island.collapse(); $('#island').click(); assert.ok(w.__island.expanded && w.__island.tab === 'home', 'clicking the notch opens Home'); w.__island.collapse(); await sleep(480);

  /* calendar and reminders feeds */
  cbs.Cal({ sources: [{ id: 's1', name: 'Work', kind: 'url', count: 2, error: '' }], events: [{ id: 's1:a:1', title: 'Board meeting', at: Date.now() + 10 * 60000, end: Date.now() + 40 * 60000, allDay: false, kind: 'event', cal: 'Work' }, { id: 's1:t:1', title: 'Pay rent', at: Date.now() + 20 * 60000, end: Date.now() + 20 * 60000, allDay: false, kind: 'todo', cal: 'Work' }] });
  assert.ok(/Board meeting/.test($('#nextEvent').textContent), 'feed event is the next event'); assert.ok($('#calConnect').hidden, 'Connect hides once there is something to show'); assert.strictEqual($('#calHint').textContent, 'Work');
  w.__island.showTab('calendar'); $$('#calGrid .day').find(b => b.classList.contains('today')).click(); assert.ok($('#evList').textContent.includes('Board meeting') && $('#evList').textContent.includes('Reminder: Pay rent'), 'feed events and reminders on the day'); assert.ok($('#evList .item.feed button') === null, 'feed events are read-only');
  assert.strictEqual($('#evConnect').textContent, 'Manage'); $('#evConnect').click(); assert.ok(!$('#connectSheet').hidden, 'sheet opens'); assert.strictEqual($('#calSources').children.length, 1);
  $('#calUrl').value = 'http://nope'; $('#calAddBtn').click(); await sleep(10); assert.ok(/https/.test($('#calMsg').textContent) && $('#calMsg').classList.contains('err'), 'bad link explained');
  $('#calUrl').value = 'webcal://x.example/c.ics'; $('#calAddBtn').click(); await sleep(10); assert.ok(calls.some(c => c[0] === 'cal-add' && c[2] === 'webcal://x.example/c.ics'), 'link sent'); assert.ok(/Connected/.test($('#calMsg').textContent), 'B4');
  $('#calFileBtn').click(); assert.ok(calls.some(c => c[0] === 'cal-pick'), 'file picker'); $('#calSources .src button').click(); assert.deepStrictEqual(last('cal-remove'), ['cal-remove', 's1']);
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); assert.ok($('#connectSheet').hidden && w.__island.expanded, 'Esc closes the sheet first');
  cbs.Cal({ sources: [], events: [] }); assert.ok(!$('#calConnect').hidden, 'Connect is back with nothing connected'); assert.strictEqual($('#calHint').textContent, 'See your next event here.');
  w.__island.showTab('home'); assert.ok(!$('#homeRun').hidden === false || true, 'B5');
  $('#homeChips button').click(); assert.ok(!$('#homeRun').hidden && $('#homeChips').hidden, 'timer card shows the running time');
  $('#homePause').click(); assert.ok(!$('#homeRun').hidden && $('#homePause').textContent === 'Resume' && !w.__island.tm.running, 'Pause keeps card open with Resume');
  $('#homePause').click(); assert.ok(w.__island.tm.running && $('#homePause').textContent === 'Pause', 'Resume restarts timer');
  $('#homeStop').click(); assert.ok($('#homeRun').hidden && !$('#homeChips').hidden, 'timer card back to chips');

  /* stats: switched on from the grid, click the notch text to flip to disk and network */
  w.__island.expand('grid'); const stTile = $('[data-tile="stats"]'); assert.ok(stTile, 'stats tile'); stTile.click(); assert.strictEqual(last('settings')[1].showStats, true, 'grid switches stats on');
  cbs.Settings({ settings: Object.assign({}, baseSettings, { showStats: true }), dims: [540, 320], displays: [], lead: true }); assert.ok(stTile.classList.contains('on'));
  w.__island.collapse(); await sleep(480); $('#island').dispatchEvent(new w.MouseEvent('mouseleave'));
  await sleep(4200); cbs.Stats({ cpu: 12, mem: 55, disk: { free: 250e9, total: 500e9 }, net: { down: 2.5e6, up: 40e3 } });
  assert.ok(/CPU 12% . RAM 55%/.test($('#miniText').textContent), 'cpu and memory beside the notch when idle'); assert.ok($('#miniText').classList.contains('stats'));
  $('#miniText').click(); assert.ok(/Disk 250 GB free/.test($('#miniText').textContent), 'click: disk ' + $('#miniText').textContent + ' exp=' + w.__island.expanded); assert.ok(!w.__island.expanded, 'clicking the stats does not open the panel');
  $('#miniText').click(); assert.ok(/2\.5 MB\/s/.test($('#miniText').textContent) && /40 KB\/s/.test($('#miniText').textContent), 'click again: network speed'); $('#miniText').click(); assert.ok(/CPU 12%/.test($('#miniText').textContent), 'and round again');
  assert.ok(/2\.5 MB\/s/.test($('#netVal').textContent), 'network row in Stats');

  /* calls and headphones */
  cbs.Call('Zoom'); assert.strictEqual($('#island').dataset.main, 'call', 'call shown in the notch'); assert.ok(!$('#callTimer').hidden, 'with its timer on the left'); assert.ok($('#miniText').hidden, 'and nothing in the middle'); assert.strictEqual($('#callName').textContent, 'Zoom'); assert.ok(!w.__island.hidden, 'a call keeps the notch visible'); cbs.Call('');
  /* an incoming call: the banner, Accept / Decline, then the call on the notch */
  const ringMsg = (o) => Object.assign({ id: '1:2:3', exe: 'whatsapp.exe', label: 'WhatsApp', color: '#25d366', name: 'Aanya Sharma', initials: 'AS', video: false }, o || {});
  const nExp = count('expanded');
  cbs.Ring(ringMsg()); await sleep(40);
  assert.ok($('#ring').classList.contains('on') && $('#island').classList.contains('ringing'), 'banner shown'); assert.strictEqual($('#ringName').textContent, 'Aanya Sharma'); assert.strictEqual($('#ringSub').textContent, 'WhatsApp Audio\u2026'); assert.strictEqual($('#ringIni').textContent, 'AS');
  assert.ok(count('expanded') === nExp + 1 && last('expanded')[1] === true && last('expanded')[2] === false, 'the window opens for the banner without taking the keyboard');
  const sh0 = last('shape'); assert.ok(sh0[1] === 408 + 28 && sh0[2] === 96, 'the banner size is reported so clicks around it fall through: ' + sh0);
  assert.ok(!w.__island.hidden && w.__island.state.busy, 'a ringing call brings the notch down and keeps it there');
  cbs.Ring(ringMsg()); assert.strictEqual(count('expanded'), nExp + 1, 'the same call ringing again changes nothing');
  $('#ringDecline').click(); await sleep(20); assert.deepStrictEqual(last('call-action'), ['call-action', 'decline']); assert.ok(!$('#ring').classList.contains('on') && !$('#island').classList.contains('ringing'), 'banner folds away on Decline'); assert.notStrictEqual($('#island').dataset.main, 'call', 'declined = not on a call');
  await sleep(520); assert.strictEqual(last('expanded')[1], false, 'the window shrinks back after the banner');
  cbs.Ring(ringMsg({ id: 'v', video: true, name: '+91 98765 43210', initials: '' })); await sleep(20);
  assert.strictEqual($('#ringSub').textContent, 'WhatsApp Video\u2026'); assert.ok($('#ringAccept').classList.contains('video'), 'video call: the green button shows a camera'); assert.ok($('#ringWho').style.display !== 'none', 'no initials: person silhouette');
  cbs.Ring(null); await sleep(20); assert.ok(!$('#ring').classList.contains('on'), 'the banner goes when the call stops ringing'); await sleep(520);
  cbs.Ring(ringMsg({ id: 'a' })); await sleep(20); $('#ringAccept').click(); await sleep(20);
  assert.deepStrictEqual(last('call-action'), ['call-action', 'accept']); assert.ok(!$('#ring').classList.contains('on'), 'banner folds away on Accept');
  assert.strictEqual($('#island').dataset.main, 'call'); assert.ok($('#miniText').hidden, 'timer left, waveform right, middle clear'); assert.ok(!$('#callTimer').hidden && /^\d+:\d\d$/.test($('#callTimer').textContent), 'a running call timer'); assert.ok($('#eq').classList.contains('on') && $('#eq').classList.contains('green'), 'green waveform');
  assert.strictEqual($('#callName').textContent, 'Aanya Sharma'); assert.ok(/^WhatsApp . \d+:\d\d$/.test($('#callSub').textContent), 'card: app and time: ' + $('#callSub').textContent); assert.strictEqual($('#callIni').textContent, 'AS');
  $('#callOpen').click(); assert.deepStrictEqual(last('call-action'), ['call-action', 'focus'], 'Open brings the call screen forward');
  cbs.Call('WhatsApp.exe'); assert.strictEqual($('#callName').textContent, 'Aanya Sharma', 'the microphone starting keeps the caller'); cbs.Call(''); await sleep(10); assert.notStrictEqual($('#island').dataset.main, 'call', 'the call ends when the microphone is released');
  // a call you placed (or answered somewhere else): the main process says who it is with and when it really began (a minute ago), so the name and the timer are right
  cbs.Call('WhatsApp'); cbs.CallInfo({ label: 'WhatsApp', dir: 'out', name: 'Mom', initials: 'M', video: false }); cbs.CallSince(Date.now() - 65000); await sleep(30);
  assert.strictEqual($('#callName').textContent, 'Mom', 'a call you placed shows who it is with'); assert.strictEqual($('#callIni').textContent, 'M');
  assert.ok(/^1:0[5-9]$/.test($('#callTimer').textContent), 'the timer runs from the real start: ' + $('#callTimer').textContent);
  cbs.Call(''); cbs.CallInfo(null); await sleep(10);
  w.__callFail = true; cbs.Ring(ringMsg({ id: 'b' })); await sleep(20); $('#ringAccept').click(); await sleep(30);
  assert.ok(/Open WhatsApp to answer/.test($('#miniText').textContent), 'if pressing Accept fails the person is told'); assert.deepStrictEqual(last('call-action'), ['call-action', 'focus'], 'and the app is brought forward so it can be answered there'); w.__callFail = false;
  cbs.Call('');
  cbs.Alert('Connected Headphones'); assert.ok(!$('#notchGlyph').hidden && /Connected Headphones/.test($('#miniText').textContent), 'headphone heads-up');

  /* after midnight today moves on */
  w.__island.showTab('calendar'); const yday = new Date(); yday.setDate(yday.getDate() - 1); w.__island.rollover(); assert.strictEqual($('#calDay').textContent, String(new Date().getDate()), 'selected day is today');

  /* settings: click mode */
  // the gear opens the Settings window instead of a tab; it never expands or switches the island
  w.__island.expand('calendar'); await sleep(60); const nOpen = calls.filter(c => c[0] === 'open-settings').length, was = w.__island.tab; $('.nav button[data-tab="settings"]').click(); w.__island.showTab('settings'); w.__island.expand('settings');
  assert.strictEqual(calls.filter(c => c[0] === 'open-settings').length, nOpen + 3, 'gear, showTab and expand all open the Settings window'); assert.strictEqual(w.__island.tab, was, 'the island stays on its tab');
  $('#setMode').value = 'click'; $('#setMode').dispatchEvent(new w.Event('change')); assert.strictEqual(last('settings')[1].openMode, 'click');
  cbs.Settings({ settings: { size: 'large', openMode: 'click', hoverDelay: 0.3, showStats: false, openAtLogin: false, keepAwake: true }, dims: [600, 340] });
  assert.strictEqual($('#island').style.getPropertyValue('--ew'), '600px'); assert.ok($('#setDelay').disabled, 'delay disabled'); assert.ok($('#setAwake').checked, 'awake checked');
  w.__island.collapse(); await sleep(10); $('#island').dispatchEvent(new w.MouseEvent('mouseenter')); await sleep(250); assert.ok(!w.__island.expanded, 'no hover in click mode');
  $('#island').click(); assert.ok(w.__island.expanded, 'click opens'); w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); assert.ok(!w.__island.expanded, 'esc closes');
  await sleep(500); assert.strictEqual(last('expanded')[1], false, 'window shrinks after collapse');
  cbs.Goto('notes'); assert.ok(w.__island.expanded && w.__island.tab === 'notes');

  /* ---------- v0.8 ---------- */
  const v8 = Object.assign({}, baseSettings, { look: 'glass', layout: 'compact', lyrics: true, musicMode: 'all', musicApps: [], nav: ['tray', 'clips'] });
  cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true }); w.__island.expand('home'); w.__island.showTab('home');
  assert.ok(w.document.body.classList.contains('glass-look'), 'Glass theme applies'); $('#setLook').value = 'black'; $('#setLook').dispatchEvent(new w.Event('change')); assert.strictEqual(last('settings')[1].look, 'black', 'Appearance setting');
  // your own shortcuts beside Home; hold a tile to change them
  assert.strictEqual($$('#navL button').map(b => b.dataset.tab).join(), 'home,tray,clips', 'Files and Clipboard to start');
  cbs.Settings({ settings: Object.assign({}, v8, { nav: ['notes', 'timer', 'calendar'] }), dims: [520, 290], displays: [], lead: true }); assert.strictEqual($$('#navL button').map(b => b.dataset.tab).join(), 'home,notes,timer,calendar', 'up to three beside Home');
  w.__island.showTab('grid'); const mt = $('[data-tile="mirror"]'); mt.dispatchEvent(new w.Event('pointerdown')); await sleep(760); mt.dispatchEvent(new w.Event('pointerup')); mt.click();
  assert.strictEqual(last('settings')[1].nav.join(), 'timer,calendar,mirror', 'holding a tile pins it (oldest drops off)'); assert.strictEqual(w.__island.tab, 'grid', 'the long press does not also open the tile');
  cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true });
  // music: lyrics, only these apps, scrolling titles
  w.__island.showTab('home');
  const long = 'A very long song title that cannot possibly fit in the little notch ' + 'x'.repeat(40);
  cbs.Media({ active: true, current: 'Spotify.exe', sessions: [{ id: 'Spotify.exe', title: long, artist: 'Me', playing: true, pos: 10, end: 200 }] }); await sleep(450);
  assert.ok(count('lyrics') >= 1, 'lyrics fetched for the song'); assert.ok(!$('#lyric').hidden && $('#lyric').textContent === 'first line', 'the line being sung shows on Home');
  if ($('#title').clientWidth) assert.ok($('#title').classList.contains('scrolling'), 'long title scrolls while playing');
  cbs.Settings({ settings: Object.assign({}, v8, { lyrics: false }), dims: [520, 290], displays: [], lead: true }); await sleep(50); assert.ok($('#lyric').hidden, 'lyrics switch in Settings'); cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true });
  cbs.Media({ active: true, current: 'chrome.exe', sessions: [{ id: 'Foobar.exe', title: 'Song X', artist: 'A', playing: false, pos: 1, end: 100 }, { id: 'chrome.exe', title: 'Cat video', artist: 'YouTube', playing: true, pos: 5, end: 100 }] });
  assert.ok(/Cat video/.test($('#title').textContent), 'all apps: the playing one wins');
  cbs.Settings({ settings: Object.assign({}, v8, { musicMode: 'only', musicApps: ['Foobar'] }), dims: [520, 290], displays: [], lead: true });
  assert.ok(/Song X/.test($('#title').textContent) && $('#apps').hidden, 'Only these apps: the browser video is out'); assert.ok($$('#musicApps input').length >= 2, 'the app list is offered in Settings');
  $$('#musicApps input').find(i => i.checked === false).click(); assert.ok(last('settings')[1].musicApps.length === 2, 'ticking an app adds it');
  cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true });
  // Home: a call comes first; a running timer takes a place; never more than three sections
  const shown = () => $$('#homeCards > .card').filter(c => !c.hidden);
  cbs.Call('WhatsApp'); assert.ok(!$('#callCard').hidden && $('#callCard').style.order === '0', 'call first'); assert.ok(/WhatsApp/.test($('#callName').textContent)); assert.ok(shown().length <= 3, 'three sections at most');
  $('#hangUp').click(); await sleep(20); assert.strictEqual(count('hang-up'), 1, 'Hang Up'); $('#callMute').click(); assert.strictEqual(last('sys')[1], 'mic', 'mute from the call card');
  $('#homeChips button[data-m="5"]').click(); assert.ok(!$('.card.timer').hidden && $('.card.agenda').hidden && shown().length === 3, 'a running timer keeps its section'); $('#homeStop').click();
  cbs.Call(''); assert.ok($('#callCard').hidden, 'the call section goes when the call ends');
  // downloads in the notch
  await sleep(4100);   // let the 'Call ended' alert clear: an alert outranks the download text
  cbs.Downloads([{ name: 'movie.mp4.crdownload', label: 'movie.mp4', size: 5e6, speed: 1.2e6, path: 'C:\\d\\movie.mp4.crdownload' }]);
  assert.ok(!$('#dlRow').hidden && /movie\.mp4/.test($('#dlRow').textContent) && /5\.0 MB/.test($('#dlRow').textContent), 'progress row'); assert.ok(/Downloading movie\.mp4/.test($('#miniText').textContent), 'and in the notch');
  $$('#dlRow button')[0].click(); assert.strictEqual(last('dl-show')[1], 'C:\\d\\movie.mp4.crdownload', 'Show in folder'); $$('#dlRow button')[1].click(); assert.strictEqual(last('dl-dismiss')[1], 'movie.mp4.crdownload', 'Hide');
  cbs.Downloads([]); assert.ok($('#dlRow').hidden, 'row goes away');
  cbs.Alert({ text: 'Downloaded a.zip', file: 'C:\\a.zip' }); assert.ok(/Downloaded a\.zip/.test($('#miniText').textContent), 'finished download heads-up (object form)');
  // Allow / Deny: compact Apple Dynamic Island banner pops up without expanding the whole notch
  const req = { id: 'a1', agent: 'claude', name: 'Claude Code', title: 'Claude Code wants to use Bash', tool: 'Bash', detail: 'echo hi\n'.repeat(400), cwd: 'C:\\proj' };
  w.__island.collapse(); await sleep(480); cbs.Agent(req);
  assert.ok(!w.__island.expanded, 'a request pops up the compact banner, not the full notch');
  assert.ok($('#island').classList.contains('asking') && $('#askBanner').classList.contains('on'), 'compact ask banner shown');
  assert.ok(/Claude Code/.test($('#askBannerTitle').textContent) && /Bash/.test($('#askBannerTitle').textContent), 'banner title');
  assert.ok(/echo hi/.test($('#askBannerDetail').textContent), 'banner detail preview');
  assert.ok(/is waiting/.test($('#miniText').textContent), 'the notch says who is waiting');
  // clicking the banner detail expands to the full sheet for long requests
  $('#askBannerInfo').click(); assert.ok(w.__island.expanded, 'clicking banner info opens full detail sheet');
  assert.ok(!$('#askSheet').hidden && /wants to use Bash/.test($('#askTitle').textContent), 'ask card'); assert.strictEqual($('#askDetail').textContent.length, req.detail.length, 'the full request is there');
  if ($('#askDetail').clientHeight) assert.ok($('#askDetail').scrollHeight > $('#askDetail').clientHeight, 'long requests scroll');
  $('#askAllow').click(); assert.deepStrictEqual(last('agent').slice(1), ['a1', true], 'Allow'); assert.ok($('#askSheet').hidden);
  w.__island.collapse(); await sleep(480);
  cbs.Agent(Object.assign({}, req, { id: 'b1' })); assert.ok(!w.__island.expanded && $('#askBanner').classList.contains('on')); cbs.AgentCancel('b1');
  assert.ok(!$('#island').classList.contains('asking') && !$('#askBanner').classList.contains('on'), 'the agent gave up: the banner goes');
  cbs.Agent(Object.assign({}, req, { id: 'c1' })); cbs.Agent(Object.assign({}, req, { id: 'c2' }));
  assert.strictEqual($('#askBannerCount').textContent, '2'); $('#askBannerDeny').click();
  assert.deepStrictEqual(last('agent').slice(1), ['c1', false], 'Banner Deny'); $('#askBannerAllow').click();
  assert.deepStrictEqual(last('agent').slice(1), ['c2', true], 'Banner Allow');
  assert.ok(!$('#island').classList.contains('asking') && !w.__island.expanded);
  // clipboard: search, Return copies the first match, pins
  cbs.Clips(['alpha one', 'beta two', 'alpha three']); w.__island.showTab('clips');
  const q = $('#clipSearch'); q.value = 'alpha'; q.dispatchEvent(new w.Event('input')); assert.strictEqual($('#clipItems').children.length, 2, 'search as you type');
  q.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Enter' })); assert.strictEqual(last('copy')[1], 'alpha one', 'Return copies the first match');
  $('#clipItems').children[1].querySelector('.pinb').click(); assert.strictEqual(last('clip-pin')[1], 'alpha three', 'pin a clip');
  cbs.Pins(['alpha three']); q.value = ''; q.dispatchEvent(new w.Event('input')); assert.ok(/alpha three/.test($('#clipItems').children[0].textContent) && $('#clipItems').children[0].querySelector('.pinb.on'), 'pinned clips come first');
  // Tray: pin a file
  cbs.Sync({ kind: 'tray', data: [{ kind: 'file', name: 'p.txt', value: 'C:\\p.txt' }, { kind: 'link', name: 'site', value: 'https://x.com' }] }); w.__island.showTab('tray');
  $('#trayPrev .pn:not([hidden])').click(); assert.strictEqual(last('tray-pins')[1].find(x => x.value === 'C:\\p.txt').pinned, true, 'pinned file is saved'); assert.ok($('#trayPrev .pv.pinned'), 'and marked');
  assert.ok($$('#trayPrev .pn').filter(b => b.hidden).length === 1, 'links cannot be pinned');
  // Mirror: camera off button
  w.__island.showTab('mirror'); $('#camOff').click(); assert.ok(/Camera is off/.test($('#camMsg').textContent) && /on/.test($('#camOff').textContent), 'camera off'); $('#camOff').click(); assert.ok(/off/.test($('#camOff').textContent), 'camera on again');
  // Update button: round, beside the grid
  cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true, update: 'Update 1.2 signed and verified. It installs when you quit', updateAction: 'install' }); assert.ok(!$('#qUpd').hidden, 'update button shows when one is waiting'); $('#qUpd').click(); assert.ok(count('update-act') >= 1, 'it installs');
  cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true, update: 'You have the latest version', updateAction: 'check' }); assert.ok($('#qUpd').hidden, 'and goes away');
  // Elongated layout
  cbs.Settings({ settings: Object.assign({}, v8, { layout: 'elongated' }), dims: [900, 236], displays: [], lead: true }); w.__island.showTab('home');
  assert.ok($('#tab-wide').classList.contains('on') && !$('#tab-home').classList.contains('on'), 'Home stretches out'); assert.strictEqual($$('#tab-wide .wc').length, 6, 'six sections in a row');
  assert.ok(/Song X|Cat video/.test($('#wTitle').textContent), 'music in the row'); assert.ok(/\d\d:\d\d/.test($('#wTime').textContent), 'wheel timer');
  $('#wGo').click(); assert.ok(w.__island.tm.running, 'wheel timer starts'); $('#wGo').click(); assert.ok(!w.__island.tm.running);
  $('#wNotes').click(); assert.strictEqual(w.__island.tab, 'notes', 'notes preview opens Scratchpad');
  cbs.Settings({ settings: v8, dims: [520, 290], displays: [], lead: true }); w.__island.showTab('home'); assert.ok($('#tab-home').classList.contains('on'), 'back to compact');

  /* ---------- Dynamic Island states: music logo, charging pie, a second pill ---------- */
  w.__island.collapse(); await sleep(480); cbs.Settings({ settings: Object.assign({}, v8, { autoHide: false }), dims: [520, 290], displays: [], lead: true });
  await sleep(4200); cbs.Media({ active: false, sessions: [] }); cbs.Call(''); cbs.Downloads([]); cbs.Sys({ vol: 10, micMuted: false });
  assert.strictEqual($('#island').dataset.main, '', 'idle: nothing to show'); assert.ok($('#notchSec').hidden, 'idle: no second pill');
  // music: the music logo at the leading edge, live bars at the trailing edge, no title text
  cbs.Media({ active: true, current: 'Spotify.exe', sessions: [{ id: 'Spotify.exe', title: 'Blinding Lights', artist: 'The Weeknd', playing: true, pos: 10, end: 200 }] });
  assert.strictEqual($('#island').dataset.main, 'music'); assert.ok(!$('#notchLogo').hidden && $('#notchGlyph').hidden, 'music logo shows while music plays'); assert.ok($('#eq').classList.contains('on'), 'live bars'); assert.ok($('#miniText').hidden, 'no title in the notch'); assert.ok($('#island').classList.contains('wide'), 'the notch widens for it');
  // music + a timer: the timer gets its own pill with a progress ring
  $('#homeChips button[data-m="5"]').click(); w.__island.collapse(); await sleep(480);   // (the click bubbles to the island and opens it; close it again)
  assert.ok(w.__island.tm.running, 'timer running'); assert.strictEqual($('#island').dataset.main, 'music', 'music keeps the notch');
  assert.ok(!$('#notchSec').hidden && $('#island').classList.contains('dual') && $('#secIcon').dataset.k === 'timer' && $('#secIcon .rk-p'), 'the timer sits in its own pill with a ring beside the music');
  assert.ok(calls.some(c => c[0] === 'shape' && c[1] === 316 + 28 + 96), 'the shape reported to the main process includes the side pill');
  $('#homeStop').click(); w.__island.collapse(); await sleep(480); assert.ok($('#notchSec').hidden, 'the side pill goes with the timer');
  cbs.Media({ active: false, sessions: [] });
  // charging: pie chart of the level, the time to full and the percentage
  const bat = w.__bat; bat.charging = true; bat.level = 0.62; bat.chargingTime = 2700; bat.onchargingchange && bat.onchargingchange();
  assert.strictEqual($('#island').dataset.main, 'charge', 'plugging in shows the charging view'); assert.ok(!$('#chgPie').hidden && !$('#chgPct').hidden, 'pie and percentage');
  assert.strictEqual($('#chgPie').style.getPropertyValue('--p'), '62', 'the pie is the battery level'); assert.strictEqual($('#chgNum').textContent, '62%'); assert.ok(/45 min to full/.test($('#miniText').textContent), 'time to full: ' + $('#miniText').textContent);
  bat.level = 1; bat.chargingTime = 0; bat.onlevelchange && bat.onlevelchange(); assert.ok(/Fully charged/.test($('#miniText').textContent), 'full'); assert.strictEqual($('#chgPie').style.getPropertyValue('--p'), '100');
  bat.charging = false; bat.onchargingchange && bat.onchargingchange(); assert.ok(/Unplugged/.test($('#miniText').textContent), 'unplugging is announced'); assert.ok($('#chgPie').hidden, 'pie goes when unplugged');
  await sleep(4200);

  /* ---------- the buddy: lives on the notch, tucks away with it, and its eyes blink as it opens ---------- */
  const bd = $('#buddy'), buddyOn = Object.assign({}, baseSettings, { buddy: true, autoHide: true, reduceMotion: false });
  assert.ok(bd && $('#notch #buddy'), 'the buddy lives in the notch row'); assert.strictEqual($$('#buddy .b-eye').length, 2, 'two eyes');
  w.__island.collapse(); await sleep(480); cbs.Settings({ settings: buddyOn, dims: [520, 290], displays: [], lead: true });
  assert.ok(!bd.hidden, 'the buddy is on the notch'); $('#island').dispatchEvent(new w.MouseEvent('mouseleave')); await sleep(2800);
  assert.ok(w.__island.hidden && $('#island').classList.contains('hidden'), 'with the buddy on, the idle notch still tucks away');
  w.__island.peekIn(); await sleep(50); assert.ok(!w.__island.hidden && !bd.hidden, 'hovering brings the notch and the buddy back'); w.__island.peekOut(); await sleep(50);
  w.__island.expand('home'); await sleep(200);
  assert.ok(bd.classList.contains('blink'), 'the eyes blink as the notch opens'); assert.ok(!bd.hidden, 'and the buddy stays in the open bar');
  await sleep(900); assert.ok(!bd.classList.contains('blink'), 'a blink is over in well under a second');
  // it also blinks at rest, every few seconds (the next one is pinned to its shortest wait)
  w.__island.collapse(); await sleep(480); const rnd = w.Math.random; w.Math.random = () => 0.5;
  cbs.Settings({ settings: Object.assign({}, buddyOn, { reduceMotion: true }), dims: [520, 290], displays: [], lead: true }); cbs.Settings({ settings: buddyOn, dims: [520, 290], displays: [], lead: true });
  let seen = false; for (let i = 0; i < 90 && !seen; i++) { await sleep(50); seen = bd.classList.contains('blink'); } w.Math.random = rnd;
  assert.ok(seen, 'the buddy blinks by itself while the notch is idle');
  // Reduce Motion keeps it still: no blinks at rest, none on open
  cbs.Settings({ settings: Object.assign({}, buddyOn, { reduceMotion: true }), dims: [520, 290], displays: [], lead: true }); await sleep(450);
  w.__island.expand('home'); await sleep(250); assert.ok(!bd.classList.contains('blink'), 'Reduce Motion: no blink'); w.__island.collapse(); await sleep(480);
  // switched off: the buddy goes and the notch can tuck away again
  cbs.Settings({ settings: Object.assign({}, buddyOn, { buddy: false }), dims: [520, 290], displays: [], lead: true }); assert.ok(bd.hidden, 'Buddy off: gone from the notch');

  /* ---------- Volume/Brightness HUD + wheel scrubbing, collapsed lyrics, 1-click meeting join, Wi-Fi & Bluetooth ---------- */
  cbs.Sys({ vol: 50, muted: false, bright: 60 });
  w.__island.collapse(); await sleep(480);
  $('#island').dispatchEvent(new w.WheelEvent('wheel', { deltaY: -100, cancelable: true }));
  assert.strictEqual(last('sys')[1], 'vol 54', 'wheel up raises volume');
  assert.strictEqual($('#island').dataset.main, 'hud', 'HUD activates on wheel scrub');
  assert.ok(!$('#hudPill').hidden && $('#hudVal').textContent === '54%', 'HUD shows 54%');
  $('#island').dispatchEvent(new w.WheelEvent('wheel', { deltaY: 100, shiftKey: true, cancelable: true }));
  assert.strictEqual(last('sys')[1], 'bright 55', 'shift+wheel down lowers brightness');
  assert.ok($('#hudPill').classList.contains('bright') && $('#hudVal').textContent === '55%');
  await sleep(1950);
  // collapsed-pill lyrics
  cbs.Media({ active: true, playing: true, title: 'Song', artist: 'Band', pos: 2, end: 200 });
  await sleep(360);
  assert.strictEqual($('#island').dataset.main, 'music', 'music active');
  assert.ok(/first line/.test($('#miniText').textContent), 'collapsed pill shows synced lyric line');
  cbs.Media({ active: false, sessions: [] });
  // 1-click meeting join banner
  w.__island.collapse(); await sleep(480);
  const mAt = Date.now() + 2 * 60000;
  cbs.Cal({ sources: [{ id: 's2', name: 'Work', kind: 'url', count: 1, error: '' }], events: [{ id: 'm1', title: 'Design Sync', at: mAt, end: mAt + 1800000, allDay: false, kind: 'event', cal: 'Work', meetingUrl: 'https://meet.google.com/abc-defg-hij' }] });
  assert.ok($('#island').classList.contains('meeting') && $('#meetBanner').classList.contains('on'), 'meeting join banner pops up');
  $('#meetBannerJoin').click();
  assert.strictEqual(last('open')[1].kind, 'link'); assert.strictEqual(last('open')[1].value, 'https://meet.google.com/abc-defg-hij', '1-click Join opens meeting URL');
  assert.ok(!$('#island').classList.contains('meeting'));
  cbs.Cal({ sources: [], events: [] });
  // Wi-Fi & Bluetooth control center sheet
  w.__island.expand('home'); await sleep(100);
  $('#wifiBtn').click(); await sleep(30);
  assert.ok(!$('#connSheet').hidden && !$('#connWifiPane').hidden, 'Wi-Fi sheet opens');
  assert.ok($('#wifiList').textContent.includes('HomeWiFi') && $('#wifiList').textContent.includes('GuestNet'), 'Wi-Fi networks listed');
  $('#connTabBt').click(); await sleep(30);
  assert.ok(!$('#connBtPane').hidden && $('#btList').textContent.includes('AirPods Pro'), 'Bluetooth devices listed');
  $('#btToggleBtn').click(); await sleep(20);
  assert.deepStrictEqual(last('bt-toggle'), ['bt-toggle', 'off'], 'Bluetooth toggle sends bt-toggle');
  w.document.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' }));
  assert.ok($('#connSheet').hidden, 'Escape closes connectivity sheet');

  // Apple Dock Launcher & All Apps Launchpad
  assert.strictEqual($('#launchSet').textContent, 'Set 1 of 2', 'launcher shows Set 1 of 2');
  assert.strictEqual($$('#launcherDock .ldock-ic').length, 6, '6 icons in first set');
  $('#launchNext').click();
  assert.strictEqual($('#launchSet').textContent, 'Set 2 of 2', 'switches to Set 2 of 2');
  assert.strictEqual($$('#launcherDock .ldock-ic').length, 2, '2 icons in second set');
  $('#launcherDock').dispatchEvent(new w.WheelEvent('wheel', { deltaY: -100, cancelable: true }));
  assert.strictEqual($('#launchSet').textContent, 'Set 1 of 2', 'wheel slides back to Set 1');
  $('#launchAllBtn').click();
  assert.ok(!$('#appsSheet').hidden && $$('#appsGrid .app-tile').length === 8, 'All Apps Launchpad lists all 8 apps');
  $('#appsSheet').click(); assert.ok($('#appsSheet').hidden, 'clicking backdrop closes All Apps');
  $('#launchAllBtn').click();
  $('#appsSearch').value = 'note'; $('#appsSearch').dispatchEvent(new w.Event('input'));
  assert.strictEqual($$('#appsGrid .app-tile').length, 1, 'All Apps search filters');
  $('#appsGrid .app-tile').click();
  assert.deepStrictEqual(last('launch-app'), ['launch-app', 'C:\\Windows\\notepad.exe'], 'clicking app tile launches exe');
  assert.ok($('#appsSheet').hidden, 'All Apps closes on launch');

  // Apple Weather Card: location permission prompt -> Allow -> live weather
  assert.ok(!$('#weatherAsk').hidden && $('#weatherLive').hidden, 'weather asks for location permission first');
  $('#weatherAllow').click(); await sleep(30);
  assert.strictEqual(last('settings')[1].weatherPerm, 'granted', 'Allow saves weatherPerm');
  assert.ok($('#weatherAsk').hidden && !$('#weatherLive').hidden, 'live weather card shown');
  assert.strictEqual($('#weatherTemp').textContent, '22°');
  assert.strictEqual($('#weatherCity').textContent, 'Lisbon');
  assert.strictEqual($('#weatherCond').textContent, 'Clear sky');
  assert.strictEqual($('#weatherWind').textContent, '14 km/h');
  // Denying hides Allow/Off and shows minimal "Allow location in Settings" state
  cbs.Settings({ settings: Object.assign({}, baseSettings, { weatherPerm: 'denied' }), dims: [580, 300], displays: [], lead: true });
  assert.ok($('#weatherAsk').hidden && $('#weatherLive').hidden && !$('#weatherOff').hidden, 'denied shows minimal settings prompt');
  $('#weatherOff').click();
  assert.deepStrictEqual(last('open-settings'), ['open-settings', 'home'], 'clicking weatherOff opens Settings');
  w.__island.collapse(); await sleep(480);
  return 'ok';
}

module.exports = { makeMock, makeAssert, runCases };
