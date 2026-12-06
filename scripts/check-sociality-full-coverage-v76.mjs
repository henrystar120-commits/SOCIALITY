import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  ['src/app/api/auth/register/route.js', ['POST']],
  ['src/app/api/auth/login/route.js', ['POST']],
  ['src/app/api/auth/logout/route.js', ['POST']],
  ['src/app/api/auth/me/route.js', ['GET']],
  ['src/app/api/follows/route.js', ['GET', 'POST']],
  ['src/app/api/follow-requests/route.js', ['GET', 'POST']],
  ['src/app/api/conversations/route.js', ['GET', 'POST']],
  ['src/app/api/conversations/[id]/messages/route.js', ['GET', 'POST']],
  ['src/app/api/message-requests/route.js', ['GET']],
  ['src/app/api/posts/route.js', ['GET', 'POST']],
  ['src/app/api/posts/[id]/route.js', ['PATCH', 'DELETE']],
  ['src/app/api/posts/[id]/comments/route.js', ['GET', 'POST']],
  ['src/app/api/posts/[id]/reaction/route.js', ['POST']],
  ['src/app/api/stories/route.js', ['GET', 'POST']],
  ['src/app/api/stories/[id]/route.js', ['DELETE']],
  ['src/app/api/reels/route.js', ['GET']],
  ['src/app/api/media/upload-url/route.js', ['POST']],
  ['src/app/api/media/complete/route.js', ['POST']],
  ['src/app/api/privacy/profile-fields/route.js', ['GET', 'PATCH']],
  ['src/app/api/privacy/messaging/route.js', ['GET', 'PATCH']],
  ['src/app/api/health/route.js', ['GET']],
  ['src/app/api/health/schema/route.js', ['GET']],
  ['src/app/api/health/social-core/route.js', ['GET']],
  ['src/app/api/health/social-features/route.js', ['GET']],
  ['src/app/api/health/feed/route.js', ['GET']],
];

const errors = [];
for (const [relative, methods] of required) {
  const full = path.join(root, relative);
  if (!fs.existsSync(full)) {
    errors.push(`Route critique absente: ${relative}`);
    continue;
  }
  const source = fs.readFileSync(full, 'utf8');
  for (const method of methods) {
    const exported = new RegExp(`export\\s+(?:async\\s+)?function\\s+${method}\\s*\\(|export\\s+const\\s+${method}\\s*=`);
    if (!exported.test(source)) errors.push(`Méthode ${method} absente de ${relative}`);
  }
}

const schemaFile = path.join(root, 'src/lib/server/sociality-core-schema.js');
if (!fs.existsSync(schemaFile)) errors.push('Module de diagnostic du schéma sociality-core-schema.js absent');
else {
  const schema = fs.readFileSync(schemaFile, 'utf8');
  for (const token of ['SOCIALITY_AUTH_SCHEMA', 'SOCIALITY_FOLLOW_SCHEMA', 'SOCIALITY_MESSAGE_SCHEMA', 'inspectSocialitySchema']) {
    if (!schema.includes(token)) errors.push(`Diagnostic Neon incomplet: ${token} absent`);
  }
}

const publishSchema = path.join(root, 'src/lib/server/sociality-publish-schema.js');
if (!fs.existsSync(publishSchema)) errors.push('Module de contrôle du schéma de publication absent');
else {
  const source = fs.readFileSync(publishSchema, 'utf8');
  for (const token of ['getSocialityPublicationSchemaStatus', 'assertSocialityPublicationSchema', 'information_schema.columns']) {
    if (!source.includes(token)) errors.push(`Contrôle du schéma média/publication incomplet: ${token} absent`);
  }
}

if (errors.length) {
  console.error(`SOCIALITY_V76_COVERAGE: ECHEC — ${errors.length} problème(s)`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log(`SOCIALITY_V76_COVERAGE: OK — ${required.length} routes critiques, ${required.reduce((n, x) => n + x[1].length, 0)} méthodes HTTP et diagnostics Neon/publication présents.`);
}
