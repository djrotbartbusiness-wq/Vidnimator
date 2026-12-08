import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, Boxes, Clapperboard, Eye, Flame, Heart, ImagePlus, LayoutGrid,
  LogIn, LogOut, MessageSquare, Play, RefreshCw, Search, Send, ShieldCheck, Sparkles, Star, User, Wand2, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Empty, Spinner } from './ui.jsx';
import { Avatar, RankBadge, useUnreadMessages } from './RankBadge.jsx';
import { ProjectDetailModal } from './ProjectDetail.jsx';

const KIND_LABEL = { demo: 'Demo', sample: 'Sample', preset: 'Preset', community: 'Community' };
const FALLBACK = '/thumbs/bass-pulse.svg';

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

export function ProjectCard({ project, onOpen, onLike, index = 0 }) {
  const [busy, setBusy] = useState(false);
  const [thumb, setThumb] = useState(project.thumbnail || FALLBACK);
  const badges = badgesFor(project);
  return (
    <article
      className="card project-card"
      style={{ animationDelay: `${Math.min(index, 12) * 45}ms` }}
      onClick={() => { if (!busy) { setBusy(true); Promise.resolve(onOpen(project)).finally(() => setBusy(false)); } }}
      tabIndex={0}
      role="button"
      onKeyDown={(e) => { if (e.key === 'Enter') onOpen(project); }}
      aria-label={`Open ${project.title}`}
    >
      <div className="card-thumb">
        <img src={thumb} alt={`${project.title} preview`} loading="lazy" onError={() => setThumb(FALLBACK)} />
        <span className={`kind-badge ${project.kind}`}>{KIND_LABEL[project.kind] || project.kind}</span>
        <div className="card-badges">
          {badges.map((badge) => <span key={badge.key} className={`card-badge ${badge.key}`} title={badge.label}><badge.icon />{badge.label}</span>)}
        </div>
        {project.featured ? <span className="featured-star"><Star /></span> : null}
        <div className="play-glyph"><span>{busy ? <Spinner small /> : <Play />}</span></div>
      </div>
      <div className="card-body">
        <h3 title={project.title}>{project.title}</h3>
        <div className="card-owner"><User size={9} />by <b>{project.owner || 'RTBRT Studio'}</b></div>
        <div className="desc">{project.description || 'Editable motion graphics project'}</div>
        <div className="card-foot">
          <span className="cat">{project.category || 'General'}</span>
          <span className="metric" title="Opens"><Eye />{project.views.toLocaleString()}</span>
          <span
            className={`metric like ${project.liked ? 'liked' : ''}`}
            title="Like"
            onClick={(e) => { e.stopPropagation(); onLike(project); }}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); onLike(project); } }}
          >
            <Heart fill={project.liked ? 'currentColor' : 'none'} />{project.likes}
          </span>
        </div>
      </div>
    </article>
  );
}

function Grid({ items, ...rest }) {
  return (
    <div className="card-grid">
      {items.map((project, i) => <ProjectCard key={project.id} project={project} index={i} {...rest} />)}
    </div>
  );
}

