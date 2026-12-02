const express = require('express');
const router = express.Router();

// Отдача загруженных файлов из PostgreSQL
router.get('/:id', async (req, res) => {
  try {
    const result = await global.pool.query(
      'SELECT data, mime, filename FROM media_files WHERE id = $1',
      [req.params.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ message: 'Файл не найден.' });
    }

    const file = result.rows[0];
    res.setHeader('Content-Type', file.mime || 'application/octet-stream');
    res.setHeader('Content-Disposition', `inline; filename="${String(file.filename || 'file').replace(/"/g, '')}"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(file.data);
  } catch (error) {
    console.error('Ошибка отдачи файла:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;
