# AUDIT — SOCIALITY V78 FULL UNIFIED RECOVERY

## Source de fusion
Base : `SOCIALITY-main (6).zip`. Superpositions appliquées dans l'ordre : V70.1 (hors ancien package.json), V73.1 (hors package.json), V74, V75, V76, puis V78. V77 est remplacée par V78, qui corrige les chemins du patch précédent.

La base fournie contient déjà les fichiers V70.1/V73.1 pertinents. Le correctif V70.1 exportant `identityBadgesForUser` est présent dans `src/lib/server/sociality.js`. Le `package.json` final provient de V76 afin de conserver les contrôles V74, V75 et V76.

## Correction de packaging V77
V77 plaçait les fichiers sous `SOCIALITY-main/src/...`. V78 est fusionnée sous les vrais chemins du dépôt : `src/app/page.js` et `src/lib/client/sociality-api.js`.

## Contrôles réellement exécutés pendant la préparation
- `package.json` : JSON valide.
- Cibles `node scripts/...` déclarées dans les scripts npm : toutes présentes.
- Fichiers passés à `node --check` : 173.
- Syntaxe Node réussie : 173.
- Fichiers JSX exclus du contrôle brut Node : 6 (Node ne parse pas JSX directement).
- Autres échecs de syntaxe : 0.
- Fichiers de patch livrés : 13.

Fichiers JSX exclus :
- `layout.js`
- `src/app/layout.js`
- `src/app/page.js`
- `src/app/connexion/page.js`
- `src/app/inscription/page.js`
- `src/app/admin/purge-publications/page.js`

## Limites importantes
Le build Next.js/Vercel n'a pas été exécuté dans cet environnement. Aucun accès réel à la base Neon, au stockage objet ou aux comptes de production n'a été utilisé. Les tests multi-comptes, les parcours fonctionnels, les appareils mobiles/ordinateurs et la stabilité sur 24–72 h restent à effectuer. Le correctif de démarrage libère l'écran d'attente si la restauration locale ou la vérification de session dépasse son délai ; il ne répare pas à lui seul une panne Neon, une route d'auth défectueuse ou des variables d'environnement manquantes.

## Fichiers livrés
- `package.json` — 6848 octets — SHA256 `d618033862f3adf7aaaff1c9de0d6f79e61f6da15025a3a930f984d550492887`
- `scripts/check-sociality-full-coverage-v76.mjs` — 3476 octets — SHA256 `c5f76945d2ddc8661fd783298fa7521b1afee1c2611a55e7e7098edf62c67c64`
- `scripts/check-sociality-hardening-v74.mjs` — 2166 octets — SHA256 `c4aa46fb90354335220cdc813fd940a0938bb3c7adc53e28807a7ab94b62e00e`
- `scripts/check-sociality-identity-badges-v73.mjs` — 2170 octets — SHA256 `0167c227681567fa85fe567d3a558e35472ce955e464354fcb8182a24f7f3e60`
- `scripts/check-sociality-release-integrity-v75.mjs` — 3255 octets — SHA256 `8167438d91c88535fea2ee37b615555951e4ac4fbe64165dad89de1383abf5f0`
- `scripts/smoke-sociality-production-v76.mjs` — 2478 octets — SHA256 `338d27c533e9dbc563739c8619f1a4c3c50ef5ec0d97f3906525f15ce3683196`
- `src/app/api/auth/login/route.js` — 3501 octets — SHA256 `e209547e2126a8e03b185506a145952df2de5135d7a3d87a8bfdefe56b1a551e`
- `src/app/api/posts/[id]/route.js` — 20293 octets — SHA256 `6ffe90eca5c96459364ad15c3c3448d1b60b935ecf76e8e656fcfc90e1af508c`
- `src/app/api/posts/route.js` — 22441 octets — SHA256 `98359835c897c37859a9e84a6c6d439b992bc65a2c27cb4928b19b9bfcdd95cc`
- `src/app/page.js` — 925444 octets — SHA256 `f4e33f37d80cd682e5275c1e7ee45471233032647c3de3641cef400bec4e437e`
- `src/lib/client/sociality-api.js` — 12432 octets — SHA256 `6bc21742d53dd6b8790ef5a3a45e3f3f86e4766763c18df0b4a15cee3ae8dcde`
- `src/lib/server/identity-badges.js` — 1915 octets — SHA256 `631e080b6b5192af3555ff58cc2dac4acaca8a20dec858e1bbe6099b4baf923b`
- `src/lib/server/sociality.js` — 7696 octets — SHA256 `725f7ff0869402279657f6160331feab158c53d5bcdc5fc2ee43e706148d0125`
