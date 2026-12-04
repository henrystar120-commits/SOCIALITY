import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import process from 'node:process';

const read = (name) => readFile(resolve(process.cwd(), name), 'utf8');
const failures = [];
const requireText = (source, needle, label) => {
  if (!source.includes(needle)) failures.push(`${label} : élément absent (${needle}).`);
};

const [pkgText, migration, betaFeedback, adminBeta, reels, player, media, stream, pwa, layout, page, worker, css] = await Promise.all([
  read('package.json'),
  read('migrations/20261203_sociality_beta_center_v49.sql'),
  read('src/app/api/beta/feedback/route.js'),
  read('src/app/api/admin/beta/route.js'),
  read('src/app/api/reels/route.js'),
  read('src/app/sociality-reel-video.jsx'),
  read('src/lib/server/sociality-media.js'),
  read('src/app/api/video/stream/[mediaId]/route.js'),
  read('src/app/pwa-install-prompt.jsx'),
  read('src/app/layout.js'),
  read('src/app/page.js'),
  read('scripts/sociality-video-worker.mjs'),
  read('src/app/sociality-beta-launch-v49.css'),
]);
const pkg = JSON.parse(pkgText);

requireText(migration, 'CREATE TABLE IF NOT EXISTS public.sociality_beta_feedback', 'Stockage des retours bêta');
requireText(migration, "'blocking'", 'Priorité de signalement');
requireText(betaFeedback, 'currentUser(request, client)', 'Authentification des retours');
requireText(betaFeedback, 'sameOrigin(request)', 'Protection CSRF des retours');
requireText(betaFeedback, "NOW() - INTERVAL '10 minutes'", 'Limitation anti-spam côté serveur');
requireText(betaFeedback, 'message.length > 3000', 'Validation de taille des retours');
requireText(adminBeta, "VIEW_ROLES.has(role)", 'Protection des données bêta admin');
requireText(adminBeta, "MANAGE_ROLES.has(normalizeSocialityRole(actor.role))", 'Permissions d’écriture admin');
requireText(adminBeta, 'sameOrigin(request)', 'Protection CSRF des commandes admin');
requireText(adminBeta, 'writeAdminAudit', 'Journalisation des changements de statut');
requireText(adminBeta, 'videoFailed', 'Métriques vidéo serveur de la bêta');
requireText(reels, 'nextCursor', 'Pagination serveur Réels');
requireText(reels, 'ORDER BY p.created_at DESC,p.id::text DESC LIMIT $4', 'Tri stable de pagination Réels');
requireText(reels, 'compatible_url', 'URL de lecture MP4 compatible PC');
requireText(player, 'compatibleSrc', 'Source progressive H.264/AAC');
requireText(player, 'canPlayType?.("application/vnd.apple.mpegurl")', 'Détection HLS native');
requireText(player, 'attemptedSourcesRef', 'Bascule de source sans boucle de retry');
requireText(player, 'if (preload === "none")', 'Libération des vidéos hors écran pour limiter le réseau et la mémoire');
requireText(media, 'getMediaObjectStream', 'Streaming sans buffering du MP4 complet');
requireText(media, 'getMediaObjectRange', 'Support HTTP Range');
requireText(media, 'createPresignedMediaDownload', 'Génération d’une URL de lecture Neon présignée');
requireText(stream, 'createPresignedMediaDownload', 'Lecture progressive MP4 directe depuis Neon Object Storage');
requireText(stream, 'status: 302', 'Redirection vers le stockage objet pour éviter le proxy Vercel');
requireText(stream, 'Location: signed.url', 'Transmission sécurisée de l’URL de lecture présignée');
requireText(stream, 'headMediaObject(objectKey)', 'Vérification de présence du MP4 avant redirection');
requireText(stream, "'Accept-Ranges': stored.acceptRanges || 'bytes'", 'En-têtes HTTP Range');
requireText(stream, "'Content-Type': 'video/mp4'", 'Type MIME du MP4 progressif');
requireText(worker, "'libx264'", 'Transcodage H.264 côté worker');
requireText(worker, "'aac'", 'Transcodage AAC côté worker');
requireText(worker, 'compatibility/playback.mp4', 'Génération du MP4 compatible ordinateur');
requireText(pwa, 'sociality:pwa-install', 'Ouverture manuelle du guide PWA');
requireText(pwa, 'beforeinstallprompt', 'Événement d’installation natif');
requireText(pwa, 'appinstalled', 'Détection après installation');
requireText(pwa, 'navigator.serviceWorker.register("/sw.js"', 'Enregistrement du service worker');
requireText(layout, 'sociality-beta-launch-v49.css', 'Styles responsives bêta');
requireText(page, 'Bêta & retours', 'Accès au centre bêta depuis le menu');
requireText(page, 'openSocialityInstall', 'Accès PWA depuis les réglages');
requireText(page, 'compatibleSrc={reel.compatibleImage}', 'Source MP4 compatible utilisée dans le lecteur');
requireText(page, 'controls', 'Contrôles natifs du lecteur Réels');
requireText(page, 'Réessayer', 'Récupération manuelle du flux en erreur');
requireText(page, 'Aucun Réel disponible pour le moment.', 'État vide réel du flux');
requireText(page, 'reelsLoadError && !reelsLoadingMore', 'Erreur explicite de pagination Réels avec relance');
requireText(page, 'adminSection==="beta"', 'Tableau de bord administratif Bêta');
requireText(css, '.reels-page-layout .reel-canvas-card', 'Mise en page Réels adaptée aux écrans desktop');
requireText(css, '.sociality-pwa-dialog-install', 'Action d’installation dans le guide PWA');

if (!pkg.scripts?.prebuild?.includes('check-sociality-beta-launch-v49.mjs')) failures.push('Le contrôle V49 doit être intégré au prébuild.');
if (!pkg.scripts?.['check:sociality']?.includes('check-sociality-beta-launch-v49.mjs')) failures.push('Le contrôle V49 doit être intégré à check:sociality.');
if (failures.length) {
  console.error('SOCIALITY_BETA_LAUNCH_V49_CHECK: FAILED');
  failures.forEach((failure) => console.error(`- ${failure}`));
  process.exit(1);
}
console.log('SOCIALITY_BETA_LAUNCH_V49_CHECK: OK — API, pagination Réels, lecture progressive, worker H.264/AAC, installation PWA et centre de retours contrôlés.');
