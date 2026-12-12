import { getPath } from './model.js';

// ---------------------------------------------------------------------------
// Keyframe interpolation
// ---------------------------------------------------------------------------
const EASE_BEZIER = {
  linear: [0, 0, 1, 1],
  easeIn: [0.42, 0, 1, 1],
  easeOut: [0, 0, 0.58, 1],
  easeInOut: [0.42, 0, 0.58, 1],
};

function cubicBezier(x1, y1, x2, y2) {
  const ax = 3 * x1 - 3 * x2 + 1;
  const bx = 3 * x2 - 6 * x1;
  const cx = 3 * x1;
  const ay = 3 * y1 - 3 * y2 + 1;
  const by = 3 * y2 - 6 * y1;
  const cy = 3 * y1;
  const sampleX = (t) => ((ax * t + bx) * t + cx) * t;
  const sampleY = (t) => ((ay * t + by) * t + cy) * t;
  const derivativeX = (t) => (3 * ax * t + 2 * bx) * t + cx;
  return (x) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let t = x;
    for (let i = 0; i < 5; i++) {
      const dx = sampleX(t) - x;
      const d = derivativeX(t);
      if (Math.abs(dx) < 1e-5 || Math.abs(d) < 1e-6) break;
      t -= dx / d;
    }
    return sampleY(Math.max(0, Math.min(1, t)));
  };
}

const bezierCache = new Map();
function easingFor(key) {
  if (!key) return cubicBezier(...EASE_BEZIER.linear);
  if (key.ease === 'bezier' && Array.isArray(key.bezier)) {
    const sig = key.bezier.join(',');
    if (!bezierCache.has(sig)) bezierCache.set(sig, cubicBezier(...key.bezier));
    return bezierCache.get(sig);
  }
  const bez = EASE_BEZIER[key.ease] || EASE_BEZIER.linear;
  const sig = bez.join(',');
  if (!bezierCache.has(sig)) bezierCache.set(sig, cubicBezier(...bez));
  return bezierCache.get(sig);
}

export function sortKeys(keys) {
  return [...keys].sort((a, b) => a.t - b.t);
}

export function evalTrack(keys, time) {
  if (!Array.isArray(keys) || !keys.length) return undefined;
  if (keys.length === 1) return Number(keys[0].v);
  const t = Math.max(0, Number(time) || 0);
  if (t <= keys[0].t) return Number(keys[0].v);
  if (t >= keys[keys.length - 1].t) return Number(keys[keys.length - 1].v);
  for (let i = 0; i < keys.length - 1; i++) {
    const a = keys[i];
    const b = keys[i + 1];
    if (t >= a.t && t <= b.t) {
      if (b.t - a.t < 1e-9 || a.ease === 'hold' || b.ease === 'hold' && a.ease !== 'hold') {
        if (a.ease === 'hold') return Number(a.v);
        if (b.ease === 'hold') return Number(b.v);
        return Number(a.v);
      }
      if (a.ease === 'hold') return Number(a.v);
      const u = (t - a.t) / (b.t - a.t);
      const eased = easingFor(a)(u);
      return Number(a.v) + (Number(b.v) - Number(a.v)) * eased;
    }
  }
  return Number(keys[keys.length - 1].v);
}

// ---------------------------------------------------------------------------
// Audio mapping
// ---------------------------------------------------------------------------
const BAND_KEYS = ['subBass', 'bass', 'lowMid', 'mid', 'highMid', 'treble', 'volume'];

function smoothBand(analysis, band, time, mapping) {
  const arr = analysis?.bands?.[band];
  if (!arr || !arr.length) return 0;
  const hop = analysis.hop || 1 / 120;
  const idx = Math.max(0, Math.min(arr.length - 1, Math.round((Number(time) || 0) / hop)));
  const radius = Math.max(0, Math.min(26, Math.round((Number(mapping.smoothing) || 0) * 8 + (Number(mapping.release) || 0) * 12 + (Number(mapping.attack) || 0) * 4)));
  if (radius === 0) return arr[idx] || 0;
  let sum = 0;
  let count = 0;
  for (let i = idx - radius; i <= idx + Math.max(0, Math.round(radius * 0.35)); i++) {
    if (i < 0 || i >= arr.length) continue;
    sum += arr[i];
    count++;
  }
  return count ? sum / count : 0;
}

