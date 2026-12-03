import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const checks = [
  ['single primary feed navigation', read('src/app/page.js').includes('["Pour toi", "Abonnements", "Amis"]')],
  ['composer available on every main feed', !read('src/app/page.js').includes('{feedMode !== \"Abonnements\" && <section')],
  ['discovery remains a separate destination', read('src/app/page.js').includes('onClick={() => goTo(\"Découvrir\")}')],
  ['profile links and customization persisted', read('src/app/api/profile/route.js').includes('profile_links=$5::jsonb') && read('src/app/api/profile/route.js').includes('profile_customization=$6::jsonb')],
  ['mutual-follow feed filter', read('src/app/page.js').includes('mutualIds.has(String(post.author?.id || post.authorId || ""))')],
  ['Reels desktop/mobile back navigation', read('src/app/page.js').includes('aria-label="Retour à l\'accueil"')],
  ['server-validated account type', read('src/app/api/profile/route.js').includes('ACCOUNT_TYPE_KEYS.has(accountType)')],
  ['same-origin profile write', read('src/app/api/profile/route.js').includes('sameOriginRequest(request)')],
  ['official account type protected', read('src/app/api/profile/route.js').includes('isSuperAdmin') && read('src/app/api/profile/route.js').includes('accountType === \"official\"')],
  ['student account classification', read('src/lib/sociality-identity.js').includes('value: "student"')],
  ['compact recognition display', read('src/app/sociality-identity.jsx').includes('sis-badge-count')],
  ['device-aware PWA installation guide', read('src/app/pwa-install-prompt.jsx').includes('DEVICE_OPTIONS') && read('src/app/pwa-install-prompt.jsx').includes('beforeinstallprompt')],
  ['private API responses are not cached', read('public/sw.js').includes('url.pathname.startsWith("/api/")')],
  ['V48 video queue worker retained', fs.existsSync(path.join(root, 'scripts/sociality-video-worker.mjs')) && read('package.json').includes('video:worker')],
  ['V49 beta feedback system retained', fs.existsSync(path.join(root, 'migrations/20261203_sociality_beta_center_v49.sql'))],
  ['V50 migration present', fs.existsSync(path.join(root, 'migrations/20261203_sociality_unified_beta_v50.sql'))],
  ['health endpoint reports feature readiness', read('src/app/api/health/route.js').includes('videoWorkerSeenRecently')],
];
let failed = false;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'OK' : 'FAIL'}  ${label}`);
  if (!ok) failed = true;
}
if (failed) process.exit(1);
console.log(`SOCIALITY UNIFIED BETA V50: ${checks.length}/${checks.length} static checks passed.`);
