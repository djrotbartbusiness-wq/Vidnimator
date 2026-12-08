// Generates deterministic static artwork and demo audio for the seed library.
// Run with: node scripts/gen-assets.js
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'client', 'public');
const thumbs = path.join(pub, 'thumbs');
const media = path.join(pub, 'media');
const audioDir = path.join(pub, 'audio');
for (const d of [thumbs, media, audioDir]) fs.mkdirSync(d, { recursive: true });

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const THUMBS = [
  { file: 'bass-pulse', title: 'BASS PULSE', sub: 'AUDIO-REACTIVE SPEAKERS', a: '#22d3ee', b: '#f5a524', style: 'speakers' },
  { file: 'camera-flyby', title: 'CINEMATIC', sub: 'CAMERA FLY-BY', a: '#f5a524', b: '#ff7a3d', style: 'flyby' },
  { file: 'gold-dj', title: 'DJ NOVA', sub: 'GOLD 3D TITLE', a: '#ffd479', b: '#a86a1a', style: 'ring' },
  { file: 'neon-lower-third', title: 'ALEX RIVERA', sub: 'NEON LOWER THIRD', a: '#22d3ee', b: '#ff3ec8', style: 'lower' },
  { file: 'wedding', title: 'EMMA & JAMES', sub: 'WEDDING TITLES', a: '#f3d9b1', b: '#b98a58', style: 'wedding' },
  { file: 'birthday', title: 'HAPPY BIRTHDAY', sub: 'NEON CELEBRATION', a: '#ff5ce1', b: '#f5a524', style: 'confetti' },
  { file: 'corporate', title: 'MOMENTUM', sub: 'CORPORATE INTRO', a: '#5aa9ff', b: '#d7e9ff', style: 'corporate' },
  { file: 'gaming', title: 'ASCEND', sub: 'ESPORTS OPENER', a: '#ff3b3b', b: '#22d3ee', style: 'gaming' },
  { file: 'logo-reveal', title: 'RTBRT', sub: 'LOGO REVEAL', a: '#22d3ee', b: '#9cecff', style: 'logo' },
  { file: 'visualizer', title: 'SPECTRUM', sub: 'MUSIC VISUALIZER', a: '#22d3ee', b: '#f5a524', style: 'bars' },
  { file: 'youtube-intro', title: 'SUBSCRIBE', sub: 'YOUTUBE INTRO', a: '#ff4444', b: '#ffffff', style: 'youtube' },
  { file: 'chrome-title', title: 'CHROME', sub: 'MATERIAL PRESET', a: '#dfe9f5', b: '#7fa6c9', style: 'chrome' },
  { file: 'hologram-title', title: 'HOLOGRAM', sub: 'MATERIAL PRESET', a: '#7cf7ff', b: '#ff5ce1', style: 'holo' },
  { file: 'particle-storm', title: 'PARTICLE STORM', sub: 'VFX SAMPLE', a: '#f5a524', b: '#22d3ee', style: 'particles' },
  { file: 'product-promo', title: 'NOVA ONE', sub: 'PRODUCT PROMO', a: '#e8f4ff', b: '#5aa9ff', style: 'product' },
];

