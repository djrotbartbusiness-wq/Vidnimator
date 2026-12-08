import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight, ArrowUpRight, AudioLines, Boxes, Camera, Clapperboard, Cpu, Eye,
  Film, Flame, Heart, KeyRound, Layers, LayoutGrid, LogIn, LogOut, Users,
  MessageSquare, Play, Search, ShieldCheck, Sparkles, Star, Type, User, Wand2, Zap,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Spinner } from './ui.jsx';
import { Avatar, useUnreadMessages } from './RankBadge.jsx';
import { ProjectDetailModal } from './ProjectDetail.jsx';

const FEATURES = [
  { icon: Type, title: 'Real 3D typography', text: 'Extruded, bevelled and outlined text built with Three.js geometry. Gold, chrome, glass, neon, liquid and hologram materials with editable depth.', tag: '3D' },
  { icon: AudioLines, title: 'Audio-reactive motion', text: 'Import music, analyse seven FFT bands and map any band to position, scale, glow or camera shake. Deterministic, so exports match the preview.', tag: 'SYNC' },
  { icon: Layers, title: 'Keyframe timeline', text: 'Frame-accurate tracks, easing curves, bezier editing, auto-key and sound-effect clips. Every value can be animated and inspected.', tag: 'TIMELINE' },
  { icon: Cpu, title: 'AI scene assistant', text: 'Describe a scene or an edit in plain language. The assistant builds real, fully editable layers. Works offline with a built-in planner.', tag: 'AI' },
  { icon: Film, title: 'True FFmpeg export', text: 'Every frame is captured from the live scene and encoded to MP4 H.264, WebM, PNG/JPEG sequences or GLB — with mixed audio.', tag: 'EXPORT' },
  { icon: Camera, title: 'Cinematic 3D camera', text: 'Perspective and orthographic cameras, orbit, pan and dolly with the mouse, keyframed fly-bys and depth of field.', tag: 'CAMERA' },
];

const STEPS = [
  { n: '01', title: 'Pick a project', text: 'Open a demo, a sample template or a community project from the library. Every preview opens as a fully editable scene.' },
  { n: '02', title: 'Make it yours', text: 'Swap text, media and materials. Add keyframes, reactions and sound effects. The animation survives every replacement.' },
  { n: '03', title: 'Publish or export', text: 'Render a real MP4 at up to 4K, or submit to the PROJECTS library for admin review and homepage spotlight.' },
];

const FALLBACK = '/thumbs/bass-pulse.svg';

function Thumb({ project, className = '' }) {
  return (
    <div className={`start-preview ${className}`} style={{ backgroundImage: `url(${project.thumbnail || FALLBACK})` }}>
      <span className={`kind-badge ${project.kind}`}>{project.kind === 'demo' ? 'Demo' : project.kind === 'sample' ? 'Sample' : project.kind === 'preset' ? 'Preset' : 'Community'}</span>
      <div className="start-preview-foot">
        <span className="pv-dot" />
        <b>{project.title}</b>
        <span className="tiny dim">by {project.owner || 'RTBRT Studio'}</span>
      </div>
    </div>
  );
}

function MiniCard({ project, onOpen, delay = 0 }) {
  return (
    <button type="button" className="start-mini" style={{ animationDelay: `${delay}ms` }} onClick={() => onOpen(project)}>
      <div className="start-mini-thumb" style={{ backgroundImage: `url(${project.thumbnail || FALLBACK})` }} />
      <div className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
        <b className="nowrap">{project.title}</b>
        <span className="tiny dim">by {project.owner || 'RTBRT Studio'}</span>
      </div>
      <span className="start-mini-metric"><Eye size={10} />{(project.views || 0).toLocaleString()}</span>
    </button>
  );
}

