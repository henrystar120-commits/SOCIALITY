# SOCIALITY — Correctif Neon Media / Video V45

Ce correctif est basé sur le ZIP GitHub SOCIALITY transmis le 3 décembre 2026.

## Problèmes traités

1. `package.json` déclarait l'adaptateur `files-sdk` utilisé par `sociality-storage.js` comme absent, alors que les entrées nécessaires existaient déjà dans le verrou de dépendances. Les dépendances Files SDK, Neon et AWS S3 sont maintenant déclarées directement pour que l'installation Vercel les conserve.
2. Les routes de publication et de lecture vidéo importaient des fonctions absentes de `sociality-media.js`. Les exports manquants sont ajoutés : génération d'URL PUT/GET présignées, contrôle HEAD, lecture de préfixe binaire et tickets de téléversement signés avec expiration.
3. Les appels de génération des URL présignées sont maintenant asynchrones et attendus avec `await`.
4. Un contrôle `check-sociality-media-v45.mjs` est ajouté à `prebuild` et `check:sociality` pour détecter à l'avance les dépendances ou exports manquants.
5. La version Node Vercel est fixée sur la branche LTS 22 (`22.x`).

## Fichiers du correctif

- `package.json`
- `package-lock.json` (conservé pour alignement des dépendances déjà verrouillées)
- `src/lib/server/sociality-media.js`
- `src/app/api/posts/video-upload/route.js`
- `src/app/api/posts/media/[mediaId]/route.js`
- `scripts/check-sociality-media-v45.mjs`

## Installation GitHub

Extraire le ZIP à la racine du dépôt, puis téléverser les fichiers en conservant exactement les chemins avec GitHub **Add file → Upload files**. Ne téléverser aucun fichier `.env.local` ni aucune clé.

## Validation locale

Depuis la racine du projet :

```powershell
npm.cmd run check:sociality
npm.cmd run build
```

Aucune migration Neon supplémentaire n'est requise par ce correctif. Il ne modifie pas les tables ni les données.

## Configuration attendue en production

Le système utilise les variables Neon Object Storage déjà employées par l'application :

- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION` (ou région déduite de l'endpoint)
- `NEON_STORAGE_BUCKET` (facultatif, défaut `uploads`)

Une variable dédiée `SOCIALITY_MEDIA_TICKET_SECRET` est facultative. En son absence, la signature des tickets est dérivée de la clé secrète Neon déjà requise côté serveur. Aucune valeur secrète ne doit être ajoutée au dépôt GitHub.

## Limites de validation

Le correctif a été contrôlé statiquement et la syntaxe Node des trois modules applicatifs a été vérifiée. L'installation complète des dépendances dans l'environnement de préparation a dépassé le délai disponible ; le build de production doit donc être confirmé sur la machine locale puis sur Vercel après le commit. Aucune affirmation de publication vidéo réelle en production n'est faite avant ce test.
