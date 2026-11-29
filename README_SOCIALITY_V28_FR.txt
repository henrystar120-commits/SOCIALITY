SOCIALITY V28 — AUTHENTIFICATION & ACCÈS AUX PARAMÈTRES
======================================================

OBJECTIF
--------
Cette livraison améliore en priorité l'expérience de connexion/inscription et
rend les paramètres plus faciles à trouver. Elle ne prétend pas terminer tous
les chantiers du plan GLOBAL SOCIALITY.

CE QUI CHANGE
-------------
1. ÉCRANS DE CONNEXION ET D'INSCRIPTION
   - Remplacement du principe « grande image floutée en arrière-plan » par une
     composition graphique créée directement dans l'interface.
   - Trois directions artistiques : Cyberpunk, Lumière dorée et Forêt bleue.
   - Chaque scène comprend une illustration SVG composée pour SOCIALITY, des
     éléments de profondeur, des panneaux éditoriaux et des détails graphiques.
   - Les formulaires existants sont conservés dans leur AuthShell ; les actions
     et routes de connexion/inscription ne sont pas réécrites par ce patch.
   - Les variantes de surface du formulaire sont adaptées à chaque ambiance.
   - Mise en page responsive, notamment sur petits écrans.
   - Le choix d'ambiance est indépendant du genre de la personne et reste stocké
     localement comme préférence visuelle de l'écran d'authentification.
   - Aucune image /auth/scene-*.jpg ou /auth/choice-*.jpg n'est requise.

2. ACCÈS DIRECT AUX PARAMÈTRES
   - Ajout d'une icône Paramètres dans la barre supérieure principale.
   - Le bouton ouvre directement la page Paramètres, sur ordinateur et mobile.
   - Les commandes existantes « Changer de compte » et « Se déconnecter » restent
     dans la section « Session du compte » des Paramètres.

FICHIERS DU PATCH
-----------------
- src/app/auth-ui.jsx
- src/app/auth.css
- src/app/page.js
- scripts/check-auth-v28.mjs
- README_SOCIALITY_V28_FR.txt

INSTALLATION GITHUB
-------------------
1. Extraire l'archive à la racine du dépôt SOCIALITY.
2. GitHub → dépôt SOCIALITY → branche main.
3. Add file → Upload files.
4. Déposer les fichiers en conservant exactement leur arborescence.
5. Commit changes.
6. Vérifier le nouveau déploiement Vercel.

Le patch suppose que les évolutions V27 déjà livrées sont présentes dans le
projet : src/app/page.js fourni ici conserve la base fonctionnelle connue de V27.
Ne téléverser ce fichier que si le dépôt correspond bien à cette base ; si des
modifications plus récentes ont été faites directement sur GitHub, les fusionner
avant de remplacer page.js.

VÉRIFICATIONS EFFECTUÉES DANS L'ENVIRONNEMENT DE PRÉPARATION
-----------------------------------------------------------
- Parsing JSX/JavaScript de auth-ui.jsx : 0 diagnostic TypeScript.
- Parsing JSX/JavaScript de page.js : 0 diagnostic TypeScript.
- Équilibrage des accolades CSS : OK.
- Contrôle statique dédié check-auth-v28.mjs : OK.
- Références vers des images de fond externes : supprimées de AuthShell.
- Icône settings : nom vérifié dans le composant Icon du projet fourni.

NON VÉRIFIÉ
-----------
- Build Next.js complet : non exécuté, car la copie source disponible ne contient
  pas le dépôt intégral, les routes d'authentification complètes ni tous les modules
  serveur et dépendances.
- Tests réels connexion/inscription/logout contre Neon : non exécutés.
- Rendu dans un navigateur réel et déploiement Vercel : à vérifier après commit.
- L'existence et le fonctionnement de la route POST /api/auth/logout doivent être
  confirmés dans le dépôt complet. Le patch conserve l'appel existant, mais ne
  simule pas une invalidation serveur.

ÉTAPE DE TEST POUR LE TESTEUR
----------------------------
1. Ouvrir /connexion et choisir une ambiance.
2. Vérifier que l'illustration est nette et composée dans l'interface, pas utilisée
   comme une image floutée plein écran.
3. Vérifier le formulaire et le passage connexion ↔ inscription.
4. Tester les trois ambiances et le rendu mobile.
5. Depuis l'application connectée, utiliser la nouvelle icône engrenage pour
   accéder aux Paramètres puis à « Session du compte ».
6. Tester le changement de compte et la déconnexion sur un compte de test.
