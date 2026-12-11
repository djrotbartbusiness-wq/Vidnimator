import express from 'express';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  db, DATA_DIR, MEDIA_DIR, EXPORT_DIR, PUBLIC_DIR, CLIENT_PUBLIC,
  nowIso, getSetting, setSetting, audit, rowUser, cardFromRow, userRank,
} from './db.js';
import {
  attachUser, requireUser, requireAdmin, createSession, destroySession, setSessionCookie,
  registerUser, verifyPassword, validatePassword, validateUsername, rateLimit, clientIp,
  sameOrigin, hashPassword, parseCookies,
} from './auth.js';
import { seedDatabase } from './seed.js';
import { verifyAdminCredential, syncAdminUser, setAdminPassword, isAdminUsername, adminFileInfo } from './adminStore.js';
import { aiStatus, generateScene, generateElement, runCommand } from './ai.js';
import {
  createJob, getJob, listJobs, writeFrame, writeFramesZip, writeAudio, finishJob, cancelJob,
  downloadPath, downloadName, ffmpegInfo,
} from './export.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const app = express();
const PORT = Number(process.env.PORT || 5174);
const HOST = process.env.HOST || '0.0.0.0';
const isProd = process.env.NODE_ENV === 'production';

seedDatabase({ force: process.argv.includes('--seed') });

app.disable('x-powered-by');
app.set('trust proxy', 1);

// ---------------------------------------------------------------------------
// Security headers
// ---------------------------------------------------------------------------
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "font-src 'self' data:",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'self' 'unsafe-inline'",
    "connect-src 'self' blob:",
    "worker-src 'self' blob:",
    "child-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join('; '));
  next();
});

app.use(express.json({ limit: '24mb' }));
app.use(express.urlencoded({ extended: false, limit: '1mb' }));
app.use(attachUser);

// CSRF guard for state-changing same-site requests.
app.use((req, res, next) => {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();
  if (!req.path.startsWith('/api/')) return next();
  if (!sameOrigin(req)) return res.status(403).json({ error: 'Cross-origin request rejected' });
  next();
});

const MEDIA_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg', 'bmp', 'avif', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'ogg', 'm4a', 'aac', 'flac', 'glb', 'gltf', 'bin', 'ttf', 'otf', 'woff', 'woff2', 'json']);
const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif',
  svg: 'image/svg+xml', bmp: 'image/bmp', avif: 'image/avif',
  mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime',
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac',
  glb: 'model/gltf-binary', gltf: 'model/gltf+json', bin: 'application/octet-stream',
  ttf: 'font/ttf', otf: 'font/otf', woff: 'font/woff', woff2: 'font/woff2', json: 'application/json',
};

function sanitizeSvg(input) {
  let svg = input.toString('utf8');
  svg = svg.replace(/<\?xml[\s\S]*?\?>/gi, '');
  svg = svg.replace(/<!DOCTYPE[\s\S]*?>/gi, '');
  svg = svg.replace(/<script[\s\S]*?<\/script>/gi, '');
  svg = svg.replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '');
  svg = svg.replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  svg = svg.replace(/(href|xlink:href)\s*=\s*("|')\s*(javascript|data:text\/html)[^"']*\2/gi, '');
  svg = svg.replace(/<iframe[\s\S]*?<\/iframe>/gi, '');
  svg = svg.replace(/<object[\s\S]*?<\/object>/gi, '');
  svg = svg.replace(/<embed[\s\S]*?>/gi, '');
  if (!/^\s*<svg[\s>]/i.test(svg)) throw new Error('Invalid SVG document');
  return Buffer.from(svg, 'utf8');
}

function safeName(name) {
  return String(name || 'asset').replace(/[^\w.\- ()]/g, '_').slice(0, 120);
}

function mediaSave(buffer, originalName, mimetype, { cover = false } = {}) {
  const extRaw = path.extname(originalName || '').toLowerCase().replace('.', '');
  const ext = MEDIA_EXT.has(extRaw) ? extRaw : null;
  if (!ext) throw Object.assign(new Error(`Unsupported file type. Allowed: ${[...MEDIA_EXT].join(', ')}`), { status: 400 });
  let data = buffer;
  if (ext === 'svg') data = sanitizeSvg(buffer);
  if (!cover && data.length > 60 * 1024 * 1024) throw Object.assign(new Error('File exceeds 60 MB limit'), { status: 413 });
  const stamp = new Date();
  const sub = cover ? 'covers' : `${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}`;
  const dir = path.join(MEDIA_DIR, sub);
  fs.mkdirSync(dir, { recursive: true });
  const name = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, name), data);
  const url = `/media/${sub}/${name}`;
  db.prepare('INSERT INTO media (id, owner_id, url, name, mime, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(crypto.randomBytes(8).toString('hex'), null, url, safeName(originalName), MIME[ext] || mimetype || 'application/octet-stream', data.length, nowIso());
  return { url, name: safeName(originalName), mime: MIME[ext] || mimetype, size: data.length };
}

function saveDataUrl(dataUrl, prefix = 'cover') {
  const match = /^data:image\/(png|jpeg|jpg|webp);base64,([a-zA-Z0-9+/=]+)$/.exec(String(dataUrl || ''));
  if (!match) return null;
  const buf = Buffer.from(match[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) throw Object.assign(new Error('Thumbnail exceeds 8 MB'), { status: 413 });
  return mediaSave(buf, `${prefix}-${Date.now()}.${match[1] === 'jpeg' ? 'jpg' : match[1]}`, `image/${match[1]}`, { cover: true }).url;
}

function actorOf(req) {
  return req.user ? `u:${req.user.id}` : `ip:${clientIp(req)}`;
}

function projectRow(id) {
  return db.prepare(`SELECT p.*, u.display_name AS owner_name FROM projects p LEFT JOIN users u ON u.id = p.owner_id WHERE p.id = ?`).get(id);
}

function projectWithData(row, req) {
  if (!row) return null;
  const actor = actorOf(req);
  const liked = !!db.prepare('SELECT 1 FROM project_likes WHERE project_id = ? AND actor = ?').get(row.id, actor);
  let data = null;
  try { data = JSON.parse(row.data); } catch { data = null; }
  return { ...cardFromRow(row), data, liked, isOwner: req.user && row.owner_id === req.user.id, canEdit: req.user && (row.owner_id === req.user.id || req.user.isAdmin) };
}

function visibleTo(row, req) {
  if (!row) return false;
  if (row.kind !== 'community') return true;
  if (row.status === 'approved') return true;
  if (!req.user) return false;
  return req.user.isAdmin || row.owner_id === req.user.id;
}

const cardSelect = `SELECT p.*, u.display_name AS owner_name, u.username AS owner_username, u.avatar_url AS owner_avatar,
  (SELECT COUNT(*) FROM comments c WHERE c.project_id = p.id) AS comment_count,
  json_extract(p.data, '$.duration') AS duration,
  json_extract(p.data, '$.fps') AS fps,
  json_extract(p.data, '$.width') AS width,
  json_extract(p.data, '$.height') AS height
  FROM projects p LEFT JOIN users u ON u.id = p.owner_id`;

// ---------------------------------------------------------------------------
// Health & AI status
// ---------------------------------------------------------------------------
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    app: 'vidnimator',
    version: '1.0.0',
    time: nowIso(),
    ffmpeg: ffmpegInfo(),
    ai: aiStatus(),
    storage: { media: '/media', exports: '/api/export' },
  });
});

