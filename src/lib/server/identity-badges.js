const VALID_IDENTITY_BADGES = new Set([
  "founder",
  "cofounder",
  "tester",
  "tester_premium",
  "ambassador",
  "partner",
  "official",
  "verified",
]);

/**
 * Returns the active public identity badges for one account.
 *
 * Badge records are display metadata only; they never grant moderation or
 * administrative permissions. The query normalizes the identifier comparison
 * because older SOCIALITY installations may use UUID or TEXT user IDs.
 *
 * Missing badge tables/columns must not prevent an otherwise valid user from
 * signing in before an additive identity migration has been applied.
 */
export async function identityBadgesForUser(client, userId) {
  if (!client || typeof client.query !== "function") {
    throw new TypeError("identityBadgesForUser requires a PostgreSQL client.");
  }

  const normalizedUserId = String(userId ?? "").trim();
  if (!normalizedUserId) return [];

  try {
    const result = await client.query(
      `SELECT badge_key
         FROM public.sociality_user_identity_badges
        WHERE user_id::text = $1::text
          AND badge_key = ANY($2::text[])
          AND (expires_at IS NULL OR expires_at > NOW())
        ORDER BY granted_at ASC, badge_key ASC`,
      [normalizedUserId, [...VALID_IDENTITY_BADGES]],
    );

    const rows = Array.isArray(result?.rows) ? result.rows : [];
    const seen = new Set();
    const badges = [];
    for (const row of rows) {
      const badge = row?.badge_key;
      if (typeof badge !== "string" || !VALID_IDENTITY_BADGES.has(badge) || seen.has(badge)) {
        continue;
      }
      seen.add(badge);
      badges.push(badge);
    }
    return badges;
  } catch (error) {
    // Missing optional badge relations/columns are a normal pre-migration
    // condition. Other database failures are rethrown so the endpoint can
    // record the real diagnostic; auth/profile callers wrap this lookup as
    // best-effort and therefore never fail solely because badges are down.
    if (error?.code === "42P01" || error?.code === "42703") return [];
    throw error;
  }
}
