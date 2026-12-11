import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera, ChevronDown, ChevronRight, ChevronsLeft, ChevronsRight, Copy,
  Diamond, Layers as LayersIcon, Maximize2, Minus, Pause, Play, Plus, Repeat,
  SkipBack, SkipForward, Spline, Square, Trash2, Wand2, ZoomIn, ZoomOut, Magnet,
  AudioLines, ClipboardPaste, SlidersHorizontal, Volume2, VolumeX, Waves,
} from 'lucide-react';
import { useStore } from '../store.js';
import { TRACK_GROUPS, TYPE_LABELS, isAnimatable } from '../lib/model.js';
import { EASING_OPTIONS, formatTimecode, frameAt, propertyValue, secondsAtFrame } from '../lib/anim.js';
import { Segmented } from './ui.jsx';

const PATH_LABELS = new Map();
for (const group of TRACK_GROUPS) for (const [path, label] of group.paths) PATH_LABELS.set(path, label);
PATH_LABELS.set('camera.position.x', 'Camera X');
PATH_LABELS.set('camera.position.y', 'Camera Y');
PATH_LABELS.set('camera.position.z', 'Camera Z');
PATH_LABELS.set('camera.target.x', 'Target X');
PATH_LABELS.set('camera.target.y', 'Target Y');
PATH_LABELS.set('camera.target.z', 'Target Z');
PATH_LABELS.set('camera.fov', 'Camera FOV');
PATH_LABELS.set('particles.gravity', 'Gravity');

function labelFor(path) {
  return PATH_LABELS.get(path) || path.split('.').slice(-1)[0].replace(/([A-Z])/g, ' $1');
}

function targetStore(objectId, project) {
  if (objectId === '__camera') return project.camera;
  return project.objects.find((o) => o.id === objectId);
}

function keyId(objectId, path, t) {
  return `${objectId}|${path}|${Number(t).toFixed(4)}`;
}

