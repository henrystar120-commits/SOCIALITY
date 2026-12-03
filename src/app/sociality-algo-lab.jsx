"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const EMPTY_FORM = { knowledgeKey: "", title: "", category: "SOCIALITY", keywords: "", content: "" };

async function requestKnowledge(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok || payload.ok === false) throw new Error(payload.error || `Erreur ${response.status}`);
  return payload;
}

export default function SocialityAlgoLab() {
  const [entries, setEntries] = useState([]);
  const [metrics, setMetrics] = useState({ threads: 0, messages: 0, feedback: 0, helpful: 0, needs_review: 0, active_knowledge: 0 });
  const [feedbackQueue, setFeedbackQueue] = useState([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await requestKnowledge("/api/admin/algo/knowledge");
      setEntries(Array.isArray(result.entries) ? result.entries : []);
      setMetrics((current) => ({ ...current, ...(result.metrics || {}) }));
      setFeedbackQueue(Array.isArray(result.feedbackQueue) ? result.feedbackQueue : []);
    } catch (reason) {
      setError(reason?.message || "Impossible de charger la base de connaissances.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const filteredEntries = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase("fr-FR");
    if (!needle) return entries;
    return entries.filter((entry) => `${entry.title} ${entry.category} ${entry.knowledge_key} ${(entry.keywords || []).join(" ")}`.toLocaleLowerCase("fr-FR").includes(needle));
  }, [entries, query]);

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const result = await requestKnowledge("/api/admin/algo/knowledge", {
        method: "POST",
        body: JSON.stringify({ ...form, keywords: form.keywords.split(/[,;\n]/).map((item) => item.trim()).filter(Boolean) }),
      });
      setEntries((current) => [result.entry, ...current.filter((item) => item.knowledge_key !== result.entry.knowledge_key)]);
      setForm(EMPTY_FORM);
      setNotice("Connaissance enregistrée dans Neon. ALGO pourra la retrouver dans ses prochaines réponses et conversations.");
    } catch (reason) {
      setError(reason?.message || "Échec de l'enregistrement.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (entry) => {
    setError("");
    setNotice("");
    try {
      const result = await requestKnowledge("/api/admin/algo/knowledge", {
        method: "PATCH",
        body: JSON.stringify({ knowledgeKey: entry.knowledge_key, enabled: !entry.enabled }),
      });
      setEntries((current) => current.map((item) => item.knowledge_key === entry.knowledge_key ? { ...item, ...result.entry } : item));
      setNotice(result.entry.enabled ? "Connaissance réactivée." : "Connaissance désactivée sans supprimer son contenu.");
    } catch (reason) {
      setError(reason?.message || "Modification impossible.");
    }
  };

  return (
    <section className="sociality-algo-lab min-h-0 flex-1 overflow-y-auto p-3 sm:p-4" aria-label="ALGO LAB">
      <header className="mb-4 rounded-2xl border border-violet-300/15 bg-gradient-to-br from-[#211b31] to-[#171c26] p-4">
        <div className="flex items-center justify-between gap-3">
          <div><p className="text-[9px] font-black uppercase tracking-[.2em] text-violet-300">ALGO CORE · ADMINISTRATION</p><h3 className="mt-1 text-lg font-black text-white">ALGO LAB</h3><p className="mt-1 max-w-xl text-[10px] leading-5 text-slate-400">Gère les connaissances vérifiées utilisées par ALGO pour répondre et poursuivre les conversations. Son moteur reconnaît les intentions courantes, tient compte du contexte récent et varie ses formulations. Les entrées désactivées restent conservées dans Neon.</p></div>
          <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2 text-right"><b className="block text-xl text-white">{entries.length}</b><span className="text-[8px] font-bold uppercase tracking-wider text-slate-400">Entrées · V46</span></div>
        </div>
      </header>

      {error && <p role="alert" className="mb-3 rounded-xl border border-rose-400/20 bg-rose-500/10 px-3 py-2 text-[10px] text-rose-200">{error}</p>}
      {notice && <p role="status" className="mb-3 rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-3 py-2 text-[10px] text-emerald-200">{notice}</p>}

      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {[
          ["Conversations", metrics.threads],
          ["Messages traités", metrics.messages],
          ["Connaissances actives", metrics.active_knowledge],
          ["Retours reçus", metrics.feedback],
          ["Réponses utiles", metrics.helpful],
          ["À examiner", metrics.needs_review],
        ].map(([label, value]) => <div key={label} className="rounded-xl border border-white/10 bg-[#111720] p-3"><b className="block text-lg font-black tabular-nums text-white">{Number(value || 0).toLocaleString("fr-FR")}</b><span className="text-[8px] font-bold uppercase tracking-wider text-slate-500">{label}</span></div>)}
      </div>

      <section className="mb-4 rounded-2xl border border-amber-300/15 bg-amber-300/[.035] p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><div><h4 className="text-xs font-extrabold text-white">Retours à examiner</h4><p className="mt-1 text-[9px] text-slate-500">Les réponses signalées sont regroupées par sujet, sans afficher le contenu privé des conversations.</p></div><span className="rounded-full bg-amber-300/10 px-2.5 py-1 text-[9px] font-bold text-amber-200">{feedbackQueue.length} récent(s)</span></div>
        {feedbackQueue.length ? <div className="space-y-2">{feedbackQueue.map((item, index) => <div key={`${item.created_at}-${index}`} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[.06] bg-black/15 px-3 py-2"><span className="text-[9px] font-bold text-amber-100/80">{item.topic || item.intent || "Sujet non classé"}</span><time className="text-[8px] text-slate-500">{item.created_at ? new Date(item.created_at).toLocaleString("fr-FR") : "Date inconnue"}</time></div>)}</div> : <p className="text-[9px] text-slate-500">Aucun retour négatif récent. Les membres peuvent évaluer les réponses depuis ALGO.</p>}
      </section>

      <form onSubmit={save} className="mb-4 rounded-2xl border border-white/10 bg-[#111720] p-3 sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-2"><h4 className="text-xs font-extrabold text-white">Ajouter une connaissance</h4><span className="text-[8px] text-slate-500">Neon · écriture protégée</span></div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-[9px] font-bold text-slate-400">Clé unique<input required minLength={3} maxLength={80} pattern="[A-Za-zÀ-ÿ0-9][A-Za-zÀ-ÿ0-9_.-]{2,79}" value={form.knowledgeKey} onChange={(event) => setForm((current) => ({ ...current, knowledgeKey: event.target.value }))} placeholder="ex. reels-upload-help" className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-[11px] text-white outline-none focus:border-violet-400"/></label>
          <label className="text-[9px] font-bold text-slate-400">Catégorie<input required maxLength={60} value={form.category} onChange={(event) => setForm((current) => ({ ...current, category: event.target.value }))} placeholder="SOCIALITY, VIDÉO…" className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-[11px] text-white outline-none focus:border-violet-400"/></label>
          <label className="text-[9px] font-bold text-slate-400 sm:col-span-2">Titre<input required minLength={3} maxLength={160} value={form.title} onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))} placeholder="Nom clair de cette connaissance" className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-[11px] text-white outline-none focus:border-violet-400"/></label>
          <label className="text-[9px] font-bold text-slate-400 sm:col-span-2">Mots-clés<input value={form.keywords} onChange={(event) => setForm((current) => ({ ...current, keywords: event.target.value }))} placeholder="vidéo, publication, transfert, stockage" className="mt-1 w-full rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-[11px] text-white outline-none focus:border-violet-400"/></label>
          <label className="text-[9px] font-bold text-slate-400 sm:col-span-2">Contenu fiable<textarea required maxLength={6000} rows={4} value={form.content} onChange={(event) => setForm((current) => ({ ...current, content: event.target.value }))} placeholder="Écris ici une information vérifiée que ALGO pourra réutiliser…" className="mt-1 w-full resize-y rounded-xl border border-white/10 bg-[#0b1017] px-3 py-2.5 text-[11px] leading-5 text-white outline-none focus:border-violet-400"/></label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2"><p className="text-[8px] text-slate-500">Jusqu'à 6 000 caractères. Évite les secrets et les données personnelles.</p><button type="submit" disabled={saving} className="rounded-full bg-violet-500 px-4 py-2.5 text-[10px] font-extrabold text-white transition hover:bg-violet-400 disabled:opacity-50">{saving ? "Enregistrement…" : "Enregistrer la connaissance"}</button></div>
      </form>

      <div className="mb-2 flex items-center gap-2"><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filtrer les connaissances…" className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#111720] px-3 py-2.5 text-[10px] text-white outline-none focus:border-violet-400"/><button onClick={() => void load()} type="button" className="rounded-xl border border-white/10 bg-[#111720] px-3 py-2.5 text-[9px] font-bold text-slate-300">Actualiser</button></div>
      {loading ? <p className="py-8 text-center text-[10px] text-slate-500">Chargement de la base ALGO…</p> : filteredEntries.length ? <div className="space-y-2">{filteredEntries.map((entry) => <article key={entry.knowledge_key} className="rounded-xl border border-white/10 bg-[#111720] p-3"><div className="flex items-start gap-3"><span className={`mt-0.5 h-2 w-2 shrink-0 rounded-full ${entry.enabled ? "bg-emerald-400" : "bg-slate-600"}`}/><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h5 className="text-[10px] font-extrabold text-white">{entry.title}</h5><span className="rounded-full bg-white/5 px-2 py-0.5 text-[8px] font-bold text-slate-400">{entry.category}</span><span className="text-[8px] text-slate-600">{entry.knowledge_key}</span></div><p className="mt-1 line-clamp-3 whitespace-pre-line text-[9px] leading-5 text-slate-400">{entry.content}</p><p className="mt-2 text-[8px] text-slate-500">{(entry.keywords || []).join(" · ")}</p></div><button onClick={() => void toggle(entry)} type="button" className={`shrink-0 rounded-full px-3 py-1.5 text-[8px] font-extrabold ${entry.enabled ? "bg-emerald-400/10 text-emerald-300" : "bg-white/10 text-slate-400"}`}>{entry.enabled ? "Activée" : "Désactivée"}</button></div></article>)}</div> : <p className="py-8 text-center text-[10px] text-slate-500">Aucune connaissance ne correspond à cette recherche.</p>}
      <p className="mt-4 text-center text-[8px] leading-4 text-slate-600">Zone réservée au super-administrateur. Les modifications sont tracées au niveau du compte et restent séparées des permissions d'administration générales.</p>
    </section>
  );
}
