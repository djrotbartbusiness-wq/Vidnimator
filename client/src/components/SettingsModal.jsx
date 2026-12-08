import React, { useEffect, useRef, useState } from 'react';
import {
  Bot, Camera, Database, Download, FileJson, FolderDown, Keyboard, KeyRound, LogOut, Package,
  RotateCcw, Shield, Trash2, Type, Upload, User,
} from 'lucide-react';
import { KEYBINDING_ACTIONS, DEFAULT_KEYBINDINGS, bindingFromEvent, formatBinding } from '../lib/keybindings.js';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { clearAllLocal } from '../lib/storage.js';
import { exportProjectJson, exportProjectPackage } from '../lib/exporter.js';
import { Alert, Empty, Field, Modal, NumberInput, Select, Spinner } from './ui.jsx';

export default function SettingsModal() {
  const project = useStore((s) => s.project);
  const user = useStore((s) => s.user);
  const ai = useStore((s) => s.ai);
  const autosave = useStore((s) => s.autosave);
  const assets = useStore((s) => s.assets);
  const setModal = useStore((s) => s.setModal);
  const setUser = useStore((s) => s.setUser);
  const logout = useStore((s) => s.logout);
  const changePassword = useStore((s) => s.changePassword);
  const updateProject = useStore((s) => s.updateProject);
  const setDuration = useStore((s) => s.setDuration);
  const recoverAutosave = useStore((s) => s.recoverAutosave);
  const discardAutosave = useStore((s) => s.discardAutosave);
  const refreshLibrary = useStore((s) => s.refreshLibrary);
  const importFont = useStore((s) => s.importFont);
  const removeFont = useStore((s) => s.removeFont);
  const removeUploadedAsset = useStore((s) => s.removeUploadedAsset);
  const saveAsTemplate = useStore((s) => s.saveAsTemplate);
  const toast = useStore((s) => s.toast);
  const keybindings = useStore((s) => s.keybindings);
  const setKeybinding = useStore((s) => s.setKeybinding);
  const resetKeybinding = useStore((s) => s.resetKeybinding);
  const resetAllKeybindings = useStore((s) => s.resetAllKeybindings);
  const [listening, setListening] = useState(null);

  const [tab, setTab] = useState('account');
  const [profile, setProfile] = useState(user?.displayName || '');
  const [pass, setPass] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [packaging, setPackaging] = useState(null);
  const [template, setTemplate] = useState({ name: project.name, category: project.meta?.category || 'General' });
  const fontRef = useRef(null);

  const close = () => setModal('settings', false);
  const fonts = project.fonts || [];

  useEffect(() => {
    if (!listening) return undefined;
    const onKey = (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') { setListening(null); return; }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;
      setKeybinding(listening, bindingFromEvent(event));
      setListening(null);
      toast('Shortcut updated.', 'success');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [listening, setKeybinding, toast]);

  const saveProfile = async () => {
    if (!user) return;
    setBusy(true);
    setError(null);
    try {
      const data = await api.patch('/api/auth/profile', { displayName: profile });
      setUser(data.user || { ...user, displayName: profile });
      toast('Profile updated.', 'success');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const savePassword = async () => {
    setError(null);
    if (pass.next !== pass.confirm) { setError('The new passwords do not match.'); return; }
    setBusy(true);
    try {
      await changePassword(pass.current, pass.next);
      setPass({ current: '', next: '', confirm: '' });
      toast('Password changed. Other sessions were signed out.', 'success');
    } catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  const packageProject = async () => {
    setPackaging('Collecting assets…');
    try {
      await exportProjectPackage(project, { onProgress: (p) => setPackaging(p.message) });
      toast('Project package downloaded.', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setPackaging(null); }
  };

  const clearLocal = () => {
    if (!window.confirm('Delete every local project, upload, custom template and autosave stored in this browser? This cannot be undone.')) return;
    clearAllLocal();
    refreshLibrary();
    toast('Local browser data cleared.', 'success');
  };

  return (
    <Modal
      title="Settings"
      subtitle="Account, project packaging, fonts, storage, assistant and keyboard shortcuts."
      icon={Shield}
      onClose={close}
      size="wide"
      footer={<><button type="button" className="btn left" onClick={() => setModal('shortcuts', true)}>Keyboard shortcuts</button><button type="button" className="btn" onClick={close}>Done</button></>}
    >
      <div className="tabs">
        <button type="button" className={tab === 'account' ? 'active' : ''} onClick={() => setTab('account')}>Account</button>
        <button type="button" className={tab === 'project' ? 'active' : ''} onClick={() => setTab('project')}>Project & files</button>
        <button type="button" className={tab === 'fonts' ? 'active' : ''} onClick={() => setTab('fonts')}>Fonts & media</button>
        <button type="button" className={tab === 'system' ? 'active' : ''} onClick={() => setTab('system')}>Assistant & storage</button>
        <button type="button" className={tab === 'keyboard' ? 'active' : ''} onClick={() => setTab('keyboard')}><Keyboard size={11} /> Keyboard</button>
      </div>

      {error ? <Alert kind="error">{error}</Alert> : null}

      {tab === 'account' ? (
        <div className="col" style={{ gap: 12 }}>
          {user ? (
            <>
              <div className="settings-user">
                <div className="avatar">{(user.displayName || user.username || '?').slice(0, 1).toUpperCase()}</div>
                <div className="grow">
                  <b>{user.displayName || user.username}</b>
                  <div className="tiny dim">@{user.username} {user.isAdmin ? <span className="chip amber" style={{ marginLeft: 4 }}>administrator</span> : null}</div>
                </div>
                <button type="button" className="btn sm danger" onClick={async () => { await logout(); close(); }}><LogOut />Sign out</button>
              </div>

              <div className="insp-grid2">
                <Field label="Display name"><input value={profile} onChange={(e) => setProfile(e.target.value)} maxLength={60} /></Field>
                <div className="field">
                  <label>&nbsp;</label>
                  <button type="button" className="btn" disabled={busy || !profile.trim()} onClick={saveProfile}><User />Save profile</button>
                </div>
              </div>

              <div className="divider-line" />
              <span className="label">Change password</span>
              <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                <Field label="Current"><input type="password" value={pass.current} onChange={(e) => setPass({ ...pass, current: e.target.value })} autoComplete="current-password" /></Field>
                <Field label="New password"><input type="password" value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} autoComplete="new-password" minLength={8} /></Field>
                <Field label="Confirm"><input type="password" value={pass.confirm} onChange={(e) => setPass({ ...pass, confirm: e.target.value })} autoComplete="new-password" minLength={8} /></Field>
              </div>
              <div className="row">
                <button type="button" className="btn" disabled={busy || !pass.current || pass.next.length < 8} onClick={savePassword}><KeyRound />Update password</button>
                {user.isAdmin ? <button type="button" className="btn amber" onClick={() => { close(); setModal('admin', true); }}><Shield />Open admin console</button> : null}
                <span className="tiny dim">Changing your password signs out every other session.</span>
              </div>
            </>
          ) : (
            <div className="col" style={{ gap: 10 }}>
              <Alert kind="info">
                You are working offline. Accounts enable publishing, likes and cloud drafts. Everything in the studio works without an account using local browser storage.
              </Alert>
              <button type="button" className="btn primary" onClick={() => setModal('auth', true)}>Sign in or register</button>
            </div>
          )}
        </div>
      ) : null}

      {tab === 'project' ? (
        <div className="col" style={{ gap: 12 }}>
          <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
            <Field label="Project name"><input value={project.name} onChange={(e) => updateProject((p) => { p.name = e.target.value.slice(0, 80); })} /></Field>
            <Field label="Frame rate">
              <Select value={String(project.fps)} onChange={(v) => updateProject((p) => { p.fps = Number(v); }, { history: true, label: 'Frame rate' })} options={[24, 25, 30, 50, 60].map((f) => ({ value: String(f), label: `${f} fps` }))} />
            </Field>
            <Field label="Duration (s)"><NumberInput value={project.duration} min={0.5} max={3600} step={0.5} onChange={setDuration} /></Field>
          </div>
          <div className="insp-grid2">
            <Field label="Width"><NumberInput value={project.width} min={16} max={7680} step={2} onChange={(v) => updateProject((p) => { p.width = Math.round(v); }, { history: true, label: 'Resolution' })} /></Field>
            <Field label="Height"><NumberInput value={project.height} min={16} max={4320} step={2} onChange={(v) => updateProject((p) => { p.height = Math.round(v); }, { history: true, label: 'Resolution' })} /></Field>
          </div>
          <div className="divider-line" />
          <span className="label">Export project files</span>
          <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
            <button type="button" className="btn" onClick={() => exportProjectJson(project)}><FileJson />Download project JSON</button>
            <button type="button" className="btn" disabled={Boolean(packaging)} onClick={packageProject}>
              {packaging ? <Spinner small /> : <Package />}{packaging || 'Download package (JSON + media)'}
            </button>
            <button type="button" className="btn ghost" onClick={() => setModal('open', true)}><FolderDown />Open another project</button>
          </div>
          <div className="tiny dim">The JSON contains the full scene, keyframes, audio mappings, materials, effects and camera moves. ZIP packages also collect every referenced media file and font into a <span className="mono">media/</span> folder.</div>

          <div className="divider-line" />
          <span className="label">Save as user template</span>
          <div className="insp-grid2">
            <Field label="Template name"><input value={template.name} onChange={(e) => setTemplate({ ...template, name: e.target.value })} maxLength={80} /></Field>
            <Field label="Category">
              <Select value={template.category} onChange={(v) => setTemplate({ ...template, category: v })} options={['Custom', 'DJ Intros', 'Music Visualizers', 'Wedding Titles', 'Corporate Intros', 'Logo Reveals', 'Presets', '3D Typography', 'Lower Thirds'].map((c) => ({ value: c, label: c }))} />
            </Field>
          </div>
          <div className="row">
            <button type="button" className="btn" onClick={() => { saveAsTemplate(template.name || project.name, template.category); }}><Camera />Save current scene to Templates</button>
            <span className="tiny dim">Saved templates are listed on the PROJECTS page (Templates button in the top bar).</span>
          </div>
        </div>
      ) : null}

      {tab === 'fonts' ? (
        <div className="col" style={{ gap: 12 }}>
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div>
              <span className="label">Custom fonts</span>
              <div className="tiny dim">TTF / OTF / WOFF / WOFF2 load in 2D text; typeface JSON (three.js) loads in 3D text.</div>
            </div>
            <div className="row" style={{ gap: 6 }}>
              <input ref={fontRef} type="file" hidden accept=".ttf,.otf,.woff,.woff2,.json" onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try { await importFont(file); } catch (err) { toast(err.message, 'error'); }
              }} />
              <button type="button" className="btn" onClick={() => fontRef.current?.click()}><Type />Import font</button>
            </div>
          </div>
          {fonts.length ? (
            <div className="project-list">
              {fonts.map((font) => (
                <div key={font.family} className="project-item">
                  <div className="texture-thumb" style={{ display: 'grid', placeItems: 'center' }}><Type size={14} /></div>
                  <div className="grow"><b>{font.family}</b><div className="tiny dim">{font.type === 'typeface' ? '3D typeface JSON' : 'Web font'} · {font.url?.split('/').pop()}</div></div>
                  <button type="button" className="iconbtn sm danger" onClick={() => removeFont(font.family)} title="Remove font"><Trash2 /></button>
                </div>
              ))}
            </div>
          ) : <Empty title="No custom fonts yet">Import a font to use it in text layers. Project fonts are packaged with project ZIP exports.</Empty>}

          <div className="divider-line" />
          <div className="row" style={{ justifyContent: 'space-between' }}>
            <div><span className="label">Uploaded media</span><div className="tiny dim">Files uploaded through the asset library on this browser.</div></div>
            <span className="chip">{assets.length}</span>
          </div>
          {assets.length ? (
            <div className="media-grid">
              {assets.map((asset) => (
                <div key={asset.id} className="media-cell">
                  <div className="media-cell-thumb" style={asset.type === 'image' ? { backgroundImage: `url(${asset.url})` } : undefined}>
                    {asset.type !== 'image' ? <span className="tiny dim">{String(asset.type || 'file').toUpperCase()}</span> : null}
                  </div>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <b className="nowrap">{asset.name}</b>
                    <div className="tiny dim nowrap">{asset.type}</div>
                  </div>
                  <button type="button" className="iconbtn sm danger" title="Remove from library" onClick={() => removeUploadedAsset(asset.id)}><Trash2 /></button>
                </div>
              ))}
            </div>
          ) : <Empty title="No uploads">Drag files onto the left asset library to upload images, video, audio, models or textures.</Empty>}
        </div>
      ) : null}

      {tab === 'system' ? (
        <div className="col" style={{ gap: 12 }}>
          <div className="settings-card">
            <div className="spread">
              <div className="row" style={{ gap: 6 }}><Bot size={13} /><b>AI assistant</b></div>
              <span className={`chip ${ai.configured ? 'success' : ''}`}>{ai.configured ? 'configured' : 'built-in local planner'}</span>
            </div>
            <div className="tiny dim">
              Provider: <b style={{ color: 'var(--ink-2)' }}>{ai.provider}</b> · Model: <b style={{ color: 'var(--ink-2)' }}>{ai.model}</b>
            </div>
            <div className="tiny dim">
              Credentials live only on the server. Set <span className="mono">AI_PROVIDER</span>, <span className="mono">AI_BASE_URL</span>, <span className="mono">AI_API_KEY</span> and <span className="mono">AI_MODEL</span> in the server environment. With no keys the built-in deterministic planner and command parser keep every AI feature usable offline.
            </div>
          </div>

          <div className="settings-card">
            <div className="spread">
              <div className="row" style={{ gap: 6 }}><Database size={13} /><b>Storage & recovery</b></div>
              <span className="chip">{autosave ? 'autosave available' : 'no autosave'}</span>
            </div>
            <div className="tiny dim">
              Autosave runs every 15 seconds while a project has unsaved changes. If the tab closes unexpectedly, the next session can restore it here.
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn" disabled={!autosave} onClick={() => { recoverAutosave(); close(); }}><RotateCcw />Recover autosave</button>
              <button type="button" className="btn ghost" disabled={!autosave} onClick={discardAutosave}>Discard autosave</button>
              {autosave?.savedAt ? <span className="tiny dim">Saved {new Date(autosave.savedAt).toLocaleString()}</span> : null}
            </div>
            <div className="divider-line" />
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn danger" onClick={clearLocal}><Trash2 />Clear all local data</button>
              <span className="tiny dim">Deletes local projects, uploads, templates and autosave in this browser only.</span>
            </div>
          </div>

          <div className="settings-card">
            <div className="row" style={{ gap: 6 }}><Download size={13} /><b>Export pipeline</b></div>
            <div className="tiny dim">
              Video export captures each frame from the live Three.js scene at the selected resolution, uploads frames to a short-lived server job and encodes MP4 (H.264/AAC) or WebM (VP9/Opus) with the bundled FFmpeg binary. PNG/JPEG sequences are zipped with the mixed WAV. No placeholder renders are used.
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn primary" onClick={() => { close(); setModal('export', true); }}><Upload />Open export</button>
              <span className="tiny dim">Ctrl+E · configurable resolution, fps, quality and audio.</span>
            </div>
          </div>
        </div>
      ) : null}

      {tab === 'keyboard' ? (
        <div className="col" style={{ gap: 12 }}>
          <Alert kind="info">
            <Keyboard />
            <div>Click <b>Assign</b>, then press any key combination (for example <span className="mono">Ctrl + Shift + S</span>). Press <span className="mono">Esc</span> to cancel. Bindings are saved in this browser and apply immediately in the studio. Conflicts are allowed — the first matching action wins.</div>
          </Alert>
          <div className="spread">
            <span className="tiny dim">{listening ? <>Listening for <b style={{ color: 'var(--cyan)' }}>{KEYBINDING_ACTIONS.find(([id]) => id === listening)?.[1]}</b>… press a key, Esc cancels.</> : 'Middle-mouse orbit, right-drag pan and wheel zoom stay fixed in the 3D viewport.'}</span>
            <button type="button" className="btn sm amber" onClick={() => { resetAllKeybindings(); toast('All shortcuts reset to defaults.', 'success'); }}><RotateCcw />Reset all to default</button>
          </div>
          {['Playback', 'Editing', 'Viewport', 'Project'].map((category) => (
            <div key={category} className="settings-card">
              <span className="label">{category}</span>
              <div className="col" style={{ gap: 0, marginTop: 4 }}>
                {KEYBINDING_ACTIONS.filter(([, , cat]) => cat === category).map(([id, label]) => {
                  const current = keybindings?.[id] || '';
                  const isDefault = current === DEFAULT_KEYBINDINGS[id];
                  const isListening = listening === id;
                  return (
                    <div key={id} className="keybind-row">
                      <span className="keybind-label">{label}</span>
                      <span className="tiny dim">{isDefault ? 'default' : 'custom'}</span>
                      <kbd className={`keybind-key ${isListening ? 'listening' : ''}`}>{isListening ? 'Press a key…' : formatBinding(current)}</kbd>
                      <button type="button" className={`btn sm ${isListening ? 'primary' : ''}`} onClick={() => setListening(isListening ? null : id)}>{isListening ? 'Cancel' : 'Assign'}</button>
                      <button type="button" className="iconbtn sm" title="Reset this shortcut" disabled={isDefault} onClick={() => { resetKeybinding(id); toast('Shortcut reset.', 'success'); }}><RotateCcw /></button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      ) : null}
    </Modal>
  );
}
