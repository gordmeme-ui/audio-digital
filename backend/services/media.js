// Сохранение загруженных файлов в PostgreSQL

async function saveFile(file) {
  if (!file || !file.buffer) return null;

  const id = global.uuidv4();
  await global.pool.query(
    'INSERT INTO media_files (id, data, mime, filename) VALUES ($1, $2, $3, $4)',
    [id, file.buffer, file.mimetype || 'application/octet-stream', file.originalname || 'file']
  );

  return `/api/media/${id}`;
}

module.exports = { saveFile };
