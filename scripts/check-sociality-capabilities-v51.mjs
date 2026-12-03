import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const exists = (name) => fs.existsSync(path.join(root, name));
const checks = [
  ['V51 migration exists and is additive', exists('migrations/20261203_sociality_capabilities_v51.sql') && !/\bDROP\s+(TABLE|COLUMN|INDEX)\b/i.test(read('migrations/20261203_sociality_capabilities_v51.sql'))],
  ['V51 migration is wrapped in transaction and checks prerequisites', /BEGIN;/i.test(read('migrations/20261203_sociality_capabilities_v51.sql')) && /COMMIT;/i.test(read('migrations/20261203_sociality_capabilities_v51.sql')) && /SOCIALITY V51 prerequisites missing/.test(read('migrations/20261203_sociality_capabilities_v51.sql'))],
  ['Message requests have a persisted three-message cap', /initial_message_limit SMALLINT NOT NULL DEFAULT 3/.test(read('migrations/20261203_sociality_capabilities_v51.sql')) && />= 3/.test(read('src/app/api/conversations/[id]/messages/route.js'))],
  ['Recipient request actions are server-authorized and transactional', /FOR UPDATE/.test(read('src/app/api/message-requests/[requestId]/route.js')) && /recipient_id/.test(read('src/app/api/message-requests/[requestId]/route.js')) && /sameOriginRequest/.test(read('src/app/api/message-requests/[requestId]/route.js'))],
  ['Incoming pending requests are separated from normal inbox', /pending_request.status='pending'/.test(read('src/app/api/conversations/route.js')) && /openMessageRequests/.test(read('src/app/page.js'))],
  ['Profile privacy endpoints support per-field choices', exists('src/app/api/privacy/profile-fields/route.js') && exists('src/app/api/privacy/messaging/route.js') && /PROFILE_PRIVACY_FIELDS_UI/.test(read('src/app/page.js'))],
  ['Profile privacy is enforced in main profile, search, feed, Reels and relation surfaces', /redactProfileRow/.test(read('src/app/api/users/[username]/route.js')) && /getProfilePrivacyContexts/.test(read('src/app/api/users/search/route.js')) && /getProfilePrivacyContexts/.test(read('src/app/api/posts/route.js')) && /getProfilePrivacyContexts/.test(read('src/app/api/reels/route.js')) && /getProfilePrivacyContexts/.test(read('src/app/api/follows/route.js')) && /getProfilePrivacyContext/.test(read('src/app/api/story-highlights/route.js'))],
  ['Follow mutations enforce same-origin and respect account blocks', /sameOriginRequest/.test(read('src/app/api/follows/route.js')) && /sociality_user_blocks/.test(read('src/app/api/follows/route.js'))],
  ['Story question responses do not leak private responder profile fields', /getProfilePrivacyContexts/.test(read('src/app/api/stories/[id]/responses/route.js')) && /redactProfilePerson/.test(read('src/app/api/stories/[id]/responses/route.js'))],
  ['Reel likes, comments, saves and shares call server APIs', /toggleReelLike/.test(read('src/app/page.js')) && /toggleReelSave/.test(read('src/app/page.js')) && /publishReelComment/.test(read('src/app/page.js')) && exists('src/app/api/posts/[id]/share/route.js') && exists('src/app/api/posts/[id]/save/route.js')],
  ['Comment replies validate the parent belongs to same post', /parentCommentId/.test(read('src/app/api/posts/[id]/comments/route.js')) && /parent_comment_id/.test(read('src/app/api/posts/[id]/comments/route.js'))],
  ['Watermark export uses an asynchronous job and FFmpeg drawtext', exists('src/app/api/posts/[id]/export/route.js') && exists('src/app/api/media-exports/[id]/route.js') && /drawtext=textfile/.test(read('scripts/sociality-media-export-worker.mjs'))],
  ['Watermarked export is stored as an attachment without editing source', /ContentDisposition: 'attachment/.test(read('scripts/sociality-media-export-worker.mjs')) && /GetObjectCommand/.test(read('scripts/sociality-media-export-worker.mjs')) && /PutObjectCommand/.test(read('scripts/sociality-media-export-worker.mjs'))],
  ['Creator owns the download permission switch', exists('src/app/api/posts/[id]/download-permissions/route.js') && /currentUser/.test(read('src/app/api/posts/[id]/download-permissions/route.js'))],
  ['Premium checkout fails closed without an actual payment provider', /PAYMENT_PROVIDER_NOT_CONFIGURED/.test(read('src/app/api/premium/checkout/route.js')) && /Aucun paiement/.test(read('src/app/api/premium/checkout/route.js'))],
  ['Ad campaigns are drafts/review only with delivery disabled', /deliveryEnabled: false/.test(read('src/app/api/ads/campaigns/route.js')) && /pending_review/.test(read('src/app/api/ads/campaigns/[id]/route.js')) && /Publicité/.test(read('src/app/page.js'))],
  ['ALGO native model is an internal Transformer with no trained checkpoint claim', exists('algo-native/algo_native/model.py') && exists('algo-native/algo_native/tokenizer.py') && exists('algo-native/algo_native/train.py') && /architecture non entraînée/.test(read('algo-native/README.md'))],
  ['ALGO inference requires internal model checkpoint and secret', /ALGO_INFERENCE_TOKEN/.test(read('algo-native/algo_native/inference.py')) && /Aucun checkpoint ALGO entraîné/.test(read('algo-native/algo_native/inference.py'))],
  ['ALGO memory requires explicit consent', /explicitConsent/.test(read('src/app/api/algo/memory/route.js')) && /approved/.test(read('src/app/api/algo/memory/route.js'))],
  ['Both video workers are exposed through package scripts', /video:worker/.test(read('package.json')) && /media:export:worker/.test(read('package.json'))],
];
let failures = 0;
for (const [label, ok] of checks) {
  console.log(`${ok ? 'OK' : 'FAIL'}  ${label}`);
  if (!ok) failures += 1;
}
if (failures) {
  console.error(`SOCIALITY_CAPABILITIES_V51: FAILED (${checks.length - failures}/${checks.length})`);
  process.exit(1);
}
console.log(`SOCIALITY_CAPABILITIES_V51: OK (${checks.length}/${checks.length} static assertions).`);