app.get('/api/ai/status', (_req, res) => res.json(aiStatus()));

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------
app.post('/api/auth/login', (req, res) => {
  const ip = clientIp(req);
  const { username, password } = req.body || {};
  if (!rateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) return res.status(429).json({ error: 'Too many login attempts. Try again in 15 minutes.' });
  if (!username || !password) return res.status(400).json({ error: 'Username and password are required.' });
  if (!rateLimit(`login-user:${String(username).toLowerCase()}`, 8, 15 * 60 * 1000)) return res.status(429).json({ error: 'Too many attempts for this account.' });
  // Administrator credentials are verified against data/admin.json first.
  const adminCheck = verifyAdminCredential(username, password);
  let row;
  if (adminCheck.handled) {
    if (!adminCheck.ok) {
      audit(username, 'login.failed', { ip, admin: true });
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
    row = syncAdminUser();
  } else {
    row = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username));
    if (!row || !verifyPassword(password, row.password_hash)) {
      audit(username, 'login.failed', { ip });
      return res.status(401).json({ error: 'Invalid credentials.' });
    }
  }
  const token = createSession(row.id, ip);
  setSessionCookie(res, token);
  audit(row.username, 'login', { ip, admin: !!row.is_admin });
  res.json({ user: rowUser(row) });
});

app.post('/api/auth/register', (req, res) => {
  const ip = clientIp(req);
  if (!rateLimit(`register:${ip}`, 6, 60 * 60 * 1000)) return res.status(429).json({ error: 'Too many accounts created from this address.' });
  const { username, password, displayName } = req.body || {};
  const uErr = validateUsername(username);
  const pErr = validatePassword(password);
  if (uErr) return res.status(400).json({ error: uErr });
  if (pErr) return res.status(400).json({ error: pErr });
  const user = registerUser({ username, password, displayName });
  if (!user) return res.status(409).json({ error: 'That username is already taken.' });
  const token = createSession(user.id, ip);
  setSessionCookie(res, token);
  res.status(201).json({ user });
});

app.post('/api/auth/logout', (req, res) => {
  if (req.user) audit(req.user.username, 'logout', {});
  destroySession(req, res);
  res.json({ ok: true });
});

app.get('/api/auth/me', (req, res) => {
  if (!req.user) return res.json({ user: null, ai: aiStatus() });
  res.json({ user: req.user, ai: aiStatus() });
});

app.post('/api/auth/password', requireUser, (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const err = validatePassword(newPassword);
  if (err) return res.status(400).json({ error: err });
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!row || !verifyPassword(currentPassword, row.password_hash)) return res.status(400).json({ error: 'Current password is incorrect.' });
  if (currentPassword === newPassword) return res.status(400).json({ error: 'Choose a different password.' });
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(hashPassword(newPassword), req.user.id);
  if (isAdminUsername(req.user.username)) setAdminPassword(newPassword, { mustChange: false });
  // Invalidate every other session for this user.
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(req.user.id);
  const token = createSession(req.user.id, clientIp(req));
  setSessionCookie(res, token);
  audit(req.user.username, 'password.change', {});
  res.json({ ok: true, user: { ...req.user, mustChangePassword: false } });
});

function safeAvatarUrl(value) {
  const url = String(value || '').trim().slice(0, 500);
  if (!url) return null;
  if (url.startsWith('/media/') || url.startsWith('/thumbs/') || url.startsWith('https://')) return url;
  return undefined;
}

app.patch('/api/auth/profile', requireUser, (req, res) => {
  const sets = [];
  const params = [];
  if (req.body?.displayName !== undefined) {
    const displayName = String(req.body.displayName || '').trim().slice(0, 48);
    if (!displayName) return res.status(400).json({ error: 'Display name is required.' });
    sets.push('display_name = ?'); params.push(displayName);
  }
  if (req.body?.avatarUrl !== undefined) {
    const avatar = safeAvatarUrl(req.body.avatarUrl);
    if (avatar === undefined) return res.status(400).json({ error: 'Profile photo must be an uploaded image on this site.' });
    sets.push('avatar_url = ?'); params.push(avatar);
  }
  if (req.body?.bio !== undefined) {
    sets.push('bio = ?'); params.push(String(req.body.bio || '').slice(0, 240));
  }
  if (!sets.length) return res.status(400).json({ error: 'Nothing to update.' });
  db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...params, req.user.id);
  const fresh = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  res.json({ ok: true, user: rowUser(fresh) });
});

// ---------------------------------------------------------------------------
// Home & public projects
// ---------------------------------------------------------------------------
function publicCard(row) {
  const card = cardFromRow(row);
  return card;
}

app.get('/api/home', (req, res) => {
  // Unique-visitor counter: a first-time browser gets a long-lived cookie
  // and increments the total exactly once.
  const cookies = parseCookies(req);
  let visitors = Number(getSetting('site.visitors', 0)) || 0;
  if (!cookies.vid_visitor) {
    visitors += 1;
    setSetting('site.visitors', visitors);
    res.setHeader('Set-Cookie', `vid_visitor=${crypto.randomBytes(10).toString('hex')}; Path=/; Max-Age=${60 * 60 * 24 * 365}; HttpOnly; SameSite=Lax`);
  }
  const site = getSetting('site', {});
  const homepage = getSetting('homepage', { sections: [], hero: {} });
  const posts = db.prepare('SELECT id, title, body, pinned, author, created_at, updated_at FROM posts WHERE published = 1 AND author_id IS NULL ORDER BY pinned DESC, created_at DESC LIMIT 12').all();
  const allRows = db.prepare(`${cardSelect} WHERE p.status = 'approved' ORDER BY p.views DESC, p.likes DESC, p.published_at DESC LIMIT 300`).all();
  const cards = allRows.map(publicCard);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const sections = (Array.isArray(homepage.sections) ? homepage.sections : []).filter((s) => s.enabled !== false).map((section) => {
    let items = [];
    const limit = Math.min(24, Number(section.limit) || 8);
    if (section.id === 'featured') {
      const order = Array.isArray(homepage.featuredOrder) ? homepage.featuredOrder : [];
      const rank = (id) => { const i = order.indexOf(id); return i === -1 ? 9999 : i; };
      items = cards.filter((c) => c.featured).sort((a, b) => rank(a.id) - rank(b.id) || b.views - a.views).slice(0, limit);
    }
    else if (section.id === 'trending') items = [...cards].sort((a, b) => (b.views - a.views) || (b.likes - a.likes)).slice(0, limit);
    else if (section.id === 'demos') items = cards.filter((c) => c.kind === 'demo').slice(0, limit);
    else if (section.id === 'samples') items = cards.filter((c) => c.kind === 'sample').slice(0, limit);
    else if (section.id === 'presets') items = cards.filter((c) => c.kind === 'preset').slice(0, limit);
    else if (section.id === 'community') items = cards.filter((c) => c.kind === 'community').slice(0, limit);
    else if (section.id === 'pinned') items = [];
    if (section.id === 'community' && !site.communityEnabled) return null;
    return { ...section, items };
  }).filter(Boolean);
  const counts = {
    demos: cards.filter((c) => c.kind === 'demo').length,
    samples: cards.filter((c) => c.kind === 'sample').length,
    presets: cards.filter((c) => c.kind === 'preset').length,
    community: cards.filter((c) => c.kind === 'community').length,
    total: cards.length,
    opens: cards.reduce((sum, c) => sum + c.views, 0),
    visitors,
  };
  res.json({
    site,
    homepage,
    heroProject: homepage.hero?.heroProject ? (byId.get(homepage.hero.heroProject) || cards[0] || null) : (cards[0] || null),
    posts,
    pinnedPosts: posts.filter((p) => p.pinned),
    sections,
    cards,
    counts,
    categories: [...new Set(cards.map((c) => c.category).filter(Boolean))].sort(),
    ai: aiStatus(),
  });
});

