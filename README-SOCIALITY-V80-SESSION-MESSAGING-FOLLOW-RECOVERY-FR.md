# SOCIALITY V80 — Session, messagerie, abonnements et profils

## Pourquoi cette version existe

Les journaux Vercel fournis le 6 décembre montrent :

- `/api/auth/me` répond parfois `200` sur `sociality-drab.vercel.app` et `401` sur un autre hôte `*.vercel.app` ;
- `/api/conversations` répond `503` ;
- `/api/users/henry_f` et `/api/users/enzed_17` répondent `503` ;
- les routes publiques `/api/posts`, `/api/stories`, `/api/discover` et `/api/reels` répondent `200`.

V80 cible donc le chemin de session, les prérequis de schéma SQL des conversations/abonnements et la lecture des profils. Elle ne prétend pas prouver une réparation en production avant l'application de la migration et les tests réels.

## Contenu

Ce ZIP est un **patch d'overlay** : ses chemins sont relatifs à la racine du dépôt (au même niveau que `package.json`). Il regroupe les changements V78/V79 encore nécessaires et les corrections V80. Il n'est pas nécessaire de créer un dossier `SOCIALITY-main` à l'intérieur du projet.

Principaux changements :

- résolution de session fondée sur les colonnes essentielles, sans sélection directe de toutes les colonnes facultatives du profil ;
- récupération des badges séparée de l'authentification ; les erreurs de badges ne doivent pas bloquer l'accès ;
- contrôles de schéma séparés par fonctionnalité : les badges et réglages décoratifs de confidentialité ne bloquent plus les conversations ou les abonnements ;
- profils publics tolérants aux colonnes facultatives et aux métadonnées de confidentialité non encore migrées, avec valeurs prudentes pour les champs personnels ;
- demandes de suivi et opérations de blocage qui ne supposent plus une contrainte composite historique absente ;
- diagnostics plus précis pour les erreurs API ;
- endpoint de diagnostic en lecture seule : `/api/health/sociality-diagnostics` ;
- migration unique V80 qui reprend les prérequis de V79 et complète la table de signalement des demandes de message.

## Installation — ordre obligatoire

1. Fais une sauvegarde de la branche Neon `production` et du dépôt GitHub.
2. Vérifie que `DATABASE_URL` dans Vercel pointe vers cette même branche Neon `production`. Ne colle jamais la valeur de cette variable dans un chat.
3. Dans Neon → SQL Editor, sélectionne exactement la branche utilisée par Vercel, puis exécute **une seule fois** le fichier :

   `migrations/20261206_sociality_repair_v80.sql`

   Ce fichier est transactionnel et additif. Il ne supprime ni comptes, ni sessions, ni messages, ni suivis, ni publications, ni médias. En cas de prérequis manquant ou d'incohérence bloquante, la transaction échoue et est annulée. N'essaie pas de contourner une erreur en supprimant des tables ou des lignes.

   **Ne lance pas séparément la migration V79** pour cette mise à jour : la migration V80 contient déjà les opérations V79 nécessaires.

4. Décompresse le ZIP à la racine du projet existant, au même niveau que `package.json`. Fusionne les dossiers et remplace les fichiers indiqués. Ne supprime pas les autres fichiers du dépôt.
5. Envoie les modifications sur la branche GitHub connectée à Vercel et laisse le nouveau déploiement se terminer.
6. Utilise toujours le même domaine de production pour la connexion et la navigation. Les cookies de session sont liés à l'hôte : une connexion sur `sociality-drab.vercel.app` n'est pas automatiquement partagée avec un autre alias de déploiement `*.vercel.app`. Les logs fournis montrent justement des réponses `200` et `401` sur deux hôtes différents.

## Vérification après déploiement

Ouvre sur le **domaine de production choisi**, sans changer d'hôte :

`/api/health/sociality-diagnostics`

Attendu :

- `database: "connected"` ;
- `checks.authentication.ready: true` ;
- `checks.messaging.ready: true` ;
- `checks.follows.ready: true`.

Les champs `optionalProfilePrivacy` et `optionalIdentityBadges` sont informatifs et ne doivent pas bloquer la session, les messages ou les abonnements.

Puis, connecté au même domaine :

- `/api/auth/me` doit retourner `200` et `authenticated: true` ;
- `/api/conversations` doit retourner `200` ;
- `/api/follows` doit retourner `200` ;
- `/api/follow-requests` doit retourner `200` ;
- `/api/users/<pseudo>` doit retourner `200` pour un compte existant.

Ensuite, fais un test fonctionnel avec deux comptes distincts : créer une conversation, envoyer un message depuis A, vérifier sa réception sur B, répondre depuis B, suivre un compte public, envoyer une demande à un compte privé, puis accepter/refuser depuis le compte destinataire.

Si le diagnostic V80 répond `503`, ou si une API reste en erreur, consulte les **Runtime Logs** de ce même déploiement et envoie seulement le bloc `stage`, `code`, `relation`, `column` et le nom de l'événement `SOCIALITY_...`. Ne partage ni cookie, ni mot de passe, ni URL `DATABASE_URL`.

## Résultats réellement vérifiés pendant la préparation

- `npm run prebuild` : réussi sur l'arborescence de préparation ; tous les contrôles V41–V76 et le nouveau contrôle statique V80 passent.
- Contrôle syntaxique Node : réussi pour 20 fichiers JavaScript/MJS serveur et scripts contrôlés. `src/app/page.js` contient du JSX et ne peut pas être validé par `node --check` seul.
- `package.json` : JSON valide.
- Build Next.js complet : non exécuté ici, car l'installation des dépendances (`npm ci`) a dépassé la limite de temps de l'environnement de préparation.
- Migration Neon : non exécutée sur la base réelle ; elle doit être exécutée dans la branche de production par le propriétaire du projet.
- Parcours réels multi-comptes et test de charge : non exécutés.

V80 corrige des causes probables et rend les erreurs manquantes plus diagnostiquables. Elle ne permet pas de garantir « zéro bug » ni 100 utilisateurs simultanés sans ces vérifications de production.
