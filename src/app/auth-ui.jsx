"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

const THEME_STORAGE_KEY = "sociality-auth-visual-theme";
const AUTH_THEMES = [
  {
    id: "masculin",
    label: "Homme",
    description: "L'univers cyberpunk sombre de ton modèle.",
    background: "/auth/choice-homme.jpg",
  },
  {
    id: "feminin",
    label: "Femme",
    description: "La silhouette dorée et l'ambiance chaude de ton modèle.",
    background: "/auth/choice-femme.jpg",
  },
  {
    id: "non-precise",
    label: "Non précisé",
    description: "La forêt bleue et la fenêtre en verre dépoli de ton modèle.",
    background: "/auth/choice-neutre.jpg",
  },
];

function BrandMark() {
  return (
    <Link href="/connexion" className="sa-brand" aria-label="SOCIALITY">
      <span className="sa-brand-mark" aria-hidden="true"><img src="/sociality-mark.png" alt="" className="sa-brand-symbol" /></span>
      <span className="sa-brand-word">SOCIALITY<span>.</span></span>
    </Link>
  );
}

function ThemeChoiceScreen({ onSelect }) {
  return (
    <main className="sa-theme-choice-screen">
      <header className="sa-theme-choice-top">
        <BrandMark />
        <span className="sa-theme-choice-step">PERSONNALISATION · SOCIALITY</span>
      </header>
      <section className="sa-theme-choice-content">
        <p className="sa-theme-choice-kicker">VOTRE ESPACE, VOTRE STYLE</p>
        <h1>Quel est votre genre&nbsp;?</h1>
        <p className="sa-theme-choice-intro">
          Choisis l'interface que tu as créée. Elle personnalisera uniquement les écrans de connexion et d'inscription.
        </p>
        <div className="sa-theme-choice-grid">
          {AUTH_THEMES.map((theme) => (
            <button
              key={theme.id}
              type="button"
              className={`sa-theme-choice-card sa-theme-choice-card-${theme.id}`}
              style={{
                backgroundImage: `linear-gradient(180deg, rgba(4, 8, 16, .02) 0%, rgba(4, 8, 16, .12) 42%, rgba(4, 8, 16, .94) 100%), url("${theme.background}")`,
              }}
              aria-label={`Choisir le thème ${theme.label}`}
              onClick={() => onSelect(theme.id)}
            >
              <span className="sa-theme-choice-info">
                <strong>{theme.label}</strong>
                <small>{theme.description}</small>
                <span className="sa-theme-choice-action">Choisir cette interface <b aria-hidden="true">↗</b></span>
              </span>
            </button>
          ))}
        </div>
        <p className="sa-theme-choice-footnote">
          Ton choix reste enregistré sur cet appareil. Tu pourras le modifier depuis l'écran de connexion.
        </p>
      </section>
    </main>
  );
}

export function AuthShell({ children, mode = "login" }) {
  const [theme, setTheme] = useState("non-precise");
  const [ready, setReady] = useState(false);
  const [showThemeChoice, setShowThemeChoice] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (AUTH_THEMES.some((item) => item.id === saved)) {
        setTheme(saved);
      } else {
        setShowThemeChoice(true);
      }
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
      // The selected appearance remains active for the current session.
    }
  };

  if (!ready) {
    return (
      <main className="sa-auth-loading" aria-label="Chargement de SOCIALITY">
        <span className="sa-auth-loading-mark"><img src="/sociality-mark.png" alt="" className="sa-brand-symbol" /></span>
        <strong>SOCIALITY</strong>
      </main>
    );
  }

  if (showThemeChoice) return <ThemeChoiceScreen onSelect={chooseTheme} />;

  const isSignup = mode === "signup";
  return (
    <main className={`sa-auth-scene sa-theme-${theme} sa-auth-mode-${mode}`}>
      <div className="sa-auth-background" aria-hidden="true" />
      <div className="sa-auth-overlay" aria-hidden="true" />
      <header className="sa-auth-navbar">
        <BrandMark />
        <nav className="sa-auth-nav-links" aria-label="Navigation">
          <Link href="/connexion">Home</Link>
          <a href="#about">About</a>
          <a href="#services">Services</a>
          <a href="#contact">Contact</a>
        </nav>
        <div className="sa-auth-nav-actions">
          <button type="button" className="sa-auth-theme-button" onClick={() => setShowThemeChoice(true)}>Changer le thème</button>
          <Link className="sa-auth-nav-cta" href={isSignup ? "/connexion" : "/inscription"}>
            {isSignup ? "Login" : "Sign up"}
          </Link>
        </div>
      </header>
      <section className={`sa-auth-stage sa-auth-stage-${theme}`}>
        <div className="sa-auth-card-wrap">
          <div className="sa-auth-card">
            {children}
          </div>
        </div>
      </section>
      <footer className="sa-auth-info-footer" aria-label="Informations SOCIALITY">
        <section id="about" className="sa-auth-info-block"><h2>À propos</h2><p>SOCIALITY est un espace pour partager des moments, découvrir des créateurs et rester en contact avec sa communauté.</p></section>
        <section id="services" className="sa-auth-info-block"><h2>Services</h2><p>Fil d'actualité, stories, Réels, profils, messagerie, communautés et assistant ALGO.</p></section>
        <section id="contact" className="sa-auth-info-block"><h2>Contact</h2><p>Besoin d'aide ? Connecte-toi pour retrouver les options d'assistance et de confidentialité dans ton espace.</p></section>
      </footer>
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
