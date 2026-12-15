'use strict';

/**
 * Energy-based Voice Activity Detection for 16 kHz mono 16-bit PCM frames (80 ms = 1280 samples).
 * Detects speech onset, end-of-speech after `silenceMs` (default 900 ms), and `maxUtteranceMs` (default 12000 ms).
 */
class Vad {
  constructor(opts = {}) {
    this.silenceMs = typeof opts.silenceMs === 'number' ? opts.silenceMs : 900;
    this.maxUtteranceMs = typeof opts.maxUtteranceMs === 'number' ? opts.maxUtteranceMs : 12000;
    this.threshold = typeof opts.threshold === 'number' ? opts.threshold : 0.025;
    this.reset();
  }

  reset(now = Date.now()) {
    this._startedAt = now;
    this._heardSpeech = false;
    this._lastSpeechAt = 0;
    this._ended = false;
    this._noiseFloor = 0;
    this._frames = 0;
  }

  static computeRms(pcm16) {
    if (!pcm16 || !pcm16.length) return 0;
    let sum = 0;
    for (let i = 0; i < pcm16.length; i++) {
      const s = pcm16[i] / 32768;
      sum += s * s;
    }
    return Math.min(1, Math.sqrt(sum / pcm16.length));
  }

  /**
   * Process one PCM16 frame (or precomputed RMS) at timestamp `now`.
   * Returns { rms, speaking, endOfSpeech, maxTimeout }.
   */
  process(frameOrRms, now = Date.now()) {
    if (this._ended) return { rms: 0, speaking: false, endOfSpeech: false, maxTimeout: false };
    const rms = typeof frameOrRms === 'number' ? Math.max(0, Math.min(1, frameOrRms)) : Vad.computeRms(frameOrRms);
    this._frames++;
    if (!this._heardSpeech && rms < this.threshold * 2) {
      this._noiseFloor = this._noiseFloor === 0 ? rms : (this._noiseFloor * 0.85 + rms * 0.15);
    }
    const effThreshold = Math.max(this.threshold, Math.min(this.threshold * 2.5, this._noiseFloor * 2.2));
    const speaking = rms >= effThreshold;
    if (speaking) {
      this._heardSpeech = true;
      this._lastSpeechAt = now;
    }
    const maxTimeout = (now - this._startedAt) >= this.maxUtteranceMs;
    const endOfSpeech = this._heardSpeech && !speaking && (now - this._lastSpeechAt) >= this.silenceMs;
    if (maxTimeout || endOfSpeech) this._ended = true;
    return { rms, speaking, endOfSpeech, maxTimeout };
  }
}

module.exports = { Vad };
