const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { authorize } = require('../middleware/auth');
const { sendReleasePost } = require('../services/telegram');

// Получить релизы на модерации
router.get('/pending', auth, authorize('MODERATOR', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT r.id, r.title, r.artist_id, r.artist_name, r.genre, r.type, r.release_date, r.status, r.created_at,
              r.is_fast_track, r.fast_track_paid_at,
              u.name as artist, u.email as artist_email
       FROM releases r JOIN users u ON r.artist_id = u.id
       WHERE r.status IN ('Pending', 'In Review')
       ORDER BY r.is_fast_track DESC, r.created_at ASC`
    );

    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки релизов на модерацию:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Взять релиз на проверку (In Review)
router.post('/review/:id/start', auth, authorize('MODERATOR', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `UPDATE releases SET status = 'In Review', moderator_id = $1, updated_at = NOW()
       WHERE id = $2 AND status = 'Pending' RETURNING *`,
      [req.user.id, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден или уже взят на проверку.' });
    }

    res.json({ message: 'Релиз взят на проверку', release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Получить релиз для проверки
router.get('/review/:id', auth, authorize('MODERATOR', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT r.*, u.name as artist, u.email as artist_email
       FROM releases r JOIN users u ON r.artist_id = u.id WHERE r.id = $1`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    res.json({ release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Модерировать релиз (одобрить/отклонить)
router.post('/review/:id', auth, authorize('MODERATOR', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { action, comment } = req.body;

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Недопустимое действие.' });
    }

    const status = action === 'approve' ? 'Approved' : 'Rejected';

    const result = await global.pool.query(
      `UPDATE releases SET status = $1, moderator_comment = $2, moderator_id = $3, reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [status, comment || '', req.user.id, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    const release = result.rows[0];

    // Уведомление артисту
    const isApproved = action === 'approve';
    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type, release_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [global.uuidv4(), release.artist_id,
       isApproved ? 'Релиз одобрен' : 'Релиз отклонён',
       isApproved
         ? `Релиз "${release.title}" одобрен и готов к дистрибуции.`
         : `Релиз "${release.title}" отклонён. Причина: ${comment || 'не указана'}`,
       isApproved ? 'success' : 'error',
       release.id]
    );

    // Журнал действий
    await global.pool.query(
      `INSERT INTO logs (id, admin_id, action, target_id, target_type, details) VALUES ($1, $2, $3, $4, $5, $6)`,
      [global.uuidv4(), req.user.id, `Релиз ${status}: ${release.title}`, release.id, 'release',
       JSON.stringify({ comment, action })]
    );

    res.json({ message: `Релиз ${isApproved ? 'одобрен' : 'отклонён'}`, release });
  } catch (error) {
    console.error('Ошибка модерации:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Доставить релиз (Delivered)
router.post('/deliver/:id', auth, authorize('MODERATOR', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `UPDATE releases SET status = 'Delivered', reviewed_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND status = 'Approved' RETURNING *`,
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден или не одобрен.' });
    }

    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type, release_id) VALUES ($1, $2, $3, $4, $5, $6)`,
      [global.uuidv4(), result.rows[0].artist_id, 'Релиз доставлен',
       `Релиз "${result.rows[0].title}" передан в дистрибуцию.`, 'success', req.params.id]
    );

    // Автоматический пост в Telegram-канал лейбла
    const telegram = await sendReleasePost(result.rows[0]);

    res.json({
      message: 'Релиз доставлен',
      release: result.rows[0],
      telegram
    });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// История модерации
router.get('/history/:id', auth, authorize('MODERATOR', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT status, moderator_comment, reviewed_at, moderator_id FROM releases WHERE id = $1',
      [req.params.id]
    );
    res.json({ history: result.rows });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;