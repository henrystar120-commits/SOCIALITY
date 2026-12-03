import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const [plans, subscriptions] = await Promise.all([
        client.query(`SELECT plan_key,duration_days,price_minor,currency,enabled
          FROM public.sociality_premium_plans ORDER BY duration_days ASC`),
        client.query(`SELECT id,plan_key,status,provider,started_at,expires_at,created_at
          FROM public.sociality_premium_subscriptions WHERE user_id=$1
          ORDER BY created_at DESC LIMIT 20`, [user.id]),
      ]);
      return json({
        ok: true,
        plans: plans.rows.map((plan) => ({
          key: plan.plan_key,
          durationDays: Number(plan.duration_days),
          priceMinor: plan.price_minor === null ? null : Number(plan.price_minor),
          currency: plan.currency,
          enabled: plan.enabled === true,
          purchasable: plan.enabled === true && plan.price_minor !== null && Number(plan.price_minor) > 0,
        })),
        subscriptions: subscriptions.rows,
        paymentConfigured: false,
        paymentNotice: "Aucun prestataire de paiement n'est connecté. Les souscriptions restent désactivées.",
      });
    });
  } catch (error) {
    console.error("SOCIALITY_PREMIUM_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Informations Premium indisponibles. Vérifie que la migration V51 est appliquée." }, 503);
  }
}
