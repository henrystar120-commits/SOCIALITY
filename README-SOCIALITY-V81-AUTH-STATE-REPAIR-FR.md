# SOCIALITY V81 — AUTH STATE REPAIR

## Pourquoi ce correctif existe

Le endpoint `/api/auth/me` retournait bien `200` et `authenticated: true`, mais le client pouvait ensuite afficher à tort « La vérification de session est temporairement indisponible ». Dans `src/app/page.js`, une même zone `try/catch` couvrait à la fois la vérification de session et plusieurs étapes de démarrage. Une exception ultérieure (notamment un accès `localStorage`) pouvait donc réinitialiser l'état de session en `unavailable`, même après une authentification confirmée.

## Modifications

- L'identité authentifiée est maintenant enregistrée dans l'état React immédiatement après la réponse positive de `/api/auth/me`.
- Les accès à `localStorage` pour le compte actif sont protégés et ne peuvent plus annuler une session valide.
- Le `catch` distingue désormais une erreur de vérification initiale d'une erreur de démarrage survenue après authentification. Dans le second cas, il conserve l'état `authenticated` et journalise `SOCIALITY_AUTHENTICATED_STARTUP_PARTIAL`.
- Le cache statique du Service Worker passe à `sociality-unified-beta-v81-static-v1`, afin que l'activation de la nouvelle version nettoie l'ancien cache statique SOCIALITY. Les routes `/api/` et les réponses privées restent non mises en cache.
- Un contrôle V81 est ajouté à `prebuild` et `check:sociality`.

## Installation

1. Faire une sauvegarde du projet.
2. Décompresser le ZIP à la racine du dépôt, au niveau de `package.json`.
3. Fusionner les dossiers et remplacer les fichiers correspondants.
4. Envoyer le commit sur GitHub et vérifier que Vercel déploie le nouveau commit en Production.
5. Ouvrir le domaine canonique utilisé pour la connexion, puis effectuer un rechargement forcé.

Aucune migration Neon n'est nécessaire. Ne pas exécuter de SQL supplémentaire pour V81.

## Validation effectuée dans l'environnement de préparation

- `npm run prebuild` : réussi après ajout du contrôle V81.
- V81 : contrôles statiques du parcours d'authentification réussis.
- Le test de navigateur sur le domaine de production, la messagerie réelle et les abonnements restent à effectuer après déploiement.

Ce patch corrige le faux déclassement de session côté frontend. Il ne prétend pas prouver à lui seul que toutes les routes privées et les échanges de messages fonctionnent en production.
