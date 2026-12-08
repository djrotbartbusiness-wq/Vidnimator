import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, Camera, Heart, LogIn, MessageSquare, Save, ShieldCheck, Sparkles, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Empty, Field, Spinner } from './ui.jsx';
import { Avatar, RankBadge } from './RankBadge.jsx';
import { ProjectCard } from './Home.jsx';

function timeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 31) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export default function ProfilePage({ username }) {
  const me = useStore((s) => s.user);
  const setUser = useStore((s) => s.setUser);
  const setModal = useStore((s) => s.setModal);
  const setUI = useStore((s) => s.setUI);
  const toast = useStore((s) => s.toast);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [projects, setProjects] = useState([]);
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    api.get(`/api/users/${encodeURIComponent(username)}`)
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setProjects(payload.projects || []);
        setDisplayName(payload.user?.displayName || '');
        setBio(payload.user?.bio || '');
      })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [username]);

  const mine = Boolean(data && me && me.username === data.user.username);
  const profileUser = data?.user;
  const stats = profileUser?.rank?.stats || {};
  const score = profileUser?.rank?.score || 0;

  const saveProfile = async () => {
    setBusy(true);
    try {
      const result = await api.patch('/api/auth/profile', { displayName: displayName.trim(), bio: bio.slice(0, 240) });
      setUser(result.user);
      setData((d) => ({ ...d, user: { ...d.user, ...result.user, rank: d.user.rank } }));
      toast('Profile updated.', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  const uploadAvatar = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const saved = await api.upload(file);
      const result = await api.patch('/api/auth/profile', { displayName: profileUser.displayName, avatarUrl: saved.url });
      setUser(result.user);
      setData((d) => ({ ...d, user: { ...d.user, avatarUrl: result.user.avatarUrl } }));
      toast('Profile photo updated.', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  const likeProject = async (project) => {
    if (!me) { setModal('auth', true); return; }
    try {
      const result = await api.post(`/api/projects/${project.id}/like`, {});
      setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, likes: result.likes, liked: result.liked } : p)));
    } catch (err) { toast(err.message, 'error'); }
  };

  const messageUser = () => {
    setUI({ messageTarget: { id: profileUser.id, username: profileUser.username } });
    setModal('messages', true);
  };

  return (
    <div className="projects page-enter">
      <div className="start-bg" aria-hidden="true">
        <span className="orb orb-a" /><span className="orb orb-b" /><span className="start-grid" />
      </div>
      <div className="start-inner">
        <nav className="start-nav">
          <a className="start-brand" href="#/">
            <span className="start-mark"><Zap size={13} /></span>
            <span className="start-wordmark">VID<b>NIMATOR</b></span>
            <span className="start-tag">MOTION STUDIO</span>
          </a>
          <div className="start-links">
            <a href="#/">Start</a>
            <a href="#/projects">Projects</a>
            <a href="#/studio">Studio</a>
          </div>
          <div className="start-nav-right">
            <a className="btn sm" href="#/projects"><ArrowLeft />Back to PROJECTS</a>
          </div>
        </nav>

        {error ? <div style={{ marginTop: 22 }}><Alert kind="error">{error}</Alert></div> : null}
        {!data && !error ? (
          <div className="projects-loading"><Spinner /><span className="tiny dim">Loading profile…</span></div>
        ) : null}

        {data ? (
          <>
            <header className="profile-head">
              <div className="profile-avatar-wrap">
                <Avatar author={profileUser} size={92} />
                {mine ? (
                  <>
                    <input ref={fileRef} type="file" hidden accept="image/*" onChange={(e) => { uploadAvatar(e.target.files?.[0]); e.target.value = ''; }} />
                    <button type="button" className="iconbtn profile-avatar-btn" title="Change profile photo" onClick={() => fileRef.current?.click()} disabled={busy}><Camera /></button>
                  </>
                ) : null}
              </div>
              <div className="grow" style={{ minWidth: 0 }}>
                <div className="row" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <h1 className="profile-name">{profileUser.displayName}</h1>
                  <RankBadge rank={profileUser.rank} isAdmin={profileUser.isAdmin} />
                  {profileUser.isAdmin ? <span className="chip amber"><ShieldCheck size={9} />Admin · Developer</span> : null}
                </div>
                <div className="tiny dim" style={{ marginTop: 3 }}>@{profileUser.username} · joined {timeAgo(profileUser.createdAt)} · creator score {score.toLocaleString()}</div>
                {mine ? (
                  <div className="col" style={{ gap: 8, marginTop: 12, maxWidth: 520 }}>
                    <div className="insp-grid2" style={{ gridTemplateColumns: '1fr auto', alignItems: 'end' }}>
                      <Field label="Display name"><input value={displayName} onChange={(e) => setDisplayName(e.target.value.slice(0, 48))} maxLength={48} /></Field>
                      <button type="button" className="btn sm primary" onClick={saveProfile} disabled={busy || !displayName.trim()}>{busy ? <Spinner small /> : <Save />}Save</button>
                    </div>
                    <Field label="Bio" hint="240 characters"><input value={bio} onChange={(e) => setBio(e.target.value.slice(0, 240))} maxLength={240} placeholder="Motion designer, template tinkerer…" /></Field>
                  </div>
                ) : (
                  <>
                    {profileUser.bio ? <p className="profile-bio">{profileUser.bio}</p> : null}
                    <div className="row" style={{ marginTop: 10 }}>
                      {me ? (
                        <button type="button" className="btn sm primary" onClick={messageUser}><MessageSquare />Message {profileUser.displayName}</button>
                      ) : (
                        <button type="button" className="btn sm primary" onClick={() => setModal('auth', true)}><LogIn />Sign in to message</button>
                      )}
                    </div>
                  </>
                )}
                {mine && profileUser.bio && !bio ? null : null}
              </div>
            </header>

            <div className="profile-stats">
              <div><b>{stats.published ?? 0}</b><span>Published</span></div>
              <div><b>{stats.created ?? 0}</b><span>Projects made</span></div>
              <div><b>{stats.templatesEdited ?? 0}</b><span>Templates edited</span></div>
              <div><b>{stats.commentsMade ?? 0}</b><span>Comments</span></div>
              <div><b>{stats.postsMade ?? 0}</b><span>Posts</span></div>
              <div><b>{(stats.likesReceived ?? 0).toLocaleString()}</b><span>Likes received</span></div>
            </div>

            <section className="projects-grid-section">
              <div className="projects-grid-head">
                <div><h2>{mine ? 'My' : 'Published'} <span>projects</span></h2><p>Approved work by {profileUser.displayName}.</p></div>
                <span className="count">{projects.length}</span>
              </div>
              {projects.length ? (
                <div className="card-grid">
                  {projects.map((project, i) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      index={i}
                      onOpen={(p) => { window.location.hash = `#/project/${encodeURIComponent(p.id)}`; }}
                      onLike={likeProject}
                    />
                  ))}
                </div>
              ) : (
                <Empty title="No published projects yet" icon={Sparkles}>
                  {mine ? 'Publish your first project from the studio and it will show up here after admin approval.' : 'This creator has not published anything yet.'}
                </Empty>
              )}
            </section>

            <section className="projects-posts">
              <div className="projects-grid-head">
                <div><h2>Recent <span>posts</span></h2><p>Latest community posts by {profileUser.displayName}.</p></div>
                <span className="count">{data.posts?.length || 0}</span>
              </div>
              {data.posts?.length ? (
                <div className="posts-grid">
                  {data.posts.map((post) => (
                    <article key={post.id} className="post-card community-post">
                      <div className="post-meta"><span>Community post</span><span>·</span><span>{timeAgo(post.createdAt)}</span></div>
                      <p>{post.body}</p>
                      <div className="post-actions">
                        <span className="metric like" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}><Heart size={11} fill={post.liked ? 'currentColor' : 'none'} />{post.likes}</span>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <Empty title="No posts yet">Nothing shared here yet.</Empty>
              )}
            </section>
          </>
        ) : null}
      </div>
    </div>
  );
}
