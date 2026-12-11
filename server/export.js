import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';
import yazl from 'yazl';
import JSZip from 'jszip';
import ffmpegPath from 'ffmpeg-static';
import { EXPORT_DIR } from './db.js';

const WATERMARK_FONT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'assets', 'watermark-font.ttf');
const jobs = new Map();
const MAX_CONCURRENT = Number(process.env.MAX_CONCURRENT_EXPORTS || 2);
const JOB_TTL_MS = 1000 * 60 * 60 * 6;
const FORMATS = new Set(['mp4', 'webm', 'mov', 'mkv', 'avi', 'gif', 'png-sequence', 'jpg-sequence', 'png-transparent']);
const ENCODERS = new Set(['h264', 'h265', 'vp9', 'vp8', 'av1', 'prores', 'mpeg4', 'gif']);

// Picks a codec that actually fits the requested container.
function resolveEncoder(format, encoder) {
  const wanted = ENCODERS.has(encoder) ? encoder : '';
  if (format === 'gif') return 'gif';
  if (format === 'webm') return wanted === 'vp8' ? 'vp8' : 'vp9';
  if (format === 'mov') return wanted === 'prores' ? 'prores' : wanted === 'h265' ? 'h265' : 'h264';
  if (format === 'avi') return 'mpeg4';
  if (format === 'mkv') return wanted === 'h265' ? 'h265' : 'h264';
  // mp4 and everything else
  return wanted === 'h265' || wanted === 'av1' ? wanted : 'h264';
}
// Speed-first presets: the bottleneck of a browser export is getting
// frames to the server and encoding them, so defaults favour fast encodes
// with only a small quality trade-off. "Maximum" keeps the slow path.
const QUALITY = {
  draft: { crf: 30, preset: 'ultrafast', tune: 'zerolatency', audio: '128k' },
  standard: { crf: 24, preset: 'ultrafast', tune: 'zerolatency', audio: '160k' },
  high: { crf: 20, preset: 'superfast', audio: '192k' },
  maximum: { crf: 17, preset: 'fast', audio: '256k' },
};

function activeJobs() {
  return [...jobs.values()].filter((j) => j.state === 'rendering' || j.state === 'encoding' || j.state === 'preparing');
}

function publicJob(job) {
  return {
    id: job.id,
    format: job.format,
    encoder: job.encoder || '',
    width: job.width,
    height: job.height,
    fps: job.fps,
    totalFrames: job.totalFrames,
    framesReceived: job.framesReceived,
    progress: job.totalFrames ? Math.min(1, job.framesReceived / job.totalFrames) : 0,
    state: job.state,
    message: job.message,
    error: job.error,
    downloadUrl: job.state === 'done' ? `/api/export/${job.id}/download` : null,
    bytes: job.bytesOut || 0,
    createdAt: job.createdAt,
    finishedAt: job.finishedAt || null,
  };
}

function frameName(index, ext) {
  return `frame_${String(index + 1).padStart(6, '0')}.${ext}`;
}