export function evalAudioMap(mapping, analysis, time, base) {
  if (!mapping) return base;
  const raw = smoothBand(analysis, mapping.band, time, mapping);
  const threshold = Math.max(0, Number(mapping.threshold) || 0);
  const sensitivity = Number(mapping.sensitivity) || 1;
  const norm = Math.max(0.001, 1 - threshold);
  let shaped = Math.max(0, (raw - threshold) / norm) * sensitivity;
  shaped = Math.min(1, shaped);
  shaped = Math.pow(shaped, Math.max(0.1, Number(mapping.curve) || 1));
  const min = Number(mapping.min) || 0;
  const max = Number.isFinite(Number(mapping.max)) ? Number(mapping.max) : 1;
  const amount = min + (max - min) * shaped;
  const mode = mapping.mode || 'add';
  if (mode === 'set') return amount;
  if (mode === 'multiply') return base * (1 + amount);
  return Number(base || 0) + amount;
}

export function bandDisplay(analysis, time) {
  const out = {};
  for (const band of BAND_KEYS) out[band] = smoothBand(analysis, band, time, { smoothing: 0.18 });
  return out;
}

// ---------------------------------------------------------------------------
// Property evaluation
// ---------------------------------------------------------------------------
export function propertyValue(object, path, time, analysis) {
  let value = getPath(object, path);
  if (typeof value !== 'number') value = 0;
  const track = object?.tracks?.[path];
  if (Array.isArray(track) && track.length) {
    const v = evalTrack(track, time);
    if (Number.isFinite(v)) value = v;
  }
  if (Array.isArray(object?.audioMap) && analysis) {
    for (const mapping of object.audioMap) {
      const prop = mapping.prop || '';
      if (prop === path) value = evalAudioMap(mapping, analysis, time, value);
      else if (path.startsWith('transform.') && prop === path.replace('transform.', 'object.')) value = evalAudioMap(mapping, analysis, time, value);
    }
  }
  return value;
}

// Deterministic physics: integrates gravity/wind/velocity from t=0 with a
// fixed step, so preview scrubbing and frame-by-frame export agree exactly.
// The simulated position replaces the animated position while enabled; the
// start point is the object's animated position at t=0.
export function simulatePhysics(object, time, analysis) {
  const phys = object?.physics;
  if (!phys?.enabled || !(time > 0)) return null;
  const start = [0, 1, 2].map((i) => propertyValue(object, `transform.position.${'xyz'[i]}`, 0, analysis));
  const vel = [0, 1, 2].map((i) => Number(phys.velocity?.[i]) || 0);
  const wind = [0, 1, 2].map((i) => Number(phys.wind?.[i]) || 0);
  const gravity = Number(phys.gravity ?? 4.5);
  const bounce = Math.max(0, Math.min(1, Number(phys.bounce ?? 0.55)));
  const floorY = Number(phys.floorY ?? 0);
  const damping = Math.max(0, Number(phys.damping ?? 0.08));
  const dt = 1 / 120;
  const steps = Math.min(240000, Math.ceil(time / dt));
  const pos = [...start];
  const dampFactor = Math.exp(-damping * dt);
  for (let s = 0; s < steps; s++) {
    vel[0] = (vel[0] + wind[0] * dt) * dampFactor;
    vel[1] = (vel[1] + (wind[1] - gravity) * dt) * dampFactor;
    vel[2] = (vel[2] + wind[2] * dt) * dampFactor;
    pos[0] += vel[0] * dt;
    pos[1] += vel[1] * dt;
    pos[2] += vel[2] * dt;
    if (pos[1] < floorY) {
      pos[1] = floorY;
      if (Math.abs(vel[1]) < 0.08) vel[1] = 0;
      else vel[1] = -vel[1] * bounce;
      vel[0] *= 1 - bounce * 0.35;
      vel[2] *= 1 - bounce * 0.35;
    }
  }
  return pos;
}

