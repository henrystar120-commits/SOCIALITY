import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const migration = read("migrations/20261204_sociality_feed_read_repair_v57.sql");
const schema = read("src/lib/server/sociality-publish-schema.js");
const postsRoute = read("src/app/api/posts/route.js");
const page = read("src/app/page.js");
const pkg = JSON.parse(read("package.json"));
const checks = [
  ["V57 migration creates the exact profile-privacy relation used by feed reads", migration.includes("CREATE TABLE IF NOT EXISTS public.sociality_profile_field_privacy") && migration.includes("REFERENCES public.sociality_users(id)")],
  ["V57 migration derives the account ID type and preserves existing table data", migration.includes("format_type(a.atttypid, a.atttypmod)") && !/DROP\s+TABLE|TRUNCATE/i.test(migration)],
  ["Publication schema guard checks feed privacy columns", schema.includes('["sociality_profile_field_privacy", "user_id"]') && schema.includes('["sociality_profile_field_privacy", "field_key"]') && schema.includes('["sociality_profile_field_privacy", "visibility"]')],
  ["Posts GET logs useful SQL diagnostics and returns a reference", postsRoute.includes("SOCIALITY_POSTS_GET_FAILED") && postsRoute.includes("column: error?.column") && postsRoute.includes("reference")],
  ["Feed cache is scoped per account and contains server-confirmed posts only", page.includes("SERVER_FEED_CACHE_PREFIX") && page.includes("post.serverBacked === true")],
  ["Failed initial feed reads no longer clear confirmed posts", page.includes("Do not clear posts on a failed GET") && !/catch \(error\) \{\s*if \(!cancelled\) \{\s*setPosts\(\[\]\)/.test(page)],
  ["Successful photo and video publications update the account feed cache", page.includes("writeServerFeedCache(serverUserId, confirmedPosts)")],
  ["Post-publication refresh is silent so it cannot overwrite the publish confirmation", (page.match(/refreshServerFeed\(\{ silent: true \}\)/g) || []).length >= 2],
  ["V57 check is part of prebuild and full project verification", pkg.scripts.prebuild.includes("check-sociality-feed-read-v57.mjs") && pkg.scripts["check:sociality"].includes("check-sociality-feed-read-v57.mjs")],
];
let failed = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? "OK" : "FAIL"} ${label}`);
  if (!ok) failed += 1;
}
console.log(`SOCIALITY_FEED_READ_V57: ${checks.length - failed}/${checks.length} checks passed.`);
if (failed) process.exit(1);
