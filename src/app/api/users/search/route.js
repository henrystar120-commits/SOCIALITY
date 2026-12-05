import { db, json, currentUser } from "../../../../lib/server/sociality.js";
import { getProfilePrivacyContexts, redactProfilePerson } from "../../../../lib/server/profile-privacy.js";
import { SOCIALITY_SEARCH_SCHEMA, inspectSocialitySchema, schemaUnavailable } from "../../../../lib/server/sociality-core-schema.js";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request) {
  const url = new URL(request.url);
  const query = String(url.searchParams.get("q") || "").trim().replace(/^@/, "").toLowerCase().slice(0, 32);
  if (query.length < 2) return json({ ok: true, users: [] });

  try {
    return await db(async (client) => {
      const schema = await inspectSocialitySchema(client, SOCIALITY_SEARCH_SCHEMA);
      if (!schema.ready) return schemaUnavailable(json, schema, "la recherche de personnes");
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);

      const result = await client.query(
        `SELECT id, username, display_name, avatar_url
           FROM sociality_users
          WHERE status = 'active'
            AND id::text <> $1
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

      const privacyByUser = await getProfilePrivacyContexts(client, user.id, result.rows.map((row) => row.id));
      const visibleUsers = result.rows.flatMap((row) => {
        const privacy = privacyByUser.get(String(row.id));
        // A hidden username must not leak back through search suggestions.
        if (!privacy || !privacy.canView("username")) return [];
        const safe = redactProfilePerson(row, privacy);
        return [{ id: String(row.id), username: safe.username, displayName: safe.display_name, avatarUrl: safe.avatar_url }];
      });
      return json({ ok: true, users: visibleUsers });
    });
  } catch (error) {
    console.error("SOCIALITY_USER_SEARCH_FAILED", {
      code: error?.code || "UNKNOWN",
      message: String(error?.message || error).slice(0, 220),
    });
    return json({ ok: false, error: "Recherche de comptes momentanément indisponible." }, 503);
  }
}
