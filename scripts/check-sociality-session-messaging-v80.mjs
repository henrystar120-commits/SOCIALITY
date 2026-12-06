import fs from 'node:fs';
import path from 'node:path';
const root = process.cwd();
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('src/lib/server/sociality.js');
const authMe = read('src/app/api/auth/me/route.js');
const conversations = read('src/app/api/conversations/route.js');
const messages = read('src/app/api/conversations/[id]/messages/route.js');
const follows = read('src/app/api/follows/route.js');
const schema = read('src/lib/server/sociality-core-schema.js');
const checks = [
  ['session cookie has a single canonical name', /export\s+const\s+COOKIE\s*=\s*["']sociality_session["']/.test(server)],
  ['currentUser hashes and looks up the received session token', /readToken\(request\)/.test(server) && /hashSessionToken\(token\)/.test(server) && /s\.token_hash\s*=\s*\$1/.test(server)],
  ['session lookup enforces expiry and active account status', /s\.expires_at\s*>\s*NOW\(\)/.test(server) && /u\.status\s*=\s*'active'/.test(server)],
  ['auth-me route maps confirmed user response', /currentUser\(request,\s*client\)/.test(authMe) && /authenticated:\s*true/.test(authMe)],
  ['conversation reads preflight messaging schema before queries', /inspectSocialitySchema\(client,\s*SOCIALITY_MESSAGE_SCHEMA\)/.test(conversations)],
  ['conversation operations require an authenticated user', /currentUser\(request,\s*client\)/.test(conversations)],
  ['message operations verify conversation membership', /sociality_conversation_members/.test(messages)],
  ['message writes check blocked users and message requests', /sociality_user_blocks/.test(messages) && /sociality_message_requests/.test(messages)],
  ['follow operations preflight follow schema and authenticate', /inspectSocialitySchema\(client,\s*SOCIALITY_FOLLOW_SCHEMA\)/.test(follows) && /currentUser\(request,\s*client\)/.test(follows)],
  ['core schema declares auth, messaging and follow prerequisites', /SOCIALITY_AUTH_SCHEMA/.test(schema) && /SOCIALITY_MESSAGE_SCHEMA/.test(schema) && /SOCIALITY_FOLLOW_SCHEMA/.test(schema)],
];
let failed = 0;
for (const [name, ok] of checks) { console.log(`${ok ? 'PASS' : 'FAIL'} ${name}`); if (!ok) failed++; }
console.log(`SOCIALITY V80 SESSION/MESSAGING: ${checks.length - failed}/${checks.length}`);
if (failed) process.exit(1);
