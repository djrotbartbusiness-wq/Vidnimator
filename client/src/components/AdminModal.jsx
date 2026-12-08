import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity, ArrowDown, ArrowUp, ArrowUpRight, BarChart3, Check, CheckCircle2, Clock, Cpu, Database,
  Film, FolderKanban, Gauge, Globe, KeyRound, LayoutDashboard, ListChecks, Lock,
  Mail, MessageSquare, Pencil, RefreshCw, RotateCcw, Save, ShieldCheck, Star, Trash2,
  UserCog, Users, X, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Empty, Field, Modal, NumberInput, Select, Spinner, Toggle } from './ui.jsx';

const NAV = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'homepage', label: 'Homepage', icon: Globe },
  { id: 'posts', label: 'Posts', icon: MessageSquare },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'audit', label: 'Audit log', icon: ListChecks },
  { id: 'exports', label: 'Exports', icon: Film },
];

const STATUS_CHIP = {
  approved: 'success', pending: 'amber', rejected: 'danger', draft: '',
};
const KIND_OPTIONS = ['demo', 'sample', 'preset', 'community'];

function ago(iso) {
  if (!iso) return '—';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

function bytes(n) {
  if (!n) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  let value = n;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) { value /= 1024; i += 1; }
  return `${value.toFixed(value < 10 && i ? 1 : 0)} ${units[i]}`;
}

