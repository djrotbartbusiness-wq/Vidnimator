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

const AXIS_INDEX = { x: 0, y: 1, z: 2, w: 3 };

export const getPath = (obj, path) => {
  if (!obj || !path) return undefined;
  let cur = obj;
  for (const key of String(path).split('.')) {
    if (cur == null) return undefined;
    // Vec3 fields are stored as arrays ([x, y, z]) but addressed as .x/.y/.z
    cur = Array.isArray(cur) && key in AXIS_INDEX ? cur[AXIS_INDEX[key]] : cur[key];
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
  const last = keys[keys.length - 1];
  if (Array.isArray(cur) && last in AXIS_INDEX) cur[AXIS_INDEX[last]] = value;
  else cur[last] = value;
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
  bloom: { enabled: true, strength: 0.18, radius: 0.45, threshold: 0.85 },
  chromatic: { enabled: false, amount: 0.0015 },
  vignette: { enabled: true, amount: 0.45 },
  grain: { enabled: false, amount: 0.03 },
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
    cameras: {},
    cameraSwitches: [],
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
      glowMode: 'all', glowDir: [0, 1, 0.4], glowSharp: 2.5,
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
    physics: {
      enabled: false, gravity: 4.5, wind: [0, 0, 0], velocity: [0, 0, 0],
      bounce: 0.55, floorY: 0, damping: 0.08, spin: [0, 0, 0],
    },
    fx: {
      tail: {
        enabled: false, type: 'fairy', length: 1.2, count: 90, size: 0.06,
        spread: 0.12, color: '#f5c95c', color2: '#22d3ee', opacity: 0.9,
      },
      glare: {
        enabled: false, intensity: 0.35, size: 2.4, color: '#ffffff', offset: [0, 0],
      },
      shake: {
        enabled: false, intensity: 0.12, frequency: 9, rotation: 2.5, decay: 0,
      },
    },
    meta: {},
  };
}

export const DEFAULT_PHYSICS = {
  gravity: 4.5, wind: [0, 0, 0], velocity: [0, 0, 0], bounce: 0.55, floorY: 0, damping: 0.08, spin: [0, 0, 0],
};
export const DEFAULT_GLARE = { intensity: 0.35, size: 2.4, color: '#ffffff', offset: [0, 0] };
export const DEFAULT_SHAKE = { intensity: 0.12, frequency: 9, rotation: 2.5, decay: 0 };
export const DEFAULT_TAIL = {
  type: 'fairy', length: 1.2, count: 90, size: 0.06, spread: 0.12, color: '#f5c95c', color2: '#22d3ee', opacity: 0.9,
};
export const TAIL_PRESETS = [
  { id: 'fairy', label: 'Fairy Trail', color: '#f5c95c', color2: '#22d3ee', size: 0.045, length: 1.4 },
  { id: 'magic', label: 'Magic Swirl', color: '#c084fc', color2: '#22d3ee', size: 0.055, length: 1.6 },
  { id: 'smoke', label: 'Smoke Trail', color: '#8fa3b3', color2: '#3d4a55', size: 0.16, length: 2.2 },
  { id: 'asteroid', label: 'Asteroid Trail', color: '#ffb347', color2: '#8f8c87', size: 0.07, length: 1.5 },
];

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
  { id: 'segoe-script-bold', label: 'Segoe Script Bold (Cursive)', url: '/fonts/segoe-script-bold.json' },
  { id: 'freestyle-script', label: 'Freestyle Script (Brush)', url: '/fonts/freestyle-script.json' },
  { id: 'impact', label: 'Impact', url: '/fonts/impact.json' },
  { id: 'stencil', label: 'Stencil', url: '/fonts/stencil.json' },
  { id: 'arial-black', label: 'Arial Black', url: '/fonts/arial-black.json' },
  { id: 'gabriola', label: 'Gabriola', url: '/fonts/gabriola.json' },
  { id: 'courier-bold', label: 'Courier Bold', url: '/fonts/courier-bold.json' },
  { id: 'segoe-print-bold', label: 'Segoe Print Bold', url: '/fonts/segoe-print-bold.json' },
  { id: 'franklin-gothic', label: 'Franklin Gothic', url: '/fonts/franklin-gothic.json' },
  { id: 'orbitron', label: 'Orbitron (Techno)', url: '/fonts/orbitron.json' },
  { id: 'audiowide', label: 'Audiowide', url: '/fonts/audiowide.json' },
  { id: 'michroma', label: 'Michroma', url: '/fonts/michroma.json' },
  { id: 'syncopate', label: 'Syncopate', url: '/fonts/syncopate.json' },
  { id: 'wallpoet', label: 'Wallpoet', url: '/fonts/wallpoet.json' },
  { id: 'black-ops-one', label: 'Black Ops One (Military)', url: '/fonts/black-ops-one.json' },
  { id: 'russo-one', label: 'Russo One', url: '/fonts/russo-one.json' },
  { id: 'saira-stencil-one', label: 'Saira Stencil One', url: '/fonts/saira-stencil-one.json' },
  { id: 'faster-one', label: 'Faster One (Racing)', url: '/fonts/faster-one.json' },
  { id: 'electrolize', label: 'Electrolize', url: '/fonts/electrolize.json' },
  { id: 'aldrich', label: 'Aldrich', url: '/fonts/aldrich.json' },
  { id: 'share-tech-mono', label: 'Share Tech Mono', url: '/fonts/share-tech-mono.json' },
  { id: 'vt323', label: 'VT323 (Terminal)', url: '/fonts/vt323.json' },
  { id: 'press-start-2p', label: 'Press Start 2P (Pixel)', url: '/fonts/press-start-2p.json' },
  { id: 'bungee', label: 'Bungee', url: '/fonts/bungee.json' },
  { id: 'luckiest-guy', label: 'Luckiest Guy', url: '/fonts/luckiest-guy.json' },
  { id: 'archivo-black', label: 'Archivo Black', url: '/fonts/archivo-black.json' },
  { id: 'zen-dots', label: 'Zen Dots', url: '/fonts/zen-dots.json' },
  { id: 'monofett', label: 'Monofett', url: '/fonts/monofett.json' },
  { id: 'codystar', label: 'Codystar', url: '/fonts/codystar.json' },
];

