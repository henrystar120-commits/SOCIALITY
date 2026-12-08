# SOCIALITY — V1 complète

**Réseau social Next.js + PostgreSQL/Neon, livré avec son frontend, ses API sociales et son panneau d'administration.**

Cette version part de `Sociality-v1-Clean-Foundation` et reprend les besoins de la grande archive `SOCIALITY-main (8)` sans recopier son ancien monolithe ni mélanger ses tables `sociality_*` avec le schéma propre de la V1.

## Fonctionnalités livrées

### Comptes et profils
- Inscription, connexion et déconnexion.
- Sessions signées et stockées côté serveur.
- Profils publics ou privés.
- Modification du nom affiché, de la biographie, du site et de la localisation.
- Upload de photo de profil et de couverture.
- Recherche de membres, abonnements, demandes pour comptes privés et blocage.

### Publications et fil d'actualité
- Publication de texte, image et vidéo.
- Visibilité public / abonnés / privé.
- Fil chronologique personnalisé : publications publiques, comptes suivis et ses propres publications.
- Respect des comptes privés et des blocages.
- Réactions, commentaires, réponses de premier niveau, partage, sauvegarde.
- Modification et suppression des publications par leur auteur ; suppression modératrice/administrateur.

### Stories
- Stories image et vidéo, avec expiration après 24 heures.
- Visibilité public ou abonnés.
- Consultation, vues et compteur de vues.

### Messagerie
- API de conversations privées et de groupes (l’interface V1 permet directement de démarrer et gérer des conversations privées ; la création de groupes est disponible via l’API).
- Messages texte et pièces jointes image / vidéo / audio.
- Vérification d'appartenance à la conversation côté serveur.
- Actualisation des conversations toutes les 15 secondes et des messages ouverts toutes les 5 secondes.

### Notifications
- Notifications pour réactions, commentaires, abonnements et messages.
- Nombre de notifications non lues.
- Marquer comme lues, effacer et régler les préférences.
- Actualisation périodique côté interface.

### Administration
- Tableau de bord avec compteurs issus de PostgreSQL.
- Liste et recherche des membres.
- Suspension et réactivation des comptes non administrateurs.
- Attribution des rôles par un administrateur.
- Consultation et traitement des signalements.
- Journal des actions d'administration.

### Médias et stockage
- Upload direct navigateur vers un bucket compatible S3 (Neon Object Storage recommandé).
- URL d'upload courte durée, contrôle du propriétaire, contrôle de taille et MIME, vérification de la signature réelle du fichier.
- Les fichiers ne transitent pas dans la fonction Vercel : cela évite la limite de taille des requêtes de fonction.
- Les médias sont délivrés via une route authentifiée qui vérifie les droits puis renvoie une URL temporaire signée.

## Stack

- Next.js 16 App Router
- React 19
- Tailwind CSS 4
- PostgreSQL / Neon
- `pg`, `bcryptjs`, `jose`, `zod`
- AWS SDK S3 pour l'API compatible de Neon Object Storage


## Correctif Vercel inclus

Le correctif traite les erreurs de compilation `Can't resolve '@noble/hashes/pbkdf2.js'`, `Can't resolve '@noble/hashes/sha2.js'`, `Can't resolve 'files-sdk'` et `Can't resolve 'files-sdk/neon'`. Ces imports existent encore dans les modules serveur SOCIALITY conservés dans le dépôt principal ; ils sont désormais déclarés comme dépendances directes dans le `package.json` fusionné. Le paquet utilise également le jeu de dépendances Next.js 16 / React 19 du dépôt principal et cible Node.js 22.x.

Le dépôt principal possède déjà un `package-lock.json`. Conserve ce fichier pendant l’application de ce patch : le `npm install` utilisé par le déploiement Vercel le resynchronise avec les dépendances ajoutées. Ne remplace pas le lockfile par un lockfile incomplet généré hors ligne.

## Installation et déploiement

### 1. GitHub

