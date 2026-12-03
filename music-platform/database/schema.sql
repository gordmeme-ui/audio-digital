-- AUDIO DIGITAL MUSIC — таблицы слушателей (не трогают релизы AUDIO DIGITAL)

CREATE TABLE IF NOT EXISTS music_users (
  id TEXT PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password VARCHAR(255) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'USER',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

ALTER TABLE music_users ADD COLUMN IF NOT EXISTS role VARCHAR(32) NOT NULL DEFAULT 'USER';

CREATE TABLE IF NOT EXISTS music_releases (
  id TEXT PRIMARY KEY,
  title VARCHAR(255) NOT NULL,
  artist_name VARCHAR(255) NOT NULL,
  genre VARCHAR(100),
  cover TEXT,
  audio TEXT,
  duration INTEGER,
  status VARCHAR(32) NOT NULL DEFAULT 'published',
  created_by TEXT REFERENCES music_users(id) ON DELETE SET NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS music_favorites (
  user_id TEXT NOT NULL REFERENCES music_users(id) ON DELETE CASCADE,
  release_id TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, release_id)
);

CREATE TABLE IF NOT EXISTS music_follows (
  user_id TEXT NOT NULL REFERENCES music_users(id) ON DELETE CASCADE,
  artist_id TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, artist_id)
);

CREATE TABLE IF NOT EXISTS music_playlists (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES music_users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS music_playlist_tracks (
  playlist_id TEXT NOT NULL REFERENCES music_playlists(id) ON DELETE CASCADE,
  release_id TEXT NOT NULL,
  added_at TIMESTAMP NOT NULL DEFAULT NOW(),
  PRIMARY KEY (playlist_id, release_id)
);

CREATE TABLE IF NOT EXISTS music_history (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES music_users(id) ON DELETE CASCADE,
  release_id TEXT NOT NULL,
  played_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_music_history_user ON music_history(user_id, played_at DESC);
CREATE INDEX IF NOT EXISTS idx_music_favorites_user ON music_favorites(user_id);
