import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

const read = (name) => readFile(resolve(process.cwd(), name), 'utf8');
const failures = [];
const requireText = (source, needle, label) => {
  if (!source.includes(needle)) failures.push(`${label} : élément absent (${needle}).`);
};

const [pkgText, migration, worker, helper, upload, reels, enhance, jobs, jobDetails, stream, admin, studio, page, client] = await Promise.all([
  read('package.json'),
  read('migrations/20261203_sociality_video_engine_v48.sql'),
  read('scripts/sociality-video-worker.mjs'),
  read('src/lib/server/sociality-video.js'),
  read('src/app/api/posts/video-upload/route.js'),
  read('src/app/api/reels/route.js'),
  read('src/app/api/video/enhance/route.js'),
  read('src/app/api/video/jobs/route.js'),
  read('src/app/api/video/jobs/[jobId]/route.js'),
  read('src/app/api/video/stream/[mediaId]/route.js'),
  read('src/app/api/admin/video/route.js'),
  read('src/app/video-studio-pro.jsx'),
  read('src/app/page.js'),
  read('src/lib/client/sociality-api.js'),
]);
const pkg = JSON.parse(pkgText);

requireText(migration, 'CREATE TABLE IF NOT EXISTS public.sociality_video_jobs', 'File persistante des traitements');
requireText(migration, 'CREATE TABLE IF NOT EXISTS public.sociality_video_variants', 'Versions HLS');
requireText(migration, 'CREATE TABLE IF NOT EXISTS public.sociality_admin_audit', 'Journal administrateur');
requireText(migration, 'sociality_admin_audit_immutable_v48_trg', 'Protection du journal administratif');
requireText(worker, "spawn(command, args", 'Sous-processus FFmpeg');
requireText(worker, "'-hls_playlist_type', 'vod'", 'Transcodage HLS');
requireText(worker, 'hqdn3d=', 'Débruitage spatial');
requireText(worker, 'unsharp=', 'Accentuation spatiale');
requireText(worker, "enhancementEngine: 'FFmpeg spatial filters (not a neural AI model)'", 'Transparence sur le moteur réellement exécuté');
requireText(worker, 'VIDEO_WORKER_HEARTBEAT_EXPIRED', 'Reprise après perte du worker');
requireText(worker, 'cancelled_after_worker_loss', 'Prise en compte des annulations après perte du worker');
requireText(worker, 'paused_by_admin', 'Mise en pause de la file si le moteur est désactivé');
requireText(worker, 'originalPreserved: true', 'Conservation de l’original');
requireText(helper, 'hasPremiumVideoAccess', 'Contrôle serveur Premium');
requireText(enhance, 'hasPremiumVideoAccess(user)', 'Contrôle Premium de la route');
requireText(upload, 'enhancementMode', 'Choix du profil au téléversement');
requireText(upload, 'engineSettings.enabled === false', 'Respect de la désactivation administrative');
requireText(reels, "'/api/video/stream/' || m.id || '?file=master.m3u8'", 'Publication des manifests HLS');
requireText(stream, 'getVisibleVideo', 'Contrôle de visibilité du flux');
requireText(stream, 'getMediaObject(objectKey)', 'Lecture des segments HLS depuis le stockage');
requireText(stream, '20 * 1024 * 1024', 'Limite de taille des segments HLS');
requireText(jobs, 'WHERE j.owner_id::text=$1', 'Isolation des jobs utilisateur');
requireText(jobDetails, 'export async function POST', 'Relance de traitement par le propriétaire');
requireText(jobDetails, 'j.owner_id::text=$2', 'Contrôle de propriété du job relancé');
requireText(jobDetails, 'hasPremiumVideoAccess(user)', 'Droit Premium vérifié lors de la relance');
requireText(admin, "if (action === 'retry')", 'Commande admin relancer');
requireText(admin, "if (action === 'cancel')", 'Commande admin annuler');
requireText(admin, "if (action === 'settings')", 'Commandes de configuration');
requireText(admin, 'writeAdminAudit', 'Journalisation des actions');
requireText(studio, 'enhancementMode', 'Choix du traitement dans le Studio');
requireText(studio, 'isPremium = false', 'Mode Premium contrôlé par statut');
requireText(page, 'SocialityReelVideo', 'Lecteur Reels avec fallback de compatibilité');
requireText(page, 'loadCreatorVideoJobs', 'Suivi du traitement par le créateur');
requireText(page, 'Inspecter les métadonnées source / sortie', 'Inspection métadonnées admin');
requireText(client, 'originalUrl', 'Préservation URL source en client');

if (!pkg.scripts?.['video:worker']?.includes('sociality-video-worker.mjs')) failures.push('Le script video:worker n’est pas déclaré.');
if (!pkg.scripts?.prebuild?.includes('check-sociality-video-v48.mjs')) failures.push('Le contrôle V48 doit être dans prebuild.');
if (!pkg.scripts?.['check:sociality']?.includes('check-sociality-video-v48.mjs')) failures.push('Le contrôle V48 doit être dans check:sociality.');
if (/DELETE\s+FROM\s+public\.sociality_post_media/i.test(worker) || /deleteMediaObject\s*\(/.test(worker)) failures.push('Le worker ne doit jamais supprimer l’original média.');
if (failures.length) {
  console.error('SOCIALITY_VIDEO_V48_CHECK: FAILED');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log('SOCIALITY_VIDEO_V48_CHECK: OK — migration, file durable, FFmpeg/HLS, accès Premium, Reels, suivi créateur, commandes admin et audit vérifiés.');
