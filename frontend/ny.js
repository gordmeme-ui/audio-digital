// Новогодняя версия сайта: старая остаётся по умолчанию
(function () {
  const KEY = 'audio-digital-ny';
  let enabled = localStorage.getItem(KEY) === '1';

  function addToggle() {
    if (document.getElementById('ny-toggle')) return;

    const btn = document.createElement('button');
    btn.id = 'ny-toggle';
    btn.className = 'ny-toggle';
    btn.type = 'button';
    btn.textContent = enabled ? '🎄 Обычная версия' : '🎄 Новогодняя версия';

    btn.addEventListener('click', () => {
      localStorage.setItem(KEY, enabled ? '0' : '1');
      window.location.reload();
    });

    document.body.appendChild(btn);
  }

  function addStyles() {
    if (document.getElementById('ny-stylesheet')) return;

    const link = document.createElement('link');
    link.id = 'ny-stylesheet';
    link.rel = 'stylesheet';
    link.href = '/ny.css';
    document.head.appendChild(link);
    document.body.classList.add('ny-enabled');
  }

  function addGarland() {
    if (document.getElementById('ny-garland')) return;

    const garland = document.createElement('div');
    garland.id = 'ny-garland';
    garland.className = 'ny-garland';

    let bulbs = '<div class="ny-wire"></div>';
    for (let i = 0; i < 25; i++) {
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

    const symbols = ['❄', '❅', '✦', '•'];
    for (let i = 0; i < 60; i++) {
      const flake = document.createElement('span');
      flake.className = 'ny-flake';
      flake.textContent = symbols[Math.floor(Math.random() * symbols.length)];
      flake.style.left = Math.random() * 100 + '%';
      flake.style.fontSize = 8 + Math.random() * 16 + 'px';
      flake.style.opacity = 0.35 + Math.random() * 0.5;
      flake.style.animationDuration = 7 + Math.random() * 12 + 's';
      flake.style.animationDelay = -Math.random() * 15 + 's';
      snow.appendChild(flake);
    }
    document.body.appendChild(snow);
  }

  function init() {
    if (enabled) {
      addStyles();
      addGarland();
      addSnow();
    }
    addToggle();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