export function createJob(opts = {}) {
  if (activeJobs().length >= MAX_CONCURRENT) {
    const err = new Error('Render queue is full. Wait for an active export to finish.');
    err.status = 429;
    throw err;
  }
  // Accept "mp4:h265" style values as well as a separate encoder field.
  const rawFormat = String(opts.format || 'mp4');
  const [formatPart, encoderPart] = rawFormat.split(':');
  const format = FORMATS.has(formatPart) ? formatPart : 'mp4';
  const encoder = resolveEncoder(format, opts.encoder || encoderPart);
  const width = Math.round(Number(opts.width) || 1920);
  const height = Math.round(Number(opts.height) || 1080);
  const fps = Math.round(Number(opts.fps) || 30);
  const duration = Math.max(0.1, Number(opts.duration) || 10);
  const totalFrames = Math.max(1, Math.round(Number(opts.totalFrames) || duration * fps));
  if (width < 16 || height < 16 || width > 7680 || height > 4320) {
    const err = new Error('Invalid output dimensions. Use 16–7680 × 16–4320.');
    err.status = 400;
    throw err;
  }
  if (fps < 1 || fps > 120) {
    const err = new Error('Invalid frame rate. Use 1–120 fps.');
    err.status = 400;
    throw err;
  }
  if (totalFrames > 36000) {
    const err = new Error('Export range is too long. Maximum is 36,000 frames.');
    err.status = 400;
    throw err;
  }
  const id = crypto.randomBytes(12).toString('hex');
  const dir = path.join(EXPORT_DIR, id);
  fs.mkdirSync(path.join(dir, 'frames'), { recursive: true });
  const job = {
    id, dir, format, encoder, width, height, fps, totalFrames,
    frameIndex: 0, framesReceived: 0, received: new Set(),
    quality: QUALITY[opts.quality] ? opts.quality : 'standard',
    watermark: opts.watermark === true,
    bitrate: opts.bitrate ? String(opts.bitrate) : '',
    audioBitrate: opts.audioBitrate ? String(opts.audioBitrate) : '',
    includeAudio: opts.includeAudio !== false,
    trimStart: Number(opts.trimStart) || 0,
    duration: Number(opts.audioDuration) || duration,
    audioPath: null,
    state: 'preparing',
    message: 'Waiting for first frame',
    error: null,
    createdAt: Date.now(),
    bytesOut: 0,
    ip: opts.ip || '',
  };
  jobs.set(id, job);
  return job;
}

export function getJob(id) {
  return jobs.get(id) || null;
}

export function listJobs() {
  return [...jobs.values()].map(publicJob);
}

function receivedSet(job) {
  if (!(job.received instanceof Set)) job.received = new Set();
  return job.received;
}

async function writeFrameAt(job, buffer, ext2, index) {
  await fsp.writeFile(path.join(job.dir, 'frames', frameName(index, ext2)), buffer);
  const received = receivedSet(job);
  received.add(index);
  job.framesReceived = received.size;
  job.frameExt = ext2;
  job.state = 'rendering';
  job.message = `Receiving frames ${job.framesReceived}/${job.totalFrames}`;
}

export async function writeFrame(job, buffer, ext, frameIndex) {
  if (!['rendering', 'preparing'].includes(job.state)) throw Object.assign(new Error('Job is not accepting frames'), { status: 409 });
  const received = receivedSet(job);
  if (received.size >= job.totalFrames) throw Object.assign(new Error('All frames have already been received'), { status: 409 });
  const ext2 = ext === 'png' ? 'png' : 'jpg';
  let index;
  if (Number.isFinite(frameIndex)) {
    index = Math.round(frameIndex);
    if (index < 0 || index >= job.totalFrames) throw Object.assign(new Error(`Frame index out of range: ${frameIndex}`), { status: 400 });
    if (received.has(index)) return publicJob(job);
  } else {
    index = 0;
    while (received.has(index)) index += 1;
  }
  await writeFrameAt(job, buffer, ext2, index);
  return publicJob(job);
}

// Fast path: the client uploads frames in ZIP chunks (STORE, no compression)
// and several chunks can be in flight at once. This replaces hundreds of
// one-frame HTTP round trips with a handful of large uploads.
export async function writeFramesZip(job, buffer) {
  if (!['rendering', 'preparing'].includes(job.state)) throw Object.assign(new Error('Job is not accepting frames'), { status: 409 });
  if (!Buffer.isBuffer(buffer) || !buffer.length) throw Object.assign(new Error('Empty ZIP upload.'), { status: 400 });
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw Object.assign(new Error('Invalid ZIP payload.'), { status: 400 });
  }
  const entries = Object.values(zip.files)
    .filter((f) => !f.dir && /frame_\d+\.(jpe?g|png)$/i.test(f.name))
    .sort((a, b) => a.name.localeCompare(b.name));
  if (!entries.length) {
    throw Object.assign(new Error('ZIP contains no frames (expected frame_000001.jpg ...).'), { status: 400 });
  }
  let written = 0;
  for (let start = 0; start < entries.length; start += 8) {
    const batch = entries.slice(start, start + 8);
    await Promise.all(batch.map(async (entry) => {
      const match = entry.name.match(/frame_(\d+)\.(jpe?g|png)$/i);
      if (!match) return;
      const index = Number(match[1]) - 1;
      if (index < 0 || index >= job.totalFrames) return;
      if (receivedSet(job).has(index)) return;
      const ext2 = /^png$/i.test(match[2]) ? 'png' : 'jpg';
      const data = await entry.async('nodebuffer');
      await writeFrameAt(job, data, ext2, index);
      written += 1;
    }));
  }
  return { ...publicJob(job), written };
}

