SOCIALITY — CORRECTIF VERCEL / NEON / CLOUDFLARE R2
===================================================

CAUSE IMMÉDIATE CONFIRMÉE
-------------------------
Le log fourni indique précisément que Vercel ne peut pas résoudre :

  import { env } from "cloudflare:workers";

Le module `src/lib/server/sociality-media.js` est chargé par la route
`/api/admin/media/migrate-legacy`. `cloudflare:workers` est un module virtuel
du runtime Cloudflare Workers, pas un module Node.js fourni à `next build`
sur Vercel.

L'audit des anciens fichiers SOCIALITY montre deux autres utilisations du même
runtime Cloudflare :
- `src/lib/server/sociality.js` utilisait `env.HYPERDRIVE.connectionString` ;
- `src/app/api/health/route.js` importait également `cloudflare:workers`.

Un correctif limité au premier fichier aurait donc déplacé l'échec vers un
autre import. Ce patch traite ces trois dépendances.

FICHIERS INCLUS
---------------
1. `src/lib/server/sociality-media.js`
   Remplace le binding R2 Cloudflare Workers par l'API S3 compatible de R2,
   signée AWS Signature Version 4 depuis Node.js. Aucun import `cloudflare:*`
   ni nouvelle dépendance npm. Les fonctions consommées par les routes V35
   restent disponibles.

2. `src/lib/server/sociality.js`
   Conserve l'authentification, le hachage des mots de passe et les sessions
   de la version V6, mais remplace la lecture du binding HYPERDRIVE par une
   URL PostgreSQL fournie au runtime Node.js via process.env.

3. `src/app/api/health/route.js`
   Remplace l'accès direct à `cloudflare:workers` par le helper PostgreSQL
   SOCIALITY partagé. Le diagnostic n'affiche aucun secret.

4. `next.config.mjs`
   Supprime `output: 'export'`. En mode export statique, Next.js ne peut pas
   exécuter les Route Handlers qui utilisent les requêtes entrantes, cookies,
   POST/DELETE/PATCH et données dynamiques. SOCIALITY a besoin d'un serveur
   Next.js Node.js sur Vercel.

CONFIGURATION VERCEL REQUISE
----------------------------
Dans Vercel → Project → Settings → Environment Variables, configure :

NEON :
- DATABASE_URL : chaîne de connexion PostgreSQL Neon complète.
  Utiliser la chaîne Neon fournie par le projet, avec SSL activé (`sslmode=require`
  si ce paramètre est absent du lien fourni).
- À défaut de DATABASE_URL, les alias suivants sont aussi acceptés :
  NEON_DATABASE_URL, POSTGRES_URL, POSTGRES_URL_NON_POOLING,
  DATABASE_URL_UNPOOLED ou HYPERDRIVE_CONNECTION_STRING.

CLOUDFLARE R2 :
- R2_ACCOUNT_ID : identifiant du compte Cloudflare.
- R2_ACCESS_KEY_ID : access key S3 R2.
- R2_SECRET_ACCESS_KEY : secret key S3 R2.
- R2_BUCKET_NAME : nom du bucket privé (par exemple `sociality-media`).
- R2_ENDPOINT : facultatif ; par défaut `https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com`.

Pour le token R2, accorde uniquement Object Read et Object Write sur le bucket
SOCIALITY concerné. Les quatre valeurs R2 et DATABASE_URL sont des secrets :
ne les mets jamais dans GitHub, le ZIP, le code client ou les captures publiques.
Ajoute-les à Production, et à Preview si tu utilises les déploiements Preview.
Après leur modification, redéploie Vercel.

INSTALLATION GITHUB
-------------------
Extraire le ZIP et téléverser les chemins avec GitHub → Add file → Upload files
→ Commit changes. Il s'agit de remplacements de fichiers, pas d'un nouveau
projet. Ne supprime pas les autres fichiers.

NEON / MIGRATION V35
--------------------
Ce correctif ne modifie aucun SQL et ne crée pas de migration concurrente.
Il ne nécessite pas de relancer V35. Il change uniquement la manière dont
l'application Node.js obtient la connexion Neon et écrit/lit les objets R2.

APRÈS DÉPLOIEMENT
-----------------
1. Ouvre `/api/health` : il doit renvoyer `ok: true` et confirmer les tables
   `sociality_users` et `sociality_posts`.
2. Connecte-toi avec le compte admin et ouvre `/api/health/social-features`.
   Ce second diagnostic doit confirmer la connexion Neon, le schéma V35 et
   le test R2 PUT/GET/DELETE.
3. Teste un avatar puis vérifie qu'il reste visible après actualisation et
   reconnexion. Ensuite teste une publication média et une Story.

PORTÉE ET LIMITES DES TESTS
---------------------------
Les quatre fichiers ont été vérifiés syntaxiquement. Les tests statiques
vérifient qu'aucun import cloudflare:workers ne subsiste dans ces modules,
que les interfaces média attendues sont présentes et que l'export statique
est désactivé.

Le dépôt complet, les variables secrètes Vercel et le bucket R2 réel ne sont
pas accessibles depuis cette session. Je ne peux donc pas prétendre que le
build Vercel, la connexion Neon ou les uploads réels ont déjà réussi.
Le prochain déploiement est le test de compilation réel. Une erreur suivante
sera traitée à partir du nouveau log, sans relancer la migration V35.
