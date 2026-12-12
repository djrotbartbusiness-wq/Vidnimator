import { create } from 'zustand';
import {
  createProject, createObject, createTextObject, createLight, createParticleSystem,
  objectDefaults, deepMerge, clone, getPath, setPath, uid, DEFAULT_CAMERA,
  MATERIALS, ANIMATION_PRESETS, PARTICLE_PRESETS, EFFECTS, makeCameraPreset, applyMaterial,
  BACKGROUND_IMAGES, GRADIENT_PRESETS, isAnimatable, TEMPLATES,
} from './lib/model.js';
import {
  propertyValue, upsertKeyframe, deleteKeyframeAt, sortKeys, computeObjectState, evalTrack,
} from './lib/anim.js';
import { loadAudioAnalysis, audioPlayback, sfxPlayback, renderMixForExport, audioDuration } from './lib/audio.js';
import { api } from './lib/api.js';
import { loadKeybindings, saveKeybindings, DEFAULT_KEYBINDINGS } from './lib/keybindings.js';
import {
  listLocalProjects, saveLocalProject, loadLocalProject, deleteLocalProject, listRecent,
  saveAutosave, getAutosave, clearAutosave, listAssets, addAsset as persistAsset,
  removeAsset as persistRemoveAsset, listCustomTemplates, saveCustomTemplate, deleteCustomTemplate,
  addRecent,
} from './lib/storage.js';

const cloneProject = (project) => clone(project);

function normalizeProject(raw) {
  if (!raw || typeof raw !== 'object') return createProject({ name: 'Untitled Motion' });
  const project = createProject(raw);
  project.camera = deepMerge({ ...DEFAULT_CAMERA }, raw.camera || {});
  project.camera.tracks = raw.camera?.tracks || {};
  project.camera.audioMap = raw.camera?.audioMap || [];
  project.effects = deepMerge(createProject().effects, raw.effects || {});
  project.background = deepMerge(createProject().background, raw.background || {});
  project.environment = deepMerge({ preset: 'studio', intensity: 0.9 }, raw.environment || {});
  project.audio = raw.audio ? { name: 'Audio', src: null, duration: 0, trimStart: 0, trimEnd: 0, volume: 0.9, muted: false, loop: true, ...raw.audio } : null;
  project.sfx = (Array.isArray(raw.sfx) ? raw.sfx : []).filter((clip) => clip && clip.src).map((clip) => ({
    id: clip.id || uid('sfx'),
    name: clip.name || 'Sound effect',
    src: clip.src,
    start: Math.max(0, Number(clip.start) || 0),
    duration: Math.max(0.01, Number(clip.duration) || 1),
    trimStart: Math.max(0, Number(clip.trimStart) || 0),
    trimEnd: Math.max(0, Number(clip.trimEnd) || 0),
    volume: Number.isFinite(Number(clip.volume)) ? Number(clip.volume) : 0.9,
    muted: Boolean(clip.muted),
    loop: Boolean(clip.loop),
  }));
  project.assets = Array.isArray(raw.assets) ? raw.assets : [];
  project.fonts = Array.isArray(raw.fonts) ? raw.fonts : [];
  project.objects = (Array.isArray(raw.objects) ? raw.objects : []).filter(Boolean).map((o) => {
    const base = objectDefaults(o.type || 'shape');
    const merged = deepMerge(base, o);
    merged.id = o.id || base.id;
    merged.type = o.type || 'shape';
    merged.tracks = o.tracks || {};
    merged.audioMap = Array.isArray(o.audioMap) ? o.audioMap.filter((m) => m && m.band && m.prop) : [];
    merged.material = deepMerge(base.material, o.material || {});
    merged.material.texture = deepMerge(base.material.texture, o.material?.texture || {});
    return merged;
  });
  project.duration = Math.max(0.5, Number(project.duration) || 10);
  project.fps = Math.max(1, Math.min(120, Number(project.fps) || 30));
  project.width = Math.max(16, Math.round(Number(project.width) || 1920));
  project.height = Math.max(16, Math.round(Number(project.height) || 1080));
  return project;
}

function blankScene(name = 'Untitled Motion') {
  const project = createProject({ name, duration: 8 });
  const title = createTextObject('text3d', {
    name: 'Main Title',
    content: 'YOUR TITLE',
    material: 'gold',
    text: { size: 0.92, extrude: 0.26, bevel: 0.03, bevelSize: 0.018, letterSpacing: 0.04 },
    transform: { position: [0, 2.15, 0.2], rotation: [-0.03, -0.12, 0] },
  });
  const sub = createTextObject('text2d', {
    name: 'Subtitle',
    content: 'MOTION DESIGNED BY VIDNIMATOR',
    transform: { position: [0, 1.34, 0.4] },
    text: { size: 0.17, weight: 500, letterSpacing: 0.32 },
    appearance: { color: '#a9e9f5', emissive: '#22d3ee', emissiveIntensity: 0.3, glow: 0.2, unlit: true },
  });
  const key = createLight('point', { name: 'Cyan Key', color: '#22d3ee', intensity: 90, position: [-4, 4.5, 3.5] });
  const rim = createLight('point', { name: 'Amber Rim', color: '#f5a524', intensity: 70, position: [4, 3, 2.4] });
  const dust = createParticleSystem('dust', { position: [0, 1.7, 0] });
  dust.name = 'Ambient Dust';
  project.objects = [title, sub, key, rim, dust];
  project.camera.position = [0, 2.3, 9.4];
  project.camera.target = [0, 1.45, 0];
  project.camera.tracks = {
    'camera.position.z': [{ t: 0, v: 10, ease: 'easeOut' }, { t: 1.8, v: 9.2, ease: 'easeOut' }, { t: 8, v: 9.0 }],
  };
  return project;
}

let toastTimer = null;
let openingTimer = null;

