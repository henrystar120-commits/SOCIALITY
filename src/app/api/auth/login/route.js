import {
  db,
  json,
  verifyPassword,
  createSession,
  sessionCookie,
  safeUser,
} from "../../../../lib/server/sociality.js";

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
      // A temporary suspension ends automatically at its recorded expiry.
      await client.query(
        `UPDATE sociality_users SET status='active', suspended_until=NULL, updated_at=NOW()
          WHERE (LOWER(username)=$1 OR ($1 LIKE '%@%' AND LOWER(email)=$1))
            AND status='suspended' AND suspended_until IS NOT NULL AND suspended_until<=NOW()`,
        [identifier],
      );
      const result = await client.query(
        `SELECT u.id, u.email, u.username, u.display_name, u.avatar_url, u.bio,
                u.role, u.status, u.created_at, u.password_hash,
                u.account_type, u.subscription_tier, u.verification_status, u.is_private, u.suspended_until, u.onboarding_completed_at,
                COALESCE((SELECT json_agg(b.badge_key ORDER BY b.granted_at ASC)
                  FROM sociality_user_identity_badges b
                  WHERE b.user_id = u.id AND (b.expires_at IS NULL OR b.expires_at > NOW())), '[]'::json) AS identity_badges
           FROM sociality_users u
          WHERE LOWER(u.username) = $1 OR ($1 LIKE '%@%' AND LOWER(u.email) = $1)
          LIMIT 1`,
        [identifier],
      );
      const user = result.rows[0];
      stage = "verify-password";
      if (
        !user ||
        user.status !== "active" ||
        typeof user.password_hash !== "string" ||
        !(await verifyPassword(password, user.password_hash))
      ) {
        return json({ ok: false, error: "Pseudo ou mot de passe incorrect." }, 401);
      }
      stage = "create-session";
      const token = await createSession(client, user.id);
      return json(
        { ok: true, user: safeUser(user) },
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
