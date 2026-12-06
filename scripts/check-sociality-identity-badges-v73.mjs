import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('src/lib/server/sociality.js');
const authMe = read('src/app/api/auth/me/route.js');
const login = read('src/app/api/auth/login/route.js');
const checks = [
  ['identityBadgesForUser is exported', /export\s+function\s+identityBadgesForUser\s*\(/.test(server)],
  ['badge helper accepts DB and API user field formats', /user\.identity_badges/.test(server) && /user\.identityBadges/.test(server)],
  ['badge values are filtered and deduplicated', /new Set\(badges\.filter/.test(server)],
  ['auth-me response passes through safeUser', /safeUser\(user\)/.test(authMe)],
  ['login route imports the shared social server module', /from ["'][^"']*sociality\.js["']/.test(login)],
  ['safeUser returns identity badges as an array', /identityBadges:\s*Array\.isArray\(user\.identity_badges\)/.test(server)],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`SOCIALITY V73 IDENTITY BADGES: ${checks.length - failed}/${checks.length}`);
if (failed) process.exit(1);
