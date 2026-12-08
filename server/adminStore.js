// Administrator credentials live in a standalone JSON file so they can be
// audited, backed up and rotated without touching the project database.
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, db, nowIso } from './db.js';
import { hashPassword, verifyPassword } from './auth.js';

export const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');

function normaliseUsername(value) {
  return String(value || '').trim();
}

export function readAdminFile() {
  try {
    const raw = fs.readFileSync(ADMIN_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || !parsed.username || !parsed.passwordHash) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function writeAdminFile(data) {
  const value = {
    username: normaliseUsername(data.username || 'admin'),
    passwordHash: data.passwordHash,
    mustChangePassword: data.mustChangePassword !== false,
    updatedAt: nowIso(),
    note: data.note || 'Vidnimator administrator credentials. Keep this file private and out of public web roots.',
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmp = `${ADMIN_FILE}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  fs.renameSync(tmp, ADMIN_FILE);
  return value;
}

export function ensureAdminFile(username = 'admin', password = 'admin2001') {
  const existing = readAdminFile();
  if (existing) return existing;
  return writeAdminFile({
    username,
    passwordHash: hashPassword(password),
    mustChangePassword: true,
  });
}

// Keeps the SQLite user row in step with the JSON credential file. The JSON
// file is the source of truth for the administrator password.
export function syncAdminUser() {
  const file = readAdminFile();
  if (!file) return null;
  const existing = db.prepare('SELECT * FROM users WHERE username = ?').get(file.username);
  if (!existing) {
    const id = `u_${Date.now().toString(36)}${Math.random().toString(16).slice(2, 8)}`;
    db.prepare(`INSERT INTO users (id, username, display_name, password_hash, is_admin, must_change_password, created_at)
      VALUES (?, ?, ?, ?, 1, ?, ?)`)
      .run(id, file.username, 'RTBRT Administrator', file.passwordHash, file.mustChangePassword ? 1 : 0, nowIso());
  } else {
    db.prepare('UPDATE users SET password_hash = ?, is_admin = 1, must_change_password = ? WHERE id = ?')
      .run(file.passwordHash, file.mustChangePassword ? 1 : 0, existing.id);
  }
  return db.prepare('SELECT * FROM users WHERE username = ?').get(file.username);
}

export function isAdminUsername(username) {
  const file = readAdminFile();
  return Boolean(file && normaliseUsername(username) === file.username);
}

// Returns { ok, file } and also returns ok when no JSON file exists so the
// normal database authentication can continue.
export function verifyAdminCredential(username, password) {
  const file = readAdminFile();
  if (!file) return { handled: false, ok: false };
  if (normaliseUsername(username) !== file.username) return { handled: false, ok: false };
  return { handled: true, ok: verifyPassword(password, file.passwordHash), file };
}

export function setAdminPassword(password, { mustChange = false } = {}) {
  const file = readAdminFile() || ensureAdminFile();
  const next = writeAdminFile({ ...file, passwordHash: hashPassword(password), mustChangePassword: mustChange });
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = ?, is_admin = 1 WHERE username = ?')
    .run(next.passwordHash, next.mustChangePassword ? 1 : 0, next.username);
  return next;
}

export function adminFileInfo() {
  const file = readAdminFile();
  if (!file) return { exists: false };
  return {
    exists: true,
    username: file.username,
    mustChangePassword: Boolean(file.mustChangePassword),
    updatedAt: file.updatedAt,
  };
}
