// Общие словари AUDIO DIGITAL

const STATUS_LABELS = {
  Draft: 'Черновик',
  Pending: 'На модерации',
  'In Review': 'В обработке',
  Approved: 'Одобрен',
  Rejected: 'Отклонён',
  Delivered: 'Опубликован'
};

const ROLE_LABELS = {
  OWNER: 'Владелец',
  ADMINISTRATOR: 'Админ',
  MODERATOR: 'Модератор',
  A_AND_R: 'A&R',
  ARTIST: 'Артист'
};

function statusLabel(status) {
  return STATUS_LABELS[status] || status || '—';
}

function roleLabel(role) {
  return ROLE_LABELS[role] || role || '—';
}

function statusCssClass(status) {
  return 'status-' + String(status || '').replace(/\s+/g, '\\ ');
}

// Встроенное подтверждение вместо window.confirm (не блокируется браузером)
// Если пользователь вошёл — в шапке показываем «Кабинет» и «Выйти»
function syncAuthHeader() {
  const token = localStorage.getItem('token');
  if (!token) return;
  // На страницах кабинета своя шапка уже с кнопкой «Выйти» — не трогаем её
  if (document.getElementById('logout-btn')) return;

  const user = JSON.parse(localStorage.getItem('user') || '{}');
  const authBox = document.querySelector('.auth-buttons');
  const nav = document.querySelector('.nav-links');

  let cabinetUrl = '/dashboard.html';
  let cabinetLabel = 'Кабинет';
  if (user.role === 'OWNER' || user.role === 'ADMINISTRATOR') {
    cabinetUrl = '/admin.html';
    cabinetLabel = 'Админка';
  } else if (user.role === 'MODERATOR' || user.role === 'A_AND_R') {
    cabinetUrl = '/moderator.html';
    cabinetLabel = 'Модерация';
  }

  if (authBox && (authBox.querySelector('.btn-login') || authBox.querySelector('.btn-register'))) {
    authBox.innerHTML = `
      <a href="${cabinetUrl}" class="btn-register">${cabinetLabel}</a>
      <button class="btn-login" id="common-logout">Выйти</button>`;

    document.getElementById('common-logout').addEventListener('click', () => {
      localStorage.removeItem('token');
      localStorage.removeItem('user');
      window.location.href = '/';
    });
  }

  if (nav && !nav.querySelector('.account-link')) {
    const link = document.createElement('a');
    link.href = cabinetUrl;
    link.className = 'account-link';
    link.textContent = cabinetLabel;
    nav.appendChild(link);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', syncAuthHeader);
} else {
  syncAuthHeader();
}

function adConfirm(message) {
  return new Promise(resolve => {
    let overlay = document.getElementById('ad-confirm-overlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'ad-confirm-overlay';
      overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,0.72);display:none;align-items:center;justify-content:center;z-index:9999;padding:20px;';
      overlay.innerHTML = `
        <div style="background:#121b16;border:1px solid #1f3329;border-radius:16px;padding:28px;max-width:420px;width:100%;text-align:center;box-shadow:0 8px 32px rgba(0,0,0,.5);">
          <div style="font-size:28px;margin-bottom:12px;">⚠️</div>
          <p class="ad-confirm-message" style="color:#f1f3f2;line-height:1.6;margin-bottom:24px;"></p>
          <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;">
            <button class="ad-confirm-yes" style="padding:12px 22px;border:none;border-radius:8px;background:#d32f2f;color:#fff;font-weight:700;cursor:pointer;font-family:inherit;">Да, продолжить</button>
            <button class="ad-confirm-no" style="padding:12px 22px;border:1px solid #1f3329;border-radius:8px;background:transparent;color:#f1f3f2;cursor:pointer;font-family:inherit;">Отмена</button>
          </div>
        </div>`;
      document.body.appendChild(overlay);
    }

    overlay.querySelector('.ad-confirm-message').textContent = message;
    overlay.style.display = 'flex';

    const yes = overlay.querySelector('.ad-confirm-yes');
    const no = overlay.querySelector('.ad-confirm-no');

    const close = answer => {
      overlay.style.display = 'none';
      yes.onclick = null;
      no.onclick = null;
      resolve(answer);
    };

    yes.onclick = () => close(true);
    no.onclick = () => close(false);
  });
}

// Звук при входе на сайт. Браузер может заблокировать автозапуск —
// в этом случае ждём первое действие пользователя и проигрываем сразу после него.
function playEntrySound() {
  const SOUND_URL = '/assets/starting-windows-hi.mp3';
  const SESSION_KEY = 'ad-entry-sound-played';

  try {
    if (sessionStorage.getItem(SESSION_KEY)) return;
    sessionStorage.setItem(SESSION_KEY, '1');
  } catch (e) {
    // sessionStorage может быть недоступен — тогда звук играет на каждой странице
  }

  const audio = new Audio(SOUND_URL);
  audio.preload = 'auto';
  audio.volume = 0.8;

  const events = ['pointerdown', 'keydown', 'touchstart'];
  const onFirstInteraction = () => {
    audio.play().catch(() => {});
    events.forEach(type => document.removeEventListener(type, onFirstInteraction));
  };

  audio.play().catch(() => {
    events.forEach(type => document.addEventListener(type, onFirstInteraction, { once: true }));
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', playEntrySound);
} else {
  playEntrySound();
}

// Мобильное меню (гамбургер)
function initHamburger() {
  const hamburger = document.getElementById('hamburger');
  const navbar = document.getElementById('navbar');
  if (!hamburger || !navbar || hamburger.dataset.bound) return;
  hamburger.dataset.bound = '1';
  hamburger.addEventListener('click', () => {
    const open = navbar.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  navbar.querySelectorAll('.nav-links a, .auth-buttons a, .auth-buttons button').forEach(a => {
    a.addEventListener('click', () => {
      navbar.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    });
  });
  document.addEventListener('click', (e) => {
    if (navbar.classList.contains('open') && !navbar.contains(e.target)) {
      navbar.classList.remove('open');
      hamburger.setAttribute('aria-expanded', 'false');
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initHamburger);
} else {
  initHamburger();
}