function thumbnail({ title, sub, a, b, style }) {
  const seed = style.length * 37 + title.length * 11;
  const lines = [];
  for (let i = 0; i < 14; i++) lines.push(`<line x1="0" y1="${i * 36}" x2="800" y2="${i * 36 - 90}" stroke="${a}" stroke-opacity="0.045" />`);
  let art = '';
  if (style === 'speakers') {
    art = [220, 580].map((x) => `
      <g transform="translate(${x} 250)">
        <rect x="-62" y="-108" width="124" height="216" fill="#0b0e12" stroke="${a}" stroke-opacity=".45" stroke-width="2"/>
        <rect x="-58" y="-104" width="116" height="208" fill="url(#panel)" opacity=".9"/>
        <circle cx="0" cy="52" r="44" fill="#05070a" stroke="${a}" stroke-opacity=".55"/>
        <circle cx="0" cy="52" r="30" fill="none" stroke="${a}" stroke-opacity=".4"/>
        <circle cx="0" cy="52" r="14" fill="${a}" fill-opacity=".3"/>
        <circle cx="0" cy="-34" r="26" fill="#05070a" stroke="${a}" stroke-opacity=".4"/>
        <rect x="-58" y="-104" width="116" height="4" fill="${a}" opacity=".7"/>
      </g>`).join('');
    art += `<g opacity=".65">${Array.from({ length: 26 }, (_, i) => `<rect x="${100 + i * 23}" y="${420 - ((seed * (i + 3)) % 90)}" width="7" height="${20 + ((seed * (i + 5)) % 80)}" fill="${i % 2 ? a : b}" fill-opacity=".35"/>`).join('')}</g>`;
  } else if (style === 'bars') {
    art = Array.from({ length: 42 }, (_, i) => {
      const h = 30 + (Math.sin(i * 0.7) * 0.5 + 0.5) * 150 + ((seed * (i + 2)) % 40);
      return `<rect x="${80 + i * 15.5}" y="${400 - h}" width="8" height="${h}" fill="${i % 3 ? a : b}" fill-opacity="${0.35 + (i % 5) * 0.1}"/>`;
    }).join('');
  } else if (style === 'ring') {
    art = `<g transform="translate(400 270)"><circle r="190" fill="none" stroke="${a}" stroke-opacity=".2" stroke-width="40"/><circle r="190" fill="none" stroke="url(#lg)" stroke-width="2"/><circle r="135" fill="none" stroke="${b}" stroke-opacity=".55" stroke-dasharray="3 10"/><circle r="235" fill="none" stroke="${a}" stroke-opacity=".16"/></g>`;
  } else if (style === 'lower') {
    art = `<g transform="translate(400 280)"><rect x="-280" y="-34" width="560" height="4" fill="${a}"/><rect x="-280" y="56" width="360" height="2" fill="${b}" opacity=".7"/><rect x="-280" y="-70" width="6" height="140" fill="${a}"/></g>`;
  } else if (style === 'wedding') {
    art = `<g opacity=".5" fill="none" stroke="${a}" stroke-width="1"><path d="M100 90 C 240 40, 300 180, 190 240 C 120 280, 80 200, 150 170" stroke-opacity=".35"/><path d="M700 110 C 610 50, 520 160, 610 220 C 680 260, 720 190, 660 160" stroke-opacity=".35"/><circle cx="400" cy="250" r="170" stroke-opacity=".18"/></g>`;
  } else if (style === 'confetti' || style === 'particles') {
    art = Array.from({ length: 70 }, (_, i) => {
      const x = (seed * (i + 1) * 13) % 800;
      const y = (seed * (i + 3) * 7) % 450;
      const r = 1 + ((i * 7) % 5);
      return `<circle cx="${x}" cy="${y}" r="${r}" fill="${i % 2 ? a : b}" fill-opacity="${0.15 + (i % 6) * 0.1}"/>`;
    }).join('');
  } else if (style === 'corporate') {
    art = `<g opacity=".4"><rect x="80" y="120" width="220" height="220" fill="none" stroke="${a}" stroke-opacity=".5"/><rect x="560" y="200" width="150" height="150" fill="none" stroke="${a}" stroke-opacity=".4"/><path d="M80 390 L 300 170 L 500 330 L 720 140" fill="none" stroke="${b}" stroke-opacity=".3" stroke-width="2"/></g>`;
  } else if (style === 'gaming') {
    art = `<g opacity=".5"><path d="M0 90 L800 40" stroke="${a}" stroke-width="2" stroke-opacity=".5"/><path d="M0 400 L800 350" stroke="${b}" stroke-width="2" stroke-opacity=".4"/><path d="M120 80 L360 400 M680 70 L500 400" stroke="${a}" stroke-opacity=".2"/></g>`;
  } else if (style === 'logo') {
    art = `<g transform="translate(400 250)"><rect x="-90" y="-90" width="180" height="180" fill="none" stroke="${a}" stroke-width="2" transform="rotate(45)"/><circle r="130" fill="none" stroke="${b}" stroke-opacity=".35"/><circle r="160" fill="none" stroke="${a}" stroke-opacity=".18" stroke-dasharray="2 8"/></g>`;
  } else if (style === 'youtube') {
    art = `<g transform="translate(400 265)"><rect x="-120" y="-60" width="240" height="120" rx="4" fill="#ff2222" fill-opacity=".9"/><path d="M-18 -30 L 36 0 L -18 30 Z" fill="#fff"/></g>`;
  } else if (style === 'chrome') {
    art = `<g transform="translate(400 255)"><ellipse rx="280" ry="120" fill="none" stroke="url(#lg)" stroke-width="1.5"/><ellipse rx="220" ry="90" fill="none" stroke="${b}" stroke-opacity=".3"/><rect x="-330" y="-8" width="660" height="16" fill="url(#lg)" opacity=".25"/></g>`;
  } else if (style === 'holo') {
    art = `<g transform="translate(400 255)"><path d="M-260 0 L 0 -180 L 260 0 L 0 180 Z" fill="none" stroke="${a}" stroke-opacity=".5"/><path d="M-190 0 L 0 -130 L 190 0 L 0 130 Z" fill="${b}" fill-opacity=".05" stroke="${b}" stroke-opacity=".3"/></g>`;
  } else if (style === 'product') {
    art = `<g transform="translate(400 250)"><circle r="160" fill="url(#panel)" stroke="${a}" stroke-opacity=".3"/><ellipse cx="0" cy="120" rx="200" ry="28" fill="#000" opacity=".5"/><rect x="-52" y="-125" width="104" height="230" rx="52" fill="#070a0d" stroke="${a}" stroke-opacity=".6"/><circle cx="0" cy="62" r="26" fill="none" stroke="${a}" stroke-opacity=".5"/></g>`;
  } else {
    art = `<g transform="translate(400 260)" opacity=".45"><ellipse rx="300" ry="100" fill="none" stroke="${a}" stroke-width="1"/><ellipse rx="200" ry="68" fill="none" stroke="${b}" stroke-width="1"/></g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="450" viewBox="0 0 800 450">
  <defs>
    <radialGradient id="bg" cx="50%" cy="42%" r="75%"><stop offset="0%" stop-color="#16202a"/><stop offset="58%" stop-color="#080b0f"/><stop offset="100%" stop-color="#030507"/></radialGradient>
    <linearGradient id="lg" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${a}"/><stop offset="55%" stop-color="${b}"/><stop offset="100%" stop-color="${a}"/></linearGradient>
    <linearGradient id="panel" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#1a232c"/><stop offset="100%" stop-color="#0a0e12"/></linearGradient>
    <linearGradient id="text" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="${a}"/></linearGradient>
    <filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="800" height="450" fill="url(#bg)"/>
  <rect x="14" y="14" width="772" height="422" fill="none" stroke="${a}" stroke-opacity=".18"/>
  ${lines.join('')}
  ${art}
  <text x="400" y="232" text-anchor="middle" font-family="Bahnschrift, Segoe UI, sans-serif" font-size="${title.length > 12 ? 58 : 74}" font-weight="700" letter-spacing="${title.length > 12 ? 2 : 8}" fill="url(#text)" filter="url(#glow)" opacity=".96">${esc(title)}</text>
  <text x="400" y="278" text-anchor="middle" font-family="Bahnschrift, Segoe UI, sans-serif" font-size="16" letter-spacing="6" fill="${b}" opacity=".8">${esc(sub)}</text>
  <g opacity=".6"><rect x="30" y="404" width="86" height="2" fill="${a}"/><text x="30" y="428" font-family="Segoe UI, sans-serif" font-size="11" letter-spacing="2" fill="#8fa0ad">VIDNIMATOR</text><text x="770" y="428" text-anchor="end" font-family="Segoe UI, sans-serif" font-size="11" letter-spacing="2" fill="#8fa0ad">RTBRT</text></g>
  <rect x="14" y="14" width="772" height="422" fill="none" stroke="#ffffff" stroke-opacity=".04"/>
</svg>`;
}

for (const t of THUMBS) fs.writeFileSync(path.join(thumbs, `${t.file}.svg`), thumbnail(t));

const logo = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="300" viewBox="0 0 900 300">
<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9cecff"/><stop offset=".5" stop-color="#22d3ee"/><stop offset="1" stop-color="#0e7f94"/></linearGradient></defs>
<rect x="40" y="70" width="160" height="160" fill="none" stroke="url(#g)" stroke-width="6" transform="rotate(45 120 150)"/>
<path d="M105 110 L105 190 L150 190 Q180 190 180 163 Q180 140 152 140 L105 140" fill="none" stroke="url(#g)" stroke-width="10" stroke-linecap="square"/>
<text x="250" y="172" font-family="Bahnschrift, Segoe UI, sans-serif" font-size="78" font-weight="700" letter-spacing="14" fill="url(#g)">RTBRT</text>
<text x="254" y="206" font-family="Segoe UI, sans-serif" font-size="19" letter-spacing="11" fill="#7f96a4">MOTION STUDIO</text>
</svg>`;
fs.writeFileSync(path.join(media, 'rtbrt-logo.svg'), logo);

const floral = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
<defs><radialGradient id="b" cx="50%" cy="40%" r="80%"><stop offset="0" stop-color="#23141b"/><stop offset=".6" stop-color="#120a10"/><stop offset="1" stop-color="#070407"/></radialGradient><linearGradient id="p" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f3d9b1" stop-opacity=".5"/><stop offset="1" stop-color="#b98a58" stop-opacity=".12"/></linearGradient></defs>
<rect width="1920" height="1080" fill="url(#b)"/>
<g fill="none" stroke="url(#p)" stroke-width="2">
${Array.from({ length: 12 }, (_, i) => `<path d="M${140 + i * 150} 1080 C ${200 + i * 150} 820, ${60 + i * 155} 700, ${160 + i * 152} 520 C ${240 + i * 148} 380, ${80 + i * 152} 260, ${170 + i * 150} 60"/>`).join('')}
${Array.from({ length: 26 }, (_, i) => { const x = 120 + ((i * 293) % 1700); const y = 120 + ((i * 197) % 840); const r = 18 + (i % 7) * 9; return `<ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 1.8}" stroke-opacity=".18" transform="rotate(${i * 37} ${x} ${y})"/>`; }).join('')}
</g>
<rect width="1920" height="1080" fill="url(#b)" opacity=".28"/>
</svg>`;
fs.writeFileSync(path.join(media, 'floral-bg.svg'), floral);

const grid = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
<defs><radialGradient id="v" cx="50%" cy="50%" r="70%"><stop offset="0" stop-color="#0b1117"/><stop offset="1" stop-color="#020405"/></radialGradient></defs>
<rect width="1920" height="1080" fill="url(#v)"/>
<g stroke="#22d3ee" stroke-opacity=".12">${Array.from({ length: 31 }, (_, i) => `<line x1="${i * 64}" y1="0" x2="${i * 64}" y2="1080"/>`).join('')}${Array.from({ length: 18 }, (_, i) => `<line x1="0" y1="${i * 64}" x2="1920" y2="${i * 64}"/>`).join('')}</g>
<g fill="#22d3ee" fill-opacity=".22">${Array.from({ length: 70 }, (_, i) => `<circle cx="${(i * 277) % 1920}" cy="${(i * 163) % 1080}" r="${1 + i % 3}"/>`).join('')}</g>
</svg>`;
fs.writeFileSync(path.join(media, 'grid-bg.svg'), grid);

