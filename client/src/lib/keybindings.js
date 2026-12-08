// Editable keyboard shortcuts. Bindings are stored as strings like
// "ctrl+z", "space", "arrowleft", "w", "delete" so they can be captured
// directly from a keydown event and persisted to localStorage.

export const KEYBINDING_ACTIONS = [
  // id, label, category, default
  ['playPause', 'Play / pause', 'Playback', 'space'],
  ['stepBack', 'Previous frame', 'Playback', 'arrowleft'],
  ['stepForward', 'Next frame', 'Playback', 'arrowright'],
  ['goStart', 'Go to first frame', 'Playback', 'home'],
  ['goEnd', 'Go to last frame', 'Playback', 'end'],
  ['toggleLoop', 'Toggle loop playback', 'Playback', 'l'],
  ['deleteSelected', 'Delete selection', 'Editing', 'delete'],
  ['addKeyframe', 'Add keyframe at playhead', 'Editing', 'k'],
  ['focusSelected', 'Focus selected layer', 'Viewport', 'f'],
  ['toggleGrid', 'Toggle grid', 'Viewport', 'g'],
  ['toggleAxes', 'Toggle axes', 'Viewport', 'x'],
  ['gizmoMove', 'Move gizmo', 'Viewport', 'w'],
  ['gizmoRotate', 'Rotate gizmo', 'Viewport', 'e'],
  ['gizmoScale', 'Scale gizmo', 'Viewport', 'r'],
  ['save', 'Save project', 'Project', 'ctrl+s'],
  ['saveAs', 'Save project as', 'Project', 'ctrl+shift+s'],
  ['open', 'Open project', 'Project', 'ctrl+o'],
  ['newProject', 'New project', 'Project', 'ctrl+n'],
  ['export', 'Export video', 'Project', 'ctrl+e'],
  ['undo', 'Undo', 'Project', 'ctrl+z'],
  ['redo', 'Redo', 'Project', 'ctrl+y'],
  ['duplicate', 'Duplicate selection', 'Editing', 'ctrl+d'],
  ['selectAll', 'Select all layers', 'Editing', 'ctrl+a'],
  ['group', 'Group selection', 'Editing', 'ctrl+g'],
  ['shortcutsHelp', 'Show shortcuts', 'Project', '?'],
];

export const DEFAULT_KEYBINDINGS = Object.fromEntries(
  KEYBINDING_ACTIONS.map(([id, , , def]) => [id, def]),
);

const STORAGE_KEY = 'vidnimator.keybindings.v1';

export function normalizeKeyName(key) {
  if (!key) return '';
  if (key === ' ') return 'space';
  if (key === 'Spacebar') return 'space';
  return String(key).toLowerCase();
}

export function bindingFromEvent(event) {
  const parts = [];
  if (event.ctrlKey || event.metaKey) parts.push('ctrl');
  if (event.shiftKey) parts.push('shift');
  if (event.altKey) parts.push('alt');
  parts.push(normalizeKeyName(event.key));
  return parts.join('+');
}

export function formatBinding(binding) {
  if (!binding) return '—';
  return binding
    .split('+')
    .map((part) => {
      if (part === 'ctrl') return 'Ctrl';
      if (part === 'shift') return 'Shift';
      if (part === 'alt') return 'Alt';
      if (part === 'space') return 'Space';
      if (part === 'arrowleft') return '←';
      if (part === 'arrowright') return '→';
      if (part === 'arrowup') return '↑';
      if (part === 'arrowdown') return '↓';
      if (part === 'home') return 'Home';
      if (part === 'end') return 'End';
      if (part === 'delete') return 'Delete';
      if (part === 'backspace') return 'Backspace';
      if (part.length === 1) return part.toUpperCase();
      return part;
    })
    .join(' + ');
}

export function eventMatchesBinding(event, binding) {
  if (!binding) return false;
  if (binding === '?' && event.key === '?') return true;
  return bindingFromEvent(event) === binding;
}

export function loadKeybindings() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_KEYBINDINGS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULT_KEYBINDINGS, ...(parsed && typeof parsed === 'object' ? parsed : {}) };
  } catch {
    return { ...DEFAULT_KEYBINDINGS };
  }
}

export function saveKeybindings(bindings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(bindings));
  } catch { /* storage unavailable */ }
}
