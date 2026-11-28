SOCIALITY — PATCH VERCEL + DESIGN FORLAN
========================================

CONTENU
- src/app/page.js : conserve l'application complète du snapshot source, ajoute le contrôle de session corrigé (l'ancien composant utilisait une variable `children` inexistante après authentification), un timeout de session, un bouton de déconnexion, la mémorisation de la palette expressive d'ALGO, et les nouveaux thèmes Blush Atelier / Teal Glass.
- src/app/auth-ui.jsx : restaure le véritable logo-couronne SOCIALITY et conserve le choix Homme / Femme / Non précisé; ajoute des cibles réelles pour About / Services / Contact.
- src/app/auth.css : styles du logo et des sections d'information.
- src/app/layout.js : métadonnées SOCIALITY et chargement des feuilles de styles.
- src/app/sociality-design-refresh.css : retouches uniquement visuelles (surface rose/blanc, dock glass teal, palette ALGO, écran de contrôle de session).
- public/sociality-mark.png et public/auth/* : logo + fonds d'authentification fournis.

INSTALLATION GITHUB
1. Extraire l'archive.
2. Dans le dépôt SOCIALITY, branche main, choisir Add file > Upload files.
3. Glisser les fichiers extraits en conservant l'arborescence des dossiers.
4. Commit changes sur main.

VERCEL
- Conserver le domaine de production sociality-drab.vercel.app relié au dernier déploiement Production dans Project > Settings > Domains.
- Les URL de Preview qui redirigent vers /sso-api sont protégées par Deployment Protection. C'est un réglage de Vercel (Settings > Deployment Protection), pas une panne de code et pas quelque chose qu'un ZIP peut modifier.
- DATABASE_URL doit être renseignée dans Vercel > Settings > Environment Variables pour Production et Preview. Ne pas copier sa valeur dans un dépôt public.

DONNÉES
Aucune migration SQL, suppression de table, réinitialisation de base, modification de compte ni suppression du Worker Cloudflare n'est incluse. Neon reste la base de données. Garder Cloudflare en secours jusqu'à la validation complète sur Vercel.

VALIDATION
Le contrôle statique par TypeScript est exécuté sur les fichiers JSX/JSX et la structure de l'archive. Un build Next.js complet et les tests de session réels doivent être confirmés par Vercel après le commit; ils ne peuvent pas être exécutés ici faute de dépendances Next.js installées et d'accès réseau au dépôt distant.
