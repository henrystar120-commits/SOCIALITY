SOCIALITY V27 — FINALISATION FONCTIONNELLE (LIVRAISON INCREMENTALE)
====================================================================

PÉRIMÈTRE RÉEL DE CETTE LIVRAISON
---------------------------------
Cette archive ajoute des fonctions serveur vérifiables sur le code V26 fourni :

1) DEEP PERSONALIZATION — SYNCHRONISATION DE COMPTE
   - Nouvelle API authentifiée GET/PUT /api/preferences.
   - Préférences stockées sur la ligne du compte SOCIALITY, pas dans un stockage public.
   - Validation côté serveur et limitation du JSON à 48 Ko.
   - Révision monotone et verrouillage SELECT ... FOR UPDATE pour empêcher un appareil
     de remplacer silencieusement une version plus récente.
   - Le client garde son instantané local, charge la version serveur après connexion,
     sauvegarde avec délai, conserve la copie locale hors ligne et recharge la version
     serveur en cas de conflit.
   - Thèmes personnels synchronisés après suppression des clés d'images locales.

   LIMITES : les images/vidéos de fond ne sont pas transférées entre appareils. L'archive
   ne contient ni fournisseur d'objets (R2/S3/etc.), ni configuration de stockage média.
   Les fichiers binaires ne sont donc pas enregistrés en JSONB.

2) PROFIL — PRÉSENTATION PUBLIÉE CÔTÉ SERVEUR
   - GET /api/profile renvoie la personnalisation publique.
   - PATCH /api/profile permet au propriétaire connecté de publier les réglages de
     disposition, surface, accent, visibilité de bio et statistiques.
   - /api/users/[username] transmet cette configuration aux visiteurs du profil.
   - Le bouton de l'éditeur publie maintenant sur le serveur au lieu d'annoncer une
     sauvegarde locale uniquement.
   - Les profils publics appliquent les options showBio/showStats et le style de surface
     publiés par leur propriétaire.

   LIMITES : nom, pseudo et bio étaient déjà gérés côté serveur. Les téléversements
   d'avatar/bannière restent locaux dans le code fourni et ne sont pas présentés comme
   synchronisés. Liens, collections, modules, épinglage et réorganisation complète ne
   sont pas inclus dans cette livraison.

3) CREATOR SPACE — STATISTIQUES MESURÉES
   - Nouvelle API authentifiée GET /api/creator/overview.
   - Comptabilise les publications, réactions distinctes, commentaires et abonnés
     depuis les tables PostgreSQL déjà utilisées par SOCIALITY.
   - Fournit une série quotidienne sur les 30 derniers jours et les cinq publications
     les plus récentes avec interactions.
   - L'interface affiche l'activité réellement disponible sans repli sur des compteurs
     locaux présentés à tort comme des chiffres serveur.
   - Les vues, la portée, le temps de visionnage et le taux de complétion sont
     explicitement marqués comme indisponibles : aucun faux chiffre n'est généré.

MIGRATION NEON OBLIGATOIRE AVANT LE DÉPLOIEMENT
----------------------------------------------
Le fichier :
  migrations/20261129_sociality_preferences_and_profile.sql

Ajoute uniquement quatre colonnes avec valeurs par défaut à sociality_users :
  appearance_preferences, appearance_revision, appearance_updated_at,
  profile_customization.

Aucune table, aucun compte et aucune donnée existante ne sont supprimés.

ÉTAPES :
1. Ouvrir le projet Neon utilisé par SOCIALITY.
2. Ouvrir SQL Editor.
3. Copier le contenu complet du fichier SQL ci-dessus.
4. Exécuter une seule fois et vérifier que l'exécution s'est terminée sans erreur.
5. Ensuite seulement, téléverser les fichiers de cette archive dans GitHub main.
6. Vercel déclenchera le déploiement automatiquement.

Ne jamais ajouter DATABASE_URL, mot de passe, jeton de session ou secret dans GitHub.

FICHIERS DE L'ARCHIVE
---------------------
- src/app/page.js
- src/app/api/preferences/route.js                 (nouveau)
- src/app/api/profile/route.js                     (étendu)
- src/app/api/users/[username]/route.js            (étendu)
- src/app/api/creator/overview/route.js            (nouveau)
- migrations/20261129_sociality_preferences_and_profile.sql
- scripts/check-v27-finalization.mjs
- README_FINALISATION_V27_FR.txt

TESTS EXÉCUTÉS ICI
------------------
Commande d'intégrité dédiée :
  node scripts/check-v27-finalization.mjs
- node --check : routes API V27 et route publique de profil — OK.
- Analyse TypeScript/JSX de src/app/page.js — OK (0 diagnostic de parsing).
- Analyse PostCSS : globals.css, V23, V24, V25, V26 et auth.css — OK.
- Les cartes Creator affichent désormais « — » plutôt que des compteurs locaux si
  l'API serveur n'a pas répondu.
- Script check-v27-finalization.mjs — OK.
- Vérification SQL statique : migration additive ; aucun DROP/TRUNCATE — OK.

TESTS NON EXÉCUTÉS
------------------
- Compilation Next.js de production : impossible dans cet environnement car la copie
  source fournie est partielle et omet notamment src/lib/server/sociality.js, les autres
  routes actives, les configurations et le lockfile complet du dépôt.
- Tests réels contre Neon, sessions et données de production : non exécutés ; aucune
  connexion à la base de production n'est disponible ici.
- Déploiement Vercel et tests navigateur de bout en bout : à confirmer après commit.

ÉTAT DES AUTRES CHANTIERS — TRANSPARENCE
----------------------------------------
- ALGO autonome : NON TERMINÉ. Les fichiers fournis contiennent un assistant local à
  logique/réponses existantes, pas un modèle propriétaire entraîné. Aucun poids de modèle,
  corpus licencié, entraînement, évaluation quantitative ou service d'inférence autonome
  n'est fourni. L'entraînement d'un modèle généraliste ne peut pas être déclaré achevé
  dans cet environnement sans corpus, GPU/compute, évaluations et déploiement dédiés.
- Video Studio multipiste : NON TERMINÉ. L'éditeur du code fourni reste navigateur/local
  et centré sur un clip. Pas d'export multipiste serveur ni de pipeline de publication média.
- Publication vidéo serveur : NON TERMINÉE. Aucun fournisseur de stockage objet ni
  configuration d'upload persistante n'est fourni.
- Premium avancé : NON TERMINÉ. Aucun fournisseur de paiement/renouvellement n'est relié
  dans les sources fournies ; ne pas simuler un abonnement actif.
- Stories Studio : PARTIELLEMENT TERMINÉ. Le code existant gère le flux serveur de stories
  textuelles et leur expiration, mais pas l'ensemble des médias/stickers/son/sondages.
- Discover Intelligence : PARTIELLEMENT TERMINÉ. Le fil public existe ; le classement
  personnalisé et les signaux d'impression/visionnage ne sont pas établis.
- Messaging+ : PARTIELLEMENT TERMINÉ. Conversations directes et messages textuels sont
  persistés et protégés par l'appartenance ; groupes, pièces jointes partagées, audio/vidéo
  et temps réel avancé ne sont pas finalisés.

INSTALLATION GITHUB
-------------------
Extraire l'archive à la racine du dépôt SOCIALITY puis téléverser les dossiers/fichiers
avec leurs chemins exacts : Add file -> Upload files -> Commit changes.

Cette archive est un patch de finalisation incrémentale V27, pas une déclaration que
l'ensemble des objectifs de SOCIALITY est maintenant terminé.
