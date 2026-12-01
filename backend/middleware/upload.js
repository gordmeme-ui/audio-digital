const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

// Папки для загруженных файлов
const uploadsDir = path.join(__dirname, '../uploads');
const coversDir = path.join(uploadsDir, 'covers');
const audioDir = path.join(uploadsDir, 'audio');
const avatarsDir = path.join(uploadsDir, 'avatars');

[coversDir, audioDir, avatarsDir].forEach(dir => {
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
});

// Проверка расширения
function validateExt(originalName, allowedExts) {
  const ext = path.extname(originalName).toLowerCase();
  if (!allowedExts.includes(ext)) {
    throw new Error('Недопустимое расширение файла');
  }
  return ext;
}

// Storage, который выбирает папку в зависимости от поля
const releaseStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    if (file.fieldname === 'audio') return cb(null, audioDir);
    if (file.fieldname === 'avatar') return cb(null, avatarsDir);
    return cb(null, coversDir);
  },
  filename: (req, file, cb) => {
    try {
      const allowed = file.fieldname === 'audio'
        ? ['.mp3', '.wav']
        : ['.png', '.jpg', '.jpeg', '.webp'];
      const ext = validateExt(file.originalname, allowed);
      cb(null, `${crypto.randomBytes(16).toString('hex')}${ext}`);
    } catch (error) {
      cb(error);
    }
  }
});

// Фильтр с учётом поля
const releaseFilter = (req, file, cb) => {
  if (file.fieldname === 'audio') {
    const allowed = ['audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp3'];
    if (allowed.includes(file.mimetype)) return cb(null, true);
    return cb(new Error('Разрешены только MP3 и WAV аудиофайлы'));
  }

  const allowed = ['image/png', 'image/jpeg', 'image/webp'];
  if (allowed.includes(file.mimetype)) return cb(null, true);
  cb(new Error('Разрешены только PNG, JPEG и WebP изображения'));
};

const uploadReleaseFiles = multer({
  storage: releaseStorage,
  limits: { fileSize: 100 * 1024 * 1024 }, // 100 МБ максимум
  fileFilter: releaseFilter
}).fields([
  { name: 'cover', maxCount: 1 },
  { name: 'audio', maxCount: 1 }
]);

const uploadAvatar = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => cb(null, avatarsDir),
    filename: (req, file, cb) => {
      try {
        const ext = validateExt(file.originalname, ['.png', '.jpg', '.jpeg', '.webp']);
        cb(null, `${crypto.randomBytes(16).toString('hex')}${ext}`);
      } catch (error) {
        cb(error);
      }
    }
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (['image/png', 'image/jpeg', 'image/webp'].includes(file.mimetype)) return cb(null, true);
    cb(new Error('Разрешены только PNG, JPEG и WebP изображения'));
  }
}).single('avatar');

// Проверка реального содержимого файла по magic bytes
function validateMagic(req, res, next) {
  const files = [];
  if (req.file) files.push(req.file);
  if (req.files) {
    Object.values(req.files).forEach(list => {
      (Array.isArray(list) ? list : [list]).forEach(f => files.push(f));
    });
  }

  for (const file of files) {
    let header;
    try {
      const fd = fs.openSync(file.path, 'r');
      header = Buffer.alloc(12);
      fs.readSync(fd, header, 0, 12, 0);
      fs.closeSync(fd);
    } catch (error) {
      return res.status(400).json({ message: 'Не удалось прочитать загруженный файл.' });
    }

    const ext = path.extname(file.filename || file.originalname).toLowerCase();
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
      try { fs.unlinkSync(file.path); } catch (error) { /* ignore */ }
      return res.status(400).json({ message: 'Содержимое файла не соответствует объявленному формату.' });
    }
  }

  next();
}

// Обработчик ошибок multer
function handleUploadError(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Файл слишком большой.' });
    }
    return res.status(400).json({ message: `Ошибка загрузки файла: ${err.message}` });
  }
  if (err) {
    return res.status(400).json({ message: err.message });
  }
  next();
}

module.exports = {
  uploadReleaseFiles,
  uploadAvatar,
  handleUploadError,
  validateMagic,
  uploadsDir,
  coversDir,
  audioDir,
  avatarsDir
};
