export const PI = Math.PI;

export const uid = (prefix = 'obj') => `${prefix}_${Math.random().toString(36).slice(2, 9)}`;
export const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

export function deepMerge(a, b) {
  if (Array.isArray(b)) return b.slice();
  if (b && typeof b === 'object') {
    const out = { ...(a && typeof a === 'object' && !Array.isArray(a) ? a : {}) };
    for (const [k, v] of Object.entries(b)) out[k] = deepMerge(out[k], v);
    return out;
  }
  return b;
}

export const getPath = (obj, path) => {
  if (!obj || !path) return undefined;
  let cur = obj;
  for (const key of String(path).split('.')) {
    if (cur == null) return undefined;
    cur = cur[key];
  }
  return cur;
};

export function setPath(obj, path, value) {
  const keys = String(path).split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    if (cur[keys[i]] == null || typeof cur[keys[i]] !== 'object') cur[keys[i]] = {};
    cur = cur[keys[i]];
  }
  cur[keys[keys.length - 1]] = value;
  return obj;
}

export const deg2rad = (d) => (Number(d) || 0) * PI / 180;
export const rad2deg = (r) => (Number(r) || 0) * 180 / PI;

export const DEFAULT_CAMERA = {
  name: 'Camera',
  type: 'perspective',
  position: [0, 2.4, 9.5],
  target: [0, 1, 0],
  fov: 42,
  near: 0.1,
  far: 300,
  dof: { enabled: false, focus: 10, aperture: 0.02, maxblur: 0.01 },
  tracks: {},
  audioMap: [],
};

export const DEFAULT_EFFECTS = {
  bloom: { enabled: true, strength: 0.55, radius: 0.6, threshold: 0.72 },
  chromatic: { enabled: false, amount: 0.0015 },
  vignette: { enabled: true, amount: 0.45 },
  grain: { enabled: false, amount: 0.05 },
  grade: { enabled: false, contrast: 1.05, saturation: 1.05, temperature: 0 },
  distortion: { enabled: false, amount: 0.15 },
  dof: { enabled: false, blur: 0.01 },
  motionBlur: { enabled: false, amount: 0.4 },
  lensFlare: { enabled: false, intensity: 0.6, color: '#f5a524', position: [0.3, 0.2] },
};

export const DEFAULT_BACKGROUND = {
  type: 'gradient', color: '#05070b', color2: '#0c1a22', image: null,
  preset: 'studio', intensity: 1, fog: { enabled: true, color: '#05070b', near: 16, far: 60 },
};

export function createProject(fields = {}) {
  return deepMerge({
    version: 1,
    name: 'Untitled Motion',
    width: 1920,
    height: 1080,
    fps: 30,
    duration: 10,
    background: clone(DEFAULT_BACKGROUND),
    environment: { preset: 'studio', intensity: 0.9 },
    camera: clone(DEFAULT_CAMERA),
    objects: [],
    audio: null,
    sfx: [],
    effects: clone(DEFAULT_EFFECTS),
    meta: { category: 'General', tags: [] },
    assets: [],
    fonts: [],
  }, fields);
}

