const analysisCache = new Map();
const bufferCache = new Map();
let sharedCtx = null;

function ctx() {
  if (!sharedCtx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    sharedCtx = new AC();
  }
  return sharedCtx;
}

export function audioContext() {
  return ctx();
}

async function fetchBuffer(url) {
  if (bufferCache.has(url)) return bufferCache.get(url);
  const promise = (async () => {
    const res = await fetch(url, { credentials: 'same-origin' });
    if (!res.ok) throw new Error(`Could not load audio (${res.status})`);
    const bytes = await res.arrayBuffer();
    const buffer = await ctx().decodeAudioData(bytes.slice(0));
    return buffer;
  })();
  bufferCache.set(url, promise);
  return promise;
}

// ---------------------------------------------------------------------------
// FFT
// ---------------------------------------------------------------------------
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wRe = Math.cos(ang);
    const wIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let uRe = 1, uIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const even = i + j;
        const odd = i + j + len / 2;
        const vRe = re[odd] * uRe - im[odd] * uIm;
        const vIm = re[odd] * uIm + im[odd] * uRe;
        re[odd] = re[even] - vRe;
        im[odd] = im[even] - vIm;
        re[even] += vRe;
        im[even] += vIm;
        const nextRe = uRe * wRe - uIm * wIm;
        uIm = uRe * wIm + uIm * wRe;
        uRe = nextRe;
      }
    }
  }
}

const BANDS = [
  ['subBass', 20, 60],
  ['bass', 60, 250],
  ['lowMid', 250, 520],
  ['mid', 520, 2000],
  ['highMid', 2000, 4000],
  ['treble', 4000, 16000],
];

function percentile(values, pct = 0.96) {
  if (!values.length) return 1;
  const sorted = [...values].sort((a, b) => a - b);
  return Math.max(1e-6, sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * pct))]);
}

export async function loadAudioAnalysis(url) {
  if (!url) return null;
  if (analysisCache.has(url)) return analysisCache.get(url);
  const promise = (async () => {
    const buffer = await fetchBuffer(url);
    const sr = buffer.sampleRate;
    const channel = buffer.getChannelData(0);
    const hop = 1 / 120;
    const fftSize = 2048;
    const frames = Math.max(1, Math.ceil(buffer.duration / hop));
    const raw = Object.fromEntries(BANDS.map(([name]) => [name, new Float32Array(frames)]));
    const volume = new Float32Array(frames);
    const win = new Float32Array(fftSize);
    for (let i = 0; i < fftSize; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1));

    for (let f = 0; f < frames; f++) {
      const center = Math.round((f * hop) * sr);
      const start = center - fftSize / 2;
      const re = new Float32Array(fftSize);
      const im = new Float32Array(fftSize);
      let rms = 0;
      for (let i = 0; i < fftSize; i++) {
        const idx = start + i;
        const s = idx >= 0 && idx < channel.length ? channel[idx] : 0;
        re[i] = s * win[i];
        rms += s * s;
      }
      volume[f] = Math.min(1, Math.sqrt(rms / fftSize) * 3.2);
      fft(re, im);
      for (const [name, lo, hi] of BANDS) {
        const b0 = Math.max(1, Math.floor((lo / (sr / 2)) * (fftSize / 2)));
        const b1 = Math.min(fftSize / 2 - 1, Math.ceil((hi / (sr / 2)) * (fftSize / 2)));
        let energy = 0;
        for (let b = b0; b <= b1; b++) {
          const mag = Math.sqrt(re[b] * re[b] + im[b] * im[b]);
          energy += mag * mag;
        }
        raw[name][f] = Math.sqrt(energy / Math.max(1, b1 - b0 + 1));
      }
    }

    // Normalize each band with a high percentile so quiet tracks still react.
    const bands = {};
    for (const [name] of BANDS) {
      const arr = raw[name];
      const max = percentile(Array.from(arr), 0.96);
      const out = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        out[i] = Math.min(1, Math.pow(arr[i] / max, 0.72));
      }
      bands[name] = out;
    }
    const vmax = percentile(Array.from(volume), 0.96);
    for (let i = 0; i < frames; i++) volume[i] = Math.min(1, volume[i] / vmax);
    bands.volume = volume;

    // Waveform peaks for the timeline (1600 buckets).
    const peaks = new Float32Array(1600);
    const step = Math.max(1, Math.floor(channel.length / peaks.length));
    for (let i = 0; i < peaks.length; i++) {
      let max = 0;
      const start = i * step;
      for (let j = start; j < Math.min(channel.length, start + step); j += 7) {
        const v = Math.abs(channel[j]);
        if (v > max) max = v;
      }
      peaks[i] = max;
    }

    return { url, duration: buffer.duration, hop, bands, peaks, sampleRate: sr, name: buffer.name };
  })();
  analysisCache.set(url, promise);
  return promise;
}

export function getCachedAnalysis(url) {
  const entry = analysisCache.get(url);
  return entry && entry.__resolved ? entry : null;
}

export function clearAudioCaches() {
  analysisCache.clear();
  bufferCache.clear();
}