app.get('/api/projects', (req, res) => {
  const kind = String(req.query.kind || 'all');
  const sort = String(req.query.sort || 'popular');
  const q = String(req.query.q || '').trim().slice(0, 80);
  const category = String(req.query.category || '').trim().slice(0, 60);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 48));
  const where = [`p.status = 'approved'`];
  const params = [];
  if (['demo', 'sample', 'preset', 'community'].includes(kind)) { where.push('p.kind = ?'); params.push(kind); }
  if (q) { where.push('(p.title LIKE ? OR p.description LIKE ? OR p.tags LIKE ?)'); params.push(`%${q}%`, `%${q}%`, `%${q}%`); }
  if (category) { where.push('p.category = ?'); params.push(category); }
  const order = sort === 'newest' ? 'p.published_at DESC, p.created_at DESC'
    : sort === 'likes' ? '(p.likes * 12 + p.views) DESC'
    : sort === 'featured' ? 'p.featured DESC, (p.views + p.likes * 10) DESC'
    : 'p.views DESC, p.likes DESC, p.published_at DESC';
  const rows = db.prepare(`${cardSelect} WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT ?`).all(...params, limit);
  res.json({ projects: rows.map(publicCard) });
});

app.get('/api/projects/:id', (req, res) => {
  const row = projectRow(req.params.id);
  if (!row || !visibleTo(row, req)) return res.status(404).json({ error: 'Project not found.' });
  res.json({ project: projectWithData(row, req) });
});

app.post('/api/projects/:id/view', (req, res) => {
  const row = projectRow(req.params.id);
  if (!row || row.status !== 'approved' || !visibleTo(row, req)) return res.status(404).json({ error: 'Project not found.' });
  const actor = actorOf(req);
  const twoHoursAgo = Date.now() - 2 * 60 * 60 * 1000;
  const recent = db.prepare('SELECT 1 FROM views WHERE project_id = ? AND actor = ? AND created_at > ?').get(row.id, actor, twoHoursAgo);
  if (!recent) {
    db.prepare('INSERT INTO views (project_id, actor, created_at) VALUES (?, ?, ?)').run(row.id, actor, Date.now());
    db.prepare('UPDATE projects SET views = views + 1 WHERE id = ?').run(row.id);
  }
  const fresh = db.prepare('SELECT views FROM projects WHERE id = ?').get(row.id);
  res.json({ views: fresh.views, counted: !recent });
});

app.post('/api/projects/:id/like', (req, res) => {
  const row = projectRow(req.params.id);
  if (!row || row.status !== 'approved' || !visibleTo(row, req)) return res.status(404).json({ error: 'Project not found.' });
  const actor = actorOf(req);
  const existing = db.prepare('SELECT 1 FROM project_likes WHERE project_id = ? AND actor = ?').get(row.id, actor);
  if (existing) {
    db.prepare('DELETE FROM project_likes WHERE project_id = ? AND actor = ?').run(row.id, actor);
    db.prepare('UPDATE projects SET likes = MAX(0, likes - 1) WHERE id = ?').run(row.id);
  } else {
    db.prepare('INSERT INTO project_likes (project_id, actor, created_at) VALUES (?, ?, ?)').run(row.id, actor, nowIso());
    db.prepare('UPDATE projects SET likes = likes + 1 WHERE id = ?').run(row.id);
  }
  const fresh = db.prepare('SELECT likes FROM projects WHERE id = ?').get(row.id);
  res.json({ likes: fresh.likes, liked: !existing });
});

// ---------------------------------------------------------------------------
// Comments, posts, profiles & messages (community layer)
// ---------------------------------------------------------------------------
function authorPublic(userRow) {
  if (!userRow) {
    return { id: null, username: 'rtbrt', displayName: 'RTBRT Studio', avatarUrl: null, rank: { level: 7, label: 'Admin · Developer', score: 0 } };
  }
  return {
    id: userRow.id,
    username: userRow.username,
    displayName: userRow.display_name || userRow.username,
    avatarUrl: userRow.avatar_url || null,
    rank: userRank(userRow),
  };
}

function postPublic(row, req) {
  const actor = req?.user ? `u:${req.user.id}` : `ip:${clientIp(req)}`;
  return {
    id: row.id,
    title: row.title || '',
    body: row.body,
    image: row.image || null,
    pinned: !!row.pinned,
    author: row.author_id ? authorPublic({
      id: row.author_id, username: row.author_username, display_name: row.author_display_name, avatar_url: row.author_avatar, is_admin: row.author_is_admin,
    }) : { id: null, username: 'rtbrt', displayName: row.author || 'RTBRT Studio', avatarUrl: null, rank: { level: 7, label: 'Admin · Developer', score: 0 } },
    likes: row.like_count ?? 0,
    liked: !!row.author_id && !!db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND actor = ?').get(row.id, actor),
    createdAt: row.created_at,
  };
}

const POST_SELECT = `SELECT p.*, u.username AS author_username, u.display_name AS author_display_name,
  u.avatar_url AS author_avatar, u.is_admin AS author_is_admin,
  (SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) AS like_count
  FROM posts p LEFT JOIN users u ON u.id = p.author_id`;

app.get('/api/projects/:id/comments', (req, res) => {
  const row = projectRow(req.params.id);
  if (!row || (row.status !== 'approved' && !visibleTo(row, req))) return res.status(404).json({ error: 'Project not found.' });
  const comments = db.prepare(`SELECT c.id, c.body, c.created_at, u.id AS user_id, u.username, u.display_name, u.avatar_url, u.is_admin
    FROM comments c JOIN users u ON u.id = c.user_id WHERE c.project_id = ? ORDER BY c.created_at ASC LIMIT 300`).all(row.id);
  res.json({
    comments: comments.map((c) => ({
      id: c.id, body: c.body, createdAt: c.created_at,
      author: authorPublic({ id: c.user_id, username: c.username, display_name: c.display_name, avatar_url: c.avatar_url, is_admin: c.is_admin }),
      mine: req.user && c.user_id === req.user.id,
    })),
  });
});

app.post('/api/projects/:id/comments', requireUser, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row || row.status !== 'approved') return res.status(404).json({ error: 'Project not found.' });
  if (!rateLimit(`comment:${actorOf(req)}`, 30, 60 * 60 * 1000)) return res.status(429).json({ error: 'You are commenting too fast. Try again later.' });
  const body = String(req.body?.body || '').trim().slice(0, 1000);
  if (body.length < 1) return res.status(400).json({ error: 'Write a comment first.' });
  const id = `c_${crypto.randomBytes(8).toString('hex')}`;
  db.prepare('INSERT INTO comments (id, project_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, row.id, req.user.id, body, nowIso());
  res.status(201).json({
    comment: {
      id, body, createdAt: nowIso(),
      author: authorPublic(req.userRow || db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)),
      mine: true,
    },
  });
});

