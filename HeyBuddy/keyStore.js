'use strict';

const fs = require('fs');
const path = require('path');

/**
 * Secure API key storage backed by Electron safeStorage (Windows DPAPI).
 * Never stores plaintext keys in settings.json or the repository.
 */
class KeyStore {
  constructor({ filePath, safeStorage }) {
    this._file = filePath;
    this._safe = safeStorage;
    this._cache = null;
  }

  _load() {
    if (this._cache) return this._cache;
    try {
      this._cache = JSON.parse(fs.readFileSync(this._file, 'utf8'));
      if (!this._cache || typeof this._cache !== 'object') this._cache = {};
    } catch {
      this._cache = {};
    }
    return this._cache;
  }

  _save() {
    if (!this._file) return;
    try {
      fs.mkdirSync(path.dirname(this._file), { recursive: true });
      const tmp = this._file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(this._cache || {}));
      fs.renameSync(tmp, this._file);
    } catch {}
  }

  _canEncrypt() {
    return !!(this._safe && typeof this._safe.isEncryptionAvailable === 'function' && this._safe.isEncryptionAvailable());
  }

  setKey(provider, value) {
    const data = this._load();
    const k = String(provider || '').trim().toLowerCase();
    const v = String(value || '').trim();
    if (!k) return false;
    if (!v) {
      delete data[k];
      this._save();
      return true;
    }
    // Never persist a key unencrypted: without OS-level encryption (DPAPI) we refuse to store it.
    if (!this._canEncrypt()) return false;
    data[k] = { enc: true, data: this._safe.encryptString(v).toString('base64') };
    this._save();
    return true;
  }

  getKey(provider) {
    const data = this._load();
    const k = String(provider || '').trim().toLowerCase();
    const entry = data[k];
    if (!entry || !entry.data) return '';
    try {
      const buf = Buffer.from(entry.data, 'base64');
      if (entry.enc && this._canEncrypt()) return this._safe.decryptString(buf);
    } catch {}
    return '';
  }

  hasKey(provider) {
    return !!this.getKey(provider);
  }

  getMasked(provider) {
    const v = this.getKey(provider);
    if (!v) return '';
    if (v.length <= 8) return '••••••••';
    return v.slice(0, 4) + '••••' + v.slice(-4);
  }

  status() {
    return {
      gemini: this.getMasked('gemini'),
      tavily: this.getMasked('tavily'),
      brave: this.getMasked('brave')
    };
  }
}

module.exports = { KeyStore };
