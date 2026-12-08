// Generates short, original synthesized sound-effect WAV files used by the
// Vidnimator timeline sound-effect lane. Deterministic and offline.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'client', 'public', 'audio', 'sfx');
fs.mkdirSync(OUT, { recursive: true });

const SR = 44100;
let seed = 1729;
function rand() {
  // xorshift32 -> deterministic noise
  seed ^= seed << 13; seed >>>= 0;
  seed ^= seed >> 17;
  seed ^= seed << 5; seed >>>= 0;
  return (seed / 0xffffffff) * 2 - 1;
}

function wav(samples, name) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 0x7fff), 44 + i * 2);
  }
  fs.writeFileSync(path.join(OUT, name), buf);
  console.log(`wrote ${name} (${(n / SR).toFixed(2)}s)`);
}

function make(duration, fn) {
  const n = Math.floor(duration * SR);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = fn(i / SR, i, n);
  return out;
}

// Whoosh: filtered noise with a moving band-pass feel.
wav(make(1.1, (t) => {
  const env = Math.sin(Math.PI * Math.min(1, t / 1.1)) ** 2;
  const sweep = 300 + 2400 * Math.sin(Math.PI * Math.min(1, t / 1.1));
  const tone = Math.sin(2 * Math.PI * sweep * t) * 0.32;
  return (rand() * 0.5 + tone) * env * 0.7;
}), 'whoosh.wav');

// Impact: low sine punch plus click and noise tail.
wav(make(0.9, (t) => {
  const punch = Math.exp(-t * 9) * Math.sin(2 * Math.PI * (70 - 20 * t) * t);
  const click = Math.exp(-t * 80) * rand() * 0.7;
  const tail = Math.exp(-t * 4) * rand() * 0.18;
  return Math.max(-1, Math.min(1, punch * 0.9 + click + tail));
}), 'impact.wav');

// Riser: rising saw + noise that swells.
wav(make(2.4, (t) => {
  const p = t / 2.4;
  const env = p * p;
  const freq = 120 * Math.pow(2, p * 3.5);
  const saw = 2 * ((t * freq) % 1) - 1;
  return (saw * 0.22 + rand() * 0.28 * p) * env;
}), 'riser.wav');

// Click: tiny transient.
wav(make(0.25, (t) => {
  const env = Math.exp(-t * 55);
  return (Math.sin(2 * Math.PI * 1800 * t) * 0.35 + rand() * 0.55) * env;
}), 'click.wav');

// Chime: three stacked bell partials with exponential decay.
wav(make(1.6, (t) => {
  const env = Math.exp(-t * 2.1);
  const parts = [880, 1320, 1760, 2640];
  let v = 0;
  parts.forEach((f, i) => { v += Math.sin(2 * Math.PI * f * t) * (0.32 / (i + 1)); });
  return v * env * 0.85;
}), 'chime.wav');

// Sweep: clean sine glide down with gentle vibrato.
wav(make(1.2, (t) => {
  const p = t / 1.2;
  const freq = 1400 * Math.pow(0.18, p) * (1 + 0.02 * Math.sin(2 * Math.PI * 6 * t));
  const env = Math.min(1, t * 40) * Math.pow(1 - p, 1.4);
  return Math.sin(2 * Math.PI * freq * t) * env * 0.55;
}), 'sweep.wav');

console.log('SFX generation complete.');
