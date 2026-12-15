'use strict';

const assert = require('assert');
const path = require('path');
const os = require('os');
const fs = require('fs');
const { STATES, EVENTS, TRANSITIONS, AssistantStateMachine } = require('../HeyBuddy/stateMachine');
const { HEY_BUDDY_DEFAULTS, cleanHeyBuddySettings, computeCardBounds } = require('../HeyBuddy/settings');
const { FakeAssistantBrain, GeminiAssistantBrain, extractGroundingSources } = require('../HeyBuddy/brain');
const { KeyStore } = require('../HeyBuddy/keyStore');
const { createToolExecutor, getToolDeclarations } = require('../HeyBuddy/tools');
const { Vad } = require('../HeyBuddy/vad');
const { confidenceThreshold, sherpaParamsForSensitivity, SherpaWakeWordService } = require('../HeyBuddy/wakeWord');
const { extractCompleteSentences } = require('../HeyBuddy/tts');
const { createHeyBuddyController } = require('../HeyBuddy/controller');

// 1. Transition table completeness & valid transitions
assert.deepStrictEqual(Object.keys(TRANSITIONS).sort(), Object.values(STATES).sort());

const logged = [];
const sm = new AssistantStateMachine({ logger: msg => logged.push(msg) });
assert.strictEqual(sm.state, STATES.DISABLED);

// Illegal transitions from Disabled are logged & ignored
assert.strictEqual(sm.send(EVENTS.PTT), false);
assert.strictEqual(sm.state, STATES.DISABLED);
assert.strictEqual(logged.length, 1);

// Disabled -> Idle -> Listening -> Thinking -> Responding -> Idle
assert.strictEqual(sm.send(EVENTS.ENABLE), true);
assert.strictEqual(sm.state, STATES.IDLE);

assert.strictEqual(sm.send(EVENTS.PTT), true);
assert.strictEqual(sm.state, STATES.LISTENING);

assert.strictEqual(sm.send(EVENTS.SUBMIT_TEXT, { question: 'What is the weather?' }), true);
assert.strictEqual(sm.state, STATES.THINKING);
assert.strictEqual(sm.getSnapshot().question, 'What is the weather?');

// Illegal transition while Thinking
assert.strictEqual(sm.send(EVENTS.PTT), false);
assert.strictEqual(sm.state, STATES.THINKING);
assert.strictEqual(logged.length, 2);

assert.strictEqual(sm.send(EVENTS.ANSWER_READY, { title: 'Weather', answer: 'Sunny, 24C', sources: [{ title: 'Open-Meteo', domain: 'open-meteo.com' }], followUpMs: 6000 }), true);
assert.strictEqual(sm.state, STATES.RESPONDING);
assert.strictEqual(sm.getSnapshot().answer, 'Sunny, 24C');
assert.ok(sm.getSnapshot().followUpUntil > Date.now());

// Barge-in from Responding -> Listening via WAKE or CANCEL
assert.strictEqual(sm.send(EVENTS.WAKE), true);
assert.strictEqual(sm.state, STATES.LISTENING);

// Cancel from Listening -> Idle
assert.strictEqual(sm.send(EVENTS.CANCEL), true);
assert.strictEqual(sm.state, STATES.IDLE);

// Direct typed input from Idle -> Thinking -> Cancel -> Idle
assert.strictEqual(sm.send(EVENTS.SUBMIT_TEXT, { question: 'Hi' }), true);
assert.strictEqual(sm.state, STATES.THINKING);
assert.strictEqual(sm.send(EVENTS.CANCEL), true);
assert.strictEqual(sm.state, STATES.IDLE);