export function encodeWav(channels, sampleRate) {
  const numCh = channels.length;
  const length = channels[0].length;
  const buffer = new ArrayBuffer(44 + length * numCh * 2);
  const view = new DataView(buffer);
  const writeStr = (offset, str) => { for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i)); };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + length * numCh * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numCh, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numCh * 2, true);
  view.setUint16(32, numCh * 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, length * numCh * 2, true);
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numCh; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i] || 0));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return buffer;
}

// Builds a WAV for the exact export range, handling trim, gain and looping.
export async function renderAudioForExport(url, { start = 0, duration = 10, trimStart = 0, trimEnd = 0, volume = 1, loop = false } = {}) {
  const buffer = await fetchBuffer(url);
  const total = trimEnd > trimStart ? trimEnd : buffer.duration;
  const segment = Math.max(0.01, total - trimStart);
  const sr = buffer.sampleRate;
  const outLen = Math.max(1, Math.round(duration * sr));
  const channels = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) channels.push(new Float32Array(outLen));
  const source = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) source.push(buffer.getChannelData(c));
  const sourceStart = trimStart + Math.max(0, start);
  for (let i = 0; i < outLen; i++) {
    const t = i / sr;
    let srcTime = sourceStart + t;
    if (srcTime >= total) {
      if (!loop) break;
      srcTime = trimStart + ((srcTime - trimStart) % segment);
    }
    const idx = Math.floor(srcTime * sr);
    for (let c = 0; c < channels.length; c++) {
      channels[c][i] = (source[c][idx] || 0) * volume;
    }
  }
  return encodeWav(channels, sr);
}

export async function audioFileBlob(url) {
  const res = await fetch(url, { credentials: 'same-origin' });
  if (!res.ok) throw new Error('Could not load audio file');
  return res.blob();
}

export async function audioDuration(url) {
  try {
    const buffer = await fetchBuffer(url);
    return buffer.duration;
  } catch {
    return 0;
  }
}

// Mixes the main audio track and every sound-effect clip into one WAV for the
// exact export range. Mirrors the preview so sound effects stay frame-accurate.
export async function renderMixForExport(audio, sfx = [], { start = 0, duration = 10 } = {}) {
  const sr = 44100;
  const outLen = Math.max(1, Math.round(duration * sr));
  const left = new Float32Array(outLen);
  const right = new Float32Array(outLen);

  const addSource = (buffer, sourceStart, offsetSeconds, gain, loop, trimStart = 0, trimEnd = 0) => {
    if (!buffer) return;
    const total = trimEnd > trimStart ? trimEnd : buffer.duration;
    const segment = Math.max(0.01, total - trimStart);
    const srcRate = buffer.sampleRate;
    const srcCount = buffer.numberOfChannels;
    const chans = [];
    for (let c = 0; c < srcCount; c++) chans.push(buffer.getChannelData(c));
    const outStart = Math.max(0, Math.round(offsetSeconds * sr));
    const outEnd = outLen;
    for (let i = outStart; i < outEnd; i++) {
      const local = (i - Math.round(offsetSeconds * sr)) / sr;
      let srcTime = sourceStart + local;
      if (srcTime >= total) {
        if (!loop) break;
        srcTime = trimStart + ((srcTime - trimStart) % segment);
      }
      if (srcTime < 0) continue;
      const idx = Math.min(chans[0].length - 1, Math.max(0, Math.floor(srcTime * srcRate)));
      const l = chans[0][idx] || 0;
      const r = srcCount > 1 ? (chans[1][idx] || 0) : l;
      left[i] += l * gain;
      right[i] += r * gain;
    }
  };

  if (audio?.src && !audio.muted) {
    try {
      const buffer = await fetchBuffer(audio.src);
      addSource(
        buffer,
        (Number(audio.trimStart) || 0) + Math.max(0, start),
        0,
        Number(audio.volume ?? 0.9),
        Boolean(audio.loop),
        Number(audio.trimStart) || 0,
        Number(audio.trimEnd) || 0,
      );
    } catch { /* missing main track still allows SFX export */ }
  }

  for (const clip of Array.isArray(sfx) ? sfx : []) {
    if (!clip?.src || clip.muted) continue;
    const clipStart = Number(clip.start) || 0;
    const clipEnd = clipStart + Math.max(0.02, (Number(clip.duration) || 0) - (Number(clip.trimStart) || 0));
    if (clipEnd <= start || clipStart >= start + duration) continue;
    try {
      const buffer = await fetchBuffer(clip.src);
      addSource(
        buffer,
        (Number(clip.trimStart) || 0) + Math.max(0, start - clipStart),
        Math.max(0, clipStart - start),
        Number(clip.volume ?? 0.9),
        Boolean(clip.loop),
        Number(clip.trimStart) || 0,
        Number(clip.trimEnd) || 0,
      );
    } catch { /* skip an unreadable clip */ }
  }

  // Soft limiter to avoid clipping the summed mix.
  for (let i = 0; i < outLen; i++) {
    left[i] = Math.tanh(left[i]);
    right[i] = Math.tanh(right[i]);
  }
  return encodeWav([left, right], sr);
}

