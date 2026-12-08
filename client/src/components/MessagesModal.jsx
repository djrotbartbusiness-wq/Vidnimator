import React, { useCallback, useEffect, useRef, useState } from 'react';
import { LogIn, MessageSquare, Send } from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';
import { Empty, Modal, Spinner } from './ui.jsx';
import { Avatar, RankBadge } from './RankBadge.jsx';

function timeAgo(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default function MessagesModal() {
  const user = useStore((s) => s.user);
  const setModal = useStore((s) => s.setModal);
  const messageTarget = useStore((s) => s.messageTarget);
  const setUI = useStore((s) => s.setUI);
  const toast = useStore((s) => s.toast);
  const [conversations, setConversations] = useState(null);
  const [active, setActive] = useState(null);
  const [thread, setThread] = useState(null);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const scrollRef = useRef(null);

  const loadConversations = useCallback(async () => {
    try {
      const data = await api.get('/api/messages/conversations');
      setConversations(data.conversations || []);
      return data.conversations || [];
    } catch (err) {
      toast(err.message, 'error');
      return [];
    }
  }, [toast]);

  const openThread = useCallback(async (target) => {
    if (!target) return;
    const id = target.id || target.username;
    setActive(target.id ? target : { id: target.id, username: target.username, displayName: target.displayName });
    try {
      const data = await api.get(`/api/messages/${encodeURIComponent(id)}`);
      setThread(data);
      setActive(data.user);
      loadConversations();
    } catch (err) { toast(err.message, 'error'); }
  }, [loadConversations, toast]);

  useEffect(() => {
    if (!user) return;
    loadConversations();
    if (messageTarget) {
      openThread(messageTarget);
      setUI({ messageTarget: null });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  useEffect(() => {
    if (!active?.id) return undefined;
    const id = setInterval(() => {
      api.get(`/api/messages/${encodeURIComponent(active.id)}`)
        .then((data) => setThread(data))
        .catch(() => {});
      loadConversations();
    }, 6000);
    return () => clearInterval(id);
  }, [active?.id, loadConversations]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [thread?.messages?.length]);

  const send = async (event) => {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !active) return;
    setBusy(true);
    try {
      const result = await api.post(`/api/messages/${encodeURIComponent(active.id)}`, { body });
      setThread((prev) => prev ? { ...prev, messages: [...prev.messages, result.message] } : prev);
      setDraft('');
      loadConversations();
    } catch (err) { toast(err.message, 'error'); }
    finally { setBusy(false); }
  };

  if (!user) {
    return (
      <Modal title="Messages" subtitle="Direct messages between creators." icon={MessageSquare} onClose={() => setModal('messages', false)} size="narrow">
        <div className="col" style={{ gap: 12, alignItems: 'center', padding: '12px 0' }}>
          <MessageSquare size={26} style={{ color: 'var(--cyan)' }} />
          <p className="tiny" style={{ color: 'var(--ink-3)', textAlign: 'center', maxWidth: 300 }}>Sign in to message other creators. There are no friend requests — anyone signed in can say hello.</p>
          <button type="button" className="btn primary" onClick={() => { setModal('messages', false); setModal('auth', true); }}><LogIn />Sign in</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal title="Messages" subtitle="Conversations with other Vidnimator creators." icon={MessageSquare} onClose={() => setModal('messages', false)} size="wide" className="messages-modal">
      <div className="messages-layout">
        <div className="messages-list">
          {conversations === null ? (
            <div className="col" style={{ alignItems: 'center', padding: 24 }}><Spinner /></div>
          ) : conversations.length ? (
            conversations.map((conv) => (
              <button
                key={conv.user.id}
                type="button"
                className={`message-conv ${active?.id === conv.user.id ? 'active' : ''}`}
                onClick={() => openThread(conv.user)}
              >
                <Avatar author={conv.user} size={34} />
                <span className="grow" style={{ minWidth: 0, textAlign: 'left' }}>
                  <span className="row" style={{ gap: 5, alignItems: 'center' }}>
                    <b className="nowrap" style={{ fontSize: 11 }}>{conv.user.displayName}</b>
                    <RankBadge rank={conv.user.rank} compact />
                  </span>
                  <span className="tiny dim nowrap" style={{ display: 'block' }}>{conv.lastBody || 'Say hello…'}</span>
                </span>
                <span className="col" style={{ alignItems: 'flex-end', gap: 3, flex: 'none' }}>
                  <span className="tiny dim">{timeAgo(conv.lastAt)}</span>
                  {conv.unread ? <span className="unread-badge">{conv.unread}</span> : null}
                </span>
              </button>
            ))
          ) : (
            <Empty title="No conversations yet">Visit a creator's profile and tap Message to start one.</Empty>
          )}
        </div>

        <div className="messages-thread">
          {active ? (
            <>
              <div className="messages-thread-head">
                <a href={`#/u/${encodeURIComponent(active.username || '')}`}>
                  <Avatar author={active} size={30} />
                </a>
                <div className="grow" style={{ minWidth: 0 }}>
                  <b style={{ fontSize: 12 }}>{active.displayName}</b>
                  <div className="tiny dim">@{active.username}</div>
                </div>
                <RankBadge rank={active.rank} />
              </div>
              <div className="messages-body" ref={scrollRef}>
                {thread?.messages?.length ? thread.messages.map((m) => (
                  <div key={m.id} className={`message-bubble-row ${m.fromMe ? 'mine' : ''}`}>
                    <div className={`message-bubble ${m.fromMe ? 'mine' : ''}`}>
                      <p>{m.body}</p>
                      <span className="tiny dim">{timeAgo(m.createdAt)}</span>
                    </div>
                  </div>
                )) : (
                  <Empty title="Say hello" icon={MessageSquare}>Send the first message to {active.displayName}.</Empty>
                )}
              </div>
              <form className="messages-compose" onSubmit={send}>
                <input value={draft} onChange={(e) => setDraft(e.target.value.slice(0, 2000))} placeholder={`Message ${active.displayName}…`} maxLength={2000} />
                <button type="submit" className="btn primary" disabled={busy || !draft.trim()}>{busy ? <Spinner small /> : <Send />}Send</button>
              </form>
            </>
          ) : (
            <div className="messages-empty">
              <MessageSquare size={26} style={{ color: 'var(--cyan)' }} />
              <p className="tiny dim" style={{ maxWidth: 280, textAlign: 'center' }}>Pick a conversation, or message someone from their profile page.</p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}
