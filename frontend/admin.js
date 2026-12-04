// AUDIO DIGITAL - логика админ-панели

const API_URL = '/api';
const token = localStorage.getItem('token');
const user = JSON.parse(localStorage.getItem('user') || '{}');

if (!token) window.location.href = '/auth.html';
if (user.role && !['OWNER', 'ADMINISTRATOR'].includes(user.role)) {
  window.location.href = '/dashboard.html';
}

const headers = { 'Authorization': `Bearer ${token}` };

async function api(url, options = {}) {
  const response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  const data = await response.json();

  if (response.status === 401 || response.status === 403) {
    window.location.href = '/auth.html';
    throw new Error('Нет доступа');
  }

  if (!response.ok) throw new Error(data.message || 'Ошибка запроса');
  return data;
}

document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/';
});

document.getElementById('header-username').textContent = user.name || 'Администратор';

document.querySelectorAll('.menu-item').forEach(item => {
  item.addEventListener('click', (e) => {
    const section = e.currentTarget.dataset.section;
    document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
    document.querySelectorAll('.dash-section').forEach(s => s.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.getElementById(`section-${section}`).classList.add('active');

    const loaders = {
      overview: loadOverview, users: loadUsers, releases: loadReleases,
      freshtunes: loadFreshTunes,
      'delete-release': () => {},
      fasttrack: loadFastTrack, staff: loadStaff, news: loadNews,
      logs: loadLogs, settings: loadSettings
    };
    loaders[section]();
  });
});

// Статистика
async function loadOverview() {
  try {
    const data = await api('/admin/dashboard');

    document.getElementById('admin-stats').innerHTML = `
      <div class="stat-card"><div class="stat-icon green">👥</div><div><span class="stat-number">${data.totalUsers}</span><span class="stat-label">Пользователей</span></div></div>
      <div class="stat-card"><div class="stat-icon blue">🎵</div><div><span class="stat-number">${data.totalReleases}</span><span class="stat-label">Релизов</span></div></div>
      <div class="stat-card"><div class="stat-icon yellow">⏳</div><div><span class="stat-number">${data.pendingUsers}</span><span class="stat-label">Ожидают одобрения</span></div></div>
      <div class="stat-card"><div class="stat-icon blue">📰</div><div><span class="stat-number">${data.newsCount}</span><span class="stat-label">Новостей</span></div></div>
    `;

    const roles = data.users.map(r => `${roleLabel(r.role)}: ${r.count}`).join(' · ');
    const statuses = data.releases.map(r => `${statusLabel(r.status)}: ${r.count}`).join(' · ');

    document.getElementById('detailed-stats').innerHTML = `
      <h3>Детализация</h3>
      <p style="color:var(--text-muted);">Пользователи по ролям: <strong style="color:var(--green-light);">${roles || 'нет'}</strong></p>
      <p style="color:var(--text-muted);">Релизы по статусам: <strong style="color:var(--green-light);">${statuses || 'нет'}</strong></p>
    `;
  } catch (error) {
    console.error(error);
  }
}

// Пользователи
async function loadUsers() {
  const tbody = document.getElementById('users-table');
  try {
    const data = await api('/admin/users');
    tbody.innerHTML = (data.users || []).map(u => `
      <tr>
        <td>${escapeHtml(u.name)}</td>
        <td>${escapeHtml(u.email)}</td>
        <td><span class="status-badge">${roleLabel(u.role)}</span></td>
        <td>
          ${u.is_approved === false ? '<span class="status-badge status-Pending">⏳ Ожидает одобрения</span>' : '<span class="status-badge status-Approved">✅ Одобрен</span>'}
          ${u.is_active === false ? '<br><span class="status-badge status-Rejected">Заблокирован</span>' : ''}
        </td>
        <td>${new Date(u.created_at).toLocaleDateString('ru-RU')}</td>
        <td class="actions-cell">
          ${u.is_approved === false ? `<button class="btn-small" onclick="approveUser('${u.id}', true)">Одобрить</button><button class="btn-small danger" onclick="approveUser('${u.id}', false)">Отклонить</button>` : ''}
          <select onchange="changeRole('${u.id}', this.value)" class="filter-select" style="padding:6px 10px;font-size:12px;">
            <option value="ARTIST" ${u.role === 'ARTIST' ? 'selected' : ''}>Артист</option>
            <option value="MODERATOR" ${u.role === 'MODERATOR' ? 'selected' : ''}>Модератор</option>
            <option value="A_AND_R" ${u.role === 'A_AND_R' ? 'selected' : ''}>A&R</option>
            <option value="ADMINISTRATOR" ${u.role === 'ADMINISTRATOR' ? 'selected' : ''}>Админ</option>
            <option value="OWNER" ${u.role === 'OWNER' ? 'selected' : ''}>Владелец</option>
          </select>
          <button class="btn-small" onclick="editCredentials('${u.id}')">Email/пароль</button>
          <button class="btn-small" onclick="toggleBlock('${u.id}', ${!u.is_active})">${u.is_active ? 'Блок' : 'Разблок'}</button>
          <button class="btn-small danger" onclick="deleteUser('${u.id}')">Удал</button>
        </td>
      </tr>
    `).join('');
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="6">${error.message}</td></tr>`;
  }
}

window.editCredentials = async function(id) {
  const email = prompt('Новый email (пусто — не менять):');
  if (email === null) return;
  const password = prompt('Новый пароль (пусто — не менять):');
  if (password === null) return;

  const body = {};
  if (email.trim()) body.email = email.trim();
  if (password) body.password = password;

  if (Object.keys(body).length === 0) return;

  try {
    await api(`/admin/users/${id}/credentials`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    alert('Данные обновлены');
    loadUsers();
  } catch (error) {
    alert(error.message);
  }
};

window.approveUser = async function(id, approved) {
  if (!await adConfirm(approved ? 'Одобрить этого пользователя?' : 'Отклонить заявку?')) return;

  try {
    await api(`/admin/users/${id}/approve`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ approved })
    });
    loadUsers();
    loadOverview();
  } catch (error) {
    alert(error.message);
  }
};

window.changeRole = async function(id, role) {
  try {
    await api(`/admin/users/${id}/role`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ role })
    });
    alert('Роль обновлена');
  } catch (error) { alert(error.message); }
};

window.toggleBlock = async function(id, isActive) {
  try {
    await api(`/admin/users/${id}/block`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive })
    });
    loadUsers();
  } catch (error) { alert(error.message); }
};

window.deleteUser = async function(id) {
  if (!await adConfirm('Удалить пользователя?')) return;
  try {
    await api(`/admin/users/${id}`, { method: 'DELETE' });
    loadUsers();
  } catch (error) { alert(error.message); }
};

// Релизы
async function loadReleases() {
  const container = document.getElementById('admin-releases');
  const status = document.getElementById('status-filter').value;

  try {
    const data = await api(`/admin/releases${status ? `?status=${encodeURIComponent(status)}` : ''}`);
    container.innerHTML = (data.releases || []).length === 0
      ? '<div class="empty-state"><h3>Релизов нет</h3></div>'
      : (data.releases || []).map(r => `
        <div class="release-item">
          <div class="release-info">
            <h3>${escapeHtml(r.title)}</h3>
            <p>${escapeHtml(r.artist || r.artist_name || '')} · ${escapeHtml(r.artist_email || '')}</p>
            <div class="release-meta">
              <span class="status-badge ${statusCssClass(r.status)}">${statusLabel(r.status)}</span>
              <span class="status-badge">${r.type}</span>
              ${r.moderator_comment ? `<span style="color:#ff4757;font-size:12px;">💬 ${escapeHtml(r.moderator_comment)}</span>` : ''}
            </div>
          </div>
          <div class="release-actions">
            <button class="btn-small" onclick="setPlatformLink('${r.id}')">Ссылка</button>
            <button class="btn-small" onclick="postToTelegram('${r.id}')">📢 Telegram</button>
            <button class="btn-small danger" onclick="deleteRelease('${r.id}')">Удалить</button>
          </div>
        </div>`).join('');
  } catch (error) {
    container.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
}

document.getElementById('status-filter').addEventListener('change', loadReleases);

window.deleteRelease = async function(id) {
  if (!await adConfirm('Удалить релиз?')) return;
  try {
    await api(`/admin/releases/${id}`, { method: 'DELETE' });
    loadReleases();
  } catch (error) { alert(error.message); }
};

// Поиск и удаление релиза по ID
let foundReleaseId = null;

document.getElementById('find-release-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = document.getElementById('delete-release-id').value.trim();
  const box = document.getElementById('delete-release-result');
  foundReleaseId = null;
  box.innerHTML = '<div class="empty-state">Поиск...</div>';

  try {
    const data = await api(`/releases/${encodeURIComponent(id)}`);
    const r = data.release;
    foundReleaseId = r.id;
    box.innerHTML = `
      <div class="release-item">
        <div class="release-info">
          <h3>${escapeHtml(r.title)}</h3>
          <p>${escapeHtml(r.artist_name || '')} · ${escapeHtml(r.type || '')}</p>
          <div class="release-meta">
            <span class="status-badge ${statusCssClass(r.status)}">${statusLabel(r.status)}</span>
            ${r.cover_url ? `<img src="${escapeHtml(r.cover_url)}" style="width:40px;height:40px;object-fit:cover;border-radius:6px;">` : ''}
          </div>
        </div>
        <div class="release-actions">
          <button class="btn-small danger" onclick="deleteFoundRelease()">🗑 Удалить релиз</button>
        </div>
      </div>`;
  } catch (error) {
    box.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
});

window.deleteFoundRelease = async function() {
  if (!foundReleaseId) return;
  if (!await adConfirm('УДАЛИТЬ релиз и все связанные данные? Это действие нельзя отменить.')) return;

  try {
    await api(`/admin/releases/${foundReleaseId}`, { method: 'DELETE' });
    document.getElementById('delete-release-result').innerHTML = '<div class="empty-state"><h3>✅ Релиз удалён</h3></div>';
    document.getElementById('delete-release-id').value = '';
    foundReleaseId = null;
  } catch (error) {
    alert(error.message);
  }
};

// Сотрудники
document.getElementById('staff-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    name: document.getElementById('staff-name').value,
    email: document.getElementById('staff-email').value,
    password: document.getElementById('staff-password').value,
    role: document.getElementById('staff-role').value
  };

  try {
    await api('/admin/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    alert('Сотрудник создан');
    e.target.reset();
    loadStaff();
    loadUsers();
  } catch (error) { alert(error.message); }
});

async function loadStaff() {
  try {
    const data = await api('/admin/users');
    const staff = (data.users || []).filter(u => ['MODERATOR', 'ADMINISTRATOR', 'OWNER'].includes(u.role));
    document.getElementById('staff-list').innerHTML = staff.map(u => `
      <div class="release-item">
        <div class="release-info">
          <h3>${escapeHtml(u.name)}</h3>
          <p>${escapeHtml(u.email)} · ${roleLabel(u.role)}</p>
        </div>
        <div class="release-actions">
          <button class="btn-small" onclick="changeRole('${u.id}', 'ARTIST')">Разжаловать</button>
        </div>
      </div>`).join('');
  } catch (error) { console.error(error); }
}

// Новости
document.getElementById('news-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const body = {
    title: document.getElementById('news-title').value,
    content: document.getElementById('news-content').value,
    isPublished: document.getElementById('news-published').checked
  };

  try {
    await api('/admin/news', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    alert('Новость опубликована');
    e.target.reset();
    loadNews();
  } catch (error) { alert(error.message); }
});

async function loadNews() {
  try {
    const data = await api('/admin/news');
    document.getElementById('news-list').innerHTML = (data.news || []).length === 0
      ? '<div class="empty-state"><h3>Новостей нет</h3></div>'
      : (data.news || []).map(n => `
        <div class="release-item news-item">
          <div class="release-info">
            <h3>${escapeHtml(n.title)}</h3>
            <p>${escapeHtml(n.content.substring(0, 150))}${n.content.length > 150 ? '...' : ''}</p>
            <div class="release-meta"><span class="status-badge ${n.is_published ? 'status-Approved' : 'status-Draft'}">${n.is_published ? 'Опубликована' : 'Черновик'}</span></div>
          </div>
          <div class="release-actions">
            <button class="btn-small danger" onclick="deleteNews('${n.id}')">Удалить</button>
          </div>
        </div>`).join('');
  } catch (error) { console.error(error); }
}

window.deleteNews = async function(id) {
  if (!await adConfirm('Удалить новость?')) return;
  try {
    await api(`/admin/news/${id}`, { method: 'DELETE' });
    loadNews();
  } catch (error) { alert(error.message); }
};

// Журнал
async function loadLogs() {
  try {
    const data = await api('/admin/logs');
    document.getElementById('logs-list').innerHTML = (data.logs || []).length === 0
      ? '<div class="empty-state"><h3>Журнал пуст</h3></div>'
      : (data.logs || []).map(l => `
        <div class="release-item">
          <div class="release-info">
            <h3>${escapeHtml(l.action)}</h3>
            <p>${escapeHtml(l.admin_name || 'Система')} · ${l.target_type || '-'} · ${new Date(l.created_at).toLocaleString('ru-RU')}</p>
          </div>
        </div>`).join('');
  } catch (error) { console.error(error); }
}

// Настройки
async function loadSettings() {
  try {
    const data = await api('/admin/settings');
    const form = document.getElementById('settings-form');

    form.innerHTML = (data.settings || []).map(s => {
      let value = '';
      try { value = JSON.parse(s.value); } catch (e) { value = s.value; }
      const isBool = typeof value === 'boolean';

      return `
        <div class="form-group">
          <label for="setting-${s.key}">${s.key}</label>
          ${isBool
            ? `<select id="setting-${s.key}"><option value="true" ${value ? 'selected' : ''}>Включено</option><option value="false" ${!value ? 'selected' : ''}>Отключено</option></select>`
            : `<input type="text" id="setting-${s.key}" value="${escapeHtml(String(value))}">`}
          <button type="button" class="btn-small" style="margin-top:8px;" onclick="saveSetting('${s.key}')">Сохранить</button>
        </div>`;
    }).join('');
  } catch (error) { console.error(error); }
}

window.saveSetting = async function(key) {
  const input = document.getElementById(`setting-${key}`);
  let value = input.value;
  if (input.tagName === 'SELECT') value = value === 'true';
  else {
    try { value = JSON.parse(value); } catch (e) { /* оставляем строкой */ }
  }

  try {
    await api(`/admin/settings/${key}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value })
    });
    const el = document.getElementById('settings-message');
    el.textContent = 'Настройка сохранена';
    el.className = 'auth-message success';
    el.style.display = 'block';
  } catch (error) {
    const el = document.getElementById('settings-message');
    el.textContent = error.message;
    el.className = 'auth-message error';
    el.style.display = 'block';
  }
};