export const FONT_OPTIONS_2D = ['Bahnschrift', 'Segoe UI', 'Georgia', 'Times New Roman', 'Arial', 'Impact', 'Courier New', 'Verdana', 'Trebuchet MS', 'Consolas', 'Arial Black', 'Franklin Gothic Medium', 'Stencil', 'Gabriola', 'Segoe Print', 'Segoe Script', 'Freestyle Script', 'Brush Script MT', 'Orbitron', 'Audiowide', 'Michroma', 'Syncopate', 'Wallpoet', 'Black Ops One', 'Russo One', 'Saira Stencil One', 'Faster One', 'Electrolize', 'Aldrich', 'Share Tech Mono', 'VT323', 'Press Start 2P', 'Bungee', 'Luckiest Guy', 'Archivo Black', 'Zen Dots', 'Monofett', 'Codystar'];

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
  // Image-texture materials (procedural textures in /media/tex). Work on
  // 3D text and shapes; applyTexture maps them over the surface UVs.
  { id: 'tex-metal', name: 'Brushed Metal Texture', group: 'Texture', swatch: '#9faab4', texture: { src: '/media/tex/metal.png', repeat: [2, 2] }, appearance: { color: '#ffffff', metalness: 0.9, roughness: 0.38, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-water', name: 'Water Texture', group: 'Texture', swatch: '#2e9ec9', texture: { src: '/media/tex/water.png', repeat: [2, 2], animate: true, speed: 0.03 }, appearance: { color: '#ffffff', metalness: 0.1, roughness: 0.14, reflectivity: 1.5, emissive: '#06222e', emissiveIntensity: 0.25 } },
  { id: 'tex-rock', name: 'Rock Texture', group: 'Texture', swatch: '#8f8c87', texture: { src: '/media/tex/rock.png', repeat: [2, 2] }, appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.95, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-land', name: 'Land Texture', group: 'Texture', swatch: '#5d7a3a', texture: { src: '/media/tex/land.png', repeat: [2, 2] }, appearance: { color: '#ffffff', metalness: 0, roughness: 0.92, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-marble', name: 'Marble Texture', group: 'Texture', swatch: '#e8ecef', texture: { src: '/media/tex/marble.png', repeat: [1, 1] }, appearance: { color: '#ffffff', metalness: 0.15, roughness: 0.22, reflectivity: 1.1, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-lava', name: 'Lava Texture', group: 'Texture', swatch: '#e04a12', texture: { src: '/media/tex/lava.png', repeat: [2, 2], animate: true, speed: 0.015 }, appearance: { color: '#ffffff', metalness: 0.05, roughness: 0.55, emissive: '#ff4400', emissiveIntensity: 0.55, glow: 0.7 } },
  // Premium GLSL shader materials (injected into MeshStandardMaterial).
  { id: 'iridescent', name: 'Iridescent Prism', group: 'Shader', swatch: '#7cf7ff', shader: 'iridescent', appearance: { color: '#bfefff', metalness: 0.65, roughness: 0.12, reflectivity: 1.4, emissive: '#0a2432', emissiveIntensity: 0.35, glow: 0.4 } },
  { id: 'lava-shader', name: 'Molten Shader', group: 'Shader', swatch: '#ff5a1a', shader: 'lava', texture: { src: '/media/tex/lava.png', repeat: [2, 2], animate: true, speed: 0.02 }, appearance: { color: '#ffffff', metalness: 0.1, roughness: 0.45, emissive: '#ff4400', emissiveIntensity: 0.7, glow: 0.8 } },
  { id: 'plasma', name: 'Energy Plasma', group: 'Shader', swatch: '#c084fc', shader: 'plasma', appearance: { color: '#1b0530', metalness: 0.4, roughness: 0.3, emissive: '#7c3aed', emissiveIntensity: 0.9, glow: 1.1 } },
  { id: 'tex-carbon', name: 'Carbon Fiber Texture', group: 'Texture', swatch: '#23272d', texture: { src: '/media/tex/carbon.png', repeat: [3, 2] }, appearance: { color: '#ffffff', metalness: 0.45, roughness: 0.38, reflectivity: 0.9, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-concrete', name: 'Concrete Texture', group: 'Texture', swatch: '#8a8d90', texture: { src: '/media/tex/concrete.jpg', repeat: [2, 2], normalMap: '/media/tex/concrete-n.png', roughnessMap: '/media/tex/concrete-r.png' }, appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.94, reflectivity: 0.25, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-earth', name: 'Earth / Soil Texture', group: 'Texture', swatch: '#6e4b2e', texture: { src: '/media/tex/earth.jpg', repeat: [3, 3], normalMap: '/media/tex/earth-n.png', roughnessMap: '/media/tex/earth-r.png' }, appearance: { color: '#ffffff', metalness: 0, roughness: 0.96, reflectivity: 0.18, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-rust', name: 'Rusted Metal Texture', group: 'Texture', swatch: '#7a4a26', texture: { src: '/media/tex/rust.jpg', repeat: [2, 2], normalMap: '/media/tex/rust-n.png', roughnessMap: '/media/tex/rust-r.png' }, appearance: { color: '#ffffff', metalness: 0.55, roughness: 0.62, reflectivity: 0.7, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-diamondplate', name: 'Diamond Plate Texture', group: 'Texture', swatch: '#5a626b', texture: { src: '/media/tex/diamond-plate.jpg', repeat: [3, 3], normalMap: '/media/tex/diamond-plate-n.png', roughnessMap: '/media/tex/diamond-plate-r.png' }, appearance: { color: '#ffffff', metalness: 0.9, roughness: 0.42, reflectivity: 1.2, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-wood', name: 'Wood Planks Texture', group: 'Texture', swatch: '#7a5230', texture: { src: '/media/tex/wood.jpg', repeat: [2, 2], normalMap: '/media/tex/wood-n.png', roughnessMap: '/media/tex/wood-r.png' }, appearance: { color: '#ffffff', metalness: 0, roughness: 0.72, reflectivity: 0.5, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-brick', name: 'Brick Wall Texture', group: 'Texture', swatch: '#8a4a38', texture: { src: '/media/tex/brick.jpg', repeat: [2, 2], normalMap: '/media/tex/brick-n.png', roughnessMap: '/media/tex/brick-r.png' }, appearance: { color: '#ffffff', metalness: 0.02, roughness: 0.9, reflectivity: 0.25, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-sand', name: 'Sand Texture', group: 'Texture', swatch: '#c8a06a', texture: { src: '/media/tex/sand.jpg', repeat: [3, 3], normalMap: '/media/tex/sand-n.png', roughnessMap: '/media/tex/sand-r.png' }, appearance: { color: '#ffffff', metalness: 0, roughness: 0.98, reflectivity: 0.12, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'tex-galvanized', name: 'Galvanized Metal Texture', group: 'Texture', swatch: '#a8b2ba', texture: { src: '/media/tex/galvanized.jpg', repeat: [2, 2], normalMap: '/media/tex/galvanized-n.png', roughnessMap: '/media/tex/galvanized-r.png' }, appearance: { color: '#ffffff', metalness: 0.85, roughness: 0.45, reflectivity: 1.1, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'brushed-shader', name: 'Brushed Metal Shader', group: 'Shader', swatch: '#aeb9c4', shader: 'brushed', appearance: { color: '#aeb9c4', metalness: 0.95, roughness: 0.34, reflectivity: 1.25, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'carbon-shader', name: 'Carbon Weave Shader', group: 'Shader', swatch: '#23272d', shader: 'carbon', appearance: { color: '#2b3038', metalness: 0.5, roughness: 0.42, reflectivity: 0.9, emissive: '#000000', emissiveIntensity: 0 } },
  { id: 'cinematic-chrome', name: 'Cinematic Chrome', group: 'Shader', swatch: '#d9e4ee', shader: 'cinematic', appearance: { color: '#d9e4ee', metalness: 1, roughness: 0.16, reflectivity: 1.5, emissive: '#0a1218', emissiveIntensity: 0.3, glow: 0.2 } },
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
  { kind: 'star', label: 'Star' },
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
  { id: 'bloom', label: 'Bloom / Glow', field: 'bloom', defaultValue: { strength: 0.3, radius: 0.45, threshold: 0.85 } },
  { id: 'chromatic', label: 'Chromatic Aberration', field: 'chromatic', defaultValue: { amount: 0.0015 } },
  { id: 'vignette', label: 'Vignette', field: 'vignette', defaultValue: { amount: 0.55 } },
  { id: 'grain', label: 'Film Grain', field: 'grain', defaultValue: { amount: 0.03 } },
  { id: 'grade', label: 'Color Grade', field: 'grade', defaultValue: { contrast: 1.08, saturation: 1.05, temperature: 0.05 } },
  { id: 'distortion', label: 'Lens Distortion', field: 'distortion', defaultValue: { amount: 0.2 } },
  { id: 'dof', label: 'Depth of Field', field: 'dof', defaultValue: { blur: 0.012 } },
  { id: 'motionBlur', label: 'Motion Blur', field: 'motionBlur', defaultValue: { amount: 0.5 } },
  { id: 'lensFlare', label: 'Lens Flare', field: 'lensFlare', defaultValue: { intensity: 0.7, color: '#f5a524', position: [0.3, 0.2] } },
  { id: 'scanlines', label: 'Scanlines', field: 'scanlines', defaultValue: { amount: 0.35 } },
  { id: 'glitch', label: 'Glitch', field: 'glitch', defaultValue: { amount: 0.5 } },
  { id: 'pixelate', label: 'Pixelate', field: 'pixelate', defaultValue: { amount: 0.5 } },
  { id: 'kaleidoscope', label: 'Kaleidoscope', field: 'kaleidoscope', defaultValue: { segments: 6 } },
  { id: 'neon', label: 'Neon Pop', field: 'neon', defaultValue: { amount: 0.6 } },
  { id: 'thermal', label: 'Thermal Vision', field: 'thermal', defaultValue: { amount: 0.8 } },
];

const fxPatch = (patch) => {
  const out = {};
  for (const f of Object.values(DEFAULT_EFFECTS)) out[f] = { enabled: false };
  for (const [field, values] of Object.entries(patch)) out[field] = { enabled: true, ...values };
  return out;
};

// One-click premium filter looks for the FX tab. Each preset patches the
// whole effects rack (disabled fields reset to their defaults).
export const FILTER_PRESETS = [
  { id: 'clean', label: 'Clean', patch: {} },
  { id: 'cinematic', label: 'Cinematic', patch: { grade: { contrast: 1.12, saturation: 0.92, temperature: -0.08 }, vignette: { amount: 0.65 }, grain: { amount: 0.045 }, bloom: { strength: 0.45, radius: 0.55, threshold: 0.75 } } },
  { id: 'vhs', label: 'VHS Tape', patch: { scanlines: { amount: 0.55 }, glitch: { amount: 0.35 }, chromatic: { amount: 0.004 }, grain: { amount: 0.09 }, grade: { contrast: 1.02, saturation: 1.12, temperature: 0.06 }, vignette: { amount: 0.5 } } },
  { id: 'cyber-neon', label: 'Cyber Neon', patch: { neon: { amount: 0.85 }, chromatic: { amount: 0.0025 }, bloom: { strength: 0.9, radius: 0.7, threshold: 0.55 }, grade: { contrast: 1.15, saturation: 1.3, temperature: -0.05 } } },
  { id: 'glitchcore', label: 'Glitchcore', patch: { glitch: { amount: 0.9 }, chromatic: { amount: 0.006 }, pixelate: { amount: 0.3 }, scanlines: { amount: 0.3 } } },
  { id: 'pixel-rush', label: 'Pixel Rush', patch: { pixelate: { amount: 0.75 }, neon: { amount: 0.35 } } },
  { id: 'kaleido-dream', label: 'Kaleido Dream', patch: { kaleidoscope: { segments: 8 }, bloom: { strength: 0.7, radius: 0.65, threshold: 0.6 }, grade: { saturation: 1.2, contrast: 1.05, temperature: 0 } } },
  { id: 'thermal-lab', label: 'Thermal Lab', patch: { thermal: { amount: 1 }, scanlines: { amount: 0.25 }, vignette: { amount: 0.4 } } },
  { id: 'noir-film', label: 'Noir Film', patch: { grade: { contrast: 1.22, saturation: 0.12, temperature: -0.12 }, grain: { amount: 0.08 }, vignette: { amount: 0.75 } } },
  { id: 'sunset-dream', label: 'Sunset Dream', patch: { grade: { contrast: 1.05, saturation: 1.15, temperature: 0.35 }, lensFlare: { intensity: 0.8, color: '#ff8c42', position: [0.5, 0.72] }, bloom: { strength: 0.65, radius: 0.7, threshold: 0.65 }, vignette: { amount: 0.35 } } },
  { id: 'action-speed', label: 'Action Speed', patch: { motionBlur: { amount: 0.6 }, chromatic: { amount: 0.002 }, grade: { contrast: 1.12, saturation: 1.08, temperature: 0 }, vignette: { amount: 0.5 } } },
];
export function filterPresetPatch(id) {
  const preset = FILTER_PRESETS.find((p) => p.id === id);
  return preset ? fxPatch(preset.patch) : null;
}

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
  { id: 'tex-water', name: 'Water Texture', src: '/media/tex/water.png', type: 'image' },
  { id: 'tex-land', name: 'Land Texture', src: '/media/tex/land.png', type: 'image' },
  { id: 'tex-rock', name: 'Rock Texture', src: '/media/tex/rock.png', type: 'image' },
  { id: 'tex-marble', name: 'Marble Texture', src: '/media/tex/marble.png', type: 'image' },
  { id: 'tex-lava', name: 'Lava Texture', src: '/media/tex/lava.png', type: 'image' },
  { id: 'tex-metal', name: 'Metal Texture', src: '/media/tex/metal.png', type: 'image' },
];

export const BUILTIN_AUDIO = [
  { id: 'vidnimator-sample', name: 'Vidnimator Audio Sample', src: '/audio/vidnimator-audio-sample.mp3', duration: 16.03 },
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
  { id: 'demo-bass-pulse', name: 'Bassline Speaker Pulse', category: 'Music Visualizers', kind: 'demo', thumb: '/thumbs/demo-bass-pulse.jpg' },
  { id: 'sample-camera-flyby', name: 'Cinematic Camera Fly-By', category: '3D Typography', kind: 'sample', thumb: '/thumbs/sample-camera-flyby.jpg' },
  { id: 'demo-gold-dj', name: 'Gold Standard DJ Intro', category: 'DJ Intros', kind: 'demo', thumb: '/thumbs/demo-gold-dj.jpg' },
  { id: 'preset-neon-lower-third', name: 'Neon Lower Third', category: 'Lower Thirds', kind: 'preset', thumb: '/thumbs/preset-neon-lower-third.jpg' },
  { id: 'sample-wedding', name: 'Eternal Bloom Wedding', category: 'Wedding Titles', kind: 'sample', thumb: '/thumbs/sample-wedding.jpg' },
  { id: 'demo-birthday', name: 'Neon Birthday Bash', category: 'Birthday Greetings', kind: 'demo', thumb: '/thumbs/demo-birthday.jpg' },
  { id: 'sample-corporate', name: 'Corporate Momentum', category: 'Corporate Intros', kind: 'sample', thumb: '/thumbs/sample-corporate.jpg' },
  { id: 'demo-gaming', name: 'Ascend Esports Opener', category: 'Gaming Intros', kind: 'demo', thumb: '/thumbs/demo-gaming.jpg' },
  { id: 'demo-logo-reveal', name: 'RTBRT Logo Reveal', category: 'Logo Reveals', kind: 'demo', thumb: '/thumbs/demo-logo-reveal.jpg' },
  { id: 'demo-visualizer', name: 'Spectrum Visualizer', category: 'Music Visualizers', kind: 'demo', thumb: '/thumbs/demo-visualizer.jpg' },
  { id: 'sample-youtube', name: 'Subscribe Sting', category: 'YouTube Intros', kind: 'sample', thumb: '/thumbs/sample-youtube.jpg' },
  { id: 'preset-chrome', name: 'Chrome Reflection Title', category: 'Presets', kind: 'preset', thumb: '/thumbs/preset-chrome.jpg' },
  { id: 'preset-hologram', name: 'Hologram Title Preset', category: 'Presets', kind: 'preset', thumb: '/thumbs/preset-hologram.jpg' },
  { id: 'sample-particle-storm', name: 'Particle Storm', category: 'VFX Samples', kind: 'sample', thumb: '/thumbs/sample-particle-storm.jpg' },
  { id: 'sample-product-promo', name: 'Nova One Product Promo', category: 'Promotional Videos', kind: 'sample', thumb: '/thumbs/sample-product-promo.jpg' },
  { id: 'demo-meteor-title', name: 'Meteor Title Chase', category: '3D Typography', kind: 'demo', thumb: '/thumbs/demo-meteor-title.jpg' },
  { id: 'sample-ocean-title', name: 'Ocean Wave Title', category: 'Water & Nature', kind: 'sample', thumb: '/thumbs/sample-ocean-title.jpg' },
  { id: 'sample-volcano-intro', name: 'Volcano Eruption Intro', category: 'VFX Samples', kind: 'sample', thumb: '/thumbs/sample-volcano-intro.jpg' },
  { id: 'preset-fairy-maker', name: 'Fairy Dust Tail Maker', category: 'Presets', kind: 'preset', thumb: '/thumbs/preset-fairy-maker.jpg' },
  { id: 'preset-smoke-signal', name: 'Smoke Signal Title', category: 'Presets', kind: 'preset', thumb: '/thumbs/preset-smoke-signal.jpg' },
  { id: 'demo-gravity-play', name: 'Gravity Playground', category: 'VFX Samples', kind: 'demo', thumb: '/thumbs/demo-gravity-play.jpg' },
  { id: 'demo-aurora-title', name: 'Aurora Borealis Title', category: '3D Typography', kind: 'demo', thumb: '/thumbs/demo-aurora-title.jpg' },
  { id: 'sample-chrome-city', name: 'Chrome City Flythrough', category: '3D Typography', kind: 'sample', thumb: '/thumbs/sample-chrome-city.jpg' },
  { id: 'preset-neon-vortex', name: 'Neon Vortex Loop', category: 'Presets', kind: 'preset', thumb: '/thumbs/preset-neon-vortex.jpg' },
  { id: 'sample-story-intro', name: 'Vertical Story Intro', category: 'Social & Vertical', kind: 'sample', thumb: '/thumbs/sample-story-intro.jpg' },
  { id: 'sample-tiktok-loop', name: 'TikTok Loop Title', category: 'Social & Vertical', kind: 'sample', thumb: '/thumbs/sample-tiktok-loop.jpg' },
  { id: 'action-rogue-protocol', name: 'Rogue Protocol — Action Title', category: 'Action Trailers', kind: 'demo', thumb: '/thumbs/action-rogue-protocol.jpg' },
  { id: 'action-deadline', name: 'Deadline — Action Trailer', category: 'Action Trailers', kind: 'sample', thumb: '/thumbs/action-deadline.jpg' },
  { id: 'esports-champions-clash', name: 'Champions Clash — Esports Opener', category: 'Gaming Intros', kind: 'demo', thumb: '/thumbs/esports-champions-clash.jpg' },
  { id: 'esports-victory-royale', name: 'Victory Royale — Ranked Intro', category: 'Gaming Intros', kind: 'sample', thumb: '/thumbs/esports-victory-royale.jpg' },
  { id: 'dj-warehouse-nights', name: 'Warehouse Nights — DJ Intro', category: 'DJ Intros', kind: 'demo', thumb: '/thumbs/dj-warehouse-nights.jpg' },
  { id: 'dj-neon-frequency', name: 'Neon Frequency - DJ Title', category: 'DJ Intros', kind: 'sample', thumb: '/thumbs/dj-neon-frequency.jpg' },
  { id: 'demo-dj-emblem-3d', name: 'Metal Rig 3D Emblem - DJ', category: 'DJ Intros', kind: 'demo', thumb: '/thumbs/demo-dj-emblem-3d.jpg' },
  { id: 'demo-dj-rotbart-remix', name: 'DJ ROTBART Remix', category: 'DJ Intros', kind: 'demo', thumb: '/thumbs/demo-dj-rotbart-remix.jpg' },
];

export const ASSET_TABS = [
  { id: 'stock', label: 'Stock' },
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

// ---------------------------------------------------------------------------
// Stock elements & 2D models: ready-made, fully editable object groups.
// Builders return fresh objects (new ids) on every call.
// ---------------------------------------------------------------------------
function stockGroup(name) {
  return createObject('group', { name, transform: { position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1] } });
}
function stockShape(name, parentId, kind, transform, appearance = {}, extra = {}) {
  const obj = createObject('shape', { name, parentId, shape: { kind, ...(extra.shape || {}) }, transform, appearance, ...(extra.fx ? { fx: extra.fx } : {}) });
  return extra.material ? applyMaterial(obj, extra.material) : obj;
}
function stockText(name, parentId, content, transform, appearance = {}, text = {}) {
  const obj = createTextObject('text2d', { name, content, transform, appearance, text });
  obj.parentId = parentId;
  return obj;
}
function stockParticles(preset, parentId, position, overrides = {}) {
  const obj = createParticleSystem(preset, { position, particles: overrides });
  obj.parentId = parentId;
  return obj;
}
function stockLight(type, parentId, position, color, intensity) {
  const obj = createLight(type, { name: `${type} light`, color, intensity, position });
  obj.parentId = parentId;
  return obj;
}

export const STOCK_PRESETS = [
  {
    id: 'speakers', label: 'DJ Speakers', category: 'DJ & Party', icon: 'speaker', keywords: ['speaker', 'dj', 'subwoofer', 'sound'],
    build() {
      const g = stockGroup('DJ Speakers');
      const cab = stockShape('Speaker Cabinet', g.id, 'cube', { position: [0, 1.05, 0], scale: [1.2, 2.1, 0.9] }, { color: '#0b0f14', metalness: 0.5, roughness: 0.5 });
      const woofer = stockShape('Woofer', g.id, 'cylinder', { position: [0, 0.75, 0.48], rotation: [Math.PI / 2, 0, 0], scale: [0.62, 0.3, 0.62] }, { color: '#05080b', emissive: '#22d3ee', emissiveIntensity: 0.8, glow: 0.5 });
      const tweeter = stockShape('Tweeter', g.id, 'cylinder', { position: [0, 1.62, 0.48], rotation: [Math.PI / 2, 0, 0], scale: [0.4, 0.24, 0.4] }, { color: '#05080b', emissive: '#f5a524', emissiveIntensity: 0.8, glow: 0.5 });
      const ring = stockShape('Neon Ring', g.id, 'torus', { position: [0, 0.75, 0.55], scale: [0.72, 0.72, 0.4] }, { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.6, glow: 0.8 }, { material: 'neon' });
      return [g, cab, woofer, tweeter, ring];
    },
  },
  {
    id: 'disco-ball', label: 'Disco Ball', category: 'DJ & Party', icon: 'sparkles', keywords: ['disco', 'ball', 'mirror', 'party'],
    build() {
      const g = stockGroup('Disco Ball');
      const ball = applyMaterial(stockShape('Mirror Ball', g.id, 'sphere', { position: [0, 2.1, 0], scale: [1.35, 1.35, 1.35] }, { color: '#d9ecff', metalness: 1, roughness: 0.08, reflectivity: 1.6 }), 'chrome');
      const cap = stockShape('Ball Cap', g.id, 'cylinder', { position: [0, 3.05, 0], scale: [0.3, 0.5, 0.3] }, { color: '#9faab4', metalness: 1, roughness: 0.3 });
      const sparkles = stockParticles('sparks', g.id, [0, 2.1, 0], { count: 500, size: 0.03 });
      const light = stockLight('point', g.id, [0, 2.1, 1.4], '#cfe8ff', 70);
      ball.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 10, v: Math.PI * 2, ease: 'linear' }];
      return [g, ball, cap, sparkles, light];
    },
  },
  {
    id: 'dj-deck', label: 'DJ Deck', category: 'DJ & Party', icon: 'disc', keywords: ['dj', 'deck', 'turntable', 'mixer', 'vinyl'],
    build() {
      const g = stockGroup('DJ Deck');
      const body = stockShape('Deck Body', g.id, 'cube', { position: [0, 0.95, 0], scale: [2.7, 0.32, 1.25] }, { color: '#10161d', metalness: 0.7, roughness: 0.35 });
      const platterL = stockShape('Left Platter', g.id, 'cylinder', { position: [-0.72, 1.16, 0], scale: [0.58, 0.09, 0.58] }, { color: '#05080b', emissive: '#22d3ee', emissiveIntensity: 0.5, glow: 0.4 });
      const platterR = stockShape('Right Platter', g.id, 'cylinder', { position: [0.72, 1.16, 0], scale: [0.58, 0.09, 0.58] }, { color: '#05080b', emissive: '#ff5ce1', emissiveIntensity: 0.5, glow: 0.4 });
      const mixer = stockShape('Mixer', g.id, 'cube', { position: [0, 1.14, 0], scale: [0.42, 0.07, 0.9] }, { color: '#1c2632', metalness: 0.8, roughness: 0.3 });
      const fader = stockShape('Crossfader', g.id, 'cube', { position: [0, 1.2, 0.25], scale: [0.3, 0.05, 0.08] }, { color: '#f7c96b', emissive: '#f5a524', emissiveIntensity: 0.8, glow: 0.5 });
      platterL.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 6, v: Math.PI * 4, ease: 'linear' }];
      platterR.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 6, v: -Math.PI * 4, ease: 'linear' }];
      return [g, body, platterL, platterR, mixer, fader];
    },
  },
  {
    id: 'fire', label: 'Fire Element', category: 'Nature & FX', icon: 'flame', keywords: ['fire', 'flame', 'burn', 'inferno'],
    build() {
      const g = stockGroup('Fire Element');
      const outer = applyMaterial(stockShape('Flame Outer', g.id, 'cone', { position: [0, 1.5, 0], scale: [1, 1.8, 1] }, { color: '#ffffff', metalness: 0.05, roughness: 0.5, emissive: '#ff4400', emissiveIntensity: 0.9, glow: 0.8, shader: 'lava' }), 'lava-shader');
      const inner = stockShape('Flame Inner', g.id, 'cone', { position: [0, 1.35, 0.15], scale: [0.55, 1.15, 0.55] }, { color: '#fff3c4', emissive: '#ffc24a', emissiveIntensity: 1.6, glow: 0.9 });
      const embers = stockParticles('fire', g.id, [0, 1.2, 0], { count: 700 });
      const light = stockLight('point', g.id, [0, 1.8, 1.1], '#ff8a3d', 110);
      outer.fx.shake = { enabled: true, intensity: 0.05, frequency: 7, rotation: 1.6, decay: 0 };
      return [g, outer, inner, embers, light];
    },
  },
  {
    id: 'tree', label: 'Tree', category: 'Nature & FX', icon: 'tree', keywords: ['tree', 'nature', 'plant', 'forest'],
    build() {
      const g = stockGroup('Tree');
      const trunk = stockShape('Trunk', g.id, 'cylinder', { position: [0, 0.85, 0], scale: [0.26, 1.7, 0.26] }, { color: '#5a3d24', metalness: 0, roughness: 0.95 });
      const canopy = applyMaterial(stockShape('Canopy', g.id, 'icosa', { position: [0, 2.35, 0], scale: [1.35, 1.35, 1.35] }, { color: '#ffffff', roughness: 0.9 }), 'tex-land');
      const canopy2 = stockShape('Canopy Top', g.id, 'sphere', { position: [0.55, 2.9, 0.15], scale: [0.8, 0.8, 0.8] }, { color: '#3f7a34', roughness: 0.9 });
      const apples = [];
      [[0.7, 2.5, 0.5], [-0.6, 2.2, 0.45], [0.1, 3.1, 0.55]].forEach(([x, y, z], i) => {
        apples.push(stockShape(`Apple ${i + 1}`, g.id, 'sphere', { position: [x, y, z], scale: [0.14, 0.14, 0.14] }, { color: '#e11d48', metalness: 0.2, roughness: 0.35, emissive: '#7f1d1d', emissiveIntensity: 0.3 }));
      });
      return [g, trunk, canopy, canopy2, ...apples];
    },
  },
  {
    id: 'ball', label: 'Party Ball', category: 'DJ & Party', icon: 'ball', keywords: ['ball', 'beach', 'party ball'],
    build() {
      const g = stockGroup('Party Ball');
      const ball = stockShape('Ball', g.id, 'sphere', { position: [0, 1.25, 0], scale: [1.3, 1.3, 1.3] }, { color: '#ff4f9a', metalness: 0.15, roughness: 0.3, emissive: '#3a0018', emissiveIntensity: 0.15 }, { material: 'plastic' });
      const stripe = stockShape('Ball Stripe', g.id, 'torus', { position: [0, 1.25, 0], rotation: [Math.PI / 2.4, 0, 0.4], scale: [1.32, 1.32, 0.5] }, { color: '#ffffff', metalness: 0.1, roughness: 0.35 });
      ball.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 8, v: Math.PI * 2, ease: 'linear' }];
      return [g, ball, stripe];
    },
  },
  {
    id: 'asteroid', label: 'Asteroid', category: 'Nature & FX', icon: 'asteroid', keywords: ['asteroid', 'meteor', 'rock', 'space'],
    build() {
      const g = stockGroup('Asteroid');
      const rock = applyMaterial(stockShape('Asteroid Rock', g.id, 'icosa', { position: [0, 2.1, 0], scale: [1.15, 1.15, 1.15] }, { color: '#ffffff', roughness: 0.95 }, { fx: { tail: { enabled: true, type: 'asteroid', length: 1.5, count: 110, size: 0.07, spread: 0.1, color: '#ffb347', color2: '#8f8c87', opacity: 0.95 } } }), 'tex-rock');
      rock.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 10, v: Math.PI * 2, ease: 'linear' }];
      rock.tracks['transform.rotation.z'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 10, v: -Math.PI, ease: 'linear' }];
      const embers = stockParticles('sparks', g.id, [0, 2.1, 0], { count: 400, color: '#ffb347', color2: '#ff6a00' });
      return [g, rock, embers];
    },
  },
  {
    id: 'rocket', label: 'Rocket', category: 'Objects', icon: 'rocket', keywords: ['rocket', 'ship', 'space', 'launch'],
    build() {
      const g = stockGroup('Rocket');
      const body = stockShape('Rocket Body', g.id, 'capsule', { position: [0, 2, 0], scale: [0.85, 1.5, 0.85] }, { color: '#e8f2f8', metalness: 0.6, roughness: 0.28, reflectivity: 1.1 });
      const nose = stockShape('Rocket Nose', g.id, 'cone', { position: [0, 3.45, 0], scale: [0.85, 1.1, 0.85] }, { color: '#e11d48', metalness: 0.4, roughness: 0.4 });
      const window_ = stockShape('Rocket Window', g.id, 'sphere', { position: [0, 2.45, 0.52], scale: [0.32, 0.32, 0.2] }, { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.2, glow: 0.7 }, { material: 'neon' });
      const flame = stockShape('Rocket Flame', g.id, 'cone', { position: [0, 0.85, 0], rotation: [Math.PI, 0, 0], scale: [0.55, 1.1, 0.55] }, { color: '#1b0704', emissive: '#ff6a00', emissiveIntensity: 2, glow: 1 });
      const finL = stockShape('Fin Left', g.id, 'cube', { position: [-0.62, 1.15, 0], rotation: [0, 0, 0.5], scale: [0.14, 0.9, 0.5] }, { color: '#e11d48', metalness: 0.4, roughness: 0.45 });
      const finR = stockShape('Fin Right', g.id, 'cube', { position: [0.62, 1.15, 0], rotation: [0, 0, -0.5], scale: [0.14, 0.9, 0.5] }, { color: '#e11d48', metalness: 0.4, roughness: 0.45 });
      const smoke = stockParticles('smoke', g.id, [0, 0.6, 0], { count: 260 });
      body.fx.tail = { enabled: true, type: 'smoke', length: 1.4, count: 70, size: 0.14, spread: 0.14, color: '#cbd5e1', color2: '#475569', opacity: 0.7 };
      return [g, body, nose, window_, flame, finL, finR, smoke];
    },
  },
  {
    id: 'crown', label: 'Gold Crown', category: 'Objects', icon: 'crown', keywords: ['crown', 'king', 'queen', 'royal', 'gold'],
    build() {
      const g = stockGroup('Gold Crown');
      const band = applyMaterial(stockShape('Crown Band', g.id, 'cylinder', { position: [0, 1.7, 0], scale: [1.05, 0.45, 1.05] }, { color: '#f7c96b', metalness: 1, roughness: 0.18, glow: 0.4 }), 'gold');
      const spikes = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        spikes.push(stockShape(`Crown Spike ${i + 1}`, g.id, 'cone', { position: [Math.cos(a) * 0.85, 2.2, Math.sin(a) * 0.85], scale: [0.28, 0.7, 0.28] }, { color: '#f7c96b', metalness: 1, roughness: 0.2, glow: 0.3 }));
      }
      const jewel = stockShape('Crown Jewel', g.id, 'sphere', { position: [0, 1.7, 1.02], scale: [0.24, 0.24, 0.18] }, { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.6, glow: 0.9 }, { material: 'neon' });
      band.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 10, v: Math.PI * 2, ease: 'linear' }];
      return [g, band, ...spikes, jewel];
    },
  },
  {
    id: 'camera-prop', label: 'Film Camera', category: 'Objects', icon: 'camera', keywords: ['camera', 'film', 'video camera'],
    build() {
      const g = stockGroup('Film Camera');
      const body = stockShape('Camera Body', g.id, 'cube', { position: [0, 1.7, 0], scale: [1.5, 0.95, 0.9] }, { color: '#11161d', metalness: 0.7, roughness: 0.35 });
      const lens = stockShape('Camera Lens', g.id, 'cylinder', { position: [0, 1.7, 0.75], rotation: [Math.PI / 2, 0, 0], scale: [0.42, 0.7, 0.42] }, { color: '#d9ecff', metalness: 1, roughness: 0.08, reflectivity: 1.4 });
      const glass = stockShape('Lens Glass', g.id, 'sphere', { position: [0, 1.7, 1.05], scale: [0.3, 0.3, 0.16] }, { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.2, glow: 0.7 }, { material: 'neon' });
      const top = stockShape('Camera Top', g.id, 'cube', { position: [0, 2.32, -0.1], scale: [0.7, 0.3, 0.6] }, { color: '#1c2632', metalness: 0.8, roughness: 0.3 });
      const rec = stockShape('REC Light', g.id, 'sphere', { position: [0.55, 2.1, 0.48], scale: [0.11, 0.11, 0.11] }, { color: '#1b0704', emissive: '#ef4444', emissiveIntensity: 2, glow: 1 });
      rec.tracks['appearance.opacity'] = [{ t: 0, v: 1, ease: 'hold' }, { t: 0.5, v: 0.15, ease: 'hold' }, { t: 1, v: 1, ease: 'hold' }, { t: 1.5, v: 0.15, ease: 'hold' }, { t: 2, v: 1, ease: 'hold' }, { t: 2.5, v: 0.15, ease: 'hold' }, { t: 3, v: 1, ease: 'hold' }, { t: 3.5, v: 0.15, ease: 'hold' }, { t: 4, v: 1, ease: 'hold' }, { t: 4.5, v: 0.15, ease: 'hold' }, { t: 5, v: 1, ease: 'hold' }, { t: 5.5, v: 0.15, ease: 'hold' }, { t: 6, v: 1, ease: 'hold' }, { t: 6.5, v: 0.15, ease: 'hold' }, { t: 7, v: 1, ease: 'hold' }, { t: 7.5, v: 0.15, ease: 'hold' }, { t: 8, v: 1, ease: 'hold' }];
      return [g, body, lens, glass, top, rec];
    },
  },
  {
    id: 'guitar', label: 'Electric Guitar', category: 'Objects', icon: 'guitar', keywords: ['guitar', 'music', 'rock'],
    build() {
      const g = stockGroup('Electric Guitar');
      const body = applyMaterial(stockShape('Guitar Body', g.id, 'sphere', { position: [-0.35, 1.35, 0], rotation: [0.15, 0, 0.5], scale: [1.05, 1.25, 0.32] }, { color: '#7c2d12', metalness: 0.3, roughness: 0.32 }), 'tex-land');
      const neck = stockShape('Guitar Neck', g.id, 'cube', { position: [0.85, 2.15, 0.05], rotation: [0, 0, 0.85], scale: [0.22, 1.7, 0.14] }, { color: '#3b2416', roughness: 0.6 });
      const head = stockShape('Guitar Head', g.id, 'cube', { position: [1.45, 2.85, 0.05], rotation: [0, 0, 0.85], scale: [0.3, 0.55, 0.16] }, { color: '#1c2632', metalness: 0.6, roughness: 0.4 });
      const hole = stockShape('Sound Hole', g.id, 'cylinder', { position: [-0.3, 1.45, 0.3], rotation: [Math.PI / 2, 0, 0], scale: [0.3, 0.08, 0.3] }, { color: '#0b0f14', roughness: 0.7 });
      return [g, body, neck, head, hole];
    },
  },
  {
    id: 'car', label: 'Sports Car', category: 'Objects', icon: 'car', keywords: ['car', 'vehicle', 'drive'],
    build() {
      const g = stockGroup('Sports Car');
      const body = stockShape('Car Body', g.id, 'cube', { position: [0, 0.95, 0], scale: [2.7, 0.55, 1.15] }, { color: '#e11d48', metalness: 0.85, roughness: 0.22, reflectivity: 1.2 });
      const cabin = stockShape('Car Cabin', g.id, 'cube', { position: [-0.15, 1.45, 0], scale: [1.35, 0.5, 1.0] }, { color: '#0e3340', metalness: 0.4, roughness: 0.1, emissive: '#0e3340', emissiveIntensity: 0.25 });
      const wheels = [];
      [[-0.95, 0.62], [0.95, 0.62], [-0.95, -0.62], [0.95, -0.62]].forEach(([x, z], i) => {
        wheels.push(stockShape(`Wheel ${i + 1}`, g.id, 'cylinder', { position: [x, 0.42, z], rotation: [Math.PI / 2, 0, 0], scale: [0.42, 0.18, 0.42] }, { color: '#05080b', roughness: 0.7 }));
      });
      const stripe = stockShape('Car Stripe', g.id, 'cube', { position: [0, 1.24, 0], scale: [2.72, 0.06, 0.3] }, { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.4, glow: 0.7 }, { material: 'neon' });
      return [g, body, cabin, ...wheels, stripe];
    },
  },
  {
    id: 'fish', label: 'Fish', category: 'Nature & FX', icon: 'fish', keywords: ['fish', 'goldfish', 'koi', 'salmon', 'aquarium', 'angelfish'],
    build() {
      const g = stockGroup('Fish');
      const body = stockShape('Fish Body', g.id, 'sphere', { position: [0, 2, 0.3], scale: [1.5, 0.82, 0.34] }, { color: '#fb923c', metalness: 0.35, roughness: 0.3, emissive: '#7c2d12', emissiveIntensity: 0.25, glow: 0.25 });
      const tail = stockShape('Fish Tail', g.id, 'cone', { position: [-1.15, 2, 0.3], rotation: [0, 0, Math.PI / 2], scale: [0.62, 0.8, 0.16] }, { color: '#f97316', metalness: 0.3, roughness: 0.35 });
      const fin = stockShape('Fish Fin', g.id, 'cone', { position: [0.05, 2.62, 0.3], scale: [0.4, 0.55, 0.14] }, { color: '#fdba74', roughness: 0.4 });
      const stripe = stockShape('Fish Stripe', g.id, 'torus', { position: [0.25, 2, 0.32], rotation: [0, Math.PI / 2, 0], scale: [0.78, 0.78, 0.3] }, { color: '#ffffff', roughness: 0.4 });
      const eye = stockShape('Fish Eye', g.id, 'sphere', { position: [0.62, 2.18, 0.58], scale: [0.17, 0.17, 0.12] }, { color: '#0b0f14', roughness: 0.25 });
      g.tracks['transform.position.x'] = [{ t: 0, v: -0.4, ease: 'easeInOut' }, { t: 2.5, v: 0.4 }, { t: 5, v: -0.4 }, { t: 7.5, v: 0.4 }, { t: 10, v: -0.4 }];
      body.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'easeInOut' }, { t: 1.25, v: 0.22 }, { t: 2.5, v: 0 }, { t: 3.75, v: -0.22 }, { t: 5, v: 0 }, { t: 6.25, v: 0.22 }, { t: 7.5, v: 0 }, { t: 8.75, v: -0.22 }, { t: 10, v: 0 }];
      return [g, body, tail, fin, stripe, eye];
    },
  },
  {
    id: 'shark', label: 'Shark', category: 'Nature & FX', icon: 'shark', keywords: ['shark', 'jaws', 'predator'],
    build() {
      const g = stockGroup('Shark');
      const body = applyMaterial(stockShape('Shark Body', g.id, 'capsule', { position: [0, 2, 0.3], rotation: [0, 0, Math.PI / 2], scale: [0.75, 1.7, 0.6] }, { color: '#5b7a94', metalness: 0.3, roughness: 0.45 }), 'tex-water');
      const nose = stockShape('Shark Nose', g.id, 'cone', { position: [1.45, 2, 0.3], rotation: [0, 0, -Math.PI / 2], scale: [0.62, 0.9, 0.5] }, { color: '#7d9db5', roughness: 0.45 });
      const tail = stockShape('Shark Tail', g.id, 'cone', { position: [-1.5, 2, 0.3], rotation: [0, 0, Math.PI / 2], scale: [0.65, 1.05, 0.18] }, { color: '#48657e', roughness: 0.5 });
      const fin = stockShape('Shark Fin', g.id, 'cone', { position: [-0.1, 2.95, 0.3], scale: [0.4, 0.85, 0.16] }, { color: '#48657e', roughness: 0.5 });
      const eye = stockShape('Shark Eye', g.id, 'sphere', { position: [1.05, 2.18, 0.62], scale: [0.13, 0.13, 0.1] }, { color: '#0b0f14', roughness: 0.3 });
      const belly = stockShape('Shark Belly', g.id, 'sphere', { position: [0.15, 1.78, 0.55], scale: [1.35, 0.5, 0.3] }, { color: '#e8f2f8', roughness: 0.5 });
      g.tracks['transform.position.x'] = [{ t: 0, v: -0.5, ease: 'linear' }, { t: 5, v: 0.5, ease: 'linear' }, { t: 10, v: -0.5, ease: 'linear' }];
      return [g, body, nose, tail, fin, eye, belly];
    },
  },
  {
    id: 'bird', label: 'Bird', category: 'Nature & FX', icon: 'bird', keywords: ['bird', 'eagle', 'owl', 'pigeon', 'seagull'],
    build() {
      const g = stockGroup('Bird');
      const body = stockShape('Bird Body', g.id, 'sphere', { position: [0, 2, 0.3], scale: [1.05, 0.85, 0.7] }, { color: '#38bdf8', roughness: 0.55 });
      const head = stockShape('Bird Head', g.id, 'sphere', { position: [0.72, 2.5, 0.35], scale: [0.5, 0.5, 0.5] }, { color: '#7dd3fc', roughness: 0.55 });
      const beak = stockShape('Bird Beak', g.id, 'cone', { position: [1.25, 2.45, 0.35], rotation: [0, 0, -Math.PI / 2], scale: [0.22, 0.5, 0.22] }, { color: '#f5a524', roughness: 0.45 });
      const wingL = stockShape('Bird Wing L', g.id, 'cone', { position: [-0.15, 2.35, 0.75], rotation: [0.9, 0, 0.4], scale: [0.55, 1.1, 0.14] }, { color: '#0284c7', roughness: 0.6 });
      const wingR = stockShape('Bird Wing R', g.id, 'cone', { position: [-0.15, 2.35, -0.15], rotation: [-0.9, 0, 0.4], scale: [0.55, 1.1, 0.14] }, { color: '#0284c7', roughness: 0.6 });
      const tail = stockShape('Bird Tail', g.id, 'cube', { position: [-0.95, 1.95, 0.3], rotation: [0, 0, 0.25], scale: [0.7, 0.12, 0.55] }, { color: '#0369a1', roughness: 0.6 });
      const eye = stockShape('Bird Eye', g.id, 'sphere', { position: [0.92, 2.58, 0.68], scale: [0.11, 0.11, 0.08] }, { color: '#0b0f14', roughness: 0.3 });
      body.tracks['transform.position.y'] = [{ t: 0, v: 2, ease: 'easeInOut' }, { t: 1.25, v: 2.18 }, { t: 2.5, v: 2 }, { t: 3.75, v: 2.18 }, { t: 5, v: 2 }, { t: 6.25, v: 2.18 }, { t: 7.5, v: 2 }, { t: 8.75, v: 2.18 }, { t: 10, v: 2 }];
      return [g, body, head, beak, wingL, wingR, tail, eye];
    },
  },
  // --- 2D models (flat, front-facing) ---
  {
    id: 'lower-banner', label: 'Lower Third Banner', category: '2D Models', icon: 'banner', keywords: ['lower third', 'banner', 'name plate', 'caption'],
    build() {
      const g = stockGroup('Lower Third Banner');
      const bar = stockShape('Banner Bar', g.id, 'cube', { position: [0, 0.75, 0.3], scale: [3.1, 0.55, 0.06] }, { color: '#051015', emissive: '#22d3ee', emissiveIntensity: 1.1, glow: 0.6 });
      const accent = stockShape('Banner Accent', g.id, 'cube', { position: [-1.45, 0.75, 0.34], scale: [0.18, 0.55, 0.07] }, { color: '#f7c96b', emissive: '#f5a524', emissiveIntensity: 1.2, glow: 0.6 });
      const name = stockText('Banner Name', g.id, 'YOUR NAME', [0, 0.82, 0.45], { color: '#ffffff' }, { size: 0.3, weight: 800, letterSpacing: 0.12 });
      const role = stockText('Banner Role', g.id, 'CREATOR', [0, 0.58, 0.45], { color: '#a5f3fc' }, { size: 0.16, weight: 600, letterSpacing: 0.3 });
      return [g, bar, accent, name, role];
    },
  },
  {
    id: 'speech-bubble', label: 'Speech Bubble', category: '2D Models', icon: 'bubble', keywords: ['speech', 'bubble', 'chat', 'talk'],
    build() {
      const g = stockGroup('Speech Bubble');
      const bubble = stockShape('Bubble', g.id, 'sphere', { position: [0, 2, 0.3], scale: [1.7, 1.05, 0.22] }, { color: '#f8fafc', roughness: 0.6, unlit: true });
      const tail = stockShape('Bubble Tail', g.id, 'cone', { position: [-0.55, 1.45, 0.3], rotation: [0, 0, 2.6], scale: [0.5, 0.8, 0.18] }, { color: '#f8fafc', roughness: 0.6, unlit: true });
      const text = stockText('Bubble Text', g.id, 'HELLO!', [0, 2.05, 0.5], { color: '#0b1116' }, { size: 0.34, weight: 800, letterSpacing: 0.08 });
      return [g, bubble, tail, text];
    },
  },
  {
    id: 'sun', label: 'Sun', category: '2D Models', icon: 'sun', keywords: ['sun', 'sunny', 'morning'],
    build() {
      const g = stockGroup('Sun');
      const core = stockShape('Sun Core', g.id, 'sphere', { position: [0, 2.2, 0.3], scale: [0.85, 0.85, 0.22] }, { color: '#fff3c4', emissive: '#f5a524', emissiveIntensity: 1.4, glow: 0.8 });
      const rays = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        rays.push(stockShape(`Sun Ray ${i + 1}`, g.id, 'cone', { position: [Math.cos(a) * 1.15, 2.2 + Math.sin(a) * 1.15, 0.3], rotation: [0, 0, a - Math.PI / 2], scale: [0.22, 0.55, 0.14] }, { color: '#fbbf24', emissive: '#f59e0b', emissiveIntensity: 1.1, glow: 0.6 }));
      }
      const light = stockLight('point', g.id, [0, 2.2, 1.2], '#ffd27a', 80);
      const spin = stockGroup('Sun Rays');
      spin.parentId = g.id;
      spin.transform.position = [0, 2.2, 0.3];
      for (const ray of rays) {
        ray.parentId = spin.id;
        ray.transform.position = [ray.transform.position[0], ray.transform.position[1] - 2.2, 0];
      }
      spin.tracks['transform.rotation.z'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 12, v: Math.PI, ease: 'linear' }];
      return [g, core, spin, ...rays, light];
    },
  },
  {
    id: 'cloud', label: 'Cloud', category: '2D Models', icon: 'cloud', keywords: ['cloud', 'sky', 'weather'],
    build() {
      const g = stockGroup('Cloud');
      const puffs = [
        stockShape('Cloud Left', g.id, 'sphere', { position: [-0.75, 2, 0.3], scale: [0.95, 0.7, 0.3] }, { color: '#f8fafc', roughness: 0.85, unlit: true }),
        stockShape('Cloud Center', g.id, 'sphere', { position: [0, 2.3, 0.3], scale: [1.15, 0.9, 0.32] }, { color: '#ffffff', roughness: 0.85, unlit: true }),
        stockShape('Cloud Right', g.id, 'sphere', { position: [0.8, 2.02, 0.3], scale: [0.9, 0.65, 0.3] }, { color: '#eef4fa', roughness: 0.85, unlit: true }),
      ];
      puffs.forEach((p) => { p.tracks['transform.position.x'] = [{ t: 0, v: p.transform.position[0] - 0.4, ease: 'linear' }, { t: 10, v: p.transform.position[0] + 0.4, ease: 'linear' }]; });
      return [g, ...puffs];
    },
  },
  {
    id: 'heart', label: 'Heart', category: '2D Models', icon: 'heart', keywords: ['heart', 'love'],
    build() {
      const g = stockGroup('Heart');
      const left = stockShape('Heart Left', g.id, 'sphere', { position: [-0.42, 2.15, 0.3], scale: [0.62, 0.62, 0.25] }, { color: '#ec4899', emissive: '#9d174d', emissiveIntensity: 0.5, glow: 0.5 });
      const right = stockShape('Heart Right', g.id, 'sphere', { position: [0.42, 2.15, 0.3], scale: [0.62, 0.62, 0.25] }, { color: '#ec4899', emissive: '#9d174d', emissiveIntensity: 0.5, glow: 0.5 });
      const point = stockShape('Heart Point', g.id, 'cone', { position: [0, 1.75, 0.3], rotation: [0, 0, Math.PI], scale: [0.95, 1.15, 0.25] }, { color: '#f472b6', emissive: '#9d174d', emissiveIntensity: 0.45, glow: 0.45 });
      const pulse = [left, right, point];
      for (const part of pulse) {
        part.tracks['transform.scale.x'] = [{ t: 0, v: part.transform.scale[0], ease: 'easeInOut' }, { t: 0.5, v: part.transform.scale[0] * 1.12 }, { t: 1, v: part.transform.scale[0] }, { t: 1.5, v: part.transform.scale[0] * 1.12 }, { t: 2, v: part.transform.scale[0] }];
      }
      return [g, left, right, point];
    },
  },
  {
    id: 'star', label: 'Gold Star', category: '2D Models', icon: 'star', keywords: ['star', 'gold star', 'shine'],
    build() {
      const g = stockGroup('Gold Star');
      const star = stockShape('Star', g.id, 'icosa', { position: [0, 2.1, 0.3], scale: [1.1, 1.1, 0.3] }, { color: '#f7c96b', metalness: 0.9, roughness: 0.25, emissive: '#92400e', emissiveIntensity: 0.4, glow: 0.5 }, { material: 'gold', fx: { glare: { enabled: true, intensity: 0.4, size: 2.6, color: '#ffe9a8', offset: [0, 0] } } });
      star.tracks['transform.rotation.z'] = [{ t: 0, v: 0, ease: 'linear' }, { t: 10, v: Math.PI * 2, ease: 'linear' }];
      return [g, star];
    },
  },
];

