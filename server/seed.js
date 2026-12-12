import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, nowIso, getSetting, setSetting, audit, ROOT, CLIENT_PUBLIC, PUBLIC_DIR } from './db.js';
import { registerUser } from './auth.js';
import { ensureAdminFile, syncAdminUser } from './adminStore.js';

const SEED_VERSION = 50;
const SITE_TAGLINE = 'Browse ready-to-edit animated projects, customize any scene in the studio, and publish or export your own creation. Start from a template or from a blank canvas.';
export const PI = Math.PI;

const deep = (a, b) => {
  if (Array.isArray(b)) return b.slice();
  if (b && typeof b === 'object') {
    const out = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
    for (const [k, v] of Object.entries(b)) out[k] = deep(out[k], v);
    return out;
  }
  return b;
};

function objectDefaults(type) {
  return {
    id: '', name: '', type, parentId: null, visible: true, locked: false,
    transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    appearance: {
      opacity: 1, color: '#e9f5fb', emissive: '#000000', emissiveIntensity: 1,
      metalness: 0.35, roughness: 0.32, reflectivity: 0.6, glow: 0,
      shadow: true, blendMode: 'normal', side: 'front', unlit: false,
    },
    text: {
      content: 'TITLE', font: 'helvetiker-bold', size: 1, weight: 700,
      letterSpacing: 0.02, lineHeight: 1.05, align: 'center',
      extrude: 0.18, bevel: 0.02, bevelSize: 0.014, bevelSegments: 2,
      outline: 0, outlineColor: '#000000', shadow: true,
      gradient: { enabled: false, from: '#ffffff', to: '#9fd8e8' },
    },
    image: { src: null, crop: { x: 0, y: 0, w: 1, h: 1 }, fit: 'contain', opacity: 1 },
    video: { src: null, muted: true, loop: true },
    shape: { kind: 'cube', radialSegments: 32, wireframe: false },
    model: { src: null },
    particles: {
      preset: 'sparks', count: 600, size: 0.055, speed: 1, spread: 5,
      color: '#22d3ee', color2: '#f5a524', lifetime: 2.4, gravity: 0.15,
      opacity: 0.85, area: [7, 3, 3],
    },
    material: {
      preset: 'standard',
      texture: {
        src: null, repeat: [1, 1], offset: [0, 0], rotation: 0,
        wrapS: 'repeat', wrapT: 'repeat', filtering: 'linear',
        normalMap: null, bumpMap: null, bumpScale: 0.02,
      },
    },
    light: {
      lightType: 'point', color: '#ffffff', intensity: 40, distance: 0,
      angle: 0.6, penumbra: 0.4, target: [0, 0, 0], castShadow: true,
    },
    tracks: {},
    audioMap: [],
    meta: {},
  };
}

let seq = 0;
const oid = (p = 'obj') => `${p}_${(++seq).toString(36)}`;

function O(type, name, props = {}) {
  const base = objectDefaults(type);
  return deep(base, { id: props.id || oid(type), name, type, ...props });
}
const T = (o, prop, keys) => { o.tracks[prop] = keys; return o; };
const kf = (t, v, ease = 'easeInOut') => ({ t, v, ease });
const M = (o, band, prop, opts = {}) => {
  o.audioMap.push({
    id: `am_${o.audioMap.length}_${Math.random().toString(36).slice(2, 6)}`,
    band, prop, mode: 'add', min: 0, max: 0.2, sensitivity: 1,
    smoothing: 0.3, attack: 0.02, release: 0.18, threshold: 0.1, curve: 1.2, ...opts,
  });
  return o;
};

function camera(fields = {}) {
  return deep({
    name: 'Camera', type: 'perspective', position: [0, 2.4, 9.5], target: [0, 1, 0],
    fov: 42, near: 0.1, far: 300, dof: { enabled: false, focus: 10, aperture: 0.02, maxblur: 0.01 },
    tracks: {}, audioMap: [],
  }, fields);
}

function effects(fields = {}) {
  return deep({
    bloom: { enabled: true, strength: 0.18, radius: 0.45, threshold: 0.85 },
    chromatic: { enabled: false, amount: 0.0015 },
    vignette: { enabled: true, amount: 0.45 },
    grain: { enabled: false, amount: 0.05 },
    grade: { enabled: false, contrast: 1.05, saturation: 1.05, temperature: 0 },
    distortion: { enabled: false, amount: 0.15 },
    dof: { enabled: false, blur: 0.01 },
    motionBlur: { enabled: false, amount: 0.4 },
    lensFlare: { enabled: false, intensity: 0.6, color: '#f5a524', position: [0.3, 0.2] },
    scanlines: { enabled: false, amount: 0.35 },
    glitch: { enabled: false, amount: 0.5 },
    pixelate: { enabled: false, amount: 0.5 },
    kaleidoscope: { enabled: false, segments: 6 },
    neon: { enabled: false, amount: 0.6 },
    thermal: { enabled: false, amount: 0.8 },
  }, fields);
}

function project(fields) {
  return deep({
    version: 1,
    name: 'Untitled',
    width: 1920, height: 1080, fps: 30, duration: 10,
    background: {
      type: 'gradient', color: '#05070b', color2: '#0c1a22', image: null,
      preset: 'studio', intensity: 1,
      fog: { enabled: true, color: '#05070b', near: 16, far: 60 },
    },
    environment: { preset: 'studio', intensity: 0.9 },
    camera: camera(),
    objects: [],
    audio: null,
    effects: effects(),
    meta: { category: 'General', tags: [] },
  }, fields);
}

const img = (name, src, extra = {}) => O('image', name, deep({
  transform: { position: [0, 1.2, 0], scale: [4, 2, 1] },
  image: { src, fit: 'contain' }, appearance: { metalness: 0.1, roughness: 0.6, unlit: true },
}, extra));

const txt2d = (name, content, extra = {}) => O('text2d', name, deep({
  text: { content, size: 0.5, font: 'Segoe UI', weight: 600, letterSpacing: 0.04 },
  appearance: { unlit: true, metalness: 0, roughness: 0.9 },
  transform: { position: [0, 1, 0.4], scale: [1, 1, 1] },
}, extra));

const txt3d = (name, content, extra = {}) => O('text3d', name, deep({
  text: { content, size: 1, extrude: 0.22, bevel: 0.02, bevelSize: 0.014 },
  transform: { position: [0, 2.1, 0] },
  appearance: { metalness: 0.9, roughness: 0.2 },
}, extra));

const gold = (o) => deep(o, {
  appearance: { color: '#f7c96b', metalness: 1, roughness: 0.18, emissive: '#4a2d00', emissiveIntensity: 0.35, glow: 0.35 },
  material: { preset: 'gold' },
});
const chrome = (o) => deep(o, {
  appearance: { color: '#d9ecff', metalness: 1, roughness: 0.04, emissive: '#0a1a24', emissiveIntensity: 0.3, glow: 0.25 },
  material: { preset: 'chrome' },
});
const neon = (o, color = '#22d3ee') => deep(o, {
  appearance: { color: '#051015', emissive: color, emissiveIntensity: 2.6, metalness: 0.2, roughness: 0.35, glow: 1.6 },
  material: { preset: 'neon' },
});
const holo = (o) => deep(o, {
  appearance: { color: '#8cf9ff', emissive: '#ff5ce1', emissiveIntensity: 0.8, metalness: 0.75, roughness: 0.12, opacity: 0.82, glow: 0.8 },
  material: { preset: 'holographic' },
});
const stone = (o) => deep(o, {
  appearance: { color: '#8f8c87', metalness: 0.05, roughness: 0.92, emissive: '#000000' },
  material: { preset: 'stone' },
});

const lightObj = (name, pos, color, intensity, type = 'point', extra = {}) => O('light', name, deep({
  transform: { position: pos }, light: { lightType: type, color, intensity, castShadow: true },
}, extra));

// ---------------------------------------------------------------------------
// OFFICIAL PROJECTS
// ---------------------------------------------------------------------------
const OFFICIAL = [];

// 1. BASS PULSE -----------------------------------------------------------------
{
  const leftSpeaker = O('group', 'Speaker Stack L', {
    id: 'spk_l', transform: { position: [-3.35, -0.2, 0], rotation: [0, 0.32, 0] },
  });
  const rightSpeaker = O('group', 'Speaker Stack R', {
    id: 'spk_r', transform: { position: [3.35, -0.2, 0], rotation: [0, -0.32, 0] },
  });
  const cabinet = (parentId, x = 0) => O('shape', 'Cabinet', {
    parentId, shape: { kind: 'cube' },
    transform: { position: [x, 1.05, 0], scale: [1.15, 2.05, 0.8] },
    appearance: { color: '#0b0f14', metalness: 0.55, roughness: 0.5, emissive: '#02080a', emissiveIntensity: 0.2 },
  });
  const woofer = (parentId, name, y) => O('shape', name, {
    parentId, shape: { kind: 'cylinder' },
    transform: { position: [0, y, 0.42], rotation: [PI / 2, 0, 0], scale: [0.46, 0.28, 0.46] },
    appearance: { color: '#05080b', metalness: 0.3, roughness: 0.6, emissive: '#0a3a44', emissiveIntensity: 0.6, glow: 0.15 },
  });
  const ring = (parentId, y) => O('shape', 'Speaker Ring', {
    parentId, shape: { kind: 'torus' },
    transform: { position: [0, y, 0.66], scale: [0.58, 0.58, 0.58] },
    appearance: { color: '#0a1014', emissive: '#22d3ee', emissiveIntensity: 1.4, metalness: 0.9, roughness: 0.25, glow: 1.1 },
  });
  const cone = (parentId, y) => O('shape', 'Speaker Cone', {
    parentId, shape: { kind: 'cone' },
    transform: { position: [0, y, 0.58], rotation: [PI / 2, 0, 0], scale: [0.16, 0.16, 0.16] },
    appearance: { color: '#0b1218', emissive: '#f5a524', emissiveIntensity: 0.5, metalness: 0.6, roughness: 0.35, glow: 0.5 },
  });
  const speakers = [leftSpeaker, rightSpeaker];
  for (const g of speakers) {
    g.tracks = {};
    g.audioMap = [];
  }
  M(leftSpeaker, 'bass', 'transform.scale.x', { max: 0.12, sensitivity: 1.5, threshold: 0.16, curve: 1.4 });
  M(leftSpeaker, 'bass', 'transform.scale.y', { max: 0.14, sensitivity: 1.5, threshold: 0.16, curve: 1.4 });
  M(rightSpeaker, 'bass', 'transform.scale.x', { max: 0.12, sensitivity: 1.5, threshold: 0.16, curve: 1.4 });
  M(rightSpeaker, 'bass', 'transform.scale.y', { max: 0.14, sensitivity: 1.5, threshold: 0.16, curve: 1.4 });

  const title = gold(txt3d('BASS PULSE', 'BASS PULSE', {
    id: 'txt_bass', text: { size: 0.86, extrude: 0.26, bevel: 0.035, bevelSize: 0.02, letterSpacing: 0.045 },
    transform: { position: [0, 3.15, 0.3], rotation: [-0.05, -0.16, 0] },
  }));
  T(title, 'transform.position.y', [kf(0, 3.15), kf(2.5, 3.28), kf(5, 3.12), kf(7.5, 3.26), kf(10, 3.15)]);
  T(title, 'transform.rotation.y', [kf(0, -0.22), kf(5, 0.12), kf(10, -0.22)]);
  T(title, 'appearance.glow', [kf(0, 0.2), kf(4, 0.8), kf(8, 0.3), kf(10, 0.6)]);
  M(title, 'treble', 'appearance.glow', { max: 1.5, sensitivity: 1.4, threshold: 0.2, curve: 1.6 });
  M(title, 'bass', 'transform.scale.x', { max: 0.045, threshold: 0.18, sensitivity: 1.2 });
  M(title, 'bass', 'transform.scale.y', { max: 0.06, threshold: 0.18, sensitivity: 1.2 });

  const subtitle = txt2d('Kicker', 'AUDIO REACTIVE  /  RTBRT', {
    id: 'txt_kicker', text: { size: 0.2, weight: 500, letterSpacing: 0.3 },
    transform: { position: [0, 2.34, 0.5], rotation: [0, 0, 0] },
    appearance: { color: '#a9e9f5', emissive: '#22d3ee', emissiveIntensity: 0.4, unlit: true, glow: 0.2 },
  });
  T(subtitle, 'appearance.opacity', [kf(0, 0, 'easeOut'), kf(0.6, 1), kf(9.2, 1), kf(10, 0.2)]);
  M(subtitle, 'mid', 'appearance.opacity', { mode: 'add', min: 0, max: 0.18, threshold: 0.25 });

  const rings = [O('shape', 'Floor Ring', {
    id: 'ring_floor', shape: { kind: 'torus' },
    transform: { position: [0, 0.02, 0], rotation: [PI / 2, 0, 0], scale: [4.4, 4.4, 4.4] },
    appearance: { color: '#0b1c22', emissive: '#22d3ee', emissiveIntensity: 0.5, metalness: 1, roughness: 0.2, glow: 0.5 },
  })];
  T(rings[0], 'transform.rotation.z', [kf(0, 0), kf(10, PI * 2)]);
  M(rings[0], 'bass', 'appearance.emissiveIntensity', { min: 0.1, max: 2.2, threshold: 0.2, sensitivity: 1.5 });

  const particles = O('particles', 'Air Sparks', {
    id: 'fx_sparks', particles: { preset: 'sparks', count: 900, size: 0.028, speed: 0.55, spread: 8, color: '#22d3ee', color2: '#f5a524', lifetime: 3.2, gravity: -0.02, opacity: 0.65, area: [9, 4.5, 2] },
    transform: { position: [0, 1.6, 0.4] },
  });

  const data = project({
    name: 'Bassline Speaker Pulse', duration: 10,
    background: { color: '#020406', color2: '#082028', fog: { near: 12, far: 42 } },
    environment: { preset: 'dark', intensity: 0.65 },
    camera: camera({
      position: [0, 2.3, 9.6], target: [0, 1.5, 0], fov: 40,
      tracks: {
        'camera.position.z': [kf(0, 9.8), kf(4, 8.9), kf(7.5, 9.4), kf(10, 9.7)],
        'camera.position.y': [kf(0, 2.2), kf(5, 2.55), kf(10, 2.25)],
        'camera.target.y': [kf(0, 1.35), kf(5, 1.55), kf(10, 1.4)],
      },
      audioMap: [{ id: 'cam_shake', band: 'bass', prop: 'camera.position.y', mode: 'add', min: 0, max: 0.05, sensitivity: 1.2, smoothing: 0.2, attack: 0.01, release: 0.12, threshold: 0.22, curve: 1.4 }],
    }),
    objects: [
      leftSpeaker, rightSpeaker,
      cabinet('spk_l'), cabinet('spk_r'),
      woofer('spk_l', 'Woofer L1', 1.45), woofer('spk_l', 'Woofer L2', 0.55),
      woofer('spk_r', 'Woofer R1', 1.45), woofer('spk_r', 'Woofer R2', 0.55),
      ring('spk_l', 1.45), ring('spk_l', 0.55), ring('spk_r', 1.45), ring('spk_r', 0.55),
      cone('spk_l', 1.45), cone('spk_l', 0.55), cone('spk_r', 1.45), cone('spk_r', 0.55),
      title, subtitle, rings[0], particles,
      lightObj('Cyan Key', [-4.5, 5.5, 3.5], '#22d3ee', 110, 'point'),
      lightObj('Amber Rim', [4.5, 3.2, 2.5], '#f5a524', 80, 'point'),
      lightObj('Top White', [0, 7, 1.5], '#e8f7ff', 130, 'spot', { light: { angle: 0.7, penumbra: 0.6 } }),
    ],
    audio: { name: 'pulse-demo.wav', src: '/audio/pulse-demo.wav', duration: 10, trimStart: 0, trimEnd: 0, volume: 0.85, muted: false, loop: true },
    effects: effects({
      bloom: { enabled: true, strength: 0.8, radius: 0.7, threshold: 0.6 },
      chromatic: { enabled: true, amount: 0.0009 },
      vignette: { enabled: true, amount: 0.6 },
    }),
    meta: { category: 'Music Visualizers', tags: ['audio-reactive', 'speakers', 'gold', 'bass'] },
  });
  OFFICIAL.push({
    id: 'demo-bass-pulse', title: 'Bassline Speaker Pulse', kind: 'demo', category: 'Music Visualizers',
    tags: 'audio-reactive,speakers,bass,gold', description: 'Two stacks of speaker cabinets pump to the low end while a gold title floats and glows on treble. Import your own track in the audio panel.',
    thumbnail: '/thumbs/demo-bass-pulse.jpg', views: 18420, likes: 342, featured: 1, weight: 100, data,
  });
}

// 2. CINEMATIC FLY BY -------------------------------------------------------------
{
  const title = chrome(txt3d('CINEMATIC', 'CINEMATIC', {
    id: 'txt_cine', text: { size: 1.05, extrude: 0.34, bevel: 0.05, bevelSize: 0.024, letterSpacing: 0.09 },
    transform: { position: [0, 1.25, 0.2], rotation: [0.04, -0.1, 0] },
  }));
  T(title, 'transform.rotation.y', [kf(0, -0.32), kf(11, 0.16)]);
  T(title, 'appearance.glow', [kf(0, 0.1), kf(3.5, 0.5), kf(11, 0.2)]);

  const knot = gold(O('shape', 'Chrome Torus Knot', {
    id: 'obj_knot', shape: { kind: 'torusKnot' },
    transform: { position: [3.1, 0.45, -1.8], rotation: [0.4, 0.2, 0], scale: [0.72, 0.72, 0.72] },
    appearance: { color: '#ffcf7a', metalness: 1, roughness: 0.12, emissive: '#2a1600', emissiveIntensity: 0.4, glow: 0.4 },
  }));
  T(knot, 'transform.rotation.y', [kf(0, 0), kf(11, PI * 2)]);
  T(knot, 'transform.position.y', [kf(0, 0.3), kf(5.5, 0.85), kf(11, 0.3)]);

  const shard = (i) => O('shape', `Shard ${i}`, {
    shape: { kind: i % 2 ? 'tetra' : 'octa' },
    transform: { position: [-5.5 + i * 2.4, -0.2 + (i % 3) * 0.9, -4 - (i % 2) * 2], rotation: [i * 0.7, i * 0.9, 0], scale: [0.16 + (i % 3) * 0.06, 0.16 + (i % 3) * 0.06, 0.16 + (i % 3) * 0.06] },
    appearance: { color: '#26323c', metalness: 0.95, roughness: 0.2, emissive: '#0a2830', emissiveIntensity: 0.4 },
  });
  const shards = [1, 2, 3, 4, 5].map(shard);

  const floor = O('shape', 'Reflective Floor', {
    shape: { kind: 'plane' },
    transform: { position: [0, -1.3, -1], rotation: [-PI / 2, 0, 0], scale: [26, 26, 1] },
    appearance: { color: '#070b0f', metalness: 0.95, roughness: 0.18, reflectivity: 0.9 },
    material: { preset: 'metal' },
  });

  const dust = O('particles', 'Dust Motes', {
    particles: { preset: 'dust', count: 700, size: 0.02, speed: 0.18, spread: 7, color: '#ffe2b0', color2: '#22d3ee', lifetime: 6, gravity: -0.01, opacity: 0.5, area: [14, 5, 8] },
    transform: { position: [0, 1.5, -1] },
  });

  const data = project({
    name: 'Cinematic Camera Fly-By', duration: 11,
    background: { color: '#030507', color2: '#101d26', fog: { enabled: true, near: 10, far: 40 } },
    environment: { preset: 'night', intensity: 0.9 },
    camera: camera({
      position: [-8, 1.5, 9], target: [-1, 1.2, 0], fov: 43,
      tracks: {
        'camera.position.x': [kf(0, -8.5, 'easeInOut'), kf(3.5, 2.4, 'easeInOut'), kf(7, 7.2, 'easeInOut'), kf(11, 1.2, 'easeInOut')],
        'camera.position.y': [kf(0, 1.1), kf(3.5, 1.7), kf(7, 2.7), kf(11, 1.5)],
        'camera.position.z': [kf(0, 9.5), kf(3.5, 5.2), kf(7, 8.4), kf(11, 3.4)],
        'camera.target.x': [kf(0, -1.4), kf(3.5, 0.2), kf(7, 2.2), kf(11, 0.1)],
        'camera.target.y': [kf(0, 1.1), kf(3.5, 1.35), kf(7, 1.45), kf(11, 1.3)],
        'camera.fov': [kf(0, 40), kf(3.5, 46), kf(7, 36), kf(11, 51)],
      },
    }),
    objects: [
      title, knot, floor, dust, ...shards,
      lightObj('Key Softbox', [-4.5, 4.5, 4], '#d9f4ff', 150, 'spot', { light: { angle: 0.8, penumbra: 0.8 } }),
      lightObj('Warm Rim', [5, 3, -2], '#f5a524', 120, 'point'),
      lightObj('Back Edge', [0, 2.5, -6], '#22d3ee', 90, 'point'),
    ],
    effects: effects({
      bloom: { enabled: true, strength: 0.42, radius: 0.8, threshold: 0.78 },
      vignette: { enabled: true, amount: 0.62 },
      grain: { enabled: true, amount: 0.035 },
      grade: { enabled: true, contrast: 1.08, saturation: 0.95, temperature: 0.08 },
    }),
    meta: { category: '3D Typography', tags: ['camera', 'fly-by', 'cinematic', 'chrome'] },
  });
  OFFICIAL.push({
    id: 'sample-camera-flyby', title: 'Cinematic Camera Fly-By', kind: 'sample', category: '3D Typography',
    tags: 'camera,flyby,cinematic,chrome', description: 'A 4-shot camera move that sweeps past chrome typography, a gold torus knot and reflective floor. All camera keys are editable in the timeline.',
    thumbnail: '/thumbs/sample-camera-flyby.jpg', views: 14230, likes: 288, featured: 1, weight: 95, data,
  });
}

// 3. GOLD DJ INTRO ----------------------------------------------------------------
{
  const title = gold(txt3d('DJ NOVA', 'DJ NOVA', {
    id: 'txt_dj', text: { size: 1.35, extrude: 0.42, bevel: 0.06, bevelSize: 0.03, letterSpacing: 0.08 },
    transform: { position: [0, 1.55, 0.6], rotation: [0.02, -0.06, 0] },
  }));
  T(title, 'transform.position.z', [kf(0, -3.5, 'easeOut'), kf(2, 0.6, 'easeOut'), kf(8, 1.1)]);
  T(title, 'transform.scale.x', [kf(0, 0.72, 'easeOut'), kf(2.2, 1.02, 'easeOut'), kf(7.5, 1.0)]);
  T(title, 'transform.scale.y', [kf(0, 0.72, 'easeOut'), kf(2.2, 1.02, 'easeOut'), kf(7.5, 1.0)]);
  T(title, 'transform.rotation.y', [kf(0, -0.5), kf(4, 0.08), kf(8, 0.36)]);
  T(title, 'appearance.glow', [kf(0, 0), kf(1.6, 1.2), kf(3, 0.35), kf(6.5, 0.6)]);

  const halo = O('shape', 'Chrome Halo', {
    id: 'halo', shape: { kind: 'torus' },
    transform: { position: [0, 1.6, -2.2], rotation: [0.12, 0.2, 0], scale: [2.8, 2.8, 2.8] },
    appearance: { color: '#adc8da', metalness: 1, roughness: 0.08, emissive: '#12303c', emissiveIntensity: 0.4, glow: 0.3 },
    material: { preset: 'chrome' },
  });
  T(halo, 'transform.rotation.y', [kf(0, 0), kf(8, PI * 2)]);
  T(halo, 'transform.rotation.z', [kf(0, 0.2), kf(8, 0.2 + PI * 1.2)]);

  const sub = txt2d('Subtitle', 'LIVE FROM THE GRID  /  2026', {
    text: { content: 'LIVE FROM THE GRID  /  2026', size: 0.18, letterSpacing: 0.28, weight: 500 },
    transform: { position: [0, 0.42, 0.9] },
    appearance: { color: '#ffe1a3', emissive: '#f5a524', emissiveIntensity: 0.3, unlit: true },
  });
  T(sub, 'appearance.opacity', [kf(0.8, 0), kf(1.6, 1), kf(7.4, 1), kf(8, 0)]);
  T(sub, 'transform.position.y', [kf(0.8, 0.28), kf(2.2, 0.46)]);
  T(sub, 'text.letterSpacing', [kf(0.8, 0.42), kf(2.6, 0.28)]);

  const bars = Array.from({ length: 7 }, (_, i) => O('shape', `Light Bar ${i + 1}`, {
    shape: { kind: 'cube' },
    transform: { position: [-6 + i * 2, -1.5, -3], scale: [0.035, 3.2, 0.035], rotation: [0, 0, 0] },
    appearance: { color: '#071014', emissive: i % 2 ? '#22d3ee' : '#f5a524', emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.4, glow: 0.9 },
  }));

  const embers = O('particles', 'Gold Embers', {
    particles: { preset: 'energy', count: 500, size: 0.032, speed: 0.5, spread: 5, color: '#ffd88a', color2: '#f5a524', lifetime: 3.6, gravity: -0.06, opacity: 0.7, area: [9, 4.5, 4] },
    transform: { position: [0, 1.1, 0] },
  });

  const data = project({
    name: 'Gold Standard DJ Intro', duration: 8,
    background: { color: '#030506', color2: '#132229', fog: { near: 12, far: 38 } },
    environment: { preset: 'studio', intensity: 1.1 },
    audio: { name: 'Vidnimator Audio Sample', src: '/audio/vidnimator-audio-sample.mp3', duration: 16.03, trimStart: 0, trimEnd: 0, volume: 0.9, muted: false, loop: true },
    camera: camera({
      position: [0, 2.7, 11], target: [0, 1.5, 0], fov: 42,
      tracks: {
        'camera.position.z': [kf(0, 12.2, 'easeOut'), kf(2.4, 7.6, 'easeOut'), kf(8, 7.1)],
        'camera.position.y': [kf(0, 3.4), kf(2.4, 1.75), kf(8, 1.7)],
        'camera.target.y': [kf(0, 1.5), kf(2.4, 1.62), kf(8, 1.55)],
        'camera.fov': [kf(0, 46), kf(2.4, 38)],
      },
    }),
    objects: [
      title, halo, sub, embers, ...bars,
      lightObj('Gold Key', [-3.5, 4.4, 3.6], '#ffcf7a', 140, 'point'),
      lightObj('Cyan Rim', [4.2, 2.8, -1.5], '#22d3ee', 100, 'point'),
      lightObj('Overhead', [0, 6, 1], '#ffffff', 90, 'spot', { light: { angle: 0.55, penumbra: 0.7 } }),
    ],
    effects: effects({
      bloom: { enabled: true, strength: 0.75, radius: 0.65, threshold: 0.62 },
      chromatic: { enabled: true, amount: 0.0007 },
      vignette: { enabled: true, amount: 0.5 },
      lensFlare: { enabled: true, intensity: 0.35, color: '#f5a524', position: [0.2, 0.1] },
    }),
    meta: { category: 'DJ Intros', tags: ['gold', 'dj', '3d-title', 'chrome'] },
  });
  OFFICIAL.push({
    id: 'demo-gold-dj', title: 'Gold Standard DJ Intro', kind: 'demo', category: 'DJ Intros',
    tags: 'gold,dj,intro,3d-title', description: 'Premium gold extrusion, a rotating chrome halo and a punchy camera push. Swap the name and material in two clicks.',
    thumbnail: '/thumbs/demo-gold-dj.jpg', views: 22140, likes: 421, featured: 1, weight: 110, data,
  });
}

