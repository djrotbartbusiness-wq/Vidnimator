import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle, CheckCircle2, Download, Film, HardDriveDownload, Info, Play, Square, XCircle,
} from 'lucide-react';
import { useStore } from '../store.js';
import { exportVideo, downloadUrl } from '../lib/exporter.js';
import { Alert, Field, Modal, NumberInput, Select, Toggle } from './ui.jsx';

const RES = [
  { value: '854x480', label: '854 × 480 · 480p' },
  { value: '1280x720', label: '1280 × 720 · 720p' },
  { value: '1920x1080', label: '1920 × 1080 · 1080p Full HD' },
  { value: '2560x1440', label: '2560 × 1440 · 1440p QHD' },
  { value: '3840x2160', label: '3840 × 2160 · 4K UHD' },
  { value: '720x1280', label: '720 × 1280 · Vertical 720p' },
  { value: '1080x1920', label: '1080 × 1920 · Vertical 1080p' },
  { value: '1080x1080', label: '1080 × 1080 · Square' },
  { value: '1200x628', label: '1200 × 628 · Social' },
  { value: 'custom', label: 'Custom size' },
];

const FORMATS = [
  { value: 'mp4', label: 'MP4 · H.264 + AAC', hint: 'Primary delivery format. Plays everywhere.' },
  { value: 'mp4:h265', label: 'MP4 · H.265 / HEVC + AAC', hint: 'Much smaller files at the same quality. Best for 4K.' },
  { value: 'mp4:av1', label: 'MP4 · AV1 + AAC', hint: 'Most efficient modern codec. Slow to encode.' },
  { value: 'mov', label: 'MOV · H.264 + AAC', hint: 'QuickTime-friendly container for editing apps.' },
  { value: 'mov:prores', label: 'MOV · ProRes 422 HQ', hint: 'Professional mezzanine codec for post-production. Large files.' },
  { value: 'mkv', label: 'MKV · H.264 + AAC', hint: 'Flexible container, ideal archival master.' },
  { value: 'webm', label: 'WebM · VP9 + Opus', hint: 'Great for the web. Browser-native, no plug-ins.' },
  { value: 'webm:vp8', label: 'WebM · VP8 + Opus', hint: 'Older, faster WebM encoder with wider device support.' },
  { value: 'avi', label: 'AVI · MPEG-4 + MP3', hint: 'Legacy Windows container for maximum compatibility.' },
  { value: 'gif', label: 'GIF · animated (15 fps)', hint: 'Looping GIF for chat and social. No audio.' },
  { value: 'png-sequence', label: 'PNG sequence (ZIP)', hint: 'Lossless frames plus the mixed audio WAV.' },
  { value: 'jpg-sequence', label: 'JPEG sequence (ZIP)', hint: 'Smaller frames for editing elsewhere.' },
  { value: 'png-transparent', label: 'Transparent PNG sequence (ZIP)', hint: 'Alpha channel; background must be transparent.' },
  { value: 'glb', label: 'GLB · 3D scene', hint: 'Exports the current 3D scene graph as a binary glTF.' },
];

const QUALITY = [
  { value: 'draft', label: 'Draft · fast preview' },
  { value: 'standard', label: 'Standard' },
  { value: 'high', label: 'High · default' },
  { value: 'maximum', label: 'Maximum · best quality' },
];

const FORMAT_EXT = { mp4: 'mp4', webm: 'webm', mov: 'mov', mkv: 'mkv', avi: 'avi', gif: 'gif', 'png-sequence': 'zip', 'jpg-sequence': 'zip', 'png-transparent': 'zip', glb: 'glb' };
const containerOf = (value) => String(value).split(':')[0];

