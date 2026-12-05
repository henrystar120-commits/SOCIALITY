"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

const PRESETS = [
  { id: "original", label: "Original", values: { brightness: 100, contrast: 100, saturation: 100, warmth: 0, blur: 0, vignette: 0 } },
  { id: "soft", label: "Doux", values: { brightness: 106, contrast: 94, saturation: 92, warmth: 8, blur: 0, vignette: 8 } },
  { id: "vivid", label: "Vif", values: { brightness: 104, contrast: 112, saturation: 132, warmth: 2, blur: 0, vignette: 12 } },
  { id: "cinema", label: "Cinéma", values: { brightness: 96, contrast: 116, saturation: 86, warmth: 10, blur: 0, vignette: 34 } },
  { id: "mono", label: "N&B", values: { brightness: 104, contrast: 112, saturation: 0, warmth: 0, blur: 0, vignette: 20 } },
];

const CONTROL_CONFIG = [
  { key: "brightness", label: "Luminosité", min: 50, max: 160, unit: "%" },
  { key: "contrast", label: "Contraste", min: 50, max: 160, unit: "%" },
  { key: "saturation", label: "Saturation", min: 0, max: 180, unit: "%" },
  { key: "warmth", label: "Chaleur", min: 0, max: 50, unit: "" },
  { key: "blur", label: "Adoucissement", min: 0, max: 5, unit: " px" },
  { key: "vignette", label: "Vignette", min: 0, max: 65, unit: "%" },
];

