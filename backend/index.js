const express = require('express');
const path = require('path');
const fs = require('fs');
const { Pool, Client } = require('pg');
const cors = require('cors');
const helmet = require('helmet');
const dotenv = require('dotenv');
const morgan = require('morgan');
const { v4: uuidv4 } = require('uuid');

dotenv.config();

// Database connection ( pools ищется в initDatabase )
let pool = null;

function createPool(connectionString) {
  const p = new Pool({
    connectionString,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
    connectionTimeoutMillis: 10000
  });

  p.on('connect', () => {
    console.log('Database connected successfully');
  });

  p.on('error', (err) => {
    console.error('Database error:', err.message);
  });

  return p;
}

// Если в DATABASE_URL указан внутренний хост dpg-..., но сервис в другом регионе,
// перебираем известные регионы и берём первый рабочий внешний хост.
async function resolveConnectionString() {
  const original = process.env.DATABASE_URL;
  if (!original) return null;

  let parsed;
  try {
    parsed = new URL(original);
  } catch (error) {
    return original;
  }

  const host = parsed.hostname;
  if (!/^dpg-/.test(host) || host.includes('.')) {
    return original;
  }

  const regions = ['oregon', 'frankfurt', 'singapore', 'virginia'];
  const ssl = process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false;

  for (const region of regions) {
    const candidate = new URL(original);
    candidate.hostname = `${host}.${region}-postgres.render.com`;

    const client = new Client({
      connectionString: candidate.toString(),
      ssl,
      connectionTimeoutMillis: 5000
    });

    try {
      await client.connect();
      await client.end();
      console.log('Найден рабочий хост базы:', candidate.hostname);
      return candidate.toString();
    } catch (error) {
      try { await client.end(); } catch (e) { /* ignore */ }
      console.warn(`Регион ${region} не подошёл: ${error.message}`);
    }
  }

  return original;
}

// Initialize UUID helper globally
global.uuidv4 = uuidv4;

// Create Express app
const app = express();

// Middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      ...helmet.contentSecurityPolicy.getDefaultDirectives(),
      'script-src': ["'self'", "'unsafe-inline'"],
      'script-src-attr': ["'unsafe-inline'"],
      'img-src': ["'self'", 'data:', 'https:'],
      'connect-src': ["'self'", 'https://api.telegram.org']
    }
  }
}));
app.use(cors());
app.use(express.json());
app.use(morgan('combined'));

// API routes
app.use('/api/artists', require('./routes/artistRoutes'));
app.use('/api/releases', require('./routes/releaseRoutes'));
app.use('/api/auth', require('./routes/authRoutes'));
app.use('/api/moderation', require('./routes/moderationRoutes'));
app.use('/api/admin', require('./routes/adminRoutes'));
app.use('/api/news', require('./routes/newsRoutes'));
app.use('/api/music', require('./routes/musicRoutes'));
app.use('/api/media', require('./routes/mediaRoutes'));
app.use('/api/bridge', require('./routes/bridgeRoutes'));

// Раздача загруженных файлов
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'AUDIO DIGITAL API is running' });
});

// SEO: подставляем название и описание из настроек платформы
async function renderSeoPage(res, filename) {
  const filePath = path.resolve(__dirname, '../frontend', filename);
  let html = fs.readFileSync(filePath, 'utf8');

  let siteName = 'AUDIO DIGITAL';
  let siteDescription = 'Музыкальный дистрибьютор AUDIO DIGITAL';

  try {
    const result = await pool.query("SELECT key, value FROM settings WHERE key IN ('site_name', 'site_description')");
    const values = {};
    result.rows.forEach(row => {
      try { values[row.key] = JSON.parse(row.value); } catch (e) { values[row.key] = row.value; }
    });
    if (values.site_name) siteName = values.site_name;
    if (values.site_description) siteDescription = values.site_description;
  } catch (error) {
    console.error('Не удалось загрузить SEO-настройки:', error.message);
  }

  html = html
    .replaceAll('{{SITE_NAME}}', siteName)
    .replaceAll('{{SITE_DESCRIPTION}}', siteDescription);

  res.type('html').send(html);
}

const FRONTEND = path.join(__dirname, '../frontend');
const page = (file) => (req, res) => res.sendFile(path.resolve(FRONTEND, file));

app.get('/', (req, res) => renderSeoPage(res, 'index.html'));
app.get('/music', (req, res) => renderSeoPage(res, 'music.html'));

const cleanPages = {
  '/dashboard': 'dashboard.html',
  '/admin': 'admin.html',
  '/auth': 'auth.html',
  '/login': 'auth.html',
  '/register': 'auth.html',
  '/moderator': 'moderator.html',
  '/privacy': 'privacy.html',
  '/terms': 'terms.html',
  '/security': 'security.html',
  '/release': 'dashboard.html',
  '/releases': 'music.html',
};

for (const [route, file] of Object.entries(cleanPages)) {
  app.get(route, page(file));
}

// Clean frontend static serving
app.use(express.static(FRONTEND));

// SPA-fallback: любые не-API пути отдают главную страницу
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
    return next();
  }
  res.sendFile(path.resolve(__dirname, '../frontend', 'index.html'));
});

const PORT = process.env.PORT || 5000;

// Схема применяется автоматически при каждом запуске (идемпотентно)
async function initDatabase() {
  if (!process.env.DATABASE_URL) {
    console.warn('DATABASE_URL не задан — подключение к базе недоступно');
    return;
  }

  try {
    const connectionString = await resolveConnectionString();
    pool = createPool(connectionString);
    global.pool = pool;

    const sql = fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8');
    await pool.query(sql);
    console.log('Схема базы данных применена автоматически');
  } catch (error) {
    console.error('Ошибка применения схемы БД:', error.message);
  }
}

initDatabase().finally(() => {
  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
});

module.exports = app;