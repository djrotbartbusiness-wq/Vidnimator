import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, AudioLines, Camera, Music, Plus, RefreshCw, SlidersHorizontal,
  Trash2, Upload, Volume2, VolumeX, Waves, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { BUILTIN_AUDIO, BUILTIN_SFX, TYPE_LABELS } from '../lib/model.js';
import { bandDisplay } from '../lib/anim.js';
import { audioDuration } from '../lib/audio.js';
import { Alert, Field, Modal, NumberInput, Select, Spinner, Toggle, useInterval } from './ui.jsx';

const BANDS = [
  ['subBass', 'Sub bass'], ['bass', 'Bass'], ['lowMid', 'Low mid'], ['mid', 'Mid'],
  ['highMid', 'High mid'], ['treble', 'Treble'], ['volume', 'Volume'],
];

const PROP_OPTIONS = [
  ['appearance.opacity', 'Opacity'],
  ['appearance.glow', 'Glow'],
  ['appearance.emissiveIntensity', 'Emission'],
  ['appearance.metalness', 'Metalness'],
  ['appearance.roughness', 'Roughness'],
  ['transform.position.x', 'Position X'],
  ['transform.position.y', 'Position Y'],
  ['transform.position.z', 'Position Z'],
  ['transform.scale.x', 'Scale X'],
  ['transform.scale.y', 'Scale Y'],
  ['transform.scale.z', 'Scale Z'],
  ['transform.rotation.x', 'Rotation X'],
  ['transform.rotation.y', 'Rotation Y'],
  ['transform.rotation.z', 'Rotation Z'],
  ['text.size', 'Text size'],
  ['text.extrude', 'Text extrusion'],
  ['text.reveal', 'Text reveal'],
  ['particles.speed', 'Particle speed'],
  ['particles.size', 'Particle size'],
];

const CAMERA_PROPS = [
  ['camera.position.x', 'Camera X'], ['camera.position.y', 'Camera Y'], ['camera.position.z', 'Camera Z'],
  ['camera.target.x', 'Target X'], ['camera.target.y', 'Target Y'], ['camera.target.z', 'Target Z'],
  ['camera.fov', 'Field of view'],
];

function Waveform({ analysis, height = 54 }) {
  const ref = useRef(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 500;
    const h = canvas.clientHeight || height;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(0, 0, w, h);
    const peaks = analysis?.peaks;
    if (!peaks?.length) {
      ctx.fillStyle = '#24313c';
      ctx.fillRect(0, h / 2, w, 1);
      return;
    }
    const mid = h / 2;
    const step = w / peaks.length;
    for (let i = 0; i < peaks.length; i++) {
      const amp = Math.max(0.03, peaks[i]) * (h / 2 - 2);
      const x = i * step;
      const grad = ctx.createLinearGradient(0, mid - amp, 0, mid + amp);
      grad.addColorStop(0, '#22d3ee');
      grad.addColorStop(0.5, '#0e7490');
      grad.addColorStop(1, '#22d3ee');
      ctx.fillStyle = grad;
      ctx.fillRect(x, mid - amp, Math.max(0.8, step * 0.7), amp * 2);
    }
    ctx.fillStyle = 'rgba(226, 240, 250, 0.16)';
    ctx.fillRect(0, mid, w, 1);
  }, [analysis, height]);
  return <canvas ref={ref} style={{ width: '100%', height }} />;
}

function BandMeters({ analysis, time }) {
  const [levels, setLevels] = useState({});
  useInterval(() => { if (analysis) setLevels(bandDisplay(analysis, time)); }, 55);
  return (
    <div className="col" style={{ gap: 3 }}>
      {BANDS.map(([key, label]) => {
        const value = levels[key] || 0;
        return (
          <div key={key} className="band-meter">
            <span>{label}</span>
            <span className="track"><span className="fill" style={{ width: `${Math.round(Math.min(1, value) * 100)}%` }} /></span>
            <span className="val">{(value * 100).toFixed(0)}</span>
          </div>
        );
      })}
    </div>
  );
}

