import React, { useMemo, useState } from 'react';
import {
  ArrowRight, Check, Cpu, Loader2, MessageSquare, Sparkles, Wand2, Zap,
} from 'lucide-react';
import { useStore, selectSelected } from '../store.js';
import { api } from '../lib/api.js';
import { Alert, Modal, Spinner } from './ui.jsx';

const PROMPT_IDEAS = [
  'Gold DJ intro with speaker stacks pumping to bass and a slow camera push-in',
  'Cinematic chrome title reveal with a rotating halo and drifting dust particles',
  'Neon gaming opener with spectrum bars, a fly-by camera and heavy bloom',
  'Elegant wedding title over a floral backdrop with soft particles',
  'Corporate product promo with clean typography and a reflective floor',
];

const COMMAND_IDEAS = [
  'Make the selected title gold and add a glow pulse to the bass',
  'Spin the selected layer twice across the timeline',
  'Enable cinematic color grade and crank the bloom',
  'Add an orbit camera move over four seconds',
  'Fade in all text layers over one second',
];

function PlanSummary({ plan }) {
  if (!plan) return null;
  return (
    <div className="ai-result col" style={{ gap: 6 }}>
      <div className="spread">
        <b>{plan.title || plan.name || 'AI scene'}</b>
        <span className="chip cyan">{plan.source || 'local'}</span>
      </div>
      <div className="tiny" style={{ color: 'var(--ink-3)' }}>{plan.subtitle || plan.name}</div>
      <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
        <span className="chip">theme: {plan.theme}</span>
        <span className="chip">camera: {plan.cameraMove}</span>
        <span className="chip">{plan.duration}s</span>
        {plan.reactive ? <span className="chip amber">audio reactive</span> : null}
        {(plan.extras || []).map((x) => <span key={x} className="chip">{x}</span>)}
      </div>
      {plan.suggestions?.length ? (
        <ul className="ai-suggest" style={{ paddingLeft: 14, margin: 0 }}>
          {plan.suggestions.map((s, i) => <li key={i}>{s}</li>)}
        </ul>
      ) : null}
      {plan.note ? <Alert kind="warn">{plan.note}</Alert> : null}
    </div>
  );
}

