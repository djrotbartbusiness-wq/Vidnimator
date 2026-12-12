import React, { useMemo, useRef, useState } from 'react';
import {
  Aperture, AudioLines, BadgeCheck, Boxes, CaseSensitive, ChevronRight, CircleDot,
  Eye, EyeOff, FileImage, Film, Folder, Layers as LayersIcon, Lightbulb, Lock, LockOpen,
  Palette, RotateCcw, Sparkles, Trash2, Type, Upload, Wand2, Waves, X, Camera, Focus,
  SlidersHorizontal, Image as ImageIcon, Flame, Rocket, Wind, CloudFog, Vibrate,
} from 'lucide-react';
import { useStore, selectSelected, selectTracks } from '../store.js';
import {
  MATERIALS, SHAPES, PARTICLE_PRESETS, TRACK_GROUPS, FONT_OPTIONS_3D, FONT_OPTIONS_2D,
  MATERIALS as MATS, CAMERA_PRESETS, ANIMATION_PRESETS, TYPE_LABELS, deg2rad, rad2deg,
  DEFAULT_EFFECTS, applyMaterial, FILTER_PRESETS, filterPresetPatch,
  DEFAULT_PHYSICS, DEFAULT_TAIL, TAIL_PRESETS, DEFAULT_GLARE, DEFAULT_SHAKE, BACKGROUND_IMAGES,
} from '../lib/model.js';
import { ColorField, Empty, Field, NumberInput, Section, Select, Slider, Toggle, Vec3 } from './ui.jsx';

const ICONS = {
  text3d: Type, text2d: CaseSensitive, image: ImageIcon, video: Film, logo: BadgeCheck,
  model: Boxes, shape: Boxes, particles: Sparkles, light: Lightbulb, group: Folder, camera: Camera,
};

const BANDS = [
  ['subBass', 'Sub Bass'], ['bass', 'Bass'], ['lowMid', 'Low Mid'], ['mid', 'Mid'],
  ['highMid', 'High Mid'], ['treble', 'Treble'], ['volume', 'Volume'],
];

const AUDIO_PROPS = [
  ['appearance.glow', 'Glow'], ['appearance.opacity', 'Opacity'], ['appearance.emissiveIntensity', 'Emission'],
  ['transform.scale.x', 'Scale X'], ['transform.scale.y', 'Scale Y'], ['transform.scale.z', 'Scale Z'],
  ['transform.position.x', 'Position X'], ['transform.position.y', 'Position Y'], ['transform.position.z', 'Position Z'],
  ['transform.rotation.z', 'Rotation Z'], ['text.size', 'Font Size'], ['text.reveal', 'Reveal'],
  ['particles.speed', 'Particle Speed'], ['particles.size', 'Particle Size'], ['particles.opacity', 'Particle Opacity'],
];

function hasKeyAt(track, time) {
  return Array.isArray(track) && track.some((k) => Math.abs(Number(k.t) - Number(time)) < 1e-3);
}

function KeyButton({ objectId, path }) {
  const time = useStore((s) => s.time);
  const project = useStore((s) => s.project);
  const addKeyframe = useStore((s) => s.addKeyframe);
  const removeKeyframe = useStore((s) => s.removeKeyframe);
  const track = objectId === '__camera'
    ? project.camera.tracks?.[path]
    : project.objects.find((o) => o.id === objectId)?.tracks?.[path];
  const on = hasKeyAt(track, time);
  return (
    <button
      type="button"
      className={`kf-btn ${on ? 'on' : ''}`}
      title={on ? 'Remove keyframe at playhead' : 'Add keyframe at playhead'}
      onClick={() => (on ? removeKeyframe(objectId, path, time) : addKeyframe(objectId, path))}
    />
  );
}

function Row({ label, objectId, path, children, hint }) {
  return (
    <div className="insp-row" title={hint || path || undefined}>
      <span className="label">{label}</span>
      <div className="prop">
        <div className="grow">{children}</div>
        {objectId && path ? <KeyButton objectId={objectId} path={path} /> : null}
      </div>
    </div>
  );
}

function TextureSlot({ id, target, label, field, hint }) {
  const fileRef = useRef(null);
  const toast = useStore((s) => s.toast);
  const uploadMedia = useStore((s) => s.uploadMedia);
  const setObjectProp = useStore((s) => s.setObjectProp);
  const path = field ? `material.texture.${field}` : 'image.src';
  const value = field
    ? useStore((s) => s.project.objects.find((o) => o.id === target))?.material?.texture?.[field]
    : useStore((s) => s.project.objects.find((o) => o.id === target))?.image?.src;

  const upload = async (file) => {
    if (!file) return;
    try {
      const asset = await uploadMedia(file, 'image');
      setObjectProp(target, path, asset.url, { history: true, label: `Replace ${label.toLowerCase()}` });
      toast(`${label} texture replaced.`, 'success');
    } catch (error) {
      toast(error.message, 'error');
    }
  };

  return (
    <div className="texture-row" style={{ marginTop: 2 }}>
      <div className="texture-thumb" style={value ? { backgroundImage: `url(${value})` } : undefined}>
        {!value ? <FileImage size={13} style={{ margin: 10, color: 'var(--ink-4)' }} /> : null}
      </div>
      <div className="texture-info">
        <b>{value ? String(value).split('/').pop() : `No ${label.toLowerCase()}`}</b>
        <span>{hint || (value ? 'Click replace to swap' : 'PNG, JPG, WEBP, SVG')}</span>
      </div>
      <input
        ref={fileRef}
        type="file"
        hidden
        accept="image/png,image/jpeg,image/webp,image/svg+xml"
        onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }}
      />
      <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>
        {value ? 'Replace' : 'Import'}
      </button>
      {value ? <button type="button" className="iconbtn sm" title="Clear texture" onClick={() => setObjectProp(target, path, null, { history: true, label: `Clear ${label.toLowerCase()}` })}><X /></button> : null}
    </div>
  );
}

function AudioMappings({ target, maps }) {
  const addAudioMap = useStore((s) => s.addAudioMap);
  const updateAudioMap = useStore((s) => s.updateAudioMap);
  const removeAudioMap = useStore((s) => s.removeAudioMap);
  const audio = useStore((s) => s.project.audio);

  return (
    <Section title={`Audio Reaction${maps.length ? ` · ${maps.length}` : ''}`} defaultOpen={maps.length > 0} actions={<Waves size={10} />}>
      {!audio ? <div className="tiny dim">Add an audio track from the Audio tab to make these mappings audible.</div> : null}
      {maps.map((m) => (
        <div key={m.id} className="audio-map" style={{ border: '1px solid var(--line)', padding: 6, display: 'grid', gap: 5, marginBottom: 4 }}>
          <div className="am-head">
            <b>{m.band.toUpperCase()} → {m.prop}</b>
            <button type="button" className="iconbtn sm danger" title="Remove mapping" onClick={() => removeAudioMap(target, m.id)}><Trash2 /></button>
          </div>
          <div className="insp-grid2">
            <Select value={m.band} onChange={(v) => updateAudioMap(target, m.id, { band: v })} options={BANDS.map(([value, label]) => ({ value, label }))} />
            <Select value={m.prop} onChange={(v) => updateAudioMap(target, m.id, { prop: v })} options={AUDIO_PROPS.map(([value, label]) => ({ value, label }))} />
          </div>
          <div className="insp-grid2">
            <Select value={m.mode} onChange={(v) => updateAudioMap(target, m.id, { mode: v })} options={[{ value: 'add', label: 'Add to base' }, { value: 'set', label: 'Set value' }, { value: 'multiply', label: 'Multiply base' }]} />
            <Field label="Min / Max">
              <div className="vec" style={{ gridTemplateColumns: '1fr 1fr' }}>
                <NumberInput value={m.min} step={0.05} onChange={(v) => updateAudioMap(target, m.id, { min: v })} />
                <NumberInput value={m.max} step={0.05} onChange={(v) => updateAudioMap(target, m.id, { max: v })} />
              </div>
            </Field>
          </div>
          {[
            ['sensitivity', 'Sensitivity', 0.1, 4, 0.05],
            ['smoothing', 'Smoothing', 0, 0.95, 0.01],
            ['attack', 'Attack', 0, 1, 0.01],
            ['release', 'Release', 0, 2, 0.01],
            ['threshold', 'Threshold', 0, 0.95, 0.01],
            ['curve', 'Curve', 0.2, 4, 0.05],
          ].map(([key, label, min, max, step]) => (
            <div key={key} className="row" style={{ gap: 6 }}>
              <span className="label" style={{ width: 56 }}>{label}</span>
              <Slider value={m[key]} min={min} max={max} step={step} onChange={(v) => updateAudioMap(target, m.id, { [key]: v })} />
            </div>
          ))}
        </div>
      ))}
      <button type="button" className="btn sm block" onClick={() => addAudioMap(target, { band: 'bass', prop: 'transform.scale.y', max: 0.2 })}><AudioLines />Add audio mapping</button>
    </Section>
  );
}