window.setPlatformLink = async function(id) {
  const url = prompt('Вставьте ссылку на трек в Spotify/Apple Music (или оставьте пусто):');
  if (url === null) return;

  try {
    await api(`/admin/releases/${id}/link`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: url.trim() })
    });
    alert('Ссылка сохранена');
    loadReleases();
  } catch (error) {
    alert(error.message);
  }
};

window.postToTelegram = async function(id) {
  if (!await adConfirm('Опубликовать этот релиз в Telegram-канале лейбла?')) return;

  try {
    const data = await api(`/admin/releases/${id}/telegram`, { method: 'POST' });
    alert(data.message);
  } catch (error) {
    alert(error.message);
  }
};

// Fast Track
async function loadFastTrack() {
  const tbody = document.getElementById('fasttrack-table');
  tbody.innerHTML = '<tr><td colspan="6">Загрузка...</td></tr>';

  try {
    const data = await api('/admin/fast-track/orders');
    tbody.innerHTML = (data.orders || []).length === 0
      ? '<tr><td colspan="6" style="text-align:center;padding:30px;">Заказов нет</td></tr>'
      : (data.orders || []).map(o => `
        <tr>
          <td>${escapeHtml(o.artist)}<br><span style="color:var(--text-muted);font-size:12px;">${escapeHtml(o.artist_email || '')}</span></td>
          <td>${escapeHtml(o.release_title)}<br><span style="color:var(--text-muted);font-size:12px;">${o.release_status}</span></td>
          <td>${o.amount} ₽</td>
          <td>${o.status === 'paid'
            ? '<span class="status-badge status-Approved">✅ Оплачен</span>'
            : o.status === 'cancelled'
              ? '<span class="status-badge status-Rejected">Отменён</span>'
              : '<span class="status-badge status-Pending">⏳ Ожидает оплаты</span>'}</td>
          <td>${new Date(o.created_at).toLocaleDateString('ru-RU')}</td>
          <td class="actions-cell">
            ${o.status === 'awaiting_payment' ? `
              <button class="btn-small" onclick="confirmFastTrack('${o.id}')">Подтвердить</button>
              <button class="btn-small danger" onclick="cancelFastTrack('${o.id}')">Отменить</button>` : '—'}
          </td>
        </tr>`).join('');
  } catch (error) {
    tbody.innerHTML = `<tr><td colspan="6">${error.message}</td></tr>`;
  }
}

