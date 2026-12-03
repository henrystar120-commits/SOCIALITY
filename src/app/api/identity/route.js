import { db, json, currentUser, safeUser } from "../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      return json({ ok: true, identity: {
        accountType: user.account_type || "personal",
        subscriptionTier: user.subscription_tier || "free",
        verificationStatus: user.verification_status || "none",
        identityBadges: Array.isArray(user.identity_badges) ? user.identity_badges : [],
      }, user: safeUser(user) });
    });
  } catch (error) {
    console.error("SOCIALITY_IDENTITY_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: error?.code === "42P01" || error?.code === "42703"
      ? "Le système d'identité SOCIALITY doit être installé avec la migration V41."
      : "Identité momentanément indisponible." }, 503);
  }
}
