'use client';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Send, Search, Plus } from 'lucide-react';
import Avatar from './Avatar';
import { uploadMedia } from '../lib/client-upload';

export default function MessageCenter({ currentUser }) {
  const [conversations, setConversations] = useState([]);
  const [active, setActive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState('');
  const [search, setSearch] = useState('');
  const [users, setUsers] = useState([]);
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState(null);
  const fileRef = useRef(null);
  const [error, setError] = useState('');
  async function loadConversations() {
    const response = await fetch('/api/conversations'); const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Conversations indisponibles.');
    setConversations(data.conversations || []);
  }
  async function openConversation(conversation) {
    setActive(conversation);
    const response = await fetch(`/api/conversations/${conversation.id}/messages`); const data = await response.json();
    if (response.ok) setMessages(data.messages || []); else setError(data.error || 'Messages indisponibles.');
  }
  useEffect(() => { loadConversations().catch((e) => setError(e.message)); const timer=setInterval(()=>{loadConversations().catch(()=>{});},15000); return ()=>clearInterval(timer); }, []);
  useEffect(() => { if(!active?.id) return; const timer=setInterval(async()=>{try{const response=await fetch(`/api/conversations/${active.id}/messages`);const data=await response.json();if(response.ok)setMessages(data.messages||[]);}catch{}},5000); return ()=>clearInterval(timer); }, [active?.id]);
  async function findUsers(value) {
    setSearch(value);
    if (value.trim().length < 2) { setUsers([]); return; }
    const response = await fetch(`/api/users/search?q=${encodeURIComponent(value)}`); const data = await response.json();
    setUsers(data.users || []);
  }
  async function startConversation(member) {
    const response = await fetch('/api/conversations', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ userId: member.id }) });
    const data = await response.json(); if (!response.ok) return setError(data.error || 'Conversation impossible.');
    setUsers([]); setSearch(''); await loadConversations(); await openConversation({ id: data.conversation.id, participants: [{...member,displayName:member.display_name,avatarUrl:member.avatar_url}] });
  }
  async function sendMessage(event) {
    event.preventDefault(); if ((!text.trim() && !file) || !active || busy) return;
    setBusy(true);
    try {
      let mediaAssetId=null;
      if(file){const media=await uploadMedia(file,'message');mediaAssetId=media.id;}
      const response = await fetch(`/api/conversations/${active.id}/messages`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: text, mediaAssetId }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Message impossible.');
      setMessages((items) => [...items, { ...data.message, mediaUrl: mediaAssetId ? `/api/media/${mediaAssetId}` : null, display_name: currentUser.displayName, username: currentUser.username, sender_id: currentUser.id }]); setText(''); setFile(null); if(fileRef.current)fileRef.current.value=''; loadConversations();
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const participant = active?.participants?.[0];
  return <section className="overflow-hidden rounded-3xl border border-white/[0.07] bg-[#111318]">
    <div className="grid min-h-[620px] md:grid-cols-[280px_1fr]">
      <aside className={`${active?'hidden md:block':''} border-r border-white/[0.07]`}>
        <div className="p-4"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold text-white">Messages</h2><span className="rounded-full bg-sky-500/10 p-2 text-sky-400"><Plus size={16} /></span></div><div className="relative"><Search size={15} className="absolute left-3 top-3 text-slate-600" /><input value={search} onChange={(e) => findUsers(e.target.value)} placeholder="Nouveau message…" className="w-full rounded-xl border border-white/10 bg-black/20 py-2.5 pl-9 pr-3 text-sm text-white outline-none" /></div>{users.length>0 && <div className="mt-2 rounded-xl border border-white/10 bg-[#191c23] p-1">{users.map((member) => <button key={member.id} onClick={() => startConversation(member)} className="flex w-full items-center gap-2 rounded-lg p-2 text-left hover:bg-white/5"><Avatar user={member} size="sm" /><span className="text-sm text-white">{member.display_name || member.username}</span></button>)}</div>}</div>
        <div className="max-h-[500px] overflow-y-auto px-2 pb-3">{conversations.map((conversation) => { const member = conversation.participants?.[0]; return <button key={conversation.id} onClick={() => openConversation(conversation)} className={`flex w-full items-center gap-3 rounded-xl p-3 text-left ${active?.id===conversation.id?'bg-sky-500/10':'hover:bg-white/[0.04]'}`}><Avatar user={member} size="md" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold text-white">{member?.displayName || member?.username || conversation.name || 'Conversation'}</span><span className="block truncate text-xs text-slate-500">{conversation.last_message?.content || 'Nouvelle conversation'}</span></span>{Number(conversation.unread_count)>0 && <span className="rounded-full bg-sky-500 px-2 py-0.5 text-[10px] text-white">{conversation.unread_count}</span>}</button>; })}{!conversations.length && <p className="px-4 py-8 text-center text-xs text-slate-600">Tes conversations apparaîtront ici.</p>}</div>
      </aside>
      <div className={`${active?'':'hidden md:flex'} min-w-0 flex-col`}>
        {active ? <><div className="flex items-center gap-3 border-b border-white/[0.07] p-4"><button className="text-slate-500 md:hidden" onClick={() => setActive(null)}><ArrowLeft size={18} /></button><Avatar user={participant} size="sm" /><div><p className="text-sm font-semibold text-white">{participant?.displayName || participant?.username || 'Conversation'}</p><p className="text-xs text-slate-500">Messagerie privée</p></div></div><div className="flex-1 space-y-3 overflow-y-auto p-4">{messages.map((message) => { const mine = String(message.sender_id || message.senderId) === String(currentUser.id); return <div key={message.id} className={`flex ${mine?'justify-end':'justify-start'}`}><div className={`max-w-[82%] rounded-2xl px-4 py-3 ${mine?'bg-sky-500 text-white':'bg-white/[0.06] text-slate-200'}`}>{message.content && <p className="whitespace-pre-wrap text-sm">{message.content}</p>}{message.mediaUrl && (message.media_type==='video' ? <video src={message.mediaUrl} controls playsInline className="mt-2 max-h-60 rounded-xl"/> : message.media_type==='audio' ? <audio src={message.mediaUrl} controls className="mt-2 max-w-full"/> : <img src={message.mediaUrl} alt="Média" className="mt-2 max-h-60 rounded-xl"/>)}<p className={`mt-1 text-right text-[10px] ${mine?'text-sky-100/70':'text-slate-600'}`}>{new Date(message.created_at || message.createdAt).toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'})}</p></div></div>; })}{!messages.length && <p className="pt-20 text-center text-sm text-slate-600">Envoie le premier message.</p>}</div><form onSubmit={sendMessage} className="flex flex-wrap gap-2 border-t border-white/[0.07] p-4"><input ref={fileRef} type="file" accept="image/*,video/mp4,video/webm,audio/*" className="hidden" onChange={(e)=>setFile(e.target.files?.[0]||null)}/><button type="button" onClick={()=>fileRef.current?.click()} className="rounded-full border border-white/10 px-3 py-2 text-xs text-slate-400">+ Média</button>{file&&<span className="self-center max-w-28 truncate text-[10px] text-sky-300">{file.name}</span>}<input value={text} onChange={(e) => setText(e.target.value)} maxLength={5000} placeholder="Écrire un message…" className="min-w-0 flex-1 rounded-full border border-white/10 bg-black/20 px-4 py-3 text-sm text-white outline-none focus:border-sky-500/50" /><button disabled={busy || (!text.trim()&&!file)} className="rounded-full bg-sky-500 p-3 text-white disabled:opacity-40"><Send size={16} /></button></form></> : <div className="hidden flex-1 flex-col items-center justify-center text-center md:flex"><div className="rounded-full bg-sky-500/10 p-5 text-sky-400"><Send size={25} /></div><h3 className="mt-4 text-lg font-semibold text-white">Tes messages</h3><p className="mt-1 max-w-xs text-sm text-slate-500">Choisis une conversation ou recherche un membre pour démarrer.</p></div>}
      </div>
    </div>
    {error && <p className="border-t border-red-500/20 bg-red-500/10 p-3 text-xs text-red-300">{error}</p>}
  </section>;
}
