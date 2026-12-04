-- AUDIO DIGITAL - схема базы данных PostgreSQL

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- Таблица пользователей
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(50) NOT NULL DEFAULT 'ARTIST' CHECK (role IN ('ARTIST', 'MODERATOR', 'ADMINISTRATOR', 'OWNER', 'A_AND_R')),
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  is_approved BOOLEAN NOT NULL DEFAULT FALSE,
  is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  reset_token VARCHAR(255),
  reset_token_expires TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  artist_name VARCHAR(255),
  bio TEXT,
  country VARCHAR(100),
  city VARCHAR(100),
  label VARCHAR(255),
  avatar_url TEXT,
  social_links JSONB DEFAULT '{}',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Таблица релизов
CREATE TABLE IF NOT EXISTS releases (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title VARCHAR(255) NOT NULL,
  artist_id UUID REFERENCES users(id) ON DELETE CASCADE,
  artist_name VARCHAR(255),
  genre VARCHAR(100),
  type VARCHAR(50) NOT NULL DEFAULT 'Single' CHECK (type IN ('Single', 'EP', 'Album')),
  release_date DATE NOT NULL DEFAULT CURRENT_DATE,
  description TEXT,
  label VARCHAR(255),
  catalog_number VARCHAR(100),
  status VARCHAR(50) NOT NULL DEFAULT 'Draft' CHECK (status IN ('Draft', 'Pending', 'In Review', 'Approved', 'Rejected', 'Delivered')),
  file_url TEXT,
  cover_url TEXT,
  file_name VARCHAR(255),
  cover_name VARCHAR(255),
  moderator_comment TEXT,
  moderator_id UUID REFERENCES users(id),
  views INTEGER DEFAULT 0,
  likes INTEGER DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMP
);

-- Поля для AUDIO DIGITAL MUSIC / FreshTunes
ALTER TABLE releases ADD COLUMN IF NOT EXISTS publish_to_music BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS music_accelerated BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS freshtunes_status VARCHAR(50) NOT NULL DEFAULT 'none';
ALTER TABLE releases ADD COLUMN IF NOT EXISTS freshtunes_sent_at TIMESTAMP;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS freshtunes_note TEXT;
-- Существующие одобренные релизы публикуем в MUSIC по умолчанию (однократно логически, безопасно при повторном запуске)
UPDATE releases SET publish_to_music = TRUE WHERE status IN ('Approved','Delivered') AND publish_to_music = FALSE;

-- Одобрение пользователей добавляется и на существующей базе
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_approved BOOLEAN NOT NULL DEFAULT FALSE;

-- Заменяем старый CHECK роли, чтобы он разрешал OWNER
DO $$
DECLARE c text;
BEGIN
  FOR c IN
    SELECT conname FROM pg_constraint
    WHERE conrelid = 'users'::regclass AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%role%'
  LOOP
    EXECUTE 'ALTER TABLE users DROP CONSTRAINT ' || quote_ident(c);
  END LOOP;
END $$;
ALTER TABLE users ADD CONSTRAINT users_role_check
  CHECK (role IN ('ARTIST', 'MODERATOR', 'ADMINISTRATOR', 'OWNER', 'A_AND_R'));

UPDATE users SET is_approved = TRUE WHERE role IN ('OWNER', 'ADMINISTRATOR', 'MODERATOR', 'A_AND_R');
UPDATE users SET role = 'OWNER' WHERE LOWER(email) = 'audiodigitalad@gmail.com' AND role = 'ADMINISTRATOR';
UPDATE users SET email = LOWER(email) WHERE role = 'OWNER' AND email <> LOWER(email);

