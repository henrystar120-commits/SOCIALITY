"use client";

import { useEffect, useState } from "react";

const DISMISS_KEY = "sociality-pwa-beta1-dismissed-until";

function isStandaloneMode() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
}

function isIOSDevice() {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export default function PwaInstallPrompt() {
  const [ready, setReady] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [instructionsOpen, setInstructionsOpen] = useState(false);
  const [ios, setIos] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    setInstalled(isStandaloneMode());
    setIos(isIOSDevice());
    try {
      const until = Number(localStorage.getItem(DISMISS_KEY) || 0);
      setDismissed(until > Date.now());
    } catch { /* Storage may be blocked; installation remains available. */ }

    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      const registerServiceWorker = () => {
        navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => {
          console.warn("SOCIALITY_PWA_SW_REGISTER_FAILED", error?.message || error);
        });
      };
      if (document.readyState === "complete") registerServiceWorker();
      else window.addEventListener("load", registerServiceWorker, { once: true });
    }

    const onBeforeInstall = (event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setReady(true);
    };
    const onInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setInstructionsOpen(false);
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onInstalled);

    // Keep a manual installation path for Safari/iOS and browsers that expose
    // installation only through their own application menu.
    const timer = window.setTimeout(() => setReady(true), 1800);
    return () => {
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onInstalled);
      window.clearTimeout(timer);
    };
  }, []);

  const dismiss = () => {
    setDismissed(true);
    try { localStorage.setItem(DISMISS_KEY, String(Date.now() + 7 * 24 * 60 * 60 * 1000)); } catch { /* optional */ }
  };

  const install = async () => {
    if (!deferredPrompt) {
      setInstructionsOpen(true);
      return;
    }
    setInstalling(true);
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === "accepted") setInstalled(true);
      setDeferredPrompt(null);
    } catch (error) {
      console.warn("SOCIALITY_PWA_INSTALL_FAILED", error?.message || error);
      setInstructionsOpen(true);
    } finally {
      setInstalling(false);
    }
  };

  if (!ready || installed || dismissed) return null;

  return (
    <>
      <aside className="sociality-pwa-install" aria-label="Installation de SOCIALITY">
        <span className="sociality-pwa-install-mark" aria-hidden="true">＋</span>
        <span className="sociality-pwa-install-copy"><b>SOCIALITY · Bêta 1</b><small>Installer l’application</small></span>
        <button type="button" onClick={() => void install()} disabled={installing}>
          {installing ? "Ouverture…" : "Installer"}
        </button>
        <button type="button" className="sociality-pwa-dismiss" onClick={dismiss} aria-label="Masquer l’invitation d’installation" title="Plus tard">×</button>
      </aside>

      {instructionsOpen && <div className="sociality-pwa-overlay" role="presentation" onClick={() => setInstructionsOpen(false)}>
        <section className="sociality-pwa-dialog" role="dialog" aria-modal="true" aria-labelledby="sociality-pwa-title" onClick={(event) => event.stopPropagation()}>
          <div className="sociality-pwa-dialog-mark" aria-hidden="true">♛</div>
          <p className="sociality-pwa-eyebrow">SOCIALITY · BÊTA 1</p>
          <h2 id="sociality-pwa-title">Emporte SOCIALITY avec toi.</h2>
          {ios ? <ol><li>Appuie sur le bouton <b>Partager</b> de Safari.</li><li>Choisis <b>Sur l’écran d’accueil</b>.</li><li>Confirme avec <b>Ajouter</b>.</li></ol> : <ol><li>Ouvre le menu de ton navigateur (⋮ ou …).</li><li>Choisis <b>Installer SOCIALITY</b> ou <b>Applications → Installer ce site</b>.</li><li>Confirme l’installation.</li></ol>}
          <p className="sociality-pwa-dialog-note">L’installation ajoute un raccourci d’application. Tes publications, messages et données restent synchronisés avec le serveur SOCIALITY lorsque tu es connecté.</p>
          <button type="button" className="sociality-pwa-dialog-close" onClick={() => setInstructionsOpen(false)}>Compris</button>
        </section>
      </div>}
    </>
  );
}
