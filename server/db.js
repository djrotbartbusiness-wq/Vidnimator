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
    avatar_url TEXT,
    bio TEXT,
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
    guest_name TEXT,
    updated_by TEXT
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
    author_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    image TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS comments (
    id TEXT PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_comments_project ON comments(project_id, created_at);
  CREATE TABLE IF NOT EXISTS post_likes (
    post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    actor TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, actor)
  );
  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    receiver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL,
    read_at TEXT
  );
  CREATE INDEX IF NOT EXISTS idx_messages_pair ON messages(sender_id, receiver_id, created_at);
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
// of an account owner; profiles/reactions/posts gain their own columns.
{
  const addIfMissing = (table, column, type) => {
    const columns = db.prepare(`PRAGMA table_info(${table})`).all().map((r) => r.name);
    if (!columns.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
  };
  addIfMissing('projects', 'guest_name', 'TEXT');
  addIfMissing('projects', 'updated_by', 'TEXT');
  addIfMissing('users', 'avatar_url', 'TEXT');
  addIfMissing('users', 'bio', 'TEXT');
  addIfMissing('posts', 'author_id', 'TEXT');
  addIfMissing('posts', 'image', 'TEXT');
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
    avatarUrl: row.avatar_url || null,
    bio: row.bio || '',
    createdAt: row.created_at,
  };
}

const RANK_LEVELS = [
  { min: 0, label: 'Novice' },
  { min: 60, label: 'Beginner' },
  { min: 180, label: 'Creator' },
  { min: 450, label: 'Editor' },
  { min: 1000, label: 'Pro Creator' },
  { min: 2200, label: 'Master' },
  { min: 4500, label: 'Legend' },
];

// Engagement rank from real activity: publishing, editing others'
// templates, comments, likes given/received and posts.
export function userRank(user) {
  const row = user && typeof user === 'object' ? user : db.prepare('SELECT * FROM users WHERE id = ?').get(user);
  if (!row) return { level: 0, label: 'Novice', score: 0, stats: {} };
  if (row.is_admin) {
    return { level: 7, label: 'Admin · Developer', score: 0, stats: { admin: true } };
  }
  const one = (sql, ...args) => db.prepare(sql).get(...args)?.n || 0;
  const actor = `u:${row.id}`;
  const stats = {
    published: one("SELECT COUNT(*) n FROM projects WHERE owner_id = ? AND kind = 'community' AND status = 'approved'", row.id),
    created: one('SELECT COUNT(*) n FROM projects WHERE owner_id = ?', row.id),
    templatesEdited: one("SELECT COUNT(DISTINCT v.project_id) n FROM views v JOIN projects p ON p.id = v.project_id WHERE v.actor = ? AND p.owner_id IS NOT NULL AND p.owner_id != ?", actor, row.id),
    commentsMade: one('SELECT COUNT(*) n FROM comments WHERE user_id = ?', row.id),
    likesGiven: one('SELECT COUNT(*) n FROM project_likes WHERE actor = ?', actor) + one('SELECT COUNT(*) n FROM post_likes WHERE actor = ?', actor),
    likesReceived: one('SELECT COALESCE(SUM(likes),0) n FROM projects WHERE owner_id = ?', row.id)
      + one('SELECT COUNT(*) n FROM post_likes pl JOIN posts p ON p.id = pl.post_id WHERE p.author_id = ?', row.id),
    postsMade: one('SELECT COUNT(*) n FROM posts WHERE author_id = ?', row.id),
  };
  const score = stats.published * 40 + stats.created * 5 + stats.templatesEdited * 3
    + stats.commentsMade * 4 + stats.likesGiven * 2 + stats.likesReceived + stats.postsMade * 6;
  let level = 0;
  RANK_LEVELS.forEach((tier, i) => { if (score >= tier.min) level = i; });
  return { level, label: RANK_LEVELS[level].label, score, stats };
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
    comments: row.comment_count ?? 0,
    updatedBy: row.updated_by || null,
    featured: !!row.featured,
    sortWeight: row.sort_weight,
    source: row.source,
    owner: row.owner_name || row.guest_name || (row.kind === 'community' ? 'Community' : 'RTBRT Studio'),
    ownerUsername: row.owner_username || null,
    ownerAvatar: row.owner_avatar || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    duration: row.duration ?? null,
    fps: row.fps ?? null,
    width: row.width ?? null,
    height: row.height ?? null,
  };
}
