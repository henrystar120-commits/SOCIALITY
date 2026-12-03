import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../../lib/server/sociality-storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const OBJECTIVES = new Set(["visibility", "profile", "content", "traffic"]);

export async function PATCH(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Modification invalide." }, 400); }
  const { id } = await context.params;
  const action = String(body?.action || "update");
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return json({ ok: false, error: "Identifiant invalide." }, 400);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      if (action === "submit_for_review") {
        const result = await client.query(
          `UPDATE public.sociality_ad_campaigns SET status='pending_review',updated_at=NOW()
            WHERE id=$1 AND owner_id=$2 AND status='draft'
            RETURNING id,status,updated_at`, [id, user.id]);
        if (!result.rowCount) return json({ ok: false, error: "Seule une campagne brouillon appartenant à ton compte peut être soumise." }, 409);
        return json({ ok: true, campaign: result.rows[0], deliveryEnabled: false,
          notice: "Campagne soumise pour examen. Elle n'est pas diffusée et aucun paiement n'est effectué." });
      }
      if (action !== "update") return json({ ok: false, error: "Action non autorisée. Les utilisateurs ne peuvent pas activer ou facturer une campagne." }, 403);
      const name = String(body?.name || "").trim().replace(/\s+/g, " ").slice(0, 100);
      const objective = String(body?.objective || "visibility");
      const budgetMinor = Number(body?.budgetMinor ?? 0);
      if (name.length < 3 || !OBJECTIVES.has(objective) || !Number.isSafeInteger(budgetMinor) || budgetMinor < 0 || budgetMinor > 100_000_000) {
        return json({ ok: false, error: "Paramètres de campagne invalides." }, 400);
      }
      const result = await client.query(
        `UPDATE public.sociality_ad_campaigns SET name=$3,objective=$4,budget_minor=$5,updated_at=NOW()
          WHERE id=$1 AND owner_id=$2 AND status='draft'
          RETURNING id,name,objective,budget_minor,currency,audience,creative,status,updated_at`,
        [id, user.id, name, objective, budgetMinor]);
      return result.rowCount ? json({ ok: true, campaign: result.rows[0], deliveryEnabled: false })
        : json({ ok: false, error: "Campagne introuvable ou non modifiable." }, 404);
    });
  } catch (error) {
    console.error("SOCIALITY_AD_CAMPAIGN_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Modification de la campagne impossible." }, 503);
  }
}

export async function DELETE(request, context) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  const { id } = await context.params;
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `DELETE FROM public.sociality_ad_campaigns WHERE id=$1 AND owner_id=$2 AND status='draft' RETURNING id`, [id, user.id]);
      return result.rowCount ? json({ ok: true, deleted: true })
        : json({ ok: false, error: "Seules tes campagnes brouillon peuvent être supprimées." }, 409);
    });
  } catch (error) {
    console.error("SOCIALITY_AD_CAMPAIGN_DELETE_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Suppression de la campagne impossible." }, 503);
  }
}
