import React, { useRef, useState } from 'react';
import { FileAudio, Film, Image as ImageIcon, RefreshCw, Type, Upload, Video } from 'lucide-react';
import { useStore } from '../store.js';
import { FONT_OPTIONS_2D, FONT_OPTIONS_3D, MATERIALS } from '../lib/model.js';

// Quick Replace: a template-user friendly panel (right side, above the
// Inspector). It surfaces every replaceable thing in the current project -
// text content, images, video, models, textures, background and audio -
// so users can swap content in seconds without learning the full studio.
// Every edit applies live to the scene.

function toHex6(color) {
  if (typeof color !== 'string') return '#ffffff';
  const m = color.trim().match(/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/);
  if (!m) return '#ffffff';
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  return '#' + h.toLowerCase();
}

function ColorHexInput({ value, onCommit, ariaLabel }) {
  const [draft, setDraft] = useState(null);
  const shown = draft ?? toHex6(value);
  const commit = (text) => {
    if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(String(text).trim())) onCommit(toHex6(text));
    setDraft(null);
  };
  return (
    <input
      className="qr-hex"
      value={shown}
      aria-label={ariaLabel}
      title="Font color (hex) — Enter to apply"
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => commit(e.currentTarget.value)}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(e.currentTarget.value); }}
    />
  );
}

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
  const setObjectProp = useStore((s) => s.setObjectProp);
  const selectedId = useStore((s) => s.selectedId);
  const fileRef = useRef(null);
  const pendingRef = useRef(null);
  const [busyKey, setBusyKey] = useState(null);

  const objects = project.objects || [];
  const texts = objects.filter((o) => (o.type === 'text3d' || o.type === 'text2d') && o.text);
  const mediaObjects = objects.filter((o) => o.image?.src || o.video?.src || o.model?.src || o.material?.texture?.src);
  const sfxClips = project.sfx || [];
  const hasAudio = Boolean(project.audio?.src);

  // Same proven edit path as the Inspector's Text panel, so typing replaces
  // the 3D text live (geometry rebuilds from the changed signature).
  const setText = (id, value) => setObjectProp(id, 'text.content', value, { label: 'Edit text' });

  const focusTextInput = (id) => {
    select(id);
    const el = document.getElementById(`qr-text-${id}`);
    if (el) { el.focus(); el.select(); }
  };

  const fontOptionsFor = (o) => {
    const is3d = o.type === 'text3d';
    const base = is3d ? FONT_OPTIONS_3D : FONT_OPTIONS_2D.map((f) => ({ id: f, label: f }));
    const custom = (project.fonts || [])
      .filter((f) => (is3d ? f.type === 'typeface' : true))
      .map((f) => ({ id: f.family, label: `${f.family} • custom` }));
    return [...base, ...custom];
  };

  const setTextScale = (id, axis, value) => {
    const v = Math.max(0.1, Math.min(4, Number(value) || 1));
    updateProject((p) => {
      const o = p.objects.find((x) => x.id === id);
      if (!o) return;
      o.transform.scale = o.transform.scale || [1, 1, 1];
      o.transform.scale[axis] = v;
    });
  };

  const selectedObj = selectedId && selectedId !== '__camera'
    ? objects.find((o) => o.id === selectedId)
    : null;
  const texTemplates = MATERIALS.filter((m) => m.texture?.src);
  const applyTexTemplate = (tex) => {
    if (!selectedObj) {
      toast('Select a layer first, then pick a texture template.', 'error');
      return;
    }
    updateProject((p) => {
      const t = p.objects.find((x) => x.id === selectedObj.id);
      if (!t) return;
      t.material = t.material || {};
      t.material.preset = tex.id;
      t.material.texture = { ...(t.material.texture || {}), src: tex.texture.src, repeat: tex.texture.repeat || [2, 2] };
    });
    toast(`Texture "${tex.name}" applied to ${selectedObj.name}.`, 'success');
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
            <div className="qr-textrow" key={o.id}>
              <div className="qr-row">
                <span className="qr-label" title={`${o.name} — click to edit text`} onClick={() => focusTextInput(o.id)}>{o.name}</span>
                <input
                  id={`qr-text-${o.id}`}
                  className="qr-input"
                  value={o.text.content ?? ''}
                  placeholder="Type here…"
                  onClick={(e) => select(o.id)}
                  onChange={(e) => setText(o.id, e.target.value)}
                  aria-label={`Replace text: ${o.name}`}
                />
              </div>
              <div className="qr-row qr-row2">
                <span className="qr-label" title="Font">Font</span>
                <select
                  className="qr-font"
                  value={o.text.font || ''}
                  onChange={(e) => setObjectProp(o.id, 'text.font', e.target.value, { history: true, label: 'Change font' })}
                  aria-label={`Font: ${o.name}`}
                >
                  {fontOptionsFor(o).map((f) => (
                    <option key={f.id} value={f.id}>{f.label}</option>
                  ))}
                </select>
                <input
                  type="color"
                  className="qr-color"
                  value={toHex6(o.appearance?.color)}
                  onChange={(e) => setObjectProp(o.id, 'appearance.color', e.target.value)}
                  title="Font color"
                  aria-label={`Font color: ${o.name}`}
                />
                <ColorHexInput
                  value={o.appearance?.color}
                  ariaLabel={`Font color hex: ${o.name}`}
                  onCommit={(v) => setObjectProp(o.id, 'appearance.color', v)}
                />
                <input
                  className="qr-size"
                  type="number"
                  min="0.1"
                  max="4"
                  step="0.05"
                  value={Number(o.text.size ?? 1)}
                  onChange={(e) => setObjectProp(o.id, 'text.size', Number(e.target.value) || 1)}
                  title="Font size"
                  aria-label={`Font size: ${o.name}`}
                />
                <input
                  className="qr-size"
                  type="number"
                  min="0.1"
                  max="4"
                  step="0.1"
                  value={Number(o.transform?.scale?.[0] ?? 1)}
                  onChange={(e) => setTextScale(o.id, 0, e.target.value)}
                  title="Width size (1 = normal)"
                  aria-label={`Text width: ${o.name}`}
                />
                <input
                  className="qr-size"
                  type="number"
                  min="0.1"
                  max="4"
                  step="0.1"
                  value={Number(o.transform?.scale?.[1] ?? 1)}
                  onChange={(e) => setTextScale(o.id, 1, e.target.value)}
                  title="Height size (1 = normal)"
                  aria-label={`Text height: ${o.name}`}
                />
              </div>
            </div>
          ))}
          <div className="tiny dim">Type to replace the text live — font, size, W and H update the scene instantly.</div>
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

      <div className="qr-section">
        <div className="qr-title"><ImageIcon size={11} /> Texture templates</div>
        <div className="tiny dim">
          {selectedObj ? `Click a texture to apply it to "${selectedObj.name}".` : 'Select a layer, then click a texture to apply it.'}
        </div>
        <div className="qr-tex-grid">
          {texTemplates.map((tex) => (
            <button key={tex.id} type="button" className="qr-tex" title={`Apply ${tex.name}`} onClick={() => applyTexTemplate(tex)}>
              <img src={tex.texture.src} alt="" />
              <span>{tex.name.replace(/ Texture$/, '').replace(/ Shader$/, '')}</span>
            </button>
          ))}
        </div>
      </div>

      {!texts.length && !mediaObjects.length && !hasAudio && !sfxClips.length ? (
        <div className="tiny dim" style={{ padding: '2px 2px 6px' }}>
          No text or media to replace in this project yet — add a text layer or import media from the left panel.
        </div>
      ) : null}

      <input ref={fileRef} type="file" hidden onChange={onFile} />
    </div>
  );
}
