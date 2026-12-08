import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
export const MEDIA_DIR = path.join(DATA_DIR, 'media');
export const EXPORT_DIR = path.join(DATA_DIR, 'exports');
// Production client build output (Vite writes to ../dist). Fall back to the
// legacy ./public folder when an older build is present.
const DIST_DIR = path.join(ROOT, 'dist');
export const PUBLIC_DIR = fs.existsSync(path.join(DIST_DIR, 'index.html'))
  ? DIST_DIR
  : path.join(ROOT, 'public');
export const CLIENT_PUBLIC = path.join(ROOT, 'client', 'public');

for (const dir of [DATA_DIR, MEDIA_DIR, EXPORT_DIR]) fs.mkdirSync(dir, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'vidnimator.db'));
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    display_name TEXT,
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    must_change_password INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    ip TEXT
  );
  CREATE TABLE IF NOT EXISTS projects (
    id TEXT PRIMARY KEY,
    owner_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    category TEXT DEFAULT 'General',
    tags TEXT DEFAULT '',
    kind TEXT NOT NULL DEFAULT 'community',
    status TEXT NOT NULL DEFAULT 'draft',
    data TEXT NOT NULL,
    thumbnail TEXT,
    views INTEGER NOT NULL DEFAULT 0,
    likes INTEGER NOT NULL DEFAULT 0,
    featured INTEGER NOT NULL DEFAULT 0,
    sort_weight INTEGER NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'user',
    reject_reason TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    published_at TEXT,
    guest_name TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_projects_kind ON projects(kind, status);
  CREATE INDEX IF NOT EXISTS idx_projects_views ON projects(views DESC);
  CREATE TABLE IF NOT EXISTS project_likes (
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (project_id, actor)
  );
  CREATE TABLE IF NOT EXISTS views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    actor TEXT NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_views_project ON views(project_id, actor, created_at);
  CREATE TABLE IF NOT EXISTS posts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL DEFAULT '',
    pinned INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1,
    author TEXT DEFAULT 'RTBRT',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT,
    action TEXT NOT NULL,
    detail TEXT,
    created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS media (
    id TEXT PRIMARY KEY,
    owner_id TEXT,
    url TEXT NOT NULL,
    name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    created_at TEXT NOT NULL
  );
`);

// Migrate older databases: guest submissions carry a display name instead
// of an account owner.
{
  const columns = db.prepare("PRAGMA table_info(projects)").all().map((r) => r.name);
  if (!columns.includes('guest_name')) {
    db.exec('ALTER TABLE projects ADD COLUMN guest_name TEXT');
  }
}

export const nowIso = () => new Date().toISOString();

export function getSetting(key, fallback = null) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  try { return JSON.parse(row.value); } catch { return fallback; }
}

export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(key, JSON.stringify(value));
}

export function audit(actor, action, detail) {
  try {
    db.prepare('INSERT INTO audit (actor, action, detail, created_at) VALUES (?, ?, ?, ?)')
      .run(actor || null, action, typeof detail === 'string' ? detail : JSON.stringify(detail ?? null), nowIso());
  } catch { /* audit is best effort */ }
}

export function rowUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name || row.username,
    isAdmin: !!row.is_admin,
    mustChangePassword: !!row.must_change_password,
    createdAt: row.created_at,
  };
}

export function cardFromRow(row) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    tags: row.tags ? row.tags.split(',').filter(Boolean) : [],
    kind: row.kind,
    status: row.status,
    thumbnail: row.thumbnail,
    views: row.views,
    likes: row.likes,
    featured: !!row.featured,
    sortWeight: row.sort_weight,
    source: row.source,
    owner: row.owner_name || row.guest_name || (row.kind === 'community' ? 'Community' : 'RTBRT Studio'),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    duration: row.duration ?? null,
    fps: row.fps ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
  };
}
