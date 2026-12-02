const express = require('express');
const router = express.Router();
const User = require('../models/User');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

// Registration
router.post('/register', async (req, res) => {
  try {
    const { name, password } = req.body;
    const email = String(req.body.email || '').trim().toLowerCase();

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Все поля обязательны.' });
    }

    // Check if user already exists
    const existingUser = await global.pool.query(
      'SELECT id FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({ message: 'User with this email already exists.' });
    }

    const user = new User({
      name,
      email,
      password,
      role: 'ARTIST'
    });

    await user.hashPassword();

    // Автоодобрение включается настройкой auto_approve_users (по умолчанию включено)
    let autoApprove = true;
    try {
      const setting = await global.pool.query("SELECT value FROM settings WHERE key = 'auto_approve_users'");
      if (setting.rows.length > 0) {
        const v = setting.rows[0].value;
        autoApprove = typeof v === 'boolean' ? v : String(v).replace(/"/g, '') === 'true';
      }
    } catch (error) {
      console.error('Не удалось прочитать auto_approve_users:', error.message);
    }

    const result = await global.pool.query(
      'INSERT INTO users (id, name, email, password, role, is_approved) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, name, email, role, is_approved',
      [user.id, user.name, user.email, user.password, user.role, autoApprove]
    );

    const created = result.rows[0];
    const response = {
      message: autoApprove
        ? 'Аккаунт создан. Добро пожаловать!'
        : 'Аккаунт создан. Ожидайте одобрения администратором.',
      approved: created.is_approved,
      user: {
        id: created.id,
        name: created.name,
        email: created.email,
        role: created.role
      }
    };

    // Если аккаунт сразу одобрен — выдаём токен, чтобы не заставлять логиниться вручную
    if (autoApprove) {
      response.token = jwt.sign(
        { id: created.id, role: created.role, name: created.name },
        process.env.JWT_SECRET || 'audio-digital-secret-key-2024',
        { expiresIn: process.env.JWT_EXPIRE || '30d' }
      );
    }

    res.status(201).json(response);
  } catch (error) {
    console.error('Registration error:', error);
    res.status(500).json({ message: 'Server error during registration.' });
  }
});

// Login
router.post('/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '').trim().replace(/[?？]+$/, '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Email и пароль обязательны.' });
    }

    const result = await global.pool.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    const user = new User(result.rows[0]);
    const isMatch = await user.comparePassword(password);

    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid credentials.' });
    }

    if (result.rows[0].is_active === false) {
      return res.status(403).json({ message: 'Аккаунт заблокирован.' });
    }

    if (result.rows[0].is_approved === false) {
      return res.status(403).json({ message: 'Аккаунт ожидает одобрения администратором.' });
    }

    const token = jwt.sign(
      { id: user.id, role: user.role, name: user.name },
      process.env.JWT_SECRET || 'audio-digital-secret-key-2024',
      { expiresIn: process.env.JWT_EXPIRE || '30d' }
    );

    res.json({
      message: 'Logged in successfully',
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ message: 'Server error during login.' });
  }
});

// Forgot password
router.post('/forgot-password', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();

    if (!email) {
      return res.status(400).json({ message: 'Email обязателен.' });
    }

    const result = await global.pool.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1)',
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'User not found.' });
    }

    // Generate reset token
    const user = new User(result.rows[0]);
    const resetToken = crypto.randomBytes(32).toString('hex');

    // Store reset token with expiry
    await global.pool.query(
      'UPDATE users SET reset_token = $1, reset_token_expires = $2 WHERE id = $3',
      [resetToken, new Date(Date.now() + 3600000), user.id] // 1 hour expiry
    );

    // In a real app, send email with reset link
    res.json({
      message: 'Password reset link sent to your email',
      resetToken // Remove this in production, just for demo
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

// Reset password
router.post('/reset-password/:token', async (req, res) => {
  try {
    const { token } = req.params;
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ message: 'New password is required.' });
    }

    // Find user with valid reset token
    const result = await global.pool.query(
      'SELECT * FROM users WHERE reset_token = $1 AND reset_token_expires > NOW()',
      [token]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ message: 'Invalid or expired reset token.' });
    }

    const user = new User(result.rows[0]);
    await user.hashPasswordWithNewPassword(password);

    await global.pool.query(
      'UPDATE users SET password = $1, reset_token = NULL, reset_token_expires = NULL WHERE id = $2',
      [user.password, user.id]
    );

    res.json({ message: 'Password has been reset successfully.' });
  } catch (error) {
    console.error('Reset password error:', error);
    res.status(500).json({ message: 'Server error.' });
  }
});

module.exports = router;