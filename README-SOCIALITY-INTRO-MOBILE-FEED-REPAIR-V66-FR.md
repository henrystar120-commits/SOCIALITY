# SOCIALITY V66 — INTRO, ALGO, LOADING, MOBILE, FEED & MEDIA REPAIR

## Contenu de cette livraison

Cette archive est un **correctif cumulatif prêt à téléverser dans le dépôt GitHub SOCIALITY**. Elle réunit les fichiers nouveaux ou modifiés depuis le projet de base fourni, avec les réparations V56 à V65 conservées et les ajouts V66. Ce n'est pas un nouveau projet reconstruit.

### Expérience de première visite

- Écran d'accueil animé « WELCOME TO SOCIALITY », inspiré de la première vidéo fournie : atmosphère claire/perle, couronne, signature et bouton « DÉCOUVRIR SOCIALITY ».
- Après le clic, ALGO ouvre une visite guidée animée en 9 étapes. Chaque étape demande une confirmation explicite « OK, continuer ».
- La visite présente l'accueil, la découverte, les Réels, la création, le profil, la confidentialité et les réglages ; elle demande ensuite les centres d'intérêt et le style d'utilisation.
- ALGO dispose d'une lecture vocale française facultative via la synthèse vocale native du navigateur. Cette voix dépend de la disponibilité du navigateur et de ses voix installées ; aucun fournisseur vocal externe n'est utilisé.
- Les choix sont enregistrés avec les préférences existantes du compte lorsqu'il est connecté ; le mode invité les garde sur cet appareil.
- L'expérience est prévue pour la première visite ; elle ne doit pas réapparaître une fois la visite terminée, sauf effacement des données locales ou des préférences du compte.

### Écran de chargement

- Remplace le message de chargement ordinaire par une séquence sombre animée : fumée, couronne, anneau de progression et statut de synchronisation.
- S'inspire de l'ambiance de la deuxième vidéo fournie, sans intégrer les enregistrements de référence comme des médias dans le site.

### Interface mobile

- Réduction du fond animé lourd et des effets de flou sur mobile.
- Hiérarchie plus lisible, tailles de texte adaptées, cibles tactiles agrandies, prise en compte des zones de sécurité iOS/Android.
- Fil en une colonne, cartes plus sobres, médias contenus dans l'écran, barre de navigation inférieure adaptée aux petits appareils.
- Respect de `prefers-reduced-motion`.

### Réparations fonctionnelles conservées

- Actualisation/pagination des flux et diagnostic des relations/colonnes manquantes (V62).
- Vérification différée des objets transférés vers Neon avant confirmation de publication (V63).
- Route de diagnostic du flux `/api/health/feed` protégée par rôle (V64).
- Flux et redirection progressive MP4 signée, vérification d'existence dans le stockage, contrôle Range et solution de secours (V65).
- Suppression logique synchronisée, sans purge hasardeuse des originaux.
- Le fil et les Réels choisissent la **dernière version vidéo terminée** même si un nouveau traitement est en attente ; le statut du traitement le plus récent reste affiché séparément.
- Upload vidéo direct et multipart : la création du job de transcodage est effectuée dans la même transaction que l'enregistrement du média.
- Photos : optimisation WebP séquentielle jusqu'à 1600 px, avec conservation du fichier original si la conversion est impossible ou plus lourde.
- Vidéos : worker FFmpeg V59, MP4 H.264/AAC progressif jusqu'à 1920 px sur le grand côté, HLS standard jusqu'à 1080p et Premium jusqu'à 1440p lorsque la source le permet, sans upscale artificiel. L'original est conservé.
- Centre vidéo administrateur : file, annulation, relance, mise en file de dix anciennes vidéos et ré-encodage individuel.

## Installation GitHub

1. Télécharge et extrais le ZIP.
2. Ouvre le dépôt GitHub `SOCIALITY`, branche `main`.
3. Choisis **Add file → Upload files**.
4. Téléverse le **contenu** du dossier extrait à la racine du dépôt, sans créer un sous-dossier supplémentaire.
5. Garde exactement l'arborescence des dossiers (`src/`, `scripts/`, `migrations/`, etc.) et accepte le remplacement des fichiers existants.
6. Fais le commit. Vercel déclenchera automatiquement le déploiement Production.

Cette archive inclut les fichiers touchés cumulativement depuis la base fournie, et pas uniquement les quelques fichiers du dernier patch.

## Neon : migrations

Les migrations V56, V57 et V62 sont incluses dans `migrations/` pour garder leur historique avec le code. D'après les confirmations partagées dans cette conversation, elles ont déjà été exécutées sur Neon Production. **Ne les exécute pas une deuxième fois juste pour installer ce ZIP.** Aucune nouvelle migration SQL V66 n'est nécessaire.

## Worker vidéo : service séparé de Vercel

Vercel héberge l'application et les routes API ; il ne doit pas être considéré comme un processus FFmpeg permanent. Pour traiter la file de vidéos, le worker `scripts/sociality-video-worker.mjs` doit tourner sur une machine ou un service de workers toujours disponible, avec :

- Node.js compatible avec la version du projet ;
- FFmpeg et FFprobe accessibles via PATH ou `FFMPEG_PATH` / `FFPROBE_PATH` ;
- `DATABASE_URL` ;
- `AWS_ACCESS_KEY_ID` et `AWS_SECRET_ACCESS_KEY` ;
- `AWS_ENDPOINT_URL_S3` en HTTPS ;
- `AWS_REGION` si l'endpoint ne permet pas de le déduire ;
- `NEON_STORAGE_BUCKET` si le bucket n'est pas `uploads`.

Commande du projet : `npm run video:worker`.

Le worker doit être mis à jour sur son hôte séparé avec ce fichier et redémarré. Si le worker est arrêté, les vidéos originales restent conservées et peuvent être lues ; les versions optimisées restent simplement en attente.

## Vérifications effectuées dans cet environnement

- `npm run check:sociality` : **tous les contrôles pré-build du projet ont réussi**, y compris V1, V45, V47, V49, V50, V51, V53, V62, V63, V64, V65, V66, V58 et V59.
- V58 : 25/25 contrôles structurels.
- V59 : 10/10 contrôles structurels.
- V66 : contrôles d'intro, du guide, des préférences et du responsive mobile.
- Analyse syntaxique JS/JSX via TypeScript : 31/31 fichiers modifiés analysés sans erreur de syntaxe.
- Worker `.mjs` : `node --check` réussi.
- CSS mobile : équilibre des blocs vérifié.
- Archive ZIP : intégrité contrôlée après création.

### Limites à ne pas confondre avec des tests de production

Le répertoire `node_modules` n'était pas présent. `npm ci --ignore-scripts --no-audit --no-fund --prefer-offline` a dépassé le délai de cet environnement ; par conséquent, le **build Next.js complet (`next build`) n'a pas pu être exécuté ici**. Le pré-build et les contrôles structurels, eux, passent tous. La vraie compilation Vercel, l'authentification sur Neon Production, les uploads réels et la lecture sur appareils physiques doivent encore être validés après le déploiement.

Les enregistrements MP4 fournis ont servi de références visuelles uniquement ; ils ne sont pas ajoutés au bundle pour éviter de les charger à chaque visite.
