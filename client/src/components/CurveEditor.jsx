import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Diamond, Minus, Plus, Spline, Trash2, ZoomIn,
} from 'lucide-react';
import { useStore } from '../store.js';
import { EASING_OPTIONS, evalTrack, frameAt, secondsAtFrame, sortKeys } from '../lib/anim.js';
import { TRACK_GROUPS } from '../lib/model.js';
import { Empty, Field, Modal, NumberInput, Select } from './ui.jsx';

const LABELS = new Map();
for (const group of TRACK_GROUPS) for (const [path, label] of group.paths) LABELS.set(path, label);
LABELS.set('camera.position.x', 'Camera X');
LABELS.set('camera.position.y', 'Camera Y');
LABELS.set('camera.position.z', 'Camera Z');
LABELS.set('camera.target.x', 'Target X');
LABELS.set('camera.target.y', 'Target Y');
LABELS.set('camera.target.z', 'Target Z');
LABELS.set('camera.fov', 'Camera FOV');

function trackFor(project, objectId, path) {
  const target = objectId === '__camera' ? project.camera : project.objects.find((o) => o.id === objectId);
  return { target, keys: target?.tracks?.[path] || null };
}

function CurveCanvas({ keys, duration, selected, onSelect, onMove, onDragStart }) {
  const ref = useRef(null);
  const drag = useRef(null);

  const bounds = useMemo(() => {
    const values = keys.map((k) => Number(k.v) || 0);
    let min = Math.min(...values, 0);
    let max = Math.max(...values, 0);
    if (Math.abs(max - min) < 1e-6) { min -= 1; max += 1; }
    const pad = (max - min) * 0.16;
    return { min: min - pad, max: max + pad };
  }, [keys]);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth || 600;
    const h = canvas.clientHeight || 170;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#05080c';
    ctx.fillRect(0, 0, w, h);

    const padX = 18; const padY = 10;
    const plotW = w - padX * 2; const plotH = h - padY * 2;
    const xFor = (t) => padX + (Math.max(0, Math.min(duration, t)) / Math.max(0.001, duration)) * plotW;
    const yFor = (v) => padY + (1 - (v - bounds.min) / Math.max(1e-6, bounds.max - bounds.min)) * plotH;

    // grid
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const y = padY + (plotH / 4) * i;
      ctx.beginPath(); ctx.moveTo(padX, y); ctx.lineTo(w - padX, y); ctx.stroke();
    }
    for (let i = 0; i <= 8; i++) {
      const x = padX + (plotW / 8) * i;
      ctx.beginPath(); ctx.moveTo(x, padY); ctx.lineTo(x, h - padY); ctx.stroke();
    }

    // zero line
    if (bounds.min < 0 && bounds.max > 0) {
      ctx.strokeStyle = 'rgba(245,165,36,0.28)';
      ctx.beginPath(); ctx.moveTo(padX, yFor(0)); ctx.lineTo(w - padX, yFor(0)); ctx.stroke();
    }

    // curve sampled from the same evaluator used at runtime
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    const samples = Math.max(80, Math.round(plotW));
    for (let i = 0; i <= samples; i++) {
      const t = (i / samples) * duration;
      const v = evalTrack(keys, t);
      const x = xFor(t); const y = yFor(Number.isFinite(v) ? v : 0);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // area glow
    ctx.lineTo(xFor(duration), h - padY);
    ctx.lineTo(xFor(0), h - padY);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, padY, 0, h - padY);
    grad.addColorStop(0, 'rgba(34,211,238,0.16)');
    grad.addColorStop(1, 'rgba(34,211,238,0)');
    ctx.fillStyle = grad;
    ctx.fill();

    // keyframes
    keys.forEach((key, index) => {
      const x = xFor(key.t); const y = yFor(Number(key.v) || 0);
      const isSel = index === selected;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = isSel ? '#f5a524' : '#0b1b23';
      ctx.strokeStyle = isSel ? '#f5a524' : '#22d3ee';
      ctx.lineWidth = 1.3;
      ctx.fillRect(-4.5, -4.5, 9, 9);
      ctx.strokeRect(-4.5, -4.5, 9, 9);
      ctx.restore();
    });

    // labels
    ctx.fillStyle = 'rgba(160,180,195,0.55)';
    ctx.font = '8px Consolas, monospace';
    ctx.fillText(String(bounds.max.toFixed(2)), 2, 9);
    ctx.fillText(String(bounds.min.toFixed(2)), 2, h - 3);
    ctx.fillText('0s', padX, h - 2);
    const endLabel = `${duration.toFixed(2)}s`;
    ctx.fillText(endLabel, w - padX - ctx.measureText(endLabel).width, h - 2);
  }, [keys, bounds, duration, selected]);

  const eventToValue = (event) => {
    const rect = ref.current.getBoundingClientRect();
    const padX = 18; const padY = 10;
    const plotW = rect.width - padX * 2; const plotH = rect.height - padY * 2;
    const x = Math.max(0, Math.min(plotW, event.clientX - rect.left - padX));
    const y = Math.max(0, Math.min(plotH, event.clientY - rect.top - padY));
    const t = (x / Math.max(1, plotW)) * duration;
    const v = bounds.max - (y / Math.max(1, plotH)) * (bounds.max - bounds.min);
    return { t: Math.round(Math.max(0, Math.min(duration, t)) * 1000) / 1000, v: Math.round(v * 1000) / 1000 };
  };

  const onPointerDown = (event) => {
    const rect = ref.current.getBoundingClientRect();
    const padX = 18; const padY = 10;
    const w = rect.width - padX * 2; const h = rect.height - padY * 2;
    let best = -1; let bestDist = 14;
    keys.forEach((key, index) => {
      const kx = padX + (Math.max(0, Math.min(duration, key.t)) / Math.max(0.001, duration)) * w;
      const ky = padY + (1 - ((Number(key.v) || 0) - bounds.min) / Math.max(1e-6, bounds.max - bounds.min)) * h;
      const dist = Math.hypot(event.clientX - rect.left - kx, event.clientY - rect.top - ky);
      if (dist < bestDist) { best = index; bestDist = dist; }
    });
    if (best >= 0) {
      onSelect(best);
      onDragStart?.();
      drag.current = best;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    } else {
      onSelect(-1);
    }
  };

  const onPointerMove = (event) => {
    if (drag.current === null || drag.current === undefined || drag.current < 0) return;
    const { t, v } = eventToValue(event);
    const index = drag.current;
    const prev = keys[index - 1]; const next = keys[index + 1];
    const minT = prev ? prev.t + 0.001 : 0;
    const maxT = next ? next.t - 0.001 : duration;
    onMove(index, { t: Math.max(minT, Math.min(maxT, t)), v });
  };

  const endDrag = () => { drag.current = null; };

  return (
    <div className="curve-editor">
      <canvas
        ref={ref}
        style={{ width: '100%', height: '100%', cursor: 'crosshair' }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
      />
    </div>
  );
}

