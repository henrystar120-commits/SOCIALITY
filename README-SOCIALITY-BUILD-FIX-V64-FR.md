# SOCIALITY V64 — correctif du build Vercel

## Cause révélée par le journal Vercel

Le build s'arrête dans `prebuild` au contrôle `SOCIALITY_BETA_V1_CHECK` avec :

`Action de publication réelle : élément manquant (await onPublish(exportFile).`

Ce contrôle vérifie que le composant Video Studio attend réellement le callback fourni par l'application avant de confirmer une publication. Le patch V63 précédent ne contenait pas le composant `src/app/video-studio-pro.jsx` : le fichier déjà présent dans le dépôt GitHub n'avait donc pas été remplacé.

V64 inclut explicitement le composant Video Studio avec l'appel `await onPublish(exportFile, ...)`. Le résultat n'est annoncé comme publié qu'après le retour serveur positif contenant un identifiant de publication.

## Deuxième problème préventivement corrigé

Le contrôle V62 référence `src/app/api/health/feed/route.js`, mais cette route n'était pas incluse dans le ZIP V62. Sans elle, le build aurait échoué à l'étape V62 après le passage du contrôle V1.

V64 ajoute cette route de diagnostic. Elle :

- utilise Neon via le client PostgreSQL existant ;
- vérifie les relations et colonnes utilisées par l'accueil et les Réels ;
- réserve les détails du schéma aux comptes administrateurs ;
- répond avec `ready`, `missingRelations` et `missingColumns` ;
- ne crée pas de données fictives et ne modifie aucune publication.

## Fichiers à téléverser dans GitHub

Téléverser les fichiers du ZIP à la racine du dépôt `SOCIALITY`, en conservant exactement les chemins :

- `package.json`
- `src/app/video-studio-pro.jsx`
- `src/app/api/health/feed/route.js`
- `scripts/check-sociality-build-repair-v64.mjs`

Le `package.json` ajoute le contrôle V64 à `prebuild` et `check:sociality`. Aucune dépendance supplémentaire n'est ajoutée ; `package-lock.json` n'a pas besoin d'être modifié pour une modification de scripts uniquement.

## Neon et Vercel

- **Aucune migration SQL V64 n'est requise.** Les migrations V56/V57/V62 restent inchangées.
- Après le commit GitHub, vérifier sur Vercel que `SOCIALITY_BETA_V1_CHECK`, `SOCIALITY_FEED_SYNC_V62_CHECK`, `SOCIALITY_STORAGE_CONFIRM_V63_CHECK` et `SOCIALITY_BUILD_REPAIR_V64_CHECK` passent.
- Une fois le déploiement `Ready`, un administrateur connecté peut ouvrir `/api/health/feed` pour consulter l'état du schéma. Sans session admin, la route renvoie 401 ou 403.

## Tests effectués dans l'environnement de préparation

- Contrôle V1 : réussi.
- Contrôles V62 : 31/31 réussis.
- Contrôles V63 : 10/10 réussis.
- Contrôle V64 : 8/8 réussis.
- Tous les contrôles `prebuild` de V40 à V64 présents dans ce snapshot : réussis.
- Syntaxe JavaScript de la nouvelle route et du nouveau script : vérifiée.

Le build Next.js complet n'a pas été exécuté dans cet environnement (les dépendances du projet ne sont pas installées ici). Le résultat final doit donc encore être confirmé par le prochain déploiement Vercel.