export async function writeAudio(job, buffer, contentType) {
  const map = {
    'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/wav': 'wav', 'audio/x-wav': 'wav',
    'audio/wave': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a',
    'audio/aac': 'aac', 'audio/webm': 'webm',
  };
  const ext = map[String(contentType || '').split(';')[0].trim()] || 'wav';
  const target = path.join(job.dir, `audio.${ext}`);
  await fsp.writeFile(target, buffer);
  job.audioPath = target;
  job.audioExt = ext;
  return { ok: true, bytes: buffer.length, ext };
}

function watermarkFilter(job) {
  const fs = Math.max(12, Math.min(64, Math.round(Math.min(job.width, job.height) * 0.033)));
  const pad = Math.max(6, Math.round(fs * 0.5));
  const font = WATERMARK_FONT.replace(/\\/g, '/').replace(/:/g, '\\:');
  return `drawtext=fontfile='${font}':text='Created with VIDNIMATOR':fontsize=${fs}:fontcolor=white@0.42:borderw=2:bordercolor=black@0.45:x=w-tw-${pad}:y=h-th-${pad}:box=1:boxcolor=black@0.28:boxborderw=${pad}`;
}

function ffmpegArgs(job, { applyWatermark } = {}) {
  const framesDir = path.join(job.dir, 'frames');
  const ext = job.frameExt || (['png-sequence', 'png-transparent'].includes(job.format) ? 'png' : 'jpg');
  const input = path.join(framesDir, `frame_%06d.${ext}`);
  const q = QUALITY[job.quality] || QUALITY.standard;
  const args = ['-y', '-hide_banner', '-loglevel', 'error', '-stats_period', '1'];
  args.push('-framerate', String(job.fps), '-i', input);

  let audio = null;
  if (job.includeAudio && job.audioPath) {
    audio = job.audioPath;
    if (job.trimStart > 0) args.push('-ss', job.trimStart.toFixed(3));
    args.push('-t', (job.totalFrames / job.fps).toFixed(3));
    args.push('-i', audio);
  }

  const extByFormat = { webm: 'webm', mov: 'mov', mkv: 'mkv', avi: 'avi', gif: 'gif' };
  const out = path.join(job.dir, `render.${extByFormat[job.format] || 'mp4'}`);
  const encoder = job.encoder || resolveEncoder(job.format, '');

  const useWatermark = (applyWatermark === undefined ? job.watermark === true : applyWatermark) && !job.format.includes('sequence');
  if (job.format === 'gif' || encoder === 'gif') {
    // Single-pass palette GIF at 15fps for a sane file size, looping forever.
    const wm = useWatermark ? `,${watermarkFilter(job)}` : '';
    const filter = `[0:v]fps=15,scale=${job.width}:${job.height}:flags=lanczos${wm},split[s0][s1];[s0]palettegen=max_colors=128[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;
    args.push('-filter_complex', filter, '-loop', '0', '-an');
    args.push(out);
    return { args, out };
  }
  if (useWatermark) args.push('-vf', watermarkFilter(job));

  if (encoder === 'vp9' || encoder === 'vp8') {
    args.push('-c:v', encoder === 'vp9' ? 'libvpx-vp9' : 'libvpx', '-crf', String(q.crf + 6), '-b:v', job.bitrate || '0', '-row-mt', '1', '-deadline', 'realtime', '-cpu-used', encoder === 'vp9' ? '5' : '4');
    if (audio) args.push('-c:a', 'libopus', '-b:a', job.audioBitrate || q.audio);
  } else if (encoder === 'av1') {
    args.push('-c:v', 'libaom-av1', '-cpu-used', '8', '-crf', String(q.crf + 8), '-b:v', '0', '-pix_fmt', 'yuv420p', '-strict', '-2');
    if (audio) args.push('-c:a', 'aac', '-b:a', job.audioBitrate || q.audio);
  } else if (encoder === 'h265') {
    args.push('-c:v', 'libx265', '-preset', q.preset, '-crf', String(q.crf), '-pix_fmt', 'yuv420p');
    if (q.tune) args.push('-tune', q.tune);
    if (job.bitrate) args.push('-maxrate', job.bitrate, '-bufsize', job.bitrate);
    if (job.format === 'mp4') args.push('-tag:v', 'hvc1', '-movflags', '+faststart');
    if (audio) args.push('-c:a', 'aac', '-b:a', job.audioBitrate || q.audio);
  } else if (encoder === 'prores') {
    args.push('-c:v', 'prores_ks', '-profile:v', '3', '-pix_fmt', 'yuv422p');
    if (audio) args.push('-c:a', 'pcm_s16le');
  } else if (encoder === 'mpeg4') {
    args.push('-c:v', 'mpeg4', '-q:v', String(Math.max(2, Math.min(12, Math.round(q.crf / 3)))));
    if (audio) args.push('-c:a', 'libmp3lame', '-b:a', job.audioBitrate || q.audio);
  } else {
    // h264 default
    args.push('-c:v', 'libx264', '-preset', q.preset, '-crf', String(q.crf), '-pix_fmt', 'yuv420p');
    if (q.tune) args.push('-tune', q.tune);
    if (job.bitrate) args.push('-maxrate', job.bitrate, '-bufsize', job.bitrate);
    if (job.format === 'mp4') args.push('-movflags', '+faststart');
    if (audio) args.push('-c:a', job.format === 'avi' ? 'libmp3lame' : 'aac', '-b:a', job.audioBitrate || q.audio);
  }
  if (audio) args.push('-map', '0:v:0', '-map', '1:a:0', '-shortest');
  else args.push('-an');
  args.push('-threads', '0', out);
  return { args, out };
}

function runFfmpeg(args) {
  return new Promise((resolve, reject) => {
    if (!ffmpegPath) return reject(new Error('FFmpeg binary unavailable. Reinstall ffmpeg-static.'));
    const proc = spawn(ffmpegPath, args, { windowsHide: true });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 8000) stderr = stderr.slice(-8000); });
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code === 0) return resolve();
      reject(new Error(`FFmpeg exited with code ${code}. ${stderr.split('\n').filter(Boolean).slice(-4).join(' ')}`));
    });
  });
}

async function zipSequence(job) {
  const zipPath = path.join(job.dir, `render.zip`);
  const zipfile = new yazl.ZipFile();
  const ext = ['png-sequence', 'png-transparent'].includes(job.format) ? 'png' : 'jpg';
  const framesDir = path.join(job.dir, 'frames');
  const files = (await fsp.readdir(framesDir)).filter((f) => f.endsWith(`.${ext}`)).sort();
  for (const file of files) zipfile.addFile(path.join(framesDir, file), file, { compress: false });
  if (job.includeAudio && job.audioPath) zipfile.addFile(job.audioPath, `audio.${job.audioExt || 'wav'}`);
  zipfile.addBuffer(Buffer.from(JSON.stringify({
    format: job.format,
    width: job.width, height: job.height, fps: job.fps, frames: files.length,
    note: 'Vidnimator image sequence export',
  }, null, 2)), 'render.json');
  zipfile.end();
  await pipeline(zipfile.outputStream, fs.createWriteStream(zipPath));
  return zipPath;
}

export async function finishJob(job) {
  if (job.state === 'done') return publicJob(job);
  if (job.framesReceived < job.totalFrames) {
    throw Object.assign(new Error(`Cannot finish: received ${job.framesReceived} of ${job.totalFrames} frames.`), { status: 400 });
  }
  job.state = 'encoding';
  job.message = job.format.includes('sequence') ? 'Packaging image sequence' : 'Encoding video with FFmpeg';
  try {
    if (job.format.includes('sequence')) {
      const zip = await zipSequence(job);
      job.output = zip;
    } else {
      const { args, out } = ffmpegArgs(job);
      try {
        await runFfmpeg(args);
      } catch (error) {
        // Watermark drawtext is the most likely optional failure (missing
        // font/libfreetype) - retry once without it before giving up on
        // the requested encoder.
        if (job.watermark) {
          try {
            const retryWm = ffmpegArgs(job, { applyWatermark: false });
            await runFfmpeg(retryWm.args);
            job.output = retryWm.out;
            const stat = await fsp.stat(job.output);
            job.bytesOut = stat.size;
            job.state = 'done';
            job.message = 'Export complete';
            job.finishedAt = Date.now();
            return publicJob(job);
          } catch { /* fall through to encoder fallback */ }
        }
        // If an exotic encoder is missing from this FFmpeg build, retry once
        // with the safe default for the container instead of failing outright.
        const fallback = job.format === 'webm' ? 'vp9' : 'h264';
        if (job.format === 'gif' || job.encoder === fallback) throw error;
        job.message = `Encoder unavailable, retrying with ${fallback}…`;
        job.encoder = fallback;
        const retry = ffmpegArgs(job, { applyWatermark: false });
        await runFfmpeg(retry.args);
        job.output = retry.out;
        job.bytesOut = 0;
        job.state = 'done';
        job.message = 'Export complete';
        job.finishedAt = Date.now();
        return publicJob(job);
      }
      job.output = out;
    }
    const stat = await fsp.stat(job.output);
    job.bytesOut = stat.size;
    job.state = 'done';
    job.message = 'Export complete';
    job.finishedAt = Date.now();
    return publicJob(job);
  } catch (error) {
    job.state = 'error';
    job.error = error.message;
    job.message = 'Export failed';
    throw error;
  }
}

export async function cancelJob(job) {
  job.state = 'cancelled';
  job.message = 'Cancelled by user';
  job.finishedAt = Date.now();
  try { await fsp.rm(job.dir, { recursive: true, force: true }); } catch { /* ignore */ }
  return publicJob(job);
}

export function downloadPath(job) {
  if (!job || job.state !== 'done' || !job.output) return null;
  if (!fs.existsSync(job.output)) return null;
  return job.output;
}

export function downloadName(job) {
  const extByFormat = { webm: 'webm', mov: 'mov', mkv: 'mkv', avi: 'avi', gif: 'gif' };
  const ext = job.format.includes('sequence') ? 'zip' : extByFormat[job.format] || 'mp4';
  const stamp = new Date(job.createdAt).toISOString().replace(/[:.]/g, '-').slice(0, 19);
  return `vidnimator-${job.width}x${job.height}-${stamp}.${ext}`;
}

setInterval(async () => {
  const now = Date.now();
  for (const [id, job] of jobs) {
    if (!['done', 'error', 'cancelled'].includes(job.state)) continue;
    if (now - (job.finishedAt || job.createdAt) < JOB_TTL_MS) continue;
    jobs.delete(id);
    await fsp.rm(job.dir, { recursive: true, force: true }).catch(() => {});
  }
}, 1000 * 60 * 10).unref();

export function ffmpegInfo() {
  return { available: !!ffmpegPath, path: ffmpegPath ? path.basename(ffmpegPath) : null };
}
