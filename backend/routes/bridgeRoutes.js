const express = require('express');
const router = express.Router();

// Безопасный API для связки с AUDIO DIGITAL MUSIC.
// Отдаёт ТОЛЬКО одобренные релизы. Черновики и заявки на проверку недоступны.
const BRIDGE_KEY = process.env.MUSIC_BRIDGE_KEY || 'ad-music-bridge-2026-9f4c2a';
const PUBLIC_AD_URL = (process.env.PUBLIC_AD_URL || 'https://audio-digital.onrender.com').replace(/\/$/, '');

const APPROVED = "'Approved', 'Delivered'";
const MUSIC_VISIBLE = `r.status IN (${APPROVED}) AND r.publish_to_music = TRUE AND (r.music_accelerated = TRUE OR r.release_date <= CURRENT_DATE)`;
const FIELDS = `r.id, r.title, r.artist_id, r.artist_name, r.genre, r.type,
                r.release_date, r.description, r.label, r.cover_url, r.file_url,
                r.views, r.likes, r.status, r.created_at, r.publish_to_music, r.music_accelerated,
                u.name AS artist, u.email AS artist_email`;

function requireKey(req, res, next) {
  const key = req.get('X-API-Key');
  if (key !== BRIDGE_KEY) {
    return res.status(401).json({ message: 'Invalid bridge API key.' });
  }
  next();
}

function absoluteUrl(url) {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  return PUBLIC_AD_URL + url;
}

function shape(row) {
  return {
    id: row.id,
    title: row.title,
    artistId: row.artist_id,
    artistName: row.artist_name || row.artist || 'Неизвестный артист',
    artistEmail: row.artist_email || null,
    genre: row.genre || 'Без жанра',
    type: row.type || 'Single',
    releaseDate: row.release_date,
    description: row.description || '',
    label: row.label || 'AUDIO DIGITAL',
    coverUrl: absoluteUrl(row.cover_url),
    audioUrl: absoluteUrl(row.file_url),
    views: row.views || 0,
    likes: row.likes || 0,
    status: row.status,
    createdAt: row.created_at
  };
}

router.use(requireKey);

router.get('/health', (req, res) => {
  res.json({ ok: true, service: 'AUDIO DIGITAL bridge', approvedOnly: true });
});

router.get('/releases', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ${FIELDS} FROM releases r JOIN users u ON r.artist_id = u.id
       WHERE ${MUSIC_VISIBLE} ORDER BY r.created_at DESC`
    );
    res.json({ releases: result.rows.map(shape) });
  } catch (error) {
    console.error('Bridge releases error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

router.get('/release/:id', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ${FIELDS} FROM releases r JOIN users u ON r.artist_id = u.id
       WHERE r.id = $1 AND ${MUSIC_VISIBLE}`,
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Release not found or not approved.' });
    await global.pool.query('UPDATE releases SET views = views + 1 WHERE id = $1', [req.params.id]);
    res.json({ release: shape(result.rows[0]) });
  } catch (error) {
    console.error('Bridge release error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

router.get('/artists', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT u.id, u.name, u.email, COUNT(r.id)::int AS releases
       FROM users u JOIN releases r ON r.artist_id = u.id
       WHERE ${MUSIC_VISIBLE}
       GROUP BY u.id, u.name, u.email ORDER BY releases DESC`
    );
    res.json({ artists: result.rows });
  } catch (error) {
    console.error('Bridge artists error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

router.get('/artist/:id', async (req, res) => {
  try {
    const artist = await global.pool.query('SELECT id, name, email, created_at FROM users WHERE id = $1', [req.params.id]);
    if (artist.rows.length === 0) return res.status(404).json({ message: 'Artist not found.' });

    const releases = await global.pool.query(
      `SELECT ${FIELDS} FROM releases r JOIN users u ON r.artist_id = u.id
       WHERE r.artist_id = $1 AND ${MUSIC_VISIBLE} ORDER BY r.views DESC, r.created_at DESC`,
      [req.params.id]
    );
    res.json({ artist: artist.rows[0], releases: releases.rows.map(shape) });
  } catch (error) {
    console.error('Bridge artist error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

router.get('/genres', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT COALESCE(r.genre, 'Без жанра') AS genre, COUNT(*)::int AS count
       FROM releases r WHERE ${MUSIC_VISIBLE} GROUP BY r.genre ORDER BY count DESC`
    );
    res.json({ genres: result.rows });
  } catch (error) {
    console.error('Bridge genres error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;
