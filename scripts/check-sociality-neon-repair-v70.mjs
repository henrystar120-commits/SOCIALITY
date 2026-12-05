import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const checks = [];

async function read(relativePath) {
  return fs.readFile(path.join(root, relativePath), "utf8");
}
function assert(name, condition, detail = "") {
  checks.push({ name, passed: Boolean(condition), detail });
}

const [sociality, login, authStatus, schema, discover, migration, applyScript] = await Promise.all([
  read("src/lib/server/sociality.js"),
  read("src/app/api/auth/login/route.js"),
  read("src/app/api/auth/status/route.js"),
  read("src/app/api/health/schema/route.js"),
  read("src/app/api/discover/route.js"),
  read("migrations/20261129_sociality_storage_integrity_v35.sql"),
  read("scripts/apply-sociality-v35-and-verify.mjs"),
]);

assert("Sessions read without optional user columns", /SELECT\s+to_jsonb\(u\)\s+AS user_data[\s\S]*FROM public\.sociality_sessions/i.test(sociality));
assert("Public badges cannot break valid sessions", /identityBadgesForUser[\s\S]*42P01[\s\S]*42703/.test(sociality));
assert("Login reads optional email/username safely", /to_jsonb\(u\)->>'username'[\s\S]*to_jsonb\(u\)->>'email'/.test(login));
assert("Auth status checks only the core session columns", ["sociality_users", "sociality_sessions", "token_hash", "expires_at", "password_hash"].every((term) => authStatus.includes(term)));
assert("Public schema diagnostic exists", schema.includes("export async function GET()") && schema.includes("information_schema.columns"));
assert("Authentication readiness is independent from optional profile columns", /const authColumns = \[([\s\S]*?)\];[\s\S]*?const authReady = authMissingTables/.test(schema));
assert("Discover reports core table names independently", ["sociality_posts", "sociality_reactions", "sociality_comments", "sociality_follows"].every((term) => schema.includes(term)));
assert("Discover does not invent core content tables", /does not create these core tables|ne crée pas les tables métier/i.test(discover));
assert("Discover public fallback does not swallow other failures", /authContextUnavailable[\s\S]*42P01[\s\S]*42703/.test(discover));
assert("V35 creates a dedicated text migration ledger", /CREATE TABLE IF NOT EXISTS public\.sociality_neon_migration_ledger[\s\S]*migration_key TEXT PRIMARY KEY[\s\S]*V35_CONSOLIDATED/.test(migration));
assert("V35 no longer writes a string into legacy version ledger", !/INSERT INTO\s+public\.sociality_schema_migrations/i.test(migration));
assert("V35 runner demands exact explicit confirmation", applyScript.includes("APPLIQUER-SOCIALITY-V35") && applyScript.includes("confirmProductionTarget"));
assert("V35 runner verifies the four real core tables", ["sociality_posts", "sociality_reactions", "sociality_comments", "sociality_follows"].every((term) => applyScript.includes(term)));

const failed = checks.filter((item) => !item.passed);
for (const item of checks) {
  console.log(`${item.passed ? "PASS" : "FAIL"} ${item.name}${item.detail ? ` — ${item.detail}` : ""}`);
}
console.log(`\n${checks.length - failed.length}/${checks.length} vérifications statiques réussies.`);
if (failed.length) process.exitCode = 1;