function hashString(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
  return Math.abs(h);
}

function singularizeWord(w) {
  if (w.length > 3 && w.endsWith('ies')) return `${w.slice(0, -3)}y`;
  if (w.length > 3 && w.endsWith('s')) return w.slice(0, -1);
  return w;
}
function normalizeWords(text) {
  return String(text || '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean).map(singularizeWord);
}

// Exact-ish preset matching: phrases first, then tokens. Returns null when
// nothing matches (callers fall back to a generic creature, never speakers).
export function matchStockPreset(prompt) {
  const text = String(prompt || '').toLowerCase();
  const words = normalizeWords(text);
  const tokenSet = new Set(words);
  const haystack = ` ${words.join(' ')} `;
  let best = null;
  let bestScore = 0;
  for (const preset of STOCK_PRESETS) {
    let score = 0;
    for (const kw of preset.keywords || []) {
      const kwWords = normalizeWords(kw);
      if (kwWords.length > 1 && haystack.includes(` ${kwWords.join(' ')} `)) score += 24 + kw.length;
      else if (kwWords.length === 1 && tokenSet.has(kwWords[0])) score += 10 + kw.length;
    }
    if (preset.label.toLowerCase().split(' ').some((w) => w.length > 3 && tokenSet.has(singularizeWord(w)))) score += 6;
    if (score > bestScore) { bestScore = score; best = preset; }
  }
  return best;
}

function genericCreature(name, accent) {
  const g = stockGroup(name || 'AI Creature');
  const body = stockShape('Creature Body', g.id, 'sphere', { position: [0, 2, 0.3], scale: [1.05, 0.95, 0.8] }, { color: accent, emissive: accent, emissiveIntensity: 0.45, glow: 0.5, metalness: 0.2, roughness: 0.45 });
  const belly = stockShape('Creature Belly', g.id, 'sphere', { position: [0.15, 1.82, 0.62], scale: [0.62, 0.55, 0.4] }, { color: '#f8fafc', roughness: 0.6 });
  const eyeL = stockShape('Creature Eye L', g.id, 'sphere', { position: [0.38, 2.32, 0.98], scale: [0.14, 0.14, 0.1] }, { color: '#0b0f14', roughness: 0.25 });
  const eyeR = stockShape('Creature Eye R', g.id, 'sphere', { position: [0.78, 2.32, 0.88], scale: [0.14, 0.14, 0.1] }, { color: '#0b0f14', roughness: 0.25 });
  const tail = stockShape('Creature Tail', g.id, 'cone', { position: [-1.05, 2.05, 0.3], rotation: [0, 0, Math.PI / 2], scale: [0.4, 0.85, 0.3] }, { color: accent, emissive: accent, emissiveIntensity: 0.35, glow: 0.4 });
  const earL = stockShape('Creature Ear L', g.id, 'cone', { position: [0.28, 2.95, 0.35], rotation: [0, 0, -0.25], scale: [0.26, 0.5, 0.2] }, { color: accent, roughness: 0.5 });
  const earR = stockShape('Creature Ear R', g.id, 'cone', { position: [0.82, 2.95, 0.3], rotation: [0, 0, 0.25], scale: [0.26, 0.5, 0.2] }, { color: accent, roughness: 0.5 });
  body.tracks['transform.rotation.y'] = [{ t: 0, v: 0, ease: 'easeInOut' }, { t: 2.5, v: 0.18 }, { t: 5, v: 0 }, { t: 7.5, v: -0.18 }, { t: 10, v: 0 }];
  g.tracks['transform.position.y'] = [{ t: 0, v: 0, ease: 'easeInOut' }, { t: 1.25, v: 0.14 }, { t: 2.5, v: 0 }, { t: 3.75, v: 0.14 }, { t: 5, v: 0 }, { t: 6.25, v: 0.14 }, { t: 7.5, v: 0 }, { t: 8.75, v: 0.14 }, { t: 10, v: 0 }];
  return [g, body, belly, eyeL, eyeR, tail, earL, earR];
}

function accentForPrompt(text, seed) {
  const accentPool = ['#22d3ee', '#ff5ce1', '#f5a524', '#34d399', '#f87171', '#a78bfa'];
  if (/neon|cyber/.test(text)) return '#22d3ee';
  if (/fire|lava|dragon/.test(text)) return '#ff6a00';
  if (/gold|royal/.test(text)) return '#f5a524';
  if (/ice|frost|water|ocean/.test(text)) return '#38bdf8';
  if (/toxic|acid|slime/.test(text)) return '#84cc16';
  if (/sunset/.test(text)) return '#fb923c';
  if (/pink|rose/.test(text)) return '#ff5ce1';
  return accentPool[seed % accentPool.length];
}

// Builds element objects from an AI spec (server/OpenAI or local planner)
// or, when the spec has no preset, from a generic creature.
export function buildAiElementFromSpec(spec, prompt = '') {
  const sourceText = String(prompt || spec?.name || '').toLowerCase();
  const seed = hashString(sourceText || 'element');
  const preset = STOCK_PRESETS.find((p) => p.id === spec?.presetId) || matchStockPreset(sourceText);
  const accent = /^#[0-9a-f]{6}$/i.test(spec?.accent || '') ? spec.accent : accentForPrompt(sourceText, seed);
  const objects = preset ? preset.build() : genericCreature(null, accent);
  const main = objects.find((o) => o.type === 'shape') || objects.find((o) => o.type !== 'group');
  const explicitAccent = /neon|cyber|fire|lava|dragon|gold|royal|ice|frost|water|ocean|toxic|acid|slime|sunset|pink|rose/.test(sourceText)
    || spec?.source === 'ai';
  if (main) {
    if (explicitAccent) {
      main.appearance = { ...main.appearance, color: accent, emissive: accent, emissiveIntensity: Math.max(0.35, Number(main.appearance?.emissiveIntensity) || 0.5) };
    }
    if (spec?.shiny ?? /shiny|chrome|mirror|glossy/.test(sourceText)) {
      main.appearance = { ...main.appearance, metalness: 1, roughness: 0.12, reflectivity: 1.4 };
    }
    const wantGlare = spec?.glare ?? /glow|neon|bright|shine|magic/.test(sourceText);
    if (wantGlare) {
      main.fx = main.fx || {};
      main.fx.glare = { enabled: true, intensity: 0.4, size: 2.4, color: accent, offset: [0, 0] };
    }
    const tailType = spec?.tail || (/smoke/.test(sourceText) ? 'smoke' : /fire|comet|trail/.test(sourceText) ? 'asteroid' : /magic/.test(sourceText) ? 'magic' : null);
    if (tailType) {
      main.fx = main.fx || {};
      main.fx.tail = { enabled: true, type: tailType, length: 1.4, count: 90, size: 0.07, spread: 0.12, color: accent, color2: '#f5c95c', opacity: 0.9 };
    }
    if (spec?.shake ?? /shake|angry|rumble|earthquake/.test(sourceText)) {
      main.fx = main.fx || {};
      main.fx.shake = { enabled: true, intensity: 0.14, frequency: 11, rotation: 3, decay: 0 };
    }
    const scaleMul = Math.min(1.6, Math.max(0.6, Number(spec?.scale) || 1));
    if (scaleMul !== 1) {
      main.transform.scale = (main.transform.scale || [1, 1, 1]).map((v) => Number(v) * scaleMul);
    }
  }
  const pretty = String(spec?.name || prompt || preset?.label || 'AI Element').trim().replace(/\s+/g, ' ').slice(0, 42);
  const name = pretty ? `${pretty.replace(/^./, (c) => c.toUpperCase())} AI` : `${preset?.label || 'AI Element'} AI`;
  objects[0].name = name;
  return { name, objects, matched: preset?.label || null, spec: { ...(spec || {}), presetId: preset?.id || null, accent } };
}

// Local planner fallback (same matching the server uses when no
// OpenAI-compatible provider is configured).
export function buildAiElement(prompt) {
  const text = String(prompt || '').toLowerCase();
  const preset = matchStockPreset(text);
  const spec = {
    presetId: preset?.id || null,
    accent: accentForPrompt(text, hashString(text || 'element')),
    tail: /smoke/.test(text) ? 'smoke' : /fire|comet|trail/.test(text) ? 'asteroid' : /magic/.test(text) ? 'magic' : null,
    glare: /glow|neon|bright|shine|magic/.test(text),
    shake: /shake|angry|rumble|earthquake/.test(text),
    shiny: /shiny|chrome|mirror|glossy/.test(text),
    scale: 1,
    name: String(prompt || '').trim(),
  };
  return buildAiElementFromSpec(spec, prompt);
}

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
  { id: 'whip', label: 'Whip Pan', icon: 'Zap' },
  { id: 'crashzoom', label: 'Crash Zoom', icon: 'Zap' },
  { id: 'speeddolly', label: 'Speed Dolly', icon: 'Plane' },
  { id: 'orbitslam', label: 'Orbit Slam', icon: 'Orbit' },
  { id: 'snapcombo', label: 'Snap Zoom + Pan', icon: 'Zap' },
  { id: 'steady', label: 'Steady Glide', icon: 'Video' },
  { id: 'shiprock', label: 'Ship Rocking', icon: 'Waves' },
  { id: 'herorise', label: 'Hero Rise', icon: 'ArrowRight' },
  { id: 'topdown', label: 'Top-Down Crane', icon: 'ArrowLeft' },
  { id: 'dutch', label: 'Dutch Tilt Dive', icon: 'Zap' },
  { id: 'turntable', label: 'Turntable 360', icon: 'Orbit' },
  { id: 'beatpush', label: 'Beat Push-In', icon: 'Zap' },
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
    // Duration-scaled handheld jitter that starts/ends at rest (loops cleanly).
    const steps = Math.max(8, Math.round(duration * 2));
    cam.tracks['camera.position.x'] = Array.from({ length: steps + 1 }, (_, i) => {
      const t = (duration * i) / steps;
      return kf(t, pos[0] + Math.sin(i * 2.7) * 0.06, 'linear');
    });
    cam.tracks['camera.position.x'][steps] = kf(duration, pos[0], 'linear');
    cam.tracks['camera.position.y'] = Array.from({ length: steps + 1 }, (_, i) => {
      const t = (duration * i) / steps;
      return kf(t, pos[1] + Math.sin(i * 3.9 + 1.3) * 0.045, 'linear');
    });
    cam.tracks['camera.position.y'][steps] = kf(duration, pos[1], 'linear');
    const exists = (cam.audioMap || []).some((m) => m.band === 'volume' && m.prop === 'camera.position.y');
    if (!exists) {
      cam.audioMap = [...(cam.audioMap || []), { id: uid('am'), band: 'volume', prop: 'camera.position.y', mode: 'add', min: 0, max: 0.06, sensitivity: 1.4, smoothing: 0.25, attack: 0.01, release: 0.16, threshold: 0.12, curve: 1.2 }];
    }
  } else if (id === 'steady') {
    // Stabilized glide: one slow arc out and back, start = end (loops).
    const d = duration;
    cam.tracks['camera.position.x'] = [kf(0, pos[0] - 2.2), kf(d * 0.5, pos[0] + 2.2), kf(d, pos[0] - 2.2)];
    cam.tracks['camera.position.z'] = [kf(0, pos[2] + 1.5), kf(d * 0.5, pos[2] - 1.2), kf(d, pos[2] + 1.5)];
    cam.tracks['camera.position.y'] = [kf(0, pos[1]), kf(d * 0.5, pos[1] + 0.35), kf(d, pos[1])];
  } else if (id === 'shiprock') {
    // Slow ship-on-waves rocking: gentle roll/sway/bob, sine-sampled keys,
    // phase-aligned so the loop is seamless at any duration.
    const d = duration;
    const steps = Math.max(8, Math.round(d * 2));
    const mk = (base, amp, phase) => Array.from({ length: steps + 1 }, (_, i) => kf((d * i) / steps, base + Math.sin((i / steps) * Math.PI * 4 + phase) * amp));
    cam.tracks['camera.position.y'] = mk(pos[1], 0.17, 0);
    cam.tracks['camera.position.x'] = mk(pos[0], 0.34, Math.PI / 2);
    cam.tracks['camera.target.x'] = mk(target[0], 0.28, Math.PI / 2 + 0.6);
    cam.tracks['camera.fov'] = mk(cam.fov || 42, 1.6, 0.8);
  } else if (id === 'herorise') {
    // Low heroic angle rises up and settles, then eases back down (loops).
    const d = duration;
    const lowY = Math.max(0.2, target[1] - 0.9);
    cam.tracks['camera.position.y'] = [kf(0, lowY), kf(d * 0.45, pos[1] + 1.1), kf(d, lowY)];
    cam.tracks['camera.position.z'] = [kf(0, pos[2] - 1.4), kf(d * 0.45, pos[2] + 1.6), kf(d, pos[2] - 1.4)];
    cam.tracks['camera.position.x'] = [kf(0, pos[0] - 1.2), kf(d * 0.45, pos[0] + 0.8), kf(d, pos[0] - 1.2)];
  } else if (id === 'topdown') {
    // High crane descends toward the subject, then rises back (loops).
    const d = duration;
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 4.5), kf(d * 0.5, pos[1] + 0.4), kf(d, pos[1] + 4.5)];
    cam.tracks['camera.position.z'] = [kf(0, pos[2] + 2), kf(d * 0.5, pos[2] - 1), kf(d, pos[2] + 2)];
    cam.tracks['camera.position.x'] = [kf(0, pos[0] - 1.6), kf(d * 0.5, pos[0] + 1.6), kf(d, pos[0] - 1.6)];
  } else if (id === 'dutch') {
    // Diagonal dive with counter-target lag for a tilted, unstable feel;
    // ping-pongs back so it loops without a jump.
    const d = duration;
    cam.tracks['camera.position.x'] = [kf(0, -4.5, 'easeOut'), kf(d * 0.5, 4.5, 'easeInOut'), kf(d, -4.5, 'easeInOut')];
    cam.tracks['camera.position.z'] = [kf(0, 10, 'easeOut'), kf(d * 0.5, 7, 'easeInOut'), kf(d, 10, 'easeInOut')];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 1.3), kf(d * 0.5, pos[1] - 0.9, 'easeInOut'), kf(d, pos[1] + 1.3, 'easeInOut')];
    cam.tracks['camera.target.x'] = [kf(0, 2.2, 'easeOut'), kf(d * 0.5, -2.2, 'easeInOut'), kf(d, 2.2, 'easeInOut')];
  } else if (id === 'turntable') {
    // Full 360° orbit at constant speed, last key = first (seamless loop).
    const d = duration;
    const r = Math.max(4, Math.hypot(pos[0] - target[0], pos[2] - target[2]) || 7);
    const a0 = Math.atan2(pos[0] - target[0], pos[2] - target[2]);
    const steps = 8;
    cam.tracks['camera.position.x'] = Array.from({ length: steps + 1 }, (_, i) => kf((d * i) / steps, target[0] + Math.sin(a0 + (i / steps) * Math.PI * 2) * r, 'linear'));
    cam.tracks['camera.position.z'] = Array.from({ length: steps + 1 }, (_, i) => kf((d * i) / steps, target[2] + Math.cos(a0 + (i / steps) * Math.PI * 2) * r, 'linear'));
    cam.tracks['camera.position.y'] = [kf(0, pos[1]), kf(d * 0.5, pos[1] + 0.8), kf(d, pos[1])];
  } else if (id === 'beatpush') {
    // Rhythmic punch-in pulses (quarters), easing back to the start (loops).
    const d = duration;
    const z0 = pos[2] + 2.2;
    cam.tracks['camera.position.z'] = [kf(0, z0, 'easeOut'), kf(d * 0.16, pos[2] - 0.9), kf(d * 0.3, pos[2] + 0.5), kf(d * 0.46, pos[2] - 1.3), kf(d * 0.6, pos[2] + 0.3), kf(d * 0.82, pos[2] - 0.7), kf(d, z0)];
    cam.tracks['camera.fov'] = [kf(0, 50, 'easeOut'), kf(d * 0.16, 34), kf(d * 0.3, 44), kf(d * 0.46, 32), kf(d * 0.6, 42), kf(d, 50)];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 0.5), kf(d * 0.46, pos[1] - 0.3), kf(d, pos[1] + 0.5)];
  } else if (id === 'whip') {
    // Blisteringly fast lateral sweep with a punch-in at the end.
    const d = duration;
    cam.tracks['camera.position.x'] = [kf(0, -6.5, 'easeOut'), kf(d * 0.22, 5.8, 'easeInOut'), kf(d * 0.3, 5.2), kf(d * 0.55, -4.6, 'easeOut'), kf(d * 0.72, 2.4), kf(d, 0.6)];
    cam.tracks['camera.position.z'] = [kf(0, 11, 'easeOut'), kf(d * 0.22, 6.5), kf(d * 0.55, 8.5), kf(d * 0.85, 5.4), kf(d, 5)];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 0.7), kf(d * 0.22, pos[1] - 0.4), kf(d * 0.55, pos[1] + 0.5), kf(d, pos[1])];
    cam.tracks['camera.target.x'] = [kf(0, 2.4, 'easeOut'), kf(d * 0.22, -2.2), kf(d * 0.55, 1.8), kf(d, target[0])];
  } else if (id === 'crashzoom') {
    const d = duration;
    cam.tracks['camera.position.z'] = [kf(0, 17, 'easeOut'), kf(d * 0.28, 3.1), kf(d * 0.5, 4.2), kf(d * 0.8, 2.9), kf(d, 3.4)];
    cam.tracks['camera.position.x'] = [kf(0, pos[0] - 1.2, 'easeOut'), kf(d * 0.28, pos[0] + 0.4), kf(d, pos[0])];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 1.4, 'easeOut'), kf(d * 0.28, pos[1] - 0.5), kf(d, pos[1])];
    cam.tracks['camera.fov'] = [kf(0, 58, 'easeOut'), kf(d * 0.28, 38), kf(d * 0.6, 46), kf(d, 42)];
  } else if (id === 'speeddolly') {
    const d = duration;
    cam.tracks['camera.position.z'] = [kf(0, 15, 'linear'), kf(d * 0.5, 8, 'linear'), kf(d, 2.6)];
    cam.tracks['camera.position.x'] = [kf(0, -3.4, 'easeInOut'), kf(d * 0.35, 1.6), kf(d * 0.7, -1.8), kf(d, 0.6)];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 1.2, 'easeInOut'), kf(d * 0.5, pos[1] - 0.7), kf(d, pos[1] + 0.3)];
    cam.tracks['camera.target.x'] = [kf(0, 1.6), kf(d * 0.5, -1.2), kf(d, target[0])];
  } else if (id === 'orbitslam') {
    const d = duration;
    const r = Math.max(5, Math.hypot(pos[0] - target[0], pos[2] - target[2]) || 7);
    cam.tracks['camera.position.x'] = [
      kf(0, target[0] - r, 'easeOut'), kf(d * 0.3, target[0] + r * 0.2), kf(d * 0.55, target[0] + r), kf(d * 0.8, target[0] + r * 0.3), kf(d, target[0]),
    ];
    cam.tracks['camera.position.z'] = [
      kf(0, target[2] + r * 0.4, 'easeOut'), kf(d * 0.3, target[2] + r), kf(d * 0.55, target[2] + r * 0.3), kf(d * 0.8, target[2] - r * 0.6), kf(d, r * 0.85),
    ];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 1.8, 'easeOut'), kf(d * 0.3, pos[1] - 1), kf(d, pos[1])];
  } else if (id === 'snapcombo') {
    // Crash zoom → whip pan → settle: a full action-movie camera sentence.
    const d = duration;
    cam.tracks['camera.position.z'] = [kf(0, 16, 'easeOut'), kf(d * 0.26, 3.4), kf(d * 0.4, 7.5), kf(d * 0.62, 5.2), kf(d, 6.4)];
    cam.tracks['camera.position.x'] = [kf(0, -2, 'easeOut'), kf(d * 0.26, 0.4), kf(d * 0.42, 6.2, 'easeOut'), kf(d * 0.62, -1.4), kf(d, 0.8)];
    cam.tracks['camera.position.y'] = [kf(0, pos[1] + 1.6, 'easeOut'), kf(d * 0.26, pos[1] - 0.6), kf(d * 0.42, pos[1] + 0.9), kf(d, pos[1])];
    cam.tracks['camera.target.x'] = [kf(0, 1.8, 'easeOut'), kf(d * 0.26, -0.6), kf(d * 0.42, -2.6), kf(d, target[0])];
    cam.tracks['camera.fov'] = [kf(0, 55, 'easeOut'), kf(d * 0.26, 36), kf(d * 0.5, 50), kf(d, 42)];
  }
  return cam;
}

export function applyMaterial(obj, material) {
  const out = clone(obj);
  const mat = MATERIALS.find((m) => m.id === material);
  if (!mat) return out;
  out.material = { ...(out.material || {}), preset: mat.id };
  out.appearance = { ...(out.appearance || {}), ...mat.appearance };
  if (mat.shader) out.appearance.shader = mat.shader;
  else delete out.appearance.shader;
  if (mat.texture) {
    out.material.texture = {
      ...(out.material?.texture || {}),
      src: mat.texture.src || null,
      repeat: mat.texture.repeat || [1, 1],
      offset: [0, 0],
      animate: Boolean(mat.texture.animate),
      speed: Number(mat.texture.speed) || 0,
      normalMap: mat.texture.normalMap || out.material?.texture?.normalMap || null,
      roughnessMap: mat.texture.roughnessMap || out.material?.texture?.roughnessMap || null,
      bumpMap: mat.texture.bumpMap || out.material?.texture?.bumpMap || null,
      bumpScale: mat.texture.bumpScale ?? out.material?.texture?.bumpScale ?? 0.02,
    };
  } else if (out.material?.texture) {
    out.material.texture = { ...out.material.texture, animate: false, speed: 0 };
  }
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
    return applyMaterial(obj, opts.material);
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
