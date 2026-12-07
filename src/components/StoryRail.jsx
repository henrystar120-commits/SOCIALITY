'use client';
import { useRef, useState } from 'react';
import { Plus } from 'lucide-react';
import Avatar from './Avatar';
import { uploadMedia } from '../lib/client-upload';

export default function StoryRail({ currentUser, stories = [], onRefresh }) {
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(null);
  async function createStory(file) {
    if (!file) return;
    setBusy(true);
    try {
      const media = await uploadMedia(file, 'story');
      const response = await fetch('/api/stories', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mediaAssetId: media.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Story impossible.');
      onRefresh?.();
    } catch (error) { window.alert(error.message); }
    finally { setBusy(false); }
  }
  const ordered = [...stories].sort((a,b) => Number(a.stories.every((s) => s.viewedByMe)) - Number(b.stories.every((s) => s.viewedByMe)));
  const allStories = ordered.flatMap((group) => group.stories.map((story) => ({ ...story, user: group.user })));
  async function openStory(story) {
    setActive(story);
    fetch(`/api/stories/${story.id}/view`, { method: 'POST' }).then(() => onRefresh?.()).catch(() => {});
  }
  return <>
    <div className="social-card flex gap-4 overflow-x-auto rounded-3xl border border-white/[0.07] bg-[#111318] px-4 py-4 scrollbar-none">
      <button onClick={() => inputRef.current?.click()} disabled={busy} className="flex min-w-[60px] flex-col items-center gap-2 text-xs text-slate-400"><span className="relative"><Avatar user={currentUser} size="lg" /><span className="absolute -bottom-1 -right-1 rounded-full border-2 border-[#111318] bg-sky-500 p-1 text-white"><Plus size={11} /></span></span><span>{busy ? 'Envoi…' : 'Ma story'}</span></button>
      {ordered.map((group) => <button key={group.user.id} onClick={() => openStory(group.stories[0] && { ...group.stories[0], user: group.user })} className="flex min-w-[60px] flex-col items-center gap-2 text-xs text-slate-400"><span className={`rounded-full p-[2px] ${group.stories.every((s) => s.viewedByMe) ? 'bg-white/10' : 'bg-gradient-to-br from-sky-400 via-blue-500 to-violet-500'}`}><Avatar user={group.user} size="lg" className="ring-2 ring-[#111318]" /></span><span className="max-w-[64px] truncate">{group.user.username}</span></button>)}
      <input ref={inputRef} type="file" accept="image/*,video/mp4,video/webm" className="hidden" onChange={(e) => createStory(e.target.files?.[0])} />
    </div>
    {active && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4" onClick={() => setActive(null)}><div className="relative max-h-[90vh] w-full max-w-md overflow-hidden rounded-3xl bg-[#111318]" onClick={(e) => e.stopPropagation()}><div className="flex items-center gap-3 p-4"><Avatar user={active.user} size="sm" /><span className="text-sm font-semibold">{active.user.displayName || active.user.username}</span><button className="ml-auto text-slate-400" onClick={() => setActive(null)}>Fermer</button></div>{active.mediaType === 'video' ? <video src={active.mediaUrl} controls autoPlay playsInline className="max-h-[72vh] w-full object-contain" /> : <img src={active.mediaUrl} alt="Story" className="max-h-[72vh] w-full object-contain" />}{active.caption && <p className="p-4 text-sm text-white">{active.caption}</p>}<div className="flex items-center justify-between p-4 text-xs text-slate-500"><button onClick={() => { const index = allStories.findIndex((s) => s.id === active.id); const next = allStories[index + 1]; if (next) openStory(next); else setActive(null); }}>Story suivante →</button><span>{active.viewsCount || 0} vues</span></div></div></div>}
  </>;
}