const ASPECTS = [
  { id: "original", label: "Original", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
];

function getFilter(values) {
  return `brightness(${values.brightness}%) contrast(${values.contrast}%) saturate(${values.saturation}%) sepia(${values.warmth / 100}) blur(${values.blur}px)`;
}

function Icon({ name, size = 18 }) {
  const paths = {
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    rotate: <><path d="M20 7v5h-5"/><path d="M20 12a8 8 0 1 1-2.35-5.65L20 8"/></>,
    flip: <><path d="M12 3v18"/><path d="m8 7-4 5 4 5"/><path d="m16 7 4 5-4 5"/></>,
    reset: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></>,
    save: <><path d="M5 3h12l4 4v14H3V3z"/><path d="M7 3v6h10V3M7 21v-7h10v7"/></>,
    crop: <><path d="M7 3v14a2 2 0 0 0 2 2h12M3 7h14a2 2 0 0 1 2 2v12"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.crop}</svg>;
}

export default function PhotoEditor({ post, media, onClose, onSave }) {
  const [sourceUrl, setSourceUrl] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [sourceSize, setSourceSize] = useState({ width: 0, height: 0 });
  const [preset, setPreset] = useState("original");
  const [values, setValues] = useState(PRESETS[0].values);
  const [aspect, setAspect] = useState("original");
  const [rotation, setRotation] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showAdjustments, setShowAdjustments] = useState(true);
  const imgRef = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    let objectUrl = "";
    setLoading(true);
    setError("");
    fetch(`/api/posts/media/${encodeURIComponent(media.id)}?raw=1&edit=${Date.now()}`, {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: controller.signal,
      headers: { Accept: "image/*" },
    }).then(async (response) => {
      if (!response.ok) {
        let message = "La photo ne peut pas être chargée pour la retouche.";
        try { const payload = await response.json(); message = payload.error || message; } catch {}
        throw new Error(message);
      }
      const blob = await response.blob();
      if (!blob.type.startsWith("image/")) throw new Error("Le fichier chargé n'est pas une image reconnue.");
      objectUrl = URL.createObjectURL(blob);
      setSourceUrl(objectUrl);
    }).catch((cause) => {
      if (cause?.name !== "AbortError") setError(cause?.message || "Chargement de la photo impossible.");
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [media.id]);

  const activeAspect = useMemo(() => {
    const presetRatio = ASPECTS.find((item) => item.id === aspect)?.ratio;
    if (presetRatio) return presetRatio;
    if (!sourceSize.width || !sourceSize.height) return 1;
    const ratio = sourceSize.width / sourceSize.height;
    return Math.abs(rotation % 180) === 90 ? 1 / ratio : ratio;
  }, [aspect, sourceSize, rotation]);
  const previewStyle = useMemo(() => ({
    filter: getFilter(values),
    transform: `rotate(${rotation}deg) scaleX(${flipped ? -1 : 1})`,
  }), [values, rotation, flipped]);

  const changeValue = (key, value) => {
    setValues((current) => ({ ...current, [key]: Number(value) }));
    setPreset("custom");
  };

  const applyPreset = (item) => {
    setPreset(item.id);
    setValues(item.values);
  };

  const exportImage = useCallback(async () => {
    const image = imgRef.current;
    if (!image || !image.naturalWidth || !image.naturalHeight) throw new Error("La photo n'est pas encore prête.");

    const radians = ((rotation % 360) * Math.PI) / 180;
    const swapDimensions = Math.abs(rotation % 180) === 90;
    const orientedWidth = swapDimensions ? image.naturalHeight : image.naturalWidth;
    const orientedHeight = swapDimensions ? image.naturalWidth : image.naturalHeight;
    const oriented = document.createElement("canvas");
    oriented.width = orientedWidth;
    oriented.height = orientedHeight;
    const orientedContext = oriented.getContext("2d", { alpha: false });
    if (!orientedContext) throw new Error("Ton navigateur ne permet pas de traiter cette image.");
    orientedContext.translate(orientedWidth / 2, orientedHeight / 2);
    orientedContext.rotate(radians);
    orientedContext.scale(flipped ? -1 : 1, 1);
    orientedContext.drawImage(image, -image.naturalWidth / 2, -image.naturalHeight / 2, image.naturalWidth, image.naturalHeight);

    const ratio = ASPECTS.find((item) => item.id === aspect)?.ratio || orientedWidth / orientedHeight;
    let cropWidth = orientedWidth;
    let cropHeight = orientedHeight;
    if (orientedWidth / orientedHeight > ratio) cropWidth = orientedHeight * ratio;
    else cropHeight = orientedWidth / ratio;
    const sx = (orientedWidth - cropWidth) / 2;
    const sy = (orientedHeight - cropHeight) / 2;
    const scale = Math.min(1, 2560 / Math.max(cropWidth, cropHeight));
    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(cropWidth * scale));
    output.height = Math.max(1, Math.round(cropHeight * scale));
    const context = output.getContext("2d", { alpha: false });
    if (!context) throw new Error("Impossible de préparer l'export de cette photo.");
    context.filter = `brightness(${values.brightness}%) contrast(${values.contrast}%) saturate(${values.saturation}%) sepia(${values.warmth / 100}) blur(${values.blur}px)`;
    context.drawImage(oriented, sx, sy, cropWidth, cropHeight, 0, 0, output.width, output.height);
    context.filter = "none";
    if (values.vignette > 0) {
      const radius = Math.max(output.width, output.height) * 0.72;
      const gradient = context.createRadialGradient(output.width / 2, output.height / 2, Math.min(output.width, output.height) * 0.2, output.width / 2, output.height / 2, radius);
      gradient.addColorStop(0, "rgba(0,0,0,0)");
      gradient.addColorStop(1, `rgba(0,0,0,${Math.min(0.72, values.vignette / 90)})`);
      context.fillStyle = gradient;
      context.fillRect(0, 0, output.width, output.height);
    }

    const blob = await new Promise((resolve, reject) => output.toBlob((value) => value ? resolve(value) : reject(new Error("L'export de la photo a échoué.")), "image/jpeg", 0.93));
    const baseName = String(media.name || "sociality-photo").replace(/\.[^.]+$/, "") || "sociality-photo";
    return new File([blob], `${baseName}-retouchee.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  }, [aspect, flipped, media.name, rotation, values]);

  const save = async () => {
    if (saving || loading || error) return;
    setSaving(true);
    setError("");
    try {
      const file = await exportImage();
      await onSave(media, file);
    } catch (cause) {
      setError(cause?.message || "La photo retouchée n'a pas pu être enregistrée.");
    } finally {
      setSaving(false);
    }
  };

  return <div className="fixed inset-0 z-[2147483000] flex flex-col bg-[#08090c] text-white" role="dialog" aria-modal="true" aria-label="Éditeur photo SOCIALITY">
    <header className="flex h-[calc(64px+env(safe-area-inset-top))] shrink-0 items-end gap-3 border-b border-white/10 px-4 pb-3 pt-[env(safe-area-inset-top)] sm:px-6">
      <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[.05] text-white/75 hover:bg-white/10" aria-label="Fermer l'éditeur"><Icon name="close"/></button>
      <div className="min-w-0 flex-1"><p className="text-[9px] font-black uppercase tracking-[.2em] text-[#a78bfa]">SOCIALITY · STUDIO PHOTO</p><h2 className="truncate text-sm font-extrabold">Retoucher la photo</h2></div>
      <button type="button" onClick={save} disabled={saving || loading || !!error || !sourceUrl} className="inline-flex h-10 items-center gap-2 rounded-full bg-[#a78bfa] px-4 text-[11px] font-extrabold text-white shadow-[0_8px_24px_rgba(167,139,250,.22)] transition hover:bg-[#9678ee] disabled:cursor-not-allowed disabled:opacity-45"><Icon name="save" size={16}/>{saving ? "Enregistrement…" : "Enregistrer"}</button>
    </header>

    <div className="grid min-h-0 flex-1 grid-rows-[minmax(180px,1fr)_minmax(200px,42dvh)] overflow-hidden sm:grid-rows-[minmax(0,1fr)_minmax(220px,38dvh)] lg:grid-rows-1 lg:grid-cols-[minmax(0,1fr)_360px]">
      <main className="relative flex min-h-0 items-center justify-center overflow-hidden bg-[radial-gradient(ellipse_at_50%_40%,#24212f_0%,#0c0d12_60%,#08090c_100%)] p-3 sm:p-6">
        {loading && <div className="text-center text-xs text-white/55"><span className="mx-auto mb-3 block h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-[#a78bfa]"/>Chargement de ta photo…</div>}
        {!loading && error && <div className="max-w-sm rounded-2xl border border-rose-300/20 bg-rose-300/[.06] p-5 text-center text-xs text-rose-100">{error}<button type="button" onClick={onClose} className="mt-4 block w-full rounded-full bg-white/10 px-4 py-2.5 font-bold text-white">Fermer</button></div>}
        {sourceUrl && <div className="relative flex max-h-full max-w-full items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/40 p-2 shadow-[0_25px_90px_rgba(0,0,0,.5)]" style={{ aspectRatio: `${activeAspect}`, width: "min(100%, 760px)", maxHeight: "100%" }}>
          <img ref={imgRef} src={sourceUrl} alt="Aperçu de la photo retouchée" onLoad={(event) => setSourceSize({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })} className="h-full w-full select-none object-cover" style={previewStyle} draggable="false"/>
          {values.vignette > 0 && <div className="pointer-events-none absolute inset-2 rounded-xl" style={{ background: `radial-gradient(ellipse at center, transparent 42%, rgba(0,0,0,${Math.min(.65, values.vignette / 100)}) 100%)` }}/ >}
        </div>}
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full border border-white/10 bg-black/55 px-3 py-2 backdrop-blur-xl">
          <button type="button" onClick={() => setRotation((value) => (value + 270) % 360)} className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 hover:bg-white/10" title="Tourner à gauche" aria-label="Tourner à gauche"><Icon name="rotate"/></button>
          <button type="button" onClick={() => setRotation((value) => (value + 90) % 360)} className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 hover:bg-white/10" title="Tourner à droite" aria-label="Tourner à droite"><Icon name="rotate"/></button>
          <span className="mx-1 h-5 w-px bg-white/15"/>
          <button type="button" onClick={() => setFlipped((value) => !value)} className={`flex h-9 w-9 items-center justify-center rounded-full hover:bg-white/10 ${flipped ? "text-[#c9baff]" : "text-white/80"}`} title="Retourner horizontalement" aria-label="Retourner horizontalement"><Icon name="flip"/></button>
          <span className="mx-1 h-5 w-px bg-white/15"/>
          <button type="button" onClick={() => { setValues(PRESETS[0].values); setPreset("original"); setAspect("original"); setRotation(0); setFlipped(false); }} className="flex h-9 w-9 items-center justify-center rounded-full text-white/80 hover:bg-white/10" title="Réinitialiser" aria-label="Réinitialiser"><Icon name="reset"/></button>
        </div>
      </main>

      <aside className="min-h-0 overflow-y-auto border-t border-white/10 bg-[#101116] p-4 pb-[max(18px,env(safe-area-inset-bottom))] lg:border-l lg:border-t-0 lg:p-5">
        <div className="mb-5 flex items-center justify-between"><div><h3 className="text-xs font-extrabold">Filtres</h3><p className="mt-1 text-[9px] text-white/40">Une base rapide, personnalisable ensuite.</p></div><button type="button" onClick={() => setShowAdjustments((value) => !value)} className="rounded-full border border-white/10 px-3 py-2 text-[9px] font-bold text-white/65">{showAdjustments ? "Masquer réglages" : "Réglages"}</button></div>
        <div className="grid grid-cols-5 gap-2">
          {PRESETS.map((item) => <button key={item.id} type="button" onClick={() => applyPreset(item)} className={`min-w-0 rounded-xl border p-1.5 transition ${preset === item.id ? "border-[#a78bfa] bg-[#a78bfa]/10" : "border-white/10 bg-white/[.025] hover:bg-white/[.06]"}`}><span className="mx-auto mb-1.5 block aspect-square w-full rounded-lg bg-[linear-gradient(135deg,#6d5b9b,#29364a,#c28f7b)]" style={{ filter: getFilter(item.values) }}/><span className="block truncate text-[8px] font-bold text-white/75">{item.label}</span></button>)}
        </div>

        <div className="mt-6"><div className="mb-3 flex items-center gap-2"><Icon name="crop" size={16}/><h3 className="text-xs font-extrabold">Format et cadrage</h3></div><div className="grid grid-cols-4 gap-2">{ASPECTS.map((item) => <button key={item.id} type="button" onClick={() => setAspect(item.id)} className={`rounded-xl border px-2 py-2.5 text-[9px] font-bold transition ${aspect === item.id ? "border-[#a78bfa] bg-[#a78bfa]/10 text-[#d9cfff]" : "border-white/10 bg-white/[.025] text-white/55 hover:bg-white/[.06]"}`}>{item.label}</button>)}</div><p className="mt-2 text-[9px] text-white/35">Le cadrage est centré et peut être changé avant l'enregistrement.</p></div>

        {showAdjustments && <div className="mt-6 space-y-4"><h3 className="text-xs font-extrabold">Réglages fins</h3>{CONTROL_CONFIG.map((control) => <label key={control.key} className="block"><span className="mb-2 flex items-center justify-between text-[10px] font-semibold text-white/70"><span>{control.label}</span><span className="tabular-nums text-white/40">{values[control.key]}{control.unit}</span></span><input type="range" min={control.min} max={control.max} step={control.key === "blur" ? 0.5 : 1} value={values[control.key]} onChange={(event) => changeValue(control.key, event.target.value)} className="w-full accent-[#a78bfa]"/></label>)}</div>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-300/20 bg-rose-300/[.06] p-3 text-[10px] text-rose-100">{error}</p>}
        <div className="mt-6 rounded-xl border border-white/[.07] bg-white/[.025] p-3"><p className="text-[9px] leading-4 text-white/40">La photo retouchée remplacera ce média dans la publication. L'original sera nettoyé du stockage après confirmation de l'enregistrement.</p></div>
        <button type="button" onClick={save} disabled={saving || loading || !!error || !sourceUrl} className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#a78bfa] text-[11px] font-extrabold text-white transition hover:bg-[#9678ee] disabled:opacity-45">{saving ? "Enregistrement…" : "Enregistrer la photo retouchée"}</button>
      </aside>
    </div>
  </div>;
}
