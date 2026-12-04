"use client";

import { useCallback, useEffect, useState } from "react";

const CONFIRMATION_TEXT = "SUPPRIMER TOUTES LES PUBLICATIONS";

const styles = {
  page: {
    minHeight: "100vh",
    padding: "clamp(20px, 5vw, 56px) 18px",
    background: "#08090d",
    color: "#f4f5f7",
    fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
  },
  card: {
    width: "min(760px, 100%)",
    margin: "0 auto",
    padding: "clamp(22px, 4vw, 38px)",
    border: "1px solid rgba(255,255,255,.12)",
    borderRadius: 24,
    background: "linear-gradient(145deg, rgba(25,27,35,.98), rgba(13,14,19,.98))",
    boxShadow: "0 24px 80px rgba(0,0,0,.38)",
  },
  warning: {
    margin: "20px 0",
    padding: 16,
    border: "1px solid rgba(255,92,92,.35)",
    borderRadius: 14,
    background: "rgba(120,25,31,.18)",
    color: "#ffd3d3",
    lineHeight: 1.55,
  },
  input: {
    width: "100%",
    marginTop: 10,
    padding: "14px 15px",
    border: "1px solid rgba(255,255,255,.18)",
    borderRadius: 12,
    outline: "none",
    background: "#0b0c11",
    color: "#fff",
    fontSize: 14,
  },
  button: {
    width: "100%",
    marginTop: 14,
    padding: "15px 18px",
    border: 0,
    borderRadius: 12,
    background: "#d63d4b",
    color: "#fff",
    fontSize: 14,
    fontWeight: 800,
    cursor: "pointer",
  },
  metricGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
    gap: 10,
    margin: "22px 0",
  },
  metric: {
    padding: 15,
    border: "1px solid rgba(255,255,255,.1)",
    borderRadius: 13,
    background: "rgba(255,255,255,.035)",
  },
};

function Metric({ label, value }) {
  return (
    <div style={styles.metric}>
      <div style={{ color: "#a8adba", fontSize: 12 }}>{label}</div>
      <div style={{ marginTop: 5, fontSize: 25, fontWeight: 800 }}>{value ?? "—"}</div>
    </div>
  );
}

