'use strict';
/* Settings window. Every control reads and writes the same settings the notch uses (window.ledge.set sends the whole object; the main process cleans it). */
(function () {
  const $ = (s, r = document) => r.querySelector(s);
  const api = window.ledge;
  let S = {}, X = { displays: [], update: '', updateAction: 'check', version: '' }, HB = {};   // settings, and the extras that ride along with them
  const hist = []; let at = -1, page = 'general', sub = '', query = '', msg = '';

  const I = {   // 24px line icons
    gear: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3.2"/><path d="M12 2.8l1.6 2.3 2.8-.6.9 2.7 2.6 1.2-.9 2.7 1.5 2.4-2.1 2-.1 2.8-2.8.4-1.4 2.5-2.5-1.3-2.5 1.3-1.4-2.5-2.8-.4-.1-2.8-2.1-2 1.5-2.4-.9-2.7 2.6-1.2.9-2.7 2.8.6z"/></svg>',
    pill: '<svg viewBox="0 0 24 24"><rect x="3" y="8" width="18" height="8" rx="4"/></svg>',
    home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z"/></svg>',
    layers: '<svg viewBox="0 0 24 24"><path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 16.5l9 5 9-5"/></svg>',
    down: '<svg viewBox="0 0 24 24"><path d="M12 4v11M7 11l5 5 5-5M5 20h14"/></svg>',
    note: '<svg viewBox="0 0 24 24"><path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/></svg>',
    term: '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 10l3 2-3 2M12 15h5"/></svg>',
    chev: '<svg class="chev" viewBox="0 0 24 24"><path d="M9 5l7 7-7 7"/></svg>',
    cur: '<svg viewBox="0 0 24 24"><path d="M5 3l14 8-6 2-2 6z"/></svg>',
    tick: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>'
  };
  const NAV = [['general', 'General', I.gear], ['appearance', 'Appearance', I.pill], ['home', 'Home & Widgets', I.home], ['activities', 'Activities & Alerts', I.layers], ['heybuddy', 'Hey Buddy', I.term]];
  const UPD = { check: 'Check now', install: 'Install and Relaunch', download: 'Download', busy: 'Checking...' };
  const NAVITEMS = [['tray', 'File Tray', 'Keep files ready to drag, copy, share or convert.'], ['notes', 'Notes', 'Keep a scratchpad saved as you type.'], ['mirror', 'Mirror', 'Open a camera preview when you choose it.'], ['clips', 'Clipboard', 'Keep the last 20 copied text clips in memory. Only pins are saved.'], ['calendar', 'Calendar page', 'A full calendar page beside Home.'], ['timer', 'Timer page', 'A full timer and stopwatch page beside Home.'], ['stats', 'Stats', 'CPU, memory and network at a glance.']];

  /* ---------- the settings, as data (search reads this too) ---------- */
  const R = {
    about: { page: 'general', sub: 'about', title: 'About', icon: ['#', 'logo'], link: true },
    update: { page: 'general', sub: 'update', title: 'Software Update', icon: ['#2f6df6', I.down], link: true },
    playing: { page: 'general', sub: 'playing', title: 'Now Playing', icon: ['#ee4a75', I.note], link: true },
    coding: { page: 'general', sub: 'coding', title: 'Coding Assistants', icon: ['#76767b', I.term], link: true },
    login: { t: 'toggle', k: 'openAtLogin', title: 'Open at login', desc: 'Start Dynamic Notch when you sign in to Windows.' },
    startupBtn: { t: 'button', title: 'Windows Startup settings', desc: 'See and manage every app that starts with Windows.', label: 'Open Startup settings', act: () => api.openStartup() },
    mode: { t: 'cards', k: 'openMode', opts: [['click', 'Click', 'mode'], ['hover', 'Hover', 'mode']], title: 'Open notch with', desc: 'Click or hover to open the notch.' },
    delay: { t: 'range', k: 'hoverDelay', min: 0.1, max: 0.5, step: 0.1, left: 'Fast', right: 'Slow', fmt: v => v.toFixed(1) + 's', title: 'Hover delay', desc: 'How long to rest on the notch before it opens (hover only).', when: () => S.openMode === 'hover' },
    screen: { t: 'display', title: 'Screen', desc: 'Which screen shows the notch.' },
    size: { t: 'select', k: 'size', title: 'Size', desc: 'How big the open notch is.', opts: [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']] },
    buddy: { t: 'toggle', k: 'buddy', title: 'Buddy', desc: 'A little face that lives on the notch and blinks. It tucks away with the notch and comes back when you hover.' },
    hide: { t: 'toggle', k: 'autoHide', title: 'Hide the notch when idle', desc: 'The notch (and the buddy) stay out of sight until something is going on. Rest the pointer at the top-centre of the screen to bring it back.' },
    musicNotch: { t: 'seg', k: 'musicNotch', opts: [['stay', 'Stay visible'], ['announce', 'Announce & hide']], title: 'While audio or video plays', desc: 'Keep the notch visible while media plays, or pop down briefly (~1.5s) to announce it with the wave and hide.' },
    hbEnabled: { t: 'hbToggle', k: 'enabled', title: 'Enable Hey Buddy', desc: 'Listen for "Hey Buddy" wake word or press Ctrl+Alt+B to ask questions.' },
    hbConsent: { t: 'hbToggle', k: 'consentGiven', title: 'Microphone & AI Consent', desc: 'Allow Hey Buddy to capture voice when triggered. Audio and transcripts are never stored on disk.' },
    hbVoice: { t: 'hbToggle', k: 'voiceReplies', title: 'Voice replies (TTS)', desc: 'Speak answers aloud when you ask a question by voice.' },
    hbStyle: { t: 'hbSelect', k: 'style', title: 'Assistant style', desc: 'How Hey Buddy appears when listening and answering.', opts: [['hybrid', 'Answer card + Glow'], ['island', 'Notch island'], ['chip', 'Buddy chip'], ['glow', 'Glow only']] },
    hbSens: { t: 'hbRange', k: 'wakeSensitivity', min: 0.1, max: 1.0, step: 0.05, left: 'Strict', right: 'Sensitive', fmt: v => Number(v).toFixed(2), title: 'Wake word sensitivity', desc: 'Adjust how easily "Hey Buddy" triggers.' },
    hbClear: { t: 'button', title: 'Clear conversation memory', desc: 'Forget recent follow-up context from this session.', label: 'Clear memory', act: () => { api.hbClearMemory && api.hbClearMemory(); msg = 'Buddy memory cleared'; draw(true); } },
    stats: { t: 'toggle', k: 'showStats', title: 'Show CPU and memory when idle', desc: 'Live usage in the collapsed notch.' },
    folder: { t: 'folder', title: 'Quick copy folder', desc: 'Where dropped files are copied.' },
    look: { t: 'cards', k: 'look', opts: [['black', 'Black', 'black'], ['glass', 'Glass', 'glass']], title: 'Theme', desc: 'Black blends into the screen edge. Glass adds a tinted translucent finish.' },
    tint: { t: 'range', k: 'tint', min: 0, max: 1, step: 0.05, left: 'Clear', right: 'Tinted', title: 'Glass tint', desc: 'How strongly the glass is tinted.', when: () => S.look === 'glass' },
    motion: { t: 'seg', k: 'motion', opts: [['springy', 'Springy'], ['standard', 'Standard'], ['calm', 'Calm']], title: 'Motion style', desc: 'How the notch opens and closes.' },
    liveEq: { t: 'toggle', k: 'liveEq', title: 'Live music bars', desc: 'Animate live music bars in the notch and player while music plays.' },
    reduce: { t: 'toggle', k: 'reduceMotion', title: 'Reduce Motion', desc: 'Turn off ledge animations and live music bars.' },
    agentUsage: { t: 'toggle', k: 'showAgentUsage', title: 'AI Agent Usage', desc: 'Shows Codex and Antigravity limit usage in Home, its own panel and beside the camera. Needs no API keys.' },
    autoUpdate: { t: 'toggle', k: 'autoUpdate', title: 'Install updates on their own', desc: 'Download and install updates automatically in the background.' },
    layout: { t: 'cards', k: 'layout', opts: [['compact', 'Standard', 'std'], ['elongated', 'Elongated', 'elo']], title: 'Home layout', desc: 'Standard is a compact card grid. Elongated stretches Home across the top of the screen.' },
    cal: { t: 'toggle', k: 'showCalendar', title: 'Calendar', desc: 'Show your calendar and upcoming events in Home.' },
    timerCard: { t: 'toggle', k: 'showTimer', title: 'Timer & stopwatch', desc: 'Show clocks and quick presets in Home and the launcher.' },
    shortcuts: { t: 'toggle', k: 'showShortcuts', title: 'Shortcuts', desc: 'Show your app, file and website actions in Home and the launcher.' },
    weatherPerm: { t: 'select', k: 'weatherPerm', title: 'Location & Weather', desc: 'Allow Dynamic Notch to use your location to show local weather, wind and humidity.', opts: [['ask', 'Ask'], ['granted', 'Allow'], ['denied', 'Off']] },
    awakeFor: { t: 'select', k: 'awakeFor', num: true, title: 'Keep Awake duration', desc: 'Keep Awake switches itself off after this long.', opts: [[0, 'Until turned off'], [30, '30 minutes'], [60, '1 hour'], [120, '2 hours'], [240, '4 hours'], [480, '8 hours']] },
    focus: { t: 'select', k: 'focusMin', num: true, title: 'Focus session', opts: [5, 10, 15, 20, 25, 30, 45, 50, 60, 90].map(n => [n, n + ' min']) },
    brk: { t: 'select', k: 'breakMin', num: true, title: 'Break', opts: [1, 3, 5, 10, 15].map(n => [n, n + ' min']) },
    longBrk: { t: 'select', k: 'longBreakMin', num: true, title: 'Long break', desc: 'Every fourth break.', opts: [10, 15, 20, 30, 45, 60].map(n => [n, n + ' min']) },
    calls: { t: 'toggle', k: 'callsOn', title: 'Calls & microphone', desc: 'Show incoming WhatsApp, Teams, Zoom, Telegram and other calls in the notch with Accept and Decline, and show when you are on a call.' },
    sound: { t: 'toggle', k: 'timerSound', title: 'Timer sound', desc: 'Play a sound when a timer finishes.' },
    lyrics: { t: 'toggle', k: 'lyrics', title: 'Show lyrics', desc: 'Synced lyrics under the song title when they can be found.' },
    music: { t: 'select', k: 'musicMode', title: 'Music from', desc: 'Choose which apps count as music, so videos in a browser stay out.', opts: [['all', 'All apps'], ['only', 'Only these apps']] },
    musicApps: { t: 'apps', title: 'Music apps', desc: 'Apps allowed to appear in the music card.', when: () => S.musicMode === 'only' },
    christmas: { t: 'toggle', k: 'christmas', title: 'Christmas & Snow', desc: 'Surround the notch and Settings with falling snowflakes, twinkling Christmas lights, and festive accents.' },
    snowAmount: { t: 'range', k: 'snowAmount', min: 10, max: 100, step: 5, left: 'Light', right: 'Blizzard', fmt: v => v < 35 ? 'Light' : v < 70 ? 'Moderate' : 'Heavy', title: 'Snowfall amount', desc: 'Customize how much snow falls around the notch and Settings window.', when: () => !!S.christmas },
    christmasOff: { t: 'button', title: 'Normal Notch (No Snow)', desc: 'Return immediately to the clean Apple notch without snow or Christmas lights.', label: 'Make Normal', act: () => set({ christmas: false }), when: () => !!S.christmas }
  };
  NAVITEMS.forEach(([id, title, desc]) => { R['nav_' + id] = { t: 'nav', id, title, desc }; });

  const PAGES = {
    general: { title: 'General', hero: ['#76767b', I.gear, 'General', 'Manage your setup and preferences for Dynamic Notch, including startup, media and coding assistants.'],
      sections: [{ rows: ['about', 'update', 'playing', 'coding'] }, { title: 'Startup', rows: ['login', 'startupBtn'] }, { title: 'Open Notch With', rows: ['mode', 'delay'] }, { title: 'Display', rows: ['screen', 'size', 'buddy', 'hide', 'musicNotch', 'stats', 'folder'] }] },
    appearance: { title: 'Appearance', sections: [{ title: 'Theme', rows: ['look', 'tint', 'christmas', 'snowAmount', 'christmasOff'] }, { title: 'Motion', rows: ['motion', 'liveEq', 'reduce'] }, { title: 'Home Layout', rows: ['layout'] }] },
    home: { title: 'Home & Widgets', hero: ['#2f6df6', I.home, 'Home & Widgets', 'Keep files, clips, notes and everyday tools within reach.'],
      sections: [{ title: 'Widgets in Home', rows: ['cal', 'timerCard', 'shortcuts', 'weatherPerm'] }, { title: 'Shortcuts beside Home', note: 'Choose up to three pages to keep next to Home in the notch.', rows: NAVITEMS.map(n => 'nav_' + n[0]) }] },
    activities: { title: 'Activities & Alerts', hero: ['#e98b1d', I.layers, 'Activities & Alerts', 'Timers and quick status changes stay close while you work.'],
      sections: [{ title: 'Calls', rows: ['calls'] }, { title: 'Timers & Focus', rows: ['awakeFor', 'timerCard', 'focus', 'brk', 'longBrk', 'sound'] }] },
    heybuddy: { title: 'Hey Buddy', hero: ['#0a84ff', I.term, 'Hey Buddy', 'Voice & typed AI assistant in your notch. Press Ctrl+Alt+B or say "Hey Buddy".'],
      sections: [{ title: 'Privacy & Consent', rows: ['hbConsent', 'hbEnabled'] }, { title: 'Voice & Style', rows: ['hbStyle', 'hbVoice', 'hbSens', 'hbClear'] }] }
  };
  const SUBS = { about: 'About', update: 'Software Update', playing: 'Now Playing', coding: 'Coding Assistants' };

  /* ---------- tiny DOM helper ---------- */
  function h(tag, cls, kids, attrs) {
    const e = document.createElement(tag); if (cls) e.className = cls;
    if (attrs) for (const k in attrs) { if (k === 'on') for (const ev in attrs.on) e.addEventListener(ev, attrs.on[ev]); else e.setAttribute(k, attrs[k]); }
    (Array.isArray(kids) ? kids : kids == null ? [] : [kids]).filter(c => c != null && c !== false).forEach(c => e.append(c instanceof Node ? c : document.createTextNode(String(c))));
    return e;
  }
  const svgEl = s => { const t = document.createElement('template'); t.innerHTML = s.trim(); return t.content.firstChild; };
  const set = patch => { Object.assign(S, patch); api.set(Object.assign({}, S)); const a = document.activeElement; if (!(a && a.type === 'range')) draw(true); };   // redraw so rows that depend on a setting appear or go away
  const mark = (txt) => {   // highlight the search term
    if (!query) return txt; const i = txt.toLowerCase().indexOf(query); if (i < 0) return txt;
    const f = document.createDocumentFragment(); f.append(txt.slice(0, i), h('span', 'hl', txt.slice(i, i + query.length)), txt.slice(i + query.length)); return f;
  };

  /* ---------- controls ---------- */
  function preview(kind) {
    const v = h('div', 'pv ' + (kind === 'glass' ? 'glass' : kind === 'std' ? 'std' : kind === 'elo' ? 'elo' : kind === 'mode' ? 'mode' : ''));
    const nt = h('div', 'nt'); if (kind === 'std') nt.append(h('i'), h('i')); if (kind === 'elo') nt.append(h('i'), h('i'), h('i'), h('i'));
    v.append(nt); return v;
  }
  function cardsRow(def) {
    const box = h('div', 'cards2');
    def.opts.forEach(([val, label, pv]) => {
      const b = h('button', 'opt' + (S[def.k] === val ? ' on' : ''), [preview(pv), h('span', 'rad', [h('i'), label])], { role: 'radio', 'aria-checked': String(S[def.k] === val) });
      if (def.k === 'openMode') { const c = h('span', 'cur', null); c.append(svgEl(I.cur)); b.firstChild.append(c); if (val === 'hover') c.style.transform = 'translate(-4px,-4px)'; }
      b.onclick = () => { set({ [def.k]: val }); draw(true); };
      box.append(b);
    });
    return box;
  }
  function control(def) {
    const k = def.k;
    switch (def.t) {
      case 'toggle': { const i = h('input', 'sw', null, { type: 'checkbox', 'aria-label': def.title }); i.checked = !!S[k]; i.onchange = () => set({ [k]: i.checked }); return i; }
      case 'hbToggle': { const i = h('input', 'sw', null, { type: 'checkbox', 'aria-label': def.title }); i.checked = !!HB[k]; i.onchange = () => { HB[k] = i.checked; api.hbSet && api.hbSet({ [k]: i.checked }); draw(true); }; return i; }
      case 'hbSelect': { const s = h('select', '', def.opts.map(([v, l]) => h('option', '', l, { value: String(v) })), { 'aria-label': def.title }); s.value = String(HB[k] || def.opts[0][0]); s.onchange = () => { HB[k] = s.value; api.hbSet && api.hbSet({ [k]: s.value }); }; return s; }
      case 'hbRange': {
        const val = HB[k] == null ? 0.5 : HB[k];
        const out = h('span', 'val', def.fmt ? def.fmt(val) : String(val));
        const r = h('input', '', null, { type: 'range', min: def.min, max: def.max, step: def.step, 'aria-label': def.title }); r.value = val;
        r.oninput = () => { out.textContent = def.fmt ? def.fmt(+r.value) : r.value; HB[k] = +r.value; api.hbSet && api.hbSet({ [k]: +r.value }); };
        return h('div', 'rng', [def.left && h('span', '', def.left), r, def.right && h('span', '', def.right), out]);
      }
      case 'select': { const s = h('select', '', def.opts.map(([v, l]) => h('option', '', l, { value: String(v) })), { 'aria-label': def.title }); s.value = String(S[k]); s.onchange = () => set({ [k]: def.num ? +s.value : s.value }); return s; }
      case 'display': {
        const list = X.displays && X.displays.length ? X.displays : [{ id: 'primary', label: 'Main display' }];
        const s = h('select', '', list.map(d => h('option', '', d.label, { value: String(d.id) })), { 'aria-label': 'Screen' }); s.value = String(S.display || 'primary');
        s.onchange = () => set({ display: s.value === 'primary' || s.value === 'all' ? s.value : +s.value }); return s;
      }
      case 'seg': return h('div', 'seg', def.opts.map(([v, l]) => h('button', S[k] === v ? 'on' : '', l, { on: { click: () => { set({ [k]: v }); draw(true); } } })), { role: 'radiogroup', 'aria-label': def.title });
      case 'button': return h('button', 'pill', def.label, { on: { click: def.act } });
      case 'folder': return h('div', '', [h('span', 'v', S.dropFolder ? S.dropFolder.split(/[\\/]/).filter(Boolean).pop() : 'Desktop'), ' ', h('button', 'pill', 'Choose', { on: { click: () => { api.pickFolder(); } } })]);
      case 'nav': {
        const on = (S.nav || []).includes(def.id), full = (S.nav || []).length >= 3;
        const c = h('input', 'sw', null, { type: 'checkbox', 'aria-label': def.title }); c.checked = on; c.disabled = !on && full;
        c.onchange = () => { set({ nav: c.checked ? (S.nav || []).concat(def.id) : (S.nav || []).filter(x => x !== def.id) }); draw(true); }; return c;
      }
      default: return null;
    }
  }
  function rowEl(id, defOverride) {
    const def = defOverride || R[id]; if (!def) return null;
    if (def.when && !def.when()) return null;
    if (def.link) {
      const ic = h('span', 'ri'); if (def.icon[1] === 'logo') { ic.append(h('img', '', null, { src: '../assets/icon.png', alt: '' })); } else { ic.style.background = def.icon[0]; ic.append(svgEl(def.icon[1])); }
      const r = h('div', 'row link', [ic, h('div', 'l', h('div', 't', mark(def.title))), svgEl(I.chev)], { tabindex: '0', role: 'button' });
      r.onclick = () => go(def.page, def.sub); r.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(def.page, def.sub); } }; return r;
    }
    if (def.t === 'cards') { const w = h('div', 'cardwrap'); w.append(cardsRow(def)); return w; }
    if (def.t === 'range') {
      const inp = h('input', '', null, { type: 'range', min: def.min, max: def.max, step: def.step, 'aria-label': def.title }); inp.value = S[def.k];
      const right = h('span', 'v', def.fmt ? def.fmt(+S[def.k]) : def.right);
      inp.oninput = () => { set({ [def.k]: +inp.value }); if (def.fmt) right.textContent = def.fmt(+inp.value); };
      return h('div', 'row', h('div', 'l', h('div', 'rng', [h('span', '', def.left), inp, right])));
    }
    if (def.t === 'apps') {
      const l = h('div', 'l', [h('div', 't', mark(def.title)), h('div', 'd', def.desc)]); const apps = S.musicApps || [];
      const box = h('div', '', apps.map(n => h('button', 'pill', n + '  ✕', { on: { click: () => { set({ musicApps: apps.filter(x => x !== n) }); draw(true); } } })));
      box.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;justify-content:flex-end;max-width:280px';
      const add = h('input', '', null, { type: 'text', placeholder: 'Add an app, e.g. Spotify.exe', 'aria-label': 'Add a music app' }); add.style.cssText = 'height:34px;border-radius:9px;border:1px solid var(--line);background:#36363a;padding:0 12px;outline:0;width:200px;user-select:text';
      add.onkeydown = e => { if (e.key === 'Enter' && add.value.trim()) { set({ musicApps: [...new Set(apps.concat(add.value.trim().slice(0, 30)))] }); draw(true); } };
      return h('div', 'row', [l, h('div', '', [box, add])]);
    }
    const ctl = control(def);
    return h('div', 'row', [h('div', 'l', [h('div', 't', mark(def.title)), def.desc ? h('div', 'd', mark(def.desc)) : null]), ctl]);
  }

  /* ---------- pages ---------- */
  function section(sec) {
    const wrap = document.createDocumentFragment(); if (sec.title) wrap.append(h('h3', '', sec.title));
    const rows = sec.rows.map(id => rowEl(id)).filter(Boolean); if (!rows.length) return wrap;
    // cards-type rows are full-width blocks inside one card; ranges that belong to a theme card sit under it
    const card = h('div', 'card'); rows.forEach(r => card.append(r)); wrap.append(card);
    sec.rows.forEach(id => { const d = R[id]; if (d && d.t === 'cards' && d.desc && !(d.when && !d.when())) wrap.append(h('div', 'note', d.desc)); });
    if (sec.note) wrap.append(h('div', 'note', sec.note)); return wrap;
  }
  function hero(a) { const e = h('div', 'hero', [h('div', 'ic', null), h('h2', '', a[2]), h('p', '', a[3])]); e.firstChild.style.background = a[0]; e.firstChild.append(svgEl(a[1])); return e; }
  function subPage(name) {
    const box = h('div', 'pg');
    if (name === 'about') {
      box.append(h('div', 'card', h('div', 'about', [h('img', '', null, { src: '../assets/icon.png', alt: '' }), h('h2', '', 'Dynamic Notch'), h('p', '', 'Version ' + (X.version || '')), h('p', '', 'A notch for Windows, built to stay out of the way.')])));
    } else if (name === 'update') {
      const act = X.updateAction || 'check', b = h('button', 'pill' + (act === 'install' || act === 'download' ? ' solid' : ''), UPD[act] || UPD.check, { on: { click: () => api.update() } }); b.disabled = act === 'busy'; b.id = 'updBtn';
      box.append(h('div', 'card', [h('div', 'row', [h('div', 'l', [h('div', 't', 'Software Update'), h('div', 'd', X.update || 'Updates are signed and checked before they install.')]), b]), rowEl('autoUpdate')].filter(Boolean)));
      if (X.updateNotes) {
        box.append(h('div', 'card', h('div', 'row', [h('div', 'l', [h('div', 't', "What's New"), h('div', 'd', X.updateNotes)])])));
      }
    } else if (name === 'playing') {
      box.append(h('div', 'card', ['lyrics', 'music', 'musicApps'].map(id => rowEl(id)).filter(Boolean)));
    } else if (name === 'coding') {
      const m = h('div', 'msg', msg || '');
      const names = { claude: 'Claude Code', cursor: 'Cursor', codex: 'Codex', copilot: 'Copilot CLI', antigravity: 'Antigravity' };
      box.append(h('div', 'card', [h('div', 'row', h('div', 'l', [h('div', 't', 'Allow or Deny from the notch'), h('div', 'd', 'Copy the one-line hook for your assistant and paste it into its hook settings. Works with Claude Code (PermissionRequest / PreToolUse), Cursor (beforeShellExecution), Codex, Copilot CLI, and Antigravity.')])),
        rowEl('agentUsage'),
        h('div', 'hookbtns', (X.hooks || Object.keys(names)).map(n => h('button', 'pill', 'Copy hook: ' + (names[n] || n), { on: { click: () => { api.copyHook(n); msg = 'Copied the ' + (names[n] || n) + ' hook command.'; m.textContent = msg; } } })))].filter(Boolean)), m);
    }
    return box;
  }
  function pageEl() {
    if (query) {
      const box = h('div', 'pg'), hits = [];
      Object.keys(R).forEach(id => { const d = R[id]; const pg = d.page || (['lyrics', 'music', 'musicApps'].includes(id) ? 'general' : Object.keys(PAGES).find(p => PAGES[p].sections.some(s => s.rows.includes(id)))); if (!pg) return;
        if ((d.title + ' ' + (d.desc || '') + ' ' + (d.k || '')).toLowerCase().includes(query) && (!d.when || d.when())) hits.push([id, pg]); });
      if (!hits.length) { box.append(h('div', 'empty', 'No settings match “' + query + '”.')); return box; }
      const card = h('div', 'card');
      hits.forEach(([id, pg]) => {
        const d = R[id], big = d.t === 'cards' || d.t === 'range' || d.t === 'apps';   // these need room: show a row that jumps to their page
        const r = big ? rowEl(null, { link: true, page: pg, sub: '', title: d.title, icon: ['#76767b', I.gear] }) : rowEl(id); if (r) card.append(r);
      });
      box.append(card); return box;
    }
    if (sub) return subPage(sub);
    const p = PAGES[page], box = h('div', 'pg'); if (p.hero) box.append(hero(p.hero));
    p.sections.forEach(s => box.append(section(s))); return box;
  }
  function draw(keepScroll) {
    const pg = $('#page'), top = pg.scrollTop, ae = document.activeElement, focused = ae && ae.id, fl = ae && ae.getAttribute && ae.getAttribute('aria-label');
    pg.textContent = ''; pg.append(pageEl()); if (keepScroll) pg.scrollTop = top;
    $('#title').textContent = query ? 'Search' : sub ? SUBS[sub] : PAGES[page].title;
    document.title = 'Dynamic Notch Settings: ' + $('#title').textContent;
    $('#nav').querySelectorAll('button').forEach(b => b.classList.toggle('on', !query && b.dataset.p === page));
    $('#back').disabled = !(at > 0 || query || sub) ; $('#fwd').disabled = !(at < hist.length - 1);
    if (focused === 'updBtn') { const b = $('#updBtn'); if (b) b.focus(); }
    else if (fl && keepScroll) { const e = [...pg.querySelectorAll('[aria-label]')].find(x => x.getAttribute('aria-label') === fl); if (e && e !== document.activeElement) e.focus({ preventScroll: true }); }
  }
  /* ---------- navigation with back / forward ---------- */
  function go(p, s, fromHistory) {
    if (!PAGES[p]) p = 'general'; if (s && !SUBS[s]) s = '';
    if (query) { query = ''; $('#q').value = ''; }
    page = p; sub = s || '';
    if (!fromHistory) { hist.splice(at + 1); hist.push([page, sub]); at = hist.length - 1; }
    draw(false); $('#page').scrollTop = 0;
  }
  function step(d) {
    if (query) { query = ''; $('#q').value = ''; draw(false); return; }
    if (d < 0 && at <= 0 && sub) { go(page, '', false); return; }
    const n = at + d; if (n < 0 || n >= hist.length) return; at = n; go(hist[n][0], hist[n][1], true);
  }

  /* ---------- start ---------- */
  NAV.forEach(([id, label, ic]) => { const b = h('button', '', [svgEl(ic), label], { 'data-p': id }); b.onclick = () => go(id); $('#nav').append(b); });
  $('#back').onclick = () => step(-1); $('#fwd').onclick = () => step(1);
  $('#wmin').onclick = () => api.win('min'); $('#wclose').onclick = () => api.win('close');
  $('#top').addEventListener('dblclick', e => { if (!e.target.closest('button')) api.win('max'); });
  $('#q').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); draw(false); });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') { if (query) { query = ''; $('#q').value = ''; draw(false); } else api.win('close'); }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#q').focus(); }
    if (e.altKey && e.key === 'ArrowLeft') step(-1); if (e.altKey && e.key === 'ArrowRight') step(1);
  });
  let settingsRaf = 0;
  const sFlakes = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.1, vy: 0.0009 + Math.random() * 0.0018, vx: (Math.random() - 0.5) * 0.0005, crystal: Math.random() > 0.65, rot: Math.random() * 6.28 }));
  const S_COLS = ['#ffd97d', '#ff4d4d', '#38d9a9', '#4dabf7', '#ffe8a3'];
  function syncSettingsSnow() {
    const on = !!S.christmas;
    document.body.classList.toggle('xmas', on);
    const cv = $('#settingsSnow');
    if (!cv) return;
    if (!on) {
      if (settingsRaf) { cancelAnimationFrame(settingsRaf); settingsRaf = 0; }
      return;
    }
    if (settingsRaf) return;
    let g; try { g = cv.getContext('2d'); } catch {}
    if (!g) return;
    const tick = now => {
      if (!S.christmas) { settingsRaf = 0; return; }
      const t = now * 0.001;
      const w = cv.clientWidth || 800, h = cv.clientHeight || 600;
      if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
      g.clearRect(0, 0, w, h);
      const n = Math.max(14, Math.round(w / 42));
      for (let i = 0; i <= n; i++) {
        const lx = 16 + (i / n) * (w - 32), ly = 6 + (i % 2) * 5;
        const col = S_COLS[i % S_COLS.length];
        const tw = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.8 + i * 1.5));
        const rad = g.createRadialGradient(lx, ly, 0, lx, ly, 9);
        rad.addColorStop(0, col); rad.addColorStop(0.45, col + '55'); rad.addColorStop(1, 'rgba(0,0,0,0)');
        g.globalAlpha = tw * 0.72; g.fillStyle = rad; g.beginPath(); g.arc(lx, ly, 9, 0, Math.PI * 2); g.fill();
        g.globalAlpha = Math.min(1, tw + 0.2); g.fillStyle = col; g.beginPath(); g.arc(lx, ly, 2, 0, Math.PI * 2); g.fill();
      }
      const count = Math.max(8, Math.min(sFlakes.length, Math.round(((S.snowAmount ?? 50) / 100) * sFlakes.length)));
      g.fillStyle = '#eef7ff'; g.strokeStyle = '#eef7ff';
      for (let i = 0; i < count; i++) {
        const f = sFlakes[i];
        f.y += f.vy; f.x += f.vx; f.rot += 0.012;
        if (f.y > 1.02) { f.y = -0.02; f.x = Math.random(); }
        if (f.x < 0) f.x = 1; if (f.x > 1) f.x = 0;
        g.save();
        g.globalAlpha = 0.62;
        g.translate(f.x * w, f.y * h);
        if (!f.crystal) {
          g.beginPath(); g.arc(0, 0, f.r, 0, Math.PI * 2); g.fill();
        } else {
          g.rotate(f.rot); g.lineWidth = 0.9;
          g.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = (k * Math.PI) / 3;
            g.moveTo(-Math.cos(a) * f.r * 1.4, -Math.sin(a) * f.r * 1.4);
            g.lineTo(Math.cos(a) * f.r * 1.4, Math.sin(a) * f.r * 1.4);
          }
          g.stroke();
        }
        g.restore();
      }
      g.globalAlpha = 1;
      settingsRaf = requestAnimationFrame(tick);
    };
    settingsRaf = requestAnimationFrame(tick);
  }
  function apply(p) {
    if (!p || !p.settings) return; S = Object.assign({}, p.settings); X = Object.assign(X, { displays: p.displays || X.displays, update: p.update, updateAction: p.updateAction, updateNotes: p.updateNotes || '', version: p.version || X.version, hooks: p.hooks || X.hooks });
    syncSettingsSnow();
    const a = document.activeElement; if (a && a.type === 'range') return;   // don't rebuild under a slider that is being dragged
    draw(true);
  }
  api.onSettings(apply);
  if (api.hbGet) api.hbGet().then(d => { if (d) { HB = d; draw(true); } });
  api.onPage(p => { const [pg, s] = String(p).split('/'); go(pg, s); });
  api.get().then(p => { apply(p); const first = (location.hash || '').slice(1).split('/'); go(PAGES[first[0]] ? first[0] : 'general', first[1]); });
  window.__settings = { go, get: () => ({ S, page, sub, query }) };
})();