function AdminGate({ setModal }) {
  const login = useStore((s) => s.login);
  const logout = useStore((s) => s.logout);
  const user = useStore((s) => s.user);
  const [form, setForm] = useState({ username: '', password: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = await login(form.username.trim(), form.password);
      if (!result?.isAdmin) {
        await logout();
        setError('That account is not an administrator.');
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (user && !user.isAdmin) {
    return (
      <Modal title="Administrator access" subtitle="This area is limited to studio administrators." icon={Lock} onClose={() => setModal('admin', false)} size="narrow">
        <div className="admin-gate">
          <div className="shield"><Lock /></div>
          <h3>Access denied</h3>
          <p>Signed in as <b>{user.displayName || user.username}</b>, which does not have administrator rights.</p>
          <button type="button" className="btn block" onClick={() => logout()}>Sign out</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Administrator console" subtitle="Sign in to approve projects, publish posts and manage the homepage." icon={ShieldCheck} onClose={() => setModal('admin', false)} size="narrow">
      <div className="admin-gate">
        <div className="shield"><ShieldCheck /></div>
        <h3>Restricted area</h3>
        <p>Administrator credentials are required. Sessions are http-only and expire automatically.</p>
      </div>
      <form className="col login-card" style={{ gap: 10 }} onSubmit={submit}>
        {error ? <Alert kind="error">{error}</Alert> : null}
        <Field label="Administrator username">
          <input value={form.username} onChange={(e) => setForm({ ...form, username: e.target.value })} autoComplete="username" required autoFocus />
        </Field>
        <Field label="Password">
          <input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} autoComplete="current-password" required />
        </Field>
        <button type="submit" className="btn primary block" disabled={busy}>
          {busy ? <Spinner small /> : <Lock />}Enter console
        </button>
        <div className="tiny dim">First-time administrators are required to set a new password before the console unlocks.</div>
      </form>
    </Modal>
  );
}

function ForcedPassword({ setModal }) {
  const changePassword = useStore((s) => s.changePassword);
  const toast = useStore((s) => s.toast);
  const user = useStore((s) => s.user);
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const submit = async (event) => {
    event.preventDefault();
    if (form.next !== form.confirm) { setError('The new passwords do not match.'); return; }
    setBusy(true);
    setError(null);
    try {
      await changePassword(form.current, form.next);
      toast('Administrator password updated.', 'success');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal title="Secure the administrator account" subtitle="The default password must be replaced before the console opens." icon={KeyRound} onClose={() => setModal('admin', false)} size="narrow">
      <form className="col" style={{ gap: 10 }} onSubmit={submit}>
        {error ? <Alert kind="error">{error}</Alert> : null}
        <Alert kind="warn">Signed in as <b>{user?.username}</b>. Choose a strong password with at least 8 characters. This signs out every other session.</Alert>
        <Field label="Current password">
          <input type="password" value={form.current} onChange={(e) => setForm({ ...form, current: e.target.value })} autoComplete="current-password" required />
        </Field>
        <Field label="New password" hint="At least 8 characters.">
          <input type="password" value={form.next} onChange={(e) => setForm({ ...form, next: e.target.value })} autoComplete="new-password" minLength={8} required />
        </Field>
        <Field label="Confirm new password">
          <input type="password" value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} autoComplete="new-password" minLength={8} required />
        </Field>
        <button type="submit" className="btn primary block" disabled={busy}>{busy ? <Spinner small /> : <Save />}Update password</button>
      </form>
    </Modal>
  );
}

function Overview({ data, onRefresh, busy }) {
  if (!data) return <div className="col" style={{ alignItems: 'center', padding: 40 }}><Spinner /><span className="tiny dim">Loading dashboard…</span></div>;
  const stats = data.stats || {};
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="spread">
        <div>
          <span className="eyebrow">Studio administration</span>
          <h2 style={{ fontSize: 17, letterSpacing: '0.02em', marginTop: 3 }}>Control room</h2>
        </div>
        <button type="button" className="btn sm" onClick={onRefresh} disabled={busy}>{busy ? <Spinner small /> : <RefreshCw />}Refresh</button>
      </div>

      <div className="admin-stats">
        <div className="admin-stat"><b>{stats.projects ?? 0}</b><span>Projects</span></div>
        <div className="admin-stat amber"><b>{stats.pending ?? 0}</b><span>Pending review</span></div>
        <div className="admin-stat"><b>{stats.approved ?? 0}</b><span>Approved</span></div>
        <div className="admin-stat"><b>{stats.users ?? 0}</b><span>Users</span></div>
        <div className="admin-stat amber"><b>{(stats.siteVisits ?? 0).toLocaleString()}</b><span>Site visitors</span></div>
        <div className="admin-stat"><b>{stats.views ?? 0}</b><span>Total opens</span></div>
        <div className="admin-stat"><b>{stats.likes ?? 0}</b><span>Likes</span></div>
        <div className="admin-stat"><b>{stats.community ?? 0}</b><span>Community</span></div>
        <div className="admin-stat amber"><b>{stats.drafts ?? 0}</b><span>Drafts</span></div>
      </div>

      <div className="insp-grid2" style={{ alignItems: 'start' }}>
        <div className="col" style={{ gap: 6 }}>
          <div className="section-title-row" style={{ margin: 0 }}><h3>Pending approvals</h3><span className="chip amber">{data.pendingProjects?.length || 0}</span></div>
          {data.pendingProjects?.length ? data.pendingProjects.map((project) => (
            <div key={project.id} className="project-list-item" style={{ marginBottom: 0 }}>
              {project.thumbnail ? <img src={project.thumbnail} alt="" className="admin-thumb" style={{ width: 52, height: 32 }} /> : <div className="admin-thumb" />}
              <div className="info"><b>{project.title}</b><span>by {project.owner} · {project.kind}</span></div>
              <span className="chip amber">pending</span>
            </div>
          )) : <Empty title="Nothing waiting">New community submissions will land here.</Empty>}
        </div>
        <div className="col" style={{ gap: 6 }}>
          <div className="section-title-row" style={{ margin: 0 }}><h3>System</h3></div>
          <div className="settings-card" style={{ margin: 0 }}>
            <div className="spread"><span className="row" style={{ gap: 6 }}><Cpu size={12} />AI assistant</span><span className={`chip ${data.ai?.configured ? 'success' : ''}`}>{data.ai?.provider || 'local'}</span></div>
            <div className="tiny dim" style={{ marginTop: 5 }}>{data.ai?.configured ? `Connected to ${data.ai.model}` : 'Built-in offline planner active'}</div>
          </div>
          <div className="settings-card" style={{ margin: 0 }}>
            <div className="spread"><span className="row" style={{ gap: 6 }}><Film size={12} />FFmpeg</span><span className={`chip ${data.ffmpeg?.available ? 'success' : 'danger'}`}>{data.ffmpeg?.available ? 'ready' : 'missing'}</span></div>
            <div className="tiny dim" style={{ marginTop: 5 }}>{data.ffmpeg?.version || data.ffmpeg?.path || 'bundled binary'}</div>
          </div>
          <div className="settings-card" style={{ margin: 0 }}>
            <div className="spread"><span className="row" style={{ gap: 6 }}><Database size={12} />Storage</span><span className="chip">{bytes(data.stats?.media || 0)}</span></div>
            <div className="tiny dim" style={{ marginTop: 5 }}>{data.stats?.media || 0} media records · {data.stats?.exportsActive || 0} active exports</div>
          </div>
        </div>
      </div>

      <div className="section-title-row"><h3>Recent activity</h3></div>
      <div className="col" style={{ gap: 0 }}>
        {(data.recentAudit || []).slice(0, 10).map((row) => (
          <div key={row.id} className="audit-row">
            <span className="when">{ago(row.created_at || row.createdAt)}</span>
            <span className="who">{row.username || row.actor || 'system'}</span>
            <span className="what"><b>{row.action || row.event}</b></span>
          </div>
        ))}
        {!data.recentAudit?.length ? <Empty title="No activity yet">Approvals, logins and edits appear here.</Empty> : null}
      </div>
    </div>
  );
}

function ProjectsTab({ log }) {
  const toast = useStore((s) => s.toast);
  const [status, setStatus] = useState('all');
  const [kind, setKind] = useState('all');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const params = new URLSearchParams({ status, kind, q: query });
      const data = await api.get(`/api/admin/projects?${params}`);
      setRows(data.projects || []);
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  }, [status, kind, query, toast]);

  useEffect(() => { load(); }, [load]);

  const act = async (row, action, payload) => {
    try {
      if (action === 'approve') await api.post(`/api/admin/projects/${row.id}/approve`, {});
      if (action === 'reject') {
        const reason = window.prompt('Reason for rejection (visible to the author):', row.rejectReason || 'Does not meet publishing guidelines.');
        if (reason === null) return;
        await api.post(`/api/admin/projects/${row.id}/reject`, { reason });
      }
      if (action === 'delete') {
        if (!window.confirm(`Delete “${row.title}” permanently?`)) return;
        await api.del(`/api/admin/projects/${row.id}`);
      }
      if (action === 'patch') await api.patch(`/api/admin/projects/${row.id}`, payload);
      toast('Project updated.', 'success');
      log?.(`${action} ${row.title}`);
      load();
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="section-title-row" style={{ margin: 0 }}>
        <div><h3>Project library</h3><p className="tiny dim">Approve, reject, feature and reclassify every published project.</p></div>
        <button type="button" className="btn sm" onClick={load} disabled={busy}>{busy ? <Spinner small /> : <RefreshCw />}Refresh</button>
      </div>
      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
        <select value={status} onChange={(e) => setStatus(e.target.value)} style={{ width: 130 }}>
          <option value="all">All statuses</option>
          <option value="pending">Pending</option>
          <option value="approved">Approved</option>
          <option value="rejected">Rejected</option>
          <option value="draft">Drafts</option>
        </select>
        <select value={kind} onChange={(e) => setKind(e.target.value)} style={{ width: 130 }}>
          <option value="all">All kinds</option>
          {KIND_OPTIONS.map((k) => <option key={k} value={k}>{k}</option>)}
        </select>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title or description…" style={{ width: 240 }} />
        <span className="tiny dim" style={{ marginLeft: 'auto' }}>{rows?.length || 0} shown</span>
      </div>
      {busy && !rows ? <div className="col" style={{ alignItems: 'center', padding: 30 }}><Spinner /></div> : null}
      {rows?.length ? (
        <div style={{ overflow: 'auto' }}>
          <table className="admin-table">
            <thead>
              <tr><th>Preview</th><th>Project</th><th>Kind</th><th>Owner</th><th>Opens</th><th>Status</th><th>Last touched by</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.thumbnail ? <img className="admin-thumb" src={row.thumbnail} alt="" /> : <div className="admin-thumb" />}</td>
                  <td>
                    <b style={{ color: 'var(--ink)' }}>{row.title}</b>
                    <div className="tiny dim" style={{ maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.description || '—'}</div>
                    {row.rejectReason ? <div className="tiny" style={{ color: '#fca5a5' }}>{row.rejectReason}</div> : null}
                  </td>
                  <td>
                    <select value={row.kind} onChange={(e) => act(row, 'patch', { kind: e.target.value })} style={{ height: 22, fontSize: 9 }}>
                      {KIND_OPTIONS.map((k) => <option key={k} value={k}>{k}</option>)}
                    </select>
                  </td>
                  <td className="tiny">{row.owner || '—'}</td>
                  <td className="mono tiny">{row.views}</td>
                  <td><span className={`chip ${STATUS_CHIP[row.status] || ''}`}>{row.status}</span></td>
                  <td className="tiny dim">{(row.updatedBy || row.updated_by) ? <>{row.updatedBy || row.updated_by}<br />{ago(row.updatedAt || row.updated_at)}</> : <span>—</span>}</td>
                  <td>
                    <div className="admin-actions">
                      {row.status !== 'approved' ? <button type="button" className="btn sm primary" title="Approve" onClick={() => act(row, 'approve')}><Check /></button> : null}
                      {row.status === 'pending' ? <button type="button" className="btn sm danger" title="Reject" onClick={() => act(row, 'reject')}><X /></button> : null}
                      <button type="button" className={`btn sm ${row.featured ? 'amber' : ''}`} title="Toggle featured" onClick={() => act(row, 'patch', { featured: !row.featured })}><Star /></button>
                      <button type="button" className="btn sm danger" title="Delete" onClick={() => act(row, 'delete')}><Trash2 /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (!busy ? <Empty title="No projects match">Change the filters or approve a pending submission.</Empty> : null)}
    </div>
  );
}

function FeaturedOrderCard() {
  const toast = useStore((s) => s.toast);
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try { const data = await api.get('/api/admin/featured'); setRows(data.projects || []); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const move = (index, dir) => setRows((prev) => {
    const next = [...prev];
    const target = index + dir;
    if (target < 0 || target >= next.length) return prev;
    [next[index], next[target]] = [next[target], next[index]];
    return next;
  });

  const save = async () => {
    setBusy(true);
    try {
      await api.post('/api/admin/featured-order', { order: rows.map((r) => r.id) });
      toast('Featured order saved — the start page now leads with this order.', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  return (
    <div className="settings-card">
      <div className="spread">
        <span className="label">Featured projects — manual order</span>
        <span className="row" style={{ gap: 4 }}>
          <button type="button" className="btn sm" onClick={load} disabled={busy}><RefreshCw />Refresh</button>
          <button type="button" className="btn sm primary" onClick={save} disabled={busy || !rows?.length}>{busy ? <Spinner small /> : <Save />}Save order</button>
        </span>
      </div>
      <div className="tiny dim" style={{ margin: '4px 0 8px' }}>
        This is the exact order featured projects appear in on the start page and the PROJECTS featured rail.
        Star/unstar projects in the Projects tab to add or remove them here.
      </div>
      {rows === null ? (
        <div className="col" style={{ alignItems: 'center', padding: 18 }}><Spinner /></div>
      ) : rows.length ? (
        <div className="col" style={{ gap: 4 }}>
          {rows.map((project, i) => (
            <div key={project.id} className="project-list-item" style={{ marginBottom: 0 }}>
              <span className="mono tiny" style={{ color: 'var(--amber)', width: 26, flex: 'none' }}>{String(i + 1).padStart(2, '0')}</span>
              {project.thumbnail ? <img src={project.thumbnail} alt="" style={{ width: 52, height: 32 }} /> : <div className="admin-thumb" />}
              <div className="info"><b>{project.title}</b><span>by {project.owner} · {(project.views || 0).toLocaleString()} opens</span></div>
              <button type="button" className="iconbtn sm" title="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp /></button>
              <button type="button" className="iconbtn sm" title="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)}><ArrowDown /></button>
            </div>
          ))}
        </div>
      ) : (
        <Empty title="No featured projects yet">Open the Projects tab and star a project to feature it here.</Empty>
      )}
    </div>
  );
}

function HomepageTab() {
  const toast = useStore((s) => s.toast);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await api.get('/api/admin/homepage')); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  if (!data) return <div className="col" style={{ alignItems: 'center', padding: 40 }}><Spinner /><span className="tiny dim">Loading homepage…</span></div>;

  const homepage = data.homepage || {};
  const site = data.site || {};
  const setHero = (patch) => setData((d) => ({ ...d, homepage: { ...d.homepage, hero: { ...(d.homepage.hero || {}), ...patch } } }));
  const setSite = (patch) => setData((d) => ({ ...d, site: { ...d.site, ...patch } }));
  const setHome = (patch) => setData((d) => ({ ...d, homepage: { ...d.homepage, ...patch } }));
  const setSection = (id, patch) => setData((d) => ({
    ...d,
    homepage: {
      ...d.homepage,
      sections: (d.homepage.sections || []).map((s) => (s.id === id ? { ...s, ...patch } : s)),
    },
  }));
  const moveSection = (id, dir) => setData((d) => {
    const sections = [...(d.homepage.sections || [])];
    const idx = sections.findIndex((s) => s.id === id);
    const next = idx + dir;
    if (idx < 0 || next < 0 || next >= sections.length) return d;
    [sections[idx], sections[next]] = [sections[next], sections[idx]];
    return { ...d, homepage: { ...d.homepage, sections } };
  });

  const save = async () => {
    setSaving(true);
    try {
      await api.put('/api/admin/homepage', {
        homepage: {
          sections: homepage.sections || [],
          hero: homepage.hero || {},
          pinnedPosts: Boolean(homepage.pinnedPosts),
          showStats: Boolean(homepage.showStats),
          announcement: homepage.announcement || '',
        },
        site: {
          name: site.name,
          tagline: site.tagline,
          contact: site.contact,
          communityEnabled: site.communityEnabled !== false,
        },
      });
      toast('Homepage layout published.', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
    finally { setSaving(false); }
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="section-title-row" style={{ margin: 0 }}>
        <div><h3>Homepage layout</h3><p className="tiny dim">Control the hero, section order and featured projects shown on the start page.</p></div>
        <button type="button" className="btn sm primary" onClick={save} disabled={saving}>{saving ? <Spinner small /> : <Save />}Publish layout</button>
      </div>

      <div className="settings-card">
        <span className="label">Hero copy</span>
        <div className="insp-grid2" style={{ marginTop: 6 }}>
          <Field label="Eyebrow"><input value={homepage.hero?.eyebrow || ''} onChange={(e) => setHero({ eyebrow: e.target.value })} maxLength={80} /></Field>
          <Field label="Headline"><input value={homepage.hero?.title || ''} onChange={(e) => setHero({ title: e.target.value })} maxLength={80} /></Field>
        </div>
        <Field label="Subtitle"><textarea rows={2} value={homepage.hero?.subtitle || ''} onChange={(e) => setHero({ subtitle: e.target.value })} maxLength={260} /></Field>
        <div className="insp-grid2">
          <Field label="Primary button label"><input value={homepage.hero?.ctaPrimary || ''} onChange={(e) => setHero({ ctaPrimary: e.target.value })} maxLength={30} /></Field>
          <Field label="Featured project">
            <select value={homepage.hero?.heroProject || ''} onChange={(e) => setHero({ heroProject: e.target.value })}>
              <option value="">Newest / most popular</option>
              {(data.featured || []).map((p) => <option key={p.id} value={p.id}>{p.title}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Announcement bar" hint="Leave empty to hide. Shown on the start page."><input value={homepage.announcement || ''} onChange={(e) => setHome({ announcement: e.target.value })} maxLength={200} /></Field>
        <div className="insp-grid2">
          <Toggle label="Show pinned posts" checked={homepage.pinnedPosts !== false} onChange={(v) => setHome({ pinnedPosts: v })} />
          <Toggle label="Show stats row" checked={homepage.showStats !== false} onChange={(v) => setHome({ showStats: v })} />
        </div>
      </div>

      <div className="settings-card">
        <span className="label">Site identity</span>
        <div className="insp-grid2" style={{ marginTop: 6 }}>
          <Field label="Site name"><input value={site.name || ''} onChange={(e) => setSite({ name: e.target.value })} maxLength={40} /></Field>
          <Field label="Contact"><input value={site.contact || ''} onChange={(e) => setSite({ contact: e.target.value })} maxLength={200} /></Field>
        </div>
        <Field label="Tagline"><input value={site.tagline || ''} onChange={(e) => setSite({ tagline: e.target.value })} maxLength={200} /></Field>
        <Toggle label="Community section enabled" checked={site.communityEnabled !== false} onChange={(v) => setSite({ communityEnabled: v })} />
      </div>

      <div className="settings-card">
        <span className="label">Sections</span>
        <div className="col" style={{ gap: 6, marginTop: 6 }}>
          {(homepage.sections || []).map((section) => (
            <div key={section.id} className="row" style={{ gap: 6, flexWrap: 'wrap', padding: '6px 0', borderBottom: '1px solid var(--line-soft)' }}>
              <input value={section.title || ''} onChange={(e) => setSection(section.id, { title: e.target.value })} style={{ width: 150 }} />
              <input value={section.subtitle || ''} onChange={(e) => setSection(section.id, { subtitle: e.target.value })} style={{ flex: 1, minWidth: 160 }} />
              <select value={section.layout} onChange={(e) => setSection(section.id, { layout: e.target.value })} style={{ width: 74 }}>
                <option value="rail">rail</option><option value="grid">grid</option>
              </select>
              <NumberInput value={section.limit} min={1} max={24} onChange={(v) => setSection(section.id, { limit: v })} className="mono" />
              <button type="button" className="iconbtn sm" title="Move section up" onClick={() => moveSection(section.id, -1)}><ArrowUp /></button>
              <button type="button" className="iconbtn sm" title="Move section down" onClick={() => moveSection(section.id, 1)}><ArrowDown /></button>
              <button type="button" className={`switch ${section.enabled !== false ? 'on' : ''}`} onClick={() => setSection(section.id, { enabled: section.enabled === false })} aria-label="Toggle section" />
              <span className="tiny dim" style={{ width: 60, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{section.id}</span>
            </div>
          ))}
        </div>
      </div>

      <FeaturedOrderCard />
    </div>
  );
}

function PostsTab() {
  const toast = useStore((s) => s.toast);
  const [posts, setPosts] = useState(null);
  const [form, setForm] = useState({ id: null, title: '', body: '', pinned: false, published: true });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setBusy(true);
    try { const data = await api.get('/api/admin/posts'); setPosts(data.posts || []); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const edit = (post) => setForm({ id: post.id, title: post.title, body: post.body, pinned: Boolean(post.pinned), published: Boolean(post.published) });
  const reset = () => setForm({ id: null, title: '', body: '', pinned: false, published: true });

  const save = async (event) => {
    event.preventDefault();
    setBusy(true);
    try {
      if (form.id) await api.put(`/api/admin/posts/${form.id}`, form);
      else await api.post('/api/admin/posts', form);
      toast(form.id ? 'Post updated.' : 'Post published to PROJECTS.', 'success');
      reset();
      load();
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  const remove = async (post) => {
    if (!window.confirm(`Delete “${post.title}”?`)) return;
    try { await api.del(`/api/admin/posts/${post.id}`); toast('Post deleted.', 'success'); load(); }
    catch (err) { toast(err.message, 'error'); }
  };

  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="section-title-row" style={{ margin: 0 }}>
        <div><h3>Homepage posts</h3><p className="tiny dim">Announcements and breakdowns shown on the PROJECTS page.</p></div>
        <button type="button" className="btn sm" onClick={reset}><RotateCcw />New post</button>
      </div>

      <form className="settings-card col" style={{ gap: 8 }} onSubmit={save}>
        <div className="spread">
          <span className="label">{form.id ? 'Edit post' : 'Create post'}</span>
          {form.id ? <span className="chip amber">editing</span> : <span className="chip">new</span>}
        </div>
        <Field label="Title"><input value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} maxLength={120} required /></Field>
        <Field label="Body" hint="Line breaks are preserved."><textarea rows={4} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} maxLength={6000} required /></Field>
        <div className="insp-grid2">
          <Toggle label="Pin to top" checked={form.pinned} onChange={(v) => setForm({ ...form, pinned: v })} />
          <Toggle label="Published" checked={form.published} onChange={(v) => setForm({ ...form, published: v })} />
        </div>
        <div className="row">
          <button type="submit" className="btn primary" disabled={busy}>{busy ? <Spinner small /> : <Save />}{form.id ? 'Save changes' : 'Publish post'}</button>
          {form.id ? <button type="button" className="btn" onClick={reset}>Cancel</button> : null}
        </div>
      </form>

      {posts?.length ? (
        <div className="col" style={{ gap: 6 }}>
          {posts.map((post) => (
            <div key={post.id} className="project-list-item">
              <div className="grow">
                <div className="row" style={{ gap: 5 }}>
                  <b>{post.title}</b>
                  {post.pinned ? <span className="chip amber"><Star size={8} />pinned</span> : null}
                  {!post.published ? <span className="chip">draft</span> : null}
                </div>
                <div className="tiny dim" style={{ maxHeight: 28, overflow: 'hidden' }}>{post.body}</div>
                <div className="tiny dim">{post.author} · {ago(post.created_at)}</div>
              </div>
              <button type="button" className="btn sm" onClick={() => edit(post)}>Edit</button>
              <button type="button" className="iconbtn sm danger" onClick={() => remove(post)} title="Delete post"><Trash2 /></button>
            </div>
          ))}
        </div>
      ) : (!busy ? <Empty title="No posts yet">Create the first announcement for the PROJECTS page.</Empty> : null)}
    </div>
  );
}

function UsersTab() {
  const toast = useStore((s) => s.toast);
  const me = useStore((s) => s.user);
  const [users, setUsers] = useState(null);
  const [busy, setBusy] = useState(false);
  const [createForm, setCreateForm] = useState({ username: '', password: '', displayName: '', isAdmin: false });
  const [creating, setCreating] = useState(false);

  const createUser = async (event) => {
    event.preventDefault();
    setCreating(true);
    try {
      await api.post('/api/admin/users', createForm);
      toast(`Account ${createForm.username} created.`, 'success');
      setCreateForm({ username: '', password: '', displayName: '', isAdmin: false });
      load();
    } catch (err) { toast(err.message, 'error'); }
    finally { setCreating(false); }
  };

  const load = useCallback(async () => {
    setBusy(true);
    try { const data = await api.get('/api/admin/users'); setUsers(data.users || []); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const patch = async (user, body) => {
    try {
      const data = await api.patch(`/api/admin/users/${user.id}`, body);
      if (data.temporaryPassword) {
        window.prompt(`Temporary password for ${user.username} (copy it now):`, data.temporaryPassword);
      } else toast('User updated.', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  };

  const remove = async (user) => {
    if (!window.confirm(`Delete the account “${user.username}”? Their projects will remain but lose the owner link.`)) return;
    try { await api.del(`/api/admin/users/${user.id}`); toast('User deleted.', 'success'); load(); }
    catch (err) { toast(err.message, 'error'); }
  };

  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="section-title-row" style={{ margin: 0 }}>
        <div><h3>User accounts</h3><p className="tiny dim">Every registered account. Create, edit, promote, reset passwords and remove accounts.</p></div>
        <button type="button" className="btn sm" onClick={load} disabled={busy}>{busy ? <Spinner small /> : <RefreshCw />}Refresh</button>
      </div>
      <form className="settings-card col" style={{ gap: 8, margin: 0 }} onSubmit={createUser}>
        <span className="label">Create account</span>
        <div className="insp-grid2" style={{ gridTemplateColumns: '1fr 1fr 1fr auto' }}>
          <Field label="Username"><input value={createForm.username} onChange={(e) => setCreateForm({ ...createForm, username: e.target.value })} required minLength={3} maxLength={24} placeholder="username" /></Field>
          <Field label="Display name"><input value={createForm.displayName} onChange={(e) => setCreateForm({ ...createForm, displayName: e.target.value })} maxLength={48} placeholder="Display name" /></Field>
          <Field label="Password"><input type="password" value={createForm.password} onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })} required minLength={8} autoComplete="new-password" /></Field>
          <div className="field"><label>&nbsp;</label><button type="submit" className="btn primary sm" disabled={creating}>{creating ? <Spinner small /> : <Users />}Create user</button></div>
        </div>
        <Toggle label="Administrator (Admin · Developer)" checked={createForm.isAdmin} onChange={(v) => setCreateForm({ ...createForm, isAdmin: v })} />
      </form>
      {users?.length ? (
        <div style={{ overflow: 'auto' }}>
          <table className="admin-table">
            <thead><tr><th>User</th><th>Role</th><th>Projects</th><th>Joined</th><th>Actions</th></tr></thead>
            <tbody>
              {users.map((user) => (
                <tr key={user.id}>
                  <td><b style={{ color: 'var(--ink)' }}>{user.display_name || user.username}</b><div className="tiny dim">@{user.username}</div>{user.must_change_password ? <span className="chip amber">must change password</span> : null}</td>
                  <td>{user.is_admin ? <span className="chip amber">admin</span> : <span className="chip">member</span>}</td>
                  <td className="mono tiny">{user.project_count}</td>
                  <td className="tiny dim">{ago(user.created_at)}</td>
                  <td>
                    <div className="admin-actions">
                      <button type="button" className={`btn sm ${user.is_admin ? 'amber' : ''}`} title="Toggle admin" disabled={user.id === me?.id} onClick={() => patch(user, { isAdmin: !user.is_admin })}><UserCog /></button>
                      <button type="button" className="btn sm" title="Edit display name" onClick={() => { const name = window.prompt('Display name for ' + user.username + ':', user.display_name || user.username); if (name && name.trim()) patch(user, { displayName: name.trim() }); }}><Pencil /></button>
                      <button type="button" className="btn sm" title="Reset password" onClick={() => patch(user, { resetPassword: true })}><KeyRound /></button>
                      <button type="button" className="btn sm danger" title="Delete user" disabled={user.id === me?.id} onClick={() => remove(user)}><Trash2 /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (!busy ? <Empty title="No accounts">Register a user from the public sign-in dialog.</Empty> : null)}
    </div>
  );
}

function AuditTab() {
  const toast = useStore((s) => s.toast);
  const [rows, setRows] = useState(null);
  const load = useCallback(async () => {
    try { const data = await api.get('/api/admin/audit'); setRows(data.audit || []); }
    catch (err) { toast(err.message, 'error'); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  if (!rows) return <div className="col" style={{ alignItems: 'center', padding: 40 }}><Spinner /></div>;
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="section-title-row" style={{ margin: 0 }}>
        <h3>Audit log</h3>
        <button type="button" className="btn sm" onClick={load}><RefreshCw />Refresh</button>
      </div>
      {rows.map((row) => (
        <div key={row.id} className="audit-row">
          <span className="when">{new Date(row.created_at).toLocaleString()}</span>
          <span className="who">{row.username}</span>
          <span className="what"><b>{row.action}</b>{row.detail ? <span className="dim"> · {String(row.detail).slice(0, 120)}</span> : null}</span>
        </div>
      ))}
      {!rows.length ? <Empty title="No events">Authentication and editorial actions are recorded here.</Empty> : null}
    </div>
  );
}

function ExportsTab() {
  const toast = useStore((s) => s.toast);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await api.get('/api/admin/exports')); }
    catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);
  if (!data) return <div className="col" style={{ alignItems: 'center', padding: 40 }}><Spinner /></div>;
  return (
    <div className="col" style={{ gap: 10 }}>
      <div className="section-title-row" style={{ margin: 0 }}>
        <div><h3>Render jobs</h3><p className="tiny dim">Short-lived FFmpeg jobs created by the export pipeline.</p></div>
        <button type="button" className="btn sm" onClick={load} disabled={busy}>{busy ? <Spinner small /> : <RefreshCw />}Refresh</button>
      </div>
      <Alert kind={data.ffmpeg?.available ? 'success' : 'error'}>
        {data.ffmpeg?.available ? `FFmpeg ready · ${data.ffmpeg.version || data.ffmpeg.path}` : 'FFmpeg is not available. Video export will fail.'}
      </Alert>
      {data.jobs?.length ? (
        <table className="admin-table">
          <thead><tr><th>Job</th><th>Output</th><th>Frames</th><th>State</th><th>Created</th><th>Download</th></tr></thead>
          <tbody>
            {data.jobs.map((job) => (
              <tr key={job.id}>
                <td className="mono tiny">{job.id.slice(0, 10)}…</td>
                <td className="tiny">{job.format.toUpperCase()} · {job.width}×{job.height} · {job.fps}fps</td>
                <td className="mono tiny">{job.framesReceived}/{job.totalFrames}</td>
                <td><span className={`chip ${job.state === 'done' ? 'success' : job.state === 'error' ? 'danger' : 'amber'}`}>{job.state}</span></td>
                <td className="tiny dim">{ago(job.createdAt)}</td>
                <td>{job.downloadUrl ? <a className="btn sm" href={`${job.downloadUrl}?download=1`}><ArrowUpRight />Get</a> : <span className="tiny dim">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : <Empty title="No render jobs">Exports started from the studio appear here while they are alive.</Empty>}
    </div>
  );
}

export default function AdminModal() {
  const user = useStore((s) => s.user);
  const setModal = useStore((s) => s.setModal);
  const logout = useStore((s) => s.logout);
  const [tab, setTab] = useState('overview');
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const isAdmin = Boolean(user?.isAdmin) && !user?.mustChangePassword;

  const loadStats = useCallback(async () => {
    if (!isAdmin) return;
    setBusy(true);
    setError(null);
    try { setData(await api.get('/api/admin/stats')); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }, [isAdmin]);

  useEffect(() => { loadStats(); }, [loadStats]);

  if (!user) return <AdminGate setModal={setModal} />;
  if (!user.isAdmin) return <AdminGate setModal={setModal} />;
  if (user.mustChangePassword) return <ForcedPassword setModal={setModal} />;

  return (
    <Modal
      title="Administrator console"
      subtitle="Projects, homepage layout, publishing and platform health."
      icon={ShieldCheck}
      onClose={() => setModal('admin', false)}
      size="xwide"
      className="admin-modal"
      footer={(
        <>
          <span className="tiny dim left">Signed in as <b style={{ color: 'var(--ink-2)' }}>{user.username}</b> · administrator</span>
          <button type="button" className="btn sm danger" onClick={() => { logout(); setModal('admin', false); }}>Sign out</button>
          <button type="button" className="btn sm" onClick={() => setModal('admin', false)}>Close</button>
        </>
      )}
    >
      <div className="admin-side">
        {NAV.map((item) => (
          <button key={item.id} type="button" className={`admin-nav ${tab === item.id ? 'active' : ''}`} onClick={() => setTab(item.id)}>
            <item.icon />{item.label}
          </button>
        ))}
        <div className="admin-foot">
          VIDNIMATOR admin · secure session · all editorial actions audited. Developed by RTBRT.
        </div>
      </div>
      <div className="admin-main">
        {error ? <Alert kind="error">{error}</Alert> : null}
        {tab === 'overview' ? <Overview data={data} onRefresh={loadStats} busy={busy} /> : null}
        {tab === 'projects' ? <ProjectsTab /> : null}
        {tab === 'homepage' ? <HomepageTab /> : null}
        {tab === 'posts' ? <PostsTab /> : null}
        {tab === 'users' ? <UsersTab /> : null}
        {tab === 'audit' ? <AuditTab /> : null}
        {tab === 'exports' ? <ExportsTab /> : null}
      </div>
    </Modal>
  );
}
