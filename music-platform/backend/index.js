const express = require('express');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Pool } = require('pg');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cors = require('cors');
const helmet = require('helmet');
const dotenv = require('dotenv');

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5001;
const JWT_SECRET = process.env.JWT_SECRET || 'adm-music-dev-secret-change-me';
const BRIDGE_URL = (process.env.AUDIO_DIGITAL_URL || 'https://audio-digital.onrender.com').replace(/\/$/, '');
const BRIDGE_KEY = process.env.MUSIC_BRIDGE_KEY || '';

let pool = null;
let catalogCache = { at: 0, releases: [] };
const CACHE_TTL = 60_000;

function createPool(connectionString) {
  const p = new Pool({
    connectionString,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 10000,
  });
  p.on('error', (err) => console.error('Music DB error:', err.message));
  return p;
}

async function initDb() {
  if (!process.env.DATABASE_URL) {
    console.warn('DATABASE_URL not set for music-platform');
    return;
  }
  pool = createPool(process.env.DATABASE_URL);
  global.pool = pool;
  const sql = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
  await pool.query(sql);
  console.log('Music platform schema ready');
}

function sign(user) {
  return jwt.sign({ id: user.id, email: user.email, name: user.name, role: user.role || 'USER' }, JWT_SECRET, { expiresIn: '30d' });
}

function auth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Требуется авторизация.' });
  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch {
    return res.status(401).json({ message: 'Недействительный токен.' });
  }
}

async function bridgeFetch(p) {
  const url = `${BRIDGE_URL}/api/bridge${p}`;
  const headers = { 'Accept': 'application/json' };
  if (BRIDGE_KEY) headers['X-API-Key'] = BRIDGE_KEY;
  const r = await fetch(url, { headers });
  const text = await r.text();
  let data;
  try { data = JSON.parse(text); } catch { data = { message: text }; }
  if (!r.ok) {
    const err = new Error(data.message || `Bridge error ${r.status}`);
    err.status = r.status;
    throw err;
  }
  return data;
}

async function getLocalReleases() {
  if (!pool) return [];
  try {
    const r = await pool.query("SELECT id,title,artist_name,genre,cover,audio,duration,status,created_at FROM music_releases WHERE status='published' ORDER BY created_at DESC LIMIT 200");
    return r.rows.map(x => ({
      id: x.id, title: x.title, artistId: 'local-'+(x.artist_name||'artist'), artistName: x.artist_name,
      genre: x.genre || 'Без жанра', type: 'Single', releaseDate: x.created_at, description: '',
      label: 'AUDIO DIGITAL MUSIC', coverUrl: x.cover, audioUrl: x.audio, views: 0, likes: 0,
      status: x.status, createdAt: x.created_at, source: 'local'
    }));
  } catch (e) { console.error('Local releases error:', e.message); return []; }
}

async function getCatalog(force = false) {
  if (!force && catalogCache.releases.length && Date.now() - catalogCache.at < CACHE_TTL) {
    return catalogCache.releases;
  }
  let releases = [];
  try {
    const data = await bridgeFetch('/releases');
    releases = Array.isArray(data.releases) ? data.releases : [];
  } catch (e) { console.error('Bridge catalog error:', e.message); }
  const local = await getLocalReleases();
  const merged = [...local, ...releases];
  catalogCache = { at: Date.now(), releases: merged };
  return merged;
}

function shapeRelease(r) {
  return {
    id: r.id,
    title: r.title,
    artistId: r.artistId || r.artist_id,
    artistName: r.artistName || r.artist_name || r.artist || 'Неизвестный артист',
    genre: r.genre || 'Без жанра',
    type: r.type || 'Single',
    releaseDate: r.releaseDate || r.release_date,
    description: r.description || '',
    label: r.label || 'AUDIO DIGITAL',
    coverUrl: r.coverUrl || r.cover_url || null,
    audioUrl: r.audioUrl || r.audio_url || r.fileUrl || r.file_url || null,
    views: r.views || 0,
    likes: r.likes || 0,
    status: r.status,
    createdAt: r.createdAt || r.created_at,
  };
}

app.use(helmet({ contentSecurityPolicy: false }));
app.use(cors());
app.use(express.json());

// --- Auth ---
function dbReady(res) {
  if (!pool) { res.status(503).json({ message: 'База данных не подключена. Проверьте DATABASE_URL.' }); return false; }
  return true;
}

