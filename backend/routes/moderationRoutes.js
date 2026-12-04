const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const { authorize } = require('../middleware/auth');
const { sendReleasePost, sendFreshTunesForward } = require('../services/telegram');

// Получить релизы на модерации
router.get('/pending', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR', 'A_AND_R'), async (req, res) => {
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
router.post('/review/:id/start', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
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
router.get('/review/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR', 'A_AND_R'), async (req, res) => {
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
router.post('/review/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
  try {
    const { action, comment } = req.body;

    if (!['approve', 'reject'].includes(action)) {
      return res.status(400).json({ message: 'Недопустимое действие.' });
    }

    if (action === 'reject' && (!comment || !String(comment).trim())) {
      return res.status(400).json({ message: 'Причина отклонения обязательна.' });
    }

    const status = action === 'approve' ? 'Approved' : 'Rejected';

    const previous = await global.pool.query('SELECT status FROM releases WHERE id = $1', [req.params.id]);
    const fromStatus = previous.rows[0]?.status || null;

    const result = await global.pool.query(
      `UPDATE releases SET status = $1, moderator_comment = $2, moderator_id = $3, reviewed_at = NOW(), updated_at = NOW(),
       freshtunes_status = CASE WHEN $1 = 'Approved' AND freshtunes_status <> 'sent' THEN 'sent' WHEN $1 = 'Approved' THEN freshtunes_status ELSE freshtunes_status END,
       freshtunes_sent_at = CASE WHEN $1 = 'Approved' AND freshtunes_status <> 'sent' THEN NOW() ELSE freshtunes_sent_at END,
       freshtunes_note = CASE WHEN $1 = 'Approved' AND (freshtunes_note IS NULL OR freshtunes_note = '') THEN 'Авто-отправка после одобрения модерации' ELSE freshtunes_note END
       WHERE id = $4 RETURNING *`,
      [status, comment || '', req.user.id, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    const release = result.rows[0];

    await global.pool.query(
      `INSERT INTO release_history (id, release_id, from_status, to_status, comment, changed_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [global.uuidv4(), release.id, fromStatus, status, comment || null, req.user.id]
    );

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

    if (isApproved) {
      await global.pool.query(
        `INSERT INTO logs (id, admin_id, action, target_id, target_type, details) VALUES ($1, $2, $3, $4, $5, $6)`,
        [global.uuidv4(), req.user.id, 'FreshTunes: авто-отправка после одобрения', release.id, 'release',
         JSON.stringify({ freshtunes_status: 'sent', release: release.title })]
      );
    }

    let freshTunesForward = null;
    if (isApproved) {
      freshTunesForward = await sendFreshTunesForward(release);
    }

    res.json({ message: `Релиз ${isApproved ? 'одобрен' : 'отклонён'}`, release });
  } catch (error) {
    console.error('Ошибка модерации:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Доставить релиз (Delivered)
router.post('/deliver/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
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
      `INSERT INTO release_history (id, release_id, from_status, to_status, comment, changed_by)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [global.uuidv4(), req.params.id, 'Approved', 'Delivered', null, req.user.id]
    );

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

// Комментарии A&R / модератора
router.get('/comments/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR', 'A_AND_R'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT c.id, c.comment, c.created_at, u.name AS author, u.role AS author_role
       FROM release_comments c JOIN users u ON c.author_id = u.id
       WHERE c.release_id = $1 ORDER BY c.created_at DESC`,
      [req.params.id]
    );
    res.json({ comments: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки комментариев:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.post('/comments/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR', 'A_AND_R'), async (req, res) => {
  try {
    const { comment } = req.body;
    if (!comment || !String(comment).trim()) {
      return res.status(400).json({ message: 'Комментарий не может быть пустым.' });
    }

    const result = await global.pool.query(
      `INSERT INTO release_comments (id, release_id, author_id, comment)
       VALUES ($1, $2, $3, $4) RETURNING *`,
      [global.uuidv4(), req.params.id, req.user.id, String(comment).trim()]
    );

    const rel = await global.pool.query('SELECT artist_id, title FROM releases WHERE id = $1', [req.params.id]);
    if (rel.rows.length > 0) {
      await global.pool.query(
        `INSERT INTO notifications (id, user_id, title, message, type, release_id)
         VALUES ($1, $2, $3, $4, 'info', $5)`,
        [global.uuidv4(), rel.rows[0].artist_id, 'Комментарий к релизу',
         `По релизу "${rel.rows[0].title}" оставлен комментарий A&R: ${String(comment).trim()}`,
         req.params.id]
      );
    }

    res.status(201).json({ message: 'Комментарий добавлен', comment: result.rows[0] });
  } catch (error) {
    console.error('Ошибка добавления комментария:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// История модерации
router.get('/history/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT h.from_status, h.to_status, h.comment, h.created_at, u.name AS changed_by
       FROM release_history h LEFT JOIN users u ON h.changed_by = u.id
       WHERE h.release_id = $1 ORDER BY h.created_at DESC`,
      [req.params.id]
    );
    res.json({ history: result.rows });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// FreshTunes: статус отправки (нет API — ручная отметка)
router.post('/freshtunes/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
  try {
    const { status, note } = req.body || {};
    const allowed = ['none', 'ready', 'sent'];
    if (!allowed.includes(status)) return res.status(400).json({ message: 'Недопустимый статус FreshTunes.' });

    const result = await global.pool.query(
      `UPDATE releases SET
         freshtunes_status = $1,
         freshtunes_note = $2,
         freshtunes_sent_at = CASE WHEN $1 = 'sent' THEN NOW() ELSE freshtunes_sent_at END,
         updated_at = NOW()
       WHERE id = $3 RETURNING *`,
      [status, note || null, req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Релиз не найден.' });

    await global.pool.query(
      `INSERT INTO logs (id, admin_id, action, target_id, target_type, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [global.uuidv4(), req.user.id, `FreshTunes: ${status}`, req.params.id, 'release', JSON.stringify({ status, note })]
    );

    res.json({ message: 'Статус FreshTunes обновлён', release: result.rows[0] });
  } catch (error) {
    console.error('FreshTunes status error:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Ускорить публикацию в AUDIO DIGITAL MUSIC (обойти дату релиза)
router.post('/music-accelerate/:id', auth, authorize('OWNER', 'ADMINISTRATOR', 'MODERATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `UPDATE releases SET music_accelerated = TRUE, publish_to_music = TRUE, updated_at = NOW()
       WHERE id = $1 AND status IN ('Approved','Delivered') RETURNING *`,
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Релиз не найден или не одобрен.' });

    await global.pool.query(
      `INSERT INTO logs (id, admin_id, action, target_id, target_type, details) VALUES ($1,$2,$3,$4,$5,$6)`,
      [global.uuidv4(), req.user.id, 'Ускорена публикация в AUDIO DIGITAL MUSIC', req.params.id, 'release', JSON.stringify({ music_accelerated: true })]
    );

    res.json({ message: 'Релиз будет опубликован в AUDIO DIGITAL MUSIC', release: result.rows[0] });
  } catch (error) {
    console.error('Music accelerate error:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;