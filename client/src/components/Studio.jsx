import React, { useEffect } from 'react';
import { useStore } from '../store.js';
import { audioPlayback, sfxPlayback } from '../lib/audio.js';
import { eventMatchesBinding } from '../lib/keybindings.js';
import TopBar from './TopBar.jsx';
import AssetLibrary from './AssetLibrary.jsx';
import Layers from './Layers.jsx';
import Viewport from './Viewport.jsx';
import Inspector from './Inspector.jsx';
import Timeline from './Timeline.jsx';

function isTyping(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

export default function Studio() {
  const openingProject = useStore((s) => s.openingProject);
  const openingName = useStore((s) => s.openingName);
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now) => {
      const dt = Math.min(0.25, Math.max(0, (now - last) / 1000));
      last = now;
      const s = useStore.getState();
      if (s.playing) {
        let t = s.time + dt * s.speed;
        if (t >= s.project.duration) {
          if (s.loop) t = t % Math.max(0.001, s.project.duration);
          else {
            s.setTime(s.project.duration);
            s.setPlaying(false);
            t = s.project.duration;
          }
        }
        s.setTime(t);
        audioPlayback.sync(t, s.project.audio, s.playing);
        sfxPlayback.sync(t, s.project.sfx || [], true);
      } else {
        audioPlayback.sync(s.time, s.project.audio, false);
        sfxPlayback.sync(s.time, s.project.sfx || [], false);
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      audioPlayback.stop();
      sfxPlayback.stop();
    };
  }, []);

  useEffect(() => {
    const onKey = (event) => {
      const s = useStore.getState();
      const modalsOpen = Object.values(s.modals).some(Boolean);
      if (event.key === 'Escape') {
        if (modalsOpen) s.closeAllModals();
        return;
      }
      if (modalsOpen) return;
      if (isTyping(event.target)) return;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key;
      const lower = key.toLowerCase();
      const kb = s.keybindings || {};
      const is = (action) => eventMatchesBinding(event, kb[action]);

      // Fixed browser shortcuts that should not be remapped away.
      if (mod && (key === ']' || key === '}')) { event.preventDefault(); if (s.selectedId) s.reorderLayer(s.selectedId, 1); return; }
      if (mod && (key === '[' || key === '{')) { event.preventDefault(); if (s.selectedId) s.reorderLayer(s.selectedId, -1); return; }
      if (mod && lower === 'c') {
        if (document.activeElement?.closest('[data-timeline]')) return;
        event.preventDefault();
        s.copySelected();
        return;
      }
      if (mod && lower === 'v') {
        if (document.activeElement?.closest('[data-timeline]')) return;
        event.preventDefault();
        s.pasteObjects();
        return;
      }
      if (mod && lower === 'z' && event.shiftKey && !is('undo')) { event.preventDefault(); s.redo(); return; }
      if (key === 'Backspace' && !is('deleteSelected')) {
        if (document.activeElement?.closest('[data-timeline]')) return;
        event.preventDefault();
        s.deleteSelected();
        return;
      }

      // Remappable bindings (Settings → Keyboard).
      if (is('saveAs')) {
        event.preventDefault();
        const name = window.prompt('Save project as', s.project.name);
        if (name) s.saveProjectAs(name);
        return;
      }
      if (is('save')) { event.preventDefault(); s.saveProject(); return; }
      if (is('undo')) { event.preventDefault(); if (event.shiftKey) s.redo(); else s.undo(); return; }
      if (is('redo')) { event.preventDefault(); s.redo(); return; }
      if (is('open')) { event.preventDefault(); s.setModal('open', true); return; }
      if (is('export')) { event.preventDefault(); s.setModal('export', true); return; }
      if (is('newProject')) { event.preventDefault(); s.newProject(); return; }
      if (is('duplicate')) { event.preventDefault(); s.duplicateSelected(); return; }
      if (is('selectAll')) { event.preventDefault(); s.selectMany(s.project.objects.map((o) => o.id)); return; }
      if (is('group')) {
        event.preventDefault();
        if (event.shiftKey) s.ungroupSelected(); else s.groupSelected();
        return;
      }
      if (mod) return;

      if (is('playPause')) { event.preventDefault(); s.togglePlay(); return; }
      if (is('deleteSelected')) {
        if (document.activeElement?.closest('[data-timeline]')) return;
        event.preventDefault();
        s.deleteSelected();
        return;
      }
      if (is('goStart')) { event.preventDefault(); s.goStart(); return; }
      if (is('goEnd')) { event.preventDefault(); s.goEnd(); return; }
      if (is('stepBack')) { event.preventDefault(); s.stepFrame(event.shiftKey ? -10 : -1); return; }
      if (is('stepForward')) { event.preventDefault(); s.stepFrame(event.shiftKey ? 10 : 1); return; }
      if (is('toggleGrid')) { s.setUI({ grid: !s.grid }); return; }
      if (is('toggleAxes')) { s.setUI({ axes: !s.axes }); return; }
      if (is('toggleLoop')) { s.setLoop(!s.loop); return; }
      if (is('gizmoMove')) { s.setUI({ gizmo: 'translate' }); return; }
      if (is('gizmoRotate')) { s.setUI({ gizmo: 'rotate' }); return; }
      if (is('gizmoScale')) { s.setUI({ gizmo: 'scale' }); return; }
      if (is('focusSelected')) { window.dispatchEvent(new CustomEvent('vid:focus-selected')); return; }
      if (is('addKeyframe')) {
        if (!s.user || !s.advancedMode) { s.toast('Keyframes are part of the Advanced workspace. Sign in and switch modes (top bar) to animate.', 'warn'); return; }
        if (s.selectedId === '__camera') s.addKeyframe('__camera', 'camera.position.z');
        else if (s.selectedId) s.addKeyframe(s.selectedId, 'appearance.opacity');
        return;
      }
      if (is('shortcutsHelp')) s.setModal('shortcuts', true);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="studio">
      <TopBar />
      <div className="studio-body">
        <div className="panel" style={{ borderRight: '1px solid var(--line)' }}>
          <div style={{ display: 'grid', gridTemplateRows: 'minmax(0, 1fr) 228px', height: '100%', minHeight: 0 }}>
            <AssetLibrary />
            <Layers />
          </div>
        </div>
        <div className="studio-main">
          <Viewport />
          <Timeline />
        </div>
        <div className="panel inspector-panel">
          <Inspector />
        </div>
      </div>
      {openingProject ? (
        <div className="project-loading" aria-live="polite">
          <div className="route-loading-card">
            <span className="loader-ring" />
            <span className="route-loading-title">{openingName ? `Opening ${openingName}` : 'Opening template'}</span>
            <span className="route-loading-sub">Loading scene, fonts, textures and effects…</span>
            <span className="route-loading-bar"><i /></span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