// 4. NEON LOWER THIRD --------------------------------------------------------------
{
  const bgBar = O('shape', 'Accent Bar', {
    shape: { kind: 'cube' },
    transform: { position: [-6.6, 0.4, -0.2], scale: [0.08, 1.35, 0.08] },
    appearance: { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 2.2, metalness: 0.4, roughness: 0.4, glow: 1.4 },
  });
  T(bgBar, 'transform.position.x', [kf(0, -8.6, 'easeOut'), kf(0.55, -6.6, 'easeOut')]);
  T(bgBar, 'transform.scale.y', [kf(0, 0.02, 'easeOut'), kf(0.55, 1.35, 'easeOut')]);

  const glowBar = O('shape', 'Amber Underline', {
    shape: { kind: 'cube' },
    transform: { position: [-3.5, -0.3, -0.1], scale: [4.4, 0.035, 0.05] },
    appearance: { color: '#100b02', emissive: '#f5a524', emissiveIntensity: 2, metalness: 0.3, roughness: 0.4, glow: 1.2 },
  });
  T(glowBar, 'transform.scale.x', [kf(0.25, 0.01, 'easeOut'), kf(1, 4.4, 'easeOut')]);

  const name = txt2d('Name', 'ALEX RIVERA', {
    text: { content: 'ALEX RIVERA', size: 0.64, weight: 700, letterSpacing: 0.12 },
    transform: { position: [-2.2, 0.55, 0.2] },
    appearance: { color: '#f2fbff', emissive: '#22d3ee', emissiveIntensity: 0.35, unlit: true, glow: 0.35 },
  });
  T(name, 'transform.position.x', [kf(0.05, -7.6, 'easeOut'), kf(0.85, -2.2, 'easeOut')]);
  T(name, 'appearance.opacity', [kf(0, 0), kf(0.35, 1)]);

  const role = txt2d('Role', 'LIVE SET  /  21:00  /  ROOFTOP', {
    text: { content: 'LIVE SET  /  21:00  /  ROOFTOP', size: 0.2, weight: 500, letterSpacing: 0.2 },
    transform: { position: [-2.05, -0.08, 0.2] },
    appearance: { color: '#ffdda1', emissive: '#f5a524', emissiveIntensity: 0.3, unlit: true },
  });
  T(role, 'transform.position.x', [kf(0.35, -7.4, 'easeOut'), kf(1.15, -2.05, 'easeOut')]);
  T(role, 'appearance.opacity', [kf(0.35, 0), kf(0.8, 1)]);

  const ticker = O('shape', 'Ticker Dot', {
    shape: { kind: 'sphere' },
    transform: { position: [-6.1, 0.98, 0.3], scale: [0.07, 0.07, 0.07] },
    appearance: { color: '#ff4cd8', emissive: '#ff3ec8', emissiveIntensity: 2.4, glow: 1.6 },
  });
  T(ticker, 'appearance.opacity', [kf(1, 0), kf(1.3, 1)]);

  const data = project({
    name: 'Neon Lower Third', duration: 6,
    background: { type: 'transparent', color: '#05070a', color2: '#05070a', fog: { enabled: false } },
    environment: { preset: 'none', intensity: 0 },
    camera: camera({ type: 'orthographic', position: [0, 0, 12], target: [0, 0, 0], fov: 32 }),
    objects: [bgBar, glowBar, name, role, ticker],
    effects: effects({
      bloom: { enabled: true, strength: 0.9, radius: 0.55, threshold: 0.45 },
      vignette: { enabled: false, amount: 0 },
      chromatic: { enabled: true, amount: 0.0005 },
    }),
    meta: { category: 'Lower Thirds', tags: ['neon', 'lower-third', 'transparent'] },
  });
  OFFICIAL.push({
    id: 'preset-neon-lower-third', title: 'Neon Lower Third', kind: 'preset', category: 'Lower Thirds',
    tags: 'neon,lower-third,transparent,broadcast', description: 'A crisp broadcast lower third with transparent background, animated accent bars and editable 2D type. Export a transparent PNG sequence for overlays.',
    thumbnail: '/thumbs/preset-neon-lower-third.jpg', views: 9860, likes: 201, featured: 0, weight: 80, data,
  });
}

// 5. WEDDING -----------------------------------------------------------------------
{
  const title = txt2d('Couple', 'EMMA & JAMES', {
    text: { content: 'EMMA & JAMES', size: 0.82, font: 'Georgia', weight: 400, letterSpacing: 0.16 },
    transform: { position: [0, 1.5, 0.6] },
    appearance: { color: '#f6e3c7', emissive: '#b98a58', emissiveIntensity: 0.22, unlit: true, glow: 0.18 },
  });
  T(title, 'appearance.opacity', [kf(0.4, 0, 'easeOut'), kf(2.4, 1), kf(8.4, 1), kf(10, 0.55)]);
  T(title, 'transform.position.y', [kf(0.4, 1.1, 'easeOut'), kf(3, 1.5, 'easeInOut'), kf(10, 1.62)]);
  T(title, 'text.letterSpacing', [kf(0.4, 0.34, 'easeOut'), kf(3.2, 0.16)]);
  T(title, 'text.size', [kf(0.4, 0.74, 'easeOut'), kf(3.2, 0.82)]);

  const date = txt2d('Date', 'JUNE 14  ·  2026  ·  SANTORINI', {
    text: { content: 'JUNE 14  ·  2026  ·  SANTORINI', size: 0.2, font: 'Georgia', letterSpacing: 0.26 },
    transform: { position: [0, 0.78, 0.6] },
    appearance: { color: '#d8bc93', unlit: true },
  });
  T(date, 'appearance.opacity', [kf(1.4, 0), kf(3.2, 1), kf(9, 1), kf(10, 0.4)]);
  T(date, 'transform.position.y', [kf(1.4, 0.58), kf(3.4, 0.78)]);

  const line = O('shape', 'Gold Rule', {
    shape: { kind: 'cube' },
    transform: { position: [0, 1.02, 0.55], scale: [2.6, 0.012, 0.01] },
    appearance: { color: '#b98a58', emissive: '#f3d9b1', emissiveIntensity: 0.5, metalness: 1, roughness: 0.25, glow: 0.2 },
  });
  T(line, 'transform.scale.x', [kf(1.2, 0.01), kf(3, 2.6)]);
  T(line, 'appearance.opacity', [kf(1.2, 0), kf(2, 0.9)]);

  const dust = O('particles', 'Golden Dust', {
    particles: { preset: 'dust', count: 650, size: 0.026, speed: 0.15, spread: 6, color: '#f3d9b1', color2: '#b98a58', lifetime: 7, gravity: -0.015, opacity: 0.55, area: [12, 5, 3] },
    transform: { position: [0, 1.5, 0.4] },
  });

  const data = project({
    name: 'Eternal Bloom Wedding Titles', duration: 10,
    background: { type: 'image', image: '/media/floral-bg.svg', color: '#120a10', color2: '#23141b', intensity: 0.8, fog: { enabled: false } },
    environment: { preset: 'warm', intensity: 0.7 },
    camera: camera({ position: [0, 0.9, 9], target: [0, 1.05, 0], fov: 38, tracks: {
      'camera.position.z': [kf(0, 9.4), kf(10, 8.2)],
      'camera.position.y': [kf(0, 0.82), kf(10, 0.98)],
    } }),
    objects: [title, date, line, dust],
    audio: { name: 'ambient-demo.wav', src: '/audio/ambient-demo.wav', duration: 10, trimStart: 0, trimEnd: 0, volume: 0.55, muted: false, loop: true },
    effects: effects({
      bloom: { enabled: true, strength: 0.45, radius: 0.8, threshold: 0.85 },
      vignette: { enabled: true, amount: 0.5 },
      grain: { enabled: true, amount: 0.02 },
      grade: { enabled: true, contrast: 1.02, saturation: 0.9, temperature: 0.12 },
    }),
    meta: { category: 'Wedding Titles', tags: ['wedding', 'elegant', 'gold', 'floral'] },
  });
  OFFICIAL.push({
    id: 'sample-wedding', title: 'Eternal Bloom — Wedding Titles', kind: 'sample', category: 'Wedding Titles',
    tags: 'wedding,floral,gold,elegant', description: 'Soft serif typography, drifting golden dust and a hand-drawn floral backdrop. Change the names, date and venue in the inspector.',
    thumbnail: '/thumbs/sample-wedding.jpg', views: 11230, likes: 264, featured: 0, weight: 75, data,
  });
}

// 6. BIRTHDAY ----------------------------------------------------------------------
{
  const happy = neon(txt3d('Happy', 'HAPPY', {
    id: 'txt_happy', text: { size: 0.92, extrude: 0.24, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.06 },
    transform: { position: [0, 2.45, 0.2], rotation: [-0.06, 0.08, 0] },
  }), '#ff5ce1');
  const birthdayTitle = neon(txt3d('Birthday', 'BIRTHDAY', {
    id: 'txt_bday', text: { size: 1.16, extrude: 0.3, bevel: 0.045, bevelSize: 0.022, letterSpacing: 0.05 },
    transform: { position: [0, 1.2, 0.2], rotation: [0.04, -0.08, 0] },
  }), '#22d3ee');
  for (const [o, delay] of [[happy, 0.2], [birthdayTitle, 0.55]]) {
    T(o, 'transform.scale.x', [kf(delay, 0.6, 'easeOut'), kf(delay + 0.55, 1.03, 'easeOut'), kf(delay + 1.1, 1)]);
    T(o, 'transform.scale.y', [kf(delay, 0.6, 'easeOut'), kf(delay + 0.55, 1.03, 'easeOut'), kf(delay + 1.1, 1)]);
    T(o, 'appearance.glow', [kf(delay, 0.2), kf(delay + 0.6, 2.2), kf(delay + 2, 0.9)]);
  }
  T(birthdayTitle, 'transform.position.y', [kf(0, 1.2), kf(2, 1.3), kf(4, 1.16), kf(6, 1.28), kf(8, 1.2)]);

  const confetti = O('particles', 'Confetti Burst', {
    particles: { preset: 'confetti', count: 1400, size: 0.07, speed: 2.2, spread: 8, color: '#ff5ce1', color2: '#22d3ee', lifetime: 4.2, gravity: 0.32, opacity: 0.9, area: [10, 5, 3] },
    transform: { position: [0, 1.5, 0.8] },
  });

  const age = txt2d('Age', '30', {
    text: { content: '30', size: 0.9, weight: 800, letterSpacing: 0.02 },
    transform: { position: [4.4, 2.8, -0.4], rotation: [0, -0.18, 0] },
    appearance: { color: '#f5a524', emissive: '#f5a524', emissiveIntensity: 0.8, unlit: true, glow: 0.7 },
  });
  T(age, 'transform.rotation.z', [kf(0, -0.25), kf(4, 0.16), kf(8, -0.2)]);
  T(age, 'appearance.opacity', [kf(1, 0), kf(1.7, 1)]);

  const data = project({
    name: 'Neon Birthday Bash', duration: 8,
    background: { color: '#0b0512', color2: '#251038', fog: { enabled: true, near: 14, far: 42 } },
    environment: { preset: 'dark', intensity: 0.8 },
    camera: camera({ position: [0, 2.1, 10], target: [0, 1.6, 0], fov: 42, tracks: {
      'camera.position.x': [kf(0, -1.4), kf(4, 0.9), kf(8, 1.6)],
      'camera.position.y': [kf(0, 2.5), kf(3, 1.9), kf(8, 2.2)],
      'camera.target.y': [kf(0, 1.8), kf(8, 1.65)],
    } }),
    objects: [
      happy, birthdayTitle, confetti, age,
      lightObj('Magenta Wash', [-4, 4, 3], '#ff5ce1', 120, 'point'),
      lightObj('Cyan Rim', [4.5, 2.8, 2], '#22d3ee', 110, 'point'),
      lightObj('Top', [0, 6, 1], '#ffffff', 80, 'point'),
    ],
    effects: effects({
      bloom: { enabled: true, strength: 0.85, radius: 0.6, threshold: 0.55 },
      chromatic: { enabled: true, amount: 0.0012 },
      vignette: { enabled: true, amount: 0.48 },
    }),
    meta: { category: 'Birthday Greetings', tags: ['birthday', 'neon', 'confetti', 'party'] },
  });
  OFFICIAL.push({
    id: 'demo-birthday', title: 'Neon Birthday Bash', kind: 'demo', category: 'Birthday Greetings',
    tags: 'birthday,neon,confetti,celebration', description: 'Two stacked neon titles, a confetti storm and a rolling camera. Set the name and age, then export a 9:16 version.',
    thumbnail: '/thumbs/demo-birthday.jpg', views: 13560, likes: 310, featured: 0, weight: 70, data,
  });
}

// 7. CORPORATE ---------------------------------------------------------------------
{
  const title = chrome(txt3d('MOMENTUM', 'MOMENTUM', {
    id: 'txt_corp', text: { size: 0.92, extrude: 0.18, bevel: 0.025, bevelSize: 0.012, letterSpacing: 0.1 },
    transform: { position: [0, 1.62, 0.3] },
    appearance: { color: '#dceeff', metalness: 0.85, roughness: 0.14, emissive: '#0e3355', emissiveIntensity: 0.5, glow: 0.25 },
  }));
  T(title, 'transform.position.x', [kf(0, -2.4, 'easeOut'), kf(1.4, 0, 'easeOut')]);
  T(title, 'appearance.opacity', [kf(0, 0), kf(1.1, 1)]);
  T(title, 'transform.rotation.y', [kf(0, 0.3), kf(8, -0.12)]);

  const accent = O('shape', 'Blue Beam', {
    shape: { kind: 'cube' },
    transform: { position: [0, 0.98, 0.1], scale: [3.6, 0.018, 0.02] },
    appearance: { color: '#0a1622', emissive: '#5aa9ff', emissiveIntensity: 2, glow: 1.1, metalness: 0.4, roughness: 0.3 },
  });
  T(accent, 'transform.scale.x', [kf(0.5, 0.01, 'easeOut'), kf(1.6, 3.6)]);
  T(accent, 'transform.position.x', [kf(0.5, -2.3), kf(1.6, 0)]);

  const sub = txt2d('Tagline', 'BUILD  /  SHIP  /  REPEAT', {
    text: { content: 'BUILD  /  SHIP  /  REPEAT', size: 0.19, weight: 500, letterSpacing: 0.32 },
    transform: { position: [0, 0.72, 0.3] },
    appearance: { color: '#a8c8e8', unlit: true },
  });
  T(sub, 'appearance.opacity', [kf(1.2, 0), kf(2.1, 1)]);

  const cards = [0, 1, 2].map((i) => {
    const c = O('shape', `Plate ${i + 1}`, {
      shape: { kind: 'cube' },
      transform: { position: [-3.1 + i * 3.1, -1.4 - i * 0.1, -3.4 - i * 0.6], rotation: [0, 0.25 - i * 0.25, 0], scale: [1.5, 0.9, 0.06] },
      appearance: { color: '#0e1a26', metalness: 0.9, roughness: 0.22, emissive: '#0c2e45', emissiveIntensity: 0.5 },
    });
    T(c, 'transform.position.y', [kf(0, -2.3 - i * 0.1), kf(1.8 + i * 0.25, -1.4 - i * 0.1)]);
    return c;
  });

  const dust = O('particles', 'Clean Dust', { particles: { preset: 'dust', count: 300, size: 0.018, speed: 0.12, spread: 5, color: '#cfe9ff', color2: '#5aa9ff', lifetime: 6, gravity: 0, opacity: 0.35, area: [12, 5, 4] } });

  const data = project({
    name: 'Corporate Momentum', duration: 8,
    background: { color: '#04080d', color2: '#0a1f33', fog: { enabled: true, near: 16, far: 48 } },
    environment: { preset: 'studio', intensity: 1 },
    camera: camera({ position: [0, 2.1, 9.2], target: [0, 1.15, 0], fov: 40, tracks: {
      'camera.position.x': [kf(0, -2.8), kf(4, 0.2), kf(8, 2.2)],
      'camera.target.x': [kf(0, -1.1), kf(8, 0.9)],
    } }),
    objects: [title, accent, sub, ...cards, dust,
      lightObj('Cool Key', [-4, 4, 4], '#bfe4ff', 140, 'point'),
      lightObj('Blue Rim', [4.5, 2, -1], '#5aa9ff', 110, 'point')],
    effects: effects({ bloom: { enabled: true, strength: 0.5, radius: 0.7, threshold: 0.78 }, vignette: { enabled: true, amount: 0.45 } }),
    meta: { category: 'Corporate Intros', tags: ['corporate', 'clean', 'blue', 'intro'] },
  });
  OFFICIAL.push({
    id: 'sample-corporate', title: 'Corporate Momentum', kind: 'sample', category: 'Corporate Intros',
    tags: 'corporate,business,intro,blue', description: 'A restrained corporate opener with a chrome wordmark, kinetic accent bar and floating glass plates. Replace the wordmark and logo in under a minute.',
    thumbnail: '/thumbs/sample-corporate.jpg', views: 8720, likes: 143, featured: 0, weight: 60, data,
  });
}

// 8. GAMING ------------------------------------------------------------------------
{
  const title = O('text3d', 'Ascend', {
    id: 'txt_ascend', text: { content: 'ASCEND', size: 1.16, extrude: 0.38, bevel: 0.04, bevelSize: 0.018, letterSpacing: 0.06 },
    transform: { position: [0, 2.15, 0.4], rotation: [0.06, -0.12, 0] },
    appearance: { color: '#1b0709', emissive: '#ff3b3b', emissiveIntensity: 2.1, metalness: 0.95, roughness: 0.22, glow: 1.4 },
  });
  const sub = txt2d('Event', 'ESPORTS CHAMPIONSHIP  /  FINALS', {
    text: { content: 'ESPORTS CHAMPIONSHIP  /  FINALS', size: 0.19, weight: 600, letterSpacing: 0.24 },
    transform: { position: [0, 1.12, 0.6] },
    appearance: { color: '#dcfeff', emissive: '#22d3ee', emissiveIntensity: 0.5, unlit: true, glow: 0.4 },
  });
  T(sub, 'appearance.opacity', [kf(0, 0), kf(0.5, 1, 'hold'), kf(0.55, 0.3, 'hold'), kf(0.6, 1), kf(4.5, 1), kf(4.55, 0.2), kf(4.6, 1)]);
  T(title, 'transform.scale.x', [kf(0, 1.1), kf(0.12, 0.98), kf(0.2, 1.02), kf(2.5, 1), kf(6, 1.04)]);
  T(title, 'transform.rotation.z', [kf(0, -0.015), kf(0.5, 0.01), kf(6, 0)]);
  T(title, 'appearance.glow', [kf(0, 1), kf(0.4, 2.4), kf(1, 1.1), kf(3.5, 0.7), kf(5.5, 1.6)]);

  const blocks = Array.from({ length: 9 }, (_, i) => {
    const b = O('shape', `Debris ${i + 1}`, {
      shape: { kind: i % 2 ? 'tetra' : 'cube' },
      transform: {
        position: [-6 + (i * 1.5), 0.3 + (i % 4) * 0.75, -1.5 - (i % 3) * 1.2],
        rotation: [i * 0.4, i * 0.7, i * 0.2], scale: [0.14 + (i % 3) * 0.05, 0.14 + (i % 3) * 0.05, 0.14 + (i % 3) * 0.05],
      },
      appearance: { color: '#0a0d11', metalness: 0.8, roughness: 0.3, emissive: i % 2 ? '#ff2222' : '#22d3ee', emissiveIntensity: 0.8, glow: 0.4 },
    });
    T(b, 'transform.rotation.y', [kf(0, i * 0.7), kf(6, i * 0.7 + PI)]);
    return b;
  });

  const sparks = O('particles', 'Impact Sparks', {
    particles: { preset: 'sparks', count: 1000, size: 0.03, speed: 1.6, spread: 9, color: '#ff4d4d', color2: '#22d3ee', lifetime: 1.8, gravity: 0.18, opacity: 0.8, area: [8, 4, 3] },
    transform: { position: [0, 1.8, 0.4] },
  });

  const data = project({
    name: 'Ascend Esports Opener', duration: 6,
    background: { type: 'image', image: '/media/city-bg.svg', color: '#05070a', color2: '#151015', intensity: 0.85, fog: { enabled: true, near: 10, far: 34 } },
    environment: { preset: 'night', intensity: 0.8 },
    camera: camera({ position: [0, 1.9, 9.5], target: [0, 1.7, 0], fov: 44, tracks: {
      'camera.position.z': [kf(0, 10.6), kf(0.35, 8.2), kf(6, 8.8)],
      'camera.position.x': [kf(0, -0.8), kf(3, 0.4), kf(6, -0.2)],
      'camera.fov': [kf(0, 49), kf(0.4, 41), kf(6, 44)],
    } }),
    objects: [title, sub, ...blocks, sparks,
      lightObj('Red Key', [-3.4, 3.5, 3], '#ff3b3b', 130, 'point'),
      lightObj('Cyan Rim', [4, 2.5, 2], '#22d3ee', 120, 'point'),
      lightObj('Back Flash', [0, 3, -4], '#ffffff', 70, 'point')],
    effects: effects({
      bloom: { enabled: true, strength: 0.95, radius: 0.55, threshold: 0.5 },
      chromatic: { enabled: true, amount: 0.0022 },
      distortion: { enabled: true, amount: 0.16 },
      vignette: { enabled: true, amount: 0.62 },
      grain: { enabled: true, amount: 0.045 },
    }),
    meta: { category: 'Gaming Intros', tags: ['gaming', 'esports', 'glitch', 'red'] },
  });
  OFFICIAL.push({
    id: 'demo-gaming', title: 'Ascend — Esports Opener', kind: 'demo', category: 'Gaming Intros',
    tags: 'gaming,esports,intro,glitch', description: 'Aggressive red metal type, floating debris and a hostile glitch grade. Duplicate it for team intros and swap the accent color per player.',
    thumbnail: '/thumbs/demo-gaming.jpg', views: 16780, likes: 356, featured: 0, weight: 72, data,
  });
}

// 9. LOGO REVEAL -------------------------------------------------------------------
{
  const logo = img('RTBRT Logo', '/media/rtbrt-logo.svg', {
    id: 'logo_img', transform: { position: [0, 1.8, 0.3], scale: [4.6, 1.53, 1] },
    image: { fit: 'contain' },
    appearance: { opacity: 1, metalness: 0.2, roughness: 0.4, emissive: '#0e4a56', emissiveIntensity: 0.4, glow: 0.3, unlit: true },
  });
  T(logo, 'appearance.opacity', [kf(0.8, 0, 'easeOut'), kf(1.8, 1)]);
  T(logo, 'transform.scale.x', [kf(0.8, 3.4, 'easeOut'), kf(2.1, 4.6)]);
  T(logo, 'transform.scale.y', [kf(0.8, 1.13, 'easeOut'), kf(2.1, 1.53)]);

  const rings = [0, 1].map((i) => {
    const r = O('shape', `Halo ${i + 1}`, {
      shape: { kind: 'torus' },
      transform: { position: [0, 1.8, -0.6 - i * 0.5], rotation: [0.12, 0, 0], scale: [2.2 + i * 0.7, 2.2 + i * 0.7, 2.2 + i * 0.7] },
      appearance: { color: '#061418', emissive: '#22d3ee', emissiveIntensity: 0.8, metalness: 1, roughness: 0.15, glow: 0.6 },
    });
    T(r, 'transform.rotation.y', [kf(0, 0), kf(7, PI * 2)]);
    T(r, 'transform.rotation.z', [kf(0, i * 0.4), kf(7, i * 0.4 + PI)]);
    T(r, 'appearance.opacity', [kf(0, 0), kf(1, 1), kf(6.4, 1), kf(7, 0)]);
    return r;
  });

  const line = O('shape', 'Signature Rule', {
    shape: { kind: 'cube' },
    transform: { position: [0, 0.72, 0.35], scale: [2.2, 0.012, 0.02] },
    appearance: { color: '#0a1a20', emissive: '#22d3ee', emissiveIntensity: 1.7, glow: 1 },
  });
  T(line, 'transform.scale.x', [kf(2.2, 0.01, 'easeOut'), kf(3.2, 4.2)]);
  T(line, 'appearance.opacity', [kf(2.2, 0), kf(2.8, 1)]);

  const tagline = txt2d('Studio Line', 'MOTION  /  3D  /  FILM', {
    text: { content: 'MOTION  /  3D  /  FILM', size: 0.17, letterSpacing: 0.4, weight: 500 },
    transform: { position: [0, 0.35, 0.35] },
    appearance: { color: '#9fdfe9', unlit: true, emissive: '#22d3ee', emissiveIntensity: 0.2 },
  });
  T(tagline, 'appearance.opacity', [kf(2.8, 0), kf(3.6, 1), kf(6.4, 1), kf(7, 0)]);

  const dust = O('particles', 'Logo Dust', {
    particles: { preset: 'energy', count: 500, size: 0.024, speed: 0.35, spread: 6, color: '#22d3ee', color2: '#9cecff', lifetime: 4, gravity: -0.03, opacity: 0.5, area: [9, 4, 3] },
    transform: { position: [0, 1.7, 0] },
  });

  const data = project({
    name: 'RTBRT Logo Reveal', duration: 7,
    background: { color: '#020507', color2: '#071820', fog: { enabled: false } },
    environment: { preset: 'dark', intensity: 0.75 },
    camera: camera({ position: [0, 1.9, 10.5], target: [0, 1.5, 0], fov: 38, tracks: {
      'camera.position.z': [kf(0, 12), kf(2.5, 9.2), kf(7, 8.8)],
      'camera.fov': [kf(0, 42), kf(2.5, 37)],
      'camera.target.y': [kf(0, 1.7), kf(3, 1.55)],
    } }),
    objects: [logo, ...rings, line, tagline, dust,
      lightObj('Cyan Core', [0, 2, 3], '#22d3ee', 100, 'point'),
      lightObj('White Top', [0, 6, 2], '#ffffff', 90, 'spot', { light: { angle: 0.6, penumbra: 0.7 } })],
    effects: effects({
      bloom: { enabled: true, strength: 0.8, radius: 0.7, threshold: 0.6 },
      chromatic: { enabled: true, amount: 0.0008 },
      vignette: { enabled: true, amount: 0.55 },
    }),
    meta: { category: 'Logo Reveals', tags: ['logo', 'reveal', 'rtbrt', 'cyan'] },
  });
  OFFICIAL.push({
    id: 'demo-logo-reveal', title: 'RTBRT Logo Reveal', kind: 'demo', category: 'Logo Reveals',
    tags: 'logo,reveal,brand,intro', description: 'A clean cyan logo reveal with orbital halos and a precision signature line. Replace the imported logo and its animation is preserved.',
    thumbnail: '/thumbs/demo-logo-reveal.jpg', views: 20140, likes: 398, featured: 1, weight: 90, data,
  });
}

