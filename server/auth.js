import crypto from 'node:crypto';
import { db, nowIso, audit, rowUser } from './db.js';

const SCRYPT_N = 16384;
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const COOKIE = 'vidnimator_session';

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, { N: SCRYPT_N, r: 8, p: 1 });
  return `scrypt$${SCRYPT_N}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export function verifyPassword(password, stored) {
  try {
    const [scheme, n, salt, hash] = String(stored).split('$');
    if (scheme !== 'scrypt') return false;
    const expected = Buffer.from(hash, 'base64url');
    const actual = crypto.scryptSync(String(password), Buffer.from(salt, 'base64url'), expected.length, {
      N: Number(n), r: 8, p: 1,
    });
    return crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

export function parseCookies(req) {
  const header = req.headers.cookie || '';
  const out = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    out[part.slice(0, idx).trim()] = decodeURIComponent(part.slice(idx + 1).trim());
  }
  return out;
}

export function setSessionCookie(res, token) {
  const secure = process.env.COOKIE_SECURE === 'true';
  const parts = [
    `${COOKIE}=${encodeURIComponent(token)}`,
    'HttpOnly',
    'Path=/',
    'SameSite=Lax',
    `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
  ];
  if (secure) parts.push('Secure');
  res.setHeader('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`);
}

function tokenHash(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createSession(userId, ip) {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at, ip) VALUES (?, ?, ?, ?, ?)')
    .run(tokenHash(token), userId, now, now + SESSION_TTL_MS, ip || '');
  return token;
}

export function destroySession(req, res) {
  const token = parseCookies(req)[COOKIE];
  if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
  clearSessionCookie(res);
}

export function sessionUser(req) {
  const token = parseCookies(req)[COOKIE];
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id
    WHERE s.token_hash = ?
  `).get(tokenHash(token));
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
    return null;
  }
  // Sliding expiry, refreshed at most once per hour.
  if (row.expires_at - Date.now() < SESSION_TTL_MS - 1000 * 60 * 60) {
    db.prepare('UPDATE sessions SET expires_at = ? WHERE token_hash = ?')
      .run(Date.now() + SESSION_TTL_MS, tokenHash(token));
  }
  return rowUser(row);
}

export function attachUser(req, _res, next) {
  req.user = sessionUser(req);
  next();
}

export function requireUser(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  next();
}

export function requireAdmin(req, res, next) {
  if (!req.user) return res.status(401).json({ error: 'Authentication required' });
  if (!req.user.isAdmin) return res.status(403).json({ error: 'Administrator access required' });
  next();
}

// Simple in-memory sliding window limiter. Enough for a single-node deployment.
const buckets = new Map();
export function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const entry = buckets.get(key) || [];
  const fresh = entry.filter((t) => now - t < windowMs);
  if (fresh.length >= max) {
    buckets.set(key, fresh);
    return false;
  }
  fresh.push(now);
  buckets.set(key, fresh);
  return true;
}
setInterval(() => {
  const now = Date.now();
  for (const [key, hits] of buckets) {
    const fresh = hits.filter((t) => now - t < 1000 * 60 * 60);
    if (!fresh.length) buckets.delete(key); else buckets.set(key, fresh);
  }
}, 1000 * 60 * 5).unref();

export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export function sameOrigin(req) {
  if (process.env.SKIP_ORIGIN_CHECK === 'true') return true;
  const origin = req.headers.origin;
  if (!origin) return true; // same-origin form posts / curl
  try {
    const url = new URL(origin);
    const host = req.headers.host || '';
    return url.host === host;
  } catch {
    return false;
  }
}

export function validatePassword(password) {
  if (typeof password !== 'string' || password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 200) return 'Password is too long.';
  return null;
}

export function validateUsername(username) {
  if (typeof username !== 'string') return 'Username is required.';
  if (!/^[a-zA-Z0-9_.-]{3,24}$/.test(username)) {
    return 'Username must be 3-24 characters: letters, numbers, dot, dash or underscore.';
  }
  return null;
}

export function registerUser({ username, password, displayName, isAdmin = false, mustChange = false }) {
  const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
  if (exists) return null;
  const id = `u_${crypto.randomBytes(8).toString('hex')}`;
  db.prepare(`INSERT INTO users (id, username, display_name, password_hash, is_admin, must_change_password, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .run(id, username, displayName || username, hashPassword(password), isAdmin ? 1 : 0, mustChange ? 1 : 0, nowIso());
  audit(username, isAdmin ? 'admin.seed' : 'user.register', { id });
  return rowUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}
