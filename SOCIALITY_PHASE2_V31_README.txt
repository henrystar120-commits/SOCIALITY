SOCIALITY V31 — PHASE 2 : DEEP PERSONALIZATION & PROFILES

CONTENU DU PATCH
- Remplacement des illustrations vectorielles de l'écran d'authentification par trois fichiers JPG photoréalistes intégrés dans /public/auth/.
- API serveur de téléversement, de lecture et de suppression des photos de profil et des bannières.
- Validation du type MIME, de la signature binaire et de la taille des images.
- Stockage binaire séparé des colonnes JSON de profil.
- Enregistrement serveur des liens HTTPS publics et de la présentation du profil.
- Recadrage horizontal/vertical et zoom de la photo de profil et de la bannière, sauvegardés dans profile_customization et dans les préférences synchronisées.
- Affichage des bannières, des liens et de la présentation sur les profils publics.
- Clarification du statut de synchronisation dans Deep Personalization.

PRÉREQUIS
Ce patch est incrémental. Il suppose que les fichiers et migrations des versions V27, V29 et V30 sont déjà intégrés au dépôt SOCIALITY, notamment les API de session, les préférences et le helper src/lib/server/sociality.js.

MIGRATION NEON OBLIGATOIRE
1. Ouvrir Neon > SQL Editor.
2. Exécuter migrations/20261129_sociality_profile_media_v31.sql.
3. Vérifier que la migration se termine sans erreur.
4. Déployer ensuite les fichiers du ZIP.

INSTALLATION GITHUB
1. Extraire le ZIP à la racine du dépôt SOCIALITY.
2. GitHub > SOCIALITY > branche main > Add file > Upload files.
3. Déposer les fichiers en conservant exactement leur arborescence.
4. Commit changes. Vercel déclenchera le déploiement.

LIMITES À CONNAÎTRE
- La livraison ne remplace pas le dépôt complet et ne contient pas node_modules, .git, secrets ou le helper serveur existant.
- Les photos d'avatar sont limitées à 2 Mo et les bannières à 5 Mo.
- Les fichiers de profil sont stockés dans une table BYTEA PostgreSQL séparée des préférences JSON. C'est une solution bornée pour la bêta ; avant une ouverture internationale à grande échelle, il faudra migrer ces médias vers un stockage objet/CDN (par exemple le stockage déjà retenu par l'équipe), sans exposer les médias privés.
- Les trois images d'authentification sont des fichiers JPG photoréalistes créés pour les ambiances SOCIALITY ; elles ne sont pas des photographies documentaires.
- L'interface de recadrage applique position et zoom (pas encore un outil de recadrage pixel par pixel avec export d'une nouvelle image).
- Les sections avancées, collections et stories à la une sont partiellement préparées côté données, mais leur éditeur complet et toutes leurs interactions restent à terminer.

TESTS EFFECTUÉS DANS L'ENVIRONNEMENT DE PRÉPARATION
- Parsing JavaScript/JSX des fichiers du patch.
- Parsing PostCSS de auth.css.
- Vérification des signatures JPEG, dimensions et tailles des trois assets.
- Vérification statique des routes et de la migration.

NON EXÉCUTÉS
- Build Next.js complet : le dépôt complet et src/lib/server/sociality.js n'étaient pas présents dans l'environnement de préparation.
- Requêtes réelles à Neon, tests de téléversement en production, test multi-comptes et validation navigateur.
Ces tests restent nécessaires après le déploiement sur le vrai dépôt.