// 10. SPECTRUM VISUALIZER ----------------------------------------------------------
{
  const audio = { name: 'pulse-demo.wav', src: '/audio/pulse-demo.wav', duration: 10, trimStart: 0, trimEnd: 0, volume: 0.7, muted: false, loop: true };
  const palette = ['#22d3ee', '#3ce0f0', '#7cefff', '#f5a524', '#ff8f4d', '#ff5ce1'];
  const bars = [];
  for (let i = 0; i < 17; i++) {
    const centered = Math.abs(i - 8) / 8;
    const x = (i - 8) * 0.62;
    const band = centered < 0.34 ? 'bass' : centered < 0.7 ? 'mid' : 'treble';
    const color = palette[i % palette.length];
    const bar = O('shape', `Bar ${String(i + 1).padStart(2, '0')}`, {
      shape: { kind: 'cube' },
      transform: { position: [x, -1.15, 0], scale: [0.36, 0.5, 0.36] },
      appearance: { color: '#071014', emissive: color, emissiveIntensity: 1.5, metalness: 0.8, roughness: 0.25, glow: 0.8 },
    });
    T(bar, 'transform.scale.y', [kf(0, 0.25), kf(5, 0.6 + Math.sin(i) * 0.2), kf(10, 0.25)]);
    M(bar, band, 'transform.scale.y', { max: 3.4, sensitivity: 1.7, threshold: 0.2, curve: 1.5, smoothing: 0.18 });
    M(bar, band, 'appearance.glow', { max: 1.4, sensitivity: 1.3, threshold: 0.25 });
    bars.push(bar);
  }
  const title = chrome(txt3d('SPECTRUM', 'SPECTRUM', {
    id: 'txt_spec', text: { size: 1.02, extrude: 0.26, bevel: 0.03, bevelSize: 0.016, letterSpacing: 0.1 },
    transform: { position: [0, 2.35, -0.5], rotation: [-0.04, -0.12, 0] },
  }));
  T(title, 'transform.rotation.y', [kf(0, -0.24), kf(10, 0.14)]);
  M(title, 'mid', 'appearance.glow', { max: 1.1, threshold: 0.3 });
  const sub = txt2d('Caption', 'REAL-TIME AUDIO ANALYSIS  /  7 BAND FFT', {
    text: { content: 'REAL-TIME AUDIO ANALYSIS  /  7 BAND FFT', size: 0.16, letterSpacing: 0.24, weight: 500 },
    transform: { position: [0, 1.55, -0.4] },
    appearance: { color: '#8fdfe9', unlit: true },
  });
  const grid = img('Backdrop Grid', '/media/grid-bg.svg', {
    transform: { position: [0, 1.7, -6], scale: [18, 10, 1] },
    image: { fit: 'cover' }, appearance: { opacity: 0.5, unlit: true, metalness: 0, roughness: 1 },
  });
  const data = project({
    name: 'Spectrum Music Visualizer', duration: 10,
    background: { color: '#020407', color2: '#06131a' },
    environment: { preset: 'dark', intensity: 0.7 },
    camera: camera({ position: [0, 1.2, 9.6], target: [0, 0.5, 0], fov: 43, tracks: {
      'camera.position.x': [kf(0, -0.6), kf(5, 0.7), kf(10, 0.2)],
      'camera.position.y': [kf(0, 1.5), kf(5, 0.9), kf(10, 1.3)],
    } }),
    objects: [grid, title, sub, ...bars,
      lightObj('Cyan Left', [-4, 3, 3], '#22d3ee', 110, 'point'),
      lightObj('Amber Right', [4, 2.5, 2], '#f5a524', 90, 'point')],
    audio,
    effects: effects({
      bloom: { enabled: true, strength: 0.9, radius: 0.6, threshold: 0.55 },
      vignette: { enabled: true, amount: 0.55 },
      chromatic: { enabled: true, amount: 0.0008 },
    }),
    meta: { category: 'Music Visualizers', tags: ['audio-reactive', 'visualizer', 'fft', 'bars'] },
  });
  OFFICIAL.push({
    id: 'demo-visualizer', title: 'Spectrum Music Visualizer', kind: 'demo', category: 'Music Visualizers',
    tags: 'audio-reactive,visualizer,music,bars', description: '17 GPU bars driven by the pre-analysed FFT spectrum of the timeline audio. Swap the track and the visuals follow automatically.',
    thumbnail: '/thumbs/demo-visualizer.jpg', views: 24380, likes: 512, featured: 1, weight: 115, data,
  });
}

// 11. YOUTUBE INTRO ---------------------------------------------------------------
{
  const button = O('shape', 'Red Plate', {
    shape: { kind: 'cube' },
    transform: { position: [0, 0.35, -0.1], scale: [3.7, 1.05, 0.08] },
    appearance: { color: '#6e0d0d', emissive: '#ff2222', emissiveIntensity: 0.7, metalness: 0.7, roughness: 0.3, glow: 0.4 },
  });
  T(button, 'transform.scale.x', [kf(0.5, 0.01, 'easeOut'), kf(1.2, 3.7, 'easeOut')]);
  T(button, 'transform.scale.y', [kf(0.5, 0.01, 'easeOut'), kf(1.2, 1.05, 'easeOut')]);
  const btnText = txt2d('Button Label', 'SUBSCRIBE', {
    text: { content: 'SUBSCRIBE', size: 0.46, weight: 800, letterSpacing: 0.1 },
    transform: { position: [0, 0.35, 0.1] },
    appearance: { color: '#ffffff', unlit: true, emissive: '#ffffff', emissiveIntensity: 0.15, glow: 0.2 },
  });
  T(btnText, 'appearance.opacity', [kf(1.1, 0), kf(1.5, 1)]);
  T(btnText, 'transform.scale.x', [kf(1.1, 0.7, 'easeOut'), kf(1.8, 1)]);
  T(btnText, 'transform.scale.y', [kf(1.1, 0.7, 'easeOut'), kf(1.8, 1)]);
  const top = txt2d('Channel', 'NOVA CREATES', {
    text: { content: 'NOVA CREATES', size: 0.24, weight: 600, letterSpacing: 0.4 },
    transform: { position: [0, 1.55, 0.1] },
    appearance: { color: '#f3fbff', unlit: true },
  });
  T(top, 'appearance.opacity', [kf(0.1, 0), kf(0.8, 1)]);
  const sub = txt2d('Prompt', 'NEW VIDEO EVERY FRIDAY', {
    text: { content: 'NEW VIDEO EVERY FRIDAY', size: 0.16, weight: 500, letterSpacing: 0.3 },
    transform: { position: [0, -0.45, 0.1] },
    appearance: { color: '#ffb3b3', unlit: true },
  });
  T(sub, 'appearance.opacity', [kf(1.6, 0), kf(2.2, 1)]);
  const click = O('shape', 'Cursor Burst', {
    shape: { kind: 'ring' }, transform: { position: [1.35, 0.3, 0.3], scale: [0.01, 0.01, 0.01] },
    appearance: { color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2, unlit: true, glow: 1 },
  });
  T(click, 'transform.scale.x', [kf(2.3, 0.01, 'easeOut'), kf(2.9, 2.2, 'easeOut'), kf(3.4, 0.01)]);
  T(click, 'transform.scale.y', [kf(2.3, 0.01, 'easeOut'), kf(2.9, 2.2, 'easeOut'), kf(3.4, 0.01)]);
  const data = project({
    name: 'Subscribe — YouTube Intro', duration: 5,
    background: { color: '#0a1017', color2: '#171c24' },
    environment: { preset: 'studio', intensity: 0.9 },
    camera: camera({ position: [0, 0.4, 9], target: [0, 0.4, 0], fov: 38, tracks: {
      'camera.position.z': [kf(0, 9.8), kf(1.2, 8.6), kf(5, 8.5)],
    } }),
    objects: [button, btnText, top, sub, click,
      lightObj('White Key', [0, 3, 3], '#ffffff', 80, 'point'),
      lightObj('Red Back', [0, 0.4, -3], '#ff2222', 120, 'point')],
    effects: effects({ bloom: { enabled: true, strength: 0.65, radius: 0.6, threshold: 0.7 }, vignette: { enabled: true, amount: 0.4 } }),
    meta: { category: 'YouTube Intros', tags: ['youtube', 'subscribe', 'intro', 'red'] },
  });
  OFFICIAL.push({
    id: 'sample-youtube', title: 'Subscribe — YouTube Intro', kind: 'sample', category: 'YouTube Intros',
    tags: 'youtube,subscribe,intro,social', description: 'A five-second subscribe sting with a kinetic red plate and cursor burst. Perfect for channel outros and vertical edits.',
    thumbnail: '/thumbs/sample-youtube.jpg', views: 7240, likes: 122, featured: 0, weight: 55, data,
  });
}

// 12. CHROME PRESET ---------------------------------------------------------------
{
  const title = chrome(txt3d('Chrome', 'CHROME', {
    id: 'txt_chrome', text: { size: 1.3, extrude: 0.5, bevel: 0.08, bevelSize: 0.04, letterSpacing: 0.1 },
    transform: { position: [0, 1.55, 0.2], rotation: [0.04, -0.18, 0] },
  }));
  T(title, 'transform.rotation.y', [kf(0, -0.36), kf(6, 0.2)]);
  T(title, 'appearance.glow', [kf(0, 0.2), kf(3, 0.55), kf(6, 0.2)]);
  const title2 = stone(txt3d('Subtitle', 'MATERIAL / 01', {
    id: 'txt_sub', text: { content: 'MATERIAL / 01', size: 0.22, extrude: 0.05, bevel: 0.008, bevelSize: 0.004, letterSpacing: 0.24 },
    transform: { position: [0, 0.62, 0.4] },
    appearance: { color: '#aeb8c2', metalness: 0.2, roughness: 0.7, unlit: true },
  }));
  T(title2, 'appearance.opacity', [kf(0.4, 0), kf(1.4, 1)]);
  const data = project({
    name: 'Chrome Reflection Title', duration: 6,
    background: { color: '#04070b', color2: '#15222e', fog: { enabled: true, near: 14, far: 42 } },
    environment: { preset: 'studio', intensity: 1.2 },
    camera: camera({ position: [0, 1.7, 8.4], target: [0, 1.4, 0], fov: 40, tracks: { 'camera.position.z': [kf(0, 9.2), kf(6, 8) ] } }),
    objects: [title, title2,
      lightObj('Soft Strip L', [-4, 3.5, 3], '#e6f4ff', 150, 'point'),
      lightObj('Soft Strip R', [4, 2.8, 2.5], '#9fd8ff', 130, 'point')],
    effects: effects({ bloom: { enabled: true, strength: 0.5, radius: 0.8, threshold: 0.8 }, vignette: { enabled: true, amount: 0.5 }, grain: { enabled: true, amount: 0.02 } }),
    meta: { category: 'Presets', tags: ['chrome', 'material', 'preset'] },
  });
  OFFICIAL.push({
    id: 'preset-chrome', title: 'Chrome Reflection Title', kind: 'preset', category: 'Presets',
    tags: 'chrome,metal,material,preset', description: 'A drop-in chrome material preset with deep extrusion, bevelled edges and studio strip lights. Apply it to any 3D title.',
    thumbnail: '/thumbs/preset-chrome.jpg', views: 6450, likes: 98, featured: 0, weight: 40, data,
  });
}

// 13. HOLOGRAM PRESET -------------------------------------------------------------
{
  const title = holo(txt3d('Hologram', 'HOLOGRAM', {
    id: 'txt_holo', text: { size: 1.02, extrude: 0.24, bevel: 0.03, bevelSize: 0.016, letterSpacing: 0.08 },
    transform: { position: [0, 1.65, 0.2] },
  }));
  T(title, 'transform.rotation.y', [kf(0, -0.3), kf(6, 0.3)]);
  T(title, 'appearance.opacity', [kf(0, 0.35), kf(2, 0.85), kf(6, 0.75)]);
  const plane = O('shape', 'Scan Plane', {
    shape: { kind: 'plane' },
    transform: { position: [0, 1.65, -1.2], rotation: [0, 0, 0], scale: [7, 3.2, 1] },
    appearance: { color: '#062428', emissive: '#22d3ee', emissiveIntensity: 0.35, metalness: 0.3, roughness: 0.6, opacity: 0.28, glow: 0.4, unlit: true },
  });
  const scan = O('shape', 'Scan Line', {
    shape: { kind: 'cube' },
    transform: { position: [0, 0.6, 0.3], scale: [5.6, 0.012, 0.01] },
    appearance: { color: '#9cf9ff', emissive: '#9cf9ff', emissiveIntensity: 2.4, unlit: true, glow: 1.4 },
  });
  T(scan, 'transform.position.y', [kf(0, 0.35), kf(3, 3.1), kf(6, 0.35)]);
  T(scan, 'appearance.opacity', [kf(0, 0.2), kf(3, 0.9), kf(6, 0.2)]);
  const dust = O('particles', 'Data Motes', {
    particles: { preset: 'energy', count: 650, size: 0.02, speed: 0.4, spread: 5, color: '#7cf7ff', color2: '#ff5ce1', lifetime: 3.4, gravity: -0.04, opacity: 0.6, area: [8, 4, 2] },
    transform: { position: [0, 1.6, 0] },
  });
  const data = project({
    name: 'Hologram Title Preset', duration: 6,
    background: { color: '#02080a', color2: '#0a2026', fog: { enabled: true, near: 12, far: 36 } },
    environment: { preset: 'dark', intensity: 0.6 },
    camera: camera({ position: [0, 1.8, 9], target: [0, 1.55, 0], fov: 42, tracks: { 'camera.position.x': [kf(0, -1), kf(6, 1)], 'camera.target.y': [kf(0, 1.6), kf(6, 1.45)] } }),
    objects: [plane, title, scan, dust,
      lightObj('Cyan Halo', [0, 2, 2], '#22d3ee', 100, 'point'),
      lightObj('Magenta Rim', [3.5, 1.2, -1], '#ff5ce1', 90, 'point')],
    effects: effects({
      bloom: { enabled: true, strength: 0.9, radius: 0.6, threshold: 0.55 },
      chromatic: { enabled: true, amount: 0.0018 },
      distortion: { enabled: true, amount: 0.08 },
      grain: { enabled: true, amount: 0.03 },
    }),
    meta: { category: 'Presets', tags: ['hologram', 'sci-fi', 'cyan', 'preset'] },
  });
  OFFICIAL.push({
    id: 'preset-hologram', title: 'Hologram Title Preset', kind: 'preset', category: 'Presets',
    tags: 'hologram,sci-fi,futuristic,preset', description: 'Translucent holographic type with a scanning beam, data motes and chromatic bleed. A one-click sci-fi look for any scene.',
    thumbnail: '/thumbs/preset-hologram.jpg', views: 7810, likes: 134, featured: 0, weight: 45, data,
  });
}

// 14. PARTICLE STORM --------------------------------------------------------------
{
  const storm = O('particles', 'Storm Core', {
    particles: { preset: 'sparks', count: 2600, size: 0.035, speed: 2.6, spread: 9, color: '#f5a524', color2: '#22d3ee', lifetime: 1.6, gravity: 0.1, opacity: 0.8, area: [8, 4, 3] },
    transform: { position: [0, 1.4, 0] },
  });
  const smoke = O('particles', 'Smoke Volume', {
    particles: { preset: 'smoke', count: 260, size: 0.38, speed: 0.25, spread: 7, color: '#1b2b33', color2: '#0b1116', lifetime: 5.5, gravity: -0.02, opacity: 0.32, area: [7, 2, 3] },
    transform: { position: [0, 1.1, -1] },
  });
  const snow = O('particles', 'Ash Fall', {
    particles: { preset: 'snow', count: 900, size: 0.02, speed: 0.12, spread: 8, color: '#d9eef5', color2: '#f5a524', lifetime: 8, gravity: 0.03, opacity: 0.4, area: [12, 5, 4] },
    transform: { position: [0, 2.2, 0] },
  });
  const title = O('text3d', 'Storm', {
    id: 'txt_storm', text: { content: 'STORM', size: 1.3, extrude: 0.32, bevel: 0.05, bevelSize: 0.02, letterSpacing: 0.14 },
    transform: { position: [0, 1.7, 0.4] },
    appearance: { color: '#0c0f12', metalness: 0.95, roughness: 0.25, emissive: '#f5a524', emissiveIntensity: 1.4, glow: 1.1 },
  });
  T(title, 'transform.rotation.y', [kf(0, -0.4), kf(6, 0.15)]);
  T(title, 'appearance.glow', [kf(0, 0.5), kf(2, 2), kf(4, 0.8), kf(6, 1.4)]);
  const data = project({
    name: 'Particle Storm', duration: 6,
    background: { color: '#030507', color2: '#0b151b', fog: { enabled: true, near: 10, far: 34 } },
    environment: { preset: 'dark', intensity: 0.6 },
    camera: camera({ position: [0, 2, 9], target: [0, 1.4, 0], fov: 45, tracks: {
      'camera.position.x': [kf(0, -4), kf(3, 1.2), kf(6, 3)],
      'camera.position.y': [kf(0, 3), kf(3, 1.6), kf(6, 2.2)],
      'camera.position.z': [kf(0, 9.5), kf(6, 7.6)],
    }, audioMap: [{ id: 'storm_cam', band: 'treble', prop: 'camera.position.x', mode: 'add', min: 0, max: 0.04, sensitivity: 1.2, smoothing: 0.2, attack: 0.01, release: 0.1, threshold: 0.25, curve: 1.2 }] }),
    objects: [storm, smoke, snow, title,
      lightObj('Amber Fire', [0, 0.4, 2], '#f5a524', 160, 'point'),
      lightObj('Cyan Rim', [-4, 3, -2], '#22d3ee', 100, 'point')],
    audio: { name: 'pulse-demo.wav', src: '/audio/pulse-demo.wav', duration: 10, trimStart: 0, trimEnd: 6, volume: 0.6, muted: false, loop: false },
    effects: effects({
      bloom: { enabled: true, strength: 1.1, radius: 0.55, threshold: 0.45 },
      chromatic: { enabled: true, amount: 0.0015 },
      vignette: { enabled: true, amount: 0.7 },
      grain: { enabled: true, amount: 0.06 },
    }),
    meta: { category: 'VFX Samples', tags: ['particles', 'fire', 'storm', 'vfx'] },
  });
  OFFICIAL.push({
    id: 'sample-particle-storm', title: 'Particle Storm', kind: 'sample', category: 'VFX Samples',
    tags: 'particles,storm,fire,vfx', description: 'Three layered particle systems — sparks, smoke and falling ash — with a camera that pushes through the storm. Audio scatters the frame.',
    thumbnail: '/thumbs/sample-particle-storm.jpg', views: 9310, likes: 176, featured: 0, weight: 62, data,
  });
}

// 15. PRODUCT PROMO ---------------------------------------------------------------
{
  const pedestal = O('shape', 'Pedestal', {
    shape: { kind: 'cylinder' },
    transform: { position: [0, -0.85, 0], scale: [1.6, 0.22, 1.6] },
    appearance: { color: '#0c1117', metalness: 0.95, roughness: 0.2, emissive: '#0b2530', emissiveIntensity: 0.4 },
  });
  const product = O('shape', 'Product', {
    shape: { kind: 'capsule' },
    transform: { position: [0, 0.55, 0], rotation: [0, 0.3, 0.08], scale: [0.55, 1.25, 0.55] },
    appearance: { color: '#dfeefb', metalness: 0.9, roughness: 0.12, emissive: '#123040', emissiveIntensity: 0.35, glow: 0.25 },
  });
  T(product, 'transform.rotation.y', [kf(0, -0.5), kf(8, PI * 2 - 0.5)]);
  T(product, 'transform.position.y', [kf(0, 0.35), kf(2, 0.8), kf(8, 0.7)]);
  const title = chrome(txt3d('Product Title', 'NOVA ONE', {
    text: { size: 0.62, extrude: 0.14, bevel: 0.02, bevelSize: 0.01, letterSpacing: 0.16 },
    transform: { position: [0, 2.1, 0.4] },
  }));
  const sub = txt2d('Product Line', 'PRECISION IN MOTION', {
    text: { content: 'PRECISION IN MOTION', size: 0.17, letterSpacing: 0.34, weight: 500 },
    transform: { position: [0, 1.6, 0.4] },
    appearance: { color: '#9fc9e6', unlit: true },
  });
  T(title, 'appearance.opacity', [kf(0.5, 0), kf(1.6, 1)]);
  T(sub, 'appearance.opacity', [kf(1.2, 0), kf(2.2, 1)]);
  const ring = O('shape', 'Orbit Ring', {
    shape: { kind: 'torus' },
    transform: { position: [0, 0.6, 0], rotation: [0.9, 0, 0], scale: [1.7, 1.7, 1.7] },
    appearance: { color: '#0b151c', emissive: '#22d3ee', emissiveIntensity: 0.9, metalness: 1, roughness: 0.2, glow: 0.6 },
  });
  T(ring, 'transform.rotation.y', [kf(0, 0), kf(8, PI * 2)]);
  const dust = O('particles', 'Studio Dust', { particles: { preset: 'dust', count: 320, size: 0.018, speed: 0.1, spread: 4, color: '#dff6ff', color2: '#5aa9ff', lifetime: 6, gravity: 0, opacity: 0.35, area: [10, 4, 4] } });
  const data = project({
    name: 'Nova One — Product Promo', duration: 8,
    background: { color: '#04070b', color2: '#101c26', fog: { enabled: true, near: 14, far: 40 } },
    environment: { preset: 'studio', intensity: 0.75 },
    camera: camera({ position: [0, 1.2, 9], target: [0, 0.7, 0], fov: 38, tracks: {
      'camera.position.x': [kf(0, -4.2), kf(4, 1.2), kf(8, 3.6)],
      'camera.position.y': [kf(0, 2.4), kf(4, 1.1), kf(8, 1.5)],
      'camera.target.y': [kf(0, 0.8), kf(8, 0.75)],
      'camera.fov': [kf(0, 44), kf(4, 36), kf(8, 40)],
    } }),
    objects: [pedestal, product, ring, title, sub, dust,
      lightObj('Key White', [-3.5, 3.5, 3], '#ffffff', 150, 'point'),
      lightObj('Cyan Accent', [3.5, 1.8, 2], '#22d3ee', 120, 'point'),
      lightObj('Back Rim', [0, 2.2, -3], '#5aa9ff', 90, 'point')],
    effects: effects({ bloom: { enabled: true, strength: 0.55, radius: 0.75, threshold: 0.75 }, vignette: { enabled: true, amount: 0.5 }, grade: { enabled: true, contrast: 1.04, saturation: 0.95, temperature: -0.04 } }),
    meta: { category: 'Promotional Videos', tags: ['product', 'promo', '3d', 'studio'] },
  });
  OFFICIAL.push({
    id: 'sample-product-promo', title: 'Nova One — Product Promo', kind: 'sample', category: 'Promotional Videos',
    tags: 'product,promo,3d,commercial', description: 'A studio product spot with an orbiting camera, chrome wordmark and a pedestal lit in cyan. Drop in a GLB product model to replace the capsule.',
    thumbnail: '/thumbs/sample-product-promo.jpg', views: 10420, likes: 189, featured: 0, weight: 65, data,
  });
}

// 16. METEOR TITLE CHASE --------------------------------------------------------
{
  const title = txt3d('METEOR Title', 'METEOR', {
    id: 'txt_meteor', text: { size: 1.15, extrude: 0.3, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.1 },
    transform: { position: [0, 2.5, 0] },
    appearance: { color: '#ffffff', metalness: 0.9, roughness: 0.38, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0, glow: 0.25 },
    material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [2, 2] } },
  });
  T(title, 'transform.position.z', [kf(0, -1.2), kf(4, 0.4), kf(10, 0)]);
  T(title, 'appearance.opacity', [kf(0, 0), kf(1.2, 1)]);
  const meteor = O('shape', 'Meteor Rock', {
    shape: { kind: 'icosahedron' },
    transform: { position: [-4.2, 3.4, 0.4], scale: [0.42, 0.42, 0.42] },
    appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.95 },
    material: { preset: 'tex-rock', texture: { src: '/media/tex/rock.png', repeat: [2, 2] } },
    fx: { tail: { enabled: true, type: 'asteroid', length: 1.5, count: 110, size: 0.07, spread: 0.1, color: '#ffb347', color2: '#8f8c87', opacity: 0.95 } },
  });
  T(meteor, 'transform.position.x', [kf(0, -4.2), kf(3.2, -1.2), kf(6.5, 2.2), kf(10, 4.6)]);
  T(meteor, 'transform.position.y', [kf(0, 3.6), kf(3.2, 2.9), kf(6.5, 3.3), kf(10, 2.6)]);
  T(meteor, 'transform.rotation.z', [kf(0, 0), kf(10, -3.4)]);
  const sparks = O('particles', 'Ember Sparks', {
    particles: { preset: 'sparks', count: 800, size: 0.03, speed: 0.8, spread: 8, color: '#ffb347', color2: '#f5a524', lifetime: 2.6, gravity: 0.1, opacity: 0.7, area: [11, 4.5, 3] },
    transform: { position: [0, 1.8, -0.5] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#ffd9a0', 900, 'directional');
  const data = project({
    name: 'Meteor Title Chase', duration: 10,
    background: { type: 'gradient', color: '#0d0a06', color2: '#2a1503' },
    camera: camera({ position: [0, 2.2, 9.5], target: [0, 1.9, 0] }),
    objects: [title, meteor, sparks, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.7, radius: 0.6, threshold: 0.65 }, vignette: { enabled: true, amount: 0.55 }, glitch: { enabled: true, amount: 0.18 } }),
    meta: { category: '3D Typography', tags: ['meteor', 'asteroid-trail', 'metal-texture', 'title'] },
  });
  OFFICIAL.push({
    id: 'demo-meteor-title', title: 'Meteor Title Chase', kind: 'demo', category: '3D Typography',
    tags: 'meteor,asteroid-trail,metal-texture,title',
    description: 'A brushed-metal 3D title chased by a spinning meteor with a hot asteroid trail. Swap the texture map or retime the meteor path.',
    thumbnail: '/thumbs/demo-meteor-title.jpg', views: 13940, likes: 286, featured: 1, weight: 88, data,
  });
}

