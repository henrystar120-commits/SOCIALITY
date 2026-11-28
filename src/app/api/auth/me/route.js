import { db, json, currentUser, safeUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request) {
  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "read-session";
      const user = await currentUser(request, client);
      return user
        ? json({ ok: true, authenticated: true, user: safeUser(user) })
        : json({ ok: false, authenticated: false }, 401);
    });
  } catch (error) {
    const code = typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code)
      ? error.code
      : (typeof error?.code === "string" ? error.code : "UNKNOWN");
    console.error("SOCIALITY_AUTH_ME_FAILED", {
      stage,
      code,
      message: String(error?.message || error).slice(0, 350),
    });
    return json({
      ok: false,
      error: "Vérification de session momentanément indisponible.",
      diagnostic: { stage, code },
    }, 503);
  }
}
