/** Canonicalize legacy client IDs before querying sociality_posts. */
export function canonicalSocialityPostId(value) {
  const id = String(value ?? "").trim();
  return id.startsWith("post-") ? id.slice(5).trim() : id;
}
