CREATE TABLE IF NOT EXISTS recap (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  prenom TEXT,
  stats TEXT,
  consent_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  actif INTEGER NOT NULL DEFAULT 1
);
