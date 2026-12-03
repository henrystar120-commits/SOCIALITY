import { randomUUID } from "node:crypto";
import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export async function POST(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Retour ALGO invalide." }, 400); }
  const messageId = String(body?.messageId || "");
  const rating = String(body?.rating || "");
  const note = String(body?.note || "").trim().slice(0, 500);
  if (!/^[0-9a-f-]{36}$/i.test(messageId) || !["helpful", "not_helpful"].includes(rating)) {
    return json({ ok: false, error: "Message ou évaluation invalide." }, 400);
  }
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const owned = await client.query(
        `SELECT id FROM sociality_algo_messages
          WHERE id = $1 AND user_id = $2 AND role = 'assistant'
          LIMIT 1`, [messageId, user.id],
      );
      if (!owned.rowCount) return json({ ok: false, error: "Réponse ALGO introuvable." }, 404);
      const result = await client.query(
        `INSERT INTO sociality_algo_feedback (id, user_id, message_id, rating, note)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (user_id, message_id) DO UPDATE
           SET rating = EXCLUDED.rating, note = EXCLUDED.note, created_at = NOW()
         RETURNING id, rating, created_at`,
        [randomUUID(), user.id, messageId, rating, note || null],
      );
      return json({ ok: true, feedback: result.rows[0] });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_FEEDBACK_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Ton retour n'a pas pu être enregistré." }, 503);
  }
}
