import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, X } from 'lucide-react';

export function Field({ label, children, hint, className = '' }) {
  return (
    <div className={`field ${className}`}>
      {label ? <label>{label}</label> : null}
      {children}
      {hint ? <div className="tiny dim">{hint}</div> : null}
    </div>
  );
}

export function NumberInput({ value, onChange, step = 1, min, max, className = '', disabled = false }) {
  const [draft, setDraft] = useState(value);
  useEffect(() => { setDraft(value); }, [value]);
  const commit = (raw) => {
    let num = Number(raw);
    if (!Number.isFinite(num)) { setDraft(value); return; }
    if (min !== undefined) num = Math.max(min, num);
    if (max !== undefined) num = Math.min(max, num);
    setDraft(num);
    if (num !== value) onChange(num);
  };
  return (
    <input
      type="number"
      className={className}
      value={draft ?? ''}
      step={step}
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={(e) => commit(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { commit(e.currentTarget.value); e.currentTarget.blur(); }
        if (e.key === 'Escape') { setDraft(value); e.currentTarget.blur(); }
      }}
    />
  );
}

export function Slider({ value, onChange, min = 0, max = 1, step = 0.01, label, showNumber = true, percent = false }) {
  const num = Number(value) || 0;
  const span = Math.max(1e-9, (Number(max) || 1) - (Number(min) || 0));
  const display = percent ? Math.round(((num - (Number(min) || 0)) / span) * 100) : num;
  const fromPercent = (v) => (Number(min) || 0) + (Number(v) / 100) * span;
  return (
    <div className="slider-row">
      <input type="range" min={min} max={max} step={step} value={num} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} />
      {showNumber ? <NumberInput value={display} step={percent ? 1 : step} min={percent ? 0 : min} max={percent ? 100 : max} onChange={percent ? fromPercent : onChange} /> : null}
    </div>
  );
}

export function Vec3({ label, value = [0, 0, 0], onChange, step = 0.1, unit = '' }) {
  const safe = [Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0];
  return (
    <div className="field">
      {label ? <label>{label}{unit ? ` (${unit})` : ''}</label> : null}
      <div className="vec">
        {['X', 'Y', 'Z'].map((axis, i) => (
          <div className="axis" key={axis}>
            <span>{axis}</span>
            <NumberInput
              value={safe[i]}
              step={step}
              onChange={(v) => {
                const next = [...safe];
                next[i] = v;
                onChange(next);
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }) {
  return (
    <div className="spread">
      <span className="small" style={{ color: 'var(--ink-2)' }}>{label}{hint ? <span className="tiny dim"> · {hint}</span> : null}</span>
      <button type="button" className={`switch ${checked ? 'on' : ''}`} onClick={() => onChange(!checked)} aria-label={label} aria-pressed={!!checked} />
    </div>
  );
}

export function ColorField({ label, value = '#ffffff', onChange }) {
  const safe = /^#[0-9a-f]{6}$/i.test(value) ? value : '#ffffff';
  return (
    <div className="field">
      {label ? <label>{label}</label> : null}
      <div className="color-row">
        <input type="color" value={safe} onChange={(e) => onChange(e.target.value)} aria-label={label || 'Color'} />
        <input
          type="text"
          className="color-hex"
          value={value || ''}
          onChange={(e) => {
            const v = e.target.value;
            if (/^#[0-9a-f]{0,6}$/i.test(v)) onChange(v.length === 7 ? v : v);
          }}
          spellCheck={false}
        />
      </div>
    </div>
  );
}

export function Select({ label, value, onChange, options = [], className = '', disabled = false }) {
  return (
    <div className={`field ${className}`}>
      {label ? <label>{label}</label> : null}
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
        {options.map((opt) => (
          typeof opt === 'string'
            ? <option key={opt} value={opt}>{opt}</option>
            : <option key={opt.value} value={opt.value}>{opt.label}</option>
        ))}
      </select>
    </div>
  );
}

export function Section({ title, children, defaultOpen = true, actions = null }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="insp-section">
      <button type="button" className={`insp-section-head ${open ? '' : 'collapsed'}`} onClick={() => setOpen(!open)}>
        <span>{title}</span>
        <span className="row" style={{ gap: 4 }}>
          {actions}
          <ChevronDown />
        </span>
      </button>
      {open ? <div className="insp-section-body">{children}</div> : null}
    </div>
  );
}

export function Modal({ title, subtitle, icon: Icon, onClose, children, footer = null, size = '', hideClose = false, className = '' }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape' && onClose && !hideClose) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, hideClose]);
  // Portal to <body> so fixed centering is relative to the viewport even
  // inside animated/transformed page containers.
  return createPortal(
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget && onClose && !hideClose) onClose(); }}>
      <div className={`modal ${size} ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal-head">
          {Icon ? <span className="mico"><Icon /></span> : null}
          <div>
            <h2>{title}</h2>
            {subtitle ? <p>{subtitle}</p> : null}
          </div>
          {!hideClose ? <button type="button" className="iconbtn modal-close" onClick={onClose} aria-label="Close"><X /></button> : null}
        </div>
        <div className="modal-body">{children}</div>
        {footer ? <div className="modal-foot">{footer}</div> : null}
      </div>
    </div>,
    document.body,
  );
}

export function Alert({ kind = 'info', children, icon: Icon = null }) {
  return <div className={`alert ${kind}`}>{Icon ? <Icon /> : null}<div>{children}</div></div>;
}

export function Spinner({ small = false }) {
  return <span className={`spinner ${small ? 'sm' : ''}`} />;
}

export function Empty({ title, children }) {
  return (
    <div className="empty">
      {title ? <div style={{ color: 'var(--ink-3)', marginBottom: 4 }}>{title}</div> : null}
      {children}
    </div>
  );
}

export function Segmented({ value, onChange, options = [] }) {
  return (
    <div className="seg">
      {options.map((opt) => (
        <button key={opt.value} type="button" className={value === opt.value ? 'active' : ''} onClick={() => onChange(opt.value)}>
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export function useOutsideClick(ref, handler) {
  useEffect(() => {
    const listener = (event) => {
      if (!ref.current || ref.current.contains(event.target)) return;
      handler(event);
    };
    document.addEventListener('mousedown', listener);
    return () => document.removeEventListener('mousedown', listener);
  }, [ref, handler]);
}

export function useInterval(fn, ms) {
  const saved = useRef(fn);
  useEffect(() => { saved.current = fn; }, [fn]);
  useEffect(() => {
    if (!ms) return undefined;
    const id = setInterval(() => saved.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}
