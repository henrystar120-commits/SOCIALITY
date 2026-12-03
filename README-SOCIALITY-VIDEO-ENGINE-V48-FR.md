# SOCIALITY — Video Engine V48

Cette livraison ajoute une file durable de traitements vidéo, un worker FFmpeg, des playlists HLS, un suivi des traitements côté créateur et un Video Control Center administrateur. Les changements sont additifs ; le fichier source téléversé est conservé tel quel.

## 1. Ordre de déploiement obligatoire

1. Sauvegarder la base et le stockage média existants.
2. Ouvrir le SQL Editor du projet Neon connecté à SOCIALITY.
3. Exécuter **en entier** `migrations/20261203_sociality_video_engine_v48.sql`.
4. Vérifier que les tables `sociality_video_jobs`, `sociality_video_variants`, `sociality_video_workers`, `sociality_video_settings` et `sociality_admin_audit` existent.
5. Fusionner/téléverser les fichiers du correctif dans le dépôt GitHub, puis déployer l'application Next.js.
6. Installer les dépendances avec `npm ci`, puis lancer `npm run check:sociality` et `npm run build`.

Ne déployer pas le nouveau code avant la migration : les routes Reels et les nouvelles API lisent les tables V48.

## 2. Worker vidéo (processus séparé)

Le traitement est asynchrone. Le worker ne doit pas être lancé dans une fonction Serverless Vercel : il doit fonctionner sur une machine ou un service Node 22 toujours actif avec FFmpeg et FFprobe installés.

Variables d'environnement requises dans le processus worker (ne jamais les placer dans le dépôt) :

- `DATABASE_URL`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION` (facultatif si la région peut être déduite du point de terminaison Neon)
- `NEON_STORAGE_BUCKET` (facultatif, valeur par défaut `uploads`)
- `FFMPEG_PATH` et `FFPROBE_PATH` (facultatifs si `ffmpeg` et `ffprobe` sont dans le PATH)

Commande de démarrage :

```bash
npm ci
npm run video:worker
```

Le worker enregistre un heartbeat. Dans Administration → Centre vidéo, son état doit passer à « idle » puis « processing » lorsqu'un traitement est actif. Un job est récupéré automatiquement si son heartbeat expire ; les tentatives sont limitées par la configuration serveur.

## 3. Ce que fait réellement le moteur

- Analyse du conteneur, des codecs, de la résolution, de la durée, du débit et de la fréquence d'images avec FFprobe.
- Standard : débruitage spatial léger, accentuation modérée, correction légère et transcodage H.264/AAC.
- ALGO Pro : filtres FFmpeg plus poussés, preset d'encodage plus qualitatif et possibilité d'une variante 2160p rééchantillonnée depuis une source Full HD ou meilleure, selon les limites activées.
- Création de versions HLS (480p, 720p, 1080p, 1440p et 2160p lorsque les dimensions source et les paramètres le permettent).
- Conservation de l'objet original sous `posts/...` ; les dérivés sont écrits sous `processed/...`.
- Reels : lecture HLS native lorsque le navigateur sait lire HLS nativement ; sur les autres navigateurs, repli sur l'URL durable du fichier source pour éviter le lecteur noir. Le switch adaptatif HLS côté Chromium nécessiterait l'ajout d'un moteur JavaScript HLS (non inclus dans cette livraison).

**Limite importante sur l'IA :** ce worker exécute actuellement FFmpeg et ses filtres spatiaux. Il n'embarque aucun modèle neuronal (Real-ESRGAN, modèle de débruitage IA ou équivalent). L'interface n'annonce donc pas une restauration IA qui n'aurait pas été exécutée. Le rééchantillonnage Lanczos produit une image de sortie plus grande, mais ne recrée pas les détails natifs perdus. Un modèle neuronal réel nécessite un moteur de modèle et ses poids déployés séparément, avec des ressources adaptées ; aucun poids lourd ou service GPU n'est inclus dans ce correctif.

## 4. Droits et administration

- L'accès Premium est contrôlé par le backend avec `subscription_tier`, pas par le bouton client.
- Les rôles administratifs autorisés bénéficient du profil Pro selon la règle existante ; les couronnes et badges restent gérés par le système d'identité existant.
- Admin et Super-Admin peuvent relancer ou annuler un job. Semi-Admin peut consulter le centre sans commandes de traitement.
- Seul Super-Admin peut modifier les limites globales (activation, option Pro, résolution maximale, durée des segments, tentatives).
- Les commandes sensibles sont enregistrées dans `sociality_admin_audit`. Un trigger SQL empêche la modification ou la suppression des lignes d'audit.
- Les journaux ne publient aucun secret technique.

## 5. Vérifications

Dans le projet :

```bash
npm run check:sociality
npm run build
```

Le script `SOCIALITY_VIDEO_V48_CHECK` contrôle la présence des routes, du worker, de la migration, des contrôles d'accès, des actions admin et de la préservation de la source. Cela ne remplace pas les tests en production : après déploiement, publier une petite vidéo de test, attendre le traitement, confirmer les variantes dans le Centre vidéo et tester Reels sur Safari ainsi que sur Chrome/Firefox.

## 6. Protection des originaux

Le worker lit la source et écrit uniquement sous le préfixe `processed/`. Il ne supprime, ne remplace et ne modifie jamais l'objet original. Ne supprimez pas manuellement les objets `posts/` pour nettoyer les traitements.