function MusicTab() {
  const project = useStore((s) => s.project);
  const analysis = useStore((s) => s.analysis);
  const analysisLoading = useStore((s) => s.analysisLoading);
  const analysisError = useStore((s) => s.analysisError);
  const time = useStore((s) => s.time);
  const setAudio = useStore((s) => s.setAudio);
  const removeAudio = useStore((s) => s.removeAudio);
  const updateAudioField = useStore((s) => s.updateAudioField);
  const refreshAnalysis = useStore((s) => s.refreshAnalysis);
  const toast = useStore((s) => s.toast);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const audio = project.audio;

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const saved = await api.upload(file);
      setAudio({ name: saved.name, src: saved.url, duration: await audioDuration(saved.url) });
    } catch (err) { toast(err.message, 'error'); }
    finally { setUploading(false); }
  };

  return (
    <div className="col" style={{ gap: 11 }}>
      {!audio ? (
        <>
          <Alert kind="info"><Music /><div>Add a music track to drive audio-reactive animation. MP3, WAV, OGG and M4A are decoded locally; the analysis is deterministic so preview and export match exactly.</div></Alert>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            {BUILTIN_AUDIO.map((track) => (
              <button key={track.id} type="button" className="btn block" onClick={() => setAudio({ name: track.name, src: track.src, duration: track.duration })}>
                <AudioLines />{track.name}
              </button>
            ))}
          </div>
          <input ref={fileRef} type="file" hidden accept=".mp3,.wav,.ogg,.m4a,audio/*" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          <button type="button" className="btn primary block" disabled={uploading} onClick={() => fileRef.current?.click()}>
            {uploading ? <Spinner small /> : <Upload />}Upload music (MP3 / WAV / OGG / M4A)
          </button>
        </>
      ) : (
        <>
          <div className="spread">
            <div className="row" style={{ gap: 6 }}>
              <Music size={13} />
              <div><b style={{ fontSize: 11 }}>{audio.name}</b><div className="tiny dim">{analysis?.duration ? `${analysis.duration.toFixed(2)}s decoded` : 'decoding…'}</div></div>
            </div>
            <div className="row" style={{ gap: 4 }}>
              <button type="button" className="btn sm" onClick={refreshAnalysis} disabled={analysisLoading}>{analysisLoading ? <Spinner small /> : <RefreshCw />}Re-analyse</button>
              <button type="button" className="btn sm danger" onClick={removeAudio}><Trash2 />Remove</button>
            </div>
          </div>

          <div className="wave-wrap"><Waveform analysis={analysis} /><span className="wave-playhead" style={{ left: `${Math.min(100, (time / Math.max(0.01, analysis?.duration || audio.duration || project.duration)) * 100)}%` }} /></div>
          <div className="wave-ruler"><span>0.00s</span><span>{(analysis?.duration || audio.duration || 0).toFixed(2)}s</span></div>

          {analysisLoading ? <div className="row tiny dim"><Spinner small />Analysing FFT bands…</div> : null}
          {analysisError ? <Alert kind="error">{analysisError}</Alert> : null}

          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
            <Field label="Trim start (s)" hint="0 = beginning"><NumberInput value={audio.trimStart} min={0} step={0.05} onChange={(v) => updateAudioField('trimStart', v)} /></Field>
            <Field label="Trim end (s)" hint="0 = full length"><NumberInput value={audio.trimEnd} min={0} step={0.05} onChange={(v) => updateAudioField('trimEnd', v)} /></Field>
            <Field label="Volume"><NumberInput value={audio.volume} min={0} max={1} step={0.01} onChange={(v) => updateAudioField('volume', v)} /></Field>
          </div>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Toggle label="Mute" checked={audio.muted} onChange={(v) => updateAudioField('muted', v)} />
            <Toggle label="Loop within trim" checked={audio.loop} onChange={(v) => updateAudioField('loop', v)} />
          </div>

          <div className="divider-line" />
          <span className="label">Live band levels</span>
          <BandMeters analysis={analysis} time={time} />
          <div className="tiny dim">Levels are sampled from the pre-analysed FFT timeline at the playhead. Use them to tune sensitivity and thresholds.</div>
        </>
      )}
    </div>
  );
}