app.delete('/api/projects/:id/comments/:cid', requireUser, (req, res) => {
  const comment = db.prepare('SELECT * FROM comments WHERE id = ? AND project_id = ?').get(req.params.cid, req.params.id);
  if (!comment) return res.status(404).json({ error: 'Comment not found.' });
  if (comment.user_id !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: 'You can only delete your own comments.' });
  db.prepare('DELETE FROM comments WHERE id = ?').run(comment.id);
  res.json({ ok: true });
});

app.get('/api/posts', (req, res) => {
  const limit = Math.min(80, Math.max(1, Number(req.query.limit) || 40));
  const rows = db.prepare(`${POST_SELECT} WHERE p.published = 1 ORDER BY RANDOM() LIMIT ?`).all(limit);
  res.json({ posts: rows.map((r) => postPublic(r, req)) });
});

app.post('/api/posts', requireUser, (req, res) => {
  if (!rateLimit(`post:${actorOf(req)}`, 10, 60 * 60 * 1000)) return res.status(429).json({ error: 'Post limit reached. Try again later.' });
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (body.length < 1) return res.status(400).json({ error: 'Write something first.' });
  const image = safeAvatarUrl(req.body?.image || '');
  if (req.body?.image && image === undefined) return res.status(400).json({ error: 'Post images must be uploaded to this site first.' });
  const id = `p_${crypto.randomBytes(8).toString('hex')}`;
  const stamp = nowIso();
  db.prepare('INSERT INTO posts (id, title, body, pinned, published, author, author_id, image, created_at, updated_at) VALUES (?, ?, ?, 0, 1, ?, ?, ?, ?, ?)')
    .run(id, '', body, req.user.display_name || req.user.username, req.user.id, image || null, stamp, stamp);
  const row = db.prepare(`${POST_SELECT} WHERE p.id = ?`).get(id);
  audit(req.user.username, 'post.create', { id });
  res.status(201).json({ post: postPublic(row, req) });
});

app.post('/api/posts/:id/like', requireUser, (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post || !post.published) return res.status(404).json({ error: 'Post not found.' });
  const actor = actorOf(req);
  const existing = db.prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND actor = ?').get(post.id, actor);
  if (existing) db.prepare('DELETE FROM post_likes WHERE post_id = ? AND actor = ?').run(post.id, actor);
  else db.prepare('INSERT INTO post_likes (post_id, actor, created_at) VALUES (?, ?, ?)').run(post.id, actor, nowIso());
  const likes = db.prepare('SELECT COUNT(*) n FROM post_likes WHERE post_id = ?').get(post.id).n;
  res.json({ likes, liked: !existing });
});

app.get('/api/users/:username', (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE username = ? COLLATE NOCASE').get(String(req.params.username).trim());
  if (!user) return res.status(404).json({ error: 'User not found.' });
  const projects = db.prepare(`${cardSelect} WHERE p.owner_id = ? AND p.status = 'approved' ORDER BY p.views DESC LIMIT 60`).all(user.id).map(publicCard);
  const posts = db.prepare(`${POST_SELECT} WHERE p.author_id = ? AND p.published = 1 ORDER BY p.created_at DESC LIMIT 20`).all(user.id).map((r) => postPublic(r, req));
  res.json({
    user: {
      id: user.id, username: user.username, displayName: user.display_name || user.username,
      avatarUrl: user.avatar_url || null, bio: user.bio || '', isAdmin: !!user.is_admin, createdAt: user.created_at,
      rank: userRank(user),
    },
    projects,
    posts,
    mine: req.user && req.user.id === user.id,
  });
});

app.get('/api/messages/unread', requireUser, (req, res) => {
  const unread = db.prepare('SELECT COUNT(*) n FROM messages WHERE receiver_id = ? AND read_at IS NULL').get(req.user.id).n;
  res.json({ unread });
});

app.get('/api/messages/conversations', requireUser, (req, res) => {
  const rows = db.prepare(`
    SELECT u.id, u.username, u.display_name, u.avatar_url, u.is_admin,
      (SELECT body FROM messages m WHERE (m.sender_id = u.id AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = u.id) ORDER BY m.created_at DESC LIMIT 1) AS last_body,
      (SELECT created_at FROM messages m WHERE (m.sender_id = u.id AND m.receiver_id = ?) OR (m.sender_id = ? AND m.receiver_id = u.id) ORDER BY m.created_at DESC LIMIT 1) AS last_at,
      (SELECT COUNT(*) FROM messages m WHERE m.sender_id = u.id AND m.receiver_id = ? AND m.read_at IS NULL) AS unread
    FROM users u
    WHERE u.id IN (SELECT sender_id FROM messages WHERE receiver_id = ? UNION SELECT receiver_id FROM messages WHERE sender_id = ?)
    ORDER BY last_at DESC LIMIT 60`).all(req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id, req.user.id);
  res.json({
    conversations: rows.map((r) => ({
      user: authorPublic(r),
      lastBody: r.last_body || '',
      lastAt: r.last_at,
      unread: r.unread || 0,
    })),
  });
});

app.get('/api/messages/:userId', requireUser, (req, res) => {
  const other = db.prepare('SELECT * FROM users WHERE id = ? OR username = ? COLLATE NOCASE').get(req.params.userId, req.params.userId);
  if (!other) return res.status(404).json({ error: 'User not found.' });
  db.prepare('UPDATE messages SET read_at = ? WHERE sender_id = ? AND receiver_id = ? AND read_at IS NULL')
    .run(nowIso(), other.id, req.user.id);
  const rows = db.prepare(`SELECT * FROM messages
    WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
    ORDER BY created_at ASC LIMIT 200`).all(req.user.id, other.id, other.id, req.user.id);
  res.json({
    user: authorPublic(other),
    messages: rows.map((m) => ({
      id: m.id, body: m.body, createdAt: m.created_at,
      fromMe: m.sender_id === req.user.id,
    })),
  });
});