window.confirmFastTrack = async function(id) {
  if (!await adConfirm('Подтвердить оплату 500 ₽ и включить приоритетную проверку на 2 дня?')) return;
  try {
    await api(`/admin/fast-track/${id}/confirm`, { method: 'POST' });
    alert('Fast Track активирован');
    loadFastTrack();
  } catch (error) { alert(error.message); }
};

window.cancelFastTrack = async function(id) {
  if (!await adConfirm('Отменить заказ Fast Track?')) return;
  try {
    await api(`/admin/fast-track/${id}/cancel`, { method: 'POST' });
    loadFastTrack();
  } catch (error) { alert(error.message); }
};

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

loadOverview();

// ========== FRESHTUNES BRIDGE (ADMIN ONLY) ==========
let ftCurrent = null;
let ftCabinetUrl = 'https://freshtunes.com/';

async function loadFreshTunes() {
  const list = document.getElementById('freshtunes-list');
  if (!list) return;
  list.innerHTML = '<div class="empty-state">Загрузка...</div>';
  try {
    const cfg = await api('/admin/freshtunes/config');
    ftCabinetUrl = cfg.cabinetUrl || ftCabinetUrl;
    const link = document.getElementById('ft-cabinet-link');
    const openBtn = document.getElementById('ft-open-cabinet');
    if (link) { link.href = ftCabinetUrl; link.textContent = ftCabinetUrl; }
    if (openBtn) openBtn.href = ftCabinetUrl;

    const data = await api('/admin/freshtunes/releases');
    const releases = data.releases || [];
    if (releases.length === 0) {
      list.innerHTML = '<div class="empty-state"><h3>Нет одобренных релизов</h3><p>Когда релиз будет одобрен, он появится здесь для переноса во FreshTunes.</p></div>';
      return;
    }
    list.innerHTML = releases.map(r => `
      <div class="release-item">
        <div class="release-info">
          <h3>${escapeHtml(r.title || '')}</h3>
          <div class="release-meta">
            <span>${escapeHtml(r.artist_name || '')}</span>
            <span class="status-badge status-${escapeHtml(r.status || '')}">${statusLabel(r.status)}</span>
            <span class="status-badge">${r.freshtunes_status === 'sent' ? '✅ FreshTunes: отправлен' : '⏳ FreshTunes: готов'}</span>
          </div>
          <div class="release-meta" style="margin-top:6px;color:var(--text-muted);font-size:13px;">
            <span>${escapeHtml(r.genre || '-')}</span>
            <span>${r.release_date ? new Date(r.release_date).toLocaleDateString('ru-RU') : 'Без даты'}</span>
          </div>
        </div>
        <div class="release-actions">
          <button class="btn-small" onclick="openFreshTunesModal('${r.id}')">Залить в мой кабинет FreshTunes</button>
        </div>
      </div>
    `).join('');
    window.__ftReleases = releases;
  } catch (e) {
    list.innerHTML = `<div class="empty-state"><h3>Ошибка</h3><p>${escapeHtml(e.message)}</p></div>`;
  }
}

