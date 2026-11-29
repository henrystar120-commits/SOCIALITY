SOCIALITY — PATCH D'ÉVOLUTION V26 / FONDATIONS DE PERSONNALISATION
====================================================================

CONTENU À TÉLÉVERSER
-------------------
- src/app/globals.css
- src/app/page.js
- src/app/sociality-v25.css
- src/app/sociality-v26.css
- src/app/auth-ui.jsx

CE QUI CHANGE
-------------
1. Corrige l'import CSS cassé : l'import vers sociality-v22.css (fichier absent du dépôt)
   est retiré. Les imports sociality-redesign.css, V23 et V24 sont conservés.
2. Reprend les améliorations d'interface V25 : style d'icônes filaires, expressions ALGO,
   parcours Video Studio en trois étapes et sauvegarde locale de projets vidéo.
3. Ajoute un socle de design tokens : mode clair gris perle (#F3F4F5), surfaces blanches
   distinctes, mode sombre #08090B, cartes #15191F, surfaces secondaires #1C2128.
4. Ajoute des fonds neutres configurables par écran (Accueil, Profil, Messages, Découvrir,
   Réels, Paramètres, Personnalisation, Video Studio, Creator Center et Premium).
5. Ajoute un sélecteur de couleur d'accent avec indicateur de contraste sur la surface
   principale, plus les options de renommage et duplication des thèmes sauvegardés.
6. Ajoute le Profile Designer : disposition Classique / Mise en avant / Minimal, surface
   Soft / Glass / Graphite, accent de profil, affichage de la bio et des statistiques,
   aperçu mobile / ordinateur.
7. Rend visible l'action « Changer de compte » dans les paramètres. Elle ferme la session
   via la déconnexion serveur existante puis renvoie vers la connexion.

PERSISTANCE ET LIMITES
----------------------
- Les fonds par écran, la couleur d'accent et le Profile Designer sont enregistrés dans
  le stockage local déjà utilisé par SOCIALITY. Ils ne sont pas encore synchronisés entre
  appareils, car l'archive fournie ne contient pas de service serveur de préférences.
- Le changement de compte réutilise /api/auth/logout. Aucun sélecteur de comptes mémorisés,
  registre d'appareils ou déconnexion des autres appareils n'est ajouté : les routes backend
  correspondantes ne sont pas présentes dans les sources fournies.
- Les champs de profil déjà connectés au serveur (nom, identifiant, bio) restent sauvegardés
  via l'API existante. Les nouveaux réglages de présentation sont locaux à cet appareil.
- ALGO reste l'assistant local existant. Aucune capacité d'IA propriétaire entraînée,
  aucun modèle autonome comparable aux grands assistants et aucune inférence externe
  n'est revendiquée par ce patch.
- Video Studio conserve les limites documentées en V25 : stockage local et traitement
  navigateur, pas de publication vidéo partagée côté serveur ni de timeline multipiste
  professionnelle.
- Premium, Creator Center, Stories Studio, Discover Intelligence, Messaging+ et les
  sessions multi-appareils ne sont pas déclarés terminés par cette livraison.

INSTALLATION GITHUB
-------------------
1. Extraire l'archive.
2. Ouvrir le dépôt SOCIALITY, branche main.
3. Add file → Upload files.
4. Déposer les fichiers en conservant src/app/.
5. Commit changes. Vercel doit lancer un nouveau build.

AUCUNE MODIFICATION NE DOIT ÊTRE FAITE SUR NEON.
Aucune table, session, clé privée ou donnée utilisateur n'est supprimée.

VALIDATIONS EFFECTUÉES DANS L'ENVIRONNEMENT DE PRÉPARATION
---------------------------------------------------------
- Analyse de syntaxe JSX/JavaScript par TypeScript.
- Analyse syntaxique PostCSS des feuilles globals, V23, V24, V25 et V26.
- Vérification des références d'import CSS dans globals.css contre les fichiers livrés
  et les fichiers historiques maintenus par le dépôt.
- Vérification que les nouvelles clés sont restaurées et incluses dans la sauvegarde locale.
- Vérification de la présence des actions de profil et de changement de compte.

La compilation Next.js complète et les tests contre Neon / Vercel ne sont pas exécutés
ici : l'archive source fournie est un extrait de 17 fichiers, pas une copie complète du
repository. Le build réel doit être confirmé après le commit GitHub.
