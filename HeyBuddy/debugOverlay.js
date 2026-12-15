'use strict';

(function () {
  const $ = s => document.querySelector(s);
  const api = window.heyBuddy;
  const badge = $('#stateBadge');
  const input = $('#q');
  const card = $('#card');
  const qText = $('#qText');
  const ansTitle = $('#ansTitle');
  const ansBody = $('#ansBody');
  const transInfo = $('#transInfo');
  const errInfo = $('#errInfo');

  function render(evt) {
    const snap = (evt && evt.snapshot) || evt;
    if (!snap) return;
    badge.textContent = snap.state;
    badge.dataset.state = snap.state;

    if (evt && evt.from && evt.to && evt.event) {
      transInfo.textContent = `${evt.from} → ${evt.to} (${evt.event})`;
    }
    errInfo.textContent = snap.error || '';

    if (snap.state === 'Listening') {
      input.disabled = false;
      input.placeholder = 'Listening… type a question and press Enter';
      card.hidden = !snap.answer;
      setTimeout(() => input.focus(), 20);
    } else if (snap.state === 'Thinking') {
      input.disabled = true;
      card.hidden = false;
      qText.textContent = snap.question || '';
      ansTitle.textContent = snap.searching ? 'Searching the web…' : 'Thinking…';
      ansBody.textContent = 'Waiting for reply…';
    } else if (snap.state === 'Responding') {
      input.disabled = false;
      input.placeholder = 'Ask a follow-up…';
      card.hidden = false;
      qText.textContent = snap.question || '';
      ansTitle.textContent = snap.title || 'Buddy';
      ansBody.textContent = snap.answer || '';
    } else {
      input.disabled = false;
      card.hidden = true;
    }
  }

  $('#form').addEventListener('submit', e => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    api.submit(text);
  });

  $('#closeBtn').addEventListener('click', () => api.dismiss());
  window.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      e.preventDefault();
      api.cancel();
    }
  });

  api.onState(render);
  api.getState().then(render).catch(() => {});
})();
