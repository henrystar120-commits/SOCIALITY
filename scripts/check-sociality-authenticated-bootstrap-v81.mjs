import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const pagePath = path.join(root, "src/app/page.js");
const swPath = path.join(root, "public/sw.js");
const page = fs.readFileSync(pagePath, "utf8");
const sw = fs.readFileSync(swPath, "utf8");
const checks = [
  ["auth state is based on successful /api/auth/me result", /authenticatedUser\s*=\s*mapServerUser\(auth\.user\)[\s\S]{0,800}serverSessionConfirmed\s*=\s*true/.test(page)],
  ["authenticated state is committed before optional storage access", /serverSessionConfirmed\s*=\s*true[\s\S]{0,900}setServerAuthStatus\("authenticated"\)[\s\S]{0,500}localStorage\.getItem\(ACTIVE_ACCOUNT_KEY\)/.test(page)],
  ["active-account localStorage read is guarded", /try\s*\{\s*previousAccount\s*=\s*window\.localStorage\.getItem\(ACTIVE_ACCOUNT_KEY\);\s*\}[\s\S]{0,180}catch\s*\(storageError\)/.test(page)],
  ["active-account localStorage write is guarded", /try\s*\{\s*window\.localStorage\.setItem\(ACTIVE_ACCOUNT_KEY,\s*authenticatedUser\.id\);\s*\}[\s\S]{0,180}catch\s*\(storageError\)/.test(page)],
  ["post-auth bootstrap errors cannot downgrade a confirmed session", /if\s*\(serverSessionConfirmed\s*&&\s*authenticatedUser\?\.id\)[\s\S]{0,1200}setServerAuthStatus\("authenticated"\)/.test(page)],
  ["unavailable status is assigned only in the unconfirmed-auth branch", /else\s*\{[\s\S]{0,1800}setServerAuthStatus\(authIsGuest\s*\?\s*"guest"\s*:\s*"unavailable"\)/.test(page)],
  ["service-worker cache namespace is V81+ current release", /sociality-unified-beta-v(?:8[1-9]|[9-9]\d+)-static-v1/.test(sw)],
];
let failed = 0;
for (const [label, passed] of checks) {
  console.log(`${passed ? "PASS" : "FAIL"} ${label}`);
  if (!passed) failed += 1;
}
if (failed) {
  console.error(`SOCIALITY_AUTH_BOOTSTRAP_V81: ${failed}/${checks.length} checks failed.`);
  process.exit(1);
}
console.log(`SOCIALITY_AUTH_BOOTSTRAP_V81: ${checks.length}/${checks.length} checks passed.`);