app.post('/api/auth/register', async (req, res) => {
  try {
    if (!dbReady(res)) return;
    const { name, email, password } = req.body || {};
    if (!name || !email || !password) return res.status(400).json({ message: 'Имя, email и пароль обязательны.' });
    if (String(password).length < 6) return res.status(400).json({ message: 'Пароль должен быть не менее 6 символов.' });
    const exists = await pool.query('SELECT id FROM music_users WHERE LOWER(email)=LOWER($1)', [email]);
    if (exists.rows.length) return res.status(409).json({ message: 'Пользователь с таким email уже существует.' });
    const id = crypto.randomUUID();
    const hash = await bcrypt.hash(password, 10);
    const ownerCheck = await pool.query("SELECT 1 FROM music_users WHERE role='OWNER' LIMIT 1");
    const role = ownerCheck.rows.length ? 'USER' : 'OWNER';
    await pool.query('INSERT INTO music_users (id, name, email, password, role) VALUES ($1,$2,$3,$4,$5)', [id, name.trim(), email.trim().toLowerCase(), hash, role]);
    const user = { id, name: name.trim(), email: email.trim().toLowerCase(), role };
    res.json({ token: sign(user), user });
  } catch (e) {
    console.error('Register error:', e);
    res.status(500).json({ message: 'Ошибка сервера: ' + (e.message || 'неизвестная ошибка') });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    if (!dbReady(res)) return;
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ message: 'Email и пароль обязательны.' });
    const r = await pool.query('SELECT id, name, email, password, role FROM music_users WHERE LOWER(email)=LOWER($1)', [email]);
    if (!r.rows.length) return res.status(401).json({ message: 'Неверный email или пароль.' });
    const u = r.rows[0];
    const ok = await bcrypt.compare(password, u.password);
    if (!ok) return res.status(401).json({ message: 'Неверный email или пароль.' });
    const user = { id: u.id, name: u.name, email: u.email, role: u.role || 'USER' };
    res.json({ token: sign(user), user });
  } catch (e) {
    console.error('Login error:', e);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

app.get('/api/auth/me', auth, async (req, res) => {
  try {
    if (!dbReady(res)) return;
    const r = await pool.query('SELECT id, name, email, role, created_at FROM music_users WHERE id=$1', [req.user.id]);
    if (!r.rows.length) return res.status(404).json({ message: 'Пользователь не найден.' });
    res.json({ user: r.rows[0] });
  } catch (e) {
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// --- Catalog (proxy to bridge, approved only) ---

function adminOnly(req,res,next){
  const role = (req.user && req.user.role) || 'USER';
  if (role !== 'OWNER' && role !== 'ADMIN') return res.status(403).json({ message: 'Доступ запрещён.' });
  next();
}

app.get('/api/admin/users', auth, adminOnly, async (req,res)=>{
  try{
    if(!dbReady(res)) return;
    const r = await pool.query('SELECT id,name,email,role,created_at FROM music_users ORDER BY created_at DESC LIMIT 200');
    res.json(r.rows);
  }catch(e){ console.error('Admin users error:',e); res.status(500).json({message:'Ошибка сервера.'}); }
});

app.patch('/api/admin/users/:id/role', auth, adminOnly, async (req,res)=>{
  try{
    if(!dbReady(res)) return;
    const { role } = req.body || {};
    const allowed = ['USER','ADMIN','OWNER'];
    if(!allowed.includes(role)) return res.status(400).json({message:'Недопустимая роль.'});
    await pool.query('UPDATE music_users SET role=$1 WHERE id=$2',[role, req.params.id]);
    res.json({ok:true});
  }catch(e){ console.error('Admin role error:',e); res.status(500).json({message:'Ошибка сервера.'}); }
});

app.get('/api/admin/releases', auth, adminOnly, async (req,res)=>{
  try{
    if(!dbReady(res)) return;
    const r = await pool.query('SELECT * FROM music_releases ORDER BY created_at DESC LIMIT 200');
    res.json(r.rows);
  }catch(e){ console.error('Admin releases error:',e); res.status(500).json({message:'Ошибка сервера.'}); }
});

app.post('/api/admin/releases', auth, adminOnly, async (req,res)=>{
  try{
    if(!dbReady(res)) return;
    const { title, artist_name, genre, cover, audio, duration } = req.body || {};
    if(!title || !artist_name) return res.status(400).json({message:'Название и артист обязательны.'});
    const id = crypto.randomUUID();
    await pool.query(
      'INSERT INTO music_releases (id,title,artist_name,genre,cover,audio,duration,status,created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
      [id, String(title).trim(), String(artist_name).trim(), genre||null, cover||null, audio||null, duration||null, 'published', req.user.id]
    );
    const r = await pool.query('SELECT * FROM music_releases WHERE id=$1',[id]);
    res.json(r.rows[0]);
  }catch(e){ console.error('Admin create release error:',e); res.status(500).json({message:'Ошибка сервера.'}); }
});

app.delete('/api/admin/releases/:id', auth, adminOnly, async (req,res)=>{
  try{
    if(!dbReady(res)) return;
    await pool.query('DELETE FROM music_releases WHERE id=$1',[req.params.id]);
    res.json({ok:true});
  }catch(e){ console.error('Admin delete release error:',e); res.status(500).json({message:'Ошибка сервера.'}); }
});

app.get('/api/catalog/releases', async (req, res) => {
  try {
    const releases = (await getCatalog()).map(shapeRelease);
    res.json({ releases });
  } catch (e) {
    console.error('Catalog releases:', e.message);
    res.status(e.status || 502).json({ message: 'Не удалось загрузить каталог.' });
  }
});

app.get('/api/catalog/popular', async (req, res) => {
  try {
    const releases = (await getCatalog()).map(shapeRelease)
      .sort((a, b) => (b.views || 0) - (a.views || 0) || (b.likes || 0) - (a.likes || 0))
      .slice(0, 20);
    res.json({ releases });
  } catch (e) { res.status(e.status || 502).json({ message: 'Не удалось загрузить каталог.' }); }
});

app.get('/api/catalog/new', async (req, res) => {
  try {
    const releases = (await getCatalog()).map(shapeRelease)
      .sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0))
      .slice(0, 20);
    res.json({ releases });
  } catch (e) { res.status(e.status || 502).json({ message: 'Не удалось загрузить каталог.' }); }
});

app.get('/api/catalog/genres', async (req, res) => {
  try {
    const releases = (await getCatalog()).map(shapeRelease);
    const map = new Map();
    for (const r of releases) {
      const g = r.genre || 'Без жанра';
      map.set(g, (map.get(g) || 0) + 1);
    }
    const genres = [...map.entries()].map(([genre, count]) => ({ genre, count })).sort((a, b) => b.count - a.count);
    res.json({ genres });
  } catch (e) { res.status(e.status || 502).json({ message: 'Не удалось загрузить жанры.' }); }
});

app.get('/api/catalog/artists', async (req, res) => {
  try {
    const releases = (await getCatalog()).map(shapeRelease);
    const map = new Map();
    for (const r of releases) {
      if (!r.artistId) continue;
      if (!map.has(r.artistId)) map.set(r.artistId, { id: r.artistId, name: r.artistName, releases: 0, coverUrl: r.coverUrl });
      const a = map.get(r.artistId);
      a.releases += 1;
      if (!a.coverUrl && r.coverUrl) a.coverUrl = r.coverUrl;
    }
    res.json({ artists: [...map.values()].sort((a, b) => b.releases - a.releases) });
  } catch (e) { res.status(e.status || 502).json({ message: 'Не удалось загрузить артистов.' }); }
});

app.get('/api/catalog/search', async (req, res) => {
  try {
    const q = String(req.query.q || '').trim().toLowerCase();
    const releases = (await getCatalog()).map(shapeRelease);
    const filtered = !q ? releases : releases.filter(r =>
      [r.title, r.artistName, r.genre, r.type, r.label].some(v => String(v || '').toLowerCase().includes(q))
    );
    res.json({ releases: filtered });
  } catch (e) { res.status(e.status || 502).json({ message: 'Ошибка поиска.' }); }
});

app.get('/api/catalog/artist/:id', async (req, res) => {
  try {
    const data = await bridgeFetch(`/artist/${encodeURIComponent(req.params.id)}`);
    const releases = (data.releases || []).map(shapeRelease);
    const artist = data.artist || {};
    res.json({
      artist: { id: artist.id || req.params.id, name: artist.name || releases[0]?.artistName || 'Артист', avatar: releases[0]?.coverUrl || null },
      releases,
      popular: [...releases].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 10),
    });
  } catch (e) { res.status(e.status || 502).json({ message: 'Не удалось загрузить артиста.' }); }
});

app.get('/api/catalog/release/:id', async (req, res) => {
  try {
    const data = await bridgeFetch(`/release/${encodeURIComponent(req.params.id)}`);
    res.json({ release: shapeRelease(data.release || data) });
  } catch (e) { res.status(e.status || 502).json({ message: 'Релиз не найден.' }); }
});

// --- Favorites ---
app.get('/api/me/favorites', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT release_id, created_at FROM music_favorites WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
    res.json({ items: r.rows });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.post('/api/me/favorites', auth, async (req, res) => {
  try {
    const { releaseId } = req.body || {};
    if (!releaseId) return res.status(400).json({ message: 'releaseId обязателен.' });
    await pool.query('INSERT INTO music_favorites (user_id, release_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, releaseId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.delete('/api/me/favorites/:releaseId', auth, async (req, res) => {
  try {
    await pool.query('DELETE FROM music_favorites WHERE user_id=$1 AND release_id=$2', [req.user.id, req.params.releaseId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

// --- Follows ---
app.get('/api/me/follows', auth, async (req, res) => {
  try {
    const r = await pool.query('SELECT artist_id, created_at FROM music_follows WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
    res.json({ items: r.rows });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.post('/api/me/follows', auth, async (req, res) => {
  try {
    const { artistId } = req.body || {};
    if (!artistId) return res.status(400).json({ message: 'artistId обязателен.' });
    await pool.query('INSERT INTO music_follows (user_id, artist_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.user.id, artistId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.delete('/api/me/follows/:artistId', auth, async (req, res) => {
  try {
    await pool.query('DELETE FROM music_follows WHERE user_id=$1 AND artist_id=$2', [req.user.id, req.params.artistId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

// --- Playlists ---
app.get('/api/me/playlists', auth, async (req, res) => {
  try {
    const pls = await pool.query('SELECT id, name, description, created_at FROM music_playlists WHERE user_id=$1 ORDER BY created_at DESC', [req.user.id]);
    const ids = pls.rows.map(p => p.id);
    let tracks = [];
    if (ids.length) {
      const t = await pool.query('SELECT playlist_id, release_id, added_at FROM music_playlist_tracks WHERE playlist_id = ANY($1::text[]) ORDER BY added_at ASC', [ids]);
      tracks = t.rows;
    }
    const byPl = new Map();
    for (const t of tracks) {
      if (!byPl.has(t.playlist_id)) byPl.set(t.playlist_id, []);
      byPl.get(t.playlist_id).push(t.release_id);
    }
    res.json({ playlists: pls.rows.map(p => ({ ...p, trackIds: byPl.get(p.id) || [] })) });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.post('/api/me/playlists', auth, async (req, res) => {
  try {
    const { name, description } = req.body || {};
    if (!name || !String(name).trim()) return res.status(400).json({ message: 'Название обязательно.' });
    const id = crypto.randomUUID();
    await pool.query('INSERT INTO music_playlists (id, user_id, name, description) VALUES ($1,$2,$3,$4)', [id, req.user.id, String(name).trim(), String(description || '').trim()]);
    res.json({ playlist: { id, name: String(name).trim(), description: String(description || '').trim(), trackIds: [] } });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.post('/api/me/playlists/:id/tracks', auth, async (req, res) => {
  try {
    const { releaseId } = req.body || {};
    if (!releaseId) return res.status(400).json({ message: 'releaseId обязателен.' });
    const own = await pool.query('SELECT id FROM music_playlists WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    if (!own.rows.length) return res.status(404).json({ message: 'Плейлист не найден.' });
    await pool.query('INSERT INTO music_playlist_tracks (playlist_id, release_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [req.params.id, releaseId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.delete('/api/me/playlists/:id/tracks/:releaseId', auth, async (req, res) => {
  try {
    const own = await pool.query('SELECT id FROM music_playlists WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    if (!own.rows.length) return res.status(404).json({ message: 'Плейлист не найден.' });
    await pool.query('DELETE FROM music_playlist_tracks WHERE playlist_id=$1 AND release_id=$2', [req.params.id, req.params.releaseId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.delete('/api/me/playlists/:id', auth, async (req, res) => {
  try {
    await pool.query('DELETE FROM music_playlists WHERE id=$1 AND user_id=$2', [req.params.id, req.user.id]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

// --- History ---
app.get('/api/me/history', auth, async (req, res) => {
  try {
    const r = await pool.query(
      'SELECT release_id, MAX(played_at) AS played_at FROM music_history WHERE user_id=$1 GROUP BY release_id ORDER BY MAX(played_at) DESC LIMIT 50',
      [req.user.id]
    );
    res.json({ items: r.rows });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

app.post('/api/me/history', auth, async (req, res) => {
  try {
    const { releaseId } = req.body || {};
    if (!releaseId) return res.status(400).json({ message: 'releaseId обязателен.' });
    await pool.query('INSERT INTO music_history (id, user_id, release_id, played_at) VALUES ($1,$2,$3,NOW())', [crypto.randomUUID(), req.user.id, releaseId]);
    res.json({ ok: true });
  } catch (e) { res.status(500).json({ message: 'Ошибка сервера.' }); }
});

// --- Static / SPA ---
app.use(express.static(path.join(__dirname, '../frontend')));
app.get('/api/health', (req, res) => res.json({ ok: true, service: 'AUDIO DIGITAL MUSIC' }));
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

initDb().catch((e) => {
  console.error('Failed to init music-platform:', e);
  console.error('Server will start anyway; DB-dependent routes will return 503.');
}).finally(() => {
  app.listen(PORT, () => console.log(`AUDIO DIGITAL MUSIC running on port ${PORT}`));
});
