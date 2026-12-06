import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const routes = [
  'src/app/api/auth/me/route.js', 'src/app/api/auth/login/route.js', 'src/app/api/auth/logout/route.js',
  'src/app/api/posts/route.js', 'src/app/api/posts/[id]/route.js',
  'src/app/api/posts/[id]/reaction/route.js', 'src/app/api/posts/[id]/comments/route.js',
  'src/app/api/follows/route.js', 'src/app/api/follow-requests/route.js',
  'src/app/api/conversations/route.js', 'src/app/api/conversations/[id]/messages/route.js',
  'src/app/api/message-requests/route.js', 'src/app/api/stories/route.js', 'src/app/api/reels/route.js',
  'src/app/api/discover/route.js', 'src/app/api/users/[username]/route.js',
  'src/app/api/profile/media/[mediaId]/route.js',
];
let failed = 0;
for (const file of routes) {
  const ok = fs.existsSync(path.join(root, file));
  console.log(`${ok ? 'PASS' : 'FAIL'} API route exists: ${file}`);
  if (!ok) failed++;
}
const core = fs.readFileSync(path.join(root, 'src/lib/server/sociality.js'), 'utf8');
const schema = fs.readFileSync(path.join(root, 'src/lib/server/sociality-core-schema.js'), 'utf8');
for (const [name, ok] of [
  ['shared server auth exports currentUser', /export\s+async\s+function\s+currentUser/.test(core)],
  ['shared schema preflight helper exists', /export\s+async\s+function\s+inspectSocialitySchema/.test(schema)],
  ['message and follow schema descriptors exist', /SOCIALITY_MESSAGE_SCHEMA/.test(schema) && /SOCIALITY_FOLLOW_SCHEMA/.test(schema)],
]) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`SOCIALITY V76 FULL COVERAGE: ${routes.length + 3 - failed}/${routes.length + 3}`);
if (failed) process.exit(1);
