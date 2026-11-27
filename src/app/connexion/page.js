"use client";

import { useState } from "react";
import Link from "next/link";
import { AuthShell, FieldIcon } from "../auth-ui";

export default function ConnexionPage() {
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [authenticated, setAuthenticated] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    if (!identifier.trim() || !password) {
      setError("Saisis ton pseudo ou ton e-mail ainsi que ton mot de passe.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok !== true) throw new Error(data.error || "Connexion impossible. Vérifie tes identifiants.");
      setAuthenticated(true);
      window.setTimeout(() => window.location.replace("/"), 650);
    } catch (err) {
      setError(err instanceof TypeError ? "Impossible de joindre SOCIALITY. Vérifie ta connexion." : (err.message || "Une erreur est survenue."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AuthShell mode="login">
      <div className="sa-heading">
        <span className="sa-heading-tag">VOTRE ESPACE VOUS ATTEND</span>
        <h2>Ravi de vous revoir.</h2>
        <p>Connectez-vous pour retrouver vos moments et reprendre le fil de vos conversations.</p>
      </div>
      <form className="sa-form sa-login-form" onSubmit={handleSubmit}>
        <label className="sa-field">
          <span className="sa-field-label">Pseudo ou adresse e-mail</span>
          <span className="sa-input-wrap"><FieldIcon type="user" /><input autoComplete="username" name="identifier" type="text" placeholder="Votre pseudo ou e-mail" value={identifier} onChange={(event) => setIdentifier(event.target.value)} required /></span>
        </label>
        <label className="sa-field">
          <span className="sa-field-label">Mot de passe</span>
          <span className="sa-input-wrap"><FieldIcon type="lock" /><input autoComplete="current-password" name="password" type={visible ? "text" : "password"} placeholder="Votre mot de passe" value={password} onChange={(event) => setPassword(event.target.value)} required /><button type="button" className="sa-password-toggle" onClick={() => setVisible((value) => !value)} aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}><EyeIcon visible={visible} /></button></span>
        </label>
        <div className="sa-login-note"><FieldIcon type="check" /> Vos identifiants sont transmis de manière sécurisée à votre espace SOCIALITY.</div>
        {error && <div className="sa-form-message" role="alert">{error}</div>}
        {authenticated && <div className="sa-form-message success" role="status">Connexion réussie. Ouverture de votre espace…</div>}
        <button className="sa-submit" type="submit" disabled={submitting || authenticated}>{submitting ? <><span className="sa-submit-spinner" /> Connexion…</> : authenticated ? "Connecté" : <>Se connecter <ArrowIcon /></>}</button>
      </form>
      <div className="sa-divider">HEUREUX DE VOUS RETROUVER</div>
      <p className="sa-auth-switch">Pas encore de compte ? <Link href="/inscription">Créer mon compte</Link></p>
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
