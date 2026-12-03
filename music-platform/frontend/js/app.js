(() => {
  'use strict';

  // --- State ---
  const state = {
    user: JSON.parse(localStorage.getItem('adm_user') || 'null'),
    token: localStorage.getItem('adm_token') || '',
    catalog: [],
    artists: [],
    genres: [],
    favorites: new Set(),
    follows: new Set(),
    playlists: [],
    history: [],
    queue: [],
    queueIndex: -1,
    shuffle: false,
    repeat: 'off', // off | all | one
    shuffledOrder: [],
    current: null,
    playing: false,
    route: null,
  };

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const content = $('#content');
  const audio = $('#audio');

  // --- Utils ---
  const esc = (s) => String(s ?? '').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  const fmtTime = (sec) => {
    if (!Number.isFinite(sec) || sec < 0) return '0:00';
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${String(s).padStart(2,'0')}`;
  };
  const fmtDate = (d) => {
    if (!d) return '';
    const dt = new Date(d);
    return Number.isNaN(dt.getTime()) ? '' : dt.toLocaleDateString('ru-RU');
  };
  const uid = () => Math.random().toString(36).slice(2, 10);
  const placeholderCover = (title = '') => {
    const letter = esc((title || 'AD').trim()[0] || 'A').toUpperCase();
    return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#3b1d60"/><stop offset="100%" stop-color="#121212"/></linearGradient></defs><rect width="300" height="300" fill="url(#g)"/><circle cx="150" cy="150" r="70" fill="rgba(139,92,246,0.18)"/><text x="150" y="168" text-anchor="middle" font-size="96" font-family="Arial" fill="#8b5cf6" font-weight="700">${letter}</text></svg>`)}`;
  };
  const coverSrc = (r) => r?.coverUrl || placeholderCover(r?.title);

  // --- API ---
  async function api(path, opts = {}) {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !(opts.body instanceof FormData)) headers['Content-Type'] = 'application/json';
    if (state.token) headers['Authorization'] = `Bearer ${state.token}`;
    const res = await fetch(path, { ...opts, headers, body: opts.body && !(opts.body instanceof FormData) ? JSON.stringify(opts.body) : opts.body });
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = { message: text }; }
    if (!res.ok) throw Object.assign(new Error(data.message || 'Ошибка запроса'), { status: res.status, data });
    return data;
  }

  async function loadCatalog() {
    const [rel, genres, artists] = await Promise.all([
      api('/api/catalog/releases').catch(() => ({ releases: [] })),
      api('/api/catalog/genres').catch(() => ({ genres: [] })),
      api('/api/catalog/artists').catch(() => ({ artists: [] })),
    ]);
    state.catalog = (rel.releases || []).map(normalizeRelease);
    state.genres = genres.genres || [];
    state.artists = artists.artists || [];
  }

  function normalizeRelease(r) {
    return {
      id: r.id, title: r.title || 'Без названия', artistId: r.artistId, artistName: r.artistName || 'Неизвестный артист',
      genre: r.genre || 'Без жанра', type: r.type || 'Single', releaseDate: r.releaseDate, description: r.description || '',
      label: r.label || 'AUDIO DIGITAL', coverUrl: r.coverUrl || null, audioUrl: r.audioUrl || null,
      views: r.views || 0, likes: r.likes || 0, createdAt: r.createdAt,
    };
  }

  async function loadUserData() {
    if (!state.token) { state.favorites = new Set(); state.follows = new Set(); state.playlists = []; state.history = []; return; }
    try {
      const me = await api('/api/auth/me').catch(() => null);
      if (me && me.id) { state.user = { ...state.user, ...me }; localStorage.setItem('adm_user', JSON.stringify(state.user)); renderAuth(); }
      const [fav, fol, pls, hist] = await Promise.all([
        api('/api/me/favorites'),
        api('/api/me/follows'),
        api('/api/me/playlists'),
        api('/api/me/history'),
      ]);
      state.favorites = new Set((fav.items || []).map(i => i.release_id));
      state.follows = new Set((fol.items || []).map(i => i.artist_id));
      state.playlists = pls.playlists || [];
      state.history = hist.items || [];
    } catch (e) {
      if (e.status === 401) logout(false);
    }
  }

  // --- Auth ---
  function saveAuth(token, user) {
    state.token = token; state.user = user;
    localStorage.setItem('adm_token', token);
    localStorage.setItem('adm_user', JSON.stringify(user));
    renderAuth();
    renderSideUser();
    loadUserData().then(() => { renderSidePlaylists(); route(); });
  }
  function logout(rerender = true) {
    state.token = ''; state.user = null;
    state.favorites = new Set(); state.follows = new Set(); state.playlists = []; state.history = [];
    localStorage.removeItem('adm_token'); localStorage.removeItem('adm_user');
    renderAuth(); renderSideUser(); renderSidePlaylists();
    if (rerender) route();
  }

  function openAuthModal(mode = 'login') {
    const overlay = $('#modal-overlay');
    overlay.innerHTML = authModalHtml(mode);
    overlay.classList.add('open');
    overlay.onclick = (e) => { if (e.target === overlay) closeModal(); };
    $('.modal-close', overlay).onclick = closeModal;
    $('#auth-switch', overlay).onclick = () => openAuthModal(mode === 'login' ? 'register' : 'login');
    $('#auth-form', overlay).onsubmit = async (e) => {
      e.preventDefault();
      const err = $('#auth-error', overlay); err.textContent = '';
      const fd = new FormData(e.target);
      try {
        if (mode === 'register') {
          const data = await api('/api/auth/register', { method: 'POST', body: { name: fd.get('name'), email: fd.get('email'), password: fd.get('password') } });
          saveAuth(data.token, data.user); closeModal();
        } else {
          const data = await api('/api/auth/login', { method: 'POST', body: { email: fd.get('email'), password: fd.get('password') } });
          saveAuth(data.token, data.user); closeModal();
        }
      } catch (ex) { err.textContent = ex.message; }
    };
  }
  function closeModal() { const o = $('#modal-overlay'); o.classList.remove('open'); o.innerHTML = ''; }
  function authModalHtml(mode) {
    const isReg = mode === 'register';
    return `<div class="modal" role="dialog" aria-modal="true">
      <button class="modal-close icon-btn" aria-label="Закрыть"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2"/></svg></button>
      <h2>${isReg ? 'Регистрация' : 'Вход'}</h2>
      <p class="sub">${isReg ? 'Создайте аккаунт AUDIO DIGITAL MUSIC' : 'Войдите, чтобы сохранять музыку'}</p>
      <form id="auth-form">
        ${isReg ? `<div class="field"><label>Имя</label><input name="name" required maxlength="80" autocomplete="name"></div>` : ''}
        <div class="field"><label>Email</label><input name="email" type="email" required autocomplete="email"></div>
        <div class="field"><label>Пароль</label><input name="password" type="password" required minlength="6" autocomplete="${isReg ? 'new-password' : 'current-password'}"></div>
        <div class="form-error" id="auth-error"></div>
        <button class="btn btn-accent" type="submit">${isReg ? 'Зарегистрироваться' : 'Войти'}</button>
      </form>
      <div class="modal-switch">${isReg ? 'Уже есть аккаунт?' : 'Нет аккаунта?'} <button id="auth-switch">${isReg ? 'Войти' : 'Зарегистрироваться'}</button></div>
    </div>`;
  }

  function renderAuth() {
    const el = $('#topbar-auth');
    const isAdmin = state.user && (state.user.role === 'ADMIN' || state.user.role === 'OWNER');
    const na = document.getElementById('nav-admin'); if (na) na.style.display = isAdmin ? '' : 'none';
    const mna = document.getElementById('mobile-nav-admin'); if (mna) mna.style.display = isAdmin ? '' : 'none';
    if (state.user) {
      el.innerHTML = `<button class="user-pill" id="user-pill"><span class="user-avatar">${esc((state.user.name||'U')[0].toUpperCase())}</span><span>${esc(state.user.name)}</span></button>`;
      $('#user-pill').onclick = () => { location.hash = '#/library'; };
    } else {
      el.innerHTML = `<button class="btn btn-ghost" id="btn-login">Войти</button><button class="btn btn-primary" id="btn-register">Регистрация</button>`;
      $('#btn-login').onclick = () => openAuthModal('login');
      $('#btn-register').onclick = () => openAuthModal('register');
    }
  }

  function renderSideUser() {
    const el = $('#side-user');
    if (state.user) {
      el.innerHTML = `<strong>${esc(state.user.name)}</strong><span>${esc(state.user.email)}</span><button class="btn btn-ghost btn-sm" id="logout-btn" style="margin-top:8px;padding-left:0">Выйти</button>`;
      $('#logout-btn').onclick = () => logout();
    } else {
      el.innerHTML = `<button class="btn btn-ghost btn-sm" id="side-login" style="padding-left:0">Войти в аккаунт</button>`;
      $('#side-login').onclick = () => openAuthModal('login');
    }
  }

  function renderSidePlaylists() {
    const el = $('#side-playlists');
    if (!state.user) { el.innerHTML = `<div style="padding:8px 12px;color:var(--text-dim);font-size:13px">Войдите, чтобы создавать плейлисты</div>`; return; }
    if (!state.playlists.length) { el.innerHTML = `<div style="padding:8px 12px;color:var(--text-dim);font-size:13px">Пока нет плейлистов</div>`; return;
    }
    el.innerHTML = state.playlists.map(p => `<button class="side-pl" data-pl="${esc(p.id)}">${esc(p.name)}</button>`).join('');
    $$('.side-pl', el).forEach(b => b.onclick = () => { location.hash = `#/playlist/${b.dataset.pl}`; closeSidebar(); });
  }

  // --- Player ---
  function getPlayableQueue(list) { return list.filter(r => r && r.audioUrl); }
  function setQueue(list, startId, autoplay = true) {
    const playable = getPlayableQueue(list);
    if (!playable.length) { notify('У выбранных релизов нет аудиофайла.'); return; }
    state.queue = playable;
    state.shuffledOrder = shuffleArray(playable.map((_, i) => i));
    let idx = playable.findIndex(r => r.id === startId);
    if (idx < 0) idx = 0;
    state.queueIndex = idx;
    loadCurrent(autoplay);
    renderQueue();
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  function currentListIndex() {
    if (!state.queue.length) return -1;
    if (!state.shuffle) return state.queueIndex;
    const pos = state.shuffledOrder.indexOf(state.queueIndex);
    return pos;
  }

  function playByOffset(offset) {
    if (!state.queue.length) return;
    if (state.repeat === 'one' && offset !== 0) { audio.currentTime = 0; audio.play().catch(()=>{}); return; }
    if (state.shuffle) {
      let pos = state.shuffledOrder.indexOf(state.queueIndex);
      if (pos < 0) pos = 0;
      pos += offset;
      if (pos < 0 || pos >= state.shuffledOrder.length) {
        if (state.repeat === 'all') pos = (pos + state.shuffledOrder.length) % state.shuffledOrder.length;
        else { audio.pause(); audio.currentTime = 0; syncPlayBtn(); return; }
      }
      state.queueIndex = state.shuffledOrder[pos];
    } else {
      let i = state.queueIndex + offset;
      if (i < 0 || i >= state.queue.length) {
        if (state.repeat === 'all') i = (i + state.queue.length) % state.queue.length;
        else { audio.pause(); audio.currentTime = 0; syncPlayBtn(); return; }
      }
      state.queueIndex = i;
    }
    loadCurrent(true);
    renderQueue();
  }

  function loadCurrent(autoplay) {
    const t = state.queue[state.queueIndex];
    if (!t) return;
    state.current = t;
    audio.src = t.audioUrl;
    audio.load();
    $('#p-cover').src = coverSrc(t);
    $('#p-cover').style.visibility = 'visible';
    $('#p-title').textContent = t.title;
    $('#p-artist').textContent = t.artistName;
    $('#p-artist').onclick = () => { if (t.artistId) location.hash = `#/artist/${t.artistId}`; };
    document.title = `${t.title} — ${t.artistName} · AUDIO DIGITAL MUSIC`;
    updateLikeBtn();
    syncPlayBtn();
    highlightPlaying();
    if (autoplay) audio.play().catch(() => { state.playing = false; syncPlayBtn(); });
    // history
    if (state.user && t.id) {
      api('/api/me/history', { method: 'POST', body: { releaseId: t.id } }).catch(()=>{});
    }
  }

  function syncPlayBtn() {
    const playing = !audio.paused;
    state.playing = playing;
    $('#p-play-icon').innerHTML = playing
      ? '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>'
      : '<path d="M8 5v14l11-7z"/>';
    $('#p-play').title = playing ? 'Пауза' : 'Воспроизвести';
  }

  function updateLikeBtn() {
    const btn = $('#p-like');
    const id = state.current?.id;
    const liked = id && state.favorites.has(id);
    btn.classList.toggle('active', !!liked);
    btn.innerHTML = liked
      ? '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M20.8 4.6a5 5 0 00-7.1 0L12 6.3l-1.7-1.7a5 5 0 00-7.1 7.1l1.7 1.7L12 20.5l7.1-7.1 1.7-1.7a5 5 0 000-7.1z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M20.8 4.6a5 5 0 00-7.1 0L12 6.3l-1.7-1.7a5 5 0 00-7.1 7.1l1.7 1.7L12 20.5l7.1-7.1 1.7-1.7a5 5 0 000-7.1z"/></svg>';
  }

  function highlightPlaying() {
    $$('.track-row').forEach(r => r.classList.toggle('playing', r.dataset.id === state.current?.id));
    $$('.card').forEach(c => c.classList.toggle('playing', c.dataset.id === state.current?.id));
  }

  async function toggleFavorite(id) {
    if (!state.user) { openAuthModal('login'); return; }
    if (!id) return;
    const liked = state.favorites.has(id);
    try {
      if (liked) { await api(`/api/me/favorites/${encodeURIComponent(id)}`, { method: 'DELETE' }); state.favorites.delete(id); }
      else { await api('/api/me/favorites', { method: 'POST', body: { releaseId: id } }); state.favorites.add(id); }
      updateLikeBtn();
      highlightPlaying();
      if (state.route?.name === 'library') route();
    } catch (e) { notify(e.message); }
  }

  async function toggleFollow(artistId) {
    if (!state.user) { openAuthModal('login'); return; }
    if (!artistId) return;
    const followed = state.follows.has(artistId);
    try {
      if (followed) { await api(`/api/me/follows/${encodeURIComponent(artistId)}`, { method: 'DELETE' }); state.follows.delete(artistId); }
      else { await api('/api/me/follows', { method: 'POST', body: { artistId } }); state.follows.add(artistId); }
      route();
    } catch (e) { notify(e.message); }
  }

  function bindPlayer() {
    $('#p-play').onclick = () => {
      if (!audio.src) { if (state.queue.length) loadCurrent(true); else if (state.catalog.length) setQueue(state.catalog, state.catalog[0].id); return; }
      if (audio.paused) audio.play().catch(()=>{}); else audio.pause();
    };
    $('#p-prev').onclick = () => playByOffset(-1);
    $('#p-next').onclick = () => playByOffset(1);
    $('#p-shuffle').onclick = () => { state.shuffle = !state.shuffle; state.shuffledOrder = shuffleArray(state.queue.map((_,i)=>i)); $('#p-shuffle').classList.toggle('active', state.shuffle); renderQueue(); };
    $('#p-repeat').onclick = () => {
      state.repeat = state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off';
      $('#p-repeat').classList.toggle('active', state.repeat !== 'off');
      $('#p-repeat').title = state.repeat === 'one' ? 'Повтор: один трек' : state.repeat === 'all' ? 'Повтор: все' : 'Повтор';
    };
    $('#p-like').onclick = () => toggleFavorite(state.current?.id);
    $('#p-seek').oninput = (e) => { if (audio.duration) audio.currentTime = (e.target.value / 1000) * audio.duration; };
    $('#p-volume').oninput = (e) => { audio.volume = e.target.value / 100; };
    audio.volume = 0.8;
    audio.addEventListener('play', syncPlayBtn);
    audio.addEventListener('pause', syncPlayBtn);
    audio.addEventListener('timeupdate', () => {
      if (!audio.duration) return;
      $('#p-seek').value = Math.floor((audio.currentTime / audio.duration) * 1000);
      $('#p-cur').textContent = fmtTime(audio.currentTime);
    });
    audio.addEventListener('loadedmetadata', () => { $('#p-dur').textContent = fmtTime(audio.duration); });
    audio.addEventListener('ended', () => { if (state.repeat === 'one') { audio.currentTime = 0; audio.play().catch(()=>{}); } else playByOffset(1); });
    $('#p-queue-btn').onclick = () => { $('#queue-panel').classList.toggle('open'); renderQueue(); };
    $('#queue-close').onclick = () => $('#queue-panel').classList.remove('open');
  }

  function renderQueue() {
    const el = $('#queue-list');
    if (!state.queue.length) { el.innerHTML = '<div class="empty" style="padding:24px">Очередь пуста</div>'; return; }
    el.innerHTML = state.queue.map((t, i) => `<div class="q-item ${i===state.queueIndex?'active':''}" data-qi="${i}">
      <img src="${esc(coverSrc(t))}" alt="" onerror="this.style.visibility='hidden'">
      <div style="min-width:0"><div class="t">${esc(t.title)}</div><div class="a">${esc(t.artistName)}</div></div>
    </div>`).join('');
    $$('.q-item', el).forEach(it => it.onclick = () => { state.queueIndex = Number(it.dataset.qi); loadCurrent(true); renderQueue(); });
  }

  // --- UI helpers ---
  function notify(msg) {
    let n = document.getElementById('toast');
    if (!n) { n = document.createElement('div'); n.id = 'toast'; n.style.cssText = 'position:fixed;bottom:110px;left:50%;transform:translateX(-50%);background:#333;color:#fff;padding:12px 20px;border-radius:8px;z-index:200;font-size:14px;box-shadow:0 8px 24px rgba(0,0,0,.4);transition:opacity .2s'; document.body.appendChild(n); }
    n.textContent = msg; n.style.opacity = '1';
    clearTimeout(n._t); n._t = setTimeout(() => n.style.opacity = '0', 2600);
  }

  function card(r, { showArtist = true } = {}) {
    const playing = state.current?.id === r.id;
    return `<article class="card ${playing ? 'playing' : ''}" data-id="${esc(r.id)}" data-artist="${esc(r.artistId||'')}">
      <img class="card-img" src="${esc(coverSrc(r))}" alt="${esc(r.title)}" loading="lazy" onerror="this.src='${placeholderCover(r.title)}'">
      <button class="card-play" data-play="${esc(r.id)}" aria-label="Воспроизвести"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
      <div class="card-title" title="${esc(r.title)}">${esc(r.title)}</div>
      <div class="card-sub">${showArtist ? `<span class="card-artist-link" data-artist-link="${esc(r.artistId||'')}">${esc(r.artistName)}</span>` : ''}${showArtist ? ' · ' : ''}${esc(r.type || 'Релиз')}</div>
    </article>`;
  }

  function artistCard(a) {
    return `<article class="card" data-artist-card="${esc(a.id)}">
      <img class="card-img round" src="${esc(a.coverUrl || placeholderCover(a.name))}" alt="${esc(a.name)}" loading="lazy" onerror="this.src='${placeholderCover(a.name)}'">
      <div class="card-title">${esc(a.name)}</div>
      <div class="card-sub">Артист · ${a.releases || 0} релизов</div>
    </article>`;
  }

  function trackRows(list, opts = {}) {
    if (!list.length) return `<div class="empty"><h3>Пока пусто</h3><p>Здесь появятся треки.</p></div>`;
    return `<div class="track-list">${list.map((r, i) => trackRow(r, i, opts)).join('')}</div>`;
  }

  function trackRow(r, i, { showAlbum = true } = {}) {
    const playing = state.current?.id === r.id;
    const liked = state.favorites.has(r.id);
    return `<div class="track-row ${playing ? 'playing' : ''}" data-id="${esc(r.id)}">
      <div class="track-num">${i + 1}</div>
      <img class="track-cover" src="${esc(coverSrc(r))}" alt="" loading="lazy" onerror="this.src='${placeholderCover(r.title)}'">
      <div class="track-info">
        <div class="track-title">${esc(r.title)}</div>
        <div class="track-artist"><button data-artist-link="${esc(r.artistId||'')}">${esc(r.artistName)}</button></div>
      </div>
      ${showAlbum ? `<div class="track-album">${esc(r.genre || '')}</div>` : ''}
      <div class="track-actions">
        <button class="icon-btn like-btn ${liked?'active':''}" data-like="${esc(r.id)}" title="В избранное"><svg viewBox="0 0 24 24" fill="${liked?'currentColor':'none'}" stroke="currentColor" stroke-width="2"><path d="M20.8 4.6a5 5 0 00-7.1 0L12 6.3l-1.7-1.7a5 5 0 00-7.1 7.1l1.7 1.7L12 20.5l7.1-7.1 1.7-1.7a5 5 0 000-7.1z"/></svg></button>
        <button class="icon-btn" data-addpl="${esc(r.id)}" title="В плейлист"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 10H3v2h11v-2zm0-4H3v2h11V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM3 16h7v-2H3v2z"/></svg></button>
      </div>
      <div class="track-dur">${r.type || ''}</div>
    </div>`;
  }

  function bindContentEvents(list) {
    $$('.card-play', content).forEach(btn => btn.onclick = (e) => { e.stopPropagation(); const id = btn.dataset.play; setQueue(list, id, true); });
    $$('.card', content).forEach(c => {
      if (c.dataset.artistCard) { c.onclick = () => location.hash = `#/artist/${c.dataset.artistCard}`; return; }
      if (c.dataset.id) c.onclick = (e) => { if (e.target.closest('[data-play]') || e.target.closest('[data-artist-link]')) return; location.hash = `#/album/${c.dataset.id}`; };
    });
    $$('[data-artist-link]', content).forEach(b => b.onclick = (e) => { e.stopPropagation(); const id = b.dataset.artistLink; if (id) location.hash = `#/artist/${id}`; });
    $$('.track-row', content).forEach(row => {
      row.onclick = (e) => { if (e.target.closest('[data-like]') || e.target.closest('[data-artist-link]')) return; setQueue(list, row.dataset.id, true); };
    });
    $$('[data-like]', content).forEach(btn => btn.onclick = (e) => { e.stopPropagation(); toggleFavorite(btn.dataset.like); });
    $$('[data-addpl]', content).forEach(btn => btn.onclick = (e) => { e.stopPropagation(); openAddToPlaylist(btn.dataset.addpl); });
  }

  // --- Views ---
  function viewHome() {
    const releases = state.catalog;
    const popular = [...releases].sort((a,b) => (b.views||0)-(a.views||0) || (b.likes||0)-(a.likes||0)).slice(0, 10);
    const fresh = [...releases].sort((a,b) => new Date(b.createdAt||0)-new Date(a.createdAt||0)).slice(0, 10);
    const albums = releases.filter(r => String(r.type).toLowerCase().includes('album')).slice(0, 10);
    const recs = recommend(releases).slice(0, 10);

    content.innerHTML = `
      <section class="hero"><h1>AUDIO DIGITAL <span>MUSIC</span></h1><p>Стриминговая платформа с одобренными релизами артистов и лейблов. Новая музыка появляется здесь сразу после модерации в AUDIO DIGITAL.</p></section>
      ${section('Популярное', 'Самые прослушиваемые релизы', grid(popular))}
      ${section('Новые релизы', 'Свежие одобренные релизы', grid(fresh))}
      ${albums.length ? section('Альбомы', 'Полноформатные релизы', grid(albums)) : ''}
      ${state.artists.length ? section('Артисты', 'Исполнители на платформе', `<div class="card-grid">${state.artists.slice(0,10).map(artistCard).join('')}</div>`, '#/search?tab=artists') : ''}
      ${state.genres.length ? section('Жанры', 'Выбирайте по настроению', genresGrid(state.genres.slice(0,8))) : ''}
      ${recs.length ? section('Рекомендации для вас', state.user ? 'На основе вашей истории и избранного' : 'Популярное, с чего стоит начать', grid(recs)) : ''}
      ${!releases.length ? `<div class="empty"><h3>Каталог пока пуст</h3><p>Одобренные релизы из AUDIO DIGITAL появятся здесь автоматически после модерации.</p></div>` : ''}
    `;
    bindContentEvents(releases);
    $$('.card[data-artist-card]', content).forEach(c => c.onclick = () => location.hash = `#/artist/${c.dataset.artistCard}`);
  }

  function recommend(releases) {
    if (!releases.length) return [];
    if (!state.user || (!state.history.length && !state.favorites.size)) return [...releases].sort((a,b)=>(b.views||0)-(a.views||0)).slice(0,10);
    const likedIds = state.favorites;
    const histIds = new Set(state.history.map(h => h.release_id));
    const likedGenres = new Set(releases.filter(r => likedIds.has(r.id) || histIds.has(r.id)).map(r => r.genre));
    const scored = releases.map(r => {
      let s = (r.views||0) * 0.01 + (r.likes||0) * 0.1;
      if (likedGenres.has(r.genre)) s += 5;
      if (likedIds.has(r.id)) s -= 100;
      return { r, s };
    }).sort((a,b)=>b.s-a.s);
    return scored.map(x=>x.r);
  }

  function section(title, sub, inner, link = '') {
    return `<section class="section"><div class="section-head"><div><h2>${esc(title)}</h2>${sub?`<p>${esc(sub)}</p>`:''}</div>${link?`<a class="section-link" href="${esc(link)}">Показать все</a>`:''}</div>${inner}</section>`;
  }
  function grid(list) {
    if (!list.length) return `<div class="empty"><p>Пока нет релизов.</p></div>`;
    return `<div class="card-grid">${list.map(r => card(r)).join('')}</div>`;
  }
  function genresGrid(genres) {
    const colors = ['#6d28d9','#2563eb','#0f766e','#be185d','#b45309','#7c3aed','#1d4ed8','#059669'];
    return `<div class="card-grid">${genres.map((g,i)=>`<div class="genre-card" data-genre="${esc(g.genre)}" style="background:linear-gradient(135deg, ${colors[i%colors.length]}, #181818 120%)">${esc(g.genre)}<div style="font-size:13px;font-weight:500;color:rgba(255,255,255,.7);margin-top:8px">${g.count} релизов</div></div>`).join('')}</div>`;
  }

  async function viewSearch(params) {
    const q = (params.get('q') || '').trim();
    const tab = params.get('tab') || 'all';
    $('#global-search').value = q;

    let releases = state.catalog;
    if (q) {
      const ql = q.toLowerCase();
      releases = releases.filter(r => [r.title,r.artistName,r.genre,r.type,r.label].some(v => String(v||'').toLowerCase().includes(ql)));
    }
    const artists = state.artists.filter(a => !q || a.name.toLowerCase().includes(q.toLowerCase()));
    const genres = state.genres.filter(g => !q || g.genre.toLowerCase().includes(q.toLowerCase()));

    content.innerHTML = `
      <section class="hero" style="padding-bottom:0"><h1>Поиск</h1><p>${q ? `Результаты по запросу «${esc(q)}»` : 'Находите треки, артистов и жанры'}</p></section>
      <div class="chips">
        <button class="chip ${tab==='all'?'active':''}" data-tab="all">Все</button>
        <button class="chip ${tab==='tracks'?'active':''}" data-tab="tracks">Треки</button>
        <button class="chip ${tab==='artists'?'active':''}" data-tab="artists">Артисты</button>
        <button class="chip ${tab==='genres'?'active':''}" data-tab="genres">Жанры</button>
      </div>
      ${(tab==='all'||tab==='tracks') ? section('Треки', '', releases.length ? trackRows(releases.slice(0,30)) : `<div class="empty"><p>Ничего не найдено.</p></div>`) : ''}
      ${(tab==='all'||tab==='artists') ? section('Артисты', '', artists.length ? `<div class="card-grid">${artists.map(artistCard).join('')}</div>` : `<div class="empty"><p>Артисты не найдены.</p></div>`) : ''}
      ${(tab==='all'||tab==='genres') ? section('Жанры', '', genres.length ? genresGrid(genres) : `<div class="empty"><p>Жанры не найдены.</p></div>`) : ''}
    `;
    bindContentEvents(releases);
    $$('.chip', content).forEach(c => c.onclick = () => { params.set('tab', c.dataset.tab); location.hash = `#/search?${params.toString()}`; });
    $$('.genre-card', content).forEach(c => c.onclick = () => { location.hash = `#/genre/${encodeURIComponent(c.dataset.genre)}`; });
    $$('.card[data-artist-card]', content).forEach(c => c.onclick = () => location.hash = `#/artist/${c.dataset.artistCard}`);
  }

  async function viewArtist(id) {
    content.innerHTML = `<div class="loading-screen"><div class="spinner"></div></div>`;
    try {
      const data = await api(`/api/catalog/artist/${encodeURIComponent(id)}`);
      const a = data.artist || {};
      const releases = (data.releases || []).map(normalizeRelease);
      const popular = (data.popular || releases.slice(0,10)).map(normalizeRelease);
      const followed = state.follows.has(a.id);
      const description = a.description || a.bio || 'Артист на платформе AUDIO DIGITAL MUSIC. Здесь собраны все одобренные релизы.';
      content.innerHTML = `
        <div class="detail-hero">
          <img class="detail-cover round" src="${esc(a.avatar || placeholderCover(a.name))}" alt="${esc(a.name)}" onerror="this.src='${placeholderCover(a.name)}'">
          <div>
            <div class="detail-type">Артист</div>
            <h1>${esc(a.name)}</h1>
            <div class="detail-meta"><span>${releases.length} одобренных релизов</span></div>
            <p style="color:var(--text-muted);margin-top:12px;max-width:720px;line-height:1.7">${esc(description)}</p>
          </div>
        </div>
        <div class="detail-actions">
          <button class="big-play" id="play-artist"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
          <button class="btn ${followed?'btn-ghost':'btn-accent'} btn-sm" id="follow-btn">${followed?'Вы подписаны':'Подписаться'}</button>
        </div>
        ${section('Популярные треки', '', trackRows(popular))}
        ${section('Все релизы', '', grid(releases))}
      `;
      $('#play-artist').onclick = () => { if (popular.length) setQueue(popular, popular[0].id, true); };
      $('#follow-btn').onclick = () => toggleFollow(a.id);
      bindContentEvents(releases);
    } catch (e) {
      content.innerHTML = `<div class="empty"><h3>Не удалось загрузить артиста</h3><p>${esc(e.message)}</p></div>`;
    }
  }

  async function viewAlbum(id) {
    content.innerHTML = `<div class="loading-screen"><div class="spinner"></div></div>`;
    try {
      const data = await api(`/api/catalog/release/${encodeURIComponent(id)}`);
      const r = normalizeRelease(data.release);
      const liked = state.favorites.has(r.id);
      content.innerHTML = `
        <div class="detail-hero">
          <img class="detail-cover" src="${esc(coverSrc(r))}" alt="${esc(r.title)}" onerror="this.src='${placeholderCover(r.title)}'">
          <div>
            <div class="detail-type">${esc(r.type || 'Релиз')}</div>
            <h1>${esc(r.title)}</h1>
            <div class="detail-meta">
              <strong><button data-artist-link="${esc(r.artistId||'')}" style="color:#fff;font-weight:700">${esc(r.artistName)}</button></strong>
              <span>•</span><span>${esc(fmtDate(r.releaseDate) || fmtDate(r.createdAt))}</span>
              <span>•</span><span>${esc(r.genre)}</span>
              ${r.label ? `<span>•</span><span>${esc(r.label)}</span>` : ''}
            </div>
          </div>
        </div>
        <div class="detail-actions">
          <button class="big-play" id="play-album"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
          <button class="icon-btn ${liked?'active':''}" id="like-album" title="В избранное" style="width:40px;height:40px"><svg viewBox="0 0 24 24" fill="${liked?'currentColor':'none'}" stroke="currentColor" stroke-width="2"><path d="M20.8 4.6a5 5 0 00-7.1 0L12 6.3l-1.7-1.7a5 5 0 00-7.1 7.1l1.7 1.7L12 20.5l7.1-7.1 1.7-1.7a5 5 0 000-7.1z"/></svg></button>
          <button class="icon-btn" id="pl-album" title="В плейлист" style="width:40px;height:40px"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 10H3v2h11v-2zm0-4H3v2h11V6zm4 8v-4h-2v4h-4v2h4v4h2v-4h4v-2h-4zM3 16h7v-2H3v2z"/></svg></button>
        </div>
        ${r.description ? `<p style="color:var(--text-muted);max-width:800px;margin-bottom:24px;line-height:1.7">${esc(r.description)}</p>` : ''}
        ${trackRows([r])}
      `;
      $('#play-album').onclick = () => setQueue([r], r.id, true);
      $('#like-album').onclick = () => toggleFavorite(r.id);
      bindContentEvents([r]);
    } catch (e) {
      content.innerHTML = `<div class="empty"><h3>Релиз не найден</h3><p>${esc(e.message)}</p></div>`;
    }
  }

  function viewGenre(name) {
    const g = decodeURIComponent(name);
    const list = state.catalog.filter(r => (r.genre || '').toLowerCase() === g.toLowerCase());
    content.innerHTML = `
      <section class="hero"><div class="detail-type">Жанр</div><h1>${esc(g)}</h1><p>${list.length} одобренных релизов</p></section>
      ${list.length ? trackRows(list) : `<div class="empty"><h3>Пока пусто</h3><p>В этом жанре нет одобренных релизов.</p></div>`}
    `;
    bindContentEvents(list);
  }

  async function viewLibrary() {
    if (!state.user) {
      content.innerHTML = `<div class="empty"><h3>Войдите в аккаунт</h3><p>Чтобы сохранять треки, плейлисты и подписки.</p><div style="margin-top:16px"><button class="btn btn-accent" id="lib-login">Войти</button></div></div>`;
      $('#lib-login').onclick = () => openAuthModal('login');
      return;
    }
    await loadUserData();
    const favReleases = state.catalog.filter(r => state.favorites.has(r.id));
    const followedArtists = state.artists.filter(a => state.follows.has(a.id));
    const histReleases = state.history.map(h => state.catalog.find(r => r.id === h.release_id)).filter(Boolean);

    content.innerHTML = `
      <section class="hero"><h1>Медиатека</h1><p>${esc(state.user.name)} · ваша музыка, плейлисты и подписки</p></section>
      <section class="section">
        <div class="card" style="cursor:default;display:grid;grid-template-columns:auto 1fr;gap:16px;align-items:center;max-width:720px">
          <div class="user-avatar" style="width:64px;height:64px;font-size:24px">${esc((state.user.name||'U')[0].toUpperCase())}</div>
          <div>
            <div style="font-size:20px;font-weight:700">${esc(state.user.name)}</div>
            <div style="color:var(--text-muted);font-size:14px">${esc(state.user.email || '')}</div>
            <div style="color:var(--text-dim);font-size:13px;margin-top:6px">Избранное: ${favReleases.length} · Плейлисты: ${state.playlists.length} · Подписки: ${state.follows.size}</div>
          </div>
        </div>
      </section>
      ${section('Любимые треки', `${favReleases.length} треков`, favReleases.length ? trackRows(favReleases) : `<div class="empty"><p>Добавляйте треки сердечком.</p></div>`)}
      ${section('Плейлисты', '', `
        <div style="margin-bottom:16px"><button class="btn btn-accent btn-sm" id="new-pl">+ Новый плейлист</button></div>
        ${state.playlists.length ? `<div class="card-grid">${state.playlists.map(plCard).join('')}</div>` : `<div class="empty"><p>Создайте первый плейлист.</p></div>`}
      `)}
      ${section('Подписки на артистов', '', followedArtists.length ? `<div class="card-grid">${followedArtists.map(artistCard).join('')}</div>` : `<div class="empty"><p>Подпишитесь на артистов, чтобы следить за ними.</p></div>`)}
      ${section('История прослушиваний', '', histReleases.length ? trackRows(histReleases.slice(0,30)) : `<div class="empty"><p>История появится после прослушивания.</p></div>`)}
    `;
    $('#new-pl').onclick = createPlaylistDialog;
    bindContentEvents(favReleases.length ? favReleases : histReleases);
    $$('.card[data-artist-card]', content).forEach(c => c.onclick = () => location.hash = `#/artist/${c.dataset.artistCard}`);
    $$('.pl-card', content).forEach(c => c.onclick = () => location.hash = `#/playlist/${c.dataset.plid}`);
  }

  function plCard(p) {
    const count = (p.trackIds || []).length;
    const first = state.catalog.find(r => r.id === p.trackIds?.[0]);
    return `<article class="card pl-card" data-plid="${esc(p.id)}">
      <img class="card-img" src="${esc(coverSrc(first || {title:p.name}))}" alt="" loading="lazy">
      <div class="card-title">${esc(p.name)}</div>
      <div class="card-sub">Плейлист · ${count} треков</div>
    </article>`;
  }

  async function viewPlaylist(id) {
    if (!state.user) { location.hash = '#/library'; return; }
    await loadUserData();
    const p = state.playlists.find(x => x.id === id);
    if (!p) { content.innerHTML = `<div class="empty"><h3>Плейлист не найден</h3></div>`; return; }
    const tracks = (p.trackIds || []).map(tid => state.catalog.find(r => r.id === tid)).filter(Boolean);
    content.innerHTML = `
      <div class="detail-hero">
        <img class="detail-cover" src="${esc(coverSrc(tracks[0] || {title:p.name}))}" alt="" onerror="this.src='${placeholderCover(p.name)}'">
        <div>
          <div class="detail-type">Плейлист</div>
          <h1>${esc(p.name)}</h1>
          <div class="detail-meta"><strong>${esc(state.user.name)}</strong><span>•</span><span>${tracks.length} треков</span></div>
        </div>
      </div>
      <div class="detail-actions">
        <button class="big-play" id="play-pl"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg></button>
        <button class="btn btn-ghost btn-sm" id="del-pl">Удалить плейлист</button>
      </div>
      ${p.description ? `<p style="color:var(--text-muted);margin-bottom:24px">${esc(p.description)}</p>` : ''}
      ${tracks.length ? trackRows(tracks) : `<div class="empty"><h3>В плейлисте пока нет треков</h3><p>Откройте релиз и добавьте его в плейлист.</p></div>`}
    `;
    $('#play-pl').onclick = () => { if (tracks.length) setQueue(tracks, tracks[0].id, true); };
    $('#del-pl').onclick = async () => {
      if (!confirm('Удалить плейлист?')) return;
      await api(`/api/me/playlists/${encodeURIComponent(id)}`, { method: 'DELETE' });
      await loadUserData(); renderSidePlaylists(); location.hash = '#/library';
    };
    bindContentEvents(tracks);
  }

  function createPlaylistDialog() {
    if (!state.user) { openAuthModal('login'); return; }
    const overlay = $('#modal-overlay');
    overlay.innerHTML = `<div class="modal"><button class="modal-close icon-btn"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2"/></svg></button>
      <h2>Новый плейлист</h2><p class="sub">Дайте ему название</p>
      <form id="pl-form"><div class="field"><label>Название</label><input name="name" required maxlength="80"></div>
      <div class="field"><label>Описание</label><textarea name="description" rows="3" maxlength="200"></textarea></div>
      <div class="form-error" id="pl-err"></div><button class="btn btn-accent" type="submit">Создать</button></form></div>`;
    overlay.classList.add('open');
    overlay.onclick = (e) => { if (e.target === overlay) closeModal(); };
    $('.modal-close', overlay).onclick = closeModal;
    $('#pl-form').onsubmit = async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      try {
        await api('/api/me/playlists', { method: 'POST', body: { name: fd.get('name'), description: fd.get('description') } });
        await loadUserData(); renderSidePlaylists(); closeModal(); if (state.route?.name === 'library') route();
      } catch (err) { $('#pl-err').textContent = err.message; }
    };
  }

  async function openAddToPlaylist(releaseId) {
    if (!state.user) { openAuthModal('login'); return; }
    await loadUserData();
    const overlay = $('#modal-overlay');
    const pls = state.playlists;
    overlay.innerHTML = `<div class="modal"><button class="modal-close icon-btn"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2"/></svg></button>
      <h2>Добавить в плейлист</h2><p class="sub">Выберите плейлист</p>
      <div id="pl-pick" style="display:flex;flex-direction:column;gap:8px;max-height:280px;overflow:auto;margin-bottom:16px">
        ${pls.length ? pls.map(p => `<button class="side-pl" style="padding:12px;border:1px solid var(--border);border-radius:8px" data-pick="${esc(p.id)}">${esc(p.name)} <span style="color:var(--text-dim);font-size:12px">· ${(p.trackIds||[]).length}</span></button>`).join('') : '<div class="empty" style="padding:20px">У вас пока нет плейлистов</div>'}
      </div>
      <button class="btn btn-ghost" id="pl-new-inline" style="width:100%">+ Создать плейлист</button>
      <div class="form-error" id="pl-pick-err"></div>
    </div>`;
    overlay.classList.add('open');
    overlay.onclick = (e) => { if (e.target === overlay) closeModal(); };
    $('.modal-close', overlay).onclick = closeModal;
    $$('#pl-pick [data-pick]', overlay).forEach(b => b.onclick = async () => {
      try {
        await api(`/api/me/playlists/${encodeURIComponent(b.dataset.pick)}/tracks`, { method: 'POST', body: { releaseId } });
        await loadUserData(); renderSidePlaylists(); closeModal(); notify('Добавлено в плейлист');
      } catch (e) { $('#pl-pick-err').textContent = e.message; }
    });
    $('#pl-new-inline').onclick = () => { closeModal(); createPlaylistDialog(); };
  }

