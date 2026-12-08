const PROJECTS_KEY = 'vidnimator.projects.v1';
const AUTOSAVE_KEY = 'vidnimator.autosave.v1';
const RECENT_KEY = 'vidnimator.recent.v1';
const ASSETS_KEY = 'vidnimator.assets.v1';
const TEMPLATES_KEY = 'vidnimator.templates.v1';

function read(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (error) {
    console.warn('[storage]', error);
    return false;
  }
}

export function listLocalProjects() {
  return read(PROJECTS_KEY, []).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export function saveLocalProject(project, meta = {}) {
  const projects = read(PROJECTS_KEY, []);
  const id = meta.id || `local_${Date.now().toString(36)}`;
  const entry = {
    id,
    name: project.name || 'Untitled',
    updatedAt: new Date().toISOString(),
    serverId: meta.serverId || null,
    thumbnail: meta.thumbnail || null,
    width: project.width,
    height: project.height,
    fps: project.fps,
    duration: project.duration,
    data: project,
  };
  const idx = projects.findIndex((p) => p.id === id);
  if (idx >= 0) projects[idx] = entry; else projects.unshift(entry);
  if (!write(PROJECTS_KEY, projects.slice(0, 40))) throw new Error('Local storage is full. Delete older local projects or use Save to account.');
  addRecent({ id, name: entry.name, updatedAt: entry.updatedAt, serverId: entry.serverId, thumbnail: entry.thumbnail });
  return entry;
}

export function loadLocalProject(id) {
  return read(PROJECTS_KEY, []).find((p) => p.id === id) || null;
}

export function deleteLocalProject(id) {
  const projects = read(PROJECTS_KEY, []).filter((p) => p.id !== id);
  write(PROJECTS_KEY, projects);
}

export function addRecent(entry) {
  const recents = read(RECENT_KEY, []).filter((r) => r.id !== entry.id && r.serverId !== entry.serverId);
  recents.unshift(entry);
  write(RECENT_KEY, recents.slice(0, 12));
}

export function listRecent() {
  return read(RECENT_KEY, []);
}

export function saveAutosave(project, meta = {}) {
  write(AUTOSAVE_KEY, {
    savedAt: new Date().toISOString(),
    projectId: meta.projectId || null,
    serverId: meta.serverId || null,
    project,
  });
}

export function getAutosave() {
  const auto = read(AUTOSAVE_KEY, null);
  if (!auto || !auto.project) return null;
  return auto;
}

export function clearAutosave() {
  try { localStorage.removeItem(AUTOSAVE_KEY); } catch { /* ignore */ }
}

export function listAssets() {
  return read(ASSETS_KEY, []);
}

export function addAsset(asset) {
  const assets = read(ASSETS_KEY, []);
  const entry = { ...asset, id: asset.id || `asset_${Date.now().toString(36)}`, addedAt: new Date().toISOString() };
  const idx = assets.findIndex((a) => a.url === entry.url);
  if (idx >= 0) assets[idx] = entry; else assets.unshift(entry);
  write(ASSETS_KEY, assets.slice(0, 200));
  return entry;
}

export function removeAsset(id) {
  write(ASSETS_KEY, read(ASSETS_KEY, []).filter((a) => a.id !== id));
}

export function listCustomTemplates() {
  return read(TEMPLATES_KEY, []);
}

export function saveCustomTemplate(entry) {
  const templates = read(TEMPLATES_KEY, []);
  const value = { ...entry, id: entry.id || `tpl_${Date.now().toString(36)}`, createdAt: new Date().toISOString() };
  const idx = templates.findIndex((t) => t.id === value.id);
  if (idx >= 0) templates[idx] = value; else templates.unshift(value);
  if (!write(TEMPLATES_KEY, templates.slice(0, 40))) throw new Error('Template storage is full.');
  return value;
}

export function deleteCustomTemplate(id) {
  write(TEMPLATES_KEY, read(TEMPLATES_KEY, []).filter((t) => t.id !== id));
}

export function clearAllLocal() {
  for (const key of [PROJECTS_KEY, AUTOSAVE_KEY, RECENT_KEY, ASSETS_KEY, TEMPLATES_KEY]) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  }
}