function hashPhase(text) {
  let h = 7;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return ((h % 628) + 628) % 628 / 100;
}

// Deterministic shake: layered sines (no per-frame state), so preview,
// scrubbing and export all agree. Phase derives from the object id.
export function shakeOffsets(object, time) {
  const sh = object?.fx?.shake;
  if (!sh?.enabled) return null;
  const t = Math.max(0, Number(time) || 0);
  const inten = Math.max(0, Math.min(2, Number(sh.intensity ?? 0.12)));
  const freq = Math.max(0.5, Number(sh.frequency ?? 9));
  const rotAmp = Math.max(0, Number(sh.rotation ?? 2.5));
  const decay = Math.exp(-Math.max(0, Number(sh.decay ?? 0)) * t);
  const id = String(object.id || 'obj');
  const s1 = hashPhase(id + 'x'); const s2 = hashPhase(id + 'y'); const s3 = hashPhase(id + 'z');
  const w = freq * Math.PI * 2;
  const ax = (Math.sin(t * w + s1) * 0.62 + Math.sin(t * w * 2.63 + s2) * 0.28 + Math.sin(t * w * 5.71 + s3) * 0.1) * inten * decay;
  const ay = (Math.sin(t * w * 1.31 + s2) * 0.62 + Math.sin(t * w * 3.17 + s1) * 0.28 + Math.sin(t * w * 6.13 + s3) * 0.1) * inten * decay;
  const az = (Math.sin(t * w * 0.83 + s3) * 0.5 + Math.sin(t * w * 2.11 + s1) * 0.3) * inten * decay * 0.6;
  const rx = rotAmp * decay * Math.sin(t * w * 1.13 + s1) * 0.7;
  const ry = rotAmp * decay * Math.sin(t * w * 0.97 + s2) * 0.7;
  const rz = rotAmp * decay * Math.sin(t * w * 0.91 + s3);
  return { position: [ax, ay, az], rotation: [rx, ry, rz] };
}

export function computeObjectState(object, time, analysis) {
  const p = (path) => propertyValue(object, path, time, analysis);
  const physPos = simulatePhysics(object, time, analysis);
  const spin = object?.physics?.enabled ? (object.physics.spin || [0, 0, 0]) : [0, 0, 0];
  const state = {
    position: physPos || [p('transform.position.x'), p('transform.position.y'), p('transform.position.z')],
    rotation: [0, 1, 2].map((i) => p(`transform.rotation.${'xyz'[i]}`) + (Number(spin[i]) || 0) * Math.max(0, Number(time) || 0)),
    scale: [p('transform.scale.x'), p('transform.scale.y'), p('transform.scale.z')],
    opacity: Math.max(0, Math.min(1, p('appearance.opacity'))),
    glow: Math.max(0, p('appearance.glow')),
    emissiveIntensity: Math.max(0, p('appearance.emissiveIntensity')),
    metalness: Math.max(0, Math.min(1, p('appearance.metalness'))),
    roughness: Math.max(0, Math.min(1, p('appearance.roughness'))),
    textSize: Math.max(0.01, p('text.size')),
    extrude: Math.max(0, p('text.extrude')),
    letterSpacing: p('text.letterSpacing'),
    reveal: Math.max(0, Math.min(1, p('text.reveal'))),
    splitProgress: Math.max(0, Math.min(1, p('text.splitProgress'))),
    particleSpeed: p('particles.speed'),
    particleSize: p('particles.size'),
    particleOpacity: p('particles.opacity'),
    particleGravity: p('particles.gravity'),
  };
  const shake = shakeOffsets(object, time);
  if (shake) {
    state.position = [
      state.position[0] + shake.position[0],
      state.position[1] + shake.position[1],
      state.position[2] + shake.position[2],
    ];
    state.rotation = [
      state.rotation[0] + shake.rotation[0],
      state.rotation[1] + shake.rotation[1],
      state.rotation[2] + shake.rotation[2],
    ];
  }
  return state;
}

