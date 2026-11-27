"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AuthShell, FieldIcon } from "../auth-ui";

const USERNAME_PATTERN = /^[a-z0-9_.]{3,24}$/;

function passwordScore(value) {
  if (!value) return 0;
  let score = 0;
  if (value.length >= 10) score++;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^a-zA-Z0-9]/.test(value)) score++;
  return score;
}

export default function InscriptionPage() {
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [usernameCheck, setUsernameCheck] = useState({ status: "idle", message: "3 à 24 caractères · lettres, chiffres, _ ou ." });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);

  const strength = useMemo(() => passwordScore(password), [password]);
  const strengthLabel = ["", "À renforcer", "Correct", "Bon", "Excellent"][strength];

  useEffect(() => {
    const value = username.trim().toLowerCase();
    if (!value) {
      setUsernameCheck({ status: "idle", message: "3 à 24 caractères · lettres, chiffres, _ ou ." });
      return undefined;
    }
    if (!USERNAME_PATTERN.test(value)) {
      setUsernameCheck({ status: "invalid", message: "Utilise 3 à 24 lettres minuscules, chiffres, _ ou ." });
      return undefined;
    }

    setUsernameCheck({ status: "checking", message: "Vérification du pseudo…" });
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/auth/username?username=${encodeURIComponent(value)}`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || data.ok !== true) throw new Error(data.error || "Vérification indisponible.");
        setUsernameCheck(data.available
          ? { status: "available", message: "Ce pseudo est disponible." }
          : { status: "taken", message: "Ce pseudo est déjà utilisé." });
      } catch (error) {
        if (error.name !== "AbortError") {
          setUsernameCheck({ status: "error", message: "Disponibilité non vérifiée. Le serveur contrôlera le pseudo à l'inscription." });
        }
      }
    }, 450);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [username]);

  const validate = () => {
    const errors = {};
    const cleanName = displayName.trim();
    const cleanUsername = username.trim().toLowerCase();
    const cleanEmail = email.trim();

    if (cleanName.length < 2 || cleanName.length > 60) errors.displayName = "Le nom doit contenir entre 2 et 60 caractères.";
    if (!USERNAME_PATTERN.test(cleanUsername)) errors.username = "Ce format de pseudo n'est pas valide.";
    if (cleanEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) errors.email = "Cette adresse e-mail n'est pas valide.";
    if (password.length < 10 || password.length > 128) errors.password = "Le mot de passe doit contenir entre 10 et 128 caractères.";
    if (password !== confirmPassword) errors.confirmPassword = "Les deux mots de passe ne correspondent pas.";
    if (!acceptedTerms) errors.terms = "Tu dois accepter les conditions pour continuer.";

    setFieldErrors(errors);
    return Object.keys(errors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setFormError("");
    if (!validate()) return;
    if (usernameCheck.status === "taken") {
      setFieldErrors((current) => ({ ...current, username: "Ce pseudo est déjà utilisé. Choisis-en un autre." }));
      return;
    }
    if (usernameCheck.status === "checking") {
      setFieldErrors((current) => ({ ...current, username: "Attends la fin de la vérification du pseudo." }));
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/register", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({
          displayName: displayName.trim(),
          username: username.trim().toLowerCase(),
          // An empty email is sent as null: SOCIALITY accounts do not require email.
          email: email.trim() || null,
          password,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true) {
        if (response.status === 409) {
          setFieldErrors((current) => ({ ...current, username: data.error || "Ce pseudo ou cette adresse e-mail est déjà utilisé." }));
          throw new Error(data.error || "Un compte utilise déjà ces informations.");
        }
        if (response.status === 400) throw new Error(data.error || "Vérifie les informations saisies.");
        const diagnostic = data.diagnostic;
        const diagnosticText = diagnostic && typeof diagnostic === "object"
          ? ` (diagnostic : ${diagnostic.stage || "étape inconnue"} / ${diagnostic.code || "code inconnu"}${diagnostic.column ? ` / ${diagnostic.column}` : ""})`
          : "";
        throw new Error(`${data.error || "L'inscription n'a pas abouti. Réessaie dans un instant."}${diagnosticText}`);
      }
      setCreated(true);
      window.setTimeout(() => window.location.replace("/"), 950);
    } catch (error) {
      setFormError(error instanceof TypeError
        ? "Impossible de joindre SOCIALITY. Vérifie ta connexion puis réessaie."
        : (error.message || "Une erreur est survenue pendant l'inscription."));
    } finally {
      setSubmitting(false);
    }
  };

  const clearError = (key) => setFieldErrors((current) => ({ ...current, [key]: "" }));

  return (
    <AuthShell mode="signup">
      <div className="sa-heading">
        <span className="sa-heading-tag">CRÉEZ VOTRE ESPACE</span>
        <h2>Rejoignez SOCIALITY</h2>
        <p>Connectez-vous au monde, partagez vos moments et créez vos connexions.</p>
      </div>

      <form className="sa-form" onSubmit={handleSubmit} noValidate>
        <div className="sa-field-grid">
          <label className="sa-field">
            <span className="sa-field-label">Nom complet</span>
            <span className="sa-input-wrap"><FieldIcon type="user" /><input autoComplete="name" name="name" type="text" placeholder="Ex. Alex Martin" value={displayName} maxLength={60} onChange={(event) => { setDisplayName(event.target.value); clearError("displayName"); }} onBlur={() => setFieldErrors((current) => ({ ...current, displayName: displayName.trim().length < 2 || displayName.trim().length > 60 ? "Le nom doit contenir entre 2 et 60 caractères." : "" }))} required /></span>
            {fieldErrors.displayName && <small className="sa-inline-state error">{fieldErrors.displayName}</small>}
          </label>
          <label className="sa-field">
            <span className="sa-field-label">Nom d'utilisateur</span>
            <span className="sa-input-wrap"><FieldIcon type="at" /><input autoComplete="username" name="username" type="text" placeholder="votre.pseudo" value={username} maxLength={24} spellCheck="false" onChange={(event) => { setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_.]/g, "")); clearError("username"); }} required /></span>
            <small className={`sa-inline-state ${fieldErrors.username ? "error" : usernameCheck.status === "available" ? "success" : usernameCheck.status === "checking" ? "loading" : usernameCheck.status === "taken" || usernameCheck.status === "invalid" ? "error" : ""}`}>{fieldErrors.username || usernameCheck.message}</small>
          </label>
        </div>

        <label className="sa-field">
          <span className="sa-field-label">Adresse e-mail <small>Facultative</small></span>
          <span className="sa-input-wrap"><FieldIcon type="mail" /><input autoComplete="email" name="email" type="email" inputMode="email" placeholder="vous@exemple.com" value={email} maxLength={254} onChange={(event) => { setEmail(event.target.value); clearError("email"); }} onBlur={() => setFieldErrors((current) => ({ ...current, email: email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? "Cette adresse e-mail n'est pas valide." : "" }))} /></span>
          {fieldErrors.email && <small className="sa-inline-state error">{fieldErrors.email}</small>}
        </label>

        <label className="sa-field">
          <span className="sa-field-label">Mot de passe <small>10 caractères minimum</small></span>
          <span className="sa-input-wrap"><FieldIcon type="lock" /><input autoComplete="new-password" name="password" type={showPassword ? "text" : "password"} placeholder="Créez un mot de passe sécurisé" value={password} maxLength={128} onChange={(event) => { setPassword(event.target.value); clearError("password"); }} onBlur={() => setFieldErrors((current) => ({ ...current, password: password.length < 10 || password.length > 128 ? "Le mot de passe doit contenir entre 10 et 128 caractères." : "" }))} required /><button type="button" className="sa-password-toggle" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}><EyeIcon visible={showPassword} /></button></span>
          <div className="sa-password-strength" aria-live="polite"><div className="sa-strength-bars">{[1, 2, 3, 4].map((bar) => <i key={bar} className={strength >= bar ? "active" : ""} />)}</div><span className="sa-strength-label">{strengthLabel}</span></div>
          {fieldErrors.password && <small className="sa-inline-state error">{fieldErrors.password}</small>}
        </label>

        <label className="sa-field">
          <span className="sa-field-label">Confirmer le mot de passe</span>
          <span className="sa-input-wrap"><FieldIcon type="lock" /><input autoComplete="new-password" name="confirmPassword" type={showConfirmation ? "text" : "password"} placeholder="Saisissez-le une seconde fois" value={confirmPassword} maxLength={128} onChange={(event) => { setConfirmPassword(event.target.value); clearError("confirmPassword"); }} onBlur={() => setFieldErrors((current) => ({ ...current, confirmPassword: confirmPassword !== password ? "Les deux mots de passe ne correspondent pas." : "" }))} required /><button type="button" className="sa-password-toggle" onClick={() => setShowConfirmation((value) => !value)} aria-label={showConfirmation ? "Masquer la confirmation" : "Afficher la confirmation"}><EyeIcon visible={showConfirmation} /></button></span>
          {fieldErrors.confirmPassword && <small className="sa-inline-state error">{fieldErrors.confirmPassword}</small>}
        </label>

        <div>
          <label className="sa-terms"><input type="checkbox" checked={acceptedTerms} onChange={(event) => { setAcceptedTerms(event.target.checked); clearError("terms"); }} /><span>J'accepte les <strong>conditions d'utilisation</strong> et la <strong>politique de confidentialité</strong> de SOCIALITY.</span></label>
          {fieldErrors.terms && <small className="sa-inline-state error" style={{ display: "block", marginTop: 5 }}>{fieldErrors.terms}</small>}
        </div>

        {formError && <div className="sa-form-message" role="alert">{formError}</div>}
        {created && <div className="sa-form-message success" role="status">Ton compte a bien été créé. Ouverture de ton espace SOCIALITY…</div>}

        <button className="sa-submit" type="submit" disabled={submitting || created || usernameCheck.status === "checking"}>
          {submitting ? <><span className="sa-submit-spinner" /> Création du compte…</> : created ? <>Compte créé</> : <>Créer mon compte <ArrowIcon /></>}
        </button>
      </form>

      <div className="sa-divider">VOTRE COMMUNAUTÉ COMMENCE ICI</div>
      <p className="sa-auth-switch">Vous avez déjà un compte ? <Link href="/connexion">Se connecter</Link></p>
    </AuthShell>
  );
}

function EyeIcon({ visible }) {
  return visible
    ? <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3 21 21" /><path d="M10.6 10.7a2 2 0 0 0 2.7 2.7" /><path d="M9.9 5.2A10.8 10.8 0 0 1 12 5c5.3 0 9 7 9 7a16 16 0 0 1-3.1 3.8" /><path d="M6.2 6.3C4.1 7.7 3 12 3 12s3.7 7 9 7c1 0 2-.2 2.8-.6" /></svg>
    : <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 12s3.7-7 9-7 9 7 9 7-3.7 7-9 7-9-7-9-7Z" /><circle cx="12" cy="12" r="2.5" /></svg>;
}

function ArrowIcon() {
  return <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14" /><path d="m13 5 7 7-7 7" /></svg>;
}
