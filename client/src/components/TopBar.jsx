import React, { useEffect, useState } from 'react';
import {
  CloudUpload, Download, FilePlus2, FolderOpen, Home, LayoutTemplate, Lock, MessageSquare, Redo2, Save, Settings, Undo2, Upload, Wand2, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { NumberInput, Select } from './ui.jsx';
import { Avatar, useUnreadMessages } from './RankBadge.jsx';

const RESOLUTIONS = [
  { value: '1920x1080', label: '1920 × 1080 · HD' },
  { value: '1280x720', label: '1280 × 720 · 720p' },
  { value: '2560x1440', label: '2560 × 1440 · QHD' },
  { value: '3840x2160', label: '3840 × 2160 · 4K' },
  { value: '1080x1920', label: '1080 × 1920 · Vertical' },
  { value: '1080x1080', label: '1080 × 1080 · Square' },
  { value: '1200x628', label: '1200 × 628 · Social' },
];

export default function TopBar() {
  const project = useStore((s) => s.project);
  const dirty = useStore((s) => s.dirty);
  const undoStack = useStore((s) => s.undoStack);
  const redoStack = useStore((s) => s.redoStack);
  const user = useStore((s) => s.user);
  const previewQuality = useStore((s) => s.previewQuality);
  const setModal = useStore((s) => s.setModal);
  const setUI = useStore((s) => s.setUI);
  const updateProject = useStore((s) => s.updateProject);
  const setDuration = useStore((s) => s.setDuration);
  const saveProject = useStore((s) => s.saveProject);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const advancedMode = useStore((s) => s.advancedMode);
  const setAdvancedMode = useStore((s) => s.setAdvancedMode);
  const advanced = Boolean(user && advancedMode);
  const unread = useUnreadMessages();
  const newProject = useStore((s) => s.newProject);
  const [name, setName] = useState(project.name);

  useEffect(() => { setName(project.name); }, [project.name]);

  const commitName = () => {
    const value = name.trim().slice(0, 80);
    if (!value) { setName(project.name); return; }
    if (value !== project.name) updateProject((p) => { p.name = value; }, { history: true, label: 'Rename project' });
  };

  const resValue = RESOLUTIONS.some((r) => r.value === `${project.width}x${project.height}`)
    ? `${project.width}x${project.height}` : 'custom';

  return (
    <header className="topbar">
      <div className="brand" onClick={() => { window.location.hash = '#/'; }} role="button" tabIndex={0} title="Back to project homepage">
        <span className="brand-mark"><Zap size={12} /></span>
        <span className="brand-name">VID<b>NIMATOR</b></span>
      </div>

      <div className="row" style={{ gap: 3 }}>
        <button type="button" className="btn icon" title="Home — start page" onClick={() => { window.location.hash = '#/'; }}><Home size={13} /></button>
        <button type="button" className="btn icon" title="New project (Ctrl+N)" onClick={() => { if (!dirty || window.confirm('Discard unsaved changes and start a new project?')) newProject(); }}><FilePlus2 size={13} /></button>
        <button type="button" className="btn sm" title="Templates — browse the PROJECTS library" onClick={() => { window.location.hash = '#/projects'; }}><LayoutTemplate />Templates</button>
        <button type="button" className="btn sm" title="Open project (Ctrl+O)" onClick={() => setModal('open', true)}><FolderOpen />Open</button>
        <button type="button" className="btn sm" title="Save locally (Ctrl+S)" onClick={() => saveProject()}><Save />Save</button>
        <button type="button" className="btn icon" title="Undo (Ctrl+Z)" disabled={!undoStack.length} onClick={undo}><Undo2 size={13} /></button>
        <button type="button" className="btn icon" title="Redo (Ctrl+Y)" disabled={!redoStack.length} onClick={redo}><Redo2 size={13} /></button>
      </div>

      <div className="divider" />

      <div className="project-title">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={commitName}
          onKeyDown={(e) => { if (e.key === 'Enter') { commitName(); e.currentTarget.blur(); } if (e.key === 'Escape') { setName(project.name); e.currentTarget.blur(); } }}
          aria-label="Project name"
        />
        {dirty ? <span className="dirty" title="Unsaved changes" /> : null}
      </div>

      <div className="topbar-meta">
        <div className="meta-pill" title="Output resolution">
          <select
            value={resValue}
            onChange={(e) => {
              if (e.target.value === 'custom') return;
              const [w, h] = e.target.value.split('x').map(Number);
              updateProject((p) => { p.width = w; p.height = h; }, { history: true, label: 'Change resolution' });
            }}
          >
            {RESOLUTIONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
            {resValue === 'custom' ? <option value="custom">{project.width} × {project.height}</option> : null}
          </select>
        </div>
        <div className="meta-pill" title="Frame rate">
          <select value={project.fps} onChange={(e) => updateProject((p) => { p.fps = Number(e.target.value); }, { history: true, label: 'Change frame rate' })}>
            {[24, 25, 30, 50, 60].map((fps) => <option key={fps} value={fps}>{fps} fps</option>)}
          </select>
        </div>
        <div className="meta-pill" title="Duration in seconds">
          <NumberInput value={project.duration} min={0.5} max={3600} step={0.5} onChange={(v) => setDuration(v)} />
          <span>s</span>
        </div>
        <div className="meta-pill" title="Preview quality">
          <select value={previewQuality} onChange={(e) => setUI({ previewQuality: e.target.value })} title="Preview graphics quality — Low is fastest, Maximum is sharpest">
            <option value="draft">Preview · Low</option>
            <option value="standard">Preview · Medium</option>
            <option value="high">Preview · High</option>
            <option value="maximum">Preview · Maximum</option>
          </select>
        </div>
      </div>

      <div className="topbar-spacer" />

      <div className="topbar-actions">
        {user ? (
          <>
            <a className="chip cyan" href={`#/u/${encodeURIComponent(user.username)}`} title={`Signed in as ${user.username} — view profile`}><Avatar author={user} size={16} />{user.displayName}</a>
            <button type="button" className="btn icon" title="Messages" onClick={() => setModal('messages', true)} style={{ position: 'relative' }}>
              <MessageSquare size={13} />
              {unread ? <span className="unread-badge-dot">{unread}</span> : null}
            </button>
          </>
        ) : (
          <button type="button" className="btn ghost sm" onClick={() => setModal('auth', true)}>Sign in</button>
        )}
        <div className="mode-toggle" role="group" aria-label="Workspace mode">
          <button type="button" className={!advanced ? 'active' : ''} onClick={() => setAdvancedMode(false)} title="Simple workspace: text, images, textures and audio">Simple</button>
          <button
            type="button"
            className={advanced ? 'active' : ''}
            disabled={!user}
            onClick={() => setAdvancedMode(true)}
            title={user ? 'Advanced workspace: full studio (keyframes, physics, shaders, particles)' : 'Sign in to unlock the Advanced workspace'}
          >
            {!user ? <Lock size={9} /> : null}Advanced
          </button>
        </div>
        {advanced ? <button type="button" className="btn sm" title="AI scene & edit assistant" onClick={() => setModal('ai', true)}><Wand2 />AI</button> : null}
        <button type="button" className="btn sm" title="Render settings" onClick={() => setModal('render', true)}><CloudUpload />Render</button>
        <button type="button" className="btn sm primary" title="Export real video (Ctrl+E)" onClick={() => setModal('export', true)}><Download />Export</button>
        <button type="button" className="btn sm amber" title="Publish to the homepage" onClick={() => setModal('publish', true)}><Upload />Publish</button>
        <button type="button" className="btn icon" title="Settings" onClick={() => setModal('settings', true)}><Settings size={13} /></button>
      </div>
    </header>
  );
}
