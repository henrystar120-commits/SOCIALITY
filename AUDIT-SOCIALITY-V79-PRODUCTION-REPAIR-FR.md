# Audit ciblé SOCIALITY — V79

## Éléments observés dans les logs transmis

| Requête | Statut observé | Lecture |
|---|---:|---|
| `GET /api/auth/me` sur `sociality-drab.vercel.app` | 200 | La session fonctionne sur cet hôte à ce moment-là. |
| `GET /api/auth/me` sur `sociality-c2cp05x5r-f-and-t.vercel.app` | 401 | Pas de session reconnue sur cet autre hôte ; les cookies sont attachés à l'hôte. |
| `GET /api/conversations` sur `sociality-drab.vercel.app` | 503 | Erreur serveur côté route/DB, pas un simple 401. |
| `GET /api/users/enzed_17` et `/api/users/henry_f` | 503 | Erreur serveur pendant la lecture du profil. |
| `GET /api/posts`, `/api/stories`, `/api/discover`, `/api/reels` | 200 | Ces routes répondaient à certains moments ; cela ne valide pas leurs parcours complets. |

## Cause la plus probable — déduite du code fourni

Le code `src/lib/server/sociality-core-schema.js` déclare les prérequis suivants :

- Messagerie : `sociality_user_blocks`, `sociality_message_requests`, `sociality_user_messaging_preferences`, `sociality_profile_field_privacy`, `sociality_follows`, les conversations, les membres et les messages.
- Abonnements : `sociality_user_blocks`, `sociality_follow_requests`, `sociality_profile_field_privacy`, `sociality_follows`.

Dans l'archive source consultée, les migrations V57/V62 créent/réparent notamment `sociality_profile_field_privacy`, mais pas `sociality_user_blocks`, `sociality_message_requests` ni `sociality_user_messaging_preferences`. Ces objets sont définis par V51. Les demandes d'abonnement `sociality_follow_requests` sont définies par V69. Une application partielle de ces migrations suffit à expliquer les `503` de messagerie/abonnements.

Le profil public n'utilise pas la même garde de schéma centralisée. Son `503` peut provenir d'une table ou colonne manquante pendant la requête de compte, les publications, les relations ou la confidentialité. V79 journalise maintenant l'étape et le code PostgreSQL exacts, pour ne pas masquer cette deuxième erreur derrière un message générique.

## Correctifs inclus

1. Migration additive/rejouable V79 pour compléter les structures requises par les routes de messagerie, d'abonnement et de profil, avec types d'identifiants dérivés des tables existantes.
2. Index de lecture sur les demandes, conversations, messages, blocages et confidentialité.
3. Contrôle en lecture seule `check-sociality-production-schema-v79.mjs` couvrant 18 relations et leurs colonnes utilisées par les routes.
4. Diagnostics `stage`, code PostgreSQL, relation et colonne dans les logs runtime des routes `/api/conversations` et `/api/users/[username]`.
5. Ajout d'une commande `npm run db:check:production:v79`, non exécutée automatiquement pendant le build.

## Limites et prudence

- Les logs fournis ne contiennent pas le corps JSON des réponses `503` ni les lignes `console.error` des Runtime Logs. La cause de schéma est la piste la plus probable à partir des gardes et des migrations, mais elle n'est pas confirmée sans exécuter le vérificateur sur la base Neon réellement liée à Vercel.
- Le SQL V79 est additif et ne supprime aucune publication, conversation, session, image ou vidéo. Faire tout de même une sauvegarde Neon avant exécution.
- Aucun accès aux credentials de production n'a été utilisé. Aucune connexion réelle à Neon ni aucun appel réel à l'application déployée n'a été exécuté ici.
- Aucun test de charge 100 utilisateurs n'a été exécuté. V79 ne constitue pas une certification de capacité ou de disponibilité.
