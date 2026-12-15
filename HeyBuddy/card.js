'use strict';

(function () {
  const $ = s => document.querySelector(s);
  const api = window.heyBuddyCard;
  const stage = $('#stage');
  const cmdBar = $('#cmdForm');
  const cmdInput = $('#cmdInput');
  const thinkText = $('#thinkText');
  const chip = $('#chip');
  const chipText = $('#chipText');
  const card = $('#card');
  const qBubble = $('#qBubble');
  const ansTitle = $('#ansTitle');
  const ansBody = $('#ansBody');
  const confirmRow = $('#confirmRow');
  const confirmBtn = $('#confirmBtn');
  const srcRow = $('#srcRow');
  const askInput = $('#askInput');

  let expanded = false;
  let streamToken = 0;
  let lastStreamed = '';
  let micLevel = 0.35;
  let curState = 'Idle';
  let wakeActive = false;
  let capture = null;
  let lastSentH = 0;
  let lastSentExpanded = false;

  function ensureCapture() {
    if (capture || !window.HeyBuddyAudioCapture) return capture;
    capture = new window.HeyBuddyAudioCapture({
      onFrame: f => {
        if (curState === 'Listening') api.sendAudioFrame && api.sendAudioFrame(f);
        else if (wakeActive) api.sendWakeFrame && api.sendWakeFrame(f);
      },
      onError: msg => api.sendAudioError && api.sendAudioError(msg),
      onDeviceLost: msg => api.sendAudioError && api.sendAudioError(msg)
    });
    return capture;
  }

  ['#cmdWv', '#chipWv'].forEach(sel => {
    const el = $(sel);
    if (el) el.innerHTML = '<i></i>'.repeat(9);
  });

  setInterval(() => {
    const active = curState === 'Listening' || curState === 'Responding';
    const lv = active ? Math.max(0.15, micLevel) : 0.1;
    document.querySelectorAll('.wv').forEach(w => {
      Array.from(w.children).forEach((b, i) => {
        b.style.height = (16 + Math.random() * 84 * lv * (1 - Math.abs(i - 4) * 0.08)) + '%';
      });
    });
  }, 95);

  function streamAnswer(text) {
    const t = String(text || '');
    if (t === lastStreamed) return;
    // Live token stream: if incoming text extends what's already shown, append immediately
    if (lastStreamed && t.startsWith(lastStreamed)) {
      lastStreamed = t;
      ansBody.textContent = t;
      syncSize();
      return;
    }
    lastStreamed = t;
    const tok = ++streamToken;
    if (document.body.dataset.reduce === '1' || t.length < 40) {
      ansBody.textContent = t;
      syncSize();
      return;
    }
    const words = t.split(' ');
    ansBody.textContent = '';
    let i = 0;
    const step = () => {
      if (tok !== streamToken) return;
      i = Math.min(words.length, i + 2);
      ansBody.textContent = words.slice(0, i).join(' ');
      syncSize();
      if (i < words.length) setTimeout(step, 45);
    };
    step();
  }

  function syncSize() {
    const h = Math.ceil(stage.getBoundingClientRect().height);
    if (h > 0 && (h !== lastSentH || expanded !== lastSentExpanded)) {
      lastSentH = h;
      lastSentExpanded = expanded;
      api.resize(h, expanded);
    }
  }

  if (typeof ResizeObserver !== 'undefined') {
    new ResizeObserver(syncSize).observe(stage);
  }

  function render(evt) {
    const snap = (evt && evt.snapshot) || evt;
    if (!snap) return;
    const ui = (evt && evt.ui) || {};
    const style = ui.style || 'hybrid';
    const prevState = curState;
    curState = snap.state;
    wakeActive = !!(ui.wakeEnabled && (snap.state === 'Idle' || snap.state === 'Responding'));
    micLevel = typeof ui.micLevel === 'number' ? ui.micLevel : 0.35;

    document.body.dataset.state = snap.state;
    document.body.dataset.style = style;
    document.body.dataset.reduce = ui.reduceMotion ? '1' : '0';
    document.body.style.setProperty('--lv', String(micLevel));

    const showCmd = (style === 'hybrid' || style === 'glow') && (snap.state === 'Listening' || snap.state === 'Thinking');
    const showChip = style === 'chip' && (snap.state === 'Listening' || snap.state === 'Thinking' || snap.state === 'Responding');
    const showCard = (style !== 'island') && snap.state === 'Responding';

    cmdBar.classList.toggle('show', showCmd);
    chip.classList.toggle('show', showChip);
    card.classList.toggle('show', showCard);

    if (snap.state === 'Listening') {
      if (prevState !== 'Listening') {
        micMuted = false;
        if (cmdMic) cmdMic.classList.remove('muted');
      }
      lastStreamed = '';
      if (!micMuted) {
        const cap = ensureCapture();
        if (cap) cap.start('default');
      }
      const hint = micMuted ? 'Mic paused (click mic to resume or type)' : (snap.error || snap.partial || 'Listening… (click to type)');
      cmdInput.placeholder = hint;
      chipText.textContent = snap.error || snap.partial || 'Listening…';
    } else if (wakeActive) {
      const cap = ensureCapture();
      if (cap) cap.start('default');
    } else {
      if (capture) capture.stop();
    }
    if (snap.state === 'Thinking') {
      lastStreamed = '';
      const msg = snap.searching ? 'Searching the web…' : 'Thinking…';
      thinkText.textContent = msg;
      chipText.textContent = msg;
    } else if (snap.state === 'Responding') {
      chipText.textContent = 'Buddy is answering';
      qBubble.textContent = snap.question || '';
      ansTitle.textContent = snap.title || 'Buddy';
      streamAnswer(snap.answer || '');

      if (confirmRow && confirmBtn) {
        const pa = snap.pendingAction;
        confirmRow.hidden = !pa;
        if (pa) confirmBtn.textContent = `Tap to ${pa.label || pa.setting}`;
      }

      const sources = Array.isArray(snap.sources) ? snap.sources : [];
      srcRow.textContent = '';
      if (sources.length) {
        const countChip = document.createElement('span');
        countChip.textContent = `${sources.length} source${sources.length > 1 ? 's' : ''}`;
        srcRow.appendChild(countChip);
        const webChip = document.createElement('span');
        webChip.textContent = sources[0].domain || 'Web';
        srcRow.appendChild(webChip);
      } else {
        srcRow.innerHTML = '<span>Web</span>';
      }
    }

    requestAnimationFrame(syncSize);
  }

  // Only take keyboard focus when the user clicks an input field (or anywhere on the command bar)
  cmdBar.addEventListener('pointerdown', e => {
    if (e.target.closest('button')) return;
    api.focusInput('cmd');
  });
  askInput.addEventListener('pointerdown', () => api.focusInput('ask'));
  if (api.onFocusTarget) {
    api.onFocusTarget(which => {
      const target = which === 'ask' ? askInput : cmdInput;
      if (target) target.focus();
    });
  }
  cmdInput.addEventListener('input', () => {
    if (cmdInput.value.trim() && capture) capture.stop();
  });

  cmdBar.addEventListener('submit', e => {
    e.preventDefault();
    const text = cmdInput.value.trim();
    if (!text) return;
    cmdInput.value = '';
    api.submit(text);
  });

  $('#askForm').addEventListener('submit', e => {
    e.preventDefault();
    const text = askInput.value.trim();
    if (text) {
      askInput.value = '';
      api.submit(text);
    } else {
      api.ptt();
    }
  });

  $('#plusBtn').addEventListener('click', () => {
    askInput.focus();
    api.focusInput();
  });

  const cmdMic = $('#cmdMic');
  let micMuted = false;

  if (cmdMic) {
    cmdMic.addEventListener('click', () => {
      micMuted = !micMuted;
      cmdMic.classList.toggle('muted', micMuted);
      if (micMuted) {
        if (capture) capture.stop();
        cmdInput.placeholder = 'Mic paused (click mic to resume or type)';
      } else if (curState === 'Listening') {
        const cap = ensureCapture();
        if (cap) cap.start('default');
        cmdInput.placeholder = 'Listening… (click to type)';
      }
    });
  }
  if (confirmBtn) confirmBtn.addEventListener('click', () => api.confirmAction && api.confirmAction());
  $('#cmdCancel').addEventListener('click', () => api.cancel());
  $('#closeBtn').addEventListener('click', () => api.dismiss());
  $('#expandBtn').addEventListener('click', () => {
    expanded = !expanded;
    document.body.dataset.expanded = expanded ? '1' : '0';
    syncSize();
  });

  // Esc handled only when the card window itself has focus
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      api.cancel();
    }
  });

  api.onState(render);
  api.getState().then(render).catch(() => {});
})();
