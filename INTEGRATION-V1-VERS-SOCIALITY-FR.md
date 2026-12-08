# Intégration fonctionnelle V1 → SOCIALITY principal

Le code du starter V1 n'est volontairement pas copié tel quel dans le projet historique : il utilise `users`, `posts`, `sessions` et `conversations`, alors que l'application SOCIALITY existante utilise les tables `sociality_*`. Copier ses routes d'authentification, sa connexion PostgreSQL et ses migrations aurait recréé deux identités applicatives en parallèle.

Les fonctions sociales du starter sont donc raccordées aux systèmes natifs déjà présents dans SOCIALITY. Le seul endpoint de compatibilité ajouté ici est `/api/feed`, qui réutilise exactement le handler `/api/posts`.

Le front-end historique `src/app/page.js`, ses styles, ses écrans connexion/inscription, le shell applicatif, les outils vidéo/photo, ALGO, Premium et la navigation mobile restent ceux du projet principal. Aucun écran simplifié du starter V1 ne les remplace.