// ---------------------------------------------------------------------------
// Object panels
// ---------------------------------------------------------------------------
function TransformPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  return (
    <Section title="Transform">
      <Row label="Position" objectId={id} path="transform.position.x">
        <Vec3 value={obj.transform.position} step={0.05} onChange={(v) => setObjectProp(id, 'transform.position', v, { label: 'Move layer' })} />
      </Row>
      <Row label="Rotation" objectId={id} path="transform.rotation.y" hint="Degrees">
        <Vec3
          value={obj.transform.rotation.map((r) => Number(rad2deg(r).toFixed(2)))}
          step={1}
          onChange={(v) => setObjectProp(id, 'transform.rotation', v.map((d) => deg2rad(d)), { label: 'Rotate layer' })}
        />
      </Row>
      <Row label="Scale" objectId={id} path="transform.scale.y">
        <Vec3 value={obj.transform.scale} step={0.01} onChange={(v) => setObjectProp(id, 'transform.scale', v.map((n) => Math.max(0.0001, n)), { label: 'Scale layer' })} />
      </Row>
    </Section>
  );
}

function AppearancePanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  return (
    <Section title="Appearance">
      <Row label="Opacity %" objectId={id} path="appearance.opacity">
        <Slider percent value={obj.appearance.opacity ?? 1} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'appearance.opacity', v)} />
      </Row>
      <ColorField label="Base color" value={obj.appearance.color} onChange={(v) => setObjectProp(id, 'appearance.color', v)} />
      <ColorField label="Emissive" value={obj.appearance.emissive} onChange={(v) => setObjectProp(id, 'appearance.emissive', v)} />
      <Row label="Emission" objectId={id} path="appearance.emissiveIntensity">
        <Slider value={obj.appearance.emissiveIntensity ?? 0} min={0} max={5} step={0.05} onChange={(v) => setObjectProp(id, 'appearance.emissiveIntensity', v)} />
      </Row>
      <Row label="Glow %" objectId={id} path="appearance.glow" hint="of maximum">
        <Slider percent value={obj.appearance.glow ?? 0} min={0} max={3} step={0.02} onChange={(v) => setObjectProp(id, 'appearance.glow', v)} />
      </Row>
      <Select
        label="Glow direction"
        value={obj.appearance.glowMode || 'all'}
        onChange={(v) => setObjectProp(id, 'appearance.glowMode', v, { history: true, label: 'Glow direction' })}
        options={[
          { value: 'all', label: 'Everywhere (whole element)' },
          { value: 'facing', label: 'Facing camera' },
          { value: 'directional', label: 'Custom direction' },
        ]}
      />
      {(obj.appearance.glowMode || 'all') === 'directional' ? (
        <Row label="Glow direction vector" hint="world direction">
          <Vec3 value={obj.appearance.glowDir || [0, 1, 0.4]} step={0.1} onChange={(v) => setObjectProp(id, 'appearance.glowDir', v)} />
        </Row>
      ) : null}
      {(obj.appearance.glowMode || 'all') !== 'all' ? (
        <Row label="Glow falloff" hint="higher = tighter beam">
          <Slider value={obj.appearance.glowSharp ?? 2.5} min={1} max={8} step={0.1} onChange={(v) => setObjectProp(id, 'appearance.glowSharp', v)} />
        </Row>
      ) : (
        <div className="tiny dim">Everywhere glows the whole surface. Facing camera or a custom direction glows only the faces pointing that way.</div>
      )}
      <Row label="Metalness %" objectId={id} path="appearance.metalness">
        <Slider percent value={obj.appearance.metalness ?? 0} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'appearance.metalness', v)} />
      </Row>
      <Row label="Roughness %" objectId={id} path="appearance.roughness">
        <Slider percent value={obj.appearance.roughness ?? 0} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'appearance.roughness', v)} />
      </Row>
      <Row label="Reflections %" objectId={id} path="appearance.reflectivity" hint="env light on textures">
        <Slider percent value={obj.appearance.reflectivity ?? 0.6} min={0} max={2} step={0.02} onChange={(v) => setObjectProp(id, 'appearance.reflectivity', v)} />
      </Row>
      <div className="insp-grid2">
        <Select label="Blend" value={obj.appearance.blendMode || 'normal'} onChange={(v) => setObjectProp(id, 'appearance.blendMode', v)} options={['normal', 'additive', 'multiply']} />
        <Select label="Faces" value={obj.appearance.side || 'front'} onChange={(v) => setObjectProp(id, 'appearance.side', v)} options={[{ value: 'front', label: 'Front' }, { value: 'back', label: 'Back' }, { value: 'double', label: 'Double' }]} />
      </div>
      <Toggle label="Unlit / flat shading" checked={!!obj.appearance.unlit} onChange={(v) => setObjectProp(id, 'appearance.unlit', v)} />
      <Toggle label="Receive light / shadows" checked={obj.appearance.shadow !== false} onChange={(v) => setObjectProp(id, 'appearance.shadow', v)} />
    </Section>
  );
}

function TextPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const fonts = useStore((s) => s.project.fonts || []);
  const is3d = obj.type === 'text3d';
  const baseFonts = is3d ? FONT_OPTIONS_3D : FONT_OPTIONS_2D.map((f) => ({ id: f, label: f }));
  const custom = fonts.filter((f) => (is3d ? f.type === 'typeface' : true)).map((f) => ({ id: f.family, label: `${f.family} · custom` }));
  return (
    <Section title="Text">
      <Field label="Content">
        <textarea
          rows={2}
          value={obj.text.content}
          onChange={(e) => setObjectProp(id, 'text.content', e.target.value, { label: 'Edit text' })}
          style={{ resize: 'vertical', minHeight: 42 }}
        />
      </Field>
      <Select label="Font" value={obj.text.font} onChange={(v) => setObjectProp(id, 'text.font', v, { history: true, label: 'Change font' })} options={[...baseFonts, ...custom]} />
      <div className="insp-grid2">
        <Row label="Size" objectId={id} path="text.size">
          <NumberInput value={obj.text.size} step={0.01} min={0.01} onChange={(v) => setObjectProp(id, 'text.size', v)} />
        </Row>
        <Row label="Tracking" objectId={id} path="text.letterSpacing">
          <NumberInput value={obj.text.letterSpacing} step={0.01} onChange={(v) => setObjectProp(id, 'text.letterSpacing', v)} />
        </Row>
      </div>
      <div className="insp-grid2">
        <Select label="Align" value={obj.text.align} onChange={(v) => setObjectProp(id, 'text.align', v)} options={['left', 'center', 'right']} />
        <Select label="Weight" value={String(obj.text.weight)} onChange={(v) => setObjectProp(id, 'text.weight', Number(v))} options={['300', '400', '500', '600', '700', '800', '900']} />
      </div>
      {is3d ? (
        <>
          <div className="insp-grid2">
            <Row label="Extrude" objectId={id} path="text.extrude">
              <NumberInput value={obj.text.extrude} step={0.01} min={0} onChange={(v) => setObjectProp(id, 'text.extrude', v, { label: 'Extrusion' })} />
            </Row>
            <Row label="Bevel" objectId={id} path="text.bevel">
              <NumberInput value={obj.text.bevel} step={0.005} min={0} onChange={(v) => setObjectProp(id, 'text.bevel', v)} />
            </Row>
          </div>
          <div className="insp-grid2">
            <Field label="Bevel size"><NumberInput value={obj.text.bevelSize} step={0.002} min={0} onChange={(v) => setObjectProp(id, 'text.bevelSize', v)} /></Field>
            <Field label="Bevel segs"><NumberInput value={obj.text.bevelSegments} step={1} min={0} max={8} onChange={(v) => setObjectProp(id, 'text.bevelSegments', Math.round(v))} /></Field>
          </div>
          <div className="insp-grid2">
            <Field label="Outline"><NumberInput value={obj.text.outline} step={0.001} min={0} onChange={(v) => setObjectProp(id, 'text.outline', v)} /></Field>
            <ColorField label="Outline color" value={obj.text.outlineColor} onChange={(v) => setObjectProp(id, 'text.outlineColor', v)} />
          </div>
          <div className="insp-grid2">
            <Select label="Split" value={obj.text.splitMode} onChange={(v) => setObjectProp(id, 'text.splitMode', v, { history: true, label: 'Text split' })} options={[{ value: 'none', label: 'Off' }, { value: 'letter', label: 'Letters' }, { value: 'word', label: 'Words' }]} />
            <Select label="Style" value={obj.text.splitStyle} onChange={(v) => setObjectProp(id, 'text.splitStyle', v)} options={[{ value: 'explode', label: 'Explode' }, { value: 'assemble', label: 'Assemble' }, { value: 'scatter', label: 'Scatter' }]} />
          </div>
          <Row label="Split progress" objectId={id} path="text.splitProgress">
            <Slider value={obj.text.splitProgress} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'text.splitProgress', v)} />
          </Row>
          <Row label="Reveal" objectId={id} path="text.reveal">
            <Slider value={obj.text.reveal} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'text.reveal', v)} />
          </Row>
          <div className="insp-grid2">
            <Field label="Split radius"><NumberInput value={obj.text.splitRadius} step={0.1} min={0} onChange={(v) => setObjectProp(id, 'text.splitRadius', v)} /></Field>
            <Field label="Split spin"><NumberInput value={obj.text.splitSpin} step={0.1} onChange={(v) => setObjectProp(id, 'text.splitSpin', v)} /></Field>
          </div>
          <Toggle label="Drop shadow" checked={obj.text.shadow !== false} onChange={(v) => setObjectProp(id, 'text.shadow', v)} />
          <Toggle label="Gradient fill" checked={!!obj.text.gradient?.enabled} onChange={(v) => setObjectProp(id, 'text.gradient.enabled', v)} />
          {obj.text.gradient?.enabled ? (
            <div className="insp-grid2">
              <ColorField label="Gradient from" value={obj.text.gradient.from} onChange={(v) => setObjectProp(id, 'text.gradient.from', v)} />
              <ColorField label="Gradient to" value={obj.text.gradient.to} onChange={(v) => setObjectProp(id, 'text.gradient.to', v)} />
            </div>
          ) : null}
        </>
      ) : (
        <div className="insp-grid2">
          <Row label="Line height" objectId={id} path="text.lineHeight">
            <NumberInput value={obj.text.lineHeight} step={0.05} min={0.4} onChange={(v) => setObjectProp(id, 'text.lineHeight', v)} />
          </Row>
          <Row label="Reveal" objectId={id} path="text.reveal">
            <NumberInput value={obj.text.reveal} step={0.01} min={0} max={1} onChange={(v) => setObjectProp(id, 'text.reveal', v)} />
          </Row>
        </div>
      )}
    </Section>
  );
}

function ImagePanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const crop = obj.image.crop || { x: 0, y: 0, w: 1, h: 1 };
  const setCrop = (patch) => setObjectProp(id, 'image.crop', { ...crop, ...patch });
  return (
    <Section title="Image">
      <TextureSlot target={id} label="Image" />
      <div className="insp-grid2">
        <Select label="Fit" value={obj.image.fit} onChange={(v) => setObjectProp(id, 'image.fit', v)} options={[{ value: 'contain', label: 'Contain' }, { value: 'cover', label: 'Cover' }, { value: 'stretch', label: 'Stretch' }]} />
        <Row label="Opacity">
          <Slider value={obj.image.opacity ?? 1} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'image.opacity', v)} />
        </Row>
      </div>
      <Row label="Crop X"><Slider value={crop.x ?? 0} min={0} max={0.9} step={0.01} onChange={(v) => setCrop({ x: v })} /></Row>
      <Row label="Crop Y"><Slider value={crop.y ?? 0} min={0} max={0.9} step={0.01} onChange={(v) => setCrop({ y: v })} /></Row>
      <Row label="Crop width"><Slider value={crop.w ?? 1} min={0.05} max={1} step={0.01} onChange={(v) => setCrop({ w: v })} /></Row>
      <Row label="Crop height"><Slider value={crop.h ?? 1} min={0.05} max={1} step={0.01} onChange={(v) => setCrop({ h: v })} /></Row>
      {(crop.x > 0 || crop.y > 0 || crop.w < 1 || crop.h < 1) ? (
        <button type="button" className="btn sm ghost" onClick={() => setCrop({ x: 0, y: 0, w: 1, h: 1 })}>Reset crop</button>
      ) : null}
      <div className="tiny dim">Replace, fit and crop preserve every transform and appearance keyframe on this layer.</div>
    </Section>
  );
}

function VideoPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const fileRef = useRef(null);
  const uploadMedia = useStore((s) => s.uploadMedia);
  const toast = useStore((s) => s.toast);
  return (
    <Section title="Video">
      <div className="texture-row">
        <div className="texture-thumb" style={{ display: 'grid', placeItems: 'center' }}><Film size={14} style={{ color: 'var(--ink-4)' }} /></div>
        <div className="texture-info"><b>{obj.video.src ? String(obj.video.src).split('/').pop() : 'No video'}</b><span>MP4 / WEBM / MOV</span></div>
        <input ref={fileRef} type="file" hidden accept="video/mp4,video/webm,video/quicktime" onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const asset = await uploadMedia(file, 'video');
            setObjectProp(id, 'video.src', asset.url, { history: true, label: 'Replace video' });
          } catch (error) { toast(error.message, 'error'); }
        }} />
        <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>Replace</button>
      </div>
      <Toggle label="Muted" checked={obj.video.muted !== false} onChange={(v) => setObjectProp(id, 'video.muted', v)} />
      <Toggle label="Loop" checked={obj.video.loop !== false} onChange={(v) => setObjectProp(id, 'video.loop', v)} />
    </Section>
  );
}

function ShapePanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  return (
    <Section title="Geometry">
      <Select label="Shape" value={obj.shape.kind} onChange={(v) => setObjectProp(id, 'shape.kind', v, { history: true, label: 'Change shape' })} options={SHAPES.map((s) => ({ value: s.kind, label: s.label }))} />
      <Row label="Segments"><NumberInput value={obj.shape.radialSegments} step={1} min={3} max={128} onChange={(v) => setObjectProp(id, 'shape.radialSegments', Math.round(v))} /></Row>
      <Toggle label="Wireframe" checked={!!obj.shape.wireframe} onChange={(v) => setObjectProp(id, 'shape.wireframe', v)} />
    </Section>
  );
}

function ModelPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const fileRef = useRef(null);
  const uploadMedia = useStore((s) => s.uploadMedia);
  const toast = useStore((s) => s.toast);
  return (
    <Section title="3D Model">
      <div className="texture-row">
        <div className="texture-thumb" style={{ display: 'grid', placeItems: 'center' }}><Boxes size={14} style={{ color: 'var(--ink-4)' }} /></div>
        <div className="texture-info"><b>{obj.model.src ? String(obj.model.src).split('/').pop() : 'No model'}</b><span>GLB / GLTF</span></div>
        <input ref={fileRef} type="file" hidden accept=".glb,.gltf,model/gltf-binary,model/gltf+json" onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          try {
            const asset = await uploadMedia(file, 'model');
            setObjectProp(id, 'model.src', asset.url, { history: true, label: 'Replace model' });
          } catch (error) { toast(error.message, 'error'); }
        }} />
        <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>Replace</button>
      </div>
      <div className="tiny dim">Transforms, material overrides and keys stay attached to this layer.</div>
    </Section>
  );
}

function ParticlesPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const p = obj.particles;
  return (
    <Section title="Particle System">
      <Select label="Preset" value={p.preset} onChange={(v) => {
        const preset = PARTICLE_PRESETS.find((x) => x.id === v);
        setObjectProp(id, 'particles', { ...p, preset: v, ...(preset ? { color: preset.color, color2: preset.color2, blend: preset.blend, gravity: preset.gravity ?? p.gravity } : {}) }, { history: true, label: 'Particle preset' });
      }} options={PARTICLE_PRESETS.map((x) => ({ value: x.id, label: x.label }))} />
      <div className="insp-grid2">
        <ColorField label="Color A" value={p.color} onChange={(v) => setObjectProp(id, 'particles.color', v)} />
        <ColorField label="Color B" value={p.color2} onChange={(v) => setObjectProp(id, 'particles.color2', v)} />
      </div>
      <div className="insp-grid2">
        <Row label="Amount"><NumberInput value={p.count} step={50} min={1} max={5000} onChange={(v) => setObjectProp(id, 'particles.count', Math.round(v))} /></Row>
        <Row label="Size" objectId={id} path="particles.size"><NumberInput value={p.size} step={0.005} min={0.001} onChange={(v) => setObjectProp(id, 'particles.size', v)} /></Row>
      </div>
      <Row label="Speed" objectId={id} path="particles.speed"><Slider value={p.speed} min={0} max={4} step={0.02} onChange={(v) => setObjectProp(id, 'particles.speed', v)} /></Row>
      <div className="insp-grid2">
        <Row label="Lifetime"><NumberInput value={p.lifetime} step={0.1} min={0.2} onChange={(v) => setObjectProp(id, 'particles.lifetime', v)} /></Row>
        <Row label="Gravity" objectId={id} path="particles.gravity"><NumberInput value={p.gravity} step={0.02} onChange={(v) => setObjectProp(id, 'particles.gravity', v)} /></Row>
      </div>
      <Row label="Opacity" objectId={id} path="particles.opacity"><Slider value={p.opacity} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'particles.opacity', v)} /></Row>
      <Select label="Blend" value={p.blend} onChange={(v) => setObjectProp(id, 'particles.blend', v)} options={['additive', 'normal']} />
      <div className="insp-grid2">
        <Field label="Spread X"><NumberInput value={p.area?.[0] ?? 7} step={0.5} min={0} onChange={(v) => setObjectProp(id, 'particles.area', [v, p.area?.[1] ?? 3, p.area?.[2] ?? 3])} /></Field>
        <Field label="Spread Y"><NumberInput value={p.area?.[1] ?? 3} step={0.5} min={0} onChange={(v) => setObjectProp(id, 'particles.area', [p.area?.[0] ?? 7, v, p.area?.[2] ?? 3])} /></Field>
      </div>
    </Section>
  );
}

function LightPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  return (
    <Section title="Light">
      <Select label="Type" value={obj.light.lightType} onChange={(v) => setObjectProp(id, 'light.lightType', v, { history: true, label: 'Light type' })} options={[{ value: 'point', label: 'Point' }, { value: 'spot', label: 'Spot' }, { value: 'directional', label: 'Directional' }, { value: 'ambient', label: 'Ambient' }]} />
      <ColorField label="Color" value={obj.light.color} onChange={(v) => setObjectProp(id, 'light.color', v)} />
      <Row label="Intensity"><Slider value={obj.light.intensity} min={0} max={250} step={1} onChange={(v) => setObjectProp(id, 'light.intensity', v)} /></Row>
      <div className="insp-grid2">
        <Field label="Distance"><NumberInput value={obj.light.distance} step={0.5} min={0} onChange={(v) => setObjectProp(id, 'light.distance', v)} /></Field>
        <Field label="Angle"><NumberInput value={obj.light.angle} step={0.05} min={0} max={1.57} onChange={(v) => setObjectProp(id, 'light.angle', v)} /></Field>
      </div>
      <Field label="Penumbra"><Slider value={obj.light.penumbra} min={0} max={1} step={0.01} onChange={(v) => setObjectProp(id, 'light.penumbra', v)} /></Field>
      <Toggle label="Cast shadows" checked={obj.light.castShadow !== false} onChange={(v) => setObjectProp(id, 'light.castShadow', v)} />
    </Section>
  );
}

function MaterialPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const texture = obj.material.texture || {};
  const setTex = (field, value, label) => setObjectProp(id, `material.texture.${field}`, value, { history: Boolean(label), label });
  return (
    <Section title="Material & Texture">
      <div className="material-grid">
        {MATERIALS.map((m) => (
          <button
            key={m.id}
            type="button"
            className={`material-swatch ${obj.material.preset === m.id ? 'active' : ''} ${obj.material.preset === 'wireframe' ? 'wire' : ''}`}
            style={{ '--swatch': m.swatch }}
            title={m.name}
            onClick={() => {
              const next = applyMaterial(obj, m.id);
              setObjectProp(id, 'appearance', next.appearance, { history: true, label: `Material: ${m.name}` });
              setObjectProp(id, 'material', next.material);
              if (next.shape?.wireframe) setObjectProp(id, 'shape.wireframe', true);
            }}
          >
            <span>{m.name}</span>
          </button>
        ))}
      </div>
      <TextureSlot target={id} label="Base color map" field="src" hint="PNG, JPG, WEBP, SVG · keeps keyframes" />
      <div className="insp-grid2">
        <TextureSlot target={id} label="Normal map" field="normalMap" />
        <TextureSlot target={id} label="Bump map" field="bumpMap" />
      </div>
      <div className="insp-grid2">
        <Field label="Repeat U"><NumberInput value={(texture.repeat || [1, 1])[0]} step={0.1} onChange={(v) => setTex('repeat', [v, (texture.repeat || [1, 1])[1]])} /></Field>
        <Field label="Repeat V"><NumberInput value={(texture.repeat || [1, 1])[1]} step={0.1} onChange={(v) => setTex('repeat', [(texture.repeat || [1, 1])[0], v])} /></Field>
      </div>
      <div className="insp-grid2">
        <Field label="Offset U"><NumberInput value={(texture.offset || [0, 0])[0]} step={0.01} onChange={(v) => setTex('offset', [v, (texture.offset || [0, 0])[1]])} /></Field>
        <Field label="Offset V"><NumberInput value={(texture.offset || [0, 0])[1]} step={0.01} onChange={(v) => setTex('offset', [(texture.offset || [0, 0])[0], v])} /></Field>
      </div>
      <div className="insp-grid2">
        <Field label="Rotation"><NumberInput value={rad2deg(texture.rotation || 0)} step={1} onChange={(v) => setTex('rotation', deg2rad(v))} /></Field>
        <Field label="Bump scale"><NumberInput value={texture.bumpScale} step={0.002} onChange={(v) => setTex('bumpScale', v)} /></Field>
      </div>
      <div className="insp-grid2">
        <Select label="Wrap U" value={texture.wrapS || 'repeat'} onChange={(v) => setTex('wrapS', v)} options={['repeat', 'clamp', 'mirror']} />
        <Select label="Wrap V" value={texture.wrapT || 'repeat'} onChange={(v) => setTex('wrapT', v)} options={['repeat', 'clamp', 'mirror']} />
      </div>
      <Select label="Filtering" value={texture.filtering || 'linear'} onChange={(v) => setTex('filtering', v)} options={[{ value: 'linear', label: 'Linear' }, { value: 'nearest', label: 'Nearest' }]} />
      <div className="tiny dim">UV wrapping, filtering and normal/bump maps apply to this layer only.</div>
    </Section>
  );
}

function PhysicsPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const phys = {
    ...DEFAULT_PHYSICS,
    ...(obj.physics || {}),
    wind: obj.physics?.wind || DEFAULT_PHYSICS.wind,
    velocity: obj.physics?.velocity || DEFAULT_PHYSICS.velocity,
    spin: obj.physics?.spin || DEFAULT_PHYSICS.spin,
  };
  const set = (path, value, history = false) => setObjectProp(id, path, value, history ? { history: true, label: 'Physics' } : {});
  return (
    <Section title="Physics" defaultOpen={!!phys.enabled} actions={<Wind size={10} />}>
      <Toggle label="Physics simulation" checked={!!phys.enabled} onChange={(v) => set('physics.enabled', v, true)} hint="no keyframes needed" />
      {phys.enabled ? (
        <>
          <Row label="Gravity"><Slider value={phys.gravity} min={0} max={20} step={0.1} onChange={(v) => set('physics.gravity', v)} /></Row>
          <Row label="Bounce"><Slider value={phys.bounce} min={0} max={1} step={0.01} onChange={(v) => set('physics.bounce', v)} /></Row>
          <Row label="Damping"><Slider value={phys.damping} min={0} max={2} step={0.01} onChange={(v) => set('physics.damping', v)} /></Row>
          <Row label="Floor Y"><Slider value={phys.floorY} min={-6} max={6} step={0.05} onChange={(v) => set('physics.floorY', v)} /></Row>
          <Row label="Initial velocity" hint="units / sec"><Vec3 value={phys.velocity} step={0.1} onChange={(v) => set('physics.velocity', v)} /></Row>
          <Row label="Wind force"><Vec3 value={phys.wind} step={0.1} onChange={(v) => set('physics.wind', v)} /></Row>
          <Row label="Spin" hint="degrees / sec"><Vec3 value={phys.spin} step={5} onChange={(v) => set('physics.spin', v)} /></Row>
          <div className="tiny dim">The layer starts at its position at t=0, then gravity, wind and bounce take over. Deterministic — preview and export match frame for frame.</div>
        </>
      ) : (
        <div className="tiny dim">Enable physics to drop, throw or bounce this layer with gravity instead of keyframes. Great for falling rocks, debris and playful titles.</div>
      )}
    </Section>
  );
}

function ShakePanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const shake = { ...DEFAULT_SHAKE, enabled: false, ...(obj.fx?.shake || {}) };
  const set = (field, value, history = false) => setObjectProp(id, `fx.shake.${field}`, value, history ? { history: true, label: 'Shake FX' } : {});
  return (
    <Section title="Shake FX" defaultOpen actions={<Vibrate size={10} />}>
      <Toggle label="Shake enabled" checked={!!shake.enabled} onChange={(v) => set('enabled', v, true)} hint="position + rotation jitter" />
      {shake.enabled ? (
        <>
          <Row label="Intensity" hint="world units"><Slider value={shake.intensity} min={0} max={1} step={0.005} onChange={(v) => set('intensity', v)} /></Row>
          <Row label="Frequency" hint="Hz"><Slider value={shake.frequency} min={1} max={30} step={0.25} onChange={(v) => set('frequency', v)} /></Row>
          <Row label="Rotation shake" hint="degrees"><Slider value={shake.rotation} min={0} max={25} step={0.1} onChange={(v) => set('rotation', v)} /></Row>
          <Row label="Decay" hint="0 = constant"><Slider value={shake.decay} min={0} max={2} step={0.02} onChange={(v) => set('decay', v)} /></Row>
          <div className="tiny dim">Deterministic layered shake (each layer gets its own pattern from its id). Preview and export match exactly.</div>
        </>
      ) : (
        <div className="tiny dim">Add impact, rumble or handheld energy to this element without a single keyframe — great for explosions, engines and bass hits.</div>
      )}
    </Section>
  );
}

function GlarePanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const glare = { ...DEFAULT_GLARE, enabled: false, ...(obj.fx?.glare || {}), offset: obj.fx?.glare?.offset || DEFAULT_GLARE.offset };
  const set = (field, value, history = false) => setObjectProp(id, `fx.glare.${field}`, value, history ? { history: true, label: 'Element glare' } : {});
  return (
    <Section title="Element Glare" defaultOpen actions={<Sparkles size={10} />}>
      <Toggle label="Glare halo" checked={!!glare.enabled} onChange={(v) => set('enabled', v, true)} hint="lens-style shine on this element" />
      {glare.enabled ? (
        <>
          <Row label="Intensity"><Slider value={glare.intensity} min={0} max={1.5} step={0.01} onChange={(v) => set('intensity', v)} /></Row>
          <Row label="Size"><Slider value={glare.size} min={0.2} max={8} step={0.05} onChange={(v) => set('size', v)} /></Row>
          <ColorField label="Glare color" value={glare.color} onChange={(v) => set('color', v)} />
          <Row label="Offset X"><Slider value={glare.offset[0]} min={-3} max={3} step={0.05} onChange={(v) => set('offset', [v, glare.offset[1]])} /></Row>
          <Row label="Offset Y"><Slider value={glare.offset[1]} min={-3} max={3} step={0.05} onChange={(v) => set('offset', [glare.offset[0], v])} /></Row>
          <div className="tiny dim">A soft additive halo + streak that rides on this layer. Distinct from scene-wide Bloom in the FX tab.</div>
        </>
      ) : null}
    </Section>
  );
}

const TAIL_ICONS = { fairy: Sparkles, magic: Wand2, smoke: CloudFog, asteroid: Rocket };

function TailPanel({ obj, id }) {
  const setObjectProp = useStore((s) => s.setObjectProp);
  const tail = { ...DEFAULT_TAIL, enabled: false, ...(obj.fx?.tail || {}) };
  const set = (field, value, history = false) => setObjectProp(id, `fx.tail.${field}`, value, history ? { history: true, label: 'Tail FX' } : {});
  const applyPreset = (preset) => {
    setObjectProp(id, 'fx.tail', { ...tail, enabled: true, type: preset.id, color: preset.color, color2: preset.color2, size: preset.size, length: preset.length }, { history: true, label: `Tail: ${preset.label}` });
  };
  return (
    <Section title="Tail FX" defaultOpen={!!tail.enabled} actions={<Sparkles size={10} />}>
      <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
        {TAIL_PRESETS.map((preset) => {
          const Icon = TAIL_ICONS[preset.id] || Sparkles;
          return (
            <button
              key={preset.id}
              type="button"
              className={`btn sm ${tail.enabled && tail.type === preset.id ? 'primary' : ''}`}
              onClick={() => applyPreset(preset)}
              title={preset.label}
            >
              <Icon />{preset.label}
            </button>
          );
        })}
      </div>
      <Toggle label="Tail enabled" checked={!!tail.enabled} onChange={(v) => set('enabled', v, true)} />
      {tail.enabled ? (
        <>
          <Select label="Tail type" value={tail.type} onChange={(v) => set('type', v, true)} options={[
            { value: 'fairy', label: 'Fairy Trail — sparkling dust' },
            { value: 'magic', label: 'Magic Swirl — spiralling motes' },
            { value: 'smoke', label: 'Smoke Trail — soft puffs' },
            { value: 'asteroid', label: 'Asteroid Trail — hot debris' },
          ]} />
          <Row label="Length (sec)"><Slider value={tail.length} min={0.2} max={4} step={0.05} onChange={(v) => set('length', v)} /></Row>
          <Row label="Particles"><Slider value={tail.count} min={10} max={400} step={5} onChange={(v) => set('count', Math.round(v))} /></Row>
          <Row label="Particle size"><Slider value={tail.size} min={0.01} max={0.4} step={0.005} onChange={(v) => set('size', v)} /></Row>
          <Row label="Spread"><Slider value={tail.spread} min={0} max={0.8} step={0.01} onChange={(v) => set('spread', v)} /></Row>
          <Row label="Opacity"><Slider value={tail.opacity} min={0} max={1} step={0.01} onChange={(v) => set('opacity', v)} /></Row>
          <div className="insp-grid2">
            <ColorField label="Core color" value={tail.color} onChange={(v) => set('color', v)} />
            <ColorField label="Trail color" value={tail.color2} onChange={(v) => set('color2', v)} />
          </div>
          <div className="tiny dim">The tail follows this layer's past positions — combine with animation or physics for comet, rocket and wand trails.</div>
        </>
      ) : (
        <div className="tiny dim">Pick a trail style above to stream fairy dust, magic swirls, smoke or asteroid debris behind this layer.</div>
      )}
    </Section>
  );
}

function AnimationPanel({ obj, id }) {
  const applyAnimationPreset = useStore((s) => s.applyAnimationPreset);
  const tracks = obj.tracks || {};
  return (
    <Section title={`Animation · ${Object.keys(tracks).length} tracks`} defaultOpen={false}>
      <div className="asset-grid three">
        {ANIMATION_PRESETS.map((p) => (
          <button key={p.id} type="button" className="asset-tile" title={`${p.group} · applies real keyframes`} onClick={() => applyAnimationPreset(p.id)}>
            <Wand2 /><span>{p.label}</span><em>{p.group}</em>
          </button>
        ))}
      </div>
      {Object.keys(tracks).length ? (
        <button type="button" className="btn sm danger block" onClick={() => setObjectTracks(id, {})}><Trash2 />Clear all keyframes</button>
      ) : null}
    </Section>
  );
}

function setObjectTracks(id, tracks) {
  const store = useStore.getState();
  store.updateProject((p) => { const o = p.objects.find((x) => x.id === id); if (o) o.tracks = tracks; }, { history: true, label: 'Clear keyframes' });
}

