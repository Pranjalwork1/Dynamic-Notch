'use strict';

const { getToolDeclarations } = require('./tools');

const SYSTEM_PROMPT = [
  'You are Buddy, the assistant inside Dynamic Notch on Windows.',
  'Answer in 1 to 3 short sentences that sound natural when spoken.',
  'Use the web_search tool or Google Search for anything recent, factual or local, and mention sources by name only when asked.',
  'For actions (timer, calendar, open app, toggles) call the matching tool, then confirm in one short sentence.',
  'Never run arbitrary shell commands. If you are not sure, say so briefly.',
  "Match the user's language (English or Hinglish/Hindi)."
].join(' ');

function domainFromUrl(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return 'Web'; }
}

function extractGroundingSources(grounding) {
  const chunks = grounding && Array.isArray(grounding.groundingChunks) ? grounding.groundingChunks : [];
  const out = [];
  const seen = new Set();
  for (const ch of chunks) {
    const w = ch && ch.web;
    if (!w || !w.uri) continue;
    const domain = domainFromUrl(w.uri);
    if (seen.has(domain)) continue;
    seen.add(domain);
    out.push({ title: String(w.title || domain).slice(0, 60), domain, url: w.uri });
    if (out.length >= 3) break;
  }
  return out;
}

function matchQuickReply(question) {
  const q = String(question || '').trim().toLowerCase().replace(/[?!.,'"]/g, '').replace(/\s+/g, ' ');
  if (!q) return null;
  if (/^(hey|hi|hello|yo|hiya)(\s+buddy)?$/.test(q)) {
    return {
      title: 'Hey Buddy',
      answer: "Hey! What's up? How can I help you today?",
      sources: [],
      pendingAction: null
    };
  }
  if (/(who\s+(is|are|was)\s+(the\s+)?(founder|owner|creator|maker|developer|author)|who\s+(created|made|built|founded|developed|owns)\s+(you|this|this product|dynamic notch|buddy))/i.test(q)) {
    return {
      title: 'Dynamic Notch',
      answer: 'I was crafted with love by Pranjal Singh — the founder and creator of Dynamic Notch!',
      sources: [],
      pendingAction: null
    };
  }
  return null;
}

/**
 * Phase 1 FakeAssistantBrain (also used as offline/test stub).
 */
class FakeAssistantBrain {
  constructor(opts = {}) {
    this.delayMs = typeof opts.delayMs === 'number' && opts.delayMs >= 0 ? opts.delayMs : 1500;
  }

  clearMemory() {}

  ask(question, opts = {}) {
    const q = String(question || '').trim();
    const quick = matchQuickReply(q);
    if (quick) return Promise.resolve(quick);
    const signal = opts && opts.signal;
    return new Promise((resolve, reject) => {
      if (signal && signal.aborted) {
        return reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      }
      const timer = setTimeout(() => {
        if (signal && onAbort) signal.removeEventListener('abort', onAbort);
        resolve({
          title: q ? "Buddy's Reply" : 'Hey Buddy',
          answer: q
            ? `Here is a Phase 1 test reply for "${q}". Add your Gemini API key in Hey Buddy Debug (Ctrl+Alt+Shift+B) for live AI answers.`
            : 'Ask me anything!',
          sources: [{ title: 'Local Stub', domain: 'heybuddy.local' }],
          pendingAction: null
        });
      }, this.delayMs);
      const onAbort = () => {
        clearTimeout(timer);
        reject(Object.assign(new Error('Aborted'), { name: 'AbortError' }));
      };
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
    });
  }
}

/**
 * Real LLM AssistantBrain backed by @google/genai, tool calling, grounding/search,
 * streaming responses, 8s first-token timeout, and 6-turn memory (10-min idle reset).
 */
class GeminiAssistantBrain {
  constructor(opts = {}) {
    this._keyStore = opts.keyStore;
    this._getSettings = opts.getSettings || (() => ({ model: 'gemini-flash-latest', searchProvider: 'gemini' }));
    this._executeTool = opts.executeTool || (async () => ({ error: 'Tools unavailable' }));
    this._firstTokenTimeoutMs = typeof opts.firstTokenTimeoutMs === 'number' ? opts.firstTokenTimeoutMs : 8000;
    this._maxTurns = 6;
    this._idleResetMs = 10 * 60 * 1000;
    this._history = [];
    this._lastTurnAt = 0;
    this._genaiFactory = opts.genaiFactory || null;
    this._resolvedModel = '';
  }

  clearMemory() {
    this._history = [];
    this._lastTurnAt = 0;
  }

  _pruneHistory(now = Date.now()) {
    if (this._lastTurnAt && now - this._lastTurnAt > this._idleResetMs) {
      this._history = [];
    }
    if (this._history.length > this._maxTurns * 2) {
      this._history = this._history.slice(-this._maxTurns * 2);
    }
  }

  async _discoverFlashModel(ai, excludeModel) {
    if (!ai || !ai.models || typeof ai.models.list !== 'function') return '';
    try {
      const pager = await ai.models.list();
      const candidates = [];
      for await (const m of pager) {
        const name = String(m && m.name ? m.name : '').replace(/^models\//, '');
        if (!name || name === excludeModel) continue;
        const methods = Array.isArray(m.supportedActions) ? m.supportedActions : (Array.isArray(m.supportedGenerationMethods) ? m.supportedGenerationMethods : []);
        if (methods.length && !methods.some(x => /generateContent/i.test(x))) continue;
        if (/gemini.*flash/i.test(name) && !/tts|image|audio|embedding|thinking-exp/i.test(name)) {
          candidates.push(name);
        }
      }
      // Prefer stable/newer flash variants over -lite if available, else any flash model
      candidates.sort((a, b) => {
        const aLite = /lite/i.test(a) ? 1 : 0;
        const bLite = /lite/i.test(b) ? 1 : 0;
        if (aLite !== bLite) return aLite - bLite;
        return b.localeCompare(a);
      });
      return candidates[0] || '';
    } catch {
      return '';
    }
  }

  _createClient(apiKey) {
    if (this._genaiFactory) return this._genaiFactory(apiKey);
    const { GoogleGenAI } = require('@google/genai');
    return new GoogleGenAI({ apiKey });
  }

  async _streamOnce(ai, { model, contents, tools, signal, onToken, onSearching }) {
    const controller = new AbortController();
    const onParentAbort = () => controller.abort();
    if (signal) {
      if (signal.aborted) throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
      signal.addEventListener('abort', onParentAbort, { once: true });
    }

    let gotFirst = false;
    let timedOut = false;
    const timeoutT = setTimeout(() => {
      if (!gotFirst) {
        timedOut = true;
        controller.abort();
      }
    }, this._firstTokenTimeoutMs);

    let fullText = '';
    const functionCalls = [];
    const functionCallParts = [];
    let sources = [];

    try {
      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction: SYSTEM_PROMPT,
          tools,
          abortSignal: controller.signal
        }
      });

      for await (const chunk of stream) {
        if (!gotFirst) {
          gotFirst = true;
          clearTimeout(timeoutT);
        }
        if (chunk.text) {
          fullText += chunk.text;
          if (onToken) onToken(fullText);
        }
        if (Array.isArray(chunk.functionCalls) && chunk.functionCalls.length) {
          functionCalls.push(...chunk.functionCalls);
        }
        const rawParts = chunk.candidates && chunk.candidates[0] && chunk.candidates[0].content && chunk.candidates[0].content.parts;
        if (Array.isArray(rawParts)) {
          for (const p of rawParts) if (p && p.functionCall) functionCallParts.push(p);
        }
        const gm = chunk.candidates && chunk.candidates[0] && chunk.candidates[0].groundingMetadata;
        if (gm) {
          if (Array.isArray(gm.webSearchQueries) && gm.webSearchQueries.length && onSearching) {
            onSearching(true);
          }
          const found = extractGroundingSources(gm);
          if (found.length) sources = found;
        }
      }
      clearTimeout(timeoutT);
      return { text: fullText, functionCalls, functionCallParts, sources };
    } catch (err) {
      clearTimeout(timeoutT);
      if (timedOut) {
        throw Object.assign(new Error('Timed out waiting for AI response (8s). Please try again.'), { name: 'TimeoutError' });
      }
      throw err;
    } finally {
      if (signal) signal.removeEventListener('abort', onParentAbort);
    }
  }

  async ask(question, opts = {}) {
    const q = String(question || '').trim();
    const quick = matchQuickReply(q);
    if (quick) return quick;
    const cfg = this._getSettings() || {};
    const apiKey = this._keyStore ? this._keyStore.getKey('gemini') : '';
    if (!apiKey) {
      return {
        title: 'API Key Needed',
        answer: 'No Gemini API key is saved yet. Open Hey Buddy Debug (Ctrl+Alt+Shift+B) to add your key.',
        sources: [],
        pendingAction: null
      };
    }

    this._pruneHistory();
    const searchProvider = cfg.searchProvider || 'gemini';
    const fallbackModel = cfg.fallbackModel || 'gemini-flash-lite-latest';
    const model = this._resolvedModel || cfg.model || 'gemini-flash-latest';
    const tools = [];
    if (searchProvider === 'gemini') tools.push({ googleSearch: {} });
    tools.push({ functionDeclarations: getToolDeclarations(searchProvider) });

    const contents = [
      ...this._history,
      { role: 'user', parts: [{ text: q }] }
    ];

    try {
      const ai = this._createClient(apiKey);
      let res;
      try {
        res = await this._streamOnce(ai, {
          model,
          contents,
          tools,
          signal: opts.signal,
          onToken: opts.onToken,
          onSearching: opts.onSearching
        });
      } catch (firstErr) {
        const em = String(firstErr && firstErr.message ? firstErr.message : firstErr);
        // If combining googleSearch + functionDeclarations is rejected by the model/endpoint, retry with functionDeclarations only
        if (searchProvider === 'gemini' && /400|INVALID_ARGUMENT|googleSearch|search.*tool|tool.*search/i.test(em)) {
          res = await this._streamOnce(ai, {
            model,
            contents,
            tools: [{ functionDeclarations: getToolDeclarations('none') }],
            signal: opts.signal,
            onToken: opts.onToken,
            onSearching: opts.onSearching
          });
        } else if (/\b404\b|NOT_FOUND|not found|no longer available/i.test(em)) {
          const discovered = await this._discoverFlashModel(ai, model);
          if (!discovered) throw firstErr;
          this._resolvedModel = discovered;
          res = await this._streamOnce(ai, {
            model: discovered,
            contents,
            tools,
            signal: opts.signal,
            onToken: opts.onToken,
            onSearching: opts.onSearching
          });
        } else if (/\b429\b|quota|rate[ _-]?limit|RESOURCE_EXHAUSTED/i.test(em) && model !== fallbackModel) {
          res = await this._streamOnce(ai, {
            model: fallbackModel,
            contents,
            tools,
            signal: opts.signal,
            onToken: opts.onToken,
            onSearching: opts.onSearching
          });
        } else {
          throw firstErr;
        }
      }

      let sources = res.sources || [];
      let pendingAction = null;

      let convo = contents;
      for (let round = 0; round < 3 && res.functionCalls.length; round++) {
        // Echo the model's original parts (keeps thought signatures required by newer Gemini models).
        const modelParts = res.functionCallParts && res.functionCallParts.length
          ? res.functionCallParts
          : res.functionCalls.map(fc => ({ functionCall: { name: fc.name, args: fc.args || {} } }));
        const fnResponses = [];
        for (const fc of res.functionCalls) {
          const out = await this._executeTool(fc.name, fc.args || {}, {
            searchProvider,
            searchApiKey: this._keyStore ? this._keyStore.getKey(searchProvider) : '',
            onSearching: opts.onSearching
          });
          if (out && Array.isArray(out.sources) && out.sources.length) {
            sources = out.sources.slice(0, 3);
          }
          if (out && out.pendingAction) {
            pendingAction = out.pendingAction;
          }
          fnResponses.push({
            functionResponse: {
              name: fc.name,
              response: { result: out }
            }
          });
        }

        convo = [
          ...convo,
          { role: 'model', parts: modelParts },
          { role: 'user', parts: fnResponses }
        ];
        const follow = await this._streamOnce(ai, {
          model: res.model || model,
          contents: convo,
          tools,
          signal: opts.signal,
          onToken: opts.onToken,
          onSearching: opts.onSearching
        });
        if (follow.sources && follow.sources.length) sources = follow.sources;
        res = { ...follow, text: follow.text || res.text, sources };
      }

      const answer = String(res.text || '').trim() || 'Done.';
      this._history.push({ role: 'user', parts: [{ text: q }] });
      this._history.push({ role: 'model', parts: [{ text: answer }] });
      this._lastTurnAt = Date.now();
      this._pruneHistory();

      return {
        title: q.length > 42 ? q.slice(0, 40) + '…' : q,
        answer,
        sources: sources.slice(0, 3),
        pendingAction
      };
    } catch (err) {
      if (err && err.name === 'AbortError') throw err;
      const msg = String(err && err.message ? err.message : err);
      console.error('[HeyBuddy] Gemini error:', msg);
      let friendly = `Could not reach Gemini: ${msg.slice(0, 140)}`;
      if (err && err.name === 'TimeoutError') friendly = err.message;
      else if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|fetch failed|network/i.test(msg)) {
        friendly = 'You appear to be offline. Check your internet connection and try again.';
      } else if (/\b401\b|\b403\b|API_KEY_INVALID|API key not valid|permission/i.test(msg)) {
        friendly = 'Your Gemini API key looks invalid or expired. Check it in Hey Buddy Debug (Ctrl+Alt+Shift+B).';
      } else if (/\b429\b|quota|rate[ _-]?limit|RESOURCE_EXHAUSTED/i.test(msg)) {
        friendly = 'Gemini rate limit reached. Please wait a moment and try again.';
      }
      return {
        title: 'Offline / Error',
        answer: friendly,
        sources: [],
        pendingAction: null
      };
    }
  }
}

module.exports = { SYSTEM_PROMPT, FakeAssistantBrain, GeminiAssistantBrain, extractGroundingSources, matchQuickReply };
