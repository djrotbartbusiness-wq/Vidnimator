import JSZip from 'jszip';
import { getRuntime } from '../three/runtimeRef.js';
import { api } from './api.js';
import { defaultFilename } from './model.js';
import { useStore } from '../store.js';

const FORMAT_EXT = {
  mp4: 'mp4',
  webm: 'webm',
  mov: 'mov',
  mkv: 'mkv',
  avi: 'avi',
  gif: 'gif',
  'png-sequence': 'zip',
  'jpg-sequence': 'zip',
  'png-transparent': 'zip',
  glb: 'glb',
};

// Export values look like "mp4", "mp4:h265" — split into container + encoder.
export function splitFormat(format = 'mp4') {
  const [container, encoder] = String(format).split(':');
  return { container: container || 'mp4', encoder: encoder || '' };
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadUrl(url, filename) {
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || '';
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function exportProjectJson(project) {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  downloadBlob(blob, `${defaultFilename(project.name)}.vidnimator.json`);
}

function isRemoteAsset(url) {
  return typeof url === 'string' && url && !/^(data:|blob:)/i.test(url);
}

function collectAssets(project) {
  const urls = new Set();
  if (project.audio?.src) urls.add(project.audio.src);
  if (project.background?.image) urls.add(project.background.image);
  for (const obj of project.objects || []) {
    if (obj.image?.src) urls.add(obj.image.src);
    if (obj.video?.src) urls.add(obj.video.src);
    if (obj.model?.src) urls.add(obj.model.src);
    if (obj.material?.texture?.src) urls.add(obj.material.texture.src);
    if (obj.material?.texture?.normalMap) urls.add(obj.material.texture.normalMap);
    if (obj.material?.texture?.bumpMap) urls.add(obj.material.texture.bumpMap);
  }
  for (const font of project.fonts || []) if (font.url) urls.add(font.url);
  return [...urls].filter(isRemoteAsset);
}

export async function exportProjectPackage(project, { onProgress } = {}) {
  const zip = new JSZip();
  zip.file('project.json', JSON.stringify(project, null, 2));
  zip.file('README.txt', [
    'VIDNIMATOR project package',
    '',
    `Project: ${project.name}`,
    `Resolution: ${project.width}x${project.height} @ ${project.fps}fps`,
    `Duration: ${project.duration}s`,
    '',
    'Open project.json with Open Project → Import JSON inside Vidnimator.',
    'media/ contains the assets referenced by the project (same URLs).',
  ].join('\n'));
  const urls = collectAssets(project);
  let done = 0;
  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const name = url.split('?')[0].split('/').filter(Boolean).pop() || `asset-${done}`;
      const encoded = url.startsWith('/media/') ? url.replace(/^\/media\//, '') : name;
      zip.file(`media/${encoded}`, blob);
    } catch (error) {
      console.warn('[package] skipped asset', url, error.message);
    }
    done++;
    onProgress?.({ stage: 'package', progress: done / Math.max(1, urls.length), message: `Collecting assets ${done}/${urls.length}` });
  }
  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE' }, (meta) => {
    onProgress?.({ stage: 'package', progress: Math.min(1, meta.percent / 100), message: `Packaging ${Math.round(meta.percent)}%` });
  });
  downloadBlob(blob, `${defaultFilename(project.name)}.zip`);
  return blob;
}

export async function exportGLB(project) {
  const runtime = getRuntime();
  if (!runtime) throw new Error('The 3D viewport is not ready yet.');
  runtime.sync(project, 0, { analysis: null, editMode: false, showGrid: false, showAxes: false, followCamera: true, selection: false });
  const blob = await runtime.exportGLB();
  downloadBlob(blob, `${defaultFilename(project.name)}.glb`);
  return blob;
}