export default function StartPage() {
  const user = useStore((s) => s.user);
  const unread = useUnreadMessages();
  const setModal = useStore((s) => s.setModal);
  const logout = useStore((s) => s.logout);
  const toast = useStore((s) => s.toast);
  const openServerProject = useStore((s) => s.openServerProject);
  const newProject = useStore((s) => s.newProject);
  const applyAIPlan = useStore((s) => s.applyAIPlan);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [guestAiUses, setGuestAiUses] = useState(() => {
    try { return Number(localStorage.getItem('vidnimator.guestAiUses') || 0) || 0; } catch { return 0; }
  });
  const guestAiLeft = Math.max(0, 2 - guestAiUses);

  const generateAiScene = async (event) => {
    event?.preventDefault();
    const prompt = aiPrompt.trim();
    if (prompt.length < 6) { setAiError('Describe the scene in a little more detail (at least 6 characters).'); return; }
    if (!user && guestAiUses >= 2) { setAiError('Guest preview limit reached (2 generations). Sign in for unlimited AI scenes.'); return; }
    setAiBusy(true);
    setAiError(null);
    try {
      const data2 = await api.post('/api/ai/scene', { prompt });
      const plan = data2.result || data2.plan || data2;
      if (!plan) throw new Error('The AI returned no scene plan.');
      applyAIPlan(plan);
      if (!user) {
        const nextUses = guestAiUses + 1;
        setGuestAiUses(nextUses);
        try { localStorage.setItem('vidnimator.guestAiUses', String(nextUses)); } catch { /* ignore */ }
      }
      window.location.hash = '#/studio';
    } catch (err) {
      setAiError(err.message);
    } finally {
      setAiBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    api.get('/api/home')
      .then((payload) => { if (!cancelled) setData(payload); })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, []);

  const cards = useMemo(() => data?.cards || [], [data]);
  const popular = useMemo(() => [...cards].sort((a, b) => (b.views - a.views) || (b.likes - a.likes)), [cards]);
  const showcase = useMemo(() => {
    const demos = popular.filter((c) => c.kind === 'demo');
    const samples = popular.filter((c) => c.kind === 'sample');
    const presets = popular.filter((c) => c.kind === 'preset');
    return [demos[0], samples[0], presets[0], demos[1], samples[1], presets[1]].filter(Boolean).slice(0, 6);
  }, [popular]);
  const hero = data?.heroProject || popular[0];

  const goProjects = () => { window.location.hash = '#/projects'; };
  const goStudio = () => { newProject(); window.location.hash = '#/studio'; };

  const [detailId, setDetailId] = useState(null);
  const openProject = (project) => {
    // Every project first pops up its detail preview (description, likes, comments).
    setDetailId(project.id);
  };

  return (
    <div className="start page-enter">
      <div className="start-bg" aria-hidden="true">
        <span className="orb orb-a" /><span className="orb orb-b" /><span className="orb orb-c" />
        <span className="start-grid" />
        <span className="scanline" />
      </div>

      <div className="start-inner">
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
        <nav className="start-nav">
          <a className="start-brand" href="#/">
            <span className="start-mark"><Zap size={13} /></span>
            <span className="start-wordmark">VID<b>NIMATOR</b></span>
            <span className="start-tag">MOTION STUDIO</span>
          </a>
          <div className="start-links">
            <a className="active" href="#/">Start</a>
            <a href="#/projects">Projects</a>
            <button type="button" onClick={goStudio}>Studio</button>
            <button type="button" onClick={() => document.getElementById('start-features')?.scrollIntoView({ behavior: 'smooth' })}>Features</button>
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
            <button type="button" className="btn primary start-cta" onClick={goProjects}><LayoutGrid />Templates</button>
          </div>
        </nav>

        {error ? <Alert kind="error">The API is unreachable: {error}. Start the server with <span className="mono">npm run server</span>.</Alert> : null}

        <header className="start-hero">
          <div className="start-hero-copy">
            <span className="eyebrow start-eyebrow"><Sparkles size={11} />2D / 3D animation · motion graphics · real render engine</span>
            <h1>
              Motion that<br />
              <span className="start-outline">feels</span> <span className="start-glow">expensive.</span>
            </h1>
            <p className="start-lead">
              {data?.site?.tagline || 'Browse ready-to-edit animated projects, customize any scene in the studio, and publish or export your own creation. Start from a template or from a blank canvas.'}
            </p>
            <div className="start-actions">
              <button type="button" className="btn primary start-big" onClick={goProjects}><LayoutGrid />Browse templates<ArrowRight /></button>
              <button type="button" className="btn start-big" onClick={goStudio}><Wand2 />Open blank studio</button>
              {hero ? <button type="button" className="btn ghost start-big" onClick={() => openProject(hero)}><Play />Play featured</button> : null}
            </div>
            <div className="start-facts">
              <div><b>{data?.counts?.total ?? '—'}</b><span>Editable projects</span></div>
              <div><b>{(data?.counts?.opens ?? 0).toLocaleString()}</b><span>Studio opens</span></div>
              <div><b>{(data?.counts?.visitors ?? 0).toLocaleString()}</b><span>Visitors</span></div>
              <div><b>{data?.counts?.demos ?? '—'}</b><span>Demos</span></div>
              <div><b>4K</b><span>MP4 export</span></div>
            </div>
          </div>

          <div className="start-hero-stage">
            {hero ? (
              <button type="button" className="start-hero-preview" onClick={() => openProject(hero)} aria-label={`Open ${hero.title}`}>
                <img src={hero.thumbnail || FALLBACK} alt={`${hero.title} preview`} />
                <span className="live-chip">Live scene preview</span>
                <span className="start-play"><Play /></span>
                <span className="start-hero-meta">
                  <b>{hero.title}</b>
                  <span>by {hero.owner || 'RTBRT Studio'} · {hero.category || 'Motion'}</span>
                </span>
              </button>
            ) : (
              <div className="start-hero-preview placeholder"><Spinner /><span className="tiny dim">Loading real project previews…</span></div>
            )}
            <div className="start-float start-float-a">
              <Flame size={11} /><span>Popular</span><b>{hero ? hero.views.toLocaleString() : '—'} opens</b>
            </div>
            <div className="start-float start-float-b">
              <Users size={11} /><span>Visitors</span><b>{(data?.counts?.visitors ?? 0).toLocaleString()}</b>
            </div>
            <div className="start-float start-float-c">
              <ShieldCheck size={11} /><span>Curated by</span><b>RTBRT</b>
            </div>
          </div>
        </header>

        <section className="start-ai settings-card">
          <div className="start-ai-copy">
            <span className="eyebrow start-eyebrow"><Sparkles size={11} />AI scene generator</span>
            <h2>Describe it. <span>Watch it appear.</span></h2>
            <p>Type any idea — a DJ intro, a chrome title reveal, a neon gaming opener — and the studio builds a real, editable scene from it. {user ? 'Signed in: unlimited generations.' : `Guests get ${guestAiLeft} free generation${guestAiLeft === 1 ? '' : 's'} in this browser — sign in for unlimited.`}</p>
            <div className="row" style={{ gap: 5, flexWrap: 'wrap', marginTop: 8 }}>
              {['Gold DJ intro with speaker stacks', 'Chrome cinematic title reveal', 'Neon gaming opener with fly-by camera'].map((idea) => (
                <button key={idea} type="button" className="chip" style={{ cursor: 'pointer', height: 'auto', padding: '4px 8px' }} onClick={() => setAiPrompt(idea)}>{idea}</button>
              ))}
            </div>
          </div>
          <form className="start-ai-form col" style={{ gap: 8 }} onSubmit={generateAiScene}>
            {aiError ? <Alert kind="error">{aiError}</Alert> : null}
            <textarea
              rows={3}
              value={aiPrompt}
              onChange={(e) => setAiPrompt(e.target.value.slice(0, 500))}
              placeholder="e.g. Gold DJ intro, speaker stacks pumping to the bass, slow camera push-in and dust particles"
              maxLength={500}
            />
            <div className="spread">
              <span className="tiny dim">{user ? 'Unlimited while signed in' : `${guestAiLeft} of 2 guest generations left`}</span>
              {user ? (
                <button type="submit" className="btn primary" disabled={aiBusy}>{aiBusy ? <Spinner small /> : <Wand2 />}Generate scene</button>
              ) : guestAiLeft > 0 ? (
                <button type="submit" className="btn primary" disabled={aiBusy}>{aiBusy ? <Spinner small /> : <Wand2 />}Generate free scene</button>
              ) : (
                <button type="button" className="btn primary" onClick={() => setModal('auth', true)}><LogIn />Sign in for more AI</button>
              )}
            </div>
          </form>
        </section>

        <div className="start-marquee" aria-hidden="true">
          <div className="start-marquee-inner">
            {['3D TYPOGRAPHY', 'AUDIO REACTIVE', 'KEYFRAMES', 'AI ASSISTANT', 'MP4 / WEBM', 'GLB MODELS', 'PARTICLES', 'CAMERA FLY-BY', 'LUT GRADING', 'SOUND FX'].flatMap((label) => [label, label]).map((label, i) => (
              <span key={`${label}-${i}`}>{label}<i>◆</i></span>
            ))}
          </div>
        </div>

        <section className="start-section">
          <div className="start-section-head">
            <div className="start-kicker">/ 01 — SHOWCASE</div>
            <h2>Real projects. <span>Real previews.</span></h2>
            <p>Every card is a rendered frame from an editable timeline. Open one and change anything.</p>
            <button type="button" className="btn sm" onClick={goProjects}>See all projects<ArrowUpRight /></button>
          </div>
          <div className="start-showcase">
            {showcase.map((project, i) => (
              <button key={project.id} type="button" className="start-show" style={{ animationDelay: `${80 + i * 60}ms` }} onClick={() => openProject(project)}>
                <div className="start-show-thumb" style={{ backgroundImage: `url(${project.thumbnail || FALLBACK})` }}>
                  <span className={`kind-badge ${project.kind}`}>{project.kind}</span>
                  <span className="start-show-open"><ArrowUpRight /></span>
                </div>
                <div className="start-show-body">
                  <b className="nowrap">{project.title}</b>
                  <span className="tiny dim nowrap">by {project.owner || 'RTBRT Studio'} · {project.category}</span>
                  <div className="start-show-metrics">
                    <span><Eye size={10} />{project.views.toLocaleString()}</span>
                    <span><Heart size={10} />{project.likes}</span>
                    <span className="start-show-kind">{project.kind === 'demo' ? <><Flame size={9} />demo</> : project.kind === 'sample' ? <><Clapperboard size={9} />sample</> : <><Star size={9} />preset</>}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </section>

        <section className="start-section" id="start-features">
          <div className="start-section-head">
            <div className="start-kicker">/ 02 — ENGINE</div>
            <h2>Built like a desktop suite.<br /><span>Runs in a tab.</span></h2>
            <p>No fake buttons. Everything below is wired to the live scene, the timeline and the export pipeline.</p>
          </div>
          <div className="start-features">
            {FEATURES.map((feature, i) => (
              <article key={feature.title} className="start-feature" style={{ animationDelay: `${i * 55}ms` }}>
                <div className="start-feature-top">
                  <span className="start-feature-icon"><feature.icon /></span>
                  <span className="start-feature-tag">{feature.tag}</span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="start-section">
          <div className="start-section-head">
            <div className="start-kicker">/ 03 — WORKFLOW</div>
            <h2>From blank canvas to <span>published</span>.</h2>
          </div>
          <div className="start-steps">
            {STEPS.map((step) => (
              <div key={step.n} className="start-step">
                <span className="start-step-n">{step.n}</span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="start-section start-split">
          <div className="start-rank">
            <div className="start-section-head" style={{ marginBottom: 14 }}>
              <div className="start-kicker">/ 04 — POPULARITY</div>
              <h2>Most <span>opened</span> this season.</h2>
              <p>Projects are ranked by real opens from the studio. Every open is counted once per visitor.</p>
            </div>
            <div className="start-ranks">
              {popular.slice(0, 6).map((project, i) => (
                <button type="button" key={project.id} className="start-rank-row" onClick={() => openProject(project)}>
                  <span className="start-rank-n">{String(i + 1).padStart(2, '0')}</span>
                  <span className="start-rank-thumb" style={{ backgroundImage: `url(${project.thumbnail || FALLBACK})` }} />
                  <span className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
                    <b className="nowrap">{project.title}</b>
                    <span className="tiny dim">by {project.owner || 'RTBRT Studio'} · {project.category}</span>
                  </span>
                  <span className="start-rank-bar"><span style={{ width: `${Math.max(8, ((project.views || 0) / Math.max(1, popular[0]?.views || 1)) * 100)}%` }} /></span>
                  <span className="start-rank-views"><Eye size={10} />{project.views.toLocaleString()}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="start-journal">
            <div className="start-section-head" style={{ marginBottom: 14 }}>
              <div className="start-kicker">/ 05 — JOURNAL</div>
              <h2>Notes from the <span>desk.</span></h2>
              <p>Pinned announcements, workflow breakdowns and release notes from RTBRT.</p>
            </div>
            {(data?.posts || []).slice(0, 3).map((post) => (
              <article key={post.id} className="start-note">
                <div className="start-note-meta">
                  {post.pinned ? <span className="pin"><Star size={9} /> pinned</span> : <span>studio note</span>}
                  <span>·</span>
                  <span>{new Date(post.created_at).toLocaleDateString()}</span>
                  <span>·</span><span>{post.author}</span>
                </div>
                <h3>{post.title}</h3>
                <p>{String(post.body).slice(0, 220)}{String(post.body).length > 220 ? '…' : ''}</p>
              </article>
            ))}
            {!data?.posts?.length ? <div className="empty">The first studio note will appear here.</div> : null}
          </div>
        </section>

        <section className="start-cta-band">
          <div>
            <span className="eyebrow">Ready when you are</span>
            <h2>Make the intro they <span>remember.</span></h2>
            <p>Open a template, swap the words, render it in 4K. The whole pipeline is already running.</p>
          </div>
          <div className="start-actions">
            <button type="button" className="btn primary start-big" onClick={goProjects}><LayoutGrid />Open PROJECTS<ArrowRight /></button>
            <button type="button" className="btn start-big" onClick={goStudio}><Wand2 />Start from blank</button>
          </div>
        </section>

        <footer className="start-footer">
          <div className="start-footer-brand">
            <span className="start-mark small"><Zap size={11} /></span>
            <div>
              <b>VIDNIMATOR</b>
              <span>2D/3D animation & motion-graphics studio</span>
            </div>
          </div>
          <div className="start-footer-links">
            <a href="#/projects">Projects</a>
            <button type="button" onClick={goStudio}>Studio</button>
            <button type="button" onClick={() => setModal('shortcuts', true)}>Shortcuts</button>
            <button type="button" onClick={() => setModal('auth', true)}>Sign in</button>
          </div>
          <div className="start-footer-end">
            <button type="button" className="watermark" onClick={() => setModal('admin', true)} title="Studio administration">
              Developed by <b>RTBRT</b>
            </button>
            <span className="tiny dim">© {new Date().getFullYear()} VIDNIMATOR · all previews rendered live</span>
          </div>
        </footer>
      </div>
    </div>
  );
}
