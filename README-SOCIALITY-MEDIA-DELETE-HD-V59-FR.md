# SOCIALITY — Réparation suppression média + HD adaptative V59

## Fichiers inclus

- `src/app/api/posts/[id]/route.js` — correction de la suppression d'une publication appartenant au compte connecté.
- `src/app/page.js` — retrait du post supprimé du cache local du compte après confirmation serveur.
- `src/app/api/video/stream/[mediaId]/route.js` — redirection vers une URL Neon présignée pour le MP4 optimisé, au lieu de faire transiter tous les octets par une fonction Vercel.
- `scripts/sociality-video-worker.mjs` — profil STANDARD jusqu'à 1080p Full HD lorsque la source le permet, avec débit adapté; profil Premium jusqu'à 1440p si autorisé par les paramètres.
- `src/app/api/admin/video/route.js` et `src/app/api/posts/media-upload/route.js` — libellés/audits cohérents avec le profil HD adaptatif.
- scripts de contrôle et `package.json`.

## Suppression : comportement

La suppression est maintenant liée à une ligne de publication verrouillée et à la vérification du propriétaire côté serveur. Elle accepte les nouvelles tentatives après une suppression partielle/ancienne (idempotence), marque le post `deleted`, supprime les lignes média et nettoie ensuite les objets originaux Neon ainsi que le dossier de sortie HLS/MP4 de chaque job vidéo lié. Le nettoyage est limité à chaque préfixe de traitement déterministe, jamais à tout le bucket. Le Worker détecte aussi qu’un job a disparu pendant le traitement et retire les fichiers de sortie partiels. Les erreurs de nettoyage objet sont consignées et renvoyées sous `storageCleanupPending` sans réafficher le post.

**Aucune purge globale n'est incluse.** Le cahier des charges détaillé fourni avec la demande dit de conserver les médias existants et de ne supprimer aucun média existant. Le correctif répare la suppression individuelle demandée par le propriétaire; il ne détruit donc pas toutes les photos/vidéos déjà publiées.

## Lecture vidéo

- STANDARD: HLS 360p / 480p / 720p / 1080p si la source contient la résolution correspondante.
- MP4 progressif: H.264/AAC, jusqu'à 1920 px sur le côté long, `faststart`, adapté aux requêtes `Range`.
- Les fichiers originaux sont conservés; aucune source n'est écrasée par l'encodage.
- Le routeur Vercel autorise toujours le média, puis redirige le MP4 optimisé vers une URL Neon présignée. Les demandes de lecture et de seek (Range) évitent ainsi le proxy du corps vidéo par Vercel.
- HLS continue d'utiliser le proxy same-origin actuel pour les playlists/segments, afin de ne pas dépendre d'un CORS objet qui n'a pas été vérifié ici.
- Les variantes HLS n'existent qu'après exécution du Worker V59. Sans Worker en ligne avec FFmpeg/FFprobe et accès Neon S3, la lecture conserve le chemin source/original; ne pas afficher un succès de traitement fictif.

## Déploiement

1. Extraire le ZIP à la racine du dépôt SOCIALITY et téléverser les fichiers avec leur arborescence dans GitHub.
2. Attendre la fin du déploiement Vercel.
3. Mettre à jour le processus Worker sur sa machine d'exécution avec `scripts/sociality-video-worker.mjs`, puis le redémarrer via `npm run video:worker`. Il doit utiliser les mêmes variables `DATABASE_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION` (si nécessaire) et `NEON_STORAGE_BUCKET` que le stockage, ainsi que FFmpeg et FFprobe installés.
4. Dans le Centre administrateur → Vidéo, vérifier le Worker `v59` en ligne. Les anciennes vidéos doivent être remises en file par l'action d'optimisation disponible; elles ne sont pas converties rétroactivement par le simple déploiement.

## Base Neon

Aucune migration SQL n'est nécessaire pour V59. Les tables V56 du moteur vidéo sont réutilisées.

## Tests réalisés ici

- Contrôles statiques V58 adaptés au nouveau plafond 1080p.
- Contrôles statiques V59 sur suppression, autorisation, idempotence, cache de fil, URL présignée, nettoyage borné des dérivés HLS/MP4 et profil HD.
- `npm run check:sociality` : réussi (tous les contrôles structurels V41 à V59).
- `node --check` : réussi sur les routes API modifiées, le Worker vidéo et les scripts de contrôle.
- Build Next.js : non exécuté. L'installation des dépendances (`npm ci`) n'a pas abouti dans cet environnement, donc aucune réussite de compilation n'est revendiquée.

Les tests statiques ne peuvent pas confirmer un vrai DELETE dans ta production, un téléchargement Range réel depuis ton bucket, ni un transcodage de tes fichiers privés sans les secrets / environnement Neon de production. Ces vérifications doivent être faites après déploiement.
