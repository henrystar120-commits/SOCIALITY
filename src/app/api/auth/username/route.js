import { db, json } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const USERNAME_PATTERN = /^[a-z0-9_.]{3,24}$/;

export async function GET(request) {
  const username = String(
    new URL(request.url).searchParams.get("username") || "",
  ).trim().toLowerCase();

  if (!USERNAME_PATTERN.test(username)) {
    return json({ ok: false, error: "Pseudo invalide." }, 400);
  }
  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "check-username";
      const result = await client.query(
        "SELECT EXISTS (SELECT 1 FROM sociality_users WHERE LOWER(username) = $1) AS taken",
        [username],
      );
      return json({ ok: true, available: !result.rows[0]?.taken });
    });
  } catch (error) {
    const code = typeof error?.code === "string" && /^[A-Z0-9]{5}$/.test(error.code)
      ? error.code
      : (typeof error?.code === "string" ? error.code : "UNKNOWN");
    console.error("SOCIALITY_USERNAME_CHECK_FAILED", {
      stage,
      code,
      message: String(error?.message || error).slice(0, 350),
    });
    return json({
      ok: false,
      error: "Vérification du pseudo momentanément indisponible.",
      diagnostic: { stage, code },
    }, 503);
  }
}