app.post('/api/messages/:userId', requireUser, (req, res) => {
  const other = db.prepare('SELECT * FROM users WHERE id = ? OR username = ? COLLATE NOCASE').get(req.params.userId, req.params.userId);
  if (!other) return res.status(404).json({ error: 'User not found.' });
  if (other.id === req.user.id) return res.status(400).json({ error: 'You cannot message yourself.' });
  if (!rateLimit(`message:${actorOf(req)}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'Message limit reached. Try again later.' });
  const body = String(req.body?.body || '').trim().slice(0, 2000);
  if (body.length < 1) return res.status(400).json({ error: 'Write a message first.' });
  const id = `m_${crypto.randomBytes(8).toString('hex')}`;
  const stamp = nowIso();
  db.prepare('INSERT INTO messages (id, sender_id, receiver_id, body, created_at) VALUES (?, ?, ?, ?, ?)')
    .run(id, req.user.id, other.id, body, stamp);
  res.status(201).json({ message: { id, body, createdAt: stamp, fromMe: true } });
});

// ---------------------------------------------------------------------------
// User project persistence & publishing
// ---------------------------------------------------------------------------
function validateProjectPayload(body) {
  const title = String(body?.title || 'Untitled project').trim().slice(0, 80);
  const description = String(body?.description || '').trim().slice(0, 800);
  const category = String(body?.category || 'General').trim().slice(0, 60);
  const tags = String(Array.isArray(body?.tags) ? body.tags.join(',') : (body?.tags || '')).replace(/[^a-zA-Z0-9 ,_-]/g, '').slice(0, 160);
  const data = body?.data;
  if (!data || typeof data !== 'object' || !Array.isArray(data.objects)) {
    throw Object.assign(new Error('Project data is missing or invalid.'), { status: 400 });
  }
  if (JSON.stringify(data).length > 18 * 1024 * 1024) throw Object.assign(new Error('Project data exceeds 18 MB.'), { status: 413 });
  return { title, description, category, tags, data };
}

// Guest publishing: signed-out visitors can submit a project (with preview
// thumbnail and a display name) straight into the admin review queue.
app.post('/api/guest/publish', (req, res) => {
  if (!rateLimit(`guest-publish:${clientIp(req)}`, 5, 24 * 60 * 60 * 1000)) {
    return res.status(429).json({ error: 'Daily guest submission limit reached. Sign in to publish more.' });
  }
  const guestName = String(req.body?.guestName || '')
    .replace(/[^\w\- ]/g, '')
    .trim()
    .slice(0, 24);
  if (guestName.length < 2) return res.status(400).json({ error: 'Enter a display name for your submission (at least 2 characters).' });
  if (!req.body?.thumbnail) return res.status(400).json({ error: 'A preview thumbnail is required before publishing.' });
  let title; let description; let category; let tags; let data;
  try {
    ({ title, description, category, tags, data } = validateProjectPayload(req.body));
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  let thumbnail;
  try {
    thumbnail = saveDataUrl(req.body.thumbnail, 'thumb');
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  const id = `p_${crypto.randomBytes(8).toString('hex')}`;
  const stamp = nowIso();
  data.name = title;
  db.prepare(`INSERT INTO projects (id, owner_id, guest_name, title, description, category, tags, kind, status, data, thumbnail,
    views, likes, featured, sort_weight, source, created_at, updated_at, published_at, updated_by)
    VALUES (?, NULL, ?, ?, ?, ?, ?, 'community', 'pending', ?, ?, 0, 0, 0, 0, 'guest', ?, ?, NULL, ?)`)
    .run(id, guestName, title, description, category, tags, JSON.stringify(data), thumbnail, stamp, stamp, `guest:${guestName}`);
  audit(`guest:${guestName}`, 'project.guest-submit', { id, title });
  res.status(201).json({ ok: true, review: true, project: publicCard(projectRow(id)) });
});

app.post('/api/projects', requireUser, async (req, res) => {
  if (!rateLimit(`publish:${actorOf(req)}`, 25, 24 * 60 * 60 * 1000)) return res.status(429).json({ error: 'Daily publication limit reached.' });
  const { title, description, category, tags, data } = validateProjectPayload(req.body);
  const publish = Boolean(req.body?.publish);
  const id = `p_${crypto.randomBytes(8).toString('hex')}`;
  let thumbnail = null;
  if (req.body?.thumbnail) thumbnail = saveDataUrl(req.body.thumbnail, 'thumb');
  const status = publish ? (req.user.isAdmin ? 'approved' : 'pending') : 'draft';
  const stamp = nowIso();
  data.name = title;
  db.prepare(`INSERT INTO projects (id, owner_id, title, description, category, tags, kind, status, data, thumbnail,
    views, likes, featured, sort_weight, source, created_at, updated_at, published_at, updated_by)
    VALUES (?, ?, ?, ?, ?, ?, 'community', ?, ?, ?, 0, 0, 0, 0, 'user', ?, ?, ?, ?)`)
    .run(id, req.user.id, title, description, category, tags, status, JSON.stringify(data), thumbnail, stamp, stamp, publish ? stamp : null, req.user.username);
  audit(req.user.username, publish ? 'project.submit' : 'project.create', { id, title });
  res.status(201).json({ project: projectWithData(projectRow(id), req) });
});

app.put('/api/projects/:id', requireUser, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  if (row.owner_id !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: 'You do not own this project.' });
  if (row.kind !== 'community') return res.status(403).json({ error: 'Official projects cannot be overwritten. Use Save As to fork them.' });
  const { title, description, category, tags, data } = validateProjectPayload(req.body);
  let thumbnail = row.thumbnail;
  if (req.body?.thumbnail) thumbnail = saveDataUrl(req.body.thumbnail, 'thumb');
  const publish = Boolean(req.body?.publish);
  let status = row.status;
  if (publish) status = req.user.isAdmin ? 'approved' : 'pending';
  if (req.body?.status === 'draft' && (row.status === 'draft' || row.status === 'rejected' || row.status === 'pending')) status = 'draft';
  data.name = title;
  db.prepare(`UPDATE projects SET title = ?, description = ?, category = ?, tags = ?, data = ?, thumbnail = ?, status = ?,
    published_at = CASE WHEN ? = 'approved' THEN COALESCE(published_at, ?) ELSE published_at END, updated_at = ?, updated_by = ? WHERE id = ?`)
    .run(title, description, category, tags, JSON.stringify(data), thumbnail, status, status, nowIso(), nowIso(), req.user.username, row.id);
  audit(req.user.username, publish ? 'project.submit' : 'project.update', { id: row.id });
  res.json({ project: projectWithData(projectRow(row.id), req) });
});

app.post('/api/projects/:id/publish', requireUser, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  if (row.owner_id !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: 'You do not own this project.' });
  if (row.kind !== 'community') return res.status(403).json({ error: 'Official projects cannot be published. Use Save As first.' });
  let thumbnail = row.thumbnail;
  try {
    if (req.body?.thumbnail) thumbnail = saveDataUrl(req.body.thumbnail, 'thumb');
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  if (!thumbnail) return res.status(400).json({ error: 'A preview thumbnail is required before publishing.' });
  const status = req.user.isAdmin ? 'approved' : 'pending';
  const title = String(req.body?.title || row.title).trim().slice(0, 80);
  const description = String(req.body?.description || row.description || '').trim().slice(0, 800);
  const category = String(req.body?.category || row.category || 'General').trim().slice(0, 60);
  const stamp = nowIso();
  let data = row.data;
  if (req.body?.data && typeof req.body.data === 'object') {
    data = JSON.stringify(req.body.data);
  }
  db.prepare(`UPDATE projects SET title = ?, description = ?, category = ?, thumbnail = ?, status = ?, data = ?,
    published_at = CASE WHEN ? = 'approved' THEN ? ELSE published_at END, updated_at = ?, updated_by = ? WHERE id = ?`)
    .run(title, description, category, thumbnail, status, data, status, stamp, stamp, req.user.username, row.id);
  audit(req.user.username, 'project.submit', { id: row.id, status });
  res.json({ project: projectWithData(projectRow(row.id), req), review: status === 'pending' });
});

app.get('/api/my/projects', requireUser, (req, res) => {
  const rows = db.prepare(`${cardSelect} WHERE p.owner_id = ? ORDER BY p.updated_at DESC LIMIT 100`).all(req.user.id);
  res.json({ projects: rows.map((r) => {
    const card = publicCard(r);
    return { ...card, rejectReason: r.reject_reason };
  }) });
});

app.delete('/api/projects/:id', requireUser, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  if (row.owner_id !== req.user.id && !req.user.isAdmin) return res.status(403).json({ error: 'You cannot delete this project.' });
  if (row.kind !== 'community' && !req.user.isAdmin) return res.status(403).json({ error: 'Official projects are protected.' });
  db.prepare('DELETE FROM projects WHERE id = ?').run(row.id);
  audit(req.user.username, 'project.delete', { id: row.id, title: row.title });
  res.json({ ok: true });
});

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------
app.post('/api/media', express.raw({ type: () => true, limit: '65mb' }), (req, res) => {
  if (!rateLimit(`media:${clientIp(req)}`, 240, 60 * 60 * 1000)) return res.status(429).json({ error: 'Upload limit reached, try later.' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty upload.' });
  const name = decodeURIComponent(req.headers['x-file-name'] || 'asset');
  try {
    const saved = mediaSave(req.body, name, req.headers['content-type']);
    if (req.user) {
      db.prepare('UPDATE media SET owner_id = ? WHERE url = ?').run(req.user.id, saved.url);
    }
    res.status(201).json(saved);
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message });
  }
});

app.get('/api/media/library', requireUser, (req, res) => {
  const rows = req.user.isAdmin
    ? db.prepare('SELECT * FROM media ORDER BY created_at DESC LIMIT 300').all()
    : db.prepare('SELECT * FROM media WHERE owner_id = ? ORDER BY created_at DESC LIMIT 300').all(req.user.id);
  res.json({ media: rows });
});

// ---------------------------------------------------------------------------
// Export pipeline
// ---------------------------------------------------------------------------
app.post('/api/export/init', (req, res) => {
  if (!rateLimit(`export:${clientIp(req)}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'Export limit reached, try later.' });
  try {
    const job = createJob({ ...(req.body || {}), ip: clientIp(req) });
    res.status(201).json({ job: { id: job.id, totalFrames: job.totalFrames, format: job.format } });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message });
  }
});

