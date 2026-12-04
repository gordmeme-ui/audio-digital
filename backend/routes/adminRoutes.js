const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const { auth } = require('../middleware/auth');
const { authorize, isOwner } = require('../middleware/auth');
const { sendReleasePost } = require('../services/telegram');

// ========== СТАТИСТИКА ==========
router.get('/dashboard', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const userStats = await global.pool.query('SELECT role, COUNT(*)::int as count FROM users GROUP BY role');
    const releaseStats = await global.pool.query('SELECT status, COUNT(*)::int as count FROM releases GROUP BY status');
    const totalUsers = await global.pool.query('SELECT COUNT(*)::int as count FROM users');
    const totalReleases = await global.pool.query('SELECT COUNT(*)::int as count FROM releases');
    const newsCount = await global.pool.query('SELECT COUNT(*)::int as count FROM news');
    const pendingUsers = await global.pool.query('SELECT COUNT(*)::int as count FROM users WHERE is_approved = FALSE');

    res.json({
      users: userStats.rows,
      totalUsers: totalUsers.rows[0].count,
      pendingUsers: pendingUsers.rows[0].count,
      releases: releaseStats.rows,
      totalReleases: totalReleases.rows[0].count,
      newsCount: newsCount.rows[0].count
    });
  } catch (error) {
    console.error('Ошибка статистики:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// ========== ПОЛЬЗОВАТЕЛИ ==========
router.get('/users', auth, authorize('OWNER', 'ADMINISTRATOR', 'A_AND_R'), async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT id, name, email, role, is_active, is_approved, is_email_verified, created_at FROM users ORDER BY is_approved ASC, created_at DESC'
    );
    res.json({ users: result.rows });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Смена email и/или пароля пользователя
router.patch('/users/:id/credentials', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { password } = req.body;
    const email = req.body.email ? String(req.body.email).trim().toLowerCase() : null;
    const fields = [];
    const values = [];
    let param = 1;

    if (email) {
      const exists = await global.pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id <> $2', [email, req.params.id]);
      if (exists.rows.length > 0) {
        return res.status(409).json({ message: 'Этот email уже используется.' });
      }
      fields.push(`email = $${param++}`);
      values.push(email);
    }

    if (password) {
      const hashed = await bcrypt.hash(password, parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10));
      fields.push(`password = $${param++}`);
      values.push(hashed);
    }

    if (fields.length === 0) {
      return res.status(400).json({ message: 'Укажите email или пароль.' });
    }

    values.push(req.params.id);
    const result = await global.pool.query(
      `UPDATE users SET ${fields.join(', ')}, updated_at = NOW() WHERE id = $${param} RETURNING id, name, email, role`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    await logAction(req.user.id, `Обновлены данные пользователя: ${result.rows[0].email}`, result.rows[0].id, 'user');
    res.json({ message: 'Данные обновлены', user: result.rows[0] });
  } catch (error) {
    console.error('Ошибка обновления данных:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Одобрение / отклонение заявки артиста
router.patch('/users/:id/approve', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { approved } = req.body;
    const isApproved = approved !== false;

    const result = await global.pool.query(
      'UPDATE users SET is_approved = $1, is_active = $2, updated_at = NOW() WHERE id = $3 RETURNING id, name, email, is_approved, is_active',
      [isApproved, isApproved, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    const target = result.rows[0];

    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type) VALUES ($1, $2, $3, $4, $5)`,
      [global.uuidv4(), target.id,
       isApproved ? 'Аккаунт одобрен' : 'Аккаунт отклонён',
       isApproved ? 'Ваш аккаунт одобрен. Теперь вы можете войти в личный кабинет.' : 'Ваша заявка отклонена администратором.',
       isApproved ? 'success' : 'error']
    );

    await logAction(req.user.id, isApproved ? `Одобрен пользователь: ${target.email}` : `Отклонён пользователь: ${target.email}`, target.id, 'user');

    res.json({ message: isApproved ? 'Пользователь одобрен' : 'Заявка отклонена', user: target });
  } catch (error) {
    console.error('Ошибка одобрения пользователя:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Блокировка / разблокировка
router.patch('/users/:id/block', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { isActive } = req.body;
    const result = await global.pool.query(
      'UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, email, is_active',
      [isActive !== false, req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ message: 'Пользователь не найден.' });

    await logAction(req.user.id, isActive !== false ? 'Пользователь разблокирован' : 'Пользователь заблокирован', req.params.id, 'user');

    res.json({ message: isActive !== false ? 'Пользователь разблокирован' : 'Пользователь заблокирован', user: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Изменение роли
router.patch('/users/:id/role', auth, isOwner, async (req, res) => {
  try {
    const { role } = req.body;
    const allowedRoles = ['ARTIST', 'MODERATOR', 'ADMINISTRATOR', 'OWNER', 'A_AND_R'];

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: 'Недопустимая роль.' });
    }

    const result = await global.pool.query(
      'UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2 RETURNING id, name, email, role',
      [role, req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ message: 'Пользователь не найден.' });

    await logAction(req.user.id, `Изменена роль на ${role}`, req.params.id, 'user');

    res.json({ message: 'Роль обновлена', user: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Удаление пользователя
// Удаление пользователя вместе со ссылками в журнале
router.delete('/users/:id/force', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ message: 'Нельзя удалить себя.' });
    }

    const id = req.params.id;
    await global.pool.query('DELETE FROM logs WHERE admin_id = $1 OR target_id = $1', [id]);
    await global.pool.query('UPDATE release_history SET changed_by = NULL WHERE changed_by = $1', [id]);
    await global.pool.query('UPDATE news SET author_id = NULL WHERE author_id = $1', [id]);
    await global.pool.query('UPDATE releases SET moderator_id = NULL WHERE moderator_id = $1', [id]);

    const result = await global.pool.query('DELETE FROM users WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Пользователь не найден.' });
    }

    await logAction(req.user.id, 'Пользователь удалён (с очисткой)', id, 'user');
    res.json({ message: 'Пользователь удалён.' });
  } catch (error) {
    console.error('Ошибка удаления пользователя:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.delete('/users/:id', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    if (req.params.id === req.user.id) {
      return res.status(400).json({ message: 'Нельзя удалить себя.' });
    }

    const result = await global.pool.query('DELETE FROM users WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Пользователь не найден.' });

    await logAction(req.user.id, 'Пользователь удалён', req.params.id, 'user');
    res.json({ message: 'Пользователь удалён.' });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Создание модератора/администратора
router.post('/staff', auth, isOwner, async (req, res) => {
  try {
    const { name, password, role } = req.body;
    const email = String(req.body.email || '').trim().toLowerCase();
    const allowedRoles = ['MODERATOR', 'ADMINISTRATOR', 'A_AND_R'];

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Имя, email и пароль обязательны.' });
    }

    if (!allowedRoles.includes(role)) {
      return res.status(400).json({ message: 'Недопустимая роль.' });
    }

    const existing = await global.pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1)', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ message: 'Пользователь с таким email уже существует.' });
    }

    const hashedPassword = await bcrypt.hash(password, parseInt(process.env.BCRYPT_SALT_ROUNDS || '12', 10));

    const result = await global.pool.query(
      'INSERT INTO users (id, name, email, password, role, is_email_verified, is_approved) VALUES ($1, $2, $3, $4, $5, TRUE, TRUE) RETURNING id, name, email, role',
      [global.uuidv4(), name, email, hashedPassword, role]
    );

    await logAction(req.user.id, `Создан ${role}: ${name}`, result.rows[0].id, 'user');

    res.status(201).json({ message: 'Сотрудник создан', user: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// ========== РЕЛИЗЫ ==========
router.get('/releases', auth, authorize('OWNER', 'ADMINISTRATOR', 'A_AND_R'), async (req, res) => {
  try {
    const { status } = req.query;
    let query = 'SELECT r.*, r.is_fast_track, u.name as artist, u.email as artist_email FROM releases r JOIN users u ON r.artist_id = u.id';
    const params = [];

    if (status) {
      query += ' WHERE r.status = $1';
      params.push(status);
    }
    query += ' ORDER BY r.created_at DESC';

    const result = await global.pool.query(query, params);
    res.json({ releases: result.rows });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Опубликовать релиз в Telegram вручную
router.post('/releases/:id/telegram', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query('SELECT * FROM releases WHERE id = $1', [req.params.id]);

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    const telegram = await sendReleasePost(result.rows[0]);

    if (!telegram.ok && telegram.reason === 'not_configured') {
      return res.status(400).json({ message: 'Telegram не настроен: задайте TELEGRAM_BOT_TOKEN и TELEGRAM_CHAT_ID.' });
    }

    if (!telegram.ok) {
      return res.status(500).json({ message: `Ошибка Telegram: ${telegram.error}` });
    }

    await logAction(req.user.id, `Пост в Telegram: ${result.rows[0].title}`, req.params.id, 'release');
    res.json({ message: 'Пост опубликован в Telegram', telegram });
  } catch (error) {
    console.error('Ошибка публикации в Telegram:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Указать ссылку на площадку для поста
router.patch('/releases/:id/link', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { url } = req.body;
    const result = await global.pool.query(
      'UPDATE releases SET platform_url = $1, updated_at = NOW() WHERE id = $2 RETURNING id, title, platform_url',
      [url || null, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Релиз не найден.' });
    }

    res.json({ message: 'Ссылка сохранена', release: result.rows[0] });
  } catch (error) {
    console.error('Ошибка сохранения ссылки:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.delete('/releases/:id', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const id = req.params.id;
    await global.pool.query('DELETE FROM release_history WHERE release_id = $1', [id]);
    await global.pool.query('DELETE FROM notifications WHERE release_id = $1', [id]);
    await global.pool.query('DELETE FROM logs WHERE target_id = $1 AND target_type = $2', [id, 'release']);

    const result = await global.pool.query('DELETE FROM releases WHERE id = $1 RETURNING id', [id]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Релиз не найден.' });

    await logAction(req.user.id, 'Релиз удалён администратором', req.params.id, 'release');
    res.json({ message: 'Релиз удалён.' });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// ========== НОВОСТИ ==========
router.get('/news', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT n.*, u.name as author FROM news n LEFT JOIN users u ON n.author_id = u.id ORDER BY n.created_at DESC'
    );
    res.json({ news: result.rows });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.post('/news', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { title, content, isPublished } = req.body;
    if (!title || !content) {
      return res.status(400).json({ message: 'Заголовок и содержание обязательны.' });
    }

    const result = await global.pool.query(
      'INSERT INTO news (id, title, content, author_id, is_published) VALUES ($1, $2, $3, $4, $5) RETURNING *',
      [global.uuidv4(), title, content, req.user.id, isPublished !== false]
    );

    await logAction(req.user.id, `Создана новость: ${title}`, result.rows[0].id, 'news');
    res.status(201).json({ message: 'Новость создана', news: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.put('/news/:id', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { title, content, isPublished } = req.body;

    const result = await global.pool.query(
      'UPDATE news SET title = $1, content = $2, is_published = $3, updated_at = NOW() WHERE id = $4 RETURNING *',
      [title, content, isPublished !== false, req.params.id]
    );

    if (result.rows.length === 0) return res.status(404).json({ message: 'Новость не найдена.' });

    await logAction(req.user.id, `Обновлена новость: ${title}`, req.params.id, 'news');
    res.json({ message: 'Новость обновлена', news: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.delete('/news/:id', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query('DELETE FROM news WHERE id = $1 RETURNING id', [req.params.id]);
    if (result.rows.length === 0) return res.status(404).json({ message: 'Новость не найдена.' });

    await logAction(req.user.id, 'Новость удалена', req.params.id, 'news');
    res.json({ message: 'Новость удалена.' });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// ========== НАСТРОЙКИ ==========
router.get('/settings', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query('SELECT key, value, updated_at FROM settings ORDER BY key');
    res.json({ settings: result.rows });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.put('/settings/:key', auth, isOwner, async (req, res) => {
  try {
    const { value } = req.body;

    const result = await global.pool.query(
      `INSERT INTO settings (key, value, updated_at) VALUES ($1, $2, NOW())
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW() RETURNING *`,
      [req.params.key, JSON.stringify(value)]
    );

    await logAction(req.user.id, `Изменена настройка: ${req.params.key}`, null, 'settings');
    res.json({ message: 'Настройка сохранена', setting: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// ========== ЖУРНАЛ ==========
router.get('/logs', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { limit = 100, offset = 0 } = req.query;
    const result = await global.pool.query(
      `SELECT l.*, u.name as admin_name FROM logs l LEFT JOIN users u ON l.admin_id = u.id
       ORDER BY l.created_at DESC LIMIT $1 OFFSET $2`,
      [parseInt(limit), parseInt(offset)]
    );

    const count = await global.pool.query('SELECT COUNT(*)::int as total FROM logs');
    res.json({ logs: result.rows, total: count.rows[0].total });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// ========== FAST TRACK ==========
router.get('/fast-track/orders', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT ft.id, ft.amount, ft.status, ft.created_at, ft.paid_at,
              u.name as artist, u.email as artist_email,
              r.id as release_id, r.title as release_title, r.status as release_status
       FROM fast_track_orders ft
       JOIN users u ON ft.user_id = u.id
       JOIN releases r ON ft.release_id = r.id
       ORDER BY ft.created_at DESC`
    );
    res.json({ orders: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки заказов Fast Track:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Подтвердить оплату: релиз становится приоритетным, отсчёт 2 дней
router.post('/fast-track/:id/confirm', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `UPDATE fast_track_orders SET status = 'paid', admin_id = $1, paid_at = NOW()
       WHERE id = $2 AND status = 'awaiting_payment' RETURNING *`,
      [req.user.id, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Заказ не найден или уже обработан.' });
    }

    const order = result.rows[0];

    await global.pool.query(
      'UPDATE releases SET is_fast_track = TRUE, fast_track_paid_at = NOW(), updated_at = NOW() WHERE id = $1',
      [order.release_id]
    );

    const rel = await global.pool.query('SELECT title, artist_id FROM releases WHERE id = $1', [order.release_id]);

    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type, release_id)
       VALUES ($1, $2, $3, $4, 'success', $5)`,
      [global.uuidv4(), order.user_id, 'Fast Track активен',
       `Оплата 500 ₽ подтверждена. Релиз "${rel.rows[0].title}" проверяется приоритетно — срок до 2 дней.`,
       order.release_id]
    );

    await logAction(req.user.id, `Fast Track подтверждён: ${rel.rows[0].title}`, order.release_id, 'release');

    res.json({ message: 'Оплата подтверждена. Релиз получил приоритет.', order });
  } catch (error) {
    console.error('Ошибка подтверждения Fast Track:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Отменить заказ
router.post('/fast-track/:id/cancel', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `UPDATE fast_track_orders SET status = 'cancelled', admin_id = $1
       WHERE id = $2 AND status = 'awaiting_payment' RETURNING *`,
      [req.user.id, req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Заказ не найден или уже обработан.' });
    }

    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type, release_id)
       VALUES ($1, $2, $3, $4, 'info', $5)`,
      [global.uuidv4(), result.rows[0].user_id, 'Заказ Fast Track отменён',
       'Ваш заказ на приоритетную проверку отменён. Средства не списаны.', result.rows[0].release_id]
    );

    res.json({ message: 'Заказ отменён.' });
  } catch (error) {
    console.error('Ошибка отмены Fast Track:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

function getMediaId(url) {
  if (!url) return null;
  const m = String(url).match(/\/api\/media\/([a-f0-9-]+)/i);
  return m ? m[1] : null;
}

function safeName(s) {
  return String(s || 'release').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').trim().slice(0, 80) || 'release';
}

function makeZip(files) {
  // files: [{name, data(Buffer)}]
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  const now = new Date();
  const dosTime = ((now.getHours() << 11) | (now.getMinutes() << 5) | Math.floor(now.getSeconds() / 2)) & 0xffff;
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate()) & 0xffff;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, 'utf8');
    const data = Buffer.isBuffer(file.data) ? file.data : Buffer.from(file.data);
    const crcTable = makeZip.crcTable || (makeZip.crcTable = (() => {
      const table = new Uint32Array(256);
      for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
        table[n] = c >>> 0;
      }
      return table;
    })());
    let crc = 0xffffffff;
    for (let i = 0; i < data.length; i++) crc = (crcTable[(crc ^ data[i]) & 0xff] ^ (crc >>> 8)) >>> 0;
    crc = (crc ^ 0xffffffff) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(dosTime, 10);
    local.writeUInt16LE(dosDate, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, nameBuf, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(dosTime, 12);
    central.writeUInt16LE(dosDate, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, nameBuf);

    offset += local.length + nameBuf.length + data.length;
  }

  const centralSize = centralParts.reduce((s,b)=>s+b.length,0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralSize, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...localParts, ...centralParts, end]);
}

// ========== FRESHTUNES ADMIN BRIDGE ==========
router.get('/freshtunes/config', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const cabinetUrl = process.env.FRESHTUNES_CABINET_URL || 'https://freshtunes.com/';
    res.json({ cabinetUrl });
  } catch (error) {
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.get('/freshtunes/releases', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const result = await global.pool.query(
      `SELECT r.id, r.title, r.artist_name, r.genre, r.type, r.release_date, r.status, r.cover_url, r.file_url,
              r.upc, r.isrc, r.explicit_content, r.version, r.language, r.copyright_holder, r.label, r.freshtunes_status, r.freshtunes_sent_at, r.freshtunes_note,
              u.email as artist_email
       FROM releases r JOIN users u ON r.artist_id = u.id
       WHERE r.status IN ('Approved', 'Delivered')
       ORDER BY r.updated_at DESC`
    );
    res.json({ releases: result.rows });
  } catch (error) {
    console.error('FreshTunes releases error:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

router.get('/freshtunes/package/:id', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const r = await global.pool.query('SELECT * FROM releases WHERE id = $1', [req.params.id]);
    if (r.rows.length === 0) return res.status(404).json({ message: 'Релиз не найден.' });
    const release = r.rows[0];

    const files = [];
    const audioId = getMediaId(release.file_url);
    const coverId = getMediaId(release.cover_url);

    if (audioId) {
      const a = await global.pool.query('SELECT data, filename, mime FROM media_files WHERE id = $1', [audioId]);
      if (a.rows[0]) {
        const ext = (a.rows[0].filename || 'audio.wav').includes('.') ? (a.rows[0].filename.match(/\.[^.]+$/)[0]) : '.wav';
        files.push({ name: `${safeName(release.artist_name)} - ${safeName(release.title)}${ext}`, data: a.rows[0].data });
      }
    }
    if (coverId) {
      const c = await global.pool.query('SELECT data, filename, mime FROM media_files WHERE id = $1', [coverId]);
      if (c.rows[0]) {
        const ext = (c.rows[0].filename || 'cover.jpg').includes('.') ? (c.rows[0].filename.match(/\.[^.]+$/)[0]) : '.jpg';
        files.push({ name: `cover${ext}`, data: c.rows[0].data });
      }
    }

    const meta = [
      `Title: ${release.title || ''}`,
      `Artist: ${release.artist_name || ''}`,
      `Version: ${release.version || 'Original'}`,
      `Genre: ${release.genre || ''}`,
      `Language: ${release.language || 'ru'}`,
      `Release Date: ${release.release_date ? new Date(release.release_date).toISOString().slice(0,10) : ''}`,
      `Explicit: ${release.explicit_content ? 'Yes' : 'No'}`,
      `Label/Copyright: ${release.copyright_holder || release.label || 'AUDIO DIGITAL'}`,
      `UPC: ${release.upc || ''}`,
      `ISRC: ${release.isrc || ''}`,
      `Type: ${release.type || 'Single'}`,
      `Status: ${release.status || ''}`,
    ].join('\n');
    files.push({ name: 'release_info.txt', data: Buffer.from(meta, 'utf8') });

    const zip = makeZip(files);
    const name = `${safeName(release.artist_name)}-${safeName(release.title)}-freshtunes.zip`;
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(name)}"`);
    res.send(zip);
  } catch (error) {
    console.error('FreshTunes package error:', error);
    res.status(500).json({ message: 'Ошибка сборки пакета.' });
  }
});

router.post('/freshtunes/:id/uploaded', auth, authorize('OWNER', 'ADMINISTRATOR'), async (req, res) => {
  try {
    const { upc, isrc, note } = req.body || {};
    const result = await global.pool.query(
      `UPDATE releases SET
         status = 'Delivered',
         freshtunes_status = 'sent',
         freshtunes_sent_at = NOW(),
         freshtunes_note = COALESCE($1, freshtunes_note),
         upc = COALESCE(NULLIF($2,''), upc),
         isrc = COALESCE(NULLIF($3,''), isrc),
         updated_at = NOW()
       WHERE id = $4 RETURNING *`,
      [note || 'Загружено во FreshTunes вручную из админки', upc || '', isrc || '', req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ message: 'Релиз не найден.' });
    const release = result.rows[0];

    await global.pool.query(
      `INSERT INTO release_history (id, release_id, from_status, to_status, comment, changed_by)
       VALUES ($1,$2,$3,'Delivered',$4,$5)`,
      [global.uuidv4(), release.id, release.status || 'Approved', note || 'Загружено во FreshTunes', req.user.id]
    );
    await global.pool.query(
      `INSERT INTO notifications (id, user_id, title, message, type, release_id) VALUES ($1,$2,$3,$4,'success',$5)`,
      [global.uuidv4(), release.artist_id, 'Релиз отправлен на площадки',
       `Релиз "${release.title}" загружен во FreshTunes и отправлен на площадки.`, release.id]
    );
    await logAction(req.user.id, `FreshTunes: загружено вручную (${release.title})`, release.id, 'release', { upc, isrc });
    res.json({ message: 'Релиз отмечен как загруженный во FreshTunes', release });
  } catch (error) {
    console.error('FreshTunes uploaded error:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

async function logAction(adminId, action, targetId, targetType, details = {}) {
  try {
    await global.pool.query(
      'INSERT INTO logs (id, admin_id, action, target_id, target_type, details) VALUES ($1, $2, $3, $4, $5, $6)',
      [global.uuidv4(), adminId, action, targetId, targetType, JSON.stringify(details)]
    );
  } catch (error) {
    console.error('Log error:', error);
  }
}

module.exports = router;
