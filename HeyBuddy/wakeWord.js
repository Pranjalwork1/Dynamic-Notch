'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const { unpacked } = require('./paths');
const DEFAULT_KWS_DIR = unpacked(path.join(__dirname, 'models', 'sherpa-onnx-kws-zipformer-gigaspeech-3.3M-2024-01-01'));

function confidenceThreshold(sensitivity) {
  const s = Number(sensitivity);
  const clamped = Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : 0.5;
  return Math.round((0.70 - clamped * 0.45) * 100) / 100;
}

function sherpaParamsForSensitivity(sensitivity) {
  const s = Number(sensitivity);
  const c = Number.isFinite(s) ? Math.max(0, Math.min(1, s)) : 0.5;
  return {
    keywordsScore: Math.round((1.1 + c * 0.9) * 100) / 100,
    keywordsThreshold: Math.round((0.45 - c * 0.33) * 100) / 100
  };
}

/**
 * Offline, low-CPU WakeWordService powered by sherpa-onnx-node KeywordSpotter (Apache 2.0).
 * Consumes 16 kHz mono PCM16 frames from AudioCapture via acceptFrame(pcm16).
 */
class SherpaWakeWordService {
  constructor(opts = {}) {
    this._modelDir = opts.modelDir || DEFAULT_KWS_DIR;
    this._kws = null;
    this._stream = null;
    this._active = false;
    this._sensitivity = 0.5;
    this._callbacks = { onWake: null, onError: null };
    this._cooldownUntil = 0;
  }

  isAvailable() {
    const enc = path.join(this._modelDir, 'encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx');
    const kw = path.join(this._modelDir, 'keywords.txt');
    if (!fs.existsSync(enc) || !fs.existsSync(kw)) return false;
    try { require.resolve('sherpa-onnx-node'); return true; } catch { return false; }
  }

  _buildSpotter() {
    const sherpa = require('sherpa-onnx-node');
    const dir = this._modelDir;
    const { keywordsScore, keywordsThreshold } = sherpaParamsForSensitivity(this._sensitivity);
    this._kws = new sherpa.KeywordSpotter({
      featConfig: { sampleRate: 16000, featureDim: 80 },
      modelConfig: {
        transducer: {
          encoder: path.join(dir, 'encoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx'),
          decoder: path.join(dir, 'decoder-epoch-12-avg-2-chunk-16-left-64.int8.onnx'),
          joiner: path.join(dir, 'joiner-epoch-12-avg-2-chunk-16-left-64.int8.onnx')
        },
        tokens: path.join(dir, 'tokens.txt'),
        numThreads: 2,
        provider: 'cpu',
        debug: 0
      },
      maxActivePaths: 4,
      numTrailingBlanks: 1,
      keywordsScore,
      keywordsThreshold,
      keywordsFile: path.join(dir, 'keywords.txt')
    });
    this._stream = this._kws.createStream();
  }

  start({ sensitivity = 0.5, onWake, onError } = {}) {
    this._sensitivity = Math.max(0, Math.min(1, Number.isFinite(+sensitivity) ? +sensitivity : 0.5));
    this._callbacks = { onWake, onError };
    try {
      if (!this._kws) this._buildSpotter();
      this._active = true;
    } catch (err) {
      this._active = false;
      if (onError) onError('Wake word init failed: ' + (err && err.message ? err.message : err));
    }
  }

  setSensitivity(sensitivity) {
    const next = Math.max(0, Math.min(1, Number.isFinite(+sensitivity) ? +sensitivity : 0.5));
    if (Math.abs(next - this._sensitivity) < 0.01) return;
    this._sensitivity = next;
    if (this._kws) {
      try { this._buildSpotter(); } catch {}
    }
  }

