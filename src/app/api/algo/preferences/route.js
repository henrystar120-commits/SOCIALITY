import { db, json, currentUser } from "../../../../lib/server/sociality.js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const INTEREST_KEYS = new Set(["Lifestyle", "Créativité", "Technologie", "Gaming", "Sport", "Musique", "Voyage", "Tout"]);

function sameOrigin(request) {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try { return new URL(origin).origin === new URL(request.url).origin; } catch { return false; }
}

function clampNumber(value, fallback = 1) {
  const number = Number(value);
  return Number.isFinite(number) ? Math.max(0, Math.min(12, number)) : fallback;
}

function sanitizePreferences(value = {}) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const interests = {};
  for (const key of INTEREST_KEYS) {
    if (key in (source.interestScores || {})) interests[key] = clampNumber(source.interestScores[key]);
  }
  const muted = {};
  for (const key of INTEREST_KEYS) {
    if (key in (source.mutedCategories || {})) muted[key] = clampNumber(source.mutedCategories[key], 0);
  }
  return {
    interestScores: interests,
    mutedCategories: muted,
    personalizationEnabled: source.personalizationEnabled !== false,
    chronological: source.chronological === true,
    personality: ["friendly", "professional", "playful", "calm"].includes(source.personality) ? source.personality : "friendly",
    responseLength: ["concise", "balanced", "detailed"].includes(source.responseLength) ? source.responseLength : "balanced",
    // External provider use is an explicit per-account opt-in, not the default.
    qwenProviderEnabled: source.qwenProviderEnabled === true,
    updatedByMember: true,
  };
}

export async function GET(request) {
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `SELECT preferences, revision, updated_at
           FROM sociality_algo_preferences
          WHERE user_id = $1`, [user.id],
      );
      const row = result.rows[0];
      return json({ ok: true, preferences: row?.preferences || {}, revision: Number(row?.revision || 1), updatedAt: row?.updated_at || null });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_PREFERENCES_GET_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Les préférences ALGO sont indisponibles. Vérifie la migration V44." }, 503);
  }
}

export async function PATCH(request) {
  if (!sameOrigin(request)) return json({ ok: false, error: "Origine de requête non autorisée." }, 403);
  let body;
  try { body = await request.json(); } catch { return json({ ok: false, error: "Préférences invalides." }, 400); }
  const preferences = sanitizePreferences(body?.preferences || body);
  try {
    return await db(async (client) => {
      const user = await currentUser(request, client);
      if (!user) return json({ ok: false, error: "Connexion requise." }, 401);
      const result = await client.query(
        `INSERT INTO sociality_algo_preferences (user_id, preferences, revision, updated_at)
         VALUES ($1, $2::jsonb, 1, NOW())
         ON CONFLICT (user_id) DO UPDATE
           SET preferences = EXCLUDED.preferences,
               revision = sociality_algo_preferences.revision + 1,
               updated_at = NOW()
         RETURNING revision, updated_at`,
        [user.id, JSON.stringify(preferences)],
      );
      return json({ ok: true, preferences, revision: Number(result.rows[0].revision), updatedAt: result.rows[0].updated_at });
    });
  } catch (error) {
    console.error("SOCIALITY_ALGO_PREFERENCES_PATCH_FAILED", { code: error?.code || "UNKNOWN" });
    return json({ ok: false, error: "Les préférences ALGO n'ont pas pu être sauvegardées." }, 503);
  }
}
