SOCIALITY — PACK DE STABILISATION VERCEL
========================================

CE QUE CONTIENT CE PACK
-----------------------
- next.config.mjs : conserve le rendu Next.js serveur et externalise pg.
- package.json : ajoute le contrôle prebuild et met à jour ESLint.
- vercel.json : force une installation npm propre et retire les variables npm cache-dir inconnues.
- scripts/check-vercel-runtime.mjs : vérifie les imports Cloudflare, configure les routes API en Node.js et contrôle Neon/Next.js avant chaque build.
- src/lib/server/sociality.js : pool PostgreSQL Neon réutilisable, sans Hyperdrive.
- src/app/api/health/route.js : diagnostic Neon sans exposer de secret.
- src/app/auth-ui.jsx + src/app/auth.css + public/auth/choice-*.jpg : les 3 choix Homme/Femme/Non précisé utilisent les visuels fournis comme fonds de cartes.

CAUSE TECHNIQUE CORRIGÉE
-----------------------
SOCIALITY utilise des Route Handlers dynamiques pour l'inscription, la connexion et la session. Le mode Next.js `output: "export"` produit un site statique et ne peut pas héberger les fonctions serveur/API dont SOCIALITY dépend. Le projet doit être compilé comme application Next.js serveur sur Vercel.

NEON / ENVIRONMENT VARIABLES
----------------------------
Dans Vercel > Project SOCIALITY > Settings > Environment Variables :
- Nom : DATABASE_URL
- Valeur : URL PostgreSQL de Neon (de préférence l'URL pooled de Neon).
- Coche Production et Preview si tu testes aussi les previews.

Ne place jamais cette URL dans un fichier public ou dans GitHub. Elle contient un secret d'accès.
Aucune migration SQL destructive, suppression de table, réinitialisation de base ou modification de mot de passe n'est incluse.

INSTALLATION GITHUB
-------------------
1. Extraire le ZIP.
2. Ouvrir le dépôt henrystar120-commits/SOCIALITY, branche main.
3. Add file > Upload files.
4. Déposer tous les fichiers extraits en conservant leur arborescence (src/, public/, scripts/, fichiers racine).
5. Commit changes une seule fois.
6. Laisser Vercel installer et construire la version automatiquement.

URLS VERCEL IMPORTANTES
-----------------------
Utiliser le domaine de production affiché comme Current dans Vercel > Settings > Domains. Dans les captures transmises, `sociality-drab.vercel.app` est présenté comme domaine de production.
Les URL avec identifiant de déploiement ou de branche (par ex. `sociality-3tho29dfy-f-and-t.vercel.app` et `sociality-git-main-f-and-t.vercel.app`) sont des URLs de déploiement/preview. Elles peuvent être protégées par Vercel Authentication et rediriger vers la page SSO. Ce n'est pas une panne corrigeable par un ZIP. Pour une vérification publique, utiliser le domaine de production. Si les previews doivent être publiques, modifier Deployment Protection dans le tableau de bord Vercel, en sachant que cela rend les aperçus accessibles aux personnes qui possèdent le lien.

TESTS APRES DEPLOIEMENT
-----------------------
A. Ouvrir https://VOTRE-DOMAINE-PRODUCTION/api/health
   - 200 + {"ok":true,"database":"connected",...} : Neon répond et les tables centrales sont présentes.
   - 503 + DATABASE_URL_NOT_CONFIGURED : ajouter DATABASE_URL dans les variables Production de Vercel.
   - 503 + DATABASE_UNAVAILABLE : vérifier l'URL Neon, le mot de passe, la région et l'accès réseau. Ne pas recréer la base.
B. Ouvrir /connexion puis tester d'abord la connexion avec un compte existant.
C. Vérifier ensuite /api/auth/me et la page d'accueil après connexion.
D. Tester inscription avec un compte de test seulement, afin de ne pas multiplier les comptes inutiles.

AVERTISSEMENTS NPM
------------------
- `Unknown env config "cache-dir"` : vercel.json retire les variantes courantes de cette variable pour les commandes npm. Si le warning persiste, supprimer `npm_config_cache_dir`, `npm_config_cache-dir` ou `NPM_CONFIG_CACHE_DIR` dans les variables d'environnement du projet Vercel.
- `eslint@9.39.5 deprecated` : package.json demande maintenant ESLint 10.16.0. `eslint-config-next` 16.4.6 accepte ESLint >=9. `npm install` est utilisé par Vercel pour actualiser le package-lock en fonction de package.json.

LIMITES DE VALIDATION
---------------------
Le pack a fait l'objet de contrôles locaux de syntaxe JavaScript, de JSON, des imports, du script prebuild et de l'intégrité ZIP. Le build distant Vercel et les tests de base de données ne peuvent être confirmés qu'après le commit et le déploiement, avec DATABASE_URL configurée.

SÉCURITÉ / SECOURS
------------------
Ne supprimer ni le Worker Cloudflare existant, ni la base Neon, ni aucune table avant que l'application Vercel ait été testée de bout en bout. Le Worker reste un secours jusqu'à validation.
