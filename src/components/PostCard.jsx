'use client';
import { useEffect, useState } from 'react';
import { Heart, MessageCircle, Share2, Bookmark, MoreHorizontal, Send, Trash2, ShieldAlert, CheckCircle2 } from 'lucide-react';
import Avatar from './Avatar';

function timeAgo(value) {
  const seconds = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return 'à l’instant';
  if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)} h`;
  return `${Math.floor(seconds / 86400)} j`;
}

export default function PostCard({ post, currentUser, onReact, onDelete, onCommentCount }) {
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState([]);
  const [commentText, setCommentText] = useState('');
  const [sending, setSending] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [localPost, setLocalPost] = useState(post);
  useEffect(() => { setLocalPost(post); }, [post]);

  async function loadComments() {
    const response = await fetch(`/api/posts/${post.id}/comments`);
    const data = await response.json();
    if (data.ok) setComments(data.comments);
  }
  async function toggleComments() {
    if (!commentsOpen && comments.length === 0) await loadComments();
    setCommentsOpen((value) => !value);
  }
  async function reactComment(commentId) {
    const before = comments;
    setComments((items) => items.map((item) => item.id===commentId ? { ...item, liked_by_me: !item.liked_by_me, likes_count: Math.max(0, Number(item.likes_count || 0) + (item.liked_by_me ? -1 : 1)) } : item));
    try {
      const response = await fetch(`/api/comments/${commentId}/reaction`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Réaction impossible.');
      setComments((items) => items.map((item) => item.id===commentId ? { ...item, liked_by_me: data.liked, likes_count: data.likesCount } : item));
    } catch (error) { setComments(before); window.alert(error.message); }
  }
  async function sendComment(event) {
    event.preventDefault();
    if (!commentText.trim() || sending) return;
    setSending(true);
    try {
      const response = await fetch(`/api/posts/${post.id}/comments`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: commentText }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Envoi impossible.');
      setComments((items) => [...items, data.comment]); setCommentText('');
      setLocalPost((item) => ({ ...item, commentsCount: item.commentsCount + 1 }));
      onCommentCount?.(post.id, 1);
    } catch (error) { window.alert(error.message); }
    finally { setSending(false); }
  }
  async function sharePost() {
    try {
      const response = await fetch(`/api/posts/${post.id}/share`, { method: 'POST' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Partage impossible.');
      await navigator.clipboard.writeText(`${window.location.origin}/?post=${post.id}`);
      setLocalPost((item) => ({ ...item, sharesCount: data.sharesCount }));
      window.alert('Lien copié.');
    } catch (error) { window.alert(error.message || 'Copie indisponible dans ce navigateur.'); }
  }
  async function toggleSave() {
    const response = await fetch(`/api/posts/${post.id}/save`, { method: 'POST' });
    const data = await response.json();
    if (response.ok) setLocalPost((item) => ({ ...item, savedByMe: data.saved }));
    else window.alert(data.error || 'Enregistrement impossible.');
  }
  async function reportPost() {
    const reason = window.prompt('Pourquoi souhaites-tu signaler cette publication ?');
    if (!reason?.trim()) return;
    const response = await fetch('/api/reports', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ targetType: 'post', targetId: post.id, reason }) });
    const data = await response.json(); window.alert(data.ok ? 'Signalement envoyé.' : data.error || 'Signalement impossible.');
  }

  return (
    <article className="social-card overflow-hidden rounded-3xl border border-white/[0.07] bg-[#111318] shadow-[0_18px_60px_rgba(0,0,0,.18)]">
      <div className="flex items-start justify-between px-5 pb-3 pt-5 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <Avatar user={post.author} />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5"><p className="truncate text-sm font-semibold text-white">{post.author?.displayName || post.author?.username}</p>{post.author?.isVerified && <CheckCircle2 size={14} className="text-sky-400" />}</div>
            <p className="text-xs text-slate-500">@{post.author?.username} · {timeAgo(post.createdAt)}</p>
          </div>
        </div>
        <div className="relative">
          <button className="rounded-xl p-2 text-slate-500 hover:bg-white/5 hover:text-white" onClick={() => setMenuOpen(!menuOpen)} aria-label="Options"><MoreHorizontal size={19} /></button>
          {menuOpen && <div className="absolute right-0 top-10 z-20 w-44 rounded-xl border border-white/10 bg-[#1b1e25] p-1 shadow-xl">
            {(String(post.authorId) === String(currentUser?.id) || ['admin','moderator'].includes(currentUser?.role)) && <button onClick={() => { setMenuOpen(false); onDelete?.(post.id); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-red-300 hover:bg-white/5"><Trash2 size={15} /> Supprimer</button>}
            <button onClick={() => { setMenuOpen(false); reportPost(); }} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-300 hover:bg-white/5"><ShieldAlert size={15} /> Signaler</button>
          </div>}
        </div>
      </div>
      {post.content && <p className="whitespace-pre-wrap px-5 pb-4 text-[14px] leading-7 text-slate-200 sm:px-6">{post.content}</p>}
      {post.media?.length > 0 && <div className={`grid gap-1 overflow-hidden ${post.media.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
        {post.media.slice(0, 4).map((media) => media.type === 'video'
          ? <video key={media.id} src={media.url} controls playsInline className="max-h-[520px] w-full bg-black object-contain" />
          : <img key={media.id} src={media.url} alt="Publication" loading="lazy" className="max-h-[520px] min-h-32 w-full bg-black/30 object-cover" />)}
      </div>}
      <div className="flex items-center justify-between px-5 py-3 text-xs text-slate-500 sm:px-6">
        <span>{localPost.likesCount} réactions</span><span>{localPost.commentsCount} commentaires · {localPost.sharesCount} partages</span>
      </div>
      <div className="flex justify-end px-5 sm:px-6"><button onClick={toggleSave} className={`flex items-center gap-1.5 py-1 text-xs ${localPost.savedByMe ? 'text-sky-400' : 'text-slate-600 hover:text-slate-300'}`}><Bookmark size={14} className={localPost.savedByMe ? 'fill-current' : ''}/>{localPost.savedByMe ? 'Enregistré' : 'Enregistrer'}</button></div>
      <div className="mx-5 border-t border-white/[0.07] sm:mx-6" />
      <div className="grid grid-cols-3 px-3 py-2">
        <button onClick={() => onReact?.(post.id)} className={`flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm transition hover:bg-white/5 ${localPost.likedByMe ? 'text-sky-400' : 'text-slate-400 hover:text-white'}`}><Heart size={17} className={localPost.likedByMe ? 'fill-current' : ''} /> J’aime</button>
        <button onClick={toggleComments} className="flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"><MessageCircle size={17} /> Commenter</button>
        <button onClick={sharePost} className="flex items-center justify-center gap-2 rounded-xl py-2.5 text-sm text-slate-400 transition hover:bg-white/5 hover:text-white"><Share2 size={17} /> Partager</button>
      </div>
      {commentsOpen && <div className="border-t border-white/[0.07] bg-black/10 px-5 py-4 sm:px-6">
        <div className="mb-3 space-y-3">
          {comments.map((comment) => <div key={comment.id} className="flex gap-2.5"><Avatar size="xs" user={{ username: comment.username, displayName: comment.display_name, avatarUrl: comment.avatar_url }} /><div className="min-w-0 flex-1 rounded-2xl bg-white/[0.04] px-3 py-2"><p className="text-xs font-semibold text-white">{comment.display_name || comment.username}</p><p className="mt-1 whitespace-pre-wrap text-sm text-slate-300">{comment.content}</p><button onClick={()=>reactComment(comment.id)} className={`mt-2 inline-flex items-center gap-1 text-[11px] ${comment.liked_by_me?'text-sky-400':'text-slate-600 hover:text-slate-300'}`}><Heart size={12} className={comment.liked_by_me?'fill-current':''}/>{comment.likes_count||0}</button></div></div>)}
          {!comments.length && <p className="text-center text-xs text-slate-600">Aucun commentaire pour le moment.</p>}
        </div>
        <form onSubmit={sendComment} className="flex items-center gap-2"><input value={commentText} onChange={(e) => setCommentText(e.target.value)} placeholder="Écrire un commentaire…" maxLength={2000} className="min-w-0 flex-1 rounded-full border border-white/10 bg-[#0b0d12] px-4 py-2.5 text-sm text-white outline-none placeholder:text-slate-600 focus:border-sky-500/50" /><button disabled={sending || !commentText.trim()} className="rounded-full bg-sky-500 p-2.5 text-white disabled:opacity-40"><Send size={15} /></button></form>
      </div>}
    </article>
  );
}