Décompresse l'archive, ouvre le dossier `sociality-v1`, puis dépose **son contenu** à la racine du dépôt GitHub. Ne dépose pas le dossier parent comme un sous-dossier du dépôt.

### 2. Base de données Neon

**Important — séparation avec l'ancien SOCIALITY :** cette V1 utilise un schéma propre (`users`, `posts`, `messages`, etc.). L'ancien projet de référence utilise des tables préfixées `sociality_*`. Les migrations de cette V1 ne convertissent pas et n'importent pas automatiquement les anciennes données V107. Pour éviter tout conflit ou toute modification accidentelle, déploie la V1 sur une branche/base Neon dédiée. Ne lance pas ces migrations sur la base V107 de production avant d'avoir préparé et testé un plan d'import spécifique.

Dans Neon, ouvre le SQL Editor de cette base dédiée et exécute dans cet ordre :

1. `migrations/001_initial_schema.sql`
2. `migrations/002_social_platform.sql`

Les deux fichiers créent les tables de la V1, et la migration 002 ajoute les tables de médias, les réactions aux commentaires, les préférences de notifications et le journal d'administration.

Alternative en local après avoir configuré `.env` :

```bash
npm install
npm run db:migrate
```

Le script `db:migrate` applique les migrations dans l'ordre et conserve les noms des migrations déjà exécutées.

### 3. Variables d'environnement

Copie `.env.example` vers `.env` en local, ou renseigne les mêmes valeurs dans **Vercel → Project → Settings → Environment Variables**.

Obligatoires :

Pour Vercel, utilise de préférence la chaîne de connexion Neon **pooled** (le hostname comporte généralement `-pooler`) afin de limiter le nombre de connexions PostgreSQL ouvertes par les instances serverless.

```env
DATABASE_URL=postgresql://...
JWT_SECRET=une_cle_aleatoire_de_32_caracteres_minimum
```

Pour générer un secret localement :

```bash
openssl rand -hex 32
```

### 4. Stockage des médias Neon

Crée un bucket Neon Object Storage nommé `uploads`, puis récupère les identifiants S3 de ce bucket. Configure :

```env
AWS_ACCESS_KEY_ID=...
AWS_SECRET_ACCESS_KEY=...
AWS_ENDPOINT_URL_S3=https://<endpoint-s3-neon>
AWS_REGION=us-east-2
NEON_STORAGE_BUCKET=uploads
```

`AWS_ENDPOINT_URL_S3` doit être l'URL HTTPS de base fournie par Neon, sans nom du bucket, sans chemin et sans paramètres. Utilise la région indiquée dans les informations du projet Neon ; l'exemple `us-east-2` correspond au projet de référence de l'archive principale.

Configure le CORS du bucket pour autoriser ton domaine Vercel et `http://localhost:3000`, avec la méthode `PUT` et l'en-tête `Content-Type`. Autorise également `GET` et `HEAD` pour les usages de lecture/diagnostic du bucket. Sans CORS PUT, le navigateur ne pourra pas envoyer le fichier au stockage.

Le site peut s'ouvrir sans stockage configuré, mais les uploads retourneront une erreur de configuration tant que les variables S3/Neon ne sont pas renseignées.

### 5. Déployer sur Vercel

- Connecte le dépôt GitHub à Vercel.
- Framework : Next.js.
- Build command : `npm run build`.
- Output directory : laisser la valeur par défaut.
- Ajoute `DATABASE_URL`, `JWT_SECRET` et les variables du stockage.
- Déploie.

Node.js 22.x est la version ciblée par le dépôt. Vercel doit utiliser Node.js 22.x, pas une version majeure choisie automatiquement.

### 6. Donner le rôle administrateur

Après avoir créé ton compte, exécute dans le SQL Editor Neon, en remplaçant le nom d'utilisateur :

```sql
UPDATE users SET role = 'admin' WHERE username = 'ton_username';
```

