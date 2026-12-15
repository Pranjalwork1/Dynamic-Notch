'use strict';

const L = require('../lib');

const TOOL_SCHEMAS = [
  {
    name: 'get_time',
    description: 'Get the current local date, time, day of week, and timezone.',
    parameters: { type: 'OBJECT', properties: {} }
  },
  {
    name: 'get_weather',
    description: 'Get current weather conditions and temperature, optionally for a specific city.',
    parameters: {
      type: 'OBJECT',
      properties: {
        city: { type: 'STRING', description: 'Optional city name; omit to use current location.' }
      }
    }
  },
  {
    name: 'set_timer',
    description: 'Start a countdown timer in Dynamic Notch for a given number of minutes.',
    parameters: {
      type: 'OBJECT',
      properties: {
        minutes: { type: 'NUMBER', description: 'Duration in minutes (1 to 180).' },
        label: { type: 'STRING', description: 'Optional short label for the timer.' }
      },
      required: ['minutes']
    }
  },
  {
    name: 'add_calendar_event',
    description: 'Add a reminder or calendar event to Dynamic Notch.',
    parameters: {
      type: 'OBJECT',
      properties: {
        title: { type: 'STRING', description: 'Short event title.' },
        datetime: { type: 'STRING', description: 'ISO 8601 date/time string or local time (optional).' }
      },
      required: ['title']
    }
  },
  {
    name: 'open_app',
    description: 'Open an installed Windows application by name.',
    parameters: {
      type: 'OBJECT',
      properties: {
        name: { type: 'STRING', description: 'Application name, e.g. Spotify, Notepad, Chrome.' }
      },
      required: ['name']
    }
  },
  {
    name: 'toggle_setting',
    description: 'Request toggling a Windows system setting (wifi, bluetooth, or mic_mute). Requires user confirmation.',
    parameters: {
      type: 'OBJECT',
      properties: {
        setting: { type: 'STRING', enum: ['wifi', 'bluetooth', 'mic_mute'], description: 'Which setting to toggle.' },
        state: { type: 'STRING', enum: ['on', 'off', 'toggle'], description: 'Desired state.' }
      },
      required: ['setting']
    }
  }
];

const WEB_SEARCH_SCHEMA = {
  name: 'web_search',
  description: 'Search the web for recent, factual, or local information.',
  parameters: {
    type: 'OBJECT',
    properties: {
      query: { type: 'STRING', description: 'Search query.' }
    },
    required: ['query']
  }
};

function getToolDeclarations(searchProvider) {
  if (searchProvider === 'tavily' || searchProvider === 'brave') {
    return [...TOOL_SCHEMAS, WEB_SEARCH_SCHEMA];
  }
  return TOOL_SCHEMAS;
}

function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Web'; }
}