// 17. OCEAN WAVE TITLE ----------------------------------------------------------
{
  const title = txt3d('OCEAN Title', 'OCEAN', {
    id: 'txt_ocean', text: { size: 1.2, extrude: 0.26, bevel: 0.05, bevelSize: 0.026, letterSpacing: 0.14 },
    transform: { position: [0, 2.1, 0] },
    appearance: { color: '#ffffff', metalness: 0.1, roughness: 0.14, reflectivity: 1.5, emissive: '#06222e', emissiveIntensity: 0.25, glow: 0.3 },
    material: { preset: 'tex-water', texture: { src: '/media/tex/water.png', repeat: [2, 2], animate: true, speed: 0.03 } },
  });
  T(title, 'transform.position.y', [kf(0, 1.9), kf(2.5, 2.25), kf(5, 1.9), kf(7.5, 2.25), kf(10, 1.9)]);
  T(title, 'transform.rotation.z', [kf(0, 0.03), kf(2.5, -0.03), kf(5, 0.03), kf(7.5, -0.03), kf(10, 0.03)]);
  const bubbles = O('particles', 'Bubbles', {
    particles: { preset: 'dust', count: 650, size: 0.035, speed: 0.32, spread: 9, color: '#bfe9ff', color2: '#38bdf8', lifetime: 5, gravity: -0.12, opacity: 0.6, area: [11, 4.5, 3] },
    transform: { position: [0, 1.8, -0.5] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#bfe9ff', 800, 'directional');
  const data = project({
    name: 'Ocean Wave Title', duration: 10,
    background: { type: 'gradient', color: '#02121c', color2: '#083242' },
    camera: camera({ position: [0, 2.1, 9.5], target: [0, 1.9, 0] }),
    objects: [title, bubbles, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.5, radius: 0.6, threshold: 0.7 }, vignette: { enabled: true, amount: 0.5 }, distortion: { enabled: true, amount: 0.12 } }),
    meta: { category: 'Water & Nature', tags: ['ocean', 'water-texture', 'animated-texture', 'title'] },
  });
  OFFICIAL.push({
    id: 'sample-ocean-title', title: 'Ocean Wave Title', kind: 'sample', category: 'Water & Nature',
    tags: 'ocean,water-texture,title,animated',
    description: 'A living water texture flows across chunky 3D letters while bubbles rise around them. The texture animates itself - no keyframes needed for the flow.',
    thumbnail: '/thumbs/sample-ocean-title.jpg', views: 9870, likes: 204, featured: 0, weight: 78, data,
  });
}

// 18. VOLCANO ERUPTION INTRO ----------------------------------------------------
{
  const title = txt3d('VOLCANO Title', 'VOLCANO', {
    id: 'txt_volcano', text: { size: 1.1, extrude: 0.32, bevel: 0.05, bevelSize: 0.024, letterSpacing: 0.12 },
    transform: { position: [0, 2.4, 0] },
    appearance: { color: '#ffffff', metalness: 0.1, roughness: 0.45, emissive: '#ff4400', emissiveIntensity: 0.7, glow: 0.8, shader: 'lava' },
    material: { preset: 'lava-shader', texture: { src: '/media/tex/lava.png', repeat: [2, 2], animate: true, speed: 0.02 } },
  });
  T(title, 'transform.position.y', [kf(0, 3.4), kf(1.6, 2.4), kf(2.2, 2.55), kf(10, 2.4)]);
  T(title, 'appearance.glow', [kf(0, 0.2), kf(1.6, 1.1), kf(10, 0.6)]);
  const rockA = O('shape', 'Lava Rock A', {
    shape: { kind: 'icosahedron' }, transform: { position: [-3.4, 0.6, -0.4], scale: [1.1, 0.8, 0.9] },
    appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.95 },
    material: { preset: 'tex-rock', texture: { src: '/media/tex/rock.png', repeat: [2, 2] } },
  });
  const rockB = O('shape', 'Lava Rock B', {
    shape: { kind: 'icosahedron' }, transform: { position: [3.5, 0.5, -0.6], scale: [0.9, 0.65, 0.8] },
    appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.95 },
    material: { preset: 'tex-rock', texture: { src: '/media/tex/rock.png', repeat: [2, 2] } },
  });
  const debris = O('shape', 'Flying Debris', {
    shape: { kind: 'tetra' }, transform: { position: [0, 4.6, 0.2], scale: [0.3, 0.3, 0.3] },
    appearance: { color: '#ffffff', metalness: 0.05, roughness: 0.85, emissive: '#ff5a1a', emissiveIntensity: 0.5 },
    material: { preset: 'tex-rock', texture: { src: '/media/tex/rock.png', repeat: [1, 1] } },
    physics: { enabled: true, gravity: 4.2, wind: [0.4, 0, 0], velocity: [1.6, 2.2, 0], bounce: 0.5, floorY: 0.3, damping: 0.04, spin: [120, 40, 90] },
    fx: { tail: { enabled: true, type: 'asteroid', length: 1.1, count: 90, size: 0.06, spread: 0.08, color: '#ff8a3d', color2: '#ff4400', opacity: 0.95 } },
  });
  const embers = O('particles', 'Eruption Embers', {
    particles: { preset: 'explosion', count: 1100, size: 0.04, speed: 1.6, spread: 8, color: '#ff8a3d', color2: '#ffc24a', lifetime: 2.2, gravity: 0.25, opacity: 0.75, area: [10, 4.5, 3] },
    transform: { position: [0, 1.4, -0.5] },
  });
  const keyLight = lightObj('Key Light', [3, 6, 5], '#ffb27a', 900, 'directional');
  const data = project({
    name: 'Volcano Eruption Intro', duration: 10,
    background: { type: 'gradient', color: '#120605', color2: '#33100a' },
    camera: camera({ position: [0, 2.2, 9.5], target: [0, 1.9, 0] }),
    objects: [title, rockA, rockB, debris, embers, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.85, radius: 0.65, threshold: 0.6 }, vignette: { enabled: true, amount: 0.6 }, chromatic: { enabled: true, amount: 0.0012 } }),
    meta: { category: 'VFX Samples', tags: ['volcano', 'lava', 'shader', 'physics', 'particles'] },
  });
  OFFICIAL.push({
    id: 'sample-volcano-intro', title: 'Volcano Eruption Intro', kind: 'sample', category: 'VFX Samples',
    tags: 'volcano,lava,shader,physics,eruption',
    description: 'Molten shader letters erupt over rock-textured boulders while a physics debris chunk arcs through the air trailing asteroid fire.',
    thumbnail: '/thumbs/sample-volcano-intro.jpg', views: 12180, likes: 257, featured: 0, weight: 82, data,
  });
}

// 19. FAIRY DUST TAIL MAKER -----------------------------------------------------
{
  const knot = O('shape', 'Prism Knot', {
    id: 'knot', shape: { kind: 'torusKnot' },
    transform: { position: [0, 2, 0], scale: [0.8, 0.8, 0.8] },
    appearance: { color: '#bfefff', metalness: 0.65, roughness: 0.12, reflectivity: 1.4, emissive: '#0a2432', emissiveIntensity: 0.35, glow: 0.4, shader: 'iridescent' },
    material: { preset: 'iridescent' },
    fx: { tail: { enabled: true, type: 'fairy', length: 1.5, count: 130, size: 0.05, spread: 0.14, color: '#f5c95c', color2: '#22d3ee', opacity: 0.95 } },
  });
  T(knot, 'transform.position.x', [kf(0, -2.4), kf(2.5, 0), kf(5, 2.4), kf(7.5, 0), kf(10, -2.4)]);
  T(knot, 'transform.position.y', [kf(0, 2.1), kf(1.25, 2.9), kf(2.5, 2.1), kf(3.75, 1.4), kf(5, 2.1), kf(6.25, 2.9), kf(7.5, 2.1), kf(8.75, 1.4), kf(10, 2.1)]);
  T(knot, 'transform.rotation.y', [kf(0, 0), kf(10, 4.4)]);
  const label = txt2d('Preset Label', 'FAIRY DUST', {
    text: { size: 0.34, letterSpacing: 0.3, weight: 700 },
    appearance: { color: '#f5d98a', emissive: '#f5a524', emissiveIntensity: 0.6, glow: 0.7 },
    transform: { position: [0, 0.85, 0.4] },
  });
  const motes = O('particles', 'Magic Motes', {
    particles: { preset: 'energy', count: 420, size: 0.028, speed: 0.4, spread: 7, color: '#c084fc', color2: '#22d3ee', lifetime: 3.6, gravity: -0.04, opacity: 0.65, area: [10, 4, 3] },
    transform: { position: [0, 1.8, -0.6] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#d9c8ff', 800, 'directional');
  const data = project({
    name: 'Fairy Dust Tail Maker', duration: 10,
    background: { type: 'gradient', color: '#0d0716', color2: '#24103a' },
    camera: camera({ position: [0, 2.1, 9.5], target: [0, 1.9, 0] }),
    objects: [knot, label, motes, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.8, radius: 0.65, threshold: 0.6 }, vignette: { enabled: true, amount: 0.5 } }),
    meta: { category: 'Presets', tags: ['fairy-tail', 'iridescent', 'shader', 'preset'] },
  });
  OFFICIAL.push({
    id: 'preset-fairy-maker', title: 'Fairy Dust Tail Maker', kind: 'preset', category: 'Presets',
    tags: 'fairy-tail,iridescent,shader,trail',
    description: 'An iridescent prism knot loops through the frame streaming fairy dust. Attach the tail to any layer and it follows your motion.',
    thumbnail: '/thumbs/preset-fairy-maker.jpg', views: 15320, likes: 318, featured: 1, weight: 90, data,
  });
}

// 20. SMOKE SIGNAL TITLE --------------------------------------------------------
{
  const title = txt3d('SMOKE Signal', 'SMOKE', {
    id: 'txt_smoke', text: { size: 1.05, extrude: 0.24, bevel: 0.03, bevelSize: 0.018, letterSpacing: 0.16 },
    transform: { position: [0, 2.2, 0] },
    appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.95 },
    material: { preset: 'tex-rock', texture: { src: '/media/tex/rock.png', repeat: [2, 2] } },
    fx: { tail: { enabled: true, type: 'smoke', length: 2.2, count: 110, size: 0.17, spread: 0.2, color: '#8fa3b3', color2: '#3d4a55', opacity: 0.55 } },
  });
  T(title, 'transform.position.x', [kf(0, -1.6), kf(5, 0.2), kf(10, 1.8)]);
  T(title, 'transform.position.y', [kf(0, 1.7), kf(5, 2.3), kf(10, 1.9)]);
  T(title, 'transform.rotation.y', [kf(0, -0.25), kf(10, 0.25)]);
  const smoke = O('particles', 'Ambient Smoke', {
    particles: { preset: 'smoke', count: 340, size: 0.3, speed: 0.3, spread: 8, color: '#8fa3b3', color2: '#141a20', lifetime: 5.5, gravity: -0.02, opacity: 0.4, area: [11, 4, 3] },
    transform: { position: [0, 1.6, -0.8] },
  });
  const keyLight = lightObj('Key Light', [-4, 6, 5], '#cfe0ee', 750, 'directional');
  const data = project({
    name: 'Smoke Signal Title', duration: 10,
    background: { type: 'gradient', color: '#0a0d10', color2: '#1c2329' },
    camera: camera({ position: [0, 2.1, 9.5], target: [0, 1.9, 0] }),
    objects: [title, smoke, keyLight],
    effects: effects({ vignette: { enabled: true, amount: 0.6 }, grade: { enabled: true, contrast: 1.08, saturation: 0.85, temperature: -0.05 } }),
    meta: { category: 'Presets', tags: ['smoke', 'smoke-tail', 'rock-texture', 'preset'] },
  });
  OFFICIAL.push({
    id: 'preset-smoke-signal', title: 'Smoke Signal Title', kind: 'preset', category: 'Presets',
    tags: 'smoke,smoke-tail,rock-texture,title',
    description: 'A stone-textured title drifts through frame dragging a soft smoke trail behind it. Swap the tail type for fire, magic or fairy dust.',
    thumbnail: '/thumbs/preset-smoke-signal.jpg', views: 8640, likes: 171, featured: 0, weight: 72, data,
  });
}

// 21. GRAVITY PLAYGROUND --------------------------------------------------------
{
  const ground = O('shape', 'Land Ground', {
    shape: { kind: 'plane' },
    transform: { position: [0, 0.02, 0], rotation: [-Math.PI / 2, 0, 0], scale: [7, 4.5, 1] },
    appearance: { color: '#ffffff', metalness: 0, roughness: 0.92 },
    material: { preset: 'tex-land', texture: { src: '/media/tex/land.png', repeat: [3, 3] } },
  });
  const ball = (name, x, y, color, velocity, spin) => O('shape', name, {
    shape: { kind: 'sphere' },
    transform: { position: [x, y, 0.2], scale: [0.38, 0.38, 0.38] },
    appearance: { color, metalness: 0.35, roughness: 0.3, emissive: color, emissiveIntensity: 0.35, glow: 0.5 },
    physics: { enabled: true, gravity: 5.2, wind: [0, 0, 0], velocity, bounce: 0.62, floorY: 0.4, damping: 0.03, spin },
  });
  const balls = [
    ball('Cyan Ball', -3.2, 4.4, '#22d3ee', [1.2, 0, 0], [30, 60, 0]),
    ball('Amber Ball', -1.4, 5.6, '#f5a524', [0.4, -0.5, 0], [0, 40, 80]),
    ball('Pink Ball', 0.4, 4.9, '#ff4f9a', [-0.8, 0.4, 0], [70, 0, 20]),
    ball('Violet Ball', 2.1, 5.9, '#a78bfa', [-0.3, 0, 0], [20, 90, 0]),
    ball('Green Ball', 3.4, 4.2, '#34d399', [-1.4, 0.6, 0], [0, 0, 50]),
  ];
  balls[2].fx = { tail: { enabled: true, type: 'magic', length: 1.1, count: 80, size: 0.05, spread: 0.1, color: '#ff4f9a', color2: '#c084fc', opacity: 0.9 } };
  const title = txt2d('GRAVITY Label', 'GRAVITY PLAYGROUND', {
    text: { size: 0.3, letterSpacing: 0.24, weight: 700 },
    appearance: { color: '#bfe9ff', emissive: '#22d3ee', emissiveIntensity: 0.5, glow: 0.6 },
    transform: { position: [0, 4.35, 0.4] },
  });
  const keyLight = lightObj('Key Light', [4, 7, 5], '#d9f2ff', 900, 'directional');
  const data = project({
    name: 'Gravity Playground', duration: 10,
    background: { type: 'gradient', color: '#05080c', color2: '#0c1a22' },
    camera: camera({ position: [0, 2.6, 10.5], target: [0, 1.8, 0] }),
    objects: [ground, ...balls, title, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.6, radius: 0.6, threshold: 0.65 }, vignette: { enabled: true, amount: 0.5 } }),
    meta: { category: 'VFX Samples', tags: ['physics', 'gravity', 'bounce', 'land-texture'] },
  });
  OFFICIAL.push({
    id: 'demo-gravity-play', title: 'Gravity Playground', kind: 'demo', category: 'VFX Samples',
    tags: 'physics,gravity,bounce,land-texture,sample',
    description: 'Five physics balls drop, spin and bounce over a land-textured ground - zero keyframes. Tweak gravity, bounce or wind and replay.',
    thumbnail: '/thumbs/demo-gravity-play.jpg', views: 11860, likes: 243, featured: 0, weight: 84, data,
  });
}

// 22. AURORA BOREALIS TITLE -----------------------------------------------------
{
  const title = txt3d('AURORA Title', 'AURORA', {
    id: 'txt_aurora', text: { size: 1.15, extrude: 0.26, bevel: 0.05, bevelSize: 0.024, letterSpacing: 0.18 },
    transform: { position: [0, 2.3, 0] },
    appearance: { color: '#bfefff', metalness: 0.65, roughness: 0.12, reflectivity: 1.4, emissive: '#0a2432', emissiveIntensity: 0.35, glow: 0.4, shader: 'iridescent' },
    material: { preset: 'iridescent' },
  });
  T(title, 'transform.rotation.y', [kf(0, -0.3), kf(10, 0.3)]);
  T(title, 'appearance.glow', [kf(0, 0.25), kf(5, 0.7), kf(10, 0.3)]);
  const orb = O('shape', 'Aurora Orb', {
    shape: { kind: 'sphere' }, transform: { position: [-2.6, 3.1, -0.6], scale: [0.4, 0.4, 0.4] },
    appearance: { color: '#123a4d', metalness: 0.4, roughness: 0.2, emissive: '#5eead4', emissiveIntensity: 1.2, glow: 1 },
    material: { preset: 'neon' },
    fx: { tail: { enabled: true, type: 'magic', length: 1.6, count: 110, size: 0.05, spread: 0.16, color: '#5eead4', color2: '#c084fc', opacity: 0.9 } },
  });
  T(orb, 'transform.position.x', [kf(0, -2.6), kf(5, 2.6), kf(10, -2.6)]);
  T(orb, 'transform.position.y', [kf(0, 3.1), kf(2.5, 3.7), kf(5, 3.1), kf(7.5, 2.6), kf(10, 3.1)]);
  const curtain = O('particles', 'Aurora Curtain', {
    particles: { preset: 'energy', count: 800, size: 0.035, speed: 0.5, spread: 10, color: '#5eead4', color2: '#7cf7ff', lifetime: 4, gravity: -0.03, opacity: 0.6, area: [13, 3.5, 2] },
    transform: { position: [0, 3.4, -1.2] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#a5f3fc', 850, 'directional');
  const data = project({
    name: 'Aurora Borealis Title', duration: 10,
    background: { type: 'gradient', color: '#04121a', color2: '#123a4d' },
    camera: camera({ position: [0, 2.3, 9.5], target: [0, 2.1, 0] }),
    objects: [title, orb, curtain, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.75, radius: 0.65, threshold: 0.62 }, vignette: { enabled: true, amount: 0.55 }, kaleidoscope: { enabled: false, segments: 8 } }),
    meta: { category: '3D Typography', tags: ['aurora', 'iridescent', 'kaleidoscope', 'magic-tail'] },
  });
  OFFICIAL.push({
    id: 'demo-aurora-title', title: 'Aurora Borealis Title', kind: 'demo', category: '3D Typography',
    tags: 'aurora,iridescent,kaleidoscope,magic-tail',
    description: 'Iridescent shader letters shimmer under a drifting magic orb. Enable the Kaleidoscope filter in FX to mirror the whole sky.',
    thumbnail: '/thumbs/demo-aurora-title.jpg', views: 17420, likes: 361, featured: 1, weight: 96, data,
  });
}

// 23. CHROME CITY FLYTHROUGH ----------------------------------------------------
{
  const buildings = [];
  const palette = ['#d9ecff', '#9fb3c8', '#f7c96b', '#8cf9ff'];
  let seedX = -6;
  for (let i = 0; i < 9; i++) {
    const h = 1.6 + ((i * 37) % 10) * 0.35;
    buildings.push(O('shape', `Tower ${i + 1}`, {
      shape: { kind: 'cube' },
      transform: { position: [seedX, h / 2, -1.5 - (i % 3)], scale: [0.9, h, 0.9] },
      appearance: { color: i % 3 === 0 ? '#0d1620' : '#131e29', metalness: 0.85, roughness: 0.28, emissive: palette[i % palette.length], emissiveIntensity: 0.12, reflectivity: 1.1 },
      material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [1, 2] } },
    }));
    seedX += 1.55;
  }
  const title = txt3d('CHROME CITY', 'CHROME CITY', {
    id: 'txt_chrome_city', text: { size: 0.62, extrude: 0.22, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.12 },
    transform: { position: [0, 3.4, 1.2] },
    appearance: { color: '#ffffff', metalness: 1, roughness: 0.06, reflectivity: 1.4, emissive: '#0a1a24', emissiveIntensity: 0.3, glow: 0.3 },
    material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [2, 1] } },
  });
  T(title, 'transform.position.y', [kf(0, 3.1), kf(5, 3.5), kf(10, 3.2)]);
  const cam = camera({ position: [-5.5, 2.1, 7.5], target: [0.5, 1.8, -0.5] });
  T(cam, 'camera.position.x', [kf(0, -5.5), kf(5, 0), kf(10, 5.5)]);
  T(cam, 'camera.position.z', [kf(0, 7.5), kf(5, 9), kf(10, 7.5)]);
  T(cam, 'camera.target.x', [kf(0, 0.5), kf(10, -0.5)]);
  const keyLight = lightObj('Key Light', [5, 7, 6], '#d9ecff', 950, 'directional');
  const rim = lightObj('Rim Light', [-5, 4, -3], '#22d3ee', 500, 'point');
  const data = project({
    name: 'Chrome City Flythrough', duration: 10,
    background: { type: 'gradient', color: '#05080c', color2: '#14202b' },
    camera: cam,
    objects: [...buildings, title, keyLight, rim],
    effects: effects({ bloom: { enabled: true, strength: 0.55, radius: 0.6, threshold: 0.68 }, vignette: { enabled: true, amount: 0.5 }, chromatic: { enabled: true, amount: 0.0008 } }),
    meta: { category: '3D Typography', tags: ['city', 'flythrough', 'chrome', 'camera-move'] },
  });
  OFFICIAL.push({
    id: 'sample-chrome-city', title: 'Chrome City Flythrough', kind: 'sample', category: '3D Typography',
    tags: 'city,flythrough,chrome,camera-move',
    description: 'A dolly ride past brushed-metal towers under a chrome wordmark. Swap in your own skyline shapes or retime the camera tracks.',
    thumbnail: '/thumbs/sample-chrome-city.jpg', views: 11040, likes: 219, featured: 0, weight: 80, data,
  });
}

// 24. NEON VORTEX LOOP ----------------------------------------------------------
{
  const vortex = O('shape', 'Plasma Vortex', {
    id: 'vortex', shape: { kind: 'torusKnot' },
    transform: { position: [0, 2.1, 0], scale: [1.1, 1.1, 1.1] },
    appearance: { color: '#1b0530', metalness: 0.4, roughness: 0.3, emissive: '#7c3aed', emissiveIntensity: 0.9, glow: 1.1, shader: 'plasma' },
    material: { preset: 'plasma' },
    fx: { tail: { enabled: true, type: 'magic', length: 1.3, count: 100, size: 0.05, spread: 0.18, color: '#ff5ce1', color2: '#22d3ee', opacity: 0.9 } },
  });
  T(vortex, 'transform.rotation.y', [kf(0, 0), kf(10, 6.28)]);
  T(vortex, 'transform.rotation.x', [kf(0, 0.2), kf(10, 2.2)]);
  T(vortex, 'transform.position.y', [kf(0, 1.9), kf(5, 2.4), kf(10, 1.9)]);
  const ring = O('shape', 'Neon Ring', {
    shape: { kind: 'torus' }, transform: { position: [0, 2.1, -0.4], rotation: [0.4, 0, 0], scale: [1.9, 1.9, 1.9] },
    appearance: { color: '#051015', emissive: '#ff5ce1', emissiveIntensity: 2.2, glow: 1.4 },
    material: { preset: 'neon' },
  });
  T(ring, 'transform.rotation.z', [kf(0, 0), kf(10, 1.2)]);
  const label = txt2d('VORTEX Label', 'NEON VORTEX', {
    text: { size: 0.3, letterSpacing: 0.34, weight: 700 },
    appearance: { color: '#ffd7f8', emissive: '#ff5ce1', emissiveIntensity: 0.7, glow: 0.8 },
    transform: { position: [0, 0.8, 0.6] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#ff9df0', 800, 'directional');
  const data = project({
    name: 'Neon Vortex Loop', duration: 10,
    background: { type: 'gradient', color: '#0d0218', color2: '#2a0a45' },
    camera: camera({ position: [0, 2.2, 9.5], target: [0, 2, 0] }),
    objects: [vortex, ring, label, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.9, radius: 0.7, threshold: 0.55 }, neon: { enabled: true, amount: 0.5 }, vignette: { enabled: true, amount: 0.55 } }),
    meta: { category: 'Presets', tags: ['neon', 'plasma-shader', 'loop', 'preset'] },
  });
  OFFICIAL.push({
    id: 'preset-neon-vortex', title: 'Neon Vortex Loop', kind: 'preset', category: 'Presets',
    tags: 'neon,plasma-shader,loop,vortex',
    description: 'A plasma-shader knot spins inside a neon ring with a magic swirl trail. Loops cleanly for stream intros and outros.',
    thumbnail: '/thumbs/preset-neon-vortex.jpg', views: 14260, likes: 298, featured: 0, weight: 86, data,
  });
}

// 25. VERTICAL STORY INTRO (1080x1920) ------------------------------------------
{
  const title = txt2d('STORY Title', 'YOUR STORY', {
    id: 'txt_story', text: { size: 0.62, weight: 800, letterSpacing: 0.08 },
    appearance: { color: '#ffffff', emissive: '#f0abfc', emissiveIntensity: 0.35, glow: 0.5 },
    transform: { position: [0, 6.4, 0.4] },
  });
  T(title, 'transform.position.y', [kf(0, 7.4), kf(1.4, 6.4), kf(8, 6.2), kf(10, 6.6)]);
  const sub = txt2d('Story Sub', 'swipe up to watch', {
    text: { size: 0.3, weight: 600, letterSpacing: 0.06 },
    appearance: { color: '#fbcfe8', glow: 0.3 },
    transform: { position: [0, 5.6, 0.4] },
  });
  T(sub, 'appearance.opacity', [kf(0, 0), kf(2, 1), kf(10, 1)]);
  const orb = O('shape', 'Story Orb', {
    shape: { kind: 'sphere' }, transform: { position: [0, 3.4, 0], scale: [1.15, 1.15, 1.15] },
    appearance: { color: '#2a0a45', metalness: 0.4, roughness: 0.2, emissive: '#f0abfc', emissiveIntensity: 0.8, glow: 0.9, shader: 'plasma' },
    material: { preset: 'plasma' },
    fx: { tail: { enabled: true, type: 'fairy', length: 1.4, count: 100, size: 0.06, spread: 0.2, color: '#f0abfc', color2: '#f5c95c', opacity: 0.9 } },
  });
  T(orb, 'transform.position.y', [kf(0, 3), kf(5, 3.9), kf(10, 3)]);
  T(orb, 'transform.rotation.y', [kf(0, 0), kf(10, 3.14)]);
  const motes = O('particles', 'Story Motes', {
    particles: { preset: 'energy', count: 500, size: 0.04, speed: 0.5, spread: 5, color: '#f0abfc', color2: '#f5c95c', lifetime: 3.4, gravity: -0.05, opacity: 0.65, area: [5, 9, 2] },
    transform: { position: [0, 4.4, -0.8] },
  });
  const keyLight = lightObj('Key Light', [3, 7, 5], '#fbcfe8', 850, 'directional');
  const data = project({
    name: 'Vertical Story Intro', width: 1080, height: 1920, duration: 10,
    background: { type: 'gradient', color: '#160a24', color2: '#3b1155' },
    camera: camera({ position: [0, 4.6, 13], target: [0, 4.4, 0], fov: 46 }),
    objects: [title, sub, orb, motes, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.7, radius: 0.65, threshold: 0.6 }, vignette: { enabled: true, amount: 0.45 } }),
    meta: { category: 'Social & Vertical', tags: ['vertical', 'story', '1080x1920', 'mobile'] },
  });
  OFFICIAL.push({
    id: 'sample-story-intro', title: 'Vertical Story Intro', kind: 'sample', category: 'Social & Vertical',
    tags: 'vertical,story,1080x1920,mobile',
    description: 'A portrait 1080x1920 intro built for stories and reels: glowing plasma orb, fairy trail and big readable type.',
    thumbnail: '/thumbs/sample-story-intro.jpg', views: 16890, likes: 342, featured: 1, weight: 92, data,
  });
}

