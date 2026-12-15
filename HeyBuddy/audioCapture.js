'use strict';

/**
 * Renderer-side AudioCapture: captures mic audio, resamples to 16 kHz mono 16-bit PCM
 * in 80 ms frames (1280 samples), and emits { pcm16, rms } or friendly errors.
 */
(function () {
  const TARGET_RATE = 16000;
  const FRAME_SAMPLES = 1280; // 80 ms at 16 kHz

  function friendlyMicError(err) {
    const name = err && err.name ? err.name : '';
    const msg = err && err.message ? err.message : '';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /not found/i.test(msg)) {
      return 'No microphone found. Connect a mic or type your question.';
    }
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /permission|denied/i.test(msg)) {
      return 'Microphone access denied. Allow mic in Windows Privacy settings or type below.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'Microphone is busy in another app. Close it or type your question.';
    }
    return 'Could not access microphone. You can still type your question below.';
  }

  function downsampleTo16k(input, inRate) {
    if (inRate === TARGET_RATE) return input;
    const ratio = inRate / TARGET_RATE;
    const outLen = Math.floor(input.length / ratio);
    const out = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      const start = Math.floor(i * ratio);
      const end = Math.min(input.length, Math.floor((i + 1) * ratio));
      let sum = 0;
      for (let j = start; j < end; j++) sum += input[j];
      out[i] = sum / Math.max(1, end - start);
    }
    return out;
  }

  class RendererAudioCapture {
    constructor({ onFrame, onError, onDeviceLost }) {
      this._onFrame = onFrame;
      this._onError = onError;
      this._onDeviceLost = onDeviceLost;
      this._stream = null;
      this._ctx = null;
      this._proc = null;
      this._src = null;
      this._buf = [];
      this._active = false;
      this._onDeviceChange = this._handleDeviceChange.bind(this);
    }

    async _handleDeviceChange() {
      if (!this._active || !navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
      try {
        const devs = await navigator.mediaDevices.enumerateDevices();
        const hasMic = devs.some(d => d.kind === 'audioinput');
        if (!hasMic && this._onDeviceLost) {
          this.stop();
          this._onDeviceLost('Microphone disconnected. Connect a mic or type below.');
        }
      } catch {}
    }

    async start(deviceId = 'default') {
      if (this._active) return true;
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        if (this._onError) this._onError('Microphone capture is unavailable in this environment.');
        return false;
      }
      try {
        const audio = {
          channelCount: 1,
          sampleRate: TARGET_RATE,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true
        };
        if (deviceId && deviceId !== 'default') audio.deviceId = { exact: deviceId };
        this._stream = await navigator.mediaDevices.getUserMedia({ audio });
        const AC = window.AudioContext || window.webkitAudioContext;
        this._ctx = new AC();
        this._src = this._ctx.createMediaStreamSource(this._stream);
        this._proc = this._ctx.createScriptProcessor(2048, 1, 1);
        this._buf = [];
        this._active = true;

        const track = this._stream.getAudioTracks()[0];
        if (track) {
          track.addEventListener('ended', () => {
            if (this._active && this._onDeviceLost) {
              this.stop();
              this._onDeviceLost('Microphone disconnected. Connect a mic or type below.');
            }
          });
        }
        if (navigator.mediaDevices.addEventListener) {
          navigator.mediaDevices.addEventListener('devicechange', this._onDeviceChange);
        }

        const inRate = this._ctx.sampleRate || 48000;
        this._proc.onaudioprocess = e => {
          if (!this._active) return;
          const ch = e.inputBuffer.getChannelData(0);
          const down = downsampleTo16k(ch, inRate);
          for (let i = 0; i < down.length; i++) this._buf.push(down[i]);
          while (this._buf.length >= FRAME_SAMPLES) {
            const slice = this._buf.splice(0, FRAME_SAMPLES);
            const pcm16 = new Int16Array(FRAME_SAMPLES);
            let sum = 0;
            for (let i = 0; i < FRAME_SAMPLES; i++) {
              const s = Math.max(-1, Math.min(1, slice[i]));
              pcm16[i] = s < 0 ? s * 32768 : s * 32767;
              sum += s * s;
            }
            const rms = Math.min(1, Math.sqrt(sum / FRAME_SAMPLES));
            if (this._onFrame) this._onFrame({ pcm16: Array.from(pcm16), rms });
          }
        };

        this._src.connect(this._proc);
        this._proc.connect(this._ctx.destination);
        return true;
      } catch (err) {
        this.stop();
        if (this._onError) this._onError(friendlyMicError(err));
        return false;
      }
    }

    stop() {
      this._active = false;
      this._buf = [];
      if (navigator.mediaDevices && navigator.mediaDevices.removeEventListener) {
        navigator.mediaDevices.removeEventListener('devicechange', this._onDeviceChange);
      }
      if (this._proc) { try { this._proc.disconnect(); } catch {} this._proc = null; }
      if (this._src) { try { this._src.disconnect(); } catch {} this._src = null; }
      if (this._ctx) { try { this._ctx.close(); } catch {} this._ctx = null; }
      if (this._stream) {
        try { this._stream.getTracks().forEach(t => t.stop()); } catch {}
        this._stream = null;
      }
    }
  }

  window.HeyBuddyAudioCapture = RendererAudioCapture;
})();
