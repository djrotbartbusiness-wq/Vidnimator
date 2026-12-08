import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight, Camera, CheckCircle2, Image as ImageIcon, LogIn, Send, ShieldCheck, Tag,
} from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { CATEGORIES } from '../lib/model.js';
import { Alert, Field, Modal, Select, Spinner, Toggle } from './ui.jsx';

export default function PublishModal() {
  const project = useStore((s) => s.project);
  const projectId = useStore((s) => s.projectId);
  const serverId = useStore((s) => s.serverId);
  const user = useStore((s) => s.user);
  const setModal = useStore((s) => s.setModal);
  const captureThumbnail = useStore((s) => s.captureThumbnail);
  const setServerId = useStore((s) => s.setServerId);
  const toast = useStore((s) => s.toast);

  const [title, setTitle] = useState(project.name || 'Untitled project');
  const [description, setDescription] = useState(project.description || '');
  const [category, setCategory] = useState(CATEGORIES.find((c) => project.meta?.category === c) ? project.meta.category : (CATEGORIES.includes(project.meta?.category) ? project.meta.category : 'General'));
  const [tags, setTags] = useState((project.meta?.tags || []).join(', '));
  const [thumbnail, setThumbnail] = useState(null);
  const [capturing, setCapturing] = useState(false);
  const [captureError, setCaptureError] = useState(null);
  const [publishNow, setPublishNow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const capturedOnce = useRef(false);

  const close = () => setModal('publish', false);

  const capture = async () => {
    setCapturing(true);
    setCaptureError(null);
    try {
      const data = await captureThumbnail(960, 540);
      if (!data) throw new Error('The viewport is not ready. Wait for the scene to render, then try again.');
      setThumbnail(data);
    } catch (err) {
      setCaptureError(err.message);
    } finally {
      setCapturing(false);
    }
  };

  useEffect(() => {
    if (!user || capturedOnce.current) return;
    capturedOnce.current = true;
    capture();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  const submit = async (event) => {
    event.preventDefault();
    if (!user) { setModal('auth', true); return; }
    if (!thumbnail) { setError('Capture a preview thumbnail before publishing.'); return; }
    setBusy(true);
    setError(null);
    try {
      const isExistingOwned = Boolean(serverId) && publishNow;
      let response;
      if (isExistingOwned) {
        try {
          const data = await api.post(`/api/projects/${serverId}/publish`, {
            title, description, category, tags: tags.split(',').map((t) => t.trim()).filter(Boolean), data: project, thumbnail,
          });
          response = { project: data.project, updated: true };
        } catch (err) {
          if (err.status !== 403 && err.status !== 404) throw err;
          response = null;
        }
      }
      if (!response) {
        const data = await api.post('/api/projects', {
          title,
          description,
          category,
          tags: tags.split(',').map((t) => t.trim()).filter(Boolean),
          data: project,
          publish: publishNow,
          thumbnail,
        });
        response = { project: data.project, updated: false };
      }
      const result = response.project;
      setServerId(result.id);
      if (publishNow) {
        toast(result.status === 'approved'
          ? 'Published and live on the homepage.'
          : 'Submitted for review. An administrator will approve it shortly.', 'success');
      } else {
        toast('Draft saved to your account.', 'success');
      }
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <Modal title="Publish project" subtitle="An account is required to publish to the homepage." icon={Send} onClose={close} size="narrow">
        <div className="col" style={{ gap: 12 }}>
          <Alert kind="info">
            <ShieldCheck />
            <div>
              Publishing stores a snapshot of this project on the server. Every community submission is reviewed by an administrator before it appears publicly. Your local project is never modified.
            </div>
          </Alert>
          <button type="button" className="btn primary block" onClick={() => setModal('auth', true)}><LogIn />Sign in or create an account</button>
          <button type="button" className="btn block" onClick={close}>Keep working offline</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Publish project"
      subtitle="Submit this project for the homepage. Approved projects are sorted by opens and likes."
      icon={Send}
      onClose={close}
      size="wide"
      footer={(
        <>
          <span className="tiny dim left">Signed in as {user.displayName || user.username}</span>
          <button type="button" className="btn" onClick={close}>Cancel</button>
          <button type="button" className="btn primary" disabled={busy || !thumbnail} onClick={submit}>
            {busy ? <Spinner small /> : <Send />}{publishNow ? 'Submit for review' : 'Save draft to account'}
          </button>
        </>
      )}
    >
      <div className="col" style={{ gap: 12 }}>
        {error ? <Alert kind="error">{error}</Alert> : null}
        <div className="insp-grid2" style={{ gridTemplateColumns: 'minmax(0, 1fr) 300px', alignItems: 'start' }}>
          <div className="col" style={{ gap: 10 }}>
            <Field label="Project title">
              <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} required />
            </Field>
            <Field label="Description" hint="What should people notice? Mention the camera, audio or 3D style.">
              <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={800} placeholder="A gold 3D title with speaker stacks pumping to the bass, a slow push-in and drifting dust." />
            </Field>
            <div className="insp-grid2">
              <Select label="Category" value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c, label: c }))} />
              <Field label="Tags" hint="comma separated">
                <input value={tags} onChange={(e) => setTags(e.target.value)} maxLength={160} placeholder="dj, gold, reactive" />
              </Field>
            </div>
            <Toggle
              label={publishNow ? 'Submit for approval' : 'Save as a private draft'}
              checked={publishNow}
              onChange={setPublishNow}
              hint={publishNow ? 'community review' : 'not listed'}
            />
            <Alert kind="info">
              <Tag />
              <div>
                Official demo and preset projects are protected. Publishing them creates an editable community copy owned by your account, so the original library stays intact. Admins can approve instantly; everyone else enters the review queue.
              </div>
            </Alert>
          </div>

          <div className="col" style={{ gap: 8 }}>
            <span className="label">Homepage preview</span>
            <div className="publish-thumb" style={thumbnail ? { backgroundImage: `url(${thumbnail})` } : undefined}>
              {!thumbnail ? (
                <div className="col" style={{ alignItems: 'center', gap: 6, color: 'var(--ink-4)' }}>
                  {capturing ? <Spinner /> : <ImageIcon size={22} />}
                  <span className="tiny">{capturing ? 'Capturing frame…' : 'No thumbnail captured'}</span>
                </div>
              ) : null}
            </div>
            <div className="row" style={{ gap: 6 }}>
              <button type="button" className="btn sm grow" onClick={capture} disabled={capturing}>
                {capturing ? <Spinner small /> : <Camera />}{thumbnail ? 'Recapture from viewport' : 'Capture from viewport'}
              </button>
            </div>
            {captureError ? <div className="tiny" style={{ color: '#fca5a5' }}>{captureError}</div> : null}
            <div className="tiny dim">The thumbnail is captured from the real canvas at the current playhead, then stored as PNG on the server.</div>
            {thumbnail ? <div className="tiny" style={{ color: 'var(--success)' }}><CheckCircle2 size={10} /> Thumbnail ready</div> : null}
            <div className="divider-line" />
            <div className="tiny dim">
              Resolution {project.width}×{project.height} · {project.fps} fps · {project.duration}s · {project.objects.length} layers
            </div>
            {projectId ? <div className="tiny dim" style={{ fontFamily: 'var(--mono)' }}>local: {projectId}</div> : null}
            {serverId ? <div className="tiny dim" style={{ fontFamily: 'var(--mono)' }}>cloud: {serverId}</div> : null}
            <button type="button" className="btn sm ghost" onClick={() => { window.location.hash = '#/'; close(); }}><ArrowUpRight />Open homepage</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
