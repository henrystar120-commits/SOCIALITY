"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import "./auth.css";

const THEME_STORAGE_KEY = "sociality-auth-visual-theme";
const AUTH_THEMES = [
  {
    id: "cyberpunk",
    label: "Cyberpunk",
    eyebrow: "NIGHT / DIGITAL",
    description: "Une scène technologique, profonde et lumineuse.",
    tagline: "Entre dans ton univers.",
    detail: "Un espace pensé pour tes idées, tes créations et tes rencontres.",
  },
  {
    id: "golden",
    label: "Lumière dorée",
    eyebrow: "GOLDEN / CINEMATIC",
    description: "Une atmosphère naturelle, chaleureuse et cinématographique.",
    tagline: "Chaque histoire mérite sa lumière.",
    detail: "Retrouve tes proches, partage tes moments et fais rayonner tes idées.",
  },
  {
    id: "blue-forest",
    label: "Bleu profond",
    eyebrow: "BLUE / SERENE",
    description: "Une ambiance urbaine bleutée, calme et immersive.",
    tagline: "Un monde à ton image.",
    detail: "Découvre des voix, des inspirations et des communautés qui te ressemblent.",
  },
];

function BrandMark() {
  return (
    <Link href="/connexion" className="sa-brand" aria-label="SOCIALITY, accueil connexion">
      <span className="sa-brand-mark" aria-hidden="true"><img src="/sociality-mark.png" alt="" width="54" height="29" decoding="async" /></span>
      <span className="sa-brand-word">SOCIALITY<span>.</span></span>
    </Link>
  );
}

function ThemeArtwork({ theme, compact = false }) {
  const imageByTheme = {
    cyberpunk: "/auth/sociality-cyber-night.jpg",
    golden: "/auth/sociality-golden-hour.jpg",
    "blue-forest": "/auth/sociality-blue-depth.jpg",
  };
  const titleByTheme = {
    cyberpunk: ["Beyond the feed.", "CREATE · CONNECT · DISCOVER", "YOUR DIGITAL SPACE"],
    golden: ["Moments in motion.", "SHARE · INSPIRE · BLOOM", "YOUR CREATIVE MOMENT"],
    "blue-forest": ["Find your rhythm.", "EXPLORE · EXPRESS · BELONG", "YOUR COMMUNITY"],
  };
  const copy = titleByTheme[theme] || titleByTheme.cyberpunk;
  return (
    <div className={`sa-artwork sa-artwork-${theme}${compact ? " sa-artwork-compact" : ""}`} aria-hidden="true">
      <img
        className="sa-artwork-photo"
        src={imageByTheme[theme] || imageByTheme.cyberpunk}
        alt=""
        loading={compact ? "lazy" : "eager"}
        decoding="async"
        draggable="false"
      />
      <div className="sa-artwork-photo-shade" />
      <div className="sa-artwork-panel sa-artwork-panel-main">
        <span className="sa-artwork-panel-label">SOCIALITY / {theme === "cyberpunk" ? "01" : theme === "golden" ? "02" : "03"}</span>
        <strong>{copy[0]}</strong>
        <small>{copy[1]}</small>
      </div>
      <div className="sa-artwork-panel sa-artwork-panel-float">
        <span className="sa-artwork-status-dot" />
        <span>{copy[2]}</span>
      </div>
      {!compact && <div className="sa-artwork-caption">A PLACE FOR EVERY SIDE OF YOU <span>↗</span></div>}
    </div>
  );
}

function ThemeChoiceScreen({ onSelect }) {
  return (
    <main className="sa-theme-choice-screen">
      <header className="sa-theme-choice-top">
        <BrandMark />
        <span className="sa-theme-choice-step">01 / 02 <i /> SETUP YOUR SPACE</span>
      </header>
      <section className="sa-theme-choice-content">
        <p className="sa-theme-choice-kicker">VOTRE ESPACE, VOTRE STYLE</p>
        <h1>Choisis ton ambiance visuelle.</h1>
        <p className="sa-theme-choice-intro">
          Trois directions artistiques créées pour SOCIALITY. Choisis celle qui te ressemble ; tu pourras la modifier à tout moment depuis l'écran de connexion.
        </p>
        <div className="sa-theme-choice-grid">
          {AUTH_THEMES.map((theme, index) => (
            <button
              key={theme.id}
              type="button"
              className={`sa-theme-choice-card sa-theme-choice-card-${theme.id}`}
              aria-label={`Choisir l'ambiance ${theme.label}`}
              onClick={() => onSelect(theme.id)}
            >
              <span className="sa-theme-choice-number">0{index + 1}</span>
              <ThemeArtwork theme={theme.id} compact />
              <span className="sa-theme-choice-info">
                <span className="sa-theme-choice-eyebrow">{theme.eyebrow}</span>
                <strong>{theme.label}</strong>
                <small>{theme.description}</small>
                <span className="sa-theme-choice-action">Choisir cette ambiance <b aria-hidden="true">↗</b></span>
              </span>
            </button>
          ))}
        </div>
        <p className="sa-theme-choice-footnote">Ce réglage change uniquement l'apparence des écrans de connexion et d'inscription. Il ne demande aucune information personnelle.</p>
      </section>
    </main>
  );
}