app.post('/api/export/:id/frame', express.raw({ type: () => true, limit: '80mb' }), async (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Export job not found.' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty frame.' });
  try {
    const snapshot = await writeFrame(job, req.body, req.headers['x-frame-type'] || 'jpg', Number(req.headers['x-frame-index']));
    res.json({ job: snapshot });
  } catch (error) {
    job.state = 'error';
    job.error = error.message;
    res.status(error.status || 500).json({ error: error.message });
  }
});

// Fast path: a ZIP batch of frames (frame_000001.jpg ...) in one upload.
app.post('/api/export/:id/frames', express.raw({ type: () => true, limit: '250mb' }), async (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Export job not found.' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty frames upload.' });
  try {
    const snapshot = await writeFramesZip(job, req.body);
    res.json({ job: snapshot });
  } catch (error) {
    job.state = 'error';
    job.error = error.message;
    res.status(error.status || 500).json({ error: error.message });
  }
});

app.post('/api/export/:id/audio', express.raw({ type: () => true, limit: '200mb' }), async (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Export job not found.' });
  if (!Buffer.isBuffer(req.body) || !req.body.length) return res.status(400).json({ error: 'Empty audio.' });
  try {
    const result = await writeAudio(job, req.body, req.headers['content-type']);
    res.json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.post('/api/export/:id/finish', async (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Export job not found.' });
  try {
    const snapshot = await finishJob(job);
    res.json({ job: snapshot });
  } catch (error) {
    res.status(500).json({ error: error.message, job: job ? { state: job.state, error: job.error } : null });
  }
});

app.get('/api/export/:id/status', (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Export job not found.' });
  res.json({
    id: job.id, state: job.state, message: job.message, framesReceived: job.framesReceived,
    totalFrames: job.totalFrames, error: job.error, format: job.format,
    downloadUrl: job.state === 'done' ? `/api/export/${job.id}/download` : null,
  });
});

app.post('/api/export/:id/cancel', async (req, res) => {
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ error: 'Export job not found.' });
  res.json(await cancelJob(job));
});

app.get('/api/export/:id/download', (req, res) => {
  const job = getJob(req.params.id);
  const file = downloadPath(job);
  if (!file) return res.status(404).json({ error: 'Export is not ready.' });
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName(job)}"`);
  res.sendFile(file);
});

// ---------------------------------------------------------------------------
// AI
// ---------------------------------------------------------------------------
app.post('/api/ai/scene', async (req, res) => {
  if (!rateLimit(`ai:${clientIp(req)}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'AI rate limit reached.' });
  const prompt = String(req.body?.prompt || '').trim();
  if (prompt.length < 4) return res.status(400).json({ error: 'Describe the scene you want to build (at least 4 characters).' });
  const result = await generateScene(prompt.slice(0, 1500));
  res.json({ result });
});

app.post('/api/ai/element', async (req, res) => {
  if (!rateLimit(`ai-element:${clientIp(req)}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'AI rate limit reached.' });
  const prompt = String(req.body?.prompt || '').trim();
  if (prompt.length < 3) return res.status(400).json({ error: 'Describe the element you want (at least 3 characters).' });
  const result = await generateElement(prompt.slice(0, 800));
  res.json({ result });
});

app.post('/api/ai/command', async (req, res) => {
  if (!rateLimit(`ai:${clientIp(req)}`, 60, 60 * 60 * 1000)) return res.status(429).json({ error: 'AI rate limit reached.' });
  const command = String(req.body?.command || '').trim();
  if (command.length < 3) return res.status(400).json({ error: 'Enter an editing command.' });
  const result = await runCommand(command.slice(0, 800), req.body?.context || {});
  res.json({ result });
});

// ---------------------------------------------------------------------------
// Admin
// ---------------------------------------------------------------------------
app.get('/api/admin/stats', requireAdmin, (_req, res) => {
  const count = (sql, ...args) => db.prepare(sql).get(...args)?.n || 0;
  const stats = {
    users: count('SELECT COUNT(*) n FROM users'),
    admins: count('SELECT COUNT(*) n FROM users WHERE is_admin = 1'),
    projects: count('SELECT COUNT(*) n FROM projects'),
    pending: count("SELECT COUNT(*) n FROM projects WHERE status = 'pending'"),
    approved: count("SELECT COUNT(*) n FROM projects WHERE status = 'approved'"),
    rejected: count("SELECT COUNT(*) n FROM projects WHERE status = 'rejected'"),
    drafts: count("SELECT COUNT(*) n FROM projects WHERE status = 'draft'"),
    community: count("SELECT COUNT(*) n FROM projects WHERE kind = 'community'"),
    posts: count('SELECT COUNT(*) n FROM posts'),
    views: count('SELECT COALESCE(SUM(views),0) n FROM projects'),
    siteVisits: Number(getSetting('site.visitors', 0)) || 0,
    likes: count('SELECT COALESCE(SUM(likes),0) n FROM projects'),
    media: count('SELECT COUNT(*) n FROM media'),
    exportsActive: listJobs().filter((j) => ['rendering', 'encoding', 'preparing'].includes(j.state)).length,
  };
  const recentAudit = db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 20').all();
  const topProjects = db.prepare(`${cardSelect} ORDER BY (p.views + p.likes * 10) DESC LIMIT 6`).all().map(publicCard);
  const pendingProjects = db.prepare(`${cardSelect} WHERE p.status = 'pending' ORDER BY p.updated_at DESC LIMIT 12`).all().map(publicCard);
  const recentUsers = db.prepare('SELECT id, username, display_name, is_admin, created_at FROM users ORDER BY created_at DESC LIMIT 8').all();
  res.json({ stats, recentAudit, topProjects, pendingProjects, recentUsers, ai: aiStatus(), ffmpeg: ffmpegInfo(), adminFile: adminFileInfo() });
});

