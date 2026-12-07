import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const required = [
  'migrations/001_initial_schema.sql','migrations/002_social_platform.sql',
  'src/app/api/feed/route.js','src/app/api/posts/route.js','src/app/api/posts/[id]/reaction/route.js',
  'src/app/api/posts/[id]/comments/route.js','src/app/api/stories/route.js','src/app/api/conversations/route.js',
  'src/app/api/conversations/[id]/messages/route.js','src/app/api/notifications/route.js',
  'src/app/api/media/upload-url/route.js','src/app/api/media/[id]/complete/route.js',
  'src/app/api/admin/overview/route.js','src/app/api/admin/users/route.js','src/app/api/admin/reports/route.js',
  'src/components/SocialShell.jsx','src/components/PostCard.jsx','src/components/StoryRail.jsx',
  'src/components/MessageCenter.jsx','src/components/AdminPanel.jsx','src/lib/media-storage.js',
];
const missing=[];
for (const file of required) { try { await access(path.join(root,file)); } catch { missing.push(file); } }
const migration = await readFile(path.join(root,'migrations/002_social_platform.sql'),'utf8');
for (const table of ['media_assets','comment_reactions','message_reads','notification_preferences','admin_audit_log']) {
  if (!migration.includes(`CREATE TABLE IF NOT EXISTS ${table}`)) missing.push(`migration table: ${table}`);
}
if (missing.length) { console.error('Vérification SOCIALITY V1 échouée :',missing.join(', ')); process.exit(1); }
console.log(`SOCIALITY V1 : ${required.length} composants/routes requis et migrations vérifiés.`);
