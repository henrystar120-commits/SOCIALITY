import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("q") || "").trim().toLowerCase().slice(0, 32);
  if (query.length < 2) return json({ ok: true, users: [] });

  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const result = await client.query(
        `SELECT id, username, display_name, avatar_url
           FROM sociality_users
          WHERE status = 'active'
            AND id <> $1::text
            AND username IS NOT NULL
            AND (
              POSITION($2 IN LOWER(username)) > 0
              OR POSITION($2 IN LOWER(display_name)) > 0
            )
          ORDER BY
            CASE
              WHEN LOWER(username) = $2 THEN 0
              WHEN LOWER(username) LIKE $2 || '%' THEN 1
              ELSE 2
            END,
            LOWER(username)
          LIMIT 20`,
        [String(user.id), query],
      );

      return json({
        ok: true,
        users: result.rows.map((row) => ({
          id: String(row.id),
          username: row.username,
          displayName: row.display_name,
          avatarUrl: row.avatar_url || "",
        })),
      });
    });
  } catch (error) {
    console.error("SOCIALITY_USER_SEARCH_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 220),
    });
    return json({ ok: false, error: "Recherche de comptes momentanément indisponible." }, 503);
  }
}