export default function Timeline() {
  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const loop = useStore((s) => s.loop);
  const speed = useStore((s) => s.speed);
  const autoKey = useStore((s) => s.autoKey);
  const selectedId = useStore((s) => s.selectedId);
  const collapsed = useStore((s) => s.timelineCollapsed);
  const zoom = useStore((s) => s.timelineZoom);
  const user = useStore((s) => s.user);
  const advancedMode = useStore((s) => s.advancedMode);
  const advanced = Boolean(user && advancedMode);

  const setPlaying = useStore((s) => s.setPlaying);
  const togglePlay = useStore((s) => s.togglePlay);
  const stop = useStore((s) => s.stop);
  const stepFrame = useStore((s) => s.stepFrame);
  const goStart = useStore((s) => s.goStart);
  const goEnd = useStore((s) => s.goEnd);
  const setLoop = useStore((s) => s.setLoop);
  const setSpeed = useStore((s) => s.setSpeed);
  const setTime = useStore((s) => s.setTime);
  const setUI = useStore((s) => s.setUI);
  const setModal = useStore((s) => s.setModal);
  const addKeyframe = useStore((s) => s.addKeyframe);
  const removeKeyframe = useStore((s) => s.removeKeyframe);
  const updateKeyframes = useStore((s) => s.updateKeyframes);
  const copyKeyframes = useStore((s) => s.copyKeyframes);
  const pasteKeyframesAtPlayhead = useStore((s) => s.pasteKeyframesAtPlayhead);
  const pushHistory = useStore((s) => s.pushHistory);
  const updateProject = useStore((s) => s.updateProject);
  const updateSfx = useStore((s) => s.updateSfx);
  const sfxClips = project.sfx || [];

  const [scope, setScope] = useState('selected');
  const [collapsedObjs, setCollapsedObjs] = useState({});
  const [selectedKeys, setSelectedKeys] = useState([]);
  const [menu, setMenu] = useState(null);
  const [addProp, setAddProp] = useState('');

  const rightRef = useRef(null);
  const leftRef = useRef(null);
  const rulerRef = useRef(null);
  const dragRef = useRef(null);
  const laneRef = useRef(null);

  const fps = project.fps;
  const pps = Math.max(24, 88 * (Number(zoom) || 1));
  const laneWidth = Math.max(520, project.duration * pps + 120);

  useEffect(() => {
    const close = () => setMenu(null);
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, []);

  // Selected keys can become stale after undo / project switches.
  useEffect(() => {
    setSelectedKeys((keys) => keys.filter((k) => {
      const target = targetStore(k.objectId, project);
      return target?.tracks?.[k.path]?.some((key) => Math.abs(key.t - k.t) < 1e-3);
    }));
  }, [project]);

  const targetId = selectedId || '__camera';

  const rows = useMemo(() => {
    const out = [];
    const addObject = (objectId, obj, isCamera) => {
      const tracks = obj?.tracks || {};
      const entries = Object.entries(tracks).filter(([, keys]) => Array.isArray(keys) && keys.length);
      const isCollapsed = collapsedObjs[objectId];
      out.push({
        kind: 'header', objectId, name: isCamera ? 'Camera' : (obj?.name || 'Layer'),
        type: isCamera ? 'camera' : obj?.type, trackCount: entries.length, collapsed: isCollapsed,
      });
      if (isCollapsed) return;
      for (const [path, keys] of entries) {
        out.push({ kind: 'track', objectId, path, keys: [...keys].sort((a, b) => a.t - b.t), isCamera });
      }
    };

    if (scope === 'selected') {
      if (targetId === '__camera') addObject('__camera', project.camera, true);
      else {
        const obj = project.objects.find((o) => o.id === targetId);
        if (obj) addObject(obj.id, obj, false);
      }
    } else {
      if (Object.keys(project.camera.tracks || {}).length) addObject('__camera', project.camera, true);
      for (const obj of project.objects) {
        if (Object.keys(obj.tracks || {}).length) addObject(obj.id, obj, false);
      }
    }
    return out;
  }, [project, scope, targetId, collapsedObjs]);

  // Camera tracks stay editable even in Simple mode (only object tracks
  // are Advanced-only); otherwise existing camera moves can't be edited.
  const visibleRows = advanced ? rows : rows.filter((r) => r.objectId === '__camera');
  const target = targetStore(targetId, project);
  const targetTracks = target?.tracks || {};
  const trackRows = rows.filter((r) => r.kind === 'track');

  const availablePaths = useMemo(() => {
    if (!target) return [];
    const base = ['transform.position.x', 'transform.position.y', 'transform.position.z', 'transform.rotation.x', 'transform.rotation.y', 'transform.rotation.z', 'transform.scale.x', 'transform.scale.y', 'transform.scale.z', 'appearance.opacity', 'appearance.glow', 'appearance.emissiveIntensity', 'appearance.metalness', 'appearance.roughness'];
    if (targetId === '__camera') return ['camera.position.x', 'camera.position.y', 'camera.position.z', 'camera.target.x', 'camera.target.y', 'camera.target.z', 'camera.fov'];
    const extra = [];
    if (['text3d', 'text2d'].includes(target.type)) extra.push('text.size', 'text.extrude', 'text.letterSpacing', 'text.reveal', 'text.splitProgress');
    if (target.type === 'particles') extra.push('particles.speed', 'particles.count', 'particles.size', 'particles.opacity', 'particles.gravity');
    return [...base, ...extra].filter((p) => isAnimatable(target.type === 'camera' ? 'camera' : target.type, p));
  }, [target, targetId]);

  const selectedKeyEntries = useMemo(() => {
    return selectedKeys.map((k) => {
      const t = targetStore(k.objectId, project);
      const key = t?.tracks?.[k.path]?.find((x) => Math.abs(x.t - k.t) < 1e-3);
      return key ? { ...k, key } : null;
    }).filter(Boolean);
  }, [selectedKeys, project]);

  const primaryKey = selectedKeyEntries.length === 1 ? selectedKeyEntries[0] : null;

  const ruler = useMemo(() => {
    const majorCandidates = [0.1, 0.25, 0.5, 1, 2, 3, 5, 10, 15, 30, 60];
    const major = majorCandidates.find((s) => s * pps >= 58) || 60;
    const ticks = [];
    for (let t = 0; t <= project.duration + 0.0001; t += major) {
      ticks.push({ t: Math.round(t * 1000) / 1000, label: major < 1 ? `${t.toFixed(2)}s` : `${t}s`, minor: false });
      const half = t + major / 2;
      if (half < project.duration) ticks.push({ t: half, label: '', minor: true });
    }
    return ticks;
  }, [project.duration, pps]);

  const timeFromEvent = (event, el) => {
    const rect = el.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, event.clientX - rect.left));
    return x / pps;
  };

  const beginScrub = (event) => {
    event.preventDefault();
    const el = rulerRef.current;
    if (!el) return;
    const apply = (e) => {
      const t = timeFromEvent(e, el);
      setTime(Math.max(0, Math.min(project.duration, Math.round(t * fps) / fps)));
    };
    apply(event);
    const onMove = (e) => apply(e);
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const syncScroll = (from, to) => {
    if (from.current && to.current) to.current.scrollTop = from.current.scrollTop;
  };

  const toggleCollapseObject = (objectId) => {
    setCollapsedObjs((prev) => ({ ...prev, [objectId]: !prev[objectId] }));
  };

  const addPropertyKey = (path) => {
    if (!path || !target) return;
    addKeyframe(targetId, path);
    setAddProp('');
  };

  const keyAll = () => {
    if (!target) return;
    const paths = Object.keys(targetTracks).length ? Object.keys(targetTracks) : [targetId === '__camera' ? 'camera.position.z' : 'appearance.opacity'];
    for (const path of paths) addKeyframe(targetId, path);
  };

  const deleteSelectedKeys = () => {
    if (!selectedKeys.length) return;
    pushHistory('Delete keyframes');
    updateProject((p) => {
      const groups = new Map();
      for (const k of selectedKeys) {
        const gk = `${k.objectId}|${k.path}`;
        if (!groups.has(gk)) groups.set(gk, { objectId: k.objectId, path: k.path, times: [] });
        groups.get(gk).times.push(k.t);
      }
      for (const g of groups.values()) {
        const t = targetStore(g.objectId, p);
        if (!t?.tracks?.[g.path]) continue;
        t.tracks[g.path] = t.tracks[g.path].filter((key) => !g.times.some((x) => Math.abs(key.t - x) < 1e-3));
        if (!t.tracks[g.path].length) delete t.tracks[g.path];
      }
    });
    setSelectedKeys([]);
  };

  const setEasing = (ease) => {
    const entries = selectedKeyEntries.length ? selectedKeyEntries : (menu?.entry ? [menu.entry] : []);
    if (!entries.length) return;
    pushHistory('Keyframe easing');
    const grouped = new Map();
    for (const entry of entries) {
      const gk = `${entry.objectId}|${entry.path}`;
      if (!grouped.has(gk)) grouped.set(gk, { objectId: entry.objectId, path: entry.path, times: [] });
      grouped.get(gk).times.push(entry.key?.t ?? entry.t);
    }
    for (const g of grouped.values()) {
      const t = targetStore(g.objectId, project);
      const keys = t?.tracks?.[g.path];
      if (!keys) continue;
      updateKeyframes(g.objectId, g.path, keys.map((k) => (g.times.some((x) => Math.abs(k.t - x) < 1e-3) ? { ...k, ease } : k)), { history: false });
    }
    setMenu(null);
  };

  const moveSelectedToFrame = (frame) => {
    if (!primaryKey) return;
    const t = Math.max(0, Math.min(project.duration, secondsAtFrame(Math.round(frame), fps)));
    pushHistory('Move keyframe');
    const keys = targetStore(primaryKey.objectId, project)?.tracks?.[primaryKey.path];
    if (!keys) return;
    const next = keys.map((k) => (Math.abs(k.t - primaryKey.key.t) < 1e-3 ? { ...k, t } : k)).sort((a, b) => a.t - b.t);
    updateKeyframes(primaryKey.objectId, primaryKey.path, next, { history: false });
    setSelectedKeys([{ objectId: primaryKey.objectId, path: primaryKey.path, t }]);
  };

  const onKeyPointerDown = (event, row, key) => {
    event.stopPropagation();
    const entry = { objectId: row.objectId, path: row.path, t: key.t, key };
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      setSelectedKeys((prev) => {
        const exists = prev.some((k) => k.objectId === row.objectId && k.path === row.path && Math.abs(k.t - key.t) < 1e-3);
        return exists ? prev.filter((k) => !(k.objectId === row.objectId && k.path === row.path && Math.abs(k.t - key.t) < 1e-3)) : [...prev, entry];
      });
      return;
    }
    const keep = selectedKeys.some((k) => k.objectId === row.objectId && k.path === row.path && Math.abs(k.t - key.t) < 1e-3);
    const selection = keep ? selectedKeys : [entry];
    setSelectedKeys(selection);
    if (event.button !== 0) return;
    event.preventDefault();

    pushHistory('Move keyframes');
    const snapshot = new Map();
    for (const sel of selection) {
      const keys = targetStore(sel.objectId, project)?.tracks?.[sel.path];
      if (keys) snapshot.set(`${sel.objectId}|${sel.path}`, keys.map((k) => ({ ...k })));
    }
    const startX = event.clientX;
    let moved = false;

    const onMove = (e) => {
      const delta = (e.clientX - startX) / pps;
      if (Math.abs(delta) > 1e-4) moved = true;
      const groups = new Map();
      for (const sel of selection) {
        const gk = `${sel.objectId}|${sel.path}`;
        if (!groups.has(gk)) groups.set(gk, { objectId: sel.objectId, path: sel.path, times: new Set() });
        groups.get(gk).times.add(sel.t);
      }
      for (const g of groups.values()) {
        const baseKeys = snapshot.get(`${g.objectId}|${g.path}`);
        if (!baseKeys) continue;
        const next = baseKeys.map((k) => {
          if (![...g.times].some((x) => Math.abs(k.t - x) < 1e-3)) return k;
          const moved = k.t + delta;
          const snapped = Math.round(Math.max(0, Math.min(project.duration, moved)) * fps) / fps;
          return { ...k, t: snapped };
        }).sort((a, b) => a.t - b.t);
        updateKeyframes(g.objectId, g.path, next, { history: false });
      }
      setSelectedKeys(selection.map((sel) => {
        const nextT = Math.round(Math.max(0, Math.min(project.duration, sel.t + delta)) * fps) / fps;
        return { ...sel, t: nextT };
      }));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (!moved) setSelectedKeys(selection);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag a sound-effect clip along the SFX lane to retime it (frame-snapped).
  const onSfxPointerDown = (event, clip) => {
    if (event.button !== 0) return;
    event.stopPropagation();
    event.preventDefault();
    pushHistory('Move sound effect');
    const startX = event.clientX;
    const startT = Number(clip.start) || 0;
    const onMove = (e) => {
      const delta = (e.clientX - startX) / pps;
      const next = Math.round(Math.max(0, startT + delta) * fps) / fps;
      updateSfx(clip.id, { start: next });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  const onKeyContext = (event, row, key) => {
    event.preventDefault();
    event.stopPropagation();
    const entry = { objectId: row.objectId, path: row.path, t: key.t, key };
    if (!selectedKeys.some((k) => k.objectId === row.objectId && k.path === row.path && Math.abs(k.t - key.t) < 1e-3)) setSelectedKeys([entry]);
    setMenu({ x: event.clientX, y: event.clientY, entry });
  };

  const openCurve = () => {
    const entry = primaryKey || (selectedKeys[0] ? selectedKeyEntries[0] : null);
    const row = trackRows[0];
    const t = entry?.objectId && entry?.path ? entry : (row ? { objectId: row.objectId, path: row.path, t: row.keys[0]?.t || 0 } : null);
    if (!t) { useStore.getState().toast('Select a track or keyframe first.', 'error'); return; }
    setUI({ curveTarget: t });
    setModal('curve', true);
  };

  const bindingText = primaryKey ? formatTimecode(primaryKey.key.t, fps) : '—';
  const totalTracks = trackRows.length;

  useEffect(() => {
    const onKeyDown = (event) => {
      const el = document.activeElement;
      const inTimeline = el?.closest?.('[data-timeline]');
      if (!inTimeline) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === 'c') { event.preventDefault(); copyKeyframes(selectedKeys); }
      if (mod && event.key.toLowerCase() === 'v') { event.preventDefault(); pasteKeyframesAtPlayhead(); }
      if (event.key === 'Delete' || event.key === 'Backspace') { event.preventDefault(); deleteSelectedKeys(); }
      if (event.key === 'Escape') setSelectedKeys([]);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedKeys, selectedKeyEntries]);

  return (
    <div className="timeline" data-timeline="true">
      <div className="timeline-head">
        <div className="transport">
          <button type="button" className="iconbtn" title="Go to start (Home)" onClick={goStart}><SkipBack /></button>
          <button type="button" className="iconbtn" title="Previous frame (←)" onClick={() => stepFrame(-1)}><ChevronsLeft /></button>
          <button type="button" className="iconbtn play" title={playing ? 'Pause (Space)' : 'Play (Space)'} onClick={togglePlay}>{playing ? <Pause /> : <Play />}</button>
          <button type="button" className="iconbtn" title="Stop" onClick={stop}><Square /></button>
          <button type="button" className="iconbtn" title="Next frame (→)" onClick={() => stepFrame(1)}><ChevronsRight /></button>
          <button type="button" className="iconbtn" title="Go to end (End)" onClick={goEnd}><SkipForward /></button>
        </div>
        <div className="time-display" title="Timecode · HH:MM:SS:FF">
          {formatTimecode(time, fps)}<small>f{frameAt(time, fps)}</small>
        </div>
        <button type="button" className={`iconbtn ${loop ? 'on' : ''}`} title="Loop playback" onClick={() => setLoop(!loop)}><Repeat /></button>
        <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} title="Playback speed" style={{ width: 52, height: 24, fontSize: 10 }}>
          {[0.25, 0.5, 0.75, 1, 1.5, 2].map((s) => <option key={s} value={s}>{s}×</option>)}
        </select>
        {advanced ? (
          <>
            <span className="divider-line" />
            <button
              type="button"
              className={`chip ${autoKey ? 'amber' : ''}`}
              title="Auto-key: record property changes at the playhead"
              onClick={() => setUI({ autoKey: !autoKey })}
            >
              <Magnet size={9} />AUTO
            </button>
            <button type="button" className="iconbtn" title="Add keyframes for all tracks of this layer at playhead" onClick={keyAll} disabled={!target}><Diamond /></button>
            <button type="button" className="iconbtn" title="Curve editor" onClick={openCurve}><Spline /></button>
            <select
              value={addProp}
              onChange={(e) => { setAddProp(e.target.value); addPropertyKey(e.target.value); }}
              title="Add an animatable property key"
              disabled={!target}
              style={{ width: 112, height: 24, fontSize: 10 }}
            >
              <option value="">+ Add property</option>
              {availablePaths.map((p) => <option key={p} value={p}>{labelFor(p)}</option>)}
            </select>
          </>
        ) : null}
        <span className="tl-spacer" />
        {advanced ? <Segmented value={scope} onChange={(v) => setScope(v)} options={[{ value: 'selected', label: 'Layer' }, { value: 'all', label: 'All' }]} /> : null}
        {advanced ? <span className="tiny dim" style={{ fontFamily: 'var(--mono)' }}>{totalTracks} trk</span> : <span className="tiny dim">Simple timeline — playback &amp; sound FX</span>}
        <button type="button" className="iconbtn" title="Zoom out" onClick={() => setUI({ timelineZoom: Math.max(0.35, zoom / 1.3) })}><ZoomOut /></button>
        <input type="range" min={0.35} max={4} step={0.05} value={zoom} onChange={(e) => setUI({ timelineZoom: Number(e.target.value) })} style={{ width: 78 }} aria-label="Timeline zoom" />
        <button type="button" className="iconbtn" title="Zoom in" onClick={() => setUI({ timelineZoom: Math.min(4, zoom * 1.3) })}><ZoomIn /></button>
        <button type="button" className="iconbtn" title="Zoom to fit" onClick={() => setUI({ timelineZoom: Math.max(0.35, 760 / Math.max(1, project.duration * 88)) })}><Maximize2 /></button>
        <button type="button" className={`iconbtn ${collapsed ? '' : 'on'}`} title="Collapse / expand timeline" onClick={() => setUI({ timelineCollapsed: !collapsed })}><ChevronDown style={{ transform: collapsed ? 'rotate(180deg)' : 'none' }} /></button>
      </div>

      {(advanced || primaryKey?.objectId === '__camera') && primaryKey ? (
        <div className="timeline-head" style={{ paddingTop: 3, paddingBottom: 3, borderTop: '1px solid var(--line-soft)' }}>
          <span className="tiny dim">KEY</span>
          <b className="small" style={{ color: 'var(--amber)' }}>{labelFor(primaryKey.path)}</b>
          <span className="tiny dim">frame</span>
          <input
            type="number"
            value={frameAt(primaryKey.key.t, fps)}
            onChange={(e) => moveSelectedToFrame(Number(e.target.value))}
            style={{ width: 58, height: 20, fontSize: 10, textAlign: 'right' }}
            title="Exact keyframe frame"
          />
          <select value={primaryKey.key.ease} onChange={(e) => setEasing(e.target.value)} style={{ height: 20, fontSize: 9.5, width: 108 }}>
            {EASING_OPTIONS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
          <button type="button" className="iconbtn" title="Copy keyframes" onClick={() => copyKeyframes(selectedKeys)}><Copy /></button>
          <button type="button" className="iconbtn" title="Paste keyframes at playhead" onClick={pasteKeyframesAtPlayhead}><ClipboardPaste /></button>
          <button type="button" className="iconbtn danger" title="Delete keyframe" onClick={deleteSelectedKeys}><Trash2 /></button>
          <span className="tiny dim" style={{ marginLeft: 'auto' }}>{bindingText}</span>
        </div>
      ) : null}

      {!collapsed ? (
        <div className="timeline-body">
          <div className="tl-left" ref={leftRef} onScroll={() => syncScroll(leftRef, rightRef)} style={{ paddingTop: 22 }}>
            {visibleRows.map((row, i) => (
              row.kind === 'header' ? (
                <div
                  key={`h-${row.objectId}-${i}`}
                  className="tl-object-label"
                  style={{ height: 24, cursor: 'pointer', position: 'static', background: row.objectId === selectedId ? 'rgba(34,211,238,0.06)' : '#0a1016' }}
                  onClick={() => { toggleCollapseObject(row.objectId); useStore.getState().select(row.objectId); }}
                >
                  {row.collapsed ? <ChevronRight /> : <ChevronDown />}
                  {row.type === 'camera' ? <Camera size={11} /> : <LayersIcon size={11} />}
                  <span className="nowrap" style={{ flex: 1 }}>{row.name}</span>
                  <span className="count">{row.trackCount}</span>
                </div>
              ) : (
                <div
                  key={`l-${row.objectId}-${row.path}-${i}`}
                  className={`tl-trackhead ${row.objectId === selectedId ? 'sel' : ''}`}
                  style={{ height: 22 }}
                  title={`${row.path} · ${row.keys.length} keys`}
                  onClick={() => useStore.getState().select(row.objectId)}
                >
                  <span className="nowrap pathlabel">{labelFor(row.path)}</span>
                  <span className="kfcount">{row.keys.length}</span>
                  <button
                    type="button"
                    className="iconbtn"
                    style={{ width: 16, height: 16 }}
                    title="Add key at playhead"
                    onClick={(e) => { e.stopPropagation(); addKeyframe(row.objectId, row.path); }}
                  >
                    <Plus />
                  </button>
                </div>
              )
            ))}
            <div className="tl-sfx-head" title="Timeline sound effects. Drag clips to retime them; double-click a clip to edit it.">
              <Waves size={11} />
              <span className="nowrap" style={{ flex: 1 }}>Sound FX</span>
              <span className="kfcount">{sfxClips.length}</span>
              <button
                type="button"
                className="iconbtn"
                style={{ width: 16, height: 16 }}
                title="Open audio workshop (add music + SFX)"
                onClick={() => setModal('audio', true)}
              >
                <Plus />
              </button>
            </div>
            {!rows.length ? (
              <div className="tl-hint" style={{ textAlign: 'left' }}>
                {selectedId ? 'No animation yet. Pick a property above or press K to key it.' : 'Select a layer or the camera to see and edit its tracks.'}
              </div>
            ) : null}
          </div>

          <div className="tl-right" ref={rightRef} onScroll={() => syncScroll(rightRef, leftRef)}>
            <div className="tl-ruler" ref={rulerRef} onPointerDown={beginScrub} style={{ width: laneWidth, cursor: 'ew-resize' }}>
              <div className="tl-ruler-inner" style={{ width: laneWidth }}>
                {ruler.map((tick, i) => (
                  <div
                    key={`${tick.t}-${i}`}
                    className={`tl-tick ${tick.minor ? 'minor' : ''}`}
                    style={{ left: tick.t * pps }}
                  >
                    {tick.label}
                  </div>
                ))}
              </div>
            </div>
            <div
              className="tl-tracks"
              ref={laneRef}
              style={{ width: laneWidth, height: Math.max(1, visibleRows.length) * 22 + 66, position: 'relative' }}
              onPointerDown={(e) => {
                if (e.target === e.currentTarget || e.target.classList?.contains('tl-row')) {
                  const rect = e.currentTarget.getBoundingClientRect();
                  setTime(Math.max(0, Math.min(project.duration, Math.round(((e.clientX - rect.left) / pps) * fps) / fps)));
                  setSelectedKeys([]);
                }
              }}
            >
              {visibleRows.map((row, index) => (
                row.kind === 'header' ? (
                  <div key={`rh-${row.objectId}-${index}`} className="tl-row" style={{ height: 24, background: '#0a1016' }} />
                ) : (
                  <div key={`r-${row.objectId}-${row.path}-${index}`} className={`tl-row ${row.objectId === selectedId ? 'sel' : ''}`}>
                    {row.keys.map((key) => {
                      const selected = selectedKeys.some((k) => k.objectId === row.objectId && k.path === row.path && Math.abs(k.t - key.t) < 1e-3);
                      return (
                        <button
                          key={`${row.path}-${key.t}`}
                          type="button"
                          className={`tl-key ${selected ? 'selected' : ''} ${key.ease === 'hold' ? 'hold' : ''}`}
                          style={{ left: key.t * pps }}
                          title={`${labelFor(row.path)} · ${formatTimecode(key.t, fps)} · ${key.ease}${key.v !== undefined ? ` · ${key.v}` : ''}`}
                          onPointerDown={(e) => onKeyPointerDown(e, row, key)}
                          onContextMenu={(e) => onKeyContext(e, row, key)}
                          onDoubleClick={() => { setUI({ curveTarget: { objectId: row.objectId, path: row.path, t: key.t } }); setModal('curve', true); }}
                        />
                      );
                    })}
                  </div>
                )
              ))}
              <div className="tl-row tl-sfx-row" style={{ height: 26 }}>
                {sfxClips.map((clip) => {
                  const seg = Math.max(0.02, (Number(clip.duration) || 0) - (Number(clip.trimStart) || 0));
                  const widthPx = Math.max(16, seg * pps);
                  return (
                    <div
                      key={clip.id}
                      className={`tl-sfx-clip ${clip.muted ? 'muted' : ''}`}
                      style={{ left: (Number(clip.start) || 0) * pps, width: widthPx }}
                      title={`${clip.name} · starts ${formatTimecode(Number(clip.start) || 0, fps)} · drag to retime, double-click to edit${clip.loop ? ' · loops' : ''}`}
                      onPointerDown={(e) => onSfxPointerDown(e, clip)}
                      onDoubleClick={() => setModal('audio', true)}
                    >
                      {clip.muted ? <VolumeX size={9} /> : <Volume2 size={9} />}
                      <span className="tl-sfx-name">{clip.name}</span>
                      {clip.loop ? <Repeat size={8} /> : null}
                    </div>
                  );
                })}
                {!sfxClips.length ? (
                  <span className="tl-sfx-empty">No sound effects — open the Audio workshop (+) to add WAV / MP3 / OGG clips, then drag them here.</span>
                ) : null}
              </div>
              <div className="tl-playhead" style={{ left: time * pps }} />
            </div>
          </div>
        </div>
      ) : null}

      {menu ? (
        <div
          className="context-menu"
          style={{ position: 'fixed', left: menu.x, top: menu.y, zIndex: 300, background: '#0b1117', border: '1px solid var(--line-strong)', minWidth: 168, padding: 3, boxShadow: '0 16px 40px rgba(0,0,0,0.6)' }}
          onMouseDown={(e) => e.stopPropagation()}
        >
          <div className="tiny dim" style={{ padding: '3px 6px' }}>{labelFor(menu.entry.path)}</div>
          {EASING_OPTIONS.map((o) => (
            <button key={o.id} type="button" className="btn ghost sm block" style={{ justifyContent: 'flex-start' }} onClick={() => setEasing(o.id)}>{o.label}</button>
          ))}
          <div style={{ height: 1, background: 'var(--line)', margin: '3px 0' }} />
          <button type="button" className="btn ghost sm block" style={{ justifyContent: 'flex-start' }} onClick={() => { copyKeyframes(selectedKeys); setMenu(null); }}><Copy />Copy keys</button>
          <button type="button" className="btn ghost sm block" style={{ justifyContent: 'flex-start', color: '#fca5a5' }} onClick={() => { deleteSelectedKeys(); setMenu(null); }}><Trash2 />Delete key{selectedKeys.length > 1 ? 's' : ''}</button>
        </div>
      ) : null}
    </div>
  );
}