export function AuthShell({ children, mode = "login" }) {
  const [theme, setTheme] = useState("blue-forest");
  const [ready, setReady] = useState(false);
  const [showThemeChoice, setShowThemeChoice] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      const migrated = ({ masculin: "cyberpunk", feminin: "golden", "non-precise": "blue-forest" })[saved] || saved;
      if (AUTH_THEMES.some((item) => item.id === migrated)) {
        setTheme(migrated);
        if (migrated !== saved) window.localStorage.setItem(THEME_STORAGE_KEY, migrated);
      } else setShowThemeChoice(true);
    } catch {
      setShowThemeChoice(true);
    }
    setReady(true);
  }, []);

  const chooseTheme = (nextTheme) => {
    if (!AUTH_THEMES.some((item) => item.id === nextTheme)) return;
    setTheme(nextTheme);
    setShowThemeChoice(false);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
    } catch {
      // Le thème reste actif pendant la session si le stockage local est bloqué.
    }
  };

  if (!ready) {
    return (
      <main className="sa-auth-loading" aria-label="Chargement de SOCIALITY">
        <span className="sa-auth-loading-mark"><img src="/sociality-mark.png" alt="" width="44" height="25" /></span>
        <strong>SOCIALITY</strong>
      </main>
    );
  }

  if (showThemeChoice) return <ThemeChoiceScreen onSelect={chooseTheme} />;

  const isSignup = mode === "signup";
  const selectedTheme = AUTH_THEMES.find((item) => item.id === theme) || AUTH_THEMES[2];
  return (
    <main className={`sa-auth-scene sa-theme-${theme} sa-auth-mode-${mode}`}>
      <header className="sa-auth-navbar">
        <BrandMark />
        <div className="sa-auth-nav-center"><span className="sa-auth-live-dot" /> A SOCIAL SPACE, BUILT AROUND YOU</div>
        <div className="sa-auth-nav-actions">
          <button type="button" className="sa-auth-theme-button" onClick={() => setShowThemeChoice(true)}>
            <span className="sa-auth-theme-swatch" /> Ambiance <span className="sa-auth-theme-name">{selectedTheme.label}</span>
          </button>
          <Link className="sa-auth-nav-cta" href={isSignup ? "/connexion" : "/inscription"}>
            {isSignup ? "Se connecter" : "Créer un compte"}
          </Link>
        </div>
      </header>
      <section className="sa-auth-stage">
        <div className="sa-auth-layout">
          <section className="sa-auth-showcase" aria-label="Présentation de SOCIALITY">
            <div className="sa-auth-showcase-copy">
              <p className="sa-auth-showcase-kicker">{selectedTheme.eyebrow} <span>· SOCIALITY</span></p>
              <h1>{selectedTheme.tagline}</h1>
              <p className="sa-auth-showcase-description">{selectedTheme.detail}</p>
              <div className="sa-auth-feature-list">
                <span><i /> Découvrir</span>
                <span><i /> Créer</span>
                <span><i /> Communiquer</span>
              </div>
            </div>
            <ThemeArtwork theme={theme} />
            <div className="sa-auth-showcase-footer"><span className="sa-auth-footer-mark"><img src="/sociality-mark.png" alt="" width="30" height="18" /></span><span><strong>YOUR SPACE. YOUR PEOPLE.</strong><small>Un univers social, mille façons de le vivre.</small></span><span className="sa-auth-footer-index">0{AUTH_THEMES.findIndex((item) => item.id === theme) + 1} / 03</span></div>
          </section>
          <div className="sa-auth-card-wrap">
            <div className="sa-auth-card">
              <div className="sa-auth-card-topline"><span>{isSignup ? "REJOINDRE SOCIALITY" : "RAVI DE TE RETROUVER"}</span><span>SECURE ACCESS</span></div>
              {children}
              <div className="sa-auth-card-security"><span aria-hidden="true">⌁</span> Connexion sécurisée · Tes informations restent privées</div>
            </div>
          </div>
        </div>
      </section>
      <footer className="sa-auth-bottomline"><span>© SOCIALITY</span><span>CONNECT · CREATE · DISCOVER</span><span>MADE TO FEEL LIKE YOURS</span></footer>
    </main>
  );
}

export function FieldIcon({ type }) {
  const props = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.7,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };
  if (type === "user") return <svg {...props}><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></svg>;
  if (type === "at") return <svg {...props}><circle cx="12" cy="12" r="9" /><path d="M16 12v2a2 2 0 0 0 4 0v-2a8 8 0 1 0-3 6.2" /><circle cx="12" cy="12" r="3" /></svg>;
  if (type === "mail") return <svg {...props}><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="m4 7 8 6 8-6" /></svg>;
  if (type === "lock") return <svg {...props}><rect x="4" y="10" width="16" height="11" rx="2.5" /><path d="M8 10V7a4 4 0 0 1 8 0v3" /></svg>;
  if (type === "check") return <svg {...props}><path d="m5 12.5 4.3 4.5L19 7" /></svg>;
  return <svg {...props}><path d="M5 12h14M12 5l7 7-7 7" /></svg>;
}
