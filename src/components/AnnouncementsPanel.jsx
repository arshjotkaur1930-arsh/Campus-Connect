import React, { useEffect, useState } from 'react';
import { backendRequest } from '../services/backend.js';

export default function AnnouncementsPanel({ scope = 'campus', clubId = null, eventId = null, title = 'Campus announcements' }) {
  const [items, setItems] = useState([]); const [error, setError] = useState('');
  useEffect(() => {
    let alive = true;
    const load = async () => { try { const qs = new URLSearchParams(); if (clubId) qs.set('clubId', clubId); if (eventId) qs.set('eventId', eventId); const data = await backendRequest(`/announcements${qs.size ? `?${qs}` : ''}`); if (alive) { setItems((data.announcements || []).filter(a => scope === 'all' || a.scope === scope || (scope === 'campus' && a.scope === 'campus'))); setError(''); } } catch (e) { if (alive) { setItems([]); setError('Announcements will appear here when the database is connected and approved announcements exist.'); } } };
    load(); const timer = setInterval(load, 30000); return () => { alive = false; clearInterval(timer); };
  }, [scope, clubId, eventId]);
  return <section className="cc-announcements"><div className="cc-panel-heading"><div><p className="eyebrow">Official updates</p><h2>{title}</h2></div><span className="cc-live-label"><i /> Live</span></div>{error && !items.length ? <p className="cc-muted">{error}</p> : null}{!items.length && !error ? <p className="cc-muted">No published announcements yet.</p> : null}<div className="cc-announcement-list">{items.map(a => <article className={`cc-announcement priority-${a.priority}`} key={a.id}><div className="cc-announcement-top"><span className={`cc-priority priority-${a.priority}`}>{a.priority === 'urgent' ? 'Urgent' : a.priority === 'important' ? 'Important' : 'Update'}</span><time>{a.publishedAt ? new Date(a.publishedAt).toLocaleString() : ''}</time></div><h3>{a.title}</h3><p>{a.body}</p><small>{a.scope === 'club' ? a.clubName || 'Club announcement' : a.scope === 'event' ? a.eventTitle || 'Event update' : 'Campus announcement'} · {a.authorName || 'Campus Connect'}</small></article>)}</div></section>;
}
