import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => fs.readFileSync(path.join(root, relative), "utf8");
const checks = [
  ["session lookup reads the existing user row as JSONB instead of selecting optional columns", /SELECT s\.user_id, to_jsonb\(u\) AS user_data/.test(read("src/lib/server/sociality.js"))],
  ["badge lookup runs only after session resolution on the auth endpoint", /loadIdentityBadgesForUser\(client, user\.id\)/.test(read("src/app/api/auth/me/route.js"))],
  ["messaging schema does not require optional badge/privacy metadata", !/sociality_user_identity_badges|sociality_profile_field_privacy/.test(read("src/lib/server/sociality-core-schema.js").split("export const SOCIALITY_MESSAGE_SCHEMA =")[1].split("export const SOCIALITY_BASE_RELATIONS")[0])],
  ["follow schema does not require optional badge/privacy metadata", !/sociality_user_identity_badges|sociality_profile_field_privacy/.test(read("src/lib/server/sociality-core-schema.js").split("export const SOCIALITY_FOLLOW_SCHEMA =")[1].split("export const SOCIALITY_SEARCH_SCHEMA")[0])],
  ["missing profile-privacy migration falls back to conservative defaults", /SOCIALITY_PROFILE_PRIVACY_SCHEMA_FALLBACK/.test(read("src/lib/server/profile-privacy.js"))],
  ["public profile query no longer hard-joins identity badge table", !/FROM sociality_user_identity_badges b/.test(read("src/app/api/users/[username]/route.js"))],
  ["V80 migration includes V51 message-request reports", /sociality_message_request_reports/.test(read("migrations/20261206_sociality_repair_v80.sql"))],
  ["V80 migration validates core message/follow schema before commit", /SOCIALITY V80 validation failed/.test(read("migrations/20261206_sociality_repair_v80.sql"))],
  ["read-only production diagnostics endpoint exists", fs.existsSync(path.join(root, "src/app/api/health/sociality-diagnostics/route.js"))],
  ["V78 startup fallback remains in place", /SOCIALITY_AUTH_BOOT_TIMEOUT/.test(read("src/app/page.js"))],
];
let failures = 0;
for (const [label, pass] of checks) {
  console.log(`${pass ? "PASS" : "FAIL"} ${label}`);
  if (!pass) failures++;
}
if (failures) {
  console.error(`SOCIALITY_V80_STATIC_CHECK: ${failures}/${checks.length} failure(s)`);
  process.exitCode = 1;
} else {
  console.log(`SOCIALITY_V80_STATIC_CHECK: ${checks.length}/${checks.length} passed.`);
  console.log("Note: this is a source-level check; Neon and deployed browser flows still require runtime validation.");
}
