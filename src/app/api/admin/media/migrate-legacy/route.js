import { db, json, currentUser } from "../../../../../lib/server/sociality.js";
import { putMediaObject, getMediaObject, deleteMediaObject, safeFileName } from "../../../../../lib/server/sociality-media.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LEGACY_TABLES = [
  { table: "sociality_profile_media", data: "media_data", kind: "profile" },
  { table: "sociality_story_media", data: "media_data", kind: "story" },
  { table: "sociality_story_audio", data: "audio_data", kind: "story-audio" },
  { table: "sociality_user_media", data: "media_data", kind: "wallpaper" },
];

function isSameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

export async function POST(request) {
  if (!isSameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let limit = 10;
  try {
    const body = await request.json().catch(() => ({}));
    const requested = Number(body?.limit);
    if (Number.isFinite(requested)) limit = Math.min(25, Math.max(1, Math.floor(requested)));
  } catch {}

  const uploadedKeys = [];
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const role = String(user.role || "").toLowerCase().replace(/[\s-]+/g, "_");
      if (!["admin", "semi_admin", "super_admin"].includes(role)) return json({ ok: false, error: "Migration des médias réservée à l'administration SOCIALITY." }, 403);

      await client.query("BEGIN");
      const moved = [];
      try {
        let remainingLimit = limit;
        for (const spec of LEGACY_TABLES) {
          if (remainingLimit <= 0) break;
          const result = await client.query(
            `SELECT id,owner_id,mime_type,${spec.data} AS payload,size_bytes
               FROM ${spec.table}
              WHERE storage_provider='legacy_bytea' AND ${spec.data} IS NOT NULL
              ORDER BY created_at ASC LIMIT $1 FOR UPDATE SKIP LOCKED`, [remainingLimit],
          );
          for (const row of result.rows) {
            const bytes = new Uint8Array(row.payload);
            if (bytes.byteLength !== Number(row.size_bytes) || bytes.byteLength < 16) {
              throw Object.assign(new Error(`Média historique ${spec.table}/${row.id} incohérent : taille enregistrée différente du fichier.`), { code: "LEGACY_MEDIA_SIZE_MISMATCH" });
            }
            const key = `legacy-migrated/${spec.table}/${safeFileName(row.owner_id)}/${safeFileName(row.id)}`;
            const stored = await putMediaObject({ key, bytes, mimeType: row.mime_type, metadata: { ownerId: row.owner_id, mediaId: row.id, migratedFrom: spec.table } });
            uploadedKeys.push(key);
            const verification = await getMediaObject(key);
            if (!verification || verification.bytes.byteLength !== bytes.byteLength || !verification.bytes.every((value, index) => value === bytes[index])) {
              throw Object.assign(new Error(`Vérification R2 échouée pour ${spec.table}/${row.id}.`), { code: "LEGACY_MEDIA_VERIFY_FAILED" });
            }
            const update = await client.query(
              `UPDATE ${spec.table}
                  SET storage_provider='r2',storage_key=$1,etag=$2,${spec.data}=NULL
                WHERE id=$3 AND storage_provider='legacy_bytea' AND ${spec.data} IS NOT NULL`,
              [key, stored.etag, String(row.id)],
            );
            if (update.rowCount !== 1) throw Object.assign(new Error(`Mise à jour Neon non confirmée pour ${spec.table}/${row.id}.`), { code: "LEGACY_MEDIA_DB_UPDATE_FAILED" });
            moved.push({ table: spec.table, id: String(row.id), bytes: bytes.byteLength });
            remainingLimit -= 1;
            if (remainingLimit <= 0) break;
          }
        }
        await client.query("COMMIT");
        uploadedKeys.length = 0;
        const counts = await Promise.all(LEGACY_TABLES.map(async (spec) => {
          const result = await client.query(`SELECT COUNT(*)::int AS remaining FROM ${spec.table} WHERE storage_provider='legacy_bytea' AND ${spec.data} IS NOT NULL`);
          return { table: spec.table, remaining: Number(result.rows[0]?.remaining || 0) };
        }));
        const remaining = counts.reduce((sum, entry) => sum + entry.remaining, 0);
        return json({ ok: true, migrated: moved.length, bytesMigrated: moved.reduce((sum, entry) => sum + entry.bytes, 0), items: moved, remaining, byTable: counts, complete: remaining === 0 });
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw error;
      }
    });
  } catch (error) {
    for (const key of uploadedKeys) await deleteMediaObject(key).catch(() => {});
    console.error("SOCIALITY_LEGACY_MEDIA_MIGRATION_FAILED", { code: error?.code || "UNKNOWN" });
    const code = error?.code || "UNKNOWN";
    return json({ ok: false, error: code === "MEDIA_STORAGE_NOT_CONFIGURED" ? error.message : error?.message || "Migration des médias historiques impossible.", code }, 503);
  }
}
