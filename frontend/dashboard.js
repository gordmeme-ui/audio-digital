// AUDIO DIGITAL - логика личного кабинета

const API_URL = '/api';
const token = localStorage.getItem('token');
const user = JSON.parse(localStorage.getItem('user') || '{}');

// Проверка авторизации
if (!token) {
  window.location.href = '/auth.html';
}

const headers = {
  'Authorization': `Bearer ${token}`
};

async function api(url, options = {}) {
  const response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.message || 'Ошибка запроса');
  }
  return data;
}

function showMessage(elementId, text, type) {
  const el = document.getElementById(elementId);
  el.textContent = text;
  el.className = `auth-message ${type}`;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

// Выход
document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/';
});

// Инициализация
document.addEventListener('DOMContentLoaded', async () => {
  document.getElementById('header-username').textContent = user.name || '';
  document.getElementById('welcome-name').textContent = user.name || 'артист';
  document.getElementById('release-artist').value = user.name || '';

  await loadOverview();
  await loadProfile();
  await loadNotifications();
});

// Переключение секций
document.querySelectorAll('.menu-item').forEach(item => {
  item.addEventListener('click', (e) => {
    const section = e.currentTarget.dataset.section;

    document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
    document.querySelectorAll('.dash-section').forEach(s => s.classList.remove('active'));

    e.currentTarget.classList.add('active');
    document.getElementById(`section-${section}`).classList.add('active');

    if (section === 'releases') loadReleases();
    if (section === 'notifications') loadNotifications();
  });
});

document.getElementById('nav-releases').addEventListener('click', (e) => {
  e.preventDefault();
  document.querySelector('[data-section="releases"]').click();
});

document.getElementById('nav-profile').addEventListener('click', (e) => {
  e.preventDefault();
  document.querySelector('[data-section="profile"]').click();
});

document.getElementById('btn-new-release').addEventListener('click', () => {
  document.querySelector('[data-section="new-release"]').click();
});

// Обзор
async function loadOverview() {
  try {
    const data = await api('/artists/releases');
    const releases = data.releases || [];

    document.getElementById('stat-releases').textContent = releases.length;
    document.getElementById('stat-pending').textContent = releases.filter(r => ['Pending', 'In Review'].includes(r.status)).length;
    document.getElementById('stat-approved').textContent = releases.filter(r => ['Approved', 'Delivered'].includes(r.status)).length;
    document.getElementById('stat-views').textContent = releases.reduce((sum, r) => sum + (r.views || 0), 0);

    await loadNotifications();
  } catch (error) {
    console.error('Ошибка загрузки обзора:', error);
  }
}