export default function PurgePublicationsPage() {
  const [counts, setCounts] = useState(null);
  const [phrase, setPhrase] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/admin/posts/purge", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `Aperçu indisponible (HTTP ${response.status}).`);
      }
      setCounts(data.counts);
    } catch (cause) {
      setError(cause?.message || "Impossible de charger l'aperçu.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function purge() {
    if (phrase.trim() !== CONFIRMATION_TEXT || !counts) return;
    const confirmed = window.confirm(
      `Dernière confirmation : supprimer définitivement ${counts.posts} publications de tous les comptes, ainsi que leurs photos, vidéos, Reels, commentaires et réactions ? Cette action est irréversible.`,
    );
    if (!confirmed) return;

    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/admin/posts/purge", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          confirmation: CONFIRMATION_TEXT,
          expectedPostCount: counts.posts,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.ok) {
        throw new Error(data.error || `Suppression non confirmée (HTTP ${response.status}).`);
      }
      setResult(data);
      setPhrase("");
      await refresh();
    } catch (cause) {
      setError(cause?.message || "La suppression n'a pas été confirmée.");
    } finally {
      setBusy(false);
    }
  }

  const canPurge = Boolean(counts && counts.posts > 0 && phrase.trim() === CONFIRMATION_TEXT && !busy);

  return (
    <main style={styles.page}>
      <section style={styles.card}>
        <div style={{ color: "#91a8ff", fontSize: 11, fontWeight: 800, letterSpacing: ".16em" }}>
          SOCIALITY · ADMINISTRATION
        </div>
        <h1 style={{ margin: "10px 0 8px", fontSize: "clamp(27px, 5vw, 39px)", lineHeight: 1.1 }}>
          Réinitialiser les publications
        </h1>
        <p style={{ margin: 0, color: "#b4b8c4", lineHeight: 1.6 }}>
          Cette opération supprime les publications du fil de tous les comptes, y compris les publications texte, photos, vidéos et Reels.
        </p>

        <div style={styles.warning}>
          <strong>Suppression définitive.</strong> Les publications, leurs médias, commentaires, réactions, partages, enregistrements et fichiers vidéo dérivés seront supprimés. Les comptes, profils, avatars, bannières, abonnements, messages et Stories seront conservés.
        </div>

        <h2 style={{ margin: "24px 0 0", fontSize: 15 }}>Contenu actuellement concerné</h2>
        {loading ? (
          <p style={{ color: "#a8adba" }}>Chargement du décompte depuis Neon…</p>
        ) : counts ? (
          <div style={styles.metricGrid}>
            <Metric label="Publications" value={counts.posts} />
            <Metric label="Photos" value={counts.photos} />
            <Metric label="Vidéos / Reels" value={counts.videos} />
            <Metric label="Médias liés" value={counts.media} />
            <Metric label="Commentaires" value={counts.comments} />
            <Metric label="Réactions" value={counts.reactions} />
          </div>
        ) : null}

        <button
          type="button"
          onClick={() => void refresh()}
          disabled={loading || busy}
          style={{
            marginTop: 4,
            padding: "9px 12px",
            border: "1px solid rgba(255,255,255,.18)",
            borderRadius: 9,
            background: "transparent",
            color: "#e7e9ef",
            cursor: loading || busy ? "default" : "pointer",
          }}
        >
          Actualiser le décompte
        </button>

        <label htmlFor="purge-confirmation" style={{ display: "block", marginTop: 25, fontSize: 13, fontWeight: 700 }}>
          Pour confirmer, recopie exactement : <span style={{ color: "#ff858e" }}>{CONFIRMATION_TEXT}</span>
        </label>
        <input
          id="purge-confirmation"
          autoComplete="off"
          spellCheck={false}
          value={phrase}
          onChange={(event) => setPhrase(event.target.value)}
          placeholder="Tape la phrase de confirmation"
          style={styles.input}
        />
        <button type="button" onClick={() => void purge()} disabled={!canPurge} style={{ ...styles.button, opacity: canPurge ? 1 : 0.45 }}>
          {busy ? "Suppression en cours…" : "SUPPRIMER TOUTES LES PUBLICATIONS"}
        </button>

        {error ? (
          <p role="alert" style={{ marginTop: 16, color: "#ff9da4", lineHeight: 1.5 }}>{error}</p>
        ) : null}
        {result ? (
          <div role="status" style={{ marginTop: 18, padding: 15, borderRadius: 12, background: "rgba(51,166,111,.12)", border: "1px solid rgba(83,210,145,.28)", lineHeight: 1.6 }}>
            <strong style={{ color: "#83e7ae" }}>Suppression confirmée par PostgreSQL.</strong>
            <div>{result.deleted?.posts ?? 0} publications et {result.deleted?.media ?? 0} médias retirés.</div>
            <div>{result.storageCleanup?.objectsDeleted ?? 0} objets et {result.storageCleanup?.prefixesDeleted ?? 0} dossiers vidéo nettoyés.</div>
            {result.storageCleanup?.pending > 0 ? (
              <div style={{ marginTop: 7, color: "#ffcf8c" }}>{result.storageCleanup.pending} nettoyage(s) de stockage restent en échec. Consulte les logs Vercel.</div>
            ) : null}
            <div style={{ marginTop: 7, color: "#c1c8d2" }}>{result.warning}</div>
          </div>
        ) : null}

        <p style={{ margin: "22px 0 0", color: "#858b99", fontSize: 12, lineHeight: 1.55 }}>
          Accès réservé aux rôles admin et super_admin. Si l'API refuse l'accès, demande à un super-administrateur de réaliser l'opération. Cette page ne supprime pas les Stories.
        </p>
      </section>
    </main>
  );
}