function SfxTab() {
  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const addSfx = useStore((s) => s.addSfx);
  const updateSfx = useStore((s) => s.updateSfx);
  const removeSfx = useStore((s) => s.removeSfx);
  const clearSfx = useStore((s) => s.clearSfx);
  const toast = useStore((s) => s.toast);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef(null);
  const sfx = project.sfx || [];

  const addBuiltin = async (preset) => {
    try {
      await addSfx({ name: preset.name, src: preset.src, duration: preset.duration, start: time });
      toast(`Added ${preset.name} at ${time.toFixed(2)}s.`, 'success');
    } catch (err) { toast(err.message, 'error'); }
  };

  const upload = async (file) => {
    if (!file) return;
    setUploading(true);
    try {
      const saved = await api.upload(file);
      await addSfx({ name: saved.name, src: saved.url, start: time });
      toast('Sound effect added at the playhead.', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setUploading(false); }
  };

  return (
    <div className="col" style={{ gap: 11 }}>
      <Alert kind="info"><Waves /><div>Sound effects are placed directly on the timeline. They preview through the same clock as the scene and are mixed into the export WAV, so hits stay perfectly timed.</div></Alert>

      <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
        {BUILTIN_SFX.map((preset) => (
          <button key={preset.id} type="button" className="chip" style={{ cursor: 'pointer', height: 22 }} onClick={() => addBuiltin(preset)}>
            <Plus size={8} />{preset.name}
          </button>
        ))}
        <input ref={fileRef} type="file" hidden accept=".mp3,.wav,.ogg,.m4a,audio/*" onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
        <button type="button" className="btn sm" disabled={uploading} onClick={() => fileRef.current?.click()}>{uploading ? <Spinner small /> : <Upload />}Upload SFX</button>
        {sfx.length ? <button type="button" className="btn sm ghost" onClick={clearSfx}><Trash2 />Clear all</button> : null}
        <span className="tiny dim" style={{ marginLeft: 'auto' }}>New clips land at the playhead</span>
      </div>

      {sfx.length ? (
        <div className="col" style={{ gap: 7 }}>
          {sfx.map((clip) => (
            <div key={clip.id} className="settings-card" style={{ margin: 0 }}>
              <div className="spread">
                <div className="row" style={{ gap: 6 }}>
                  <Waves size={12} />
                  <b style={{ fontSize: 10.5 }}>{clip.name}</b>
                  <span className="chip">{clip.duration.toFixed(2)}s</span>
                </div>
                <div className="row" style={{ gap: 3 }}>
                  <button type="button" className={`iconbtn sm ${clip.muted ? 'on' : ''}`} title="Mute" onClick={() => updateSfx(clip.id, { muted: !clip.muted }, { history: true })}>{clip.muted ? <VolumeX /> : <Volume2 />}</button>
                  <button type="button" className="iconbtn sm danger" title="Remove" onClick={() => removeSfx(clip.id)}><Trash2 /></button>
                </div>
              </div>
              <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', marginTop: 6 }}>
                <Field label="Start (s)"><NumberInput value={clip.start} min={0} step={0.05} onChange={(v) => updateSfx(clip.id, { start: v }, { history: true })} /></Field>
                <Field label="Trim in"><NumberInput value={clip.trimStart} min={0} max={clip.duration} step={0.05} onChange={(v) => updateSfx(clip.id, { trimStart: v })} /></Field>
                <Field label="Trim out" hint="0 = end"><NumberInput value={clip.trimEnd} min={0} max={clip.duration} step={0.05} onChange={(v) => updateSfx(clip.id, { trimEnd: v })} /></Field>
                <Field label="Volume"><NumberInput value={clip.volume} min={0} max={1} step={0.01} onChange={(v) => updateSfx(clip.id, { volume: v })} /></Field>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn sm ghost" onClick={() => updateSfx(clip.id, { start: Math.round(time * 100) / 100 }, { history: true })}>Snap to playhead</button>
                <button type="button" className={`btn sm ${clip.loop ? 'active' : ''}`} onClick={() => updateSfx(clip.id, { loop: !clip.loop }, { history: true })}>Loop</button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="empty">No sound effects yet. Add one of the built-in hits or upload a WAV, MP3 or OGG clip, then drag it along the SFX lane in the timeline.</div>
      )}
    </div>
  );
}

function MappingTab() {
  const project = useStore((s) => s.project);
  const analysis = useStore((s) => s.analysis);
  const selectedId = useStore((s) => s.selectedId);
  const addAudioMap = useStore((s) => s.addAudioMap);
  const updateAudioMap = useStore((s) => s.updateAudioMap);
  const removeAudioMap = useStore((s) => s.removeAudioMap);
  const [targetId, setTargetId] = useState(selectedId || '__camera');
  const [band, setBand] = useState('bass');

  useEffect(() => { if (selectedId) setTargetId(selectedId); }, [selectedId]);

  const target = targetId === '__camera' ? project.camera : project.objects.find((o) => o.id === targetId);
  const isCamera = targetId === '__camera';
  const mappings = target?.audioMap || [];
  const props = isCamera ? CAMERA_PROPS : PROP_OPTIONS;

  const add = (prop = 'appearance.glow') => {
    if (!target) return;
    addAudioMap(targetId, {
      band,
      prop: isCamera ? (CAMERA_PROPS.find(([p]) => p === prop) ? prop : 'camera.position.y') : prop,
      mode: prop.includes('scale') || prop.includes('position') || prop.includes('camera') ? 'add' : 'add',
      max: prop.includes('scale') || prop.includes('position') || prop.includes('camera') ? 0.2 : 1.2,
    });
  };

  return (
    <div className="col" style={{ gap: 11 }}>
      {!analysis ? <Alert kind="warn">Assign and analyse a music track first — mappings need the FFT timeline to react to.</Alert> : null}
      <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
        <Select
          label="Reaction target"
          value={targetId}
          onChange={setTargetId}
          options={[
            { value: '__camera', label: 'Scene camera' },
            ...project.objects.filter((o) => o.type !== 'light').map((o) => ({ value: o.id, label: `${o.name} · ${TYPE_LABELS[o.type] || o.type}` })),
          ]}
        />
        <div className="field">
          <label>Quick add (band = {band})</label>
          <div className="row" style={{ gap: 4 }}>
            <select value={band} onChange={(e) => setBand(e.target.value)} style={{ flex: 1 }}>
              {BANDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
            <button type="button" className="btn sm primary" disabled={!target} onClick={() => add(props[0][0])}><Plus />Add</button>
          </div>
        </div>
      </div>

      {mappings.length ? mappings.map((mapping) => (
        <div key={mapping.id} className="audio-map">
          <div className="am-head">
            <b>{mapping.band} → {mapping.prop}</b>
            <button type="button" className="iconbtn sm danger" title="Remove mapping" onClick={() => removeAudioMap(targetId, mapping.id)}><Trash2 /></button>
          </div>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 5 }}>
            <Field label="Band">
              <select value={mapping.band} onChange={(e) => updateAudioMap(targetId, mapping.id, { band: e.target.value })}>
                {BANDS.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
            <Field label="Property">
              <select value={mapping.prop} onChange={(e) => updateAudioMap(targetId, mapping.id, { prop: e.target.value })}>
                {props.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </Field>
          </div>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr', marginTop: 4 }}>
            <Field label="Mode">
              <select value={mapping.mode || 'add'} onChange={(e) => updateAudioMap(targetId, mapping.id, { mode: e.target.value })}>
                <option value="add">Add to base</option>
                <option value="set">Set absolute</option>
                <option value="multiply">Multiply base</option>
              </select>
            </Field>
            <Field label="Threshold"><NumberInput value={mapping.threshold} min={0} max={1} step={0.01} onChange={(v) => updateAudioMap(targetId, mapping.id, { threshold: v })} /></Field>
          </div>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr 1fr', marginTop: 4 }}>
            <Field label="Min"><NumberInput value={mapping.min} step={0.01} onChange={(v) => updateAudioMap(targetId, mapping.id, { min: v })} /></Field>
            <Field label="Max"><NumberInput value={mapping.max} step={0.01} onChange={(v) => updateAudioMap(targetId, mapping.id, { max: v })} /></Field>
            <Field label="Sensitivity"><NumberInput value={mapping.sensitivity} min={0.1} max={6} step={0.05} onChange={(v) => updateAudioMap(targetId, mapping.id, { sensitivity: v })} /></Field>
            <Field label="Curve"><NumberInput value={mapping.curve} min={0.1} max={4} step={0.05} onChange={(v) => updateAudioMap(targetId, mapping.id, { curve: v })} /></Field>
          </div>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr', marginTop: 4 }}>
            <Field label="Smoothing"><NumberInput value={mapping.smoothing} min={0} max={1} step={0.01} onChange={(v) => updateAudioMap(targetId, mapping.id, { smoothing: v })} /></Field>
            <Field label="Attack"><NumberInput value={mapping.attack} min={0} max={1} step={0.01} onChange={(v) => updateAudioMap(targetId, mapping.id, { attack: v })} /></Field>
            <Field label="Release"><NumberInput value={mapping.release} min={0} max={1} step={0.01} onChange={(v) => updateAudioMap(targetId, mapping.id, { release: v })} /></Field>
          </div>
        </div>
      )) : (
        <div className="empty">No reactions mapped for {isCamera ? 'the camera' : target?.name || 'this layer'}. Pick a band and property, then add a mapping.</div>
      )}

      <div className="divider-line" />
      <div className="row tiny dim" style={{ gap: 6 }}><Zap size={11} />Mappings are evaluated deterministically from the decoded audio, so exported video matches the preview exactly.</div>
    </div>
  );
}

export default function AudioPanel() {
  const setModal = useStore((s) => s.setModal);
  const project = useStore((s) => s.project);
  const [tab, setTab] = useState('music');

  return (
    <Modal
      title="Audio workshop"
      subtitle="Music, FFT reactions and timeline sound effects for this project."
      icon={Activity}
      onClose={() => setModal('audio', false)}
      size="wide"
      footer={(
        <>
          <span className="tiny dim left">{project.audio?.name || 'No music track'} · {(project.sfx || []).length} SFX clip{(project.sfx || []).length === 1 ? '' : 's'}</span>
          <button type="button" className="btn" onClick={() => setModal('audio', false)}>Done</button>
        </>
      )}
    >
      <div className="tabs">
        <button type="button" className={tab === 'music' ? 'active' : ''} onClick={() => setTab('music')}><Music size={11} />Music track</button>
        <button type="button" className={tab === 'sfx' ? 'active' : ''} onClick={() => setTab('sfx')}><Waves size={11} />Sound effects</button>
        <button type="button" className={tab === 'mapping' ? 'active' : ''} onClick={() => setTab('mapping')}><SlidersHorizontal size={11} />Reactions</button>
      </div>
      {tab === 'music' ? <MusicTab /> : null}
      {tab === 'sfx' ? <SfxTab /> : null}
      {tab === 'mapping' ? <MappingTab /> : null}
    </Modal>
  );
}