// Релизы
async function loadReleases() {
  const container = document.getElementById('releases-list');
  container.innerHTML = '<div class="empty-state">Загрузка...</div>';

  try {
    const data = await api('/artists/releases');
    const releases = data.releases || [];

    if (releases.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🎵</div>
          <h3>У вас пока нет релизов</h3>
          <p>Создайте свой первый релиз, чтобы начать дистрибуцию</p>
        </div>`;
      return;
    }

    container.innerHTML = releases.map(r => `
      <div class="release-item">
        ${r.cover_url
          ? `<img src="${r.cover_url}" class="release-cover" alt="Обложка">`
          : `<div class="release-cover">🎵</div>`}
        <div class="release-info">
          <h3>${escapeHtml(r.title)}</h3>
          <p>${escapeHtml(r.artist_name || '')}</p>
          <div class="release-meta">
            <span class="status-badge status-${r.status.replace(' ', '\\ ')}">${r.status}</span>
            <span class="status-badge">${r.type}</span>
            <span class="status-badge">${r.genre || 'Жанр не указан'}</span>
            ${r.moderator_comment ? `<span style="color:#ff4757;font-size:12px;">💬 ${escapeHtml(r.moderator_comment)}</span>` : ''}
          </div>
        </div>
        <div class="release-actions">
          <button class="btn-small" onclick="viewRelease('${r.id}')">Открыть</button>
          <button class="btn-small danger" onclick="submitForModeration('${r.id}')">На модерацию</button>
        </div>
      </div>
    `).join('');
  } catch (error) {
    container.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
}

window.viewRelease = async function(id) {
  try {
    const data = await api(`/artists/releases/${id}`);
    const r = data.release;
    alert(`Название: ${r.title}\nТип: ${r.type}\nЖанр: ${r.genre || '-'}\nСтатус: ${r.status}\nДата выхода: ${r.release_date || '-'}\n${r.moderator_comment ? 'Комментарий модератора: ' + r.moderator_comment : ''}`);
  } catch (error) {
    alert(error.message);
  }
};

window.submitForModeration = async function(id) {
  if (!confirm('Отправить релиз на модерацию? Проверка занимает до 7 дней.')) return;

  try {
    const data = await api(`/artists/releases/${id}/submit`, { method: 'POST' });
    alert('Релиз отправлен на модерацию');
    loadReleases();
    loadOverview();
  } catch (error) {
    alert(error.message);
  }
};

// Удалить релиз
window.deleteRelease = async function(id) {
  if (!confirm('Удалить релиз?')) return;

  try {
    await api(`/artists/releases/${id}`, { method: 'DELETE' });
    loadReleases();
    loadOverview();
  } catch (error) {
    alert(error.message);
  }
};

// Создание релиза
document.getElementById('release-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const formData = new FormData();
  formData.append('title', document.getElementById('release-title').value);
  formData.append('artistName', document.getElementById('release-artist').value);
  formData.append('type', document.getElementById('release-type').value);
  formData.append('genre', document.getElementById('release-genre').value);
  formData.append('releaseDate', document.getElementById('release-date').value);
  formData.append('label', document.getElementById('release-label').value);
  formData.append('catalogNumber', document.getElementById('release-catalog').value);
  formData.append('description', document.getElementById('release-description').value);

  const cover = document.getElementById('release-cover').files[0];
  const audio = document.getElementById('release-audio').files[0];
  if (cover) formData.append('cover', cover);
  if (audio) formData.append('audio', audio);

  try {
    const response = await fetch(`${API_URL}/artists/releases`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    const data = await response.json();

    if (!response.ok) {
      showMessage('release-message', data.message || 'Ошибка создания релиза', 'error');
      return;
    }

    showMessage('release-message', 'Релиз создан и отправлен на модерацию!', 'success');
    document.getElementById('release-form').reset();
    document.getElementById('release-artist').value = user.name || '';

    setTimeout(() => {
      document.querySelector('[data-section="releases"]').click();
      loadReleases();
      loadOverview();
    }, 1500);
  } catch (error) {
    showMessage('release-message', 'Ошибка соединения с сервером', 'error');
  }
});

document.getElementById('btn-save-draft').addEventListener('click', async () => {
  const formData = new FormData();
  formData.append('title', document.getElementById('release-title').value || 'Черновик');
  formData.append('artistName', document.getElementById('release-artist').value);
  formData.append('type', document.getElementById('release-type').value);
  formData.append('genre', document.getElementById('release-genre').value);
  formData.append('releaseDate', document.getElementById('release-date').value);
  formData.append('label', document.getElementById('release-label').value);
  formData.append('catalogNumber', document.getElementById('release-catalog').value);
  formData.append('description', document.getElementById('release-description').value);
  formData.append('status', 'Draft');

  const cover = document.getElementById('release-cover').files[0];
  const audio = document.getElementById('release-audio').files[0];
  if (cover) formData.append('cover', cover);
  if (audio) formData.append('audio', audio);

  try {
    const response = await fetch(`${API_URL}/artists/releases`, {
      method: 'POST',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    const data = await response.json();

    if (!response.ok) {
      showMessage('release-message', data.message || 'Ошибка сохранения', 'error');
      return;
    }

    showMessage('release-message', 'Черновик сохранён', 'success');
    setTimeout(() => {
      document.querySelector('[data-section="releases"]').click();
      loadReleases();
      loadOverview();
    }, 1200);
  } catch (error) {
    showMessage('release-message', 'Ошибка соединения с сервером', 'error');
  }
});

// Профиль
async function loadProfile() {
  try {
    const data = await api('/artists/profile');
    const p = data.profile || {};

    document.getElementById('profile-name').value = p.artist_name || user.name || '';
    document.getElementById('profile-email').value = data.user.email || '';
    document.getElementById('profile-bio').value = p.bio || '';
    document.getElementById('profile-country').value = p.country || '';
    document.getElementById('profile-city').value = p.city || '';
    document.getElementById('profile-label').value = p.label || '';
  } catch (error) {
    console.error('Ошибка загрузки профиля:', error);
  }
}

document.getElementById('profile-form').addEventListener('submit', async (e) => {
  e.preventDefault();

  const formData = new FormData();
  formData.append('artistName', document.getElementById('profile-name').value);
  formData.append('bio', document.getElementById('profile-bio').value);
  formData.append('country', document.getElementById('profile-country').value);
  formData.append('city', document.getElementById('profile-city').value);
  formData.append('label', document.getElementById('profile-label').value);

  const avatar = document.getElementById('profile-avatar').files[0];
  if (avatar) formData.append('avatar', avatar);

  try {
    const response = await fetch(`${API_URL}/artists/profile`, {
      method: 'PUT',
      headers: { 'Authorization': `Bearer ${token}` },
      body: formData
    });
    const data = await response.json();

    if (!response.ok) {
      showMessage('profile-message', data.message || 'Ошибка сохранения', 'error');
      return;
    }

    showMessage('profile-message', 'Профиль сохранён', 'success');
    user.name = document.getElementById('profile-name').value;
    localStorage.setItem('user', JSON.stringify(user));
    document.getElementById('header-username').textContent = user.name;
  } catch (error) {
    showMessage('profile-message', 'Ошибка соединения с сервером', 'error');
  }
});

// Уведомления
async function loadNotifications() {
  try {
    const data = await api('/artists/notifications');
    const notifications = data.notifications || [];

    document.getElementById('notif-badge').textContent = notifications.filter(n => !n.is_read).length;

    const container = document.getElementById('notifications-list');
    if (notifications.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">🔔</div>
          <h3>Уведомлений нет</h3>
          <p>Здесь появятся уведомления о статусе ваших релизов</p>
        </div>`;
      return;
    }

    container.innerHTML = notifications.map(n => `
      <div class="notification-item ${n.is_read ? '' : 'unread'}">
        <div class="notification-icon">${n.type === 'success' ? '✅' : n.type === 'error' ? '❌' : 'ℹ️'}</div>
        <div class="notification-content">
          <h4>${escapeHtml(n.title)}</h4>
          <p>${escapeHtml(n.message)}</p>
          <div class="notification-time">${new Date(n.created_at).toLocaleString('ru-RU')}</div>
        </div>
      </div>
    `).join('');
  } catch (error) {
    console.error('Ошибка загрузки уведомлений:', error);
  }
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}