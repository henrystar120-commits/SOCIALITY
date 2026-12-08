# Notes de livraison — SOCIALITY V1 complète

## Base de travail
- `Sociality-v1-Clean-Foundation.zip` : architecture propre conservée.
- `SOCIALITY-main (8).zip` : référence consultée pour les comportements sociaux existants et l'intégration Neon Object Storage. Le schéma V1 n'a pas été mélangé avec les tables propriétaires `sociality_*` de l'ancien projet. Les données V107 ne sont pas migrées automatiquement : utiliser une base/branche Neon dédiée pour la V1 tant qu’un import explicite n’a pas été préparé.

## Ajouts
- API de publication, fil, réactions, commentaires, sauvegarde, partage.
- API de stories et de vues.
- API conversations et messages privés/groupes ; l’interface V1 expose actuellement les conversations privées.
- API notifications et préférences.
- Upload Neon Object Storage avec URL présignée, finalisation, vérification taille/MIME/signature et route de lecture authentifiée.
- Abonnements, demandes de suivi, recherche, profils et blocage.
- Signalements, gestion des utilisateurs, modération et journal d'administration.
- Interface connectée avec composants indépendants, feed, stories, composer, messagerie et centre d'administration.
- Migration SQL 002 et script de migration.
- Correction des chemins d'import erronés des endpoints d'authentification de la fondation et ajout du contrôle d’origine sur connexion, inscription et déconnexion.

## Contrôles effectués
- Syntaxe Node.js vérifiée pour les route handlers et modules serveur.
- Parsing/transpilation de tous les fichiers JS/JSX vérifié.
- Résolution des imports relatifs vérifiée.
- Contrôle de présence `scripts/check-sociality-v1.mjs` ajouté.

## Contrôles non exécutés
Le téléchargement npm a échoué dans l'environnement de préparation (résolution DNS `EAI_AGAIN` vers registry.npmjs.org). Par conséquent, `npm install`, `next build` et un test d'intégration réel avec Neon/Object Storage n'ont pas pu être exécutés ici. Le projet contient les scripts nécessaires pour les exécuter après installation dans ton environnement.


## Correctif du build Vercel

Le `package.json` V1 précédent ne déclarait pas toutes les dépendances des modules de serveur historiques encore présents dans le dépôt SOCIALITY. Les quatre résolutions de modules signalées par Vercel sont corrigées en déclarant `@noble/hashes` et `files-sdk` directement. La version Node est fixée à `22.x` pour empêcher le saut automatique vers Node 26. Le projet conserve Next.js 16 / React 19 de l’archive principale. Le PostCSS et le CSS sont harmonisés avec Tailwind 4.

**Lockfile :** ne pas supprimer ni remplacer le `package-lock.json` principal pendant l’application du patch. Le déploiement courant utilise `npm install`, qui réconcilie automatiquement le lockfile avec le nouveau `package.json`.

**Limite de vérification :** l’installation npm complète et le build Vercel distant n’ont pas pu être exécutés dans cet environnement (résolution réseau npm indisponible). Le contrôle statique de livraison est inclus dans `prebuild`.
