# SOCIALITY — restauration du projet principal et reconnexion des anciens comptes

## Ce que fait cette livraison

Cette archive repart du ZIP principal `SOCIALITY-main (8).zip` fourni dans la conversation. Elle restaure le vrai projet SOCIALITY (application, interface, navigation mobile, Premium, ALGO, Reels, stories, messagerie, notifications, administration, PWA, API et migrations historiques), au lieu de le remplacer par le petit starter indépendant V1.

Elle conserve l'architecture et les identifiants de base de données du projet principal : `sociality_users`, `sociality_sessions`, `sociality_posts`, `sociality_follows`, `sociality_conversations`, etc.

Un alias `/api/feed` a été ajouté pour les appels compatibles V1 ; il délègue à l'API existante `/api/posts`. Il n'introduit pas de nouvelle base de données.

## Pourquoi les anciens comptes semblaient avoir disparu

Le starter V1 utilise des tables génériques (`users`, `sessions`, `posts`, etc.). Le projet SOCIALITY historique utilise des tables préfixées (`sociality_users`, `sociality_sessions`, `sociality_posts`, etc.). Le code V1 authentifiait donc les utilisateurs contre une table différente, généralement vide, au lieu de relire les comptes SOCIALITY existants.

Dans les deux migrations V1 fournies (`001_initial_schema.sql` et `002_social_platform.sql`), aucune instruction `DROP`, `TRUNCATE` ou suppression des tables `sociality_users` / `sociality_sessions` n'a été trouvée. Elles créent un schéma séparé. Cela indique que le changement d'application a très probablement masqué les anciens comptes plutôt que de les supprimer. Je ne peux toutefois pas inspecter directement les données de la base Neon en production depuis cette archive.

Le projet restauré utilise à nouveau `sociality_users` et `sociality_sessions`. Il peut donc retrouver les anciens comptes déjà présents dans Neon. Le cookie de session du navigateur a pu être remplacé par celui du starter V1 : après le déploiement, une nouvelle connexion avec l'ancien pseudo/e-mail et le mot de passe habituel peut être nécessaire.

## IMPORTANT — base Neon

- **Ne lance pas** `migrations/001_initial_schema.sql` ni `migrations/002_social_platform.sql` du starter V1 sur la base Neon historique.
- **Ne supprime pas** les tables `users` ou `sociality_users`.
- **Ne réinitialise pas** la base Neon et ne crée pas une nouvelle base pour cette restauration.
- Cette archive ne contient aucune migration à exécuter pour récupérer les anciens comptes.
- Les migrations historiques du projet principal sont conservées dans `migrations/`.

Le script `scripts/cleanup-v1-contamination.mjs` retire uniquement les fichiers propres au starter V1 qui auraient pu rester dans GitHub après un téléversement par-dessus le dépôt existant. Il ne touche jamais à Neon ni aux fichiers historiques du projet. Il est exécuté automatiquement avant le build Vercel par le hook `prebuild`.

## Déploiement GitHub

1. Décompresser cette archive.
2. Ouvrir le dossier `SOCIALITY-RECOVERY` et téléverser **son contenu** à la racine du dépôt `henrystar120-commits/SOCIALITY` sur la branche `main`.
3. Accepter le remplacement des fichiers portant le même chemin.
4. Valider le commit et laisser Vercel reconstruire le projet.
5. Une fois le déploiement réussi, ouvrir SOCIALITY et se reconnecter avec un ancien compte.

Si les fichiers du starter V1 restent dans GitHub, le hook `prebuild` supprime les chemins V1 identifiés avant que Next.js ne compile les routes. Cela évite que ces routes orphelines lisent la mauvaise table `users` ou fassent échouer la compilation.

## Correspondance entre les modules V1 et le SOCIALITY historique

| Module demandé dans V1 | Implémentation native conservée dans SOCIALITY |
|---|---|
| Fil d'actualité | `/api/posts` (plus alias `/api/feed`) |
| Publications | `/api/posts`, `/api/posts/[id]` |
| Likes / réactions | `/api/posts/[id]/reaction` |
| Commentaires | `/api/posts/[id]/comments` |
| Stories | `/api/stories`, réponses, vues et highlights |
| Messagerie | `/api/conversations`, messages et demandes |
| Notifications | `/api/notifications` |
| Abonnements | `/api/follows`, `/api/follow-requests` |
| Recherche / découverte | `/api/users/search`, `/api/discover` |
| Upload médias | upload posts, vidéos, médias de profil et stories |
| Reels / vidéo | `/api/reels`, API vidéo, jobs et streaming |
| Administration | `/api/admin/overview`, `/api/admin/moderation`, `/api/admin/identity`, outils média/vidéo |
| Premium / identité | API Premium, rôles, badges et centre d'identité |
| ALGO | `/api/algo/*`, moteur et préférences/mémoires associées |

Le projet principal possédait déjà ces systèmes, souvent avec davantage de règles de confidentialité, de modération, de stockage Neon et de synchronisation. Ils ont été conservés au lieu d'être remplacés par les versions V1 simplifiées qui utilisent un schéma incompatible.

## Vérifications

Le contrôle `npm run check:sociality` du projet source principal a réussi avant la création de cette archive. Les vérifications V107, V83, authentification, flux social, médias, messagerie, identité, mobile et Premium ont notamment passé leurs contrôles structurels.

Le build Next.js de production et le test de connexion à la base Neon ne peuvent pas être certifiés sans installer les dépendances et accéder aux secrets / à la base de production.