// ---------------------------------------------------------------------------
// Real frame-by-frame video export
// ---------------------------------------------------------------------------
export async function exportVideo({
  project,
  analysis,
  format = 'mp4',
  width = project.width,
  height = project.height,
  fps = project.fps,
  quality = 'high',
  start = 0,
  end = project.duration,
  includeAudio = true,
  audioBitrate = '',
  bitrate = '',
  onProgress,
  shouldCancel,
}) {
  const { container, encoder } = splitFormat(format);
  if (container === 'glb') return exportGLB(project);
  const runtime = getRuntime();
  if (!runtime) throw new Error('The 3D viewport is not ready. Open a project and try again.');

  const duration = Math.max(0.05, Number(end) - Number(start));
  const totalFrames = Math.max(1, Math.round(duration * Number(fps)));
  const png = container === 'png-sequence' || container === 'png-transparent';
  const frameType = png ? 'png' : 'jpg';
  const frameQuality = quality === 'maximum' ? 0.95 : quality === 'high' ? 0.9 : quality === 'draft' ? 0.8 : 0.85;
  const hasAudio = Boolean(project.audio?.src || (project.sfx || []).some((c) => c.src)) && includeAudio && !container.includes('sequence') && container !== 'gif';
  let jobId = null;

  const report = (patch) => onProgress?.({ totalFrames, ...patch });
  const checkCancel = () => {
    if (shouldCancel?.()) {
      const error = new Error('Export cancelled.');
      error.cancelled = true;
      throw error;
    }
  };

  report({ stage: 'init', progress: 0, message: 'Allocating render job' });
  const init = await api.post('/api/export/init', {
    format: container,
    encoder,
    width,
    height,
    fps,
    duration,
    totalFrames,
    quality,
    includeAudio: hasAudio,
    trimStart: Number(project.audio?.trimStart) || 0,
    bitrate: bitrate || undefined,
    audioBitrate: audioBitrate || undefined,
    rangeStart: Number(start) || 0,
  });
  jobId = init.job.id;

  try {
    report({ stage: 'prepare', progress: 0, message: 'Loading fonts, textures and models' });
    runtime.setCaptureSize(width, height, container === 'png-transparent');
    await runtime.prepare(project);
    checkCancel();
    // Give asynchronous text / texture builds a frame to settle.
    await new Promise((resolve) => setTimeout(resolve, 120));
    runtime.setCaptureSize(width, height, container === 'png-transparent');

    // Pipelined fast path: frames are captured sequentially on the GPU but
    // uploaded to the server in ZIP chunks (STORE, no recompression) with
    // up to 3 chunks in flight, so network time overlaps capture instead of
    // serialising hundreds of one-frame round trips.
    const CHUNK_FRAMES = 24;
    const MAX_INFLIGHT = 3;
    const inflight = new Set();
    let uploaded = 0;
    let uploadError = null;
    const flushChunk = (chunk) => {
      if (!chunk.length) return;
      const task = (async () => {
        const zip = new JSZip();
        for (const item of chunk) {
          zip.file(`frame_${String(item.index + 1).padStart(6, '0')}.${frameType}`, item.blob);
        }
        const zipBlob = await zip.generateAsync({ type: 'blob', compression: 'STORE' });
        await api.raw(`/api/export/${jobId}/frames`, zipBlob, { 'Content-Type': 'application/zip' });
        uploaded += chunk.length;
      })().catch((error) => { uploadError = error; });
      inflight.add(task);
      task.finally(() => inflight.delete(task));
    };

    let chunk = [];
    for (let index = 0; index < totalFrames; index++) {
      checkCancel();
      if (uploadError) throw new Error(`Upload failed near frame ${index + 1}/${totalFrames}: ${uploadError.message}`);
      const t = Number(start) + index / fps;
      runtime.sync(project, t, {
        analysis,
        editMode: false,
        showGrid: false,
        showAxes: false,
        followCamera: true,
        selection: false,
      });
      const blob = await runtime.captureFrame({ type: frameType, quality: frameQuality });
      chunk.push({ index, blob });
      if (chunk.length >= CHUNK_FRAMES) {
        flushChunk(chunk);
        chunk = [];
        if (inflight.size >= MAX_INFLIGHT) await Promise.race(inflight);
      }
      report({
        stage: 'render',
        progress: (((index + 1) / totalFrames) * 0.62 + (uploaded / totalFrames) * 0.2),
        message: `Rendering frame ${index + 1} / ${totalFrames} · ${uploaded} uploaded`,
        frame: index + 1,
      });
    }
    flushChunk(chunk);
    await Promise.all(inflight);
    if (uploadError) throw new Error(`Upload failed: ${uploadError.message}`);
    checkCancel();

    if (hasAudio) {
      report({ stage: 'audio', progress: 0.84, message: 'Rendering synced audio track' });
      // Use the exact same audio pipeline as preview / project save.
      const audioBlob = await useStore.getState().buildExportAudio(start, duration);
      if (audioBlob) {
        await api.raw(`/api/export/${jobId}/audio`, audioBlob, { 'Content-Type': audioBlob.type || 'audio/wav' });
      }
    }
    checkCancel();

    report({ stage: 'encode', progress: 0.9, message: container.includes('sequence') ? 'Packaging image sequence' : `Encoding ${encoder ? encoder.toUpperCase() + ' · ' : ''}${container.toUpperCase()} with FFmpeg` });
    let job = await api.post(`/api/export/${jobId}/finish`, {});
    job = job.job || job;
    if (job.state === 'error') throw new Error(job.error || 'FFmpeg encoding failed.');
    if (job.state !== 'done') {
      // Poll in case the server responded before the encoder updated state.
      for (let attempt = 0; attempt < 240; attempt++) {
        checkCancel();
        await new Promise((resolve) => setTimeout(resolve, 500));
        const status = await api.get(`/api/export/${jobId}/status`);
        job = status;
        report({
          stage: 'encode',
          progress: 0.9 + Math.min(0.09, attempt * 0.002),
          message: status.message || 'Encoding',
        });
        if (status.state === 'done') break;
        if (status.state === 'error') throw new Error(status.error || 'Encoding failed.');
      }
    }
    if (job.state !== 'done') throw new Error('The render job did not finish in time.');

    report({ stage: 'done', progress: 1, message: 'Export complete', job });
    const ext = FORMAT_EXT[container] || 'mp4';
    return { ...job, downloadUrl: job.downloadUrl || `/api/export/${jobId}/download`, filename: `${defaultFilename(project.name)}.${ext}` };
  } catch (error) {
    if (jobId) {
      try { await api.post(`/api/export/${jobId}/cancel`, {}); } catch { /* ignore */ }
    }
    throw error;
  } finally {
    runtime.endCapture();
  }
}
