import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Boxes, CaseSensitive, ChevronDown, ChevronRight, Copy, Eye, EyeOff, Folder,
  FolderOpen, GripVertical, Image as ImageIcon, Layers as LayersIcon, Lightbulb,
  Lock, LockOpen, Minus, Plus, Search, Sparkles, Trash2, Type, Unlink, Video, ClipboardPaste,
  Group, Ungroup, ArrowUp, ArrowDown, Camera, X,
} from 'lucide-react';
import { useStore } from '../store.js';
import { TYPE_LABELS } from '../lib/model.js';
import { Empty } from './ui.jsx';

const ICONS = {
  text3d: Type, text2d: CaseSensitive, image: ImageIcon, video: Video, logo: Boxes,
  model: Boxes, shape: Boxes, particles: Sparkles, light: Lightbulb, group: Folder,
  camera: Camera,
};

function iconFor(obj) {
  if (obj.type === 'group') return Folder;
  return ICONS[obj.type] || LayersIcon;
}

export default function Layers() {
  const project = useStore((s) => s.project);
  const selectedId = useStore((s) => s.selectedId);
  const selectedIds = useStore((s) => s.selectedIds);
  const select = useStore((s) => s.select);
  const deleteSelected = useStore((s) => s.deleteSelected);
  const duplicateSelected = useStore((s) => s.duplicateSelected);
  const copySelected = useStore((s) => s.copySelected);
  const pasteObjects = useStore((s) => s.pasteObjects);
  const groupSelected = useStore((s) => s.groupSelected);
  const ungroupSelected = useStore((s) => s.ungroupSelected);
  const toggleVisible = useStore((s) => s.toggleVisible);
  const toggleLock = useStore((s) => s.toggleLock);
  const renameObject = useStore((s) => s.renameObject);
  const reorderLayer = useStore((s) => s.reorderLayer);
  const setLayerOrder = useStore((s) => s.setLayerOrder);
  const setParent = useStore((s) => s.setParent);
  const addObject = useStore((s) => s.addObject);
  const user = useStore((s) => s.user);
  const advancedMode = useStore((s) => s.advancedMode);
  const advanced = Boolean(user && advancedMode);
  const clipboardObjects = useStore((s) => s.clipboardObjects);
  const [renaming, setRenaming] = useState(null);
  const [renamingValue, setRenamingValue] = useState('');
  const [draggingId, setDraggingId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [layerQuery, setLayerQuery] = useState('');
  // Groups start collapsed by default; only explicitly expanded ones show children.
  const [expandedGroups, setExpandedGroups] = useState(() => new Set());
  const toggleGroup = (id) => setExpandedGroups((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const dragRef = useRef(null);
  const searchRef = useRef(null);

  const byId = useMemo(() => new Map(project.objects.map((o) => [o.id, o])), [project.objects]);

  const ordered = useMemo(() => {
    const byParent = new Map();
    for (const obj of project.objects) {
      const key = obj.parentId && byId.has(obj.parentId) ? obj.parentId : 'ROOT';
      if (!byParent.has(key)) byParent.set(key, []);
      byParent.get(key).push(obj);
    }
    const out = [];
    const walk = (parentId, depth) => {
      for (const obj of byParent.get(parentId) || []) {
        out.push({ obj, depth });
        walk(obj.id, depth + 1);
      }
    };
    walk('ROOT', 0);
    // Orphaned children (parent deleted) still appear.
    for (const obj of project.objects) if (!out.find((e) => e.obj.id === obj.id)) out.push({ obj, depth: 0 });
    return out;
  }, [project.objects, byId]);

  const startRename = (obj) => {
    setRenaming(obj.id);
    setRenamingValue(obj.name);
  };

  const commitRename = () => {
    if (renaming) renameObject(renaming, renamingValue.trim() || 'Layer');
    setRenaming(null);
  };

  const onDropRow = (event, target) => {
    event.preventDefault();
    const dragged = dragRef.current;
    setDragOverId(null);
    setDraggingId(null);
    dragRef.current = null;
    if (!dragged || dragged === target.id) return;
    if (event.shiftKey || event.altKey) {
      setParent(dragged, target.id);
      useStore.getState().toast(`Parented to ${target.name}.`, 'info');
      return;
    }
    const ids = project.objects.map((o) => o.id).filter((id) => id !== dragged);
    const targetIndex = ids.indexOf(target.id);
    if (targetIndex >= 0) {
      ids.splice(targetIndex, 0, dragged);
      setLayerOrder(ids);
      setParent(dragged, target.parentId || null);
    }
  };

  const dropOnRoot = (event) => {
    event.preventDefault();
    const dragged = dragRef.current;
    dragRef.current = null;
    setDraggingId(null);
    setDragOverId(null);
    if (!dragged) return;
    const ids = project.objects.map((o) => o.id).filter((id) => id !== dragged);
    ids.unshift(dragged);
    setLayerOrder(ids);
    setParent(dragged, null);
  };

  const move = (direction) => {
    if (!selectedId) return;
    const index = project.objects.findIndex((o) => o.id === selectedId);
    if (index < 0) return;
    reorderLayer(selectedId, direction);
  };

  const cameraSelected = selectedId === '__camera';

  // Layer search: matches name/type/text; ancestors of matches and whole
  // groups stay visible so hierarchy context is never lost.
  const q = layerQuery.trim().toLowerCase();
  const visibleOrdered = useMemo(() => {
    if (!q) return ordered;
    const matches = (obj) => {
      const content = obj.type === 'text3d' || obj.type === 'text2d' ? (obj.text?.content || '') : '';
      const hay = `${obj.name || ''} ${obj.type} ${TYPE_LABELS[obj.type] || ''} ${content}`.toLowerCase();
      return hay.includes(q);
    };
    const keep = new Set();
    for (const { obj } of ordered) {
      if (!matches(obj)) continue;
      keep.add(obj.id);
      let parent = obj.parentId ? byId.get(obj.parentId) : null;
      while (parent) { keep.add(parent.id); parent = parent.parentId ? byId.get(parent.parentId) : null; }
      if (obj.type === 'group') {
        for (const other of project.objects) {
          let cursor = other;
          while (cursor?.parentId) {
            if (cursor.parentId === obj.id) { keep.add(other.id); break; }
            cursor = byId.get(cursor.parentId);
          }
        }
      }
    }
    return ordered.filter(({ obj }) => keep.has(obj.id));
  }, [ordered, q, byId, project.objects]);

  // Auto-expand ancestors when a child gets selected from elsewhere.
  useEffect(() => {
    if (!selectedId || selectedId === '__camera') return;
    const ancestors = [];
    let cursor = byId.get(selectedId)?.parentId ? byId.get(selectedId) : null;
    while (cursor?.parentId) {
      const parent = byId.get(cursor.parentId);
      if (!parent) break;
      if (parent.type === 'group') ancestors.push(parent.id);
      cursor = parent;
    }
    if (ancestors.length) {
      setExpandedGroups((prev) => {
        if (ancestors.every((id) => prev.has(id))) return prev;
        const next = new Set(prev);
        ancestors.forEach((id) => next.add(id));
        return next;
      });
    }
  }, [selectedId, byId]);

  const childCounts = useMemo(() => {
    const counts = new Map();
    for (const obj of project.objects) {
      let parent = obj.parentId ? byId.get(obj.parentId) : null;
      while (parent) {
        if (parent.type === 'group') counts.set(parent.id, (counts.get(parent.id) || 0) + 1);
        parent = parent.parentId ? byId.get(parent.parentId) : null;
      }
    }
    return counts;
  }, [project.objects, byId]);

  // Hide descendants of collapsed groups (search results stay fully visible).
  const displayOrdered = useMemo(() => {
    if (q) return visibleOrdered;
    const collapsed = new Set(
      [...byId.values()].filter((o) => o.type === 'group' && !expandedGroups.has(o.id)).map((o) => o.id),
    );
    if (!collapsed.size) return visibleOrdered;
    return visibleOrdered.filter(({ obj }) => {
      let parent = obj.parentId ? byId.get(obj.parentId) : null;
      while (parent) {
        if (collapsed.has(parent.id)) return false;
        parent = parent.parentId ? byId.get(parent.parentId) : null;
      }
      return true;
    });
  }, [visibleOrdered, expandedGroups, byId, q]);

  const cameraMatches = !q || 'camera scene camera'.includes(q);
  const matchCount = q ? visibleOrdered.filter(({ obj }) => {
    const content = obj.type === 'text3d' || obj.type === 'text2d' ? (obj.text?.content || '') : '';
    const hay = `${obj.name || ''} ${obj.type} ${TYPE_LABELS[obj.type] || ''} ${content}`.toLowerCase();
    return hay.includes(q);
  }).length : 0;

  const renderHighlighted = (name) => {
    if (!q || !name) return name;
    const idx = name.toLowerCase().indexOf(q);
    if (idx < 0) return name;
    return (
      <>
        {name.slice(0, idx)}
        <mark className="search-mark">{name.slice(idx, idx + q.length)}</mark>
        {name.slice(idx + q.length)}
      </>
    );
  };

  return (
    <div className="layers">
      <div className="layers-head">
        <span><LayersIcon size={11} />Layers</span>
        <span className="tiny dim">{project.objects.length}</span>
        <span className="grow" />
        <button type="button" className="iconbtn sm" title="Add layer" onClick={() => setAdding(!adding)}><Plus /></button>
        <button type="button" className="iconbtn sm" title="Group selected layers (2+)" onClick={groupSelected}><Group /></button>
        <button type="button" className="iconbtn sm" title="Ungroup selected group" onClick={ungroupSelected}><Ungroup /></button>
        <button type="button" className="iconbtn sm" title="Copy" onClick={copySelected}><Copy /></button>
        <button type="button" className="iconbtn sm" title="Paste" disabled={!clipboardObjects?.length} onClick={pasteObjects}><ClipboardPaste /></button>
        <button type="button" className="iconbtn sm" title="Move up" onClick={() => move(1)}><ArrowUp /></button>
        <button type="button" className="iconbtn sm" title="Move down" onClick={() => move(-1)}><ArrowDown /></button>
        <button type="button" className="iconbtn sm" title="Duplicate (Ctrl+D)" onClick={duplicateSelected}><Copy /></button>
        <button type="button" className="iconbtn sm danger" title="Delete (Del)" onClick={deleteSelected}><Trash2 /></button>
      </div>

      <div className="layers-search">
        <Search size={12} />
        <input
          ref={searchRef}
          type="search"
          value={layerQuery}
          onChange={(e) => setLayerQuery(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Escape') { setLayerQuery(''); searchRef.current?.blur(); } }}
          placeholder="Search layers by name or type…"
          aria-label="Search layers"
        />
        {q ? (
          <>
            <span className="tiny dim">{matchCount} of {project.objects.length}</span>
            <button type="button" className="iconbtn sm" title="Clear layer search" onClick={() => setLayerQuery('')}><X /></button>
          </>
        ) : null}
      </div>

      {adding ? (
        <div className="row" style={{ gap: 3, padding: '4px 6px', flexWrap: 'wrap', borderBottom: '1px solid var(--line)' }}>
          {(advanced ? [
            ['text3d', '3D Text'], ['text2d', '2D Text'], ['shape', 'Shape'], ['light', 'Light'],
            ['particles', 'Particles'], ['image', 'Image'], ['group', 'Group'],
          ] : [
            ['text3d', '3D Text'], ['text2d', '2D Text'], ['image', 'Image'],
          ]).map(([type, label]) => (
            <button key={type} type="button" className="chip" onClick={() => { addObject(type, {}); setAdding(false); }}>{label}</button>
          ))}
        </div>
      ) : null}

      <div className="layers-list" onDragOver={(e) => e.preventDefault()} onDrop={dropOnRoot}>
        {cameraMatches ? (
          <div
            className={`layer ${cameraSelected ? 'selected' : ''}`}
            onClick={() => select('__camera')}
            role="button"
            tabIndex={0}
            title="Scene camera"
          >
            <span className="layer-grip" />
            <Camera size={12} />
            <span className="layer-name">Camera</span>
            {(project.camera.tracks && Object.keys(project.camera.tracks).length) ? <span className="tiny dim">{Object.keys(project.camera.tracks).length}</span> : null}
            <span className="tiny dim">{project.camera.type}</span>
          </div>
        ) : null}

        {displayOrdered.map(({ obj, depth }) => {
          const Icon = iconFor(obj);
          const active = selectedIds.includes(obj.id) || selectedId === obj.id;
          const tracks = Object.keys(obj.tracks || {}).length;
          const maps = (obj.audioMap || []).length;
          const isGroup = obj.type === 'group';
          const groupOpen = expandedGroups.has(obj.id) || Boolean(q);
          return (
            <div
              key={obj.id}
              className={`layer ${depth ? 'child' : ''} ${active ? 'selected' : ''} ${draggingId === obj.id ? 'dragging' : ''} ${dragOverId === obj.id ? 'dragover' : ''}`}
              style={{ paddingLeft: 6 + depth * 13 }}
              draggable
              onDragStart={(e) => { dragRef.current = obj.id; setDraggingId(obj.id); e.dataTransfer.effectAllowed = 'move'; }}
              onDragEnd={() => { setDraggingId(null); setDragOverId(null); dragRef.current = null; }}
              onDragOver={(e) => { e.preventDefault(); setDragOverId(obj.id); }}
              onDrop={(e) => onDropRow(e, obj)}
              onClick={(e) => select(obj.id, e.shiftKey || e.ctrlKey || e.metaKey)}
              onDoubleClick={() => startRename(obj)}
              role="button"
              tabIndex={0}
              title={`${TYPE_LABELS[obj.type] || obj.type}${obj.parentId ? ' · child layer' : ''} — double-click to rename, drag to reorder, Shift-drag to parent`}
            >
              <span className="layer-grip"><GripVertical size={12} /></span>
              {isGroup ? (
                <button
                  type="button"
                  className="iconbtn sm"
                  style={{ width: 18, height: 18, flex: 'none' }}
                  title={groupOpen ? 'Collapse group' : 'Expand group'}
                  onClick={(e) => { e.stopPropagation(); toggleGroup(obj.id); }}
                >
                  {groupOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                </button>
              ) : <span style={{ width: 18, flex: 'none' }} />}
              {isGroup ? (
                (groupOpen ? <FolderOpen size={13} style={{ color: obj.visible === false ? 'var(--ink-4)' : 'var(--ink-2)' }} /> : <Folder size={13} style={{ color: obj.visible === false ? 'var(--ink-4)' : 'var(--ink-2)' }} />)
              ) : (
                <Icon size={13} style={{ color: obj.visible === false ? 'var(--ink-4)' : 'var(--ink-2)' }} />
              )}
              {renaming === obj.id ? (
                <input
                  autoFocus
                  value={renamingValue}
                  onChange={(e) => setRenamingValue(e.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(e) => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') setRenaming(null); }}
                  onClick={(e) => e.stopPropagation()}
                  style={{ flex: 1, minWidth: 0, height: 20 }}
                />
              ) : (
                <span className="layer-name" style={{ opacity: obj.visible === false ? 0.45 : 1 }}>{renderHighlighted(obj.name)}</span>
              )}
              {isGroup ? <span className="tiny dim" title={`${childCounts.get(obj.id) || 0} layers in group`}>{childCounts.get(obj.id) || 0}</span> : null}
              {tracks ? <span className="tiny dim" title={`${tracks} animated tracks`}>{tracks}<span style={{ opacity: 0.5 }}>k</span></span> : null}
              {maps ? <span className="tiny" style={{ color: 'var(--cyan)' }} title={`${maps} audio mappings`}>♪</span> : null}
              <button type="button" className="iconbtn sm" title={obj.visible === false ? 'Show layer' : 'Hide layer'} onClick={(e) => { e.stopPropagation(); toggleVisible(obj.id); }}>
                {obj.visible === false ? <EyeOff /> : <Eye />}
              </button>
              <button type="button" className={`iconbtn sm ${obj.locked ? 'on' : ''}`} title={obj.locked ? 'Unlock layer' : 'Lock layer'} onClick={(e) => { e.stopPropagation(); toggleLock(obj.id); }}>
                {obj.locked ? <Lock /> : <LockOpen />}
              </button>
              <button type="button" className="iconbtn sm" title="Duplicate" onClick={(e) => { e.stopPropagation(); select(obj.id); duplicateSelected(); }}><Copy /></button>
              <button type="button" className="iconbtn sm danger" title="Delete" onClick={(e) => { e.stopPropagation(); select(obj.id); deleteSelected(); }}><Trash2 /></button>
            </div>
          );
        })}
        {!project.objects.length ? <Empty title="Empty scene">Add a text, shape or particle layer from the left library.</Empty> : null}
        {q && !visibleOrdered.length && !cameraMatches ? (
          <div className="tl-hint">
            No layers match “{layerQuery.trim()}”.
            <button type="button" className="btn sm ghost" style={{ marginLeft: 6 }} onClick={() => setLayerQuery('')}>Clear search</button>
          </div>
        ) : null}
      </div>

      <div className="row" style={{ padding: '4px 8px', borderTop: '1px solid var(--line)', gap: 6 }}>
        <span className="tiny dim">{selectedIds.length || (selectedId ? 1 : 0)} selected{q ? ` · ${visibleOrdered.length} shown` : ''}</span>
        {selectedId && selectedId !== '__camera' && byId.get(selectedId)?.parentId ? (
          <button type="button" className="btn sm ghost" style={{ marginLeft: 'auto' }} onClick={() => setParent(selectedId, null)}><Unlink />Unparent</button>
        ) : null}
      </div>
    </div>
  );
}
