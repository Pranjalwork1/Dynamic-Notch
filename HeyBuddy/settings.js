
'use strict';

const HEY_BUDDY_DEFAULTS = Object.freeze({
  enabled: false,
  wakeSensitivity: 0.5,
  micDeviceId: 'default',
  language: 'en-US',
  voiceReplies: true,
  style: 'hybrid',          // 'hybrid' | 'glow' | 'island' | 'chip'
  searchProvider: 'gemini', // 'gemini' | 'tavily' | 'brave'
  model: 'gemini-flash-latest',
  reduceMotion: false,
  legacyDebugBar: false,
  consentGiven: false,
  storeTranscripts: false
});

const STYLES = ['hybrid', 'glow', 'island', 'chip'];
const PROVIDERS = ['gemini', 'tavily', 'brave'];

function cleanHeyBuddySettings(raw, base = HEY_BUDDY_DEFAULTS) {
  const s = { ...HEY_BUDDY_DEFAULTS, ...(base || {}), ...(raw && typeof raw === 'object' ? raw : {}) };
  s.enabled = !!s.enabled;
  s.voiceReplies = s.voiceReplies !== false;
  s.reduceMotion = !!s.reduceMotion;
  s.legacyDebugBar = !!s.legacyDebugBar;
  s.consentGiven = !!s.consentGiven;
  s.storeTranscripts = !!s.storeTranscripts;
  const sens = Number(s.wakeSensitivity);
  s.wakeSensitivity = Number.isFinite(sens) ? Math.min(1, Math.max(0, Math.round(sens * 20) / 20)) : 0.5;
  s.micDeviceId = typeof s.micDeviceId === 'string' && s.micDeviceId.trim() ? s.micDeviceId.trim().slice(0, 160) : 'default';
  s.language = typeof s.language === 'string' && s.language.trim() ? s.language.trim().slice(0, 24) : 'en-US';
  if (!STYLES.includes(s.style)) s.style = HEY_BUDDY_DEFAULTS.style;
  if (!PROVIDERS.includes(s.searchProvider)) s.searchProvider = HEY_BUDDY_DEFAULTS.searchProvider;
  s.model = typeof s.model === 'string' && s.model.trim() ? s.model.trim().slice(0, 80) : HEY_BUDDY_DEFAULTS.model;
  return s;
}

/**
 * Compute top-right card window bounds within the active display's workArea.
 * Keeps 16px margin from edges and sits below the top notch row (64px from workArea top).
 */
function computeCardBounds(workArea, opts = {}) {
  const wa = workArea || { x: 0, y: 0, width: 1920, height: 1080 };
  const pad = 12; // transparent shadow margin inside the BrowserWindow
  const cardW = opts.expanded ? 520 : 400;
  const maxCardH = Math.max(220, wa.height - 96);
  const cardH = Math.min(maxCardH, Math.max(92, Math.round(opts.contentHeight || 420)));
  const width = Math.min(cardW + pad * 2, Math.max(280, wa.width - 16));
  const height = Math.min(cardH + pad * 2, wa.height - 72);
  const x = Math.round(wa.x + wa.width - width - (16 - pad));
  const y = Math.round(wa.y + 64 - pad);
  return { x, y, width, height };
}

module.exports = { HEY_BUDDY_DEFAULTS, STYLES, cleanHeyBuddySettings, computeCardBounds };
