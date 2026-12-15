'use strict';

const path = require('path');
const { spawn } = require('child_process');
const { unpacked } = require('./paths');

/**
 * SpeechToText interface backed by PowerShell System.Speech (HeyBuddy/speech.ps1).
 * Emits partial captions and final transcripts without external cloud dependencies.
 */
class WindowsSpeechToText {
  constructor(opts = {}) {
    this._script = opts.scriptPath || unpacked(path.join(__dirname, 'speech.ps1'));
    this._proc = null;
    this._buf = '';
    this._callbacks = { onPartial: null, onFinal: null, onError: null };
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
          if (msg.type === 'partial' && this._callbacks.onPartial) this._callbacks.onPartial(msg.text || '');
          else if (msg.type === 'final' && this._callbacks.onFinal) this._callbacks.onFinal(msg.text || '');
          else if (msg.type === 'error' && this._callbacks.onError) this._callbacks.onError(msg.message || 'Speech recognition error');
        } catch {}
      }
    });
    this._proc.on('error', () => {
      if (this._callbacks.onError) this._callbacks.onError('Speech recognition process failed to start.');
    });
    this._proc.on('exit', () => {
      this._proc = null;
    });
  }

  start({ language = 'en-US', onPartial, onFinal, onError } = {}) {
    this._callbacks = { onPartial, onFinal, onError };
    this._ensureProc();
    if (this._proc && this._proc.stdin.writable) {
      this._proc.stdin.write(`start|${String(language || 'en-US').replace(/[\r\n|]/g, '')}\n`);
    }
  }

  stop() {
    if (this._proc && this._proc.stdin.writable) {
      this._proc.stdin.write('stop\n');
    }
  }

  dispose() {
    if (this._proc) {
      try {
        if (this._proc.stdin.writable) this._proc.stdin.write('quit\n');
      } catch {}
      try { this._proc.kill(); } catch {}
      this._proc = null;
    }
  }
}

module.exports = { WindowsSpeechToText };
