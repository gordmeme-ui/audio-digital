// Новогодняя версия AUDIO DIGITAL
(function () {
  const params = new URLSearchParams(window.location.search);
  if (params.get('old') === '1') return;

  const STORAGE_KEY = 'ad_ny_vibe';
  const saved = localStorage.getItem(STORAGE_KEY);
  let enabled = saved !== 'off';

  function addStyles() {
    if (document.getElementById('ny-stylesheet')) return;
    const link = document.createElement('link');
    link.id = 'ny-stylesheet';
    link.rel = 'stylesheet';
    link.href = '/ny.css';
    document.head.appendChild(link);
  }

  function addGarland() {
    if (document.getElementById('ny-garland')) return;
    const garland = document.createElement('div');
    garland.id = 'ny-garland';
    garland.className = 'ny-garland';
    garland.setAttribute('aria-hidden', 'true');
    let bulbs = '<div class="ny-wire"></div>';
    const count = window.innerWidth < 600 ? 18 : 28;
    for (let i = 0; i < count; i++) {
      bulbs += `<span class="ny-bulb" style="--i:${i}"></span>`;
    }
    garland.innerHTML = bulbs;
    document.body.appendChild(garland);
  }

  function addSnow() {
    if (document.getElementById('ny-snow')) return;
    const snow = document.createElement('div');
    snow.id = 'ny-snow';
    snow.className = 'ny-snow';
    snow.setAttribute('aria-hidden', 'true');
    const symbols = ['❄', '❅', '❆', '✦', '•'];
    const count = window.innerWidth < 600 ? 36 : 72;
    for (let i = 0; i < count; i++) {
      const flake = document.createElement('span');
      flake.className = 'ny-flake';
      flake.textContent = symbols[Math.floor(Math.random() * symbols.length)];
      const size = 7 + Math.random() * 15;
      flake.style.left = Math.random() * 100 + '%';
      flake.style.fontSize = size.toFixed(1) + 'px';
      flake.style.opacity = (0.25 + Math.random() * 0.55).toFixed(2);
      flake.style.animationDuration = (8 + Math.random() * 14).toFixed(2) + 's';
      flake.style.animationDelay = (-Math.random() * 18).toFixed(2) + 's';
      snow.appendChild(flake);
    }
    document.body.appendChild(snow);
  }

  function addHeroBadge() {
    const hero = document.querySelector('.hero-content');
    if (!hero || hero.querySelector('.ny-badge')) return;
    const badge = document.createElement('div');
    badge.className = 'ny-badge';
    badge.innerHTML = '<span class="ny-badge-dot" aria-hidden="true"></span><span>Зимний вайб на AUDIO DIGITAL</span>';
    hero.insertBefore(badge, hero.firstChild);
  }

  function addToggle() {
    if (document.getElementById('ny-toggle')) return;
    const btn = document.createElement('button');
    btn.id = 'ny-toggle';
    btn.type = 'button';
    btn.className = 'ny-toggle';
    updateToggleLabel(btn);
    btn.addEventListener('click', function () {
      enabled = !enabled;
      localStorage.setItem(STORAGE_KEY, enabled ? 'on' : 'off');
      applyState();
      updateToggleLabel(btn);
    });
    document.body.appendChild(btn);
  }

  function updateToggleLabel(btn) {
    btn.textContent = enabled ? '❄ НГ: вкл' : '❄ НГ: выкл';
    btn.setAttribute('aria-pressed', enabled ? 'true' : 'false');
    btn.title = enabled ? 'Выключить новогодний вайб' : 'Включить новогодний вайб';
  }

  function removeNodes() {
    ['ny-garland', 'ny-snow'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.remove();
    });
    const badge = document.querySelector('.ny-badge');
    if (badge) badge.remove();
    document.body.classList.remove('ny-enabled');
  }

  function applyState() {
    if (enabled) {
      addStyles();
      document.body.classList.add('ny-enabled');
      addGarland();
      addSnow();
      addHeroBadge();
    } else {
      removeNodes();
    }
  }

  function init() {
    addStyles();
    addToggle();
    applyState();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
