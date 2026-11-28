SOCIALITY — PACK DE RÉPARATION VERCEL / NODE.JS
================================================

BUT
---
Ce pack retire les dépendances Cloudflare du chemin d'exécution Next.js et
fait fonctionner les API PostgreSQL sur le runtime Node.js de Vercel.
Il conserve Neon et le schéma PostgreSQL existant. Il ne contient aucune
migration SQL et ne supprime aucune table, aucun compte ni aucune publication.

FICHIERS MODIFIÉS / AJOUTÉS
---------------------------
- next.config.mjs : désactive l'export statique, conserve le build Next.js,
  externalise pg et évite la mise en cache des API.
- vercel.json : déclare explicitement le framework Next.js et les commandes.
- .vercelignore : exclut les fichiers de déploiement Cloudflare/Android hérités.
- package.json : garde Next.js comme seule chaîne dev/build/start et ajoute
  check:vercel. Les versions de dépendances existantes sont conservées.
- src/lib/server/sociality.js : remplace env.HYPERDRIVE par process.env,
  crée un pool pg réutilisable et libère toujours chaque client.
- src/app/api/health/route.js : diagnostic PostgreSQL sans import Cloudflare.
- routes auth, posts, stories et conversations : runtime Node.js explicite.
- scripts/check-vercel-runtime.mjs : recherche les restes d'imports Cloudflare
  et vérifie la configuration server-side.
- .github/workflows/vercel-build-check.yml : contrôle automatisé du build.
- .env.example : exemple sans secret de DATABASE_URL.

AVANT DE COMMIT
---------------
1. Extraire le ZIP à la racine du dépôt SOCIALITY.
2. Dans GitHub, Add file > Upload files.
3. Envoyer les fichiers en respectant les dossiers et sous-dossiers.
4. Remplacer les fichiers existants quand GitHub le demande.
5. Commit sur la branche main.

CONFIGURATION VERCEL
--------------------
Dans Vercel > Project > Settings > Environment Variables :
- DATABASE_URL = URL PostgreSQL poolée du projet Neon existant.
- PG_POOL_MAX = 3 (facultatif).
Ajouter DATABASE_URL aux environnements Production, Preview et Development
selon les environnements utilisés. Ne pas coller cette valeur dans GitHub,
ce README, le code source ou une conversation.

IMPORTANT : garder la même base Neon et la même branche de données. Ne pas
créer de nouvelle base, ne pas supprimer de tables et ne pas exécuter de
migration destructive. Utiliser de préférence l'URL de connexion avec pooler
fournie par Neon.

APRÈS COMMIT
------------
1. Laisser Vercel terminer le build.
2. Ouvrir /api/health sur le domaine de production.
   - ok:true et schemaReady:true : connexion Neon + tables minimales détectées.
   - DATABASE_URL_NOT_CONFIGURED : variable manquante dans l'environnement.
   - database unavailable : vérifier la valeur de DATABASE_URL et le réseau.
3. Tester /connexion, /inscription, puis les APIs login/me/logout.
4. Créer un compte de test uniquement après validation de /api/health.
5. Garder l'ancien Worker Cloudflare en secours jusqu'à validation complète.

CE QUI N'EST PAS FAIT AUTOMATIQUEMENT
------------------------------------
- Aucun accès à votre compte Vercel, Neon ou GitHub n'est réalisé par ce ZIP.
- Aucun secret, domaine, réglage de compte ou base Neon n'est modifié.
- Les fonctions médias, stockage, e-mail, notifications et WebSocket ne sont
  pas migrées par ce pack si elles utilisent des services Cloudflare séparés.
- Les fichiers d'interface ne sont pas remplacés : les écrans de connexion,
  les choix de thème et le design existant sont volontairement préservés.

VALIDATION LOCALE
-----------------
Après extraction dans le dépôt :
  npm ci
  npm run check:vercel
  npm run build

Un contrôle statique réussi n'est pas une preuve que les variables Vercel,
les données Neon ou toutes les fonctions produit sont opérationnelles.