﻿  async function viewAdmin() {
    if (!state.user || (state.user.role !== 'ADMIN' && state.user.role !== 'OWNER')) {
      content.innerHTML = `<div class="empty"><h3>Доступ запрещён</h3><p>Нужна роль администратора.</p></div>`;
      return;
    }
    content.innerHTML = `<div class="page-head"><h1>Админ-панель</h1><p>Управление пользователями и релизами AUDIO DIGITAL MUSIC</p></div>
      <div class="admin-tabs">
        <button class="btn btn-primary btn-sm" id="adm-tab-users">Пользователи</button>
        <button class="btn btn-ghost btn-sm" id="adm-tab-releases">Релизы</button>
      </div>
      <div id="admin-body" style="margin-top:16px"></div>`;
    const body = $('#admin-body');
    async function loadUsers(){
      body.innerHTML = '<p style="color:var(--text-dim)">Загрузка...</p>';
      try{
        const users = await api('/api/admin/users');
        body.innerHTML = `<div class="admin-card"><h3>Пользователи</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Имя</th><th>Email</th><th>Роль</th><th>Действие</th></tr></thead><tbody>
          ${users.map(u=>`<tr><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td><span class="badge">${esc(u.role||'USER')}</span></td><td>
            <select data-uid="${esc(u.id)}" class="adm-role">
              ${['USER','ADMIN','OWNER'].map(r=>`<option value="${r}" ${u.role===r?'selected':''}>${r}</option>`).join('')}
            </select>
            <button class="btn btn-ghost btn-sm adm-save-role" data-uid="${esc(u.id)}">Сохранить</button>
          </td></tr>`).join('')}
        </tbody></table></div></div>`;
        $$('.adm-save-role', body).forEach(btn=>btn.onclick=async()=>{
          const uid=btn.dataset.uid; const sel=body.querySelector(`select[data-uid="${uid}"]`);
          try{ await api(`/api/admin/users/${uid}/role`,{method:'PATCH',body:{role:sel.value}}); toast('Роль обновлена'); loadUsers(); }
          catch(e){ toast(e.message); }
        });
      }catch(e){ body.innerHTML=`<div class="empty"><h3>Ошибка</h3><p>${esc(e.message)}</p></div>`; }
    }
    async function loadReleases(){
      body.innerHTML = '<p style="color:var(--text-dim)">Загрузка...</p>';
      try{
        const releases = await api('/api/admin/releases');
        body.innerHTML = `<div class="admin-card"><h3>Добавить релиз</h3>
          <form id="adm-release-form" class="admin-form">
            <input name="title" placeholder="Название *" required>
            <input name="artist_name" placeholder="Артист *" required>
            <input name="genre" placeholder="Жанр">
            <input name="cover" placeholder="URL обложки">
            <input name="audio" placeholder="URL аудио (mp3)">
            <input name="duration" placeholder="Длительность (сек)" type="number" min="0">
            <button class="btn btn-primary" type="submit">Опубликовать</button>
          </form></div>
          <div class="admin-card" style="margin-top:16px"><h3>Релизы MUSIC</h3><div class="admin-table-wrap"><table class="admin-table"><thead><tr><th>Название</th><th>Артист</th><th>Статус</th><th></th></tr></thead><tbody>
          ${releases.map(r=>`<tr><td>${esc(r.title)}</td><td>${esc(r.artist_name)}</td><td>${esc(r.status)}</td><td><button class="btn btn-ghost btn-sm adm-del-rel" data-id="${esc(r.id)}">Удалить</button></td></tr>`).join('') || '<tr><td colspan="4" style="color:var(--text-dim)">Нет релизов</td></tr>'}
          </tbody></table></div></div>`;
        $('#adm-release-form').onsubmit = async (e)=>{
          e.preventDefault();
          const fd = new FormData(e.target);
          const bodyData = Object.fromEntries(fd.entries());
          if (bodyData.duration) bodyData.duration = Number(bodyData.duration);
          try{ await api('/api/admin/releases',{method:'POST',body:bodyData}); toast('Релиз опубликован'); await loadCatalog(); loadReleases(); }
          catch(err){ toast(err.message); }
        };
        $$('.adm-del-rel', body).forEach(btn=>btn.onclick=async()=>{
          if(!confirm('Удалить релиз?')) return;
          try{ await api(`/api/admin/releases/${btn.dataset.id}`,{method:'DELETE'}); toast('Удалено'); await loadCatalog(); loadReleases(); }
          catch(e){ toast(e.message); }
        });
      }catch(e){ body.innerHTML=`<div class="empty"><h3>Ошибка</h3><p>${esc(e.message)}</p></div>`; }
    }
    $('#adm-tab-users').onclick = ()=>{ $('#adm-tab-users').className='btn btn-primary btn-sm'; $('#adm-tab-releases').className='btn btn-ghost btn-sm'; loadUsers(); };
    $('#adm-tab-releases').onclick = ()=>{ $('#adm-tab-releases').className='btn btn-primary btn-sm'; $('#adm-tab-users').className='btn btn-ghost btn-sm'; loadReleases(); };
    loadUsers();
  }

  // --- Router ---
  function parseHash() {
    const h = location.hash.replace(/^#/, '') || '/';
    const [pathPart, qs] = h.split('?');
    const parts = pathPart.split('/').filter(Boolean);
    const params = new URLSearchParams(qs || '');
    if (parts.length === 0) return { name: 'home', params };
    if (parts[0] === 'search') return { name: 'search', params };
    if (parts[0] === 'library') return { name: 'library', params };
    if (parts[0] === 'artist' && parts[1]) return { name: 'artist', id: parts[1], params };
    if (parts[0] === 'album' && parts[1]) return { name: 'album', id: parts[1], params };
    if (parts[0] === 'genre' && parts[1]) return { name: 'genre', id: parts[1], params };
    if (parts[0] === 'playlist' && parts[1]) return { name: 'playlist', id: parts[1], params };
    if (parts[0] === 'admin') return { name: 'admin', params };
    return { name: 'home', params };
  }

  async function route() {
    const r = parseHash();
    state.route = r;
    closeSidebar();
    $$('.nav-item').forEach(n => n.classList.toggle('active', n.dataset.route === r.name || (r.name === 'home' && n.dataset.route === 'home')));
    $$('.mobile-nav-item').forEach(n => n.classList.toggle('active', n.dataset.route === r.name || (r.name === 'home' && n.dataset.route === 'home')));
    content.scrollTop = 0;
    try {
      if (r.name === 'home') viewHome();
      else if (r.name === 'search') await viewSearch(r.params);
      else if (r.name === 'artist') await viewArtist(r.id);
      else if (r.name === 'album') await viewAlbum(r.id);
      else if (r.name === 'genre') viewGenre(r.id);
      else if (r.name === 'library') await viewLibrary();
      else if (r.name === 'playlist') await viewPlaylist(r.id);
      else if (r.name === 'admin') await viewAdmin();
      else viewHome();
    } catch (e) {
      console.error(e);
      content.innerHTML = `<div class="empty"><h3>Ошибка</h3><p>${esc(e.message)}</p></div>`;
    }
  }

  // --- Global events ---
  function bindGlobal() {
    window.addEventListener('hashchange', route);
    $('#global-search').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { const q = e.target.value.trim(); location.hash = `#/search?q=${encodeURIComponent(q)}`; }
    });
    $('#mobile-menu').onclick = () => { const sb = $('#sidebar'); sb.classList.contains('open') ? closeSidebar() : openSidebar(); };
    $('#sidebar-backdrop')?.addEventListener('click', closeSidebar);
    document.addEventListener('click', (e) => {
      const sb = $('#sidebar');
      if (window.innerWidth <= 768 && sb.classList.contains('open') && !sb.contains(e.target) && !$('#mobile-menu').contains(e.target)) closeSidebar();
      const qp = $('#queue-panel');
      if (qp.classList.contains('open') && !qp.contains(e.target) && !$('#p-queue-btn').contains(e.target)) qp.classList.remove('open');
    });
    $('#create-playlist-btn').onclick = createPlaylistDialog;
    $$('.nav-item').forEach(n => n.addEventListener('click', closeSidebar));
  }

  function closeSidebar() { $('#sidebar').classList.remove('open'); $('#sidebar-backdrop')?.classList.remove('open'); }
  function openSidebar() { $('#sidebar').classList.add('open'); $('#sidebar-backdrop')?.classList.add('open'); }

  // --- Init ---
  async function init() {
    bindPlayer();
    bindGlobal();
    renderAuth();
    renderSideUser();
    try {
      await loadCatalog();
      await loadUserData();
      renderSidePlaylists();
    } catch (e) {
      console.error('Init error', e);
    }
    if (!location.hash) location.hash = '#/';
    await route();
  }

  init();
})();