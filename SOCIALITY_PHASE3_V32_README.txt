SOCIALITY V32 — PHASE 3 : STORIES & DISCOVER

BUT DE CETTE LIVRAISON
Cette mise à jour incrémentale démarre la phase 3 (Stories et Discover) et corrige la marque de l'écran de connexion en réutilisant le véritable fichier public/sociality-mark.png du projet, au lieu du faux monogramme « S ».

PRÉREQUIS
- Le patch V31 doit déjà être intégré à la branche main.
- Les migrations précédentes (V27/V29/V30/V31) doivent être appliquées.
- Le helper serveur existant src/lib/server/sociality.js doit rester dans le dépôt.
- Ne remplace pas le dépôt complet par cette archive : elle ne contient que les fichiers nouveaux ou modifiés de V32.

MIGRATION NEON OBLIGATOIRE
1. Ouvrir le projet Neon > SQL Editor.
2. Exécuter migrations/20261129_sociality_stories_discover_v32.sql.
3. Vérifier que la migration se termine sans erreur.
4. Déployer les fichiers du ZIP ensuite.

CE QUI CHANGE
1) VRAI LOGO SOCIALITY
- public/sociality-mark.png est le véritable asset de marque présent dans le projet source.
- La page de connexion, le sélecteur d'ambiance, le chargement et le petit emblème du pied de page l'utilisent maintenant.
- Le faux monogramme « S » et son point décoratif sont retirés de ces emplacements.

2) STORIES
- Publication de stories texte ou avec photo/vidéo directement sur le serveur.
- Formats image acceptés : JPEG, PNG, WebP.
- Formats vidéo acceptés : MP4, WebM.
- Validation de la signature binaire du fichier et de sa taille.
- Limite bêta : 4 Mo par média, ajustée pour rester compatible avec les limites usuelles des fonctions serverless Vercel.
- Stockage média séparé dans sociality_story_media (BYTEA), pas dans le JSON de la story.
- Audiences : Public, Abonnés et Amis proches.
- Gestion serveur de la liste Amis proches.
- Application serveur des règles d'audience sur le flux, les vues et les médias.
- Enregistrement d'une vue unique par compte et story.
- Suppression d'une story par son propriétaire uniquement.
- Expiration après 24 heures et archive personnelle des stories expirées des 30 derniers jours.
- Les médias d'archive expirés restent accessibles uniquement à leur auteur.

3) DISCOVER
- Nouvelle page Découvrir, accessible via le bouton Explorer de l'en-tête sur écran moyen/grand et via le menu SOCIALITY sur mobile.
- Recherche publique de publications, hashtags et profils.
- Trois tris : À découvrir (comptes suivis en premier, puis fraîcheur), Populaires (réactions/commentaires réels) et Récents.
- Hashtags actifs calculés depuis les publications publiques des 30 derniers jours.
- Créateurs classés par nombre réel d'abonnés.
- Aucun faux contenu ni faux compteur n'est ajouté.

LIMITES CONNUES — NE PAS LES CONFONDRE AVEC DES FONCTIONS TERMINÉES
- La limite d'upload Story est de 4 Mo. Pour des vidéos plus longues/lourdes, il faudra basculer vers un stockage objet (R2/S3 ou équivalent) avec upload direct et traitement asynchrone.
- Le stockage BYTEA PostgreSQL convient à une bêta de petite taille, pas à une ouverture mondiale à grande échelle.
- Les Stories ne disposent pas encore de musique, sondages, quiz, stickers interactifs, liens, sous-titres, notifications de vues ou traitement vidéo serveur.
- Les Stories à la une restent stockées localement par l'interface ; leur gestion serveur partagée n'est pas comprise dans ce patch.
- Discover classe les données disponibles avec des règles simples, explicables et réelles. Ce n'est pas encore un moteur de recommandation IA personnalisé ni un flux média multi-format complet.
- Le flux public actuel expose principalement le texte des publications. Le raccordement des pièces jointes de publications à Discover reste à faire lorsque le stockage de publications sera unifié.
- Pas encore de pagination/infinite scroll dans Discover.

INSTALLATION GITHUB
1. Extraire le ZIP à la racine du dépôt SOCIALITY.
2. Ouvrir GitHub > SOCIALITY > branche main.
3. Choisir Add file > Upload files.
4. Déposer tous les fichiers en conservant exactement les dossiers.
5. Cliquer sur Commit changes ; Vercel lancera son déploiement.

ORDRE IMPORTANT
La migration SQL V32 doit être appliquée avant que les nouveaux endpoints Stories soient utilisés. Ne supprime pas les migrations précédentes et ne remplace pas src/lib/server/sociality.js.

TESTS EFFECTUÉS DANS L'ENVIRONNEMENT DE PRÉPARATION
- Parsing TypeScript des fichiers JSX/JavaScript modifiés et des routes API : aucune erreur de parsing.
- Parsing PostCSS de auth.css : OK.
- Contrôle du PNG du logo réel : OK.
- Contrôle statique des chemins d'import des routes API : OK.
- Contrôle statique des éléments Stories/Discover et de la migration : OK.

NON EXÉCUTÉS
- Build Next.js complet sur le dépôt actuel.
- Requêtes réelles Neon/PostgreSQL.
- Tests navigateur multi-comptes et vérification réelle des audiences.
- Upload et lecture de médias sur Vercel en production.
Ces tests nécessitent le dépôt complet, le helper serveur du projet et une connexion à la base Neon de SOCIALITY.