function humanBytes(bytes) {
  if (!bytes) return '—';
  const units = ['B', 'KB', 'MB', 'GB'];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

export default function ExportModal() {
  const project = useStore((s) => s.project);
  const analysis = useStore((s) => s.analysis);
  const setModal = useStore((s) => s.setModal);
  const setExporting = useStore((s) => s.setExporting);
  const exporting = useStore((s) => s.exporting);
  const toast = useStore((s) => s.toast);

  const [format, setFormat] = useState('mp4');
  const [res, setRes] = useState(RES.some((r) => r.value === `${project.width}x${project.height}`) ? `${project.width}x${project.height}` : 'custom');
  const [width, setWidth] = useState(project.width);
  const [height, setHeight] = useState(project.height);
  const [fps, setFps] = useState(project.fps);
  const [quality, setQuality] = useState('high');
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(project.duration);
  const [includeAudio, setIncludeAudio] = useState(true);
  const [bitrate, setBitrate] = useState('');
  const [audioBitrate, setAudioBitrate] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [logs, setLogs] = useState([]);
  const [done, setDone] = useState(null);
  const [error, setError] = useState(null);
  const cancelRef = useRef(false);

  const outW = res === 'custom' ? width : Number(String(res).split('x')[0]) || project.width;
  const outH = res === 'custom' ? height : Number(String(res).split('x')[1]) || project.height;
  const safeEnd = Math.max(Number(start) + 0.05, Math.min(project.duration, Number(end) || project.duration));
  const duration = Math.max(0.05, safeEnd - Number(start));
  const frames = Math.max(1, Math.round(duration * fps));
  const container = containerOf(format);
  const isGlb = container === 'glb';
  const isSequence = container.includes('sequence');
  const isGif = container === 'gif';
  const hasAudioSource = Boolean(project.audio?.src || (project.sfx || []).some((clip) => clip?.src));

  const estimate = useMemo(() => {
    if (isGlb) return null;
    const bitsPerPixel = quality === 'draft' ? 0.045 : quality === 'standard' ? 0.075 : quality === 'high' ? 0.1 : 0.16;
    const videoBytes = (outW * outH * fps * duration * bitsPerPixel) / 8;
    const audioBytes = includeAudio && hasAudioSource && !isSequence ? (160000 / 8) * duration : 0;
    return Math.round(videoBytes + audioBytes + (isSequence ? frames * outW * outH * 0.35 : 0));
  }, [isGlb, quality, outW, outH, fps, duration, includeAudio, hasAudioSource, isSequence, frames]);

  const close = () => {
    if (busy) return;
    setModal('export', false);
    setModal('render', false);
  };

  const pushLog = (message, kind = 'info') => {
    setLogs((prev) => {
      if (prev.length && prev[prev.length - 1].message === message) return prev;
      return [...prev.slice(-39), { message, kind, at: Date.now() }];
    });
  };

  const cancel = () => {
    cancelRef.current = true;
    setProgress((p) => ({ ...(p || {}), message: 'Cancelling…' }));
    pushLog('Cancel requested. The job will stop after the current frame.', 'err');
  };

  const begin = async () => {
    if (busy) return;
    setError(null);
    setDone(null);
    setLogs([]);
    setProgress({ stage: 'init', progress: 0, message: 'Starting export', totalFrames: frames });
    cancelRef.current = false;
    setBusy(true);
    setExporting(true, { format, width: outW, height: outH, fps, frames });
    pushLog(`Export ${format.toUpperCase()} · ${outW}×${outH} @ ${fps}fps · ${frames} frames`, 'info');
    try {
      const result = await exportVideo({
        project,
        analysis,
        format,
        width: outW,
        height: outH,
        fps,
        quality,
        start: Number(start),
        end: safeEnd,
        includeAudio: includeAudio && hasAudioSource,
        bitrate,
        audioBitrate,
        onProgress: (p) => {
          setProgress(p);
          if (p.message) pushLog(p.message, p.stage === 'done' ? 'ok' : 'info');
        },
        shouldCancel: () => cancelRef.current,
      });
      if (container === 'glb') {
        setDone({ blob: true, filename: result?.name || `${project.name}.glb`, downloadUrl: null });
        pushLog('GLB downloaded.', 'ok');
      } else {
        setDone(result);
        pushLog(`Finished · ${humanBytes(result.bytes)} · ready to download.`, 'ok');
      }
      pushLog('Export complete.', 'ok');
      toast('Export finished.', 'success');
    } catch (err) {
      if (err.cancelled || cancelRef.current) {
        pushLog('Export cancelled.', 'err');
        toast('Export cancelled.', 'warn');
      } else {
        setError(err.message);
        pushLog(`Error: ${err.message}`, 'err');
        toast(`Export failed: ${err.message}`, 'error');
      }
    } finally {
      setBusy(false);
      setExporting(false);
    }
  };

  const download = () => {
    if (!done?.downloadUrl) return;
    downloadUrl(done.downloadUrl, done.filename || `${project.name}.${FORMAT_EXT[container] || 'mp4'}`);
  };

  const pct = Math.round((progress?.progress || 0) * 100);
  const stageLabel = progress?.stage ? progress.stage.toUpperCase() : 'IDLE';

  return (
    <Modal
      title="Export & render"
      subtitle="Every frame is captured from the real Three.js scene, then encoded on the server with FFmpeg."
      icon={Film}
      onClose={close}
      size="wide"
      footer={(
        <>
          {busy ? <button type="button" className="btn danger left" onClick={cancel}><Square />Cancel export</button> : null}
          {done ? <button type="button" className="btn primary left" onClick={download}><Download />Download {FORMAT_EXT[container]?.toUpperCase()}</button> : null}
          {!busy && !done ? <button type="button" className="btn primary" onClick={begin}><Play />Start export</button> : null}
          {!busy ? <button type="button" className="btn" onClick={close}>Close</button> : null}
        </>
      )}
    >
      <div className="col" style={{ gap: 13 }}>
        {!hasAudioSource ? <Alert kind="info"><Info /><div>No audio or sound effects are assigned. Add a music track or SFX clips in the Audio panel if you want synced sound in the render.</div></Alert> : null}
        {isGif ? <Alert kind="warn"><AlertTriangle /><div>GIF renders at a fixed 15 fps with a 128-colour palette. Pick 480p for a lightweight loop.</div></Alert> : null}

        <div className="export-summary">
          <div><b>{outW}×{outH}</b><span>Resolution</span></div>
          <div><b>{fps} fps</b><span>Frame rate</span></div>
          <div><b>{frames}</b><span>Frames</span></div>
          <div><b>{duration.toFixed(2)}s</b><span>Range</span></div>
        </div>

        <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <Select label="Format" value={format} onChange={setFormat} options={FORMATS.map((f) => ({ value: f.value, label: f.label }))} />
          <Select label="Quality" value={quality} onChange={setQuality} options={QUALITY} disabled={isGlb} />
        </div>
        <div className="tiny dim" style={{ marginTop: -7 }}>{FORMATS.find((f) => f.value === format)?.hint}</div>

        <div className="insp-grid2">
          <Select
            label="Resolution"
            value={res}
            onChange={(value) => {
              setRes(value);
              if (value !== 'custom') {
                setWidth(Number(value.split('x')[0]));
                setHeight(Number(value.split('x')[1]));
              }
            }}
            options={RES}
            disabled={isGlb}
          />
          <div className="insp-grid2">
            <Field label="Width"><NumberInput value={outW} min={16} max={7680} step={2} onChange={(v) => { setRes('custom'); setWidth(Math.round(v)); }} disabled={isGlb} /></Field>
            <Field label="Height"><NumberInput value={outH} min={16} max={4320} step={2} onChange={(v) => { setRes('custom'); setHeight(Math.round(v)); }} disabled={isGlb} /></Field>
          </div>
        </div>

        <div className="insp-grid2">
          <Select label="Frame rate" value={String(fps)} onChange={(v) => setFps(Number(v))} options={[24, 25, 30, 48, 50, 60, 120].map((f) => ({ value: String(f), label: `${f} fps` }))} disabled={isGlb || isGif} />
          <div className="insp-grid2">
            <Field label="Start (s)"><NumberInput value={start} min={0} max={project.duration} step={0.1} onChange={(v) => setStart(Math.min(v, safeEnd - 0.05))} disabled={isGlb} /></Field>
            <Field label="End (s)"><NumberInput value={safeEnd} min={0.05} max={project.duration} step={0.1} onChange={(v) => setEnd(Math.max(Number(start) + 0.05, v))} disabled={isGlb} /></Field>
          </div>
        </div>

        {!isGlb ? (
          <>
            <div className="insp-grid2">
              <div className="col" style={{ gap: 4 }}>
                <Toggle label="Include mixed audio" checked={includeAudio} onChange={setIncludeAudio} hint={isGif ? 'GIF has no audio' : isSequence ? 'Sequences include a WAV file' : hasAudioSource ? 'music + SFX synced to the timeline' : 'no track assigned'} />
                <div className="spread">
                  <span className="small" style={{ color: 'var(--ink-2)' }}>Every frame captured<span className="tiny dim"> · frame-accurate</span></span>
                  <span className="chip success">ON</span>
                </div>
              </div>
              <div className="insp-grid2">
                <Field label="Video bitrate" hint="empty = CRF quality"><input value={bitrate} onChange={(e) => setBitrate(e.target.value)} placeholder="e.g. 12M" /></Field>
                <Field label="Audio bitrate" hint="empty = quality preset"><input value={audioBitrate} onChange={(e) => setAudioBitrate(e.target.value)} placeholder="e.g. 192k" /></Field>
              </div>
            </div>
            <div className="tiny dim">Estimated size: <b style={{ color: 'var(--ink-2)' }}>{humanBytes(estimate)}</b> · {FORMAT_EXT[container]?.toUpperCase()} · {isSequence ? 'ZIP package with frames + audio' : 'encoded by FFmpeg on the server'}</div>
          </>
        ) : (
          <Alert kind="info"><Info /><div>GLB exports the live scene graph: meshes, materials, lights and transforms. Keyframed motion is baked at the current playhead time.</div></Alert>
        )}

        {progress || logs.length ? (
          <div className="col" style={{ gap: 6 }}>
            <div className="spread tiny">
              <span className="mono" style={{ letterSpacing: '0.06em' }}>{stageLabel} {busy ? `· ${pct}%` : ''}</span>
              <span className="dim">{progress?.message || ''}</span>
            </div>
            <div className="export-progress"><div className="bar" style={{ width: `${Math.max(0, Math.min(100, pct))}%` }} /></div>
            <div className="export-log">
              {logs.map((log, i) => <div key={`${log.at}-${i}`} className={log.kind}>{log.message}</div>)}
            </div>
          </div>
        ) : null}

        {error ? <Alert kind="error"><XCircle /><div>{error}</div></Alert> : null}
        {done ? (
          <Alert kind="success">
            <CheckCircle2 />
            <div>
              {container === 'glb' ? 'GLB downloaded.' : <>Export ready · {humanBytes(done.bytes)}. <button type="button" className="btn sm primary" onClick={download}><HardDriveDownload />Download again</button></>}
            </div>
          </Alert>
        ) : null}

        <div className="tiny dim">
          Frames are captured at the chosen resolution (480p up to 4K) and streamed to the server in parallel ZIP chunks while rendering continues, then encoded with the bundled FFmpeg using fast presets — H.264, H.265, AV1, ProRes, VP9/VP8, MPEG-4 or animated GIF. Music and timeline SFX are mixed into the audio track. Jobs stay available for six hours. PNG sequences are packaged as ZIP files that include the mixed WAV.
        </div>
        {exporting ? <Alert kind="warn"><AlertTriangle /><div>The viewport is paused while frames are captured so the preview cannot overwrite render frames.</div></Alert> : null}
        <div className="tiny dim" style={{ fontFamily: 'var(--mono)' }}>job endpoint: /api/export · bundled ffmpeg</div>
      </div>
    </Modal>
  );
}