function CameraPanel() {
  const project = useStore((s) => s.project);
  const cameraSlot = useStore((s) => s.cameraSlot || 'main');
  const setUI = useStore((s) => s.setUI);
  const ensureCameraSlot = useStore((s) => s.ensureCameraSlot);
  const deleteCameraSlot = useStore((s) => s.deleteCameraSlot);
  const setCameraCut = useStore((s) => s.setCameraCut);
  const removeCameraCut = useStore((s) => s.removeCameraCut);
  const camera = cameraSlot === 'main' ? project.camera : (project.cameras?.[cameraSlot] || project.camera);
  const setCameraField = useStore((s) => s.setCameraField);
  const applyCameraPreset = useStore((s) => s.applyCameraPreset);
  const clearCameraTracks = useStore((s) => s.clearCameraTracks);
  const customCameraPresets = useStore((s) => s.customCameraPresets);
  const saveCustomCameraPreset = useStore((s) => s.saveCustomCameraPreset);
  const applyCustomCameraPreset = useStore((s) => s.applyCustomCameraPreset);
  const deleteCustomCameraPreset = useStore((s) => s.deleteCustomCameraPreset);
  const [presetName, setPresetName] = useState('');
  const dof = camera.dof || {};
  return (
    <>
      <Section title="Camera">
        <Select label="Projection" value={camera.type} onChange={(v) => setCameraField('type', 0, v, { history: true })} options={[{ value: 'perspective', label: 'Perspective' }, { value: 'orthographic', label: 'Orthographic' }]} />
        <Row label="Position" objectId="__camera" path="camera.position.x">
          <Vec3 value={camera.position} step={0.1} onChange={(v) => setCameraField('position', 0, v[0], { autoKey: true })} />
        </Row>
        <Row label="Target" objectId="__camera" path="camera.target.x">
          <Vec3 value={camera.target} step={0.1} onChange={(v) => v.forEach((n, i) => setCameraField('target', i, n, { autoKey: true }))} />
        </Row>
        <div className="insp-grid2">
          <Row label="FOV"><Slider value={camera.fov} min={10} max={120} step={1} onChange={(v) => setCameraField('fov', 0, v, { autoKey: true })} /></Row>
          <Field label="Near / Far"><div className="vec" style={{ gridTemplateColumns: '1fr 1fr' }}><NumberInput value={camera.near} step={0.1} min={0.01} onChange={(v) => setCameraField('near', 0, v)} /><NumberInput value={camera.far} step={10} min={1} onChange={(v) => setCameraField('far', 0, v)} /></div></Field>
        </div>
        <button type="button" className="btn sm block" onClick={() => window.dispatchEvent(new CustomEvent('vid:align-camera'))}>Align to viewport view</button>
      </Section>
      <Section title="Depth of field" defaultOpen={!!dof.enabled}>
        <Toggle label="Enable DOF" checked={!!dof.enabled} onChange={(v) => setCameraField('dof', 0, { enabled: v })} />
        <Row label="Focus"><Slider value={dof.focus ?? 10} min={0.1} max={80} step={0.1} onChange={(v) => setCameraField('dof', 0, { focus: v })} /></Row>
        <Row label="Aperture"><Slider value={dof.aperture ?? 0.02} min={0} max={0.2} step={0.001} onChange={(v) => setCameraField('dof', 0, { aperture: v })} /></Row>
        <Row label="Max blur"><Slider value={dof.maxblur ?? 0.01} min={0} max={0.05} step={0.001} onChange={(v) => setCameraField('dof', 0, { maxblur: v })} /></Row>
      </Section>
      <Section title="Cameras & cuts" defaultOpen={false}>
        <div className="row" style={{ gap: 4 }}>
          {[['main', 'Main'], ['cam2', 'Cam 2'], ['cam3', 'Cam 3']].map(([slot, label]) => (
            <button
              key={slot}
              type="button"
              className={`btn sm grow ${cameraSlot === slot ? 'primary' : ''}`}
              title={slot === 'main' ? 'Main camera' : project.cameras?.[slot] ? `Edit ${label}` : `Create ${label} (copy of main)`}
              onClick={() => {
                if (slot !== 'main' && !project.cameras?.[slot]) ensureCameraSlot(slot);
                setUI({ cameraSlot: slot });
              }}
            >
              {label}{slot !== 'main' && !project.cameras?.[slot] ? ' +' : ''}
            </button>
          ))}
        </div>
        <div className="tiny dim">
          Editing: {cameraSlot === 'main' ? 'Main camera' : cameraSlot} — fields and presets below apply to this camera.
          {cameraSlot !== 'main' && !project.cameras?.[cameraSlot] ? ' (copy of Main until you change it)' : ''}
        </div>
        {cameraSlot !== 'main' ? (
          <button type="button" className="btn sm block" onClick={() => deleteCameraSlot(cameraSlot)}><Trash2 size={12} />Delete {cameraSlot}</button>
        ) : null}
        <div className="row" style={{ gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="tiny dim">Cut at playhead:</span>
          <button type="button" className="btn sm" onClick={() => setCameraCut('main')}>→ Main</button>
          <button type="button" className="btn sm" disabled={!project.cameras?.cam2} onClick={() => setCameraCut('cam2')}>→ Cam 2</button>
          <button type="button" className="btn sm" disabled={!project.cameras?.cam3} onClick={() => setCameraCut('cam3')}>→ Cam 3</button>
        </div>
        {(project.cameraSwitches || []).map((sw, i) => (
          <div className="row tiny" key={`${sw.t}-${sw.camera}-${i}`} style={{ gap: 6, alignItems: 'center' }}>
            <span className="mono">{Number(sw.t).toFixed(2)}s → {sw.camera}</span>
            <button type="button" className="iconbtn sm" title="Remove cut" onClick={() => removeCameraCut(sw.t)}><X size={11} /></button>
          </div>
        ))}
        <div className="tiny dim">Cuts switch instantly at their time. Before the first cut the Main camera is used.</div>
      </Section>
      <Section title="Camera moves" defaultOpen>
        <div className="asset-grid three">
          {CAMERA_PRESETS.map((p) => (
            <button key={p.id} type="button" className="asset-tile" onClick={() => applyCameraPreset(p.id)}><Film /><span>{p.label}</span></button>
          ))}
        </div>
        {customCameraPresets.length ? (
          <>
            <div className="tiny dim" style={{ marginTop: 8 }}>Custom presets</div>
            <div className="asset-grid three">
              {customCameraPresets.map((p) => (
                <button key={p.id} type="button" className="asset-tile" onClick={() => applyCustomCameraPreset(p.id)} title="Apply custom camera move">
                  <Film /><span>{p.name}</span>
                  <span
                    className="tiny"
                    style={{ color: 'var(--ink-3)', cursor: 'pointer' }}
                    title="Delete preset"
                    onClick={(e) => { e.stopPropagation(); deleteCustomCameraPreset(p.id); }}
                  >×</span>
                </button>
              ))}
            </div>
          </>
        ) : null}
        <div className="row" style={{ gap: 4, marginTop: 8 }}>
          <input value={presetName} onChange={(e) => setPresetName(e.target.value)} placeholder="Name your camera move" style={{ flex: 1, minWidth: 0 }} />
          <button type="button" className="btn sm" onClick={() => { saveCustomCameraPreset(presetName); setPresetName(''); }}>Save preset</button>
        </div>
        <div className="tiny dim">Moves loop seamlessly over long timelines and audio (e.g. a 3-minute track).</div>
        <button type="button" className="btn sm block" onClick={clearCameraTracks}><RotateCcw />Clear camera animation</button>
        <button type="button" className="btn sm block" onClick={() => window.dispatchEvent(new CustomEvent('vid:focus-selected'))}><Focus />Focus selected layer</button>
      </Section>
    </>
  );
}

function BackgroundImage({ onUpload }) {
  const fileRef = useRef(null);
  const image = useStore((s) => s.project.background.image);
  const uploadMedia = useStore((s) => s.uploadMedia);
  const toast = useStore((s) => s.toast);
  const upload = async (file) => {
    if (!file) return;
    try {
      const asset = await uploadMedia(file, 'image');
      onUpload(asset.url);
    } catch (error) { toast(error.message, 'error'); }
  };
  return (
    <div className="texture-row">
      <div className="texture-thumb" style={image ? { backgroundImage: `url(${image})` } : undefined}>
        {!image ? <FileImage size={13} style={{ margin: 10, color: 'var(--ink-4)' }} /> : null}
      </div>
      <div className="texture-info">
        <b>{image ? String(image).split('/').pop() : 'No background image'}</b>
        <span>PNG, JPG, WEBP, SVG</span>
      </div>
      <input ref={fileRef} type="file" hidden accept="image/png,image/jpeg,image/webp,image/svg+xml" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
      <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}>{image ? 'Replace' : 'Import'}</button>
      {image ? <button type="button" className="iconbtn sm" title="Clear background image" onClick={() => onUpload(null)}><X /></button> : null}
    </div>
  );
}

const MOTION_BLUR_PRESETS = [
  { label: 'Subtle', amount: 0.25 },
  { label: 'Cinematic', amount: 0.45 },
  { label: 'Action', amount: 0.65 },
  { label: 'Smear', amount: 0.85 },
];

// Per-project motion blur (Scene tab, every workspace mode): temporal
// frame accumulation in the composer, reset on capture start and jumps.
function MotionBlurPanel() {
  const motionBlur = useStore((s) => s.project.effects?.motionBlur);
  const updateProject = useStore((s) => s.updateProject);
  const current = { enabled: false, amount: 0.4, ...(motionBlur || {}) };
  const set = (patch, history = false) => updateProject((p) => {
    p.effects = p.effects || {};
    p.effects.motionBlur = { enabled: false, amount: 0.4, ...(p.effects.motionBlur || {}), ...patch };
  }, history ? { history: true, label: 'Motion blur' } : {});
  return (
    <Section title="Motion Blur" defaultOpen actions={<Vibrate size={10} />}>
      <Toggle label="Motion blur" checked={!!current.enabled} onChange={(v) => set({ enabled: v }, true)} hint="smears fast movement" />
      {current.enabled ? (
        <>
          <Row label="Amount %">
            <Slider percent value={current.amount} min={0} max={1} step={0.01} onChange={(v) => set({ amount: v })} />
          </Row>
          <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
            {MOTION_BLUR_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                className={`btn sm ${Math.abs((current.amount ?? 0) - preset.amount) < 0.02 ? 'primary' : ''}`}
                onClick={() => set({ enabled: true, amount: preset.amount }, true)}
                title={`${preset.label} motion blur (${Math.round(preset.amount * 100)}%)`}
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="tiny dim">Applies to this project only — preview and exported video both carry the trails. Scrubbing or starting an export resets the trail so old frames never bleed in.</div>
        </>
      ) : (
        <div className="tiny dim">Off for this project. Enable it for speed ramps, whip pans and action titles.</div>
      )}
    </Section>
  );
}

function ScenePanel() {
  const project = useStore((s) => s.project);
  const updateProject = useStore((s) => s.updateProject);
  const setUI = useStore((s) => s.setUI);
  const setModal = useStore((s) => s.setModal);
  const previewQuality = useStore((s) => s.previewQuality);
  const bg = project.background;
  const setBg = (patch, label) => updateProject((p) => { p.background = { ...p.background, ...patch }; }, { history: true, label: label || 'Background' });
  return (
    <>
      <Section title="Project">
        <div className="insp-grid2">
          <Field label="Width"><NumberInput value={project.width} step={10} min={16} onChange={(v) => updateProject((p) => { p.width = Math.round(v); }, { history: true, label: 'Resolution' })} /></Field>
          <Field label="Height"><NumberInput value={project.height} step={10} min={16} onChange={(v) => updateProject((p) => { p.height = Math.round(v); }, { history: true, label: 'Resolution' })} /></Field>
        </div>
        <div className="insp-grid2">
          <Select label="Frame rate" value={String(project.fps)} onChange={(v) => updateProject((p) => { p.fps = Number(v); }, { history: true, label: 'Frame rate' })} options={['24', '25', '30', '50', '60']} />
          <Field label="Duration (s)"><NumberInput value={project.duration} step={0.5} min={0.5} onChange={(v) => useStore.getState().setDuration(v)} /></Field>
        </div>
        <Select label="Preview quality" value={previewQuality} onChange={(v) => setUI({ previewQuality: v })} options={[{ value: 'draft', label: 'Draft (fast)' }, { value: 'standard', label: 'Standard' }, { value: 'high', label: 'High' }, { value: 'maximum', label: 'Maximum' }]} />
      </Section>
      <Section title="Background">
        <Select value={bg.type} onChange={(v) => setBg({ type: v }, 'Background type')} options={[{ value: 'gradient', label: 'Gradient' }, { value: 'solid', label: 'Solid color' }, { value: 'image', label: 'Image' }, { value: 'transparent', label: 'Transparent' }]} />
        {bg.type !== 'transparent' ? (
          <div className="insp-grid2">
            <ColorField label="Color" value={bg.color} onChange={(v) => setBg({ color: v })} />
            {bg.type === 'gradient' ? <ColorField label="Color 2" value={bg.color2} onChange={(v) => setBg({ color2: v })} /> : null}
          </div>
        ) : null}
        {bg.type === 'image' ? (
          <>
            <BackgroundImage onUpload={(url) => setBg({ image: url }, 'Background image')} />
            <span className="label" style={{ marginTop: 6 }}>Built-in backdrops</span>
            <div className="media-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(72px, 1fr))' }}>
              {[...BACKGROUND_IMAGES, { id: 'tex-water', label: 'Water', src: '/media/tex/water.png' }, { id: 'tex-land', label: 'Land', src: '/media/tex/land.png' }, { id: 'tex-rock', label: 'Rock', src: '/media/tex/rock.png' }, { id: 'tex-marble', label: 'Marble', src: '/media/tex/marble.png' }].map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="template-card"
                  title={preset.label}
                  style={bg.image === preset.src ? { borderColor: 'var(--cyan)' } : undefined}
                  onClick={() => setBg({ image: preset.src }, 'Background image')}
                >
                  <img src={preset.src} alt={preset.label} style={{ aspectRatio: '16/10' }} />
                  <span className="tc-body" style={{ display: 'block' }}><b>{preset.label}</b></span>
                </button>
              ))}
            </div>
            <div className="tiny dim">Or upload your own image above — it becomes the full-frame background.</div>
          </>
        ) : null}
      </Section>
      <MotionBlurPanel />
      <Section title="Environment & Fog" defaultOpen={false}>
        <Select label="Lighting preset" value={project.environment.preset} onChange={(v) => updateProject((p) => { p.environment.preset = v; }, { history: true, label: 'Environment' })} options={[{ value: 'studio', label: 'Studio' }, { value: 'golden', label: 'Golden Hour' }, { value: 'noir', label: 'Noir' }, { value: 'neon', label: 'Neon Night' }]} />
        <Row label="Environment"><Slider value={project.environment.intensity ?? 0.9} min={0} max={2.5} step={0.02} onChange={(v) => updateProject((p) => { p.environment.intensity = v; })} /></Row>
        <Toggle label="Fog" checked={!!bg.fog?.enabled} onChange={(v) => setBg({ fog: { ...bg.fog, enabled: v } }, 'Fog')} />
        {bg.fog?.enabled ? (
          <>
            <ColorField label="Fog color" value={bg.fog.color} onChange={(v) => setBg({ fog: { ...bg.fog, color: v } })} />
            <div className="insp-grid2">
              <Field label="Near"><NumberInput value={bg.fog.near} step={1} onChange={(v) => setBg({ fog: { ...bg.fog, near: v } })} /></Field>
              <Field label="Far"><NumberInput value={bg.fog.far} step={1} onChange={(v) => setBg({ fog: { ...bg.fog, far: v } })} /></Field>
            </div>
          </>
        ) : null}
      </Section>
      <Section title="Audio" defaultOpen={false}>
        <button type="button" className="btn sm block" onClick={() => setModal('audio', true)}><AudioLines />Open audio panel</button>
      </Section>
    </>
  );
}

