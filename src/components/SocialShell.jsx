'use client';
import { useEffect, useRef, useState } from 'react';
import { Bell, Compass, Home, MessageCircle, Search, Settings, Shield, LogOut, Plus, RefreshCw, UserRound, X, Check, Sparkles, ChevronDown, LockKeyhole } from 'lucide-react';
import Avatar from './Avatar';
import PostCard from './PostCard';
import StoryRail from './StoryRail';
import MessageCenter from './MessageCenter';
import AdminPanel from './AdminPanel';
import { uploadMedia } from '../lib/client-upload';

const NAV = [
  { id: 'feed', label: 'Fil d’actualité', icon: Home },
  { id: 'discover', label: 'Découvrir', icon: Compass },
  { id: 'messages', label: 'Messages', icon: MessageCircle },
  { id: 'profile', label: 'Mon profil', icon: UserRound },
];

function AuthScreen({ onAuth }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ login: '', password: '', username: '', email: '', displayName: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event) {
    event.preventDefault(); setError(''); setBusy(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body = mode === 'login' ? { login: form.login, password: form.password } : { username: form.username, email: form.email, password: form.password, displayName: form.displayName };
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Authentification impossible.');
      onAuth(data.user);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <main className="auth-shell flex min-h-screen items-center justify-center overflow-hidden px-4 py-10">
    <div className="auth-orb auth-orb-one" /><div className="auth-orb auth-orb-two" />
    <div className="relative z-10 grid w-full max-w-5xl overflow-hidden rounded-[34px] border border-white/10 bg-[#0e1118]/90 shadow-[0_35px_120px_rgba(0,0,0,.55)] backdrop-blur-2xl md:grid-cols-[1.05fr_.95fr]">
      <div className="hidden flex-col justify-between border-r border-white/[0.07] p-10 md:flex"><div><div className="mb-12 flex items-center gap-3"><div className="brand-mark">S</div><span className="text-lg font-semibold tracking-tight text-white">SOCIALITY</span></div><p className="mb-4 text-xs font-semibold uppercase tracking-[.3em] text-sky-400">More than social. It’s your world.</p><h1 className="max-w-md text-5xl font-semibold leading-[1.1] tracking-tight text-white">Un espace qui rassemble <span className="text-sky-400">tes idées.</span></h1><p className="mt-6 max-w-sm text-sm leading-7 text-slate-400">Partage tes moments, découvre de nouvelles perspectives et reste proche des personnes qui comptent.</p></div><div className="flex items-center gap-2 text-xs text-slate-600"><span className="h-2 w-2 rounded-full bg-emerald-400" /> Une communauté, un univers.</div></div>
      <div className="p-6 sm:p-10"><div className="mb-8 flex items-center gap-3 md:hidden"><div className="brand-mark">S</div><span className="font-semibold text-white">SOCIALITY</span></div><p className="text-xs font-semibold uppercase tracking-[.25em] text-sky-400">Bienvenue</p><h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">{mode === 'login' ? 'Content de te revoir.' : 'Crée ton espace.'}</h2><p className="mt-2 text-sm text-slate-500">{mode === 'login' ? 'Connecte-toi pour retrouver ton univers.' : 'Quelques informations et tu nous rejoins.'}</p>
        <div className="mt-8 flex rounded-xl border border-white/[0.07] bg-black/20 p-1"><button onClick={() => { setMode('login'); setError(''); }} className={`flex-1 rounded-lg py-2.5 text-sm ${mode==='login'?'bg-white/10 text-white shadow':'text-slate-500'}`}>Connexion</button><button onClick={() => { setMode('register'); setError(''); }} className={`flex-1 rounded-lg py-2.5 text-sm ${mode==='register'?'bg-white/10 text-white shadow':'text-slate-500'}`}>Inscription</button></div>
        <form onSubmit={submit} className="mt-6 space-y-3">
          {mode==='register' ? <><input className="auth-input" placeholder="Nom affiché" value={form.displayName} onChange={(e)=>setForm({...form,displayName:e.target.value})} maxLength={80} required /><input className="auth-input" placeholder="Nom d’utilisateur" value={form.username} onChange={(e)=>setForm({...form,username:e.target.value})} minLength={3} maxLength={30} pattern="[A-Za-z0-9_]+" required /><input className="auth-input" type="email" placeholder="Adresse e-mail" value={form.email} onChange={(e)=>setForm({...form,email:e.target.value})} required /></> : <input className="auth-input" placeholder="E-mail ou nom d’utilisateur" value={form.login} onChange={(e)=>setForm({...form,login:e.target.value})} required />}
          <input className="auth-input" type="password" placeholder="Mot de passe" value={form.password} onChange={(e)=>setForm({...form,password:e.target.value})} minLength={mode==='register'?8:1} required />
          {error && <p className="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p>}
          <button disabled={busy} className="primary-button w-full">{busy ? 'Connexion…' : mode==='login' ? 'Se connecter' : 'Créer mon compte'}</button>
        </form>
        <p className="mt-6 text-center text-[11px] text-slate-600">Tes informations restent protégées par ton compte.</p>
      </div>
    </div>
  </main>;
}

function Composer({ currentUser, onCreated }) {
  const fileRef = useRef(null);
  const [content, setContent] = useState('');
  const [files, setFiles] = useState([]);
  const [visibility, setVisibility] = useState('public');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event) {
    event.preventDefault(); if ((!content.trim() && !files.length) || busy) return;
    setBusy(true); setError('');
    try {
      const mediaAssetIds = [];
      for (const selectedFile of files) {
        const media = await uploadMedia(selectedFile, 'post');
        mediaAssetIds.push(media.id);
      }
      const response = await fetch('/api/posts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content, visibility, mediaAssetIds }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Publication impossible.');
      setContent(''); setFiles([]); if (fileRef.current) fileRef.current.value = ''; onCreated?.(data.post);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  return <form onSubmit={submit} className="social-card rounded-3xl border border-white/[0.07] bg-[#111318] p-4 sm:p-5"><div className="flex gap-3"><Avatar user={currentUser} /><textarea value={content} onChange={(e)=>setContent(e.target.value)} rows={3} maxLength={5000} placeholder="Quoi de neuf dans ton univers ?" className="min-h-[86px] flex-1 resize-y bg-transparent pt-2 text-sm leading-6 text-white outline-none placeholder:text-slate-600" /></div>
    {files.length>0 && <div className="ml-14 mt-2 flex flex-wrap gap-2">{files.map((selectedFile,index)=><div key={`${selectedFile.name}-${selectedFile.lastModified}-${index}`} className="flex max-w-full items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs text-slate-300"><span className="max-w-48 truncate">{selectedFile.name}</span><button type="button" onClick={()=>setFiles((items)=>items.filter((_,itemIndex)=>itemIndex!==index))} className="text-slate-500 hover:text-white" aria-label="Retirer ce fichier"><X size={14}/></button></div>)}</div>}
    {error && <p className="ml-14 mt-2 text-xs text-red-300">{error}</p>}
    <div className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3"><div className="flex flex-wrap items-center gap-2"><button type="button" onClick={()=>fileRef.current?.click()} className="flex items-center gap-2 rounded-xl px-3 py-2 text-xs text-slate-400 hover:bg-white/5 hover:text-sky-300"><Plus size={15}/> Photo / vidéo</button><select value={visibility} onChange={(e)=>setVisibility(e.target.value)} className="rounded-xl border border-white/10 bg-[#171a21] px-3 py-2 text-xs text-slate-400 outline-none"><option value="public">Public</option><option value="followers">Abonnés</option><option value="private">Moi uniquement</option></select><input ref={fileRef} type="file" multiple accept="image/jpeg,image/png,image/webp,image/avif,image/gif,video/mp4,video/webm" className="hidden" onChange={(e)=>{const incoming=Array.from(e.target.files||[]);setFiles((items)=>[...items,...incoming].slice(0,10));e.target.value='';}}/></div><button disabled={busy||(!content.trim()&&!files.length)} className="rounded-xl bg-sky-500 px-5 py-2.5 text-xs font-semibold text-white shadow-lg shadow-sky-500/15 transition hover:bg-sky-400 disabled:opacity-40">{busy?'Publication…':'Publier'}</button></div>
  </form>;
}

export default function SocialShell() {
  const [user, setUser] = useState(null);
  const [booting, setBooting] = useState(true);
  const [tab, setTab] = useState('feed');
  const [posts, setPosts] = useState([]);
  const [stories, setStories] = useState([]);
  const [loadingFeed, setLoadingFeed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedCursor, setFeedCursor] = useState(null);
  const [hasMore, setHasMore] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [unread, setUnread] = useState(0);
  const [showNotifications, setShowNotifications] = useState(false);
  const [search, setSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [profile, setProfile] = useState(null);
  const [profilePosts, setProfilePosts] = useState([]);
  const [followRequests, setFollowRequests] = useState([]);
  const [profileEdit, setProfileEdit] = useState(false);
  const [profileForm, setProfileForm] = useState({ displayName:'',bio:'',website:'',location:'',isPrivate:false });
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMediaIds, setProfileMediaIds] = useState({ avatarAssetId:'', coverAssetId:'' });
  const avatarInputRef = useRef(null);
  const coverInputRef = useRef(null);
  const [searchBusy, setSearchBusy] = useState(false);
  const [flash, setFlash] = useState('');
  const [feedError, setFeedError] = useState('');

  useEffect(() => {
    fetch('/api/auth/me').then((r)=>r.json()).then((data)=>{ if(data.ok) setUser(data.user); }).catch(()=>{}).finally(()=>setBooting(false));
  }, []);

  async function loadFeed() {
    if (!user) return; setLoadingFeed(true); setFeedError(''); setFeedCursor(null); setHasMore(false);
    try {
      const [feedRes, storyRes] = await Promise.all([fetch('/api/feed?limit=20'),fetch('/api/stories')]);
      const feedData = await feedRes.json(); const storyData = await storyRes.json();
      if (!feedRes.ok) throw new Error(feedData.error || 'Fil indisponible.');
      setPosts(feedData.posts || []); setFeedCursor(feedData.nextCursor || null); setHasMore(!!feedData.hasMore); setStories(storyData.stories || []);
    } catch(e) { setFeedError(e.message); } finally { setLoadingFeed(false); }
  }
  async function loadMoreFeed() {
    if (!feedCursor || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ limit: '20', before: feedCursor.createdAt, beforeId: feedCursor.id });
      const response = await fetch(`/api/feed?${params.toString()}`); const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Impossible de charger la suite du fil.');
      setPosts((current) => { const known = new Set(current.map((post) => post.id)); return [...current, ...(data.posts || []).filter((post) => !known.has(post.id))]; });
      setFeedCursor(data.nextCursor || null); setHasMore(!!data.hasMore);
    } catch (error) { setFlash(error.message); } finally { setLoadingMore(false); }
  }
  async function loadNotifications() {
    const response = await fetch('/api/notifications'); const data = await response.json();
    if (response.ok) { setNotifications(data.notifications || []); setUnread(data.unreadCount || 0); }
  }
  useEffect(() => { if(user){ loadFeed(); loadNotifications(); } }, [user]);
  useEffect(() => { if(!user) return; const timer=setInterval(()=>{loadNotifications();},45000); return ()=>clearInterval(timer); },[user]);
  useEffect(() => { if(flash){const timer=setTimeout(()=>setFlash(''),3500);return ()=>clearTimeout(timer);} },[flash]);

  async function reactPost(id) {
    const previous = posts.find((p)=>p.id===id) || profilePosts.find((p)=>p.id===id);
    if (!previous) return;
    const optimistic = (item) => item.id===id ? { ...item, likedByMe: !item.likedByMe, likesCount: Math.max(0, item.likesCount + (item.likedByMe ? -1 : 1)) } : item;
    setPosts((items)=>items.map(optimistic)); setProfilePosts((items)=>items.map(optimistic));
    try {
      const response = await fetch(`/api/posts/${id}/reaction`, { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({type:'like'}) });
      const data = await response.json(); if(!response.ok) throw new Error(data.error||'Réaction impossible.');
      const sync = (item) => item.id===id ? { ...item, likedByMe:data.liked, likesCount:data.likesCount } : item;
      setPosts((items)=>items.map(sync)); setProfilePosts((items)=>items.map(sync));
    } catch(e) {
      const restore = (item) => item.id===id ? previous : item;
      setPosts((items)=>items.map(restore)); setProfilePosts((items)=>items.map(restore)); setFlash(e.message);
    }
  }
  async function deletePost(id) {
    if(!window.confirm('Supprimer cette publication ?')) return;
    const response=await fetch(`/api/posts/${id}`,{method:'DELETE'}); const data=await response.json();
    if(!response.ok) return setFlash(data.error||'Suppression impossible.');
    setPosts((items)=>items.filter((p)=>p.id!==id)); setProfilePosts((items)=>items.filter((p)=>p.id!==id));
  }
  async function searchMembers(value) {
    setSearch(value); if(value.trim().length<2){setSearchResults([]);return;} setSearchBusy(true);
    try {const response=await fetch(`/api/users/search?q=${encodeURIComponent(value)}`);const data=await response.json();setSearchResults(data.users||[]);} finally {setSearchBusy(false);}
  }
  async function openProfile(username) {
    setSearchResults([]);setSearch('');setTab('profile');
    try {const response=await fetch(`/api/users/${encodeURIComponent(username)}`);const data=await response.json();if(!response.ok)throw new Error(data.error||'Profil indisponible.');setProfile(data.profile);setProfilePosts(data.posts||[]);setProfileForm({displayName:data.profile.display_name||'',bio:data.profile.bio||'',website:data.profile.website||'',location:data.profile.location||'',isPrivate:!!data.profile.is_private});setProfileEdit(false);setProfileMediaIds({avatarAssetId:'',coverAssetId:''});} catch(e){setFlash(e.message);}
  }
  async function loadOwnProfile() {
    if (!user?.username) return;
    await openProfile(user.username);
    try { const response = await fetch('/api/follows?mode=requests'); const data = await response.json(); if (response.ok) setFollowRequests(data.requests || []); }
    catch { setFollowRequests([]); }
  }
  async function respondFollowRequest(requestId, action) {
    const response = await fetch('/api/follows', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ requestId, action }) });
    const data = await response.json();
    if (!response.ok) { setFlash(data.error || 'Traitement impossible.'); return; }
    setFollowRequests((items) => items.filter((item) => item.id !== requestId));
    setFlash(action === 'accept' ? 'Demande acceptée.' : 'Demande refusée.');
  }
  async function uploadProfileImage(file,purpose) {
    if(!file)return;setProfileBusy(true);
    try {const media=await uploadMedia(file,purpose);setProfileMediaIds((old)=>({...old,[purpose==='avatar'?'avatarAssetId':'coverAssetId']:media.id}));setFlash(purpose==='avatar'?'Photo de profil chargée.':'Image de couverture chargée.');}
    catch(e){setFlash(e.message);}finally{setProfileBusy(false);}
  }
  async function saveProfile(event) {
    event.preventDefault();setProfileBusy(true);
    try {const response=await fetch('/api/profile',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({...profileForm,...profileMediaIds})});const data=await response.json();if(!response.ok)throw new Error(data.error||'Modification impossible.');setUser((old)=>({...old,displayName:data.user.display_name,avatarUrl:data.user.avatar_url}));setProfile((old)=>({...old,...data.user}));setProfileMediaIds({avatarAssetId:'',coverAssetId:''});setProfileEdit(false);setFlash('Profil mis à jour.');}catch(e){setFlash(e.message);}finally{setProfileBusy(false);}
  }
  async function followProfile() {
    const wasFollowing = !!profile.followed_by_me;
    const wasPending = !!profile.request_pending;
    const response = await fetch(`/api/users/${profile.id}/follow`, { method: wasFollowing || wasPending ? 'DELETE' : 'POST' });
    const data = await response.json();
    if (!response.ok) return setFlash(data.error || 'Action impossible.');
    if (wasFollowing || wasPending) {
      setProfile((old) => ({ ...old, followed_by_me: false, request_pending: false, followers_count: Math.max(0, Number(old.followers_count || 0) - (wasFollowing ? 1 : 0)) }));
      setFlash(wasFollowing ? 'Abonnement supprimé.' : 'Demande annulée.');
    } else {
      setProfile((old) => ({ ...old, followed_by_me: !!data.following, request_pending: !!data.requested, followers_count: Number(old.followers_count || 0) + (data.following ? 1 : 0) }));
      setFlash(data.requested ? 'Demande envoyée.' : 'Abonnement ajouté.');
    }
  }
  async function openNotifications() {
    setShowNotifications((value)=>!value); await loadNotifications();
    await fetch('/api/notifications',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'read_all'})});
    setUnread(0);
  }
  async function logout() { await fetch('/api/auth/logout',{method:'POST'});setUser(null);setPosts([]);setStories([]);setTab('feed'); }

  if(booting) return <div className="flex min-h-screen items-center justify-center bg-[#090b10]"><div className="h-8 w-8 animate-spin rounded-full border-2 border-sky-500 border-t-transparent"/></div>;
  if(!user) return <AuthScreen onAuth={setUser}/>;

  return <div className="social-app min-h-screen bg-[#090b10] text-slate-100">
    <header className="sticky top-0 z-50 border-b border-white/[0.06] bg-[#0b0e14]/85 backdrop-blur-2xl"><div className="mx-auto flex h-[72px] max-w-[1440px] items-center gap-5 px-4 sm:px-6">
      <button onClick={()=>setTab('feed')} className="flex shrink-0 items-center gap-3"><div className="brand-mark">S</div><span className="hidden text-base font-semibold tracking-[.12em] text-white sm:block">SOCIALITY</span></button>
      <div className="relative mx-auto hidden w-full max-w-[440px] md:block"><Search size={17} className="absolute left-4 top-3.5 text-slate-600"/><input value={search} onChange={(e)=>searchMembers(e.target.value)} placeholder="Rechercher des personnes…" className="w-full rounded-2xl border border-white/[0.07] bg-white/[0.035] py-3 pl-11 pr-4 text-sm text-white outline-none transition focus:border-sky-500/40"/>{(searchResults.length>0||searchBusy)&&<div className="absolute left-0 right-0 top-14 z-50 rounded-2xl border border-white/10 bg-[#161a22] p-2 shadow-2xl">{searchBusy&&<p className="p-3 text-xs text-slate-500">Recherche…</p>}{searchResults.map((member)=><button key={member.id} onClick={()=>openProfile(member.username)} className="flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-white/5"><Avatar user={member} size="sm"/><span className="min-w-0"><span className="block text-sm font-medium text-white">{member.display_name||member.username}</span><span className="text-xs text-slate-500">@{member.username}</span></span></button>)}</div>}</div>
      <div className="ml-auto flex items-center gap-2"><button onClick={openNotifications} className="relative rounded-xl border border-white/[0.07] bg-white/[0.035] p-2.5 text-slate-400 hover:text-white"><Bell size={18}/>{unread>0&&<span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-sky-500 px-1 text-[9px] text-white">{unread>9?'9+':unread}</span>}</button><button onClick={loadOwnProfile} className="flex items-center gap-2 rounded-full pl-1 pr-2 py-1 hover:bg-white/5"><Avatar user={user} size="sm"/><span className="hidden max-w-24 truncate text-xs font-medium text-slate-300 lg:block">{user.displayName||user.username}</span><ChevronDown size={13} className="hidden text-slate-500 lg:block"/></button></div>
    </div>
    {showNotifications&&<div className="absolute right-4 top-[66px] z-50 w-[min(390px,calc(100vw-32px))] rounded-2xl border border-white/10 bg-[#151922] p-3 shadow-2xl"><div className="flex items-center justify-between px-2 pb-2"><h3 className="font-semibold text-white">Notifications</h3><button onClick={()=>setShowNotifications(false)} className="text-slate-500"><X size={16}/></button></div>{notifications.slice(0,8).map((n)=><div key={n.id} className="border-t border-white/[0.06] px-2 py-3"><p className="text-sm text-slate-300">{n.actor_username?`@${n.actor_username} `:''}{n.message||n.type}</p><p className="mt-1 text-[10px] text-slate-600">{new Date(n.created_at).toLocaleString('fr-FR')}</p></div>)}{!notifications.length&&<p className="p-6 text-center text-xs text-slate-500">Aucune notification.</p>}</div>}
    </header>

    <div className="mx-auto grid max-w-[1440px] grid-cols-1 gap-6 px-4 py-6 sm:px-6 lg:grid-cols-[220px_minmax(0,680px)_260px]">
      <aside className="hidden lg:block"><div className="sticky top-24 space-y-5"><nav className="space-y-1">{NAV.map(({id,label,icon:Icon})=><button key={id} onClick={()=>id==='profile'?loadOwnProfile():setTab(id)} className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-left text-sm transition ${tab===id?'bg-sky-500/10 font-semibold text-sky-300':'text-slate-500 hover:bg-white/[0.04] hover:text-slate-200'}`}><Icon size={18}/>{label}{id==='messages'&&<span className="ml-auto h-1.5 w-1.5 rounded-full bg-sky-400"/>}</button>)}</nav>
        {['admin','moderator'].includes(user.role)&&<button onClick={()=>setTab('admin')} className={`flex w-full items-center gap-3 rounded-2xl px-4 py-3 text-sm ${tab==='admin'?'bg-sky-500/10 text-sky-300':'text-slate-500 hover:bg-white/[0.04]'}`}><Shield size={18}/> Administration</button>}
        <div className="rounded-2xl border border-white/[0.06] bg-white/[0.025] p-4"><p className="text-xs font-semibold uppercase tracking-[.18em] text-slate-500">Ton espace</p><p className="mt-2 text-sm font-medium text-white">Un univers à ton image.</p><p className="mt-1 text-xs leading-5 text-slate-600">Partage, échange et découvre de nouvelles idées.</p></div>
        <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-4 py-3 text-sm text-slate-600 hover:bg-red-500/5 hover:text-red-300"><LogOut size={17}/> Déconnexion</button>
      </div></aside>

      <main className="min-w-0 space-y-5">
        {tab==='feed'&&<><div className="flex items-end justify-between"><div><p className="text-[10px] font-semibold uppercase tracking-[.26em] text-sky-400">Ton univers</p><h1 className="mt-1 text-2xl font-semibold tracking-tight text-white">Fil d’actualité</h1></div><button onClick={loadFeed} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-2.5 text-slate-500 hover:text-white" title="Actualiser"><RefreshCw size={16} className={loadingFeed?'animate-spin':''}/></button></div><StoryRail currentUser={user} stories={stories} onRefresh={loadFeed}/><Composer currentUser={user} onCreated={()=>{loadFeed();setFlash('Publication ajoutée au fil.');}}/>{feedError&&<div className="rounded-2xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">{feedError}</div>}{loadingFeed&&!posts.length&&<div className="rounded-2xl border border-white/[0.07] bg-[#111318] p-10 text-center text-sm text-slate-500">Chargement du fil…</div>}{posts.map((post)=><PostCard key={post.id} post={post} currentUser={user} onReact={reactPost} onDelete={deletePost} onCommentCount={(id,delta)=>setPosts((items)=>items.map((p)=>p.id===id?{...p,commentsCount:p.commentsCount+delta}:p))}/>)}{posts.length>0&&hasMore&&<button onClick={loadMoreFeed} disabled={loadingMore} className="w-full rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm font-medium text-slate-300 transition hover:bg-white/[0.06] disabled:opacity-50">{loadingMore?'Chargement…':'Charger plus de publications'}</button>}{!loadingFeed&&!posts.length&&!feedError&&<div className="rounded-3xl border border-dashed border-white/10 bg-white/[0.02] p-10 text-center"><Sparkles className="mx-auto text-sky-400"/><h3 className="mt-3 font-semibold text-white">Ton fil commence ici</h3><p className="mt-1 text-sm text-slate-500">Publie quelque chose ou suis des membres pour remplir ton univers.</p></div>}</>}

        {tab==='discover'&&<><div><p className="text-[10px] font-semibold uppercase tracking-[.26em] text-sky-400">Explorer</p><h1 className="mt-1 text-2xl font-semibold text-white">Découvrir</h1><p className="mt-1 text-sm text-slate-500">Trouve des personnes et explore les publications publiques.</p></div><div className="relative md:hidden"><Search size={16} className="absolute left-3 top-3 text-slate-600"/><input value={search} onChange={(e)=>searchMembers(e.target.value)} placeholder="Rechercher un membre…" className="w-full rounded-xl border border-white/10 bg-[#111318] py-3 pl-10 pr-3 text-sm text-white outline-none"/></div>{searchResults.map((member)=><div key={member.id} className="flex items-center gap-3 rounded-2xl border border-white/[0.07] bg-[#111318] p-4"><Avatar user={member}/><button onClick={()=>openProfile(member.username)} className="min-w-0 flex-1 text-left"><p className="truncate text-sm font-semibold text-white">{member.display_name||member.username}</p><p className="text-xs text-slate-500">@{member.username}</p></button><button onClick={async()=>{const r=await fetch(`/api/users/${member.id}/follow`,{method:'POST'});const d=await r.json();setFlash(d.requested?'Demande envoyée.':d.following?'Abonnement ajouté.':d.error||'Action indisponible.');}} className="rounded-xl bg-sky-500/10 px-4 py-2 text-xs font-semibold text-sky-300">Suivre</button></div>)}{posts.filter((p)=>p.visibility==='public').map((post)=><PostCard key={post.id} post={post} currentUser={user} onReact={reactPost} onDelete={deletePost}/>)}{!searchResults.length&&!posts.length&&<button onClick={loadFeed} className="rounded-2xl border border-white/[0.07] bg-[#111318] p-8 text-center text-sm text-slate-500">Actualiser les publications publiques</button>}</>}

        {tab==='messages'&&<><div><p className="text-[10px] font-semibold uppercase tracking-[.26em] text-sky-400">Communication</p><h1 className="mt-1 text-2xl font-semibold text-white">Tes conversations</h1></div><MessageCenter currentUser={user}/></>}

        {tab==='profile'&&<><div><p className="text-[10px] font-semibold uppercase tracking-[.26em] text-sky-400">Identité</p><h1 className="mt-1 text-2xl font-semibold text-white">Profil</h1></div>{!profile?<div className="rounded-2xl border border-white/[0.07] bg-[#111318] p-8 text-center"><button onClick={loadOwnProfile} className="rounded-xl bg-sky-500 px-5 py-3 text-sm text-white">Charger mon profil</button></div>:<><section className="overflow-hidden rounded-3xl border border-white/[0.07] bg-[#111318]"><div className="relative h-32 overflow-hidden bg-gradient-to-br from-sky-900/70 via-indigo-900/40 to-[#111318]">{profile.cover_url&&<img src={profile.cover_url} alt="Couverture" className="h-full w-full object-cover"/>}</div><div className="px-5 pb-5"><div className="-mt-9 flex items-end justify-between"><Avatar user={{displayName:profile.display_name,username:profile.username,avatarUrl:profile.avatar_url}} size="lg" className="h-20 w-20 ring-4 ring-[#111318]"/><div className="flex gap-2">{String(profile.id)===String(user.id)?<button onClick={()=>setProfileEdit(!profileEdit)} className="rounded-xl border border-white/10 px-4 py-2 text-xs text-slate-300">{profileEdit?'Annuler':'Modifier le profil'}</button>:<button onClick={followProfile} className="rounded-xl bg-sky-500 px-4 py-2 text-xs font-semibold text-white">{profile.followed_by_me?'Se désabonner':profile.request_pending?'Annuler la demande':'Suivre'}</button>}</div></div><h2 className="mt-3 text-xl font-semibold text-white">{profile.display_name}</h2><p className="text-sm text-slate-500">@{profile.username}</p>{profile.privateLocked?<p className="mt-5 flex items-center gap-2 text-sm text-slate-500"><LockKeyhole size={16}/> Ce profil est privé. Suis ce compte pour voir ses publications.</p>:<><p className="mt-4 whitespace-pre-wrap text-sm text-slate-300">{profile.bio||'Aucune biographie pour le moment.'}</p><div className="mt-4 flex flex-wrap gap-5 text-xs text-slate-500"><span><strong className="text-white">{profile.followers_count||0}</strong> abonnés</span><span><strong className="text-white">{profile.following_count||0}</strong> abonnements</span>{profile.location&&<span>{profile.location}</span>}</div></>}</div></section>
          {String(profile.id)===String(user.id)&&followRequests.length>0&&<section className="rounded-2xl border border-white/[0.07] bg-[#111318] p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-semibold text-white">Demandes d’abonnement</h3><span className="rounded-full bg-sky-500/10 px-2 py-1 text-[10px] text-sky-300">{followRequests.length}</span></div><div className="space-y-2">{followRequests.map((request)=> <div key={request.id} className="flex flex-wrap items-center gap-3 rounded-xl bg-white/[0.025] p-3"><Avatar user={request} size="sm"/><div className="min-w-0 flex-1"><p className="text-sm font-medium text-white">{request.display_name||request.username}</p><p className="text-xs text-slate-500">@{request.username}</p></div><button onClick={()=>respondFollowRequest(request.id,'accept')} className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-semibold text-white">Accepter</button><button onClick={()=>respondFollowRequest(request.id,'reject')} className="rounded-lg border border-white/10 px-3 py-2 text-xs text-slate-400">Refuser</button></div>)}</div></section>}
          {profileEdit&&<form onSubmit={saveProfile} className="space-y-3 rounded-2xl border border-white/[0.07] bg-[#111318] p-5"><h3 className="font-semibold text-white">Modifier mes informations</h3><div className="flex flex-wrap gap-2"><input ref={avatarInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e)=>uploadProfileImage(e.target.files?.[0],'avatar')}/><input ref={coverInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="hidden" onChange={(e)=>uploadProfileImage(e.target.files?.[0],'cover')}/><button type="button" onClick={()=>avatarInputRef.current?.click()} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-slate-300">Changer la photo</button><button type="button" onClick={()=>coverInputRef.current?.click()} className="rounded-xl border border-white/10 px-3 py-2 text-xs text-slate-300">Changer la couverture</button></div><input value={profileForm.displayName} onChange={(e)=>setProfileForm({...profileForm,displayName:e.target.value})} placeholder="Nom affiché" className="auth-input" maxLength={80}/><textarea value={profileForm.bio} onChange={(e)=>setProfileForm({...profileForm,bio:e.target.value})} placeholder="Biographie" className="auth-input min-h-24" maxLength={500}/><input value={profileForm.website} onChange={(e)=>setProfileForm({...profileForm,website:e.target.value})} placeholder="Site web" className="auth-input"/><input value={profileForm.location} onChange={(e)=>setProfileForm({...profileForm,location:e.target.value})} placeholder="Localisation" className="auth-input"/><label className="flex items-center gap-3 text-sm text-slate-400"><input type="checkbox" checked={profileForm.isPrivate} onChange={(e)=>setProfileForm({...profileForm,isPrivate:e.target.checked})}/> Compte privé</label><button disabled={profileBusy} className="primary-button">{profileBusy?'Enregistrement…':'Enregistrer'}</button></form>}
          {!profile.privateLocked&&profilePosts.map((post)=><PostCard key={post.id} post={post} currentUser={user} onReact={reactPost} onDelete={deletePost}/>)}
        </>}</>}

        {tab==='admin'&&<AdminPanel currentUser={user}/>}
      </main>

      <aside className="hidden xl:block"><div className="sticky top-24 space-y-4"><div className="rounded-3xl border border-white/[0.07] bg-[#111318] p-5"><div className="flex items-center gap-2"><Sparkles size={16} className="text-sky-400"/><p className="text-xs font-semibold uppercase tracking-[.18em] text-slate-400">Sociality</p></div><h3 className="mt-3 text-lg font-semibold text-white">More than social.</h3><p className="mt-2 text-xs leading-6 text-slate-500">Un espace pour partager tes moments, échanger et découvrir.</p></div><div className="rounded-3xl border border-white/[0.07] bg-[#111318] p-5"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold text-white">Ton compte</h3><Settings size={15} className="text-slate-600"/></div><div className="mt-4 flex items-center gap-3"><Avatar user={user}/><div className="min-w-0"><p className="truncate text-sm font-semibold text-white">{user.displayName||user.username}</p><p className="text-xs text-slate-500">@{user.username}</p></div></div><div className="mt-4 rounded-xl bg-white/[0.03] p-3 text-xs text-slate-500">Rôle : <span className="capitalize text-slate-300">{user.role}</span></div></div><button onClick={logout} className="flex w-full items-center gap-2 px-3 py-2 text-xs text-slate-600 hover:text-red-300"><LogOut size={14}/> Se déconnecter</button></div></aside>
    </div>

    <nav className="mobile-bottom-nav fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-white/[0.08] bg-[#0d1017]/95 px-2 py-2 backdrop-blur-xl lg:hidden">{[{id:'feed',icon:Home,label:'Fil'},{id:'discover',icon:Compass,label:'Explorer'},{id:'messages',icon:MessageCircle,label:'Messages'},{id:'profile',icon:UserRound,label:'Profil'},{id:'admin',icon:Shield,label:'Admin'}].filter((item)=>item.id!=='admin'||['admin','moderator'].includes(user.role)).map(({id,icon:Icon,label})=><button key={id} onClick={()=>id==='profile'?loadOwnProfile():setTab(id)} className={`flex flex-col items-center gap-1 py-1 text-[10px] ${tab===id?'text-sky-300':'text-slate-600'}`}><Icon size={19}/>{label}</button>)}</nav>
    {flash&&<div className="fixed bottom-20 left-1/2 z-[80] -translate-x-1/2 rounded-xl border border-white/10 bg-[#1b202b] px-4 py-3 text-sm text-white shadow-2xl lg:bottom-8">{flash}</div>}
  </div>;
}
