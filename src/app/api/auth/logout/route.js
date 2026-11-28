import {
  db,
  json,
  logoutSession,
  expiredCookie,
} from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    await db((client) => logoutSession(request, client));
    return json({ ok: true }, 200, { "Set-Cookie": expiredCookie() });
  } catch (error) {
    console.error("SOCIALITY_LOGOUT_FAILED", {
      code: typeof error?.code === "string" ? error.code : "UNKNOWN",
      name: typeof error?.name === "string" ? error.name : "Error",
    });
    return json(
      { ok: false, error: "Déconnexion indisponible." },
      503,
      { "Set-Cookie": expiredCookie() },
    );
  }
}
