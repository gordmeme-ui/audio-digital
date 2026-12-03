// AUDIO DIGITAL - логика панели модератора

const API_URL = '/api';
const token = localStorage.getItem('token');
const user = JSON.parse(localStorage.getItem('user') || '{}');
const isAR = user.role === 'A_AND_R';

if (!token) window.location.href = '/auth.html';
if (user.role && !['OWNER', 'ADMINISTRATOR', 'MODERATOR', 'A_AND_R'].includes(user.role)) {
  window.location.href = '/dashboard.html';
}

const headers = { 'Authorization': `Bearer ${token}` };

async function api(url, options = {}) {
  const response = await fetch(`${API_URL}${url}`, {
    ...options,
    headers: { ...headers, ...(options.headers || {}) }
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.message || 'Ошибка запроса');
  return data;
}

document.getElementById('logout-btn').addEventListener('click', () => {
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  window.location.href = '/';
});

document.getElementById('header-username').textContent = user.name || 'Модератор';

document.querySelectorAll('.menu-item').forEach(item => {
  item.addEventListener('click', (e) => {
    const section = e.currentTarget.dataset.section;
    document.querySelectorAll('.menu-item').forEach(m => m.classList.remove('active'));
    document.querySelectorAll('.dash-section').forEach(s => s.classList.remove('active'));
    e.currentTarget.classList.add('active');
    document.getElementById(`section-${section}`).classList.add('active');

    if (section === 'queue') loadQueue();
    if (section === 'history') loadHistory();
  });
});

async function loadQueue() {
  const container = document.getElementById('mod-queue');
  container.innerHTML = '<div class="empty-state">Загрузка...</div>';

  try {
    const data = await api('/moderation/pending');
    const releases = data.releases || [];

    if (releases.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <div class="empty-icon">✅</div>
          <h3>Очередь пуста</h3>
          <p>Нет релизов, ожидающих проверки</p>
        </div>`;
      return;
    }

    container.innerHTML = releases.map(r => `
      <div class="release-item">
        ${r.cover_url ? `<img src="${r.cover_url}" class="release-cover" alt="Обложка">` : `<div class="release-cover">🎵</div>`}
        <div class="release-info">
          <h3>${escapeHtml(r.title)}</h3>
          <p>${escapeHtml(r.artist || r.artist_name || '')} · ${escapeHtml(r.artist_email || '')}</p>
          <div class="release-meta">
            <span class="status-badge ${statusCssClass(r.status)}">${statusLabel(r.status)}</span>
            <span class="status-badge">${r.type}</span>
            <span class="status-badge">${r.genre || 'Без жанра'}</span>
          </div>
        </div>
        <div class="release-actions">
          <button class="btn-small" onclick="reviewRelease('${r.id}')">Проверить</button>
        </div>
      </div>
    `).join('');
  } catch (error) {
    container.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
}

window.reviewRelease = async function(id) {
  document.querySelector('[data-section="review"]').click();

  try {
    const data = await api(`/moderation/review/${id}`);
    const r = data.release;

    // Берем релиз на проверку, если он в статусе Pending (только модератор)
    if (r.status === 'Pending' && !isAR) {
      try { await api(`/moderation/review/${id}/start`, { method: 'POST' }); } catch (e) {}
    }

    document.getElementById('review-content').innerHTML = `
      <div class="release-form">
        <div style="display:flex;gap:24px;align-items:flex-start;flex-wrap:wrap;">
          ${r.cover_url ? `<img src="${r.cover_url}" style="width:180px;height:180px;object-fit:cover;border-radius:12px;">` : `<div class="release-cover" style="width:180px;height:180px;font-size:64px;">🎵</div>`}
          <div style="flex:1;min-width:250px;">
            <h2 style="margin-bottom:12px;">${escapeHtml(r.title)}</h2>
            <p style="color:var(--text-muted);margin-bottom:8px;"><strong>Исполнитель:</strong> ${escapeHtml(r.artist || r.artist_name || '')}</p>
            <p style="color:var(--text-muted);margin-bottom:8px;"><strong>Email:</strong> ${escapeHtml(r.artist_email || '')}</p>
            <p style="color:var(--text-muted);margin-bottom:8px;"><strong>Тип:</strong> ${r.type} · <strong>Жанр:</strong> ${escapeHtml(r.genre || '-')}</p>
            <p style="color:var(--text-muted);margin-bottom:8px;"><strong>Лейбл:</strong> ${escapeHtml(r.label || '-')}</p>
            <p style="color:var(--text-muted);margin-bottom:8px;"><strong>Дата выхода:</strong> ${r.release_date || '-'}</p>
            <p style="color:var(--text-muted);"><strong>Статус:</strong> <span class="status-badge ${statusCssClass(r.status)}">${statusLabel(r.status)}</span></p>
          </div>
        </div>

        ${r.description ? `<div style="margin-top:20px;"><strong>Описание:</strong><p style="color:var(--text-muted);">${escapeHtml(r.description)}</p></div>` : ''}

        ${r.file_url ? `<div style="margin-top:20px;"><strong>Аудиофайл:</strong><br><audio controls src="${escapeHtml(r.file_url)}" style="width:100%;margin-top:10px;"></audio></div>` : `<p style="color:var(--text-muted);margin-top:20px;">Аудиофайл не загружен</p>`}

        <div style="margin-top:20px;padding:16px;border:1px solid var(--border,#333);border-radius:10px;">
          <strong>AUDIO DIGITAL MUSIC / FreshTunes</strong>
          <p style="color:var(--text-muted);margin:8px 0;">Публикация в MUSIC: ${r.publish_to_music ? '✅ включена' : '❌ выключена'}${r.music_accelerated ? ' (ускорено)' : ''}</p>
          <p style="color:var(--text-muted);margin:8px 0;">FreshTunes: <b>${escapeHtml(r.freshtunes_status || 'none')}</b>${r.freshtunes_sent_at ? ` · отправлено ${new Date(r.freshtunes_sent_at).toLocaleString('ru-RU')}` : ''}</p>
          ${r.freshtunes_note ? `<p style="color:var(--text-muted);margin:8px 0;">Заметка: ${escapeHtml(r.freshtunes_note)}</p>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
            <button class="btn-secondary" onclick="markFreshTunes('${r.id}','ready')">Готово к FreshTunes</button>
            <button class="btn-secondary" onclick="markFreshTunes('${r.id}','sent')">Отмечено как отправлено</button>
            <button class="btn-secondary" onclick="accelerateMusic('${r.id}')">⚡ Ускорить в AUDIO DIGITAL MUSIC</button>
          </div>
        </div>

        <div class="form-group" style="margin-top:24px;">
          <label for="mod-comment">${isAR ? 'Комментарий A&R для артиста' : 'Комментарий модератора'}</label>
          <textarea id="mod-comment" rows="4" placeholder="${isAR ? 'Ваш комментарий увидит артист' : 'Комментарий обязателен при отклонении'}"></textarea>
        </div>

        <div class="form-actions" style="display:flex;gap:12px;">
          ${isAR
            ? `<button class="btn-primary" onclick="sendARComment('${r.id}')">💬 Отправить комментарий</button>`
            : `<button class="btn-primary" onclick="moderate('${r.id}', 'approve')">✅ Одобрить</button>
               <button class="btn-small danger" style="padding:16px 24px;" onclick="moderate('${r.id}', 'reject')">❌ Отклонить</button>
               <button class="btn-secondary" onclick="deliver('${r.id}')">📦 Доставить</button>`}
        </div>
        <div id="mod-message" class="auth-message"></div>
      </div>`;
  } catch (error) {
    document.getElementById('review-content').innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
};

window.sendARComment = async function(id) {
  const comment = document.getElementById('mod-comment').value.trim();
  if (!comment) {
    const el = document.getElementById('mod-message');
    el.textContent = 'Введите комментарий';
    el.className = 'auth-message error';
    el.style.display = 'block';
    return;
  }

  try {
    await api(`/moderation/comments/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ comment })
    });
    const el = document.getElementById('mod-message');
    el.textContent = 'Комментарий отправлен артисту';
    el.className = 'auth-message success';
    el.style.display = 'block';
    document.getElementById('mod-comment').value = '';
  } catch (error) {
    alert(error.message);
  }
};

window.moderate = async function(id, action) {
  const comment = document.getElementById('mod-comment').value.trim();

  if (action === 'reject' && !comment) {
    const el = document.getElementById('mod-message');
    el.textContent = 'Укажите причину отклонения';
    el.className = 'auth-message error';
    return;
  }

  if (!await adConfirm(action === 'approve' ? 'Одобрить релиз?' : 'Отклонить релиз?')) return;

  try {
    await api(`/moderation/review/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, comment })
    });
    alert(action === 'approve' ? 'Релиз одобрен' : 'Релиз отклонён');
    document.querySelector('[data-section="queue"]').click();
  } catch (error) {
    alert(error.message);
  }
};

window.deliver = async function(id) {
  if (!await adConfirm('Отметить релиз как доставленный?')) return;
  try {
    await api(`/moderation/deliver/${id}`, { method: 'POST' });
    alert('Релиз доставлен');
    document.querySelector('[data-section="queue"]').click();
  } catch (error) {
    alert(error.message);
  }
};

window.markFreshTunes = async function(id, status) {
  const note = document.getElementById('mod-comment')?.value?.trim() || '';
  try {
    await api(`/moderation/freshtunes/${id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, note })
    });
    alert('Статус FreshTunes обновлён');
    window.openReview(id);
  } catch (error) {
    alert(error.message);
  }
};

window.accelerateMusic = async function(id) {
  if (!await adConfirm('Опубликовать релиз в AUDIO DIGITAL MUSIC сейчас (обойти дату релиза)?')) return;
  try {
    await api(`/moderation/music-accelerate/${id}`, { method: 'POST' });
    alert('Релиз ускорен для AUDIO DIGITAL MUSIC');
    window.openReview(id);
  } catch (error) {
    alert(error.message);
  }
};

async function loadHistory() {
  const container = document.getElementById('mod-history');
  try {
    const data = await api('/admin/releases');
    const releases = (data.releases || []).filter(r => ['Approved', 'Rejected', 'Delivered'].includes(r.status));

    container.innerHTML = releases.length === 0
      ? '<div class="empty-state"><h3>История пуста</h3></div>'
      : releases.map(r => `
        <div class="release-item">
          <div class="release-info">
            <h3>${escapeHtml(r.title)}</h3>
            <p>${escapeHtml(r.artist_name || '')}</p>
            <div class="release-meta"><span class="status-badge ${statusCssClass(r.status)}">${statusLabel(r.status)}</span></div>
          </div>
          <div class="release-actions">
            <button class="btn-small" onclick="reviewRelease('${r.id}')">Открыть</button>
          </div>
        </div>`).join('');
  } catch (error) {
    container.innerHTML = `<div class="empty-state">${error.message}</div>`;
  }
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

loadQueue();