export function computeCameraState(project, time, analysis) {
  let cam = project.camera || {};
  // Multi-camera cuts: project.cameraSwitches [{t, camera}] pick the active
  // camera (main / cam2 / cam3 / ...) at the playhead; each camera's tracks
  // are evaluated at absolute timeline time.
  const switches = (project.cameraSwitches || [])
    .filter((s) => s && Number.isFinite(Number(s.t)))
    .sort((a, b) => Number(a.t) - Number(b.t));
  if (switches.length) {
    const at = Number(time) || 0;
    let active = 'main';
    for (const sw of switches) { if (Number(sw.t) <= at) active = sw.camera; }
    if (active !== 'main') cam = project.cameras?.[active] || cam;
  }
  // Perfect camera looping (only without switch cuts, whose tracks are
  // absolute): when the timeline runs past the end of the camera tracks
  // (e.g. a 3-minute audio track under an 8s move), wrap time into the
  // track span instead of freezing on the last keyframe. Built-in presets
  // start/end at matching values, so the wrap is seamless.
  let loopSpan = 0;
  if (!switches.length) {
    for (const keys of Object.values(cam.tracks || {})) {
      if (!Array.isArray(keys)) continue;
      for (const k of keys) loopSpan = Math.max(loopSpan, Number(k.t) || 0);
    }
  }
  let lt = Number(time) || 0;
  if (loopSpan > 0 && lt >= loopSpan) lt = lt % loopSpan;
  const fake = { camera: cam };
  const p = (path) => {
    let value = getPath(fake, path);
    if (typeof value !== 'number') value = 0;
    const tr = cam.tracks?.[path];
    if (Array.isArray(tr) && tr.length) {
      const v = evalTrack(tr, lt);
      if (Number.isFinite(v)) value = v;
    }
    for (const mapping of cam.audioMap || []) {
      if (mapping.prop === path) value = evalAudioMap(mapping, analysis, lt, value);
    }
    return value;
  };
  return {
    position: [p('camera.position.x'), p('camera.position.y'), p('camera.position.z')],
    target: [p('camera.target.x'), p('camera.target.y'), p('camera.target.z')],
    fov: Math.max(4, Math.min(150, p('camera.fov'))),
    type: cam.type,
  };
}

export const EASING_OPTIONS = [
  { id: 'linear', label: 'Linear' },
  { id: 'easeIn', label: 'Ease In' },
  { id: 'easeOut', label: 'Ease Out' },
  { id: 'easeInOut', label: 'Ease In/Out' },
  { id: 'bezier', label: 'Cubic Bezier' },
  { id: 'hold', label: 'Hold / Stepped' },
];

export function formatTimecode(time, fps = 30) {
  const total = Math.max(0, Number(time) || 0);
  const frames = Math.round(total * fps);
  const h = Math.floor(frames / (fps * 3600));
  const m = Math.floor((frames % (fps * 3600)) / (fps * 60));
  const s = Math.floor((frames % (fps * 60)) / fps);
  const f = frames % fps;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
}

export function frameAt(time, fps) {
  return Math.floor((Number(time) || 0) * fps + 1e-6);
}

export function secondsAtFrame(frame, fps) {
  return (Number(frame) || 0) / fps;
}

export function upsertKeyframe(keys, time, value, ease = 'easeInOut') {
  const list = Array.isArray(keys) ? [...keys] : [];
  const t = Math.round((Number(time) || 0) * 1000) / 1000;
  const idx = list.findIndex((k) => Math.abs(k.t - t) < 1e-3);
  if (idx >= 0) list[idx] = { ...list[idx], v: Number(value), ease: list[idx].ease || ease };
  else list.push({ t, v: Number(value), ease });
  return sortKeys(list);
}

export function deleteKeyframeAt(keys, time) {
  const t = Math.round((Number(time) || 0) * 1000) / 1000;
  return (keys || []).filter((k) => Math.abs(k.t - t) >= 1e-3);
}
