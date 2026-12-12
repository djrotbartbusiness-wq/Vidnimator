import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { AfterimagePass } from 'three/examples/jsm/postprocessing/AfterimagePass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { computeObjectState, computeCameraState } from '../lib/anim.js';
import { FONT_OPTIONS_3D } from '../lib/model.js';

const deg = (r) => (Number(r) || 0);

// ---------------------------------------------------------------------------
// Asset caches
// ---------------------------------------------------------------------------
const textureCache = new Map();
const fontCache = new Map();
const modelCache = new Map();
const videoCache = new Map();
let textureLoader = null;
let gltfLoader = null;
let fontLoader = null;

function texLoader() {
  if (!textureLoader) textureLoader = new THREE.TextureLoader();
  return textureLoader;
}

export function getTexture(url) {
  if (!url) return Promise.resolve(null);
  if (textureCache.has(url)) return textureCache.get(url);
  const promise = new Promise((resolve, reject) => {
    texLoader().load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = 8;
        texture.generateMipmaps = true;
        resolve(texture);
      },
      undefined,
      () => reject(new Error(`Could not load texture: ${url}`)),
    );
  }).catch((error) => {
    console.warn('[texture]', error.message);
    return null;
  });
  textureCache.set(url, promise);
  return promise;
}

export function getDataTexture(url) {
  if (!url) return Promise.resolve(null);
  if (textureCache.has(`raw:${url}`)) return textureCache.get(`raw:${url}`);
  const promise = new Promise((resolve) => {
    texLoader().load(url, (texture) => {
      texture.colorSpace = THREE.NoColorSpace;
      resolve(texture);
    }, undefined, () => resolve(null));
  });
  textureCache.set(`raw:${url}`, promise);
  return promise;
}

export function getFont(url) {
  if (!url) return Promise.resolve(null);
  if (fontCache.has(url)) return fontCache.get(url);
  if (!fontLoader) fontLoader = new FontLoader();
  const promise = fontLoader.loadAsync(url).catch((error) => {
    console.warn('[font]', error?.message || error);
    return null;
  });
  fontCache.set(url, promise);
  return promise;
}

export function getModel(url) {
  if (!url) return Promise.resolve(null);
  if (modelCache.has(url)) return modelCache.get(url);
  if (!gltfLoader) gltfLoader = new GLTFLoader();
  const promise = gltfLoader.loadAsync(url).catch((error) => {
    console.warn('[model]', error?.message || error);
    modelCache.delete(url); // do not cache failures - next rebuild retries
    return null;
  });
  modelCache.set(url, promise);
  return promise;
}

export function getVideo(url) {
  if (!url) return null;
  if (videoCache.has(url)) return videoCache.get(url);
  const el = document.createElement('video');
  el.src = url;
  el.crossOrigin = 'anonymous';
  el.loop = true;
  el.muted = true;
  el.playsInline = true;
  el.preload = 'auto';
  el.play().catch(() => {});
  const texture = new THREE.VideoTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  videoCache.set(url, { el, texture });
  return videoCache.get(url);
}

