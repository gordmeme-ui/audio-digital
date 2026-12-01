const jwt = require('jsonwebtoken');

const auth = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return res.status(401).json({ message: 'Требуется авторизация.' });
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'audio-digital-secret-key-2024');

    // Роль и статус всегда читаются из базы: старый токен не сохранит снятые права
    const result = await global.pool.query(
      'SELECT id, name, email, role, is_active, is_approved FROM users WHERE id = $1',
      [decoded.id]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Пользователь не найден.' });
    }

    const user = result.rows[0];

    if (user.is_active === false) {
      return res.status(403).json({ message: 'Аккаунт заблокирован.' });
    }

    if (user.is_approved === false) {
      return res.status(403).json({ message: 'Аккаунт ожидает одобрения администратором.' });
    }

    req.user = {
      id: user.id,
      role: user.role,
      name: user.name,
      email: user.email
    };

    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      return res.status(401).json({ message: 'Недействительный токен.' });
    }
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({ message: 'Срок действия токена истёк.' });
    }
    console.error('Auth error:', error.message);
    return res.status(500).json({ message: 'Ошибка авторизации.' });
  }
};

const authorize = (...allowedRoles) => {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Недостаточно прав.' });
    }
    next();
  };
};

const isOwner = (req, res, next) => {
  if (!req.user || req.user.role !== 'OWNER') {
    return res.status(403).json({ message: 'Только владелец платформы.' });
  }
  next();
};

module.exports = { auth, authorize, isOwner };
