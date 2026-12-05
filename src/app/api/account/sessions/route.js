import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../lib/server/sociality-storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT id::text AS id,device_label,user_agent,created_at,last_seen_at,expires_at,
                (id::text=$2) AS current
           FROM public.sociality_sessions
          WHERE user_id=$1 AND expires_at>NOW()
          ORDER BY last_seen_at DESC NULLS LAST,created_at DESC LIMIT 50`,
        [String(user.id), String(user.session_id || "")],
      );
      return json({ ok: true, sessions: result.rows.map((row) => ({
        id: row.id,
        deviceLabel: row.device_label || "Appareil inconnu",
        userAgent: row.user_agent || "",
        createdAt: row.created_at,
        lastSeenAt: row.last_seen_at,
        expiresAt: row.expires_at,
        current: row.current === true,
      })) });
    });
  } catch (error) {
    console.error("SOCIALITY_ACCOUNT_SESSIONS_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Sessions indisponibles. Vérifie la migration V71." }, 503);
  }
}

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); }
  catch { return json({ ok: false, error: "Action invalide." }, 400); }
  if (body?.action !== "revoke" || !UUID_PATTERN.test(String(body?.sessionId || ""))) {
    return json({ ok: false, error: "Session à révoquer invalide." }, 400);
  }
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      if (String(body.sessionId) === String(user.session_id || "")) {
        return json({ ok: false, error: "Utilise le bouton de déconnexion pour fermer la session sur cet appareil." }, 409);
      }
      const result = await client.query(
        "DELETE FROM public.sociality_sessions WHERE id=$1::uuid AND user_id=$2",
        [body.sessionId, String(user.id)],
      );
      return result.rowCount
        ? json({ ok: true, revoked: true })
        : json({ ok: false, error: "Session introuvable ou déjà fermée." }, 404);
    });
  } catch (error) {
    console.error("SOCIALITY_ACCOUNT_SESSIONS_REVOKE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Révocation de session impossible." }, 503);
  }
}

export async function DELETE(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        "DELETE FROM public.sociality_sessions WHERE user_id=$1 AND id::text<>$2",
        [String(user.id), String(user.session_id || "")],
      );
      return json({ ok: true, revoked: result.rowCount || 0, message: "Les autres sessions ont été fermées." });
    });
  } catch (error) {
    console.error("SOCIALITY_ACCOUNT_SESSIONS_REVOKE_ALL_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Fermeture des autres sessions impossible." }, 503);
  }
}
