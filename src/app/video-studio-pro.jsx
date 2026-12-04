"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "./video-studio-pro.css";

const DB_NAME = "sociality-video-studio-v34";
const DB_STORE = "projects";
const MAX_FILE_BYTES = 100 * 1024 * 1024;
const MAX_PROJECT_BYTES = 300 * 1024 * 1024;

function makeId() {
  return globalThis.crypto?.randomUUID?.() || `clip-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function openProjectsDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("Le stockage local des brouillons n'est pas disponible dans ce navigateur."));
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DB_STORE)) db.createObjectStore(DB_STORE, { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Ouverture du stockage des brouillons impossible."));
  });
}

async function readAllProjects() {
  const db = await openProjectsDb();
  try {
    return await new Promise((resolve, reject) => {
      const request = db.transaction(DB_STORE, "readonly").objectStore(DB_STORE).getAll();
      request.onsuccess = () => resolve(Array.isArray(request.result) ? request.result.sort((a, b) => b.updatedAt - a.updatedAt) : []);
      request.onerror = () => reject(request.error);
    });
  } finally { db.close(); }
}

async function writeProject(project) {
  const db = await openProjectsDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).put(project);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error || new Error("Sauvegarde du brouillon impossible."));
      tx.onabort = () => reject(tx.error || new Error("Sauvegarde interrompue."));
    });
  } finally { db.close(); }
}

async function removeProject(id) {
  const db = await openProjectsDb();
  try {
    await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readwrite");
      tx.objectStore(DB_STORE).delete(id);
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function mediaDuration(file, url, type) {
  if (type === "image") return Promise.resolve(4);
  return new Promise((resolve) => {
    const video = document.createElement("video");
    video.preload = "metadata";
    video.onloadedmetadata = () => {
      const duration = Number(video.duration);
      resolve(Number.isFinite(duration) && duration > 0 ? duration : 5);
    };
    video.onerror = () => resolve(0);
    video.src = url;
  });
}

function formatTime(value) {
  const seconds = Math.max(0, Number(value) || 0);
  return `${Math.floor(seconds / 60).toString().padStart(2, "0")}:${Math.floor(seconds % 60).toString().padStart(2, "0")}`;
}

function drawMedia(ctx, media, width, height, fit = "cover") {
  if (!media) return;
  const sourceWidth = media.videoWidth || media.naturalWidth || media.width || 1;
  const sourceHeight = media.videoHeight || media.naturalHeight || media.height || 1;
  const scale = fit === "contain" ? Math.min(width / sourceWidth, height / sourceHeight) : Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const x = (width - drawWidth) / 2;
  const y = (height - drawHeight) / 2;
  try { ctx.drawImage(media, x, y, drawWidth, drawHeight); } catch { /* Wait for the next frame. */ }
}

export default function VideoStudioPro({ onClose, onNotify, onPublish, isAuthenticated = false, isPremium = false }) {
  const [step, setStep] = useState(1);
  const [projectId, setProjectId] = useState(() => makeId());
  const [projectName, setProjectName] = useState("Mon premier montage");
  const [clips, setClips] = useState([]);
  const [selectedId, setSelectedId] = useState("");
  const [musicFile, setMusicFile] = useState(null);
  const [musicUrl, setMusicUrl] = useState("");
  const [title, setTitle] = useState("");
  const [caption, setCaption] = useState("");
  const [format, setFormat] = useState("9:16");
  const [speed, setSpeed] = useState(1);
  const [fit, setFit] = useState("cover");
  const [titleColor, setTitleColor] = useState("#ffffff");
  const [audience, setAudience] = useState("Public");
  const [comments, setComments] = useState(true);
  const [enhancementMode, setEnhancementMode] = useState("standard");
  const [drafts, setDrafts] = useState([]);
  const [hydrated, setHydrated] = useState(false);
  const [saveStatus, setSaveStatus] = useState("Brouillon local prêt");
  const [exportStatus, setExportStatus] = useState("");
  const [exportProgress, setExportProgress] = useState(0);
  const [exportUrl, setExportUrl] = useState("");
  const [exportFile, setExportFile] = useState(null);
  const [publishing, setPublishing] = useState(false);
  const [publishProgress, setPublishProgress] = useState(0);
  const [publishStatus, setPublishStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [previewIndex, setPreviewIndex] = useState(0);
  const [projectBytes, setProjectBytes] = useState(0);
  const importRef = useRef(null);
  const previewRef = useRef(null);
  const autoSaveTimer = useRef(null);

  const selectedClip = clips.find((clip) => clip.id === selectedId) || clips[0] || null;
  const totalDuration = useMemo(() => clips.reduce((sum, clip) => sum + Math.max(0.2, Number(clip.trimEnd || clip.duration) - Number(clip.trimStart || 0)) / Math.max(0.25, speed), 0), [clips, speed]);
  const formatSize = useMemo(() => format === "9:16" ? { width: 720, height: 1280 } : format === "1:1" ? { width: 720, height: 720 } : { width: 1280, height: 720 }, [format]);

  useEffect(() => {
    let active = true;
    readAllProjects().then((items) => { if (active) setDrafts(items); }).catch(() => { if (active) setSaveStatus("Brouillons locaux indisponibles"); }).finally(() => { if (active) setHydrated(true); });
    return () => { active = false; };
  }, []);

  useEffect(() => () => {
    clips.forEach((clip) => { if (clip.url) URL.revokeObjectURL(clip.url); });
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
  // Object URLs are owned by the component; the cleanup intentionally runs on unmount.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const currentProjectRecord = useCallback(() => ({
    id: projectId,
    name: projectName.trim().slice(0, 64) || "Montage sans titre",
    clips: clips.map(({ id, name, type, file, duration, trimStart, trimEnd }) => ({ id, name, type, file, duration, trimStart, trimEnd })),
    musicFile,
    title,
    caption,
    format,
    speed,
    fit,
    titleColor,
    audience,
    comments,
    updatedAt: Date.now(),
  }), [projectId, projectName, clips, musicFile, title, caption, format, speed, fit, titleColor, audience, comments]);

  const saveDraft = useCallback(async (notifyUser = false) => {
    if (!clips.length) {
      if (notifyUser) onNotify?.("Ajoute au moins un clip avant d'enregistrer le montage.");
      return;
    }
    try {
      setSaveStatus("Enregistrement du brouillon…");
      const record = currentProjectRecord();
      await writeProject(record);
      const list = await readAllProjects();
      setDrafts(list);
      setSaveStatus(`Enregistré sur cet appareil · ${new Date(record.updatedAt).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`);
      if (notifyUser) onNotify?.("Brouillon vidéo enregistré sur cet appareil.");
    } catch (saveError) {
      setSaveStatus("Échec de sauvegarde");
      if (notifyUser) onNotify?.(saveError?.message || "Le brouillon n'a pas pu être enregistré.");
    }
  }, [clips.length, currentProjectRecord, onNotify]);

  useEffect(() => {
    if (!hydrated || !clips.length) return undefined;
    if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current);
    autoSaveTimer.current = setTimeout(() => { void saveDraft(false); }, 900);
    return () => { if (autoSaveTimer.current) clearTimeout(autoSaveTimer.current); };
  }, [hydrated, clips, musicFile, title, caption, format, speed, fit, titleColor, audience, comments, saveDraft]);

  const addFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    setError("");
    const currentBytes = clips.reduce((sum, clip) => sum + (clip.file?.size || 0), musicFile?.size || 0);
    let remainingBytes = MAX_PROJECT_BYTES - currentBytes;
    const additions = [];
    for (const file of files) {
      const type = file.type || "";
      const isVideo = type.startsWith("video/") || /\.(mp4|webm|mov|m4v)$/i.test(file.name);
      const isImage = type.startsWith("image/") || /\.(jpe?g|png|webp|avif)$/i.test(file.name);
      if (!isVideo && !isImage) { setError(`${file.name} : format non pris en charge.`); continue; }
      if (file.size < 16 || file.size > MAX_FILE_BYTES) { setError(`${file.name} : 100 Mo maximum par média.`); continue; }
      if (file.size > remainingBytes) { setError("Le projet dépasse la limite locale de 300 Mo."); break; }
      remainingBytes -= file.size;
      const clipType = isVideo ? "video" : "image";
      const url = URL.createObjectURL(file);
      const duration = await mediaDuration(file, url, clipType);
      if (clipType === "video" && !duration) {
        URL.revokeObjectURL(url);
        setError(`${file.name} : la vidéo ne peut pas être lue par ce navigateur.`);
        continue;
      }
      additions.push({ id: makeId(), file, url, name: file.name, type: clipType, duration: Math.max(0.2, duration), trimStart: 0, trimEnd: Math.max(0.2, duration) });
    }
    if (additions.length) {
      setClips((current) => [...current, ...additions]);
      setSelectedId((current) => current || additions[0].id);
      setPreviewIndex(0);
      setSaveStatus("Modifications à sauvegarder…");
    }
  };

  const moveClip = (id, direction) => {
    setClips((current) => {
      const index = current.findIndex((clip) => clip.id === id);
      const target = index + direction;
      if (index < 0 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const removeClip = (id) => {
    setClips((current) => {
      const removed = current.find((clip) => clip.id === id);
      if (removed?.url) URL.revokeObjectURL(removed.url);
      const next = current.filter((clip) => clip.id !== id);
      if (selectedId === id) setSelectedId(next[0]?.id || "");
      return next;
    });
  };

  const updateSelected = (patch) => {
    if (!selectedClip) return;
    setClips((current) => current.map((clip) => clip.id === selectedClip.id ? { ...clip, ...patch } : clip));
  };

  const loadDraft = async (record) => {
    if (!record || !Array.isArray(record.clips)) return;
    clips.forEach((clip) => clip.url && URL.revokeObjectURL(clip.url));
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    const restored = record.clips.map((clip) => ({ ...clip, url: URL.createObjectURL(clip.file) }));
    setProjectId(record.id || makeId());
    setProjectName(record.name || "Projet récupéré");
    setClips(restored);
    setSelectedId(restored[0]?.id || "");
    setMusicFile(record.musicFile || null);
    setMusicUrl(record.musicFile ? URL.createObjectURL(record.musicFile) : "");
    setTitle(record.title || ""); setCaption(record.caption || ""); setFormat(record.format || "9:16");
    setSpeed(Number(record.speed) || 1); setFit(record.fit || "cover"); setTitleColor(record.titleColor || "#ffffff");
    setAudience(record.audience || "Public"); setComments(record.comments !== false);
    setStep(2); setExportUrl(""); setExportFile(null); setSaveStatus("Brouillon récupéré depuis cet appareil.");
  };

  const chooseMusic = (file) => {
    if (!file) return;
    if (!file.type.startsWith("audio/")) return setError("Choisis un fichier audio compatible.");
    if (file.size > 30 * 1024 * 1024) return setError("La piste audio doit faire 30 Mo maximum.");
    if (musicUrl) URL.revokeObjectURL(musicUrl);
    setMusicFile(file);
    setMusicUrl(URL.createObjectURL(file));
    setError("");
  };

  const exportVideo = async () => {
    if (!clips.length || busy) return;
    setBusy(true); setError(""); setExportStatus("Préparation du rendu…"); setExportProgress(0);
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    setExportUrl(""); setExportFile(null);
    let audioContext = null;
    let raf = 0;
    let recorder = null;
    try {
      if (!("MediaRecorder" in window) || !HTMLCanvasElement.prototype.captureStream) throw new Error("L'export vidéo n'est pas pris en charge par ce navigateur. Essaie Chrome ou Edge récent.");
      const canvas = document.createElement("canvas");
      canvas.width = formatSize.width; canvas.height = formatSize.height;
      const ctx = canvas.getContext("2d", { alpha: false });
      if (!ctx) throw new Error("Impossible de créer la surface de rendu vidéo.");
      const canvasStream = canvas.captureStream(30);
      let video = null; let image = null;
      const draw = () => {
        ctx.fillStyle = "#050608"; ctx.fillRect(0, 0, canvas.width, canvas.height);
        if (video && video.readyState >= 2) drawMedia(ctx, video, canvas.width, canvas.height, fit);
        else if (image?.complete && image.naturalWidth) drawMedia(ctx, image, canvas.width, canvas.height, fit);
        if (title.trim()) {
          const fontSize = Math.max(24, Math.round(canvas.width * 0.055));
          ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
          ctx.textAlign = "center"; ctx.textBaseline = "middle";
          const lines = title.trim().slice(0, 100).match(/.{1,28}(?:\s|$)|.{1,28}/g) || [];
          const lineHeight = fontSize * 1.25;
          const startY = canvas.height * 0.78 - ((lines.length - 1) * lineHeight) / 2;
          lines.slice(0, 3).forEach((line, index) => {
            const text = line.trim();
            const width = Math.min(canvas.width - 50, ctx.measureText(text).width + 36);
            ctx.fillStyle = "rgba(0,0,0,.42)"; ctx.fillRect((canvas.width - width) / 2, startY + index * lineHeight - fontSize * .72, width, fontSize * 1.4);
            ctx.fillStyle = titleColor; ctx.shadowColor = "rgba(0,0,0,.75)"; ctx.shadowBlur = 8;
            ctx.fillText(text, canvas.width / 2, startY + index * lineHeight);
          });
          ctx.shadowBlur = 0;
        }
        raf = requestAnimationFrame(draw);
      };
      const tracks = [...canvasStream.getVideoTracks()];
      let musicElement = null;
      if ("AudioContext" in window || "webkitAudioContext" in window) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        audioContext = new AudioContextClass();
        const destination = audioContext.createMediaStreamDestination();
        video = document.createElement("video");
        video.playsInline = true; video.preload = "auto"; video.volume = 1;
        const videoSource = audioContext.createMediaElementSource(video);
        videoSource.connect(destination);
        if (musicFile) {
          musicElement = document.createElement("audio");
          musicElement.src = URL.createObjectURL(musicFile);
          musicElement.preload = "auto";
          const musicSource = audioContext.createMediaElementSource(musicElement);
          const musicGain = audioContext.createGain(); musicGain.gain.value = 0.65;
          musicSource.connect(musicGain); musicGain.connect(destination);
        }
        tracks.push(...destination.stream.getAudioTracks());
        await audioContext.resume();
      } else {
        video = document.createElement("video"); video.playsInline = true; video.preload = "auto";
      }
      const mimeTypes = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"];
      const mimeType = mimeTypes.find((type) => MediaRecorder.isTypeSupported(type));
      recorder = new MediaRecorder(new MediaStream(tracks), mimeType ? { mimeType, videoBitsPerSecond: 5_000_000 } : undefined);
      const chunks = [];
      const stopped = new Promise((resolve, reject) => {
        recorder.ondataavailable = (event) => { if (event.data?.size) chunks.push(event.data); };
        recorder.onstop = resolve;
        recorder.onerror = () => reject(recorder.error || new Error("Échec pendant l'encodage vidéo."));
      });
      recorder.start(300);
      draw();
      if (musicElement) { musicElement.currentTime = 0; musicElement.play().catch(() => {}); }

      for (let index = 0; index < clips.length; index += 1) {
        const clip = clips[index];
        setExportStatus(`Rendu du média ${index + 1}/${clips.length} · ${clip.name}`);
        if (clip.type === "image") {
          image = new Image(); image.src = clip.url;
          await new Promise((resolve, reject) => { image.onload = resolve; image.onerror = () => reject(new Error(`Impossible de lire ${clip.name}.`)); });
          video.pause(); video.removeAttribute("src"); video.load();
          const duration = Math.max(0.5, Number(clip.trimEnd || clip.duration) - Number(clip.trimStart || 0)) / speed;
          await new Promise((resolve) => setTimeout(resolve, duration * 1000));
        } else {
          image = null;
          video.src = clip.url; video.load();
          await new Promise((resolve, reject) => {
            video.onloadedmetadata = resolve;
            video.onerror = () => reject(new Error(`La vidéo ${clip.name} ne peut pas être décodée.`));
          });
          const startAt = Math.max(0, Number(clip.trimStart) || 0);
          const endAt = Math.min(Number(video.duration) || Number(clip.trimEnd), Number(clip.trimEnd) || Number(video.duration));
          video.currentTime = startAt;
          await new Promise((resolve) => { video.onseeked = resolve; setTimeout(resolve, 1500); });
          video.playbackRate = speed;
          await video.play();
          await new Promise((resolve) => {
            const check = () => {
              setExportProgress(Math.min(98, Math.round(((index + Math.max(0, video.currentTime - startAt) / Math.max(.1, endAt - startAt)) / clips.length) * 100)));
              if (video.ended || video.currentTime >= endAt - 0.03) { video.pause(); resolve(); }
              else setTimeout(check, 40);
            };
            check();
          });
        }
        setExportProgress(Math.round(((index + 1) / clips.length) * 100));
      }
      if (musicElement) musicElement.pause();
      if (video) video.pause();
      if (raf) cancelAnimationFrame(raf);
      recorder.stop();
      await stopped;
      const output = new Blob(chunks, { type: recorder.mimeType || "video/webm" });
      if (!output.size) throw new Error("L'export est vide. Vérifie que les médias peuvent être lus dans ton navigateur.");
      const extension = output.type.includes("mp4") ? "mp4" : "webm";
      const file = new File([output], `${(projectName || "sociality-montage").replace(/[^a-z0-9-_]+/gi, "-")}.${extension}`, { type: output.type });
      setExportFile(file); setExportUrl(URL.createObjectURL(file)); setExportProgress(100);
      setExportStatus(`Export terminé · fichier ${extension.toUpperCase()} prêt à télécharger.`);
      onNotify?.(`Montage exporté en ${extension.toUpperCase()} sur ton appareil.`);
    } catch (exportError) {
      setError(exportError?.message || "L'export vidéo a échoué.");
      setExportStatus("Export interrompu");
      try { if (recorder?.state === "recording") recorder.stop(); } catch { /* noop */ }
    } finally {
      if (raf) cancelAnimationFrame(raf);
      try { if (audioContext && audioContext.state !== "closed") await audioContext.close(); } catch { /* noop */ }
      setBusy(false);
    }
  };

  const canPublishServer = Boolean(isAuthenticated && typeof onPublish === "function");

  const publishExport = async () => {
    if (!isAuthenticated) {
      setError("Connecte-toi à SOCIALITY avant de publier ta vidéo.");
      return;
    }
    if (typeof onPublish !== "function") {
      setError("Le service de publication n'est pas raccordé à cette version de SOCIALITY.");
      return;
    }
    if (publishing || busy) return;

    setError("");
    setPublishing(true);
    setPublishProgress(0);
    setPublishStatus("Vérification du fichier exporté…");
    try {
      let publishFile = exportFile;
      // Keep the object URL as a recovery source: in some browser state-restores
      // the preview/download link survives while the in-memory File reference
      // has been cleared. Rebuild the File before reporting it as missing.
      if ((!publishFile || typeof publishFile.slice !== "function" || !publishFile.size) && exportUrl) {
        const recovered = await fetch(exportUrl);
        if (!recovered.ok) throw new Error(`Le fichier exporté n'est plus accessible (HTTP ${recovered.status}). Refais l'export avant de publier.`);
        const blob = await recovered.blob();
        if (!blob.size) throw new Error("Le téléchargement local de l'export est vide. Refais l'export avant de publier.");
        const mimeType = blob.type || "video/webm";
        const extension = mimeType.includes("mp4") ? "mp4" : "webm";
        publishFile = new File([blob], `${(projectName || "sociality-montage").replace(/[^a-z0-9-_]+/gi, "-")}.${extension}`, { type: mimeType });
        setExportFile(publishFile);
      }
      if (!publishFile || typeof publishFile.slice !== "function" || !publishFile.size) {
        throw new Error("Le fichier vidéo exporté est introuvable. Clique d'abord sur « Exporter le montage », puis attends la fin de l'export.");
      }
      const result = await onPublish(publishFile, {
        caption,
        audience,
        category: "Créativité",
        comments,
        title,
        enhancementMode,
      }, (value) => {
        const progress = Math.max(0, Math.min(100, Number(value) || 0));
        setPublishProgress(progress);
        setPublishStatus(progress < 95 ? `Envoi de la vidéo… ${progress}%` : "Vérification du fichier et enregistrement de la publication…");
      });
      if (!result?.ok || !result?.post?.id) {
        throw new Error("SOCIALITY n'a pas confirmé l'enregistrement de cette vidéo.");
      }
      setPublishProgress(100);
      setPublishStatus(result.videoJob?.id
        ? `Vidéo publiée · ALGO ${result.videoJob.mode === "premium" ? "Pro" : "Standard"} en file de traitement.`
        : "Vidéo publiée et confirmée dans le fil SOCIALITY.");
    } catch (publishError) {
      setError(publishError?.message || "La publication vidéo a échoué. Ton export reste disponible sur cet appareil.");
      const publishCode = publishError?.code ? ` · ${publishError.code}` : "";
      const publishReason = String(publishError?.message || "Échec de publication").replace(/\s+/g, " ").slice(0, 180);
      setPublishStatus(`Échec${publishCode} · ${publishReason} · export conservé.`);
    } finally {
      setPublishing(false);
    }
  };

  return (
    <main className="svs-root">
      <header className="svs-header">
        <div><span className="svs-eyebrow">SOCIALITY CREATE · PHASE 4</span><h1>Video Studio <span>PRO</span></h1><p>Un montage multipiste simple, précis et sauvegardé localement.</p></div>
        <div className="svs-header-actions"><span className="svs-save-indicator">● {saveStatus}</span><button type="button" className="svs-ghost" onClick={onClose}>Fermer le studio</button></div>
      </header>

      <nav className="svs-steps" aria-label="Étapes de création">
        {["Importer", "Monter", "Publier"].map((label, index) => <button type="button" key={label} className={step === index + 1 ? "active" : step > index + 1 ? "done" : ""} onClick={() => { if (index === 0 || clips.length) setStep(index + 1); }}><b>0{index + 1}</b><span>{label}</span></button>)}
      </nav>

      {error && <div className="svs-alert" role="alert">{error}<button type="button" onClick={() => setError("")}>Fermer</button></div>}

      {step === 1 && <section className="svs-step-grid">
        <div className="svs-panel">
          <span className="svs-kicker">01 · MÉDIAS DU PROJET</span><h2>Construis ta séquence</h2><p className="svs-muted">Importe plusieurs clips vidéo et photos. Tu pourras les réordonner, les rogner et les assembler dans la timeline.</p>
          <div className="svs-dropzone" onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void addFiles(event.dataTransfer.files); }}>
            <div className="svs-drop-icon">＋</div><b>Glisse tes médias ici</b><span>ou importe depuis ton appareil · MP4, WebM, MOV, JPG, PNG, WebP</span>
            <button type="button" className="svs-primary" onClick={() => importRef.current?.click()}>Importer plusieurs médias</button>
            <input ref={importRef} type="file" multiple accept="video/mp4,video/webm,video/quicktime,image/jpeg,image/png,image/webp,.mov,.m4v" onChange={(event) => { void addFiles(event.target.files); event.target.value = ""; }} hidden />
            <small>100 Mo maximum par fichier · 300 Mo par projet · brouillon local à cet appareil</small>
          </div>
          <label className="svs-field">Nom du projet<input value={projectName} onChange={(event) => setProjectName(event.target.value)} maxLength={64} /></label>
          <div className="svs-draft-list"><div className="svs-row-between"><b>Brouillons de cet appareil</b><button type="button" className="svs-text-button" onClick={() => void readAllProjects().then(setDrafts).catch((e) => setError(e.message))}>Actualiser</button></div>
            {drafts.length ? drafts.slice(0, 5).map((draft) => <div className="svs-draft-row" key={draft.id}><span><b>{draft.name}</b><small>{draft.clips?.length || 0} média(s) · modifié le {new Date(draft.updatedAt).toLocaleString("fr-FR")}</small></span><button type="button" className="svs-ghost" onClick={() => void loadDraft(draft)}>Reprendre</button><button type="button" className="svs-danger" onClick={() => void removeProject(draft.id).then(() => setDrafts((items) => items.filter((item) => item.id !== draft.id))).catch((e) => setError(e?.message || "Suppression du brouillon impossible."))}>Supprimer</button></div>) : <p className="svs-muted svs-empty">Aucun brouillon enregistré pour le moment.</p>}
          </div>
        </div>
        <aside className="svs-panel svs-panel-dark"><span className="svs-kicker">APERÇU DU PROJET</span><h2>{clips.length} média(s)</h2><div className="svs-summary"><strong>{formatTime(totalDuration)}</strong><span>durée estimée</span></div><div className="svs-clip-list">{clips.map((clip, index) => <div className="svs-clip-row" key={clip.id}><span className="svs-clip-index">{String(index + 1).padStart(2, "0")}</span><span className="svs-clip-copy"><b>{clip.name}</b><small>{clip.type === "video" ? "Vidéo" : "Photo"} · {formatTime(clip.duration)}</small></span><button type="button" className="svs-icon-button" onClick={() => removeClip(clip.id)} aria-label="Supprimer le média">×</button></div>)}</div><button type="button" className="svs-primary svs-wide" disabled={!clips.length} onClick={() => setStep(2)}>Continuer vers le montage →</button></aside>
      </section>}

      {step === 2 && <section className="svs-editor-layout">
        <div className="svs-editor-main">
          <div className="svs-panel svs-preview-panel"><div className="svs-row-between"><div><span className="svs-kicker">02 · PRÉVISUALISATION</span><h2>Ton montage en cours</h2></div><select className="svs-small-select" value={format} onChange={(event) => setFormat(event.target.value)}><option value="9:16">Vertical 9:16</option><option value="1:1">Carré 1:1</option><option value="16:9">Horizontal 16:9</option></select></div>
            <div className={`svs-stage svs-stage-${format.replace(":", "-")}`}>
              {selectedClip ? (selectedClip.type === "video" ? <video ref={previewRef} key={selectedClip.id} src={selectedClip.url} controls playsInline className="svs-stage-media" style={{ objectFit: fit }} /> : <img key={selectedClip.id} src={selectedClip.url} alt={selectedClip.name} className="svs-stage-media" style={{ objectFit: fit }} />) : <div className="svs-stage-empty">Importe des médias pour commencer.</div>}
              {title.trim() && <div className="svs-title-preview" style={{ color: titleColor }}>{title}</div>}
            </div>
            <div className="svs-preview-controls"><button type="button" className="svs-ghost" onClick={() => setSelectedId(clips[Math.max(0, clips.findIndex((c) => c.id === selectedId) - 1)]?.id || clips[0]?.id || "")} disabled={!clips.length}>← Média précédent</button><span>{clips.findIndex((c) => c.id === selectedId) + 1 || 0} / {clips.length}</span><button type="button" className="svs-ghost" onClick={() => setSelectedId(clips[Math.min(clips.length - 1, clips.findIndex((c) => c.id === selectedId) + 1)]?.id || "")} disabled={!clips.length}>Média suivant →</button></div>
          </div>

          <div className="svs-panel"><div className="svs-row-between"><div><span className="svs-kicker">TIMELINE MULTIPISTE</span><h2>Organise tes pistes</h2></div><button type="button" className="svs-ghost" onClick={() => importRef.current?.click()}>＋ Ajouter des médias</button></div>
            <div className="svs-track"><div className="svs-track-label">VIDÉO / PHOTO</div><div className="svs-track-items">{clips.map((clip, index) => <button type="button" key={clip.id} className={`svs-timeline-clip ${clip.id === selectedId ? "selected" : ""}`} onClick={() => setSelectedId(clip.id)}><b>{String(index + 1).padStart(2, "0")} · {clip.name}</b><small>{formatTime(Math.max(0, clip.trimEnd - clip.trimStart))}</small></button>)}</div></div>
            <div className="svs-track"><div className="svs-track-label">AUDIO</div><div className="svs-track-items">{musicFile ? <div className="svs-audio-clip"><b>♫ {musicFile.name}</b><small>Piste audio ajoutée</small><button type="button" onClick={() => { if (musicUrl) URL.revokeObjectURL(musicUrl); setMusicFile(null); setMusicUrl(""); }}>Retirer</button></div> : <label className="svs-audio-add">＋ Ajouter une piste audio<input type="file" accept="audio/*,.mp3,.m4a,.wav,.ogg" onChange={(event) => { chooseMusic(event.target.files?.[0]); event.target.value = ""; }} hidden /></label>}</div></div>
            <div className="svs-track"><div className="svs-track-label">TEXTE</div><div className="svs-track-items"><div className="svs-text-clip">TITRE · {title.trim() || "Ajoute un texte dans les réglages"}</div></div></div>
          </div>
        </div>

        <aside className="svs-panel svs-settings"><span className="svs-kicker">OUTILS DU CLIP</span><h2>{selectedClip?.name || "Aucun clip sélectionné"}</h2>
          {selectedClip && <><label className="svs-field">Début · {selectedClip.trimStart.toFixed(1)} s<input type="range" min="0" max={Math.max(0.2, selectedClip.duration)} step="0.1" value={selectedClip.trimStart} onChange={(event) => updateSelected({ trimStart: Math.min(Number(event.target.value), selectedClip.trimEnd - 0.2) })} /></label><label className="svs-field">Fin · {selectedClip.trimEnd.toFixed(1)} s<input type="range" min={Math.min(selectedClip.duration, selectedClip.trimStart + 0.2)} max={Math.max(0.2, selectedClip.duration)} step="0.1" value={selectedClip.trimEnd} onChange={(event) => updateSelected({ trimEnd: Math.max(Number(event.target.value), selectedClip.trimStart + 0.2) })} /></label><div className="svs-button-pair"><button type="button" className="svs-ghost" onClick={() => moveClip(selectedClip.id, -1)}>↑ Monter</button><button type="button" className="svs-ghost" onClick={() => moveClip(selectedClip.id, 1)}>↓ Descendre</button></div><button type="button" className="svs-danger svs-wide" onClick={() => removeClip(selectedClip.id)}>Supprimer ce clip</button></>}
          <label className="svs-field">Vitesse de lecture<select value={speed} onChange={(event) => setSpeed(Number(event.target.value))}><option value="0.5">0,5× · ralenti</option><option value="0.75">0,75×</option><option value="1">1× · normale</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option><option value="2">2×</option></select></label>
          <label className="svs-field">Cadrage<select value={fit} onChange={(event) => setFit(event.target.value)}><option value="cover">Remplir le cadre</option><option value="contain">Afficher toute l'image</option></select></label>
          <label className="svs-field">Texte superposé<input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={100} placeholder="Ton titre à l'écran" /></label>
          <label className="svs-field">Couleur du texte<input type="color" value={titleColor} onChange={(event) => setTitleColor(event.target.value)} /></label>
          <div className="svs-button-pair"><button type="button" className="svs-ghost" onClick={() => setStep(1)}>← Importer</button><button type="button" className="svs-primary" onClick={() => setStep(3)} disabled={!clips.length}>Passer à publier →</button></div>
          <button type="button" className="svs-ghost svs-wide" onClick={() => void saveDraft(true)}>Enregistrer le brouillon</button>
        </aside>
      </section>}

      {step === 3 && <section className="svs-step-grid">
        <div className="svs-panel"><span className="svs-kicker">03 · FINALISATION</span><h2>Prépare la publication</h2><label className="svs-field">Légende<textarea value={caption} onChange={(event) => setCaption(event.target.value)} maxLength={2200} rows={5} placeholder="Raconte ce qui se passe dans ta vidéo…" /></label><label className="svs-field">Audience<select value={audience} onChange={(event) => setAudience(event.target.value)}><option>Public</option><option>Abonnés</option><option>Privé</option></select></label><label className="svs-checkbox"><input type="checkbox" checked={comments} onChange={(event) => setComments(event.target.checked)} />Autoriser les commentaires</label>
          <section className="svs-enhancement-card" aria-labelledby="svs-enhancement-title">
            <div className="svs-enhancement-heading"><span className="svs-enhancement-icon">✦</span><div><span className="svs-kicker">ALGO · VIDEO ENGINE</span><h3 id="svs-enhancement-title">Améliorer ma vidéo</h3></div></div>
            <label className="svs-field">Profil de traitement<select value={enhancementMode} onChange={(event) => setEnhancementMode(event.target.value)}>
              <option value="none">Aucun traitement supplémentaire</option>
              <option value="standard">Standard · inclus</option>
              <option value="premium" disabled={!isPremium}>ALGO Pro · Premium {!isPremium ? "(accès requis)" : ""}</option>
            </select></label>
            <p className="svs-enhancement-copy">{enhancementMode === "premium" ? "Débruitage et netteté renforcés, corrections visuelles avancées et variantes jusqu'à 2160p lorsque la source le permet." : enhancementMode === "standard" ? "Nettoyage léger, netteté modérée et création de versions adaptées à la diffusion. Le fichier original est conservé." : "La vidéo sera publiée sans traitement additionnel ; l'original reste disponible."}</p>
            <p className="svs-enhancement-footnote">Le traitement démarre après confirmation du serveur. Les filtres actuellement disponibles sont calculés par FFmpeg ; ils ne constituent pas un modèle neuronal génératif. Une sortie 2160p rééchantillonnée n'ajoute pas de détails natifs perdus.</p>
          </section>
          <div className="svs-button-pair"><button type="button" className="svs-ghost" onClick={() => setStep(2)}>← Retour au montage</button><button type="button" className="svs-primary" onClick={() => void saveDraft(true)}>Enregistrer le projet</button></div></div>
        <aside className="svs-panel svs-panel-dark"><span className="svs-kicker">EXPORT & PUBLICATION</span><h2>Ton fichier final</h2><div className="svs-summary"><strong>{formatTime(totalDuration)}</strong><span>{clips.length} média(s) · {format}</span></div><button type="button" className="svs-primary svs-wide" disabled={busy || publishing || !clips.length} onClick={() => void exportVideo()}>{busy ? "Export en cours…" : "Exporter le montage WebM"}</button>{busy && <div className="svs-progress"><span style={{ width: `${exportProgress}%` }} /></div>}{exportStatus && <p className="svs-muted">{exportStatus}</p>}{exportUrl && <a className="svs-download" href={exportUrl} download={exportFile?.name || "sociality-video.webm"}>Télécharger la vidéo exportée</a>}
          <div className="svs-server-note svs-server-note-ready"><b>Publication sur SOCIALITY</b><p>{!isAuthenticated ? "Connecte-toi à ton compte pour publier. Ton export local reste téléchargeable." : !exportFile ? "Exporte d'abord ton montage. Le bouton de publication s'activera avec le fichier final." : "L'envoi direct vers Neon Object Storage et la confirmation PostgreSQL seront vérifiés pendant la publication. SOCIALITY ne considérera la vidéo publiée qu'après confirmation du serveur."}</p><button type="button" className="svs-publish-button" disabled={!canPublishServer || !exportFile || busy || publishing} onClick={() => void publishExport()}>{publishing ? "Publication en cours…" : "Publier sur SOCIALITY"}</button>{publishing && <div className="svs-progress"><span style={{ width: `${publishProgress}%` }} /></div>}{publishStatus && <p className="svs-publish-status" role="status">{publishStatus}</p>}</div>
          <p className="svs-tiny">Les brouillons sont enregistrés sur cet appareil via IndexedDB. Le fichier vidéo est transféré vers Neon uniquement lorsque tu confirmes la publication.</p></aside>
      </section>}

      <footer className="svs-footer"><span>{saveStatus}</span><span>{isAuthenticated ? "Session SOCIALITY connectée" : "Connecte-toi pour publier sur ton compte"} · Brouillons locaux · Publication confirmée par le serveur</span></footer>
    </main>
  );
}