function ftMeta(release) {
  return {
    'Название': release.title || '',
    'Артист': release.artist_name || '',
    'Версия': release.version || 'Original',
    'Жанр': release.genre || '',
    'Язык': release.language || 'ru',
    'Дата релиза': release.release_date ? new Date(release.release_date).toISOString().slice(0,10) : '',
    'Explicit': release.explicit_content ? 'Yes' : 'No',
    'Лейбл/Копирайт': release.copyright_holder || release.label || 'AUDIO DIGITAL',
    'Тип': release.type || 'Single',
    'UPC': release.upc || '',
    'ISRC': release.isrc || ''
  };
}

window.openFreshTunesModal = async function(id) {
  const releases = window.__ftReleases || [];
  const r = releases.find(x => x.id === id);
  if (!r) return;
  ftCurrent = r;
  document.getElementById('ft-modal-sub').textContent = `${r.artist_name || ''} — ${r.title || ''}`;
  document.getElementById('ft-open-cabinet').href = ftCabinetUrl;
  const dlBtn = document.getElementById('ft-download-package');
  if (dlBtn) dlBtn.dataset.id = r.id;
  document.getElementById('ft-upc').value = r.upc || '';
  document.getElementById('ft-isrc').value = r.isrc || '';
  document.getElementById('ft-note').value = r.freshtunes_note || '';
  document.getElementById('ft-modal-status').textContent = '';

  const meta = ftMeta(r);
  const grid = document.getElementById('ft-meta-grid');
  grid.innerHTML = Object.entries(meta).map(([k,v]) => `
    <div style="background:#0b0f12;border:1px solid rgba(255,255,255,.08);border-radius:10px;padding:10px;">
      <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px;">${escapeHtml(k)}</div>
      <div style="display:flex;gap:8px;align-items:flex-start;justify-content:space-between;">
        <div id="ft-meta-${k}" style="word-break:break-word;">${escapeHtml(String(v || '—'))}</div>
        <button class="btn-small" type="button" onclick="ftCopyField('${k.replace(/'/g, "\\'")}')">Скопировать</button>
      </div>
    </div>
  `).join('');

  const files = [];
  if (r.file_url) files.push(`<div>Аудио: <a href="${escapeHtml(r.file_url)}" target="_blank" rel="noopener noreferrer" style="color:var(--green-accent);">открыть</a></div>`);
  if (r.cover_url) files.push(`<div>Обложка: <a href="${escapeHtml(r.cover_url)}" target="_blank" rel="noopener noreferrer" style="color:var(--green-accent);">открыть</a></div>`);
  if (files.length === 0) files.push('<div>Файлы не прикреплены.</div>');
  document.getElementById('ft-files').innerHTML = files.join('');

  const modal = document.getElementById('ft-modal');
  modal.style.display = 'flex';
}

