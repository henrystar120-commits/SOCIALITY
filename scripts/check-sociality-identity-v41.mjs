import { readFile, access } from "node:fs/promises";

const requiredFiles = [
  "migrations/20261203_sociality_identity_system_v41.sql",
  "scripts/apply-sociality-identity-v41.mjs",
  "scripts/bootstrap-sociality-super-admin-v41.mjs",
  "src/app/api/admin/identity/route.js",
  "src/app/api/identity/route.js",
  "src/app/sociality-identity.jsx",
  "src/lib/sociality-identity.js",
];
for (const file of requiredFiles) await access(new URL(`../${file}`, import.meta.url));

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), "utf8");
const [migration, api, catalog, component, page, css, bootstrap, posts, discover, stories, profileRoute] = await Promise.all([
  read("migrations/20261203_sociality_identity_system_v41.sql"),
  read("src/app/api/admin/identity/route.js"),
  read("src/lib/sociality-identity.js"),
  read("src/app/sociality-identity.jsx"),
  read("src/app/page.js"),
  read("src/app/sociality-redesign.css"),
  read("scripts/bootstrap-sociality-super-admin-v41.mjs"),
  read("src/app/api/posts/route.js"),
  read("src/app/api/discover/route.js"),
  read("src/app/api/stories/route.js"),
  read("src/app/api/users/[username]/route.js"),
]);

const required = [
  ["Migration tables", migration.includes("sociality_user_identity_badges") && migration.includes("sociality_identity_audit")],
  ["Additive schema", migration.includes("ADD COLUMN IF NOT EXISTS") && !/\bDROP\s+(TABLE|COLUMN)\b/i.test(migration)],
  ["Account categories", ["personal", "creator", "artist", "professional", "business", "advertiser", "media", "organization", "institution", "public_figure", "official"].every((key) => catalog.includes(`value: "${key}"`) && migration.includes(`'${key}'`))],
  ["Identity distinctions", ["founder", "cofounder", "tester", "tester_premium", "ambassador", "partner", "official", "verified"].every((key) => catalog.includes(`key: "${key}"`) && migration.includes(`'${key}'`))],
  ["Role-derived staff markers", ["admin", "super_admin", "semi_admin"].every((key) => catalog.includes(`${key}: { key: "${key}"`))],
  ["Authenticated admin API", api.includes("currentUser(request, client)") && api.includes("READ_ROLES") && api.includes("MANAGE_ROLES")],
  ["Reserved badge protection", api.includes("reservedChanged") && api.includes("role !== \"super_admin\"")],
  ["Official account type protection", api.includes("target.account_type") && api.includes("payload.accountType === \"official\"")],
  ["No role assignment from badge API", !/UPDATE\s+public\.sociality_users\s+SET\s+role\s*=/i.test(api)],
  ["CSRF origin check", api.includes("if (!origin) return false")],
  ["Bootstrap double confirmation", bootstrap.includes("INITIALISER-SUPER-ADMIN-SOCIALITY") && bootstrap.includes("Retape exactement le pseudo")],
  ["Bootstrap transaction lock", bootstrap.includes("pg_advisory_xact_lock") && bootstrap.includes("super_admin")],
  ["Badge UI", component.includes("IdentityBadgeList") && component.includes("BadgeGlyph")],
  ["V40 video feed preserved", page.includes("SocialityFeedVideo") && page.includes("sociality-feed-video-stage")],
  ["Identity admin panel", page.includes("Centre des identités") && page.includes("saveIdentityAdminUser")],
  ["Visual classes", ["founder", "cofounder", "tester", "tester-premium", "ambassador", "partner", "official", "verified", "admin", "semi-admin", "super-admin"].every((key) => css.includes(`.sis-badge--${key}`))],
  ["Author role propagation", posts.includes("u.role") && discover.includes("u.role") && stories.includes("u.role") && profileRoute.includes("u.role")],
];

const failed = required.filter(([, ok]) => !ok);
for (const [label, ok] of required) console.log(`${ok ? "OK" : "FAIL"} — ${label}`);
if (failed.length) {
  console.error(`SOCIALITY_SIS_V41_CHECK: FAILED (${failed.length} point(s))`);
  process.exit(1);
}
console.log(`SOCIALITY_SIS_V41_CHECK: OK — ${required.length} vérifications structurelles réussies.`);
