import React, { useState } from 'react';
import { KeyRound, LogIn, ShieldCheck, UserPlus } from 'lucide-react';
import { useStore } from '../store.js';
import { Alert, Field, Modal, Spinner } from './ui.jsx';

export default function AuthModal() {
  const setModal = useStore((s) => s.setModal);
  const login = useStore((s) => s.login);
  const register = useStore((s) => s.register);
  const changePassword = useStore((s) => s.changePassword);
  const toast = useStore((s) => s.toast);
  const user = useStore((s) => s.user);

  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ username: '', password: '', displayName: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [mustChange, setMustChange] = useState(false);
  const [pass, setPass] = useState({ current: '', next: '', confirm: '' });

  const close = () => setModal('auth', false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const result = mode === 'login'
        ? await login(form.username.trim(), form.password)
        : await register(form.username.trim(), form.password, form.displayName.trim());
      if (result?.mustChangePassword) {
        setMustChange(true);
        setPass((p) => ({ ...p, current: form.password }));
      } else {
        toast(`Welcome, ${result.displayName || result.username}.`, 'success');
        close();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submitPassword = async (event) => {
    event.preventDefault();
    setError(null);
    if (pass.next !== pass.confirm) { setError('The new passwords do not match.'); return; }
    setBusy(true);
    try {
      await changePassword(pass.current, pass.next);
      toast('Password updated. Keep it safe.', 'success');
      close();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (mustChange || user?.mustChangePassword) {
    return (
      <Modal title="Secure your account" subtitle="A new password is required before you continue." icon={KeyRound} onClose={close} size="narrow">
        <form className="col" style={{ gap: 10 }} onSubmit={submitPassword}>
          {error ? <Alert kind="error">{error}</Alert> : null}
          {mustChange ? <Alert kind="warn">
            The first login of an administrator account must set a new password. The default password cannot be reused.
          </Alert> : null}
          <Field label="Current password">
            <input type="password" value={pass.current} onChange={(e) => setPass({ ...pass, current: e.target.value })} autoComplete="current-password" required />
          </Field>
          <Field label="New password" hint="At least 8 characters.">
            <input type="password" value={pass.next} onChange={(e) => setPass({ ...pass, next: e.target.value })} autoComplete="new-password" minLength={8} required />
          </Field>
          <Field label="Confirm new password">
            <input type="password" value={pass.confirm} onChange={(e) => setPass({ ...pass, confirm: e.target.value })} autoComplete="new-password" minLength={8} required />
          </Field>
          <button type="submit" className="btn primary block" disabled={busy}>
            {busy ? <Spinner small /> : <ShieldCheck />}Update password
          </button>
        </form>
      </Modal>
    );
  }

  return (
    <Modal
      title={mode === 'login' ? 'Sign in' : 'Create account'}
      subtitle={mode === 'login' ? 'Welcome back — you stay signed in on this device.' : 'Free account, no confirmation needed. Pick a display name to get started.'}
      icon={mode === 'login' ? LogIn : UserPlus}
      onClose={close}
      size="narrow"
    >
      <div className="tabs">
        <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(null); }}>Sign in</button>
        <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(null); }}>Register</button>
      </div>

      <form className="col" style={{ gap: 10 }} onSubmit={submit}>
        {error ? <Alert kind="error">{error}</Alert> : null}
        <Field label="Username" hint="Letters, numbers, dots and underscores.">
          <input value={form.username} onChange={(e) => set({ username: e.target.value })} autoComplete="username" required minLength={3} />
        </Field>
        {mode === 'register' ? (
          <Field label="Display name" hint="Shown on your projects, posts and profile.">
            <input value={form.displayName} onChange={(e) => set({ displayName: e.target.value })} maxLength={60} required placeholder="e.g. Alex Rivera" />
          </Field>
        ) : null}
        <Field label="Password" hint={mode === 'register' ? 'Minimum 8 characters.' : undefined}>
          <input type="password" value={form.password} onChange={(e) => set({ password: e.target.value })} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={8} />
        </Field>
        <button type="submit" className="btn primary block" disabled={busy}>
          {busy ? <Spinner small /> : mode === 'login' ? <LogIn /> : <UserPlus />}
          {mode === 'login' ? 'Sign in' : 'Create account'}
        </button>
        <div className="tiny dim">
          Accounts are optional for local work. Sign in to publish, comment, post and message. You stay signed in on this device for 30 days.
        </div>
      </form>
    </Modal>
  );
}
