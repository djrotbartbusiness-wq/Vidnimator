// Generates procedural image textures (metal, water, rock, land, marble,
// lava) used by text/shape materials, plus thumbnails for the newer
// templates. Deterministic, offline, no dependencies.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TEX_DIR = path.join(__dirname, '..', 'client', 'public', 'media', 'tex');
const THUMB_DIR = path.join(__dirname, '..', 'client', 'public', 'thumbs');
fs.mkdirSync(TEX_DIR, { recursive: true });
fs.mkdirSync(THUMB_DIR, { recursive: true });

const SIZE = 512;

// --- PNG encoder -----------------------------------------------------------
function crc32(buf) {
  let table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function writePng(name, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0); ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(SIZE * (SIZE * 3 + 1));
  for (let y = 0; y < SIZE; y++) {
    const row = y * (SIZE * 3 + 1);
    raw[row] = 0;
    pixels.copy(raw, row + 1, y * SIZE * 3, (y + 1) * SIZE * 3);
  }
  const buf = Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  fs.writeFileSync(path.join(TEX_DIR, name), buf);
  console.log(`wrote tex/${name} (${Math.round(buf.length / 1024)} KB)`);
}

// --- deterministic noise ---------------------------------------------------
let seed = 987654321;
function rand() {
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >> 17;
  seed ^= seed << 5; seed >>>= 0;
  return seed / 0xffffffff;
}
const PERM = new Uint8Array(512);
{
  const p = [...Array(256).keys()];
  for (let i = 255; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
function hash2(x, y) { return PERM[(PERM[x & 255] + y) & 255] / 255; }
function smooth(t) { return t * t * (3 - 2 * t); }
function valueNoise(x, y) {
  const xi = Math.floor(x); const yi = Math.floor(y);
  const xf = smooth(x - xi); const yf = smooth(y - yi);
  const a = hash2(xi, yi); const b = hash2(xi + 1, yi);
  const c = hash2(xi, yi + 1); const d = hash2(xi + 1, yi + 1);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
function fbm(x, y, octaves = 4) {
  let v = 0; let amp = 0.5; let f = 1; let norm = 0;
  for (let i = 0; i < octaves; i++) { v += valueNoise(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.1; }
  return v / norm;
}
const clamp255 = (v) => Math.max(0, Math.min(255, Math.round(v)));
function makePixels(fn) {
  const px = Buffer.alloc(SIZE * SIZE * 3);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b] = fn(x, y);
      const i = (y * SIZE + x) * 3;
      px[i] = clamp255(r); px[i + 1] = clamp255(g); px[i + 2] = clamp255(b);
    }
  }
  return px;
}

// --- textures ---------------------------------------------------------------
writePng('metal.png', makePixels((x, y) => {
  const streak = fbm(x * 0.004, y * 0.09, 3);
  const grain = valueNoise(x * 0.6, y * 0.6);
  const v = 118 + streak * 90 + grain * 26;
  const polish = 0.92 + 0.16 * Math.sin((x + y * 0.15) * 0.012);
  return [v * polish * 0.96, v * polish, v * polish * 1.08];
}));

writePng('water.png', makePixels((x, y) => {
  const w1 = Math.sin(x * 0.045 + fbm(x * 0.008, y * 0.008, 3) * 9);
  const w2 = Math.sin(y * 0.06 + x * 0.012);
  const foam = Math.max(0, w1 * w2 - 0.55) * 2.4;
  const depth = fbm(x * 0.006 + 40, y * 0.006, 4);
  return [
    10 + depth * 36 + foam * 190,
    92 + depth * 70 + foam * 210,
    128 + depth * 90 + foam * 220,
  ];
}));

writePng('rock.png', makePixels((x, y) => {
  const n = fbm(x * 0.012, y * 0.012, 5);
  const strata = Math.sin(y * 0.02 + n * 12) * 14;
  const crack = Math.abs(fbm(x * 0.006 + 90, y * 0.006, 3) - 0.5) < 0.035 ? -52 : 0;
  const v = 88 + n * 118 + strata + crack;
  return [v * 1.02, v * 0.97, v * 0.88];
}));

writePng('land.png', makePixels((x, y) => {
  const n = fbm(x * 0.01 + 7, y * 0.01, 5);
  const detail = valueNoise(x * 0.12, y * 0.12);
  const dry = Math.max(0, n - 0.55) * 2.2;
  return [
    52 + n * 70 + dry * 120 + detail * 24,
    92 + n * 86 - dry * 40 + detail * 30,
    34 + n * 44 - dry * 18 + detail * 16,
  ];
}));

writePng('marble.png', makePixels((x, y) => {
  const vein = Math.abs(Math.sin(x * 0.018 + fbm(x * 0.008, y * 0.008, 4) * 14));
  const cloud = fbm(x * 0.01 + 200, y * 0.01, 4);
  const veinAmt = Math.pow(Math.max(0, 1 - vein), 6) * 130;
  const v = 196 + cloud * 44 - veinAmt;
  return [v, v + 3, v + 9];
}));

writePng('lava.png', makePixels((x, y) => {
  const n = fbm(x * 0.014 + 300, y * 0.014, 4);
  const crack = Math.pow(Math.max(0, 1 - Math.abs(n - 0.5) * 2.6), 3);
  const glow = crack * (0.75 + 0.25 * valueNoise(x * 0.05, y * 0.05));
  return [
    26 + glow * 235,
    14 + glow * 96,
    10 + glow * 22,
  ];
}));

// --- new template thumbnails (SVG) ------------------------------------------
function thumb(name, bg1, bg2, accent, title, sub) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="400" viewBox="0 0 640 400">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient></defs>
<rect width="640" height="400" fill="url(#g)"/>
<circle cx="500" cy="90" r="120" fill="${accent}" opacity="0.16"/>
<circle cx="120" cy="330" r="90" fill="${accent}" opacity="0.1"/>
<rect x="0" y="380" width="640" height="20" fill="#000" opacity="0.35"/>
<text x="320" y="200" font-family="Arial, sans-serif" font-size="44" font-weight="800" fill="#ffffff" text-anchor="middle" letter-spacing="3">${title}</text>
<text x="320" y="242" font-family="Arial, sans-serif" font-size="16" fill="${accent}" text-anchor="middle" letter-spacing="6">${sub}</text>
</svg>`;
  fs.writeFileSync(path.join(THUMB_DIR, name), svg);
  console.log(`wrote thumbs/${name}`);
}
thumb('meteor-title.svg', '#0d0a06', '#2a1503', '#f5a524', 'METEOR', 'TITLE CHASE');
thumb('ocean-title.svg', '#02121c', '#083242', '#38bdf8', 'OCEAN', 'WAVE TITLE');
thumb('volcano-intro.svg', '#120605', '#33100a', '#ff6a00', 'VOLCANO', 'ERUPTION INTRO');
thumb('fairy-maker.svg', '#0d0716', '#24103a', '#c084fc', 'FAIRY DUST', 'TAIL MAKER');
thumb('smoke-signal.svg', '#0a0d10', '#1c2329', '#9fb3c8', 'SMOKE SIGNAL', 'TITLE PRESET');
thumb('gravity-play.svg', '#05080c', '#0c1a22', '#22d3ee', 'GRAVITY', 'PLAYGROUND');

thumb('aurora-title.svg', '#04121a', '#123a4d', '#5eead4', 'AURORA', 'BOREALIS TITLE');
thumb('chrome-city.svg', '#05080c', '#14202b', '#d9ecff', 'CHROME CITY', 'FLYTHROUGH');
thumb('neon-vortex.svg', '#0d0218', '#2a0a45', '#ff5ce1', 'NEON VORTEX', 'LOOP PRESET');

function thumbPortrait(name, bg1, bg2, accent, title, sub) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${bg1}"/><stop offset="1" stop-color="${bg2}"/></linearGradient></defs>
<rect width="360" height="640" fill="url(#g)"/>
<circle cx="270" cy="150" r="110" fill="${accent}" opacity="0.16"/>
<circle cx="70" cy="520" r="90" fill="${accent}" opacity="0.1"/>
<rect x="0" y="610" width="360" height="30" fill="#000" opacity="0.35"/>
<text x="180" y="310" font-family="Arial, sans-serif" font-size="34" font-weight="800" fill="#ffffff" text-anchor="middle" letter-spacing="3">${title}</text>
<text x="180" y="352" font-family="Arial, sans-serif" font-size="13" fill="${accent}" text-anchor="middle" letter-spacing="5">${sub}</text>
</svg>`;
  fs.writeFileSync(path.join(THUMB_DIR, name), svg);
  console.log(`wrote thumbs/${name}`);
}
thumbPortrait('story-intro.svg', '#160a24', '#3b1155', '#f0abfc', 'STORY', 'VERTICAL INTRO');
thumbPortrait('tiktok-loop.svg', '#0a0d10', '#0f2a33', '#22d3ee', 'LOOP', 'VERTICAL TITLE');

thumb('rogue-protocol.svg', '#0d0503', '#33100a', '#ff6a00', 'ROGUE', 'PROTOCOL');
thumb('deadline.svg', '#05080c', '#14202b', '#f87171', 'DEADLINE', 'ACTION TRAILER');
thumb('champions-clash.svg', '#0a0d02', '#26300a', '#facc15', 'CHAMPIONS', 'CLASH ARENA');
thumb('victory-royale.svg', '#160a24', '#3b1155', '#f0abfc', 'VICTORY', 'ROYALE RANKED');
thumb('warehouse-nights.svg', '#05080c', '#0c1a22', '#22d3ee', 'WAREHOUSE', 'NIGHTS DJ');
thumb('neon-frequency.svg', '#0d0218', '#2a0a45', '#ff5ce1', 'NEON', 'FREQUENCY');

console.log('Texture generation complete.');
