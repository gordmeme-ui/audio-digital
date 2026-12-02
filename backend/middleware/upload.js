const multer = require('multer');
const path = require('path');

// Файлы хранятся в памяти запроса, затем сохраняются в PostgreSQL (см. services/media.js)
const imageFilter = (req, file, cb) => {
  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new Error('Разрешены только PNG, JPEG и WebP изображения'));
};

const audioFilter = (req, file, cb) => {
  const allowed = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp3'];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new Error('Разрешены только MP3 и WAV аудиофайлы'));
};

const releaseFilter = (req, file, cb) => {
  if (file.fieldname === 'audio') return audioFilter(req, file, cb);
  return imageFilter(req, file, cb);
};

const uploadReleaseFiles = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: releaseFilter
}).fields([
  { name: 'cover', maxCount: 1 },
  { name: 'audio', maxCount: 1 }
]);

const uploadAvatar = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFilter
}).single('avatar');

// Проверка magic bytes по буферу файла
function validateMagic(req, res, next) {
  const files = [];
  if (req.file) files.push(req.file);
  if (req.files) {
    Object.values(req.files).forEach(list => {
      (Array.isArray(list) ? list : [list]).forEach(f => files.push(f));
    });
  }

  for (const file of files) {
    const header = file.buffer ? file.buffer.slice(0, 12) : Buffer.alloc(0);
    const ext = path.extname(file.originalname || '').toLowerCase();
    let valid = false;

    if (ext === '.png') {
      valid = header.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]));
    } else if (ext === '.jpg' || ext === '.jpeg') {
      valid = header[0] === 0xFF && header[1] === 0xD8 && header[2] === 0xFF;
    } else if (ext === '.webp') {
      valid = header.slice(0, 4).toString() === 'RIFF' && header.slice(8, 12).toString() === 'WEBP';
    } else if (ext === '.mp3') {
      valid = header.slice(0, 3).toString() === 'ID3' || (header[0] === 0xFF && (header[1] & 0xE0) === 0xE0);
    } else if (ext === '.wav') {
      valid = header.slice(0, 4).toString() === 'RIFF' && header.slice(8, 12).toString() === 'WAVE';
    }

    if (!valid) {
      return res.status(400).json({ message: 'Содержимое файла не соответствует объявленному формату.' });
    }
  }

  next();
}

function handleUploadError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Файл слишком большой.' });
    }
    return res.status(400).json({ message: `Ошибка загрузки файла: ${err.message}` });
  }
  if (err) return res.status(400).json({ message: err.message });
  next();
}

module.exports = {
  uploadReleaseFiles,
  uploadAvatar,
  handleUploadError,
  validateMagic
};