-- Файлы (аудио, обложки, аватары) хранятся в БД, чтобы не теряться при рестарте Render
CREATE TABLE IF NOT EXISTS media_files (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  data BYTEA NOT NULL,
  mime VARCHAR(100),
  filename VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- История изменений статусов релизов
CREATE TABLE IF NOT EXISTS release_history (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  release_id UUID NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  from_status VARCHAR(50),
  to_status VARCHAR(50) NOT NULL,
  comment TEXT,
  changed_by UUID REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_release_history_release ON release_history(release_id, created_at DESC);

-- Комментарии A&R к релизам
CREATE TABLE IF NOT EXISTS release_comments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  release_id UUID NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  author_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  comment TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_release_comments_release ON release_comments(release_id, created_at DESC);

-- Fast Track: колонки добавляются и на существующей базе
ALTER TABLE releases ADD COLUMN IF NOT EXISTS is_fast_track BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS fast_track_paid_at TIMESTAMP;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS platform_url TEXT;

-- Заказы на ускоренную проверку (500 ₽, приоритет, 2 дня)
CREATE TABLE IF NOT EXISTS fast_track_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  release_id UUID NOT NULL REFERENCES releases(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount NUMERIC(10,2) NOT NULL DEFAULT 500.00,
  status VARCHAR(50) NOT NULL DEFAULT 'awaiting_payment'
    CHECK (status IN ('awaiting_payment', 'paid', 'cancelled')),
  admin_id UUID REFERENCES users(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_fast_track_one_active
  ON fast_track_orders(release_id) WHERE status IN ('awaiting_payment', 'paid');

CREATE INDEX IF NOT EXISTS idx_fast_track_status ON fast_track_orders(status);

-- Таблица треков
CREATE TABLE IF NOT EXISTS tracks (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  release_id UUID REFERENCES releases(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  track_number INTEGER NOT NULL,
  duration VARCHAR(50),
  file_url TEXT,
  file_name VARCHAR(255),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Таблица новостей
CREATE TABLE IF NOT EXISTS news (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  title VARCHAR(255) NOT NULL,
  content TEXT NOT NULL,
  author_id UUID REFERENCES users(id),
  image_url TEXT,
  is_published BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Таблица уведомлений
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  title VARCHAR(255) NOT NULL,
  message TEXT NOT NULL,
  type VARCHAR(50) DEFAULT 'info',
  is_read BOOLEAN DEFAULT FALSE,
  release_id UUID REFERENCES releases(id),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Таблица журнала действий
CREATE TABLE IF NOT EXISTS logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  admin_id UUID REFERENCES users(id),
  action VARCHAR(255) NOT NULL,
  target_id UUID,
  target_type VARCHAR(100),
  details JSONB DEFAULT '{}',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Таблица настроек платформы
CREATE TABLE IF NOT EXISTS settings (
  key VARCHAR(255) PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Индексы
CREATE UNIQUE INDEX IF NOT EXISTS idx_news_title ON news(title);
CREATE INDEX IF NOT EXISTS idx_releases_artist ON releases(artist_id);
CREATE INDEX IF NOT EXISTS idx_releases_status ON releases(status);
CREATE INDEX IF NOT EXISTS idx_releases_created ON releases(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_logs_created ON logs(created_at DESC);

-- Начальные настройки
INSERT INTO settings (key, value) VALUES 
  ('site_name', '"AUDIO DIGITAL"'),
  ('site_description', '"Музыкальный дистрибьютор"'),
  ('moderation_enabled', 'true'),
  ('auto_approve', 'false'),
  ('auto_approve_users', 'true'),
  ('fast_track_price', '500'),
  ('fast_track_sla_days', '2')
ON CONFLICT (key) DO NOTHING;

-- Создание владельца платформы (пароль: AD2241690)
INSERT INTO users (id, name, email, password, role, is_email_verified, is_approved) 
VALUES (
  uuid_generate_v4(),
  'Администратор',
  'audiodigitalad@gmail.com',
  '$2b$12$scIjnB5l7zAlp15mEIoKC.cwVSec0FlQtTVGQ1kQ3.QG.U.77SCea',
  'OWNER',
  TRUE,
  TRUE
) ON CONFLICT (email) DO NOTHING;

-- Примеры новостей
INSERT INTO news (title, content, is_published) VALUES
  ('Запуск AUDIO DIGITAL', 'Мы рады представить новую платформу для дистрибуции музыки. Регистрируйтесь и загружайте свои первые релизы!', TRUE),
  ('Площадки дистрибуции', 'Список площадок дистрибуции расширяется. Актуальный перечень уточняйте у поддержки.', TRUE),
  ('Обновление модерации', 'Проверка релизов занимает до 7 дней. Модераторы оставляют комментарии по каждому релизу.', TRUE)
ON CONFLICT DO NOTHING;

-- FreshTunes bridge metadata
ALTER TABLE releases ADD COLUMN IF NOT EXISTS upc VARCHAR(64);
ALTER TABLE releases ADD COLUMN IF NOT EXISTS isrc VARCHAR(64);
ALTER TABLE releases ADD COLUMN IF NOT EXISTS explicit_content BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE releases ADD COLUMN IF NOT EXISTS version VARCHAR(100) NOT NULL DEFAULT 'Original';
ALTER TABLE releases ADD COLUMN IF NOT EXISTS language VARCHAR(50) NOT NULL DEFAULT 'ru';
ALTER TABLE releases ADD COLUMN IF NOT EXISTS copyright_holder VARCHAR(255);
