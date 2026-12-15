/* Shared pure logic. Loaded by main.js (require) and by the renderer (<script>), so keep it free of Node/Electron APIs. */
(function () {
  // Expanded sizes, the collapsed notch (the window leaves room for it to widen while something is going on, and for the second-activity pill beside it) and the thin hot strip that stays at the very top while the notch is tucked away.
  const DIMS = { small: [580, 300], medium: [660, 330], large: [740, 370] };
  // Elongated layout: Home stretches across the top of the screen, with every section in one row.
  const WIDE = { small: [900, 236], medium: [1040, 254], large: [1180, 280] };
  const NAV_IDS = ['tray', 'clips', 'notes', 'timer', 'calendar', 'mirror', 'stats', 'wallpapers', 'trackpad', 'grid'];   // what can sit beside Home
  const COLLAPSED = [460, 36], SHAPE0 = [340, 36], HOT = [200, 4], PAD = 24, TRAY_MAX = 30;
  const DEFAULTS = { size: 'medium', openMode: 'click', hoverDelay: 0.2, autoHide: true, musicNotch: 'stay', buddy: true, look: 'black', layout: 'compact', lyrics: true, musicMode: 'all', musicApps: [], nav: ['tray', 'clips'], showStats: false, openAtLogin: true, keepAwake: false, display: 'primary', dropFolder: '', shortcuts: [], tint: 0.6, motion: 'springy', reduceMotion: false, awakeFor: 0, showCalendar: true, showTimer: true, showShortcuts: true, callsOn: true, timerSound: true, focusMin: 25, breakMin: 5, longBreakMin: 15, showAgentUsage: false, liveEq: true, autoUpdate: true, weatherPerm: 'ask', christmas: false, snowAmount: 50 };

  function cpuPercent(prev, curr) {
    let idle = 0, total = 0;
    curr.forEach((c, i) => {
      const p = prev[i] || c;
      for (const k in c.times) total += c.times[k] - p.times[k];
      idle += c.times.idle - p.times.idle;
    });
    return total > 0 ? Math.round((1 - idle / total) * 100) : 0;
  }
  function pushClip(list, text, max = 20) {
    const t = typeof text === 'string' ? text : '';
    if (!t.trim() || t.length > 2000) return list;
    return [t, ...list.filter(x => x !== t)].slice(0, max);
  }
  // The window sits flush against the top edge of the screen, centred. Tucked away (hidden) it shrinks to the hot strip so it never gets in the way of other windows.
  function windowBounds(area, size, expanded, hidden, layout) {
    const tucked = !expanded && !!hidden;
    const dims = layout === 'elongated' ? WIDE : DIMS;
    const [iw, ih] = expanded ? (dims[size] || dims.medium) : tucked ? HOT : COLLAPSED;
    const width = iw + 2 * PAD, height = tucked ? ih : ih + PAD;
    return { x: Math.round(area.x + (area.width - width) / 2), y: area.y, width, height };
  }
  // Pointer tests run in the main process (the cursor position is always known there), so the transparent margin around the notch can let clicks through to the apps underneath.
  // shape = [w, h] of the island as it is (or is about to be); b = window bounds; pt = cursor in screen pixels.
  const SLOP = 14;   // a little give for the spring overshoot
  function shapeHit(b, shape, pt, expanded) {
    const [sw, sh] = shape && shape[0] > 0 && shape[1] > 0 ? shape : (expanded ? [b.width - 2 * PAD, b.height - PAD] : SHAPE0);   // until the renderer reports its real size
    const x0 = b.x + (b.width - sw) / 2 - SLOP, x1 = b.x + (b.width + sw) / 2 + SLOP;
    return pt.x >= x0 && pt.x <= x1 && pt.y >= b.y && pt.y <= b.y + sh + SLOP;
  }
  // The reveal zone is the top edge of the screen, centred: it does not depend on a window catching the pointer.
  function inHotZone(area, pt) {
    return pt.y <= area.y + 2 && pt.y >= area.y && Math.abs(pt.x - (area.x + area.width / 2)) <= HOT[0] / 2;
  }
  function isSafeUrl(u) { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } }
  function cleanSettings(s, base = DEFAULTS) {
    const o = { ...base }; s = s || {};
    if (s.size in DIMS) o.size = s.size;
    if (s.openMode === 'hover' || s.openMode === 'click') o.openMode = s.openMode;
    if (typeof s.hoverDelay === 'number' && isFinite(s.hoverDelay)) o.hoverDelay = Math.min(0.5, Math.max(0.1, s.hoverDelay));
    if (s.look === 'glass' || s.look === 'black') o.look = s.look;
    for (const k of ['autoHide', 'buddy', 'showStats', 'openAtLogin', 'keepAwake']) if (typeof s[k] === 'boolean') o[k] = s[k];
    if (s.musicNotch === 'stay' || s.musicNotch === 'announce') o.musicNotch = s.musicNotch;
    if (s.display === 'primary' || s.display === 'all' || (typeof s.display === 'number' && isFinite(s.display))) o.display = s.display;
    if (s.layout === 'compact' || s.layout === 'elongated') o.layout = s.layout;
    if (typeof s.lyrics === 'boolean') o.lyrics = s.lyrics;
    if (typeof s.tint === 'number' && isFinite(s.tint)) o.tint = Math.min(1, Math.max(0, Math.round(s.tint * 20) / 20));
    if (s.motion === 'springy' || s.motion === 'standard' || s.motion === 'calm') o.motion = s.motion;
    for (const k of ['reduceMotion', 'showCalendar', 'showTimer', 'showShortcuts', 'callsOn', 'timerSound', 'showAgentUsage', 'liveEq', 'autoUpdate', 'christmas']) if (typeof s[k] === 'boolean') o[k] = s[k];
    if (typeof s.snowAmount === 'number' && isFinite(s.snowAmount)) o.snowAmount = Math.min(100, Math.max(10, Math.round(s.snowAmount)));
    if (['ask', 'granted', 'denied'].includes(s.weatherPerm)) o.weatherPerm = s.weatherPerm;
    if ([0, 30, 60, 120, 240, 480].includes(s.awakeFor)) o.awakeFor = s.awakeFor;   // minutes; 0 = until turned off
    for (const [k, lo, hi] of [['focusMin', 5, 90], ['breakMin', 1, 30], ['longBreakMin', 5, 60]]) if (typeof s[k] === 'number' && isFinite(s[k])) o[k] = Math.min(hi, Math.max(lo, Math.round(s[k])));
    if (s.musicMode === 'all' || s.musicMode === 'only') o.musicMode = s.musicMode;
    if (Array.isArray(s.musicApps)) o.musicApps = [...new Set(s.musicApps.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 30)))].slice(0, 12);
    if (Array.isArray(s.nav)) o.nav = [...new Set(s.nav.filter(x => NAV_IDS.includes(x)))].slice(0, 3);   // your own shortcuts beside Home: up to three
    if (typeof s.dropFolder === 'string') o.dropFolder = s.dropFolder.trim().slice(0, 300);
    if (Array.isArray(s.shortcuts)) o.shortcuts = s.shortcuts.filter(x => x && typeof x.name === 'string' && typeof x.target === 'string' && x.name.trim() && x.target.trim()).slice(0, 4).map(x => ({ name: x.name.trim().slice(0, 20), target: x.target.trim().slice(0, 300) }));
    return o;
  }

  /* ---------- screens: pick by name ---------- */
  // displays: [{ id, label, bounds:{width,height} }]. Uses the monitor's own name; numbers duplicates so two identical monitors stay distinguishable.
  function displayLabels(displays, primaryId) {
    const seen = {}, total = {};
    const base = displays.map((d, i) => (typeof d.label === 'string' && d.label.trim()) || `Display ${i + 1}`);
    base.forEach(n => { total[n] = (total[n] || 0) + 1; });
    return displays.map((d, i) => {
      let name = base[i];
      if (total[name] > 1) { seen[name] = (seen[name] || 0) + 1; name += ' #' + seen[name]; }
      const b = d.bounds || {};
      return { id: d.id, label: `${name} (${b.width}x${b.height})${d.id === primaryId ? ' · main' : ''}` };
    });
  }

  /* ---------- music: several players at once ---------- */
  const APP_NAMES = { msedge: 'Edge', chrome: 'Chrome', firefox: 'Firefox', spotify: 'Spotify', vlc: 'VLC', zunemusic: 'Media Player', zunevideo: 'Movies & TV', applemusic: 'Apple Music', applemusicwin: 'Apple Music', brave: 'Brave', zoom: 'Zoom', teams: 'Teams', msteams: 'Teams', discord: 'Discord', skype: 'Skype', slack: 'Slack', webex: 'Webex', whatsapp: 'WhatsApp', telegram: 'Telegram', opera: 'Opera', itunes: 'iTunes' };
  function appName(id) {
    if (typeof id !== 'string' || !id.trim()) return 'Player';
    let n = id.split('!').pop().split(/[\\/]/).pop().replace(/\.exe$/i, '');
    n = n.replace(/_[a-z0-9]{13}$/i, '');           // store package suffix
    n = n.split('.').pop() || n;                      // Microsoft.ZuneMusic -> ZuneMusic
    const key = n.toLowerCase().replace(/[^a-z]/g, '');
    if (APP_NAMES[key]) return APP_NAMES[key];
    n = n.replace(/_/g, ' ').trim();
    return n ? n[0].toUpperCase() + n.slice(1) : 'Player';
  }
  // Live streams report no length, NaN or absurd values: anything that isn't a sane number of seconds becomes 0 (no progress bar).
  const fin = v => { v = +v; return isFinite(v) && v >= 0 && v < 1e7 ? v : 0; };
  function normalizeMedia(m) {
    m = m || {};
    let list = Array.isArray(m.sessions) ? m.sessions : (m.active ? [{ id: 'default', title: m.title, artist: m.artist, playing: m.playing, pos: m.pos, end: m.end }] : []);
    list = list.filter(s => s && typeof s === 'object').slice(0, 8).map((s, i) => {
      const id = typeof s.id === 'string' && s.id ? s.id : 'session-' + i;
      const out = { id, app: appName(id), title: String(s.title || ''), artist: String(s.artist || ''), playing: !!s.playing, pos: fin(s.pos), end: fin(s.end), live: s.end != null && s.end !== '' && fin(s.end) === 0 && +s.end !== 0 };
      if (typeof s.icon === 'string' && s.icon.startsWith('data:image/')) out.icon = s.icon;
      return out;
    });
    return { active: list.length > 0, sessions: list, current: typeof m.current === 'string' ? m.current : null };
  }
  // The player to show: the one you picked, else the system's current one if it's playing, else any that is playing, else current, else first.
  function pickSession(sessions, selectedId, currentId) {
    if (!sessions || !sessions.length) return null;
    const by = id => sessions.find(s => s.id === id);
    const cur = by(currentId);
    return by(selectedId) || (cur && cur.playing && cur) || sessions.find(s => s.playing) || cur || sessions[0];
  }
  // Command line handed to media.ps1: "toggle", "toggle|<app id>", "seek|<sec>", or "seek|<sec>|<app id>". Returns null if invalid.
  function mediaCmdLine(cmd, id, arg) {
    if (cmd === 'seek') {
      const sec = Number(arg);
      if (!isFinite(sec) || sec < 0 || sec > 86400 * 7) return null;
      const s = String(Math.round(sec * 10) / 10);
      if (id == null || id === '') return 'seek|' + s;
      if (typeof id !== 'string' || id.length > 200 || !/^[\w.!\-\s()\\:/@]+$/.test(id)) return null;
      return 'seek|' + s + '|' + id;
    }
    if (!['toggle', 'next', 'prev'].includes(cmd)) return null;
    if (id == null || id === '') return cmd;
    if (typeof id !== 'string' || id.length > 200 || !/^[\w.!\-\s()\\:/@]+$/.test(id)) return null;
    return cmd + '|' + id;
  }

  /* ---------- stats, audio devices, calls ---------- */
  const fmtRate = b => !isFinite(b) || b < 0 ? '0 KB/s' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB/s' : Math.round(b / 1e3) + ' KB/s';
  // The idle notch cycles through these: CPU and memory first, then disk, then network.
  function statsLines(s) {
    if (!s) return [];
    const out = [`CPU ${s.cpu}% · RAM ${s.mem}%`];
    if (s.disk && s.disk.total) out.push(`Disk ${Math.round(s.disk.free / 1e9)} GB free`);
    if (s.net) out.push(`↓ ${fmtRate(s.net.down)} ↑ ${fmtRate(s.net.up)}`);
    return out;
  }
  // Names that appeared since the last scan (first scan only records what's already plugged in).
  function newDevices(prev, now) {
    if (!Array.isArray(now)) return [];
    const clean = a => (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 80));
    if (!Array.isArray(prev)) return [];
    const had = new Set(clean(prev)); return [...new Set(clean(now))].filter(n => !had.has(n));
  }
  // Executable names of apps that are using the microphone right now -> a short label for the notch.
  function callLabel(apps) {
    const list = (Array.isArray(apps) ? apps : []).filter(a => typeof a === 'string' && a.trim()).map(a => appName(a.replace(/\.exe$/i, '')));
    return list.length ? [...new Set(list)].slice(0, 2).join(' + ') : '';
  }
  // Incoming calls: the apps that can ring, with the tint of the little app badge on the caller's picture (a colour only, never a logo).
  const CALL_APPS = [[/whatsapp/i, 'WhatsApp', '#25d366'], [/teams/i, 'Microsoft Teams', '#5b5fc7'], [/zoom/i, 'Zoom', '#0b5cff'], [/telegram/i, 'Telegram', '#2aabee'], [/discord/i, 'Discord', '#5865f2'],
    [/lync|skype.*business/i, 'Skype for Business', '#00aff0'], [/skype/i, 'Skype', '#00aff0'], [/signal/i, 'Signal', '#3a76f0'], [/slack/i, 'Slack', '#611f69'], [/viber/i, 'Viber', '#7360f2'],
    [/messenger/i, 'Messenger', '#0a7cff'], [/webex|ciscocollab/i, 'Webex', '#00bceb']];
  function callBrand(s) {
    const t = typeof s === 'string' ? s : '';
    const hit = CALL_APPS.find(a => a[0].test(t));
    return hit ? { label: hit[1], color: hit[2] } : { label: t.trim() ? appName(t) : 'Call', color: '#30d158' };
  }
  // "Aanya Sharma" -> "AS". Phone numbers and unknown callers have no initials (the notch shows a person silhouette, like iOS).
  function initials(name) {
    const w = (typeof name === 'string' ? name : '').split(/\s+/).map(x => (x.match(/\p{L}/u) || [''])[0]).filter(Boolean);
    return (w.length > 1 ? w[0] + w[w.length - 1] : w[0] || '').toUpperCase();
  }
  // Whatever the Windows helper reports about a ringing call, cleaned up before it reaches the screen.
  function normalizeRing(r) {
    if (!r || typeof r !== 'object') return null;
    const clip = (v, n) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, n) : '');
    const id = clip(r.id, 80); if (!id) return null;
    const exe = clip(r.exe, 60), b = callBrand(clip(r.app, 60) || exe), n = clip(r.name, 60);
    return { id, exe, label: b.label, color: b.color, name: n || 'Unknown caller', initials: n && !/^[+\d\s()-]+$/.test(n) ? initials(n) : '', video: r.video === true || r.video === 1 || r.video === 'true' };
  }
  // A call that is going on (its End button is on screen), as the Windows helper reports it: who it is with and which window it lives in.
  function normalizeCall(c) {
    if (!c || typeof c !== 'object') return null;
    const r = normalizeRing(c); if (!r) return null;
    return { id: r.id, exe: r.exe, label: r.label, color: r.color, name: c.name && r.name !== 'Unknown caller' ? r.name : '', initials: r.initials, video: r.video };
  }
  // The call timer, like the iPhone's: 0:07, 12:05, 1:02:09
  function fmtCallTime(ms) {
    const s = Math.max(0, Math.floor((+ms || 0) / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), ss = String(s % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
  }
  // The four newest files shown as the Tray preview (newest first), plus how many more there are.
  function trayPreview(list, n = 4) { const a = Array.isArray(list) ? list : []; return { shown: a.slice(0, n), more: Math.max(0, a.length - n) }; }

  /* ---------- tray ---------- */
  function validItem(it) {
    return it && (it.kind === 'file' || it.kind === 'link') && typeof it.name === 'string' && typeof it.value === 'string' && it.value.length > 0 && it.value.length < 2000;
  }
  // Returns the same array when nothing changed (duplicate, invalid or tray full).
  function addToTray(list, item, max = TRAY_MAX) {
    if (!validItem(item) || list.length >= max || list.some(t => t.value === item.value)) return list;
    return [{ kind: item.kind, name: item.name.slice(0, 300), value: item.value, pinned: !!item.pinned }, ...list];
  }
  function cleanTray(list) {
    if (!Array.isArray(list)) return null;
    let out = [];
    for (const it of list.slice(0, TRAY_MAX)) out = out.length < TRAY_MAX && validItem(it) && !out.some(t => t.value === it.value) ? [...out, { kind: it.kind, name: it.name.slice(0, 300), value: it.value, ...(it.pinned ? { pinned: true } : {}) }] : out;
    return out;
  }
  // Web links from whatever a drag carries: uri-list, Firefox x-moz-url, plain text lines, or an HTML snippet.
  function extractLinks({ uriList = '', mozUrl = '', plain = '', html = '' } = {}) {
    const found = new Map(), add = (u, title) => { u = (u || '').trim(); if (isSafeUrl(u) && !found.has(u) && found.size < TRAY_MAX) found.set(u, (title || '').trim()); };
    String(uriList).split(/\r?\n/).forEach(l => { if (l && l[0] !== '#') add(l); });
    const moz = String(mozUrl).split(/\r?\n/); for (let i = 0; i < moz.length; i += 2) add(moz[i], moz[i + 1]);
    String(plain).split(/\r?\n/).forEach(l => add(l));
    if (!found.size) { const m = /href\s*=\s*["'](https?:[^"']+)["']/i.exec(String(html)); if (m) add(m[1]); }
    return [...found].map(([url, title]) => ({ url, title }));
  }

  /* ---------- timer sync between screens ---------- */
  function cleanTimer(t) {
    if (!t || typeof t !== 'object' || !['timer', 'pomo', 'stop'].includes(t.mode) || !['focus', 'break'].includes(t.phase)) return null;
    const n = [t.base, t.startedAt, t.target];
    if (!n.every(x => typeof x === 'number' && isFinite(x) && x >= 0)) return null;
    return { mode: t.mode, running: !!t.running, base: t.base, startedAt: t.startedAt, target: Math.min(t.target, 24 * 3600e3), phase: t.phase };
  }

  /* ---------- calendar and reminders feeds (.ics) ---------- */
  // webcal:// is just https:// for calendars. Anything that isn't https is refused.
  function calUrl(u) {
    try { const x = new URL(String(u).trim().replace(/^webcal:/i, 'https:')); return x.protocol === 'https:' && x.hostname.includes('.') && !x.username && !x.password && x.href.length < 1000 ? x.href : null; } catch { return null; }
  }
  function cleanCalSources(list) {
    if (!Array.isArray(list)) return [];
    const seen = new Set(), out = [];
    for (const s of list.slice(0, 8)) {
      if (!s || typeof s.id !== 'string' || (s.kind !== 'url' && s.kind !== 'file') || typeof s.value !== 'string' || !s.value || seen.has(s.id)) continue;
      if (s.kind === 'url' && !calUrl(s.value)) continue;
      seen.add(s.id); out.push({ id: s.id.slice(0, 40), kind: s.kind, value: s.value.slice(0, 1000), name: String(s.name || '').slice(0, 60) });
    }
    return out;
  }
  const icsUnescape = v => String(v).replace(/\\([nN,;\\])/g, (_, c) => (c === 'n' || c === 'N' ? '\n' : c));
  const DAY = 864e5, WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  const fmtCache = {};
  function tzOffset(ts, tz) {
    const p = {}, f = fmtCache[tz] || (fmtCache[tz] = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }));
    f.formatToParts(new Date(ts)).forEach(x => { p[x.type] = +x.value; });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ts / 1000) * 1000;
  }
  // Wall-clock time in a named zone -> UTC milliseconds. Unknown zone names (Windows-style ones) throw, and the caller falls back to local time.
  function zonedToUtc(y, mo, d, h, mi, s, tz) {
    const guess = Date.UTC(y, mo, d, h, mi, s), t = guess - tzOffset(guess, tz);
    return guess - tzOffset(t, tz);
  }
  // "20260315T093000Z" / "20260315T093000" (+TZID) / "20260315" -> { y, mo, d, h, mi, s, mode: 'utc'|'zone'|'local', tz, allDay }
  function icsDate(val, params) {
    const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(String(val).trim());
    if (!m) return null;
    const allDay = !m[4];
    const o = { y: +m[1], mo: +m[2] - 1, d: +m[3], h: +(m[4] || 0), mi: +(m[5] || 0), s: +(m[6] || 0), allDay, mode: m[7] ? 'utc' : 'local', tz: null };
    const tz = params && params.TZID;
    if (!m[7] && !allDay && tz) { try { zonedToUtc(o.y, o.mo, o.d, o.h, o.mi, o.s, tz); o.mode = 'zone'; o.tz = tz; } catch {} }
    return o;
  }
  // The instant for a wall-clock date in the same "mode" as the series' first date.
  const instant = (o, y, mo, d) => o.mode === 'utc' ? Date.UTC(y, mo, d, o.h, o.mi, o.s) : o.mode === 'zone' ? zonedToUtc(y, mo, d, o.h, o.mi, o.s, o.tz) : new Date(y, mo, d, o.h, o.mi, o.s).getTime();
  function icsDuration(v) {
    const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(v).trim());
    return m ? (m[1] === '-' ? -1 : 1) * ((+(m[2] || 0)) * 7 * DAY + (+(m[3] || 0)) * DAY + (+(m[4] || 0)) * 36e5 + (+(m[5] || 0)) * 6e4 + (+(m[6] || 0)) * 1e3) : null;
  }
  function parseRule(v) {
    const r = {}; String(v).split(';').forEach(p => { const i = p.indexOf('='); if (i > 0) r[p.slice(0, i).toUpperCase()] = p.slice(i + 1); });
    if (!['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY'].includes(r.FREQ)) return null;
    return { freq: r.FREQ, interval: Math.max(1, +r.INTERVAL || 1), count: r.COUNT ? +r.COUNT : 0, until: r.UNTIL ? icsDate(r.UNTIL) : null,
      byday: (r.BYDAY || '').split(',').map(x => /^([+-]?\d{1,2})?(SU|MO|TU|WE|TH|FR|SA)$/.exec(x.trim())).filter(Boolean).map(m => ({ n: m[1] ? +m[1] : 0, wd: WD.indexOf(m[2]) })),
      bymonthday: (r.BYMONTHDAY || '').split(',').filter(Boolean).map(Number), bymonth: (r.BYMONTH || '').split(',').filter(Boolean).map(Number) };
  }
  // Does calendar day (y, mo, d) belong to the series that starts on `st`?
  function ruleHits(r, st, y, mo, d) {
    const day = Date.UTC(y, mo, d), s0 = Date.UTC(st.y, st.mo, st.d), wd = new Date(day).getUTCDay();
    if (day < s0) return false;
    if (r.bymonth.length && !r.bymonth.includes(mo + 1)) return false;
    const nth = Math.ceil(d / 7), last = -Math.ceil((new Date(Date.UTC(y, mo + 1, 0)).getUTCDate() - d + 1) / 7);
    const dayOk = r.byday.length ? r.byday.some(b => b.wd === wd && (!b.n || (r.freq === 'MONTHLY' || r.freq === 'YEARLY') && (b.n === nth || b.n === last))) : null;
    const mdOk = r.bymonthday.length ? r.bymonthday.some(x => x === d || (x < 0 && x === d - new Date(Date.UTC(y, mo + 1, 0)).getUTCDate() - 1)) : null;
    if (r.freq === 'DAILY') return Math.round((day - s0) / DAY) % r.interval === 0 && dayOk !== false && mdOk !== false;
    if (r.freq === 'WEEKLY') {
      const ws = n => n - ((new Date(n).getUTCDay() + 6) % 7) * DAY; // Monday of that week
      return Math.round((ws(day) - ws(s0)) / (7 * DAY)) % r.interval === 0 && (dayOk === null ? wd === new Date(s0).getUTCDay() : dayOk);
    }
    const sel = dayOk !== null || mdOk !== null, match = sel ? (dayOk === null || dayOk) && (mdOk === null || mdOk) : d === st.d;
    if (r.freq === 'MONTHLY') return ((y - st.y) * 12 + mo - st.mo) % r.interval === 0 && match;
    return (y - st.y) % r.interval === 0 && (sel || r.bymonth.length ? true : mo === st.mo) && match;
  }
  // Reads VEVENTs (with simple repeats) and open VTODOs (reminders) that fall in [from, to]. Never throws on odd input.
  function parseICS(text, { from = Date.now() - DAY, to = Date.now() + 60 * DAY, max = 1500, sourceId = 'x' } = {}) {
    const lines = String(text || '').replace(/\r?\n[ \t]/g, '').split(/\r?\n/);
    const comps = []; let cur = null, name = '';
    for (const line of lines) {
      if (/^BEGIN:(VEVENT|VTODO)$/i.test(line)) { cur = { type: line.slice(6).toUpperCase(), p: {} }; continue; }
      if (/^END:(VEVENT|VTODO)$/i.test(line)) { if (cur) comps.push(cur); cur = null; continue; }
      const i = line.indexOf(':'); if (i < 1) continue;
      const parts = line.slice(0, i).split(';'), key = parts[0].toUpperCase(), params = {};
      parts.slice(1).forEach(x => { const j = x.indexOf('='); if (j > 0) params[x.slice(0, j).toUpperCase()] = x.slice(j + 1).replace(/^"|"$/g, ''); });
      const value = line.slice(i + 1);
      if (!cur) { if (key === 'X-WR-CALNAME' && !name) name = icsUnescape(value).slice(0, 60); continue; }
      (cur.p[key] = cur.p[key] || []).push({ params, value });
    }
    const first = (c, k) => (c.p[k] && c.p[k][0]) || null;
    const when = o => o && o.mode !== undefined ? instant(o, o.y, o.mo, o.d) : null;
    const overridden = new Set(); // "uid|original start" for instances that were moved or edited
    comps.forEach(c => { const rid = first(c, 'RECURRENCE-ID'), uid = first(c, 'UID'); if (rid && uid) { const o = icsDate(rid.value, rid.params); if (o) overridden.add(uid.value + '|' + when(o)); } });
    const out = [];
    for (const c of comps) {
      if (out.length >= max) break;
      const sum = first(c, 'SUMMARY'), uid = (first(c, 'UID') || {}).value || String(out.length), title = (sum ? icsUnescape(sum.value) : '').trim().slice(0, 80) || 'Untitled';
      if (c.type === 'VTODO') {
        const done = first(c, 'COMPLETED') || /^(COMPLETED|CANCELLED)$/i.test((first(c, 'STATUS') || {}).value || '') || +(first(c, 'PERCENT-COMPLETE') || {}).value === 100;
        const due = first(c, 'DUE') || first(c, 'DTSTART'), o = due && icsDate(due.value, due.params), at = o && when(o);
        if (!done && at != null && at >= from - 7 * DAY && at <= to) out.push({ id: `${sourceId}:${uid}:${at}`, title, at, end: at, allDay: o.allDay, kind: 'todo' });
        continue;
      }
      const ds = first(c, 'DTSTART'), s = ds && icsDate(ds.value, ds.params); if (!s) continue;
      const t0 = when(s), de = first(c, 'DTEND'), dur = first(c, 'DURATION'), e = de && icsDate(de.value, de.params);
      let len = e ? when(e) - t0 : dur ? icsDuration(dur.value) : s.allDay ? DAY : 0; if (!(len >= 0)) len = 0;
      const meetRaw = [first(c, 'X-GOOGLE-CONFERENCE'), first(c, 'URL'), first(c, 'LOCATION'), first(c, 'DESCRIPTION')].filter(Boolean).map(x => icsUnescape(x.value)).join(' ');
      const meetingUrl = extractMeetingUrl(meetRaw);
      const push = at => { if (at + len >= from && at <= to && out.length < max) out.push({ id: `${sourceId}:${uid}:${at}`, title, at, end: at + len, allDay: s.allDay, kind: 'event', ...(meetingUrl ? { meetingUrl } : {}) }); };
      const rr = first(c, 'RRULE'), rule = rr && parseRule(rr.value);
      if (!rule || first(c, 'RECURRENCE-ID')) { push(t0); continue; }
      const ex = new Set(); (c.p.EXDATE || []).forEach(x => String(x.value).split(',').forEach(v => { const o = icsDate(v, x.params); if (o) ex.add(instant(s, o.y, o.mo, o.d)); }));
      const until = rule.until ? (rule.until.allDay ? Date.UTC(rule.until.y, rule.until.mo, rule.until.d) + DAY - 1 : when(rule.until)) : Infinity;
      let n = 0, day = new Date(Date.UTC(s.y, s.mo, s.d)).getTime();
      for (let guard = 0; guard < 40000 && n < (rule.count || Infinity); guard++, day += DAY) {
        const dd = new Date(day), y = dd.getUTCFullYear(), mo = dd.getUTCMonth(), d = dd.getUTCDate();
        if (day - len > to + 2 * DAY) break;
        if (!ruleHits(rule, s, y, mo, d)) continue;
        const at = instant(s, y, mo, d); if (at > until) break;
        n++;
        if (!ex.has(at) && !overridden.has(uid + '|' + at)) push(at);
      }
    }
    return { name, events: out.sort((a, b) => a.at - b.at) };
  }


  /* ---------- music: which apps, lyrics, marquee ---------- */
  // "Only these apps": keeps videos in a browser out of the music view.
  function filterSessions(sessions, mode, apps) {
    if (mode !== 'only') return sessions || [];
    const want = new Set((apps || []).map(a => String(a).toLowerCase()));
    return (sessions || []).filter(s => want.has(String(s.app).toLowerCase()));
  }
  // LRC ("[01:23.45] line") -> [{ t: seconds, text }] sorted. Tolerates several stamps per line, offsets, and junk.
  function parseLRC(text) {
    const out = []; let off = 0;
    String(text || '').split(/\r?\n/).forEach(line => {
      const o = /^\[offset:\s*(-?\d+)\]/i.exec(line); if (o) { off = +o[1] / 1000; return; }
      const stamps = [...line.matchAll(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/g)]; if (!stamps.length) return;
      const lyric = line.replace(/\[[^\]]*\]/g, '').trim().slice(0, 160);
      stamps.forEach(m => out.push({ t: +m[1] * 60 + +m[2] + (m[3] ? +('0.' + m[3]) : 0) + off, text: lyric }));
    });
    return out.filter(x => isFinite(x.t)).sort((a, b) => a.t - b.t).slice(0, 2000);
  }
  // The line being sung at `pos` seconds ('' before the first line or during a gap marked with an empty line).
  function lyricAt(lines, pos) {
    if (!Array.isArray(lines) || !lines.length || !(pos >= 0)) return '';
    let lo = 0, hi = lines.length - 1, ans = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (lines[mid].t <= pos) { ans = mid; lo = mid + 1; } else hi = mid - 1; }
    return ans < 0 ? '' : lines[ans].text;
  }
  const lyricKey = s => s && s.title ? [s.artist, s.title, Math.round(s.end || 0)].join('|').toLowerCase().slice(0, 200) : '';

  /* ---------- downloads in progress ---------- */
  // Browsers write to a partial file (.crdownload, .part, ...) that grows until the download ends. We only see its size, so we show size and speed.
  const PARTIAL = /\.(crdownload|opdownload|part|download|partial)$/i;
  const isPartial = n => PARTIAL.test(n) && !/^(\.|~\$)/.test(n);
  // prev: Map name -> { size, at, speed }. current: [{ name, size }]. Returns the list to show; mutates prev.
  function dlUpdate(prev, current, now) {
    const seen = new Set(), list = [];
    for (const c of current) {
      if (!isPartial(c.name) || !(c.size >= 0)) continue;
      seen.add(c.name); const p = prev.get(c.name);
      let speed = p ? p.speed : 0;
      if (p && now > p.at) { const inst = Math.max(0, (c.size - p.size) / ((now - p.at) / 1000)); speed = p.speed ? p.speed * 0.5 + inst * 0.5 : inst; }
      prev.set(c.name, { size: c.size, at: now, speed });
      list.push({ name: c.name, label: c.name.replace(PARTIAL, '').replace(/^Unconfirmed \d+$/, 'Download'), size: c.size, speed: Math.round(speed) });
    }
    for (const k of [...prev.keys()]) if (!seen.has(k)) prev.delete(k);
    return list.slice(0, 4);
  }
  const fmtBytes = b => !isFinite(b) || b < 0 ? '0 KB' : b >= 1e9 ? (b / 1e9).toFixed(2) + ' GB' : b >= 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';

  /* ---------- clipboard pins ---------- */
  function cleanPins(list) {
    return [...new Set((Array.isArray(list) ? list : []).filter(t => typeof t === 'string' && t.trim() && t.length <= 2000))].slice(0, 20);
  }
  function togglePin(pins, text) {
    if (typeof text !== 'string' || !text.trim() || text.length > 2000) return pins;
    return pins.includes(text) ? pins.filter(p => p !== text) : pins.length >= 20 ? pins : [text, ...pins];
  }
  // Search as you type; Return copies the first match.
  const searchClips = (list, q) => { q = String(q || '').trim().toLowerCase(); return q ? list.filter(t => t.toLowerCase().includes(q)) : list; };

  function extractMeetingUrl(text) {
    const m = /https:\/\/(?:[\w-]+\.)?(?:zoom\.us\/[jw]\/[^\s<>"')\]]+|teams\.(?:microsoft|live)\.com\/l\/meetup-join\/[^\s<>"')\]]+|meet\.google\.com\/[a-z]{3}-[a-z]{4}-[a-z]{3}[^\s<>"')\]]*|[\w-]+\.webex\.com\/(?:meet|join)\/[^\s<>"')\]]+|meet\.jit\.si\/[^\s<>"')\]]+|whereby\.com\/[^\s<>"')\]]+)/i.exec(String(text || ''));
    return m && isSafeUrl(m[0]) ? m[0].slice(0, 500) : '';
  }

  // Minimal pure-JS PDF 1.4 builder for JPEG-encoded pages: [{ width, height, jpeg }] -> Buffer
  function imagesToPdf(images) {
    const items = (Array.isArray(images) ? images : []).filter(x => x && x.width > 0 && x.height > 0 && x.jpeg && x.jpeg.length);
    if (!items.length) return null;
    const chunks = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary')], offs = [0];
    let pos = chunks[0].length;
    const pushObj = (id, parts) => {
      offs[id] = pos;
      const head = Buffer.from(`${id} 0 obj\n`, 'latin1'), tail = Buffer.from('\nendobj\n', 'latin1');
      const body = parts.map(p => Buffer.isBuffer(p) ? p : Buffer.from(p, 'latin1'));
      for (const b of [head, ...body, tail]) { chunks.push(b); pos += b.length; }
    };
    const kids = items.map((_, i) => `${3 + i * 3} 0 R`).join(' ');
    pushObj(1, ['<</Type/Catalog/Pages 2 0 R>>']);
    pushObj(2, [`<</Type/Pages/Kids[${kids}]/Count ${items.length}>>`]);
    items.forEach((im, i) => {
      const pId = 3 + i * 3, cId = pId + 1, xId = pId + 2;
      const w = Math.round(im.width), h = Math.round(im.height);
      const stream = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
      pushObj(pId, [`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${w} ${h}]/Resources<</XObject<</Im0 ${xId} 0 R>>>>/Contents ${cId} 0 R>>`]);
      pushObj(cId, [`<</Length ${stream.length}>>\nstream\n${stream}\nendstream`]);
      pushObj(xId, [`<</Type/XObject/Subtype/Image/Width ${w}/Height ${h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${im.jpeg.length}>>\nstream\n`, im.jpeg, '\nendstream']);
    });
    const xrefPos = pos;
    let xref = `xref\n0 ${offs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < offs.length; i++) xref += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
    xref += `trailer\n<</Size ${offs.length}/Root 1 0 R>>\nstartxref\n${xrefPos}\n%%EOF\n`;
    chunks.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(chunks);
  }

  function weatherLabel(code, isDay = 1) {
    const c = +code;
    if (c === 0) return { cond: isDay === 0 ? 'Clear night' : 'Clear sky', icon: isDay === 0 ? 'moon' : 'sun' };
    if (c === 1 || c === 2) return { cond: 'Partly cloudy', icon: 'partly' };
    if (c === 3) return { cond: 'Overcast', icon: 'cloud' };
    if (c === 45 || c === 48) return { cond: 'Fog', icon: 'fog' };
    if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) return { cond: 'Rain', icon: 'rain' };
    if ((c >= 71 && c <= 77) || c === 85 || c === 86) return { cond: 'Snow', icon: 'snow' };
    if (c >= 95 && c <= 99) return { cond: 'Thunderstorm', icon: 'storm' };
    return { cond: 'Clear sky', icon: isDay === 0 ? 'moon' : 'sun' };
  }

  function greetingFor(hour) {
    const h = ((+hour || 0) % 24 + 24) % 24;
    if (h >= 5 && h < 12) return { text: 'Good morning', icon: 'sun' };
    if (h >= 12 && h < 17) return { text: 'Good afternoon', icon: 'sun' };
    if (h >= 17 && h < 21) return { text: 'Good evening', icon: 'moon' };
    return { text: 'Good night', icon: 'moon' };
  }

  const API = { WIDE, NAV_IDS, filterSessions, parseLRC, lyricAt, lyricKey, isPartial, dlUpdate, fmtBytes, cleanPins, togglePin, searchClips, fmtRate, statsLines, newDevices, callLabel, callBrand, normalizeCall, initials, normalizeRing, fmtCallTime, trayPreview, DIMS, COLLAPSED, HOT, PAD, TRAY_MAX, calUrl, cleanCalSources, parseICS, extractMeetingUrl, imagesToPdf, weatherLabel, greetingFor, DEFAULTS, cpuPercent, pushClip, windowBounds, shapeHit, inHotZone, isSafeUrl, cleanSettings, displayLabels, appName, normalizeMedia, pickSession, mediaCmdLine, addToTray, cleanTray, extractLinks, cleanTimer };
  if (typeof module === 'object' && module.exports) module.exports = API; else window.IslandLib = API;
})();
