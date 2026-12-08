import {
  db,
  json,
  verifyPassword,
  createSession,
  sessionCookie,
  safeUser,
} from "../../../../lib/server/sociality.js";
import { identityBadgesForUser } from "../../../../lib/server/identity-badges.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
  let body;
  try {
    body = await request.json();
  } catch {
    return json({ ok: false, error: "Données de connexion invalides." }, 400);
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return json({ ok: false, error: "Données de connexion invalides." }, 400);
  }
  const identifier = String(
    body.identifier ?? body.login ?? body.username ?? body.pseudo ?? body.email ?? "",
  ).trim().toLowerCase();
  const password = typeof body.password === "string" ? body.password : "";

  if (!identifier || identifier.length > 254 || !password || password.length > 128) {
    return json({ ok: false, error: "Renseigne ton pseudo ou ton e-mail et ton mot de passe." }, 400);
  }

  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "find-user";
      const result = await client.query(
        `SELECT to_jsonb(u) AS user_data
           FROM public.sociality_users u
          WHERE LOWER(COALESCE(to_jsonb(u)->>'username', '')) = $1
             OR ($1 LIKE '%@%' AND LOWER(COALESCE(to_jsonb(u)->>'email', '')) = $1)
          LIMIT 1`,
        [identifier],
      );
      const user = result.rows[0]?.user_data || null;
      stage = "verify-password";
      if (
        !user ||
        (user.status !== "active" && user.status !== "suspended") ||
        typeof user.password_hash !== "string" ||
        !(await verifyPassword(password, user.password_hash))
      ) {
        return json({ ok: false, error: "Pseudo ou mot de passe incorrect." }, 401);
      }

      if (user.status === "suspended" && user.suspended_until) {
        const suspendedUntil = Date.parse(String(user.suspended_until));
        if (Number.isFinite(suspendedUntil) && suspendedUntil <= Date.now()) {
          const restored = await client.query(
            `UPDATE public.sociality_users SET status='active'
              WHERE id=$1 AND status='suspended'`,
            [user.id],
          );
          if (restored.rowCount > 0) user.status = "active";
        }
      }
      if (user.status !== "active") {
        return json({ ok: false, error: "Ce compte est temporairement suspendu ou désactivé." }, 403);
      }

      stage = "create-session";
      const token = await createSession(client, user.id);
      let identityBadges = [];
      try {
        identityBadges = await identityBadgesForUser(client, user.id);
      } catch (badgeError) {
        console.warn("SOCIALITY_LOGIN_OPTIONAL_BADGES_UNAVAILABLE", {
          code: typeof badgeError?.code === "string" ? badgeError.code : "UNKNOWN",
        });
      }
      return json(
        { ok: true, user: safeUser({ ...user, identity_badges: identityBadges }) },
        200,
        { "Set-Cookie": sessionCookie(token) },
      );
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    const name = typeof error?.name === "string" ? error.name : "Error";
    console.error("SOCIALITY_LOGIN_FAILED", {
      stage,
      code,
      name,
      table: error?.table || null,
      column: error?.column || null,
      message: String(error?.message || error).slice(0, 350),
    });
    return json(
      {
        ok: false,
        error: "Connexion momentanément indisponible. Réessaie dans quelques instants.",
        diagnostic: { stage, code, name, column: error?.column || null },
      },
      503,
    );
  }
}