// Responding -> Dismiss -> Idle, then Disable -> Disabled
assert.strictEqual(sm.send(EVENTS.SUBMIT_TEXT, { question: 'Follow up' }), true);
assert.strictEqual(sm.send(EVENTS.FIRST_TOKEN, { answer: 'Streaming...' }), true);
assert.strictEqual(sm.state, STATES.RESPONDING);
assert.strictEqual(sm.send(EVENTS.DISMISS), true);
assert.strictEqual(sm.state, STATES.IDLE);
assert.strictEqual(sm.send(EVENTS.DISABLE), true);
assert.strictEqual(sm.state, STATES.DISABLED);

// 2. Settings defaults & sanitization
assert.strictEqual(HEY_BUDDY_DEFAULTS.enabled, false, 'Hey Buddy must be off by default');
const cleaned = cleanHeyBuddySettings({ enabled: 1, wakeSensitivity: 99, style: 'bad', searchProvider: 'nope' });
assert.strictEqual(cleaned.enabled, true);
assert.strictEqual(cleaned.wakeSensitivity, 1);
assert.strictEqual(cleaned.style, 'hybrid');
assert.strictEqual(cleaned.searchProvider, 'gemini');

// 3. FakeAssistantBrain delay & abort cancellation
(async () => {
  const brain = new FakeAssistantBrain({ delayMs: 40 });
  const r = await brain.ask('hello world');
  assert.ok(r.answer.includes('hello world'));
  assert.ok(Array.isArray(r.sources) && r.sources.length >= 1);

  const ac = new AbortController();
  const slowBrain = new FakeAssistantBrain({ delayMs: 1500 });
  const p = slowBrain.ask('cancel me', { signal: ac.signal });
  ac.abort();
  let aborted = false;
  try { await p; } catch (e) { aborted = e && e.name === 'AbortError'; }
  assert.strictEqual(aborted, true, 'FakeAssistantBrain respects AbortSignal');

  // 4. Top-right card bounds (1080p, second monitor, 150% DPI scaling)
  const b1 = computeCardBounds({ x: 0, y: 0, width: 1920, height: 1032 }, { contentHeight: 360 });
  assert.strictEqual(b1.width, 424);
  assert.ok(b1.x > 1920 / 2, 'card never covers screen center on 1080p');
  assert.strictEqual(b1.x + b1.width, 1920 - 4, 'card sits 16px from right edge (with 12px shadow pad)');
  assert.strictEqual(b1.y, 52, 'card sits below top notch row');

  const b2 = computeCardBounds({ x: 1920, y: 0, width: 2560, height: 1400 }, { contentHeight: 400 });
  assert.ok(b2.x > 1920 + 2560 / 2, 'card sits on second monitor top-right');

  const bDpi = computeCardBounds({ x: 0, y: 0, width: 1280, height: 680 }, { contentHeight: 900 });
  assert.ok(bDpi.height <= 680 - 72, '150% DPI workArea clamps card height');
  assert.ok(bDpi.x > 1280 / 2, '150% DPI card never covers screen center');

  // 5. Controller non-focus-stealing window behavior & Ctrl+Alt+B toggle
  const wins = [], ipcOn = {}, ipcHandle = {};
  class MockWin {
    constructor(o) {
      this.opts = o; this.focusable = !!o.focusable; this.visible = false; this.ignored = false; this.focused = 0; this.shownInactive = 0;
      this.webContents = { send() {} }; this.h = {}; wins.push(this);
    }
    setAlwaysOnTop() {} setIgnoreMouseEvents(v) { this.ignored = v; } setFocusable(v) { this.focusable = v; }
    setMenuBarVisibility() {} setBounds(b) { this.bounds = b; } loadFile() {}
    once(ev, f) { if (ev === 'ready-to-show') f(); } on(ev, f) { this.h[ev] = f; }
    showInactive() { this.visible = true; this.shownInactive++; } show() { this.visible = true; } hide() { this.visible = false; }
    focus() { this.focused++; } isVisible() { return this.visible; } isDestroyed() { return false; } destroy() {}
  }
  const ctrl = createHeyBuddyController({
    BrowserWindow: MockWin,
    stt: { start() {}, stop() {}, dispose() {} },
    wake: { start() {}, stop() {}, setSensitivity() {}, dispose() {} },
    tts: { setOnLevel() {}, resetStream() {}, pushStream() {}, stop() {}, dispose() {} },
    ipcMain: { on: (c, f) => { ipcOn[c] = f; }, handle: (c, f) => { ipcHandle[c] = f; } },
    screen: {
      getCursorScreenPoint: () => ({ x: 200, y: 200 }),
      getDisplayNearestPoint: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }),
      getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }],
      getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } })
    }
  });
  ctrl.registerIpc();
  ctrl.triggerPTT();
  const card = wins.find(w => w.opts.width === 424);
  assert.ok(card, 'card window created');
  assert.strictEqual(card.focusable, false, 'card opens non-focusable');
  assert.ok(card.shownInactive >= 1, 'card opens via showInactive');
  ipcOn['heybuddy-focus-input']();
  assert.strictEqual(card.focusable, true, 'clicking Ask Buddy makes card focusable');
  assert.strictEqual(card.focused, 1);
  ctrl.triggerPTT(); // toggle closed
  assert.strictEqual(ctrl.sm.state, STATES.IDLE);
  assert.strictEqual(card.focusable, false, 'closing card restores non-focusable state');
  ctrl.dispose();

  // 6. Vad: 900ms silence end-of-speech & 12s max utterance
  const vad = new Vad({ silenceMs: 900, maxUtteranceMs: 12000, threshold: 0.05 });
  vad.reset(1000);
  const loud = new Int16Array(1280).fill(8000);
  const quiet = new Int16Array(1280).fill(0);
  assert.ok(Vad.computeRms(loud) > 0.2, 'loud PCM16 frame has high RMS');
  assert.strictEqual(Vad.computeRms(quiet), 0, 'silent PCM16 frame has 0 RMS');
  assert.strictEqual(vad.process(loud, 1100).speaking, true);
  assert.strictEqual(vad.process(quiet, 1500).endOfSpeech, false, '400ms silence not yet endOfSpeech');
  assert.strictEqual(vad.process(quiet, 2000).endOfSpeech, true, '900ms silence triggers endOfSpeech');

  vad.reset(0);
  assert.strictEqual(vad.process(quiet, 12000).maxTimeout, true, '12s max utterance triggers maxTimeout');

  // 7. KeyStore with mock safeStorage
  const ksDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hb-ks-'));
  const ks = new KeyStore({
    filePath: path.join(ksDir, 'keys.json'),
    safeStorage: {
      isEncryptionAvailable: () => true,
      encryptString: s => Buffer.from('ENC:' + s, 'utf8'),
      decryptString: b => b.toString('utf8').replace(/^ENC:/, '')
    }
  });
  ks.setKey('gemini', 'AIzaTestSecretKey1234');
  assert.strictEqual(ks.getKey('gemini'), 'AIzaTestSecretKey1234');
  assert.strictEqual(ks.getMasked('gemini'), 'AIza••••1234');

  // 8. Tools & confirm chip
  let timerSet = null, evAdded = null;
  const execTool = createToolExecutor({ onSetTimer: t => { timerSet = t; }, onAddEvent: e => { evAdded = e; } });
  const tmRes = await execTool('set_timer', { minutes: 10, label: 'Tea' });
  assert.strictEqual(tmRes.ok, true);
  assert.strictEqual(timerSet.target, 600000);
  const calRes = await execTool('add_calendar_event', { title: 'Standup' });
  assert.strictEqual(calRes.ok, true);
  assert.strictEqual(evAdded.title, 'Standup');
  const togRes = await execTool('toggle_setting', { setting: 'mic_mute', state: 'toggle' });
  assert.strictEqual(togRes.needsConfirm, true);
  assert.strictEqual(togRes.pendingAction.setting, 'mic_mute');
  assert.ok(getToolDeclarations('tavily').some(t => t.name === 'web_search'));

  // 9. GeminiAssistantBrain: streaming, tool call, grounding sources, 6-turn memory, offline & timeout
  const sources = extractGroundingSources({
    groundingChunks: [
      { web: { uri: 'https://www.bbc.com/news', title: 'BBC' } },
      { web: { uri: 'https://www.bbc.com/sport', title: 'BBC Sport' } },
      { web: { uri: 'https://reuters.com/world', title: 'Reuters' } },
      { web: { uri: 'https://apnews.com/hub', title: 'AP' } },
      { web: { uri: 'https://npr.org/x', title: 'NPR' } }
    ]
  });
  assert.strictEqual(sources.length, 3, 'at most 3 unique domain sources');

  const noKeyBrain = new GeminiAssistantBrain({ keyStore: new KeyStore({ filePath: path.join(ksDir, 'empty.json') }) });
  const noKeyRes = await noKeyBrain.ask('what is quantum physics?');
  assert.ok(/API key/i.test(noKeyRes.answer));

  const tokens = [];
  const mockBrain = new GeminiAssistantBrain({
    keyStore: ks,
    executeTool: execTool,
    firstTokenTimeoutMs: 500,
    genaiFactory: () => ({
      models: {
        generateContentStream: async ({ contents }) => {
          const last = contents[contents.length - 1];
          if (last.role === 'user' && last.parts[0].text === 'mute mic') {
            return (async function* () {
              yield { functionCalls: [{ name: 'toggle_setting', args: { setting: 'mic_mute' } }] };
            })();
          }
          if (last.role === 'user' && last.parts[0].functionResponse) {
            return (async function* () { yield { text: 'Tap confirm to mute your mic.' }; })();
          }
          return (async function* () {
            yield { text: 'Hello ' };
            yield { text: 'from Gemini!' };
          })();
        }
      }
    })
  });
  const r1 = await mockBrain.ask('tell me a joke', { onToken: t => tokens.push(t) });
  assert.strictEqual(r1.answer, 'Hello from Gemini!');
  assert.deepStrictEqual(tokens, ['Hello ', 'Hello from Gemini!']);

  const rTool = await mockBrain.ask('mute mic');
  assert.strictEqual(rTool.pendingAction.setting, 'mic_mute');

  for (let i = 0; i < 8; i++) await mockBrain.ask('turn ' + i);
  assert.strictEqual(mockBrain._history.length, 12, '6-turn memory cap (6 user + 6 model)');

  // 10-min idle reset
  mockBrain._lastTurnAt = Date.now() - 11 * 60 * 1000;
  mockBrain._pruneHistory();
  assert.strictEqual(mockBrain._history.length, 0, 'memory clears after 10 idle minutes');

  // Offline friendly error
  const offBrain = new GeminiAssistantBrain({
    keyStore: ks,
    genaiFactory: () => ({ models: { generateContentStream: async () => { throw new Error('fetch failed ENOTFOUND'); } } })
  });
  const offRes = await offBrain.ask('test offline');
  assert.ok(/offline/i.test(offRes.answer));

  // 404 model auto-discovery & no false rate-limit on 'generateContent'
  const discBrain = new GeminiAssistantBrain({
    keyStore: ks,
    genaiFactory: () => ({
      models: {
        list: async () => (async function* () {
          yield { name: 'models/gemini-2.5-flash-lite', supportedActions: ['generateContent'] };
        })(),
        generateContentStream: async ({ model }) => {
          if (model === 'gemini-flash-latest') throw new Error('404 NOT_FOUND for generateContent');
          return (async function* () { yield { text: 'Discovered ' + model }; })();
        }
      }
    })
  });
  const discRes = await discBrain.ask('discover');
  assert.strictEqual(discRes.answer, 'Discovered gemini-2.5-flash-lite');

  // Quick local replies (no Gemini call)
  const greetRes = await noKeyBrain.ask('Hey Buddy');
  assert.ok(/What's up/i.test(greetRes.answer));
  const founderRes = await noKeyBrain.ask('Who is the founder of Dynamic Notch?');
  assert.ok(/Pranjal Singh/.test(founderRes.answer));

  // 10. WakeWordService: confidenceThreshold, wake trigger, barge-in & false-trigger counter
  assert.strictEqual(confidenceThreshold(0), 0.7);
  assert.strictEqual(confidenceThreshold(0.5), 0.48);
  assert.strictEqual(confidenceThreshold(1), 0.25);
  assert.strictEqual(sherpaParamsForSensitivity(0.5).keywordsThreshold, 0.29);
  const sherpa = new SherpaWakeWordService();
  assert.strictEqual(sherpa.isAvailable(), true, 'sherpa-onnx KWS model is installed');
  sherpa.start({ sensitivity: 0.5 });
  assert.strictEqual(sherpa.acceptFrame(new Int16Array(1280)), false, 'silence does not wake');
  sherpa.dispose();

  let wakeCb = null, wakeStopped = 0;
  const wakeIpc = {}, wakeHandle = {};
  const wCtrl = createHeyBuddyController({
    BrowserWindow: MockWin,
    stt: { start() {}, stop() {}, dispose() {} },
    tts: { setOnLevel() {}, resetStream() {}, pushStream() {}, stop() {}, dispose() {} },
    wake: {
      start: ({ onWake }) => { wakeCb = onWake; },
      stop: () => { wakeStopped++; },
      setSensitivity() {},
      dispose() {}
    },
    ipcMain: { on: (c, f) => { wakeIpc[c] = f; }, handle: (c, f) => { wakeHandle[c] = f; } },
    screen: {
      getCursorScreenPoint: () => ({ x: 100, y: 100 }),
      getDisplayNearestPoint: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }),
      getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }],
      getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } })
    }
  });
  wCtrl.registerIpc();
  wCtrl.setUiConfig({ wakeEnabled: true });
  assert.strictEqual(wCtrl.sm.state, STATES.IDLE);
  assert.ok(typeof wakeCb === 'function', 'wake service started on Idle');
  wakeCb();
  assert.strictEqual(wCtrl.sm.state, STATES.LISTENING, 'wake word triggers Listening');
  assert.ok(wakeStopped >= 1, 'wake pauses while Listening');

  // Barge-in from Responding -> Listening
  wCtrl.forceState(STATES.RESPONDING);
  assert.strictEqual(wCtrl.sm.state, STATES.RESPONDING);
  wakeCb();
  assert.strictEqual(wCtrl.sm.state, STATES.LISTENING, 'wake word barges in during Responding');

  // False trigger counter
  wakeIpc['heybuddy-false-trigger']();
  const uiAfter = await wakeHandle['heybuddy-ui-get']();
  assert.strictEqual(uiAfter.falseTriggers, 1);
  wCtrl.dispose();

  // 11. TextToSpeech: sentence splitting, spoken-only default & barge-in
  const sp = extractCompleteSentences('First sentence. Second! Third part');
  assert.deepStrictEqual(sp.sentences, ['First sentence.', 'Second!']);
  assert.strictEqual(sp.rest, ' Third part');

  let ttsPushed = [], ttsStopped = 0;
  const ttsCtrl = createHeyBuddyController({
    BrowserWindow: MockWin,
    stt: { start() {}, stop() {}, dispose() {} },
    wake: { start() {}, stop() {}, setSensitivity() {}, dispose() {} },
    tts: {
      setOnLevel() {},
      resetStream() {},
      pushStream: (t, fin) => ttsPushed.push([t, fin]),
      stop: () => { ttsStopped++; },
      dispose() {}
    },
    ipcMain: { on() {}, handle() {} },
    screen: {
      getCursorScreenPoint: () => ({ x: 100, y: 100 }),
      getDisplayNearestPoint: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }),
      getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }],
      getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } })
    }
  });
  await ttsCtrl.submitText('Hey Buddy', { spoken: false });
  assert.strictEqual(ttsPushed.length, 0, 'typed question does not trigger TTS');
  await ttsCtrl.submitText('Hey Buddy', { spoken: true });
  assert.strictEqual(ttsPushed.length, 1, 'spoken question triggers TTS');
  assert.strictEqual(ttsPushed[0][1], true);
  const stopsBefore = ttsStopped;
  ttsCtrl.cancel();
  assert.ok(ttsStopped > stopsBefore, 'barge-in cancel stops TTS immediately');
  ttsCtrl.dispose();


  // 12. Wiring fixes: no plaintext keys, follow-up window, global Esc, empty-transcript timeout
  const plainKs = new KeyStore({ filePath: path.join(ksDir, 'plain.json'), safeStorage: { isEncryptionAvailable: () => false } });
  assert.strictEqual(plainKs.setKey('gemini', 'secret-key-value'), false, 'keys are never stored without OS encryption');
  assert.strictEqual(plainKs.getKey('gemini'), '');
  assert.ok(!fs.existsSync(path.join(ksDir, 'plain.json')), 'nothing written to disk');

  const mkScreen = () => ({
    getCursorScreenPoint: () => ({ x: 100, y: 100 }),
    getDisplayNearestPoint: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }),
    getAllDisplays: () => [{ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } }],
    getPrimaryDisplay: () => ({ id: 1, bounds: { x: 0, y: 0, width: 1920, height: 1080 }, workArea: { x: 0, y: 0, width: 1920, height: 1032 } })
  });
  const shortcuts = new Map();
  const fIpc = {};
  let ttsBusy = false;
  const fCtrl = createHeyBuddyController({
    BrowserWindow: MockWin,
    globalShortcut: { register: (k, f) => shortcuts.set(k, f), unregister: k => shortcuts.delete(k) },
    stt: { start() {}, stop() {}, dispose() {} },
    tts: { setOnLevel() {}, resetStream() {}, pushStream() {}, stop() {}, isBusy: () => ttsBusy, dispose() {} },
    wake: { start() {}, stop() {}, setSensitivity() {}, acceptFrame() { return false; }, dispose() {} },
    ipcMain: { on: (c, f) => { fIpc[c] = f; }, handle() {} },
    screen: mkScreen()
  });
  fCtrl.registerIpc();
  fCtrl.setUiConfig({ wakeEnabled: true });
  assert.ok(!shortcuts.has('Escape'), 'Esc not captured while idle');
  fCtrl.forceState(STATES.LISTENING);
  assert.ok(shortcuts.has('Escape'), 'Esc captured while active');
  shortcuts.get('Escape')();
  assert.strictEqual(fCtrl.sm.state, STATES.IDLE, 'Esc cancels Listening');
  assert.ok(!shortcuts.has('Escape'), 'Esc released when idle');

  // Follow-up window: speech without wake word after the answer starts a new Listening turn
  fCtrl.forceState(STATES.RESPONDING);
  assert.strictEqual(fCtrl.sm.state, STATES.RESPONDING);
  const loudFrame = { pcm16: Array.from(new Int16Array(1280).fill(8000)), rms: 0.25 };
  ttsBusy = true;
  for (let i = 0; i < 5; i++) fIpc['heybuddy-wake-frame'](null, loudFrame);
  assert.strictEqual(fCtrl.sm.state, STATES.RESPONDING, 'own TTS voice never opens the follow-up window');
  ttsBusy = false;
  for (let i = 0; i < 3; i++) fIpc['heybuddy-wake-frame'](null, loudFrame);
  assert.strictEqual(fCtrl.sm.state, STATES.LISTENING, 'follow-up speech starts Listening without wake word');
  fCtrl.dispose();

  // Listening with silence ends instead of hanging (VAD end-of-speech but empty transcript)
  const eIpc = {};
  const eCtrl = createHeyBuddyController({
    BrowserWindow: MockWin,
    stt: { start() {}, stop() {}, dispose() {} },
    tts: { setOnLevel() {}, resetStream() {}, pushStream() {}, stop() {}, dispose() {} },
    wake: { start() {}, stop() {}, setSensitivity() {}, dispose() {} },
    ipcMain: { on: (c, f) => { eIpc[c] = f; }, handle() {} },
    screen: mkScreen()
  });
  eCtrl.registerIpc();
  eCtrl.forceState(STATES.LISTENING);
  const realNow = Date.now;
  let fake = realNow();
  Date.now = () => fake;
  try {
    eIpc['heybuddy-audio-frame'](null, { rms: 0.3 });
    fake += 200; eIpc['heybuddy-audio-frame'](null, { rms: 0.3 });
    fake += 1200; eIpc['heybuddy-audio-frame'](null, { rms: 0 });
  } finally { Date.now = realNow; }
  await new Promise(r => setTimeout(r, 2100));
  assert.strictEqual(eCtrl.sm.state, STATES.IDLE, 'empty transcript after end-of-speech times out to Idle');
  eCtrl.dispose();

  // 13. Persisted prefs restore wake word on launch; diagnostics count mic frames; asar path helper
  const { unpacked } = require('../HeyBuddy/paths');
  assert.strictEqual(unpacked('C:\\a\\app.asar\\HeyBuddy\\tts.ps1'), 'C:\\a\\app.asar.unpacked\\HeyBuddy\\tts.ps1');
  let savedPrefs = null; const pIpc = {};
  const pCtrl = createHeyBuddyController({
    BrowserWindow: MockWin,
    loadPrefs: () => ({ wakeEnabled: true, wakeSensitivity: 0.8, style: 'chip' }),
    savePrefs: o => { savedPrefs = o; },
    stt: { start() {}, stop() {}, dispose() {} },
    tts: { setOnLevel() {}, resetStream() {}, pushStream() {}, stop() {}, dispose() {} },
    wake: { start() {}, stop() {}, setSensitivity() {}, acceptFrame() { return false; }, dispose() {} },
    ipcMain: { on: (c, f) => { pIpc[c] = f; }, handle() {} },
    screen: mkScreen()
  });
  pCtrl.registerIpc();
  pCtrl.applySavedPrefs();
  assert.strictEqual(pCtrl.sm.state, STATES.IDLE, 'saved wakeEnabled turns the assistant on at launch');
  assert.strictEqual(savedPrefs.wakeEnabled, true);
  assert.strictEqual(savedPrefs.style, 'chip');
  pIpc['heybuddy-wake-frame'](null, { pcm16: new Int16Array(1280), rms: 0.1 });
  pCtrl.dispose();

  // Phase 7: consent defaults, privacy (no stored transcripts), and MSIX capabilities
  const { HEY_BUDDY_DEFAULTS, cleanHeyBuddySettings } = require('../HeyBuddy/settings');
  assert.strictEqual(HEY_BUDDY_DEFAULTS.consentGiven, false, 'consent defaults off until accepted');
  assert.strictEqual(HEY_BUDDY_DEFAULTS.storeTranscripts, false, 'never stores transcripts by default');
  const cleanedP7 = cleanHeyBuddySettings({ consentGiven: true, storeTranscripts: false });
  assert.strictEqual(cleanedP7.consentGiven, true);
  assert.strictEqual(cleanedP7.storeTranscripts, false);
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  assert.ok(Array.isArray(pkg.build.appx.capabilities) && pkg.build.appx.capabilities.includes('microphone'), 'MSIX microphone capability declared');

  console.log('heybuddy tests passed');
})();