const EFFECT_CONTROLS = {
  bloom: [['strength', 'Strength', 0, 3, 0.02], ['radius', 'Radius', 0, 2, 0.01], ['threshold', 'Threshold', 0, 1, 0.01]],
  chromatic: [['amount', 'Amount', 0, 0.02, 0.0002]],
  vignette: [['amount', 'Amount', 0, 1, 0.01]],
  grain: [['amount', 'Amount', 0, 0.3, 0.002]],
  grade: [['contrast', 'Contrast', 0.5, 2, 0.01], ['saturation', 'Saturation', 0, 2, 0.01], ['temperature', 'Temperature', -1, 1, 0.01]],
  distortion: [['amount', 'Amount', 0, 1, 0.01]],
  dof: [['blur', 'Blur', 0, 0.05, 0.001]],
  motionBlur: [['amount', 'Amount', 0, 1, 0.01]],
  lensFlare: [['intensity', 'Intensity', 0, 2, 0.01]],
  scanlines: [['amount', 'Density', 0, 1, 0.01]],
  glitch: [['amount', 'Amount', 0, 1, 0.01]],
  pixelate: [['amount', 'Amount', 0, 1, 0.01]],
  kaleidoscope: [['segments', 'Segments', 2, 24, 1]],
  neon: [['amount', 'Amount', 0, 1, 0.01]],
  thermal: [['amount', 'Amount', 0, 1, 0.01]],
};

