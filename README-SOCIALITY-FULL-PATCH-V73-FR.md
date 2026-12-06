# SOCIALITY — FULL PATCH V73 (V72 + V73)

Cette archive est une livraison cumulative : **V72 est bien incluse dans V73**.
Elle réunit la refonte mobile unifiée et la réparation du build/login, avec les
scripts de contrôle reliés à `prebuild` et `check:sociality`.

## Base ciblée

Dépôt GitHub : `henrystar120-commits/SOCIALITY`  
Commit contrôlé dans le journal Vercel : `b3db1dd`  
Environnement Node déclaré par le projet : `22.x`.

Le correctif est destiné à être extrait **à la racine du dépôt SOCIALITY**.
Les chemins dans l'archive sont déjà relatifs à la racine : il ne faut pas
conserver de dossier parent `SOCIALITY-FULL-PATCH-V73` lors de l'extraction.

## Ce que contient V72

- `src/app/layout.js` charge la barre supérieure et les feuilles Mobile Native V1/V2 puis le correctif unifié V72.
- `src/app/sociality-topbar-v70-refresh.css`
- `src/app/sociality-mobile-native-v1.css`
- `src/app/sociality-mobile-native-v2.css`
- `src/app/sociality-mobile-unified-v72.css`
- `scripts/check-sociality-mobile-unified-v72.mjs`

Sur téléphone, V72 masque le groupe de destinations mobile parallèle et réutilise
les quatre destinations du dock PC, autour du bouton central Créer : Accueil,
Réels, Créer, Messages, Profil. Les dimensions, libellés et espacements sont
adaptés aux petits écrans. Le menu principal utilise une grille 2 × 2 sur
smartphone. La présentation PC reste ciblée par les règles responsive existantes.

Le `page.js` du commit `b3db1dd` contient déjà les groupes desktop/mobile
(`sociality-desktop-dock-item` et `sociality-mobile-dock-item`) et le mode
`data-mobile-layout="native-v2"`. Il n'est donc pas remplacé par cette archive ;
V72 agit par ses feuilles responsive et son layout.

## Ce que contient V73

- `src/app/api/auth/login/route.js` importe `identityBadgesForUser` depuis un
  module qui l'exporte réellement, au lieu de l'importer depuis
  `src/lib/server/sociality.js` où l'export manquait.
- `src/lib/server/identity-badges.js` récupère les badges d'identité publics,
  filtre les clés reconnues et ignore proprement une table/colonne facultative
  absente (`42P01` / `42703`) afin que cette métadonnée n'empêche pas la connexion.
- `scripts/check-sociality-identity-badges-v73.mjs` vérifie le module et son
  raccordement à la route de connexion.

Aucune migration SQL ni modification des données Neon n'est incluse.
Aucune dépendance n'est ajoutée ou mise à jour.

## Intégration

1. Fais un commit de sauvegarde de l'état actuel de `main`.
2. Extrais le contenu de l'archive à la racine du dépôt `SOCIALITY` et accepte le remplacement des fichiers fournis.
3. Vérifie que `package.json` a bien été remplacé : les deux nouveaux contrôles V72 et V73 sont ajoutés à `prebuild` et `check:sociality`.
4. Commit et pousse les changements sur GitHub.
5. Laisse Vercel lancer le build. Ne change pas la version Node du projet pour ce correctif : le `package.json` conserve `22.x`.

## Contrôles locaux

```powershell
npm.cmd run check:mobile:unified:v72
npm.cmd run check:identity-badges:v73
npm.cmd run check:sociality
npm.cmd run build
```

Le build complet Vercel doit encore être observé après intégration. Les contrôles
statiques ne remplacent pas les essais sur un téléphone physique, ni les tests
réels de suivi, messagerie ou stockage connecté à Neon.

## Correctif complémentaire après le journal Vercel MODULE_NOT_FOUND

Le ZIP du dépôt présentait le contrôle V73 à la racine, alors que `package.json`
l'exécute depuis `scripts/`. Cette livraison contient explicitement le fichier
à `scripts/check-sociality-identity-badges-v73.mjs`. Extraire le contenu à la
racine du dépôt en conservant le dossier `scripts` ; ne pas téléverser seulement
le contenu du dossier `scripts` à la racine.
