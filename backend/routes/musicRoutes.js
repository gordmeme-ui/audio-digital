const express = require('express');
const router = express.Router();

// Только одобренные и разрешённые к публикации в AUDIO DIGITAL MUSIC
const APPROVED = "'Approved', 'Delivered'";
const MUSIC_VISIBLE = `status IN (${APPROVED}) AND publish_to_music = TRUE AND (music_accelerated = TRUE OR release_date <= CURRENT_DATE)`;
const FIELDS = `id, title, artist_id, artist_name, genre, type, release_date, description,
                cover_url, file_url, views, likes, status, created_at, publish_to_music, music_accelerated`;

// Все доступные для прослушивания релизы
router.get('/releases', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ${FIELDS} FROM releases WHERE ${MUSIC_VISIBLE} ORDER BY created_at DESC`
    );
    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки музыки:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Популярные треки
router.get('/popular', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ${FIELDS} FROM releases WHERE ${MUSIC_VISIBLE} ORDER BY views DESC, likes DESC, created_at DESC LIMIT 20`
    );
    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки популярных треков:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Новые релизы
router.get('/new', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ${FIELDS} FROM releases WHERE ${MUSIC_VISIBLE} ORDER BY created_at DESC LIMIT 12`
    );
    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки новых релизов:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Один релиз (+ счётчик прослушиваний)
router.get('/release/:id', async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ${FIELDS} FROM releases WHERE id = $1 AND ${MUSIC_VISIBLE}`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден или не одобрен.' });
    }

    await global.pool.query('UPDATE releases SET views = views + 1 WHERE id = $1', [req.params.id]);
    res.json({ release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка загрузки релиза:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Страница исполнителя
router.get('/artist/:id', async (req, res) => {
  try {
    const user = await global.pool.query(
      'SELECT id, name, created_at FROM users WHERE id = $1',
      [req.params.id]
    );

    if (user.rows.length === 0) {
      return res.status(404).json({ message: 'Исполнитель не найден.' });
    }

    const releases = await global.pool.query(
      `SELECT ${FIELDS} FROM releases WHERE artist_id = $1 AND ${MUSIC_VISIBLE} ORDER BY created_at DESC`,
      [req.params.id]
    );

    res.json({ artist: user.rows[0], releases: releases.rows });
  } catch (error) {
    console.error('Ошибка загрузки исполнителя:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;
