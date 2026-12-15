'use strict';

const path = require('path');
const { execFile } = require('child_process');
const { STATES, EVENTS, AssistantStateMachine } = require('./stateMachine');
const { STYLES, computeCardBounds } = require('./settings');
const { GeminiAssistantBrain } = require('./brain');
const { createToolExecutor } = require('./tools');
const { Vad } = require('./vad');
const FOLLOW_UP_MS = 6000;
const LISTEN_MAX_MS = 12000;
const { WindowsSpeechToText } = require('./speechToText');
const { createWakeWordService } = require('./wakeWord');
const { WindowsTextToSpeech } = require('./tts');

function createHeyBuddyController({ BrowserWindow, ipcMain, screen, getWindowIcon, onBroadcast, stt: customStt, wake: customWake, tts: customTts, keyStore, toolDeps, brain: customBrain, globalShortcut, loadPrefs, savePrefs }) {
  const sm = new AssistantStateMachine({ initialState: STATES.DISABLED });
  const executeTool = createToolExecutor(toolDeps || {});
  const ui = {
    style: 'hybrid',
    reduceMotion: false,
    micLevel: 0.35,
    legacyDebugBar: false,
    model: 'gemini-flash-latest',
    fallbackModel: 'gemini-flash-lite-latest',
    searchProvider: 'gemini',
    wakeEnabled: false,
    wakeSensitivity: 0.5,
    falseTriggers: 0,
    voiceReplies: true,
    ttsSpeaking: false,
    wakeDiag: { engine: '', active: false, frames: 0, peak: 0, lastKeyword: '', lastWakeAt: 0, error: '' }
  };
  const PERSISTED = ['wakeEnabled', 'wakeSensitivity', 'style', 'voiceReplies', 'reduceMotion'];
  let lastDiagBroadcast = 0;
  const brain = customBrain || new GeminiAssistantBrain({
    keyStore,
    getSettings: () => ui,
    executeTool
  });
  const vad = new Vad({ silenceMs: 900, maxUtteranceMs: 12000 });
  const stt = customStt || new WindowsSpeechToText();
  const wake = customWake || createWakeWordService();
  const tts = customTts || new WindowsTextToSpeech();
  let lastTranscript = '';
  let finalSubmitT = null;
  let typingMode = false;
  let lastInputWasSpoken = false;

  let emptyEndT = null;
  let listenMaxT = null;
  let followDeadline = 0;
  let followSpeechFrames = 0;
  let escRegistered = false;

  const clearFinalSubmit = () => {
    if (finalSubmitT) { clearTimeout(finalSubmitT); finalSubmitT = null; }
    if (emptyEndT) { clearTimeout(emptyEndT); emptyEndT = null; }
    if (listenMaxT) { clearTimeout(listenMaxT); listenMaxT = null; }
  };

  // Esc is a global shortcut only while the assistant is active (listening / thinking / answering).
  function syncEscShortcut(active) {
    if (!globalShortcut || active === escRegistered) return;
    try {
      if (active) globalShortcut.register('Escape', () => cancel());
      else globalShortcut.unregister('Escape');
      escRegistered = active;
    } catch {}
  }

  let cardWin = null;
  let debugWin = null;
  let legacyWin = null;
  const glowWins = new Map(); // display.id -> BrowserWindow
  let inflight = null;
  let dismissT = null;
  let glowHideT = null;
  let glowGen = 0;
  let lastCardH = 76;
  let lastExpanded = false;
  let lastCardBounds = null;
  let activeDisplayId = null;

  const clearDismissTimer = () => {
    if (dismissT) { clearTimeout(dismissT); dismissT = null; }
  };
  const abortInflight = () => {
    if (inflight) { try { inflight.abort(); } catch {} inflight = null; }
  };

  const fullEvent = (evt = {}) => ({
    from: evt.from || sm.state,
    to: evt.to || sm.state,
    event: evt.event || 'SYNC',
    snapshot: evt.snapshot || sm.getSnapshot(),
    ui: { ...ui }
  });

  function checkExclusiveFullscreen(cb) {
    if (process.platform !== 'win32') return cb(false);
    const ps = `Add-Type -TypeDefinition 'using System;using System.Runtime.InteropServices;public class QUNS{[DllImport("shell32.dll")]public static extern int SHQueryUserNotificationState(out int s);}' -EA 0; $s=0; [void][QUNS]::SHQueryUserNotificationState([ref]$s); Write-Output $s`;
    execFile('powershell.exe', ['-NoProfile', '-Command', ps], { windowsHide: true, timeout: 1500 }, (err, out) => {
      const n = parseInt(String(out || '').trim(), 10);
      // 2 = QUNS_RUNNING_D3D_FULL_SCREEN, 3 = QUNS_PRESENTATION_MODE
      cb(!err && (n === 2 || n === 3));
    });
  }

  function syncGlow(isActive) {
    const gen = ++glowGen;
    if (glowHideT) { clearTimeout(glowHideT); glowHideT = null; }
    const wantGlow = isActive && (ui.style === 'hybrid' || ui.style === 'glow');
    if (!wantGlow) {
      for (const w of glowWins.values()) {
        if (!w.isDestroyed()) {
          w.webContents.send('heybuddy-glow-update', { active: false, micLevel: ui.micLevel, reduceMotion: ui.reduceMotion });
          w.hide();
        }
      }
      return;
    }

    const displays = screen.getAllDisplays();
    const ids = new Set(displays.map(d => d.id));
    for (const [id, w] of [...glowWins]) {
      if (!ids.has(id) || w.isDestroyed()) { if (!w.isDestroyed()) w.destroy(); glowWins.delete(id); }
    }
    for (const d of displays) {
      let w = glowWins.get(d.id);
      if (!w || w.isDestroyed()) {
        w = new BrowserWindow({
          x: d.bounds.x, y: d.bounds.y, width: d.bounds.width, height: d.bounds.height,
          frame: false, transparent: true, backgroundColor: '#00000000',
          alwaysOnTop: true, skipTaskbar: true, resizable: false,
          hasShadow: false, focusable: false, show: false,
          webPreferences: { preload: path.join(__dirname, 'glowPreload.js') }
        });
        w.setAlwaysOnTop(true, 'screen-saver');
        if (w.setIgnoreMouseEvents) w.setIgnoreMouseEvents(true);
        w.loadFile(path.join(__dirname, 'glow.html'));
        w.once('ready-to-show', () => {
          if (w.isDestroyed() || gen !== glowGen) return;
          w.showInactive();
          w.webContents.send('heybuddy-glow-update', { active: true, micLevel: ui.micLevel, reduceMotion: ui.reduceMotion });
        });
        glowWins.set(d.id, w);
      } else {
        w.setBounds(d.bounds);
        if (!w.isVisible()) w.showInactive();
        w.webContents.send('heybuddy-glow-update', { active: true, micLevel: ui.micLevel, reduceMotion: ui.reduceMotion });
      }
    }

    checkExclusiveFullscreen(isFs => {
      if (gen !== glowGen || !isFs) return;
      for (const w of glowWins.values()) {
        if (!w.isDestroyed()) w.hide();
      }
    });
  }

  function activeWorkArea() {
    const displays = screen.getAllDisplays();
    let d = activeDisplayId ? displays.find(x => x.id === activeDisplayId) : null;
    if (!d) {
      const pt = screen.getCursorScreenPoint();
      d = screen.getDisplayNearestPoint(pt) || screen.getPrimaryDisplay();
      if (d) activeDisplayId = d.id;
    }
    return (d && (d.workArea || d.bounds)) || { x: 0, y: 0, width: 1920, height: 1080 };
  }

  function positionCard(height, expanded) {
    if (!cardWin || cardWin.isDestroyed()) return;
    const bounds = computeCardBounds(activeWorkArea(), { contentHeight: height, expanded });
    if (lastCardBounds && lastCardBounds.x === bounds.x && lastCardBounds.y === bounds.y &&
        lastCardBounds.width === bounds.width && lastCardBounds.height === bounds.height) {
      return;
    }
    lastCardBounds = bounds;
    cardWin.setBounds(bounds);
  }

  function ensureCard() {
    if (cardWin && !cardWin.isDestroyed()) return cardWin;
    const bounds = computeCardBounds(activeWorkArea(), { contentHeight: lastCardH, expanded: lastExpanded });
    cardWin = new BrowserWindow({
      ...bounds,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      hasShadow: false,
      focusable: false,
      show: false,
      title: 'Hey Buddy',
      icon: getWindowIcon ? getWindowIcon() : undefined,
      webPreferences: { preload: path.join(__dirname, 'cardPreload.js'), backgroundThrottling: false }
    });
    const win = cardWin;
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadFile(path.join(__dirname, 'card.html'));
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.showInactive();
      win.webContents.send('heybuddy-state', fullEvent());
    });
    win.on('closed', () => { if (cardWin === win) { cardWin = null; lastCardBounds = null; } });
    return win;
  }

  function ensureLegacyBar() {
    if (legacyWin && !legacyWin.isDestroyed()) return legacyWin;
    const wa = activeWorkArea();
    const W = Math.min(720, wa.width - 40), H = 320;
    legacyWin = new BrowserWindow({
      x: Math.round(wa.x + (wa.width - W) / 2),
      y: Math.round(wa.y + wa.height - H - 28),
      width: W, height: H,
      frame: false, transparent: true, backgroundColor: '#00000000',
      alwaysOnTop: true, skipTaskbar: true, resizable: false, hasShadow: false, show: false,
      webPreferences: { preload: path.join(__dirname, 'debugPreload.js') }
    });
    const win = legacyWin;
    win.setAlwaysOnTop(true, 'screen-saver');
    win.loadFile(path.join(__dirname, 'debugOverlay.html'));
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.show(); win.focus();
      win.webContents.send('heybuddy-state', fullEvent());
    });
    win.on('closed', () => { if (legacyWin === win) legacyWin = null; });
    return win;
  }

  function hideCard() {
    lastCardBounds = null;
    if (cardWin && !cardWin.isDestroyed()) {
      if (cardWin.setFocusable) cardWin.setFocusable(false);
      cardWin.hide();
    }
    if (legacyWin && !legacyWin.isDestroyed()) legacyWin.hide();
    activeDisplayId = null;
  }

  function showActiveUi() {
    const active = sm.state === STATES.LISTENING || sm.state === STATES.THINKING || sm.state === STATES.RESPONDING;
    syncGlow(active);
    if (!active) { hideCard(); return; }
    if (ui.legacyDebugBar) {
      if (cardWin && !cardWin.isDestroyed()) cardWin.hide();
      const lw = ensureLegacyBar();
      if (!lw.isDestroyed()) { lw.show(); lw.webContents.send('heybuddy-state', fullEvent()); }
      return;
    }
    if (ui.style === 'island') {
      if (cardWin && !cardWin.isDestroyed()) cardWin.hide();
      return;
    }
    const cw = ensureCard();
    if (!cw.isDestroyed()) {
      positionCard(lastCardH, lastExpanded);
      if (!cw.isVisible()) {
        cw.showInactive();
        cw.webContents.send('heybuddy-state', fullEvent());
      }
    }
  }

  function broadcast(evt) {
    const payload = fullEvent(evt);
    if (cardWin && !cardWin.isDestroyed()) cardWin.webContents.send('heybuddy-state', payload);
    if (legacyWin && !legacyWin.isDestroyed()) legacyWin.webContents.send('heybuddy-state', payload);
    if (debugWin && !debugWin.isDestroyed()) debugWin.webContents.send('heybuddy-state', payload);
    if (typeof onBroadcast === 'function') onBroadcast(payload);
  }

  if (typeof tts.setOnLevel === 'function') {
    tts.setOnLevel(v => {
      const lv = Math.max(0, Math.min(1, Number(v) || 0));
      ui.ttsSpeaking = lv > 0.05;
      if (sm.state !== STATES.RESPONDING) { ui.ttsSpeaking = false; return; }
      ui.micLevel = lv;
      broadcast({ event: 'TTS_LEVEL' });
    });
  }

  function syncWakeWord() {
    const shouldListen = ui.wakeEnabled && (sm.state === STATES.IDLE || sm.state === STATES.RESPONDING);
    ui.wakeDiag.engine = (wake.constructor && wake.constructor.name) || 'custom';
    ui.wakeDiag.active = !!shouldListen;
    if (!shouldListen) {
      wake.stop();
      return;
    }
    wake.start({
      sensitivity: ui.wakeSensitivity,
      onWake: info => {
        if (!ui.wakeEnabled) return;
        ui.wakeDiag.lastKeyword = (info && info.keyword) || 'wake';
        ui.wakeDiag.lastWakeAt = Date.now();
        if (sm.state === STATES.IDLE || sm.state === STATES.RESPONDING) {
          const pt = screen.getCursorScreenPoint();
          const d = screen.getDisplayNearestPoint(pt) || screen.getPrimaryDisplay();
          if (d) activeDisplayId = d.id;
          tts.stop();
          abortInflight();
          sm.send(EVENTS.WAKE);
        }
      },
      onError: msg => {
        ui.wakeDiag.error = String(msg || 'Wake word error');
        ui.wakeDiag.active = false;
        broadcast({ event: 'WAKE_DIAG' });
        if (sm.state === STATES.LISTENING) sm.updateData({ error: msg });
      }
    });
  }

  sm.onChange(evt => {
    clearDismissTimer();
    if (evt.to === STATES.LISTENING) {
      wake.stop();
      if (typeof tts.warmup === 'function') tts.warmup();
      lastTranscript = '';
      typingMode = false;
      clearFinalSubmit();
      vad.reset();
      // Hard stop: never record longer than 12 s even if no audio frames arrive (e.g. mic error).
      listenMaxT = setTimeout(() => {
        listenMaxT = null;
        if (sm.state !== STATES.LISTENING || typingMode) return;
        stt.stop();
        if (lastTranscript && lastTranscript.trim()) submitText(lastTranscript, { spoken: true });
        else sm.send(EVENTS.TIMEOUT);
      }, LISTEN_MAX_MS + 500);
      stt.start({
        language: 'en-US',
        onPartial: txt => {
          if (sm.state !== STATES.LISTENING) return;
          clearFinalSubmit();
          lastTranscript = txt;
          sm.updateData({ partial: txt, error: '' });
        },
        onFinal: txt => {
          if (sm.state !== STATES.LISTENING) return;
          if (txt && txt.trim()) {
            lastTranscript = txt.trim();
            sm.updateData({ partial: lastTranscript, error: '' });
            clearFinalSubmit();
            finalSubmitT = setTimeout(() => {
              if (sm.state === STATES.LISTENING && lastTranscript) {
                stt.stop();
                submitText(lastTranscript, { spoken: true });
              }
            }, 550);
          }
        },
        onError: msg => {
          if (sm.state === STATES.LISTENING) sm.updateData({ error: msg });
        }
      });
    } else if (evt.from === STATES.LISTENING) {
      clearFinalSubmit();
      stt.stop();
    }
    syncEscShortcut(evt.to === STATES.LISTENING || evt.to === STATES.THINKING || evt.to === STATES.RESPONDING);
    if (evt.to === STATES.RESPONDING) { followDeadline = Date.now() + FOLLOW_UP_MS; followSpeechFrames = 0; }
    else followDeadline = 0;
    broadcast(evt);
    showActiveUi();
    syncWakeWord();
    if (evt.to === STATES.RESPONDING) {
      dismissT = setTimeout(() => {
        if (sm.state === STATES.RESPONDING) sm.send(EVENTS.DISMISS);
      }, 20000);
    }
  });

  function triggerPTT() {
    const pt = screen.getCursorScreenPoint();
    const d = screen.getDisplayNearestPoint(pt) || screen.getPrimaryDisplay();
    if (d) activeDisplayId = d.id;

    if (sm.state === STATES.DISABLED) {
      sm.send(EVENTS.ENABLE);
      sm.send(EVENTS.PTT);
      return;
    }
    if (sm.state === STATES.IDLE) {
      sm.send(EVENTS.PTT);
      return;
    }
    // Toggle closed if already active
    tts.stop();
    abortInflight();
    if (sm.state === STATES.RESPONDING || sm.state === STATES.THINKING) sm.send(EVENTS.DISMISS);
    else if (sm.state === STATES.LISTENING) sm.send(EVENTS.CANCEL);
  }

  async function submitText(raw, submitOpts = {}) {
    const question = String(raw || '').trim();
    if (!question) return;
    lastInputWasSpoken = !!submitOpts.spoken;
    tts.stop();
    if (typeof tts.resetStream === 'function') tts.resetStream();
    if (sm.state === STATES.DISABLED) sm.send(EVENTS.ENABLE);
    abortInflight();
    if (!sm.send(EVENTS.SUBMIT_TEXT, { question })) return;

    const shouldSpeak = () => ui.voiceReplies !== false && lastInputWasSpoken;
    const ac = new AbortController();
    inflight = ac;
    try {
      const res = await brain.ask(question, {
        signal: ac.signal,
        onSearching: v => {
          if (inflight === ac && sm.state === STATES.THINKING) sm.updateData({ searching: !!v });
        },
        onToken: partialText => {
          if (inflight !== ac) return;
          if (shouldSpeak() && typeof tts.pushStream === 'function') tts.pushStream(partialText, false);
          if (sm.state === STATES.THINKING) {
            sm.send(EVENTS.FIRST_TOKEN, { title: 'Buddy', answer: partialText });
          } else if (sm.state === STATES.RESPONDING) {
            sm.updateData({ answer: partialText });
          }
        }
      });
      if (inflight !== ac) return;
      inflight = null;
      if (shouldSpeak() && typeof tts.pushStream === 'function') tts.pushStream(res.answer, true);
      const payload = {
        title: res.title,
        answer: res.answer,
        sources: res.sources || [],
        pendingAction: res.pendingAction || null,
        followUpMs: 6000
      };
      if (sm.state === STATES.THINKING) {
        sm.send(EVENTS.ANSWER_READY, payload);
      } else if (sm.state === STATES.RESPONDING) {
        sm.updateData({
          title: payload.title,
          answer: payload.answer,
          sources: payload.sources,
          pendingAction: payload.pendingAction,
          followUpUntil: Date.now() + 6000
        });
      }
    } catch (err) {
      if (inflight === ac) inflight = null;
      if (err && err.name === 'AbortError') return;
      sm.send(EVENTS.ANSWER_READY, {
        title: 'Hey Buddy',
        answer: 'Something went wrong while answering. Please try again.',
        error: String(err && err.message ? err.message : err)
      });
    }
  }

  function cancel() {
    tts.stop();
    abortInflight();
    sm.send(EVENTS.CANCEL);
  }

  function dismiss() {
    tts.stop();
    abortInflight();
    sm.send(EVENTS.DISMISS);
  }

  function forceState(target) {
    tts.stop();
    abortInflight();
    if (!Object.values(STATES).includes(target)) return;
    if (target === STATES.DISABLED) {
      if (sm.state !== STATES.DISABLED) sm.send(EVENTS.DISABLE);
      return;
    }
    if (sm.state === STATES.DISABLED) sm.send(EVENTS.ENABLE);
    if (target === STATES.IDLE) {
      if (sm.state === STATES.LISTENING) sm.send(EVENTS.CANCEL);
      else if (sm.state === STATES.THINKING || sm.state === STATES.RESPONDING) sm.send(EVENTS.DISMISS);
    } else if (target === STATES.LISTENING) {
      if (sm.state === STATES.THINKING) sm.send(EVENTS.CANCEL);
      if (sm.state === STATES.IDLE || sm.state === STATES.RESPONDING) sm.send(EVENTS.PTT);
    } else if (target === STATES.THINKING) {
      if (sm.state === STATES.RESPONDING) sm.send(EVENTS.DISMISS);
      sm.send(EVENTS.SUBMIT_TEXT, { question: "What's a good way to plan a study week?", searching: true });
    } else if (target === STATES.RESPONDING) {
      if (sm.state === STATES.IDLE || sm.state === STATES.LISTENING) {
        sm.send(EVENTS.SUBMIT_TEXT, { question: "What's a good way to plan a study week?" });
      }
      if (sm.state === STATES.THINKING) {
        sm.send(EVENTS.ANSWER_READY, {
          title: 'Plan a study week',
          answer: 'Start by blocking your fixed commitments. Then give each subject two focused sessions of 45 to 60 minutes, put the hardest topic in your best energy window, and keep one slot free for revision.',
          sources: [{ title: 'Study Guide', domain: 'open-meteo.com' }, { title: 'Focus Lab', domain: 'focus.dev' }, { title: 'Time Block', domain: 'time.org' }],
          followUpMs: 6000
        });
      }
    }
  }

  function setUiConfig(patch) {
    if (!patch || typeof patch !== 'object') return;
    if (STYLES.includes(patch.style)) ui.style = patch.style;
    if (typeof patch.reduceMotion === 'boolean') ui.reduceMotion = patch.reduceMotion;
    if (typeof patch.legacyDebugBar === 'boolean') ui.legacyDebugBar = patch.legacyDebugBar;
    if (typeof patch.micLevel === 'number' && Number.isFinite(patch.micLevel)) {
      ui.micLevel = Math.max(0, Math.min(1, patch.micLevel));
    }
    if (typeof patch.wakeEnabled === 'boolean') {
      ui.wakeEnabled = patch.wakeEnabled;
      if (ui.wakeEnabled && sm.state === STATES.DISABLED) sm.send(EVENTS.ENABLE);
      else syncWakeWord();
      if (ui.wakeEnabled) ensureCard();
    }
    if (typeof patch.wakeSensitivity === 'number' && Number.isFinite(patch.wakeSensitivity)) {
      ui.wakeSensitivity = Math.max(0, Math.min(1, patch.wakeSensitivity));
      wake.setSensitivity(ui.wakeSensitivity);
    }
    if (typeof patch.falseTriggers === 'number' && Number.isFinite(patch.falseTriggers)) {
      ui.falseTriggers = Math.max(0, Math.round(patch.falseTriggers));
    }
    if (typeof patch.voiceReplies === 'boolean') {
      ui.voiceReplies = patch.voiceReplies;
      if (!ui.voiceReplies) tts.stop();
    }
    if (typeof savePrefs === 'function') {
      const out = {};
      for (const k of PERSISTED) out[k] = ui[k];
      try { savePrefs(out); } catch {}
    }
    broadcast({ event: 'UI_CONFIG' });
    showActiveUi();
  }

  // Restore saved choices (wake word on/off, sensitivity, style...) once Electron is ready.
  function applySavedPrefs() {
    let saved = null;
    try { saved = typeof loadPrefs === 'function' ? loadPrefs() : null; } catch {}
    if (saved && typeof saved === 'object') {
      const patch = {};
      for (const k of PERSISTED) if (k in saved) patch[k] = saved[k];
      setUiConfig(patch);
    }
  }

  function openDebugPanel() {
    if (debugWin && !debugWin.isDestroyed()) {
      debugWin.show();
      debugWin.focus();
      return;
    }
    const wa = activeWorkArea();
    debugWin = new BrowserWindow({
      x: Math.round(wa.x + 24),
      y: Math.round(wa.y + 80),
      width: 340,
      height: 410,
      backgroundColor: '#1c1c1e',
      resizable: false,
      title: 'Hey Buddy Debug Panel',
      icon: getWindowIcon ? getWindowIcon() : undefined,
      webPreferences: { preload: path.join(__dirname, 'debugPreload.js') }
    });
    const win = debugWin;
    win.setMenuBarVisibility(false);
    win.loadFile(path.join(__dirname, 'debugPanel.html'));
    win.once('ready-to-show', () => win.webContents.send('heybuddy-state', fullEvent()));
    win.on('closed', () => { if (debugWin === win) debugWin = null; });
  }

  function registerIpc() {
    ipcMain.handle('heybuddy-get', () => sm.getSnapshot());
    ipcMain.handle('heybuddy-ui-get', () => ({ ...ui }));
    ipcMain.on('heybuddy-ui-set', (_, patch) => setUiConfig(patch));
    ipcMain.on('heybuddy-force-state', (_, s) => forceState(s));
    ipcMain.on('heybuddy-submit', (_, text) => submitText(text));
    ipcMain.on('heybuddy-cancel', () => cancel());
    ipcMain.on('heybuddy-dismiss', () => dismiss());
    ipcMain.on('heybuddy-ptt', () => triggerPTT());
    ipcMain.on('heybuddy-focus-input', (_, which) => {
      typingMode = true;
      stt.stop();
      clearFinalSubmit();
      if (cardWin && !cardWin.isDestroyed()) {
        if (cardWin.setFocusable) cardWin.setFocusable(true);
        cardWin.focus();
        if (cardWin.webContents && cardWin.webContents.focus) cardWin.webContents.focus();
        cardWin.webContents.send('heybuddy-focus-target', which === 'ask' ? 'ask' : 'cmd');
      }
    });
    ipcMain.on('heybuddy-resize', (_, info) => {
      if (!info || typeof info !== 'object') return;
      if (typeof info.height === 'number' && info.height > 0) lastCardH = info.height;
      if (typeof info.expanded === 'boolean') lastExpanded = info.expanded;
      positionCard(lastCardH, lastExpanded);
    });
    ipcMain.on('heybuddy-audio-frame', (_, frame) => {
      if (sm.state !== STATES.LISTENING || typingMode || !frame) return;
      const r = vad.process(typeof frame.rms === 'number' ? frame.rms : frame.pcm16);
      ui.micLevel = Math.max(0.1, Math.min(1, r.rms * 4));
      for (const w of glowWins.values()) {
        if (!w.isDestroyed() && w.isVisible()) {
          w.webContents.send('heybuddy-glow-update', { active: true, micLevel: ui.micLevel, reduceMotion: ui.reduceMotion });
        }
      }
      if (r.endOfSpeech || r.maxTimeout) {
        stt.stop();
        if (lastTranscript && lastTranscript.trim()) submitText(lastTranscript, { spoken: true });
        else if (r.maxTimeout) sm.send(EVENTS.TIMEOUT);
        else if (!emptyEndT && !finalSubmitT) {
          // End of speech but no transcript yet: give STT a moment, then give up instead of hanging.
          emptyEndT = setTimeout(() => {
            emptyEndT = null;
            if (sm.state === STATES.LISTENING && !(lastTranscript && lastTranscript.trim())) {
              sm.updateData({ error: "I didn't catch that." });
              sm.send(EVENTS.TIMEOUT);
            }
          }, 1800);
        }
      }
    });
    ipcMain.on('heybuddy-audio-error', (_, msg) => {
      if (sm.state === STATES.LISTENING) sm.updateData({ error: String(msg || 'Microphone error') });
    });
    ipcMain.on('heybuddy-wake-frame', (_, frame) => {
      if (!ui.wakeEnabled || !frame || !frame.pcm16) return;
      const dg = ui.wakeDiag;
      dg.frames++;
      dg.peak = Math.max(dg.peak * 0.9, typeof frame.rms === 'number' ? frame.rms : 0);
      if (Date.now() - lastDiagBroadcast > 500) { lastDiagBroadcast = Date.now(); broadcast({ event: 'WAKE_DIAG' }); }
      if (sm.state === STATES.RESPONDING) {
        const busy = typeof tts.isBusy === 'function' && tts.isBusy();
        if (busy) { followDeadline = Date.now() + FOLLOW_UP_MS; followSpeechFrames = 0; }
        else if (Date.now() < followDeadline) {
          // 6 s follow-up window: speech (no wake word) starts a new question.
          const rms = typeof frame.rms === 'number' ? frame.rms : Vad.computeRms(frame.pcm16);
          followSpeechFrames = rms > 0.06 ? followSpeechFrames + 1 : 0;
          if (followSpeechFrames >= 3) {
            followSpeechFrames = 0;
            tts.stop();
            abortInflight();
            sm.send(EVENTS.FOLLOW_UP);
            return;
          }
        }
      }
      if ((sm.state === STATES.IDLE || sm.state === STATES.RESPONDING) && typeof wake.acceptFrame === 'function') {
        wake.acceptFrame(frame.pcm16);
      }
    });
    ipcMain.on('heybuddy-confirm-action', async () => {
      const pa = sm.getSnapshot().pendingAction;
      if (!pa) return;
      let ok = true;
      if (toolDeps && typeof toolDeps.onConfirmAction === 'function') {
        try { ok = await toolDeps.onConfirmAction(pa); } catch { ok = false; }
      }
      sm.updateData({
        pendingAction: null,
        answer: ok ? `${pa.label || pa.setting} completed.` : `Could not ${String(pa.label || pa.setting).toLowerCase()}.`
      });
    });
    ipcMain.handle('heybuddy-key-status', () => (keyStore ? keyStore.status() : { gemini: '', tavily: '', brave: '' }));
    ipcMain.handle('heybuddy-key-set', (_, provider, val) => (keyStore ? keyStore.setKey(provider, val) : false));
    ipcMain.on('heybuddy-clear-memory', () => { if (brain.clearMemory) brain.clearMemory(); });
    ipcMain.on('heybuddy-false-trigger', () => {
      ui.falseTriggers = (ui.falseTriggers || 0) + 1;
      broadcast({ event: 'FALSE_TRIGGER' });
    });
  }

  function dispose() {
    clearDismissTimer();
    clearFinalSubmit();
    syncEscShortcut(false);
    if (glowHideT) { clearTimeout(glowHideT); glowHideT = null; }
    abortInflight();
    stt.dispose();
    wake.dispose();
    tts.dispose();
    if (cardWin && !cardWin.isDestroyed()) cardWin.destroy();
    if (legacyWin && !legacyWin.isDestroyed()) legacyWin.destroy();
    if (debugWin && !debugWin.isDestroyed()) debugWin.destroy();
    for (const w of glowWins.values()) if (!w.isDestroyed()) w.destroy();
    glowWins.clear();
  }

  return { applySavedPrefs, sm, triggerPTT, submitText, cancel, dismiss, forceState, setUiConfig, openDebugPanel, registerIpc, dispose };
}

module.exports = { createHeyBuddyController };