// 26. TIKTOK LOOP TITLE (1080x1920) ---------------------------------------------
{
  const title = txt3d('LOOP Title', 'LOOP', {
    id: 'txt_loop', text: { size: 1.5, extrude: 0.3, bevel: 0.05, bevelSize: 0.026, letterSpacing: 0.2 },
    transform: { position: [0, 5.6, 0] },
    appearance: { color: '#ffffff', metalness: 0.1, roughness: 0.14, reflectivity: 1.5, emissive: '#06222e', emissiveIntensity: 0.25, glow: 0.3 },
    material: { preset: 'tex-water', texture: { src: '/media/tex/water.png', repeat: [2, 2], animate: true, speed: 0.03 } },
  });
  T(title, 'transform.rotation.y', [kf(0, -0.4), kf(10, 0.4)]);
  T(title, 'transform.position.y', [kf(0, 5.4), kf(5, 5.8), kf(10, 5.4)]);
  const ring = O('shape', 'Loop Ring', {
    shape: { kind: 'torus' }, transform: { position: [0, 3.1, 0], rotation: [1.1, 0, 0], scale: [1.5, 1.5, 1.5] },
    appearance: { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 2.2, glow: 1.4 },
    material: { preset: 'neon' },
    fx: { tail: { enabled: true, type: 'fairy', length: 1.2, count: 90, size: 0.05, spread: 0.12, color: '#22d3ee', color2: '#f5c95c', opacity: 0.9 } },
  });
  T(ring, 'transform.rotation.z', [kf(0, 0), kf(10, 6.28)]);
  const cta = txt2d('CTA Label', 'watch till the end', {
    text: { size: 0.34, weight: 700, letterSpacing: 0.04 },
    appearance: { color: '#bfe9ff', emissive: '#22d3ee', emissiveIntensity: 0.5, glow: 0.6 },
    transform: { position: [0, 1.7, 0.4] },
  });
  const keyLight = lightObj('Key Light', [3, 7, 5], '#bfe9ff', 850, 'directional');
  const data = project({
    name: 'TikTok Loop Title', width: 1080, height: 1920, duration: 10,
    background: { type: 'gradient', color: '#0a0d10', color2: '#0f2a33' },
    camera: camera({ position: [0, 4.4, 13], target: [0, 4.2, 0], fov: 46 }),
    objects: [title, ring, cta, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.7, radius: 0.65, threshold: 0.6 }, vignette: { enabled: true, amount: 0.45 } }),
    meta: { category: 'Social & Vertical', tags: ['vertical', 'tiktok', '1080x1920', 'loop'] },
  });
  OFFICIAL.push({
    id: 'sample-tiktok-loop', title: 'TikTok Loop Title', kind: 'sample', category: 'Social & Vertical',
    tags: 'vertical,tiktok,1080x1920,loop',
    description: 'A seamless portrait loop: water-textured LOOP letters over a spinning neon ring with a fairy-dust trail. Made for short-form video.',
    thumbnail: '/thumbs/sample-tiktok-loop.jpg', views: 13570, likes: 271, featured: 0, weight: 83, data,
  });
}

// 27. ROGUE PROTOCOL — ACTION TITLE --------------------------------------------
{
  const title = txt3d('ROGUE Title', 'ROGUE', {
    id: 'txt_rogue', text: { size: 1.25, extrude: 0.34, bevel: 0.05, bevelSize: 0.024, letterSpacing: 0.1 },
    transform: { position: [0, 2.7, 0] },
    appearance: { color: '#ffffff', metalness: 0.9, roughness: 0.38, reflectivity: 1.2, emissive: '#1a0500', emissiveIntensity: 0.4, glow: 0.4 },
    material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [2, 2] } },
  });
  T(title, 'transform.position.z', [kf(0, -3.5, 'easeOut'), kf(1.2, 0), kf(8, 0)]);
  T(title, 'transform.scale.x', [kf(0, 2.2, 'easeOut'), kf(1.2, 1), kf(8, 1)]);
  T(title, 'transform.scale.y', [kf(0, 2.2, 'easeOut'), kf(1.2, 1), kf(8, 1)]);
  const sub = txt2d('Protocol Sub', 'PROTOCOL', {
    text: { size: 0.42, weight: 800, letterSpacing: 0.55 },
    appearance: { color: '#ffb27a', emissive: '#ff6a00', emissiveIntensity: 0.8, glow: 0.8 },
    transform: { position: [0, 1.7, 0.2] },
  });
  T(sub, 'appearance.opacity', [kf(0, 0), kf(1.4, 0), kf(2.2, 1), kf(8, 1)]);
  const debris = O('shape', 'Blasted Debris', {
    shape: { kind: 'tetra' }, transform: { position: [-3.4, 3.8, 0.3], scale: [0.42, 0.42, 0.42] },
    appearance: { color: '#ffffff', roughness: 0.9, emissive: '#ff5a1a', emissiveIntensity: 0.45 },
    material: { preset: 'tex-rock', texture: { src: '/media/tex/rock.png', repeat: [1, 1] } },
    physics: { enabled: true, gravity: 4.6, wind: [0.8, 0, 0], velocity: [2.4, 2.8, 0], bounce: 0.45, floorY: 0.35, damping: 0.03, spin: [160, 60, 120] },
    fx: { tail: { enabled: true, type: 'asteroid', length: 1.2, count: 100, size: 0.065, spread: 0.09, color: '#ff8a3d', color2: '#ff4400', opacity: 0.95 } },
  });
  const embers = O('particles', 'Explosion Embers', {
    particles: { preset: 'explosion', count: 1400, size: 0.045, speed: 2.2, spread: 9, color: '#ff8a3d', color2: '#ffe6b0', lifetime: 1.9, gravity: 0.25, opacity: 0.8, area: [11, 4.5, 3] },
    transform: { position: [0, 1.8, -0.6] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#ffd0a0', 950, 'directional');
  const cam = camera({ position: [-6, 2.6, 11], target: [1.5, 2.2, 0] });
  T(cam, 'camera.position.x', [kf(0, -6, 'easeOut'), kf(1.6, 5.6), kf(3.4, -4.8, 'easeOut'), kf(5.4, 3.2), kf(8, 0.6)]);
  T(cam, 'camera.position.z', [kf(0, 11, 'easeOut'), kf(1.6, 5.2), kf(3.4, 8.6), kf(5.4, 4.6), kf(8, 6.8)]);
  T(cam, 'camera.position.y', [kf(0, 3.2, 'easeOut'), kf(1.6, 1.7), kf(3.4, 2.9), kf(8, 2.3)]);
  T(cam, 'camera.target.x', [kf(0, 2.2, 'easeOut'), kf(1.6, -1.8), kf(3.4, 1.6), kf(8, 0)]);
  T(cam, 'camera.fov', [kf(0, 58, 'easeOut'), kf(1.6, 38), kf(3.4, 52), kf(8, 42)]);
  const data = project({
    name: 'Rogue Protocol — Action Title', duration: 8,
    background: { type: 'gradient', color: '#0d0503', color2: '#33100a' },
    camera: cam,
    objects: [title, sub, debris, embers, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.85, radius: 0.65, threshold: 0.6 }, glitch: { enabled: true, amount: 0.35 }, chromatic: { enabled: true, amount: 0.002 }, vignette: { enabled: true, amount: 0.6 } }),
    meta: { category: 'Action Trailers', tags: ['action', 'trailer', 'whip-pan', 'glitch', 'asteroid-trail'] },
  });
  OFFICIAL.push({
    id: 'action-rogue-protocol', title: 'Rogue Protocol — Action Title', kind: 'demo', category: 'Action Trailers',
    tags: 'action,trailer,whip-pan,glitch,explosion',
    description: 'A metal title slams in as the camera whips and crash-zooms through a physics debris burst. Pure trailer energy — swap the words and go.',
    thumbnail: '/thumbs/action-rogue-protocol.jpg', views: 19640, likes: 412, featured: 1, weight: 104, data,
  });
}

// 28. DEADLINE — ACTION TRAILER --------------------------------------------------
{
  const title = txt3d('DEADLINE', 'DEADLINE', {
    id: 'txt_deadline', text: { size: 1.05, extrude: 0.3, bevel: 0.05, bevelSize: 0.024, letterSpacing: 0.08 },
    transform: { position: [0, 2.6, 0] },
    appearance: { color: '#f8fafc', metalness: 0.85, roughness: 0.22, emissive: '#450a0a', emissiveIntensity: 0.5, glow: 0.5 },
    material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [3, 1] } },
  });
  T(title, 'transform.scale.x', [kf(0, 0.2, 'easeOut'), kf(0.7, 1.35), kf(1.3, 1), kf(3.6, 1), kf(4.1, 1.5, 'easeOut'), kf(4.6, 1), kf(8, 1)]);
  T(title, 'transform.scale.y', [kf(0, 0.2, 'easeOut'), kf(0.7, 1.35), kf(1.3, 1), kf(3.6, 1), kf(4.1, 1.5, 'easeOut'), kf(4.6, 1), kf(8, 1)]);
  const sub = txt2d('Deadline Sub', 'NO TIME TO LOSE', {
    text: { size: 0.3, weight: 800, letterSpacing: 0.3 },
    appearance: { color: '#fecaca', emissive: '#ef4444', emissiveIntensity: 0.8, glow: 0.8 },
    transform: { position: [0, 1.8, 0.3] },
  });
  T(sub, 'transform.position.x', [kf(0, -5, 'easeOut'), kf(1.6, 0), kf(5, 0), kf(5.8, 4.6, 'easeInOut'), kf(8, 4.6)]);
  const streak = O('shape', 'Speed Streak', {
    shape: { kind: 'capsule' }, transform: { position: [-4.4, 3.1, 0.2], rotation: [0, 0, Math.PI / 2], scale: [0.16, 2.4, 0.16] },
    appearance: { color: '#051015', emissive: '#f87171', emissiveIntensity: 2.4, glow: 1.4 },
    material: { preset: 'neon' },
    fx: { tail: { enabled: true, type: 'asteroid', length: 1, count: 80, size: 0.05, spread: 0.07, color: '#f87171', color2: '#f5a524', opacity: 0.9 } },
  });
  T(streak, 'transform.position.x', [kf(0, -4.4, 'easeOut'), kf(2.2, 4.4), kf(4.4, -4.4, 'easeOut'), kf(6.6, 4.4), kf(8, 1.2)]);
  const smoke = O('particles', 'Action Smoke', {
    particles: { preset: 'smoke', count: 320, size: 0.3, speed: 0.4, spread: 8, color: '#8fa3b3', color2: '#141a20', lifetime: 5, gravity: -0.02, opacity: 0.38, area: [11, 4, 3] },
    transform: { position: [0, 1.6, -0.7] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#ffe0d6', 900, 'directional');
  const cam = camera({ position: [0, 2.4, 16], target: [0, 2.2, 0] });
  T(cam, 'camera.position.z', [kf(0, 16, 'easeOut'), kf(1.4, 3.4), kf(2.6, 7.5), kf(4.2, 3), kf(6, 8), kf(8, 5.4)]);
  T(cam, 'camera.position.x', [kf(0, -3, 'easeOut'), kf(1.4, 1.2), kf(4.2, -1.6), kf(8, 0.4)]);
  T(cam, 'camera.fov', [kf(0, 62, 'easeOut'), kf(1.4, 36), kf(4.2, 40), kf(8, 44)]);
  const data = project({
    name: 'Deadline — Action Trailer', duration: 8,
    background: { type: 'gradient', color: '#05080c', color2: '#14202b' },
    camera: cam,
    objects: [title, sub, streak, smoke, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.7, radius: 0.6, threshold: 0.62 }, glitch: { enabled: true, amount: 0.22 }, vignette: { enabled: true, amount: 0.6 } }),
    meta: { category: 'Action Trailers', tags: ['action', 'trailer', 'crash-zoom', 'slam'] },
  });
  OFFICIAL.push({
    id: 'action-deadline', title: 'Deadline — Action Trailer', kind: 'sample', category: 'Action Trailers',
    tags: 'action,trailer,crash-zoom,slam,title',
    description: 'Slam-zoom title hits with a streaking neon comet and whip-fast camera cuts. Built for game and movie trailers.',
    thumbnail: '/thumbs/action-deadline.jpg', views: 15180, likes: 304, featured: 0, weight: 91, data,
  });
}

// 29. CHAMPIONS CLASH — ESPORTS --------------------------------------------------
{
  const left = txt3d('Team Volt', 'VOLT', {
    id: 'txt_volt', text: { size: 0.95, extrude: 0.26, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.06 },
    transform: { position: [-2.6, 2.5, 0.2] },
    appearance: { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.4, glow: 1.2 },
    material: { preset: 'neon' },
  });
  T(left, 'transform.position.x', [kf(0, -7.5, 'easeOut'), kf(1.1, -2.6), kf(8, -2.6)]);
  const right = txt3d('Team Nova', 'NOVA', {
    id: 'txt_nova', text: { size: 0.95, extrude: 0.26, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.06 },
    transform: { position: [2.6, 2.5, 0.2] },
    appearance: { color: '#1b0530', emissive: '#ff5ce1', emissiveIntensity: 1.4, glow: 1.2 },
    material: { preset: 'neon' },
  });
  T(right, 'transform.position.x', [kf(0, 7.5, 'easeOut'), kf(1.4, 2.6), kf(8, 2.6)]);
  const trophy = O('shape', 'Champion Trophy', {
    shape: { kind: 'torusKnot' }, transform: { position: [0, 2.6, 0.8], scale: [0.55, 0.55, 0.55] },
    appearance: { color: '#f7c96b', metalness: 1, roughness: 0.18, emissive: '#4a2d00', emissiveIntensity: 0.35, glow: 0.5 },
    material: { preset: 'gold' },
    fx: { tail: { enabled: true, type: 'fairy', length: 1.2, count: 90, size: 0.05, spread: 0.1, color: '#f5c95c', color2: '#facc15', opacity: 0.95 } },
  });
  T(trophy, 'transform.rotation.y', [kf(0, 0), kf(8, 6.28)]);
  T(trophy, 'transform.position.y', [kf(0, 2), kf(1.6, 3.1, 'easeOut'), kf(8, 2.7)]);
  const vs = txt2d('VS Label', 'VS', {
    text: { size: 0.5, weight: 800, letterSpacing: 0.1 },
    appearance: { color: '#ffffff', emissive: '#facc15', emissiveIntensity: 0.9, glow: 1 },
    transform: { position: [0, 1.55, 0.6] },
  });
  T(vs, 'transform.scale.x', [kf(0, 0, 'easeOut'), kf(1.8, 0, 'hold'), kf(2.3, 1.5, 'easeOut'), kf(2.8, 1), kf(8, 1)]);
  T(vs, 'transform.scale.y', [kf(0, 0, 'easeOut'), kf(1.8, 0, 'hold'), kf(2.3, 1.5, 'easeOut'), kf(2.8, 1), kf(8, 1)]);
  const sparks = O('particles', 'Arena Sparks', {
    particles: { preset: 'sparks', count: 900, size: 0.03, speed: 0.9, spread: 8, color: '#facc15', color2: '#22d3ee', lifetime: 2.4, gravity: 0.1, opacity: 0.7, area: [11, 4.5, 3] },
    transform: { position: [0, 1.9, -0.5] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#fff3c4', 950, 'directional');
  const cam = camera({ position: [-7, 3, 10], target: [0, 2.2, 0] });
  T(cam, 'camera.position.x', [kf(0, -7, 'easeOut'), kf(1.8, 0, 'easeInOut'), kf(3.4, 6.4, 'easeOut'), kf(5.2, -3.6), kf(8, 0.8)]);
  T(cam, 'camera.position.z', [kf(0, 10, 'easeOut'), kf(1.8, 5.4), kf(3.4, 8.8), kf(5.2, 5), kf(8, 7.2)]);
  T(cam, 'camera.fov', [kf(0, 55, 'easeOut'), kf(1.8, 40), kf(3.4, 50), kf(8, 42)]);
  const data = project({
    name: 'Champions Clash — Esports Opener', duration: 8,
    background: { type: 'gradient', color: '#0a0d02', color2: '#26300a' },
    camera: cam,
    objects: [left, right, trophy, vs, sparks, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.8, radius: 0.65, threshold: 0.6 }, neon: { enabled: true, amount: 0.45 }, vignette: { enabled: true, amount: 0.55 } }),
    meta: { category: 'Gaming Intros', tags: ['esports', 'versus', 'clash', 'snap-zoom'] },
  });
  OFFICIAL.push({
    id: 'esports-champions-clash', title: 'Champions Clash — Esports Opener', kind: 'demo', category: 'Gaming Intros',
    tags: 'esports,versus,clash,trophy,snap-zoom',
    description: 'Two neon teams slam into frame around a spinning gold trophy while the camera snaps between angles. Swap the team names and go live.',
    thumbnail: '/thumbs/esports-champions-clash.jpg', views: 20830, likes: 447, featured: 1, weight: 108, data,
  });
}

// 30. VICTORY ROYALE — RANKED INTRO ----------------------------------------------
{
  const title = txt3d('VICTORY', 'VICTORY', {
    id: 'txt_victory', text: { size: 1.05, extrude: 0.3, bevel: 0.05, bevelSize: 0.024, letterSpacing: 0.1 },
    transform: { position: [0, 2.7, 0] },
    appearance: { color: '#1b0530', metalness: 0.4, roughness: 0.3, emissive: '#7c3aed', emissiveIntensity: 0.9, glow: 1.1, shader: 'plasma' },
    material: { preset: 'plasma' },
  });
  T(title, 'transform.scale.x', [kf(0, 0.3, 'easeOut'), kf(1.1, 1.6), kf(1.7, 1), kf(8, 1.05)]);
  T(title, 'transform.scale.y', [kf(0, 0.3, 'easeOut'), kf(1.1, 1.6), kf(1.7, 1), kf(8, 1.05)]);
  T(title, 'transform.rotation.y', [kf(0, -0.7, 'easeOut'), kf(1.7, 0), kf(8, 0.25)]);
  const crown = O('shape', 'Champion Crown Orb', {
    shape: { kind: 'torus' }, transform: { position: [0, 3.9, 0.4], rotation: [0.5, 0, 0], scale: [0.7, 0.7, 0.7] },
    appearance: { color: '#f7c96b', metalness: 1, roughness: 0.18, emissive: '#4a2d00', emissiveIntensity: 0.4, glow: 0.6 },
    material: { preset: 'gold' },
    fx: { tail: { enabled: true, type: 'fairy', length: 1.6, count: 110, size: 0.05, spread: 0.18, color: '#f0abfc', color2: '#f5c95c', opacity: 0.95 } },
  });
  T(crown, 'transform.position.x', [kf(0, -3.2, 'easeOut'), kf(3, 0), kf(6, 3.2), kf(8, 0.6)]);
  T(crown, 'transform.rotation.z', [kf(0, 0), kf(8, 6.28)]);
  const confetti = O('particles', 'Victory Confetti', {
    particles: { preset: 'confetti', count: 1300, size: 0.055, speed: 1.8, spread: 9, color: '#ff5ce1', color2: '#22d3ee', lifetime: 3.6, gravity: 0.4, opacity: 0.85, area: [11, 4.5, 3] },
    transform: { position: [0, 3.8, -0.4] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#f5d0fe', 900, 'directional');
  const cam = camera({ position: [0, 2.6, 15], target: [0, 2.4, 0] });
  T(cam, 'camera.position.z', [kf(0, 15, 'easeOut'), kf(1.4, 4.2), kf(3, 8.5), kf(8, 6.2)]);
  T(cam, 'camera.position.x', [kf(0, -4, 'easeOut'), kf(1.4, 2.2), kf(3.6, -4.6, 'easeOut'), kf(8, 0.8)]);
  T(cam, 'camera.fov', [kf(0, 60, 'easeOut'), kf(1.4, 38), kf(4, 48), kf(8, 42)]);
  const data = project({
    name: 'Victory Royale — Ranked Intro', duration: 8,
    background: { type: 'gradient', color: '#160a24', color2: '#3b1155' },
    camera: cam,
    objects: [title, crown, confetti, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.85, radius: 0.65, threshold: 0.6 }, neon: { enabled: true, amount: 0.4 }, vignette: { enabled: true, amount: 0.5 } }),
    meta: { category: 'Gaming Intros', tags: ['esports', 'victory', 'plasma', 'confetti'] },
  });
  OFFICIAL.push({
    id: 'esports-victory-royale', title: 'Victory Royale — Ranked Intro', kind: 'sample', category: 'Gaming Intros',
    tags: 'esports,victory,plasma,confetti,ranked',
    description: 'A plasma-shader VICTORY slam with a orbiting gold crown and confetti cannons. Crash-zoom camera included — trim it to your match length.',
    thumbnail: '/thumbs/esports-victory-royale.jpg', views: 18220, likes: 386, featured: 0, weight: 97, data,
  });
}

// 31. WAREHOUSE NIGHTS — DJ INTRO -----------------------------------------------
{
  const stack = (name, x) => {
    const g = O('group', name, { transform: { position: [x, 0.4, -0.4] } });
    const cab = O('shape', `${name} Cabinet`, {
      parentId: g.id, shape: { kind: 'cube' },
      transform: { position: [0, 1.05, 0], scale: [1.2, 2.1, 0.85] },
      appearance: { color: '#0b0f14', metalness: 0.55, roughness: 0.5, emissive: '#06121a', emissiveIntensity: 0.4 },
    });
    const ringTop = O('shape', `${name} Ring Top`, {
      parentId: g.id, shape: { kind: 'cylinder' },
      transform: { position: [0, 1.45, 0.45], rotation: [Math.PI / 2, 0, 0], scale: [0.48, 0.3, 0.48] },
      appearance: { color: '#05080b', metalness: 0.3, roughness: 0.5, emissive: '#22d3ee', emissiveIntensity: 1.2, glow: 0.8 },
      material: { preset: 'neon' },
    });
    M(ringTop, 'bass', 'appearance.glow', { max: 1.6, min: 0.2 });
    M(ringTop, 'bass', 'transform.scale.x', { max: 0.14, min: 0, mode: 'add' });
    M(ringTop, 'bass', 'transform.scale.y', { max: 0.14, min: 0, mode: 'add' });
    const ringLow = O('shape', `${name} Woofer`, {
      parentId: g.id, shape: { kind: 'cylinder' },
      transform: { position: [0, 0.55, 0.45], rotation: [Math.PI / 2, 0, 0], scale: [0.62, 0.3, 0.62] },
      appearance: { color: '#05080b', metalness: 0.3, roughness: 0.5, emissive: '#0a3a44', emissiveIntensity: 0.8, glow: 0.6 },
      material: { preset: 'neon' },
    });
    M(ringLow, 'bass', 'appearance.glow', { max: 1.4, min: 0.2 });
    return [g, cab, ringTop, ringLow];
  };
  const [gL, cabL, ringTL, ringLL] = stack('Warehouse Stack L', -3.3);
  const [gR, cabR, ringTR, ringLR] = stack('Warehouse Stack R', 3.3);
  const title = txt3d('WAREHOUSE', 'WAREHOUSE', {
    id: 'txt_warehouse', text: { size: 0.95, extrude: 0.26, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.08 },
    transform: { position: [0, 3.3, 0.6] },
    appearance: { color: '#ffffff', metalness: 0.9, roughness: 0.38, reflectivity: 1.1, emissive: '#000000', emissiveIntensity: 0, glow: 0.3 },
    material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [2, 1] } },
  });
  T(title, 'transform.position.y', [kf(0, 4.4, 'easeOut'), kf(1.4, 3.3), kf(8, 3.35)]);
  const sub = txt2d('Nights Sub', 'NIGHTS — LIVE SET', {
    text: { size: 0.3, weight: 700, letterSpacing: 0.34 },
    appearance: { color: '#a5f3fc', emissive: '#22d3ee', emissiveIntensity: 0.7, glow: 0.8 },
    transform: { position: [0, 2.55, 0.8] },
  });
  M(sub, 'treble', 'appearance.glow', { max: 1, min: 0.1 });
  const dust = O('particles', 'Warehouse Dust', {
    particles: { preset: 'dust', count: 700, size: 0.024, speed: 0.22, spread: 9, color: '#bfe9ff', color2: '#22d3ee', lifetime: 6, gravity: -0.01, opacity: 0.5, area: [12, 4.5, 4] },
    transform: { position: [0, 2, -0.6] },
  });
  const keyLight = lightObj('Key Light', [4, 6, 5], '#bfe9ff', 900, 'directional');
  const cam = camera({ position: [-6.5, 2.4, 9], target: [0.8, 2.2, 0] });
  T(cam, 'camera.position.x', [kf(0, -6.5, 'easeOut'), kf(2.4, 0, 'easeInOut'), kf(4.6, 6.2, 'easeOut'), kf(8, 0.4)]);
  T(cam, 'camera.position.z', [kf(0, 9, 'easeOut'), kf(2.4, 5.6), kf(4.6, 9.4), kf(8, 6.4)]);
  T(cam, 'camera.target.x', [kf(0, 2.2, 'easeOut'), kf(2.4, -1.6), kf(8, 0)]);
  const data = project({
    name: 'Warehouse Nights — DJ Intro', duration: 8,
    background: { type: 'gradient', color: '#05080c', color2: '#0c1a22' },
    camera: cam,
    audio: { name: 'Vidnimator Audio Sample', src: '/audio/vidnimator-audio-sample.mp3', duration: 16.03, trimStart: 0, trimEnd: 0, volume: 0.9, muted: false, loop: true },
    objects: [gL, cabL, ringTL, ringLL, gR, cabR, ringTR, ringLR, title, sub, dust, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.7, radius: 0.6, threshold: 0.62 }, vignette: { enabled: true, amount: 0.55 }, chromatic: { enabled: true, amount: 0.001 } }),
    meta: { category: 'DJ Intros', tags: ['dj', 'warehouse', 'speaker', 'audio-reactive', 'whip-pan'] },
  });
  OFFICIAL.push({
    id: 'dj-warehouse-nights', title: 'Warehouse Nights — DJ Intro', kind: 'demo', category: 'DJ Intros',
    tags: 'dj,warehouse,speakers,audio-reactive,whip-pan',
    description: 'Twin speaker stacks pump to the bass while the camera whips between them under a brushed-metal WAREHOUSE title. Ships with demo audio.',
    thumbnail: '/thumbs/dj-warehouse-nights.jpg', views: 20110, likes: 428, featured: 1, weight: 106, data,
  });
}

