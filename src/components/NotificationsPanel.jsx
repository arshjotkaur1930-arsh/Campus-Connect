import React, { useCallback, useEffect, useState } from 'react';
import { backendRequest } from '../services/backend.js';
export default function NotificationsPanel() {
 const [items,setItems]=useState([]); const [error,setError]=useState('');
 const load=useCallback(async()=>{try{const data=await backendRequest('/notifications');setItems(data.notifications||[]);setError('');}catch(e){setItems([]);setError('Sign in through the database-backed login to load your saved notifications.');}},[]);
 useEffect(()=>{load();const t=setInterval(load,15000);return()=>clearInterval(t);},[load]);
 const markRead=async id=>{try{await backendRequest(`/notifications/${id}/read`,{method:'PATCH',body:{}});await load();}catch(e){setError(e.message);}};
 return <section className="cc-admin-db cc-notifications"><div className="cc-panel-heading"><div><p className="eyebrow">Personal updates</p><h2>My notifications</h2></div><span className="cc-live-label"><i/>Auto-refresh</span></div>{error&&<p className="cc-muted">{error}</p>}{items.map(n=><article className={`cc-notification-row ${n.isRead?'is-read':''}`} key={n.id}><div><strong>{n.title}</strong><p>{n.message}</p><small>{new Date(n.createdAt).toLocaleString()}</small></div>{!n.isRead&&<button className="btn btn-ghost btn-sm" onClick={()=>markRead(n.id)}>Mark read</button>}</article>)}{!items.length&&!error&&<p className="cc-muted">No notifications yet. Approved event or club updates will appear here.</p>}</section>;
}
