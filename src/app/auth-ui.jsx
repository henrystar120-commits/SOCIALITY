"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

function BrandMark() {
  return (
    <Link href="/" className="sa-brand" aria-label="SOCIALITY, accueil">
      <span className="sa-brand-mark" aria-hidden="true">
        <svg viewBox="0 0 36 36" fill="none">
          <path d="M18 3.5 21.7 11l8.3 1.2-6 5.9 1.4 8.3L18 22.5l-7.4 3.9 1.4-8.3-6-5.9 8.3-1.2L18 3.5Z" fill="currentColor" />
          <circle cx="18" cy="18" r="15.3" stroke="currentColor" strokeOpacity=".28" />
        </svg>
      </span>
      <span className="sa-brand-word">SOCIALITY<span>.</span></span>
    </Link>
  );
}

function PreviewIcon({ name, size = 17 }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  if (name === "heart") return <svg {...common}><path d="M20.8 8.8c0 5.2-8.8 11-8.8 11s-8.8-5.8-8.8-11a4.7 4.7 0 0 1 8.8-2.2 4.7 4.7 0 0 1 8.8 2.2Z" /></svg>;
  if (name === "comment") return <svg {...common}><path d="M20.5 11.5a8.5 8.5 0 0 1-8.8 8.4 9.6 9.6 0 0 1-4-.9L3 20l1.2-4.4a8 8 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.4-8.1 8.5 8.5 0 0 1 8.8 7.8Z" /></svg>;
  if (name === "send") return <svg {...common}><path d="m22 2-7 20-4-9-9-4 20-7Z" /><path d="M22 2 11 13" /></svg>;
  if (name === "shield") return <svg {...common}><path d="M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z" /><path d="m9 12 2 2 4-4" /></svg>;
  return <svg {...common}><path d="M4 12h16" /><path d="m13 5 7 7-7 7" /></svg>;
}

function StoryDot({ tone = "one", label }) {
  return <span className={`sa-story-dot sa-story-dot-${tone}`}><span>{label}</span></span>;
}

function ExperiencePreview() {
  return (
    <div className="sa-preview" aria-label="Aperçu des espaces SOCIALITY">
      <div className="sa-preview-glow sa-preview-glow-a" />
      <div className="sa-preview-glow sa-preview-glow-b" />

      <div className="sa-preview-main">
        <div className="sa-preview-topline">
          <span className="sa-preview-kicker">VOTRE ESPACE SOCIAL</span>
          <span className="sa-live-dot" aria-hidden="true" />
        </div>
        <div className="sa-preview-stories">
          <div className="sa-preview-stories-heading"><b>Les instants</b><span>Voir tout <PreviewIcon name="arrow" size={12} /></span></div>
          <div className="sa-story-row">
            <div className="sa-story-item"><StoryDot tone="add" label="＋" /><small>Votre story</small></div>
            <div className="sa-story-item"><StoryDot tone="one" label="✦" /><small>Moments</small></div>
            <div className="sa-story-item"><StoryDot tone="two" label="◒" /><small>À découvrir</small></div>
            <div className="sa-story-item"><StoryDot tone="three" label="〰" /><small>Souvenirs</small></div>
          </div>
        </div>
        <div className="sa-post-preview">
          <div className="sa-post-head">
            <span className="sa-avatar sa-avatar-one">S</span>
            <span><b>Votre fil</b><small>Un espace à votre image</small></span>
            <span className="sa-post-menu">···</span>
          </div>
          <div className="sa-post-art">
            <div className="sa-post-art-orb" />
            <span className="sa-post-art-label">LES MOMENTS<br /><b>QUI NOUS LIENT.</b></span>
            <span className="sa-post-art-caption">Chaque instant compte.</span>
          </div>
          <div className="sa-post-actions"><span><PreviewIcon name="heart" /> <PreviewIcon name="comment" /> <PreviewIcon name="send" /></span><i /></div>
          <div className="sa-post-line"><b>À vous de raconter la suite.</b><span>Un fil, mille histoires.</span></div>
        </div>
      </div>

      <div className="sa-float-card sa-float-chat">
        <span className="sa-float-icon"><PreviewIcon name="comment" size={16} /></span>
        <span><b>La conversation continue</b><small>Vos liens, en toute simplicité.</small></span>
        <span className="sa-float-arrow"><PreviewIcon name="arrow" size={13} /></span>
      </div>

      <div className="sa-float-card sa-float-note">
        <span className="sa-note-stars">✦</span>
        <b>Un monde de connexions</b>
        <small>Partagez. Échangez. Rapprochez-vous.</small>
      </div>
      <div className="sa-preview-caption"><span /> Une expérience pensée pour les liens qui comptent</div>
    </div>
  );
}

const AUTH_THEME_STORAGE_KEY = "sociality-auth-visual-theme";
const AUTH_THEMES = [
  {
    id: "masculin",
    label: "Homme",
    description: "Un univers sombre et futuriste",
    symbol: "✦",
  },
  {
    id: "feminin",
    label: "Femme",
    description: "Une lumière dorée et chaleureuse",
    symbol: "☼",
  },
  {
    id: "non-precise",
    label: "Non précisé",
    description: "Une ambiance forêt bleue et apaisante",
    symbol: "⌁",
  },
];

