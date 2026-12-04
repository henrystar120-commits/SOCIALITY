# SOCIALITY V57 — réparation de la lecture du fil

## Pourquoi ce correctif

Le message « Publications momentanément indisponibles » est émis par `GET /api/posts`, pas par le formulaire de publication lui-même. Dans la version précédente, l'écran effaçait aussi la liste des publications lorsqu'une lecture serveur échouait. La publication pouvait donc être confirmée côté écriture puis ne plus apparaître parce que la route de lecture était en erreur.

V57 traite les deux côtés :

- crée de façon additive `public.sociality_profile_field_privacy`, table appelée par la lecture du fil via `getProfilePrivacyContexts()` ;
- ajoute ses trois colonnes au contrôle de schéma exécuté avant la publication ;
- journalise dans les Runtime Logs Vercel le code SQL, la table, la colonne, la contrainte et un identifiant de référence pour `GET /api/posts` ;
- n'efface plus la liste affichée lorsqu'une lecture du fil échoue ;
- conserve localement, par compte SOCIALITY, uniquement les publications déjà confirmées par le serveur ;
- empêche l'échec du rafraîchissement après publication de remplacer la notification de réussite.

## Installation

1. Téléverser les fichiers du ZIP dans le dépôt GitHub en respectant les chemins.
2. Dans Neon Production → SQL Editor, exécuter le contenu de `migrations/20261204_sociality_feed_read_repair_v57.sql`.
3. Laisser Vercel terminer le déploiement.
4. Actualiser SOCIALITY et contrôler le fil.

## Si le message continue

Ouvrir Vercel → projet SOCIALITY → Logs / Runtime Logs, rechercher `SOCIALITY_POSTS_GET_FAILED`, puis transmettre l'objet de log qui contient `reference`, `code`, `message`, `table` et `column`. La référence affichée dans la réponse HTTP permet de faire correspondre l'erreur au log.

## Limites de validation

Les vérifications locales de structure et de syntaxe sont incluses. Le ZIP n'a pas accès à la base Neon de production, aux variables d'environnement Vercel ni aux journaux réels ; l'exécution de la migration et le test fonctionnel doivent être confirmés après déploiement.
