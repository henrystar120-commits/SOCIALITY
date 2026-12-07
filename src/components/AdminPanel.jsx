'use client';
import { useEffect, useState } from 'react';
import { Activity, AlertTriangle, CheckCircle2, Search, Shield, Users, FileText, MessageSquare, Image as ImageIcon } from 'lucide-react';
import Avatar from './Avatar';

export default function AdminPanel({ currentUser }) {
  const [overview, setOverview] = useState(null);
  const [users, setUsers] = useState([]);
  const [reports, setReports] = useState([]);
  const [search, setSearch] = useState('');
  const [tab, setTab] = useState('overview');
  const [error, setError] = useState('');
  async function loadOverview() {
    const [a,b] = await Promise.all([fetch('/api/admin/overview'), fetch('/api/admin/reports')]);
    const data = await a.json(); const reportData = await b.json();
    if (!a.ok) throw new Error(data.error || 'Administration indisponible.');
    setOverview(data.summary); setReports(reportData.reports || []);
  }
  async function loadUsers(q = search) {
    const response = await fetch(`/api/admin/users?q=${encodeURIComponent(q)}`); const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Membres indisponibles.');
    setUsers(data.users || []);
  }
  useEffect(() => { loadOverview().catch((e) => setError(e.message)); loadUsers('').catch((e) => setError(e.message)); }, []);
  async function memberAction(id, action) {
    const response = await fetch(`/api/admin/users/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action }) });
    const data = await response.json(); if (!response.ok) return window.alert(data.error || 'Action impossible.');
    loadUsers(); loadOverview();
  }
  async function setMemberRole(id, role) {
    const response = await fetch(`/api/admin/users/${id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'set_role', role }) });
    const data = await response.json();
    if (!response.ok) { window.alert(data.error || 'Modification du rôle impossible.'); return; }
    loadUsers(); loadOverview();
  }
  async function reportAction(id, status) {
    const response = await fetch('/api/admin/reports', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, status }) });
    const data = await response.json(); if (!response.ok) return window.alert(data.error || 'Action impossible.');
    setReports((items) => items.map((item) => item.id === id ? { ...item, status } : item));
    loadOverview();
  }
  const metrics = overview ? [
    ['Membres', overview.users, Users], ['Publications', overview.posts, FileText], ['Messages', overview.messages, MessageSquare],
    ['Stories actives', overview.active_stories, ImageIcon], ['Commentaires', overview.comments, Activity], ['Signalements', overview.pending_reports, AlertTriangle],
  ] : [];
  return <section className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs font-semibold uppercase tracking-[.22em] text-sky-400">Centre de contrôle</p><h2 className="mt-1 text-2xl font-semibold text-white">Administration</h2><p className="mt-1 text-sm text-slate-500">Modération et santé de la communauté.</p></div><button onClick={() => { loadOverview().catch((e) => setError(e.message)); loadUsers(); }} className="rounded-xl border border-white/10 bg-white/5 px-4 py-2 text-sm text-slate-300 hover:bg-white/10">Actualiser</button></div>
    <div className="flex gap-2 border-b border-white/10 pb-2">{[['overview','Vue générale'],['members','Membres'],['reports','Signalements']].map(([key,label]) => <button key={key} onClick={() => setTab(key)} className={`rounded-xl px-4 py-2 text-sm ${tab===key?'bg-sky-500/15 text-sky-300':'text-slate-500 hover:bg-white/5'}`}>{label}</button>)}</div>
    {error && <p className="rounded-xl border border-red-500/20 bg-red-500/10 p-3 text-sm text-red-300">{error}</p>}
    {tab==='overview' && <><div className="grid grid-cols-2 gap-3 md:grid-cols-3">{metrics.map(([label,value,Icon]) => <div key={label} className="rounded-2xl border border-white/[0.07] bg-[#111318] p-4"><div className="flex items-center justify-between"><span className="text-xs text-slate-500">{label}</span><Icon size={16} className="text-sky-400" /></div><p className="mt-3 text-2xl font-semibold text-white">{value ?? '—'}</p></div>)}</div><div className="grid gap-4 md:grid-cols-2"><div className="rounded-2xl border border-white/[0.07] bg-[#111318] p-5"><h3 className="font-semibold text-white">Activité récente</h3><p className="mt-2 text-sm text-slate-500">Nouveaux membres sur 7 jours : {overview?.new_users_7d ?? '—'}</p><p className="mt-1 text-sm text-slate-500">Nouvelles publications sur 7 jours : {overview?.new_posts_7d ?? '—'}</p></div><div className="rounded-2xl border border-white/[0.07] bg-[#111318] p-5"><h3 className="font-semibold text-white">État de la plateforme</h3><p className="mt-2 flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 size={15} /> Base de données interrogée</p><p className="mt-1 text-sm text-slate-500">{overview?.active_users ?? '—'} comptes actifs</p></div></div></>}
    {tab==='members' && <div className="rounded-2xl border border-white/[0.07] bg-[#111318] p-4"><form onSubmit={(e) => { e.preventDefault(); loadUsers().catch((err) => setError(err.message)); }} className="mb-4 flex gap-2"><div className="relative flex-1"><Search size={16} className="absolute left-3 top-3 text-slate-600" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Chercher un membre…" className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-9 pr-3 text-sm text-white outline-none focus:border-sky-500/40" /></div><button className="rounded-xl bg-sky-500 px-4 text-sm font-semibold text-white">Chercher</button></form><div className="space-y-2">{users.map((member) => <div key={member.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.025] p-3"><Avatar user={member} size="sm" /><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-white">{member.display_name || member.username}</p><p className="text-xs text-slate-500">@{member.username} · {member.role} · {member.status}</p></div>{currentUser?.role==='admin' && <select aria-label={`Rôle de ${member.username}`} value={member.role} onChange={(event)=>setMemberRole(member.id,event.target.value)} className="rounded-lg border border-white/10 bg-[#171a21] px-2 py-1.5 text-xs text-slate-300"><option value="user">Membre</option><option value="moderator">Modérateur</option><option value="admin">Administrateur</option></select>}{member.status==='active' ? <button onClick={() => memberAction(member.id,'suspend')} className="rounded-lg border border-red-500/20 px-3 py-1.5 text-xs text-red-300">Suspendre</button> : <button onClick={() => memberAction(member.id,'activate')} className="rounded-lg border border-emerald-500/20 px-3 py-1.5 text-xs text-emerald-300">Réactiver</button>}</div>)}</div></div>}
    {tab==='reports' && <div className="space-y-3">{reports.map((report) => <div key={report.id} className="rounded-2xl border border-white/[0.07] bg-[#111318] p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="text-sm font-semibold text-white">{report.target_type} · {report.reason}</p><p className="mt-1 text-xs text-slate-500">Signalé par @{report.reporter_username} · {new Date(report.created_at).toLocaleString('fr-FR')}</p>{report.details && <p className="mt-2 text-sm text-slate-400">{report.details}</p>}</div><span className="rounded-full bg-white/5 px-3 py-1 text-xs text-slate-400">{report.status}</span></div><div className="mt-3 flex flex-wrap gap-2">{['reviewed','resolved','dismissed'].map((status) => <button key={status} onClick={() => reportAction(report.id,status)} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 hover:bg-white/5">{status==='reviewed'?'Examiner':status==='resolved'?'Résoudre':'Rejeter'}</button>)}</div></div>)}{!reports.length && <div className="rounded-2xl border border-white/[0.07] bg-[#111318] p-8 text-center text-sm text-slate-500">Aucun signalement.</div>}</div>}
  </section>;
}
