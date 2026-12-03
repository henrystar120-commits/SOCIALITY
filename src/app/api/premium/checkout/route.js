import { json, currentUser, db } from "../../../../lib/server/sociality.js";
import { sameOriginRequest } from "../../../../lib/server/sociality-storage.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  if (!sameOriginRequest(request)) return json({ ok: false, error: "Origine de requête refusée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Choix d'abonnement invalide." }, 400); }
  const planKey = String(body?.planKey || "").slice(0, 40);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT plan_key,duration_days,price_minor,currency,enabled
           FROM public.sociality_premium_plans WHERE plan_key=$1 LIMIT 1`, [planKey]);
      const plan = result.rows[0];
      if (!plan) return json({ ok: false, error: "Formule Premium introuvable." }, 404);
      if (plan.enabled !== true || plan.price_minor === null || Number(plan.price_minor) <= 0) {
        return json({ ok: false, code: "PREMIUM_PLAN_DISABLED", error: "Cette formule est en préparation. Aucun paiement ni abonnement n'a été créé." }, 409);
      }
      // Deliberately fail closed until a verified provider adapter, merchant account,
      // and signed webhook are installed. A browser callback can never activate Premium.
      return json({
        ok: false,
        code: "PAYMENT_PROVIDER_NOT_CONFIGURED",
        error: "Le paiement Premium n'est pas configuré sur SOCIALITY. Aucun débit ni accès Premium n'a été créé.",
      }, 503);
    });
  } catch (error) {
    console.error("SOCIALITY_PREMIUM_CHECKOUT_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Le service d'abonnement est indisponible." }, 503);
  }
}