async function runWebSearch(query, { provider, apiKey, fetchImpl = fetch }) {
  const q = String(query || '').trim();
  if (!q) return { results: [], sources: [], error: 'Empty search query.' };
  if (!apiKey) return { results: [], sources: [], error: `No ${provider} search API key configured.` };

  if (provider === 'tavily') {
    const r = await fetchImpl('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ api_key: apiKey, query: q, max_results: 3 })
    });
    if (!r.ok) return { results: [], sources: [], error: `Tavily search error (${r.status})` };
    const j = await r.json();
    const list = Array.isArray(j.results) ? j.results.slice(0, 3) : [];
    const sources = list.map(x => ({ title: String(x.title || '').slice(0, 60), domain: domainOf(x.url), url: x.url }));
    return { results: list.map(x => ({ title: x.title, url: x.url, content: x.content })), sources };
  }

  if (provider === 'brave') {
    const u = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(q)}&count=3`;
    const r = await fetchImpl(u, { headers: { 'X-Subscription-Token': apiKey, accept: 'application/json' } });
    if (!r.ok) return { results: [], sources: [], error: `Brave search error (${r.status})` };
    const j = await r.json();
    const list = (j.web && Array.isArray(j.web.results) ? j.web.results : []).slice(0, 3);
    const sources = list.map(x => ({ title: String(x.title || '').slice(0, 60), domain: domainOf(x.url), url: x.url }));
    return { results: list.map(x => ({ title: x.title, url: x.url, description: x.description })), sources };
  }

  return { results: [], sources: [] };
}

function createToolExecutor(deps = {}) {
  const fetchImpl = deps.fetchImpl || fetch;

  return async function executeTool(name, args = {}, ctx = {}) {
    if (name === 'get_time') {
      const now = new Date();
      return {
        localTime: now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        localDate: now.toLocaleDateString([], { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
      };
    }

    if (name === 'get_weather') {
      const city = args && typeof args.city === 'string' ? args.city.trim() : '';
      if (city) {
        try {
          const geo = await fetchImpl(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`);
          const gj = geo.ok ? await geo.json() : null;
          const loc = gj && gj.results && gj.results[0];
          if (!loc) return { error: `Could not find weather for ${city}.` };
          const wr = await fetchImpl(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code,is_day&timezone=auto`);
          const wj = wr.ok ? await wr.json() : null;
          const cur = (wj && wj.current) || {};
          const info = L.weatherLabel(cur.weather_code, cur.is_day);
          return { city: loc.name, tempC: Math.round(Number(cur.temperature_2m || 0)), condition: info.cond };
        } catch {
          return { error: 'Weather lookup failed (offline or unavailable).' };
        }
      }
      if (typeof deps.getWeather === 'function') return await deps.getWeather();
      return { error: 'Weather service not wired.' };
    }

    if (name === 'set_timer') {
      const min = Math.max(1, Math.min(180, Math.round(Number(args.minutes || 5))));
      const timer = L.cleanTimer({
        mode: 'timer',
        running: true,
        base: 0,
        startedAt: Date.now(),
        target: min * 60000,
        phase: 'focus'
      });
      if (typeof deps.onSetTimer === 'function' && timer) deps.onSetTimer(timer);
      return { ok: true, minutes: min, label: String(args.label || '') };
    }

    if (name === 'add_calendar_event') {
      const title = String(args.title || '').trim().slice(0, 120);
      if (!title) return { error: 'Event title is required.' };
      const at = args.datetime ? Date.parse(args.datetime) : Date.now() + 3600e3;
      const ev = { id: 'hb-' + Date.now(), title, at: Number.isFinite(at) ? at : Date.now() + 3600e3 };
      if (typeof deps.onAddEvent === 'function') deps.onAddEvent(ev);
      return { ok: true, event: ev };
    }

    if (name === 'open_app') {
      const q = String(args.name || '').trim().toLowerCase();
      if (!q) return { error: 'App name is required.' };
      if (typeof deps.openApp === 'function') return await deps.openApp(q);
      return { error: `App launcher unavailable for ${q}.` };
    }

    if (name === 'toggle_setting') {
      const setting = ['wifi', 'bluetooth', 'mic_mute'].includes(args.setting) ? args.setting : '';
      if (!setting) return { error: 'Unsupported setting.' };
      const state = ['on', 'off', 'toggle'].includes(args.state) ? args.state : 'toggle';
      const labels = { wifi: 'Toggle Wi-Fi', bluetooth: 'Toggle Bluetooth', mic_mute: 'Toggle Mic Mute' };
      return {
        needsConfirm: true,
        pendingAction: { setting, state, label: labels[setting] }
      };
    }

    if (name === 'web_search') {
      if (ctx.onSearching) ctx.onSearching(true);
      const res = await runWebSearch(args.query, {
        provider: ctx.searchProvider,
        apiKey: ctx.searchApiKey,
        fetchImpl
      });
      return res;
    }

    return { error: `Unknown tool: ${name}` };
  };
}

module.exports = { TOOL_SCHEMAS, WEB_SEARCH_SCHEMA, getToolDeclarations, createToolExecutor, runWebSearch };