export function objectDefaults(type = 'shape') {
  return {
    id: uid(type),
    name: type,
    type,
    parentId: null,
    visible: true,
    locked: false,
    transform: { position: [0, 1, 0], rotation: [0, 0, 0], scale: [1, 1, 1] },
    appearance: {
      opacity: 1, color: '#e9f5fb', emissive: '#000000', emissiveIntensity: 1,
      metalness: 0.35, roughness: 0.32, reflectivity: 0.6, glow: 0,
      shadow: true, blendMode: 'normal', side: 'front', unlit: false,
    },
    text: {
      content: 'NEW TITLE', font: 'helvetiker-bold', size: 1, weight: 700,
      letterSpacing: 0.02, lineHeight: 1.05, align: 'center',
      extrude: 0.18, bevel: 0.02, bevelSize: 0.014, bevelSegments: 2,
      outline: 0, outlineColor: '#000000', shadow: true, reveal: 1,
      splitMode: 'none', splitStyle: 'explode', splitProgress: 1, splitRadius: 2.5, splitSpin: 1,
      gradient: { enabled: false, from: '#ffffff', to: '#9fd8e8' },
    },
    image: { src: null, crop: { x: 0, y: 0, w: 1, h: 1 }, fit: 'contain', opacity: 1, mask: null },
    video: { src: null, muted: true, loop: true },
    shape: { kind: 'cube', radialSegments: 48, wireframe: false },
    model: { src: null },
    particles: {
      preset: 'sparks', count: 700, size: 0.05, speed: 1, spread: 6,
      color: '#22d3ee', color2: '#f5a524', lifetime: 2.4, gravity: 0.15,
      opacity: 0.85, area: [7, 3, 3], blend: 'additive',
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

export function createObject(type, props = {}) {
  const base = objectDefaults(type);
  const obj = deepMerge(base, props);
  obj.type = type;
  obj.id = props.id || base.id;
  if (!props.name) obj.name = TYPE_LABELS[type] || type;
  if (type === 'text2d') {
    obj.appearance.unlit = true;
    obj.appearance.metalness = 0;
    obj.appearance.roughness = 0.9;
    obj.text.size = props.text?.size ?? 0.5;
    obj.text.weight = props.text?.weight ?? 700;
    obj.transform.position = props.transform?.position || [0, 1.4, 0.3];
    obj.transform.scale = props.transform?.scale || [1, 1, 1];
  }
  if (type === 'text3d') {
    obj.text.size = props.text?.size ?? 1;
    obj.text.extrude = props.text?.extrude ?? 0.22;
  }
  if (type === 'image') {
    obj.transform.scale = props.transform?.scale || [3, 1.7, 1];
    obj.image.src = props.image?.src ?? null;
  }
  if (type === 'light') {
    obj.transform.position = props.transform?.position || [3, 4, 3];
    obj.name = props.name || 'Point Light';
  }
  if (type === 'particles') obj.name = props.name || 'Particle System';
  if (type === 'group') obj.name = props.name || 'Group';
  return obj;
}

export const TYPE_LABELS = {
  text3d: '3D Text', text2d: '2D Text', image: 'Image', video: 'Video', logo: 'Logo',
  model: '3D Model', shape: 'Shape', particles: 'Particles', light: 'Light', group: 'Group', camera: 'Camera', audio: 'Audio', background: 'Background',
};

export const TYPE_ICON = {
  text3d: 'Type', text2d: 'CaseSensitive', image: 'Image', video: 'Video', logo: 'BadgeCheck',
  model: 'Boxes', shape: 'Shapes', particles: 'Sparkles', light: 'Lightbulb', group: 'Folder', camera: 'Video', audio: 'AudioLines', background: 'Wallpaper',
};

export const FONT_OPTIONS_3D = [
  { id: 'helvetiker-bold', label: 'Helvetiker Bold', url: '/fonts/helvetiker-bold.json' },
  { id: 'helvetiker', label: 'Helvetiker', url: '/fonts/helvetiker.json' },
  { id: 'optimer-bold', label: 'Optimer Bold', url: '/fonts/optimer-bold.json' },
  { id: 'gentilis-bold', label: 'Gentilis Bold', url: '/fonts/gentilis-bold.json' },
];

export const FONT_OPTIONS_2D = ['Bahnschrift', 'Segoe UI', 'Georgia', 'Times New Roman', 'Arial', 'Impact', 'Courier New', 'Verdana', 'Trebuchet MS', 'Consolas'];

export const MATERIALS = [
  { id: 'standard', name: 'Matte Standard', group: 'Basic', swatch: '#9fb3c8', appearance: { color: '#dce8f2', metalness: 0.2, roughness: 0.48, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'gold', name: 'Polished Gold', group: 'Metal', swatch: '#f7c96b', appearance: { color: '#f7c96b', metalness: 1, roughness: 0.18, emissive: '#4a2d00', emissiveIntensity: 0.35, glow: 0.35 } },
  { id: 'chrome', name: 'Liquid Chrome', group: 'Metal', swatch: '#d9ecff', appearance: { color: '#d9ecff', metalness: 1, roughness: 0.04, emissive: '#0a1a24', emissiveIntensity: 0.3, glow: 0.25 } },
  { id: 'metal', name: 'Brushed Steel', group: 'Metal', swatch: '#8b98a4', appearance: { color: '#9faab4', metalness: 1, roughness: 0.34, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'neon', name: 'Neon Tube', group: 'Light', swatch: '#22d3ee', appearance: { color: '#051015', metalness: 0.2, roughness: 0.35, emissive: '#22d3ee', emissiveIntensity: 2.6, glow: 1.6 } },
  { id: 'holographic', name: 'Holographic', group: 'Special', swatch: '#7cf7ff', appearance: { color: '#8cf9ff', metalness: 0.75, roughness: 0.12, emissive: '#ff5ce1', emissiveIntensity: 0.8, opacity: 0.85, glow: 0.8 } },
  { id: 'glass', name: 'Crystal Glass', group: 'Special', swatch: '#bfefff', appearance: { color: '#bfefff', metalness: 0.1, roughness: 0.05, emissive: '#0e3340', emissiveIntensity: 0.2, opacity: 0.42, glow: 0.3 } },
  { id: 'plastic', name: 'Gloss Plastic', group: 'Basic', swatch: '#ff4f9a', appearance: { color: '#ff4f9a', metalness: 0.15, roughness: 0.3, emissive: '#3a0018', emissiveIntensity: 0.15 } },
  { id: 'stone', name: 'Raw Stone', group: 'Organic', swatch: '#8f8c87', appearance: { color: '#8f8c87', metalness: 0.05, roughness: 0.92, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'liquid', name: 'Liquid Metal', group: 'Metal', swatch: '#c7d9e8', appearance: { color: '#c7d9e8', metalness: 1, roughness: 0.06, emissive: '#08141c', emissiveIntensity: 0.2, glow: 0.3 } },
  { id: 'fire', name: 'Ember Fire', group: 'Light', swatch: '#ff6a00', appearance: { color: '#1b0704', metalness: 0.6, roughness: 0.3, emissive: '#ff6a00', emissiveIntensity: 2.2, glow: 1.4 } },
  { id: 'wireframe', name: 'Wireframe', group: 'Special', swatch: '#22d3ee', appearance: { color: '#22d3ee', metalness: 0.3, roughness: 0.4, emissive: '#22d3ee', emissiveIntensity: 0.7, glow: 0.4 }, wireframe: true },
];

export const SHAPES = [
  { kind: 'cube', label: 'Cube' },
  { kind: 'sphere', label: 'Sphere' },
  { kind: 'cylinder', label: 'Cylinder' },
  { kind: 'cone', label: 'Cone' },
  { kind: 'torus', label: 'Torus' },
  { kind: 'torusKnot', label: 'Torus Knot' },
  { kind: 'plane', label: 'Plane' },
  { kind: 'ring', label: 'Ring' },
  { kind: 'capsule', label: 'Capsule' },
  { kind: 'tetra', label: 'Tetra' },
  { kind: 'octa', label: 'Octahedron' },
  { kind: 'icosa', label: 'Icosahedron' },
  { kind: 'speaker', label: 'Speaker' },
];

export const PARTICLE_PRESETS = [
  { id: 'sparks', label: 'Sparks', color: '#f5a524', color2: '#ffdd88', blend: 'additive', gravity: 0.15 },
  { id: 'fire', label: 'Fire', color: '#ff5a1a', color2: '#ffc24a', blend: 'additive', gravity: -0.18 },
  { id: 'smoke', label: 'Smoke', color: '#38464f', color2: '#10171b', blend: 'normal', gravity: -0.02, count: 300, size: 0.3, speed: 0.3, lifetime: 5.5, opacity: 0.4 },
  { id: 'dust', label: 'Dust', color: '#f3d9b1', color2: '#9fb3c8', blend: 'additive', gravity: -0.01, count: 600, size: 0.022, speed: 0.18, lifetime: 6, opacity: 0.5 },
  { id: 'snow', label: 'Snow', color: '#eaf7ff', color2: '#bfe6ff', blend: 'normal', gravity: 0.04, count: 900, size: 0.028, speed: 0.15, lifetime: 8 },
  { id: 'rain', label: 'Rain', color: '#9fc9e6', color2: '#5aa9ff', blend: 'additive', gravity: 1.8, count: 1200, size: 0.02, speed: 1.4, lifetime: 2 },
  { id: 'stars', label: 'Stars', color: '#ffffff', color2: '#9cecff', blend: 'additive', gravity: 0, count: 700, size: 0.02, speed: 0.04, lifetime: 10, opacity: 0.8 },
  { id: 'confetti', label: 'Confetti', color: '#ff5ce1', color2: '#22d3ee', blend: 'normal', gravity: 0.35, count: 1200, size: 0.06, speed: 2, lifetime: 4 },
  { id: 'energy', label: 'Energy', color: '#22d3ee', color2: '#ff5ce1', blend: 'additive', gravity: -0.05, count: 500, size: 0.032, speed: 0.6, lifetime: 3.2 },
  { id: 'explosion', label: 'Explosion', color: '#ff8a3d', color2: '#ffe6b0', blend: 'additive', gravity: 0.3, count: 1600, size: 0.045, speed: 2.8, lifetime: 1.8 },
  { id: 'floating', label: 'Floating Motes', color: '#9cecff', color2: '#f5a524', blend: 'additive', gravity: 0, count: 400, size: 0.025, speed: 0.12, lifetime: 9 },
];

export const EFFECTS = [
  { id: 'bloom', label: 'Bloom / Glow', field: 'bloom', defaultValue: { strength: 0.8, radius: 0.6, threshold: 0.6 } },
  { id: 'chromatic', label: 'Chromatic Aberration', field: 'chromatic', defaultValue: { amount: 0.0015 } },
  { id: 'vignette', label: 'Vignette', field: 'vignette', defaultValue: { amount: 0.55 } },
  { id: 'grain', label: 'Film Grain', field: 'grain', defaultValue: { amount: 0.05 } },
  { id: 'grade', label: 'Color Grade', field: 'grade', defaultValue: { contrast: 1.08, saturation: 1.05, temperature: 0.05 } },
  { id: 'distortion', label: 'Lens Distortion', field: 'distortion', defaultValue: { amount: 0.2 } },
  { id: 'dof', label: 'Depth of Field', field: 'dof', defaultValue: { blur: 0.012 } },
  { id: 'motionBlur', label: 'Motion Blur', field: 'motionBlur', defaultValue: { amount: 0.5 } },
  { id: 'lensFlare', label: 'Lens Flare', field: 'lensFlare', defaultValue: { intensity: 0.7, color: '#f5a524', position: [0.3, 0.2] } },
];

export const GRADIENT_PRESETS = [
  { id: 'graphite', label: 'Graphite Studio', color: '#05070b', color2: '#0c1a22' },
  { id: 'noir', label: 'Noir', color: '#050506', color2: '#151519' },
  { id: 'ocean', label: 'Deep Ocean', color: '#02070c', color2: '#083242' },
  { id: 'amber', label: 'Amber Room', color: '#080502', color2: '#2a1807' },
  { id: 'violet', label: 'Violet Haze', color: '#0a0410', color2: '#24103a' },
  { id: 'crimson', label: 'Crimson', color: '#0a0303', color2: '#2c0808' },
  { id: 'emerald', label: 'Emerald', color: '#020806', color2: '#06291f' },
  { id: 'paper', label: 'Paper White', color: '#f2f4f6', color2: '#cdd5dc' },
];

export const BACKGROUND_IMAGES = [
  { id: 'grid', label: 'Cyber Grid', src: '/media/grid-bg.svg' },
  { id: 'city', label: 'Night City', src: '/media/city-bg.svg' },
  { id: 'floral', label: 'Floral Bloom', src: '/media/floral-bg.svg' },
  { id: 'metal', label: 'Brushed Metal', src: '/media/brushed-metal.svg' },
];

export const BUILTIN_MEDIA = [
  { id: 'logo', name: 'RTBRT Logo', src: '/media/rtbrt-logo.svg', type: 'image' },
  { id: 'floral', name: 'Floral Backdrop', src: '/media/floral-bg.svg', type: 'image' },
  { id: 'grid', name: 'Cyber Grid', src: '/media/grid-bg.svg', type: 'image' },
  { id: 'city', name: 'Night City', src: '/media/city-bg.svg', type: 'image' },
  { id: 'metal', name: 'Brushed Metal Map', src: '/media/brushed-metal.svg', type: 'image' },
];

export const BUILTIN_AUDIO = [
  { id: 'pulse', name: 'Pulse Demo (120 BPM)', src: '/audio/pulse-demo.wav', duration: 10 },
  { id: 'ambient', name: 'Ambient Pad', src: '/audio/ambient-demo.wav', duration: 10 },
];

export const BUILTIN_SFX = [
  { id: 'whoosh', name: 'Whoosh', src: '/audio/sfx/whoosh.wav', duration: 1.1 },
  { id: 'impact', name: 'Impact Hit', src: '/audio/sfx/impact.wav', duration: 0.9 },
  { id: 'riser', name: 'Tension Riser', src: '/audio/sfx/riser.wav', duration: 2.4 },
  { id: 'click', name: 'UI Click', src: '/audio/sfx/click.wav', duration: 0.25 },
  { id: 'chime', name: 'Bright Chime', src: '/audio/sfx/chime.wav', duration: 1.6 },
  { id: 'sweep', name: 'Frequency Sweep', src: '/audio/sfx/sweep.wav', duration: 1.2 },
];

export const TEMPLATES = [
  { id: 'demo-bass-pulse', name: 'Bassline Speaker Pulse', category: 'Music Visualizers', kind: 'demo', thumb: '/thumbs/bass-pulse.svg' },
  { id: 'sample-camera-flyby', name: 'Cinematic Camera Fly-By', category: '3D Typography', kind: 'sample', thumb: '/thumbs/camera-flyby.svg' },
  { id: 'demo-gold-dj', name: 'Gold Standard DJ Intro', category: 'DJ Intros', kind: 'demo', thumb: '/thumbs/gold-dj.svg' },
  { id: 'preset-neon-lower-third', name: 'Neon Lower Third', category: 'Lower Thirds', kind: 'preset', thumb: '/thumbs/neon-lower-third.svg' },
  { id: 'sample-wedding', name: 'Eternal Bloom Wedding', category: 'Wedding Titles', kind: 'sample', thumb: '/thumbs/wedding.svg' },
  { id: 'demo-birthday', name: 'Neon Birthday Bash', category: 'Birthday Greetings', kind: 'demo', thumb: '/thumbs/birthday.svg' },
  { id: 'sample-corporate', name: 'Corporate Momentum', category: 'Corporate Intros', kind: 'sample', thumb: '/thumbs/corporate.svg' },
  { id: 'demo-gaming', name: 'Ascend Esports Opener', category: 'Gaming Intros', kind: 'demo', thumb: '/thumbs/gaming.svg' },
  { id: 'demo-logo-reveal', name: 'RTBRT Logo Reveal', category: 'Logo Reveals', kind: 'demo', thumb: '/thumbs/logo-reveal.svg' },
  { id: 'demo-visualizer', name: 'Spectrum Visualizer', category: 'Music Visualizers', kind: 'demo', thumb: '/thumbs/visualizer.svg' },
  { id: 'sample-youtube', name: 'Subscribe Sting', category: 'YouTube Intros', kind: 'sample', thumb: '/thumbs/youtube-intro.svg' },
  { id: 'preset-chrome', name: 'Chrome Reflection Title', category: 'Presets', kind: 'preset', thumb: '/thumbs/chrome-title.svg' },
  { id: 'preset-hologram', name: 'Hologram Title Preset', category: 'Presets', kind: 'preset', thumb: '/thumbs/hologram-title.svg' },
  { id: 'sample-particle-storm', name: 'Particle Storm', category: 'VFX Samples', kind: 'sample', thumb: '/thumbs/particle-storm.svg' },
  { id: 'sample-product-promo', name: 'Nova One Product Promo', category: 'Promotional Videos', kind: 'sample', thumb: '/thumbs/product-promo.svg' },
];

export const ASSET_TABS = [
  { id: 'templates', label: 'Templates' },
  { id: 'text', label: 'Text' },
  { id: 'shapes', label: 'Shapes' },
  { id: 'objects', label: '3D Objects' },
  { id: 'images', label: 'Images' },
  { id: 'videos', label: 'Videos' },
  { id: 'audio', label: 'Audio' },
  { id: 'backgrounds', label: 'Backgrounds' },
  { id: 'materials', label: 'Materials' },
  { id: 'effects', label: 'Effects' },
  { id: 'particles', label: 'Particles' },
  { id: 'presets', label: 'Presets' },
];

export const TRACK_GROUPS = [
  {
    id: 'transform', label: 'Transform', paths: [
      ['transform.position.x', 'Position X'], ['transform.position.y', 'Position Y'], ['transform.position.z', 'Position Z'],
      ['transform.rotation.x', 'Rotation X'], ['transform.rotation.y', 'Rotation Y'], ['transform.rotation.z', 'Rotation Z'],
      ['transform.scale.x', 'Scale X'], ['transform.scale.y', 'Scale Y'], ['transform.scale.z', 'Scale Z'],
    ],
  },
  {
    id: 'appearance', label: 'Appearance', paths: [
      ['appearance.opacity', 'Opacity'], ['appearance.glow', 'Glow'], ['appearance.emissiveIntensity', 'Emission'],
      ['appearance.metalness', 'Metalness'], ['appearance.roughness', 'Roughness'],
    ],
  },
  {
    id: 'text', label: 'Text', paths: [
      ['text.size', 'Font Size'], ['text.extrude', 'Extrusion'], ['text.letterSpacing', 'Letter Spacing'],
      ['text.reveal', 'Reveal'], ['text.splitProgress', 'Split Progress'],
    ],
  },
  {
    id: 'effects', label: 'Object FX', paths: [
      ['particles.speed', 'Particle Speed'], ['particles.count', 'Particle Amount'], ['particles.size', 'Particle Size'],
    ],
  },
];

export const PARTICLE_TRACKS = ['particles.speed', 'particles.size', 'particles.opacity', 'particles.gravity'];
export const TEXT_TRACKS = ['text.size', 'text.extrude', 'text.letterSpacing', 'text.reveal', 'text.splitProgress'];

export const CATEGORIES = [
  'DJ Intros', 'Music Visualizers', 'Wedding Titles', 'Birthday Greetings', 'Corporate Intros', 'YouTube Intros',
  'Gaming Intros', 'Promotional Videos', 'Logo Reveals', '3D Typography', 'Lower Thirds', 'Social Media Animations',
  'VFX Samples', 'Presets', 'General',
];

function track(obj, path, keys) {
  if (!obj.tracks) obj.tracks = {};
  const existing = obj.tracks[path];
  if (!existing || existing.length < 2) obj.tracks[path] = keys;
  else obj.tracks[path] = keys;
  return obj;
}

const kf = (t, v, ease = 'easeInOut') => ({ t, v, ease });
const durOf = (project, fallback = 6) => project?.duration || fallback;

export const ANIMATION_PRESETS = [
  {
    id: 'fadeIn', label: 'Fade In', group: 'Appearance', icon: 'Sunrise',
    apply: (o, p) => track(o, 'appearance.opacity', [kf(0, 0, 'easeOut'), kf(Math.min(1.2, durOf(p) * 0.25), Number(o.appearance?.opacity ?? 1))]),
  },
  {
    id: 'fadeOut', label: 'Fade Out', group: 'Appearance', icon: 'Sunset',
    apply: (o, p) => track(o, 'appearance.opacity', [kf(0, Number(o.appearance?.opacity ?? 1)), kf(durOf(p) - 1.2, Number(o.appearance?.opacity ?? 1)), kf(durOf(p), 0, 'easeIn')]),
  },
  {
    id: 'slideIn', label: 'Slide In', group: 'Transform', icon: 'MoveRight',
    apply: (o, p) => track(o, 'transform.position.x', [kf(0, Number(o.transform?.position?.[0] || 0) - 7, 'easeOut'), kf(1.3, Number(o.transform?.position?.[0] || 0), 'easeOut')]),
  },
  {
    id: 'zoomIn', label: 'Zoom In', group: 'Transform', icon: 'ZoomIn',
    apply: (o, p) => {
      const s = Number(o.transform?.scale?.[0] || 1);
      track(o, 'transform.scale.x', [kf(0, s * 0.55, 'easeOut'), kf(1.6, s, 'easeOut')]);
      track(o, 'transform.scale.y', [kf(0, Number(o.transform?.scale?.[1] || 1) * 0.55, 'easeOut'), kf(1.6, Number(o.transform?.scale?.[1] || 1), 'easeOut')]);
      track(o, 'transform.scale.z', [kf(0, Number(o.transform?.scale?.[2] || 1) * 0.55, 'easeOut'), kf(1.6, Number(o.transform?.scale?.[2] || 1), 'easeOut')]);
    },
  },
  {
    id: 'zoomOut', label: 'Zoom Out', group: 'Transform', icon: 'ZoomOut',
    apply: (o, p) => {
      const s = Number(o.transform?.scale?.[0] || 1);
      track(o, 'transform.scale.x', [kf(0, s * 1.4, 'easeOut'), kf(1.8, s, 'easeOut')]);
      track(o, 'transform.scale.y', [kf(0, Number(o.transform?.scale?.[1] || 1) * 1.4, 'easeOut'), kf(1.8, Number(o.transform?.scale?.[1] || 1), 'easeOut')]);
    },
  },
  {
    id: 'rotate', label: 'Slow Rotate', group: 'Transform', icon: 'RotateCw',
    apply: (o, p) => track(o, 'transform.rotation.y', [kf(0, Number(o.transform?.rotation?.[1] || 0)), kf(durOf(p), Number(o.transform?.rotation?.[1] || 0) + Math.PI * 2, 'linear')]),
  },
  {
    id: 'flip', label: 'Flip In', group: 'Transform', icon: 'FlipHorizontal',
    apply: (o, p) => track(o, 'transform.rotation.y', [kf(0, -Math.PI, 'easeOut'), kf(1.6, Number(o.transform?.rotation?.[1] || 0), 'easeOut')]),
  },
  {
    id: 'bounce', label: 'Bounce In', group: 'Transform', icon: 'ArrowDownUp',
    apply: (o, p) => {
      const y = Number(o.transform?.position?.[1] || 0);
      track(o, 'transform.position.y', [kf(0, y + 4, 'easeIn'), kf(0.6, y, 'easeOut'), kf(0.9, y + 0.9, 'easeIn'), kf(1.25, y, 'easeOut'), kf(1.5, y + 0.3, 'easeIn'), kf(1.7, y, 'easeOut')]);
    },
  },
  {
    id: 'elastic', label: 'Elastic In', group: 'Transform', icon: 'Activity',
    apply: (o, p) => {
      const s = Number(o.transform?.scale?.[0] || 1);
      track(o, 'transform.scale.x', [kf(0, 0.02, 'easeOut'), kf(1, s * 1.12, 'easeOut'), kf(1.5, s * 0.96, 'easeInOut'), kf(2, s)]);
      track(o, 'transform.scale.y', [kf(0, 0.02, 'easeOut'), kf(1, Number(o.transform?.scale?.[1] || 1) * 1.12, 'easeOut'), kf(1.5, Number(o.transform?.scale?.[1] || 1) * 0.96, 'easeInOut'), kf(2, Number(o.transform?.scale?.[1] || 1))]);
    },
  },
  {
    id: 'float', label: 'Floating', group: 'Transform', icon: 'Waves',
    apply: (o, p) => {
      const y = Number(o.transform?.position?.[1] || 0);
      track(o, 'transform.position.y', [kf(0, y), kf(2, y + 0.14), kf(4, y), kf(6, y + 0.14), kf(8, y)]);
      track(o, 'transform.rotation.z', [kf(0, -1.5), kf(4, 1.5), kf(8, -1.5)]);
    },
  },
  {
    id: 'typewriter', label: 'Typewriter', group: 'Text', icon: 'Keyboard',
    apply: (o, p) => {
      o.text.splitMode = 'none';
      const length = Math.max(4, String(o.text?.content || 'TITLE').length);
      track(o, 'text.reveal', [kf(0, 0, 'linear'), kf(Math.min(durOf(p), length * 0.075), 1, 'linear')]);
    },
  },
  {
    id: 'letterByLetter', label: 'Letter by Letter', group: 'Text', icon: 'ALargeSmall',
    apply: (o, p) => {
      o.text.splitMode = 'letter';
      o.text.splitStyle = 'assemble';
      o.text.splitRadius = 1.8;
      track(o, 'text.splitProgress', [kf(0, 0, 'easeOut'), kf(Math.min(2.2, durOf(p) * 0.4), 1, 'easeOut')]);
      track(o, 'text.reveal', [kf(0, 1)]);
    },
  },
  {
    id: 'wordByWord', label: 'Word by Word', group: 'Text', icon: 'TextCursorInput',
    apply: (o, p) => {
      o.text.splitMode = 'word';
      o.text.splitStyle = 'assemble';
      o.text.splitRadius = 1.2;
      track(o, 'text.splitProgress', [kf(0, 0, 'easeOut'), kf(Math.min(2.6, durOf(p) * 0.45), 1, 'easeOut')]);
    },
  },
  {
    id: 'explode', label: 'Explode / Assemble', group: 'Text', icon: 'Sparkles',
    apply: (o, p) => {
      o.text.splitMode = 'letter';
      o.text.splitStyle = 'explode';
      o.text.splitRadius = 3.2;
      track(o, 'text.splitProgress', [kf(0, 1, 'easeInOut'), kf(1.4, 0, 'easeInOut'), kf(durOf(p) - 1, 0, 'easeInOut'), kf(durOf(p), 1, 'easeInOut')]);
    },
  },
  {
    id: 'cinematicReveal', label: 'Cinematic Reveal', group: 'Cinematic', icon: 'Clapperboard',
    apply: (o, p, store) => {
      const y = Number(o.transform?.position?.[1] || 0);
      track(o, 'appearance.opacity', [kf(0, 0, 'easeOut'), kf(1.4, Number(o.appearance?.opacity ?? 1))]);
      track(o, 'transform.position.y', [kf(0, y - 0.35, 'easeOut'), kf(2, y)]);
      track(o, 'text.letterSpacing', [kf(0, Number(o.text?.letterSpacing || 0) + 0.18, 'easeOut'), kf(2.6, Number(o.text?.letterSpacing || 0))]);
      if (store) store.applyCameraPreset('pushin', 2.4);
    },
  },
  {
    id: 'pulse', label: 'Pulse Loop', group: 'Audio', icon: 'AudioWaveform',
    apply: (o, p) => {
      const s = Number(o.transform?.scale?.[0] || 1);
      track(o, 'transform.scale.x', [kf(0, s), kf(0.5, s * 1.05), kf(1, s)]);
      track(o, 'transform.scale.y', [kf(0, Number(o.transform?.scale?.[1] || 1)), kf(0.5, Number(o.transform?.scale?.[1] || 1) * 1.05), kf(1, Number(o.transform?.scale?.[1] || 1))]);
    },
  },
];

export const CAMERA_PRESETS = [
  { id: 'orbit', label: 'Orbit', icon: 'Orbit' },
  { id: 'flyby', label: 'Fly-By', icon: 'Plane' },
  { id: 'pushin', label: 'Push In', icon: 'ArrowRight' },
  { id: 'pullout', label: 'Pull Out', icon: 'ArrowLeft' },
  { id: 'shake', label: 'Handheld Shake', icon: 'Smartphone' },
];

export function makeCameraPreset(id, camera, duration = 8) {
  const cam = clone(camera || DEFAULT_CAMERA);
  if (!cam.tracks) cam.tracks = {};
  const pos = cam.position || [0, 2.4, 9.5];
  const target = cam.target || [0, 1, 0];
  if (id === 'orbit') {
    cam.tracks['camera.position.x'] = [kf(0, -3.2), kf(duration / 2, 3.2), kf(duration, -3.2)];
    cam.tracks['camera.position.z'] = [kf(0, 8.2), kf(duration / 2, 5.2), kf(duration, 8.2)];
    cam.tracks['camera.position.y'] = [kf(0, 2.2), kf(duration / 2, 2.8), kf(duration, 2.2)];
  } else if (id === 'flyby') {
    cam.tracks['camera.position.x'] = [kf(0, -8.5), kf(duration * 0.4, 2.4), kf(duration * 0.7, 7.2), kf(duration, 1.2)];
    cam.tracks['camera.position.z'] = [kf(0, 9.5), kf(duration * 0.4, 5.2), kf(duration * 0.7, 8.4), kf(duration, 3.4)];
    cam.tracks['camera.position.y'] = [kf(0, 1.2), kf(duration * 0.4, 1.8), kf(duration * 0.7, 2.6), kf(duration, 1.5)];
  } else if (id === 'pushin') {
    cam.tracks['camera.position.z'] = [kf(0, pos[2] + 3), kf(duration, Math.max(3.2, pos[2] - 4))];
  } else if (id === 'pullout') {
    cam.tracks['camera.position.z'] = [kf(0, Math.max(3.2, pos[2] - 4)), kf(duration, pos[2] + 3)];
  } else if (id === 'shake') {
    cam.tracks['camera.position.x'] = [0, 0.4, 0.8, 1.2, 1.6, 2, 2.4, 2.8].map((t) => kf(t, (t % 0.8 === 0 ? 0.06 : -0.05), 'linear'));
    cam.audioMap = [...(cam.audioMap || []), { id: uid('am'), band: 'volume', prop: 'camera.position.y', mode: 'add', min: 0, max: 0.06, sensitivity: 1.4, smoothing: 0.25, attack: 0.01, release: 0.16, threshold: 0.12, curve: 1.2 }];
  }
  return cam;
}

export function applyMaterial(obj, material) {
  const out = clone(obj);
  const mat = MATERIALS.find((m) => m.id === material);
  if (!mat) return out;
  out.material = { ...(out.material || {}), preset: mat.id };
  out.appearance = { ...(out.appearance || {}), ...mat.appearance };
  if (mat.wireframe) out.shape = { ...(out.shape || {}), wireframe: true };
  return out;
}

export function createTextObject(kind, opts = {}) {
  const obj = createObject(kind, {
    text: { content: opts.content || 'NEW TITLE', size: kind === 'text3d' ? 0.85 : 0.4, ...(opts.text || {}) },
    appearance: opts.appearance || {},
    transform: opts.transform || {},
    name: opts.name || (kind === 'text3d' ? '3D Title' : '2D Text'),
  });
  if (opts.material) {
    const mat = MATERIALS.find((m) => m.id === opts.material);
    if (mat) {
      obj.appearance = { ...obj.appearance, ...mat.appearance };
      obj.material.preset = mat.id;
    }
  }
  return obj;
}

export function createLight(kind = 'point', opts = {}) {
  const obj = createObject('light', {
    name: opts.name || `${kind[0].toUpperCase()}${kind.slice(1)} Light`,
    light: { lightType: kind, ...(opts.light || {}) },
    transform: { position: opts.position || [3, 4, 3] },
  });
  return obj;
}

export function createParticleSystem(preset = 'sparks', btn = {}) {
  const p = PARTICLE_PRESETS.find((x) => x.id === preset) || PARTICLE_PRESETS[0];
  return createObject('particles', {
    name: `${p.label} Particles`,
    particles: {
      preset: p.id, color: p.color, color2: p.color2, blend: p.blend, gravity: p.gravity ?? 0.15,
      count: p.count || 800, size: p.size || 0.05, speed: p.speed || 1, lifetime: p.lifetime || 2.4,
      opacity: p.opacity || 0.85, ...(btn.particles || {}),
    },
    transform: { position: btn.position || [0, 1.5, 0] },
  });
}

export function isAnimatable(type, path) {
  if (path.startsWith('transform.') || path.startsWith('appearance.')) return true;
  if (path.startsWith('text.')) return ['text3d', 'text2d'].includes(type);
  if (path.startsWith('particles.')) return type === 'particles';
  return false;
}

export function defaultFilename(name) {
  return String(name || 'vidnimator-project').replace(/[^\w\-]+/g, '-').replace(/-+/g, '-').toLowerCase();
}