// 32. NEON FREQUENCY — DJ TITLE ---------------------------------------------------
{
  const title = txt3d('NEON FREQUENCY', 'NEON FREQUENCY', {
    id: 'txt_freq', text: { size: 0.72, extrude: 0.22, bevel: 0.04, bevelSize: 0.02, letterSpacing: 0.08 },
    transform: { position: [0, 3.2, 0] },
    appearance: { color: '#051015', emissive: '#ff5ce1', emissiveIntensity: 2.2, glow: 1.4 },
    material: { preset: 'neon' },
  });
  T(title, 'transform.position.y', [kf(0, 4.6, 'easeOut'), kf(1.5, 3.2), kf(8, 3.25)]);
  M(title, 'treble', 'appearance.glow', { max: 1.2, min: 0.3 });
  const bands = ['subBass', 'bass', 'lowMid', 'mid', 'highMid', 'treble'];
  const bars = [];
  for (let i = 0; i < 12; i++) {
    const x = -3.3 + i * 0.6;
    const band = bands[i % bands.length];
    const bar = O('shape', `EQ Bar ${i + 1}`, {
      shape: { kind: 'cube' },
      transform: { position: [x, 1.1, 0.2], scale: [0.3, 1, 0.3] },
      appearance: { color: '#051015', emissive: i % 2 ? '#22d3ee' : '#ff5ce1', emissiveIntensity: 1.8, glow: 1.1 },
      material: { preset: 'neon' },
    });
    M(bar, band, 'transform.scale.y', { max: 1.5, min: 0.12, mode: 'set' });
    M(bar, band, 'appearance.glow', { max: 1.4, min: 0.3 });
    bars.push(bar);
  }
  const orb = O('shape', 'Frequency Orb', {
    shape: { kind: 'sphere' }, transform: { position: [0, 1.9, 0.9], scale: [0.5, 0.5, 0.5] },
    appearance: { color: '#1b0530', metalness: 0.4, roughness: 0.3, emissive: '#7c3aed', emissiveIntensity: 0.9, glow: 1, shader: 'plasma' },
    material: { preset: 'plasma' },
    fx: { tail: { enabled: true, type: 'magic', length: 1.2, count: 90, size: 0.05, spread: 0.14, color: '#ff5ce1', color2: '#22d3ee', opacity: 0.9 } },
  });
  T(orb, 'transform.position.x', [kf(0, -3.4, 'easeOut'), kf(4, 3.4), kf(8, -1.2)]);
  T(orb, 'transform.position.y', [kf(0, 1.7), kf(2.6, 2.5), kf(5.4, 1.6), kf(8, 2.2)]);
  const keyLight = lightObj('Key Light', [4, 6, 5], '#ffd7f8', 850, 'directional');
  const cam = camera({ position: [-5.5, 2.5, 9.5], target: [0.5, 2.1, 0] });
  T(cam, 'camera.position.x', [kf(0, -5.5, 'easeOut'), kf(2.6, 0.8), kf(5.2, 5.4, 'easeOut'), kf(8, -0.6)]);
  T(cam, 'camera.position.z', [kf(0, 9.5, 'easeOut'), kf(2.6, 5.8), kf(5.2, 9), kf(8, 6.6)]);
  T(cam, 'camera.target.x', [kf(0, 1.8, 'easeOut'), kf(2.6, -1.4), kf(8, 0)]);
  const data = project({
    name: 'Neon Frequency — DJ Title', duration: 8,
    background: { type: 'gradient', color: '#0d0218', color2: '#2a0a45' },
    camera: cam,
    audio: { name: 'Vidnimator Audio Sample', src: '/audio/vidnimator-audio-sample.mp3', duration: 16.03, trimStart: 0, trimEnd: 0, volume: 0.9, muted: false, loop: true },
    objects: [title, ...bars, orb, keyLight],
    effects: effects({ bloom: { enabled: true, strength: 0.85, radius: 0.65, threshold: 0.58 }, neon: { enabled: true, amount: 0.55 }, vignette: { enabled: true, amount: 0.55 } }),
    meta: { category: 'DJ Intros', tags: ['dj', 'neon', 'equalizer', 'audio-reactive', 'plasma'] },
  });
  OFFICIAL.push({
    id: 'dj-neon-frequency', title: 'Neon Frequency — DJ Title', kind: 'sample', category: 'DJ Intros',
    tags: 'dj,neon,equalizer,audio-reactive,plasma',
    description: 'A twelve-bar neon equalizer dances to your track under a glowing FREQUENCY title while a plasma orb carves a magic trail across frame.',
    thumbnail: '/thumbs/dj-neon-frequency.jpg', views: 15930, likes: 331, featured: 0, weight: 94, data,
  });
}

