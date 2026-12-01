const express = require('express');
const path = require('path');
const fs = require('fs');
const { Pool } = require('pg');
const cors = require('cors');
const helmet = require('helmet');
const dotenv = require('dotenv');
const morgan = require('morgan');
const { v4: uuidv4 } = require('uuid');

dotenv.config();

// Database connection
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});

pool.on('connect', () => {
  console.log('Database connected successfully');
});

pool.on('error', (err) => {
  console.error('Database error:', err);
  process.exit(1);
});

// Make pool available to routes
global.pool = pool;

// Initialize UUID helper globally
global.uuidv4 = uuidv4;

// Create Express app
const app = express();

// Middleware
app.use(helmet());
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

// Раздача загруженных файлов
app.use('/uploads', express.static(path.join(__dirname, 'uploads')));

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'OK', message: 'AUDIO DIGITAL API is running' });
});

// Диагностика подключения к БД (без раскрытия секретов)
app.get('/api/debug', async (req, res) => {
  const hasDb = !!process.env.DATABASE_URL;
  let tablesCount = null;
  let error = null;

  if (hasDb) {
    try {
      const result = await pool.query(
        "SELECT COUNT(*)::int as count FROM information_schema.tables WHERE table_schema = 'public'"
      );
      tablesCount = result.rows[0].count;
    } catch (err) {
      error = err.message;
    }
  }

  res.json({ hasDatabaseUrl: hasDb, nodeEnv: process.env.NODE_ENV, tablesCount, error });
});

// Раздача фронтенда (работает и в разработке, и в продакшене)
app.use(express.static(path.join(__dirname, '../frontend')));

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