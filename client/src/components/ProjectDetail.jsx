import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Clapperboard, Eye, Flame, Heart, LogIn, MessageSquare,
  Play, Send, Sparkles, Trash2, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Empty, Modal, Spinner } from './ui.jsx';
import { Avatar, RankBadge } from './RankBadge.jsx';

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

function badgesFor(project) {
  const out = [];
  if (project.kind === 'demo') out.push({ key: 'demo', label: 'Demo', icon: Clapperboard });
  if (project.views >= 15000) out.push({ key: 'popular', label: 'Popular', icon: Flame });
  const created = new Date(project.publishedAt || project.createdAt || 0).getTime();
  if (project.kind === 'community' && Date.now() - created < 1000 * 60 * 60 * 24 * 21) out.push({ key: 'new', label: 'New', icon: Sparkles });
  return out;
}

export function ProjectDetailContent({ id, onOpenStudio }) {
  const user = useStore((s) => s.user);
  const setModal = useStore((s) => s.setModal);
  const openServerProject = useStore((s) => s.openServerProject);
  const toast = useStore((s) => s.toast);
  const [project, setProject] = useState(null);
  const [comments, setComments] = useState(null);
  const [error, setError] = useState(null);
  const [liked, setLiked] = useState(false);
  const [likes, setLikes] = useState(0);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setError(null);
    setProject(null);
    api.get(`/api/projects/${encodeURIComponent(id)}`)
      .then((data) => {
        if (cancelled) return;
        const p = data.project || data;
        setProject(p);
        setLiked(Boolean(p.liked));
        setLikes(p.likes || 0);
      })
      .catch((err) => { if (!cancelled) setError(err.message); });
    api.get(`/api/projects/${encodeURIComponent(id)}/comments`)
      .then((data) => { if (!cancelled) setComments(data.comments || []); })
      .catch(() => { if (!cancelled) setComments([]); });
    return () => { cancelled = true; };
  }, [id]);

  const openInStudio = async () => {
    if (!project) return;
    if (onOpenStudio) { onOpenStudio(project); return; }
    setBusy(true);
    try {
      await openServerProject(project.id, { countView: true });
      window.location.hash = '#/studio';
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggleLike = async () => {
    if (!user) { setModal('auth', true); return; }
    try {
      const result = await api.post(`/api/projects/${project.id}/like`, {});
      setLikes(result.likes);
      setLiked(result.liked);
    } catch (err) { toast(err.message, 'error'); }
  };

  const submitComment = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    try {
      const result = await api.post(`/api/projects/${project.id}/comments`, { body });
      setComments((prev) => [...(prev || []), result.comment]);
      setDraft('');
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  const deleteComment = async (comment) => {
    try {
      await api.del(`/api/projects/${project.id}/comments/${comment.id}`);
      setComments((prev) => (prev || []).filter((c) => c.id !== comment.id));
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <>
      {error ? <Alert kind="error">{error}</Alert> : null}
      {!project && !error ? (
        <div className="projects-loading"><Spinner /><span className="tiny dim">Loading project preview…</span></div>
      ) : null}

      {project ? (
        <>
          <div className="detail-hero detail-hero-modal">
            <div className="detail-preview">
              <img src={project.thumbnail || '/thumbs/bass-pulse.svg'} alt={`${project.title} preview`} />
              <div className="card-badges" style={{ top: 10, right: 10 }}>
                {badgesFor(project).map((b) => <span key={b.key} className={`card-badge ${b.key}`}><b.icon />{b.label}</span>)}
              </div>
              <button type="button" className="start-play detail-play" onClick={openInStudio} aria-label="Open in studio">
                {busy ? <Spinner small /> : <Play />}
              </button>
              <span className="live-chip">Editable preview</span>
            </div>

            <div className="detail-info">
              <span className="eyebrow start-eyebrow">{project.category || 'General'} · {project.kind}</span>
              <h1 className="detail-title">{project.title}</h1>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', margin: '8px 0 4px' }}>
                {project.ownerUsername ? (
                  <a className="detail-owner" href={`#/u/${encodeURIComponent(project.ownerUsername)}`}>
                    <Avatar author={{ username: project.ownerUsername, displayName: project.owner, avatarUrl: project.ownerAvatar }} size={24} />
                    <span>by <b>{project.owner}</b></span>
                  </a>
                ) : (
                  <span className="detail-owner"><Avatar author={{ displayName: project.owner }} size={24} /><span>by <b>{project.owner}</b></span></span>
                )}
                <span className="tiny dim">{timeAgo(project.publishedAt || project.createdAt)}</span>
              </div>
              <p className="detail-desc">{project.description || 'An editable motion-graphics project. Open it in the studio to make it yours.'}</p>
              {project.tags?.length ? (
                <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                  {project.tags.map((t) => <span key={t} className="chip">{t}</span>)}
                </div>
              ) : null}
              <div className="detail-stats">
                <span><Eye size={12} />{project.views.toLocaleString()} opens</span>
                <span><Heart size={12} />{likes.toLocaleString()} likes</span>
                <span><MessageSquare size={12} />{(comments?.length ?? project.comments ?? 0)} comments</span>
                {project.duration ? <span>{Number(project.duration).toFixed(1)}s</span> : null}
                {project.fps ? <span className="mono">{project.fps} fps</span> : null}
              </div>
              <div className="row" style={{ gap: 8, flexWrap: 'wrap', marginTop: 14 }}>
                <button type="button" className="btn primary start-big" onClick={openInStudio} disabled={busy}>
                  {busy ? <Spinner small /> : <Play />}Open in Studio<ArrowRight />
                </button>
                <button type="button" className={`btn start-big ${liked ? 'amber' : ''}`} onClick={toggleLike} title={user ? 'Like this project' : 'Sign in to like'}>
                  <Heart fill={liked ? 'currentColor' : 'none'} />{liked ? 'Liked' : 'Like'} · {likes.toLocaleString()}
                </button>
              </div>
              {!user ? <div className="tiny dim" style={{ marginTop: 8 }}>Sign in to like and comment. Opening the studio works either way.</div> : null}
            </div>
          </div>

          <div className="detail-comments">
            <div className="projects-grid-head">
              <div><h2>Comments <span>{comments?.length ?? 0}</span></h2><p>Talk about the build, the timing, the sound — keep it kind.</p></div>
              <span className="count"><MessageSquare size={12} />{comments?.length ?? 0}</span>
            </div>

            {user ? (
              <form className="comment-composer" onSubmit={submitComment}>
                <Avatar author={user} size={32} />
                <div className="grow">
                  <textarea
                    rows={2}
                    value={draft}
                    onChange={(e) => setDraft(e.target.value.slice(0, 1000))}
                    placeholder="Add a comment as yourself…"
                    maxLength={1000}
                  />
                  <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
                    <span className="tiny dim" style={{ marginRight: 'auto' }}>{draft.length}/1000</span>
                    <button type="submit" className="btn sm primary" disabled={busy || !draft.trim()}>
                      {busy ? <Spinner small /> : <Send />}Post comment
                    </button>
                  </div>
                </div>
              </form>
            ) : (
              <div className="settings-card row" style={{ gap: 10 }}>
                <LogIn size={14} style={{ color: 'var(--cyan)' }} />
                <span className="grow tiny" style={{ color: 'var(--ink-3)' }}>Only signed-in users can comment and react. Create a free account in seconds — no confirmation needed.</span>
                <button type="button" className="btn sm primary" onClick={() => setModal('auth', true)}><LogIn />Sign in</button>
              </div>
            )}

            {comments === null ? (
              <div className="col" style={{ alignItems: 'center', padding: 28 }}><Spinner /></div>
            ) : comments.length ? (
              <div className="col" style={{ gap: 8 }}>
                {comments.map((comment) => (
                  <article key={comment.id} className="comment-card">
                    <a href={comment.author?.username ? `#/u/${encodeURIComponent(comment.author.username)}` : undefined}>
                      <Avatar author={comment.author} size={34} />
                    </a>
                    <div className="grow" style={{ minWidth: 0 }}>
                      <div className="row" style={{ gap: 6, flexWrap: 'wrap' }}>
                        <b style={{ fontSize: 11.5 }}>{comment.author?.displayName}</b>
                        <RankBadge rank={comment.author?.rank} />
                        <span className="tiny dim">@{comment.author?.username} · {timeAgo(comment.createdAt)}</span>
                        {comment.mine ? <span className="chip cyan">you</span> : null}
                        {comment.mine || user?.isAdmin ? (
                          <button type="button" className="iconbtn sm danger" title="Delete comment" style={{ marginLeft: 'auto' }} onClick={() => deleteComment(comment)}><Trash2 /></button>
                        ) : null}
                      </div>
                      <p className="comment-body">{comment.body}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <Empty title="No comments yet">Be the first to react to this project.</Empty>
            )}
          </div>
        </>
      ) : null}
    </>
  );
}

export function ProjectDetailModal({ id, onClose, onOpenStudio }) {
  return (
    <Modal title="Project details" subtitle="Preview, description, likes and comments — open in the studio to edit." icon={Play} onClose={onClose} size="wide" className="project-detail-modal">
      <ProjectDetailContent id={id} onOpenStudio={onOpenStudio} />
    </Modal>
  );
}

export default function ProjectDetail({ id }) {
  const setModal = useStore((s) => s.setModal);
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
            <a className="active" href="#/projects">Projects</a>
            <a href="#/studio">Studio</a>
          </div>
          <div className="start-nav-right">
            <a className="btn sm" href="#/projects"><ArrowLeft />Back to PROJECTS</a>
          </div>
        </nav>

        <ProjectDetailContent id={id} />

        <footer className="start-footer projects-footer">
          <div className="start-footer-brand">
            <span className="start-mark small"><Zap size={11} /></span>
            <div><b>VIDNIMATOR</b><span>PROJECTS · editable motion-graphics library</span></div>
          </div>
          <div className="start-footer-end">
            <span className="tiny dim">© {new Date().getFullYear()} VIDNIMATOR · Developed by RTBRT</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
