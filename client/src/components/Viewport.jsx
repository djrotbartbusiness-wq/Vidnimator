import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { TransformControls } from 'three/examples/jsm/controls/TransformControls.js';
import {
  Camera, Crosshair, Eye, Grid3X3, Maximize2, Move3D, Rotate3D, Scaling,
  ScanEye, Video, Focus,
} from 'lucide-react';
import { useStore } from '../store.js';
import { SceneRuntime } from '../three/SceneRuntime.js';
import { setRuntime } from '../three/runtimeRef.js';
import { Segmented } from './ui.jsx';

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error || new Error('Could not read captured frame'));
    reader.readAsDataURL(blob);
  });
}

export default function Viewport() {
  const hostRef = useRef(null);
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const runtimeRef = useRef(null);
  const transformRef = useRef(null);
  const [ready, setReady] = useState(false);
  const [rect, setRect] = useState({ width: 0, height: 0 });

  const project = useStore((s) => s.project);
  const time = useStore((s) => s.time);
  const analysis = useStore((s) => s.analysis);
  const selectedId = useStore((s) => s.selectedId);
  const grid = useStore((s) => s.grid);
  const axes = useStore((s) => s.axes);
  const gizmo = useStore((s) => s.gizmo);
  const viewMode = useStore((s) => s.viewMode);
  const previewQuality = useStore((s) => s.previewQuality);
  const program = useStore((s) => s.exporting);
  const registerCapture = useStore((s) => s.registerCapture);
  const setUI = useStore((s) => s.setUI);
  const setCameraFromView = useStore((s) => s.setCameraFromView);
  const select = useStore((s) => s.select);
  const clearSelection = useStore((s) => s.clearSelection);

  const aspect = project.width / Math.max(1, project.height);

  // Mount the shared Three.js runtime once.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const runtime = new SceneRuntime({ canvas, interactive: true });
    runtimeRef.current = runtime;
    setRuntime(runtime);

    const controls = new TransformControls(runtime.camera, canvas);
    controls.setSize(0.9);
    controls.addEventListener('dragging-changed', (event) => {
      if (runtime.controls) runtime.controls.enabled = !event.value;
      if (event.value) {
        const state = useStore.getState();
        if (state.selectedId && state.selectedId !== '__camera') state.pushHistory('Transform layer');
      } else {
        runtime.sync(useStore.getState().project, useStore.getState().time, {
          analysis: useStore.getState().analysis,
          selectedId: useStore.getState().selectedId,
          editMode: true,
          showGrid: useStore.getState().grid,
          showAxes: useStore.getState().axes,
          selection: true,
        });
      }
    });
    const helper = typeof controls.getHelper === 'function' ? controls.getHelper() : controls;
    runtime.scene.add(helper);
    transformRef.current = controls;

    const onObjectChange = () => {
      const attach = controls.object;
      const id = attach?.userData?.vid;
      if (!id) return;
      const state = useStore.getState();
      const obj = attach;
      const next = {
        position: [obj.position.x, obj.position.y, obj.position.z],
        rotation: [obj.rotation.x, obj.rotation.y, obj.rotation.z],
        scale: [obj.scale.x, obj.scale.y, obj.scale.z],
      };
      if (controls.getMode?.() === 'translate') {
        for (let i = 0; i < 3; i++) state.setObjectProp(id, `transform.position.${['x', 'y', 'z'][i]}`, Number(next.position[i].toFixed(4)), { autoKey: state.autoKey });
      } else if (controls.getMode?.() === 'rotate') {
        for (let i = 0; i < 3; i++) state.setObjectProp(id, `transform.rotation.${['x', 'y', 'z'][i]}`, Number(next.rotation[i].toFixed(4)), { autoKey: state.autoKey });
      } else {
        for (let i = 0; i < 3; i++) state.setObjectProp(id, `transform.scale.${['x', 'y', 'z'][i]}`, Number(Math.max(0.0001, next.scale[i]).toFixed(4)), { autoKey: state.autoKey });
      }
      setUI({ dirtyTick: Date.now() });
    };
    controls.addEventListener('objectChange', onObjectChange);

    const raycaster = new THREE.Raycaster();
    let down = null;

    const onPointerDown = (event) => {
      if (event.button !== 0) return;
      down = { x: event.clientX, y: event.clientY };
    };

    const onPointerUp = (event) => {
      if (!down || event.button !== 0) return;
      const moved = Math.hypot(event.clientX - down.x, event.clientY - down.y);
      down = null;
      if (moved > 5) return;
      if (transformRef.current?.dragging) return;
      const bounds = canvas.getBoundingClientRect();
      const x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
      const y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
      raycaster.setFromCamera(new THREE.Vector2(x, y), runtime.camera);
      const roots = [...runtime.nodes.values()].map((n) => n.root).filter((r) => r.visible);
      const hits = raycaster.intersectObjects(roots, true);
      if (!hits.length) { if (!event.shiftKey) clearSelection(); return; }
      let found = null;
      for (const hit of hits) {
        let node = hit.object;
        while (node && !node.userData?.vid) node = node.parent;
        if (node?.userData?.vid) { found = node.userData.vid; break; }
      }
      if (found) {
        const state = useStore.getState();
        const obj = state.project.objects.find((o) => o.id === found);
        if (obj?.locked) { state.toast('Layer is locked. Unlock it in the layer manager.', 'warn'); return; }
        select(found, event.shiftKey);
      } else if (!event.shiftKey) clearSelection();
    };

    const onDoubleClick = () => {
      const state = useStore.getState();
      if (state.selectedId && state.selectedId !== '__camera') runtime.focusSelected(state.selectedId);
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('dblclick', onDoubleClick);

    // Browser thumbnail capture (used by publish + save as template).
    registerCapture(async (width = 960, height = 540) => {
      const state = useStore.getState();
      runtime.setCaptureSize(width, height, false);
      runtime.sync(state.project, state.time, {
        analysis: state.analysis,
        editMode: false,
        showGrid: false,
        showAxes: false,
        followCamera: true,
        selection: false,
      });
      const blob = await runtime.captureFrame({ type: 'png' });
      runtime.endCapture();
      return blobToDataUrl(blob);
    });

    setReady(true);
    return () => {
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('dblclick', onDoubleClick);
      controls.removeEventListener('objectChange', onObjectChange);
      controls.detach();
      controls.dispose();
      registerCapture(null);
      setRuntime(null);
      if (runtimeRef.current === runtime) runtimeRef.current = null;
      runtime.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fit the project aspect ratio inside the available viewport area.
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return undefined;
    const measure = () => {
      const width = host.clientWidth - 24;
      const height = host.clientHeight - 24;
      if (width <= 0 || height <= 0) return;
      const fitW = Math.min(width, height * aspect);
      const fitH = fitW / aspect;
      setRect({ width: Math.max(80, Math.round(fitW)), height: Math.max(45, Math.round(fitH)) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(host);
    return () => observer.disconnect();
  }, [aspect]);

  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime || !rect.width || !rect.height || useStore.getState().exporting) return;
    runtime.setSize(rect.width, rect.height);
  }, [rect]);

  // Per-frame scene sync.
  useEffect(() => {
    let raf = 0;
    let lastProject = null;
    const loop = () => {
      const runtime = runtimeRef.current;
      if (runtime && !useStore.getState().exporting) {
        const state = useStore.getState();
        const edit = state.viewMode === 'scene' || state.viewMode === '2d';
        const follow = !edit;
        runtime.sync(state.project, state.time, {
          analysis: state.analysis,
          selectedId: state.selectedId,
          editMode: edit,
          showGrid: state.grid && edit,
          showAxes: state.axes && edit,
          followCamera: follow,
          selection: edit,
        });
        lastProject = state.project;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  // Attach / detach the transform gizmo.
  useEffect(() => {
    const controls = transformRef.current;
    const runtime = runtimeRef.current;
    if (!controls || !runtime) return;
    const canEdit = (viewMode === 'scene' || viewMode === '2d') && selectedId && selectedId !== '__camera' && !program;
    const obj = useStore.getState().project.objects.find((o) => o.id === selectedId);
    if (canEdit && obj && !obj.locked) {
      const root = runtime.getRoot(selectedId);
      if (root) {
        controls.attach(root);
        controls.setMode(gizmo);
        controls.enabled = true;
        return;
      }
    }
    controls.detach();
  }, [selectedId, gizmo, viewMode, project.objects.length, program]);

  // Quality affects renderer pixel ratio for the preview.
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime || !rect.width || useStore.getState().exporting) return;
    const cap = previewQuality === 'draft' ? 1 : previewQuality === 'standard' ? 1.25 : previewQuality === 'high' ? 1.75 : 2;
    runtime.renderer.setPixelRatio(Math.min(cap, window.devicePixelRatio || 1));
    runtime.setSize(rect.width, rect.height);
  }, [previewQuality, rect]);

  // Clear the template-loading overlay as soon as the scene is built and
  // no async assets (fonts/textures/models) are still pending.
  const openingProject = useStore((s) => s.openingProject);
  useEffect(() => {
    if (!openingProject) return undefined;
    let stableChecks = 0;
    const id = setInterval(() => {
      const runtime = runtimeRef.current;
      if (!runtime || !ready) { stableChecks = 0; return; }
      const pending = [...runtime.nodes.values()].some((n) => n.pending);
      if (!pending) {
        stableChecks += 1;
        if (stableChecks >= 2) {
          clearInterval(id);
          setUI({ openingProject: false, openingName: '' });
        }
      } else {
        stableChecks = 0;
      }
    }, 280);
    return () => clearInterval(id);
  }, [openingProject, ready, setUI]);

  // React to programmatic focus requests (F shortcut / inspector button).
  useEffect(() => {
    const handler = () => {
      const state = useStore.getState();
      const runtime = runtimeRef.current;
      if (!runtime) return;
      if (state.selectedId && state.selectedId !== '__camera') runtime.focusSelected(state.selectedId);
      else if (runtime.controls) {
        runtime.controls.target.set(...(state.project.camera.target || [0, 1, 0]));
        runtime.controls.update();
      }
    };
    window.addEventListener('vid:focus-selected', handler);
    return () => window.removeEventListener('vid:focus-selected', handler);
  }, []);

  const alignCamera = () => {
    const runtime = runtimeRef.current;
    if (!runtime) return;
    const pos = runtime.camera.position;
    const target = runtime.controls?.target || new THREE.Vector3(0, 1, 0);
    setCameraFromView([pos.x, pos.y, pos.z], [target.x, target.y, target.z]);
  };

  const modeOptions = useMemo(() => ([
    { value: 'scene', label: 'Scene' },
    { value: '2d', label: '2D' },
    { value: 'camera', label: 'Camera' },
    { value: 'preview', label: 'Preview' },
  ]), []);

  // 2D workspace: flat front view with rotation locked (pan/zoom only).
  useEffect(() => {
    const runtime = runtimeRef.current;
    if (!runtime?.controls) return;
    if (viewMode === '2d') {
      const target = useStore.getState().project.camera?.target || [0, 1, 0];
      runtime.controls.enableRotate = false;
      runtime.controls.target.set(target[0], target[1], target[2]);
      runtime.camera.position.set(target[0], target[1], target[2] + 14);
      runtime.controls.update();
      if (gizmo !== 'translate') setUI({ gizmo: 'translate' });
    } else {
      runtime.controls.enableRotate = true;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viewMode]);

  return (
    <div className="viewport" ref={hostRef} style={{ position: 'relative' }}>
      <div className="viewport-top">
        <Segmented value={viewMode} onChange={(value) => setUI({ viewMode: value })} options={modeOptions} />
        <div className="vp-group">
          <button type="button" className={`iconbtn ${grid ? 'on' : ''}`} title="Toggle grid (G)" onClick={() => setUI({ grid: !grid })}><Grid3X3 /></button>
          <button type="button" className={`iconbtn ${axes ? 'on' : ''}`} title="Toggle axes (X)" onClick={() => setUI({ axes: !axes })}><Crosshair /></button>
          <span className="divider-line" />
          {(viewMode === '2d' ? [['translate', Move3D, 'Move']] : [['translate', Move3D, 'Move'], ['rotate', Rotate3D, 'Rotate'], ['scale', Scaling, 'Scale']]).map(([mode, Icon, label]) => (
            <button key={mode} type="button" className={`iconbtn ${gizmo === mode ? 'on' : ''}`} title={`${label} gizmo`} onClick={() => setUI({ gizmo: mode })}><Icon /></button>
          ))}
          <span className="divider-line" />
          <button type="button" className="iconbtn" title="Focus selected (F)" onClick={() => window.dispatchEvent(new CustomEvent('vid:focus-selected'))}><Focus /></button>
          <button type="button" className="iconbtn" title="Align project camera to this view" onClick={alignCamera}><Camera /></button>
        </div>
        <div className="vp-group" style={{ marginLeft: 'auto' }}>
          <span className="vp-label"><span className="badge-dot live" />{previewQuality} preview</span>
          <span className="vp-label mono" style={{ letterSpacing: '0.04em' }}>{project.width}×{project.height} · {project.fps}fps</span>
        </div>
      </div>

      <div style={{ flex: 1, display: 'grid', placeItems: 'center', minHeight: 0, position: 'relative' }}>
        <div
          ref={stageRef}
          style={{
            width: rect.width || 320,
            height: rect.height || 180,
            maxWidth: '100%',
            maxHeight: '100%',
            flex: 'none',
            position: 'relative',
            background: '#03060a',
            boxShadow: '0 30px 90px rgba(0,0,0,0.55), 0 0 0 1px rgba(120, 160, 180, 0.16)',
            overflow: 'hidden',
          }}
        >
          <canvas ref={canvasRef} className="viewport-canvas" style={{ width: '100%', height: '100%', display: 'block' }} />
          {program ? <div className="vp-hud"><ScanEye /> Exporting — live preview paused to save memory</div> : viewMode !== 'scene' ? <div className="vp-hud"><ScanEye /> {viewMode === 'camera' ? 'Camera output · no helpers' : viewMode === '2d' ? '2D workspace · front view' : 'Clean preview'}</div> : null}
          {!ready ? <div className="viewport-loading"><span className="spinner" /> Starting WebGL</div> : null}
        </div>
      </div>

      <div className="viewport-bottom">
        <span className="vp-label"><Video />{viewMode === 'scene' ? 'Orbit + gizmos' : viewMode === '2d' ? '2D front view · pan + zoom' : 'Program camera'}</span>
        <span className="tl-hint" style={{ marginLeft: 'auto' }}>Hold middle mouse + drag to orbit view · Right-drag pans · Wheel zooms · Click selects · F focuses</span>
        <span className="vp-label"><Eye />{project.objects.filter((o) => o.visible !== false).length} visible / {project.objects.length}</span>
      </div>
    </div>
  );
}