const AI_ELEMENTS_KEY = 'vidnimator.aiElements.v1';
function loadAiElements() {
  try {
    const raw = localStorage.getItem(AI_ELEMENTS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function persistAiElements(list) {
  try { localStorage.setItem(AI_ELEMENTS_KEY, JSON.stringify(list)); } catch { /* ignore */ }
}

export const useStore = create((set, get) => ({
  // project
  project: blankScene('Untitled Motion'),
  projectId: null,
  serverId: null,
  dirty: false,
  undoStack: [],
  redoStack: [],
  historyLabel: null,
  clipboardObjects: [],
  clipboardKeys: null,

  // selection / playhead
  selectedId: null,
  selectedIds: [],
  time: 0,
  playing: false,
  loop: true,
  speed: 1,

  // ui
  viewMode: 'preview',
  previewQuality: 'high',
  keybindings: loadKeybindings(),
  advancedMode: (() => { try { return localStorage.getItem('vidnimator.mode') === 'advanced'; } catch { return false; } })(),
  cameraSlot: 'main',
  customCameraPresets: (() => { try { const raw = localStorage.getItem('vidnimator.customCameraPresets.v1'); const p = raw ? JSON.parse(raw) : []; return Array.isArray(p) ? p : []; } catch { return []; } })(),
  openingProject: false,
  openingName: '',
  grid: true,
  axes: true,
  gizmo: 'translate',
  autoKey: false,
  leftTab: 'assets',
  assetTab: 'stock',
  assetSearch: '',
  inspectorTab: 'object',
  timelineZoom: 1,
  timelineCollapsed: false,
  modals: {
    ai: false, export: false, render: false, publish: false, auth: false, admin: false,
    open: false, settings: false, saveTemplate: false, curve: false, audio: false, shortcuts: false, messages: false,
  },
  messageTarget: null,
  adminDashboard: false,
  toastMessage: null,
  booted: false,
  user: null,
  authReady: false,
  ai: { configured: false, provider: 'local', model: 'gpt-4o-mini' },
  localProjects: [],
  recent: [],
  assets: [],
  customTemplates: [],
  aiElements: loadAiElements(),
  analysis: null,
  analysisLoading: false,
  analysisError: null,
  autosave: null,
  captureFn: null,
  exporting: false,
  exportSession: null,

  // -------------------------------------------------------------------------
  // boot / auth
  // -------------------------------------------------------------------------
  async bootstrap() {
    set({
      localProjects: listLocalProjects(),
      recent: listRecent(),
      assets: listAssets(),
      customTemplates: listCustomTemplates(),
      autosave: getAutosave(),
    });
    try {
      const data = await api.get('/api/auth/me');
      set({ user: data.user || null, ai: data.ai || get().ai, authReady: true });
    } catch {
      set({ authReady: true });
    }
  },
  async refreshAuth() {
    try {
      const data = await api.get('/api/auth/me');
      set({ user: data.user || null, ai: data.ai || get().ai });
      return data.user;
    } catch {
      return null;
    }
  },
  async login(username, password) {
    const data = await api.post('/api/auth/login', { username, password });
    set({ user: data.user });
    try { localStorage.setItem('vidnimator.userHint', JSON.stringify({ username: data.user.username, displayName: data.user.displayName })); } catch { /* ignore */ }
    return data.user;
  },
  async register(username, password, displayName) {
    const data = await api.post('/api/auth/register', { username, password, displayName });
    set({ user: data.user });
    try { localStorage.setItem('vidnimator.userHint', JSON.stringify({ username: data.user.username, displayName: data.user.displayName })); } catch { /* ignore */ }
    return data.user;
  },
  async logout() {
    await api.post('/api/auth/logout', {});
    try { localStorage.removeItem('vidnimator.userHint'); } catch { /* ignore */ }
    set({ user: null, adminDashboard: false });
    get().toast('Signed out.', 'info');
  },
  async changePassword(currentPassword, newPassword) {
    const data = await api.post('/api/auth/password', { currentPassword, newPassword });
    set({ user: data.user });
    return data.user;
  },
  setUser(user) { set({ user }); },

  // -------------------------------------------------------------------------
  // ui
  // -------------------------------------------------------------------------
  setUI(patch) { set(patch); },
  setAdvancedMode(value) {
    try { localStorage.setItem('vidnimator.mode', value ? 'advanced' : 'simple'); } catch { /* ignore */ }
    set({ advancedMode: Boolean(value) });
  },
  setKeybinding(action, binding) {
    const next = { ...get().keybindings, [action]: binding || '' };
    saveKeybindings(next);
    set({ keybindings: next });
  },
  resetKeybinding(action) {
    const next = { ...get().keybindings, [action]: DEFAULT_KEYBINDINGS[action] || '' };
    saveKeybindings(next);
    set({ keybindings: next });
  },
  resetAllKeybindings() {
    const next = { ...DEFAULT_KEYBINDINGS };
    saveKeybindings(next);
    set({ keybindings: next });
  },
  setModal(name, value) { set((s) => ({ modals: { ...s.modals, [name]: value } })); },
  closeAllModals() {
    const modals = { ...get().modals };
    for (const k of Object.keys(modals)) modals[k] = false;
    set({ modals });
  },
  toast(message, type = 'info') {
    const toastMessage = { message, type, id: Date.now() + Math.random() };
    if (toastTimer) clearTimeout(toastTimer);
    set({ toastMessage });
    toastTimer = setTimeout(() => {
      if (get().toastMessage?.id === toastMessage.id) set({ toastMessage: null });
    }, type === 'error' ? 6200 : 3800);
  },
  registerCapture(fn) { set({ captureFn: fn }); },
  async captureThumbnail(width = 960, height = 540) {
    const fn = get().captureFn;
    if (!fn) return null;
    try { return await fn(width, height); } catch (error) { get().toast(`Could not capture preview: ${error.message}`, 'error'); return null; }
  },

  // -------------------------------------------------------------------------
  // history
  // -------------------------------------------------------------------------
  pushHistory(label = 'Edit') {
    const { project, undoStack } = get();
    set({ undoStack: [...undoStack.slice(-59), project], redoStack: [], historyLabel: label });
  },
  undo() {
    const { undoStack, redoStack, project, selectedId, selectedIds } = get();
    if (!undoStack.length) return;
    const previous = undoStack[undoStack.length - 1];
    set({
      project: previous,
      undoStack: undoStack.slice(0, -1),
      redoStack: [...redoStack.slice(-59), project],
      dirty: true,
      selectedId: previous.objects.some((o) => o.id === selectedId) ? selectedId : null,
      selectedIds: selectedIds.filter((id) => previous.objects.some((o) => o.id === id)),
    });
    get().refreshAnalysisIfNeeded();
  },
  redo() {
    const { undoStack, redoStack, project } = get();
    if (!redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    set({
      project: next,
      redoStack: redoStack.slice(0, -1),
      undoStack: [...undoStack.slice(-59), project],
      dirty: true,
      selectedId: next.objects.some((o) => o.id === get().selectedId) ? get().selectedId : null,
    });
    get().refreshAnalysisIfNeeded();
  },
  updateProject(mutator, { history = false, label = 'Edit' } = {}) {
    if (history) get().pushHistory(label);
    const next = cloneProject(get().project);
    mutator(next);
    set({ project: next, dirty: true });
  },

  // -------------------------------------------------------------------------
  // selection
  // -------------------------------------------------------------------------
  select(id, additive = false) {
    const { selectedIds } = get();
    if (additive && id) {
      const exists = selectedIds.includes(id);
      const next = exists ? selectedIds.filter((x) => x !== id) : [...selectedIds, id];
      set({ selectedIds: next, selectedId: next[next.length - 1] || null });
    } else {
      set({ selectedId: id || null, selectedIds: id ? [id] : [] });
    }
  },
  selectMany(ids) { set({ selectedIds: ids, selectedId: ids[ids.length - 1] || null }); },
  clearSelection() { set({ selectedId: null, selectedIds: [] }); },

  // -------------------------------------------------------------------------
  // objects
  // -------------------------------------------------------------------------
  setObjectProp(id, path, value, { history = false, autoKey = null, label = 'Change property' } = {}) {
    const useAutoKey = autoKey === null ? get().autoKey : autoKey;
    if (history) get().pushHistory(label);
    const time = get().time;
    const next = cloneProject(get().project);
    const obj = next.objects.find((o) => o.id === id);
    if (!obj) return;
    setPath(obj, path, value);
    // Instant accuracy: when this path is already animated, the track (not
    // the base value) drives the render at the playhead — so also write the
    // value into the key at the current time, otherwise slider edits appear
    // to do nothing until something rebuilds the layer.
    const upsertAtPlayhead = (trackPath, trackValue) => {
      if (typeof trackValue !== 'number' || !Number.isFinite(trackValue)) return;
      const track = obj.tracks?.[trackPath];
      if (Array.isArray(track) && track.length) {
        obj.tracks[trackPath] = upsertKeyframe(track, time, trackValue, 'easeInOut');
      }
    };
    if (useAutoKey && isAnimatable(obj.type, path) && typeof value === 'number') {
      obj.tracks = obj.tracks || {};
      obj.tracks[path] = upsertKeyframe(obj.tracks[path], time, Number(value), 'easeInOut');
    } else {
      upsertAtPlayhead(path, value);
      if (Array.isArray(value) && path.startsWith('transform.')) {
        value.forEach((axisValue, i) => upsertAtPlayhead(`${path}.${'xyz'[i]}`, Number(axisValue)));
      }
    }
    set({ project: next, dirty: true });
  },
  renameObject(id, name) {
    get().updateProject((p) => { const o = p.objects.find((x) => x.id === id); if (o) o.name = String(name).slice(0, 60) || o.name; }, { history: true, label: 'Rename layer' });
  },
  toggleVisible(id) {
    get().updateProject((p) => { const o = p.objects.find((x) => x.id === id); if (o) o.visible = !o.visible; }, { history: true, label: 'Toggle visibility' });
  },
  toggleLock(id) {
    get().updateProject((p) => { const o = p.objects.find((x) => x.id === id); if (o) o.locked = !o.locked; }, { history: true, label: 'Toggle lock' });
  },
  uniqueName(project, base) {
    const names = new Set(project.objects.map((o) => o.name));
    if (!names.has(base)) return base;
    let i = 2;
    while (names.has(`${base} ${i}`)) i++;
    return `${base} ${i}`;
  },
  addObject(type, props = {}) {
    get().pushHistory(`Add ${type}`);
    const next = cloneProject(get().project);
    const object = createObject(type, props);
    object.name = get().uniqueName(next, object.name);
    object.id = object.id || uid(type);
    next.objects.push(object);
    set({ project: next, selectedId: object.id, selectedIds: [object.id], dirty: true });
    return object;
  },
  addObjectData(object, { select = true, history = true } = {}) {
    if (history) get().pushHistory('Add object');
    const next = cloneProject(get().project);
    next.objects.push(object);
    set({ project: next, dirty: true, ...(select ? { selectedId: object.id, selectedIds: [object.id] } : {}) });
  },
  addObjectsData(objects, { selectId = null, history = true, label = 'Add element' } = {}) {
    if (!Array.isArray(objects) || !objects.length) return null;
    if (history) get().pushHistory(label);
    const next = cloneProject(get().project);
    const copies = clone(objects);
    for (const obj of copies) {
      obj.name = get().uniqueName(next, obj.name || 'Element');
      next.objects.push(obj);
    }
    const targetId = selectId || copies[0].id;
    set({ project: next, dirty: true, selectedId: targetId, selectedIds: [targetId] });
    return copies[0];
  },
  saveAiElement(entry) {
    const user = get().user;
    const saved = {
      id: `ai_${Date.now().toString(36)}${Math.random().toString(16).slice(2, 6)}`,
      userId: user?.id || null,
      username: user?.username || null,
      name: entry.name || 'AI Element',
      prompt: entry.prompt || '',
      createdAt: new Date().toISOString(),
      objects: clone(entry.objects || []),
    };
    const next = [saved, ...get().aiElements].slice(0, 60);
    persistAiElements(next);
    set({ aiElements: next });
    return saved;
  },
  deleteAiElement(id) {
    const next = get().aiElements.filter((e) => e.id !== id);
    persistAiElements(next);
    set({ aiElements: next });
  },
  importElementToAssets(entry) {
    if (!entry) return null;
    const asset = persistAsset({
      name: entry.name,
      url: `ai-element://${entry.id}`,
      type: 'element',
      mime: 'application/x-vidnimator-element',
      size: JSON.stringify(entry.objects || []).length,
      prompt: entry.prompt || '',
      objects: entry.objects || [],
    });
    set({ assets: listAssets() });
    return asset;
  },
  insertAiElement(id) {
    const entry = get().aiElements.find((e) => e.id === id);
    if (!entry?.objects?.length) return null;
    const copies = clone(entry.objects);
    const idMap = new Map(copies.map((o) => [o.id, uid(o.type || 'obj')]));
    for (const obj of copies) {
      obj.id = idMap.get(obj.id);
      if (obj.parentId) obj.parentId = idMap.get(obj.parentId) || null;
    }
    return get().addObjectsData(copies, { label: `Add ${entry.name}` });
  },
  deleteSelected() {
    const { selectedIds, selectedId } = get();
    const ids = new Set(selectedIds.length ? selectedIds : (selectedId ? [selectedId] : []));
    if (!ids.size) return;
    get().pushHistory('Delete layer');
    const next = cloneProject(get().project);
    // include descendants
    let changed = true;
    while (changed) {
      changed = false;
      for (const o of next.objects) {
        if (o.parentId && ids.has(o.parentId) && !ids.has(o.id)) { ids.add(o.id); changed = true; }
      }
    }
    next.objects = next.objects.filter((o) => !ids.has(o.id));
    set({ project: next, selectedId: null, selectedIds: [], dirty: true });
  },
  duplicateSelected() {
    const ids = get().selectedIds.length ? get().selectedIds : (get().selectedId ? [get().selectedId] : []);
    if (!ids.length) return;
    get().pushHistory('Duplicate layer');
    const next = cloneProject(get().project);
    const setIds = new Set(ids);
    const expanded = new Set(ids);
    let changed = true;
    while (changed) {
      changed = false;
      for (const o of next.objects) if (o.parentId && expanded.has(o.parentId) && !expanded.has(o.id)) { expanded.add(o.id); changed = true; }
    }
    const idMap = new Map();
    for (const id of expanded) idMap.set(id, uid('obj'));
    const copies = [];
    for (const obj of next.objects.filter((o) => expanded.has(o.id))) {
      const copy = clone(obj);
      copy.id = idMap.get(obj.id);
      copy.parentId = obj.parentId ? (idMap.get(obj.parentId) || obj.parentId) : null;
      copy.name = setIds.has(obj.id) ? get().uniqueName(next, `${obj.name} copy`) : `${obj.name} copy`;
      if (setIds.has(obj.id)) copy.transform.position = [Number(copy.transform.position[0]) + 0.4, copy.transform.position[1], Number(copy.transform.position[2]) + 0.2];
      copies.push(copy);
    }
    next.objects.push(...copies);
    const newRoots = ids.map((id) => idMap.get(id)).filter(Boolean);
    set({ project: next, selectedIds: newRoots, selectedId: newRoots[newRoots.length - 1] || null, dirty: true });
  },
  copySelected() {
    const ids = get().selectedIds.length ? get().selectedIds : (get().selectedId ? [get().selectedId] : []);
    if (!ids.length) return;
    const setIds = new Set(ids);
    const expanded = new Set(ids);
    let changed = true;
    const objects = get().project.objects;
    while (changed) {
      changed = false;
      for (const o of objects) if (o.parentId && expanded.has(o.parentId) && !expanded.has(o.id)) { expanded.add(o.id); changed = true; }
    }
    set({ clipboardObjects: clone(objects.filter((o) => expanded.has(o.id))) });
    get().toast(`${expanded.size} layer${expanded.size > 1 ? 's' : ''} copied.`);
  },
  pasteObjects() {
    const clipboard = get().clipboardObjects;
    if (!clipboard?.length) return;
    get().pushHistory('Paste layers');
    const next = cloneProject(get().project);
    const idMap = new Map(clipboard.map((o) => [o.id, uid('obj')]));
    const copies = clipboard.map((obj) => {
      const copy = clone(obj);
      copy.id = idMap.get(obj.id);
      copy.parentId = obj.parentId ? (idMap.get(obj.parentId) || obj.parentId) : null;
      copy.name = get().uniqueName(next, obj.name);
      copy.transform.position = [Number(copy.transform.position[0]) + 0.5, copy.transform.position[1], Number(copy.transform.position[2])];
      return copy;
    });
    next.objects.push(...copies);
    const roots = clipboard.filter((o) => !o.parentId || !idMap.has(o.parentId)).map((o) => idMap.get(o.id));
    set({ project: next, selectedIds: roots, selectedId: roots[roots.length - 1] || null, dirty: true });
  },
  setParent(childId, parentId) {
    if (childId === parentId) return;
    get().updateProject((p) => {
      const child = p.objects.find((o) => o.id === childId);
      if (!child) return;
      if (parentId) {
        // Prevent cycles: parent may not be a descendant of child.
        let cur = p.objects.find((o) => o.id === parentId);
        while (cur) {
          if (cur.id === childId) return;
          cur = cur.parentId ? p.objects.find((o) => o.id === cur.parentId) : null;
        }
      }
      child.parentId = parentId || null;
    }, { history: true, label: 'Parent layer' });
  },
  groupSelected() {
    const ids = get().selectedIds;
    if (ids.length < 2) { get().toast('Select at least two layers to group.', 'error'); return; }
    get().pushHistory('Group layers');
    const next = cloneProject(get().project);
    const group = createObject('group', { name: get().uniqueName(next, 'Group') });
    const selected = next.objects.filter((o) => ids.includes(o.id));
    for (const o of selected) if (!o.parentId || !ids.includes(o.parentId)) o.parentId = group.id;
    next.objects.push(group);
    set({ project: next, selectedId: group.id, selectedIds: [group.id], dirty: true });
  },
  ungroupSelected() {
    const id = get().selectedId;
    const obj = get().project.objects.find((o) => o.id === id);
    if (!obj || obj.type !== 'group') { get().toast('Select a group to ungroup.', 'error'); return; }
    get().pushHistory('Ungroup layers');
    const next = cloneProject(get().project);
    const group = next.objects.find((o) => o.id === id);
    const gp = group.transform.position;
    const gr = group.transform.rotation;
    const gs = group.transform.scale;
    const children = next.objects.filter((o) => o.parentId === group.id);
    for (const child of children) {
      child.parentId = group.parentId || null;
      child.transform.position = [
        gp[0] + Number(child.transform.position[0]) * Number(gs[0]),
        gp[1] + Number(child.transform.position[1]) * Number(gs[1]),
        gp[2] + Number(child.transform.position[2]) * Number(gs[2]),
      ];
      child.transform.rotation = [Number(child.transform.rotation[0]) + gr[0], Number(child.transform.rotation[1]) + gr[1], Number(child.transform.rotation[2]) + gr[2]];
      child.transform.scale = [Number(child.transform.scale[0]) * gs[0], Number(child.transform.scale[1]) * gs[1], Number(child.transform.scale[2]) * gs[2]];
    }
    next.objects = next.objects.filter((o) => o.id !== group.id);
    set({ project: next, selectedIds: children.map((c) => c.id), selectedId: children[children.length - 1]?.id || null, dirty: true });
  },
  reorderLayer(id, direction) {
    get().updateProject((p) => {
      const index = p.objects.findIndex((o) => o.id === id);
      if (index < 0) return;
      let target = index + direction;
      if (target < 0 || target >= p.objects.length) return;
      const [obj] = p.objects.splice(index, 1);
      p.objects.splice(target, 0, obj);
    }, { history: true, label: 'Reorder layer' });
  },
  setLayerOrder(ids) {
    get().updateProject((p) => {
      const map = new Map(p.objects.map((o) => [o.id, o]));
      const ordered = ids.map((id) => map.get(id)).filter(Boolean);
      for (const o of p.objects) if (!ids.includes(o.id)) ordered.push(o);
      p.objects = ordered;
    }, { history: true, label: 'Reorder layers' });
  },

  // -------------------------------------------------------------------------
  // camera
  // -------------------------------------------------------------------------
  setCameraField(field, index, value, { history = false, autoKey = null, slot = null } = {}) {
    const useAutoKey = autoKey === null ? get().autoKey : autoKey;
    if (history) get().pushHistory('Change camera');
    const time = get().time;
    const activeSlot = slot || get().cameraSlot || 'main';
    const next = cloneProject(get().project);
    const cam = activeSlot === 'main' ? next.camera : ((next.cameras ||= {})[activeSlot] ||= clone(next.camera));
    if (field === 'fov' || field === 'near' || field === 'far') cam[field] = Number(value);
    else if (field === 'type') cam.type = value;
    else if (field === 'dof') cam.dof = { ...cam.dof, ...value };
    else {
      cam[field] = [...(cam[field] || [0, 0, 0])];
      cam[field][index] = Number(value);
    }
    if (useAutoKey && ['position', 'target', 'fov'].includes(field)) {
      cam.tracks = cam.tracks || {};
      const axis = ['x', 'y', 'z'][index] || '';
      const prop = field === 'fov' ? 'camera.fov' : `camera.${field}.${axis}`;
      cam.tracks[prop] = upsertKeyframe(cam.tracks[prop], time, Number(value), 'easeInOut');
    }
    set({ project: next, dirty: true });
  },
  setCameraFromView(position, target) {
    get().updateProject((p) => {
      p.camera.position = position;
      p.camera.target = target;
    }, { history: true, label: 'Align camera' });
  },
  applyCameraPreset(id, duration, slot = null) {
    const activeSlot = slot || get().cameraSlot || 'main';
    const base = activeSlot === 'main'
      ? get().project.camera
      : (get().project.cameras?.[activeSlot] || get().project.camera);
    const camera = makeCameraPreset(id, base, duration || get().project.duration);
    get().updateProject((p) => {
      if (activeSlot === 'main') p.camera = camera;
      else (p.cameras ||= {})[activeSlot] = camera;
    }, { history: true, label: 'Camera preset' });
  },
  ensureCameraSlot(slot) {
    if (!slot || slot === 'main') return;
    get().updateProject((p) => {
      (p.cameras ||= {})[slot] ||= clone(p.camera);
    }, { history: true, label: 'Add camera' });
  },
  deleteCameraSlot(slot) {
    if (!slot || slot === 'main') return;
    get().updateProject((p) => {
      if (p.cameras) delete p.cameras[slot];
      p.cameraSwitches = (p.cameraSwitches || []).filter((s) => s.camera !== slot);
    }, { history: true, label: 'Delete camera' });
    if ((get().cameraSlot || 'main') === slot) set({ cameraSlot: 'main' });
  },
  setCameraCut(cameraKey) {
    const t = Math.round((Number(get().time) || 0) * 1000) / 1000;
    get().updateProject((p) => {
      const switches = (p.cameraSwitches || []).filter((s) => Math.abs(Number(s.t) - t) > 0.001);
      switches.push({ t, camera: cameraKey });
      switches.sort((a, b) => a.t - b.t);
      p.cameraSwitches = switches;
    }, { history: true, label: 'Camera cut' });
  },
  removeCameraCut(t) {
    get().updateProject((p) => {
      p.cameraSwitches = (p.cameraSwitches || []).filter((s) => Math.abs(Number(s.t) - Number(t)) > 0.001);
    }, { history: true, label: 'Remove camera cut' });
  },
  saveCustomCameraPreset(name) {
    const slot = get().cameraSlot || 'main';
    const srcCam = slot === 'main' ? get().project.camera : (get().project.cameras?.[slot] || get().project.camera);
    const tracks = clone(srcCam.tracks || {});
    if (!Object.keys(tracks).length) {
      get().toast('Animate the camera first, then save it as a preset.', 'error');
      return;
    }
    const entry = {
      id: uid('cmp'),
      name: String(name || 'My camera move').slice(0, 40),
      tracks,
      audioMap: clone(srcCam.audioMap || []),
    };
    const list = [...get().customCameraPresets, entry];
    try { localStorage.setItem('vidnimator.customCameraPresets.v1', JSON.stringify(list)); } catch { /* ignore */ }
    set({ customCameraPresets: list });
    get().toast(`Camera preset "${entry.name}" saved.`, 'success');
  },
  applyCustomCameraPreset(id) {
    const preset = get().customCameraPresets.find((p) => p.id === id);
    if (!preset) return;
    const slot = get().cameraSlot || 'main';
    get().updateProject((p) => {
      const cam = slot === 'main' ? p.camera : ((p.cameras ||= {})[slot] ||= clone(p.camera));
      cam.tracks = clone(preset.tracks || {});
      if (Array.isArray(preset.audioMap)) cam.audioMap = clone(preset.audioMap);
    }, { history: true, label: 'Custom camera preset' });
  },
  deleteCustomCameraPreset(id) {
    const list = get().customCameraPresets.filter((p) => p.id !== id);
    try { localStorage.setItem('vidnimator.customCameraPresets.v1', JSON.stringify(list)); } catch { /* ignore */ }
    set({ customCameraPresets: list });
  },
  clearCameraTracks() {
    const slot = get().cameraSlot || 'main';
    get().updateProject((p) => {
      const cam = slot === 'main' ? p.camera : (p.cameras?.[slot] || p.camera);
      cam.tracks = {};
    }, { history: true, label: 'Clear camera animation' });
  },

  // -------------------------------------------------------------------------
  // keyframes
  // -------------------------------------------------------------------------
  addKeyframe(objectId, path, valueOverride) {
    const { project, time, analysis } = get();
    if (objectId === '__camera') {
      get().pushHistory('Add camera keyframe');
      const next = cloneProject(project);
      const cam = next.camera;
      const prop = path.startsWith('camera.') ? path : `camera.${path}`;
      const base = propertyValue({ camera: cam }, prop, time, analysis);
      const value = valueOverride !== undefined ? valueOverride : base;
      cam.tracks = cam.tracks || {};
      cam.tracks[prop] = upsertKeyframe(cam.tracks[prop], time, Number(value));
      set({ project: next, dirty: true });
      return;
    }
    const obj = project.objects.find((o) => o.id === objectId);
    if (!obj) return;
    get().pushHistory('Add keyframe');
    const next = cloneProject(project);
    const target = next.objects.find((o) => o.id === objectId);
    const value = valueOverride !== undefined ? valueOverride : propertyValue(target, path, time, analysis);
    target.tracks = target.tracks || {};
    target.tracks[path] = upsertKeyframe(target.tracks[path], time, Number(value));
    set({ project: next, dirty: true });
  },
  removeKeyframe(objectId, path, time) {
    get().updateProject((p) => {
      if (objectId === '__camera') {
        p.camera.tracks[path] = deleteKeyframeAt(p.camera.tracks[path], time);
        if (!p.camera.tracks[path].length) delete p.camera.tracks[path];
      } else {
        const obj = p.objects.find((o) => o.id === objectId);
        if (!obj) return;
        obj.tracks[path] = deleteKeyframeAt(obj.tracks[path], time);
        if (!obj.tracks[path].length) delete obj.tracks[path];
      }
    }, { history: true, label: 'Delete keyframe' });
  },
  updateKeyframes(objectId, path, keys, { history = true } = {}) {
    if (history) get().pushHistory('Edit keyframes');
    const next = cloneProject(get().project);
    if (objectId === '__camera') {
      next.camera.tracks[path] = sortKeys(keys);
    } else {
      const obj = next.objects.find((o) => o.id === objectId);
      if (!obj) return;
      obj.tracks[path] = sortKeys(keys);
    }
    set({ project: next, dirty: true });
  },
  copyKeyframes(selection) {
    if (!selection?.length) return;
    const keys = [];
    let min = Infinity;
    for (const item of selection) {
      const obj = item.objectId === '__camera' ? get().project.camera : get().project.objects.find((o) => o.id === item.objectId);
      const track = obj?.tracks?.[item.path] || [];
      const kf = track.find((k) => Math.abs(k.t - item.t) < 1e-3);
      if (kf) {
        keys.push({ objectId: item.objectId, path: item.path, offset: kf.t, v: kf.v, ease: kf.ease, bezier: kf.bezier });
        min = Math.min(min, kf.t);
      }
    }
    if (!keys.length) return;
    set({ clipboardKeys: { anchor: min, keys } });
    get().toast(`${keys.length} keyframe${keys.length > 1 ? 's' : ''} copied.`);
  },
  pasteKeyframesAtPlayhead() {
    const clip = get().clipboardKeys;
    if (!clip) return;
    get().pushHistory('Paste keyframes');
    const next = cloneProject(get().project);
    const time = get().time;
    for (const key of clip.keys) {
      const target = key.objectId === '__camera' ? next.camera : next.objects.find((o) => o.id === key.objectId);
      if (!target) continue;
      target.tracks = target.tracks || {};
      target.tracks[key.path] = upsertKeyframe(target.tracks[key.path], time + (key.offset - clip.anchor), key.v, key.ease);
    }
    set({ project: next, dirty: true });
    get().toast('Keyframes pasted at playhead.');
  },
  applyAnimationPreset(presetId) {
    const ids = get().selectedIds.length ? get().selectedIds : (get().selectedId ? [get().selectedId] : []);
    if (!ids.length) { get().toast('Select a text or object layer first.', 'error'); return; }
    const preset = ANIMATION_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    get().pushHistory(`Animation: ${preset.label}`);
    const next = cloneProject(get().project);
    for (const id of ids) {
      const obj = next.objects.find((o) => o.id === id);
      if (!obj) continue;
      preset.apply(obj, next, { applyCameraPreset: (move, dur) => { next.camera = makeCameraPreset(move, next.camera, dur || next.duration); } });
    }
    set({ project: next, dirty: true });
    get().toast(`${preset.label} applied.`);
  },
  applyMaterialToSelected(materialId) {
    const ids = get().selectedIds.length ? get().selectedIds : (get().selectedId ? [get().selectedId] : []);
    if (!ids.length) { get().toast('Select a layer first.', 'error'); return; }
    get().pushHistory('Apply material');
    const next = cloneProject(get().project);
    for (const id of ids) {
      const idx = next.objects.findIndex((o) => o.id === id);
      if (idx >= 0) next.objects[idx] = applyMaterial(next.objects[idx], materialId);
    }
    set({ project: next, dirty: true });
    get().toast('Material applied.');
  },
  applyEffect(effectId) {
    const effect = EFFECTS.find((e) => e.id === effectId);
    if (!effect) return;
    get().updateProject((p) => {
      const current = p.effects[effect.field] || {};
      p.effects[effect.field] = { ...current, ...(effect.defaultValue || {}), enabled: true };
    }, { history: true, label: 'Apply effect' });
    get().toast(`${effect.label} enabled.`);
  },
  insertAssetFromUrl(url, type = 'image') {
    if (type === 'audio') { get().setAudio({ src: url, name: 'Imported audio' }); return; }
    if (type === 'video') { get().addObject('video', { video: { src: url }, name: 'Video Layer' }); return; }
    if (type === 'model') { get().addObject('model', { model: { src: url }, name: '3D Model' }); return; }
    get().addObject('image', { image: { src: url }, name: 'Image Layer' });
  },

  // -------------------------------------------------------------------------
  // audio
  // -------------------------------------------------------------------------
  async refreshAnalysis() {
    const audio = get().project.audio;
    if (!audio?.src) { set({ analysis: null, analysisError: null, analysisLoading: false }); return null; }
    set({ analysisLoading: true, analysisError: null });
    try {
      const analysis = await loadAudioAnalysis(audio.src);
      set({ analysis, analysisLoading: false });
      return analysis;
    } catch (error) {
      set({ analysis: null, analysisLoading: false, analysisError: error.message });
      return null;
    }
  },
  refreshAnalysisIfNeeded() {
    const audio = get().project.audio;
    const analysis = get().analysis;
    if (!audio?.src) { if (analysis) set({ analysis: null }); return; }
    if (analysis?.url !== audio.src) get().refreshAnalysis();
  },
  setAudio(audio) {
    get().pushHistory('Set audio track');
    const next = cloneProject(get().project);
    next.audio = {
      name: audio.name || 'Audio Track',
      src: audio.src,
      duration: Number(audio.duration) || 0,
      trimStart: 0,
      trimEnd: 0,
      volume: 0.9,
      muted: false,
      loop: true,
    };
    set({ project: next, dirty: true });
    audioPlayback.setProject(next.audio);
    get().refreshAnalysis();
    get().toast(`Audio track set: ${next.audio.name}`, 'success');
  },
  removeAudio() {
    get().updateProject((p) => { p.audio = null; }, { history: true, label: 'Remove audio' });
    audioPlayback.stop();
    set({ analysis: null });
  },
  updateAudioField(field, value, { history = false } = {}) {
    if (history) get().pushHistory('Edit audio');
    const next = cloneProject(get().project);
    if (!next.audio) return;
    next.audio[field] = value;
    set({ project: next, dirty: true });
  },
  async addSfx(clip = {}) {
    if (!clip.src) throw new Error('A sound-effect file is required.');
    const duration = Number(clip.duration) || await audioDuration(clip.src) || 1;
    get().pushHistory('Add sound effect');
    const next = cloneProject(get().project);
    const entry = {
      id: uid('sfx'),
      name: clip.name || 'Sound effect',
      src: clip.src,
      start: Math.max(0, Number(clip.start) || 0),
      duration: Math.max(0.01, duration),
      trimStart: 0,
      trimEnd: 0,
      volume: Number.isFinite(Number(clip.volume)) ? Number(clip.volume) : 0.9,
      muted: false,
      loop: false,
      ...clip,
      duration: Math.max(0.01, Number(clip.duration) || duration),
    };
    next.sfx = [...(next.sfx || []), entry];
    set({ project: next, dirty: true });
    return entry;
  },
  updateSfx(id, patch, { history = false } = {}) {
    if (history) get().pushHistory('Edit sound effect');
    const next = cloneProject(get().project);
    next.sfx = (next.sfx || []).map((clip) => (clip.id === id ? { ...clip, ...patch } : clip));
    set({ project: next, dirty: true });
  },
  removeSfx(id) {
    get().updateProject((p) => { p.sfx = (p.sfx || []).filter((clip) => clip.id !== id); }, { history: true, label: 'Remove sound effect' });
    sfxPlayback.sync(get().time, get().project.sfx, false);
  },
  clearSfx() {
    get().updateProject((p) => { p.sfx = []; }, { history: true, label: 'Clear sound effects' });
    sfxPlayback.dispose();
  },
  addAudioMap(targetId, mapping = {}) {
    get().pushHistory('Add audio mapping');
    const next = cloneProject(get().project);
    const entry = {
      id: uid('am'), band: 'bass', prop: 'appearance.glow', mode: 'add', min: 0, max: 1,
      sensitivity: 1.2, smoothing: 0.3, attack: 0.02, release: 0.18, threshold: 0.15, curve: 1.2,
      ...mapping,
    };
    if (targetId === '__camera') {
      next.camera.audioMap = [...(next.camera.audioMap || []), entry];
    } else {
      const obj = next.objects.find((o) => o.id === targetId);
      if (!obj) return;
      obj.audioMap = [...(obj.audioMap || []), entry];
    }
    set({ project: next, dirty: true });
    return entry;
  },
  updateAudioMap(targetId, mappingId, patch) {
    const next = cloneProject(get().project);
    const target = targetId === '__camera' ? next.camera : next.objects.find((o) => o.id === targetId);
    if (!target) return;
    target.audioMap = (target.audioMap || []).map((m) => (m.id === mappingId ? { ...m, ...patch } : m));
    set({ project: next, dirty: true });
  },
  removeAudioMap(targetId, mappingId) {
    get().updateProject((p) => {
      const target = targetId === '__camera' ? p.camera : p.objects.find((o) => o.id === targetId);
      if (target) target.audioMap = (target.audioMap || []).filter((m) => m.id !== mappingId);
    }, { history: true, label: 'Remove audio mapping' });
  },
  connectAudioBand(band = 'bass', prop = 'appearance.glow') {
    const targetId = get().selectedId || '__camera';
    get().addAudioMap(targetId, { band, prop, max: prop.includes('scale') ? 0.25 : prop.includes('position') ? 0.2 : 1.4 });
    get().toast(`${band} → ${prop.split('.').slice(-1)[0]} connected.`);
  },

  // -------------------------------------------------------------------------
  // playback
  // -------------------------------------------------------------------------
  setTime(value) {
    const duration = get().project.duration;
    const time = Math.max(0, Math.min(duration, Number(value) || 0));
    set({ time });
  },
  setPlaying(playing) {
    set({ playing });
    if (!playing) audioPlayback.pause();
    else audioPlayback.setProject(get().project.audio);
  },
  togglePlay() { get().setPlaying(!get().playing); },
  stop() { set({ playing: false, time: 0 }); audioPlayback.stop(); },
  stepFrame(delta) {
    const { project, time } = get();
    const frame = Math.round(time * project.fps) + delta;
    set({ time: Math.max(0, Math.min(project.duration, frame / project.fps)) });
  },
  goStart() { set({ time: 0 }); },
  goEnd() { set({ time: get().project.duration }); },
  setLoop(loop) { set({ loop }); },
  setSpeed(speed) { set({ speed: Math.max(0.1, Math.min(4, speed)) }); },
  setDuration(duration) {
    const d = Math.max(0.5, Math.min(3600, Number(duration) || 10));
    get().updateProject((p) => { p.duration = d; }, { history: true, label: 'Change duration' });
    if (get().time > d) set({ time: d });
  },

  // -------------------------------------------------------------------------
  // project lifecycle
  // -------------------------------------------------------------------------
  openProjectData(project, meta = {}) {
    const normalized = normalizeProject(project);
    if (openingTimer) clearTimeout(openingTimer);
    set({ openingProject: true, openingName: normalized.name || '' });
    openingTimer = setTimeout(() => set({ openingProject: false, openingName: '' }), 1600);
    set({
      project: normalized,
      projectId: meta.id || null,
      serverId: meta.serverId || null,
      dirty: Boolean(meta.dirty),
      selectedId: null,
      selectedIds: [],
      time: 0,
      playing: false,
      undoStack: [],
      redoStack: [],
      autosave: null,
    });
    audioPlayback.stop();
    get().refreshAnalysis();
    if (meta.addRecent !== false) addRecent({ id: meta.id || `recent_${Date.now()}`, serverId: meta.serverId || null, name: normalized.name, thumbnail: meta.thumbnail || null, updatedAt: new Date().toISOString() });
    set({ recent: listRecent() });
  },
  newProject() {
    set({ playing: false, time: 0 });
    get().openProjectData(blankScene('Untitled Motion'), { id: null, dirty: true, addRecent: false });
    set({ dirty: true });
    get().toast('New project created.', 'success');
  },
  saveProject({ asNew = false, name } = {}) {
    const { project, projectId, serverId } = get();
    const data = { ...project };
    if (name) data.name = String(name).slice(0, 80);
    try {
      const entry = saveLocalProject(data, { id: asNew ? null : projectId, serverId });
      set({ project: data, projectId: entry.id, dirty: false, localProjects: listLocalProjects(), recent: listRecent() });
      clearAutosave();
      get().toast(`Saved to this browser · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`, 'success');
      return entry;
    } catch (error) {
      get().toast(error.message, 'error');
      return null;
    }
  },
  saveProjectAs(name) {
    return get().saveProject({ asNew: true, name });
  },
  openLocal(id) {
    const entry = loadLocalProject(id);
    if (!entry) { get().toast('Local project not found.', 'error'); return; }
    get().openProjectData(entry.data, { id: entry.id, serverId: entry.serverId, thumbnail: entry.thumbnail });
    get().setModal('open', false);
    get().toast(`Opened ${entry.name}.`);
  },
  deleteLocal(id) {
    deleteLocalProject(id);
    set({ localProjects: listLocalProjects(), recent: listRecent() });
  },
  async openServerProject(id, { countView = false } = {}) {
    set({ openingProject: true, openingName: '' });
    if (openingTimer) clearTimeout(openingTimer);
    openingTimer = setTimeout(() => set({ openingProject: false, openingName: '' }), 9000);
    if (countView) {
      try { await api.post(`/api/projects/${id}/view`, {}); } catch { /* non blocking */ }
    }
    try {
      const { project } = await api.get(`/api/projects/${id}`);
      if (!project?.data) throw new Error('This project has no scene data.');
      get().openProjectData(project.data, { serverId: project.id, thumbnail: project.thumbnail, dirty: false });
      return project;
    } catch (error) {
      if (openingTimer) clearTimeout(openingTimer);
      set({ openingProject: false, openingName: '' });
      throw error;
    }
  },
  refreshLibrary() {
    set({ localProjects: listLocalProjects(), recent: listRecent(), assets: listAssets(), customTemplates: listCustomTemplates() });
  },
  autosaveNow() {
    const { project, projectId, serverId, dirty } = get();
    if (!dirty) return;
    saveAutosave(project, { projectId, serverId });
    set({ autosave: getAutosave() });
  },
  recoverAutosave() {
    const auto = get().autosave || getAutosave();
    if (!auto?.project) return;
    get().openProjectData(auto.project, { id: auto.projectId, serverId: auto.serverId, dirty: true });
    set({ autosave: null });
    get().toast('Autosave recovered.', 'success');
  },
  discardAutosave() {
    clearAutosave();
    set({ autosave: null });
  },
  async uploadMedia(file, kind = 'image') {
    const saved = await api.upload(file);
    const asset = persistAsset({ name: saved.name, url: saved.url, mime: saved.mime, size: saved.size, type: kind });
    set({ assets: listAssets() });
    return asset;
  },
  async importFont(file) {
    const saved = await api.upload(file);
    const family = (saved.name || 'Custom Font').replace(/\.(ttf|otf|woff2?|json)$/i, '').replace(/[^\w ]/g, '').trim() || 'Custom Font';
    try {
      const face = new FontFace(family, `url(${saved.url})`);
      await face.load();
      document.fonts.add(face);
    } catch { /* 3D only font */ }
    const font = { name: family, family, url: saved.url, type: /\.json$/i.test(saved.name) ? 'typeface' : 'ttf' };
    get().updateProject((p) => { p.fonts = [...(p.fonts || []), font]; }, { history: true, label: 'Import font' });
    get().toast(`Font imported: ${family}`, 'success');
    return font;
  },
  removeFont(family) {
    get().updateProject((p) => { p.fonts = (p.fonts || []).filter((f) => f.family !== family); }, { history: true, label: 'Remove font' });
  },
  saveAsTemplate(name, category) {
    const { project } = get();
    const entry = saveCustomTemplate({ name: name || project.name, category: category || 'Custom', data: clone(project), thumbnail: null });
    set({ customTemplates: listCustomTemplates() });
    get().toast('Saved to your templates.', 'success');
    return entry;
  },
  async openTemplate(templateId) {
    const builtin = TEMPLATES.find((t) => t.id === templateId);
    if (builtin) {
      const project = await get().openServerProject(builtin.id, { countView: false });
      set({ projectId: null, serverId: null, dirty: true });
      get().toast(`Template loaded: ${builtin.name}. Save As to keep your version.`);
      return;
    }
    const custom = get().customTemplates.find((t) => t.id === templateId);
    if (custom) {
      get().openProjectData(custom.data, { dirty: true });
      get().toast(`Template loaded: ${custom.name}.`);
    }
  },
  deleteTemplate(id) {
    deleteCustomTemplate(id);
    set({ customTemplates: listCustomTemplates() });
  },
  removeUploadedAsset(id) {
    persistRemoveAsset(id);
    set({ assets: listAssets() });
  },
  setServerId(serverId) { set({ serverId, dirty: false }); },

  // -------------------------------------------------------------------------
  // AI
  // -------------------------------------------------------------------------
  applyAIPlan(plan) {
    const theme = plan.themeValues || MATERIALS.find((m) => m.id === 'gold').appearance;
    const project = createProject({
      name: plan.name || 'AI Scene',
      duration: Math.max(4, Math.min(30, plan.duration || 10)),
      meta: { category: 'AI Generated', tags: ['ai', plan.theme].filter(Boolean) },
    });
    const accent = plan.accent || theme.accent || '#22d3ee';
    const secondary = plan.secondary || theme.secondary || '#f5a524';
    if (plan.background === 'transparent') {
      project.background = { ...project.background, type: 'transparent', color: '#05070b', color2: '#05070b', fog: { enabled: false } };
    } else if (plan.background === 'city') {
      project.background = { ...project.background, type: 'image', image: '/media/city-bg.svg', color: '#04070b', color2: '#0c1a22' };
    } else if (plan.background === 'floral') {
      project.background = { ...project.background, type: 'image', image: '/media/floral-bg.svg', color: '#120a10', color2: '#23141b' };
    } else if (plan.background === 'grid') {
      project.background = { ...project.background, type: 'image', image: '/media/grid-bg.svg', color: '#03070b', color2: '#0b1a22' };
    } else {
      project.background = { ...project.background, type: 'gradient', color: '#04070a', color2: accent + '22' };
    }
    project.effects.bloom = { enabled: true, strength: plan.cinematic ? 0.9 : 0.65, radius: 0.7, threshold: 0.62 };
    project.effects.vignette = { enabled: true, amount: 0.55 };
    project.effects.chromatic = { enabled: plan.cinematic, amount: 0.0012 };
    project.effects.grade = { enabled: plan.cinematic, contrast: 1.06, saturation: 0.98, temperature: 0.04 };

    const objects = [];
    const title = createTextObject('text3d', {
      name: 'AI Title', content: plan.title || 'VIDNIMATOR', transform: { position: [0, 1.9, 0.2], rotation: [-0.03, -0.12, 0] },
      text: { size: String(plan.title || '').length > 11 ? 0.78 : 1.05, extrude: 0.3, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.05 },
    });
    title.appearance = { ...title.appearance, color: theme.color || '#f7c96b', metalness: theme.metalness ?? 0.9, roughness: theme.roughness ?? 0.2, emissive: theme.emissive || '#000000', emissiveIntensity: theme.emissiveIntensity ?? 0.4, glow: theme.glow ?? 0.3 };
    title.material.preset = theme.material || 'gold';
    title.tracks['transform.rotation.y'] = [{ t: 0, v: -0.2, ease: 'easeInOut' }, { t: project.duration * 0.5, v: 0.12 }, { t: project.duration, v: -0.06 }];
    title.tracks['transform.position.y'] = [{ t: 0, v: 1.85 }, { t: project.duration / 2, v: 2.02 }, { t: project.duration, v: 1.88 }];
    title.tracks['appearance.opacity'] = [{ t: 0, v: 0, ease: 'easeOut' }, { t: 1.2, v: 1 }];
    title.tracks['transform.scale.x'] = [{ t: 0, v: 0.7, ease: 'easeOut' }, { t: 1.2, v: 1.02, ease: 'easeOut' }, { t: 2, v: 1 }];
    title.tracks['transform.scale.y'] = [{ t: 0, v: 0.7, ease: 'easeOut' }, { t: 1.2, v: 1.02, ease: 'easeOut' }, { t: 2, v: 1 }];
    objects.push(title);

    const subtitle = createTextObject('text2d', {
      name: 'AI Subtitle', content: plan.subtitle || 'MOTION DESIGNED BY VIDNIMATOR',
      transform: { position: [0, 1.15, 0.5] },
      text: { size: 0.17, weight: 500, letterSpacing: 0.3 },
      appearance: { color: '#e9fbff', emissive: accent, emissiveIntensity: 0.4, glow: 0.25, unlit: true },
    });
    subtitle.tracks['appearance.opacity'] = [{ t: 0.5, v: 0, ease: 'easeOut' }, { t: 1.4, v: 1 }];
    objects.push(subtitle);

    const extras = new Set(plan.extras || []);
    if (extras.has('halo') || plan.theme === 'chrome' || plan.theme === 'holographic') {
      const halo = createObject('shape', {
        name: 'Halo', shape: { kind: 'torus' },
        transform: { position: [0, 1.8, -2.2], rotation: [0.1, 0.2, 0], scale: [2.6, 2.6, 2.6] },
        appearance: { color: '#adc8da', metalness: 1, roughness: 0.08, emissive: accent, emissiveIntensity: 0.5, glow: 0.5 },
        material: { preset: 'chrome' },
      });
      halo.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: project.duration, v: Math.PI * 2, ease: 'linear' }];
      halo.tracks['transform.rotation.z'] = [{ t: 0, v: 0.15, ease: 'linear' }, { t: project.duration, v: 0.15 + Math.PI, ease: 'linear' }];
      objects.push(halo);
    }
    if (extras.has('floor')) {
      objects.push(createObject('shape', {
        name: 'Reflective Floor', shape: { kind: 'plane' },
        transform: { position: [0, -1.2, -1], rotation: [-Math.PI / 2, 0, 0], scale: [24, 24, 1] },
        appearance: { color: '#070b0f', metalness: 0.95, roughness: 0.2 },
      }));
    }
    if (extras.has('speakers')) {
      for (let i = 0; i < 2; i++) {
        const g = createObject('group', { name: `Speaker Stack ${i + 1}`, transform: { position: [i ? 3.2 : -3.2, -0.2, 0], rotation: [0, i ? -0.3 : 0.3, 0] } });
        g.audioMap.push({ id: uid('am'), band: 'bass', prop: 'transform.scale.y', mode: 'add', min: 0, max: 0.14, sensitivity: 1.5, smoothing: 0.25, attack: 0.01, release: 0.15, threshold: 0.16, curve: 1.3 });
        const cab = createObject('shape', { name: 'Cabinet', parentId: g.id, shape: { kind: 'cube' }, transform: { position: [0, 1.05, 0], scale: [1.15, 2.05, 0.8] }, appearance: { color: '#0b0f14', metalness: 0.5, roughness: 0.5 } });
        const w = createObject('shape', { name: 'Woofer', parentId: g.id, shape: { kind: 'cylinder' }, transform: { position: [0, 0.9, 0.42], rotation: [Math.PI / 2, 0, 0], scale: [0.46, 0.3, 0.46] }, appearance: { color: '#05080b', emissive: accent, emissiveIntensity: 0.7, metalness: 0.4, roughness: 0.5, glow: 0.4 } });
        objects.push(g, cab, w);
      }
    }
    if (extras.has('bars')) {
      for (let i = 0; i < 14; i++) {
        const centered = Math.abs(i - 6.5) / 6.5;
        const band = centered < 0.35 ? 'bass' : centered < 0.7 ? 'mid' : 'treble';
        const bar = createObject('shape', {
          name: `Bar ${i + 1}`, shape: { kind: 'cube' },
          transform: { position: [(i - 6.5) * 0.58, -1.15, 0], scale: [0.34, 0.5, 0.34] },
          appearance: { color: '#071014', emissive: i % 2 ? accent : secondary, emissiveIntensity: 1.6, metalness: 0.8, roughness: 0.25, glow: 0.9 },
        });
        bar.audioMap.push({ id: uid('am'), band, prop: 'transform.scale.y', mode: 'add', min: 0, max: 3, sensitivity: 1.7, smoothing: 0.2, attack: 0.01, release: 0.14, threshold: 0.2, curve: 1.4 });
        objects.push(bar);
      }
    }
    if (extras.has('logo')) {
      objects.push(createObject('image', { name: 'Logo', image: { src: '/media/rtbrt-logo.svg' }, transform: { position: [0, 1.9, 0.2], scale: [4.2, 1.4, 1] }, appearance: { unlit: true, glow: 0.3, emissive: accent, emissiveIntensity: 0.3 } }));
    }
    if (extras.has('particles') || plan.cinematic || plan.reactive) {
      const particles = createParticleSystem(plan.theme === 'fire' ? 'fire' : plan.theme === 'wedding' ? 'dust' : 'energy', { position: [0, 1.5, 0] });
      particles.particles.color = accent;
      particles.particles.color2 = secondary;
      objects.push(particles);
    }

    const key = createLight('point', { name: 'AI Key Light', color: accent, intensity: 120, position: [-4, 4.5, 3.5] });
    const rim = createLight('point', { name: 'AI Rim Light', color: secondary, intensity: 90, position: [4, 3, 2] });
    const top = createLight('spot', { name: 'AI Top Light', color: '#ffffff', intensity: 100, position: [0, 6, 1.5] });
    objects.push(key, rim, top);

    project.objects = objects;

    const camel = plan.cameraMove || 'pushin';
    const duration = project.duration;
    if (camel === 'flyby') {
      project.camera.position = [-8, 1.3, 9.5];
      project.camera.target = [0, 1.2, 0];
      project.camera.tracks = {
        'camera.position.x': [{ t: 0, v: -8.5 }, { t: duration * 0.4, v: 2.4 }, { t: duration * 0.72, v: 7.2 }, { t: duration, v: 1.2 }],
        'camera.position.z': [{ t: 0, v: 9.5 }, { t: duration * 0.4, v: 5.2 }, { t: duration * 0.72, v: 8.4 }, { t: duration, v: 3.6 }],
        'camera.target.x': [{ t: 0, v: 0 }, { t: duration * 0.5, v: 0.4 }, { t: duration, v: 0 }],
      };
    } else if (camel === 'orbit') {
      project.camera.position = [0, 2.2, 9];
      project.camera.tracks = {
        'camera.position.x': [{ t: 0, v: -3.2 }, { t: duration / 2, v: 3.2 }, { t: duration, v: -3.2 }],
        'camera.position.z': [{ t: 0, v: 8.2 }, { t: duration / 2, v: 5.4 }, { t: duration, v: 8.2 }],
      };
    } else if (camel === 'pullout') {
      project.camera.position = [0, 2.2, 6.5];
      project.camera.tracks = { 'camera.position.z': [{ t: 0, v: 6.2 }, { t: duration, v: 10.5 }] };
    } else if (camel === 'shake') {
      project.camera.position = [0, 2.2, 8.5];
      project.camera.audioMap = [{ id: uid('am'), band: 'volume', prop: 'camera.position.y', mode: 'add', min: 0, max: 0.07, sensitivity: 1.4, smoothing: 0.25, attack: 0.01, release: 0.14, threshold: 0.1, curve: 1.2 }];
    } else {
      project.camera.position = [0, 2.5, 11];
      project.camera.tracks = {
        'camera.position.z': [{ t: 0, v: 11.5, ease: 'easeOut' }, { t: Math.min(2.6, duration * 0.3), v: 7.8 }],
        'camera.position.y': [{ t: 0, v: 3.1 }, { t: Math.min(2.6, duration * 0.3), v: 1.9 }],
      };
    }

    if (plan.reactive) {
      project.audio = { name: 'Pulse Demo (120 BPM)', src: '/audio/pulse-demo.wav', duration: 10, trimStart: 0, trimEnd: 0, volume: 0.8, muted: false, loop: true };
      title.audioMap.push({ id: uid('am'), band: 'bass', prop: 'transform.scale.y', mode: 'add', min: 0, max: 0.06, sensitivity: 1.3, smoothing: 0.3, attack: 0.02, release: 0.16, threshold: 0.2, curve: 1.3 });
      title.audioMap.push({ id: uid('am'), band: 'treble', prop: 'appearance.glow', mode: 'add', min: 0, max: 1.5, sensitivity: 1.4, smoothing: 0.3, attack: 0.01, release: 0.18, threshold: 0.2, curve: 1.5 });
      subtitle.audioMap.push({ id: uid('am'), band: 'mid', prop: 'appearance.opacity', mode: 'add', min: 0, max: 0.2, sensitivity: 1.2, smoothing: 0.3, attack: 0.02, release: 0.2, threshold: 0.2, curve: 1.2 });
    }

    get().openProjectData(project, { dirty: true });
    set({ analysis: null });
    if (project.audio) get().refreshAnalysis();
    get().setModal('ai', false);
    get().toast(`AI scene generated${plan.source?.startsWith('local') ? ' with the built-in planner' : ' with ' + (get().ai?.model || 'AI')}.`, 'success');
    return project;
  },

  applyAIIntents(intents, message) {
    if (!Array.isArray(intents) || !intents.length) return;
    get().pushHistory('AI edit');
    const next = cloneProject(get().project);
    const selected = next.objects.find((o) => o.id === get().selectedId);
    let applied = 0;
    const targetObjects = (target) => {
      if (target === 'selected') return selected ? [selected] : [];
      if (target === 'allText') return next.objects.filter((o) => o.type === 'text3d' || o.type === 'text2d');
      if (target === 'light') return next.objects.filter((o) => o.type === 'light');
      return [];
    };

    for (const intent of intents) {
      try {
        if (intent.type === 'set') {
          if (intent.target === 'camera' || String(intent.path).startsWith('camera.')) {
            const path = String(intent.path).startsWith('camera.') ? intent.path.slice(7) : intent.path;
            setPath(next.camera, path, intent.value);
            applied++;
          } else if (intent.target === 'project') {
            if (String(intent.path).startsWith('effects.')) setPath(next.effects, intent.path.slice(8), intent.value);
            else setPath(next, intent.path, intent.value);
            applied++;
          } else {
            for (const obj of targetObjects(intent.target || 'selected')) {
              setPath(obj, intent.path, intent.value);
              applied++;
            }
          }
        } else if (intent.type === 'keyframe') {
          const dur = Math.max(0.1, Number(intent.duration) || 2);
          const start = Math.max(0, Number(intent.start) || 0);
          const ease = intent.ease || 'easeInOut';
          if (intent.target === 'camera' || String(intent.path).startsWith('camera.')) {
            let path = String(intent.path).startsWith('camera.') ? intent.path : `camera.${intent.path}`;
            const base = propertyValue({ camera: next.camera }, path, start, get().analysis);
            const from = Number.isFinite(Number(intent.from)) ? Number(intent.from) : base;
            const to = Number.isFinite(Number(intent.to)) ? Number(intent.to) : base;
            next.camera.tracks = next.camera.tracks || {};
            next.camera.tracks[path] = sortKeys([
              ...(next.camera.tracks[path] || []).filter((k) => k.t < start - 0.001 || k.t > start + dur + 0.001),
              { t: start, v: from, ease },
              { t: start + dur, v: to, ease },
            ]);
            applied++;
          } else {
            for (const obj of targetObjects(intent.target || 'selected')) {
              const base = propertyValue(obj, intent.path, start, get().analysis);
              const from = Number.isFinite(Number(intent.from)) ? Number(intent.from) : base;
              const to = Number.isFinite(Number(intent.to)) ? Number(intent.to) : base;
              obj.tracks = obj.tracks || {};
              obj.tracks[intent.path] = sortKeys([
                ...(obj.tracks[intent.path] || []).filter((k) => k.t < start - 0.001 || k.t > start + dur + 0.001),
                { t: start, v: from, ease },
                { t: start + dur, v: to, ease },
              ]);
              applied++;
            }
          }
        } else if (intent.type === 'audioMap') {
          const mapping = { id: uid('am'), band: intent.band || 'bass', prop: intent.prop || 'appearance.glow', mode: intent.mode || 'add', min: intent.min ?? 0, max: intent.max ?? 1, sensitivity: intent.sensitivity ?? 1.2, smoothing: 0.3, attack: 0.02, release: 0.18, threshold: intent.threshold ?? 0.15, curve: 1.2 };
          if (intent.target === 'camera') {
            next.camera.audioMap = [...(next.camera.audioMap || []), mapping];
          } else {
            for (const obj of targetObjects(intent.target || 'selected')) obj.audioMap = [...(obj.audioMap || []), mapping];
          }
          applied++;
        } else if (intent.type === 'addObject') {
          const accent = next.objects.find((o) => o.type === 'text3d')?.appearance?.emissive || '#22d3ee';
          if (intent.object === 'particles') {
            const p = createParticleSystem('energy', { position: [0, 1.5, 0] });
            p.particles.color = accent;
            next.objects.push(p);
          } else if (intent.object === 'halo') {
            next.objects.push(createObject('shape', { name: 'Halo', shape: { kind: 'torus' }, transform: { position: [0, 1.8, -2], scale: [2.4, 2.4, 2.4] }, appearance: { metalness: 1, roughness: 0.1, emissive: accent, emissiveIntensity: 0.5, glow: 0.5 } }));
          } else if (intent.object === 'floor') {
            next.objects.push(createObject('shape', { name: 'Floor', shape: { kind: 'plane' }, transform: { position: [0, -1.2, -1], rotation: [-Math.PI / 2, 0, 0], scale: [24, 24, 1] }, appearance: { color: '#070b0f', metalness: 0.9, roughness: 0.2 } }));
          } else if (intent.object === 'light') {
            next.objects.push(createLight('point', { name: 'AI Light', color: accent, intensity: 100, position: [3, 4, 3] }));
          }
          applied++;
        } else if (intent.type === 'effect') {
          const map = { bloom: 'bloom', chromatic: 'chromatic', vignette: 'vignette', grain: 'grain', distortion: 'distortion', lensFlare: 'lensFlare', cinematicGrade: 'grade', grade: 'grade', dof: 'dof', motionBlur: 'motionBlur' };
          const field = map[intent.name];
          if (field) {
            next.effects[field] = { ...(next.effects[field] || {}), enabled: intent.enabled !== false };
            if (Number.isFinite(Number(intent.value))) {
              const key = field === 'bloom' ? 'strength' : field === 'chromatic' ? 'amount' : field === 'vignette' ? 'amount' : field === 'grain' ? 'amount' : field === 'distortion' ? 'amount' : field === 'grade' ? 'contrast' : field === 'lensFlare' ? 'intensity' : 'amount';
              next.effects[field][key] = Number(intent.value);
            }
            applied++;
          }
        } else if (intent.type === 'cameraMove') {
          next.camera = makeCameraPreset(intent.move || 'pushin', next.camera, Number(intent.duration) || next.duration);
          applied++;
        } else if (intent.type === 'preset') {
          const matName = { goldMaterial: 'gold', chromeMaterial: 'chrome', neonMaterial: 'neon', holographicMaterial: 'holographic', glassMaterial: 'glass' }[intent.name];
          if (matName) {
            for (const obj of targetObjects('selected')) applyMaterial(obj, matName);
            const idx = next.objects.indexOf(selected);
            if (idx >= 0) next.objects[idx] = applyMaterial(next.objects[idx], matName);
          } else {
            const preset = ANIMATION_PRESETS.find((p) => p.id === intent.name);
            if (preset) {
              const targets = targetObjects('selected');
              for (const obj of targets) preset.apply(obj, next, { applyCameraPreset: (move, dur) => { next.camera = makeCameraPreset(move, next.camera, dur || next.duration); } });
            }
          }
          applied++;
        }
      } catch (error) {
        console.warn('[AI intent]', intent, error);
      }
    }
    set({ project: next, dirty: true });
    get().refreshAnalysisIfNeeded();
    get().toast(message || `AI applied ${applied} change${applied === 1 ? '' : 's'}.`, 'success');
  },

  // -------------------------------------------------------------------------
  // export state
  // -------------------------------------------------------------------------
  setExporting(exporting, session = null) {
    set({ exporting, exportSession: session });
  },
  async buildExportAudio(startTime, duration) {
    const { project } = get();
    const audio = project.audio;
    const sfx = (project.sfx || []).filter((clip) => clip.src && !clip.muted);
    if (!audio?.src && !sfx.length) return null;
    const buffer = await renderMixForExport(audio, sfx, { start: startTime, duration });
    return new Blob([buffer], { type: 'audio/wav' });
  },
}));

export const selectSelected = (state) => {
  if (!state.selectedId) return null;
  return state.project.objects.find((o) => o.id === state.selectedId) || null;
};

export const selectObjectState = (state) => {
  const obj = selectSelected(state);
  return obj ? computeObjectState(obj, state.time, state.analysis) : null;
};

export const selectTracks = (state) => {
  if (state.selectedId === '__camera') {
    return state.project.camera.tracks || {};
  }
  const obj = state.project.objects.find((o) => o.id === state.selectedId);
  return obj?.tracks || {};
};
