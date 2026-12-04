# SOCIALITY V67 — Build hotfix du stockage vidéo

## Cause exacte du dernier échec Vercel

Le build Next.js échouait pendant l'analyse statique des imports : une route d'administration importait `deleteProcessedVideoObjects` depuis `src/lib/server/sociality-media.js`, mais cette fonction n'était plus exportée par la version V66 de ce module.

C'est une régression d'assemblage entre deux correctifs : la route de purge/suppression dérivée avait été conservée depuis V61, tandis que le module de stockage de V66 avait remplacé le module V59 sans réintégrer son helper de suppression des dérivés.

## Correction V67

- Réintroduit l'export nommé `deleteProcessedVideoObjects` dans `src/lib/server/sociality-media.js`.
- Ajouté les commandes S3 `ListObjectsV2Command` et `DeleteObjectCommand` nécessaires.
- Limité le nettoyage à un dossier unique de traitement : `processed/{ownerId}/{postId}/{mediaId}/{jobId}/`.
- Refusé les préfixes larges, incomplets, avec traversée de chemin ou hors de l'espace `processed/`.
- Ajouté une pagination du listing et une suppression par petits lots.
- Ne touche jamais au fichier original publié : le helper ne supprime que les dérivés sous le préfixe déterministe d'un job.
- Ajouté `check-sociality-media-cleanup-v67.mjs`, exécuté automatiquement dans `prebuild` et `check:sociality`. Il vérifie aussi que les imports nommés du module de stockage possèdent réellement un export correspondant.
- Réintégré dans l'overlay la route `/api/admin/posts/purge` qui utilise ce helper.

## Installation

1. Extraire le ZIP.
2. Dans GitHub, ouvrir le dépôt `SOCIALITY`, branche `main`.
3. Utiliser **Add file → Upload files**.
4. Téléverser le contenu du dossier extrait à la racine du dépôt, en conservant exactement les chemins.
5. Accepter le remplacement des fichiers et créer un commit.
6. Vérifier le nouveau déploiement Vercel.

Le ZIP contient l'overlay cumulatif V66 plus le correctif V67. Il n'y a **aucune migration SQL V67** à exécuter. Aucune variable d'environnement n'est ajoutée.

## Vérifications effectuées ici

- `node --check` sur le module de stockage, la route purge et le nouveau script : réussi.
- `SOCIALITY_MEDIA_CLEANUP_V67_CHECK` : 10/10.
- `npm run prebuild` sur le projet assemblé : tous les contrôles V41 à V67 inclus dans la chaîne ont réussi, notamment V45, V1, V49, V62, V63, V64, V65 et V66.
- Vérification statique des imports nommés vers `sociality-media.js` : aucun import non exporté détecté.

**Limite :** l'installation complète des dépendances (`npm ci`) a dépassé le délai de cet environnement. Le build Next.js/Turbopack complet n'a donc pas été exécuté ici. Le résultat final doit être confirmé par le prochain build Vercel.