app.get('/api/admin/projects', requireAdmin, (req, res) => {
  const status = String(req.query.status || 'all');
  const kind = String(req.query.kind || 'all');
  const q = String(req.query.q || '').trim().slice(0, 80);
  const where = ['1=1'];
  const params = [];
  if (status !== 'all') { where.push('p.status = ?'); params.push(status); }
  if (kind !== 'all') { where.push('p.kind = ?'); params.push(kind); }
  if (q) { where.push('(p.title LIKE ? OR p.description LIKE ?)'); params.push(`%${q}%`, `%${q}%`); }
  const rows = db.prepare(`${cardSelect} WHERE ${where.join(' AND ')} ORDER BY p.updated_at DESC LIMIT 300`).all(...params);
  res.json({ projects: rows.map((r) => ({ ...publicCard(r), rejectReason: r.reject_reason, ownerId: r.owner_id, dataBytes: r.data.length })) });
});

app.post('/api/admin/projects/:id/approve', requireAdmin, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  if (!row.thumbnail) return res.status(400).json({ error: 'Project has no thumbnail. Ask the author to publish from the studio.' });
  db.prepare("UPDATE projects SET status = 'approved', reject_reason = NULL, published_at = COALESCE(published_at, ?), updated_at = ? WHERE id = ?")
    .run(nowIso(), nowIso(), row.id);
  audit(req.user.username, 'admin.project.approve', { id: row.id, title: row.title });
  res.json({ ok: true, project: publicCard(projectRow(row.id)) });
});

app.post('/api/admin/projects/:id/reject', requireAdmin, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  const reason = String(req.body?.reason || 'Does not meet publishing guidelines.').slice(0, 500);
  db.prepare("UPDATE projects SET status = 'rejected', reject_reason = ?, updated_at = ? WHERE id = ?").run(reason, nowIso(), row.id);
  audit(req.user.username, 'admin.project.reject', { id: row.id, title: row.title, reason });
  res.json({ ok: true });
});

app.patch('/api/admin/projects/:id', requireAdmin, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  const updates = [];
  const params = [];
  if (typeof req.body?.featured === 'boolean') { updates.push('featured = ?'); params.push(req.body.featured ? 1 : 0); }
  if (['demo', 'sample', 'preset', 'community'].includes(req.body?.kind)) { updates.push('kind = ?'); params.push(req.body.kind); }
  if (['draft', 'pending', 'approved', 'rejected'].includes(req.body?.status)) { updates.push('status = ?'); params.push(req.body.status); }
  if (Number.isFinite(Number(req.body?.sortWeight))) { updates.push('sort_weight = ?'); params.push(Number(req.body.sortWeight)); }
  if (typeof req.body?.title === 'string' && req.body.title.trim()) { updates.push('title = ?'); params.push(req.body.title.trim().slice(0, 80)); }
  if (!updates.length) return res.status(400).json({ error: 'No valid changes provided.' });
  updates.push('updated_at = ?'); params.push(nowIso(), row.id);
  db.prepare(`UPDATE projects SET ${updates.join(', ')} WHERE id = ?`).run(...params);
  audit(req.user.username, 'admin.project.update', { id: row.id, changes: req.body });
  res.json({ ok: true, project: publicCard(projectRow(row.id)) });
});

app.delete('/api/admin/projects/:id', requireAdmin, (req, res) => {
  const row = projectRow(req.params.id);
  if (!row) return res.status(404).json({ error: 'Project not found.' });
  db.prepare('DELETE FROM projects WHERE id = ?').run(row.id);
  audit(req.user.username, 'admin.project.delete', { id: row.id, title: row.title });
  res.json({ ok: true });
});

app.get('/api/admin/homepage', requireAdmin, (_req, res) => {
  res.json({
    homepage: getSetting('homepage', {}),
    site: getSetting('site', {}),
    featured: db.prepare(`${cardSelect} WHERE p.status = 'approved' ORDER BY p.featured DESC, p.views DESC LIMIT 60`).all().map(publicCard),
  });
});

app.put('/api/admin/homepage', requireAdmin, (req, res) => {
  const current = getSetting('homepage', {});
  const next = req.body?.homepage;
  if (!next || typeof next !== 'object' || !Array.isArray(next.sections)) return res.status(400).json({ error: 'Invalid homepage layout.' });
  const allowed = new Set(['featured', 'trending', 'demos', 'samples', 'presets', 'community', 'pinned']);
  const sections = next.sections.filter((s) => allowed.has(s.id)).slice(0, 10).map((s) => ({
    id: s.id,
    title: String(s.title || s.id).slice(0, 60),
    subtitle: String(s.subtitle || '').slice(0, 140),
    enabled: s.enabled !== false,
    layout: ['rail', 'grid'].includes(s.layout) ? s.layout : 'grid',
    limit: Math.min(24, Math.max(1, Number(s.limit) || 8)),
  }));
  const hero = {
    eyebrow: String(next.hero?.eyebrow || '').slice(0, 80),
    title: String(next.hero?.title || '').slice(0, 80),
    subtitle: String(next.hero?.subtitle || '').slice(0, 260),
    ctaPrimary: String(next.hero?.ctaPrimary || 'Open Studio').slice(0, 30),
    ctaSecondary: String(next.hero?.ctaSecondary || 'Browse demos').slice(0, 30),
    heroProject: String(next.hero?.heroProject || '').slice(0, 80),
  };
  const value = {
    ...current, hero, sections,
    pinnedPosts: Boolean(next.pinnedPosts),
    showStats: Boolean(next.showStats),
    announcement: String(next.announcement ?? current.announcement ?? '').slice(0, 200),
    updatedAt: nowIso(),
  };
  setSetting('homepage', value);
  if (req.body?.site && typeof req.body.site === 'object') {
    const site = getSetting('site', {});
    setSetting('site', {
      ...site,
      name: String(req.body.site.name || site.name || 'VIDNIMATOR').slice(0, 40),
      tagline: String(req.body.site.tagline || site.tagline || '').slice(0, 200),
      contact: String(req.body.site.contact || '').slice(0, 200),
      communityEnabled: req.body.site.communityEnabled !== false,
    });
  }
  audit(req.user.username, 'admin.homepage.update', { sections: sections.length });
  res.json({ ok: true, homepage: value });
});

// Featured ordering: admins manually arrange which featured projects lead
// the start page / PROJECTS featured rail.
app.get('/api/admin/featured', requireAdmin, (_req, res) => {
  const homepage = getSetting('homepage', {});
  const order = Array.isArray(homepage.featuredOrder) ? homepage.featuredOrder : [];
  const rows = db.prepare(`${cardSelect} WHERE p.featured = 1 ORDER BY p.views DESC LIMIT 100`).all().map(publicCard);
  const rank = (id) => { const i = order.indexOf(id); return i === -1 ? 9999 : i; };
  rows.sort((a, b) => rank(a.id) - rank(b.id) || b.views - a.views);
  res.json({ projects: rows, order });
});

app.post('/api/admin/featured-order', requireAdmin, (req, res) => {
  const order = Array.isArray(req.body?.order) ? req.body.order.map((id) => String(id).slice(0, 80)).filter(Boolean).slice(0, 100) : null;
  if (!order) return res.status(400).json({ error: 'order must be an array of project ids.' });
  const homepage = getSetting('homepage', {});
  const value = { ...homepage, featuredOrder: order, updatedAt: nowIso() };
  setSetting('homepage', value);
  audit(req.user.username, 'admin.featured.reorder', { count: order.length });
  res.json({ ok: true, order });
});

app.get('/api/admin/posts', requireAdmin, (_req, res) => {
  res.json({ posts: db.prepare('SELECT * FROM posts ORDER BY pinned DESC, created_at DESC').all() });
});