// ---------------------------------------------------------------------------
// Playback sync (imported audio only)
// ---------------------------------------------------------------------------
class AudioPlayback {
  constructor() {
    this.el = null;
    this.url = null;
    this.playing = false;
    this.rate = 1;
  }

  setProject(audio) {
    const url = audio?.src || null;
    if (url === this.url) {
      if (this.el) this.el.volume = Math.max(0, Math.min(1, Number(audio?.volume ?? 0.9)));
      return;
    }
    this.stop();
    this.url = url;
    if (!url) { this.el = null; return; }
    this.el = new Audio();
    this.el.src = url;
    this.el.preload = 'auto';
    this.el.crossOrigin = 'anonymous';
    this.el.volume = Math.max(0, Math.min(1, Number(audio?.volume ?? 0.9)));
  }

  play() {
    if (!this.el || this.playing) return;
    this.playing = true;
    this.el.play().catch(() => {});
  }

  pause() {
    if (!this.el) return;
    this.playing = false;
    this.el.pause();
  }

  stop() {
    if (this.el) {
      this.el.pause();
      try { this.el.currentTime = 0; } catch { /* ignore */ }
    }
    this.playing = false;
  }

  sync(time, audio, playing) {
    this.setProject(audio);
    if (!this.el || !audio) return;
    this.el.volume = Math.max(0, Math.min(1, Number(audio.volume ?? 0.9)));
    this.el.muted = Boolean(audio.muted);
    if (!playing) {
      this.pause();
      return;
    }
    const trimStart = Number(audio.trimStart) || 0;
    const trimEnd = Number(audio.trimEnd) || 0;
    const end = trimEnd > trimStart ? trimEnd : (this.el.duration || 0);
    const target = trimStart + time;
    if (target >= end && end > 0) {
      if (audio.loop) {
        this.el.currentTime = trimStart;
        this.el.play().catch(() => {});
      } else {
        this.el.pause();
      }
      return;
    }
    if (!this.playing || this.el.paused) {
      try { this.el.currentTime = Math.max(0, target); } catch { /* ignore */ }
      this.el.play().catch(() => {});
      this.playing = true;
    } else if (Math.abs(this.el.currentTime - target) > 0.12) {
      try { this.el.currentTime = target; } catch { /* ignore */ }
    }
  }

  dispose() {
    this.stop();
    this.el = null;
    this.url = null;
  }
}

export const audioPlayback = new AudioPlayback();

// ---------------------------------------------------------------------------
// Sound-effect playback (timeline clips)
// ---------------------------------------------------------------------------
class SfxPlayback {
  constructor() {
    this.nodes = new Map();
  }

  setClips(clips = []) {
    const ids = new Set(clips.map((c) => c.id));
    for (const [id, node] of this.nodes) {
      if (!ids.has(id)) {
        node.el.pause();
        node.el.src = '';
        this.nodes.delete(id);
      }
    }
    for (const clip of clips) {
      if (!clip?.src) continue;
      let node = this.nodes.get(clip.id);
      if (!node) {
        const el = new Audio();
        el.preload = 'auto';
        el.crossOrigin = 'anonymous';
        el.src = clip.src;
        node = { el, src: clip.src };
        this.nodes.set(clip.id, node);
      } else if (node.src !== clip.src) {
        node.el.pause();
        node.el.src = clip.src;
        node.src = clip.src;
      }
    }
  }

  sync(time, clips = [], playing) {
    this.setClips(clips);
    for (const clip of clips) {
      const node = this.nodes.get(clip.id);
      if (!node) continue;
      const el = node.el;
      const duration = Number(clip.duration) || el.duration || 0;
      const trimStart = Number(clip.trimStart) || 0;
      const trimEnd = Number(clip.trimEnd) || 0;
      const segment = trimEnd > trimStart ? trimEnd : Math.max(0.05, duration - trimStart);
      const local = Number(time) - (Number(clip.start) || 0);
      el.volume = Math.max(0, Math.min(1, Number(clip.volume ?? 0.9)));
      el.muted = Boolean(clip.muted);

      if (local < 0 || (!clip.loop && local >= segment)) {
        if (!el.paused) el.pause();
        if (!playing) { try { el.currentTime = trimStart; } catch { /* ignore */ } }
        continue;
      }
      const rel = clip.loop ? (local % segment + segment) % segment : local;
      const target = trimStart + rel;
      if (!playing) {
        if (!el.paused) el.pause();
        try { el.currentTime = Math.max(0, target); } catch { /* ignore */ }
        continue;
      }
      if (el.paused || Math.abs(el.currentTime - target) > 0.18) {
        try { el.currentTime = Math.max(0, target); } catch { /* ignore */ }
        el.play().catch(() => {});
      }
    }
  }

  stop() {
    for (const node of this.nodes.values()) {
      node.el.pause();
      try { node.el.currentTime = 0; } catch { /* ignore */ }
    }
  }

  dispose() {
    for (const node of this.nodes.values()) {
      node.el.pause();
      node.el.src = '';
    }
    this.nodes.clear();
  }
}

export const sfxPlayback = new SfxPlayback();