window.ftCopyField = async function(key) {
  if (!ftCurrent) return;
  const meta = ftMeta(ftCurrent);
  const value = String(meta[key] ?? '');
  try {
    await navigator.clipboard.writeText(value);
    const st = document.getElementById('ft-modal-status');
    if (st) { st.textContent = `Скопировано: ${key}`; setTimeout(()=>{ if(st.textContent===`Скопировано: ${key}`) st.textContent=''; }, 1500); }
  } catch (e) {
    alert('Не удалось скопировать. Скопируйте вручную.');
  }
}

document.getElementById('ft-modal-close')?.addEventListener('click', () => {
  document.getElementById('ft-modal').style.display = 'none';
});
document.getElementById('ft-modal')?.addEventListener('click', (e) => {
  if (e.target.id === 'ft-modal') document.getElementById('ft-modal').style.display = 'none';
});

document.getElementById('ft-download-userscript')?.addEventListener('click', () => {
  if (!ftCurrent) return;
  const meta = ftMeta(ftCurrent);
  const data = JSON.stringify(meta);
  const script = `// ==UserScript==
// @name         AUDIO DIGITAL FreshTunes Autofill
// @namespace    audio-digital
// @version      1.0
// @description  Autofill helper for FreshTunes cabinet (manual field mapping may be needed)
// @match        https://freshtunes.com/*
// @grant        GM_setClipboard
// ==/UserScript==

(function() {
  const data = ${data};
  const box = document.createElement('div');
  box.style.cssText='position:fixed;right:16px;bottom:16px;z-index:999999;background:#111;color:#fff;padding:12px;border:1px solid #2ecc71;border-radius:10px;font:13px Arial;max-width:320px;box-shadow:0 10px 30px rgba(0,0,0,.4)';
  box.innerHTML='<div style="font-weight:700;margin-bottom:8px;">AUDIO DIGITAL → FreshTunes</div><div style="margin-bottom:8px;color:#bbb;">Данные релиза готовы. Нажмите кнопку, чтобы скопировать JSON метаданных.</div><button id="ad-copy-meta" style="padding:8px 10px;cursor:pointer;">Скопировать метаданные</button>';
  document.body.appendChild(box);
  box.querySelector('#ad-copy-meta').onclick = async () => {
    const text = JSON.stringify(data, null, 2);
    try { await navigator.clipboard.writeText(text); alert('Метаданные скопированы'); }
    catch(e) { prompt('Скопируйте вручную:', text); }
  };
})();
`;
  const blob = new Blob([script], {type: 'text/javascript'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `freshtunes-autofill-${(ftCurrent.title||'release').replace(/[^a-z0-9а-яё_-]+/gi,'_')}.user.js`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
});

document.getElementById('ft-download-package')?.addEventListener('click', async () => {
  if (!ftCurrent) return;
  const st = document.getElementById('ft-modal-status');
  st.textContent = 'Собираем пакет...';
  try {
    const response = await fetch(`${API_URL}/admin/freshtunes/package/${ftCurrent.id}`, {
      headers: { ...headers }
    });
    if (!response.ok) {
      const data = await response.json().catch(()=>({message:'Ошибка'}));
      throw new Error(data.message || 'Ошибка скачивания');
    }
    const blob = await response.blob();
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const safe = (s)=>String(s||'release').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,60);
    a.download = `${safe(ftCurrent.artist_name)}-${safe(ftCurrent.title)}-freshtunes.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href), 1000);
    st.textContent = 'Пакет скачан.';
  } catch (e) {
    st.textContent = 'Ошибка: ' + e.message;
  }
});

document.getElementById('ft-mark-uploaded')?.addEventListener('click', async () => {
  if (!ftCurrent) return;
  const st = document.getElementById('ft-modal-status');
  st.textContent = 'Сохраняем...';
  try {
    const upc = document.getElementById('ft-upc').value.trim();
    const isrc = document.getElementById('ft-isrc').value.trim();
    const note = document.getElementById('ft-note').value.trim();
    const data = await api(`/admin/freshtunes/${ftCurrent.id}/uploaded`, {
      method: 'POST',
      headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ upc, isrc, note })
    });
    st.textContent = 'Готово: релиз отмечен как загруженный.';
    await loadFreshTunes();
  } catch (e) {
    st.textContent = 'Ошибка: ' + e.message;
  }
});