function CommunityPosts({ user, setModal, toast }) {
  const [posts, setPosts] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [likes, setLikes] = useState({});

  const load = () => {
    api.get('/api/posts?limit=40')
      .then((d) => setPosts(d.posts || []))
      .catch((err) => toast(err.message, 'error'));
  };
  useEffect(load, []); // randomized server-side on every load

  const publish = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body) return;
    setBusy(true);
    try {
      const result = await api.post('/api/posts', { body });
      setPosts((prev) => [result.post, ...(prev || [])]);
      setDraft('');
      toast('Posted to the community feed.', 'success');
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  const toggleLike = async (post) => {
    if (!user) { setModal('auth', true); return; }
    try {
      const result = await api.post(`/api/posts/${post.id}/like`, {});
      setLikes((prev) => ({ ...prev, [post.id]: result }));
      setPosts((prev) => (prev || []).map((p) => (p.id === post.id ? { ...p, likes: result.likes, liked: result.liked } : p)));
    } catch (err) { toast(err.message, 'error'); }
  };

  return (
    <section className="projects-posts" id="community-posts">
      <div className="projects-grid-head">
        <div><h2>Community <span>posts</span></h2><p>Fresh posts from Vidnimator creators — shuffled every visit, no friends needed.</p></div>
        <button type="button" className="btn sm" onClick={load}><RefreshCw />Shuffle</button>
      </div>

      {user ? (
        <form className="comment-composer" onSubmit={publish} style={{ marginBottom: 12 }}>
          <Avatar author={user} size={34} />
          <div className="grow">
            <textarea rows={2} value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 2000))} placeholder="Share a tip, a work in progress, or your latest render…" maxLength={2000} />
            <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
              <span className="tiny dim" style={{ marginRight: 'auto' }}>{draft.length}/2000</span>
              <button type="submit" className="btn sm primary" disabled={busy || !draft.trim()}>{busy ? <Spinner small /> : <Send />}Post</button>
            </div>
          </div>
        </form>
      ) : (
        <div className="settings-card row" style={{ gap: 10, marginBottom: 12 }}>
          <User size={14} style={{ color: 'var(--cyan)' }} />
          <span className="grow tiny" style={{ color: 'var(--ink-3)' }}>Sign in to post, like and earn your creator rank.</span>
          <button type="button" className="btn sm primary" onClick={() => setModal('auth', true)}><LogIn />Sign in</button>
        </div>
      )}

      {posts === null ? (
        <div className="col" style={{ alignItems: 'center', padding: 28 }}><Spinner /></div>
      ) : posts.length ? (
        <div className="posts-grid">
          {posts.map((post) => {
            const likeState = likes[post.id];
            const liked = likeState ? likeState.liked : post.liked;
            const likeCount = likeState ? likeState.likes : post.likes;
            return (
              <article key={post.id} className="post-card community-post">
                <div className="post-author">
                  <a href={post.author?.username ? `#/u/${encodeURIComponent(post.author.username)}` : undefined}>
                    <Avatar author={post.author} size={32} />
                  </a>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
                      <a className="post-author-name" href={post.author?.username ? `#/u/${encodeURIComponent(post.author.username)}` : undefined}>{post.author?.displayName}</a>
                      <RankBadge rank={post.author?.rank} compact />
                    </div>
                    <div className="tiny dim">@{post.author?.username} · {timeAgo(post.createdAt)}</div>
                  </div>
                </div>
                {post.title ? <h3>{post.title}</h3> : null}
                <p>{post.body}</p>
                {post.image ? <img className="post-image" src={post.image} alt="Post attachment" loading="lazy" /> : null}
                <div className="post-actions">
                  <button type="button" className={`btn sm ghost ${liked ? 'amber' : ''}`} onClick={() => toggleLike(post)}>
                    <Heart size={11} fill={liked ? 'currentColor' : 'none'} />{likeCount}
                  </button>
                  {post.author?.username && user?.username !== post.author.username && user ? (
                    <a className="btn sm ghost" href={`#/u/${encodeURIComponent(post.author.username)}`}><MessageSquare size={11} />Message</a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <Empty title="No community posts yet">Be the first to share something with the feed.</Empty>
      )}
    </section>
  );
}

export default function Projects() {
  const user = useStore((s) => s.user);
  const unread = useUnreadMessages();
  const setModal = useStore((s) => s.setModal);
  const logout = useStore((s) => s.logout);
  const toast = useStore((s) => s.toast);
  const openServerProject = useStore((s) => s.openServerProject);
  const newProject = useStore((s) => s.newProject);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [kind, setKind] = useState('all');
  const [sort, setSort] = useState('popular');
  const [query, setQuery] = useState('');
  const heroSearchRef = useRef(null);

  // Press "/" anywhere on PROJECTS to jump to search.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== '/') return;
      const target = event.target;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      event.preventDefault();
      heroSearchRef.current?.focus();
      heroSearchRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const [category, setCategory] = useState('');
  const [likes, setLikes] = useState({});

  const load = () => {
    setError(null);
    api.get('/api/home').then(setData).catch((err) => setError(err.message));
  };
  useEffect(load, []);

  const cards = data?.cards || [];
  const likesState = useMemo(() => {
    const map = {};
    for (const c of cards) map[c.id] = { likes: c.likes, liked: c.liked };
    for (const [id, v] of Object.entries(likes)) map[id] = v;
    return map;
  }, [cards, likes]);

  const filtered = useMemo(() => {
    let list = [...cards];
    if (kind !== 'all') list = list.filter((c) => c.kind === kind);
    if (category) list = list.filter((c) => c.category === category);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter((c) => `${c.title} ${c.description} ${c.tags?.join(' ')} ${c.category} ${c.owner}`.toLowerCase().includes(q));
    }
    const score = (c) => likesState[c.id]?.likes ?? c.likes;
    if (sort === 'newest') list.sort((a, b) => String(b.publishedAt || b.createdAt).localeCompare(String(a.publishedAt || a.createdAt)));
    else if (sort === 'likes') list.sort((a, b) => score(b) - score(a));
    else if (sort === 'featured') list.sort((a, b) => Number(b.featured) - Number(a.featured) || (b.views - a.views));
    else list.sort((a, b) => (b.views - a.views) || (score(b) - score(a)));
    return list;
  }, [cards, kind, category, query, sort, likesState]);

  const [detailId, setDetailId] = useState(null);
  const openProject = (project) => {
    // Cards pop up the detail preview first (description, likes, comments).
    setDetailId(project.id);
  };

  const likeProject = async (project) => {
    try {
      const result = await api.post(`/api/projects/${project.id}/like`, {});
      setLikes((prev) => ({ ...prev, [project.id]: { likes: result.likes, liked: result.liked } }));
    } catch (err) {
      toast(err.message, 'error');
    }
  };

  const openBlank = () => { newProject(); window.location.hash = '#/studio'; };
  const activeFilters = kind !== 'all' || query.trim() || category || sort !== 'popular';
  const featured = useMemo(() => {
    const order = data?.homepage?.featuredOrder || [];
    const rank = (id) => { const i = order.indexOf(id); return i === -1 ? 9999 : i; };
    return [...cards].filter((c) => c.featured).sort((a, b) => rank(a.id) - rank(b.id) || b.views - a.views).slice(0, 6);
  }, [cards, data]);
  const popular = useMemo(() => [...cards].sort((a, b) => b.views - a.views), [cards]);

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
            <button type="button" onClick={openBlank}>Studio</button>
            <button type="button" onClick={() => setModal('shortcuts', true)}>Shortcuts</button>
          </div>
          <div className="start-nav-right">
            {user ? (
              <>
                <a className="chip cyan" href={`#/u/${encodeURIComponent(user.username)}`} title="My profile"><Avatar author={user} size={16} />{user.displayName || user.username}</a>
                <button type="button" className="btn ghost sm" onClick={() => setModal('messages', true)} title="Messages"><MessageSquare />Messages{unread ? <span className="unread-badge">{unread}</span> : null}</button>
                {user.isAdmin ? <button type="button" className="chip amber" onClick={() => setModal('admin', true)}><ShieldCheck size={9} />Admin</button> : null}
                <button type="button" className="btn ghost sm" onClick={logout}><LogOut />Sign out</button>
              </>
            ) : (
              <button type="button" className="btn ghost sm" onClick={() => setModal('auth', true)}><LogIn />Sign in</button>
            )}
            <button type="button" className="btn primary" onClick={openBlank}><Sparkles />Open Studio</button>
          </div>
        </nav>

        {error ? <Alert kind="error">The API is unreachable: {error}. Start the server with <span className="mono">npm run server</span>.</Alert> : null}

        <header className="projects-hero">
          <div>
            <span className="eyebrow start-eyebrow"><LayoutGrid size={11} />The editable library</span>
            <h1 className="projects-title">PROJECTS</h1>
            <p className="start-lead">
              A library of finished, editable projects from the studio team and the community. Pick a preview, open it in the studio, and make it your own.
            </p>
            <form
              className="projects-hero-search"
              onSubmit={(e) => { e.preventDefault(); document.getElementById('projects-grid')?.scrollIntoView({ behavior: 'smooth' }); }}
            >
              <div className="hero-search-box">
                <Search />
                <input
                  ref={heroSearchRef}
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search projects, tags, owners…  ( press / )"
                  aria-label="Search projects"
                />
              </div>
              <button type="submit" className="btn primary start-big"><Search />Search</button>
            </form>
            <div className="projects-hero-actions">
              <button type="button" className="btn primary start-big" onClick={() => document.getElementById('projects-grid')?.scrollIntoView({ behavior: 'smooth' })}><Sparkles />Browse all projects<ArrowRight /></button>
              <button type="button" className="btn start-big" onClick={openBlank}><Wand2 />Start from blank</button>
            </div>
          </div>
          <div className="projects-hero-stats">
            <div className="projects-stat"><b>{data?.counts?.total ?? '—'}</b><span>Projects</span></div>
            <div className="projects-stat"><b>{(data?.counts?.opens ?? 0).toLocaleString()}</b><span>Total opens</span></div>
            <div className="projects-stat"><b>{(data?.counts?.visitors ?? 0).toLocaleString()}</b><span>Visitors</span></div>
            <div className="projects-stat"><b>{popular[0]?.views?.toLocaleString() ?? '—'}</b><span>Most opened</span></div>
          </div>
        </header>

        {!data && !error ? <div className="projects-loading"><Spinner /><span className="tiny dim">Loading the project library…</span></div> : null}

        {data ? (
          <>
            {featured.length && !activeFilters ? (
              <section className="projects-featured">
                <div className="projects-rail-head">
                  <span className="start-kicker">EDITOR'S PICKS</span>
                  <h2>Featured <span>first.</span></h2>
                  <button type="button" className="btn sm" onClick={() => { setSort('featured'); document.getElementById('projects-grid')?.scrollIntoView({ behavior: 'smooth' }); }}>See all featured<ArrowUpRight /></button>
                </div>
                <div className="projects-rail">
                  {featured.map((project, i) => (
                    <button key={project.id} type="button" className="projects-rail-card" style={{ animationDelay: `${i * 60}ms` }} onClick={() => openProject(project)}>
                      <div className="projects-rail-thumb" style={{ backgroundImage: `url(${project.thumbnail || FALLBACK})` }}>
                        <span className={`kind-badge ${project.kind}`}>{KIND_LABEL[project.kind] || project.kind}</span>
                        <span className="featured-star"><Star /></span>
                      </div>
                      <div className="projects-rail-body">
                        <b className="nowrap">{project.title}</b>
                        <span className="tiny dim nowrap">by {project.owner || 'RTBRT Studio'}</span>
                        <div className="row" style={{ gap: 6, marginTop: 4 }}><span className="chip"><Eye size={8} />{project.views.toLocaleString()}</span><span className="chip"><Heart size={8} />{project.likes}</span></div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
            ) : null}

            <div className="home-toolbar projects-toolbar" id="projects-grid">
              <div className="filter-pills">
                {[['all', 'All projects'], ['demo', 'Demos'], ['sample', 'Samples'], ['preset', 'Presets'], ['community', 'Community']].map(([value, label]) => (
                  <button key={value} type="button" className={kind === value ? 'active' : ''} onClick={() => setKind(value)}>{label}</button>
                ))}
              </div>
              <div className="home-search">
                <Search />
                <input type="search" placeholder="Search projects, tags, owners…" value={query} onChange={(e) => setQuery(e.target.value)} />
              </div>
              <select value={sort} onChange={(e) => setSort(e.target.value)} style={{ width: 160 }}>
                <option value="popular">Most opened</option>
                <option value="likes">Most liked</option>
                <option value="newest">Newest</option>
                <option value="featured">Featured first</option>
              </select>
              <select value={category} onChange={(e) => setCategory(e.target.value)} style={{ width: 165 }}>
                <option value="">All categories</option>
                {(data.categories || []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              {activeFilters ? <button type="button" className="btn sm ghost" onClick={() => { setKind('all'); setSort('popular'); setQuery(''); setCategory(''); }}>Reset</button> : null}
              <span className="tiny dim" style={{ marginLeft: 'auto' }}>{filtered.length} project{filtered.length === 1 ? '' : 's'}</span>
            </div>

            <section className="projects-grid-section">
              <div className="projects-grid-head">
                <div>
                  <h2>{activeFilters ? 'Filtered' : kind === 'all' ? 'All' : KIND_LABEL[kind]} <span>projects</span></h2>
                  <p>{activeFilters ? 'Everything matching your filters, sorted by opens.' : 'Ranked by real opens, then likes. Click any preview to open it in the studio.'}</p>
                </div>
                <span className="count">{filtered.length}</span>
              </div>
              {filtered.length ? <Grid items={filtered} onOpen={openProject} onLike={likeProject} /> : <Empty title="Nothing matches those filters">Try a different keyword, category or project type.</Empty>}
            </section>

            {(data.posts || []).length ? (
              <section className="projects-posts" id="projects-journal">
                <div className="projects-grid-head">
                  <div><h2>Studio <span>notes</span></h2><p>Announcements and breakdowns published by the administrator.</p></div>
                  <span className="count">{data.posts.length}</span>
                </div>
                <div className="posts-grid">
                  {data.posts.map((post) => (
                    <article className="post-card" key={post.id}>
                      <div className="post-meta">
                        {post.pinned ? <span className="pin"><Star size={9} /> Pinned</span> : <span>Studio note</span>}
                        <span>·</span>
                        <span>{timeAgo(post.created_at)}</span>
                        <span>·</span>
                        <span>{post.author}</span>
                      </div>
                      <h3>{post.title}</h3>
                      <p>{post.body}</p>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            <CommunityPosts user={user} setModal={setModal} toast={toast} />

            {detailId ? (
              <ProjectDetailModal
                id={detailId}
                onClose={() => setDetailId(null)}
                onOpenStudio={async (project) => {
                  setDetailId(null);
                  try {
                    await openServerProject(project.id, { countView: true });
                    window.location.hash = '#/studio';
                  } catch (err) { toast(err.message, 'error'); }
                }}
              />
            ) : null}

            {data.homepage?.announcement ? <div style={{ marginTop: 18 }}><Alert kind="info">{data.homepage.announcement}</Alert></div> : null}

            <footer className="start-footer projects-footer">
              <div className="start-footer-brand">
                <span className="start-mark small"><Zap size={11} /></span>
                <div><b>VIDNIMATOR</b><span>PROJECTS · editable motion-graphics library</span></div>
              </div>
              <div className="start-footer-links">
                <a href="#/">Start</a>
                <button type="button" onClick={() => setModal('shortcuts', true)}>Shortcuts</button>
                <button type="button" onClick={() => setModal('auth', true)}>Sign in</button>
              </div>
              <div className="start-footer-end">
                <button type="button" className="watermark" onClick={() => setModal('admin', true)} title="Studio administration">
                  Developed by <b>RTBRT</b>
                </button>
                <span className="tiny dim">© {new Date().getFullYear()} VIDNIMATOR · previews rendered in Three.js</span>
              </div>
            </footer>
          </>
        ) : null}
      </div>
    </div>
  );
}
