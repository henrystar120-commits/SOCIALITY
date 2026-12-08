import { db, json, currentUser, safeUser, loadIdentityBadgesForUser } from "../../../../lib/server/sociality.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request) {
  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "read-session";
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, authenticated: false }, 401);
      // Presentation-only badge lookup runs after the session has been proven.
      // Its failure can never turn a valid session into a 503.
      user.identity_badges = await loadIdentityBadgesForUser(client, user.id).catch(() => []);
      return json({ ok: true, authenticated: true, user: safeUser(user) });
    });
  } catch (error) {
    const code = typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code)
      ? error.code
      : "UNKNOWN";
    console.error("SOCIALITY_AUTH_ME_FAILED", {
      stage,
      code,
      relation: error?.table || null,
      column: error?.column || null,
      constraint: error?.constraint || null,
      message: String(error?.message || error).slice(0, 240),
    });
    return json({
      ok: false,
      error: "Vérification de session momentanément indisponible.",
      diagnostic: { stage, code, relation: error?.table || null, column: error?.column || null },
    }, 503);
  }
}
