"use client";

import { useEffect, useRef, useState } from "react";

const DISMISS_KEY = "sociality-pwa-unified-beta-dismissed-until";
const DEVICE_OPTIONS = [
  { id: "android", label: "Android", detail: "Téléphone ou tablette Android", icon: "▣" },
  { id: "iphone", label: "iPhone", detail: "iOS · Safari recommandé", icon: "▯" },
  { id: "ipad", label: "iPad", detail: "iPadOS · Safari recommandé", icon: "▱" },
  { id: "windows", label: "Windows / PC", detail: "Ordinateur Windows", icon: "▦" },
  { id: "mac", label: "Mac", detail: "macOS · Safari, Chrome ou Edge", icon: "⌘" },
  { id: "other", label: "Autre appareil", detail: "Autre ordinateur ou tablette", icon: "◇" },
];

function isStandaloneMode() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function detectDevice() {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  if (/ipad/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ipad";
  if (/iphone|ipod/i.test(ua)) return "iphone";
  if (/android/i.test(ua)) return "android";
  if (/windows/i.test(ua)) return "windows";
  if (/macintosh|mac os/i.test(ua)) return "mac";
  return "other";
}

function detectBrowser() {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent || "";
  if (/edg\//i.test(ua)) return "edge";
  if (/firefox\//i.test(ua)) return "firefox";
  if (/crios|chrome\//i.test(ua) && !/edg\//i.test(ua)) return "chrome";
  if (/safari\//i.test(ua) && !/chrome|crios|android/i.test(ua)) return "safari";
  return "other";
}

function getInstructions(device, browser) {
  if (device === "iphone" || device === "ipad") {
    return {
      title: device === "ipad" ? "Installer sur iPad" : "Installer sur iPhone",
      steps: [
        "Ouvre SOCIALITY dans Safari.",
        "Appuie sur le bouton Partager (le carré avec la flèche vers le haut).",
        "Fais défiler les actions puis sélectionne « Sur l’écran d’accueil ».",
        "Vérifie le nom SOCIALITY et appuie sur « Ajouter ».",
      ],
      note: browser !== "safari" ? "Sur iPhone et iPad, ouvre de préférence cette page dans Safari pour suivre la procédure d’ajout à l’écran d’accueil." : "Sur iOS et iPadOS, l’ajout à l’écran d’accueil se fait depuis le menu Partager de Safari, pas avec la fenêtre d’installation Android/Chrome.",
    };
  }
  if (device === "android") {
    if (browser === "edge") return { title: "Installer sur Android · Edge", steps: ["Ouvre SOCIALITY dans Microsoft Edge.", "Ouvre le menu ⋯ du navigateur.", "Choisis « Ajouter au téléphone » ou « Installer l’application » si l’option apparaît.", "Confirme l’ajout à l’écran d’accueil."], note: "Le libellé dépend de la version d’Edge et de la prise en charge PWA de l’appareil." };
    return { title: "Installer sur Android · Chrome", steps: ["Ouvre SOCIALITY dans Google Chrome.", "Ouvre le menu ⋮ en haut à droite.", "Choisis « Installer l’application » ou « Ajouter à l’écran d’accueil ».", "Confirme l’installation."], note: "Lorsque Chrome fournit son invitation native, le bouton « Installer maintenant » ouvre directement cette invitation." };
  }
  if (device === "windows") {
    if (browser === "firefox") return { title: "Accès depuis Firefox sur PC", steps: ["Firefox pour ordinateur ne propose pas le même flux d’installation PWA natif que Chrome et Edge.", "Ouvre SOCIALITY dans Chrome ou Microsoft Edge.", "Dans la barre d’adresse, utilise l’icône Installer si elle apparaît, ou le menu du navigateur → Installer SOCIALITY."], note: "La navigation reste disponible dans Firefox, mais le bouton ne prétend pas effectuer une installation que ce navigateur ne propose pas." };
    if (browser === "edge") return { title: "Installer sur Windows · Edge", steps: ["Ouvre SOCIALITY dans Microsoft Edge.", "Clique sur l’icône d’installation dans la barre d’adresse si elle est visible.", "Sinon, ouvre le menu ⋯ → Applications → Installer ce site en tant qu’application.", "Confirme avec « Installer »."], note: "L’application s’ouvrira dans une fenêtre dédiée et se retrouvera dans le menu Démarrer." };
    return { title: "Installer sur Windows · Chrome", steps: ["Ouvre SOCIALITY dans Google Chrome.", "Clique sur l’icône Installer dans la barre d’adresse lorsqu’elle est affichée.", "Sinon, ouvre le menu ⋮ → Diffuser, enregistrer et partager → Installer la page en tant qu’application.", "Confirme l’installation."], note: "Si Chrome ne propose pas l’installation, vérifie que SOCIALITY est ouvert en HTTPS et que le navigateur prend en charge les critères PWA." };
  }
  if (device === "mac") {
    if (browser === "safari") return { title: "Ajouter SOCIALITY sur Mac · Safari", steps: ["Ouvre SOCIALITY dans Safari.", "Dans la barre de menus, choisis Fichier → Ajouter au Dock (si cette option est disponible).", "Confirme le nom puis ajoute l’application au Dock."], note: "Cette fonction dépend de la version de macOS et de Safari. Sinon, utilise Chrome ou Edge pour leur fonction d’installation PWA." };
    return { title: `Installer sur Mac · ${browser === "edge" ? "Edge" : "Chrome"}`, steps: ["Ouvre SOCIALITY dans Chrome ou Edge.", "Utilise l’icône Installer de la barre d’adresse si elle apparaît.", "Sinon, ouvre le menu du navigateur puis choisis l’option d’installation de SOCIALITY.", "Confirme pour créer l’application web."], note: "Le menu peut varier selon la version du navigateur." };
  }
  return { title: "Ajouter SOCIALITY à ton appareil", steps: ["Ouvre SOCIALITY dans un navigateur récent et sécurisé (HTTPS).", "Ouvre le menu du navigateur et cherche « Installer l’application » ou « Ajouter à l’écran d’accueil ».", "Suis la confirmation proposée par ton navigateur.", "Si aucune option n’est disponible, ajoute SOCIALITY aux favoris."], note: "L’installation PWA dépend du navigateur et de l’appareil. Le site reste utilisable même sans installation." };
}

export default function PwaInstallPrompt() {
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const deferredPromptRef = useRef(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);
  const [device, setDevice] = useState("other");
  const [browser, setBrowser] = useState("other");

  useEffect(() => {
    setInstalled(isStandaloneMode());
    setDevice(detectDevice());
    setBrowser(detectBrowser());
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
      setDismissed(until > Date.now());
    } catch { /* Storage may be blocked; the install guide remains available. */ }

    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      const registerServiceWorker = () => navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
        console.warn("SOCIALITY_PWA_SW_REGISTER_FAILED", error?.message || error);
      });
      if (document.readyState === "complete") registerServiceWorker();
      else window.addEventListener("load", registerServiceWorker, { once: true });
    }

    const onBeforeInstall = (event) => {
      event.preventDefault();
      deferredPromptRef.current = event;
      setDeferredPrompt(event);
      setReady(true);
    };
    const onInstalled = () => {
      setInstalled(true);
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      setInstructionsOpen(false);
    };
    const onManualInstallOpen = () => {
      setReady(true);
      if (isStandaloneMode()) {
        setInstalled(true);
        setInstructionsOpen(false);
      } else {
        setDismissed(false);
        setDevice(detectDevice());
        setBrowser(detectBrowser());
        setInstructionsOpen(true);
      }
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);
    window.addEventListener("sociality:pwa-install", onManualInstallOpen);
    const timer = window.setTimeout(() => setReady(true), 1800);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.removeEventListener("sociality:pwa-install", onManualInstallOpen);
      window.clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000)); } catch { /* optional */ }
  };

  const install = async () => {
    const promptEvent = deferredPromptRef.current || deferredPrompt;
    if (!promptEvent) return false;
    setInstalling(true);
    try {
      await promptEvent.prompt();
      const choice = await promptEvent.userChoice;
      if (choice?.outcome === "accepted") setInstalled(true);
      deferredPromptRef.current = null;
      setDeferredPrompt(null);
      return choice?.outcome === "accepted";
    } catch (error) {
      console.warn("SOCIALITY_PWA_INSTALL_FAILED", error?.message || error);
      return false;
    } finally {
      setInstalling(false);
    }
  };

  const openGuide = () => {
    setDismissed(false);
    setDevice(detectDevice());
    setBrowser(detectBrowser());
    setInstructionsOpen(true);
  };
  const guidance = getInstructions(device, browser);
  const nativeInstallAvailable = Boolean(deferredPromptRef.current || deferredPrompt);
  if ((!ready || dismissed || installed) && !instructionsOpen) return null;

  return (
    <>
      {ready && !installed && !dismissed && <aside className="sociality-pwa-install" aria-label="Installation de SOCIALITY">
        <span className="sociality-pwa-install-mark" aria-hidden="true">＋</span>
        <span className="sociality-pwa-install-copy"><b>SOCIALITY · Unified Beta</b><small>Installer l’application</small></span>
        <button type="button" onClick={openGuide}>Installer</button>
        <button type="button" className="sociality-pwa-dismiss" onClick={dismiss} aria-label="Masquer l’invitation d’installation" title="Plus tard">×</button>
      </aside>}

      {instructionsOpen && <div className="sociality-pwa-overlay" role="presentation" onClick={() => setInstructionsOpen(false)}>
        <section className="sociality-pwa-dialog sociality-pwa-unified-dialog" role="dialog" aria-modal="true" aria-labelledby="sociality-pwa-title" onClick={(event) => event.stopPropagation()}>
          <div className="sociality-pwa-dialog-mark" aria-hidden="true">♛</div>
          <p className="sociality-pwa-eyebrow">SOCIALITY · UNIFIED BETA</p>
          <h2 id="sociality-pwa-title">Installer SOCIALITY</h2>
          <p className="mb-3 text-[10px] leading-5 text-white/60">Sélectionne ton appareil et ton navigateur pour afficher la bonne procédure.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {DEVICE_OPTIONS.map((option) => <button key={option.id} type="button" onClick={() => setDevice(option.id)} aria-pressed={device === option.id} className={`rounded-2xl border p-2.5 text-left transition ${device === option.id ? "border-[#bcaaff] bg-[#a78bfa]/15" : "border-white/10 bg-white/[.035] hover:bg-white/[.07]"}`}>
              <span className="block text-lg text-white/80">{option.icon}</span><b className="mt-1 block text-[10px] text-white">{option.label}</b><small className="mt-0.5 block text-[8px] leading-4 text-white/45">{option.detail}</small>
            </button>)}
          </div>
          <label className="mt-3 block text-[9px] font-bold text-white/60">Navigateur
            <select value={browser} onChange={(event) => setBrowser(event.target.value)} className="mt-1.5 w-full rounded-xl border border-white/10 bg-[#171c26] p-3 text-xs text-white outline-none focus:border-[#a78bfa]">
              <option value="chrome">Google Chrome</option><option value="edge">Microsoft Edge</option><option value="safari">Safari</option><option value="firefox">Firefox</option><option value="other">Autre navigateur</option>
            </select>
          </label>
          <div className="mt-4 rounded-2xl border border-white/10 bg-white/[.045] p-3.5">
            <p className="text-[11px] font-extrabold text-white">{guidance.title}</p>
            <ol className="mt-2 grid list-decimal gap-2 pl-4 text-[10px] leading-5 text-white/75">{guidance.steps.map((step, index) => <li key={`${device}-${browser}-${index}`}>{step}</li>)}</ol>
            <p className="mt-3 text-[9px] leading-4 text-white/45">{guidance.note}</p>
          </div>
          {nativeInstallAvailable && device !== "iphone" && device !== "ipad" && <button type="button" className="sociality-pwa-dialog-install" onClick={() => void install()} disabled={installing}>{installing ? "Ouverture…" : "Installer maintenant"}</button>}
          <p className="sociality-pwa-dialog-note">Une fois installée, SOCIALITY ouvre une fenêtre dédiée. Les messages, publications et paramètres restent synchronisés avec ton compte en ligne. L’installation ne télécharge pas tes contenus privés pour un accès hors ligne.</p>
          <button type="button" className="sociality-pwa-dialog-close" onClick={() => setInstructionsOpen(false)}>Terminé</button>
        </section>
      </div>}
    </>
  );
}
