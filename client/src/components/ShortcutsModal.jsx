import React from 'react';
import { Keyboard, RotateCcw, Settings } from 'lucide-react';
import { useStore } from '../store.js';
import { KEYBINDING_ACTIONS, formatBinding } from '../lib/keybindings.js';
import { Modal } from './ui.jsx';

export default function ShortcutsModal() {
  const setModal = useStore((s) => s.setModal);
  const keybindings = useStore((s) => s.keybindings);
  const resetAllKeybindings = useStore((s) => s.resetAllKeybindings);
  const toast = useStore((s) => s.toast);

  const groups = ['Playback', 'Editing', 'Viewport', 'Project'];

  return (
    <Modal
      title="Keyboard shortcuts"
      subtitle="Every action here is wired to the studio. Edit them in Settings → Keyboard."
      icon={Keyboard}
      onClose={() => setModal('shortcuts', false)}
      size="wide"
      footer={(
        <>
          <button type="button" className="btn sm left" onClick={() => { setModal('shortcuts', false); setModal('settings', true); }}><Settings />Edit shortcuts</button>
          <button type="button" className="btn sm" onClick={() => { resetAllKeybindings(); toast('All shortcuts reset to defaults.', 'success'); }}><RotateCcw />Reset all</button>
          <button type="button" className="btn" onClick={() => setModal('shortcuts', false)}>Close</button>
        </>
      )}
    >
      <div className="shortcuts-grid">
        {groups.map((group) => (
          <div key={group} className="col" style={{ gap: 2 }}>
            <span className="label" style={{ marginBottom: 4 }}>{group}</span>
            {KEYBINDING_ACTIONS.filter(([, , cat]) => cat === group).map(([id, label]) => (
              <div key={id} className="shortcut-row">
                <span>{label}</span>
                <kbd>{formatBinding(keybindings?.[id])}</kbd>
              </div>
            ))}
          </div>
        ))}
        <div className="col" style={{ gap: 2 }}>
          <span className="label" style={{ marginBottom: 4 }}>Viewport & mouse</span>
          {[
            ['Middle-drag', 'Orbit the 3D view camera'],
            ['Right-drag', 'Pan camera'],
            ['Wheel', 'Zoom'],
            ['Ctrl + [ / ]', 'Move layer down / up'],
            ['Ctrl + Shift + Z', 'Redo'],
            ['Backspace', 'Delete selection (fallback)'],
            ['Double-click', 'Focus layer / edit key curve'],
            ['Shift + click', 'Multi-select layers or keyframes'],
          ].map(([keys, label]) => (
            <div key={label} className="shortcut-row"><span>{label}</span><kbd>{keys}</kbd></div>
          ))}
        </div>
      </div>
      <div className="tiny dim" style={{ marginTop: 12 }}>
        Timeline keyframes: drag to move, Shift-click to add to a multi-selection, right-click for easing and copy/delete, double-click to open the curve editor. Shift + ←/→ steps ten frames.
      </div>
    </Modal>
  );
}