function fontUrlFor(idOrUrl) {
  if (!idOrUrl) return FONT_OPTIONS_3D[0].url;
  if (String(idOrUrl).startsWith('http') || String(idOrUrl).startsWith('/')) return idOrUrl;
  return (FONT_OPTIONS_3D.find((f) => f.id === idOrUrl) || FONT_OPTIONS_3D[0]).url;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function fract(v) { return v - Math.floor(v); }

function cloneTexture(base) {
  if (!base) return null;
  const copy = base.clone();
  copy.needsUpdate = true;
  return copy;
}

const FINAL_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uResolution: { value: new THREE.Vector2(1920, 1080) },
    uChromatic: { value: 0 },
    uVignette: { value: 0 },
    uGrain: { value: 0 },
    uContrast: { value: 1 },
    uSaturation: { value: 1 },
    uTemperature: { value: 0 },
    uDistortion: { value: 0 },
    uFlare: { value: 0 },
    uFlareColor: { value: new THREE.Color('#f5a524') },
    uFlarePos: { value: new THREE.Vector2(0.5, 0.5) },
    uScanline: { value: 0 },
    uGlitch: { value: 0 },
    uPixel: { value: 0 },
    uKaleido: { value: 0 },
    uNeon: { value: 0 },
    uThermal: { value: 0 },
    uOpaque: { value: 1 },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uTime, uChromatic, uVignette, uGrain, uContrast, uSaturation, uTemperature, uDistortion, uFlare;
    uniform float uScanline, uGlitch, uPixel, uKaleido, uNeon, uThermal, uOpaque;
    uniform vec3 uFlareColor;
    uniform vec2 uResolution, uFlarePos;
    varying vec2 vUv;

    vec3 thermalPalette(float t) {
      t = clamp(t, 0.0, 1.0);
      vec3 c = mix(vec3(0.02, 0.0, 0.08), vec3(0.45, 0.0, 0.55), smoothstep(0.0, 0.3, t));
      c = mix(c, vec3(0.95, 0.1, 0.15), smoothstep(0.3, 0.52, t));
      c = mix(c, vec3(1.0, 0.55, 0.05), smoothstep(0.52, 0.74, t));
      c = mix(c, vec3(1.0, 0.92, 0.45), smoothstep(0.74, 0.92, t));
      c = mix(c, vec3(1.0), smoothstep(0.92, 1.0, t));
      return c;
    }

    void main() {
      vec2 uv = vUv;
      // Kaleidoscope mirror fold
      if (uKaleido > 0.5) {
        vec2 kc = uv - 0.5;
        float ang = atan(kc.y, kc.x);
        float seg = 6.2831853 / uKaleido;
        ang = mod(ang, seg);
        ang = abs(ang - seg * 0.5);
        float rad = length(kc);
        uv = 0.5 + rad * vec2(cos(ang), sin(ang));
      }
      // Pixelate snap
      if (uPixel > 0.003) {
        float cells = mix(420.0, 22.0, clamp(uPixel, 0.0, 1.0));
        uv = (floor(uv * cells) + 0.5) / cells;
      }
      vec2 centered = uv - 0.5;
      float r2 = dot(centered, centered);
      vec2 duv = uv + centered * r2 * uDistortion * 0.22;
      // Glitch slice damage
      if (uGlitch > 0.003) {
        float slice = floor(uv.y * 18.0);
        float h = fract(sin(slice * 12.9898 + floor(uTime * 9.0) * 7.13) * 43758.5453);
        float goff = (h > 0.84 ? (h - 0.84) * 4.0 - 0.32 : 0.0) * uGlitch * 0.055;
        float jump = fract(sin(floor(uTime * 7.0) * 91.7) * 43758.5453);
        if (jump > 0.965) goff += (jump - 0.965) * 2.4 * uGlitch;
        duv.x += goff;
      }
      float ca = uChromatic * (0.0012 + r2 * 0.0035);
      vec4 base = texture2D(tDiffuse, duv);
      vec4 col;
      col.r = texture2D(tDiffuse, duv + centered * ca).r;
      col.g = base.g;
      col.b = texture2D(tDiffuse, duv - centered * ca).b;
      col.a = base.a;
      float vig = clamp(1.0 - r2 * 1.6 * uVignette, 0.0, 1.0);
      col.rgb *= mix(1.0, vig, uVignette);
      col.rgb = (col.rgb - 0.5) * uContrast + 0.5;
      float lum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
      col.rgb = mix(vec3(lum), col.rgb, uSaturation);
      col.rgb += vec3(uTemperature * 0.055, uTemperature * 0.012, -uTemperature * 0.05);
      float aspect = uResolution.x / max(1.0, uResolution.y);
      float fd = length((uv - uFlarePos) * vec2(aspect, 1.0));
      col.rgb += uFlareColor * uFlare * smoothstep(0.55, 0.0, fd) * 0.55;
      float g = fract(sin(dot(uv * uResolution + uTime, vec2(12.9898, 78.233))) * 43758.5453);
      col.rgb += (g - 0.5) * uGrain * 0.3;
      // Neon pop: saturation crush + posterize
      if (uNeon > 0.003) {
        float nlum = dot(col.rgb, vec3(0.299, 0.587, 0.114));
        col.rgb = mix(vec3(nlum), col.rgb, 1.0 + uNeon * 0.9);
        col.rgb = mix(col.rgb, floor(col.rgb * 5.0 + 0.5) / 5.0, clamp(uNeon, 0.0, 1.0) * 0.55);
      }
      // Thermal vision palette by luminance
      if (uThermal > 0.003) {
        float tl = clamp(dot(col.rgb, vec3(0.299, 0.587, 0.114)) * 1.15, 0.0, 1.0);
        col.rgb = mix(col.rgb, thermalPalette(tl), clamp(uThermal, 0.0, 1.0));
      }
      // CRT / VHS scanlines
      if (uScanline > 0.003) {
        float sl = 0.5 + 0.5 * sin(vUv.y * uResolution.y * 3.14159);
        col.rgb *= 1.0 - uScanline * 0.32 * sl;
      }
      // Contrast around a 0.5 pivot drives near-black linear values
      // negative; the ACES curve in OutputPass wraps those back to a
      // mid-gray wash over every dark background. Clamp before output.
      col.rgb = max(col.rgb, vec3(0.0));
      // Bloom/afterimage passes can attenuate alpha in dark areas; for
      // opaque-background projects force alpha so the page backdrop never
      // bleeds through as a gray wash (transparent projects keep alpha).
      col.a = mix(col.a, 1.0, uOpaque);
      gl_FragColor = col;
    }
  `,
};

// ---------------------------------------------------------------------------
// SceneRuntime
// ---------------------------------------------------------------------------
export class SceneRuntime {
  constructor({ canvas = null, interactive = true } = {}) {
    this.canvas = canvas || document.createElement('canvas');
    this.interactive = interactive;
    this.nodes = new Map();
    this.project = null;
    this.selectedId = null;
    this.editMode = true;
    this.showGrid = true;
    this.showAxes = true;
    this.showSelection = true;
    this.followCamera = false;
    this.width = 1280;
    this.height = 720;
    this.opacity = 0;
    this.rebuildFlag = false;
    this.destroyed = false;
    this.bgTexture = null;
    this.bgKey = '';
    this.composer = null;
    this.composerSig = '';
    this.selectionBox = null;
    this.init();
  }

  init() {
    const renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(this.width, this.height, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.95;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.localClippingEnabled = true;
    renderer.setClearColor(0x05070b, 1);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x05070b);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 400);
    this.camera.position.set(0, 2.4, 9.5);

    if (this.interactive) {
      const controls = new OrbitControls(this.camera, this.canvas);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.target.set(0, 1.1, 0);
      controls.minDistance = 1.2;
      controls.maxDistance = 90;
      // Left-drag orbits when nothing is gizmo-dragged, right-drag pans,
      // wheel zooms, and holding the middle mouse button (scroll wheel)
      // orbits the editor view camera. This affects only the viewport
      // navigation camera, never the project's animated camera element.
      controls.mouseButtons = {
        LEFT: THREE.MOUSE.ROTATE,
        MIDDLE: THREE.MOUSE.ROTATE,
        RIGHT: THREE.MOUSE.PAN,
      };
      controls.touches = {
        ONE: THREE.TOUCH.ROTATE,
        TWO: THREE.TOUCH.DOLLY_PAN,
      };
      // Prevent the browser from auto-scrolling on middle-click.
      this.canvas.addEventListener('mousedown', (event) => {
        if (event.button === 1) event.preventDefault();
      });
      controls.update();
      this.controls = controls;
    }

    // Fixed studio lights + environment for metal reflections.
    this.fixed = new THREE.Group();
    this.fixed.name = '__studio';
    scene.add(this.fixed);
    const hemi = new THREE.HemisphereLight(0x9fd8e8, 0x0a0f14, 0.45);
    this.fixed.add(hemi);
    const key = new THREE.DirectionalLight(0xffffff, 1.5);
    key.position.set(6, 10, 6);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 60;
    key.shadow.camera.left = -18;
    key.shadow.camera.right = 18;
    key.shadow.camera.top = 18;
    key.shadow.camera.bottom = -18;
    key.shadow.bias = -0.0005;
    this.fixed.add(key);
    const fill = new THREE.DirectionalLight(0x7fb8d8, 0.5);
    fill.position.set(-8, 4, -6);
    this.fixed.add(fill);

    const pmrem = new THREE.PMREMGenerator(renderer);
    try {
      // Studio softbox environment (Blender-style HDRI): a dark room with
      // large warm/cool emissive panels, so chrome and gold pick up long,
      // soft reflections instead of RoomEnvironment's boxy highlights.
      const envScene = new THREE.Scene();
      const room = new THREE.Mesh(
        new THREE.SphereGeometry(50, 16, 12),
        new THREE.MeshBasicMaterial({ side: THREE.BackSide, color: new THREE.Color(0.015, 0.015, 0.02) }),
      );
      envScene.add(room);
      const panel = (w, h, pos, rgb, gain) => {
        const m = new THREE.Mesh(
          new THREE.PlaneGeometry(w, h),
          new THREE.MeshBasicMaterial({ color: new THREE.Color(rgb[0] * gain, rgb[1] * gain, rgb[2] * gain), side: THREE.DoubleSide }),
        );
        m.position.set(pos[0], pos[1], pos[2]);
        m.lookAt(0, 0, 0);
        envScene.add(m);
      };
      panel(16, 9, [-16, 15, 13], [1, 0.92, 0.8], 3.6);  // warm key softbox
      panel(12, 6, [17, 7, -9], [0.6, 0.78, 1], 2.2);     // cool rim softbox
      panel(20, 3.5, [0, 22, -5], [1, 1, 1], 3.2);        // top strip
      panel(3, 16, [-22, 3, -7], [0.35, 0.75, 1], 1.8);   // blue side strip
      panel(3, 16, [22, 3, -7], [1, 0.55, 0.45], 1.5);    // rose side strip
      panel(24, 12, [0, 6, 24], [0.9, 0.95, 1], 1.35);    // frontal fill (camera-facing reflections)
      this.envTexture = pmrem.fromScene(envScene, 0.06).texture;
    } catch {
      this.envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    }
    scene.environment = this.envTexture;
    pmrem.dispose();

    // Editor helpers.
    this.helpers = new THREE.Group();
    this.helpers.name = '__helpers';
    scene.add(this.helpers);
    const grid = new THREE.GridHelper(40, 40, 0x1d4a56, 0x11262e);
    grid.position.y = -1.4;
    grid.material.opacity = 0.55;
    grid.material.transparent = true;
    this.grid = grid;
    this.helpers.add(grid);
    const axes = new THREE.AxesHelper(2.4);
    axes.position.y = -1.395;
    this.axes = axes;
    this.helpers.add(axes);

    this.selectionBox = new THREE.BoxHelper(new THREE.Object3D(), 0x22d3ee);
    this.selectionBox.visible = false;
    this.selectionBox.material.depthTest = false;
    this.selectionBox.material.transparent = true;
    this.selectionBox.renderOrder = 999;
    scene.add(this.selectionBox);

    this.animate = this.animate.bind(this);
    this.animating = true;
    requestAnimationFrame(this.animate);
  }

  animate() {
    if (!this.animating || this.destroyed) return;
    if (this.controls && this.controls.enabled) this.controls.update();
    if (this.project && this.lastSync) this.render();
    requestAnimationFrame(this.animate);
  }

  setSize(width, height) {
    this.width = Math.max(16, Math.round(width));
    this.height = Math.max(16, Math.round(height));
    const ratio = this.captureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
    this.resizeComposer();
  }

  resizeComposer() {
    if (this.composer) this.composer.setSize(this.width, this.height);
  }

  buildComposer(project) {
    const fx = project.effects || {};
    const sig = JSON.stringify({
      dof: !!fx.dof?.enabled,
      motion: !!fx.motionBlur?.enabled,
      bloom: !!fx.bloom?.enabled,
    });
    if (this.composer && sig === this.composerSig) return;
    this.composerSig = sig;
    if (this.composer) {
      this.composer.passes.forEach((p) => p.dispose?.());
      this.composer.dispose?.();
    }
    const composer = new EffectComposer(this.renderer);
    composer.setSize(this.width, this.height);
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (fx.dof?.enabled) {
      const bokeh = new BokehPass(this.scene, this.camera, {
        focus: Number(project.camera?.dof?.focus) || 10,
        aperture: Math.max(0.00001, Number(fx.dof.blur ?? 0.01) * 0.0009),
        maxblur: Math.max(0.0005, Number(fx.dof.blur ?? 0.01)),
      });
      this.bokeh = bokeh;
      composer.addPass(bokeh);
    }
    if (fx.bloom?.enabled) {
      const bloom = new UnrealBloomPass(
        new THREE.Vector2(this.width, this.height),
        Number(fx.bloom.strength ?? 0.6),
        Number(fx.bloom.radius ?? 0.6),
        Number(fx.bloom.threshold ?? 0.72),
      );
      this.bloom = bloom;
      composer.addPass(bloom);
    }
    if (fx.motionBlur?.enabled) {
      this.afterimage = new AfterimagePass(Math.min(0.82, Math.max(0.05, Number(fx.motionBlur.amount ?? 0.5) * 0.7)));
      composer.addPass(this.afterimage);
    }
    this.finalPass = new ShaderPass(FINAL_SHADER);
    composer.addPass(this.finalPass);
    composer.addPass(new OutputPass());
    this.composer = composer;
    this.resizeComposer();
  }

  // Fresh motion-blur buffer: used when capture starts/ends and when the
  // playhead jumps, so preview ghosts never bleed into exports (and vice versa).
  resetMotionBlur() {
    if (!this.composer || !this.afterimage) return;
    const idx = this.composer.passes.indexOf(this.afterimage);
    const damp = this.afterimage.uniforms?.damp?.value ?? 0.5;
    this.afterimage.dispose?.();
    const fresh = new AfterimagePass(damp);
    if (idx >= 0) this.composer.passes.splice(idx, 1, fresh);
    else this.composer.addPass(fresh);
    // The constructor sizes its targets to the window; match the composer
    // render-target size or the feedback buffer samples stretched/offset,
    // which shows up as a smeared glitch frame after every seek/capture.
    fresh.setSize(this.composer._width * this.composer._pixelRatio, this.composer._height * this.composer._pixelRatio);
    this.afterimage = fresh;
  }

  applyEffects(project) {
    const fx = project.effects || {};
    if (this.bloom) {
      // Globally tamed: legacy projects carry hot bloom values, so scale
      // strength down and never let the threshold drop into mid-tones.
      this.bloom.strength = Math.min(0.8, Number(fx.bloom?.strength ?? 0.22) * 0.45) * (fx.bloom?.enabled ? 1 : 0);
      this.bloom.radius = Math.min(0.7, Number(fx.bloom?.radius ?? 0.45));
      this.bloom.threshold = Math.max(0.78, Number(fx.bloom?.threshold ?? 0.85));
    }
    if (this.bokeh) {
      this.bokeh.uniforms.focus.value = Number(project.camera?.dof?.focus) || 10;
      this.bokeh.uniforms.aperture.value = Math.max(0.00001, Number(fx.dof?.blur ?? 0.01) * 0.0009);
      this.bokeh.uniforms.maxblur.value = Math.max(0.0005, Number(fx.dof?.blur ?? 0.01));
    }
    if (this.afterimage) this.afterimage.uniforms.damp.value = Math.min(0.82, Math.max(0.05, Number(fx.motionBlur?.amount ?? 0.5) * 0.7));
    if (!this.finalPass) return;
    const u = this.finalPass.uniforms;
    u.uChromatic.value = fx.chromatic?.enabled ? Number(fx.chromatic.amount ?? 0.0015) * 800 : 0;
    u.uVignette.value = fx.vignette?.enabled ? Number(fx.vignette.amount ?? 0.45) : 0;
    u.uGrain.value = fx.grain?.enabled ? Number(fx.grain.amount ?? 0.05) : 0;
    if (u.uOpaque) u.uOpaque.value = project.background?.type === 'transparent' ? 0 : 1;
    u.uContrast.value = fx.grade?.enabled ? Number(fx.grade.contrast ?? 1) : 1;
    u.uSaturation.value = fx.grade?.enabled ? Number(fx.grade.saturation ?? 1) : 1;
    u.uTemperature.value = fx.grade?.enabled ? Number(fx.grade.temperature ?? 0) : 0;
    u.uDistortion.value = fx.distortion?.enabled ? Number(fx.distortion.amount ?? 0.2) : 0;
    u.uFlare.value = fx.lensFlare?.enabled ? Number(fx.lensFlare.intensity ?? 0.6) : 0;
    if (fx.lensFlare?.color) u.uFlareColor.value.set(fx.lensFlare.color);
    u.uFlarePos.value.set(fx.lensFlare?.position?.[0] ?? 0.7, 1 - (fx.lensFlare?.position?.[1] ?? 0.7));
    if (u.uScanline) u.uScanline.value = fx.scanlines?.enabled ? Number(fx.scanlines.amount ?? 0.35) : 0;
    if (u.uGlitch) u.uGlitch.value = fx.glitch?.enabled ? Number(fx.glitch.amount ?? 0.5) : 0;
    if (u.uPixel) u.uPixel.value = fx.pixelate?.enabled ? Number(fx.pixelate.amount ?? 0.5) : 0;
    if (u.uKaleido) u.uKaleido.value = fx.kaleidoscope?.enabled ? Math.max(2, Math.round(Number(fx.kaleidoscope.segments ?? 6))) : 0;
    if (u.uNeon) u.uNeon.value = fx.neon?.enabled ? Number(fx.neon.amount ?? 0.6) : 0;
    if (u.uThermal) u.uThermal.value = fx.thermal?.enabled ? Number(fx.thermal.amount ?? 0.8) : 0;
    u.uResolution.value.set(this.width, this.height);
  }

  setBackground(bg) {
    if (!bg) return;
    const key = JSON.stringify({ type: bg.type, color: bg.color, color2: bg.color2, image: bg.image });
    if (key !== this.bgKey) {
      this.bgKey = key;
      if (bg.type === 'transparent') {
        this.scene.background = null;
        this.renderer.setClearAlpha(0);
      } else if (bg.type === 'image' && bg.image) {
        const cached = textureCache.get(bg.image);
        if (cached) {
          cached.then((texture) => {
            if (!texture || this.bgKey !== key) return;
            this.scene.background = texture;
            this.renderer.setClearAlpha(1);
          });
        } else {
          this.scene.background = new THREE.Color(bg.color || '#05070b');
          getTexture(bg.image).then((texture) => {
            if (!texture || this.bgKey !== key) return;
            this.scene.background = texture;
            this.renderer.setClearAlpha(1);
          });
        }
      } else {
        const canvas = document.createElement('canvas');
        canvas.width = 4;
        canvas.height = 512;
        const ctx = canvas.getContext('2d');
        const grad = ctx.createLinearGradient(0, 0, 0, 512);
        grad.addColorStop(0, bg.color2 || '#0c1a22');
        grad.addColorStop(1, bg.color || '#05070b');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 4, 512);
        const texture = new THREE.CanvasTexture(canvas);
        texture.colorSpace = THREE.SRGBColorSpace;
        this.bgTexture?.dispose?.();
        this.bgTexture = texture;
        this.scene.background = texture;
        this.renderer.setClearAlpha(1);
      }
    }
    const fog = bg.fog;
    if (fog?.enabled && bg.type !== 'transparent') {
      if (!this.scene.fog) this.scene.fog = new THREE.Fog(fog.color || bg.color || '#05070b', Number(fog.near) || 18, Number(fog.far) || 60);
      this.scene.fog.color.set(fog.color || bg.color || '#05070b');
      this.scene.fog.near = Number(fog.near) || 18;
      this.scene.fog.far = Number(fog.far) || 60;
    } else {
      this.scene.fog = null;
    }
  }

  // -------------------------------------------------------------------------
  // Node creation
  // -------------------------------------------------------------------------
  signature(obj) {
    // Only build/program-affecting fields belong here. Live fields (color,
    // emissive, metalness, roughness, reflectivity, glow amount, glow
    // direction/falloff, opacity) are applied every frame in sync() so
    // slider edits show instantly without rebuilding geometry.
    const a = obj.appearance || {};
    const t = obj.material?.texture || {};
    const textSig = obj.text ? { ...obj.text } : null;
    if (textSig) {
      delete textSig.reveal; delete textSig.splitProgress;
      if (obj.type === 'text2d') delete textSig.size; // 2D size is applied live via mesh scale
    }
    return JSON.stringify({
      type: obj.type,
      text: textSig,
      text2dGlow: obj.type === 'text2d' ? { glow: a.glow, emissive: a.emissive, color: a.color } : null,
      image: obj.image || null,
      video: obj.video ? { src: obj.video.src, loop: obj.video.loop, muted: obj.video.muted } : null,
      shape: obj.shape || null,
      model: obj.model ? { src: obj.model.src || null, depth: obj.model.depth ?? null, bevel: obj.model.bevel ?? null } : null,
      particles: obj.particles || null,
      light: obj.light || null,
      materialPreset: obj.material?.preset || null,
      texture: {
        src: t.src || null, normalMap: t.normalMap || null, roughnessMap: t.roughnessMap || null, bumpMap: t.bumpMap || null,
        repeat: t.repeat || null, offset: t.offset || null, rotation: t.rotation || 0,
        wrapS: t.wrapS || null, wrapT: t.wrapT || null, filtering: t.filtering || null, bumpScale: t.bumpScale ?? null,
      },
      buildAppearance: {
        blendMode: a.blendMode || 'normal', side: a.side || 'front', unlit: Boolean(a.unlit),
        clearcoat: Number(a.clearcoat) || 0,
        shader: a.shader || null,
        glowMode: a.glowMode && a.glowMode !== 'all' ? a.glowMode : null,
      },
      tail: obj.fx?.tail?.enabled ? { type: obj.fx.tail.type, count: obj.fx.tail.count } : null,
      glare: obj.fx?.glare?.enabled ? 'halo' : null,
    });
  }

  createNode(obj) {
    const root = new THREE.Group();
    root.name = obj.id;
    root.userData.vid = obj.id;
    const node = { id: obj.id, root, obj, sig: this.signature(obj), meshes: [], materials: [], assets: [], textures: [], pending: false, parentId: 'ROOT' };
    this.scene.add(root);
    try {
      switch (obj.type) {
        case 'text3d': this.buildText3D(obj, node); break;
        case 'text2d': this.buildText2D(obj, node); break;
        case 'shape': this.buildShape(obj, node); break;
        case 'image': this.buildImage(obj, node); break;
        case 'video': this.buildVideo(obj, node); break;
        case 'model': this.buildModel(obj, node); break;
        case 'particles': this.buildParticles(obj, node); break;
        case 'light': this.buildLight(obj, node); break;
        case 'group':
        default: break;
      }
    } catch (error) {
      console.warn('[runtime] build failed', obj.type, error);
    }
    try { this.buildTail(obj, node); } catch (error) { console.warn('[runtime] tail build failed', error); }
    try { this.buildGlare(obj, node); } catch (error) { console.warn('[runtime] glare build failed', error); }
    return node;
  }

  baseMaterial(obj, unlit = false) {
    const a = obj.appearance || {};
    const common = {
      color: new THREE.Color(a.color || '#dce8f2'),
      transparent: (a.opacity ?? 1) < 1 || a.blendMode === 'additive',
      opacity: Math.max(0, Math.min(1, a.opacity ?? 1)),
      side: a.side === 'double' ? THREE.DoubleSide : a.side === 'back' ? THREE.BackSide : THREE.FrontSide,
      depthWrite: a.blendMode === 'additive' ? false : true,
      blending: a.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
    };
    const wantsGlowShader = a.glowMode && a.glowMode !== 'all';
    if ((unlit || a.unlit) && !wantsGlowShader) return new THREE.MeshBasicMaterial(common);
    const clearcoat = Math.max(0, Math.min(1, Number(a.clearcoat) || 0));
    const mat = clearcoat > 0 ? new THREE.MeshPhysicalMaterial({
      ...common,
      metalness: Math.max(0, Math.min(1, a.metalness ?? 0.35)),
      roughness: Math.max(0.01, Math.min(1, a.roughness ?? 0.32)),
      emissive: new THREE.Color(a.emissive || '#000000'),
      emissiveIntensity: Math.max(0, a.emissiveIntensity ?? 1),
      envMapIntensity: Math.min(1.4, Math.max(0, Number(a.reflectivity ?? 0.6) * 0.55)),
      clearcoat,
      clearcoatRoughness: Math.max(0, Math.min(1, Number(a.clearcoatRoughness ?? 0.25))),
    }) : new THREE.MeshStandardMaterial({
      ...common,
      metalness: Math.max(0, Math.min(1, a.metalness ?? 0.35)),
      roughness: Math.max(0.01, Math.min(1, a.roughness ?? 0.32)),
      emissive: new THREE.Color(a.emissive || '#000000'),
      emissiveIntensity: Math.max(0, a.emissiveIntensity ?? 1),
      envMapIntensity: Math.min(1.4, Math.max(0, Number(a.reflectivity ?? 0.6) * 0.55)),
    });
    if (a.shader && ['iridescent', 'lava', 'plasma', 'brushed', 'carbon', 'cinematic'].includes(a.shader)) {
      this.applyPremiumShader(mat, a.shader);
    } else if (a.glowMode && a.glowMode !== 'all') {
      this.applyGlowShader(mat, a.glowMode);
    }
    return mat;
  }

  // Premium GLSL looks injected into MeshStandardMaterial: fresnel
  // iridescence, molten lava pulse, energy plasma, plus physically-flavoured
  // brushed metal (per-streak roughness variation) and carbon weave (tow
  // shading + split roughness), all by object-space position so they move
  // with the surface. uTime is driven from sync().
  applyPremiumShader(mat, kind) {
    mat.userData.premiumShader = kind;
    mat.userData.uTime = { value: 0 };
    const roughSnippets = {
      brushed: `
        float brHash = fract(sin(dot(vec2(floor(vObjPos.x * 3.0), floor(vObjPos.y * 240.0)), vec2(12.9898, 78.233))) * 43758.5453);
        float brHash2 = fract(sin(dot(vec2(floor(vObjPos.x * 9.0 + 40.0), floor(vObjPos.y * 60.0)), vec2(26.651, 41.311))) * 28001.8384);
        roughnessFactor = clamp(roughnessFactor + (brHash - 0.5) * 0.3 + (brHash2 - 0.5) * 0.14, 0.05, 1.0);`,
      carbon: `
        vec2 cbCell = floor(vObjPos.xy * 26.0);
        float cbChk = mod(cbCell.x + cbCell.y, 2.0);
        float cbTow = cbChk > 0.5 ? sin(fract(vObjPos.y * 26.0) * 3.14159) : sin(fract(vObjPos.x * 26.0) * 3.14159);
        roughnessFactor = clamp(roughnessFactor * (0.72 + 0.55 * (1.0 - cbTow)), 0.08, 1.0);`,
    };
    const diffuseSnippets = {
      carbon: `
        vec2 cwCell = floor(vObjPos.xy * 26.0);
        float cwChk = mod(cwCell.x + cwCell.y, 2.0);
        float cwTow = cwChk > 0.5 ? sin(fract(vObjPos.y * 26.0) * 3.14159) : sin(fract(vObjPos.x * 26.0) * 3.14159);
        diffuseColor.rgb *= 0.5 + 0.85 * cwTow;`,
    };
    const snippets = {
      iridescent: `
        float fresPow = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 2.2);
        vec3 rainbow = 0.5 + 0.5 * cos(6.28318 * (fresPow * 1.6 + vec3(0.0, 0.33, 0.67) + uTime * 0.04));
        totalEmissiveRadiance += rainbow * fresPow * 1.35;`,
      lava: `
        float lavaWave = 0.5 + 0.5 * sin(vObjPos.x * 6.0 + sin(vObjPos.y * 5.0 + uTime * 0.7) * 2.0 + uTime * 0.9);
        float lavaWave2 = 0.5 + 0.5 * sin(vObjPos.z * 7.0 - uTime * 0.6 + vObjPos.x * 3.0);
        totalEmissiveRadiance += vec3(1.0, 0.30, 0.04) * lavaWave * lavaWave2 * 0.95;`,
      plasma: `
        float pw = sin(vObjPos.x * 4.0 + uTime * 2.0) * sin(vObjPos.y * 3.0 - uTime * 1.6) * sin(vObjPos.z * 4.0 + uTime * 1.2);
        vec3 plasmaCol = 0.5 + 0.5 * cos(6.28318 * (pw * 0.35 + vec3(0.0, 0.33, 0.67) + uTime * 0.08));
        totalEmissiveRadiance += plasmaCol * (0.55 + 0.45 * pw) * 1.15;`,
      brushed: `
        float brFres = pow(1.0 - clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        totalEmissiveRadiance += vec3(0.32, 0.4, 0.48) * brFres * 0.05;`,
      cinematic: `
        float ciDot = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
        float ciFres = pow(1.0 - ciDot, 2.6);
        totalEmissiveRadiance += vec3(1.0, 0.72, 0.42) * ciFres * 0.13 + vec3(0.28, 0.44, 0.66) * pow(ciDot, 3.0) * 0.045;`,
    };
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = mat.userData.uTime;
      shader.vertexShader = 'varying vec3 vObjPos;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvObjPos = position;',
      );
      let frag = 'varying vec3 vObjPos;\nuniform float uTime;\n' + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>\n${snippets[kind] || ''}`,
      );
      if (roughSnippets[kind]) {
        frag = frag.replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>\n${roughSnippets[kind]}`,
        );
      }
      if (diffuseSnippets[kind]) {
        frag = frag.replace(
          '#include <color_fragment>',
          `#include <color_fragment>\n${diffuseSnippets[kind]}`,
        );
      }
      shader.fragmentShader = frag;
    };
    mat.customProgramCacheKey = () => `premium-${kind}-v2`;
    mat.needsUpdate = true;
  }

  // Directional glow: emissive weighted by how much each face points
  // toward the camera (facing) or along a chosen world direction.
  applyGlowShader(mat, mode) {
    mat.userData.glowUniforms = {
      uGlowMode: { value: mode === 'directional' ? 2 : 1 },
      uGlowDirView: { value: new THREE.Vector3(0, 1, 0) },
      uGlowColor: { value: new THREE.Color('#22d3ee') },
      uGlowStrength: { value: 0 },
      uGlowSharp: { value: 2.5 },
    };
    const uniforms = mat.userData.glowUniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = 'uniform float uGlowMode;\nuniform vec3 uGlowDirView;\nuniform vec3 uGlowColor;\nuniform float uGlowStrength;\nuniform float uGlowSharp;\n'
        + shader.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          {
            vec3 gNormal = normalize(normal);
            float gAlign = 1.0;
            if (uGlowMode > 1.5) {
              gAlign = pow(clamp(dot(gNormal, normalize(uGlowDirView)), 0.0, 1.0), uGlowSharp);
            } else if (uGlowMode > 0.5) {
              gAlign = pow(clamp(dot(gNormal, normalize(vViewPosition)), 0.0, 1.0), uGlowSharp);
            }
            totalEmissiveRadiance += uGlowColor * uGlowStrength * gAlign;
          }`,
        );
    };
    mat.customProgramCacheKey = () => 'glowdir-v1';
    mat.needsUpdate = true;
  }

  applyTexture(material, obj, slot = 'map') {
    const t = obj.material?.texture || {};
    const url = slot === 'map' ? t.src
      : slot === 'normalMap' ? t.normalMap
      : slot === 'roughnessMap' ? t.roughnessMap
      : t.bumpMap;
    if (!url) return;
    const apply = (base) => {
      if (!base) return;
      const map = cloneTexture(base);
      // Data maps (normal/roughness/bump) must stay linear - only the
      // albedo map is sRGB. Wrong colorspace here washes out light response.
      map.colorSpace = slot === 'map' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      map.wrapS = t.wrapS === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      map.wrapT = t.wrapT === 'clamp' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
      map.repeat.set(Number(t.repeat?.[0]) || 1, Number(t.repeat?.[1]) || 1);
      map.offset.set(Number(t.offset?.[0]) || 0, Number(t.offset?.[1]) || 0);
      map.rotation = Number(t.rotation) || 0;
      map.center.set(0.5, 0.5);
      const filter = t.filtering === 'nearest' ? THREE.NearestFilter : THREE.LinearFilter;
      map.magFilter = filter;
      map.minFilter = filter === THREE.NearestFilter ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
      map.needsUpdate = true;
      material[slot] = map;
      if (slot === 'map') {
        material.color.set('#ffffff');
        if (t.animate) material.userData.texSpeed = Number(t.speed) || 0.03;
      }
      material.needsUpdate = true;
    };
    const cached = textureCache.get(url);
    if (cached) cached.then(apply).catch(() => {});
    else getTexture(url).then(apply).catch(() => {});
  }

  addOutline(mesh, geometry, obj) {
    if (!obj.text?.outline && !(Number(obj.appearance?.glow) > 0.8 && obj.type === 'text3d')) return;
    const outlineMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(obj.text?.outlineColor || '#000000'), side: THREE.BackSide });
    const outline = new THREE.Mesh(geometry, outlineMaterial);
    outline.scale.setScalar(1 + Math.max(0.01, Number(obj.text?.outline) || 0.02) * 2);
    mesh.add(outline);
  }

  buildText3D(obj, node) {
    const fontUrl = fontUrlFor(obj.text?.font);
    const url = fontUrl;
    const build = (font) => {
      if (this.destroyed) return;
      if (!font) {
        node.pending = true;
        return;
      }
      node.pending = false;
      const text = obj.text || {};
      const content = String(text.content ?? 'TITLE');
      const size = Math.max(0.02, Number(text.size) || 1);
      const depth = Math.max(0.005, Number(text.extrude ?? 0.2));
      const bevel = Math.max(0, Number(text.bevel ?? 0.02));
      const bevelSize = Math.max(0, Number(text.bevelSize ?? bevel * 0.6));
      const group = new THREE.Group();
      const splitMode = text.splitMode || 'none';
      const tokens = splitMode === 'letter' ? content.split('') : splitMode === 'word' ? content.split(/(\s+)/) : [content];
      const mat = this.baseMaterial(obj);
      node.materials.push(mat);
      this.applyTexture(mat, obj, 'map');
      this.applyTexture(mat, obj, 'normalMap');
      this.applyTexture(mat, obj, 'roughnessMap');
      this.applyTexture(mat, obj, 'bumpMap');

      const makeGeo = (value) => {
        const geometry = new TextGeometry(value || ' ', {
          font,
          size,
          height: depth,
          curveSegments: 6,
          bevelEnabled: bevel > 0,
          bevelThickness: bevel,
          bevelSize,
          bevelSegments: Math.max(1, Math.min(5, Number(text.bevelSegments) || 2)),
        });
        geometry.computeBoundingBox();
        const bb = geometry.boundingBox;
        geometry.userData.width = bb.max.x - bb.min.x;
        geometry.userData.height = bb.max.y - bb.min.y;
        geometry.translate(-(bb.max.x + bb.min.x) / 2, -(bb.max.y + bb.min.y) / 2, -(bb.max.z + bb.min.z) / 2);
        return geometry;
      };

      const spacing = Number(text.letterSpacing) || 0;
      if (splitMode === 'none' || tokens.length === 1) {
        const geometry = makeGeo(content);
        const mesh = new THREE.Mesh(geometry, mat);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Number(text.reveal) < 0.999) {
          const w = geometry.userData.width || size * content.length * 0.6;
          // Reuse the same material (cloning would drop shader injections).
          mat.clippingPlanes = [new THREE.Plane(new THREE.Vector3(-1, 0, 0), -w / 2 + w * Math.max(0, Math.min(1, Number(text.reveal))))];
          mat.needsUpdate = true;
        }
        node.width = geometry.userData.width;
        this.addOutline(mesh, geometry, obj);
        group.add(mesh);
        node.meshes.push(mesh);
      } else {
        let cursor = 0;
        const geos = [];
        for (const token of tokens) {
          if (!token) continue;
          const geometry = makeGeo(token);
          geos.push({ geometry, token, width: geometry.userData.width || size * 0.6 });
        }
        const total = geos.reduce((sum, g) => sum + g.width + spacing * size, 0) - spacing * size;
        cursor = -total / 2;
        geos.forEach((g, index) => {
          const mesh = new THREE.Mesh(g.geometry, mat);
          mesh.castShadow = true;
          mesh.position.x = cursor + g.width / 2;
          cursor += g.width + spacing * size;
          mesh.userData.baseX = mesh.position.x;
          mesh.userData.index = index;
          const angle = (index / Math.max(1, geos.length)) * Math.PI * 2;
          mesh.userData.dir = [Math.cos(angle) * 0.9 + (index % 2 ? 0.25 : -0.25), Math.sin(angle) * 0.6, ((index * 37) % 10) / 10 - 0.5];
          group.add(mesh);
          node.meshes.push(mesh);
        });
        node.width = total;
        node.splitTokenCount = geos.length;
      }
      // Optional auto-fit: shrink (never grow) the text group so its width
      // fits text.fitWidth - replaced titles stay on their plate instead of
      // overflowing onto neighboring hardware.
      const fitW = Number(text.fitWidth) || 0;
      if (fitW > 0 && node.width > fitW) group.scale.x = fitW / node.width;
      node.textHeight = node.splitTokenCount ? (group.children[0]?.geometry?.userData?.height || 0) : (group.children[0]?.geometry?.userData?.height || 0);
      node.textGroup = group;
      group.userData.size = size;
      node.root.add(group);
    };
    const cached = fontCache.get(url);
    if (cached) cached.then(build); else getFont(url).then(build);
  }

  drawTextCanvas(obj) {
    const text = obj.text || {};
    const content = String(text.content ?? 'TITLE');
    const scale = 120;
    const fontFamily = text.font && !FONT_OPTIONS_3D.some((f) => f.id === text.font) ? text.font : 'Bahnschrift, Segoe UI, sans-serif';
    const weight = Number(text.weight) || 700;
    const fontPx = scale;
    const letterSpacing = (Number(text.letterSpacing) || 0) * fontPx;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    const font = `${weight} ${fontPx}px ${fontFamily}, "Segoe UI", Arial`;
    ctx.font = font;
    const chars = [...content];
    let width = 0;
    for (const ch of chars) width += ctx.measureText(ch).width + letterSpacing;
    width = Math.max(fontPx, width - letterSpacing);
    const glowAmt = Math.max(0, Number(obj.appearance?.glow) || 0);
    const padding = Math.round(fontPx * 0.32) + Math.round(glowAmt * fontPx * 0.16);
    canvas.width = Math.ceil(width + padding * 2);
    canvas.height = Math.ceil(fontPx * 1.6);
    const c2 = canvas.getContext('2d');
    c2.font = font;
    c2.textAlign = 'left';
    c2.textBaseline = 'middle';
    c2.clearRect(0, 0, canvas.width, canvas.height);
    let fillStyle = '#ffffff';
    if (text.gradient?.enabled) {
      const grad = c2.createLinearGradient(0, 0, canvas.width, canvas.height);
      grad.addColorStop(0, text.gradient.from || '#ffffff');
      grad.addColorStop(1, text.gradient.to || '#9fd8e8');
      fillStyle = grad;
    }
    if (Number(text.outline) > 0) {
      c2.lineWidth = Math.max(1, Number(text.outline) * fontPx * 0.12);
      c2.strokeStyle = text.outlineColor || '#000000';
      c2.strokeText(content, padding, canvas.height / 2);
    }
    c2.fillStyle = fillStyle;
    if (glowAmt > 0.01) {
      const glowColor = obj.appearance?.emissive && obj.appearance.emissive !== '#000000'
        ? obj.appearance.emissive
        : (obj.appearance?.color || '#ffffff');
      c2.shadowColor = glowColor;
      c2.shadowBlur = glowAmt * fontPx * 0.22;
      c2.shadowOffsetX = 0;
      c2.shadowOffsetY = 0;
    }
    if (letterSpacing > 0.5) {
      let x = padding;
      for (const ch of chars) {
        c2.fillText(ch, x, canvas.height / 2);
        x += c2.measureText(ch).width + letterSpacing;
      }
    } else {
      c2.fillText(content, padding, canvas.height / 2);
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    return { texture, aspect: canvas.width / canvas.height, canvas };
  }

  buildText2D(obj, node) {
    const { texture, aspect } = this.drawTextCanvas(obj);
    const height = 1;
    const geometry = new THREE.PlaneGeometry(height * aspect, height);
    const mat = new THREE.MeshBasicMaterial({
      map: texture,
      transparent: true,
      opacity: Math.max(0, Math.min(1, obj.appearance?.opacity ?? 1)),
      color: new THREE.Color(obj.appearance?.color || '#ffffff'),
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: obj.appearance?.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.userData.baseHeight = height;
    mesh.userData.aspect = aspect;
    node.meshes.push(mesh);
    node.materials.push(mat);
    node.texture = texture;
    node.width = aspect;
    node.textGroup = mesh;
    node.root.add(mesh);
  }

  buildShape(obj, node) {
    const kind = obj.shape?.kind || 'cube';
    const seg = Math.max(4, Math.min(96, Number(obj.shape?.radialSegments) || 48));
    let geometry;
    let inner = null;
    switch (kind) {
      case 'sphere': geometry = new THREE.SphereGeometry(0.62, seg, Math.max(8, seg / 2)); break;
      case 'cylinder': geometry = new THREE.CylinderGeometry(0.5, 0.5, 1.1, seg); break;
      case 'cone': geometry = new THREE.ConeGeometry(0.6, 1.2, seg, 1, Boolean(obj.shape?.openEnded)); break;
      case 'torus': geometry = new THREE.TorusGeometry(0.55, 0.2, 24, seg); break;
      case 'torusKnot': geometry = new THREE.TorusKnotGeometry(0.48, 0.16, Math.max(64, seg * 2), 16); break;
      case 'plane': geometry = new THREE.PlaneGeometry(1, 1, 1, 1); break;
      case 'ring': geometry = new THREE.RingGeometry(0.32, 0.62, seg); break;
      case 'capsule': geometry = new THREE.CapsuleGeometry(0.35, 0.55, 8, 18); break;
      case 'star': {
        // Five-point star, extruded with a small bevel (unit ~1 across).
        const star = new THREE.Shape();
        const spikes = 5;
        const outer = 0.55; const inner = 0.24;
        for (let i = 0; i < spikes * 2; i++) {
          const r = i % 2 === 0 ? outer : inner;
          const a = (i / (spikes * 2)) * Math.PI * 2 - Math.PI / 2;
          const px = Math.cos(a) * r; const py = Math.sin(a) * r;
          if (i === 0) star.moveTo(px, py); else star.lineTo(px, py);
        }
        star.closePath();
        geometry = new THREE.ExtrudeGeometry(star, {
          depth: 0.3, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.045, bevelSegments: 1, curveSegments: 4,
        });
        geometry.center();
        break;
      }
      case 'tetra': geometry = new THREE.TetrahedronGeometry(0.7, 0); break;
      case 'octa': geometry = new THREE.OctahedronGeometry(0.68, 0); break;
      case 'icosa': geometry = new THREE.IcosahedronGeometry(0.68, 1); break;
      case 'speaker': {
        geometry = new THREE.BoxGeometry(1, 1, 1);
        inner = new THREE.Group();
        const cabinet = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.1, 0.9), this.baseMaterial({ ...obj, appearance: { ...obj.appearance, color: '#0b0f14', metalness: 0.4, roughness: 0.6 } }));
        cabinet.position.y = 1.05;
        cabinet.castShadow = true;
        inner.add(cabinet);
        for (const y of [0.7, 1.5]) {
          const driver = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.34, 0.12, 32), this.baseMaterial(obj));
          driver.rotation.x = Math.PI / 2;
          driver.position.set(0, y, 0.48);
          inner.add(driver);
        }
        break;
      }
      default: geometry = new THREE.BoxGeometry(1, 1, 1);
    }
    if (kind === 'speaker') {
      node.root.add(inner);
      node.meshes.push(inner);
      return;
    }
    const mat = this.baseMaterial(obj);
    if (obj.shape?.wireframe) {
      mat.wireframe = true;
      mat.needsUpdate = true;
    }
    this.applyTexture(mat, obj, 'map');
    this.applyTexture(mat, obj, 'normalMap');
    this.applyTexture(mat, obj, 'bumpMap');
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    node.meshes.push(mesh);
    node.materials.push(mat);
    node.root.add(mesh);
  }

  buildImage(obj, node) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: Math.max(0, Math.min(1, obj.appearance?.opacity ?? 1)),
      color: new THREE.Color(obj.appearance?.color || '#ffffff'),
      side: obj.appearance?.side === 'double' ? THREE.DoubleSide : THREE.FrontSide,
      depthWrite: false,
      blending: obj.appearance?.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    node.meshes.push(mesh);
    node.materials.push(mat);
    node.texture = null;
    node.root.add(mesh);
    const src = obj.image?.src;
    if (src) {
      getTexture(src).then((baseTexture) => {
        if (!baseTexture || this.destroyed) return;
        const texture = cloneTexture(baseTexture) || baseTexture;
        mat.map = texture;
        mat.needsUpdate = true;
        const aspect = (texture.image?.width || 16) / (texture.image?.height || 9);
        mesh.userData.aspect = aspect;
        mesh.userData.fit = obj.image?.fit || 'contain';
        // Fit modes + crop via UV repeat/offset on a private texture copy.
        const frameAR = Math.max(0.05, (Number(obj.transform?.scale?.[0]) || 1) / Math.max(0.001, Number(obj.transform?.scale?.[1]) || 1));
        let repX = 1; let repY = 1; let offX = 0; let offY = 0;
        if (mesh.userData.fit === 'cover') {
          if (aspect > frameAR) { repX = frameAR / aspect; offX = (1 - repX) / 2; }
          else { repY = aspect / frameAR; offY = (1 - repY) / 2; }
        }
        const crop = obj.image?.crop || {};
        const cw = Math.max(0.01, Math.min(1, Number(crop.w ?? 1)));
        const ch = Math.max(0.01, Math.min(1, Number(crop.h ?? 1)));
        const cx = Math.max(0, Math.min(1, Number(crop.x ?? 0)));
        const cy = Math.max(0, Math.min(1, Number(crop.y ?? 0)));
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
        texture.repeat.set(repX * cw, repY * ch);
        texture.offset.set(offX + cx * repX, offY + (1 - cy - ch) * repY);
        texture.needsUpdate = true;
        this.rebuildFlag = true;
      });
    }
  }

  buildVideo(obj, node) {
    const geometry = new THREE.PlaneGeometry(1, 1);
    const mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: Math.max(0, Math.min(1, obj.appearance?.opacity ?? 1)),
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geometry, mat);
    node.meshes.push(mesh);
    node.materials.push(mat);
    node.root.add(mesh);
    if (obj.video?.src) {
      const entry = getVideo(obj.video.src);
      if (entry) {
        mat.map = entry.texture;
        mat.needsUpdate = true;
        node.video = entry.el;
        mesh.userData.aspect = 16 / 9;
      }
    }
  }

  buildModel(obj, node) {
    const wrapper = new THREE.Group();
    node.root.add(wrapper);
    node.meshes.push(wrapper);
    // A flat textured plane (single quad, zero thickness, likely transparent)
    // gets a solid beveled body: a dark extruded backing plate behind the
    // artwork so it reads as a real object from any camera angle. The plate
    // lives in wrapper space (model already normalized to 1.6 wide there);
    // depth/bevel are wrapper-space units, so the object's own scale
    // (e.g. 7.4) turns depth 0.045 into ~0.33 world units of thickness.
    const addBackingPlate = (w, h, frontZ) => {
      const depth = Math.max(0.005, Number(obj.model?.depth ?? 0.045));
      const bevel = Math.max(0, Number(obj.model?.bevel ?? 0.018));
      const shape = new THREE.Shape();
      const x = -w / 2; const y = -h / 2;
      const r = Math.min(bevel, w / 2 - 0.001, h / 2 - 0.001);
      shape.moveTo(x + r, y);
      shape.lineTo(x + w - r, y); shape.quadraticCurveTo(x + w, y, x + w, y + r);
      shape.lineTo(x + w, y + h - r); shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      shape.lineTo(x + r, y + h); shape.quadraticCurveTo(x, y + h, x, y + h - r);
      shape.lineTo(x, y + r); shape.quadraticCurveTo(x, y, x + r, y);
      const geo = new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: bevel > 0.001,
        bevelThickness: bevel * 0.7,
        bevelSize: bevel * 0.7,
        bevelSegments: 2,
        curveSegments: 6,
      });
      const mat = new THREE.MeshStandardMaterial({
        color: new THREE.Color('#141a21'),
        metalness: 0.88,
        roughness: 0.34,
        envMapIntensity: 0.7,
      });
      const plate = new THREE.Mesh(geo, mat);
      plate.position.z = frontZ - depth - bevel * 0.7 - 0.001;
      plate.castShadow = true;
      plate.receiveShadow = true;
      wrapper.add(plate);
    };
    const apply = (gltf) => {
      if (!gltf || this.destroyed) return;
      const model = gltf.scene.clone(true);
      const box = new THREE.Box3().setFromObject(model);
      const size = new THREE.Vector3();
      const center = new THREE.Vector3();
      box.getSize(size);
      box.getCenter(center);
      const max = Math.max(size.x, size.y, size.z) || 1;
      const scale = 1.6 / max;
      model.position.sub(center.multiplyScalar(1));
      model.scale.setScalar(scale);
      model.traverse((child) => {
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          if (child.material) {
            const mats = Array.isArray(child.material) ? child.material : [child.material];
            child.material = mats.map((m) => {
              const copy = m.clone();
              if (copy.metalness !== undefined) copy.metalness = Math.max(0, Math.min(1, obj.appearance?.metalness ?? copy.metalness));
              if (copy.roughness !== undefined) copy.roughness = Math.max(0.02, Math.min(1, obj.appearance?.roughness ?? copy.roughness));
              copy.envMapIntensity = 0.6;
              if (obj.appearance?.emissive && copy.emissive) {
                copy.emissive = new THREE.Color(obj.appearance.emissive);
                copy.emissiveIntensity = Number(obj.appearance.emissiveIntensity) || 0.2;
              }
              return copy;
            });
            if (child.material.length === 1) child.material = child.material[0];
          }
        }
      });
      wrapper.add(model);
      // Flat single-quad artwork (z-thickness ~0) gets a beveled backing body
      // sized to the normalized model bounds in wrapper space.
      if (size.z < 0.02 * max) {
        const localBox = new THREE.Box3().setFromObject(model);
        const localSize = new THREE.Vector3();
        localBox.getSize(localSize);
        addBackingPlate(localSize.x, localSize.y, localBox.min.z);
      }
    };
    if (obj.model?.src) {
      const cached = modelCache.get(obj.model.src);
      if (cached) cached.then(apply); else getModel(obj.model.src).then(apply);
    }
  }

  // Trail FX: deterministic particles spawned along the object's past
  // positions (sampled through the same animation/physics state), so the
  // trail renders identically in preview and export.
  buildTail(obj, node) {
    const tail = obj.fx?.tail;
    if (!tail?.enabled) return;
    const count = Math.max(8, Math.min(600, Math.round(Number(tail.count) || 90)));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(new Float32Array(count), 1));
    geometry.setAttribute('aScale', new THREE.BufferAttribute(new Float32Array(count), 1));
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uOpacity: { value: Math.max(0, Math.min(1, Number(tail.opacity ?? 0.9))) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      transparent: true,
      depthWrite: false,
      blending: tail.type === 'smoke' ? THREE.NormalBlending : THREE.AdditiveBlending,
      vertexShader: `
        attribute vec3 aColor; attribute float aAlpha; attribute float aScale;
        uniform float uPixelRatio;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vColor = aColor; vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aScale * uPixelRatio * (320.0 / max(0.15, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          float a = smoothstep(0.5, 0.1, d) * vAlpha * uOpacity;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vColor, a);
        }
      `,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    points.renderOrder = 8;
    points.name = `${obj.id}__tail`;
    this.scene.add(points);
    node.tailPoints = points;
    node.tailCount = count;
  }

  updateTail(node, obj, time, analysis) {
    const points = node.tailPoints;
    const tail = obj.fx?.tail;
    if (!points || !tail?.enabled) return;
    const count = node.tailCount || 90;
    const length = Math.max(0.05, Number(tail.length) || 1.2);
    const spread = Math.max(0, Number(tail.spread) || 0.12);
    const baseSize = Math.max(0.005, Number(tail.size) || 0.06);
    const type = tail.type || 'fairy';
    points.material.uniforms.uOpacity.value = Math.max(0, Math.min(1, Number(tail.opacity ?? 0.9)));
    points.material.uniforms.uPixelRatio.value = this.captureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    const posAttr = points.geometry.getAttribute('position');
    const colAttr = points.geometry.getAttribute('aColor');
    const alphaAttr = points.geometry.getAttribute('aAlpha');
    const scaleAttr = points.geometry.getAttribute('aScale');
    const c1 = new THREE.Color(tail.color || '#f5c95c');
    const c2 = new THREE.Color(tail.color2 || '#22d3ee');
    const tmpColor = new THREE.Color();
    const visible = obj.visible !== false;
    for (let i = 0; i < count; i++) {
      const frac = count === 1 ? 0 : i / (count - 1);
      const age = frac * length;
      const spawnT = time - age;
      const h1 = fract(Math.sin(i * 127.1 + 311.7) * 43758.5453);
      const h2 = fract(Math.sin(i * 269.5 + 183.3) * 28001.8384);
      let x = 0; let y = -50; let z = 0; let alpha = 0; let sizeMul = 1;
      if (visible && spawnT >= 0) {
        const st = computeObjectState(obj, spawnT, analysis);
        x = st.position[0] + (h1 - 0.5) * 2 * spread * (0.4 + frac);
        y = st.position[1] + (h2 - 0.5) * 2 * spread * (0.4 + frac);
        z = st.position[2] + (fract(h1 * 7.31) - 0.5) * 2 * spread * (0.4 + frac);
        if (type === 'fairy') {
          y += age * 0.35;
          x += Math.sin(age * 5 + h1 * 20) * 0.05;
          sizeMul = (1 - frac * 0.5) * (0.7 + h1 * 0.6);
          alpha = (1 - frac) * (0.55 + 0.45 * Math.sin(time * 9 + h1 * 30));
        } else if (type === 'magic') {
          const ang = age * 7 + h1 * 6.28;
          const r = spread * (0.4 + frac * 2.4);
          x += Math.cos(ang) * r;
          z += Math.sin(ang) * r;
          y += age * 0.15;
          sizeMul = (1 - frac * 0.35) * (0.7 + h2 * 0.6);
          alpha = (1 - frac) * 0.95;
        } else if (type === 'smoke') {
          y += age * 0.55;
          x += age * 0.18;
          sizeMul = (0.5 + frac * 2.6) * (0.8 + h1 * 0.5);
          alpha = (1 - frac) * 0.5;
        } else {
          // asteroid: hot debris that falls away under gravity
          y -= age * age * 2.3;
          x += (h1 - 0.5) * age * 0.9;
          z += (h2 - 0.5) * age * 0.9;
          sizeMul = (1 - frac * 0.6) * (0.6 + h2 * 0.8);
          alpha = (1 - frac) * (0.7 + 0.3 * Math.sin(time * 13 + h1 * 40));
        }
      }
      posAttr.setXYZ(i, x, y, z);
      tmpColor.copy(c1).lerp(c2, frac);
      colAttr.setXYZ(i, tmpColor.r, tmpColor.g, tmpColor.b);
      alphaAttr.setX(i, Math.max(0, Math.min(1, alpha)));
      scaleAttr.setX(i, baseSize * sizeMul * 3.2);
    }
    posAttr.needsUpdate = true;
    colAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    scaleAttr.needsUpdate = true;
  }

  // Per-element glare: an additive halo sprite riding on the element.
  glareTexture() {
    if (this._glareTex) return this._glareTex;
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size; canvas.height = size;
    const ctx = canvas.getContext('2d');
    const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.22, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.55, 'rgba(255,255,255,0.16)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
    // horizontal streak for a lens-flare feel
    const streak = ctx.createLinearGradient(0, size / 2 - 2, 0, size / 2 + 2);
    streak.addColorStop(0, 'rgba(255,255,255,0)');
    streak.addColorStop(0.5, 'rgba(255,255,255,0.5)');
    streak.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = streak;
    ctx.fillRect(0, size / 2 - 2, size, 4);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    this._glareTex = tex;
    return tex;
  }

  buildGlare(obj, node) {
    const glare = obj.fx?.glare;
    if (!glare?.enabled) return;
    const material = new THREE.SpriteMaterial({
      map: this.glareTexture(),
      color: new THREE.Color(glare.color || '#ffffff'),
      transparent: true,
      opacity: Math.max(0, Math.min(1, Number(glare.intensity ?? 0.65))),
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    });
    const sprite = new THREE.Sprite(material);
    const size = Math.max(0.05, Number(glare.size) || 2.4);
    sprite.scale.set(size, size, 1);
    sprite.position.set(Number(glare.offset?.[0]) || 0, Number(glare.offset?.[1]) || 0, 0);
    sprite.renderOrder = 9;
    node.root.add(sprite);
    node.glare = sprite;
  }

  // Occlusion fade for glare: samples five rays from the camera across the
  // halo and fades it out for (rays blocked by) geometry in front of the
  // element — light from behind a wall does not reach the camera.
  glareOcclusionFade(node) {
    if (!this.camera || !node.root) return 1;
    if (!this._occBoxes) {
      this._occBoxes = new Map();
      for (const [id, n] of this.nodes) {
        if (!n.root.visible) continue;
        try {
          const box = new THREE.Box3().setFromObject(n.root);
          if (!box.isEmpty()) this._occBoxes.set(id, box);
        } catch { /* ignore */ }
      }
    }
    if (!this._occBoxes.size) return 1;
    const center = node.root.getWorldPosition(new THREE.Vector3());
    const camPos = this.camera.position;
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const r = Math.max(0.05, (node.glare?.scale.x || 2) * 0.26);
    const samples = [
      center,
      center.clone().addScaledVector(right, r),
      center.clone().addScaledVector(right, -r),
      center.clone().addScaledVector(up, r),
      center.clone().addScaledVector(up, -r),
    ];
    if (!this._occRay) this._occRay = new THREE.Ray();
    const tmpCenter = new THREE.Vector3();
    let visible = 0;
    for (const p of samples) {
      const dir = p.clone().sub(camPos);
      const dist = dir.length();
      if (dist < 0.01) { visible += 1; continue; }
      dir.normalize();
      this._occRay.set(camPos, dir);
      let blocked = false;
      for (const [oid, box] of this._occBoxes) {
        if (oid === node.id) continue;
        if (!this._occRay.intersectsBox(box)) continue;
        box.getCenter(tmpCenter);
        if (camPos.distanceTo(tmpCenter) < dist - 0.3) { blocked = true; break; }
      }
      if (!blocked) visible += 1;
    }
    return visible / samples.length;
  }

  buildParticles(obj, node) {
    const p = obj.particles || {};
    const count = Math.max(10, Math.min(12000, Number(p.count) || 700));
    const area = Array.isArray(p.area) ? p.area : [7, 3, 3];
    const geometry = new THREE.BufferGeometry();
    const positions = new Float32Array(count * 3);
    const directions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const seeds = new Float32Array(count);
    const phases = new Float32Array(count);
    const rand = seededRandom(Math.round((Number(p.count) || 700) * 7919 + 12345));
    const c1 = new THREE.Color(p.color || '#22d3ee');
    const c2 = new THREE.Color(p.color2 || '#f5a524');
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rand() - 0.5) * area[0];
      positions[i * 3 + 1] = (rand() - 0.5) * area[1];
      positions[i * 3 + 2] = (rand() - 0.5) * area[2];
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      const strength = 0.3 + rand();
      directions[i * 3] = Math.sin(phi) * Math.cos(theta) * 0.4 * strength;
      directions[i * 3 + 1] = Math.cos(phi) * 0.5 * strength + 0.1;
      directions[i * 3 + 2] = Math.sin(phi) * Math.sin(theta) * 0.4 * strength;
      const mix = rand();
      const color = c1.clone().lerp(c2, mix);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
      seeds[i] = rand();
      phases[i] = rand();
    }
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aDir', new THREE.BufferAttribute(directions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
    geometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uSpeed: { value: Number(p.speed) || 1 },
        uGravity: { value: Number(p.gravity) || 0 },
        uLife: { value: Math.max(0.2, Number(p.lifetime) || 2.4) },
        uSize: { value: Number(p.size) || 0.05 },
        uOpacity: { value: Math.max(0, Math.min(1, Number(p.opacity) || 0.85)) },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
        uArea: { value: new THREE.Vector3(...area) },
        uBlend: { value: p.blend || 'additive' },
      },
      vertexShader: `
        uniform float uTime, uSpeed, uGravity, uLife, uSize, uPixelRatio;
        uniform vec3 uArea;
        attribute vec3 aDir; attribute vec3 aColor; attribute float aSeed; attribute float aPhase;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          float t = mod(uTime * uSpeed + aPhase * uLife, uLife);
          float n = t / uLife;
          vec3 pos = position + aDir * t;
          pos.y -= uGravity * t * t * 0.8;
          float halfY = uArea.y * 0.5;
          pos.y = mod(pos.y + halfY, uArea.y) - halfY;
          if (abs(uGravity) < 0.001) {
            pos.x = mod(pos.x + uArea.x * 0.5, uArea.x) - uArea.x * 0.5;
            pos.z = mod(pos.z + uArea.z * 0.5, uArea.z) - uArea.z * 0.5;
          }
          vAlpha = smoothstep(0.0, 0.08, n) * (1.0 - smoothstep(0.72, 1.0, n));
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(pos, 1.0);
          gl_PointSize = uSize * uPixelRatio * (340.0 / max(0.15, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        uniform float uOpacity;
        varying vec3 vColor; varying float vAlpha;
        void main() {
          vec2 c = gl_PointCoord - vec2(0.5);
          float d = length(c);
          if (d > 0.5) discard;
          float alpha = smoothstep(0.5, 0.05, d) * vAlpha * uOpacity;
          gl_FragColor = vec4(vColor, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: p.blend === 'normal' ? THREE.NormalBlending : THREE.AdditiveBlending,
    });
    const points = new THREE.Points(geometry, material);
    points.frustumCulled = false;
    node.materials.push(material);
    node.points = points;
    node.meshes.push(points);
    node.root.add(points);
  }

  buildLight(obj, node) {
    const l = obj.light || {};
    let light;
    const color = new THREE.Color(l.color || '#ffffff');
    const intensity = Number(l.intensity ?? 40);
    switch (l.lightType) {
      case 'ambient': light = new THREE.AmbientLight(color, intensity / 40); break;
      case 'directional': light = new THREE.DirectionalLight(color, intensity / 40); break;
      case 'spot': light = new THREE.SpotLight(color, intensity / 30, Number(l.distance) || 0, Number(l.angle) || 0.6, Number(l.penumbra) ?? 0.4, 1.2); break;
      case 'hemisphere': light = new THREE.HemisphereLight(color, new THREE.Color(l.groundColor || '#080d12'), intensity / 40); break;
      case 'point':
      default: light = new THREE.PointLight(color, intensity / 25, Number(l.distance) || 0, 2); break;
    }
    light.castShadow = Boolean(l.castShadow);
    if (light.shadow) {
      // Point-light shadows are six-pass cube renders - keep them cheap;
      // the key directional/spot shadows carry the scene definition.
      const px = l.lightType === 'point' ? 512 : l.lightType === 'directional' ? 2048 : 1024;
      light.shadow.mapSize.set(px, px);
      light.shadow.bias = -0.0008;
      light.shadow.normalBias = 0.02;
      if (light.shadow.camera && l.lightType !== 'point') {
        // Cover full emblem-scale scenes; three's default ±5 ortho box clips
        // shadows at the edges of wide rigs.
        const cam = light.shadow.camera;
        cam.left = -10; cam.right = 10; cam.top = 10; cam.bottom = -10;
        cam.near = 1; cam.far = 40;
        cam.updateProjectionMatrix();
      }
    }
    if (l.lightType === 'directional' || l.lightType === 'spot') {
      // Targets are world-space: parenting the target to the light's own
      // root made the default [0,0,0] target coincide with the light
      // position, giving directionals a degenerate (zero) direction.
      const target = new THREE.Object3D();
      target.position.set(...(Array.isArray(l.target) ? l.target : [0, 0, 0]));
      this.scene.add(target);
      node.targetObj = target;
      light.target = target;
    }
    node.meshes.push(light);
    node.root.add(light);
    if (this.editMode) {
      const gizmo = new THREE.Mesh(
        new THREE.SphereGeometry(0.09, 12, 12),
        new THREE.MeshBasicMaterial({ color: l.color || '#ffffff', wireframe: true }),
      );
      gizmo.userData.lightGizmo = true;
      node.lightGizmo = gizmo;
      node.root.add(gizmo);
    }
  }

  // -------------------------------------------------------------------------
  // Sync
  // -------------------------------------------------------------------------
  sync(project, time, { analysis = null, selectedId = null, editMode = true, showGrid = true, showAxes = true, followCamera = false, selection = true } = {}) {
    if (!project || this.destroyed) return;
    this.project = project;
    this._occBoxes = null;
    this.editMode = editMode;
    this.showGrid = showGrid;
    this.showAxes = showAxes;
    this.followCamera = followCamera;
    this.showSelection = selection;
    const prevSyncTime = this.lastSync?.time;
    this.lastSync = { time, analysis };

    this.setBackground(project.background);
    this.buildComposer(project);
    this.applyEffects(project);
    if (this.afterimage && Number.isFinite(prevSyncTime) && (Math.abs(time - prevSyncTime) > 0.3 || time < prevSyncTime)) {
      this.resetMotionBlur();
    }
    if (this.finalPass) {
      this.finalPass.uniforms.uTime.value = time;
      this.finalPass.uniforms.uResolution.value.set(this.width, this.height);
    }

    this.grid.visible = editMode && showGrid;
    this.axes.visible = editMode && showAxes;
    this.helpers.visible = editMode;
    this.fixed.visible = true;

    const keep = new Set();
    for (const obj of project.objects || []) {
      keep.add(obj.id);
      let node = this.nodes.get(obj.id);
      // During export capture the project object is frozen frame-to-frame,
      // so cache build signatures by id instead of re-stringifying every
      // object on every frame. Preview sync (no _exportCapture) is unchanged.
      let sig;
      if (this._exportCapture) {
        if (this._captureProject !== project) {
          this._captureProject = project;
          this._captureSigCache = new Map();
        }
        sig = this._captureSigCache.get(obj.id);
        if (!sig) {
          sig = this.signature(obj);
          this._captureSigCache.set(obj.id, sig);
        }
      } else {
        sig = this.signature(obj);
      }
      if (!node || node.sig !== sig || node.pendingRebuild || (this.rebuildFlag && (obj.type === 'image' || obj.type === 'model' || obj.type === 'text3d'))) {
        if (node) this.disposeNode(node);
        node = this.createNode(obj);
        this.nodes.set(obj.id, node);
      }
      // Parenting
      const desiredParent = obj.parentId ? this.nodes.get(obj.parentId)?.root : this.scene;
      if (node.parentId !== (obj.parentId || 'ROOT') || node.root.parent !== (desiredParent || this.scene)) {
        (desiredParent || this.scene).add(node.root);
        node.parentId = obj.parentId || 'ROOT';
      }
      // Always track the latest object data so live settings (appearance,
      // fx, text) read current values instead of the build-time snapshot.
      node.obj = obj;
      const state = computeObjectState(obj, time, analysis);
      node.root.position.set(state.position[0], state.position[1], state.position[2]);
      node.root.rotation.set(deg(state.rotation[0]), deg(state.rotation[1]), deg(state.rotation[2]));
      node.root.scale.set(
        Math.max(0.0001, state.scale[0]),
        Math.max(0.0001, state.scale[1]),
        Math.max(0.0001, state.scale[2]),
      );
      node.root.visible = obj.visible !== false;
      if (node.obj.type === 'image' && node.meshes[0]) {
        const fit = node.meshes[0].userData.fit || obj.image?.fit || 'contain';
        if (fit === 'contain') {
          const aspect = node.meshes[0].userData.aspect || 16 / 9;
          if (aspect >= 1) node.meshes[0].scale.set(1 / aspect, 1, 1);
          else node.meshes[0].scale.set(1, aspect, 1);
        } else {
          node.meshes[0].scale.set(1, 1, 1);
        }
      }
      if (node.obj.type === 'video' && node.meshes[0]) {
        const aspect = node.meshes[0].userData.aspect || 16 / 9;
        if (aspect >= 1) node.meshes[0].scale.set(1 / aspect, 1, 1);
        else node.meshes[0].scale.set(1, aspect, 1);
        if (node.video) {
          node.video.volume = Math.max(0, Math.min(1, Number(obj.video?.volume ?? 0)));
          if (node.video.duration && Math.abs(node.video.currentTime - (time % node.video.duration)) > 0.35 && !node.video.seeking) {
            try { node.video.currentTime = time % node.video.duration; } catch { /* ignore */ }
          }
        }
      }
      // Appearance
      for (const material of node.materials || []) {
        if (material.isShaderMaterial) continue;
        const glowNow = Number(state.glow) || 0;
        if (material.color) {
          if (node.obj.type === 'text2d') {
            material.color.set(obj.appearance?.color || '#ffffff').multiplyScalar(1 + Math.min(2, glowNow) * 0.35);
          } else {
            material.color.set(obj.appearance?.color || '#dce8f2');
            if (material.isMeshBasicMaterial) material.color.multiplyScalar(1 + glowNow * 0.3);
          }
        }
        // Blend mode + side update live without a rebuild.
        const desiredBlending = obj.appearance?.blendMode === 'additive' ? THREE.AdditiveBlending : THREE.NormalBlending;
        if (material.blending !== desiredBlending) {
          material.blending = desiredBlending;
          material.depthWrite = desiredBlending !== THREE.AdditiveBlending;
          material.needsUpdate = true;
        }
        const desiredSide = obj.appearance?.side === 'double' ? THREE.DoubleSide : obj.appearance?.side === 'back' ? THREE.BackSide : THREE.FrontSide;
        if (material.side !== desiredSide) {
          material.side = desiredSide;
          material.needsUpdate = true;
        }
        if (material.userData?.glowUniforms) {
          const gu = material.userData.glowUniforms;
          const glowAmt = Number(state.glow) || 0;
          const emissive = obj.appearance?.emissive || '#000000';
          const glowColor = emissive !== '#000000' && emissive !== '#000' ? emissive : (obj.appearance?.color || '#22d3ee');
          gu.uGlowStrength.value = glowAmt * 0.3;
          gu.uGlowSharp.value = Number(obj.appearance?.glowSharp ?? 2.5);
          gu.uGlowMode.value = obj.appearance?.glowMode === 'directional' ? 2 : 1;
          gu.uGlowColor.value.set(glowColor);
          if (gu.uGlowMode.value === 2) {
            const dir = obj.appearance?.glowDir || [0, 1, 0.4];
            if (!this._tmpV3) this._tmpV3 = new THREE.Vector3();
            this._tmpV3.set(Number(dir[0]) || 0, Number(dir[1]) || 0, Number(dir[2]) || 0);
            if (this._tmpV3.lengthSq() < 1e-6) this._tmpV3.set(0, 1, 0);
            this._tmpV3.normalize().transformDirection(this.camera.matrixWorldInverse);
            gu.uGlowDirView.value.copy(this._tmpV3);
          }
          if (material.emissive) {
            material.emissive.set(emissive);
            material.emissiveIntensity = Math.max(0, Number(state.emissiveIntensity) || 1);
          }
        } else if (material.emissive) {
          const glow = Number(state.glow) || 0;
          const emissive = obj.appearance?.emissive || '#000000';
          if (glow > 0 && (emissive === '#000000' || emissive === '#000')) {
            material.emissive.set(obj.appearance?.color || '#22d3ee');
            material.emissiveIntensity = Math.max(Number(state.emissiveIntensity) || 1, glow * 0.3);
          } else {
            material.emissive.set(emissive);
            material.emissiveIntensity = Math.max(0, Number(state.emissiveIntensity) || 1) + glow * 0.12;
          }
        }
        if (material.metalness !== undefined) material.metalness = Math.max(0, Math.min(1, state.metalness));
        if (material.roughness !== undefined) material.roughness = Math.max(0.01, Math.min(1, state.roughness));
        if (material.envMapIntensity !== undefined) material.envMapIntensity = Math.min(1.4, Math.max(0, Number(obj.appearance?.reflectivity ?? 0.6) * 0.55));
        if (material.opacity !== undefined) {
          material.opacity = node.obj.type === 'particles' ? material.opacity : Math.max(0, Math.min(1, state.opacity));
          material.transparent = material.opacity < 1 || node.obj.appearance?.blendMode === 'additive';
        }
        if (material.userData?.uTime) material.userData.uTime.value = time;
        if (material.userData?.texSpeed && material.map) {
          const speed = Number(material.userData.texSpeed) || 0;
          material.map.offset.x = (time * speed) % 1;
          material.map.offset.y = (time * speed * 0.37) % 1;
        }
        material.needsUpdate = false;
      }
      // Text 3D reveal + split animation
      if (node.obj.type === 'text3d' && node.textGroup) {
        const g = node.textGroup;
        if (node.splitTokenCount) {
          const progress = Math.max(0, Math.min(1, state.splitProgress));
          const eased = 1 - Math.pow(1 - progress, 3);
          const radius = Number(node.obj.text?.splitRadius) || 2.5;
          const spin = Number(node.obj.text?.splitSpin) || 1;
          node.meshes.forEach((mesh) => {
            if (!mesh.userData.dir) return;
            const [dx, dy, dz] = mesh.userData.dir;
            mesh.position.x = mesh.userData.baseX + dx * radius * (1 - eased);
            mesh.position.y = dy * radius * (1 - eased);
            mesh.position.z = dz * radius * (1 - eased);
            mesh.rotation.y = dx * spin * (1 - eased) * 2;
            mesh.rotation.z = dy * spin * (1 - eased);
          });
          for (const m of node.materials) {
            if (m.opacity !== undefined) {
              m.opacity = eased * Math.max(0, Math.min(1, state.opacity));
              m.transparent = true;
            }
          }
        } else if (node.meshes[0] && node.width) {
          const reveal = Math.max(0, Math.min(1, state.reveal));
          const mesh = node.meshes[0];
          if (mesh.material.clippingPlanes || reveal < 0.999) {
            const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), -node.width / 2 + node.width * reveal);
            mesh.material.clippingPlanes = [plane];
            mesh.material.needsUpdate = false;
          }
        }
      }
      if (node.obj.type === 'text2d' && node.meshes[0]) {
        const mesh = node.meshes[0];
        const height = Number(state.textSize) * 1.6;
        mesh.scale.setScalar(height);
        mesh.position.y = 0;
        const reveal = Math.max(0, Math.min(1, state.reveal));
        if (reveal < 0.999) {
          const w = mesh.userData.aspect || 1;
          const plane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), (-w / 2) + w * reveal);
          mesh.material.clippingPlanes = [plane];
          mesh.material.needsUpdate = false;
        } else if (mesh.material.clippingPlanes) {
          mesh.material.clippingPlanes = null;
        }
        if (node.meshes[0].material) {
          node.meshes[0].material.opacity = Math.max(0, Math.min(1, state.opacity));
          node.meshes[0].material.transparent = true;
        }
      }
      if (node.tailPoints) this.updateTail(node, obj, time, analysis);
      if (node.glare) {
        const glare = obj.fx?.glare || {};
        const mat = node.glare.material;
        if (mat) {
          const fade = (this.captureMode || this._exportCapture) ? 1 : this.glareOcclusionFade(node);
          mat.opacity = Math.max(0, Math.min(1, Number(glare.intensity ?? 0.45))) * fade;
          if (glare.color) mat.color.set(glare.color);
        }
        const gs = Math.max(0.05, Number(glare.size) || 2.4);
        node.glare.scale.set(gs, gs, 1);
        node.glare.position.set(Number(glare.offset?.[0]) || 0, Number(glare.offset?.[1]) || 0, 0);
        node.glare.visible = obj.visible !== false;
      }
      if (node.obj.type === 'particles' && node.materials[0]?.uniforms) {
        const u = node.materials[0].uniforms;
        u.uTime.value = time;
        u.uSpeed.value = Number(state.particleSpeed) || 1;
        u.uSize.value = Number(state.particleSize) || 0.05;
        u.uOpacity.value = Math.max(0, Math.min(1, Number(state.particleOpacity) || 0.85));
        u.uGravity.value = Number(state.particleGravity) || 0;
        u.uPixelRatio.value = this.captureMode ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      }
      if (node.obj.type === 'text3d' && node.materials[0]) {
        // Keep per-frame opacity in sync (tracks may animate appearance.opacity).
        if (!node.splitTokenCount) {
          node.materials[0].opacity = Math.max(0, Math.min(1, state.opacity));
          node.materials[0].transparent = node.materials[0].opacity < 1;
        }
      }
    }
    // Linked plates follow their text: a text object with text.fitPlate
    // '<prefix>' drives the plate named '<prefix>_body' (+ trims/screws),
    // rescaling it around its centre to the text's measured bounds plus a
    // margin - so replaced titles stay perfectly framed by the metal wall
    // behind them at any content, font, or W/H size.
    for (const obj of project.objects || []) {
      const prefix = obj.type === 'text3d' ? obj.text?.fitPlate : null;
      if (!prefix) continue;
      const textNode = this.nodes.get(obj.id);
      const plateNode = this.nodes.get(`${prefix}_body`);
      if (!textNode?.width || !plateNode) continue;
      const textW = textNode.width * textNode.root.scale.x * (textNode.textGroup?.scale.x || 1);
      const textH = (textNode.textHeight || 0) * textNode.root.scale.y * (textNode.textGroup?.scale.y || 1);
      const plateObj = plateNode.obj;
      const baseW = Number(plateObj.transform?.scale?.[0]) || 1;
      const baseH = Number(plateObj.transform?.scale?.[1]) || 1;
      const desiredW = Math.max(2.0, Math.min(9.6, textW + 0.9));
      const desiredH = Math.max(0.7, Math.min(2.2, textH + 0.55));
      const ratioX = plateNode.root.scale.x / baseW;
      const ratioY = plateNode.root.scale.y / baseH;
      plateNode.root.scale.x = desiredW * ratioX;
      plateNode.root.scale.y = desiredH * ratioY;
      const cy = Number(plateObj.transform?.position?.[1]) || 0;
      for (const suffix of ['_trim_t', '_trim_b']) {
        const trim = this.nodes.get(prefix + suffix);
        if (!trim) continue;
        const tBaseW = Number(trim.obj.transform?.scale?.[0]) || baseW;
        trim.root.scale.x = desiredW * (trim.root.scale.x / tBaseW);
        trim.root.position.y = cy + (suffix.endsWith('_t') ? 1 : -1) * (desiredH / 2);
      }
      for (let i = 0; i < 4; i++) {
        const screw = this.nodes.get(`${prefix}_screw_${i}`);
        if (!screw) continue;
        const authored = screw.obj.transform?.position || [0, cy, 0];
        const signX = Math.sign(Number(authored[0])) || 1;
        const signY = Math.sign((Number(authored[1]) || 0) - cy) || 1;
        screw.root.position.x = signX * Math.max(0.25, desiredW / 2 - 0.2);
        screw.root.position.y = cy + signY * Math.max(0.15, desiredH / 2 - 0.2);
      }
    }
    this.rebuildFlag = false;
    for (const [id, node] of [...this.nodes]) {
      if (!keep.has(id)) {
        this.disposeNode(node);
        this.nodes.delete(id);
      }
    }

    // Camera
    const camState = computeCameraState(project, time, analysis);
    if (project.camera?.type === 'orthographic') {
      if (!(this.camera instanceof THREE.OrthographicCamera)) {
        const height = 8;
        this.camera = new THREE.OrthographicCamera(-height * this.width / this.height / 2, height * this.width / this.height / 2, height / 2, -height / 2, 0.1, 400);
        this.rebuildCameraRefs();
      }
      this.camera.position.set(...camState.position);
      this.camera.lookAt(new THREE.Vector3(...camState.target));
      this.camera.zoom = Math.max(0.1, Number(camState.fov) / 42);
      this.camera.updateProjectionMatrix();
    } else {
      if (!(this.camera instanceof THREE.PerspectiveCamera)) {
        this.camera = new THREE.PerspectiveCamera(42, this.width / this.height, 0.1, 400);
        this.rebuildCameraRefs();
      }
      if (this.followCamera || this.captureMode) {
        this.camera.position.set(...camState.position);
        this.camera.fov = camState.fov;
        this.camera.updateProjectionMatrix();
        if (this.controls) {
          this.controls.target.set(...camState.target);
          this.controls.update();
        } else {
          this.camera.lookAt(new THREE.Vector3(...camState.target));
        }
      } else if (this.controls) {
        // keep orbit camera but refresh target when project target changed by inspector
      }
    }

    // Selection box
    if (this.selectionBox) {
      const active = this.nodes.get(selectedId);
      if (editMode && selection && active && active.obj.visible !== false) {
        this.selectionBox.setFromObject(active.root);
        this.selectionBox.visible = true;
      } else {
        this.selectionBox.visible = false;
      }
    }
    this.selectedId = selectedId;
  }

  rebuildCameraRefs() {
    if (this.controls) {
      this.controls.object = this.camera;
      this.controls.update();
    }
    if (this.composer) {
      const render = this.composer.passes.find((p) => p instanceof RenderPass);
      if (render) render.camera = this.camera;
      const bokeh = this.composer.passes.find((p) => p instanceof BokehPass);
      if (bokeh) bokeh.camera = this.camera;
    }
  }

  getRoot(id) {
    return this.nodes.get(id)?.root || null;
  }

  hasNode(id) {
    return this.nodes.has(id);
  }

  setCamera(position, target) {
    this.camera.position.set(position[0], position[1], position[2]);
    if (this.controls) {
      this.controls.target.set(target[0], target[1], target[2]);
      this.controls.update();
    }
    this.camera.lookAt(new THREE.Vector3(target[0], target[1], target[2]));
  }

  focusSelected(id) {
    const root = this.getRoot(id);
    if (!root) return;
    const box = new THREE.Box3().setFromObject(root);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3()).length();
    const dist = Math.max(2.4, size * 1.6);
    const dir = this.camera.position.clone().sub(center).normalize();
    this.camera.position.copy(center.clone().add(dir.multiplyScalar(dist)));
    if (this.controls) {
      this.controls.target.copy(center);
      this.controls.update();
    }
  }

  render() {
    if (this.destroyed) return;
    if (this.captureMode && !this.project) return;
    if (this.composer && !(this.captureMode && this.transparentCapture)) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  async prepare(project) {
    if (!project) return;
    const fonts = new Set();
    const textures = new Set();
    const models = new Set();
    const videos = [];
    for (const obj of project.objects || []) {
      if (obj.type === 'text3d') fonts.add(fontUrlFor(obj.text?.font));
      if (obj.type === 'image' && obj.image?.src) textures.add(obj.image.src);
      if (obj.type === 'model' && obj.model?.src) models.add(obj.model.src);
      if (obj.type === 'video' && obj.video?.src) videos.push(obj.video.src);
      const t = obj.material?.texture;
      if (t?.src) textures.add(t.src);
      if (t?.normalMap) textures.add(t.normalMap);
      if (t?.bumpMap) textures.add(t.bumpMap);
    }
    if (project.background?.type === 'image' && project.background.image) textures.add(project.background.image);
    await Promise.all([
      ...[...fonts].map((u) => getFont(u)),
      ...[...textures].map((u) => getTexture(u)),
      ...[...models].map((u) => getModel(u)),
      ...videos.map((u) => {
        const entry = getVideo(u);
        if (!entry) return Promise.resolve();
        if (entry.el.readyState >= 2) return Promise.resolve();
        return new Promise((resolve) => {
          const done = () => resolve();
          entry.el.addEventListener('loadeddata', done, { once: true });
          entry.el.addEventListener('error', done, { once: true });
          setTimeout(done, 4000);
        });
      }),
    ]);
    this.rebuildFlag = true;
    this.sync(project, 0, { analysis: null, editMode: this.editMode });
  }

  async captureFrame({ type = 'jpeg', quality = 0.94 } = {}) {
    this.captureMode = true;
    this.transparentCapture = this.project?.background?.type === 'transparent' && type === 'png';
    this.applyEffects(this.project || {});
    this.render();
    // preserveDrawingBuffer is enabled, so toBlob in the same task as the
    // render reliably returns the finished frame - no RAF waits or decode
    // guards needed (those cost ~2 frames of latency per captured frame).
    const mime = type === 'png' ? 'image/png' : 'image/jpeg';
    let blob = await new Promise((resolve) => {
      this.canvas.toBlob((b) => resolve(b), mime, quality);
    });
    if (!blob) {
      this.render();
      blob = await new Promise((resolve) => {
        this.canvas.toBlob((b) => resolve(b), mime, quality);
      });
    }
    if (!blob) throw new Error('Canvas capture failed (WebGL context lost?)');
    this.captureMode = false;
    return blob;
  }

  // Direct-encode capture: render once, then start the canvas encode and
  // return its promise immediately. Browsers snapshot the bitmap at toBlob
  // call time, so the caller can render the next frame while this encode
  // runs - no drawImage readback stall per frame.
  captureFrameAsync({ type = 'jpeg', quality = 0.9 } = {}) {
    this.captureMode = true;
    this.transparentCapture = this.project?.background?.type === 'transparent' && type === 'png';
    this.applyEffects(this.project || {});
    this.render();
    const mime = type === 'png' ? 'image/png' : 'image/jpeg';
    const promise = new Promise((resolve) => {
      this.canvas.toBlob((b) => resolve(b), mime, quality);
    });
    this.captureMode = false;
    return promise;
  }

  // Fast-path capture for video export: render once and copy the WebGL
  // canvas into a 2D snapshot in the same task. Encoding (toBlob) and
  // watermarking then happen on the snapshot, overlapped with subsequent
  // frame renders instead of serialising the whole loop.
  captureSnapshot() {
    this.captureMode = true;
    this.transparentCapture = this.project?.background?.type === 'transparent';
    this.applyEffects(this.project || {});
    this.render();
    const snap = document.createElement('canvas');
    snap.width = this.width;
    snap.height = this.height;
    snap.getContext('2d').drawImage(this.canvas, 0, 0);
    this.captureMode = false;
    return snap;
  }

  setCaptureSize(width, height, transparent = false) {
    this.captureMode = true;
    this._exportCapture = true;
    this.transparentCapture = transparent;
    // Remember the preview size so endCapture restores the editor canvas.
    if (!this._previewWidth) {
      this._previewWidth = this.width;
      this._previewHeight = this.height;
    }
    this.setSize(width, height);
    this.applyEffects(this.project || {});
    this.resetMotionBlur();
    // Warm-up: compile programs + settle async texture/font builds so the
    // first captured frame is never a black clear.
    this.render();
  }

  endCapture() {
    this.captureMode = false;
    this._exportCapture = false;
    this._captureProject = null;
    this._captureSigCache?.clear();
    this._captureSigCache = null;
    this.transparentCapture = false;
    const w = this._previewWidth || this.width;
    const h = this._previewHeight || this.height;
    this._previewWidth = null;
    this._previewHeight = null;
    this.setSize(w, h);
    this.applyEffects(this.project || {});
    this.resetMotionBlur();
    this.render();
  }

  async exportGLB() {
    const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
    const exporter = new GLTFExporter();
    const group = new THREE.Group();
    for (const node of this.nodes.values()) {
      if (node.root.visible) group.add(node.root.clone(true));
    }
    return new Promise((resolve, reject) => {
      exporter.parse(group, (result) => resolve(new Blob([result], { type: 'model/gltf-binary' })), (error) => reject(error), { binary: true });
    });
  }

  disposeNode(node) {
    if (!node) return;
    node.root.traverse((child) => {
      if (child.geometry) child.geometry.dispose?.();
      if (child.material) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m.isShaderMaterial) m.dispose?.();
          else {
            for (const key of ['map', 'normalMap', 'bumpMap']) {
              if (m[key] && m[key].__owned) m[key].dispose?.();
            }
            m.dispose?.();
          }
        }
      }
    });
    node.root.removeFromParent();
    node.targetObj?.removeFromParent?.();
    node.targetObj = null;
    if (node.tailPoints) {
      this.scene.remove(node.tailPoints);
      node.tailPoints.geometry?.dispose?.();
      node.tailPoints.material?.dispose?.();
      node.tailPoints = null;
    }
  }

  dispose() {
    this.destroyed = true;
    this.animating = false;
    for (const node of this.nodes.values()) this.disposeNode(node);
    this.nodes.clear();
    this.controls?.dispose?.();
    this.composer?.dispose?.();
    this.renderer?.dispose?.();
    this.envTexture?.dispose?.();
    this.bgTexture?.dispose?.();
  }
}
