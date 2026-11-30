const express = require('express');
const router = express.Router();

// Публичный список опубликованных новостей
router.get('/', async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT id, title, content, created_at FROM news WHERE is_published = TRUE ORDER BY created_at DESC LIMIT 20'
    );
    res.json({ news: result.rows });
  } catch (error) {
    console.error('Ошибка загрузки новостей:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

// Публичная новость по ID
router.get('/:id', async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT id, title, content, created_at FROM news WHERE id = $1 AND is_published = TRUE',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Новость не найдена.' });
    }

    res.json({ news: result.rows[0] });
  } catch (error) {
    console.error('Ошибка:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;