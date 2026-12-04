# SOCIALITY V62 — réparation du flux, des Réels, des médias et de la suppression

Ce correctif est un **patch à superposer au dépôt SOCIALITY existant**. Il ne remplace pas le projet, ne refait pas l'interface et ne purge aucune publication.

## Problèmes de code ciblés

1. **42P01 / schéma du flux** : les routes du fil et des Réels lisaient plusieurs tables annexes sans vérifier leur présence. V62 ajoute un contrôle préalable des relations et colonnes, renvoie les noms exacts des dépendances absentes, et fournit une migration additive pour les tables annexes utilisées par le flux.
2. **Médias existants** : le schéma V38 de `sociality_post_media` ne déclarait pas la colonne `media_data`, alors que la route de lecture la sélectionnait pour le chemin historique BYTEA. V62 ajoute cette colonne nullable, sans recopier ni supprimer de fichier. La lecture choisit également l'objet si une clé de stockage existe même quand l'ancien marqueur fournisseur est vide.
3. **Vidéo optimisée absente** : une ligne de traitement vidéo incomplète ou terminée sans manifeste pouvait faire croire que la vidéo source était absente. La route de streaming revient maintenant vers le média source quand celui-ci existe, y compris lorsqu'aucune transcodification n'est terminée. Les anciennes étiquettes `reel` et les MIME `video/*` sont prises en charge par le résolveur vidéo.
4. **Suppression** : l'ancienne route modifiait `status='deleted'`, supprimait les lignes média et tentait d'effacer les objets. Cette logique pouvait échouer selon les contraintes de statut et perdre des références. V62 utilise `deleted_at` / `deleted_by` en transaction, de façon idempotente. Les flux, commentaires et routes de lecture refusent ensuite les publications marquées supprimées. Les objets ne sont pas effacés par cette opération.
5. **Actualisation** : un échec temporaire de lecture ne vide plus le fil déjà chargé. Le fil dispose d'une actualisation manuelle, d'un geste de balayage vers le bas sur mobile, d'une synchronisation périodique quand l'onglet est visible, et d'une pagination serveur par curseur. Les Réels disposent d'une actualisation manuelle, à la reprise de visibilité/focus et périodique pendant une lecture active. Les éléments sont fusionnés sans doublons lors du chargement suivant.

## Fichiers à installer

Extraire le ZIP puis téléverser **tous les fichiers du ZIP** dans le dépôt GitHub SOCIALITY, en gardant exactement les chemins. Il s'agit d'un patch de fichiers nouveaux/modifiés, pas d'une archive complète du projet.

Après le commit, laisser **Vercel** terminer le déploiement.

## Migration Neon V62 — obligatoire

Le fichier SQL est :

`migrations/20261204_sociality_feed_sync_v62.sql`

Il est aussi fourni séparément sous le nom `SOCIALITY_V62_FEED_SYNC.sql`.

Dans Neon, sélectionner la branche utilisée par Vercel Production, ouvrir **SQL Editor**, coller l'intégralité du fichier, puis exécuter une seule fois. La migration est transactionnelle et rejouable. Elle refuse de créer de fausses tables centrales si `sociality_users`, `sociality_sessions`, `sociality_posts`, `sociality_post_media`, `sociality_reactions`, `sociality_comments` ou `sociality_follows` sont absentes. En cas d'arrêt, lire l'erreur de prérequis au lieu de poursuivre avec une autre base.

La migration ajoute notamment les relations auxiliaires manquantes, `deleted_at` / `deleted_by`, les champs de compatibilité du traitement vidéo, `media_data BYTEA` nullable et les index de pagination. Elle ne contient aucun `DROP TABLE`, `TRUNCATE` ou `DELETE FROM` et ne supprime aucun objet dans Neon Object Storage.

## Diagnostic après déploiement

Connecté avec un compte administrateur, ouvrir :

`/api/health/feed`

Une réponse `200` avec `feedSchema.ready: true` signifie que les relations et colonnes contrôlées sont présentes dans la base utilisée par ce déploiement. Si la réponse est `503`, les champs `missingRelations` et `missingColumns` donnent les noms à examiner. Si la route ne peut pas authentifier l'administrateur, son erreur PostgreSQL expose également le code/la relation détectée.

Puis tester :

- `GET /api/posts?limit=10`
- `GET /api/reels?limit=10`
- lecture d'une ancienne vidéo et d'une nouvelle vidéo
- suppression d'une publication de test appartenant au compte connecté, puis actualisation sur un autre appareil/session

## Conservation et sécurité

- Aucune publication existante n'est purgée par cette migration.
- Les fichiers d'origine et les variantes vidéo ne sont pas supprimés par V62.
- Une suppression utilisateur est une suppression logique serveur; elle ne retire pas physiquement les objets. La purge des objets devenus inutilisés doit être une tâche distincte qui vérifie toutes les références avant effacement.
- Les contrôles de propriétaire/visibilité restent côté serveur.
- Les réponses des routes privées ne sont pas mises en cache (`no-store`).

## Vérifications effectuées dans l'environnement de préparation

- `npm run check:sociality` : réussi, y compris les contrôles statiques V62 (31/31).
- `node --check` : 26/26 fichiers JavaScript modifiés vérifiés.
- Parseur TypeScript/JSX : `src/app/page.js` accepté sans erreur de syntaxe.
- Archive ZIP : intégrité à vérifier lors de la création du livrable.

## Limites non vérifiées

Le build Next.js complet n'a pas été exécuté : les dépendances npm n'ont pas pu être installées complètement dans cet environnement. La migration n'a pas été exécutée sur le vrai Neon, et les tests réseau réels (Vercel, URL présignées, permissions du bucket, lecture sur plusieurs appareils) ne peuvent pas être attestés depuis ici. Le correctif fournit le diagnostic serveur nécessaire; il faut effectuer les essais après déploiement.