function EffectsPanel() {
  const effects = useStore((s) => s.project.effects);
  const updateProject = useStore((s) => s.updateProject);
  const applyEffect = useStore((s) => s.applyEffect);
  const set = (field, patch, history = false) => updateProject((p) => { p.effects[field] = { ...p.effects[field], ...patch }; }, history ? { history: true, label: 'Effect' } : {});
  const applyFilterPreset = (id) => {
    const patch = filterPresetPatch(id);
    if (!patch) return;
    updateProject((p) => {
      const next = {};
      for (const [field, defaults] of Object.entries(DEFAULT_EFFECTS)) {
        next[field] = { ...defaults, ...(patch[field] || {}), enabled: Boolean(patch[field]?.enabled) };
      }
      p.effects = next;
    }, { history: true, label: 'Filter preset' });
  };
  return (
    <>
      <Section title="Filter Looks" defaultOpen actions={<Sparkles size={10} />}>
        <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
          {FILTER_PRESETS.map((preset) => (
            <button key={preset.id} type="button" className="btn sm" onClick={() => applyFilterPreset(preset.id)} title={`Apply the ${preset.label} filter look`}>
              <Sparkles />{preset.label}
            </button>
          ))}
        </div>
        <div className="tiny dim">One click grades the whole frame. Fine-tune individual effects below.</div>
      </Section>
      {Object.entries(DEFAULT_EFFECTS).map(([field, defaults]) => {
        const current = { ...defaults, ...(effects[field] || {}) };
        const controls = EFFECT_CONTROLS[field] || [];
        return (
          <Section key={field} title={field === 'dof' ? 'Depth of Field' : field === 'motionBlur' ? 'Motion Blur' : field === 'lensFlare' ? 'Lens Flare' : field[0].toUpperCase() + field.slice(1)} defaultOpen={!!current.enabled} actions={<Aperture size={10} />}>
            <Toggle label="Enabled" checked={!!current.enabled} onChange={(v) => (v ? applyEffect(field) : set(field, { enabled: false }, true))} />
            {controls.map(([key, label, min, max, step]) => (
              <Row key={key} label={max <= 1 ? `${label} %` : label}>
                <Slider percent={max <= 1} value={current[key]} min={min} max={max} step={step} onChange={(v) => set(field, { [key]: v })} />
              </Row>
            ))}
            {field === 'lensFlare' ? (
              <ColorField label="Flare color" value={current.color} onChange={(v) => set(field, { color: v })} />
            ) : null}
            <div className="tiny dim">Rendered in the composer and captured into video frames.</div>
          </Section>
        );
      })}
    </>
  );
}

export default function Inspector() {
  const selected = useStore(selectSelected);
  const selectedId = useStore((s) => s.selectedId);
  const tab = useStore((s) => s.inspectorTab);
  const setUI = useStore((s) => s.setUI);
  const renameObject = useStore((s) => s.renameObject);
  const toggleVisible = useStore((s) => s.toggleVisible);
  const toggleLock = useStore((s) => s.toggleLock);
  const duplicateSelected = useStore((s) => s.duplicateSelected);
  const deleteSelected = useStore((s) => s.deleteSelected);
  const select = useStore((s) => s.select);
  const project = useStore((s) => s.project);
  const camera = selectedId === '__camera';

  const obj = selected;
  const Icon = camera ? Camera : (obj ? ICONS[obj.type] || LayersIcon : SlidersHorizontal);
  const title = camera ? 'Scene Camera' : obj ? obj.name : 'No layer selected';
  const subtitle = camera ? `${camera} · ${project.camera.type}` : obj ? `${TYPE_LABELS[obj.type] || obj.type}${obj.parentId ? ' · child' : ''}` : 'Select a layer or the camera';

  const maps = camera ? (project.camera.audioMap || []) : (obj?.audioMap || []);

  const user = useStore((s) => s.user);
  const advancedMode = useStore((s) => s.advancedMode);
  const advanced = Boolean(user && advancedMode);

  const tabs = useMemo(() => ([
    { id: 'object', label: camera ? 'Camera' : 'Layer' },
    { id: 'scene', label: 'Scene' },
    ...(advanced ? [{ id: 'effects', label: 'FX' }] : []),
  ]), [camera, advanced]);

  return (
    <div className="inspector">
      <div className="inspector-tabs">
        {tabs.map((t) => (
          <button key={t.id} type="button" className={tab === t.id ? 'active' : ''} onClick={() => setUI({ inspectorTab: t.id })}>{t.label}</button>
        ))}
      </div>

      <div className="inspector-title">
        <span className="type-ico"><Icon /></span>
        <div style={{ minWidth: 0, flex: 1 }}>
          {obj && !camera ? (
            <input
              value={obj.name}
              onChange={(e) => renameObject(obj.id, e.target.value || 'Layer')}
              title="Layer name"
              style={{ background: 'transparent', border: 'none', padding: 0, height: 16, fontSize: 11, color: 'var(--ink)', width: '100%' }}
            />
          ) : <h3>{title}</h3>}
          <span>{subtitle}</span>
        </div>
        {obj && !camera ? (
          <div className="row" style={{ gap: 1 }}>
            <button type="button" className={`iconbtn sm ${obj.visible === false ? '' : 'on'}`} title="Visibility" onClick={() => toggleVisible(obj.id)}>{obj.visible === false ? <EyeOff /> : <Eye />}</button>
            <button type="button" className={`iconbtn sm ${obj.locked ? 'on' : ''}`} title="Lock" onClick={() => toggleLock(obj.id)}>{obj.locked ? <Lock /> : <LockOpen />}</button>
            <button type="button" className="iconbtn sm" title="Duplicate" onClick={duplicateSelected}><CopyIcon /></button>
            <button type="button" className="iconbtn sm danger" title="Delete" onClick={deleteSelected}><Trash2 /></button>
          </div>
        ) : null}
      </div>

      <div className="inspector-scroll">
        {tab === 'scene' ? <ScenePanel /> : null}
        {tab === 'effects' && advanced ? <EffectsPanel /> : null}
        {tab === 'object' ? (
          camera ? (
            <>
              <CameraPanel />
              {advanced ? <AudioMappings target="__camera" maps={maps} /> : null}
            </>
          ) : obj ? (
            <>
              <TransformPanel obj={obj} id={obj.id} />
              {(obj.type === 'text3d' || obj.type === 'text2d') ? <TextPanel obj={obj} id={obj.id} /> : null}
              {obj.type === 'image' ? <ImagePanel obj={obj} id={obj.id} /> : null}
              {obj.type === 'video' ? <VideoPanel obj={obj} id={obj.id} /> : null}
              {advanced && obj.type === 'shape' ? <ShapePanel obj={obj} id={obj.id} /> : null}
              {advanced && obj.type === 'model' ? <ModelPanel obj={obj} id={obj.id} /> : null}
              {advanced && obj.type === 'particles' ? <ParticlesPanel obj={obj} id={obj.id} /> : null}
              {advanced && obj.type === 'light' ? <LightPanel obj={obj} id={obj.id} /> : null}
              <AppearancePanel obj={obj} id={obj.id} />
              {(obj.type === 'text3d' || obj.type === 'text2d' || obj.type === 'shape' || obj.type === 'model' || obj.type === 'image' || obj.type === 'video') ? <GlarePanel obj={obj} id={obj.id} /> : null}
              {(obj.type === 'text3d' || obj.type === 'text2d' || obj.type === 'shape' || obj.type === 'model' || obj.type === 'image' || obj.type === 'video' || obj.type === 'group') ? <ShakePanel obj={obj} id={obj.id} /> : null}
              {(obj.type === 'text3d' || obj.type === 'text2d' || obj.type === 'shape' || obj.type === 'model' || obj.type === 'image') ? <MaterialPanel obj={obj} id={obj.id} /> : null}
              {advanced && obj.type !== 'particles' && obj.type !== 'light' ? <PhysicsPanel obj={obj} id={obj.id} /> : null}
              {advanced && (obj.type === 'text3d' || obj.type === 'text2d' || obj.type === 'shape' || obj.type === 'model' || obj.type === 'image' || obj.type === 'video') ? <TailPanel obj={obj} id={obj.id} /> : null}
              {advanced ? <AudioMappings target={obj.id} maps={maps} /> : null}
              {advanced ? <AnimationPanel obj={obj} id={obj.id} /> : null}
              {!advanced ? <div className="tiny dim" style={{ padding: '2px 2px 6px' }}>Simple workspace: edit text, images, textures and audio. Sign in and switch to Advanced (top bar) for keyframes, physics, effects and more.</div> : null}
            </>
          ) : (
            <div className="insp-section-body">
              <Empty title="Nothing selected">
                Click a layer in the viewport or layer list. You can also select the scene camera to design its move.
              </Empty>
              <div className="row" style={{ gap: 6 }}>
                <button type="button" className="btn sm" onClick={() => select('__camera')}><Camera />Camera</button>
                <button type="button" className="btn sm ghost" onClick={() => setUI({ inspectorTab: 'scene' })}><SlidersHorizontal />Scene settings</button>
              </div>
              <div className="tiny dim">Tip: press K to key the selected property, Space to play, F to frame the selection.</div>
            </div>
          )
        ) : null}
      </div>
    </div>
  );
}

function CopyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="9" y="9" width="11" height="11" rx="1.5" />
      <path d="M5 15V5a1 1 0 0 1 1-1h10" />
    </svg>
  );
}
