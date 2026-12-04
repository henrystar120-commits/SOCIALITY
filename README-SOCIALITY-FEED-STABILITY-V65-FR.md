# SOCIALITY V65 — FEED, STORAGE & VIDEO STABILITY

Correctif cumulatif à appliquer à la racine du dépôt GitHub `SOCIALITY`.
Il rassemble les réparations des versions V62, V63 et V64, puis corrige le dernier blocage Vercel observé sur la lecture MP4 progressive.

## Pourquoi le dernier déploiement échouait

Le journal Vercel indiquait que les contrôles V1 et V48 passaient, mais que le contrôle V49 ne trouvait pas le chemin de lecture MP4 directe depuis Neon Object Storage (`createPresignedMediaDownload`) ni la redirection HTTP `302`.

Le lecteur utilisait encore la route Vercel comme proxy du MP4 progressif. V65 conserve la vérification d'autorisation et la vérification `HEAD` de l'objet, puis renvoie une URL GET présignée Neon avec une réponse `302`. Le navigateur récupère ensuite le MP4 directement depuis Object Storage ; les requêtes `Range` sont transmises par le navigateur à l'URL signée. Le streaming via Vercel est conservé comme solution de repli si la création de l'URL présignée échoue.

## Ce que le correctif conserve et réunit

### V62 — Flux, actualisation, intégrité et suppression

- Actualisation du fil d'accueil et des Réels, sans vider le contenu déjà chargé en cas d'échec réseau.
- Pull-to-refresh mobile, bouton d'actualisation, synchronisation périodique lorsque la page est visible, et protection contre les requêtes concurrentes.
- Pagination serveur par curseur stable et déduplication.
- Diagnostics explicites des relations et colonnes PostgreSQL manquantes (`42P01` / `42703`).
- Migration additive des colonnes/tables/index nécessaires, dont `deleted_at` et la compatibilité BYTEA `media_data`.
- Suppression logique réessayable côté serveur ; les références/fichiers média ne sont pas purgés dans cette réparation.
- Récupération vidéo : les versions HLS/MP4 absentes ou inachevées ne sont pas interprétées automatiquement comme la disparition du fichier original.
- Vérification de cohérence entre publication, média, clé de stockage et accès.

### V63 — Confirmation des transferts photo/vidéo

- Vérification différée de visibilité de l'objet avec `HEAD`, taille et signature binaire.
- Retry borné avec backoff.
- Confirmation serveur attendue avant de considérer le média comme publié.
- En cas de résultat de stockage incertain, conservation de l'objet pour permettre une nouvelle tentative au lieu d'une suppression prématurée.

### V64 — Video Studio et diagnostic

- Le Video Studio attend `onPublish(exportFile, ...)` et n'annonce pas le succès avant la confirmation de la publication serveur.
- Raccordement du Studio à `publishStudioVideo` dans l'application.
- Route de diagnostic `/api/health/feed`, réservée à l'administration, pour exposer les dépendances de schéma nécessaires au fil.

### V65 — Dernier correctif Vercel / lecture MP4

- Autorisation du spectateur vérifiée avant de signer l'URL.
- Présence de l'objet MP4 confirmée par `headMediaObject`.
- Création de l'URL GET présignée Neon avec durée limitée.
- Réponse HTTP `302` avec `Location` vers Neon Object Storage et en-têtes `private/no-store`.
- Validation conservée de l'en-tête `Range`.
- Repli sur le streaming existant via Vercel si le presigning est momentanément indisponible.
- Contrôle V49 renforcé pour empêcher le retour de cette régression.

## Installation GitHub

1. Extraire le ZIP.
2. Ouvrir le dépôt GitHub `henrystar120-commits/SOCIALITY` sur la branche `main`.
3. Utiliser **Add file → Upload files**.
4. Téléverser le contenu du ZIP à la racine du dépôt en conservant exactement les chemins. Accepter le remplacement des fichiers existants.
5. Faire le commit et attendre le déploiement Vercel.

Le ZIP contient uniquement les fichiers nouveaux ou modifiés par rapport au projet SOCIALITY fourni et les guides de version. Il ne contient pas `node_modules`, `.git`, de secrets ou de variables d'environnement.

## Neon

Le ZIP conserve la migration versionnée `migrations/20261204_sociality_feed_sync_v62.sql`.

La capture fournie précédemment montre que V62 a déjà été exécutée sur `ft sociality / production` avec `COMMIT` et `Statement executed successfully`. **Ne relance pas une migration pour V65 : il n'y en a pas.** Les migrations V56/V57 et V62 déjà exécutées ne doivent pas être rejouées uniquement pour ce correctif.

## Tests exécutés ici

- `npm run prebuild` : tous les contrôles du projet fusionné passent, notamment V1, V45, V47, V48, V49, V50, V51, V53, V62, V63, V64 et V65.
- Contrôles V62 source : 31/31.
- Contrôles V63 stockage : 10/10.
- Contrôles V64 Studio/diagnostic : 8/8.
- Contrôles V65 : 20/20.
- Analyse syntaxique JSX de `page.js` et `video-studio-pro.jsx` : réussie.
- Vérification syntaxique Node des autres fichiers JS/MJS modifiés : réussie.

**Limite vérifiable :** `npm ci` a dépassé le délai disponible dans cet environnement ; je n'ai donc pas pu exécuter `next build` complet localement. Les tests prébuild ne remplacent pas un build Next.js ni un test réseau réel sur ton Neon/Vercel. Le statut final doit être vérifié dans le prochain déploiement Vercel.

## Aucun effacement de données

Ce correctif ne lance aucune purge, ne supprime aucune publication, ne supprime aucun fichier Object Storage, ne réinitialise pas Neon et ne modifie pas le design. La suppression logique V62 continue de conserver les objets média ; la purge physique éventuelle doit rester une opération séparée, autorisée et contrôlée.
