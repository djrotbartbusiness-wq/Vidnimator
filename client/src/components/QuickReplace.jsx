import React, { useRef, useState } from 'react';
import { FileAudio, Film, Image as ImageIcon, RefreshCw, Type, Upload, Video } from 'lucide-react';
import { useStore } from '../store.js';

// Quick Replace: a template-user friendly panel (right side, above the
// Inspector). It surfaces every replaceable thing in the current project -
// text content, images, video, models, textures, background and audio -
// so users can swap content in seconds without learning the full studio.
// Every edit applies live to the scene.

function probeDuration(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(audio.duration || 0); };
    audio.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    audio.src = url;
  });
}

export default function QuickReplace() {
  const project = useStore((s) => s.project);
  const updateProject = useStore((s) => s.updateProject);
  const updateSfx = useStore((s) => s.updateSfx);
  const uploadMedia = useStore((s) => s.uploadMedia);
  const toast = useStore((s) => s.toast);
  const select = useStore((s) => s.select);
  const fileRef = useRef(null);
  const pendingRef = useRef(null);
  const [busyKey, setBusyKey] = useState(null);

  const objects = project.objects || [];
  const texts = objects.filter((o) => (o.type === 'text3d' || o.type === 'text2d') && o.text);
  const mediaObjects = objects.filter((o) => o.image?.src || o.video?.src || o.model?.src || o.material?.texture?.src);
  const sfxClips = project.sfx || [];
  const hasAudio = Boolean(project.audio?.src);

  const setText = (id, value) => {
    updateProject((p) => {
      const o = p.objects.find((x) => x.id === id);
      if (o?.text) o.text.content = value;
    });
  };

  const pick = (key, kind, accept, apply) => {
    pendingRef.current = { key, kind, apply };
    if (fileRef.current) {
      fileRef.current.accept = accept;
      fileRef.current.value = '';
      fileRef.current.click();
    }
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    const pending = pendingRef.current;
    pendingRef.current = null;
    if (!file || !pending) return;
    setBusyKey(pending.key);
    try {
      const asset = await uploadMedia(file, pending.kind);
      await pending.apply(asset.url, file);
      toast(`Replaced with "${file.name}".`, 'success');
    } catch (err) {
      toast(`Replace failed: ${err.message}`, 'error');
    } finally {
      setBusyKey(null);
    }
  };

  const replaceBtn = (key, onPick, label = 'Replace') => (
    <button
      type="button"
      className="btn sm"
      disabled={busyKey === key}
      onClick={(e) => { e.stopPropagation(); onPick(); }}
    >
      <Upload size={11} />{busyKey === key ? '…' : label}
    </button>
  );

  const mediaThumb = (o) => {
    if (o.image?.src) return <img className="qr-thumb" src={o.image.src} alt="" />;
    if (o.material?.texture?.src) return <img className="qr-thumb" src={o.material.texture.src} alt="" />;
    if (o.video?.src) return <span className="qr-thumb qr-icon"><Video size={15} /></span>;
    if (o.model?.src) return <span className="qr-thumb qr-icon"><Film size={15} /></span>;
    return <span className="qr-thumb qr-icon"><ImageIcon size={15} /></span>;
  };

  return (
    <div className="quick-replace">
      <div className="qr-head">
        <RefreshCw size={13} />
        <b>Quick Replace</b>
        <span className="tiny dim">text, photos &amp; audio update live</span>
      </div>

      {texts.length ? (
        <div className="qr-section">
          <div className="qr-title"><Type size={11} /> Text ({texts.length})</div>
          {texts.map((o) => (
            <div className="qr-row" key={o.id}>
              <span className="qr-label" title={o.name} onClick={() => select(o.id)}>{o.name}</span>
              <input
                className="qr-input"
                value={o.text.content ?? ''}
                placeholder="Type here…"
                onChange={(e) => setText(o.id, e.target.value)}
                aria-label={`Replace text: ${o.name}`}
              />
            </div>
          ))}
        </div>
      ) : null}

      {mediaObjects.length || project.background ? (
        <div className="qr-section">
          <div className="qr-title"><ImageIcon size={11} /> Images &amp; media ({mediaObjects.length + (project.background?.image ? 1 : 0)})</div>
          {project.background?.image ? (
            <div className="qr-row">
              <img className="qr-thumb" src={project.background.image} alt="" />
              <span className="qr-label">Background image</span>
              {replaceBtn('bg', () => pick('bg', 'image', 'image/*', (url) => updateProject((p) => { p.background.image = url; })))}
            </div>
          ) : null}
          {mediaObjects.map((o) => {
            const kind = o.video?.src ? 'video' : o.model?.src ? 'model' : 'image';
            const accept = kind === 'video' ? 'video/*' : kind === 'model' ? '.glb,.gltf,model/gltf-binary,model/gltf+json' : 'image/*';
            const key = `media-${o.id}`;
            return (
              <div className="qr-row" key={o.id}>
                {mediaThumb(o)}
                <span className="qr-label" title={o.name} onClick={() => select(o.id)}>{o.name}</span>
                {replaceBtn(key, () => pick(key, kind, accept, (url) => updateProject((p) => {
                  const t = p.objects.find((x) => x.id === o.id);
                  if (!t) return;
                  if (t.image && (o.image?.src || !t.video?.src)) t.image = { ...(t.image || {}), src: url };
                  if (o.video?.src) t.video = { ...(t.video || {}), src: url };
                  if (o.model?.src) t.model = { ...(t.model || {}), src: url };
                  if (!o.image?.src && !o.video?.src && !o.model?.src && t.material?.texture) t.material.texture = { ...t.material.texture, src: url };
                })))}
              </div>
            );
          })}
        </div>
      ) : null}

      {hasAudio || sfxClips.length ? (
        <div className="qr-section">
          <div className="qr-title"><FileAudio size={11} /> Audio ({(hasAudio ? 1 : 0) + sfxClips.length})</div>
          {hasAudio ? (
            <div className="qr-row">
              <span className="qr-thumb qr-icon"><FileAudio size={15} /></span>
              <span className="qr-label" title={project.audio.name}>
                {project.audio.name}
                <span className="tiny dim"> · {Math.round(Number(project.audio.duration) || 0)}s</span>
              </span>
              {replaceBtn('audio', () => pick('audio', 'audio', 'audio/*', async (url, file) => {
                const duration = await probeDuration(file);
                updateProject((p) => {
                  p.audio = {
                    ...(p.audio || {}),
                    name: file.name.replace(/\.[^.]+$/, ''),
                    src: url,
                    duration: duration || p.audio?.duration || 10,
                    trimStart: 0, trimEnd: 0, muted: false, loop: true,
                    volume: p.audio?.volume ?? 0.9,
                  };
                });
              }))}
            </div>
          ) : null}
          {sfxClips.map((clip) => {
            const key = `sfx-${clip.id}`;
            return (
              <div className="qr-row" key={clip.id}>
                <span className="qr-thumb qr-icon"><FileAudio size={15} /></span>
                <span className="qr-label" title={clip.name}>
                  {clip.name}
                  <span className="tiny dim"> · SFX</span>
                </span>
                {replaceBtn(key, () => pick(key, 'audio', 'audio/*', (url, file) => {
                  updateSfx(clip.id, { src: url, name: file.name.replace(/\.[^.]+$/, '') });
                }))}
              </div>
            );
          })}
        </div>
      ) : null}

      {!texts.length && !mediaObjects.length && !hasAudio && !sfxClips.length ? (
        <div className="tiny dim" style={{ padding: '2px 2px 6px' }}>
          No text or media to replace in this project yet — add a text layer or import media from the left panel.
        </div>
      ) : null}

      <input ref={fileRef} type="file" hidden onChange={onFile} />
    </div>
  );
}
