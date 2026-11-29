"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import "./auth.css";

const THEME_STORAGE_KEY = "sociality-auth-visual-theme";
const AUTH_THEMES = [
  {
    id: "masculin",
    label: "Cyberpunk",
    eyebrow: "NIGHT / DIGITAL",
    description: "Une scène technologique, profonde et lumineuse.",
    tagline: "Entre dans ton univers.",
    detail: "Un espace pensé pour tes idées, tes créations et tes rencontres.",
  },
  {
    id: "feminin",
    label: "Lumière dorée",
    eyebrow: "GOLDEN / CINEMATIC",
    description: "Une atmosphère naturelle, chaleureuse et cinématographique.",
    tagline: "Chaque histoire mérite sa lumière.",
    detail: "Retrouve tes proches, partage tes moments et fais rayonner tes idées.",
  },
  {
    id: "non-precise",
    label: "Forêt bleue",
    eyebrow: "BLUE / SERENE",
    description: "Un univers artistique, calme et immersif.",
    tagline: "Un monde à ton image.",
    detail: "Découvre des voix, des inspirations et des communautés qui te ressemblent.",
  },
];

function BrandMark() {
  return (
    <Link href="/connexion" className="sa-brand" aria-label="SOCIALITY, accueil connexion">
      <span className="sa-brand-mark" aria-hidden="true"><span>S</span><i /><img src="/sociality-mark.png" alt="" onError={(event) => { event.currentTarget.style.display = "none"; }} /></span>
      <span className="sa-brand-word">SOCIALITY<span>.</span></span>
    </Link>
  );
}

