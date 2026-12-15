'use strict';

(function () {
  const glow = document.getElementById('glow');
  window.heyBuddyGlow.onUpdate(data => {
    if (!data) return;
    document.body.dataset.reduce = data.reduceMotion ? '1' : '0';
    glow.style.setProperty('--lv', String(Math.max(0, Math.min(1, Number(data.micLevel || 0)))));
    glow.classList.toggle('active', !!data.active);
  });
})();
