// AUDIO DIGITAL — страница прослушивания музыки

const API_URL = '/api/music';
let releases = [];
let currentIndex = -1;
let artistFilter = null;

const audio = document.getElementById('audio');
const playerCover = document.getElementById('player-cover');
const playerTitle = document.getElementById('player-title');
const playerArtist = document.getElementById('player-artist');
const playBtn = document.getElementById('btn-play');
const seek = document.getElementById('seek');
const volume = document.getElementById('volume');
const timeCurrent = document.getElementById('time-current');
const timeTotal = document.getElementById('time-total');

async function loadMusic() {
  try {
    const response = await fetch(`${API_URL}/releases`);
    const data = await response.json();

    if (!response.ok) throw new Error(data.message || 'Ошибка загрузки');

    releases = data.releases || [];
    renderAll();
  } catch (error) {
    document.getElementById('all-list').innerHTML =
      `<div class="empty-music">Не удалось загрузить релизы: ${escapeHtml(error.message)}</div>`;
  }
}

function fmtDate(date) {
  if (!date) return '';
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('ru-RU');
}

function card(r) {
  return `
    <article class="track-card" data-release="${r.id}">
      <div class="track-cover-wrap">
        ${r.cover_url
          ? `<img src="${escapeHtml(r.cover_url)}" alt="${escapeHtml(r.title)}">`
          : `<div class="cover-placeholder">🎵</div>`}
        <button class="card-play" data-play="${r.id}" title="Слушать">▶</button>
      </div>
      <div class="track-title" title="${escapeHtml(r.title)}">${escapeHtml(r.title)}</div>
      <button class="track-artist" data-artist="${escapeHtml(r.artist_id || '')}">${escapeHtml(r.artist_name || 'Неизвестный исполнитель')}</button>
      <div class="track-meta">${escapeHtml(r.type || 'Single')} · ${fmtDate(r.release_date)} · 👁 ${r.views || 0}</div>
    </article>`;
}

function renderRow(containerId, list) {
  const container = document.getElementById(containerId);
  container.innerHTML = list.length
    ? list.map(card).join('')
    : '<div class="empty-music">Релизов пока нет</div>';
}

function renderGrid(containerId, list) {
  renderRow(containerId, list);
}

function renderAll() {
  const popular = [...releases].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 12);
  const fresh = [...releases].slice(0, 12);

  renderRow('popular-list', popular);
  renderGrid('new-list', fresh);
  renderGrid('all-list', releases);
  document.getElementById('all-count').textContent = releases.length;
}

// Поиск
document.getElementById('music-search').addEventListener('input', (e) => {
  const q = e.target.value.trim().toLowerCase();
  const filtered = !q ? releases : releases.filter(r =>
    [r.title, r.artist_name, r.genre, r.type].some(v => String(v || '').toLowerCase().includes(q))
  );

  renderGrid('all-list', filtered);
  document.getElementById('all-count').textContent = filtered.length;
});

// Клики по карточкам
document.addEventListener('click', async (e) => {
  const playBtn = e.target.closest('[data-play]');
  if (playBtn) {
    e.preventDefault();
    const id = playBtn.dataset.play;
    const index = releases.findIndex(r => r.id === id);
    if (index >= 0) playAt(index);
    return;
  }

  const artistBtn = e.target.closest('[data-artist]');
  if (artistBtn && artistBtn.dataset.artist) {
    e.preventDefault();
    await openArtist(artistBtn.dataset.artist);
    return;
  }

  const cardEl = e.target.closest('[data-release]');
  if (cardEl) {
    await openRelease(cardEl.dataset.release);
  }
});