Les rôles autorisés sont `user`, `moderator` et `admin`. Un modérateur peut traiter les signalements et suspendre/réactiver les comptes standards. Seul un administrateur peut modifier les rôles.

## API disponibles

Toutes les routes utilisent les sessions SOCIALITY ; les actions d'écriture exigent une session et vérifient l'origine de la requête.

| Fonction | Route | Méthodes |
|---|---|---|
| Session | `/api/auth/register`, `/api/auth/login`, `/api/auth/logout`, `/api/auth/me` | POST / GET |
| Fil d'actualité | `/api/feed` | GET |
| Publications | `/api/posts`, `/api/posts/[id]` | GET / POST / PATCH / DELETE |
| Réactions | `/api/posts/[id]/reaction` | POST |
| Commentaires | `/api/posts/[id]/comments`, `/api/comments/[id]` | GET / POST / PATCH / DELETE |
| Réaction commentaire | `/api/comments/[id]/reaction` | POST |
| Partager / enregistrer | `/api/posts/[id]/share`, `/api/posts/[id]/save` | POST |
| Stories | `/api/stories`, `/api/stories/[id]`, `/api/stories/[id]/view` | GET / POST / DELETE |
| Abonnements | `/api/users/[id]/follow`, `/api/follows` | GET / POST / PATCH / DELETE |
| Blocage | `/api/users/[id]/block` | POST / DELETE |
| Recherche / profil | `/api/users/search`, `/api/users/[username]`, `/api/profile` | GET / PATCH |
| Conversations | `/api/conversations` | GET / POST |
| Messages | `/api/conversations/[id]/messages` | GET / POST |
| Notifications | `/api/notifications` | GET / PATCH / DELETE |
| Upload | `/api/media/upload-url`, `/api/media/[id]/complete`, `/api/media/[id]` | POST / GET / DELETE |
| Signalements | `/api/reports` | POST |
| Administration | `/api/admin/overview`, `/api/admin/users`, `/api/admin/users/[id]`, `/api/admin/reports` | GET / PATCH |

## Vérifications

```bash
npm run check:v1
npm run build
```

Le contrôle `prebuild` vérifie aussi que les dépendances critiques du dépôt principal sont présentes (`@noble/hashes` et `files-sdk`). Le CSS de la V1 utilise le point d’entrée Tailwind 4 (`@import "tailwindcss"`) et le plugin PostCSS `@tailwindcss/postcss`.

`check:v1` vérifie la présence des routes, composants et migrations obligatoires. `build` exécute ce contrôle automatiquement avant Next.js.

## Notes de fonctionnement

- Le fil et les compteurs proviennent des tables PostgreSQL, pas de données de démonstration.
- Les messages sont synchronisés par polling (5 secondes dans une conversation ouverte), pas par WebSocket. La création de groupes est exposée dans l’API ; l’interface V1 se concentre sur les conversations privées. L'architecture pourra accueillir SSE/WebSocket ultérieurement.
- Les notifications sont rafraîchies périodiquement ; les notifications push navigateur ne sont pas incluses dans cette V1.
- Les uploads médias en production nécessitent le bucket S3/Neon et son CORS.
- Le premier administrateur doit être désigné manuellement dans Neon afin qu'aucun compte ne puisse s'attribuer ce rôle depuis le navigateur.
- Les clés et secrets ne sont jamais à committer dans GitHub. Seul `.env.example` doit être versionné.

## Fichiers importants

```text
src/app/api/          API REST complète
src/components/       composants réutilisables de l'interface
src/lib/auth.js       sessions et mots de passe
src/lib/db.js         pool PostgreSQL et transactions
src/lib/feed.js       requêtes du fil d'actualité
src/lib/media-storage.js stockage S3/Neon et signatures de fichiers
src/lib/social.js     sécurité, visibilité, notifications et helpers
src/lib/http.js       contrôle d’origine des requêtes
migrations/           schémas SQL 001 + 002
scripts/migrate.js    exécuteur de migrations
scripts/check-sociality-v1.mjs contrôle de livraison
```
