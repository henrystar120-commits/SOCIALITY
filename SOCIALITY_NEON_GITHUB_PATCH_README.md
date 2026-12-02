# SOCIALITY — correctif Neon Object Storage pour le dépôt GitHub actuel

Base de code ciblée : `henrystar120-commits/SOCIALITY`, commit GitHub `33d78a62c29febd7f1b0f77f42594e9c08bfcc3b`.

Ce patch ne remplace aucun fichier d'interface (`src/app/page.js`, CSS, composants, ALGO). Les routes média existantes du dépôt importent déjà `putMediaObject`, `getMediaObject`, `deleteMediaObject`, `readMediaRow`, `probeMediaBucket`, `mediaSignatureMatches` et `mediaResponse` depuis `src/lib/server/sociality-media.js`. Le patch remplace l'adaptateur R2 par l'API S3 compatible de Neon Object Storage.

## Fichiers de l'archive

- `src/lib/server/sociality-media.js` — remplace le module R2 par Neon Object Storage, sans changer les exports attendus par les routes.
- `migrations/20261202_sociality_neon_object_storage_v38.sql` — migration additive pour adapter le schéma Neon V37 au schéma média attendu par le dépôt GitHub V35.

## Pourquoi la migration est incluse

Le schéma présent dans Neon possède déjà `sociality_media_assets` et une ancienne table `sociality_post_media` composée de `post_id`, `media_id`, `position`. Le code GitHub utilise un schéma distinct : `sociality_user_media`, `sociality_profile_media`, `sociality_story_media`, `sociality_story_audio` et une table `sociality_post_media` avec `id`, `owner_id`, `media_type`, `mime_type`, `storage_provider`, `storage_key`, `etag`, `size_bytes`, `position`.

La migration conserve l'ancienne table `sociality_post_media` sous le nom `sociality_post_media_legacy_v37` au lieu de la supprimer, puis crée la table attendue par le code GitHub. Elle laisse aussi `sociality_media_assets` et ses colonnes V37 en place. Les nouvelles tables média conservent les identifiants TEXT. Les relations et contraintes sont ajoutées en `NOT VALID` lorsque cela est possible afin de ne pas forcer la validation de données historiques pendant la migration.

Le marqueur PostgreSQL historique `storage_provider='r2'` est conservé pour compatibilité avec les CHECK constraints et les routes V35. Cela ne signifie pas que les nouveaux octets vont dans Cloudflare : le module utilise `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_REGION` et `NEON_STORAGE_BUCKET` pour envoyer les objets vers Neon.

## Installation GitHub

1. Décompresser l'archive.
2. Dans le dépôt GitHub, téléverser les deux chemins en conservant exactement leur arborescence :
   - `src/lib/server/sociality-media.js` (remplacer le fichier existant)
   - `migrations/20261202_sociality_neon_object_storage_v38.sql` (ajouter le nouveau fichier)
3. Créer une branche de test `neon-object-storage-v38` et un commit. Ne pas fusionner dans `main` avant que la migration et le build Preview soient validés.

## Migration Neon

Le téléversement du SQL dans GitHub ne l'exécute pas. La migration doit être exécutée séparément dans le SQL Editor Neon, sur la branche `production`, après une sauvegarde vérifiée de la base. Elle est transactionnelle (`BEGIN` / `COMMIT`) et additive. Elle ne supprime pas `sociality_media_assets` ni `sociality_post_media_legacy_v37`.

## Variables Vercel attendues côté serveur

- `DATABASE_URL`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION` (valeur de région AWS, le préfixe `aws-` est accepté)
- `NEON_STORAGE_BUCKET=uploads`

Les clés ne doivent jamais être commit dans GitHub ni exposées au navigateur. La valeur `NEON_STORAGE_BUCKET` est non secrète.

## Limites connues

- Les objets déjà stockés dans un ancien bucket Cloudflare R2 ne sont pas copiés automatiquement. Ce patch bascule les nouveaux uploads et les lectures d'objets dont les références sont dans les tables V35 après migration.
- L'ancienne table `sociality_post_media_legacy_v37` est conservée comme archive. Ses éventuelles références historiques ne sont pas automatiquement converties en nouveaux objets.
- Le patch ne modifie pas l'interface client, les styles, la navigation ou ALGO.
- Le build Next.js complet et les requêtes réseau sur ton projet ne peuvent pas être exécutés depuis la préparation du ZIP. Le build et un test Preview restent nécessaires avant le merge/déploiement.
