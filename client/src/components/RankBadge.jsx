import React, { useEffect, useState } from 'react';
import { BadgeCheck, Crown, Medal } from 'lucide-react';
import { useStore } from '../store.js';
import { api } from '../lib/api.js';

// Small rank/title chip shown next to usernames (posts, comments, profiles).
export function RankBadge({ rank, isAdmin, compact = false }) {
  if (!rank && !isAdmin) return null;
  const label = rank?.label || (isAdmin ? 'Admin · Developer' : 'Novice');
  const level = rank?.level ?? (isAdmin ? 7 : 0);
  const Icon = level >= 7 ? Crown : level >= 4 ? BadgeCheck : Medal;
  return (
    <span className={`rank-badge lvl-${Math.min(7, Math.max(0, level))}`} title={rank?.score ? `Creator score ${rank.score}` : label}>
      <Icon size={9} />{compact ? label.split('·')[0].trim() : label}
    </span>
  );
}

export function Avatar({ author, size = 26, className = '' }) {
  const name = author?.displayName || author?.username || author?.name || '?';
  const url = author?.avatarUrl || author?.avatar_url || null;
  const style = { width: size, height: size, fontSize: Math.round(size * 0.42) };
  if (url) {
    return <span className={`avatar-img ${className}`} style={{ ...style, backgroundImage: `url(${url})` }} aria-label={name} />;
  }
  return (
    <span className={`avatar-img avatar-initial ${className}`} style={style} aria-label={name}>
      {String(name).slice(0, 1).toUpperCase()}
    </span>
  );
}

export function useUnreadMessages() {
  const user = useStore((s) => s.user);
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    if (!user) { setUnread(0); return undefined; }
    let cancelled = false;
    const load = () => {
      api.get('/api/messages/unread')
        .then((d) => { if (!cancelled) setUnread(d.unread || 0); })
        .catch(() => {});
    };
    load();
    const id = setInterval(load, 30000);
    return () => { cancelled = true; clearInterval(id); };
  }, [user]);
  return unread;
}
