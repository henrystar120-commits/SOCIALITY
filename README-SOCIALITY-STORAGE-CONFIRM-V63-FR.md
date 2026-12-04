# SOCIALITY V63 — Correction du build Vercel et confirmation Neon Object Storage

## Cause confirmée du build échoué

Le journal Vercel montre que le `prebuild` s'arrête sur `SOCIALITY_MEDIA_V45_CHECK`. Le garde-fou de la branche attend le vérificateur différé `waitForUploadedMediaObject` (requête HEAD, contrôle de taille et lecture de la signature binaire). Le code V62 utilisait encore des contrôles HEAD/signature immédiats dans les routes et ne contenait plus ce vérificateur partagé. D'autres contrôles de régression exigeaient eux aussi les appels directs dans les routes.

Ce correctif ne désactive aucun contrôle. Il rétablit le vérificateur partagé, le raccorde aux publications photo et vidéo, puis adapte les tests structurels pour vérifier le bon contrat : la route attend le vérificateur, et le vérificateur effectue réellement HEAD + lecture de préfixe + validation de signature.

## Fichiers modifiés

- `src/lib/server/sociality-media.js` — ajoute `waitForUploadedMediaObject` avec une attente bornée et un backoff avant de conclure qu'un fichier est absent.
- `src/app/api/posts/media-upload/route.js` — utilise le vérificateur différé lors de la finalisation photo/carrousel/vidéo.
- `src/app/api/posts/video-upload/route.js` — utilise le même vérificateur lors de la finalisation du Studio vidéo.
- `scripts/check-sociality-media-v45.mjs` — teste le vérificateur partagé au lieu d'exiger ses détails internes dans la route.
- `scripts/check-sociality-beta-v1.mjs` — vérifie le même contrat partagé.
- `scripts/check-sociality-media-upload-v53.mjs` — vérifie le HEAD, la taille et la signature via le vérificateur partagé.
- `scripts/check-sociality-storage-confirm-v63.mjs` — nouveaux tests de non-régression V63.
- `package.json` — ajoute le contrôle V63 à `prebuild` et `check:sociality`.

## Installation

Téléverser les fichiers du ZIP dans le dépôt GitHub SOCIALITY en conservant exactement les chemins. Faire un commit et attendre le prochain déploiement Production dans Vercel.

Aucune migration SQL supplémentaire n'est nécessaire. Aucune variable Neon ou Vercel supplémentaire n'est ajoutée. Le code utilise les mêmes variables de stockage existantes.

## Vérifications effectuées dans cet environnement

- Le contrôle V45 correspondant au garde-fou visible dans le journal Vercel : réussi.
- `npm run prebuild` : réussi, toutes les vérifications de projet incluses se terminent avec succès, y compris V62 et les 10 tests V63.
- `node --check` sur les fichiers JavaScript modifiés : réussi.
- `package.json` : JSON valide, scripts de vérification présents.

Le téléchargement des dépendances avec `npm ci` a dépassé le délai disponible dans cet environnement ; le build Next.js complet n'a donc pas été exécuté ici. Le déploiement Vercel doit confirmer le build final.