const metal = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
<defs><linearGradient id="m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8d4de"/><stop offset=".2" stop-color="#68747e"/><stop offset=".45" stop-color="#e9f1f7"/><stop offset=".6" stop-color="#7c8a95"/><stop offset=".8" stop-color="#dbe6ee"/><stop offset="1" stop-color="#58646e"/></linearGradient></defs>
<rect width="1024" height="1024" fill="url(#m)"/>
<g stroke="#ffffff" stroke-opacity=".08">${Array.from({ length: 900 }, (_, i) => `<line x1="0" y1="${i * 1.14}" x2="1024" y2="${i * 1.14}"/>`).join('')}</g>
<g stroke="#000" stroke-opacity=".06">${Array.from({ length: 300 }, (_, i) => `<line x1="${(i * 71) % 1024}" y1="0" x2="${(i * 71 + 8) % 1024}" y2="1024"/>`).join('')}</g>
</svg>`;
fs.writeFileSync(path.join(media, 'brushed-metal.svg'), metal);

const city = `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 1920 1080">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0a1520"/><stop offset=".55" stop-color="#0d1d2a"/><stop offset="1" stop-color="#03070a"/></linearGradient><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f5a524" stop-opacity=".3"/><stop offset="1" stop-color="#f5a524" stop-opacity=".03"/></linearGradient></defs>
<rect width="1920" height="1080" fill="url(#s)"/>
<g fill="#050a0f">${Array.from({ length: 40 }, (_, i) => { const w = 60 + (i * 53) % 120; const h = 180 + (i * 97) % 520; return `<rect x="${i * 50}" y="${1080 - h}" width="${w}" height="${h}"/>`; }).join('')}</g>
<g fill="url(#w)">${Array.from({ length: 160 }, (_, i) => `<rect x="${(i * 137) % 1900}" y="${300 + (i * 311) % 740}" width="${2 + i % 3}" height="${4 + i % 8}"/>`).join('')}</g>
<circle cx="1560" cy="210" r="62" fill="#f5a524" fill-opacity=".12"/>
</svg>`;
fs.writeFileSync(path.join(media, 'city-bg.svg'), city);

// ---------- Demo audio synthesis ----------
function writeWav(file, samples, sampleRate = 44100) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(v * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + data.length, 4); header.write('WAVE', 8);
  header.write('fmt ', 12); header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24); header.writeUInt32LE(sampleRate * 2, 28); header.writeUInt16LE(2, 32); header.writeUInt16LE(16, 34);
  header.write('data', 36); header.writeUInt32LE(data.length, 40);
  fs.writeFileSync(file, Buffer.concat([header, data]));
}
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

const sr = 44100;
const dur = 10;
const n = sr * dur;
const pulse = new Float32Array(n);
const rand = rng(1337);
const bassNotes = [55, 55, 65.41, 49, 55, 55, 73.42, 65.41];
for (let i = 0; i < n; i++) {
  const t = i / sr;
  const beat = t % 0.5;
  // Kick: 120 BPM
  const kickEnv = Math.exp(-beat * 18);
  const kick = Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-beat * 40)) * beat) * kickEnv * 0.85;
  // Bass line on eighths
  const step = Math.floor(t / 0.25) % bassNotes.length;
  const f = bassNotes[step];
  const bt = t % 0.25;
  const bassEnv = Math.exp(-bt * 7);
  const bass = (Math.sin(2 * Math.PI * f * t) * 0.5 + Math.sin(2 * Math.PI * f * 2 * t) * 0.16) * bassEnv * 0.38;
  // Hats on sixteenths
  const st = t % 0.0625;
  const hat = (rand() * 2 - 1) * Math.exp(-st * 90) * 0.1;
  // Snare on 2 and 4
  const snarePhase = t % 1;
  const snare = (snarePhase > 0.5 && snarePhase < 0.75) ? (rand() * 2 - 1) * Math.exp(-(snarePhase - 0.5) * 26) * 0.22 : 0;
  // Pad chord (A minor)
  const pad = (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 261.63 * t) + Math.sin(2 * Math.PI * 329.63 * t)) * 0.035 * (0.65 + 0.35 * Math.sin(t * 0.6));
  const riser = t > 8 ? (rand() * 2 - 1) * 0.06 * ((t - 8) / 2) : 0;
  pulse[i] = Math.tanh((kick + bass + hat + snare + pad + riser) * 1.15) * 0.85;
}
writeWav(path.join(audioDir, 'pulse-demo.wav'), pulse);

const ambient = new Float32Array(n);
for (let i = 0; i < n; i++) {
  const t = i / sr;
  const env = Math.min(1, t / 2) * Math.min(1, (dur - t) / 2);
  const chord = [174.61, 220, 261.63, 349.23];
  let v = 0;
  for (let c = 0; c < chord.length; c++) {
    v += Math.sin(2 * Math.PI * chord[c] * t + Math.sin(t * 0.4 + c) * 0.6) * (0.055 - c * 0.008);
    v += Math.sin(2 * Math.PI * chord[c] * 2.005 * t) * 0.012;
  }
  v += Math.sin(2 * Math.PI * 880 * t + Math.sin(t * 2) * 2) * 0.006 * (0.5 + 0.5 * Math.sin(t * 1.7));
  ambient[i] = v * env;
}
writeWav(path.join(audioDir, 'ambient-demo.wav'), ambient);

console.log(`Generated ${THUMBS.length} thumbnails, ${fs.readdirSync(media).length} media assets, 2 demo audio tracks.`);
