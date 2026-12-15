(function () {
  const $ = s => document.querySelector(s), $$ = s => Array.from(document.querySelectorAll(s));
  const api = window.island, island = $('#island'), L = window.IslandLib;
  let lead = true; // only the lead screen raises Windows notifications, so they aren't shown once per screen
  let settings = { size: 'medium', openMode: 'click', hoverDelay: 0.2, autoHide: true, buddy: true, showStats: false, openAtLogin: true, keepAwake: false };
  let expanded = false, curTab = 'home', hoverT, leaveT, shrinkT, hideT, peekT, dragUntil = 0, alertText = '', alertT, media = { active: false }, stats = null;
  let trayItems = [], stream = null, noteT, displays = [], swipeAt = 0, selId = null, mediaList = { active: false, sessions: [], current: null }, appsSig = '';
  let hiddenNow = true, peeking = false, lastBusy = 0, callApp = '', statsIdx = 0;
  const RING_W = 408, RING_H = 96, ASK_W = 420, ASK_H = 88, MEET_W = 384, MEET_H = 82;    // compact Apple Dynamic Island banners
  let ring = null, micApp = '', callInfo = null, callGrace = 0, missedT, ringEndT;   // incoming call banner / the mic-based "on a call" / who we are talking to
  let pins = [], clipList = [], clipQ = '', clipShown = [], dls = [], agentQ = [], lyr = { key: '', lines: null }, curLyric = '', posAt = 0, camOff = false, rawMedia = null, seenApps = new Set(), layoutNow = 'compact', homeSig = '', alertFile = '';   // the island starts tucked away (see index.html) and comes down when something is going on
  const chg = { on: false, level: 0, time: Infinity };   // battery: charging, level 0..1, seconds to full
  let chgUntil = 0, chgT;                                 // the charging view stays up for a few seconds after plugging in
  let hud = { kind: '', val: 0, muted: false }, hudUntil = 0, hudT = 0;
  let meetEv = null, meetEndT = 0; const meetDismissed = new Set();
  const pad = n => String(n).padStart(2, '0');
  const mmss = ms => { const s = Math.max(0, Math.round(ms / 1000)); return pad(Math.floor(s / 60)) + ':' + pad(s % 60); };

  /* ---------- icons and sections ---------- */
  const ICON = {
    home: '<path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/>',
    tray: '<path d="M4 14v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5M12 4v10m-4-4l4 4 4-4"/>',
    notes: '<path d="M6 3h9l4 4v14H6zM9 12h7M9 16h7"/>',
    clips: '<path d="M9 4h6v3H9zM7 5H5v16h14V5h-2"/>',
    timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    mirror: '<path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="3.5"/>',
    stats: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
    wallpapers: '<rect x="5" y="6" width="15" height="13" rx="2.5"/><path d="M3 10.5V7a2.5 2.5 0 0 1 2.5-2.5H16" opacity=".6"/><circle cx="10" cy="10.5" r="1.4"/><path d="M6.5 16.5l3.2-3.4 2.5 2.4 2.3-2.2 3.5 3.2"/>',
    trackpad: '<rect x="7" y="2.5" width="10" height="19" rx="2.2"/><path d="M10.5 5.5h3M11 18.5h2"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    mic: '<path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4"/>',
    micoff: '<path d="M15 9.3V6a3 3 0 0 0-5.9-.8M9 9v3a3 3 0 0 0 5 2.2M6 11a6 6 0 0 0 9.5 4.8M18 11a6 6 0 0 1-.6 2.6M12 17v4M4 4l16 16"/>',
    awake: '<circle cx="12" cy="12" r="4"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>',
    connect: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    headphones: '<path d="M4 14v-2a8 8 0 0 1 16 0v2M4 14h3v6H5a1 1 0 0 1-1-1zM20 14h-3v6h2a1 1 0 0 0 1-1z"/>', copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
    download: '<path d="M12 4v11m-4-4l4 4 4-4M5 20h14"/>', shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>', pin: '<path d="M12 17v5M9 3h6l-1 6 3 3v2H7v-2l3-3z"/>',
    bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
    battery: '<rect x="3" y="7.5" width="16" height="9" rx="2.5"/><path d="M21 10.5v3"/>',
    note: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    person: '<circle cx="12" cy="8.2" r="4.2"/><path d="M3.8 21c.6-4.4 4-6.6 8.2-6.6s7.6 2.2 8.2 6.6z"/>',
    camera: '<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h7A2.5 2.5 0 0 1 15 8.5v7a2.5 2.5 0 0 1-2.5 2.5h-7A2.5 2.5 0 0 1 3 15.5zM16.6 10.4 21 7.6v8.8l-4.4-2.8z"/>',
    vol: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
    voloff: '<path d="M4 9v6h4l5 4V5L8 9z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5"/>',
    bright: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8"/>',
    moon: '<path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z"/>',
    openapp: '<path d="M14 4h6v6M20 4l-9 9M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
    play: '<path d="M7 4.5v15l12-7.5z" fill="currentColor"/>', pause: '<path d="M7 4.5h3.5v15H7zM13.5 4.5H17v15h-3.5z" fill="currentColor"/>'
  };
  const svgOf = id => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[id] || ''}</svg>`;
  // [id, name, shortcut key]
  const TABS = { home: ['Home', 'H'], grid: ['Grid', 'P'], tray: ['File Tray', 'F'], notes: ['Scratchpad', 'N'], clips: ['Clipboard', 'V'], timer: ['Timer', 'T'], calendar: ['Calendar', 'K'], mirror: ['Mirror', 'M'], stats: ['Stats', 'S'], wallpapers: ['Wallpapers', 'W'], trackpad: ['Trackpad', 'R'], settings: ['Settings', 'G'] };
  const TAB_ORDER = ['home', 'tray', 'clips', 'notes', 'timer', 'calendar', 'mirror', 'stats', 'wallpapers', 'trackpad', 'grid'];
  const navBtn = id => { const b = document.createElement('button'); b.dataset.tab = id; b.title = `${TABS[id][0]} (Ctrl+Alt+${TABS[id][1]})`; b.setAttribute('aria-label', TABS[id][0]); b.innerHTML = svgOf(id); return b; };
  const markNav = () => $$('.nav button[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === curTab));
  let navSig = '';
  function drawNav() {   // Home plus up to three of your own shortcuts (Settings, or hold a tile in the grid)
    const ids = (settings.nav || ['tray', 'clips']).filter(id => TABS[id] && id !== 'grid' && id !== 'home').slice(0, 3);
    if (ids.join() === navSig) return; navSig = ids.join();
    const box = $('#navL'); box.textContent = ''; ['home'].concat(ids).forEach(id => box.append(navBtn(id))); markNav();
  }
  (function buildNav() {
    drawNav();
    const r = $('#navR'); r.append(navBtn('wallpapers')); r.append(navBtn('trackpad')); r.append(navBtn('grid'));
    const u = document.createElement('button'); u.id = 'qUpd'; u.className = 'q upd'; u.hidden = true; u.title = 'Install and Relaunch'; u.setAttribute('aria-label', 'Install the update and relaunch'); u.innerHTML = svgOf('download'); r.append(u);
    r.append(navBtn('settings'));
    const sep = document.createElement('i'); sep.className = 'sep'; r.append(sep);
    [['qMic', 'Mute microphone (Ctrl+Alt+U)', 'mic'], ['qAwake', 'Keep awake (Ctrl+Alt+A)', 'awake']].forEach(([id, title, ic]) => {
      const b = document.createElement('button'); b.id = id; b.className = 'q'; b.title = title; b.setAttribute('aria-label', title); b.innerHTML = svgOf(ic); r.append(b);
    });
    $('#badgeMic').innerHTML = ICON.micoff; $('#badgeAwake').innerHTML = ICON.awake;
    $('#toggle').innerHTML = svgOf('play'); $('#wToggle').innerHTML = svgOf('play');
  })();

  /* ---------- sliders ----------
     The capsule sliders in styles.css draw their fill from --p (percent). Keep it in step with the value, whether the user drags or the app sets .value. */
  (function () {
    const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
    const paint = el => { const lo = +el.min || 0, hi = el.max === '' ? 100 : +el.max; el.style.setProperty('--p', (hi > lo ? Math.min(100, Math.max(0, (+el.value - lo) / (hi - lo) * 100)) : 0) + '%'); };
    $$('input[type=range]').forEach(el => {
      Object.defineProperty(el, 'value', { configurable: true, get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); paint(this); } });
      el.addEventListener('input', () => paint(el)); paint(el);
    });
  })();

  /* ---------- open / close ---------- */
  // When the OS window may shrink after the island closes. The closing spring (--dur-close in styles.css) takes ~505ms to fully settle, but the window only has to wait
  // until the island is back inside the collapsed window (508 x 60), which the spring reaches by ~300ms; 450ms leaves a margin. The slower Calm preset needs longer.
  const closeMs = () => document.body.classList.contains('motion-calm') ? 640 : 450;
  const setOpen = o => { island.classList.toggle('expanded', o); island.classList.toggle('collapsed', !o); };
  function expand(tab) {
    if (tab === 'settings') { api.openSettings && api.openSettings(); return; }   // Settings is its own window
    clearTimeout(leaveT); clearTimeout(shrinkT); clearTimeout(hideT); clearTimeout(peekT);
    if (tab) showTab(tab);
    if (expanded) { drawAsk(); return; }
    expanded = true; hiddenNow = false; document.body.classList.remove('hid');
    drawAsk();
    buddyWake(); fitBuddy();   // the buddy blinks as the notch opens
    api.setExpanded(true); shapeSig = ''; reportShape();   // the window grows first, then the notch grows out of its place
    island.classList.remove('hidden');
    requestAnimationFrame(() => requestAnimationFrame(() => { if (expanded) setOpen(true); }));
  }
  function collapse() {
    clearTimeout(hoverT);
    if (!expanded) return;
    expanded = false; setOpen(false); stopMirror(); closeSheet(); closeConnSheet(); closeAppsSheet(); fitBuddy(); drawAsk(); drawMeet();
    shrinkT = setTimeout(() => { if (!ring && !agentQ.length && !meetEv) api.setExpanded(false); shapeSig = ''; reportShape(); syncHidden(); }, closeMs());
  }
  // Tucked away: the notch slides up out of sight and the window shrinks to a thin strip at the top edge.
  // It comes back when something is going on, or when you rest the pointer at the top centre.
  const chgFlashing = () => chg.on && Date.now() < chgUntil;
  const hudActive = () => !!hud.kind && Date.now() < hudUntil;
  let mediaAnnounceUntil = 0, lastMediaKey = '', mediaAnnounceT = 0;
  const mediaBusy = () => !!(media.active && media.playing && (settings.musicNotch !== 'announce' || Date.now() < mediaAnnounceUntil));
  const busy = () => !!(ring || alertText || agentQ.length || meetEv || hudActive() || dls.length || tm.running || mediaBusy() || sys.micMuted || callApp || chgFlashing());
  function syncHidden() {
    if (busy()) lastBusy = Date.now();
    const want = settings.autoHide !== false && !expanded && !peeking && Date.now() - lastBusy > 1500;
    if (want === hiddenNow) return;
    hiddenNow = want; clearTimeout(hideT);
    document.body.classList.toggle('hid', want);
    if (want) { island.classList.add('hidden'); hideT = setTimeout(() => api.setHidden && api.setHidden(true), 520); }
    else { api.setHidden && api.setHidden(false); requestAnimationFrame(() => requestAnimationFrame(() => { if (!hiddenNow) island.classList.remove('hidden'); })); }
  }
  const peekIn = () => { clearTimeout(peekT); peeking = true; pill(); };
  const peekOut = () => { clearTimeout(peekT); peekT = setTimeout(() => { peeking = false; pill(); }, 650); };
  let hotT;
  $('#hot').addEventListener('mouseenter', () => { clearTimeout(hotT); hotT = setTimeout(peekIn, 140); });   // a short rest, so sweeping past the top edge doesn't pop it open
  $('#hot').addEventListener('mouseleave', () => { clearTimeout(hotT); peekOut(); });
  // Entering/leaving the island. They come from the mouse events and, because the window is click-through away from the island, from the main process too ('pointer').
  function enterIsland() {
    clearTimeout(leaveT); clearTimeout(peekT); clearTimeout(hoverT); peeking = true; pill();
    if (settings.openMode === 'hover' && !expanded && !island.classList.contains('asking') && !island.classList.contains('ringing') && !island.classList.contains('meeting')) hoverT = setTimeout(() => expand(), settings.hoverDelay * 1000);
  }
  function leaveIsland() {
    clearTimeout(hoverT); clearTimeout(leaveT); peekOut();
    if (settings.openMode === 'hover' && expanded) leaveT = setTimeout(() => {
      if (Date.now() < dragUntil || agentQ.length || document.activeElement === $('#noteBody') || !$('#connectSheet').hidden || !$('#connSheet').hidden || !$('#appsSheet').hidden) return;
      collapse();
    }, 400);
  }
  island.addEventListener('mouseenter', enterIsland);
  island.addEventListener('mouseleave', leaveIsland);
  api.onPointer && api.onPointer(on => { if (on) enterIsland(); else leaveIsland(); });
  // Tell the main process how big the island is right now, so everything around it can let clicks through.
  let shapeSig = '';
  function reportShape() {
    const e = 14, big = expanded, rb = !!ring && !big, ab = !rb && !!agentQ.length && !big, mb = !rb && !ab && !!meetEv && !big;
    // collapsed widths mirror --cw / --cw-live / --side in styles.css
    const sw = rb ? RING_W + 2 * e : ab ? ASK_W + 2 * e : mb ? MEET_W + 2 * e : big ? (parseFloat(island.style.getPropertyValue('--ew')) || 660) + 2 * e : (island.classList.contains('wide') ? 316 : 200) + 2 * e + (island.classList.contains('dual') ? 96 : 0);
    const sh = rb ? RING_H : ab ? ASK_H : mb ? MEET_H : big ? (parseFloat(island.style.getPropertyValue('--eh')) || 330) : 36;
    const sig = sw + 'x' + sh; if (sig === shapeSig) return; shapeSig = sig; api.setShape && api.setShape(sw, sh);
  }
  island.addEventListener('mousemove', e => { const r = island.getBoundingClientRect(); island.style.setProperty('--mx', (e.clientX - r.left) + 'px'); island.style.setProperty('--my', (e.clientY - r.top) + 'px'); });
  // Mouse-wheel scrubbing over the collapsed notch: scroll to adjust volume, Shift+scroll to adjust brightness
  island.addEventListener('wheel', e => {
    if (expanded || ring || agentQ.length || meetEv || !e.deltaY) return;
    e.preventDefault();
    const dir = e.deltaY < 0 ? 1 : -1;
    if (e.shiftKey) {
      const cur = typeof sys.bright === 'number' ? sys.bright : 50;
      const next = Math.min(100, Math.max(5, cur + dir * 5));
      sys.bright = next; sysBusy = Date.now() + 1200;
      api.sysCmd && api.sysCmd('bright ' + next);
      showHud('bright', next, false);
    } else {
      const cur = typeof sys.vol === 'number' ? sys.vol : 50;
      const next = Math.min(100, Math.max(0, cur + dir * 4));
      sys.vol = next; sys.muted = false; sysBusy = Date.now() + 1200;
      api.sysCmd && api.sysCmd('vol ' + next);
      showHud('vol', next, false);
    }
  }, { passive: false });
  $('#miniText').addEventListener('click', e => { if ($('#miniText').classList.contains('stats') && !expanded) { e.stopPropagation(); statsIdx++; pill(); } });
  island.addEventListener('click', () => { if (!expanded) expand('home'); });   // a click on the notch always opens Home
  window.addEventListener('blur', () => { closeAppsSheet(); closeConnSheet(); closeSheet(); if (settings.openMode === 'click' && Date.now() > dragUntil && !agentQ.length) collapse(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') { if (!$('#appsSheet').hidden) closeAppsSheet(); else if (!$('#connSheet').hidden) closeConnSheet(); else if (!$('#connectSheet').hidden) closeSheet(); else collapse(); } });

  /* ---------- sections ---------- */
  const tabEl = t => $('#tab-' + (t === 'home' && settings.layout === 'elongated' ? 'wide' : t));
  function showTab(t) {
    if (t === 'settings') { api.openSettings && api.openSettings(); return; }
    if (!$('#tab-' + t)) return;
    const from = TAB_ORDER.indexOf(curTab), to = TAB_ORDER.indexOf(t);
    $('.panel').style.setProperty('--dx', (t === curTab ? 0 : to > from ? 22 : -22) + 'px');   // new section slides in from the side you're moving towards
    curTab = t;
    const el = tabEl(t);
    $$('.tab').forEach(x => x.classList.toggle('on', x === el));
    markNav();
    if (t === 'mirror') startMirror(); else stopMirror();
    if (t === 'calendar') { drawCal(); drawEvents(); }
    if (t === 'clips') setTimeout(() => { try { if (expanded && curTab === 'clips') $('#clipSearch').focus(); } catch (e) {} }, 90);
    drawWide();
  }
  $('.nav.l').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });
  $('.nav.r').addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (b) showTab(b.dataset.tab); });
  const stepTab = dir => showTab(TAB_ORDER[(TAB_ORDER.indexOf(curTab) + dir + TAB_ORDER.length) % TAB_ORDER.length]);

  /* ---------- the notch itself ---------- */
  const alertKind = t => /^Downloaded /.test(t) ? 'tray' : /^Missed call/.test(t) ? 'phone' : /wants to use|is waiting/.test(t) ? 'shield' : /^Mic muted/.test(t) ? 'micoff' : /^Mic on/.test(t) ? 'mic' : /^Keep awake/.test(t) ? 'awake' : /^Connected /.test(t) ? 'headphones' : /^Copied /.test(t) ? 'copy' : /^(Low battery|Unplugged)/.test(t) ? 'battery' : /^Timer/.test(t) ? 'timer' : 'bell';
  // Long text scrolls (only while a song or video is playing); short text just sits.
  const marq = new Map();
  function setText(el, text, scroll) {
    marq.set(el, [text, scroll]);
    let sp = el.firstElementChild && el.firstElementChild.classList.contains('mq') ? el.firstElementChild : null;
    if (!sp) { el.textContent = ''; sp = document.createElement('span'); sp.className = 'mq'; el.append(sp); }
    if (sp.textContent !== text) sp.textContent = text;
    el.classList.remove('scrolling');                     // measure with the text at rest
    const over = el.clientWidth ? el.scrollWidth - el.clientWidth : 0, on = !!scroll && over > 4;
    el.classList.toggle('scrolling', on);
    if (on) { sp.style.setProperty('--shift', -(over + 18) + 'px'); sp.style.setProperty('--dur', Math.max(6, (over + 18) / 26).toFixed(1) + 's'); }
  }
  setInterval(() => { marq.forEach(([t, sc], el) => { if (!sc && !el.classList.contains('scrolling')) return; if (!el.classList.contains('scrolling') || !el.clientWidth) setText(el, t, sc); }); }, 1500);
  const dlText = () => { const d = dls[0]; if (!d) return ''; return `Downloading ${d.label} \u00b7 ${L.fmtBytes(d.size)}${d.speed > 0 ? ' \u00b7 ' + L.fmtRate(d.speed) : ''}${dls.length > 1 ? ' +' + (dls.length - 1) : ''}`; };
  const fmtLeft = sec => { const m = Math.round(sec / 60); return m >= 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)} min` : `${Math.max(1, m)} min`; };
  const chgText = () => chg.level >= 1 ? 'Fully charged' : isFinite(chg.time) && chg.time > 0 ? `${fmtLeft(chg.time)} to full` : 'Charging';
  // The timer as a ring that drains as time runs out (a stopwatch shows a full ring). Inner markup only, so it fits the glyph and the side pill.
  const ringInner = () => {
    const p = tm.mode === 'stop' ? 1 : Math.min(1, Math.max(0, 1 - tmValue() / (tm.target || 1))), C = 2 * Math.PI * 9.5;
    return `<circle class="rk-t" cx="12" cy="12" r="9.5" stroke-width="2.4"/><circle class="rk-p" cx="12" cy="12" r="9.5" stroke-width="2.4" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - p)).toFixed(2)}"/><path class="rk-h" d="M12 7.5V12l3 1.8" stroke-width="1.8"/>`;
  };
  const SEC_ICON = { agent: 'shield', call: 'phone', dl: 'download', music: 'note' };
  // SVG elements have no `hidden` property, so setting it does nothing there: toggle the attribute as well (the property stays for plain elements and tests)
  const show = (el, on) => { el.hidden = !on; el.toggleAttribute('hidden', !on); };
  const setHTML = (el, html) => { if (el._h !== html) { el._h = html; el.innerHTML = html; } };
  /* ---------- the buddy: always on the notch, and its eyes blink ----------
     It lives in the clear middle of the notch row. A real blink takes ~300ms (styles.css, buddy-blink). It blinks at rest every 2.4 to 6.2 seconds,
     one time in five twice in a row, and twice as the notch opens. If text would run under it (an alert, a download) it steps aside, then returns. */
  const buddy = $('#buddy');
  let blinkT = 0, blinkEndT = 0;
  const buddyLive = () => !!buddy && settings.buddy !== false && !settings.reduceMotion;
  function blink(n) {
    if (!buddyLive() || buddy.classList.contains('shy')) return;
    clearTimeout(blinkEndT);
    buddy.classList.remove('blink'); void buddy.offsetWidth; buddy.classList.add('blink');   // restart the animation
    blinkEndT = setTimeout(() => { buddy.classList.remove('blink'); if (n > 1) blinkEndT = setTimeout(() => blink(n - 1), 110); }, 310);
  }
  function scheduleBlink() {
    clearTimeout(blinkT); blinkT = 0;
    if (!buddyLive()) return;
    blinkT = setTimeout(() => { blink(Math.random() < 0.2 ? 2 : 1); scheduleBlink(); }, 2400 + Math.random() * 3800);
  }
  function buddyWake() {
    if (!buddyLive()) return;
    clearTimeout(blinkT); clearTimeout(blinkEndT); buddy.classList.remove('blink');
    blinkT = setTimeout(() => { blink(2); scheduleBlink(); }, 140);   // a beat after the notch starts to grow, so you see it happen
  }
  function textWidth(el) { try { const t = el.firstElementChild || el; return t.getBoundingClientRect().width || 0; } catch (e) { return 0; } }
  function fitBuddy() {
    if (!buddy) return;
    buddy.hidden = settings.buddy === false;
    if (buddy.hidden) return;
    let shy = false;
    const mt = $('#miniText');
    if (!mt.hidden) {
      // the notch's settled width (it springs there) and where its right-aligned text will start; the buddy is 38px wide, centred
      const nw = expanded ? 204 : island.classList.contains('wide') ? 316 : 200, trailW = $('#notch .trail').getBoundingClientRect().width || 0, tw = textWidth(mt);
      shy = tw > 0 && nw - 14 - trailW - 10 - tw < nw / 2 + 19 + 8;
    }
    buddy.classList.toggle('shy', shy);
  }
  function buddyApply() {
    fitBuddy();
    if (buddyLive()) { if (!blinkT) scheduleBlink(); }
    else { clearTimeout(blinkT); blinkT = 0; clearTimeout(blinkEndT); if (buddy) buddy.classList.remove('blink'); }
  }
  if (api.onHeyBuddy) {
    api.onHeyBuddy(evt => {
      if (!buddy) return;
      const snap = (evt && evt.snapshot) || evt;
      const ui = (evt && evt.ui) || {};
      const st = snap && snap.state ? snap.state : 'Idle';
      if (st === 'Listening' || st === 'Thinking' || (st === 'Responding' && ui.ttsSpeaking)) {
        buddy.dataset.hb = st;
        buddy.style.setProperty('--hb-lv', String(typeof ui.micLevel === 'number' ? ui.micLevel : 0.35));
      } else {
        delete buddy.dataset.hb;
      }
      const hbNotch = $('#hbNotch');
      if (hbNotch) {
        const showIsland = ui.style === 'island' && (st === 'Listening' || st === 'Thinking' || st === 'Responding');
        hbNotch.hidden = !showIsland;
        if (showIsland) {
          $('#hbNMid').textContent = st === 'Listening' ? (snap.partial || 'Listening…') : st === 'Thinking' ? (snap.searching ? 'Searching the web…' : 'Thinking…') : (snap.title || 'Buddy');
          const ansEl = $('#hbNAns'), srcEl = $('#hbNSrc');
          ansEl.hidden = st !== 'Responding';
          srcEl.hidden = st !== 'Responding';
          if (st === 'Responding') ansEl.textContent = snap.answer || '';
        }
      }
      fitBuddy();
    });
  }
  function showHud(kind, val, muted) {
    hud = { kind, val: Math.max(0, Math.min(100, Math.round(val || 0))), muted: !!muted };
    hudUntil = Date.now() + 1800;
    clearTimeout(hudT); hudT = setTimeout(() => { hud.kind = ''; pill(); }, 1850);
    pill();
  }
  function pill() {
    syncCall();
    const lines = settings.showStats && stats ? L.statsLines(stats) : [], showLine = lines.length ? lines[statsIdx % lines.length] : '';
    const ask = agentQ.length ? `${agentQ[0].name} is waiting` : '';
    const playing = !!(media.active && media.playing);
    const hudOn = hudActive() && !expanded && !ring && !ask;
    // What is going on, most important first. The first thing fills the notch; the next one gets its own small pill beside it.
    const acts = [];
    if (ask) acts.push('agent'); if (callApp) acts.push('call'); if (dls.length) acts.push('dl'); if (playing) acts.push('music'); if (tm.running) acts.push('timer');
    const main = ask ? 'agent' : hudOn ? 'hud' : alertText ? 'alert' : chgFlashing() ? 'charge' : acts[0] || (chg.on && peeking ? 'charge' : showLine ? 'stats' : '');
    const second = acts.filter(a => a !== main)[0] || '';
    const text = { agent: ask, alert: alertText, call: '', dl: dlText(), music: curLyric || '', charge: chg.on ? chgText() : '', stats: showLine }[main] || '';
    const showGreet = !main && !expanded && !ring && !ask && !meetEv && !sys.micMuted && settings.buddy !== false;
    const greet = showGreet ? L.greetingFor(new Date().getHours()) : null;
    const gt = $('#greetText');
    if (gt) { show(gt, !!greet); if (greet) gt.textContent = greet.text; }
    const mt = $('#miniText');
    show(mt, !!text); mt.classList.toggle('soft-text', main === 'charge' || (main === 'music' && !!curLyric));
    setText(mt, text, main === 'music' && !!curLyric);
    mt.classList.toggle('stats', main === 'stats');   // click it to flip between CPU/RAM, disk and network
    island.classList.toggle('playing', playing);
    island.dataset.main = main;

    // leading edge: music logo | glyph | charge pie | greeting sun/moon.
    const kind = main === 'agent' ? 'shield' : main === 'hud' ? (hud.kind === 'bright' ? 'bright' : hud.muted || hud.val === 0 ? 'voloff' : 'vol') : main === 'alert' ? alertKind(alertText) : main === 'call' ? null : main === 'dl' ? 'download' : main === 'timer' ? 'timer' : greet ? (greet.icon === 'sun' ? 'bright' : 'moon') : null;
    show($('#notchLogo'), main === 'music');
    const gl = $('#notchGlyph'); show(gl, !!kind); if (kind) setHTML(gl, kind === 'timer' ? ringInner() : ICON[kind]);
    const pie = $('#chgPie'); show(pie, main === 'charge'); pie.classList.toggle('low', chg.level <= 0.2 && !chg.on);
    pie.style.setProperty('--p', Math.round(chg.level * 100));

    // trailing edge: HUD bar | live bars | timer | charge percentage
    const hp = $('#hudPill');
    if (main === 'hud') {
      show(hp, true); hp.classList.toggle('bright', hud.kind === 'bright'); hp.classList.toggle('muted', hud.kind === 'vol' && hud.muted);
      $('#hudFill').style.width = (hud.muted ? 0 : hud.val) + '%'; $('#hudVal').textContent = hud.muted ? 'Mute' : hud.val + '%';
    } else show(hp, false);
    $('#eq').classList.toggle('on', main === 'music' || main === 'call'); $('#eq').classList.toggle('green', main === 'call');
    show($('#callTimer'), main === 'call' && !!callInfo); tickCall();
    const t = $('#miniTimer');
    if (main === 'timer') { show(t, true); t.textContent = tm.mode === 'stop' ? mmss(tmValue()) : mmss(tm.target - tmValue()); } else show(t, false);
    show($('#chgPct'), main === 'charge'); $('#chgNum').textContent = Math.round(chg.level * 100) + '%';
    show($('#badgeMic'), !!sys.micMuted && kind !== 'micoff'); show($('#badgeAwake'), !!settings.keepAwake && kind !== 'awake');
    island.classList.toggle('wide', !!main || !!sys.micMuted || !!greet);   // the notch widens while something is going on
    fitBuddy();

    // a second thing at once: a separate black pill slides out beside the notch
    const sec = $('#notchSec');
    if (second && !expanded) {
      const acts2 = {
        agent: () => { expand(); drawAsk(); }, call: () => { expand(); showTab('home'); }, music: () => { expand(); showTab('home'); },
        timer: () => { expand(); showTab('timer'); }, dl: () => { expand(); showTab('home'); }
      }, act = acts2[second];
      sec.hidden = false; const ic = $('#secIcon'); ic.dataset.k = second;
      setHTML(ic, `<svg viewBox="0 0 24 24" class="${second === 'timer' ? 'tring' : ''}" aria-hidden="true">${second === 'timer' ? ringInner() : ICON[SEC_ICON[second]]}</svg>`);
      sec.onclick = e => { e.stopPropagation(); act(); };
      sec.onmouseenter = () => { if (settings.openMode === 'hover' && !expanded) { clearTimeout(hoverT); hoverT = setTimeout(act, (settings.hoverDelay || 0.2) * 1000); } };
    } else sec.hidden = true;
    island.classList.toggle('dual', !!second && !expanded);

    reportShape();
    drawHome(); drawWide();
    syncHidden();
  }
  function alertNow(t) {
    const a = t && typeof t === 'object' ? t : { text: t };
    alertText = String(a.text || ''); alertFile = typeof a.file === 'string' ? a.file : '';
    pill(); clearTimeout(alertT); alertT = setTimeout(() => { alertText = ''; alertFile = ''; pill(); }, 4000);
  }

  /* ---------- Home: up to three sections side by side ---------- */
  // A call or music comes first; a running timer takes a place too; the rest is filled with Calendar and Timer.
  function drawHome() {
    let order = []; if (callApp) order.push('call');
    order.push('media', 'agenda', 'timer');
    if (settings.showAgentUsage) order.push('agentUsage');
    if (tm.running && order.indexOf('timer') > 2) order.splice(2, 1, 'timer');
    order = order.slice(0, 3);
    const cards = { call: $('#callCard'), media: $('.card.media'), agenda: $('.card.agenda'), timer: $('.card.timer'), agentUsage: $('#agentUsageCard') };
    const sig = order.join() + '|' + callApp + '|' + (callInfo ? callInfo.name : '') + '|' + !!sys.micMuted + '|' + !!settings.showAgentUsage;
    if (sig === homeSig) return; homeSig = sig;
    Object.entries(cards).forEach(([k, el]) => { if (!el) return; const n = order.indexOf(k); el.hidden = n < 0; el.style.order = n < 0 ? 9 : n; });
    const who = (callInfo && callInfo.name) || callApp || 'Call'; $('#callName').textContent = who;
    drawAvatar('call', callInfo && callInfo.initials);
    $('#callMuteL').textContent = sys.micMuted ? 'Unmute' : 'Mute'; setHTML($('#callMuteIc'), ICON[sys.micMuted ? 'micoff' : 'mic']); $('#callMute').classList.toggle('on', !!sys.micMuted);
    setHTML($('#callOpenIc'), ICON.openapp); setHTML($('#callEndIc'), ICON.phone);
    tickCall();
  }
  // The same picture everywhere: initials on Apple's grey gradient, or a person silhouette when there is no name
  function drawAvatar(pre, ini) {
    $('#' + pre + 'Ini').textContent = ini || ''; setHTML($('#' + pre + 'Who'), ICON.person); $('#' + pre + 'Who').style.display = ini ? 'none' : '';
  }
  // The running time of a call, in the notch's trailing edge and under the name on the Home card
  function tickCall() {
    if (!callApp) return;
    const t = L.fmtCallTime(Date.now() - (callInfo ? callInfo.start : Date.now()));
    $('#callTimer').textContent = t;
    $('#callSub').textContent = (sys.micMuted ? 'Muted' : (callInfo && callInfo.app) || callApp) + ' · ' + t;
  }
  setInterval(tickCall, 1000);
  $('#hangUp').onclick = async () => { let r = null; try { r = await api.hangUp(); } catch (e) {} alertNow(r && r.ok ? 'Call ended' : r && /call screen/i.test(r.why || '') ? 'Opened the call. End it there' : 'Could not hang up. End it in the app'); };
  $('#callMute').onclick = () => api.sysCmd('mic');
  $('#callOpen').onclick = () => { api.callAction && api.callAction('focus'); };

  /* ---------- media / wifi / battery / stats ---------- */
  let seeking = false, seekVal = 0, seekHoldUntil = 0, seekHoldVal = 0;
  const DEFAULT_ART = '../assets/icon.png';
  const APP_ART = {
    youtube: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#ff0033"/><path d="M26 21l20 11-20 11z" fill="#fff"/></svg>'),
    brave: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#1c1c1e"/><path d="M18 20l5-6h18l5 6-2 17-12 13-12-13z" fill="#fb542b"/><path d="M25 27h14l-2 9-5 5-5-5z" fill="#fff"/></svg>'),
    spotify: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#1db954"/><path d="M18 25c10-3 21-2 29 3M20 33c8-2 17-2 24 2M22 41c6-2 13-1 19 2" fill="none" stroke="#111" stroke-width="4.2" stroke-linecap="round"/></svg>'),
    chrome: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#202124"/><circle cx="32" cy="32" r="18" fill="#ea4335"/><path d="M32 14a18 18 0 0 1 15.6 9H32z" fill="#ea4335"/><path d="M47.6 23A18 18 0 0 1 32 50l7.8-13.5z" fill="#fbbc04"/><path d="M32 50A18 18 0 0 1 16.4 23l7.8 13.5z" fill="#34a853"/><circle cx="32" cy="32" r="8" fill="#fff"/><circle cx="32" cy="32" r="5.5" fill="#4285f4"/></svg>'),
    edge: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#0c59a4"/><circle cx="32" cy="32" r="17" fill="#0078d4"/><path d="M19 36c3 7 10 11 18 9 5-1 8-4 9-7-4 2-9 2-13-1-5-3-6-9-3-14-7 2-12 7-11 13z" fill="#50e6ff"/></svg>'),
    firefox: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#20123a"/><circle cx="32" cy="32" r="17" fill="#ff7139"/><circle cx="34" cy="34" r="10" fill="#9059ff"/></svg>'),
    vlc: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#1c1c1e"/><path d="M27 16h10l7 28H20z" fill="#ff8800"/><path d="M24 28h16l2 7H22z" fill="#fff"/><rect x="16" y="44" width="32" height="5" rx="2" fill="#ff8800"/></svg>')
  };
  function fallbackMediaArt(s) {
    const k = ((s.app || '') + ' ' + (s.id || '')).toLowerCase();
    for (const [name, src] of Object.entries(APP_ART)) if (k.includes(name)) return src;
    return DEFAULT_ART;
  }
  function fmtMediaTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
    return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
  }
  function mediaPosNow(live) {
    if (!media.active) return 0;
    if (seeking) return seekVal;
    let p = media.pos > 0 ? media.pos : 0;
    if (live && media.playing && posAt > 0) p += (Date.now() - posAt) / 1000;
    if (media.end > 0 && p > media.end) p = media.end;
    return Math.max(0, p);
  }
  function drawMediaProgress(live) {
    const on = media.active, p = on ? mediaPosNow(live) : 0, e = on && media.end > 0 ? media.end : 0;
    const pctNum = e > 0 ? Math.min(100, Math.max(0, p / e * 100)) : 0;
    const pct = pctNum + '%';
    if ($('#fill')) $('#fill').style.width = pct;
    if ($('#wFill')) $('#wFill').style.width = pct;
    ['#mediaBar', '#wBar'].forEach(id => { const b = $(id); if (b) b.setAttribute('aria-valuenow', String(Math.round(pctNum))); });
    const elEl = $('#mediaElapsed'), elRm = $('#mediaRemain'), wEl = $('#wElapsed'), wRm = $('#wRemain');
    const elTxt = fmtMediaTime(p * 1000), rmTxt = e > p ? '-' + fmtMediaTime((e - p) * 1000) : '-0:00';
    if (elEl && elRm) { elEl.textContent = elTxt; elRm.textContent = rmTxt; }
    if (wEl && wRm) { wEl.textContent = elTxt; wRm.textContent = rmTxt; }
  }
  function drawMedia() {
    const s = L.pickSession(mediaList.sessions, selId, mediaList.current);
    media = s ? Object.assign({ active: true }, s) : { active: false };
    const on = media.active;
    const artSrc = on ? (media.icon || fallbackMediaArt(media)) : DEFAULT_ART;
    const artAlt = on ? (media.app || 'Media') : 'Dynamic Notch';
    ['#mediaArt', '#wArt'].forEach(id => { const el = $(id); if (el) { if (el.getAttribute('src') !== artSrc) el.src = artSrc; el.alt = artAlt; } });
    setText($('#title'), on ? (media.title || 'Unknown') : 'Nothing playing', on && !!media.playing);
    $('#artist').textContent = on ? (media.artist || '') : 'Play something to see it here';
    $('#toggle').innerHTML = svgOf(media.playing ? 'pause' : 'play'); $('#wToggle').innerHTML = svgOf(media.playing ? 'pause' : 'play');
    lyricsFor();
    drawMediaProgress(false);
    // player switcher: only shown when more than one app has media
    const box = $('#apps'), list = mediaList.sessions, many = list.length > 1;
    box.hidden = !many;
    const sig = list.map(x => x.id + '|' + x.app).join(',');
    if (sig !== appsSig) {
      appsSig = sig; box.textContent = '';
      list.forEach(x => { const b = document.createElement('button'); b.dataset.id = x.id; b.textContent = x.app; b.title = x.title || x.app; box.append(b); });
    }
    Array.from(box.children).forEach(b => { const x = list.find(v => v.id === b.dataset.id); b.classList.toggle('on', !!s && b.dataset.id === s.id); b.classList.toggle('playing', !!(x && x.playing)); });
    pill();
  }
  function applyMedia() {
    const nm = L.normalizeMedia(rawMedia); nm.sessions.forEach(x => seenApps.add(x.app));
    const sessions = L.filterSessions(nm.sessions, settings.musicMode, settings.musicApps);
    if (!seeking && Date.now() < seekHoldUntil) {
      const s = L.pickSession(sessions, selId, nm.current);
      if (s && Math.abs(s.pos - seekHoldVal) > 2) s.pos = seekHoldVal;
      else if (s) seekHoldUntil = 0;
    }
    mediaList = { active: sessions.length > 0, sessions, current: nm.current }; drawMedia();
    const key = media.active && media.playing ? `${media.id || ''}|${media.title || ''}` : '';
    if (key && key !== lastMediaKey) {
      lastMediaKey = key;
      if (settings.musicNotch === 'announce') {
        mediaAnnounceUntil = Date.now() + 1400;
        syncHidden();
        clearTimeout(mediaAnnounceT);
        mediaAnnounceT = setTimeout(() => { if (!busy()) { lastBusy = 0; syncHidden(); } }, 1500);
      }
    } else if (!key) {
      lastMediaKey = '';
    }
  }
  api.onMedia(m => { rawMedia = m; posAt = Date.now(); applyMedia(); });
  setInterval(() => { if (media.active && media.playing && !seeking) drawMediaProgress(true); }, 250);
  ['#mediaBar', '#wBar'].forEach(id => {
    const bar = $(id); if (!bar) return;
    const posFromEvent = e => {
      const r = bar.getBoundingClientRect();
      if (!r.width || !(media.end > 0)) return 0;
      const ratio = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      return ratio * media.end;
    };
    bar.addEventListener('pointerdown', e => {
      if (!media.active || !(media.end > 0)) return;
      seeking = true; bar.classList.add('dragging');
      try { bar.setPointerCapture(e.pointerId); } catch {}
      seekVal = posFromEvent(e); drawMediaProgress(false);
    });
    bar.addEventListener('pointermove', e => {
      if (!seeking) return;
      seekVal = posFromEvent(e); drawMediaProgress(false);
    });
    const finishSeek = () => {
      if (!seeking) return;
      seeking = false; bar.classList.remove('dragging');
      media.pos = seekVal; posAt = Date.now();
      seekHoldVal = seekVal; seekHoldUntil = posAt + 1400;
      drawMediaProgress(false);
      api.mediaCmd('seek', mediaTarget(), Math.round(seekVal * 10) / 10);
    };
    bar.addEventListener('pointerup', finishSeek);
    bar.addEventListener('pointercancel', finishSeek);
  });

  /* ---------- lyrics (timed lines, fetched for the song that is playing) ---------- */
  function lyricsFor() {
    const key = settings.lyrics !== false && media.active && media.title ? L.lyricKey(media) : '';
    if (key === lyr.key) return;
    lyr = { key, lines: null }; drawLyric();
    if (key && api.getLyrics) api.getLyrics({ title: media.title, artist: media.artist, end: media.end }).then(lines => { if (lyr.key === key) { lyr.lines = lines; drawLyric(); } }).catch(() => {});
  }
  function drawLyric() {
    const line = lyr.lines && media.active ? L.lyricAt(lyr.lines, media.pos + (media.playing ? (Date.now() - posAt) / 1000 : 0)) : '';
    ['#lyric', '#wLyric'].forEach(id => { const el = $(id); el.hidden = !line; if (el.textContent !== line) el.textContent = line; });
    if (line !== curLyric) { curLyric = line; if (!expanded && island.dataset.main === 'music') pill(); }
  }
  setInterval(drawLyric, 300);
  $('#apps').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { selId = b.dataset.id; drawMedia(); } });
  const mediaTarget = () => (media.active ? media.id : undefined);
  $('#toggle').onclick = () => api.mediaCmd('toggle', mediaTarget());
  $('#next').onclick = () => api.mediaCmd('next', mediaTarget());
  $('#prev').onclick = () => api.mediaCmd('prev', mediaTarget());
  $('#wToggle').onclick = $('#toggle').onclick; $('#wNext').onclick = $('#next').onclick; $('#wPrev').onclick = $('#prev').onclick;
  /* ---------- an incoming call: the notch grows into a banner. Accept answers it in the app and brings the call screen forward ---------- */
  function syncCall() { callApp = settings.callsOn !== false ? (micApp || (callInfo && Date.now() < callGrace ? callInfo.app : '')) : ''; }
  api.onCall && api.onCall(c => {
    micApp = typeof c === 'string' ? c.slice(0, 40) : '';
    if (!micApp) { callGrace = 0; callInfo = null; } else if (!callInfo) callInfo = { app: micApp, name: '', initials: '', video: false, dir: '', start: Date.now() };
    homeSig = ''; pill();
  });
  // What the main process knows about the call: the real moment it began (so the timer is right even when the call is only noticed seconds later,
  // or was answered somewhere else), who it is with, and whether it came in or you placed it.
  api.onCallSince && api.onCallSince(ms => { if (callInfo && +ms > 0) { callInfo.start = +ms; tickCall(); } });
  api.onCallInfo && api.onCallInfo(i => {
    if (i && typeof i === 'object') {
      callInfo = Object.assign(callInfo || { app: i.label || micApp, start: Date.now() }, { app: i.label || (callInfo && callInfo.app) || micApp, name: i.name || '', initials: i.initials || '', video: !!i.video, dir: i.dir || '' });
    } else if (!micApp) callInfo = null;
    homeSig = ''; pill();
  });
  function setRing(r) {
    r = lead && settings.callsOn !== false && r && typeof r === 'object' && r.id ? r : null;
    if ((!r && !ring) || (r && ring && r.id === ring.id)) return;
    const prev = ring; ring = r; clearTimeout(ringEndT);
    const el = $('#ring');
    if (r) {
      clearTimeout(missedT);
      $('#ringName').textContent = r.name || 'Unknown caller';
      $('#ringSub').textContent = `${r.label || 'Call'} ${r.video ? 'Video' : 'Audio'}\u2026`;
      drawAvatar('ring', r.initials);
      $('#ringBadge').style.setProperty('--app', r.color || '#30d158'); setHTML($('#ringBadgeIc'), ICON[r.video ? 'camera' : 'phone']);
      setHTML($('#ringAccIc'), ICON[r.video ? 'camera' : 'phone']); setHTML($('#ringDecIc'), ICON.phone);
      $('#ringAccept').setAttribute('aria-label', r.video ? 'Accept video call' : 'Accept call');
      $('#ringAccept').classList.toggle('video', !!r.video);
      el.classList.remove('on'); void el.offsetWidth; el.classList.add('on'); el.setAttribute('aria-hidden', 'false');
      if (!expanded) { api.setExpanded(true, false); hiddenNow = false; document.body.classList.remove('hid'); island.classList.remove('hidden'); }   // the window grows first (without taking the keyboard), then the notch grows into the banner
      island.classList.add('ringing'); shapeSig = ''; reportShape();
    } else {
      island.classList.remove('ringing'); el.classList.remove('on'); el.setAttribute('aria-hidden', 'true'); shapeSig = '';
      if (!expanded) ringEndT = setTimeout(() => { if (!ring && !expanded) { api.setExpanded(false); shapeSig = ''; reportShape(); } syncHidden(); }, closeMs());
      // it stopped ringing and we did not answer it: a missed call (unless it was answered in the app itself, which starts the microphone)
      if (prev && !prev.handled) missedT = setTimeout(() => { if (!callApp && !ring) alertNow('Missed call from ' + (prev.name || 'Unknown caller')); }, 3000);
    }
    pill();
  }
  async function answer(accept) {
    const r = ring; if (!r) return; r.handled = true;
    if (accept) { callInfo = { app: r.label, name: r.name, initials: r.initials, video: !!r.video, start: Date.now() }; callGrace = Date.now() + 20000; setTimeout(pill, 20100); }
    setRing(null);   // the banner folds away at once; the app is told in the background
    let res = null; try { res = await api.callAction(accept ? 'accept' : 'decline'); } catch (e) {}
    if (!res || !res.ok) {
      if (accept) { callGrace = 0; callInfo = null; homeSig = ''; alertNow('Open ' + r.label + ' to answer'); api.callAction('focus'); } else alertNow('Could not decline. Use the app');
    }
  }
  $('#ringAccept').onclick = e => { e.stopPropagation(); answer(true); };
  $('#ringDecline').onclick = e => { e.stopPropagation(); answer(false); };
  $('#ring').addEventListener('click', e => e.stopPropagation());   // the banner does not open Home when you tap around its buttons
  api.onRing && api.onRing(setRing);
  api.onWifi(w => { $('#wifi').textContent = w ? `${w.ssid} · ${w.signal}%` : 'Not connected'; $('#wifiBtn') && $('#wifiBtn').classList.toggle('on', !!w); $('#wWifiBtn') && $('#wWifiBtn').classList.toggle('on', !!w); });
  api.onStats(s => {
    stats = s; $('#cpuBar').style.width = s.cpu + '%'; $('#cpuVal').textContent = s.cpu + '%';
    $('#memBar').style.width = s.mem + '%'; $('#memVal').textContent = s.mem + '%';
    if (s.disk) { const used = 100 - Math.round(s.disk.free / s.disk.total * 100); $('#diskBar').style.width = used + '%'; $('#diskVal').textContent = Math.round(s.disk.free / 1e9) + ' GB free'; }
    $('#netVal').textContent = s.net ? `\u2193 ${L.fmtRate(s.net.down)}   \u2191 ${L.fmtRate(s.net.up)}` : '--';
    pill();
  });
  // Battery: while charging the notch shows a pie chart of the level (and the time to full) for a few seconds after plugging in, and whenever you rest the pointer on it.
  const chargeFlash = () => { chgUntil = Date.now() + 6000; clearTimeout(chgT); chgT = setTimeout(pill, 6100); };
  if (navigator.getBattery) navigator.getBattery().then(b => {
    let low = false;
    const draw = () => { chg.on = !!b.charging; chg.level = b.level; chg.time = b.chargingTime; const p = Math.round(b.level * 100); $('#batt').textContent = p + '%' + (b.charging ? ' (charging)' : ''); pill(); };
    draw();
    b.onlevelchange = () => { draw(); if (b.level <= 0.2 && !b.charging && !low) { low = true; alertNow(`Low battery ${Math.round(b.level * 100)}%`); } if (b.level > 0.2) low = false; };
    b.onchargingtimechange = draw;
    b.onchargingchange = () => { if (b.charging) chargeFlash(); draw(); if (!b.charging) alertNow('Unplugged'); };
  }).catch(() => {});

  /* ---------- timer / pomodoro / stopwatch ---------- */
  // A soft two-note chime (Settings: Timer sound). Only the window on the main screen plays it.
  function chime() {
    if (settings.timerSound === false || !lead) return;
    try {
      const ac = new (window.AudioContext || window.webkitAudioContext)(), t0 = ac.currentTime;
      [[880, 0], [1318.5, .16]].forEach(([f, d]) => { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ac.destination);
        g.gain.setValueAtTime(0, t0 + d); g.gain.linearRampToValueAtTime(.18, t0 + d + .02); g.gain.exponentialRampToValueAtTime(.0001, t0 + d + .7); o.start(t0 + d); o.stop(t0 + d + .75); });
      setTimeout(() => { try { ac.close(); } catch (e) {} }, 1200);
    } catch (e) {}
  }
  const tm = { mode: 'timer', running: false, base: 0, startedAt: 0, target: 5 * 60000, phase: 'focus' };
  const tmValue = () => tm.base + (tm.running ? Date.now() - tm.startedAt : 0);
  let applying = false;
  const tmSnap = () => ({ mode: tm.mode, running: tm.running, base: tm.base, startedAt: tm.startedAt, target: tm.target, phase: tm.phase });
  const tmEmit = () => { if (!applying && api.sync) api.sync('timer', tmSnap()); };
  function tmSet(mode, target) { Object.assign(tm, { mode, running: false, base: 0, target: target != null ? target : (mode === 'pomo' ? (settings.focusMin || 25) * 60000 : tm.target), phase: 'focus', rounds: 0 }); tmDraw(); tmEmit(); }
  function tmStart() { if (!tm.running) { tm.startedAt = Date.now(); tm.running = true; } tmDraw(); tmEmit(); }
  function tmPause() { if (tm.running) { tm.base = tmValue(); tm.running = false; } tmDraw(); tmEmit(); }
  function tmDraw() {
    $$('#modes button').forEach(b => b.classList.toggle('on', b.dataset.mode === tm.mode));
    $('#presets').style.display = tm.mode === 'timer' ? '' : 'none';
    const shown = tm.mode === 'stop' ? mmss(tmValue()) : mmss(tm.target - tmValue());
    $('#bigTime').textContent = shown;
    $('#phase').textContent = tm.mode === 'pomo' ? (tm.phase === 'focus' ? 'Focus' : 'Break') : '';
    $('#tmGo').textContent = tm.running ? 'Pause' : 'Start';
    // Home's timer card: preset chips when idle, running or paused time when active
    const active = tm.running || tm.base > 0;
    const tp = $('#homeTimePreview');
    if (tp) { tp.hidden = active; if (!active) tp.textContent = pad(settings.focusMin || 25) + ':00'; }
    $('#homeChips').hidden = active; $('#homeRun').hidden = !active; $('#homeTime').textContent = shown;
    $('#homePause').textContent = tm.running ? 'Pause' : 'Resume';
    pill();
  }
  setInterval(() => {
    if (tm.running && tm.mode !== 'stop' && tmValue() >= tm.target) {
      if (tm.mode === 'pomo') {
        tm.phase = tm.phase === 'focus' ? 'break' : 'focus';
        if (tm.phase === 'break') tm.rounds = (tm.rounds || 0) + 1;   // every fourth break is a long one
        const long = tm.phase === 'break' && tm.rounds % 4 === 0;
        tm.target = (tm.phase === 'focus' ? (settings.focusMin || 25) : long ? (settings.longBreakMin || 15) : (settings.breakMin || 5)) * 60000; tm.base = 0; tm.startedAt = Date.now();
        alertNow(tm.phase === 'break' ? (long ? 'Long break' : 'Break time') : 'Back to focus'); chime();
      } else { tm.running = false; tm.base = 0; alertNow('Timer done'); chime(); if (lead) try { new Notification('Dynamic Notch', { body: 'Timer done' }); } catch (e) {} }
    }
    tmDraw();
  }, 250);
  $('#modes').addEventListener('click', e => { const b = e.target.closest('button'); if (b) tmSet(b.dataset.mode); });
  $('#presets').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { tmSet('timer', +b.dataset.m * 60000); tmStart(); } });
  $('#tmGo').onclick = () => (tm.running ? tmPause() : tmStart());
  $('#tmReset').onclick = () => tmSet(tm.mode, tm.mode === 'timer' ? tm.target : undefined);
  if ($('#homeTimePreview')) $('#homeTimePreview').onclick = () => { tmSet('pomo'); tmStart(); };
  $('#homeChips').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.m === 'focus') { tmSet('pomo'); } else tmSet('timer', +b.dataset.m * 60000);
    tmStart();
  });
  $('#homePause').onclick = () => (tm.running ? tmPause() : tmStart());
  $('#homeStop').onclick = () => tmSet(tm.mode, tm.mode === 'timer' ? tm.target : undefined);
  $('#timerOpen').onclick = () => showTab('timer');

  /* ---------- file / link tray ---------- */
  const extOf = it => it.kind === 'link' ? 'LINK' : ((/\.([A-Za-z0-9]{1,5})$/.exec(it.name) || [])[1] || 'FILE').toUpperCase();
  const commitTray = () => { api.sync && api.sync('tray', trayItems); api.saveTrayPins && api.saveTrayPins(trayItems); };
  function drawTray() {
    const box = $('#trayItems'), prev = $('#trayPrev'), more = $('#trayMore'); box.textContent = ''; prev.textContent = '';
    $('#trayHint').style.display = trayItems.length ? 'none' : '';
    const list = trayItems.slice().sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0));   // pinned files stay first, and stay after you quit
    const pv = L.trayPreview(list);   // the four newest are shown big; the rest are a list underneath
    const wire = (row, it) => {
      row.title = it.value; row.onclick = () => api.openItem(it);
      if (it.kind === 'file') { row.draggable = true; row.ondragstart = e => { e.preventDefault(); dragUntil = Date.now() + 4000; api.dragOut(it.value); }; }
    };
    const rm = it => { trayItems = trayItems.filter(t => t.value !== it.value); drawTray(); commitTray(); };
    const pinBtn = (it, cls) => { const b = document.createElement('button'); b.className = cls + (it.pinned ? ' on' : ''); b.innerHTML = svgOf('pin'); b.title = it.kind === 'file' ? (it.pinned ? 'Unpin' : 'Pin: keep it after you quit') : 'Only files can be pinned'; b.setAttribute('aria-label', it.pinned ? 'Unpin' : 'Pin'); b.hidden = it.kind !== 'file'; b.onclick = ev => { ev.stopPropagation(); trayItems = trayItems.map(t => t.value === it.value ? Object.assign({}, t, { pinned: !t.pinned }) : t); drawTray(); commitTray(); }; return b; };
    pv.shown.forEach(it => {
      const t = document.createElement('div'); t.className = 'pv ' + it.kind + (it.pinned ? ' pinned' : ''); const e = document.createElement('div'); e.className = 'ext'; e.textContent = extOf(it);
      const n = document.createElement('span'); n.textContent = it.name; const x = document.createElement('button'); x.className = 'x'; x.textContent = '\u2715'; x.setAttribute('aria-label', 'Remove'); x.onclick = ev => { ev.stopPropagation(); rm(it); };
      t.append(e, n, x, pinBtn(it, 'pn')); wire(t, it);
      t.oncontextmenu = async ev => {
        ev.preventDefault();
        if (it.kind === 'file' && /\.(png|jpe?g|webp|bmp)$/i.test(it.name) && api.trayConvert) {
          const toFmt = /\.png$/i.test(it.name) ? 'jpg' : 'png';
          const r = await api.trayConvert(it.value, toFmt);
          if (r && r.ok) {
            alertNow('Converted to ' + r.name);
            addTray({ kind: 'file', name: r.name, value: r.path });
          }
        } else {
          rm(it);
        }
      };
      prev.append(t);
    });
    more.hidden = !pv.more; more.textContent = pv.more ? `${pv.more} more` : '';
    list.slice(pv.shown.length).forEach(it => {
      const row = document.createElement('div'); row.className = 'item';
      const name = document.createElement('span'); name.textContent = (it.kind === 'link' ? 'Link: ' : '') + it.name;
      const x = document.createElement('button'); x.textContent = '\u2715'; x.setAttribute('aria-label', 'Remove'); x.onclick = e => { e.stopPropagation(); rm(it); };
      wire(row, it); row.append(name, pinBtn(it, 'pinb'), x); box.append(row);
    });
  }
  function addTray(it) {
    if (trayItems.length >= L.TRAY_MAX && !trayItems.some(t => t.value === it.value)) { alertNow(`Tray is full (${L.TRAY_MAX} items)`); return; }
    const next = L.addToTray(trayItems, it);
    if (next !== trayItems) { trayItems = next; drawTray(); commitTray(); }
  }
  const zones = $('#dropZones'), overlay = on => { zones.hidden = !on; if (!on) $$('.dz').forEach(z => z.classList.remove('over')); };
  const isFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  document.addEventListener('dragenter', e => { document.body.classList.add('drop'); expand(); overlay(isFiles(e) || !e.dataTransfer); });   // files: Tray and Quick copy side by side
  document.addEventListener('dragover', e => { e.preventDefault(); const z = e.target.closest && e.target.closest('.dz'); $$('.dz').forEach(d => d.classList.toggle('over', d === z)); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) { document.body.classList.remove('drop'); overlay(false); } });
  document.addEventListener('drop', e => {
    e.preventDefault(); document.body.classList.remove('drop');
    const zone = e.target.closest && e.target.closest('.dz'), copy = zone && zone.dataset.zone === 'copy'; overlay(false);
    const dt = e.dataTransfer; if (!dt) return;
    const files = Array.from(dt.files || []).map(f => ({ name: f.name, path: api.pathFor(f) })).filter(f => f.path);
    if (copy) { if (files.length && api.dropCopy) api.dropCopy(files.map(f => f.path)); dragUntil = Date.now() + 1500; return; }
    files.forEach(f => addTray({ kind: 'file', name: f.name, value: f.path }));
    if (!(dt.files && dt.files.length)) {
      const get = t => { try { return dt.getData(t) || ''; } catch (x) { return ''; } };
      L.extractLinks({ uriList: get('text/uri-list'), mozUrl: get('text/x-moz-url'), plain: get('text/plain'), html: get('text/html') })
        .forEach(l => addTray({ kind: 'link', name: l.title || l.url, value: l.url }));
    }
    showTab('tray'); dragUntil = Date.now() + 1500;
  });

  const tz = $('#trayZip'), tp = $('#trayPdf');
  if (tz) tz.onclick = async () => {
    if (!trayItems.length) return alertNow('Tray is empty');
    if (api.trayZip) {
      const res = await api.trayZip();
      if (res && res.ok) alertNow('Created ' + res.name);
      else alertNow(res && res.msg ? res.msg : 'Could not create zip');
    }
  };
  if (tp) tp.onclick = async () => {
    if (!trayItems.length) return alertNow('Tray is empty');
    if (api.trayMergePdf) {
      const res = await api.trayMergePdf();
      if (res && res.ok) alertNow('Created ' + res.name);
      else alertNow(res && res.msg ? res.msg : 'Could not merge to PDF');
    }
  };

  const audBtn = $('#audOutput'), wAudBtn = $('#wAudOutput');
  const openAudSettings = () => {
    if (api.openSoundSettings) api.openSoundSettings();
    else if (api.sysCmd) api.sysCmd('sound-settings');
  };
  if (audBtn) audBtn.onclick = openAudSettings;
  if (wAudBtn) wAudBtn.onclick = openAudSettings;

  /* ---------- clipboard ---------- */
  function drawClips() {
    const box = $('#clipItems'); box.textContent = '';
    const all = pins.concat(clipList.filter(t => !pins.includes(t)));
    clipShown = L.searchClips(all, clipQ);
    $('#clipHint').style.display = all.length ? 'none' : '';
    if (all.length && !clipShown.length) { const x = document.createElement('div'); x.className = 'hint'; x.textContent = 'No clips match'; box.append(x); }
    clipShown.forEach((t, i) => {
      const row = document.createElement('div'); row.className = 'item' + (i === 0 && clipQ ? ' first' : ''); row.title = 'Click to copy';
      const s2 = document.createElement('span'); s2.textContent = t.replace(/\s+/g, ' ');
      const pn = document.createElement('button'); const pinned = pins.includes(t); pn.className = 'pinb' + (pinned ? ' on' : ''); pn.innerHTML = svgOf('pin'); pn.title = pinned ? 'Unpin' : 'Pin: keep it after you quit'; pn.setAttribute('aria-label', pinned ? 'Unpin' : 'Pin');
      pn.onclick = e => { e.stopPropagation(); api.clipPin(t); };
      row.onclick = () => { api.copyClip(t); alertNow('Copied'); }; row.append(s2, pn); box.append(row);
    });
  }
  const renderClips = list => { clipList = Array.isArray(list) ? list : []; drawClips(); };
  api.onClips(renderClips);
  api.onPins && api.onPins(p => { pins = Array.isArray(p) ? p : []; drawClips(); });
  $('#clipSearch').addEventListener('input', e => { clipQ = e.target.value; drawClips(); });
  $('#clipSearch').addEventListener('keydown', e => { if (e.key === 'Enter' && clipShown.length) { e.preventDefault(); api.copyClip(clipShown[0]); alertNow('Copied'); } });

  /* ---------- downloads in progress ---------- */
  let dlSig = '';
  function drawDls() {
    const row = $('#dlRow'); row.hidden = !dls.length; document.body.classList.toggle('has-dl', dls.length > 0);
    const sig = dls.map(d => d.name).join('|');
    if (sig !== dlSig) {
      dlSig = sig; row.textContent = '';
      dls.slice(0, 2).forEach(d => {
        const el = document.createElement('div'); el.className = 'dl'; el.dataset.name = d.name;
        const nm = document.createElement('span'); nm.className = 'dn'; nm.textContent = d.label;
        const bar = document.createElement('i'); bar.className = 'dbar';
        const info = document.createElement('small'); info.className = 'di';
        const show = document.createElement('button'); show.textContent = 'Show in folder'; show.onclick = () => api.dlShow(d.path);
        const hide = document.createElement('button'); hide.textContent = 'Stop'; hide.title = "Stop showing this download in the notch"; hide.onclick = () => api.dlDismiss(d.name);
        el.append(nm, bar, info, show, hide); row.append(el);
      });
    }
    dls.slice(0, 2).forEach(d => { const info = row.querySelector(`.dl[data-name="${CSS.escape(d.name)}"] .di`); if (info) info.textContent = L.fmtBytes(d.size) + (d.speed > 0 ? ' \u00b7 ' + L.fmtRate(d.speed) : ''); });
  }
  api.onDownloads && api.onDownloads(l => { dls = Array.isArray(l) ? l : []; drawDls(); pill(); });

  /* ---------- Allow or Deny from coding agents (Claude Code, Codex, Copilot CLI, Antigravity, Cursor) ---------- */
  let askId = '', askEndT;
  function drawAsk() {
    const r = agentQ[0], sh = $('#askSheet'), bn = $('#askBanner');
    if (!r) {
      askId = ''; sh.hidden = true;
      if (bn) { bn.classList.remove('on'); bn.setAttribute('aria-hidden', 'true'); }
      const was = island.classList.contains('asking');
      island.classList.remove('asking');
      if (was) {
        shapeSig = '';
        if (!expanded && !ring) { clearTimeout(askEndT); askEndT = setTimeout(() => { if (!agentQ.length && !ring && !expanded) { api.setExpanded(false); shapeSig = ''; reportShape(); } syncHidden(); }, closeMs()); }
      }
      return;
    }
    clearTimeout(askEndT);
    if (expanded) {
      if (bn) { bn.classList.remove('on'); bn.setAttribute('aria-hidden', 'true'); }
      island.classList.remove('asking');
      sh.hidden = false;
      $('#askTitle').textContent = r.title; $('#askCwd').textContent = r.cwd ? 'in ' + r.cwd : '';
      $('#askCount').textContent = agentQ.length > 1 ? `1 of ${agentQ.length}` : '';
      if (askId !== r.id) { askId = r.id; $('#askDetail').textContent = r.detail || '(no details sent)'; $('#askDetail').scrollTop = 0; }
    } else {
      sh.hidden = true;
      if (bn) {
        const name = r.name || 'Agent', tool = r.tool || 'a tool';
        $('#askBannerTitle').textContent = `${name} \u00b7 ${tool}`;
        const oneLine = String(r.detail || r.cwd || 'Waiting for permission').replace(/\s+/g, ' ').trim();
        $('#askBannerDetail').textContent = oneLine;
        $('#askBannerDetail').title = r.detail || '';
        const q = $('#askBannerCount'); q.hidden = agentQ.length <= 1; q.textContent = agentQ.length > 1 ? String(agentQ.length) : '';
        if (!island.classList.contains('asking')) {
          bn.classList.remove('on'); void bn.offsetWidth; bn.classList.add('on');
          bn.setAttribute('aria-hidden', 'false');
          api.setExpanded(true, false); hiddenNow = false; document.body.classList.remove('hid'); island.classList.remove('hidden');
          island.classList.add('asking');
        }
        shapeSig = ''; reportShape();
      }
    }
  }
  const askBack = $('#askBack');
  if (askBack) {
    askBack.onclick = () => { $('#askSheet').hidden = true; showTab('home'); };
  }
  const decide = allow => { const r = agentQ.shift(); if (r && api.agentDecide) api.agentDecide(r.id, allow); drawAsk(); pill(); };
  $('#askAllow').onclick = () => decide(true); $('#askDeny').onclick = () => decide(false);
  const bDeny = $('#askBannerDeny'), bAllow = $('#askBannerAllow'), bInfo = $('#askBannerInfo');
  if (bDeny) bDeny.onclick = e => { e.stopPropagation(); decide(false); };
  if (bAllow) bAllow.onclick = e => { e.stopPropagation(); decide(true); };
  if (bInfo) bInfo.onclick = e => { e.stopPropagation(); expand(); };
  api.onAgent && api.onAgent(r => { if (!r || !r.id || agentQ.some(x => x.id === r.id)) return; agentQ.push(r); drawAsk(); pill(); });
  api.onAgentCancel && api.onAgentCancel(id => { agentQ = agentQ.filter(x => x.id !== id); drawAsk(); pill(); });
  api.onAgentDone && api.onAgentDone(name => alertNow(`${name || 'Agent'} finished`));

  /* ---------- notes ---------- */
  const note = $('#noteBody');
  note.addEventListener('input', () => { clearTimeout(noteT); noteT = setTimeout(() => api.saveNotes(note.innerHTML), 500); });
  note.addEventListener('paste', e => { e.preventDefault(); const t = (e.clipboardData || window.clipboardData).getData('text/plain'); if (document.execCommand) document.execCommand('insertText', false, t); });
  let fontLevel = 3;
  $('#noteTools').addEventListener('mousedown', e => e.preventDefault());
  $('#noteTools').addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b || !document.execCommand) return;
    note.focus();
    if (b.dataset.cmd) document.execCommand(b.dataset.cmd);
    if (b.dataset.color) document.execCommand('foreColor', false, b.dataset.color);
    if (b.dataset.size) { fontLevel = Math.min(7, Math.max(1, fontLevel + +b.dataset.size)); document.execCommand('fontSize', false, String(fontLevel)); }
    note.dispatchEvent(new Event('input'));
  });

  /* ---------- calendar: your own events plus any connected feeds ---------- */
  const DAY = 864e5;
  const sod = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  let calMonth = new Date(); calMonth.setDate(1); calMonth.setHours(0, 0, 0, 0);
  let selDay = sod(Date.now());
  let events = [], feed = { sources: [], events: [] }; const warned = new Set();
  const everything = () => events.concat(feed.events.map(e => Object.assign({ feed: true }, e)));
  const endOf = e => Math.max(e.end || e.at, e.at + 1);
  const onDay = (e, day) => e.at < day + DAY && endOf(e) > day;
  const p2 = n => String(n).padStart(2, '0');
  const localInput = d => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`;
  function defaultWhen(day) { const d = new Date(day), n = new Date(); if (sod(n) === day) d.setHours(n.getHours() + 1, 0, 0, 0); else d.setHours(9, 0, 0, 0); return localInput(d); }
  function drawCal() {
    const g = $('#calGrid'); g.textContent = '';
    $('#calTitle').textContent = calMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    ['S', 'M', 'T', 'W', 'T', 'F', 'S'].forEach(d => { const c = document.createElement('span'); c.className = 'dow'; c.textContent = d; g.append(c); });
    for (let i = 0; i < calMonth.getDay(); i++) g.append(document.createElement('span'));
    const y = calMonth.getFullYear(), mo = calMonth.getMonth(), days = new Date(y, mo + 1, 0).getDate(), today = sod(Date.now());
    const busyDays = new Set();
    everything().forEach(e => { for (let t = sod(e.at), n = 0; t < endOf(e) && n < 32; t += DAY, n++) busyDays.add(sod(t)); });
    for (let d = 1; d <= days; d++) {
      const t = new Date(y, mo, d).getTime(), c = document.createElement('button'); c.textContent = d; c.className = 'day';
      if (t === today) c.classList.add('today');
      if (t === selDay) c.classList.add('sel');
      if (busyDays.has(t)) c.classList.add('has');
      c.onclick = () => { selDay = t; $('#evWhen').value = defaultWhen(t); drawCal(); drawEvents(); };
      g.append(c);
    }
    const sd = new Date(selDay);
    $('#calDow').textContent = sd.toLocaleDateString(undefined, { weekday: 'long' }); $('#calDay').textContent = sd.getDate();
    if (!$('#evWhen').value) $('#evWhen').value = defaultWhen(selDay);
  }
  $('#calPrev').onclick = () => { calMonth.setMonth(calMonth.getMonth() - 1); drawCal(); };
  $('#calNext').onclick = () => { calMonth.setMonth(calMonth.getMonth() + 1); drawCal(); };

  const fmtIn = ms => { const m = Math.round(ms / 60000); return m <= 0 ? 'now' : m < 60 ? `in ${m} min` : m < 1440 ? `in ${Math.round(m / 60)} h` : new Date(Date.now() + ms).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' }); };
  const when = e => e.allDay ? (e.at <= Date.now() && endOf(e) > Date.now() ? 'today' : new Date(e.at).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' })) : (e.at <= Date.now() ? 'now' : fmtIn(e.at - Date.now()));
  const upcoming = () => everything().filter(e => (e.allDay ? endOf(e) : (e.end && e.end > e.at ? e.end : e.at + 60000)) > Date.now()).sort((a, b) => a.at - b.at);
  function drawEvents() {
    const nowD = new Date();
    if ($('#calDow')) $('#calDow').textContent = nowD.toLocaleDateString(undefined, { weekday: 'long' }).toUpperCase();
    if ($('#calDom')) $('#calDom').textContent = String(nowD.getDate());
    const up = upcoming(), n = up.find(e => !e.allDay || e.at < Date.now() + DAY) || up[0];
    $('#nextEvent').textContent = n ? `${n.title} · ${when(n)}` : 'No events coming up';
    const linked = feed.sources.length > 0;
    $('#calHint').textContent = n ? (n.kind === 'todo' ? 'Reminder' : n.cal || (n.feed ? 'Calendar' : 'Your calendar')) : (linked ? 'Everything is clear for now.' : 'See your next event here.');
    $('#calConnect').hidden = linked || !!n;       // the Connect button only shows while there is nothing to show yet
    $('#evConnect').textContent = linked ? 'Manage' : 'Connect';
    const box = $('#evList'); box.textContent = '';
    const day = everything().filter(e => onDay(e, selDay)).sort((a, b) => (b.allDay ? 1 : 0) - (a.allDay ? 1 : 0) || a.at - b.at);
    if (!day.length) { const x = document.createElement('div'); x.className = 'none'; x.textContent = 'Nothing planned'; box.append(x); }
    day.forEach(e => {
      const row = document.createElement('div'); row.className = 'item' + (e.feed ? (e.kind === 'todo' ? ' todo' : ' feed') : '');
      const t = document.createElement('span'), tm2 = document.createElement('small');
      tm2.textContent = e.allDay ? 'All day' : new Date(e.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); t.append(tm2, document.createTextNode((e.kind === 'todo' ? 'Reminder: ' : '') + e.title));
      row.append(t);
      if (!e.feed) {
        const x = document.createElement('button'); x.textContent = '\u2715'; x.setAttribute('aria-label', 'Delete event');
        x.onclick = () => { events = events.filter(v => v.id !== e.id); api.saveEvents(events); drawEvents(); if (curTab === 'calendar') drawCal(); };
        row.append(x);
      } else row.title = e.cal || 'Connected calendar';
      box.append(row);
    });
    $('#calSummary').textContent = linked ? `${feed.sources.length} connected, ${feed.events.length} coming up` : 'Not connected';
  }
  function drawMeet() {
    const bn = $('#meetBanner'); if (!bn) return;
    const on = !!meetEv && !expanded && !ring && !agentQ.length;
    if (!on) {
      const was = island.classList.contains('meeting');
      bn.classList.remove('on'); bn.setAttribute('aria-hidden', 'true'); island.classList.remove('meeting');
      if (was) {
        shapeSig = '';
        if (!expanded && !ring && !agentQ.length) { clearTimeout(meetEndT); meetEndT = setTimeout(() => { if (!meetEv && !ring && !agentQ.length && !expanded) { api.setExpanded(false); shapeSig = ''; reportShape(); } syncHidden(); }, closeMs()); }
      }
      return;
    }
    clearTimeout(meetEndT);
    $('#meetBannerTitle').textContent = meetEv.title || 'Meeting';
    $('#meetBannerSub').textContent = meetEv.at <= Date.now() ? 'In progress' : fmtIn(meetEv.at - Date.now());
    if (!island.classList.contains('meeting')) {
      bn.classList.remove('on'); void bn.offsetWidth; bn.classList.add('on');
      bn.setAttribute('aria-hidden', 'false');
      api.setExpanded(true, false); hiddenNow = false; document.body.classList.remove('hid'); island.classList.remove('hidden');
      island.classList.add('meeting');
    }
    shapeSig = ''; reportShape();
  }
  const mbJoin = $('#meetBannerJoin'), mbDis = $('#meetBannerDismiss');
  if (mbJoin) mbJoin.onclick = e => { e.stopPropagation(); if (meetEv && meetEv.meetingUrl) api.openItem({ kind: 'link', value: meetEv.meetingUrl }); if (meetEv) meetDismissed.add(meetEv.id); meetEv = null; drawMeet(); pill(); };
  if (mbDis) mbDis.onclick = e => { e.stopPropagation(); if (meetEv) meetDismissed.add(meetEv.id); meetEv = null; drawMeet(); pill(); };
  function checkEvents() {
    const now = Date.now();
    let nextMeet = null;
    upcoming().filter(e => !e.allDay).forEach(e => {
      const d = e.at - now;
      if (d <= 5 * 60000 && d > -60000 && !warned.has(e.id)) { warned.add(e.id); alertNow(`${e.title} ${fmtIn(d)}`); if (lead) try { new Notification('Dynamic Notch', { body: `${e.title} ${fmtIn(d)}` }); } catch (x) {} }
      if (!nextMeet && e.meetingUrl && !meetDismissed.has(e.id) && d <= 5 * 60000 && (e.end || e.at + 30 * 60000) > now) nextMeet = e;
    });
    if ((nextMeet && nextMeet.id) !== (meetEv && meetEv.id)) { meetEv = nextMeet; drawMeet(); } else if (meetEv) drawMeet();
    drawEvents();
  }
  let today0 = sod(Date.now());
  function rollover() {   // after midnight: today moves on, tomorrow's events and to-dos become today's
    const t = sod(Date.now()); if (t === today0) return;
    if (selDay === today0) selDay = t;
    if (calMonth.getFullYear() === new Date(today0).getFullYear() && calMonth.getMonth() === new Date(today0).getMonth()) { calMonth = new Date(t); calMonth.setDate(1); }
    today0 = t; $('#evWhen').value = ''; warned.clear(); api.calRefresh && api.calRefresh(); drawCal(); drawEvents();
  }
  setInterval(() => { rollover(); checkEvents(); }, 15000);
  $('#evAdd').onclick = () => {
    const t = $('#evTitle').value.trim(), at = Date.parse($('#evWhen').value);
    if (!t || !isFinite(at)) return;
    events.push({ id: Date.now() + '-' + Math.random().toString(36).slice(2, 6), title: t.slice(0, 80), at });
    $('#evTitle').value = ''; api.saveEvents(events); selDay = sod(at); calMonth = new Date(selDay); calMonth.setDate(1); $('#evWhen').value = ''; checkEvents(); drawCal();
  };

  /* ---------- connect Calendar and Reminders (.ics link or file) ---------- */
  const sheet = $('#connectSheet'), calMsg = (t, cls) => { const m = $('#calMsg'); m.textContent = t || ''; m.className = 'msg' + (cls ? ' ' + cls : ''); };
  function drawSources() {
    const box = $('#calSources'); box.textContent = '';
    feed.sources.forEach(s => {
      const row = document.createElement('div'); row.className = 'src';
      const n = document.createElement('span'), sm = document.createElement('small');
      n.textContent = s.name || (s.kind === 'file' ? 'Calendar file' : 'Calendar link');
      sm.textContent = s.error ? s.error : `${s.count} coming up`; if (s.error) sm.className = 'err'; n.append(' ', sm);
      const x = document.createElement('button'); x.textContent = '\u2715'; x.setAttribute('aria-label', 'Disconnect'); x.onclick = () => api.calRemove(s.id);
      row.append(n, x); box.append(row);
    });
  }
  function openSheet() { if (!expanded) expand(); sheet.hidden = false; calMsg(''); drawSources(); setTimeout(() => { try { $('#calUrl').focus(); } catch (e) {} }, 60); }
  function closeSheet() { sheet.hidden = true; }
  $('#sheetClose').onclick = closeSheet;
  sheet.addEventListener('mousedown', e => { if (e.target === sheet) closeSheet(); });
  ['#calConnect', '#evConnect', '#calManage'].forEach(id => { $(id).onclick = openSheet; });
  async function connect(kind, value) {
    calMsg('Connecting...');
    let r = ''; try { r = await (kind === 'file' ? api.calPick() : api.calAdd('url', value)); } catch (e) { r = 'Could not connect'; }
    if (r === 'cancelled') { calMsg(''); return; }
    if (r) { calMsg(r, 'err'); return; }
    $('#calUrl').value = ''; calMsg('Connected. Your events and to-dos are in.', 'ok');
    if (curTab === 'calendar') drawCal(); drawEvents();
  }
  $('#calAddBtn').onclick = () => { const v = $('#calUrl').value.trim(); if (!v) { calMsg('Paste a calendar link first', 'err'); return; } connect('url', v); };
  $('#calUrl').addEventListener('keydown', e => { if (e.key === 'Enter') $('#calAddBtn').click(); });
  $('#calFileBtn').onclick = () => connect('file');
  api.onCal && api.onCal(c => { feed = c || feed; drawSources(); checkEvents(); if (curTab === 'calendar') drawCal(); pill(); });

  /* ---------- mirror (camera only while this section is open; the button turns it off and keeps it off) ---------- */
  function startCam(video, ok) {
    if (!navigator.mediaDevices) { $('#camMsg').textContent = 'Camera not available.'; return; }
    if (stream) { video.srcObject = stream; return; }
    $('#camMsg').textContent = '';
    navigator.mediaDevices.getUserMedia({ video: true }).then(st => {
      if (!expanded || !ok()) { st.getTracks().forEach(t => t.stop()); return; }
      stream = st; video.srcObject = st; drawCam();
    }).catch(() => { $('#camMsg').textContent = 'Camera blocked. Allow camera access in Windows Settings, Privacy, Camera.'; });
  }
  function startMirror() { if (camOff) { $('#camMsg').textContent = 'Camera is off'; drawCam(); return; } startCam($('#cam'), () => curTab === 'mirror' && !camOff); drawCam(); }
  function stopMirror() { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; $('#cam').srcObject = null; $('#wCam').srcObject = null; } drawCam(); }
  function drawCam() {
    $('#camOff').textContent = camOff ? 'Turn camera on' : 'Turn camera off';
    const lbl = $('#wCamBtn span');
    if (lbl) lbl.textContent = stream ? 'Stop' : 'Mirror';
    $('#wCamBtn').classList.toggle('on', !!stream);
  }
  $('#camOff').onclick = () => { camOff = !camOff; if (camOff) { stopMirror(); $('#camMsg').textContent = 'Camera is off'; } else startMirror(); drawCam(); };
  $('#wCamBtn').onclick = () => { if (stream) stopMirror(); else startCam($('#wCam'), () => curTab === 'home' && settings.layout === 'elongated'); };

  /* ---------- elongated layout: 2-tier Apple bento (top cards + bottom controls) ---------- */
  let todoSig = '';
  const wTodoDone = new Set();
  function drawWide() {
    if (settings.layout !== 'elongated' || curTab !== 'home') return;
    setText($('#wTitle'), media.active ? (media.title || 'Unknown') : 'Nothing playing', !!media.playing);
    $('#wArtist').textContent = media.active ? (media.artist || '') : 'Play something to see it here';
    const now = new Date(); $('#wDow').textContent = now.toLocaleDateString(undefined, { weekday: 'long' }).toUpperCase(); $('#wDay').textContent = now.getDate();
    const up = upcoming(), n = up.find(e => !e.allDay || e.at < Date.now() + DAY) || up[0];
    const linked = feed.sources.length > 0;
    $('#wEvt').textContent = n ? `${n.title} \u00b7 ${when(n)}` : 'No events today';
    if ($('#wCalConnect')) $('#wCalConnect').hidden = linked || !!n;
    const txt = (note.innerText || '').replace(/\s+/g, ' ').trim();
    $('#wNoteText').textContent = txt ? txt.slice(0, 140) : 'Start writing…';
    const val = tmValue(), frac = tm.mode === 'stop' ? (val % 60000) / 60000 : Math.max(0, Math.min(1, 1 - val / Math.max(1, tm.target)));
    $('#wRing').style.strokeDashoffset = (213.6 * (1 - frac)).toFixed(1); $('#wTime').textContent = tm.mode === 'stop' ? mmss(val) : mmss(tm.target - val);
    const todos = upcoming().filter(e => e.kind === 'todo').slice(0, 3), sig = todos.map(e => e.id + (wTodoDone.has(e.id) ? ':1' : ':0')).join();
    if (sig !== todoSig) {
      todoSig = sig; const box = $('#wTodos'); box.textContent = '';
      if (!todos.length) { const x = document.createElement('div'); x.className = 'none'; x.textContent = 'Nothing to do'; box.append(x); }
      todos.forEach(e => {
        const r = document.createElement('button'); r.className = 'wtodo-item' + (wTodoDone.has(e.id) ? ' done' : '');
        const chk = document.createElement('span'); chk.className = 'wtodo-chk';
        if (wTodoDone.has(e.id)) chk.innerHTML = '<svg viewBox="0 0 12 12"><path d="M2.5 6.2l2.4 2.4 4.6-5"/></svg>';
        const nm = document.createElement('span'); nm.textContent = e.title;
        r.append(chk, nm);
        r.onclick = ev => { ev.stopPropagation(); if (wTodoDone.has(e.id)) wTodoDone.delete(e.id); else wTodoDone.add(e.id); todoSig = ''; drawWide(); };
        box.append(r);
      });
    }
  }
  $('#wGo').onclick = () => (tm.running ? tmPause() : tmStart());
  if ($('#wTimerOpen')) $('#wTimerOpen').onclick = () => showTab('timer');
  if ($('#wChips')) $('#wChips').addEventListener('click', e => {
    const b = e.target.closest('button[data-m]'); if (!b) return;
    tm.mode = 'count'; tm.target = +b.dataset.m * 60000; tm.elapsed = 0; tm.running = true; tm.t0 = Date.now(); tmStart && drawWide();
  });
  $('#wNotes').onclick = () => { showTab('notes'); setTimeout(() => { try { note.focus(); } catch {} }, 60); };
  if ($('#wNotesCard')) $('#wNotesCard').onclick = e => { if (e.target.closest('#wNotes')) return; showTab('notes'); };
  $('.wcal').onclick = e => { if (e.target.closest('#wCalConnect')) return; showTab('calendar'); };
  if ($('#wCalConnect')) $('#wCalConnect').onclick = e => { e.stopPropagation(); openSheet(); };
  if ($('#wAddTodo')) $('#wAddTodo').onclick = e => { e.stopPropagation(); showTab('calendar'); };

  /* ---------- settings ---------- */
  let updText = '', updAction = 'check', musicSig = '';
  const UPD_LABEL = { check: 'Check now', install: 'Install and Relaunch', download: 'Download', busy: 'Checking...' };
  function drawUpdate() {
    $('#updStatus').textContent = updText;
    const b = $('#updCheck'); b.textContent = UPD_LABEL[updAction] || UPD_LABEL.check; b.disabled = updAction === 'busy'; b.dataset.action = updAction;
    b.classList.toggle('solid', updAction === 'install' || updAction === 'download');
    $('#qUpd').hidden = !(updAction === 'install' || (updAction === 'download' && /^An update/.test(updText)));   // a round button beside the grid when a new version is waiting
  }
  function drawSettings(dims) {
    drawDisplays(); drawShortcutEditor(); renderShortcuts(); drawGridState(); drawUpdate(); drawNav();
    if (settings.weatherPerm === 'granted' && !weatherData) loadWeather(false); else drawWeather();
    document.body.classList.toggle('glass-look', settings.look === 'glass'); document.body.classList.toggle('elong', settings.layout === 'elongated');
    $('#setLook').value = settings.look || 'black'; $('#setLayout').value = settings.layout || 'compact'; $('#setLyrics').checked = settings.lyrics !== false; $('#setMusic').value = settings.musicMode || 'all'; drawMusicApps();
    const B = document.body.classList; B.toggle('reduce', !!settings.reduceMotion); B.toggle('motion-standard', settings.motion === 'standard'); B.toggle('motion-calm', settings.motion === 'calm'); B.toggle('xmas', !!settings.christmas);
    if ($('#setXmas')) $('#setXmas').checked = !!settings.christmas;
    syncNotchSnow();
    B.toggle('no-cal', settings.showCalendar === false); B.toggle('no-timer', settings.showTimer === false); B.toggle('no-sc', settings.showShortcuts === false);
    const fc = document.querySelector('#homeChips [data-m="focus"]'); if (fc) fc.textContent = 'Focus ' + (settings.focusMin || 25) + 'm';
    document.documentElement.style.setProperty('--tint', String(settings.tint == null ? 0.6 : settings.tint));
    if (settings.callsOn === false) { if (ring) setRing(null); if (callApp) { callApp = ''; homeSig = ''; } }
    if (settings.layout !== layoutNow) { layoutNow = settings.layout; showTab(curTab); }
    if (rawMedia) applyMedia();
    $('#setSize').value = settings.size; $('#setMode').value = settings.openMode; $('#setDelay').value = settings.hoverDelay;
    $('#delayVal').textContent = settings.hoverDelay.toFixed(1) + 's'; $('#setDelay').disabled = settings.openMode !== 'hover';
    $('#dropName').textContent = settings.dropFolder ? settings.dropFolder.split(/[\\/]/).filter(Boolean).pop() : 'Desktop'; $('#dzCopyTo').textContent = 'Copies to ' + $('#dropName').textContent;
    buddyApply();
    $('#setHide').checked = settings.autoHide !== false; if ($('#setMusicNotch')) $('#setMusicNotch').value = settings.musicNotch || 'stay'; $('#setStats').checked = settings.showStats; $('#setLogin').checked = settings.openAtLogin; $('#setAwake').checked = settings.keepAwake;
    if (dims) { island.style.setProperty('--ew', dims[0] + 'px'); island.style.setProperty('--eh', dims[1] + 'px'); }
    pill();
  }
  const push = patch => api.setSettings(Object.assign({}, settings, patch));
  // "Only these apps": tick the players you want in the music view, so videos in a browser stay out.
  function drawMusicApps() {
    const box = $('#musicApps'), only = settings.musicMode === 'only'; box.hidden = !only; if (!only) return;
    const names = [...new Set([...(settings.musicApps || []), ...seenApps])].sort(), sig = names.join('|') + '#' + (settings.musicApps || []).join('|');
    if (sig === musicSig) return; musicSig = sig; box.textContent = '';
    if (!names.length) { const x = document.createElement('div'); x.className = 'hint'; x.textContent = 'Play something and its app shows up here.'; box.append(x); return; }
    names.forEach(n => {
      const l = document.createElement('label'), c = document.createElement('input'); c.type = 'checkbox'; c.className = 'sw'; c.checked = (settings.musicApps || []).includes(n);
      c.onchange = () => push({ musicApps: c.checked ? (settings.musicApps || []).concat(n) : (settings.musicApps || []).filter(x => x !== n) });
      l.append(document.createTextNode(n), c); box.append(l);
    });
  }
  $('#setLook').onchange = e => push({ look: e.target.value });
  $('#setLayout').onchange = e => push({ layout: e.target.value });
  $('#setLyrics').onchange = e => push({ lyrics: e.target.checked });
  $('#setMusic').onchange = e => push({ musicMode: e.target.value });
  $('#qUpd').onclick = () => api.updateAct && api.updateAct();
  $('#setSize').onchange = e => push({ size: e.target.value });
  $('#setMode').onchange = e => push({ openMode: e.target.value });
  $('#setDelay').oninput = e => push({ hoverDelay: +e.target.value });
  $('#dropPick').onclick = () => api.pickDropFolder && api.pickDropFolder();
  $('#setHide').onchange = e => push({ autoHide: e.target.checked });
  $('#setStats').onchange = e => push({ showStats: e.target.checked });
  $('#setLogin').onchange = e => push({ openAtLogin: e.target.checked });
  $('#setAwake').onchange = e => push({ keepAwake: e.target.checked });
  api.onSettings(p => {
    const awake = settings.keepAwake; settings = p.settings; displays = p.displays || displays; if (typeof p.lead === 'boolean') lead = p.lead;
    if (p.update != null) { updText = p.update; updAction = p.updateAction || 'check'; }
    if (booted && !!awake !== !!settings.keepAwake) alertNow(settings.keepAwake ? 'Keep awake on' : 'Keep awake off');
    drawSettings(p.dims);
  });
  $('#updCheck').onclick = () => api.updateAct ? api.updateAct() : api.checkUpdate && api.checkUpdate();
  api.onGoto(t => expand(t));

  /* ---------- volume, brightness, microphone, keep awake ---------- */
  let sys = {}, sysBusy = 0, sysT, sysSeen = false, booted = false;
  function drawSys() {
    const v = $('#volRange'), b = $('#briRange'), wv = $('#wVolRange'), wb = $('#wBriRange');
    if (Date.now() > sysBusy) {
      if (sys.vol != null) { v.value = sys.vol; if (wv) wv.value = sys.vol; }
      if (sys.bright != null) { b.value = sys.bright; if (wb) wb.value = sys.bright; }
    }
    const vTxt = sys.vol != null ? (sys.muted ? 'Muted' : sys.vol + '%') : 'n/a';
    const bTxt = sys.bright != null ? sys.bright + '%' : 'n/a';
    $('#volVal').textContent = vTxt; $('#briVal').textContent = bTxt;
    if ($('#wVolVal')) $('#wVolVal').textContent = vTxt;
    if ($('#wBriVal')) $('#wBriVal').textContent = bTxt;
    v.disabled = sys.vol == null; b.disabled = sys.bright == null;
    if (wv) wv.disabled = sys.vol == null;
    if (wb) wb.disabled = sys.bright == null;
    [$('#micBtn'), $('#wMicBtn')].forEach(el => {
      if (!el) return;
      setHTML(el, svgOf(sys.micMuted ? 'micoff' : 'mic'));
      el.classList.toggle('warn', !!sys.micMuted);
      el.classList.toggle('on', !sys.micMuted);
      el.title = sys.micMuted ? 'Mic muted' : 'Mic on';
    });
    drawGridState(); pill();
  }
  api.onSys(s => {
    const wasMic = sys.micMuted, wasVol = sys.vol, wasMuted = sys.muted, wasBri = sys.bright;
    sys = s || {};
    if (sysSeen && wasMic != null && sys.micMuted != null && !!wasMic !== !!sys.micMuted) alertNow(sys.micMuted ? 'Mic muted' : 'Mic on');   // the notch confirms it, even mid-call
    else if (sysSeen && Date.now() > sysBusy) {
      if (typeof sys.vol === 'number' && (sys.vol !== wasVol || !!sys.muted !== !!wasMuted)) showHud('vol', sys.vol, sys.muted);
      else if (typeof sys.bright === 'number' && sys.bright !== wasBri) showHud('bright', sys.bright, false);
    }
    sysSeen = true; drawSys();
  });

  /* ---------- Wi-Fi & Bluetooth Control Center Sheet ---------- */
  const connSheet = $('#connSheet');
  let connTab = 'wifi';
  const connMsg = t => { const m = $('#connMsg'); if (m) m.textContent = t || ''; };
  function closeConnSheet() { if (connSheet) connSheet.hidden = true; connMsg(''); }
  async function loadWifi() {
    const box = $('#wifiList'); if (!box) return;
    box.textContent = 'Scanning…'; connMsg('');
    const r = api.wifiScan ? await api.wifiScan() : { ok: false };
    box.textContent = '';
    const nets = (r && r.networks) || [];
    if (!nets.length) { box.textContent = 'No Wi-Fi networks found'; return; }
    nets.forEach(n => {
      const row = document.createElement('button'); row.className = 'conn-row' + (n.connected ? ' on' : '');
      row.innerHTML = `<span class="conn-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M12 19.5h.01"/></svg></span><span class="conn-meta"><div class="conn-name"></div><div class="conn-sub"></div></span><span class="conn-act"></span>`;
      row.querySelector('.conn-name').textContent = n.ssid;
      row.querySelector('.conn-sub').textContent = `${n.signal}%${n.secured ? ' · Secured' : ' · Open'}`;
      row.querySelector('.conn-act').textContent = n.connected ? 'Disconnect' : 'Connect';
      row.onclick = async () => {
        connMsg(n.connected ? 'Disconnecting…' : `Connecting to ${n.ssid}…`);
        const res = n.connected ? await api.wifiDisconnect() : await api.wifiConnect(n.ssid);
        connMsg(res && res.needProfile ? 'Opened Windows network flyout to enter password' : (res && res.msg) || '');
        setTimeout(loadWifi, 900);
      };
      box.append(row);
    });
  }
  async function loadBt() {
    const box = $('#btList'), sw = $('#btToggleBtn'); if (!box) return;
    box.textContent = 'Loading…'; connMsg('');
    const r = api.btStatus ? await api.btStatus() : { ok: false };
    const on = !!(r && r.enabled);
    if (sw) { sw.classList.toggle('on', on); sw.setAttribute('aria-pressed', String(on)); }
    if ($('#btBtn')) $('#btBtn').classList.toggle('on', on);
    if ($('#wBtBtn')) $('#wBtBtn').classList.toggle('on', on);
    box.textContent = '';
    if (!on) { box.textContent = 'Bluetooth is off'; return; }
    const devs = (r && r.devices) || [];
    if (!devs.length) { box.textContent = 'No paired Bluetooth devices'; return; }
    devs.forEach(d => {
      const row = document.createElement('div'); row.className = 'conn-row' + (d.connected ? ' on' : '');
      row.innerHTML = `<span class="conn-ic"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6.5 7l10 10-4.5 4V3l4.5 4-10 10"/></svg></span><span class="conn-meta"><div class="conn-name"></div><div class="conn-sub"></div></span>`;
      row.querySelector('.conn-name').textContent = d.name;
      row.querySelector('.conn-sub').textContent = d.connected ? 'Connected' : 'Paired';
      box.append(row);
    });
  }
  function openConnSheet(tab) {
    if (!connSheet) return;
    connTab = tab === 'bt' ? 'bt' : 'wifi';
    $('#connTabWifi').classList.toggle('on', connTab === 'wifi');
    $('#connTabBt').classList.toggle('on', connTab === 'bt');
    $('#connWifiPane').hidden = connTab !== 'wifi';
    $('#connBtPane').hidden = connTab !== 'bt';
    connSheet.hidden = false;
    if (connTab === 'wifi') loadWifi(); else loadBt();
  }
  if ($('#wifiBtn')) $('#wifiBtn').onclick = e => { e.stopPropagation(); openConnSheet('wifi'); };
  if ($('#wWifiBtn')) $('#wWifiBtn').onclick = e => { e.stopPropagation(); openConnSheet('wifi'); };
  if ($('#btBtn')) $('#btBtn').onclick = e => { e.stopPropagation(); openConnSheet('bt'); };
  if ($('#wBtBtn')) $('#wBtBtn').onclick = e => { e.stopPropagation(); openConnSheet('bt'); };
  if ($('#connTabWifi')) $('#connTabWifi').onclick = () => openConnSheet('wifi');
  if ($('#connTabBt')) $('#connTabBt').onclick = () => openConnSheet('bt');
  if ($('#connRefresh')) $('#connRefresh').onclick = () => { if (connTab === 'wifi') loadWifi(); else loadBt(); };
  if ($('#connClose')) $('#connClose').onclick = closeConnSheet;
  if (connSheet) connSheet.addEventListener('click', e => { if (e.target === connSheet) closeConnSheet(); });
  if (sheet) sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
  if ($('#btPairBtn')) $('#btPairBtn').onclick = () => api.openBtSettings && api.openBtSettings();
  if ($('#btToggleBtn')) $('#btToggleBtn').onclick = async () => {
    const sw = $('#btToggleBtn'), want = sw.classList.contains('on') ? 'off' : 'on';
    connMsg(want === 'on' ? 'Turning Bluetooth on…' : 'Turning Bluetooth off…');
    await api.btToggle(want);
    setTimeout(loadBt, 500);
  };
  [['#volRange', 'vol'], ['#briRange', 'bright'], ['#wVolRange', 'vol'], ['#wBriRange', 'bright']].forEach(([id, cmd]) => {
    const el = $(id); if (!el) return;
    el.addEventListener('input', e => {
      sysBusy = Date.now() + 1500; clearTimeout(sysT); const val = e.target.value; sysT = setTimeout(() => api.sysCmd(cmd + ' ' + val), 80);
    });
  });
  $('#micBtn').onclick = () => api.sysCmd('mic');
  if ($('#wMicBtn')) $('#wMicBtn').onclick = () => api.sysCmd('mic');
  $('#qMic').onclick = () => api.sysCmd('mic');
  $('#qAwake').onclick = () => push({ keepAwake: !settings.keepAwake });
  $('#awakeBtn').onclick = () => push({ keepAwake: !settings.keepAwake });
  if ($('#wAwakeBtn')) $('#wAwakeBtn').onclick = () => push({ keepAwake: !settings.keepAwake });
  $('#volMute').onclick = () => api.sysCmd('mute');
  if ($('#wVolMute')) $('#wVolMute').onclick = () => api.sysCmd('mute');
  api.onAlert(alertNow);

  /* ---------- pinned shortcuts ---------- */
  function renderShortcuts() {
    const box = $('#homeShortcuts'); box.textContent = '';
    (settings.shortcuts || []).slice(0, 4).forEach((s, i) => { const b = document.createElement('button'); b.className = 'soft'; b.textContent = s.name; b.title = s.target; b.onclick = () => api.runShortcut(i); box.append(b); });
  }
  function drawShortcutEditor() {
    const box = $('#scList'); if (box.contains(document.activeElement)) return;
    box.textContent = '';
    for (let i = 0; i < 4; i++) {
      const s = (settings.shortcuts || [])[i] || { name: '', target: '' }, row = document.createElement('div');
      const n = document.createElement('input'), t = document.createElement('input');
      n.className = 'sn'; t.className = 'st'; n.placeholder = 'Name'; t.placeholder = 'C:\\path\\app.exe or https://...'; n.maxLength = 20; n.value = s.name; t.value = s.target;
      [n, t].forEach(el => el.addEventListener('change', () => push({ shortcuts: Array.from(box.children).map(r => ({ name: r.children[0].value.trim(), target: r.children[1].value.trim() })).filter(x => x.name && x.target) })));
      row.append(n, t); box.append(row);
    }
  }

  /* ---------- screens ---------- */
  function drawDisplays() {
    const sel = $('#setDisplay'); sel.textContent = '';
    (displays.length ? displays : [{ id: 'primary', label: 'Main display' }]).forEach(d => { const o = document.createElement('option'); o.value = String(d.id); o.textContent = d.label; sel.append(o); });
    sel.value = String(settings.display || 'primary');
  }
  $('#setDisplay').onchange = e => push({ display: e.target.value === 'primary' || e.target.value === 'all' ? e.target.value : +e.target.value });

  /* ---------- grid: every feature as a tile ---------- */
  const TILES = [['home', 'Home', 'Ctrl+Alt+H'], ['tray', 'File Tray', 'Ctrl+Alt+F'], ['notes', 'Scratchpad', 'Ctrl+Alt+N'], ['clips', 'Clipboard', 'Ctrl+Alt+V'], ['timer', 'Timer', 'Ctrl+Alt+T'],
    ['calendar', 'Calendar', 'Ctrl+Alt+K'], ['mirror', 'Mirror', 'Ctrl+Alt+M'], ['stats', 'Stats', 'Ctrl+Alt+S'], ['wallpapers', 'Wallpapers', 'Live & presets'], ['trackpad', 'Trackpad', 'Phone mouse'], ['settings', 'Settings', 'Ctrl+Alt+G'], ['mic', 'Mic mute', 'Ctrl+Alt+U'], ['awake', 'Keep awake', 'Ctrl+Alt+A'], ['connect', 'Connect', 'Calendar feed']];
  const PAGE = 10;   // five tiles to a row, two rows to a page; scroll sideways for more
  (function buildGrid() {
    const box = $('#gridTiles'), dots = $('#gridDots');
    for (let p = 0; p < TILES.length; p += PAGE) {
      const page = document.createElement('div'); page.className = 'gpage';
      TILES.slice(p, p + PAGE).forEach(([id, name, key]) => {
        const b = document.createElement('button'); b.className = 'tile'; b.dataset.tile = id; b.title = `${name} (${key})`;
        b.innerHTML = svgOf(id);
        const n = document.createElement('span'); n.textContent = name; const k = document.createElement('small'); k.textContent = key; b.append(n, k);
        let lpT = 0, lp = false;
        if (L.NAV_IDS.includes(id)) { b.addEventListener('pointerdown', () => { lp = false; clearTimeout(lpT); lpT = setTimeout(() => { lp = true; toggleNav(id); }, 650); }); ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, () => clearTimeout(lpT))); b.title += '. Hold to pin it beside Home'; }
        b.onclick = () => { if (lp) { lp = false; return; } if (id === 'mic') api.sysCmd('mic'); else if (id === 'awake') push({ keepAwake: !settings.keepAwake }); else if (id === 'connect') openSheet(); else if (id === 'stats') { push({ showStats: !settings.showStats }); alertNow(settings.showStats ? 'Stats off' : 'Stats on'); } else showTab(id); };
        page.append(b);
      });
      box.append(page);
    }
    const n = box.children.length;
    if (n > 1) for (let i = 0; i < n; i++) { const d = document.createElement('i'); d.onclick = () => box.scrollTo({ left: i * box.clientWidth }); dots.append(d); }
    const mark = () => { const i = Math.round(box.scrollLeft / Math.max(1, box.clientWidth)); Array.from(dots.children).forEach((d, j) => d.classList.toggle('on', i === j)); };
    box.addEventListener('scroll', mark); mark();
  })();
  function toggleNav(id) {
    let nav = (settings.nav || []).filter(x => x !== 'grid');
    if (nav.includes(id)) nav = nav.filter(x => x !== id); else { nav.push(id); if (nav.length > 3) nav.shift(); }
    push({ nav }); alertNow(nav.includes(id) ? `${TABS[id][0]} is beside Home` : `${TABS[id][0]} removed from beside Home`);
  }
  function drawGridState() {
    const m = $('[data-tile="mic"]'), a = $('[data-tile="awake"]');
    if (m) { m.classList.toggle('on', !!sys.micMuted); m.firstElementChild.innerHTML = ICON[sys.micMuted ? 'micoff' : 'mic']; }
    if (a) a.classList.toggle('on', !!settings.keepAwake);
    const st = $('[data-tile="stats"]'); if (st) st.classList.toggle('on', !!settings.showStats);
    const qm = $('#qMic'), qa = $('#qAwake');
    qm.classList.toggle('warn', !!sys.micMuted); qm.innerHTML = svgOf(sys.micMuted ? 'micoff' : 'mic'); qa.classList.toggle('glow', !!settings.keepAwake);
    $('#awakeBtn').classList.toggle('glow', !!settings.keepAwake);
    $('#awakeBtn').title = settings.keepAwake ? 'Awake on' : 'Keep awake';
    if ($('#wAwakeBtn')) { $('#wAwakeBtn').classList.toggle('glow', !!settings.keepAwake); $('#wAwakeBtn').title = settings.keepAwake ? 'Awake on' : 'Keep awake'; }
  }

  /* ---------- gestures ---------- */
  // Trackpad: two-finger swipe sideways switches sections, a pull down on the notch opens it.
  island.addEventListener('wheel', e => {
    if (Date.now() < swipeAt) return;
    if (curTab === 'wallpapers') return;   // trackpad scrolling inside Wallpapers never switches to another tab
    const gb = e.target.closest && e.target.closest('#gridTiles');
    if (gb && Math.abs(e.deltaX) > Math.abs(e.deltaY) && ((e.deltaX > 0 && gb.scrollLeft + gb.clientWidth < gb.scrollWidth - 2) || (e.deltaX < 0 && gb.scrollLeft > 2))) return;   // paging inside the grid comes first
    if (!expanded) { if (e.deltaY > 24 && Math.abs(e.deltaY) > Math.abs(e.deltaX)) { swipeAt = Date.now() + 600; expand('home'); } return; }
    if (Math.abs(e.deltaX) < 30 || Math.abs(e.deltaX) < Math.abs(e.deltaY)) return;
    swipeAt = Date.now() + 450; stepTab(e.deltaX > 0 ? 1 : -1);
  });
  // Touch screens and pens: swipe sideways to change section, swipe up on the notch bar to close, swipe down on the notch to open.
  let g = null;
  island.addEventListener('pointerdown', e => { g = e.pointerType === 'mouse' || e.target.closest('input,select,textarea,[contenteditable],.sheet') ? null : { x: e.clientX, y: e.clientY }; });
  island.addEventListener('pointercancel', () => { g = null; });
  island.addEventListener('pointerup', e => {
    if (!g) return; const dx = e.clientX - g.x, dy = e.clientY - g.y; g = null;
    if (!expanded) { if (dy > 28 && dy > Math.abs(dx)) expand('home'); return; }
    if (e.target.closest && e.target.closest('#wpCarousel')) return;
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) stepTab(dx < 0 ? 1 : -1);
    else if (dy < -60 && Math.abs(dy) > Math.abs(dx) * 1.5 && e.target.closest('.bar')) collapse();
  });

  /* ---------- the same island on every screen stays in step ---------- */
  api.onSync && api.onSync(m => {
    if (!m) return;
    if (m.kind === 'timer') { applying = true; Object.assign(tm, m.data); tmDraw(); applying = false; }
    else if (m.kind === 'tray') { trayItems = m.data; drawTray(); }
    else if (m.kind === 'events') { events = m.data; checkEvents(); if (curTab === 'calendar') drawCal(); }
    else if (m.kind === 'notes' && document.activeElement !== note) note.innerHTML = m.data;
  });

  /* ---------- Apple Dock Launcher & All Apps Launchpad ---------- */
  let winApps = [], launchPage = 0, appsLoaded = false;
  const PER_SET = 6;
  const appIconEl = a => {
    if (a.icon) { const img = document.createElement('img'); img.src = a.icon; img.alt = a.name; return img; }
    const fb = document.createElement('span'); fb.className = 'ldock-fb'; fb.textContent = (a.name || '?')[0].toUpperCase(); return fb;
  };
  function drawLauncher() {
    const dock = $('#launcherDock'), wDock = $('#wLauncherDock'), dots = $('#launcherDots'), lbl = $('#launchSet');
    if (!dock || !dots) return;
    const total = Math.max(1, Math.ceil(winApps.length / PER_SET));
    launchPage = ((launchPage % total) + total) % total;
    if (lbl) lbl.textContent = `Set ${launchPage + 1} of ${total}`;
    const slice = winApps.slice(launchPage * PER_SET, (launchPage + 1) * PER_SET);
    [dock, wDock].forEach(target => {
      if (!target) return;
      target.textContent = '';
      if (!slice.length) {
        const m = document.createElement('span'); m.className = 'lset'; m.textContent = appsLoaded ? 'No apps found' : 'Loading apps…'; target.append(m);
      } else {
        slice.forEach(a => {
          const b = document.createElement('button'); b.className = 'ldock-ic'; b.title = a.name; b.setAttribute('aria-label', a.name);
          b.append(appIconEl(a));
          b.onclick = e => { e.stopPropagation(); api.launchApp && api.launchApp(a.target); collapse(); };
          target.append(b);
        });
      }
    });
    dots.textContent = '';
    for (let i = 0; i < total; i++) {
      const d = document.createElement('i'); if (i === launchPage) d.className = 'on';
      d.onclick = e => { e.stopPropagation(); launchPage = i; drawLauncher(); };
      dots.append(d);
    }
  }
  function drawAppsGrid() {
    const grid = $('#appsGrid'), search = $('#appsSearch'), clearBtn = $('#appsSearchClear'), countEl = $('#appsCount');
    const rawQ = search ? search.value : '', q = rawQ.trim().toLowerCase();
    if (clearBtn) clearBtn.hidden = rawQ.length === 0;
    if (!grid) return;
    grid.textContent = '';
    const list = q ? winApps.filter(a => a.name.toLowerCase().includes(q)) : winApps;
    if (countEl) {
      countEl.textContent = String(list.length);
      countEl.hidden = !appsLoaded && !list.length;
    }
    if (!list.length) {
      const x = document.createElement('div');
      x.className = 'apps-empty';
      x.textContent = appsLoaded ? 'No matching apps' : 'Loading apps…';
      grid.append(x);
      return;
    }
    list.forEach(a => {
      const b = document.createElement('button'); b.className = 'app-tile'; b.title = a.name;
      const ic = document.createElement('span'); ic.className = 'app-ic'; ic.append(appIconEl(a));
      const nm = document.createElement('span'); nm.textContent = a.name;
      b.append(ic, nm);
      b.onclick = e => { e.stopPropagation(); api.launchApp && api.launchApp(a.target); closeAppsSheet(); collapse(); };
      grid.append(b);
    });
  }
  function closeAppsSheet() { const s = $('#appsSheet'); if (s) s.hidden = true; }
  async function loadApps() {
    if (appsLoaded || !api.appsList) return;
    try { winApps = (await api.appsList()) || []; } catch { winApps = []; }
    appsLoaded = true; drawLauncher(); if ($('#appsSheet') && !$('#appsSheet').hidden) drawAppsGrid();
  }
  if ($('#launchPrev')) $('#launchPrev').onclick = e => { e.stopPropagation(); launchPage--; drawLauncher(); };
  if ($('#launchNext')) $('#launchNext').onclick = e => { e.stopPropagation(); launchPage++; drawLauncher(); };
  if ($('#launcherDock')) $('#launcherDock').addEventListener('wheel', e => {
    if (!winApps.length) return;
    e.preventDefault(); e.stopPropagation();
    launchPage += (e.deltaY || e.deltaX) > 0 ? 1 : -1;
    drawLauncher();
  }, { passive: false });
  const openAllApps = e => {
    e.stopPropagation();
    if ($('#appsSheet')) { $('#appsSheet').hidden = false; if ($('#appsSearch')) { $('#appsSearch').value = ''; setTimeout(() => { try { $('#appsSearch').focus(); } catch {} }, 40); } }
    loadApps(); drawAppsGrid();
  };
  if ($('#launchAllBtn')) $('#launchAllBtn').onclick = openAllApps;
  if ($('#wLaunchAllBtn')) $('#wLaunchAllBtn').onclick = openAllApps;
  if ($('#appsClose')) $('#appsClose').onclick = closeAppsSheet;
  if ($('#appsSheet')) $('#appsSheet').addEventListener('click', e => { if (e.target === $('#appsSheet')) closeAppsSheet(); });
  if ($('#appsSearch')) {
    $('#appsSearch').addEventListener('input', drawAppsGrid);
    $('#appsSearch').addEventListener('keydown', e => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if ($('#appsSearch').value) { $('#appsSearch').value = ''; drawAppsGrid(); }
        else closeAppsSheet();
      }
    });
  }
  if ($('#appsSearchClear')) $('#appsSearchClear').onclick = e => {
    e.stopPropagation();
    if ($('#appsSearch')) { $('#appsSearch').value = ''; $('#appsSearch').focus(); }
    drawAppsGrid();
  };
  drawLauncher();

  /* ---------- Apple Weather Card (location permission + Open-Meteo) ---------- */
  const W_ICONS = {
    sun: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.8" fill="#ffd60a"/><path d="M12 2.2v2.5M12 19.3v2.5M2.2 12h2.5M19.3 12h2.5M5.1 5.1l1.8 1.8M17.1 17.1l1.8 1.8M18.9 5.1l-1.8 1.8M6.9 17.1l-1.8 1.8" stroke="#ffd60a" stroke-width="2" stroke-linecap="round"/></svg>',
    moon: '<svg viewBox="0 0 24 24"><path d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10z" fill="#ffd60a"/></svg>',
    partly: '<svg viewBox="0 0 24 24"><circle cx="9.5" cy="9.5" r="3.6" fill="#ffd60a"/><path d="M9.5 3.5v1.6M3.5 9.5h1.6M5.4 5.4l1.1 1.1M13.6 5.4l-1.1 1.1" stroke="#ffd60a" stroke-width="1.6" stroke-linecap="round"/><path d="M8.5 19h8.2a3.3 3.3 0 0 0 .4-6.6 4.5 4.5 0 0 0-8.6-1.1A3.6 3.6 0 0 0 8.5 19z" fill="#e5e5ea"/></svg>',
    cloud: '<svg viewBox="0 0 24 24"><path d="M6.5 19h10.7a3.8 3.8 0 0 0 .4-7.6 5.2 5.2 0 0 0-9.9-1.3A4.2 4.2 0 0 0 6.5 19z" fill="#d1d1d6"/></svg>',
    fog: '<svg viewBox="0 0 24 24"><path d="M4 9h16M3 13h18M5 17h14" stroke="#aeaeb2" stroke-width="2" stroke-linecap="round"/></svg>',
    rain: '<svg viewBox="0 0 24 24"><path d="M6.5 15.5h10.7a3.6 3.6 0 0 0 .4-7.2 4.9 4.9 0 0 0-9.3-1.2A4 4 0 0 0 6.5 15.5z" fill="#d1d1d6"/><path d="M8.5 18l-1 3M12.5 18l-1 3M16.5 18l-1 3" stroke="#64d2ff" stroke-width="1.8" stroke-linecap="round"/></svg>',
    snow: '<svg viewBox="0 0 24 24"><path d="M6.5 15.5h10.7a3.6 3.6 0 0 0 .4-7.2 4.9 4.9 0 0 0-9.3-1.2A4 4 0 0 0 6.5 15.5z" fill="#d1d1d6"/><circle cx="8.5" cy="19.5" r="1.1" fill="#fff"/><circle cx="12.5" cy="20" r="1.1" fill="#fff"/><circle cx="16.5" cy="19.5" r="1.1" fill="#fff"/></svg>',
    storm: '<svg viewBox="0 0 24 24"><path d="M6.5 15h10.7a3.6 3.6 0 0 0 .4-7.2 4.9 4.9 0 0 0-9.3-1.2A4 4 0 0 0 6.5 15z" fill="#98989d"/><path d="M13 15l-2.5 4h2.5l-1.5 3.5 4-4.5h-2.5z" fill="#ffd60a"/></svg>'
  };
  let weatherData = null, weatherBusy = false;
  function drawWeather() {
    [
      [$('#weatherBox'), $('#weatherAsk'), $('#weatherOff'), $('#weatherLive'), $('#weatherTemp'), $('#weatherCity'), $('#weatherCond'), $('#weatherIcon'), $('#weatherWind'), $('#weatherPrecip'), $('#weatherHum')],
      [$('#wWeatherBox'), $('#wWeatherAsk'), $('#wWeatherOff'), $('#wWeatherLive'), $('#wWeatherTemp'), $('#wWeatherCity'), $('#wWeatherCond'), $('#wWeatherIcon'), $('#wWeatherRange'), null, null]
    ].forEach(([box, ask, off, live, tempEl, cityEl, condEl, iconEl, windEl, precipEl, humEl]) => {
      if (!ask || !live) return;
      if (settings.weatherPerm === 'denied') {
        if (box) box.classList.remove('live', 'night');
        ask.hidden = true; live.hidden = true; if (off) off.hidden = false;
        return;
      }
      if (settings.weatherPerm !== 'granted') {
        if (box) box.classList.remove('live', 'night');
        ask.hidden = false; live.hidden = true; if (off) off.hidden = true;
        return;
      }
      ask.hidden = true; if (off) off.hidden = true; live.hidden = false;
      if (!weatherData) {
        if (box) box.classList.remove('live', 'night');
        tempEl.textContent = '--°'; cityEl.textContent = 'Locating…'; condEl.textContent = '';
        setHTML(iconEl, W_ICONS.sun);
        return;
      }
      if (weatherData.error || typeof weatherData.temp !== 'number') {
        if (box) box.classList.remove('live', 'night');
        tempEl.textContent = '--°'; cityEl.textContent = 'Weather'; condEl.textContent = weatherData.error || 'Unavailable';
        setHTML(iconEl, W_ICONS.cloud);
        return;
      }
      if (box) { box.classList.add('live'); box.classList.toggle('night', weatherData.isDay === false); }
      setHTML(iconEl, W_ICONS[weatherData.icon] || W_ICONS.sun);
      tempEl.textContent = `${weatherData.temp}°`;
      cityEl.textContent = weatherData.city || 'Local';
      condEl.textContent = weatherData.cond || '';
      if (windEl) windEl.textContent = typeof weatherData.high === 'number' && typeof weatherData.low === 'number' ? `H ${weatherData.high}° L ${weatherData.low}°` : `${weatherData.wind} km/h`;
      if (precipEl) precipEl.textContent = typeof weatherData.precip === 'number' ? `${weatherData.precip}%` : '';
      if (humEl) humEl.textContent = typeof weatherData.humidity === 'number' ? `${weatherData.humidity}%` : '';
    });
  }
  async function loadWeather(force) {
    if (settings.weatherPerm !== 'granted' || !api.getWeather) { drawWeather(); return; }
    if (weatherBusy && !force) return;
    weatherBusy = true;
    drawWeather();
    try { weatherData = await api.getWeather(force || false); } catch { weatherData = weatherData && typeof weatherData.temp === 'number' ? weatherData : { perm: 'granted', error: 'Offline' }; }
    finally { weatherBusy = false; }
    drawWeather();
  }
  ['#weatherAllow', '#wWeatherAllow'].forEach(id => { if ($(id)) $(id).onclick = e => { e.stopPropagation(); settings.weatherPerm = 'granted'; push({ weatherPerm: 'granted' }); loadWeather('grant'); }; });
  ['#weatherDeny', '#wWeatherDeny'].forEach(id => { if ($(id)) $(id).onclick = e => { e.stopPropagation(); settings.weatherPerm = 'denied'; push({ weatherPerm: 'denied' }); weatherData = null; drawWeather(); }; });
  ['#weatherOff', '#wWeatherOff'].forEach(id => { if ($(id)) $(id).onclick = e => { e.stopPropagation(); api.openSettings && api.openSettings('home'); }; });
  ['#weatherLive', '#wWeatherLive'].forEach(id => { if ($(id)) $(id).onclick = e => { e.stopPropagation(); loadWeather(true); }; });
  setInterval(() => { if (settings.weatherPerm === 'granted') loadWeather(false); }, 15 * 60e3);
  drawWeather();

  /* ---------- wallpapers ---------- */
  let wpState = { items: [], activeId: null, activeTitle: 'Your Windows wallpaper', shuffling: false, canStop: false };
  function updateWpClock() {
    const el = $('#wpClock');
    if (!el) return;
    const d = new Date();
    el.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }
  function updateWpDots() {
    const car = $('#wpCarousel'), dots = $('#wpDots');
    if (!car || !dots) return;
    const cards = car.children.length;
    const perView = Math.max(1, Math.floor((car.clientWidth || 440) / 128));
    const pages = Math.max(1, Math.ceil(cards / perView));
    const curPage = Math.min(pages - 1, Math.round(car.scrollLeft / Math.max(1, car.clientWidth - 40)));
    if (dots.children.length !== pages) {
      dots.textContent = '';
      for (let i = 0; i < pages; i++) {
        const d = document.createElement('i');
        d.onclick = () => car.scrollTo({ left: i * (car.clientWidth - 40), behavior: 'smooth' });
        dots.append(d);
      }
    }
    Array.from(dots.children).forEach((d, i) => d.classList.toggle('on', i === curPage));
  }
  function renderWallpapers(st) {
    if (!st || typeof st !== 'object') return;
    wpState = st;
    const car = $('#wpCarousel'), addCard = $('#wpAddCard');
    if (!car || !addCard) return;
    while (car.children.length > 1) car.removeChild(car.lastElementChild);
    (st.items || []).forEach(item => {
      const card = document.createElement('div');
      card.className = 'wp-item' + (item.id === st.activeId ? ' on' : '');
      card.dataset.wpId = item.id;
      card.title = `${item.title} (${item.label || 'Built in'})`;

      const t = document.createElement('span');
      t.className = 'wp-item-title';
      t.textContent = item.title;

      const thumb = document.createElement('div');
      thumb.className = 'wp-thumb' + (item.kind === 'live' ? ` wp-live-${item.scene}` : '');
      if (item.kind === 'image' && item.url) {
        const img = document.createElement('img');
        img.src = item.url;
        img.alt = item.title;
        img.loading = 'lazy';
        thumb.append(img);
      } else if (item.kind === 'video' && item.url) {
        const vid = document.createElement('video');
        vid.src = item.url;
        vid.muted = true;
        vid.loop = true;
        vid.playsInline = true;
        thumb.append(vid);
      }

      const sub = document.createElement('span');
      sub.className = 'wp-item-sub';
      sub.textContent = item.label || 'Built in';

      card.append(t, thumb, sub);
      card.onclick = () => api.wpApply && api.wpApply(item.id).then(renderWallpapers);
      car.append(card);
    });

    const curName = $('#wpCurName'), dot = $('#wpActiveDot');
    const stopBtn = $('#wpStopBtn'), shufBtn = $('#wpShuffleBtn');
    if (curName) curName.textContent = st.activeTitle || 'Your Windows wallpaper';
    if (dot) dot.classList.toggle('on', Boolean(st.activeId));
    if (stopBtn) stopBtn.disabled = !st.canStop;
    if (shufBtn) {
      shufBtn.classList.toggle('on', Boolean(st.shuffling));
      shufBtn.textContent = st.shuffling ? 'Shuffling' : 'Shuffle';
    }
    requestAnimationFrame(updateWpDots);
  }
  async function loadWallpapers() {
    if (!api.wpList) return;
    try { renderWallpapers(await api.wpList()); } catch {}
  }
  if ($('#wpCarousel')) {
    const wpTab = $('#tab-wallpapers');
    if (wpTab) {
      wpTab.addEventListener('dragover', e => { e.preventDefault(); wpTab.classList.add('dragover'); });
      wpTab.addEventListener('dragleave', e => { if (!wpTab.contains(e.relatedTarget)) wpTab.classList.remove('dragover'); });
      wpTab.addEventListener('drop', e => {
        e.preventDefault(); wpTab.classList.remove('dragover');
        const paths = Array.from(e.dataTransfer && e.dataTransfer.files || []).map(f => api.pathFor(f)).filter(Boolean);
        if (paths.length && api.wpAddPaths) api.wpAddPaths(paths).then(renderWallpapers);
      });
    }
    $('#wpCarousel').addEventListener('scroll', updateWpDots);
    const addCard = $('#wpAddCard');
    if (addCard) {
      addCard.onclick = () => api.wpAdd && api.wpAdd().then(renderWallpapers);
      addCard.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addCard.click(); } };
    }
    if ($('#wpNextBtn')) $('#wpNextBtn').onclick = () => api.wpNext && api.wpNext().then(renderWallpapers);
    if ($('#wpShuffleBtn')) $('#wpShuffleBtn').onclick = () => api.wpShuffle && api.wpShuffle().then(renderWallpapers);
    if ($('#wpStopBtn')) $('#wpStopBtn').onclick = () => api.wpStop && api.wpStop().then(renderWallpapers);
    if ($('#wpLibBtn')) $('#wpLibBtn').onclick = () => api.wpOpenLibrary && api.wpOpenLibrary();
    if (api.onWallpaper) api.onWallpaper(renderWallpapers);
    updateWpClock();
    setInterval(updateWpClock, 15000);
  }

  /* ---------- phone trackpad ---------- */
  let tpState = { running: false, mode: 'wifi', url: '', qrSvg: '', connected: false, statusText: 'Stopped' };
  function renderTrackpad(st) {
    if (!st || typeof st !== 'object') return;
    tpState = st;
    const qr = $('#tpQr'), dot = $('#tpDot'), stat = $('#tpStatTxt'), url = $('#tpUrl');
    const tog = $('#tpToggleBtn'), copy = $('#tpCopyBtn'), clk = $('#tpClock');
    const wifiB = $('#tpWifiBtn'), anyB = $('#tpAnyBtn');
    if (clk) {
      const d = new Date();
      clk.textContent = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
    if (qr) {
      if (st.running && st.qrSvg) { qr.classList.remove('off'); qr.innerHTML = st.qrSvg; }
      else { qr.classList.add('off'); qr.textContent = 'Stopped'; }
    }
    if (dot) dot.classList.toggle('on', Boolean(st.connected));
    if (stat) stat.textContent = st.error || st.statusText || 'Stopped';
    if (url) url.textContent = st.running ? (st.url || '') : '';
    if (tog) tog.textContent = st.running ? 'Stop' : 'Start';
    if (copy) copy.disabled = !st.running || !st.url;
    if (wifiB) wifiB.classList.toggle('on', st.mode !== 'any');
    if (anyB) anyB.classList.toggle('on', st.mode === 'any');
  }
  if ($('#tab-trackpad')) {
    if ($('#tpToggleBtn')) $('#tpToggleBtn').onclick = () => (tpState.running ? api.tpStop() : api.tpStart(tpState.mode)).then(renderTrackpad);
    if ($('#tpWifiBtn')) $('#tpWifiBtn').onclick = () => api.tpStart && api.tpStart('wifi').then(renderTrackpad);
    if ($('#tpAnyBtn')) $('#tpAnyBtn').onclick = () => api.tpStart && api.tpStart('any').then(renderTrackpad);
    if ($('#tpCopyBtn')) $('#tpCopyBtn').onclick = () => {
      if (tpState.url) { api.copyClip && api.copyClip(tpState.url); alertNow('Trackpad link copied'); }
    };
    if ($('#tpHelpBtn')) $('#tpHelpBtn').onclick = () => {
      if (api.tpFirewall) api.tpFirewall();
      alertNow('Make sure phone & PC are on the same Wi-Fi');
    };
    if (api.onTrackpad) api.onTrackpad(renderTrackpad);
    const tpNav = $('#navR button[data-tab="trackpad"]');
    if (tpNav) tpNav.addEventListener('click', () => {
      if (!tpState.running && api.tpStart) api.tpStart(tpState.mode).then(renderTrackpad);
    });
    const tpTile = $('[data-tile="trackpad"]');
    if (tpTile) tpTile.addEventListener('click', () => {
      if (!tpState.running && api.tpStart) api.tpStart(tpState.mode).then(renderTrackpad);
    });
  }

  /* ---------- notch christmas & snow ---------- */
  let xmasRaf = 0;
  const xmasFlakes = Array.from({ length: 72 }, () => ({
    x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.2,
    vy: 0.002 + Math.random() * 0.004, vx: (Math.random() - 0.5) * 0.0012,
    crystal: Math.random() > 0.55, rot: Math.random() * 6.28
  }));
  const XMAS_COLORS = ['#ffd97d', '#ff4d4d', '#38d9a9', '#4dabf7', '#ffe8a3'];
  function syncNotchSnow() {
    const cv = $('#notchSnow');
    if (!cv) return;
    if (!settings.christmas) {
      if (xmasRaf) {
        cancelAnimationFrame(xmasRaf); xmasRaf = 0;
        try { const g = cv.getContext('2d'); if (g) g.clearRect(0, 0, cv.width, cv.height); } catch {}
      }
      return;
    }
    if (xmasRaf) return;
    let g;
    try { g = cv.getContext('2d'); } catch {}
    if (!g) return;
    const drawFrame = now => {
      if (!settings.christmas) { xmasRaf = 0; return; }
      const t = now * 0.001;
      const w = cv.clientWidth || 320, h = cv.clientHeight || 36;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h);

      // Subtle Apple frosted snow-cap along top rim
      const frost = g.createLinearGradient(0, 0, 0, 10);
      frost.addColorStop(0, 'rgba(225, 242, 255, 0.16)');
      frost.addColorStop(1, 'rgba(225, 242, 255, 0)');
      g.fillStyle = frost;
      g.fillRect(0, 0, w, 10);

      // Scalloped wire + twinkling Christmas string lights around the notch
      const nLights = Math.max(10, Math.round(w / 30));
      g.save();
      g.strokeStyle = 'rgba(255,255,255,0.14)';
      g.lineWidth = 1;
      g.beginPath();
      for (let i = 0; i < nLights; i++) {
        const x0 = 10 + (i / nLights) * (w - 20);
        const x1 = 10 + ((i + 1) / nLights) * (w - 20);
        g.moveTo(x0, 3);
        g.quadraticCurveTo((x0 + x1) / 2, expanded ? 8 : 6, x1, 3);
      }
      g.stroke();

      for (let i = 0; i <= nLights; i++) {
        const u = i / nLights;
        const lx = 10 + u * (w - 20);
        const ly = expanded ? (5 + Math.abs(Math.sin(u * Math.PI * 3)) * 4) : (4 + (i % 2) * (h - 8));
        const col = XMAS_COLORS[i % XMAS_COLORS.length];
        const tw = 0.38 + 0.62 * (0.5 + 0.5 * Math.sin(t * 3.0 + i * 1.7));
        const rad = g.createRadialGradient(lx, ly, 0, lx, ly, 8.5);
        rad.addColorStop(0, col);
        rad.addColorStop(0.42, col + '77');
        rad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = tw * 0.85;
        g.fillStyle = rad;
        g.beginPath(); g.arc(lx, ly, 8.5, 0, Math.PI * 2); g.fill();
        g.globalAlpha = Math.min(1, tw + 0.2);
        g.fillStyle = col;
        g.beginPath(); g.arc(lx, ly, 2, 0, Math.PI * 2); g.fill();
      }
      g.restore();

      // Gentle falling snow & 6-point crystal flakes inside the notch (scaled by snowAmount)
      const count = Math.max(6, Math.min(xmasFlakes.length, Math.round(((settings.snowAmount ?? 50) / 100) * xmasFlakes.length)));
      for (let i = 0; i < count; i++) {
        const f = xmasFlakes[i];
        f.y += f.vy; f.x += f.vx + Math.sin(t * 1.5 + f.rot) * 0.0005; f.rot += 0.015;
        if (f.y > 1.05) { f.y = -0.05; f.x = Math.random(); }
        if (f.x < 0) f.x = 1; if (f.x > 1) f.x = 0;
        const px = f.x * w, py = f.y * h;
        g.save();
        g.globalAlpha = 0.78;
        g.translate(px, py);
        g.rotate(f.rot);
        g.fillStyle = '#eef7ff';
        g.strokeStyle = '#eef7ff';
        if (!f.crystal) {
          g.beginPath(); g.arc(0, 0, f.r * 0.65, 0, Math.PI * 2); g.fill();
        } else {
          g.lineWidth = 0.95;
          g.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI) / 3;
            g.moveTo(-Math.cos(a) * f.r * 1.5, -Math.sin(a) * f.r * 1.5);
            g.lineTo(Math.cos(a) * f.r * 1.5, Math.sin(a) * f.r * 1.5);
          }
          g.stroke();
        }
        g.restore();
      }
      xmasRaf = requestAnimationFrame(drawFrame);
    };
    xmasRaf = requestAnimationFrame(drawFrame);
  }
  if ($('#setXmas')) $('#setXmas').onchange = () => push({ christmas: $('#setXmas').checked });
  if ($('#setMusicNotch')) $('#setMusicNotch').onchange = () => push({ musicNotch: $('#setMusicNotch').value });

  /* ---------- boot ---------- */
  api.getState().then(st => {
    settings = st.settings; displays = st.displays || []; events = st.events || []; feed = st.cal || feed; if (typeof st.lead === 'boolean') lead = st.lead;
    if (st.update != null) { updText = st.update; updAction = st.updateAction || 'check'; }
    drawSettings(st.dims); checkEvents(); note.innerHTML = st.notes || '';
    pins = st.pins || []; renderClips(st.clips || []); drawSources(); booted = true;
    if (Array.isArray(st.trayPins) && st.trayPins.length) { trayItems = L.cleanTray(st.trayPins) || []; drawTray(); }
    if (typeof st.call === 'string' && st.call) {   // this notch opened while a call was already going on (a second screen, a restart): pick it up, with its real start
        const i = st.callInfo && typeof st.callInfo === 'object' ? st.callInfo : {}; micApp = st.call.slice(0, 40);
        callInfo = { app: i.label || micApp, name: i.name || '', initials: i.initials || '', video: !!i.video, dir: i.dir || '', start: +st.callSince > 0 ? +st.callSince : Date.now() }; homeSig = '';
      }
      if (st.ring) setRing(st.ring); dls = st.downloads || []; drawDls(); agentQ = st.agentReq || []; drawAsk(); pill();
    loadApps(); loadWeather(false); loadWallpapers();
  });
  showTab('home'); tmDraw();
  window.__island = { rollover, expand, collapse, showTab, tm, peekIn, peekOut, get expanded() { return expanded; }, get tab() { return curTab; }, get hidden() { return hiddenNow; }, get state() { return { busy: busy(), alertText, run: tm.running, mic: sys.micMuted, peeking, exp: expanded, lastBusy: Date.now() - lastBusy }; }, addTray, get trayItems() { return trayItems; }, get dls() { return dls; }, get agentQ() { return agentQ; }, get pins() { return pins; } };
})();
