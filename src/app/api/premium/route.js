import { db, json, currentUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const [migration, plans, subscriptions] = await Promise.all([
        client.query(`SELECT version, applied_at FROM public.sociality_capabilities_migration_ledger WHERE version='V51_CAPABILITIES' LIMIT 1`),
        client.query(`SELECT plan_key,duration_days,price_minor,currency,enabled
          FROM public.sociality_premium_plans ORDER BY duration_days ASC`),
        client.query(`SELECT id,plan_key,status,provider,started_at,expires_at,created_at,updated_at
          FROM public.sociality_premium_subscriptions WHERE user_id=$1
          ORDER BY created_at DESC LIMIT 20`, [user.id]),
      ]);
      const v51Applied = migration.rows.length > 0;
      return json({
        ok: true,
        schemaVersion: v51Applied ? "V51_CAPABILITIES" : null,
        migrationApplied: v51Applied,
        migrationAppliedAt: migration.rows[0]?.applied_at || null,
        plans: plans.rows.map((plan) => ({
          key: plan.plan_key,
          durationDays: Number(plan.duration_days),
          priceMinor: plan.price_minor === null ? null : Number(plan.price_minor),
          currency: String(plan.currency || "XAF").trim(),
          enabled: plan.enabled === true,
          purchasable: plan.enabled === true && plan.price_minor !== null && Number(plan.price_minor) > 0,
        })),
        subscriptions: subscriptions.rows,
        paymentConfigured: false,
        paymentVerified: false,
        paymentNotice: "Statut du paiement non vérifié : aucun prestataire de paiement n'est raccordé. Aucun débit ni activation Premium n'est possible.",
      });
    });
  } catch (error) {
    const missingSchema = error?.code === "42P01";
    const incompleteSchema = error?.code === "42703";
    console.error("SOCIALITY_PREMIUM_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({
      ok: false,
      code: missingSchema ? "PREMIUM_V51_MISSING" : incompleteSchema ? "PREMIUM_V51_INCOMPLETE" : "PREMIUM_SERVICE_UNAVAILABLE",
      error: missingSchema
        ? "Les formules Premium ne sont pas installées dans Neon : applique la migration V51_CAPABILITIES."
        : incompleteSchema
          ? "Le schéma Premium est incomplet. Réapplique la migration V51_CAPABILITIES après vérification du schéma SOCIALITY."
          : "Le service Premium est momentanément indisponible. Aucun paiement n'a été effectué.",
      migrationRequired: missingSchema || incompleteSchema,
      migration: "migrations/20261203_sociality_capabilities_v51.sql",
    }, 503);
  }
}