export default function CurveEditor() {
  const project = useStore((s) => s.project);
  const target = useStore((s) => s.curveTarget);
  const time = useStore((s) => s.time);
  const setModal = useStore((s) => s.setModal);
  const updateKeyframes = useStore((s) => s.updateKeyframes);
  const addKeyframe = useStore((s) => s.addKeyframe);
  const removeKeyframe = useStore((s) => s.removeKeyframe);
  const pushHistory = useStore((s) => s.pushHistory);
  const fps = project.fps;
  const [selected, setSelected] = useState(0);
  const [frame, setFrame] = useState(frameAt(time, fps));

  const { target: object, keys } = trackFor(project, target?.objectId, target?.path);
  const sorted = useMemo(() => sortKeys(keys || []), [keys]);
  const current = sorted[selected];
  const label = target?.path ? (LABELS.get(target.path) || target.path.split('.').slice(-1)[0]) : 'Curve';

  useEffect(() => {
    if (sorted.length) setSelected((s) => Math.min(s, sorted.length - 1));
    else setSelected(0);
  }, [sorted.length]);

  useEffect(() => { setFrame(frameAt(time, fps)); }, [time, fps]);

  if (!target || !object || !sorted.length) {
    return (
      <Modal title="Curve editor" subtitle="Choose an animated property to edit its easing and value curve." icon={Spline} onClose={() => setModal('curve', false)} size="wide">
        <Empty title="No curve selected">
          Add a keyframe to a property track, then double-click the key (or use the curve button in the timeline) to open it here.
        </Empty>
      </Modal>
    );
  }

  const commit = (nextKeys) => updateKeyframes(target.objectId, target.path, sortKeys(nextKeys), { history: false });

  const moveKey = (index, patch) => {
    const next = sorted.map((key, i) => (i === index ? { ...key, ...patch } : key));
    commit(next);
  };

  const setEase = (ease) => {
    if (!current) return;
    pushHistory('Keyframe easing');
    commit(sorted.map((key) => (key === current ? { ...key, ease } : key)));
  };

  const setBezier = (index, value) => {
    if (!current) return;
    const base = Array.isArray(current.bezier) && current.bezier.length === 4 ? [...current.bezier] : [0.42, 0, 0.58, 1];
    base[index] = Number(value) || 0;
    commit(sorted.map((key) => (key === current ? { ...key, ease: 'bezier', bezier: base } : key)));
  };

  const addAtPlayhead = () => {
    addKeyframe(target.objectId, target.path);
    setSelected(sorted.length);
  };

  const removeCurrent = () => {
    if (!current) return;
    removeKeyframe(target.objectId, target.path, current.t);
    setSelected(Math.max(0, selected - 1));
  };

  const moveToFrame = (f) => {
    if (!current) return;
    const t = Math.max(0, Math.min(project.duration, secondsAtFrame(Math.round(f), fps)));
    pushHistory('Move keyframe');
    commit(sorted.map((key) => (key === current ? { ...key, t } : key)));
  };

  const bezier = Array.isArray(current?.bezier) ? current.bezier : [0.42, 0, 0.58, 1];

  return (
    <Modal
      title="Curve editor"
      subtitle={`${object.name || 'Camera'} · ${label}`}
      icon={Spline}
      onClose={() => setModal('curve', false)}
      size="wide"
      footer={(
        <>
          <span className="tiny dim left">{sorted.length} keyframes · drag the diamonds to reshape the motion</span>
          <button type="button" className="btn" onClick={() => setModal('curve', false)}>Done</button>
        </>
      )}
    >
      <div className="col" style={{ gap: 10 }}>
        <CurveCanvas
          keys={sorted}
          duration={project.duration}
          selected={selected}
          onSelect={setSelected}
          onMove={moveKey}
          onDragStart={() => pushHistory('Edit keyframe curve')}
        />

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn sm" onClick={addAtPlayhead}><Plus />Add key at playhead</button>
          <button type="button" className="btn sm" onClick={() => moveToFrame(frameAt(time, fps))}><Diamond />Move key to playhead</button>
          <button type="button" className="btn sm danger" onClick={removeCurrent} disabled={!current}><Trash2 />Delete key</button>
          <span className="tiny dim" style={{ marginLeft: 'auto' }}>selected {selected + 1} / {sorted.length}</span>
        </div>

        {current ? (
          <>
            <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
              <Field label="Exact frame"><NumberInput value={frameAt(current.t, fps)} min={0} step={1} onChange={moveToFrame} /></Field>
              <Field label="Time (s)"><NumberInput value={current.t} min={0} max={project.duration} step={1 / fps} onChange={(v) => moveKey(selected, { t: v })} /></Field>
              <Field label="Value"><NumberInput value={current.v} step={0.01} onChange={(v) => moveKey(selected, { v })} /></Field>
            </div>

            <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <Select label="Easing to next key" value={current.ease || 'linear'} onChange={setEase} options={EASING_OPTIONS} />
              <div className="field">
                <label>Readout</label>
                <div className="mono tiny" style={{ padding: '7px 8px', border: '1px solid var(--line)', background: '#060a0e' }}>
                  f{frameAt(current.t, fps)} · {current.t.toFixed(3)}s · value {Number(current.v).toFixed(3)}
                </div>
              </div>
            </div>

            {current.ease === 'bezier' ? (
              <div className="insp-grid2" style={{ gridTemplateColumns: 'repeat(4, 1fr)' }}>
                {['P1 x', 'P1 y', 'P2 x', 'P2 y'].map((name, i) => (
                  <Field key={name} label={name} hint="0–1">
                    <NumberInput value={bezier[i]} min={0} max={1} step={0.01} onChange={(v) => setBezier(i, v)} />
                  </Field>
                ))}
              </div>
            ) : (
              <div className="tiny dim">Choose <b>Bezier</b> easing to expose the four control-point values. Easing is applied from this key to the next one, matching the runtime curve exactly.</div>
            )}
          </>
        ) : null}

        <div className="row" style={{ gap: 8 }}>
          <span className="label" style={{ margin: 0 }}>Quick easing</span>
          {(EASING_OPTIONS || []).slice(0, 5).map((opt) => (
            <button key={opt.value} type="button" className={`chip ${current?.ease === opt.value ? 'amber' : ''}`} onClick={() => setEase(opt.value)}>{opt.label}</button>
          ))}
          <span className="tiny dim" style={{ marginLeft: 'auto' }}><ZoomIn size={10} /> Graph uses the same easing evaluator as render</span>
        </div>
      </div>
    </Modal>
  );
}
