# Audit SOCIALITY V80 — réparation ciblée de production

## 1. Sources examinées

- Archive complète `SOCIALITY-main (6).zip` fournie dans la conversation.
- Patch `SOCIALITY-V79-PRODUCTION-REPAIR-FULL-PATCH.zip` fourni précédemment.
- Journaux Vercel collés par l'utilisateur le 6 décembre 2026.

Les journaux supportent les constats suivants :

| Route / hôte | Statut observé | Interprétation limitée |
|---|---:|---|
| `sociality-drab.vercel.app/api/auth/me` | 200 à plusieurs reprises | Une session a été reconnue sur cet hôte à ces instants. |
| autre alias Vercel `/api/auth/me` | 401 | Aucun cookie de session valide n'a été présenté sur cet autre hôte à cet instant ; les cookies host-only ne sont pas partagés entre deux hôtes. |
| `/api/conversations` | 503 | Échec serveur ; l'ancien journal ne contenait pas le code SQL précis. |
| `/api/users/henry_f` et `/api/users/enzed_17` | 503 | Échec serveur de lecture de profil ; l'ancien journal ne précisait pas le code SQL. |
| `/api/posts`, `/api/stories`, `/api/discover`, `/api/reels` | 200 | Ces routes étaient accessibles à ces instants ; cela ne prouve pas que toutes leurs actions fonctionnent. |

## 2. Causes de fragilité effectivement observées dans le code

1. Les contrôles de schéma de messagerie et de suivi incluaient des métadonnées d'affichage (badges et confidentialité de profil) qui ne sont pas des dépendances fonctionnelles essentielles de ces systèmes. Leur absence pouvait donc fermer toute la fonctionnalité.
2. La résolution de session sélectionnait des colonnes de profil facultatives et exécutait une mise à jour de compte accessoire. Une migration de profil partielle pouvait ainsi transformer une session valide en erreur serveur.
3. Les routes de profil faisaient une dépendance directe à des champs et relations de présentation, alors que certaines valeurs peuvent être obtenues via `to_jsonb` ou masquées avec des valeurs par défaut prudentes.
4. Le script V79 créait `sociality_follow_requests` sans garantir la contrainte composite historique. Les routes qui dépendaient d'`ON CONFLICT(requester_id,recipient_id)` pouvaient échouer sur une base partiellement migrée.
5. Le code de demandes de message utilisait `sociality_message_request_reports`, mais le correctif de production V79 ne garantissait pas la présence de cette table.

Ces points sont des défauts de conception vérifiés dans les fichiers inspectés. Ils ne prouvent pas à eux seuls la cause exacte de chaque 503 de production ; la cause exacte devra être lue dans les nouveaux événements Runtime Logs.

## 3. Modifications introduites dans V80

- `currentUser()` lit le jeton de session et joint `sociality_sessions` à `sociality_users` en normalisant les identifiants en texte. Il lit les champs utilisateur via `to_jsonb` plutôt que d'exiger toutes les colonnes facultatives.
- Les badges sont chargés après la validation de la session dans les routes qui les affichent ; leur échec est absorbé par les appels d'affichage, pas par les contrôles d'accès.
- `SOCIALITY_MESSAGE_SCHEMA` et `SOCIALITY_FOLLOW_SCHEMA` ne réclament plus les tables de badges ou de confidentialité de profil.
- La confidentialité de profil conserve des valeurs de secours prudentes lorsque la relation ou les colonnes facultatives sont absentes : l'éducation, la profession, la localisation, les contacts et l'activité restent privés par défaut.
- Les profils lisent les valeurs facultatives via `to_jsonb` et récupèrent les badges de manière facultative.
- Les routes de suivi, d'acceptation de demande et de blocage utilisent des verrous transactionnels de paire et vérifient l'existence avant insertion ; elles n'exigent plus une contrainte composite optionnelle.
- La migration V80 réunit les créations additives de V79 et crée `sociality_message_request_reports`, puis contrôle le schéma essentiel avant COMMIT.
- Un endpoint de diagnostic en lecture seule expose l'état des schémas d'authentification, de messagerie et de suivi sans renvoyer de données personnelles ni de secrets.

## 4. Contrôles locaux effectués

- `npm run prebuild` : réussi intégralement après correction du message de migration historique ; les contrôles historiques V41, V44–V76 et le contrôle V80 s'exécutent.
- Contrôle V80 : 10/10 assertions statiques réussies.
- Contrôle syntaxique Node : 20 fichiers serveur/scripts contrôlés avec succès.
- `package.json` est un JSON valide.
- L'archive de patch est construite à partir des différences entre la base ZIP et l'arborescence de travail ; seuls les fichiers modifiés/ajoutés sont inclus, avec chemins relatifs à la racine.

## 5. Limites non contournées

- `npm ci` a dépassé le délai de l'environnement de préparation ; le build Next.js complet n'a donc pas été exécuté ici.
- Aucune connexion à la Neon de production n'est disponible dans cet environnement ; la migration V80 n'a pas été appliquée ni validée sur les données réelles.
- Les nouveaux diagnostics Runtime Logs ne peuvent être observés qu'après déploiement.
- Les tests d'envoi/réception entre deux comptes, de suivi de compte privé, de permissions, de médias et de suppression restent à réaliser sur le domaine de production unique.
- Aucun test de charge à 100 utilisateurs simultanés n'a été exécuté. Ce chiffre ne doit pas être présenté comme une capacité déjà démontrée.

## 6. Verdict

V80 traite plusieurs causes réelles de couplage et de fragilité découvertes dans le code, et apporte une migration unifiée plus complète ainsi que de meilleurs diagnostics. Le correctif est prêt pour installation contrôlée, mais l'application ne peut pas être déclarée rétablie tant que la migration Neon, le déploiement Vercel et les parcours multi-comptes n'ont pas réussi.