function ThemeArtwork({ theme, compact = false }) {
  return (
    <div className={`sa-artwork sa-artwork-${theme}${compact ? " sa-artwork-compact" : ""}`} aria-hidden="true">
      <div className="sa-artwork-atmosphere" />
      <div className="sa-artwork-grid" />
      <div className="sa-artwork-orb" />
      <svg className="sa-artwork-illustration" viewBox="0 0 760 560" fill="none" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`sa-art-main-${theme}`} x1="105" y1="40" x2="635" y2="520" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--sa-art-light)" />
            <stop offset="1" stopColor="var(--sa-art-deep)" />
          </linearGradient>
          <linearGradient id={`sa-art-glow-${theme}`} x1="90" y1="80" x2="650" y2="480" gradientUnits="userSpaceOnUse">
            <stop stopColor="var(--sa-art-light)" stopOpacity=".82" />
            <stop offset="1" stopColor="var(--sa-art-deep)" stopOpacity=".08" />
          </linearGradient>
        </defs>
        {theme === "masculin" && (
          <g>
            <path d="M70 480 245 92h271l174 388" stroke={`url(#sa-art-main-${theme})`} strokeOpacity=".72" strokeWidth="2" />
            <path d="M150 480 282 150h194l133 330M224 480l91-246h128l92 246" stroke="var(--sa-art-light)" strokeOpacity=".34" strokeWidth="1.5" />
            <path d="M380 84v390M110 320h540M174 230h412M230 155h300" stroke="var(--sa-art-light)" strokeOpacity=".18" strokeDasharray="5 11" />
            <path d="M315 480c8-68 4-117 25-157 11-22 25-34 40-34s29 12 40 34c21 40 17 89 25 157" fill="#090d18" fillOpacity=".82" stroke="var(--sa-art-light)" strokeOpacity=".85" strokeWidth="2" />
            <path d="M338 287c0-35 18-58 42-58s42 23 42 58" stroke="var(--sa-art-light)" strokeWidth="2" />
            <path d="M348 329h64M339 367h82M330 408h100" stroke="var(--sa-art-light)" strokeOpacity=".55" strokeWidth="2" />
            <circle cx="380" cy="207" r="82" stroke="var(--sa-art-light)" strokeOpacity=".3" />
            <circle cx="380" cy="207" r="112" stroke="var(--sa-art-light)" strokeOpacity=".16" strokeDasharray="3 9" />
            <path d="m92 120 16 16m0-16-16 16M630 160l14 14m0-14-14 14M580 370l12 12m0-12-12 12" stroke="var(--sa-art-light)" strokeWidth="2" strokeLinecap="round" />
          </g>
        )}
        {theme === "feminin" && (
          <g>
            <circle cx="500" cy="170" r="118" fill="var(--sa-art-light)" fillOpacity=".16" />
            <circle cx="500" cy="170" r="91" stroke="var(--sa-art-light)" strokeOpacity=".52" strokeWidth="1.5" />
            <path d="M75 490h620M128 490c36-100 60-159 107-209 34-36 72-46 109-28 34 16 51 51 51 96v141" stroke="var(--sa-art-light)" strokeOpacity=".56" strokeWidth="2" />
            <path d="M128 490c31-114 76-199 137-257 35-34 78-46 119-27 44 20 64 67 62 129" fill={`url(#sa-art-glow-${theme})`} fillOpacity=".34" />
            <path d="M245 490c19-69 41-123 71-161 24-30 54-44 82-34 25 9 39 36 42 77l6 118" stroke="var(--sa-art-light)" strokeOpacity=".82" strokeWidth="2.2" />
            <path d="M478 490c-11-75-5-130 22-164 21-27 48-33 68-13 22 21 31 61 26 117l-5 60" stroke="var(--sa-art-light)" strokeOpacity=".6" strokeWidth="1.7" />
            <path d="M180 350c-28-37-33-80-14-112 19-33 52-38 75-13 20 22 20 58-1 95M212 324c-5-39 4-72 29-98 20-21 44-24 62-8" stroke="var(--sa-art-light)" strokeOpacity=".7" strokeWidth="2" strokeLinecap="round" />
            <path d="M120 490V180M120 265l-36-43m36 74 35-47M650 490V250m0 75 31-37m-31 87-28-37" stroke="var(--sa-art-light)" strokeOpacity=".35" strokeWidth="1.5" />
            <path d="M100 490c80-18 148-18 208 0s127 18 205 0 123-18 151 0" stroke="var(--sa-art-light)" strokeOpacity=".42" />
          </g>
        )}
        {theme === "non-precise" && (
          <g>
            <circle cx="520" cy="130" r="66" fill="var(--sa-art-light)" fillOpacity=".56" />
            <circle cx="520" cy="130" r="92" stroke="var(--sa-art-light)" strokeOpacity=".3" />
            <path d="M0 450 128 190l131 260M90 450l128-310 151 310M278 450l118-230 118 230M470 450l114-290 145 290" fill="#0b2138" fillOpacity=".66" stroke="var(--sa-art-light)" strokeOpacity=".62" strokeWidth="2" />
            <path d="M0 488 163 283l155 205M205 488l150-258 170 258M460 488l111-209 189 209" fill="#102f4b" fillOpacity=".72" stroke="var(--sa-art-light)" strokeOpacity=".42" strokeWidth="1.5" />
            <path d="M0 420h760M0 458h760M0 500h760" stroke="var(--sa-art-light)" strokeOpacity=".18" />
            <path d="M90 490c84-26 170-24 251 0s168 26 249 0 119-23 170-9" stroke="var(--sa-art-light)" strokeOpacity=".34" strokeWidth="2" />
            <path d="m650 76 11 11m0-11-11 11M142 128l8 8m0-8-8 8M614 290l9 9m0-9-9 9" stroke="var(--sa-art-light)" strokeWidth="2" strokeLinecap="round" />
          </g>
        )}
      </svg>
      <div className="sa-artwork-panel sa-artwork-panel-main">
        <span className="sa-artwork-panel-label">SOCIALITY / {theme === "masculin" ? "01" : theme === "feminin" ? "02" : "03"}</span>
        <strong>{theme === "masculin" ? "Beyond the feed." : theme === "feminin" ? "Moments in motion." : "Find your rhythm."}</strong>
        <small>{theme === "masculin" ? "CREATE · CONNECT · DISCOVER" : theme === "feminin" ? "SHARE · INSPIRE · BLOOM" : "EXPLORE · EXPRESS · BELONG"}</small>
      </div>
      <div className="sa-artwork-panel sa-artwork-panel-float">
        <span className="sa-artwork-status-dot" />
        <span>{theme === "masculin" ? "YOUR DIGITAL SPACE" : theme === "feminin" ? "YOUR CREATIVE MOMENT" : "YOUR COMMUNITY"}</span>
      </div>
      <div className="sa-artwork-caption">A PLACE FOR EVERY SIDE OF YOU <span>↗</span></div>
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
  const [theme, setTheme] = useState("non-precise");
  const [ready, setReady] = useState(false);
  const [showThemeChoice, setShowThemeChoice] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (AUTH_THEMES.some((item) => item.id === saved)) setTheme(saved);
      else setShowThemeChoice(true);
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
        <span className="sa-auth-loading-mark">S</span>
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
            <div className="sa-auth-showcase-footer"><span className="sa-auth-footer-mark">S</span><span><strong>YOUR SPACE. YOUR PEOPLE.</strong><small>Un univers social, mille façons de le vivre.</small></span><span className="sa-auth-footer-index">0{AUTH_THEMES.findIndex((item) => item.id === theme) + 1} / 03</span></div>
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