  acceptFrame(pcm16) {
    if (!this._active || !this._kws || !this._stream || !pcm16 || !pcm16.length) return false;
    const samples = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) samples[i] = pcm16[i] / 32768;
    this._stream.acceptWaveform({ sampleRate: 16000, samples });
    while (this._kws.isReady(this._stream)) {
      this._kws.decode(this._stream);
    }
    const res = this._kws.getResult(this._stream);
    if (res && res.keyword) {
      this._kws.reset(this._stream);
      const now = Date.now();
      if (now < this._cooldownUntil) return false;
      this._cooldownUntil = now + 1500;
      if (this._callbacks.onWake) this._callbacks.onWake({ keyword: res.keyword, engine: 'sherpa-onnx' });
      return true;
    }
    return false;
  }

  stop() {
    this._active = false;
    if (this._kws && this._stream) {
      try { this._kws.reset(this._stream); } catch {}
    }
  }

  dispose() {
    this.stop();
    this._stream = null;
    this._kws = null;
  }
}

/**
 * Fallback WakeWordService backed by PowerShell System.Speech (HeyBuddy/wake.ps1).
 */
class WindowsWakeWordService {
  constructor(opts = {}) {
    this._script = opts.scriptPath || unpacked(path.join(__dirname, 'wake.ps1'));
    this._proc = null;
    this._buf = '';
    this._callbacks = { onWake: null, onError: null };
    this._sensitivity = 0.5;
    this._active = false;
  }

  _ensureProc() {
    if (this._proc) return;
    this._proc = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', this._script], {
      windowsHide: true
    });
    if (this._proc.stdin) this._proc.stdin.on('error', () => {});
    this._proc.stdout.on('data', chunk => {
      this._buf += chunk.toString('utf8');
      let i;
      while ((i = this._buf.indexOf('\n')) >= 0) {
        const line = this._buf.slice(0, i).trim();
        this._buf = this._buf.slice(i + 1);
        if (!line) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.type === 'wake' && this._callbacks.onWake) this._callbacks.onWake(msg);
          else if (msg.type === 'error' && this._callbacks.onError) this._callbacks.onError(msg.message || 'Wake word error');
        } catch {}
      }
    });
    this._proc.on('error', () => {
      if (this._callbacks.onError) this._callbacks.onError('Wake word process failed to start.');
    });
    this._proc.on('exit', () => {
      this._proc = null;
      this._active = false;
    });
  }

  start({ sensitivity = 0.5, onWake, onError } = {}) {
    this._sensitivity = Math.max(0, Math.min(1, Number.isFinite(+sensitivity) ? +sensitivity : 0.5));
    this._callbacks = { onWake, onError };
    this._ensureProc();
    this._active = true;
    if (this._proc && this._proc.stdin && this._proc.stdin.writable) {
      this._proc.stdin.write(`start|${this._sensitivity}\n`);
    }
  }

  setSensitivity(sensitivity) {
    this._sensitivity = Math.max(0, Math.min(1, Number.isFinite(+sensitivity) ? +sensitivity : 0.5));
    if (this._proc && this._proc.stdin && this._proc.stdin.writable) {
      this._proc.stdin.write(`sensitivity|${this._sensitivity}\n`);
    }
  }

  acceptFrame() {}

  stop() {
    this._active = false;
    if (this._proc && this._proc.stdin && this._proc.stdin.writable) {
      this._proc.stdin.write('stop\n');
    }
  }

  dispose() {
    this._active = false;
    if (this._proc) {
      try { if (this._proc.stdin && this._proc.stdin.writable) this._proc.stdin.write('quit\n'); } catch {}
      try { this._proc.kill(); } catch {}
      this._proc = null;
    }
  }
}

function createWakeWordService(opts = {}) {
  const sherpa = new SherpaWakeWordService(opts);
  if (sherpa.isAvailable()) return sherpa;
  return new WindowsWakeWordService(opts);
}

module.exports = {
  SherpaWakeWordService,
  WindowsWakeWordService,
  createWakeWordService,
  confidenceThreshold,
  sherpaParamsForSensitivity
};
