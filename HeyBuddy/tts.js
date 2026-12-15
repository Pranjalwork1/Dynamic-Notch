'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { unpacked } = require('./paths');

/**
 * Extracts complete sentences from a growing text buffer.
 * Returns { sentences: string[], rest: string }.
 */
function extractCompleteSentences(text) {
  const s = String(text || '');
  const sentences = [];
  const re = /[^.!?\n]+[.!?\n]+/g;
  let lastIndex = 0;
  let m;
  while ((m = re.exec(s)) !== null) {
    const part = m[0].trim();
    if (part) sentences.push(part);
    lastIndex = re.lastIndex;
  }
  return { sentences, rest: s.slice(lastIndex) };
}

/**
 * TextToSpeech interface with sentence queueing and instant stop (barge-in).
 */
class WindowsTextToSpeech {
  constructor(opts = {}) {
    this._script = opts.scriptPath || unpacked(path.join(__dirname, 'tts.ps1'));
    this._proc = null;
    this._buf = '';
    this._queue = [];
    this._speaking = false;
    this._streamOffset = 0;
    this._onLevel = typeof opts.onLevel === 'function' ? opts.onLevel : null;
  }

  setOnLevel(fn) {
    this._onLevel = typeof fn === 'function' ? fn : null;
  }

  isBusy() {
    return this._speaking || this._queue.length > 0;
  }

  warmup() {
    this._ensureProc();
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
          if (msg.type === 'level' && this._onLevel) this._onLevel(Number(msg.value) || 0);
          else if (msg.type === 'done' || msg.type === 'stopped') {
            this._speaking = false;
            if (msg.type === 'done') this._pump();
          }
        } catch {}
      }
    });
    this._proc.on('exit', () => {
      this._proc = null;
      this._speaking = false;
    });
  }

  _pump() {
    if (this._speaking || !this._queue.length) return;
    const next = this._queue.shift();
    if (!next) return this._pump();
    this._ensureProc();
    this._speaking = true;
    if (this._proc && this._proc.stdin && this._proc.stdin.writable) {
      this._proc.stdin.write(`speak|${next.replace(/[\r\n]+/g, ' ')}\n`);
    }
  }

  resetStream() {
    this._streamOffset = 0;
  }

  pushStream(accumulatedText, isFinal = false) {
    const full = String(accumulatedText || '');
    const slice = full.slice(this._streamOffset);
    if (!slice) return;
    const { sentences, rest } = extractCompleteSentences(slice);
    const consumed = slice.length - rest.length;
    if (consumed > 0) this._streamOffset += consumed;
    for (const s of sentences) this.enqueue(s);
    if (isFinal) {
      const rem = full.slice(this._streamOffset).trim();
      this._streamOffset = full.length;
      if (rem) this.enqueue(rem);
    }
  }

  enqueue(sentence) {
    const clean = String(sentence || '').trim();
    if (!clean) return;
    this._queue.push(clean);
    this._pump();
  }

  stop() {
    this._queue = [];
    this._speaking = false;
    this._streamOffset = 0;
    if (this._onLevel) this._onLevel(0);
    if (this._proc && this._proc.stdin && this._proc.stdin.writable) {
      this._proc.stdin.write('stop\n');
    }
  }

  dispose() {
    this.stop();
    if (this._proc) {
      try { if (this._proc.stdin && this._proc.stdin.writable) this._proc.stdin.write('quit\n'); } catch {}
      try { this._proc.kill(); } catch {}
      this._proc = null;
    }
  }
}

module.exports = { WindowsTextToSpeech, extractCompleteSentences };
