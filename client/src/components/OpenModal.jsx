import React, { useEffect, useMemo, useRef, useState } from 'react';
import JSZip from 'jszip';
import {
  Clock, Cloud, FileJson, FolderOpen, HardDrive, Search, Trash2, Upload, User, Package,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Empty, Modal, Spinner } from './ui.jsx';

const KIND_LABEL = { demo: 'Demo', sample: 'Sample', preset: 'Preset', community: 'Community' };

function Thumb({ src, kind, name }) {
  return (
    <div className="open-thumb" style={src ? { backgroundImage: `url(${src})` } : undefined}>
      {!src ? <span className="tiny dim">{name?.slice(0, 2).toUpperCase() || '—'}</span> : null}
      {kind ? <span className={`kind-badge ${kind}`}>{KIND_LABEL[kind] || kind}</span> : null}
    </div>
  );
}

async function readProjectFile(file) {
  if (/\.zip$/i.test(file.name)) {
    const zip = await JSZip.loadAsync(file);
    const entry = zip.file('project.json');
    if (!entry) throw new Error('This ZIP does not contain a project.json file.');
    const text = await entry.async('string');
    const project = JSON.parse(text);
    // Turn packaged media into local blob URLs so imported projects render offline.
    const mediaFiles = zip.file(/^media\//);
    const replacements = new Map();
    for (const media of mediaFiles) {
      const blob = await media.async('blob');
      const url = URL.createObjectURL(blob);
      const relative = media.name.replace(/^media\//, '');
      replacements.set(`/media/${relative}`, url);
      replacements.set(media.name, url);
    }
    if (replacements.size) {
      const walk = (value) => {
        if (typeof value === 'string') {
          let out = value;
          for (const [from, to] of replacements) if (out === from) out = to;
          return out;
        }
        if (Array.isArray(value)) return value.map(walk);
        if (value && typeof value === 'object') {
          const next = {};
          for (const [k, v] of Object.entries(value)) next[k] = walk(v);
          return next;
        }
        return value;
      };
      return walk(project);
    }
    return project;
  }
  const text = await file.text();
  return JSON.parse(text);
}

export default function OpenModal() {
  const setModal = useStore((s) => s.setModal);
  const localProjects = useStore((s) => s.localProjects);
  const recent = useStore((s) => s.recent);
  const user = useStore((s) => s.user);
  const openLocal = useStore((s) => s.openLocal);
  const deleteLocal = useStore((s) => s.deleteLocal);
  const openServerProject = useStore((s) => s.openServerProject);
  const openProjectData = useStore((s) => s.openProjectData);
  const refreshLibrary = useStore((s) => s.refreshLibrary);
  const toast = useStore((s) => s.toast);

  const [tab, setTab] = useState('local');
  const [query, setQuery] = useState('');
  const [cloud, setCloud] = useState(null);
  const [mine, setMine] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef(null);

  const close = () => setModal('open', false);

  useEffect(() => {
    refreshLibrary();
  }, [refreshLibrary]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setError(null);
      if (tab === 'cloud' && !cloud) {
        setLoading(true);
        try {
          const data = await api.get('/api/projects?limit=100&sort=newest');
          if (!cancelled) setCloud(data.projects || []);
        } catch (err) { if (!cancelled) setError(err.message); }
        finally { if (!cancelled) setLoading(false); }
      }
      if (tab === 'mine' && user && !mine) {
        setLoading(true);
        try {
          const data = await api.get('/api/my/projects');
          if (!cancelled) setMine(data.projects || []);
        } catch (err) { if (!cancelled) setError(err.message); }
        finally { if (!cancelled) setLoading(false); }
      }
    };
    load();
    return () => { cancelled = true; };
  }, [tab, cloud, mine, user]);

  const openCloud = async (project) => {
    try {
      setLoading(true);
      await openServerProject(project.id, { countView: true });
      window.location.hash = '#/studio';
      close();
      toast(`Opened ${project.title}.`);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const importFile = async (file) => {
    if (!file) return;
    setImporting(true);
    setError(null);
    try {
      const data = await readProjectFile(file);
      if (!data || !Array.isArray(data.objects)) throw new Error('That file is not a Vidnimator project.');
      openProjectData(data, { dirty: true });
      window.location.hash = '#/studio';
      close();
      toast(`Imported ${data.name || file.name}.`, 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setImporting(false);
    }
  };

  const filter = (items, key = 'name') => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter((item) => `${item[key] || ''} ${item.title || ''} ${item.category || ''} ${item.description || ''}`.toLowerCase().includes(q));
  };

  const local = filter(localProjects);
  const cloudList = filter(cloud || [], 'title');
  const mineList = filter(mine || [], 'title');
  const recentList = filter(recent);
  const activeList = tab === 'local' ? local : tab === 'cloud' ? cloudList : tab === 'mine' ? mineList : recentList;

  const rows = useMemo(() => activeList, [activeList]);

  return (
    <Modal
      title="Open project"
      subtitle="Local browser projects, cloud submissions, recent work or an imported project package."
      icon={FolderOpen}
      onClose={close}
      size="wide"
      footer={(
        <>
          <span className="tiny dim left">{localProjects.length} local · {recent.length} recent{user ? ` · ${user.displayName || user.username}` : ' · signed out'}</span>
          <input
            ref={fileRef}
            type="file"
            hidden
            accept=".json,.zip,application/json,application/zip"
            onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ''; }}
          />
          <button type="button" className="btn" disabled={importing} onClick={() => fileRef.current?.click()}>
            {importing ? <Spinner small /> : <Upload />}Import JSON / ZIP
          </button>
          <button type="button" className="btn" onClick={close}>Close</button>
        </>
      )}
    >
      <div className="col" style={{ gap: 10 }}>
        <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
          <div className="tabs" style={{ marginBottom: 0, flex: 1, minWidth: 300 }}>
            <button type="button" className={tab === 'local' ? 'active' : ''} onClick={() => setTab('local')}><HardDrive size={11} />Local</button>
            <button type="button" className={tab === 'recent' ? 'active' : ''} onClick={() => setTab('recent')}><Clock size={11} />Recent</button>
            <button type="button" className={tab === 'cloud' ? 'active' : ''} onClick={() => setTab('cloud')}><Cloud size={11} />Community</button>
            {user ? <button type="button" className={tab === 'mine' ? 'active' : ''} onClick={() => setTab('mine')}><User size={11} />My projects</button> : null}
          </div>
          <div className="home-search" style={{ width: 200 }}>
            <Search />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter projects…" />
          </div>
        </div>

        {error ? <Alert kind="error">{error}</Alert> : null}
        {tab === 'mine' && !user ? <Alert kind="info">Sign in to load drafts and submissions saved to your account.</Alert> : null}

        {loading ? (
          <div className="col" style={{ alignItems: 'center', padding: 30 }}><Spinner /><span className="tiny dim">Loading projects…</span></div>
        ) : rows.length ? (
          <div className="project-list">
            {rows.map((item) => {
              const isCloud = tab === 'cloud' || tab === 'mine' || (tab === 'recent' && item.serverId);
              return (
                <div key={`${tab}-${item.id}`} className="project-item">
                  <Thumb src={item.thumbnail} kind={item.kind} name={item.title || item.name} />
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="spread">
                      <b className="nowrap">{item.title || item.name}</b>
                      {item.status && item.status !== 'approved' ? <span className={`chip ${item.status === 'pending' ? 'amber' : 'danger'}`}>{item.status}</span> : null}
                    </div>
                    <div className="tiny dim nowrap">
                      {[item.category, item.width && `${item.width}×${item.height}`, item.fps && `${item.fps} fps`, item.duration && `${Number(item.duration).toFixed(1)}s`].filter(Boolean).join(' · ') || new Date(item.updatedAt || item.updated_at || item.created_at || Date.now()).toLocaleString()}
                    </div>
                    {item.rejectReason ? <div className="tiny" style={{ color: '#fca5a5' }}>Rejected: {item.rejectReason}</div> : null}
                  </div>
                  <div className="row" style={{ gap: 4 }}>
                    {isCloud ? (
                      <button type="button" className="btn sm primary" onClick={() => openCloud(item)}><FolderOpen />Open</button>
                    ) : (
                      <button type="button" className="btn sm primary" onClick={() => { openLocal(item.id); window.location.hash = '#/studio'; close(); }}><FolderOpen />Open</button>
                    )}
                    {tab === 'local' ? (
                      <button
                        type="button"
                        className="iconbtn sm danger"
                        title="Delete local project"
                        onClick={() => { if (window.confirm(`Delete “${item.name}” from this browser?`)) deleteLocal(item.id); }}
                      >
                        <Trash2 />
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <Empty title="No projects here yet">
            {tab === 'local'
              ? 'Save a project with Ctrl+S and it will appear here. You can also import a .json or project .zip package.'
              : tab === 'cloud'
                ? 'Approved community projects will appear here.'
                : tab === 'mine'
                  ? 'Publish or save a draft from the studio to see it here.'
                  : 'Projects you open from the homepage or disk will show up in Recent.'}
          </Empty>
        )}

        <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button type="button" className="btn sm" onClick={() => fileRef.current?.click()}><FileJson />Import project file</button>
          <button type="button" className="btn sm ghost" onClick={() => { window.location.hash = '#/'; close(); }}><Cloud />Browse homepage library</button>
          <span className="tiny dim" style={{ marginLeft: 'auto' }}><Package size={10} /> ZIP packages include media assets</span>
        </div>
      </div>
    </Modal>
  );
}
