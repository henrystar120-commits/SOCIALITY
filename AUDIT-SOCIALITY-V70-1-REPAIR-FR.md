# Audit de réparation SOCIALITY V70.1

## Résumé

Le correctif traite deux causes plausibles des messages de l'utilisateur : la lecture de session dépendait de colonnes utilisateur facultatives et le diagnostic Discover ne séparait pas assez clairement le schéma de base des dépendances apportées par d'autres migrations.

## Modifications

| Domaine | Modification | Validation locale |
|---|---|---|
| Session | Lecture JSON du profil pour éviter les références SQL à des colonnes facultatives | Contrôle statique réussi |
| Badges | Chargement isolé et tolérance à l'absence de table/colonnes de badges | Contrôle statique réussi |
| Login | Recherche par pseudo/e-mail sur JSON utilisateur, sans supposer que toutes les colonnes facultatives existent | Contrôle statique réussi |
| Auth status | Diagnostic public des colonnes indispensables à la session et au hash de mot de passe | Contrôle statique réussi |
| Discover | Diagnostic en lecture seule avec liste distincte des tables/colonnes nécessaires | Contrôle statique réussi |
| V35 | Registre de migration TEXT dédié, sans écriture dans l'ancien ledger potentiellement entier | Contrôle statique réussi |
| Neon | Script interactif de migration et de vérification des quatre tables métier | Contrôle statique réussi |

## Périmètre des tables Discover

- `sociality_posts`
- `sociality_reactions`
- `sociality_comments`
- `sociality_follows`

Le diagnostic contrôle aussi les champs exploités par Discover et les dépendances de confidentialité/badges. V35 ne fabrique pas les quatre tables métier de base.

## Tests réellement réalisés

- 12 contrôles statiques ciblés réussis.
- Syntaxe JavaScript à contrôler avec `node --check` dans la procédure de livraison.
- Analyse/compilation Next.js complète non exécutée dans cet environnement, car les dépendances du dépôt ne sont pas installées ici.
- Connexion Neon non disponible dans cet environnement : aucune migration réelle n'a été exécutée et aucune table distante n'est déclarée vérifiée.

## Risques / limites restants

- L'exécution SQL réelle dépend de la chaîne `DATABASE_URL` configurée localement pour la branche Neon de production.
- Si les quatre tables métier ou leurs colonnes manquent, il faut retrouver la migration de base qui les crée. V35 n'est pas cette migration.
- Si les tables de confidentialité/badges ou la colonne `is_private` manquent, appliquer les migrations existantes correspondantes après avoir vérifié leur état dans Neon.
- Après déploiement, confirmer avec `/api/health/schema`, `/api/auth/status`, `/api/auth/me` et `/api/discover`.
