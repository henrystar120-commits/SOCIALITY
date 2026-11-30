SOCIALITY — correctif PostgreSQL Neon / pg.Pool

CAUSE EXACTE DU BUILD FAIL
Le contrôle scripts/check-vercel-runtime.mjs de la révision 38a8c59 exige `new pg.Pool(...)`. Le helper src/lib/server/sociality.js utilisait encore `new pg.Client(...)`, avec ouverture/fermeture d'une connexion à chaque requête. Le dépôt GitHub et le clonage Vercel fonctionnent : le build s'arrête sur ce contrôle de prébuild.

INSTALLATION
1. Extraire cette archive.
2. Dans GitHub, ouvrir le dépôt SOCIALITY sur la branche main.
3. Add file → Upload files.
4. Remplacer le fichier à ce chemin exact : src/lib/server/sociality.js
5. Commit changes.

CE QUE LE FICHIER CHANGE
- Remplace le client jetable pg.Client par un pool pg.Pool réutilisé dans une instance Node.js Vercel chaude.
- Utilise DATABASE_URL en priorité, avec NEON_DATABASE_URL et POSTGRES_URL comme alias de compatibilité.
- Supprime toute dépendance au nom d'environnement HYPERDRIVE_CONNECTION_STRING.
- Conserve les helpers de session, les cookies, le format JSON et les fonctions importées par les routes existantes.
- Libère chaque client emprunté au pool et tente un ROLLBACK avant libération si une opération échoue.
- Ne contient aucune migration SQL et ne modifie/supprime aucune donnée Neon.

VARIABLES
DATABASE_URL doit déjà être configurée dans Vercel pour Production (et Preview/Development si ces environnements sont utilisés). Utiliser de préférence la chaîne de connexion Neon avec pooling fournie par Neon. Ne pas envoyer la valeur à qui que ce soit.

IMPORTANT
Ce patch corrige précisément le contrôle `pg.Pool` visible dans le log. Il ne prétend pas encore terminer l'intégration de Neon Object Storage : la source actuellement déployée contient encore l'adaptateur R2 dans src/lib/server/sociality-media.js. Ce chantier doit être traité séparément avec les identifiants de bucket Neon Object Storage configurés dans Vercel.
