# SOCIALITY V79 — Production Repair (V78 + schéma Neon)

## Ce que montrent les logs fournis

- Sur `sociality-drab.vercel.app`, `/api/auth/me` répond `200` après une connexion réussie : la session fonctionne au moins sur cet hôte.
- Sur l'autre hôte Vercel (`sociality-c2cp05x5r-f-and-t.vercel.app`), `/api/auth/me` répond `401`. Les cookies de session sont propres à l'hôte : une session créée sur un domaine ne se transfère pas automatiquement à l'autre.
- Sur `sociality-drab.vercel.app`, `/api/conversations` et `/api/users/[username]` répondent `503`. Ce sont des erreurs serveur/API, distinctes d'un simple utilisateur non connecté.

## Cause la plus probable identifiée dans le code

Les gardes de schéma du code courant exigent notamment les tables `sociality_user_blocks`, `sociality_message_requests`, `sociality_user_messaging_preferences` et `sociality_follow_requests`. Les migrations V57/V62 réparent notamment la confidentialité de profil, mais ne créent pas toutes ces tables. Les tables de demandes d'abonnement sont introduites par V69 et les structures de demandes de messages/préférences/blocage par V51. Si une de ces migrations n'a pas été appliquée intégralement à la base Neon utilisée par Vercel, les routes concernées renvoient `503`.

Le patch ajoute une migration additive V79 qui crée/complète ces prérequis sans supprimer les données existantes, ainsi qu'un vérificateur de schéma en lecture seule. Il ajoute aussi des diagnostics d'étape sur les routes conversations et profil public pour identifier précisément une autre colonne/table manquante si les 503 persistent.

## Installation — ordre obligatoire

1. **Sauvegarde d'abord Neon** (export ou snapshot depuis Neon) et garde le déploiement V73 connu comme fonctionnel disponible dans Vercel.
2. Dans Neon, ouvre le **SQL Editor** du même projet/branche que `DATABASE_URL` de Vercel.
3. Colle et exécute `migrations/20261206_sociality_production_repair_v79.sql` en entier. Le script est transactionnel : s'il rencontre une précondition manquante, il s'arrête et annule les modifications de cette exécution.
4. Décompresse ce ZIP à la racine du dépôt SOCIALITY, au même niveau que `package.json`, en fusionnant les dossiers et en remplaçant les fichiers correspondants.
5. Commit/push vers GitHub, puis laisse Vercel terminer le déploiement.
6. Utilise **un seul domaine canonique** pour les tests et les connexions. Les cookies `sociality_session` sont liés à l'hôte : ne passe pas du domaine `sociality-drab.vercel.app` au domaine `sociality-c2cp05x5r-f-and-t.vercel.app` pendant une même session.

## Vérification de la base

Avec `DATABASE_URL` (ou `NEON_DATABASE_URL` / `POSTGRES_URL`) défini dans l'environnement local :

```powershell
npm.cmd run db:check:production:v79
```

Le script n'écrit rien dans la base et n'affiche jamais la chaîne de connexion. Il vérifie les relations et colonnes requises pour authentification, profils, abonnements et messagerie.

## Tests après déploiement

Sur le domaine canonique, après connexion :

- `GET /api/auth/me` doit répondre `200` et `authenticated: true`.
- `GET /api/conversations` doit répondre `200` avec une liste (éventuellement vide).
- `GET /api/users/<pseudo-existant>` doit répondre `200`.
- tester suivre/demander à suivre avec deux comptes, puis envoyer/recevoir un message entre ces deux comptes.

Si une route reste en `503`, consulte les **Runtime Logs** du même déploiement et cherche `SOCIALITY_CONVERSATIONS_GET_FAILED` ou `SOCIALITY_PUBLIC_PROFILE_FAILED`. Le champ `stage` et le code PostgreSQL permettront de cibler le prochain correctif sans exposer les secrets.

## Ce que V79 ne certifie pas

Un schéma complet et des endpoints qui répondent ne prouvent pas à eux seuls une capacité de 100 utilisateurs simultanés. Il faut encore des tests fonctionnels multi-comptes, un test de charge progressif, des mesures de latence, des limites de connexion Neon/Vercel et un contrôle des erreurs sous charge. Ne présente pas SOCIALITY comme prêt pour 100 utilisateurs avant ces validations.