// 33. METAL RIG 3D EMBLEM - fully procedural scratch-built DJ audio rig -----
// No external model file: every part (headphones, tower speakers, bolted
// subwoofers, carbon chassis, steel plates, LED accents) is built from
// studio primitives and grouped into independent, editable objects. The two
// titles are standalone 3D text objects - never merged into the hardware.
{
  const rig = O('group', 'Emblem Rig', {
    id: 'emblem_rig',
    transform: { position: [0, 2.05, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  });
  T(rig, 'transform.rotation.y', [kf(0, -0.16, 'easeInOut'), kf(4, 0.16), kf(8, -0.16)]);
  T(rig, 'transform.position.y', [kf(0, 2.02), kf(2, 2.14), kf(4, 2.02), kf(6, 2.14), kf(8, 2.02)]);
  M(rig, 'bass', 'transform.scale.x', { mode: 'add', min: 0, max: 0.018, sensitivity: 1.4, threshold: 0.12, curve: 1.3 });
  M(rig, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: 0.018, sensitivity: 1.4, threshold: 0.12, curve: 1.3 });

  const CHROME = { color: '#d9e4ee', metalness: 1, roughness: 0.16, reflectivity: 1.35, emissive: '#0a1218', emissiveIntensity: 0.3, glow: 0.2, shader: 'cinematic' };
  const DARK_METAL = { color: '#15181d', metalness: 0.85, roughness: 0.38, reflectivity: 1.1, emissive: '#000000', emissiveIntensity: 0 };
  const GLOSS_BLACK = { color: '#0e1013', metalness: 0.6, roughness: 0.3, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 };
  const shape = (id, name, kind, parentId, transform, appearance, extra = {}) =>
    O('shape', name, { id, parentId, shape: { kind }, transform, appearance, ...extra });
  const carbonTex = (rx, ry) => ({ preset: 'tex-carbon', texture: { src: '/media/tex/carbon.png', repeat: [rx, ry] } });

  // -- Chassis: carbon-fiber back panel with chrome edge trim ----------------
  const chassis = shape('rig_chassis', 'Carbon Chassis', 'cube', 'emblem_rig',
    { position: [0, -0.1, -0.55], scale: [10.7, 4.9, 0.45] },
    { color: '#8b95a0', metalness: 0.05, roughness: 0.88, reflectivity: 0.12, emissive: '#000000', emissiveIntensity: 0 },
    { material: carbonTex(16, 8) });
  const trimT = shape('rig_trim_t', 'Chassis Chrome Trim Top', 'cube', 'emblem_rig',
    { position: [0, 2.32, -0.4], scale: [10.7, 0.09, 0.5] }, CHROME, { material: { preset: 'chrome' } });
  const trimB = shape('rig_trim_b', 'Chassis Chrome Trim Bottom', 'cube', 'emblem_rig',
    { position: [0, -2.52, -0.4], scale: [10.7, 0.09, 0.5] }, CHROME, { material: { preset: 'chrome' } });
  // (Side wings removed: they read as flat gray slabs past the speakers;
  // the chassis panel + corner spikes carry the silhouette instead.)

  // -- Brushed-steel title plates with chrome trim and corner screws ---------
  const plate = (id, name, y, w, h, tint = '#59636d') => {
    const parts = [];
    parts.push(shape(`${id}_body`, `${name} Plate`, 'cube', 'emblem_rig',
      { position: [0, y, 0.12], scale: [w, h, 0.3] },
      { color: tint, metalness: 0.88, roughness: 0.42, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0, shader: 'brushed' },
      { material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [3, 1] } } }));
    parts.push(shape(`${id}_trim_t`, `${name} Trim Top`, 'cube', 'emblem_rig',
      { position: [0, y + h / 2, 0.14], scale: [w, 0.07, 0.34] }, CHROME, { material: { preset: 'chrome' } }));
    parts.push(shape(`${id}_trim_b`, `${name} Trim Bottom`, 'cube', 'emblem_rig',
      { position: [0, y - h / 2, 0.14], scale: [w, 0.07, 0.34] }, CHROME, { material: { preset: 'chrome' } }));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy], i) => {
      parts.push(shape(`${id}_screw_${i}`, `${name} Screw ${i + 1}`, 'cylinder', 'emblem_rig',
        { position: [sx * (w / 2 - 0.2), y + sy * (h / 2 - 0.2), 0.3], rotation: [PI / 2, 0, 0], scale: [0.11, 0.07, 0.11] },
        { color: '#8b98a6', metalness: 1, roughness: 0.3, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 }));
    });
    return parts;
  };
  const plateParts = [...plate('plate_top', 'Main Title', 0.5, 6.9, 1.25), ...plate('plate_sub', 'Subtext', -0.95, 5.4, 0.85, '#46586a')];

  // -- Editable 3D titles (independent text objects, never baked) ------------
  const mainText = txt3d('Main Title Text', 'METAL RIG', {
    id: 'txt_metal_top', parentId: 'emblem_rig',
    text: { content: 'METAL RIG', font: 'helvetiker-bold', size: 0.92, extrude: 0.24, bevel: 0.035, bevelSize: 0.02, bevelSegments: 3, outline: 0.055, outlineColor: '#4a0d14', fitWidth: 9.4, fitPlate: 'plate_top' },
    transform: { position: [0, 0.5, 0.4] },
    appearance: { color: '#e8b64c', metalness: 1, roughness: 0.16, reflectivity: 1.35, emissive: '#3a2400', emissiveIntensity: 0.25, glow: 0.3, clearcoat: 0.6, clearcoatRoughness: 0.22 },
    material: { preset: 'gold' },
    fx: { glare: { enabled: true, intensity: 0.5, size: 3.4, color: '#ffd9a0', offset: [0.4, 0.1] } },
  });
  T(mainText, 'appearance.glow', [kf(0, 0.4), kf(2, 0.85), kf(4, 0.4), kf(6, 0.85), kf(8, 0.45)]);
  const subText = txt3d('Subtext Script', 'DJ Emblem', {
    id: 'txt_metal_bottom', parentId: 'emblem_rig',
    text: { content: 'DJ Emblem', font: 'freestyle-script', size: 1.05, extrude: 0.16, bevel: 0.025, bevelSize: 0.014, bevelSegments: 2, outline: 0.04, outlineColor: '#131a22', fitWidth: 7.8, fitPlate: 'plate_sub' },
    transform: { position: [0, -0.78, 0.42] },
    appearance: { color: '#f2d492', metalness: 1, roughness: 0.2, reflectivity: 1.3, emissive: '#2c1c00', emissiveIntensity: 0.25, glow: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.25 },
    material: { preset: 'gold' },
    fx: { glare: { enabled: true, intensity: 0.32, size: 2.4, color: '#ffe9b8', offset: [0.2, 0] } },
  });
  T(subText, 'appearance.glow', [kf(0, 0.45), kf(2, 0.9), kf(4, 0.45), kf(6, 0.9), kf(8, 0.5)]);

  // -- Sharp corner spikes, angular shard plates, centre EQ, swoosh ribbon ---
  const shards = [];
  const redShardMat = { color: '#7d0d1a', metalness: 0.7, roughness: 0.32, reflectivity: 1.1, emissive: '#2a0206', emissiveIntensity: 0.5 };
  const blueShardMat = { color: '#14406e', metalness: 0.7, roughness: 0.32, reflectivity: 1.1, emissive: '#041a30', emissiveIntensity: 0.5 };
  [[-1, 1], [1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], i) => {
    shards.push(shape(`spike_corner_${i}`, `Corner Spike ${i + 1}`, 'tetra', 'emblem_rig',
      { position: [sx * 5.5, sy > 0 ? 2.35 : -2.6, -0.2], rotation: [0, 0, (sx * sy > 0 ? -1 : 1) * sx * 0.7], scale: [0.55, 1.7, 0.4] },
      i % 2 ? redShardMat : CHROME));
  });
  [-1, 1].forEach((side, i) => {
    shards.push(shape(`shard_plate_${i}`, `Title Plate Shard ${i + 1}`, 'cone', 'emblem_rig',
      { position: [side * 3.95, 0.5, -0.05], rotation: [0, 0, side > 0 ? -PI / 2 : PI / 2], scale: [1.5, 0.9, 0.35] },
      redShardMat, { shape: { kind: 'cone', radialSegments: 4 } }));
    shards.push(shape(`shard_sub_${i}`, `Subtext Plate Shard ${i + 1}`, 'cone', 'emblem_rig',
      { position: [side * 3.05, -1.15, -0.05], rotation: [0, 0, side > 0 ? -PI / 2 : PI / 2], scale: [1.1, 0.7, 0.3] },
      blueShardMat, { shape: { kind: 'cone', radialSegments: 4 } }));
  });
  [-0.45, 0, 0.45].forEach((ex2, ci) => {
    const hgt = [4, 6, 5][ci];
    for (let i = 0; i < hgt; i++) {
      shards.push(shape(`eq_c_${ci}_${i}`, `Centre EQ LED ${ci + 1}-${i + 1}`, 'cube', 'emblem_rig',
        { position: [ex2, 1.28 + i * 0.17, -0.18], scale: [0.1, 0.1, 0.08] },
        { color: '#02060d', metalness: 0.2, roughness: 0.4, emissive: '#2f7bff', emissiveIntensity: 1.3, glow: 0.7 }));
    }
  });
  const swooshColors = ['#a31621', '#b02a3a', '#7c3aed', '#2563c8', '#2f7bff', '#1d4ed8', '#a31621'];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const x = -2.6 + t * 5.2;
    const y = -2.02 - Math.sin(t * PI) * 0.18;
    const ang = Math.atan(-0.109 * Math.cos(t * PI));
    shards.push(shape(`swoosh_${i}`, `Swoosh Ribbon ${i + 1}`, 'cube', 'emblem_rig',
      { position: [x, y, 0.34], rotation: [0, 0, ang], scale: [0.82, 0.09, 0.06] },
      { color: '#0a0d12', metalness: 0.3, roughness: 0.35, emissive: swooshColors[i], emissiveIntensity: 0.9, glow: 0.6 }));
  }

  // -- Round subwoofers: surround + LED ring + chrome rim + cone + cap -------
  const speakerAt = (gid, name, x, y, z, R, withScrews = true) => {
    const g = O('group', name, { id: gid, parentId: 'emblem_rig', transform: { position: [x, y, z] } });
    const parts = [g];
    const coneR = R * 0.62;
    const coneDepth = coneR * 0.5;
    const coneBaseZ = 0.12;
    const coneZ = coneBaseZ - coneDepth / 2;
    parts.push(shape(`${gid}_case`, `${name} Red Casing`, 'cylinder', gid,
      { position: [0, 0, -0.1], rotation: [PI / 2, 0, 0], scale: [R * 2.18, 0.22, R * 2.18] },
      { color: '#6e0a15', metalness: 0.5, roughness: 0.4, reflectivity: 1.0, emissive: '#200206', emissiveIntensity: 0.6 }));
    const surround = shape(`${gid}_sur`, `${name} Surround Ring`, 'ring', gid,
      { position: [0, 0, 0.06], scale: [(R * 0.9) / 0.62, (R * 0.9) / 0.62, 1] },
      { color: '#0a0b0e', metalness: 0.1, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0 });
    parts.push(surround);
    parts.push(shape(`${gid}_glow`, `${name} LED Ring`, 'ring', gid,
      { position: [0, 0, 0.11], scale: [(R * 1.04) / 0.62, (R * 1.04) / 0.62, 1] },
      { color: '#1a0206', metalness: 0.2, roughness: 0.4, emissive: '#ff1e3c', emissiveIntensity: 0.9, glow: 0.7, blendMode: 'additive', opacity: 0.85 }));
    const rimS = R / 0.78;
    const rim = shape(`${gid}_rim`, `${name} Chrome Rim`, 'torus', gid,
      { position: [0, 0, 0.12], scale: [rimS, rimS, rimS * 0.65] }, CHROME,
      { material: { preset: 'chrome' }, fx: { glare: { enabled: true, intensity: 0.16, size: 1.5, color: '#fff2d8' } } });
    parts.push(rim);
    const cone = shape(`${gid}_cone`, `${name} Cone`, 'cone', gid,
      { position: [0, 0, coneZ], rotation: [-PI / 2, 0, 0], scale: [coneR / 0.6, coneDepth / 1.2, coneR / 0.6] },
      { color: '#9c0d1d', metalness: 0.45, roughness: 0.2, reflectivity: 1.25, emissive: '#e11d48', emissiveIntensity: 0.3, glow: 0.5, side: 'double' },
      { shape: { kind: 'cone', openEnded: true } });
    parts.push(cone);
    const capR = coneR * 0.5;
    const cap = shape(`${gid}_cap`, `${name} Dust Cap`, 'cylinder', gid,
      { position: [0, 0, coneBaseZ - coneDepth + 0.03], rotation: [PI / 2, 0, 0], scale: [capR * 2, 0.04, capR * 2] },
      { color: '#0b0d10', metalness: 0.3, roughness: 0.42, reflectivity: 0.7, emissive: '#000000', emissiveIntensity: 0 });
    parts.push(cap);
    if (withScrews) {
      for (let i = 0; i < 6; i++) {
        const a = (i * PI) / 3 + 0.3;
        parts.push(shape(`${gid}_bolt_${i}`, `${name} Bolt ${i + 1}`, 'cylinder', gid,
          { position: [Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92, 0.17], rotation: [PI / 2, 0, 0], scale: [R * 0.16, 0.09, R * 0.16] },
          { color: '#8b98a6', metalness: 1, roughness: 0.3, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 }));
      }
    }
    // Bass pumping: cone pistons forward/back, cap disk travels with it,
    // surround and rim breathe - visible motion without a bloated silhouette.
    M(cone, 'bass', 'transform.position.z', { mode: 'add', min: 0, max: 0.045, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(cone, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: (coneDepth / 1.2) * 0.3, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(cone, 'bass', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.8, sensitivity: 1.5, threshold: 0.1, curve: 1.4 });
    M(cap, 'bass', 'transform.position.z', { mode: 'add', min: 0, max: 0.075, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(surround, 'bass', 'transform.scale.x', { mode: 'add', min: 0, max: (R * 0.9) / 0.62 * 0.03, sensitivity: 1.6, threshold: 0.1, curve: 1.4 });
    M(surround, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: (R * 0.9) / 0.62 * 0.03, sensitivity: 1.6, threshold: 0.1, curve: 1.4 });
    M(rim, 'bass', 'transform.scale.x', { mode: 'add', min: 0, max: rimS * 0.02, sensitivity: 1.4, threshold: 0.12, curve: 1.3 });
    M(rim, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: rimS * 0.02, sensitivity: 1.4, threshold: 0.12, curve: 1.3 });
    return parts;
  };
  const speakers = [
    ...speakerAt('spk_ml', 'Left Main Speaker', -4.5, 0.35, 0.18, 1.05),
    ...speakerAt('spk_mr', 'Right Main Speaker', 4.5, 0.35, 0.18, 1.05),
    ...speakerAt('spk_ll', 'Left Lower Speaker', -4.3, -1.85, 0.18, 0.78),
    ...speakerAt('spk_lr', 'Right Lower Speaker', 4.3, -1.85, 0.18, 0.78),
    ...speakerAt('spk_bc', 'Centre Bottom Speaker', 0, -2.5, 0.18, 0.55, false),
    ...speakerAt('spk_bl', 'Bottom Left Speaker', -1.2, -2.45, 0.18, 0.42, false),
    ...speakerAt('spk_br', 'Bottom Right Speaker', 1.2, -2.45, 0.18, 0.42, false),
  ];

  // Carbon cabinets extending inward behind the main/lower speakers
  const cabinets = [];
  [[-4.5, 0.35, 1.05], [4.5, 0.35, 1.05], [-4.3, -1.85, 0.78], [4.3, -1.85, 0.78]].forEach(([cx, cy, R], i) => {
    const inward = cx < 0 ? 1 : -1;
    cabinets.push(shape(`cab_${i}`, `Speaker Cabinet ${i + 1}`, 'cylinder', 'emblem_rig',
      { position: [cx + inward * R * 1.25, cy, -0.75], rotation: [0, 0, PI / 2], scale: [R * 1.55, R * 1.5, R * 1.55] },
      { color: '#7d8894', metalness: 0.5, roughness: 0.42, reflectivity: 0.8, emissive: '#000000', emissiveIntensity: 0 },
      { material: carbonTex(3, 2) }));
  });

  // -- Angled cylindrical tower speakers (upper left / right) ----------------
  const towers = [];
  [-1, 1].forEach((side) => {
    const sname = side < 0 ? 'Left Tower Speaker' : 'Right Tower Speaker';
    const gid = side < 0 ? 'tower_l' : 'tower_r';
    const g = O('group', sname, {
      id: gid, parentId: 'emblem_rig',
      transform: { position: [side * 4.05, 2.2, -0.05], rotation: [-0.3, 0, -side * 0.62] },
    });
    towers.push(g);
    towers.push(shape(`${gid}_body`, `${sname} Body`, 'cylinder', gid,
      { position: [0, 0, 0], scale: [1.18, 2.15, 1.18] },
      { color: '#454c54', metalness: 0.35, roughness: 0.58, reflectivity: 0.45, emissive: '#000000', emissiveIntensity: 0 },
      { material: carbonTex(4, 3) }));
    [-1.02, 1.02].forEach((ry, i) => {
      towers.push(shape(`${gid}_ring_${i}`, `${sname} Chrome Collar ${i + 1}`, 'cylinder', gid,
        { position: [0, ry, 0], scale: [1.24, 0.22, 1.24] }, CHROME, { material: { preset: 'chrome' } }));
    });
    towers.push(shape(`${gid}_face`, `${sname} Surround Ring`, 'ring', gid,
      { position: [0, 1.3, 0], rotation: [PI / 2, 0, 0], scale: [0.54 / 0.62, 0.54 / 0.62, 1] },
      { color: '#0a0b0e', metalness: 0.1, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0 }));
    const tcone = shape(`${gid}_cone`, `${sname} Cone`, 'cone', gid,
      { position: [0, 1.26, 0], rotation: [PI, 0, 0], scale: [0.42 / 0.6, 0.2 / 1.2, 0.42 / 0.6] },
      { color: '#9c0d1d', metalness: 0.45, roughness: 0.2, reflectivity: 1.25, emissive: '#e11d48', emissiveIntensity: 0.3, glow: 0.5, side: 'double' },
      { shape: { kind: 'cone', openEnded: true } });
    towers.push(tcone);
    const tcap = shape(`${gid}_cap`, `${sname} Dust Cap`, 'cylinder', gid,
      { position: [0, 1.2, 0], scale: [0.36, 0.045, 0.36] },
      { color: '#c8d2dc', metalness: 0.9, roughness: 0.32, reflectivity: 1.1, emissive: '#000000', emissiveIntensity: 0 });
    towers.push(tcap);
    towers.push(shape(`${gid}_base`, `${sname} Base Cap`, 'cylinder', gid,
      { position: [0, -1.2, 0], scale: [1.14, 0.14, 1.14] }, DARK_METAL));
    M(tcone, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: 0.1, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(tcone, 'bass', 'transform.position.y', { mode: 'add', min: 0, max: 0.05, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(tcone, 'bass', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.8, sensitivity: 1.5, threshold: 0.1, curve: 1.4 });
    M(tcap, 'bass', 'transform.position.y', { mode: 'add', min: 0, max: 0.06, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
  });

  // -- DJ headphones: padded band, yokes, ear cups with cushions -------------
  const phones = [];
  phones.push(shape('phones_band', 'Headphone Band', 'torus', 'emblem_rig',
    { position: [0, 2.08, -0.3], scale: [2.45, 1.8, 0.55] },
    { color: '#23262c', metalness: 0.55, roughness: 0.45, reflectivity: 0.9, emissive: '#000000', emissiveIntensity: 0, shader: 'carbon' }));
  phones.push(shape('phones_pad', 'Headphone Inner Pad', 'torus', 'emblem_rig',
    { position: [0, 2.08, -0.24], scale: [2.18, 1.55, 0.72] },
    { color: '#14161a', metalness: 0.05, roughness: 0.88, reflectivity: 0.35, emissive: '#000000', emissiveIntensity: 0 }));
  [-1, 1].forEach((side) => {
    const gid = side < 0 ? 'cup_l' : 'cup_r';
    const cname = side < 0 ? 'Left Ear Cup' : 'Right Ear Cup';
    const g = O('group', cname, { id: gid, parentId: 'emblem_rig', transform: { position: [side * 1.58, 1.95, 0.28], rotation: [0, -side * 0.5, 0] } });
    phones.push(g);
    phones.push(shape(`${gid}_shell`, `${cname} Shell`, 'cylinder', gid,
      { position: [0, 0, 0], rotation: [0, 0, PI / 2], scale: [1.75, 0.62, 1.3] }, GLOSS_BLACK));
    phones.push(shape(`${gid}_redring`, `${cname} Red Ring`, 'torus', gid,
      { position: [side * 0.32, 0, 0], rotation: [0, PI / 2, 0], scale: [1.28, 1.28, 0.5] },
      { color: '#8f0f1e', metalness: 0.45, roughness: 0.3, reflectivity: 1.1, emissive: '#3d0208', emissiveIntensity: 0.5 }));
    phones.push(shape(`${gid}_cap`, `${cname} Outer Cap`, 'cylinder', gid,
      { position: [side * 0.34, 0, 0], rotation: [0, 0, PI / 2], scale: [1.35, 0.12, 1.15] }, CHROME, { material: { preset: 'chrome' } }));
    phones.push(shape(`${gid}_dot`, `${cname} Red Centre`, 'sphere', gid,
      { position: [side * 0.42, 0, 0], scale: [0.26, 0.26, 0.26] },
      { color: '#2a0206', metalness: 0.3, roughness: 0.35, emissive: '#e11d48', emissiveIntensity: 1.1, glow: 0.8 }));
    phones.push(shape(`${gid}_cushion`, `${cname} Cushion`, 'torus', gid,
      { position: [-side * 0.34, 0, 0], rotation: [0, PI / 2, 0], scale: [0.85, 1.15, 0.75] },
      { color: '#0a0b0d', metalness: 0.1, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0 }));
    phones.push(shape(`${gid}_yoke`, `${cname} Yoke`, 'cube', gid,
      { position: [0, 0.66, 0], rotation: [0, 0, side * 0.35], scale: [0.16, 0.6, 0.3] }, CHROME, { material: { preset: 'chrome' } }));
  });

  // -- LED accent columns beside the headphones + neon edge strips -----------
  const ledStrips = [];
  [-1, 1].forEach((side) => {
    ledStrips.push(shape(`ledbar_${side < 0 ? 'l' : 'r'}_back`, `${side < 0 ? 'Left' : 'Right'} LED Bar Backing`, 'cube', 'emblem_rig',
      { position: [side * 2.4, 2.0, -0.05], scale: [0.22, 2.0, 0.12] }, DARK_METAL));
    for (let i = 0; i < 6; i++) {
      const dot = shape(`ledbar_${side < 0 ? 'l' : 'r'}_${i}`, `LED Bar Dot ${i + 1}`, 'sphere', 'emblem_rig',
        { position: [side * 2.4, 1.25 + i * 0.3, 0.06], scale: [0.15, 0.15, 0.15] },
        { color: '#04070c', metalness: 0.3, roughness: 0.4, emissive: '#2f7bff', emissiveIntensity: 1.5, glow: 1 });
      M(dot, 'treble', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.2, sensitivity: 1.4, threshold: 0.08, curve: 1.4 });
      ledStrips.push(dot);
    }
  });
  const stripRed = shape('strip_red', 'Red Neon Strip', 'cube', 'emblem_rig',
    { position: [0, -0.32, 0.3], scale: [6.3, 0.06, 0.08] },
    { color: '#160206', metalness: 0.2, roughness: 0.4, emissive: '#ff1e3c', emissiveIntensity: 1.4, glow: 1 });
  const stripBlue = shape('strip_blue', 'Blue Neon Strip', 'cube', 'emblem_rig',
    { position: [0, -1.82, 0.3], scale: [5.0, 0.06, 0.08] },
    { color: '#02060d', metalness: 0.2, roughness: 0.4, emissive: '#2f7bff', emissiveIntensity: 1.4, glow: 1 });
  M(stripRed, 'bass', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.2, sensitivity: 1.3, threshold: 0.1, curve: 1.4 });
  M(stripBlue, 'treble', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.2, sensitivity: 1.3, threshold: 0.1, curve: 1.4 });

  // Blue LED dots along the base
  const leds = [];
  for (let i = 0; i < 9; i++) {
    const led = shape(`led_${i}`, `Base LED ${i + 1}`, 'sphere', 'emblem_rig',
      { position: [-2.2 + i * 0.55, -3.12, 0.3], scale: [0.15, 0.15, 0.15] },
      { color: '#04070c', metalness: 0.3, roughness: 0.4, emissive: '#2f7bff', emissiveIntensity: 1.5, glow: 1 });
    const ph = (i % 3) * 0.5;
    led.tracks['appearance.glow'] = [
      kf(0, 0.35), kf(0.5 + ph * 0.2, 1.7), kf(1 + ph * 0.2, 0.35), kf(1.5 + ph * 0.2, 1.7),
      kf(2 + ph * 0.2, 0.35), kf(2.5 + ph * 0.2, 1.7), kf(3 + ph * 0.2, 0.35), kf(3.5 + ph * 0.2, 1.7),
      kf(4 + ph * 0.2, 0.35), kf(4.5 + ph * 0.2, 1.7), kf(5 + ph * 0.2, 0.35), kf(5.5 + ph * 0.2, 1.7),
      kf(6 + ph * 0.2, 0.35), kf(6.5 + ph * 0.2, 1.7), kf(7 + ph * 0.2, 0.35), kf(7.5 + ph * 0.2, 1.7), kf(8, 0.6),
    ];
    leds.push(led);
  }

  // -- Dark stage podium + pumping visualizer bars ---------------------------
  const podium = shape('emblem_podium', 'Dark Stage Base', 'cube', 'emblem_rig',
    { position: [0, -3.28, 0.15], scale: [7.6, 0.28, 1.5] },
    { color: '#0b0e13', metalness: 0.5, roughness: 0.55, reflectivity: 0.7, emissive: '#000000', emissiveIntensity: 0 });
  const vizBands = ['subBass', 'bass', 'lowMid', 'mid', 'highMid', 'treble'];
  const vizColors = ['#0090b3', '#be123c', '#5b21b6', '#0090b3', '#b45309', '#be123c'];
  const vizBaseY = -3.14;
  const VIZ_MIN = 0.14; const VIZ_MAX = 0.95;
  const vizBars = [];
  for (let i = 0; i < 18; i++) {
    const band = vizBands[i % vizBands.length];
    const bar = shape(`viz_${i}`, `Viz Bar ${i + 1}`, 'cube', 'emblem_rig',
      { position: [-2.72 + i * 0.32, vizBaseY + VIZ_MIN / 2, 0.55], scale: [0.19, VIZ_MIN, 0.19] },
      { color: '#05070a', metalness: 0.1, roughness: 0.15, emissive: vizColors[i % vizColors.length], emissiveIntensity: 0.75, glow: 0.6, opacity: 0.82 });
    M(bar, band, 'transform.scale.y', { mode: 'set', min: VIZ_MIN, max: VIZ_MAX, sensitivity: 1.6, threshold: 0.05, curve: 1.35 });
    M(bar, band, 'transform.position.y', { mode: 'add', min: 0, max: (VIZ_MAX - VIZ_MIN) / 2, sensitivity: 1.6, threshold: 0.05, curve: 1.35 });
    M(bar, vizBands[(i + 2) % vizBands.length], 'appearance.glow', { mode: 'add', min: 0.15, max: 1.2, sensitivity: 1.3, threshold: 0.1, curve: 1.4 });
    vizBars.push(bar);
  }

  // -- Background spotlight rays, lights and particles -----------------------
  const spotRays = [];
  const rayDefs = [
    { apex: [-5.6, 6.4, -2.6], base: [-2.6, 1.1, -1.3], r: 1.3, color: '#38bdf8' },
    { apex: [5.6, 6.4, -2.6], base: [2.6, 1.1, -1.3], r: 1.3, color: '#fb7185' },
    { apex: [0, 7.2, -3.2], base: [0, 0.7, -1.5], r: 1.6, color: '#fbbf24' },
  ];
  rayDefs.forEach((d, i) => {
    const mid = [(d.apex[0] + d.base[0]) / 2, (d.apex[1] + d.base[1]) / 2, (d.apex[2] + d.base[2]) / 2];
    const dir = [d.apex[0] - mid[0], d.apex[1] - mid[1], d.apex[2] - mid[2]];
    const len = Math.hypot(...dir);
    const a = dir.map((c) => c / len);
    const height = len * 2 * 0.96;
    const ray = shape(`spotray_${i}`, `Spotlight Ray ${i + 1}`, 'cone', null,
      {
        position: mid,
        rotation: [Math.atan2(a[2], a[1]), 0, -Math.atan2(a[0], a[1])],
        scale: [d.r / 0.6, height / 1.2, d.r / 0.6],
      },
      { color: d.color, emissive: d.color, emissiveIntensity: 0.8, opacity: 0.04, glow: 0.2, blendMode: 'additive', unlit: true });
    ray.tracks['appearance.opacity'] = [kf(0, 0.03), kf(2, 0.06), kf(4, 0.03), kf(6, 0.06), kf(8, 0.04)];
    spotRays.push(ray);
  });

  const rimLight = lightObj('Back Rim Light', [0, 3.6, -3.2], '#7dd3fc', 150, 'point', { light: { castShadow: false, distance: 18 } });
  const spotL = lightObj('Spot Left', [-5.6, 6.4, -2.6], '#7dd3fc', 300, 'spot', {
    light: { angle: 0.45, penumbra: 0.7, castShadow: false, distance: 30, target: [0, 2.0, 0] },
  });
  const spotR = lightObj('Spot Right', [5.6, 6.4, -2.6], '#fda4af', 300, 'spot', {
    light: { angle: 0.45, penumbra: 0.7, castShadow: false, distance: 30, target: [0, 2.0, 0] },
  });
  const ledRedL = lightObj('Red LED Glow Left', [-4.2, 1.2, 2.2], '#ff2d55', 90, 'point', { light: { castShadow: false, distance: 13 } });
  const ledRedR = lightObj('Red LED Glow Right', [4.2, 1.2, 2.2], '#ff2d55', 90, 'point', { light: { castShadow: false, distance: 13 } });
  const ledBlue = lightObj('Blue LED Glow Top', [0, 4.2, 2.0], '#2f7bff', 110, 'point', { light: { castShadow: false, distance: 15 } });
  const keyLight = lightObj('Key Light', [-6, 7, 6], '#fff1dd', 480, 'directional', { light: { target: [0, 1.8, 0] } });
  const rimDir = lightObj('Blue Rim Light', [6, 4.5, -6], '#7dd3fc', 420, 'directional', { light: { castShadow: false, target: [0, 2.0, 0] } });
  const frontKey = lightObj('Front Key Light', [3, 5, 16], '#fff4e0', 110, 'directional', { light: { castShadow: false, target: [0, 2.0, 0] } });
  const frontSpot = lightObj('Front Spot', [0, 6.5, 12], '#ffffff', 70, 'spot', { light: { angle: 0.5, penumbra: 0.85, castShadow: false, distance: 34, target: [0, 2.0, 0] } });
  const frontFill = lightObj('Front Fill', [0, 2.4, 5.5], '#ffe8c8', 50, 'point', { light: { castShadow: false, distance: 13 } });
  // Looping light sweep: a warm spotlight travels across the front and back,
  // so highlights periodically reveal across the gold text and chrome.
  const sweepLight = lightObj('Sweep Light', [-7, 3.4, 6], '#fff2d8', 210, 'spot', { light: { angle: 0.38, penumbra: 0.9, castShadow: false, distance: 32, target: [0, 2.0, 0] } });
  T(sweepLight, 'transform.position.x', [kf(0, -7, 'easeInOut'), kf(4, 7, 'easeInOut'), kf(8, -7, 'easeInOut')]);
  T(sweepLight, 'transform.position.z', [kf(0, 6), kf(4, 7.5), kf(8, 6)]);

  const bgDust = O('particles', 'Background Dust', {
    id: 'bg_dust',
    particles: { preset: 'dust', count: 1600, size: 0.09, speed: 0.22, spread: 9, color: '#9fd8ff', color2: '#22d3ee', lifetime: 6, gravity: -0.01, opacity: 0.8, area: [15, 6.5, 3] },
    transform: { position: [0, 2.4, -3.2] },
  });
  const bgSparks = O('particles', 'Background Sparks', {
    id: 'bg_sparks',
    particles: { preset: 'energy', count: 900, size: 0.09, speed: 0.5, spread: 6, color: '#ffd88a', color2: '#ff5ce1', lifetime: 3.6, gravity: -0.04, opacity: 0.8, area: [13, 5.5, 3] },
    transform: { position: [0, 2, -4.4] },
  });

  // Fast panning camera: whip left -> centre -> right with crash zooms.
  const cam = camera({ position: [-6.8, 3.0, 11.5], target: [0.4, 1.85, 0] });
  // Choreography: FAST whip-in -> SLOW drift right/low -> FAST whip left
  // crash zoom -> SLOW push-in on the title -> FAST whip right -> settle.
  T(cam, 'camera.position.x', [kf(0, -6.8, 'easeOut'), kf(1.2, 0.3, 'easeInOut'), kf(3.0, 4.6, 'easeInOut'), kf(4.2, -4.8, 'easeOut'), kf(6.0, -0.6, 'easeInOut'), kf(6.8, 2.8, 'easeOut'), kf(8, 0.6, 'easeInOut')]);
  T(cam, 'camera.position.z', [kf(0, 11.5, 'easeOut'), kf(1.2, 7.8, 'easeInOut'), kf(3.0, 10.5, 'easeInOut'), kf(4.2, 7.2, 'easeOut'), kf(6.0, 8.6, 'easeInOut'), kf(6.8, 10.8, 'easeOut'), kf(8, 9.6, 'easeInOut')]);
  T(cam, 'camera.position.y', [kf(0, 3.0, 'easeOut'), kf(1.2, 1.9, 'easeInOut'), kf(3.0, 1.5, 'easeInOut'), kf(4.2, 2.6, 'easeOut'), kf(6.0, 2.2, 'easeInOut'), kf(8, 2.1, 'easeInOut')]);
  T(cam, 'camera.target.x', [kf(0, 1.8, 'easeOut'), kf(1.2, 0, 'easeInOut'), kf(3.0, -1.2, 'easeInOut'), kf(4.2, 1.0, 'easeOut'), kf(6.0, 0, 'easeInOut'), kf(8, 0, 'easeInOut')]);
  T(cam, 'camera.target.y', [kf(0, 2.0, 'easeOut'), kf(3.0, 1.7, 'easeInOut'), kf(4.2, 2.1, 'easeOut'), kf(8, 1.9, 'easeInOut')]);
  T(cam, 'camera.fov', [kf(0, 56, 'easeOut'), kf(1.2, 36, 'easeInOut'), kf(3.0, 48, 'easeInOut'), kf(4.2, 34, 'easeOut'), kf(6.0, 42, 'easeInOut'), kf(6.8, 52, 'easeOut'), kf(8, 44, 'easeInOut')]);

  const data = project({
    name: 'Metal Rig 3D Emblem - DJ',
    width: 1920, height: 1080, fps: 30, duration: 8,
    background: { type: 'gradient', color: '#0b0d10', color2: '#101318', fog: { enabled: true, color: '#0b0d10', near: 16, far: 48 } },
    environment: { preset: 'studio', intensity: 1.15 },
    camera: cam,
    audio: { name: 'Vidnimator Audio Sample', src: '/audio/vidnimator-audio-sample.mp3', duration: 16.03, trimStart: 0, trimEnd: 0, volume: 0.9, muted: false, loop: true },
    objects: [rig, chassis, trimT, trimB, ...plateParts, mainText, subText, ...speakers, ...cabinets, ...shards, ...towers, ...phones, ...ledStrips, stripRed, stripBlue, ...leds, podium, ...vizBars, ...spotRays, spotL, spotR, ledRedL, ledRedR, ledBlue, rimLight, keyLight, rimDir, frontKey, frontSpot, frontFill, sweepLight, bgDust, bgSparks],
    effects: effects({
      bloom: { enabled: true, strength: 0.22, radius: 0.32, threshold: 0.85 },
      motionBlur: { enabled: true, amount: 0.3 },
      chromatic: { enabled: true, amount: 0.0012 },
      vignette: { enabled: true, amount: 0.75 },
      grade: { enabled: true, contrast: 1.08, saturation: 1.08, temperature: 0.03 },
    }),
    meta: { category: 'DJ Intros', tags: ['dj', 'metal-rig', 'speakers', 'headphones', 'chrome', 'carbon-fiber', 'editable-text'] },
  });
  OFFICIAL.push({
    id: 'demo-dj-emblem-3d', title: 'Metal Rig 3D Emblem - DJ', kind: 'demo', category: 'DJ Intros',
    tags: 'dj,metal-rig,speakers,headphones,chrome,carbon,editable-text',
    description: 'Scratch-built premium DJ audio rig - no model file: carbon-fiber chassis, polished chrome speaker rings with bolts, glowing red cones, angled tower speakers, studio headphones, blue LED bars and brushed-steel plates. The polished gold main title and champagne cursive subtext, on dark shard plates with spiked corners, are separate editable 3D text objects - rename them freely without touching the hardware. Ships with demo audio - swap in your track.',
    thumbnail: '/thumbs/demo-dj-emblem-3d.jpg', views: 22480, likes: 486, featured: 1, weight: 112, data,
  });
}

// 34. DJ ROTBART REMIX - scratch-built purple/magenta DJ banner template ----
// Fully procedural (no model files): blue pumping speakers, gold/silver
// jack plugs, LED tube clusters, blue star row, and three independent
// replaceable titles - DJ (chrome), ROTBART (blue chrome), Remix (gold
// brush script) - each linked to its plate via text.fitPlate so the plate
// follows whatever the user types. 15 second timeline.
{
  const rig = O('group', 'Rotbart Rig', {
    id: 'rotbart_rig',
    transform: { position: [0, 2.1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
  });
  T(rig, 'transform.rotation.y', [kf(0, -0.1, 'easeInOut'), kf(7.5, 0.12), kf(15, -0.06)]);
  T(rig, 'transform.position.y', [kf(0, 2.05), kf(3.5, 2.18), kf(7.5, 2.04), kf(11, 2.16), kf(15, 2.08)]);

  const CHROME = { color: '#d9e4ee', metalness: 1, roughness: 0.16, reflectivity: 1.35, emissive: '#0a1218', emissiveIntensity: 0.3, glow: 0.2, shader: 'cinematic' };
  const DARK_METAL = { color: '#15181d', metalness: 0.85, roughness: 0.38, reflectivity: 1.1, emissive: '#000000', emissiveIntensity: 0 };
  const shape = (id, name, kind, parentId, transform, appearance, extra = {}) =>
    O('shape', name, { id, parentId, shape: { kind }, transform, appearance, ...extra });
  const carbonTex = (rx, ry) => ({ preset: 'tex-carbon', texture: { src: '/media/tex/carbon.png', repeat: [rx, ry] } });

  // Purple glow backdrop disc (soft radial wash behind the banner)
  const glowDisc = shape('rot_glow', 'Purple Glow', 'sphere', 'rotbart_rig',
    { position: [0, 0.1, -2.3], scale: [8.5, 4.6, 0.4] },
    { color: '#2a0750', emissive: '#4c1491', emissiveIntensity: 1.15, opacity: 0.45, blendMode: 'additive', metalness: 0, roughness: 0.9 });

  // Carbon chassis + chrome trims
  const chassis = shape('rot_chassis', 'Carbon Chassis', 'cube', 'rotbart_rig',
    { position: [0, -0.05, -0.55], scale: [11.6, 4.9, 0.45] },
    { color: '#59616a', metalness: 0.3, roughness: 0.62, reflectivity: 0.5, emissive: '#000000', emissiveIntensity: 0 },
    { material: carbonTex(8, 4) });
  const trimT = shape('rot_trim_t', 'Chassis Chrome Trim Top', 'cube', 'rotbart_rig',
    { position: [0, 2.38, -0.4], scale: [11.6, 0.09, 0.5] }, CHROME, { material: { preset: 'chrome' } });
  const trimB = shape('rot_trim_b', 'Chassis Chrome Trim Bottom', 'cube', 'rotbart_rig',
    { position: [0, -2.48, -0.4], scale: [11.6, 0.09, 0.5] }, CHROME, { material: { preset: 'chrome' } });

  // Title plates (linked via text.fitPlate: body/trim/screw naming matters)
  const plate = (id, name, y, w, h, tint) => {
    const parts = [];
    parts.push(shape(`${id}_body`, `${name} Plate`, 'cube', 'rotbart_rig',
      { position: [0, y, 0.12], scale: [w, h, 0.3] },
      { color: tint, metalness: 0.88, roughness: 0.44, reflectivity: 1.15, emissive: '#000000', emissiveIntensity: 0, shader: 'brushed' },
      { material: { preset: 'tex-metal', texture: { src: '/media/tex/metal.png', repeat: [3, 1] } } }));
    parts.push(shape(`${id}_trim_t`, `${name} Trim Top`, 'cube', 'rotbart_rig',
      { position: [0, y + h / 2, 0.14], scale: [w, 0.07, 0.34] }, CHROME, { material: { preset: 'chrome' } }));
    parts.push(shape(`${id}_trim_b`, `${name} Trim Bottom`, 'cube', 'rotbart_rig',
      { position: [0, y - h / 2, 0.14], scale: [w, 0.07, 0.34] }, CHROME, { material: { preset: 'chrome' } }));
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sy], i) => {
      parts.push(shape(`${id}_screw_${i}`, `${name} Screw ${i + 1}`, 'cylinder', 'rotbart_rig',
        { position: [sx * (w / 2 - 0.2), y + sy * (h / 2 - 0.2), 0.3], rotation: [PI / 2, 0, 0], scale: [0.11, 0.07, 0.11] },
        { color: '#8b98a6', metalness: 1, roughness: 0.3, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 }));
    });
    return parts;
  };
  const plateParts = [
    ...plate('plate_dj', 'DJ Title', 2.05, 2.8, 1.1, '#2c333b'),
    ...plate('plate_main', 'Main Title', 0.35, 8.6, 1.9, '#16222e'),
    ...plate('plate_remix', 'Remix Script', -2.25, 5.2, 1.35, '#23262c'),
  ];

  // -- The three replaceable titles -------------------------------------------
  const djText = txt3d('DJ Title Text', 'DJ', {
    id: 'txt_rot_dj', parentId: 'rotbart_rig',
    text: { content: 'DJ', font: 'helvetiker-bold', size: 0.95, extrude: 0.22, bevel: 0.035, bevelSize: 0.02, bevelSegments: 3, outline: 0.045, outlineColor: '#0a0a0c', fitWidth: 2.3, fitPlate: 'plate_dj' },
    transform: { position: [0, 2.05, 0.52] },
    appearance: { color: '#dfe7ee', metalness: 1, roughness: 0.14, reflectivity: 1.45, emissive: '#10151c', emissiveIntensity: 0.3, glow: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.2 },
    material: { preset: 'chrome' },
    fx: { glare: { enabled: true, intensity: 0.25, size: 2.2, color: '#ffffff', offset: [0.2, 0.1] } },
  });
  const mainText = txt3d('Main Title Text', 'ROTBART', {
    id: 'txt_rot_main', parentId: 'rotbart_rig',
    text: { content: 'ROTBART', font: 'helvetiker-bold', size: 1.18, extrude: 0.3, bevel: 0.045, bevelSize: 0.026, bevelSegments: 3, outline: 0.05, outlineColor: '#05070c', fitWidth: 8.0, fitPlate: 'plate_main' },
    transform: { position: [0, 0.35, 0.62] },
    appearance: { color: '#2f9df0', metalness: 0.92, roughness: 0.18, reflectivity: 1.45, emissive: '#04263f', emissiveIntensity: 0.35, glow: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.18 },
    material: { preset: 'chrome' },
    fx: { glare: { enabled: true, intensity: 0.22, size: 3.6, color: '#bfe6ff', offset: [0.8, 0.2] } },
  });
  T(mainText, 'appearance.glow', [kf(0, 0.25), kf(3.5, 0.55), kf(7.5, 0.3), kf(11, 0.55), kf(15, 0.35)]);
  const remixText = txt3d('Remix Script Text', 'Remix', {
    id: 'txt_rot_remix', parentId: 'rotbart_rig',
    text: { content: 'Remix', font: 'freestyle-script', size: 1.45, extrude: 0.22, bevel: 0.035, bevelSize: 0.018, bevelSegments: 2, outline: 0.05, outlineColor: '#20060a', fitWidth: 4.6, fitPlate: 'plate_remix' },
    transform: { position: [0, -2.2, 0.46], rotation: [0, 0, -0.05] },
    appearance: { color: '#f5b82e', metalness: 1, roughness: 0.2, reflectivity: 1.4, emissive: '#3a1c00', emissiveIntensity: 0.3, glow: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.2 },
    material: { preset: 'gold' },
    fx: { glare: { enabled: true, intensity: 0.35, size: 2.8, color: '#ffd9a0', offset: [0.3, 0] } },
  });

  // -- Blue pumping speakers (flat cone + flat center disk) ----------------
  const speakerAt = (gid, name, x, y, z, R, withScrews = true) => {
    const g = O('group', name, { id: gid, parentId: 'rotbart_rig', transform: { position: [x, y, z] } });
    const parts = [g];
    const coneR = R * 0.62;
    const coneDepth = coneR * 0.5;
    const coneBaseZ = 0.12;
    const coneZ = coneBaseZ - coneDepth / 2;
    parts.push(shape(`${gid}_case`, `${name} Casing`, 'cylinder', gid,
      { position: [0, 0, -0.1], rotation: [PI / 2, 0, 0], scale: [R * 2.18, 0.22, R * 2.18] },
      { color: '#1a1d22', metalness: 0.7, roughness: 0.42, reflectivity: 1.0, emissive: '#020a14', emissiveIntensity: 0.5 }));
    const surround = shape(`${gid}_sur`, `${name} Surround Ring`, 'ring', gid,
      { position: [0, 0, 0.06], scale: [(R * 0.9) / 0.62, (R * 0.9) / 0.62, 1] },
      { color: '#0a0b0e', metalness: 0.1, roughness: 0.85, emissive: '#000000', emissiveIntensity: 0 });
    parts.push(surround);
    parts.push(shape(`${gid}_glow`, `${name} LED Ring`, 'ring', gid,
      { position: [0, 0, 0.11], scale: [(R * 1.04) / 0.62, (R * 1.04) / 0.62, 1] },
      { color: '#020a1a', metalness: 0.2, roughness: 0.4, emissive: '#2ea6ff', emissiveIntensity: 0.9, glow: 0.7, blendMode: 'additive', opacity: 0.8 }));
    const rimS = R / 0.78;
    const rim = shape(`${gid}_rim`, `${name} Chrome Rim`, 'torus', gid,
      { position: [0, 0, 0.12], scale: [rimS, rimS, rimS * 0.65] }, CHROME,
      { material: { preset: 'chrome' }, fx: { glare: { enabled: true, intensity: 0.15, size: 1.5, color: '#ffd7f2' } } });
    parts.push(rim);
    const cone = shape(`${gid}_cone`, `${name} Cone`, 'cone', gid,
      { position: [0, 0, coneZ], rotation: [-PI / 2, 0, 0], scale: [coneR / 0.6, coneDepth / 1.2, coneR / 0.6] },
      { color: '#1a6fd4', metalness: 0.35, roughness: 0.38, reflectivity: 0.7, emissive: '#2ea6ff', emissiveIntensity: 0.32, glow: 0.5, side: 'double' },
      { shape: { kind: 'cone', openEnded: true } });
    parts.push(cone);
    const capR = coneR * 0.5;
    const cap = shape(`${gid}_cap`, `${name} Dust Cap`, 'cylinder', gid,
      { position: [0, 0, coneBaseZ - coneDepth + 0.03], rotation: [PI / 2, 0, 0], scale: [capR * 2, 0.04, capR * 2] },
      { color: '#050607', metalness: 0, roughness: 0.88, reflectivity: 0.05, emissive: '#000000', emissiveIntensity: 0 });
    parts.push(cap);
    if (withScrews) {
      for (let i = 0; i < 6; i++) {
        const a = (i * PI) / 3 + 0.3;
        parts.push(shape(`${gid}_bolt_${i}`, `${name} Bolt ${i + 1}`, 'cylinder', gid,
          { position: [Math.cos(a) * R * 0.92, Math.sin(a) * R * 0.92, 0.17], rotation: [PI / 2, 0, 0], scale: [R * 0.16, 0.09, R * 0.16] },
          { color: '#8b98a6', metalness: 1, roughness: 0.3, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 }));
      }
    }
    M(cone, 'bass', 'transform.position.z', { mode: 'add', min: 0, max: 0.045, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(cone, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: (coneDepth / 1.2) * 0.3, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(cone, 'bass', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.8, sensitivity: 1.5, threshold: 0.1, curve: 1.4 });
    M(cap, 'bass', 'transform.position.z', { mode: 'add', min: 0, max: 0.075, sensitivity: 1.9, threshold: 0.08, curve: 1.5 });
    M(surround, 'bass', 'transform.scale.x', { mode: 'add', min: 0, max: (R * 0.9) / 0.62 * 0.03, sensitivity: 1.6, threshold: 0.1, curve: 1.4 });
    M(surround, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: (R * 0.9) / 0.62 * 0.03, sensitivity: 1.6, threshold: 0.1, curve: 1.4 });
    M(rim, 'bass', 'transform.scale.x', { mode: 'add', min: 0, max: rimS * 0.02, sensitivity: 1.4, threshold: 0.12, curve: 1.3 });
    M(rim, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: rimS * 0.02, sensitivity: 1.4, threshold: 0.12, curve: 1.3 });
    return parts;
  };
  const speakers = [
    ...speakerAt('rot_spk_ml', 'Left Main Speaker', -5.05, 0.55, 0.18, 1.12),
    ...speakerAt('rot_spk_mr', 'Right Main Speaker', 5.05, 0.55, 0.18, 1.12),
    ...speakerAt('rot_spk_ll', 'Left Lower Speaker', -4.55, -1.95, 0.18, 0.72),
    ...speakerAt('rot_spk_lr', 'Right Lower Speaker', 4.55, -1.95, 0.18, 0.72),
    ...speakerAt('rot_spk_ul', 'Left Upper Speaker', -3.55, 2.1, 0.05, 0.62),
    ...speakerAt('rot_spk_ur', 'Right Upper Speaker', 3.55, 2.1, 0.05, 0.62),
    ...speakerAt('rot_spk_tc', 'Top Centre Speaker', 0, 2.8, 0.02, 0.56, false),
    ...speakerAt('rot_spk_tl', 'Top Left Speaker', -1.4, 2.6, 0.02, 0.4, false),
    ...speakerAt('rot_spk_tr', 'Top Right Speaker', 1.4, 2.6, 0.02, 0.4, false),
  ];

  // -- Blue star row under the main title --------------------------------------
  const stars = [];
  [[-2.7, 0.85], [-1.35, 1.0], [0, 1.25], [1.35, 1.0], [2.7, 0.85]].forEach(([x, s], i) => {
    const star = shape(`rot_star_${i}`, `Star ${i + 1}`, 'star', 'rotbart_rig',
      { position: [x, -1.2, 0.3], scale: [s, s, s] },
      { color: '#2f9df0', metalness: 0.85, roughness: 0.28, reflectivity: 1.3, emissive: '#06335e', emissiveIntensity: 0.45, glow: 0.4 });
    M(star, 'bass', 'transform.scale.x', { mode: 'add', min: 0, max: s * 0.07, sensitivity: 1.5, threshold: 0.12, curve: 1.3 });
    M(star, 'bass', 'transform.scale.y', { mode: 'add', min: 0, max: s * 0.07, sensitivity: 1.5, threshold: 0.12, curve: 1.3 });
    M(star, 'treble', 'appearance.glow', { mode: 'add', min: 0.1, max: 0.9, sensitivity: 1.3, threshold: 0.1, curve: 1.3 });
    stars.push(star);
  });

  // -- Jack plugs: gold pair up top, silver pair at the bottom ----------------
  const jacks = [];
  const jackAt = (gid, name, x, y, z, rz, gold) => {
    const g = O('group', name, { id: gid, parentId: 'rotbart_rig', transform: { position: [x, y, z], rotation: [0, 0, rz] } });
    const parts = [g];
    const tipMat = gold
      ? { color: '#e8b64c', metalness: 1, roughness: 0.2, reflectivity: 1.4, emissive: '#3a2400', emissiveIntensity: 0.25 }
      : { color: '#cfd9e4', metalness: 1, roughness: 0.22, reflectivity: 1.4, emissive: '#0a1218', emissiveIntensity: 0.25 };
    parts.push(shape(`${gid}_tip`, `${name} Tip`, 'cone', gid,
      { position: [0, 0.95, 0], scale: [0.16, 0.17, 0.16] }, tipMat));
    parts.push(shape(`${gid}_shaft`, `${name} Shaft`, 'cylinder', gid,
      { position: [0, 0.66, 0], scale: [0.17, 0.5, 0.17] }, tipMat));
    parts.push(shape(`${gid}_ring`, `${name} Ring`, 'torus', gid,
      { position: [0, 0.48, 0], rotation: [PI / 2, 0, 0], scale: [0.14, 0.14, 0.1] }, DARK_METAL));
    parts.push(shape(`${gid}_collar`, `${name} Collar`, 'cylinder', gid,
      { position: [0, 0.22, 0], scale: [0.34, 0.38, 0.34] },
      { color: '#9aa7b4', metalness: 1, roughness: 0.38, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 }));
    parts.push(shape(`${gid}_barrel`, `${name} Barrel`, 'cylinder', gid,
      { position: [0, -0.45, 0], scale: [0.3, 0.95, 0.3] },
      { color: '#ffffff', metalness: 0.45, roughness: 0.5, reflectivity: 0.7, emissive: '#000000', emissiveIntensity: 0 },
      { material: carbonTex(2, 2) }));
    parts.push(shape(`${gid}_cable`, `${name} Cable`, 'cylinder', gid,
      { position: [0, -1.35, 0], scale: [0.15, 1.1, 0.15] },
      { color: '#0c0e11', metalness: 0.2, roughness: 0.7, reflectivity: 0.4, emissive: '#000000', emissiveIntensity: 0 }));
    return parts;
  };
  jacks.push(...jackAt('jack_gold_l', 'Left Gold Jack', -3.15, 2.55, 0.22, 0.55, true));
  jacks.push(...jackAt('jack_gold_r', 'Right Gold Jack', 3.15, 2.55, 0.22, -0.55, true));
  jacks.push(...jackAt('jack_silver_l', 'Left Silver Jack', -4.35, -2.95, 0.3, 2.35, false));
  jacks.push(...jackAt('jack_silver_r', 'Right Silver Jack', 4.35, -2.95, 0.3, -2.35, false));

  // -- Blue LED tube clusters (upper corners) -----------------------------------
  const ledTubes = [];
  [-1, 1].forEach((side) => {
    for (let i = -1; i <= 1; i++) {
      const gid = `ledtube_${side < 0 ? 'l' : 'r'}_${i + 1}`;
      ledTubes.push(shape(gid, `LED Tube ${side < 0 ? 'L' : 'R'}${i + 2}`, 'cylinder', 'rotbart_rig',
        { position: [side * 5.15 + i * 0.34, 2.25 + Math.abs(i) * -0.16, 0.18], rotation: [0, 0, side * (0.55 + i * 0.42)], scale: [0.2, 0.85, 0.2] },
        { color: '#0a0e13', metalness: 0.4, roughness: 0.5, reflectivity: 0.6, emissive: '#000000', emissiveIntensity: 0 }));
      const tipY = 2.25 + Math.abs(i) * -0.16 + Math.cos(side * (0.55 + i * 0.42)) * 0.48;
      const tipX = side * 5.15 + i * 0.34 - Math.sin(side * (0.55 + i * 0.42)) * 0.48 * side;
      const tip = shape(`${gid}_tip`, `LED Tube Tip ${side < 0 ? 'L' : 'R'}${i + 2}`, 'sphere', 'rotbart_rig',
        { position: [tipX, tipY, 0.2], scale: [0.17, 0.17, 0.17] },
        { color: '#04121e', metalness: 0.2, roughness: 0.3, emissive: '#37c8ff', emissiveIntensity: 1.6, glow: 0.9 });
      M(tip, 'treble', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.1, sensitivity: 1.4, threshold: 0.08, curve: 1.4 });
      ledTubes.push(tip);
    }
  });

  // Cyan neon strips along the main plate + Remix underline swoosh
  const neonStrip = shape('rot_neon_strip', 'Cyan Neon Strip', 'cube', 'rotbart_rig',
    { position: [0, -0.78, 0.3], scale: [8.2, 0.06, 0.06] },
    { color: '#04121e', metalness: 0.2, roughness: 0.4, emissive: '#1fb6ff', emissiveIntensity: 1.5, glow: 0.8 });
  M(neonStrip, 'bass', 'appearance.glow', { mode: 'add', min: 0.1, max: 1.0, sensitivity: 1.4, threshold: 0.1, curve: 1.4 });
  const swoosh = [];
  const swooshColors = ['#d90429', '#e63a1e', '#f56a0a', '#ffb020', '#ffd23e', '#ffb020', '#f56a0a'];
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const x = -2.2 + t * 4.4;
    const y = -3.02 - Math.sin(t * PI) * 0.16;
    const ang = Math.atan(-0.1 * Math.cos(t * PI));
    swoosh.push(shape(`rot_swoosh_${i}`, `Remix Swoosh ${i + 1}`, 'cube', 'rotbart_rig',
      { position: [x, y, 0.36], rotation: [0, 0, ang], scale: [0.72, 0.09, 0.06] },
      { color: '#120606', metalness: 0.3, roughness: 0.35, emissive: swooshColors[i], emissiveIntensity: 1.1, glow: 0.7 }));
  }

  // -- Carnival beams: white light rays launch from below and dance in X -----
  const beams = [];
  [-4.2, -1.4, 1.4, 4.2].forEach((bx, fi) => {
    const phase = fi * 1.7;
    const gid = `beam_${fi}`;
    const g = O('group', `Beam Fixture ${fi + 1}`, { id: gid, parentId: 'rotbart_rig', transform: { position: [bx, -3.15, -2.6] } });
    beams.push(g);
    const steps = 30;
    const rotKeys = Array.from({ length: steps + 1 }, (_, i) => {
      const t = (15 * i) / steps;
      return kf(t, Math.sin((t / 15) * Math.PI * 4 + phase) * 0.8);
    });
    T(g, 'transform.rotation.z', rotKeys);
    beams.push(shape(`${gid}_base`, `Beam Base ${fi + 1}`, 'cylinder', gid,
      { position: [0, -0.18, 0], scale: [0.34, 0.3, 0.34] },
      { color: '#14171c', metalness: 0.7, roughness: 0.45, reflectivity: 0.8, emissive: '#000000', emissiveIntensity: 0 }));
    const lens = shape(`${gid}_lens`, `Beam Lens ${fi + 1}`, 'sphere', gid,
      { position: [0, 0.08, 0], scale: [0.2, 0.2, 0.2] },
      { color: '#22262c', emissive: '#ffffff', emissiveIntensity: 2.2, glow: 1.1 });
    beams.push(lens);
    const beam = shape(`${gid}_beam`, `Light Beam ${fi + 1}`, 'cone', gid,
      { position: [0, 4.6, 0], rotation: [PI, 0, 0], scale: [2.3, 9.2 / 1.2, 2.3] },
      { color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.7, opacity: 0.1, blendMode: 'additive', unlit: true, metalness: 0, roughness: 1 });
    beam.tracks['appearance.opacity'] = [kf(0, 0.13), kf(1.9, 0.2), kf(3.7, 0.11), kf(5.6, 0.2), kf(7.5, 0.13), kf(9.4, 0.2), kf(11.3, 0.11), kf(13.1, 0.2), kf(15, 0.15)];
    beams.push(beam);
  });

  // -- Background particles + lights --------------------------------------------
  const bgDust = O('particles', 'Background Dust', {
    id: 'rot_bg_dust',
    particles: { preset: 'dust', count: 800, size: 0.05, speed: 0.22, spread: 9, color: '#c99aff', color2: '#2ea6ff', lifetime: 6, gravity: -0.01, opacity: 0.7, area: [15, 6.5, 3] },
    transform: { position: [0, 2.4, -3.2] },
  });
  const bgSparks = O('particles', 'Background Sparks', {
    id: 'rot_bg_sparks',
    particles: { preset: 'energy', count: 450, size: 0.055, speed: 0.5, spread: 6, color: '#ffd88a', color2: '#2ea6ff', lifetime: 3.6, gravity: -0.04, opacity: 0.7, area: [13, 5.5, 3] },
    transform: { position: [0, 2, -4.4] },
  });
  const spotL = lightObj('Spot Left', [-5.6, 6.4, -2.6], '#7dd3fc', 260, 'spot', {
    light: { angle: 0.45, penumbra: 0.7, castShadow: false, distance: 30, target: [0, 2.0, 0] },
  });
  const spotR = lightObj('Spot Right', [5.6, 6.4, -2.6], '#fda4af', 260, 'spot', {
    light: { angle: 0.45, penumbra: 0.7, castShadow: false, distance: 30, target: [0, 2.0, 0] },
  });
  const magL = lightObj('Blue Glow Left', [-4.4, 1.4, 2.4], '#2ea6ff', 80, 'point', { light: { castShadow: false, distance: 13 } });
  const magR = lightObj('Blue Glow Right', [4.4, 1.4, 2.4], '#2ea6ff', 80, 'point', { light: { castShadow: false, distance: 13 } });
  const keyLight = lightObj('Key Light', [-6, 7, 6], '#fff1dd', 480, 'directional', { light: { target: [0, 1.8, 0] } });
  const frontKey = lightObj('Front Key Light', [3, 5, 16], '#fff4e0', 110, 'directional', { light: { castShadow: false, target: [0, 2.0, 0] } });
  const frontFill = lightObj('Front Fill', [0, 2.4, 5.5], '#ffe8c8', 50, 'point', { light: { castShadow: false, distance: 13 } });

  // 15s camera choreography (no bass pumping - smooth cinematic moves):
  // Main 0-5s slow push-in drift, Cam 2 5-9s close lateral pan revealing
  // the subject side-to-side, Cam 3 9-12.5s top-to-bottom reveal pan,
  // Main 12.5-15s hero settle. Key times sit on the ~120 BPM beat grid.
  const cam = camera({ position: [-6.8, 3.0, 11.5], target: [0.4, 1.9, 0] });
  T(cam, 'camera.position.x', [kf(0, -6.8, 'easeOut'), kf(1.5, 0.2, 'easeInOut'), kf(5.0, 3.8, 'easeInOut'), kf(12.5, 0.8, 'easeInOut'), kf(15, 0.4, 'easeInOut')]);
  T(cam, 'camera.position.z', [kf(0, 11.5, 'easeOut'), kf(1.5, 8.2, 'easeInOut'), kf(5.0, 9.8, 'easeInOut'), kf(12.5, 10.2, 'easeInOut'), kf(15, 9.8, 'easeInOut')]);
  T(cam, 'camera.position.y', [kf(0, 3.0, 'easeOut'), kf(1.5, 2.0, 'easeInOut'), kf(5.0, 1.7, 'easeInOut'), kf(12.5, 2.3, 'easeInOut'), kf(15, 2.1, 'easeInOut')]);
  T(cam, 'camera.target.x', [kf(0, 1.8, 'easeOut'), kf(1.5, 0, 'easeInOut'), kf(5.0, -0.8, 'easeInOut'), kf(12.5, 0, 'easeInOut'), kf(15, 0, 'easeInOut')]);
  T(cam, 'camera.target.y', [kf(0, 2.0, 'easeOut'), kf(5.0, 1.9, 'easeInOut'), kf(15, 1.9, 'easeInOut')]);
  T(cam, 'camera.fov', [kf(0, 56, 'easeOut'), kf(1.5, 40, 'easeInOut'), kf(5.0, 46, 'easeInOut'), kf(12.5, 44, 'easeInOut'), kf(15, 44, 'easeInOut')]);

  const data = project({
    name: 'DJ ROTBART Remix',
    width: 1920, height: 1080, fps: 30, duration: 15,
    background: { type: 'gradient', color: '#0d0218', color2: '#3d0f6e', fog: { enabled: true, color: '#160430', near: 16, far: 48 } },
    environment: { preset: 'studio', intensity: 0.85 },
    camera: cam,
    cameras: {
      cam2: {
        name: 'Cam 2 Lateral Reveal', type: 'perspective', position: [-3.4, 2.2, 6.9], target: [-2.0, 2.3, 0], fov: 40, near: 0.1, far: 300,
        dof: { enabled: false, focus: 10, aperture: 0.02, maxblur: 0.01 },
        tracks: {
          'camera.position.x': [kf(5, -3.4, 'easeInOut'), kf(7, 0, 'easeInOut'), kf(9, 3.4, 'easeInOut')],
          'camera.position.z': [kf(5, 6.9), kf(7, 6.2), kf(9, 6.9)],
          'camera.position.y': [kf(5, 2.2), kf(9, 2.0)],
          'camera.target.x': [kf(5, -2.0, 'easeInOut'), kf(7, 0, 'easeInOut'), kf(9, 2.0, 'easeInOut')],
          'camera.target.y': [kf(5, 2.3), kf(9, 2.2)],
        },
        audioMap: [],
      },
      cam3: {
        name: 'Cam 3 Vertical Pan', type: 'perspective', position: [-0.8, 5.2, 8.2], target: [0, 3.1, 0], fov: 42, near: 0.1, far: 300,
        dof: { enabled: false, focus: 10, aperture: 0.02, maxblur: 0.01 },
        tracks: {
          'camera.position.y': [kf(9, 5.2, 'easeInOut'), kf(12.5, 0.7, 'easeInOut')],
          'camera.position.x': [kf(9, -0.8, 'easeInOut'), kf(12.5, 0.8, 'easeInOut')],
          'camera.position.z': [kf(9, 8.2), kf(12.5, 7.4)],
          'camera.target.y': [kf(9, 3.1, 'easeInOut'), kf(12.5, 1.6, 'easeInOut')],
          'camera.target.x': [kf(9, -0.4, 'easeInOut'), kf(12.5, 0.4, 'easeInOut')],
        },
        audioMap: [],
      },
    },
    cameraSwitches: [
      { t: 5, camera: 'cam2' },
      { t: 9, camera: 'cam3' },
      { t: 12.5, camera: 'main' },
    ],
    audio: { name: 'Vidnimator Audio Sample', src: '/audio/vidnimator-audio-sample.mp3', duration: 16.03, trimStart: 0, trimEnd: 0, volume: 0.9, muted: false, loop: true },
    objects: [rig, glowDisc, chassis, trimT, trimB, ...plateParts, djText, mainText, remixText, ...speakers, ...stars, ...jacks, ...ledTubes, neonStrip, ...swoosh, ...beams, spotL, spotR, magL, magR, keyLight, frontKey, frontFill, bgDust, bgSparks],
    effects: effects({
      bloom: { enabled: true, strength: 0.3, radius: 0.45, threshold: 0.78 },
      motionBlur: { enabled: true, amount: 0.3 },
      chromatic: { enabled: true, amount: 0.001 },
      vignette: { enabled: true, amount: 0.65 },
      grade: { enabled: true, contrast: 1.1, saturation: 1.12, temperature: 0.01 },
    }),
    meta: { category: 'DJ Intros', tags: ['dj', 'rotbart', 'remix', 'blue', 'blue-chrome', 'stars'] },
  });
  OFFICIAL.push({
    id: 'demo-dj-rotbart-remix', title: 'DJ ROTBART Remix', kind: 'demo', category: 'DJ Intros',
    tags: 'dj,rotbart,remix,blue,blue-chrome,stars',
    description: 'Scratch-built purple DJ banner: blue pumping speakers, gold and silver jack plugs, blue LED tubes, a five-star row, and three independent replaceable titles - DJ (chrome), ROTBART (blue chrome) and Remix (gold brush script) - each on a plate that follows the text. 15-second fast/slow camera choreography under cinematic purple lighting. Ships with the Vidnimator audio sample.',
    thumbnail: '/thumbs/demo-dj-rotbart-remix.jpg', views: 19800, likes: 423, featured: 1, weight: 113, data,
  });
}