function ThemeChoiceScreen({ onSelect }) {
  return (
    <main className="sa-theme-choice-screen">
      <div className="sa-theme-choice-wrap">
        <div className="sa-theme-choice-brand"><BrandMark /></div>
        <header className="sa-theme-choice-heading">
          <span className="sa-theme-choice-kicker">PERSONNALISATION · SOCIALITY</span>
          <h1>Quel est votre genre ?</h1>
          <p>Choisissez l'univers visuel qui accompagnera votre expérience.</p>
        </header>
        <div className="sa-theme-choice-grid">
          {AUTH_THEMES.map((option) => (
            <button
              key={option.id}
              type="button"
              className={`sa-theme-choice-card sa-theme-choice-card-${option.id}`}
              onClick={() => onSelect(option.id)}
            >
              <span className="sa-theme-choice-art" aria-hidden="true">
                <span className="sa-theme-art-orb" />
                <span className="sa-theme-art-rings" />
                <span className="sa-theme-art-symbol">{option.symbol}</span>
              </span>
              <span className="sa-theme-choice-copy">
                <span className="sa-theme-choice-title">{option.label}</span>
                <span className="sa-theme-choice-description">{option.description}</span>
                <span className="sa-theme-choice-action">Choisir cet univers <PreviewIcon name="arrow" size={14} /></span>
              </span>
            </button>
          ))}
        </div>
        <p className="sa-theme-choice-privacy">
          Ce choix personnalise uniquement l'apparence de vos écrans de connexion et d'inscription.
          Il reste sur cet appareil : il n'est ni envoyé au serveur ni ajouté à votre profil.
          Vous pourrez le modifier à tout moment.
        </p>
      </div>
    </main>
  );
}

export function AuthShell({ children, mode = "signup" }) {
  const isSignup = mode === "signup";
  const [theme, setTheme] = useState("non-precise");
  const [themeReady, setThemeReady] = useState(false);
  const [showThemeChoice, setShowThemeChoice] = useState(true);

  useEffect(() => {
    let savedTheme = null;
    try {
      savedTheme = window.localStorage.getItem(AUTH_THEME_STORAGE_KEY);
    } catch {
      // The selection still works for this session when storage is unavailable.
    }
    const validTheme = AUTH_THEMES.some((option) => option.id === savedTheme);
    if (validTheme) {
      setTheme(savedTheme);
      setShowThemeChoice(false);
    } else {
      setShowThemeChoice(true);
    }
    setThemeReady(true);
  }, []);

  const chooseTheme = (nextTheme) => {
    if (!AUTH_THEMES.some((option) => option.id === nextTheme)) return;
    setTheme(nextTheme);
    setShowThemeChoice(false);
    try {
      window.localStorage.setItem(AUTH_THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Keep the chosen look for the current page even if local storage is blocked.
    }
  };

  if (!themeReady) {
    return (
      <main className="sa-auth-boot" aria-label="Préparation de SOCIALITY">
        <BrandMark />
        <span>Préparation de votre espace…</span>
      </main>
    );
  }

  if (showThemeChoice) return <ThemeChoiceScreen onSelect={chooseTheme} />;

  const selectedTheme = AUTH_THEMES.find((option) => option.id === theme) || AUTH_THEMES[2];
  return (
    <div className={`sa-page ${isSignup ? "sa-page-signup" : "sa-page-login"} sa-theme-${theme}`} data-auth-theme={theme}>
      <aside className="sa-aside">
        <div className="sa-aside-inner">
          <div className="sa-aside-top">
            <BrandMark />
            <div className="sa-aside-top-actions">
              <span className="sa-mobile-pill">UN MONDE PLUS PROCHE</span>
              <button type="button" className="sa-theme-change sa-theme-change-mobile" onClick={() => setShowThemeChoice(true)}>
                Changer l'ambiance
              </button>
            </div>
          </div>
          <div className="sa-hero-copy">
            <span className="sa-eyebrow"><span /> LE LIEN EN VERSION PLUS HUMAINE</span>
            <h1>{isSignup ? <>Le monde est plus proche <em>quand on le partage.</em></> : <>Heureux de vous <em>retrouver.</em></>}</h1>
            <p>{isSignup ? "Un espace pour vos moments, vos idées et les personnes qui rendent le quotidien plus beau." : "Retrouvez votre espace, vos conversations et les instants que vous aimez partager."}</p>
          </div>
          <ExperiencePreview />
          <div className="sa-aside-foot"><span>01</span><p>VOS MOMENTS. VOS CONNEXIONS. VOTRE SOCIALITY.</p><span className="sa-foot-line" /></div>
        </div>
      </aside>
      <main className="sa-main">
        <div className="sa-main-top">
          <span>{isSignup ? "NOUVEAU DÉPART" : "VOTRE ESPACE PERSONNEL"}</span>
          <div className="sa-main-top-actions">
            <span className="sa-theme-current">Ambiance : {selectedTheme.label}</span>
            <button type="button" className="sa-theme-change" onClick={() => setShowThemeChoice(true)}>Modifier</button>
            <span className="sa-secure"><PreviewIcon name="shield" size={14} /> Espace sécurisé</span>
          </div>
        </div>
        <div className="sa-auth-content">{children}</div>
        <footer className="sa-main-footer"><span>© {new Date().getFullYear()} SOCIALITY</span><span>FAIT POUR RAPPROCHER.</span></footer>
      </main>
    </div>
  );
}

export function FieldIcon({ type }) {
  const props = { width: 18, height: 18, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.7, strokeLinecap: "round", strokeLinejoin: "round", "aria-hidden": true };
  if (type === "user") return <svg {...props}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
  if (type === "at") return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M16 12v2a2 2 0 0 0 4 0v-2a8 8 0 1 0-3 6.2" /><circle cx="12" cy="12" r="3" /></svg>;
  if (type === "mail") return <svg {...props}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>;
  if (type === "lock") return <svg {...props}><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
  return <svg {...props}><path d="M5 12.5 9.3 17 19 7" /></svg>;
}
