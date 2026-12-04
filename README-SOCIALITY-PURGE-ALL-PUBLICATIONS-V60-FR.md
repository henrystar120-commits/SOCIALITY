# SOCIALITY V60 — Suppression globale des publications

Ce correctif ajoute un écran d'administration protégé qui permet de supprimer, à la demande, toutes les publications du fil SOCIALITY et leurs médias associés.

## Périmètre exact

Supprimés définitivement pour tous les comptes :
- toutes les lignes `sociality_posts`, y compris les anciennes publications déjà marquées `deleted` ;
- les pièces jointes photo et vidéo de `sociality_post_media` ;
- les Reels (ils sont stockés comme publications vidéo dans `sociality_posts`) ;
- les commentaires et réactions liés aux publications ;
- les enregistrements, partages, éléments Discover et tâches d'export rattachés, via leurs relations PostgreSQL ;
- les objets originaux dans Neon Object Storage ;
- les sorties vidéo dérivées sous `processed/<owner>/<post>/<media>/<job>/` (HLS, segments et MP4 optimisé).

Préservés : comptes et identifiants, profils, avatars, bannières, abonnements, abonnés, conversations, messages, Stories et médias des Stories.

## Installation

1. Vérifie que le correctif V59 est déjà présent dans le dépôt : il fournit `deleteMediaObject()` et `deleteProcessedVideoObjects()` dans `src/lib/server/sociality-media.js`.
2. À la racine du dépôt GitHub SOCIALITY, téléverse les fichiers de ce ZIP en conservant exactement leur arborescence.
3. Commit les changements et laisse Vercel déployer.
4. Connecte-toi à SOCIALITY avec un compte dont le rôle est `admin` ou `super_admin`.
5. Ouvre `/admin/purge-publications` sur ton domaine SOCIALITY.
6. Vérifie les compteurs avant toute action. Pour exécuter la suppression, saisis exactement `SUPPRIMER TOUTES LES PUBLICATIONS`, puis confirme dans la boîte de dialogue.

## Sécurité et fonctionnement

- Aucun nettoyage ne se lance au déploiement : rien n'est supprimé avant le clic explicite dans l'écran d'administration.
- L'aperçu compte d'abord les lignes réelles de Neon.
- La confirmation compare le nombre de publications affiché au nombre verrouillé dans la transaction. Si le nombre change, l'opération est refusée et l'aperçu doit être rechargé.
- L'API refuse les sessions non connectées, les rôles autres que `admin`/`super_admin` et les requêtes d'origine différente.
- Les suppressions PostgreSQL sont transactionnelles. Les fichiers objet sont supprimés après le `COMMIT`.
- Si le stockage refuse certains effacements, l'écran le signale et les logs Vercel contiennent les codes d'erreur. Les lignes de publication, elles, ont déjà été supprimées après confirmation PostgreSQL.
- L'opération est irréversible. Fais une sauvegarde Neon avant de l'exécuter si tu dois conserver une copie.

## Neon

Aucune nouvelle migration SQL n'est requise. Le correctif utilise les tables V48/V51/V56 déjà présentes et le helper de stockage V59.

## Vérifications

Le script `scripts/check-sociality-purge-v60.mjs` contrôle la présence des garde-fous et du périmètre de suppression. Il ne se connecte pas à la base de production et ne réalise aucune suppression.