// ---------------------------------------------------------------------------
// POSTS / SETTINGS
// ---------------------------------------------------------------------------
const POSTS = [
  {
    id: 'post-welcome', title: 'Vidnimator 1.0 is live — build, animate, export',
    body: 'Vidnimator is an AI-assisted motion graphics studio built around a real keyframe engine, real 3D typography and a real frame-by-frame export pipeline.\n\nStart with a demo above, change the type, attach your own audio, then publish your cut for review. Approved projects appear on this page and are sorted by traffic.',
    pinned: 1, published: 1,
  },
  {
    id: 'post-guidelines', title: 'Publishing guidelines',
    body: 'Publish from inside the studio with a captured thumbnail. Submissions enter the review queue and are checked by an administrator.\n\n• Keep titles and descriptions accurate.\n• Do not upload audio you do not have rights to use.\n• Templates must remain editable after approval.\n• Rejected submissions include a reason in your project library.',
    pinned: 1, published: 1,
  },
  {
    id: 'post-bass-breakdown', title: 'Breakdown: how Bassline Speaker Pulse reacts to audio',
    body: 'The speaker stacks are parented groups. A bass audio map targets transform.scale.x/y on each group while a treble map drives appearance.glow on the gold title. The camera has its own bass map for a subtle shake.\n\nBecause the spectrum is pre-analysed from the imported track, preview and MP4 export use exactly the same values.',
    pinned: 0, published: 1,
  },
];

const DEFAULT_HOMEPAGE = {
  hero: {
    eyebrow: 'RTBRT MOTION STUDIO  /  V1.0',
    title: 'MAKE TITLES\nTHAT MOVE',
    subtitle: 'Open a project, customize every scene in the studio, then publish or export your finished video.',
    ctaPrimary: 'Open Studio',
    ctaSecondary: 'Browse demos',
    heroProject: 'demo-bass-pulse',
  },
  sections: [
    { id: 'featured', title: 'Featured motion', subtitle: 'Hand-picked openers from the studio', enabled: true, layout: 'rail', limit: 6 },
    { id: 'trending', title: 'Trending now', subtitle: 'Ranked by opens, plays and likes', enabled: true, layout: 'grid', limit: 8 },
    { id: 'demos', title: 'Demo projects', subtitle: 'Fully animated studio demos — open and remix', enabled: true, layout: 'grid', limit: 6 },
    { id: 'samples', title: 'Sample projects', subtitle: 'Practical starting points for real briefs', enabled: true, layout: 'grid', limit: 6 },
    { id: 'presets', title: 'Presets & looks', subtitle: 'Materials, lower thirds and finishing presets', enabled: true, layout: 'grid', limit: 6 },
    { id: 'community', title: 'Community cuts', subtitle: 'Approved projects published by Vidnimator users', enabled: true, layout: 'grid', limit: 8 },
  ],
  pinnedPosts: true,
  showStats: true,
  announcement: 'New: publish your project to the homepage — admin review required.',
};

function ensureAssets() {
  const thumbs = path.join(CLIENT_PUBLIC, 'thumbs');
  if (!fs.existsSync(thumbs) || fs.readdirSync(thumbs).length < 5) {
    console.warn('[seed] Static thumbnails missing. Run `node scripts/gen-assets.js` first (already part of setup).');
  }
}

export function seedDatabase({ force = false } = {}) {
  ensureAssets();

  const adminUsername = process.env.ADMIN_USERNAME || 'admin';
  const adminPassword = process.env.ADMIN_PASSWORD || 'admin2001';
  const admin = db.prepare('SELECT id FROM users WHERE username = ?').get(adminUsername);
  if (!admin) {
    registerUser({ username: adminUsername, password: adminPassword, displayName: 'RTBRT Administrator', isAdmin: true, mustChange: true });
    console.log(`[seed] Administrator "${adminUsername}" created. Password change is required on first login.`);
  } else {
    db.prepare('UPDATE users SET is_admin = 1 WHERE id = ?').run(admin.id);
  }
  // Credentials are also persisted to data/admin.json (hash only). This file
  // is the source of truth for administrator sign-in.
  ensureAdminFile(adminUsername, adminPassword);
  syncAdminUser();

  const seeded = getSetting('seed.version');
  if (seeded === SEED_VERSION && !force) return false;

  const insert = db.prepare(`
    INSERT INTO projects (id, owner_id, title, description, category, tags, kind, status, data, thumbnail,
      views, likes, featured, sort_weight, source, created_at, updated_at, published_at, updated_by)
    VALUES (?, NULL, ?, ?, ?, ?, ?, 'approved', ?, ?, ?, ?, ?, ?, 'seed', ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title, description = excluded.description, category = excluded.category,
      tags = excluded.tags, kind = excluded.kind, status = 'approved', data = excluded.data,
      thumbnail = excluded.thumbnail, featured = excluded.featured, sort_weight = excluded.sort_weight,
      updated_at = excluded.updated_at, updated_by = excluded.updated_by
  `);
  const stamp = nowIso();
  for (const p of OFFICIAL) {
    if (p.data) {
      p.data.name = p.title;
      p.data.meta = p.data.meta || {};
    }
    insert.run(p.id, p.title, p.description, p.category, p.tags, p.kind, JSON.stringify(p.data),
      p.thumbnail, p.views, p.likes, p.featured, p.weight, stamp, stamp, stamp, 'RTBRT Studio');
  }

  for (const post of POSTS) {
    db.prepare(`INSERT INTO posts (id, title, body, pinned, published, author, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'RTBRT', ?, ?)
      ON CONFLICT(id) DO UPDATE SET title = excluded.title, body = excluded.body,
        pinned = excluded.pinned, published = excluded.published, updated_at = excluded.updated_at`)
      .run(post.id, post.title, post.body, post.pinned, post.published, stamp, stamp);
  }

  if (!getSetting('homepage') || force) setSetting('homepage', DEFAULT_HOMEPAGE);
  if (!getSetting('site')) {
    setSetting('site', {
      name: 'VIDNIMATOR',
      brand: 'Developed by RTBRT',
      tagline: SITE_TAGLINE,
      contact: '',
      communityEnabled: true,
    });
  } else {
    // Migrate older default taglines to the current start-page copy.
    const site = getSetting('site', {});
    const outdated = [
      'AI-Powered 2D/3D Animation & Motion Graphics Studio',
      'Build cinematic titles, audio-reactive visuals and complete motion-graphics projects in the browser. Real Three.js rendering. Real FFmpeg export. Every layer editable - nothing is a video placeholder.',
      'Build cinematic titles, audio-reactive visuals and complete motion-graphics projects in the browser. Real Three.js rendering. Real FFmpeg export. Every layer editable — nothing is a video placeholder.',
    ];
    if (!site.tagline || outdated.includes(site.tagline)) {
      setSetting('site', { ...site, tagline: SITE_TAGLINE });
    }
  }
  setSetting('seed.version', SEED_VERSION);
  setSetting('seed.updatedAt', stamp);
  audit('system', force ? 'seed.force' : 'seed', { projects: OFFICIAL.length, version: SEED_VERSION });
  console.log(`[seed] ${OFFICIAL.length} official projects ready.`);
  return true;
}

if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  const force = process.argv.includes('--force');
  seedDatabase({ force });
  console.log('[seed] Done.');
}