export default function AIPanel() {
  const setModal = useStore((s) => s.setModal);
  const applyAIPlan = useStore((s) => s.applyAIPlan);
  const applyAIIntents = useStore((s) => s.applyAIIntents);
  const project = useStore((s) => s.project);
  const selected = useStore(selectSelected);
  const selectedId = useStore((s) => s.selectedId);
  const time = useStore((s) => s.time);
  const ai = useStore((s) => s.ai);
  const toast = useStore((s) => s.toast);

  const [mode, setMode] = useState('scene');
  const [prompt, setPrompt] = useState('');
  const [command, setCommand] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [plan, setPlan] = useState(null);
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);

  const close = () => setModal('ai', false);

  const context = useMemo(() => ({
    selectedId,
    selectedName: selected?.name || null,
    selectedType: selected?.type || null,
    time,
    duration: project.duration,
    objects: project.objects.map((o) => ({ id: o.id, name: o.name, type: o.type })),
    effects: Object.entries(project.effects || {}).filter(([, v]) => v?.enabled).map(([k]) => k),
  }), [selectedId, selected, time, project]);

  const generate = async (text) => {
    const value = (text ?? prompt).trim();
    if (value.length < 4) { setError('Describe the scene in a little more detail.'); return; }
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const data = await api.post('/api/ai/scene', { prompt: value });
      setPlan(data.result);
      setHistory((h) => [{ role: 'user', text: value }, { role: 'assistant', text: `Planned “${data.result.title || data.result.name}”.` }, ...h].slice(0, 10));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const runCommand = async (text) => {
    const value = (text ?? command).trim();
    if (value.length < 3) { setError('Enter an editing command.'); return; }
    setBusy(true);
    setError(null);
    try {
      const data = await api.post('/api/ai/command', { command: value, context });
      setResult(data.result);
      setPlan(null);
      setHistory((h) => [{ role: 'user', text: value }, { role: 'assistant', text: data.result.message }, ...h].slice(0, 10));
      if (!data.result.intents?.length) toast('The assistant did not find a scene change in that command.', 'warn');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const applyPlan = () => {
    if (!plan) return;
    applyAIPlan(plan);
  };

  const applyResult = () => {
    if (!result) return;
    if (!result.intents?.length) { toast('Nothing to apply.', 'warn'); return; }
    applyAIIntents(result.intents, result.message);
    close();
  };

  return (
    <Modal
      title="AI assistant"
      subtitle="Generate an editable scene or edit the live project with plain language."
      icon={Wand2}
      onClose={close}
      size="wide"
    >
      <div className="ai-panel col" style={{ gap: 11 }}>
        <div className="spread">
          <div className="tabs" style={{ marginBottom: 0, flex: 1 }}>
            <button type="button" className={mode === 'scene' ? 'active' : ''} onClick={() => setMode('scene')}><Sparkles size={12} /> Create scene</button>
            <button type="button" className={mode === 'command' ? 'active' : ''} onClick={() => setMode('command')}><MessageSquare size={12} /> Edit project</button>
          </div>
          <span className="ai-provider" title={ai.baseUrl || undefined}>
            <span className={`dot ${ai.configured ? '' : 'off'}`} />
            {ai.configured ? `${ai.provider} · ${ai.model}` : 'built-in local planner'}
          </span>
        </div>

        {error ? <Alert kind="error">{error}</Alert> : null}

        {mode === 'scene' ? (
          <>
            <div className="field">
              <label>Describe the scene you want</label>
              <textarea
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Gold DJ intro, speakers pumping to the bass, slow camera push-in, chrome halo and dust particles"
                rows={3}
                onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') generate(); }}
              />
            </div>
            <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
              {PROMPT_IDEAS.map((idea) => (
                <button key={idea} type="button" className="chip" style={{ cursor: 'pointer', textAlign: 'left', height: 'auto', padding: '3px 6px' }} onClick={() => { setPrompt(idea); generate(idea); }}>
                  {idea.length > 46 ? `${idea.slice(0, 46)}…` : idea}
                </button>
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="tiny dim">The result is a real, fully editable project — no locked renders. Built-in planner works offline.</span>
              <button type="button" className="btn primary" disabled={busy} onClick={() => generate()}>
                {busy ? <Spinner small /> : <Zap />}Generate scene
              </button>
            </div>
            <PlanSummary plan={plan} />
            {plan ? (
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setPlan(null)}>Discard</button>
                <button type="button" className="btn primary" onClick={applyPlan}><Check />Apply to studio</button>
              </div>
            ) : null}
          </>
        ) : (
          <>
            <div className="field">
              <label>Editing command</label>
              <textarea
                value={command}
                onChange={(e) => setCommand(e.target.value)}
                placeholder="e.g. Make the selected title chrome and spin it 360° over the whole clip"
                rows={2}
                onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') runCommand(); }}
              />
            </div>
            <div className="row" style={{ gap: 5, flexWrap: 'wrap' }}>
              {COMMAND_IDEAS.map((idea) => (
                <button key={idea} type="button" className="chip" style={{ cursor: 'pointer', textAlign: 'left', height: 'auto', padding: '3px 6px' }} onClick={() => { setCommand(idea); runCommand(idea); }}>
                  {idea}
                </button>
              ))}
            </div>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="tiny dim">
                Target: <b style={{ color: 'var(--cyan)' }}>{selected?.name || (selectedId === '__camera' ? 'Scene camera' : 'none selected')}</b>
                {' · '}{project.objects.length} layers · playhead {time.toFixed(2)}s
              </span>
              <button type="button" className="btn primary" disabled={busy} onClick={() => runCommand()}>
                {busy ? <Spinner small /> : <Cpu />}Run command
              </button>
            </div>
            {result ? (
              <div className="ai-result col" style={{ gap: 6 }}>
                <div className="spread">
                  <b>{result.message || 'Edit applied'}</b>
                  <span className="chip cyan">{result.source || 'local'}</span>
                </div>
                <div className="tiny dim">{result.intents?.length || 0} scene change{(result.intents?.length || 0) === 1 ? '' : 's'} parsed</div>
                {result.intents?.length ? (
                  <div className="row" style={{ gap: 4, flexWrap: 'wrap' }}>
                    {result.intents.slice(0, 10).map((intent, i) => (
                      <span key={i} className="chip">{intent.type}{intent.path ? ` · ${intent.path}` : intent.object ? ` · ${intent.object}` : intent.name ? ` · ${intent.name}` : ''}</span>
                    ))}
                  </div>
                ) : null}
                {result.note ? <Alert kind="warn">{result.note}</Alert> : null}
              </div>
            ) : null}
            {result?.intents?.length ? (
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="button" className="btn" onClick={() => setResult(null)}>Discard</button>
                <button type="button" className="btn primary" onClick={applyResult}><Check />Apply changes</button>
              </div>
            ) : null}
          </>
        )}

        {history.length ? (
          <div className="col" style={{ gap: 3 }}>
            <span className="label">Session</span>
            {history.slice(0, 5).map((h, i) => (
              <div key={i} className="row tiny" style={{ gap: 6, color: h.role === 'user' ? 'var(--ink-2)' : 'var(--ink-4)' }}>
                <span style={{ width: 28, fontFamily: 'var(--mono)', fontSize: 8, color: 'var(--ink-4)' }}>{h.role === 'user' ? 'YOU' : 'AI'}</span>
                <span className="grow nowrap">{h.text}</span>
              </div>
            ))}
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