// Страница исполнителя
async function openArtist(id) {
  try {
    const response = await fetch(`${API_URL}/artist/${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Ошибка');

    document.getElementById('popular-section').style.display = 'none';
    document.getElementById('new-section').style.display = 'none';
    document.getElementById('all-section').style.display = 'none';
    document.getElementById('release-section').style.display = 'none';

    const section = document.getElementById('artist-section');
    section.style.display = 'block';
    document.getElementById('artist-header').innerHTML = `
      <h2>${escapeHtml(data.artist.name)}</h2>
      <p style="color:var(--text-muted);">Релизов: ${data.releases.length}</p>`;

    renderGrid('artist-list', data.releases);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    alert(error.message);
  }
}

// Детали релиза
async function openRelease(id) {
  try {
    const response = await fetch(`${API_URL}/release/${encodeURIComponent(id)}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.message || 'Ошибка');

    const r = data.release;
    const index = releases.findIndex(x => x.id === r.id);
    if (index >= 0) releases[index] = r;

    document.getElementById('popular-section').style.display = 'none';
    document.getElementById('new-section').style.display = 'none';
    document.getElementById('all-section').style.display = 'none';
    document.getElementById('artist-section').style.display = 'none';

    const section = document.getElementById('release-section');
    section.style.display = 'block';
    document.getElementById('release-detail').innerHTML = `
      ${r.cover_url ? `<img class="cover-large" src="${escapeHtml(r.cover_url)}" alt="${escapeHtml(r.title)}">` : ''}
      <h2>${escapeHtml(r.title)}</h2>
      <p><strong>Исполнитель:</strong> ${escapeHtml(r.artist_name || '—')}</p>
      <p><strong>Тип:</strong> ${escapeHtml(r.type || '—')} · <strong>Жанр:</strong> ${escapeHtml(r.genre || '—')}</p>
      <p><strong>Дата выхода:</strong> ${fmtDate(r.release_date)}</p>
      ${r.description ? `<p>${escapeHtml(r.description)}</p>` : ''}
      <button class="detail-play" id="detail-play">▶ Слушать сейчас</button>`;

    document.getElementById('detail-play').addEventListener('click', () => {
      const i = releases.findIndex(x => x.id === r.id);
      playAt(i >= 0 ? i : 0);
    });

    window.scrollTo({ top: 0, behavior: 'smooth' });
  } catch (error) {
    alert(error.message);
  }
}

// Возврат к общему списку
function showAllSections() {
  ['popular-section', 'new-section', 'all-section'].forEach(id => {
    document.getElementById(id).style.display = 'block';
  });
  ['artist-section', 'release-section'].forEach(id => {
    document.getElementById(id).style.display = 'none';
  });
}

document.getElementById('artist-back').addEventListener('click', showAllSections);
document.getElementById('release-back').addEventListener('click', showAllSections);
playerArtist.addEventListener('click', () => {
  if (releases[currentIndex]?.artist_id) openArtist(releases[currentIndex].artist_id);
});

// Плеер
function playAt(index) {
  if (index < 0 || index >= releases.length) return;

  currentIndex = index;
  const r = releases[index];

  if (!r.file_url) {
    alert('У этого релиза нет аудиофайла.');
    return;
  }

  audio.src = r.file_url;
  playerTitle.textContent = r.title;
  playerArtist.textContent = r.artist_name || 'Исполнитель';
  playerCover.src = r.cover_url || '/assets/logo.png';

  document.querySelectorAll('.track-card').forEach(el => {
    el.classList.toggle('playing', el.dataset.release === r.id);
  });

  audio.play().catch(() => {});
  updatePlayButton();
}

function updatePlayButton() {
  playBtn.textContent = audio.paused ? '▶' : '⏸';
}

playBtn.addEventListener('click', () => {
  if (audio.paused) {
    if (!audio.src) {
      if (releases.length) playAt(0);
    } else {
      audio.play().catch(() => {});
    }
  } else {
    audio.pause();
  }
  updatePlayButton();
});

document.getElementById('btn-next').addEventListener('click', () => {
  if (releases.length) playAt((currentIndex + 1) % releases.length);
});

document.getElementById('btn-prev').addEventListener('click', () => {
  if (releases.length) playAt((currentIndex - 1 + releases.length) % releases.length);
});

audio.addEventListener('timeupdate', () => {
  if (audio.duration) {
    seek.value = (audio.currentTime / audio.duration) * 100;
    timeCurrent.textContent = fmtTime(audio.currentTime);
  }
});

audio.addEventListener('loadedmetadata', () => {
  timeTotal.textContent = fmtTime(audio.duration || 0);
});

audio.addEventListener('ended', () => {
  if (releases.length) playAt((currentIndex + 1) % releases.length);
});

audio.addEventListener('play', updatePlayButton);
audio.addEventListener('pause', updatePlayButton);

seek.addEventListener('input', () => {
  if (audio.duration) audio.currentTime = (seek.value / 100) * audio.duration;
});

volume.addEventListener('input', () => {
  audio.volume = Number(volume.value);
});

audio.volume = Number(volume.value);

function fmtTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00';
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${m}:${s}`;
}

function escapeHtml(text) {
  if (!text) return '';
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

loadMusic();
