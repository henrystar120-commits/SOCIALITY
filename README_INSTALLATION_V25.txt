SOCIALITY — PATCH D'ÉVOLUTION V25
=================================

CONTENU DU PATCH
----------------
- src/app/globals.css       : retire l'import absent sociality-v22.css et charge le nouveau CSS V25.
- src/app/page.js           : système d'icônes ligne, palette d'expressions ALGO, réglages d'apparence, étapes du Video Studio et sauvegarde automatique locale des projets.
- src/app/auth-ui.jsx       : choix d'ambiance des écrans de connexion sans sélection fondée sur le genre.
- src/app/sociality-v25.css: nouveaux styles V25.

INSTALLATION GITHUB
-------------------
1. Décompresser l'archive.
2. Dans le dépôt SOCIALITY, sur la branche main, ouvrir Add file > Upload files.
3. Déposer les quatre fichiers en conservant strictement leur arborescence src/app/.
4. Commit changes. Vercel doit déclencher le déploiement depuis main.
5. Ne supprimer aucun autre fichier du dépôt. Cette archive est un patch, pas une copie complète du projet.

POINTS TECHNIQUES
-----------------
- La ligne d'import vers ./sociality-v22.css a été supprimée. L'import vers ./sociality-v25.css correspond au nouveau fichier fourni ici.
- L'import existant ./sociality-redesign.css et les feuilles V23/V24 sont conservés ; ce patch ne remplace pas les fichiers qui n'ont pas été modifiés.
- Les préférences d'apparence utilisent les états déjà persistés par SOCIALITY dans le navigateur.
- Les thèmes de connexion gardent leurs identifiants internes existants pour préserver la compatibilité avec les choix déjà enregistrés, mais les libellés ne sont plus liés au genre.
- Le Video Studio propose un parcours en trois étapes, des formats 9:16 / 1:1 / 16:9, l'import d'un clip, l'enregistrement caméra après autorisation explicite, des réglages de montage existants et une sauvegarde automatique locale si le stockage média du navigateur est disponible.

LIMITES À NE PAS CONFONDRE AVEC DES FONCTIONS TERMINÉES
-------------------------------------------------------
- La bêta actuelle accepte un seul clip vidéo à la fois ; le montage multi-clips, l'import de photos comme séquences et une timeline multipiste complète ne sont pas livrés par ce patch.
- L'export local dépend de Canvas, MediaRecorder et des capacités du navigateur ; le format de sortie est WebM quand il est pris en charge.
- Les projets et médias sont stockés localement dans ce navigateur, pas synchronisés entre appareils ou utilisateurs.
- Le dépôt fourni dans la conversation ne contient pas de route serveur de publication vidéo partagée. L'écran de publication indique cette limite et l'action ne prétend pas publier un Réel.
- Aucun schéma Neon, rôle, endpoint d'authentification, permission ou donnée utilisateur n'est modifié par ce patch.

VÉRIFICATIONS EFFECTUÉES POUR CETTE ARCHIVE
-------------------------------------------
- Analyse syntaxique JS/JSX par TypeScript : OK pour page.js et auth-ui.jsx.
- Analyse syntaxique PostCSS : OK pour globals.css, auth.css, sociality-v23.css, sociality-v24.css et sociality-v25.css.
- Le test d'intégrité du dépôt n'a pas pu être exécuté dans l'environnement de préparation, car l'archive source fournie est partielle et ne contient pas src/lib/server/sociality.js.
- Le build Next.js complet / le build Vercel doit encore être vérifié après intégration dans le dépôt complet.
