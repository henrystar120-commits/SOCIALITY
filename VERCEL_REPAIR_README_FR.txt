SOCIALITY — CORRECTIF DE COMPATIBILITÉ VERCEL
============================================

Ce correctif porte uniquement sur les points de compatibilité confirmés dans le dépôt :

1. next.config.mjs
   - Retire output: 'export'. SOCIALITY utilise des Route Handlers et une authentification serveur ; il doit donc être déployé en application Next.js serveur, pas en export statique.

2. src/lib/server/sociality.js
   - Supprime l'import spécifique à Cloudflare Workers.
   - Utilise les variables d'environnement Node.js pour accéder à PostgreSQL/Neon :
     DATABASE_URL (prioritaire), NEON_DATABASE_URL, POSTGRES_URL ou HYPERDRIVE_CONNECTION_STRING.
   - Conserve les exports et fonctions utilisés par les routes d'authentification et les autres API.
   - Continue d'utiliser les tables existantes sociality_users et sociality_sessions. Aucune migration SQL n'est fournie ou requise par ce correctif.

3. src/app/api/health/route.js
   - Utilise le runtime Node.js et la même configuration de connexion Neon.
   - Retourne un état de santé sans exposer la chaîne de connexion ni les identifiants.

IMPORTANT
---------
- Ce correctif ne modifie pas page.js, auth-ui.jsx, auth.css ni les visuels de connexion.
- Il ne supprime, ne recrée et ne modifie aucune table Neon.
- Il ne change aucun mot de passe, compte ou donnée.
- Il ne contient aucune clé, aucun secret ni aucun fichier .env.

INSTALLATION GITHUB
-------------------
1. Extraire complètement ce ZIP sur l'ordinateur.
2. Dans le dépôt henrystar120-commits/SOCIALITY, branche main, choisir Add file > Upload files.
3. Glisser les fichiers extraits en conservant exactement leur arborescence :
   - next.config.mjs à la racine ;
   - src/lib/server/sociality.js ;
   - src/app/api/health/route.js.
4. Commit changes sur main.
5. Vérifier sur GitHub que ces trois fichiers ont bien été remplacés. Ne téléverser pas le ZIP comme un simple fichier dans le dépôt.

CONFIGURATION VERCEL
--------------------
Dans Vercel > Project > Settings > Environment Variables :
- DATABASE_URL doit contenir l'URL PostgreSQL de Neon, idéalement la connexion pooled (avec -pooler dans l'hôte si Neon l'affiche).
- Associer au minimum à Production (et Preview si les aperçus doivent fonctionner).
- Ne jamais copier cette valeur dans un chat, un ticket public ou un commit Git.
- Après modification des variables, redéployer le projet pour qu'elles soient prises en compte.

TESTS APRÈS DÉPLOIEMENT
-----------------------
1. Ouvrir l'URL publique Vercel : la page d'accueil doit charger.
2. Ouvrir /connexion : le formulaire doit s'afficher sans appeler la base pendant le rendu.
3. Ouvrir /api/health : réponse attendue si Neon est configuré :
   {"ok":true,"database":"connected","tables":{"users":true,"posts":true}}
4. Tester /api/auth/status : doit indiquer que les tables d'authentification sont prêtes.
5. Tester inscription/connexion seulement après confirmation de /api/health et /api/auth/status.

Si /api/health renvoie 503, ne pas réinitialiser Neon : vérifier uniquement DATABASE_URL et les variables d'environnement Vercel.
