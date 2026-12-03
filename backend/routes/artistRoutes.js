const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { auth } = require('../middleware/auth');
const upload = require('../middleware/upload');
const { handleUploadError, validateMagic } = require('../middleware/upload');
const { saveFile } = require('../services/media');

// Получить профиль
router.get('/profile', auth, async (req, res) => {
  try {
    const userResult = await global.pool.query(
      'SELECT id, name, email, role, is_active, created_at FROM users WHERE id = $1',
      [req.user.id]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    const profileResult = await global.pool.query(
      'SELECT * FROM profiles WHERE user_id = $1',
      [req.user.id]
    );

    res.json({
      user: userResult.rows[0],
      profile: profileResult.rows[0] || {}
    });
  } catch (error) {
    console.error('Ошибка загрузки профиля:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Обновить профиль
router.put('/profile', auth, upload.uploadAvatar, handleUploadError, validateMagic, async (req, res) => {
  try {
    const { artistName, bio, country, city, label } = req.body;
    const avatarUrl = await saveFile(req.file);

    // Обновляем имя пользователя
    if (artistName) {
      await global.pool.query(
        'UPDATE users SET name = $1, updated_at = NOW() WHERE id = $2',
        [artistName, req.user.id]
      );
    }

    // Проверяем, есть ли профиль
    const existing = await global.pool.query('SELECT id FROM profiles WHERE user_id = $1', [req.user.id]);

    if (existing.rows.length > 0) {
      await global.pool.query(
        'UPDATE profiles SET artist_name = $1, bio = $2, country = $3, city = $4, label = $5, avatar_url = COALESCE($6, avatar_url), updated_at = NOW() WHERE user_id = $7',
        [artistName, bio, country, city, label, avatarUrl, req.user.id]
      );
    } else {
      await global.pool.query(
        'INSERT INTO profiles (id, user_id, artist_name, bio, country, city, label, avatar_url) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)',
        [global.uuidv4(), req.user.id, artistName, bio, country, city, label, avatarUrl]
      );
    }

    res.json({ message: 'Профиль сохранён.' });
  } catch (error) {
    console.error('Ошибка сохранения профиля:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Получить релизы артиста
router.get('/releases', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT id, title, artist_name, type, genre, status, release_date, description, label, catalog_number, file_url, cover_url, moderator_comment, is_fast_track, fast_track_paid_at, views, likes, created_at, publish_to_music, music_accelerated, freshtunes_status, freshtunes_sent_at, freshtunes_note FROM releases WHERE artist_id = $1 ORDER BY created_at DESC',
      [req.user.id]
    );

    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки релизов:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Создать релиз
router.post('/releases', auth, upload.uploadReleaseFiles, handleUploadError, validateMagic, async (req, res) => {
  try {
    const { title, artistName, type, genre, releaseDate, description, label, catalogNumber, status, publishToMusic } = req.body;

    if (!title) {
      return res.status(400).json({ message: 'Название релиза обязательно.' });
    }

    const coverUrl = await saveFile(req.files?.cover?.[0]);
    const audioUrl = await saveFile(req.files?.audio?.[0]);
    const coverName = req.files?.cover?.[0]?.originalname || null;
    const audioName = req.files?.audio?.[0]?.originalname || null;
    const releaseStatus = status === 'Draft' ? 'Draft' : 'Pending';
    const publishToMusicFlag = publishToMusic === true || publishToMusic === 'true' || publishToMusic === 'on' || publishToMusic === '1';

    const result = await global.pool.query(
      `INSERT INTO releases (id, title, artist_id, artist_name, genre, type, release_date, description, label, catalog_number, status, file_url, cover_url, file_name, cover_name, publish_to_music)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16) RETURNING *`,
      [global.uuidv4(), title, req.user.id, artistName || req.user.name, genre, type || 'Single',
       releaseDate || new Date(), description, label || 'AUDIO DIGITAL', catalogNumber, releaseStatus, audioUrl, coverUrl, audioName, coverName, publishToMusicFlag]
    );

    // Уведомление
    if (releaseStatus === 'Pending') {
      await global.pool.query(
        'INSERT INTO notifications (id, user_id, title, message, type, release_id) VALUES ($1, $2, $3, $4, $5, $6)',
        [global.uuidv4(), req.user.id, 'Релиз отправлен на модерацию',
         `Релиз "${title}" отправлен на проверку. Модерация занимает до 7 дней.`, 'info', result.rows[0].id]
      );
    }

    res.status(201).json({ message: 'Релиз создан', release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка создания релиза:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Получить один релиз
router.get('/releases/:id', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT * FROM releases WHERE id = $1 AND artist_id = $2',
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    res.json({ release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка загрузки релиза:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Отправить релиз на модерацию
router.post('/releases/:id/submit', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      'UPDATE releases SET status = $1, updated_at = NOW() WHERE id = $2 AND artist_id = $3 RETURNING *',
      ['Pending', req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    await global.pool.query(
      `INSERT INTO release_history (id, release_id, from_status, to_status, comment, changed_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [global.uuidv4(), req.params.id, 'Draft', 'Pending', null, req.user.id]
    );

    await global.pool.query(
      'INSERT INTO notifications (id, user_id, title, message, type, release_id) VALUES ($1, $2, $3, $4, $5, $6)',
      [global.uuidv4(), req.user.id, 'Релиз отправлен на модерацию',
       `Релиз "${result.rows[0].title}" отправлен на проверку. Модерация занимает до 7 дней.`, 'info', req.params.id]
    );

    res.json({ message: 'Релиз отправлен на модерацию', release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка отправки на модерацию:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Мои заказы Fast Track
router.get('/fast-track/orders', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ft.id, ft.amount, ft.status, ft.created_at, ft.paid_at,
              r.id as release_id, r.title as release_title, r.is_fast_track
       FROM fast_track_orders ft JOIN releases r ON ft.release_id = r.id
       WHERE ft.user_id = $1 ORDER BY ft.created_at DESC`,
      [req.user.id]
    );
    res.json({ orders: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки заказов Fast Track:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Купить Fast Track (заказ на 500 ₽, приоритетная проверка 2 дня)
router.post('/releases/:id/fast-track', auth, async (req, res) => {
  try {
    const release = await global.pool.query(
      'SELECT id, title, artist_id, status FROM releases WHERE id = $1 AND artist_id = $2',
      [req.params.id, req.user.id]
    );

    if (release.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    if (!['Pending', 'In Review'].includes(release.rows[0].status)) {
      return res.status(400).json({ message: 'Fast Track доступен только для релизов на модерации.' });
    }

    const active = await global.pool.query(
      `SELECT id FROM fast_track_orders WHERE release_id = $1 AND status IN ('awaiting_payment', 'paid')`,
      [req.params.id]
    );

    if (active.rows.length > 0) {
      return res.status(409).json({ message: 'Fast Track уже оформлен для этого релиза.' });
    }

    const result = await global.pool.query(
      `INSERT INTO fast_track_orders (id, release_id, user_id, amount, status)
       VALUES ($1, $2, $3, 500.00, 'awaiting_payment') RETURNING *`,
      [global.uuidv4(), req.params.id, req.user.id]
    );

    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type, release_id)
       VALUES ($1, $2, $3, $4, 'info', $5)`,
      [global.uuidv4(), req.user.id, 'Заказ Fast Track создан',
       `Заказ на приоритетную проверку релиза "${release.rows[0].title}" (500 ₽) создан. Ожидается подтверждение оплаты администратором.`,
       req.params.id]
    );

    res.status(201).json({
      message: 'Заказ Fast Track создан. Стоимость 500 ₽, приоритетная проверка в течение 2 дней после подтверждения оплаты.',
      order: result.rows[0]
    });
  } catch (error) {
    console.error('Ошибка оформления Fast Track:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Удалить релиз
router.delete('/releases/:id', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      'DELETE FROM releases WHERE id = $1 AND artist_id = $2 AND status = $3 RETURNING id',
      [req.params.id, req.user.id, 'Draft']
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден или не является черновиком.' });
    }

    res.json({ message: 'Релиз удалён.' });
  } catch (error) {
    console.error('Ошибка удаления релиза:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Уведомления
router.get('/notifications', auth, async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT id, title, message, type, is_read, release_id, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC LIMIT 100',
      [req.user.id]
    );

    res.json({ notifications: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки уведомлений:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Отметить уведомление прочитанным
router.patch('/notifications/:id/read', auth, async (req, res) => {
  try {
    await global.pool.query(
      'UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2',
      [req.params.id, req.user.id]
    );
    res.json({ message: 'Уведомление прочитано.' });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;