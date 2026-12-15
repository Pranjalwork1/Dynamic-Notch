'use strict';

(function () {
  const $ = s => document.querySelector(s);
  const api = window.heyBuddy;

  function render(evt) {
    const snap = (evt && evt.snapshot) || evt;
    const ui = (evt && evt.ui) || {};
    if (snap && snap.state) {
      $('#curState').textContent = snap.state;
      document.querySelectorAll('#states button').forEach(b => b.classList.toggle('on', b.dataset.s === snap.state));
    }
    if (ui.style) {
      document.querySelectorAll('#styles button').forEach(b => b.classList.toggle('on', b.dataset.st === ui.style));
    }
    if (typeof ui.micLevel === 'number') {
      const pct = Math.round(ui.micLevel * 100);
      $('#micRange').value = String(pct);
      $('#micVal').textContent = pct + '%';
    }
    if (typeof ui.reduceMotion === 'boolean') $('#reduceChk').checked = ui.reduceMotion;
    if (typeof ui.legacyDebugBar === 'boolean') $('#legacyChk').checked = ui.legacyDebugBar;
    if (typeof ui.voiceReplies === 'boolean') $('#ttsChk').checked = ui.voiceReplies;
    if (typeof ui.wakeEnabled === 'boolean') $('#wakeChk').checked = ui.wakeEnabled;
    if (typeof ui.wakeSensitivity === 'number') {
      const wp = Math.round(ui.wakeSensitivity * 100);
      $('#wakeSensRange').value = String(wp);
      $('#wakeSensVal').textContent = wp + '%';
    }
    if (ui.wakeDiag) {
      const d = ui.wakeDiag;
      const ago = d.lastWakeAt ? Math.round((Date.now() - d.lastWakeAt) / 1000) + 's ago' : 'never';
      $('#wakeDiag').textContent = d.error
        ? 'Wake error: ' + d.error
        : 'Engine: ' + (d.engine || '-') + ' | listening: ' + (d.active ? 'yes' : 'no') +
          '\nMic frames: ' + d.frames + ' | level: ' + Math.round(d.peak * 100) + '%' +
          '\nLast wake: ' + (d.lastKeyword || '-') + ' (' + ago + ')';
    }
    if (typeof ui.falseTriggers === 'number') $('#falseCount').textContent = String(ui.falseTriggers);
  }

  document.querySelectorAll('#states button').forEach(b => {
    b.addEventListener('click', () => api.forceState(b.dataset.s));
  });
  document.querySelectorAll('#styles button').forEach(b => {
    b.addEventListener('click', () => api.setUi({ style: b.dataset.st }));
  });
  $('#micRange').addEventListener('input', e => {
    const v = Number(e.target.value) / 100;
    $('#micVal').textContent = e.target.value + '%';
    api.setUi({ micLevel: v });
  });
  $('#reduceChk').addEventListener('change', e => api.setUi({ reduceMotion: e.target.checked }));
  $('#legacyChk').addEventListener('change', e => api.setUi({ legacyDebugBar: e.target.checked }));
  $('#ttsChk').addEventListener('change', e => api.setUi({ voiceReplies: e.target.checked }));
  $('#wakeChk').addEventListener('change', e => api.setUi({ wakeEnabled: e.target.checked }));
  $('#wakeSensRange').addEventListener('input', e => {
    $('#wakeSensVal').textContent = e.target.value + '%';
    api.setUi({ wakeSensitivity: Number(e.target.value) / 100 });
  });
  $('#falseAddBtn').addEventListener('click', () => api.markFalseTrigger());
  $('#falseResetBtn').addEventListener('click', () => api.setUi({ falseTriggers: 0 }));
  $('#sampleBtn').addEventListener('click', () => api.submit("What's a good way to plan a study week?"));
  $('#clearMemBtn').addEventListener('click', () => api.clearMemory());
  $('#pttBtn').addEventListener('click', () => api.ptt());

  const refreshKeys = () => api.getKeys && api.getKeys().then(st => {
    $('#keyStatus').textContent = st && st.gemini ? `Saved: ${st.gemini}` : 'Not set (Phase 4 uses Gemini key)';
  }).catch(() => {});
  $('#saveKeyBtn').addEventListener('click', async () => {
    const v = $('#geminiKey').value.trim();
    if (!v) return;
    await api.setKey('gemini', v);
    $('#geminiKey').value = '';
    refreshKeys();
  });
  refreshKeys();

  api.onState(render);
  Promise.all([api.getState(), api.getUi()]).then(([snap, ui]) => render({ snapshot: snap, ui })).catch(() => {});
})();
