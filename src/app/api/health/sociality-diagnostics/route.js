import { db, json } from "../../../../lib/server/sociality.js";
import {
  inspectSocialitySchema,
  SOCIALITY_AUTH_SCHEMA,
  SOCIALITY_FOLLOW_SCHEMA,
  SOCIALITY_MESSAGE_SCHEMA,
} from "../../../../lib/server/sociality-core-schema.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Read-only production diagnostic. It returns schema names only, never account
 * records, connection strings, cookies, message content or storage credentials.
 */
export async function GET() {
  let stage = "database-connect";
  try {
    return await db(async (client) => {
      stage = "database-ping";
      await client.query("SELECT 1 AS ok");

      stage = "schema-inspection";
      const [auth, messaging, follows] = await Promise.all([
        inspectSocialitySchema(client, SOCIALITY_AUTH_SCHEMA),
        inspectSocialitySchema(client, SOCIALITY_MESSAGE_SCHEMA),
        inspectSocialitySchema(client, SOCIALITY_FOLLOW_SCHEMA),
      ]);

      // These additions enhance presentation only; their absence must not block
      // session checks, messaging or following after the V80 decoupling.
      const [privacyMetadata, identityBadges] = await Promise.all([
        inspectSocialitySchema(client, {
          relations: ["sociality_profile_field_privacy"],
          columns: { sociality_profile_field_privacy: ["user_id", "field_key", "visibility"] },
        }),
        inspectSocialitySchema(client, {
          relations: ["sociality_user_identity_badges"],
          columns: { sociality_user_identity_badges: ["user_id", "badge_key", "granted_at", "expires_at"] },
        }),
      ]);

      const ready = auth.ready && messaging.ready && follows.ready;
      return json({
        ok: ready,
        database: "connected",
        checkedAt: new Date().toISOString(),
        checks: {
          authentication: auth,
          messaging,
          follows,
          optionalProfilePrivacy: privacyMetadata,
          optionalIdentityBadges: identityBadges,
        },
        migration: "migrations/20261206_sociality_repair_v80.sql",
        note: "Les métadonnées de confidentialité et les badges sont optionnels pour le démarrage. Les colonnes de cœur listées dans authentication, messaging et follows sont requises.",
      }, 200);
    });
  } catch (error) {
    const code = typeof error?.code === "string" ? error.code : "UNKNOWN";
    console.error("SOCIALITY_V80_DIAGNOSTICS_FAILED", {
      stage,
      code,
      relation: error?.table || null,
      column: error?.column || null,
    });
    return json({
      ok: false,
      database: "unavailable",
      diagnostic: {
        stage,
        code,
        relation: error?.table || null,
        column: error?.column || null,
      },
    }, 503);
  }
}