app.post('/api/admin/posts', requireAdmin, (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 120);
  const body = String(req.body?.body || '').trim().slice(0, 6000);
  if (!title || !body) return res.status(400).json({ error: 'Title and body are required.' });
  const id = `post_${crypto.randomBytes(6).toString('hex')}`;
  const stamp = nowIso();
  db.prepare('INSERT INTO posts (id, title, body, pinned, published, author, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(id, title, body, req.body?.pinned ? 1 : 0, req.body?.published === false ? 0 : 1, req.user.username, stamp, stamp);
  audit(req.user.username, 'admin.post.create', { id, title });
  res.status(201).json({ post: db.prepare('SELECT * FROM posts WHERE id = ?').get(id) });
});

app.put('/api/admin/posts/:id', requireAdmin, (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  const title = req.body?.title !== undefined ? String(req.body.title).trim().slice(0, 120) : post.title;
  const body = req.body?.body !== undefined ? String(req.body.body).trim().slice(0, 6000) : post.body;
  if (!title || !body) return res.status(400).json({ error: 'Title and body are required.' });
  db.prepare('UPDATE posts SET title = ?, body = ?, pinned = ?, published = ?, updated_at = ? WHERE id = ?')
    .run(title, body, req.body?.pinned !== undefined ? (req.body.pinned ? 1 : 0) : post.pinned,
      req.body?.published !== undefined ? (req.body.published ? 1 : 0) : post.published, nowIso(), post.id);
  audit(req.user.username, 'admin.post.update', { id: post.id });
  res.json({ post: db.prepare('SELECT * FROM posts WHERE id = ?').get(post.id) });
});

app.delete('/api/admin/posts/:id', requireAdmin, (req, res) => {
  const post = db.prepare('SELECT * FROM posts WHERE id = ?').get(req.params.id);
  if (!post) return res.status(404).json({ error: 'Post not found.' });
  db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
  audit(req.user.username, 'admin.post.delete', { id: post.id, title: post.title });
  res.json({ ok: true });
});

app.get('/api/admin/users', requireAdmin, (_req, res) => {
  const users = db.prepare(`SELECT u.id, u.username, u.display_name, u.is_admin, u.must_change_password, u.created_at,
    (SELECT COUNT(*) FROM projects p WHERE p.owner_id = u.id) AS project_count FROM users u ORDER BY u.created_at DESC`).all();
  res.json({ users });
});

app.post('/api/admin/users', requireAdmin, (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '');
  const displayName = String(req.body?.displayName || '').trim().slice(0, 48);
  const uErr = validateUsername(username);
  if (uErr) return res.status(400).json({ error: uErr });
  const pErr = validatePassword(password);
  if (pErr) return res.status(400).json({ error: pErr });
  const user = registerUser({ username, password, displayName: displayName || username, isAdmin: Boolean(req.body?.isAdmin), mustChange: Boolean(req.body?.mustChange) });
  if (!user) return res.status(409).json({ error: 'That username is already taken.' });
  audit(req.user.username, 'admin.user.create', { user: username, admin: Boolean(req.body?.isAdmin) });
  res.status(201).json({ ok: true, user });
});

app.patch('/api/admin/users/:id', requireAdmin, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (req.body?.displayName !== undefined) {
    const displayName = String(req.body.displayName || '').trim().slice(0, 48);
    if (!displayName) return res.status(400).json({ error: 'Display name is required.' });
    db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, user.id);
    audit(req.user.username, 'admin.user.rename', { user: user.username, displayName });
  }
  if (typeof req.body?.isAdmin === 'boolean') {
    if (user.id === req.user.id && !req.body.isAdmin) return res.status(400).json({ error: 'You cannot remove your own admin role.' });
    db.prepare('UPDATE users SET is_admin = ? WHERE id = ?').run(req.body.isAdmin ? 1 : 0, user.id);
    audit(req.user.username, 'admin.user.role', { user: user.username, admin: req.body.isAdmin });
  }
  if (req.body?.resetPassword) {
    const temp = `vt-${crypto.randomBytes(5).toString('hex')}`;
    db.prepare('UPDATE users SET password_hash = ?, must_change_password = 1 WHERE id = ?').run(hashPassword(temp), user.id);
    if (isAdminUsername(user.username)) setAdminPassword(temp, { mustChange: true });
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);
    audit(req.user.username, 'admin.user.reset', { user: user.username });
    return res.json({ ok: true, temporaryPassword: temp });
  }
  res.json({ ok: true });
});

app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.params.id);
  if (!user) return res.status(404).json({ error: 'User not found.' });
  if (user.id === req.user.id) return res.status(400).json({ error: 'You cannot delete your own account.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  audit(req.user.username, 'admin.user.delete', { user: user.username });
  res.json({ ok: true });
});

app.get('/api/admin/audit', requireAdmin, (_req, res) => {
  res.json({ audit: db.prepare('SELECT * FROM audit ORDER BY id DESC LIMIT 200').all() });
});

app.get('/api/admin/exports', requireAdmin, (_req, res) => {
  res.json({ jobs: listJobs(), ffmpeg: ffmpegInfo() });
});

// ---------------------------------------------------------------------------
// Static media & SPA
// ---------------------------------------------------------------------------
const staticOpts = {
  maxAge: isProd ? '7d' : 0,
  setHeaders(res, filePath) {
    const ext = path.extname(filePath).slice(1).toLowerCase();
    res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (ext === 'svg') res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; img-src data:; sandbox");
    if (['ttf', 'otf', 'woff', 'woff2'].includes(ext)) res.setHeader('Access-Control-Allow-Origin', '*');
  },
};
app.use('/media', express.static(MEDIA_DIR, staticOpts));
app.use('/media', express.static(path.join(CLIENT_PUBLIC, 'media'), staticOpts));
app.use('/audio', express.static(path.join(CLIENT_PUBLIC, 'audio'), staticOpts));
app.use('/thumbs', express.static(path.join(CLIENT_PUBLIC, 'thumbs'), staticOpts));
app.use('/fonts', express.static(path.join(CLIENT_PUBLIC, 'fonts'), staticOpts));
app.use('/models', express.static(path.join(CLIENT_PUBLIC, 'models'), staticOpts));

if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR, {
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    },
  }));
}

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));

app.get('*', (req, res) => {
  const indexFile = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexFile)) return res.sendFile(indexFile);
  res.status(200).type('html').send(`<!doctype html><html><body style="background:#05070b;color:#9fb3c8;font-family:segoe ui;padding:40px">
    <h1 style="color:#22d3ee">VIDNIMATOR API is running</h1>
    <p>The client bundle has not been built yet.</p>
    <p>Development: run <code style="color:#f5a524">npm run dev</code> and open the Vite URL.</p>
    <p>Production: run <code style="color:#f5a524">npm run build</code> then <code style="color:#f5a524">npm start</code>.</p>
  </body></html>`);
});

app.use((err, _req, res, _next) => {
  console.error('[server]', err);
  if (res.headersSent) return;
  res.status(err.status || 500).json({ error: isProd ? 'Internal server error' : err.message });
});

const server = app.listen(PORT, HOST, () => {
  const ai = aiStatus();
  console.log('');
  console.log('  VIDNIMATOR  /  developed by RTBRT');
  console.log(`  API + studio  http://localhost:${PORT}`);
  console.log(`  AI provider   ${ai.configured ? `${ai.provider} · ${ai.model}` : 'local planner (no credentials configured)'}`);
  console.log(`  FFmpeg        ${ffmpegInfo().available ? 'ready' : 'MISSING'}`);
  console.log('');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}

export { app };
