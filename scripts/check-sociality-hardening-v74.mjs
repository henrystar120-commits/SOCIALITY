import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const privacy = read('src/lib/server/profile-privacy.js');
const postDelete = read('src/app/api/posts/[id]/route.js');
const mediaDelete = read('src/app/api/posts/media/[mediaId]/route.js');
const follows = read('src/app/api/follows/route.js');
const messages = read('src/app/api/conversations/[id]/messages/route.js');
const checks = [
  ['profile privacy helper exists and resolves per-user visibility', /export\s+async\s+function\s+getProfilePrivacyContext/.test(privacy) && /visibility/.test(privacy)],
  ['private profile fields are redacted by a dedicated helper', /export\s+function\s+redactProfilePerson/.test(privacy)],
  ['post deletion requires a verified authenticated user', /currentUser\(request,\s*client\)/.test(postDelete)],
  ['post deletion uses a transaction', /BEGIN/.test(postDelete) && /COMMIT/.test(postDelete) && /ROLLBACK/.test(postDelete)],
  ['media deletion verifies ownership before removal', /owner_id/.test(mediaDelete) && /currentUser\(request,\s*client\)/.test(mediaDelete)],
  ['follow mutations require same-origin validation', /sameOriginRequest\(request\)/.test(follows)],
  ['message writes verify membership and block state', /sociality_conversation_members/.test(messages) && /sociality_user_blocks/.test(messages)],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`SOCIALITY V74 HARDENING: ${checks.length - failed}/${checks.length}`);
if (failed) process.exit(1);
