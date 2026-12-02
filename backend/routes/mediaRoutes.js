const express = require('express');
const router = express.Router();

// Отдача загруженных файлов из PostgreSQL с поддержкой Range (стриминг)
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
    const data = file.data; // Buffer
    const size = data.length;
    const mime = file.mime || 'application/octet-stream';
    const filename = String(file.filename || 'file').replace(/"/g, '');
    const range = req.headers.range;

    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Content-Type', mime);
    res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
    res.setHeader('Cache-Control', 'public, max-age=86400');

    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!m) return res.status(416).setHeader('Content-Range', `bytes */${size}`).end();

      let start = m[1] === '' ? 0 : parseInt(m[1], 10);
      let end = m[2] === '' ? size - 1 : parseInt(m[2], 10);
      if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || end < start) {
        return res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
      }
      if (start >= size) return res.status(416).setHeader('Content-Range', `bytes */${size}`).end();
      if (end >= size) end = size - 1;

      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${size}`);
      res.setHeader('Content-Length', end - start + 1);
      return res.end(data.subarray(start, end + 1));
    }

    res.setHeader('Content-Length', size);
    return res.end(data);
  } catch (error) {
    console.error('Ошибка отдачи файла:', error);
    res.status(500).json({ message: 'Ошибка сервера.' });
  }
});

module.exports = router;
