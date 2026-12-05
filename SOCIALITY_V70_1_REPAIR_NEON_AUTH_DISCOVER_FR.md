# SOCIALITY V70.1 — réparation Neon, session et Discover

Ce correctif est conçu pour être appliqué **sur le projet V70 déjà redéployé**. Il ne réintroduit pas V71.

## Ce que corrige ce correctif

- La lecture de session charge l'utilisateur sous forme JSON PostgreSQL. Les colonnes facultatives de profil ou d'identité ne doivent donc plus invalider toutes les sessions.
- Les badges publics sont chargés séparément. L'absence de la table de badges ne transforme pas un utilisateur connecté en utilisateur déconnecté.
- La connexion utilise également une lecture JSON pour les champs utilisateur facultatifs.
- `/api/auth/status` vérifie les seules colonnes indispensables à l'authentification.
- `/api/health/schema` fournit un diagnostic en lecture seule des tables et colonnes réellement nécessaires à l'authentification et à Discover. Il n'expose aucune ligne utilisateur.
- Discover indique le nom exact d'une relation ou d'une colonne manquante, sans créer de fausses tables ni masquer une erreur SQL.
- La migration consolidée V35 utilise un registre dédié `sociality_neon_migration_ledger`, compatible avec les anciennes bases dans lesquelles `sociality_schema_migrations.version` est de type entier.
- Un script Node applique V35 après confirmation explicite, puis vérifie Posts, Réactions, Commentaires, Abonnements et les colonnes principales.

## Point important sur V35

La migration V35 est additive et idempotente pour les objets qu'elle gère : stockage des médias, métadonnées des profils, Stories, médias de publication et masquage Discover. Elle ne crée **pas** les tables métier principales `sociality_posts`, `sociality_reactions`, `sociality_comments` et `sociality_follows` lorsqu'elles sont absentes. Le script le vérifie et les signale au lieu de fabriquer des tables vides qui feraient disparaître l'erreur tout en cassant les publications réelles.

Discover dépend également des tables de confidentialité et de badges créées par d'autres migrations du projet (notamment V41/V51/V62), ainsi que de `is_private` ajouté par la migration de comptes V69. Le diagnostic les distingue des quatre tables métier de base.

## Installation sur le dépôt V70

1. Sauvegarde la branche Neon de production et vérifie que ton dépôt est bien la version V70.
2. Extrais le ZIP à la racine du projet V70 en conservant les chemins et en acceptant le remplacement des fichiers.
3. Commit et déploie le correctif sur Vercel.
4. Dans le dossier local du projet, crée ou complète `.env.local` avec la chaîne `DATABASE_URL` de **la même branche Neon que Vercel Production**. Ne copie jamais cette valeur dans un message ou une capture.
5. Ouvre PowerShell dans la racine du projet et lance :

```powershell
npm.cmd run db:repair:v35
```

Le script affiche le nom de la base, le schéma et la version PostgreSQL. Vérifie que tu es sur la bonne branche Neon, puis saisis exactement :

```text
APPLIQUER-SOCIALITY-V35
```

Sans cette confirmation exacte, aucune migration n'est exécutée. Le script ne supprime ni compte, ni publication, ni abonnement.

Pour vérifier uniquement, sans exécuter de modification :

```powershell
npm.cmd run db:verify:sociality
```

## Vérification après déploiement

Ouvre ces endpoints dans le navigateur :

- `/api/health/schema` — état des tables, colonnes et migration V35.
- `/api/auth/status` — disponibilité du schéma de connexion.
- `/api/auth/me` — vérification de ta session après reconnexion.
- `/api/discover` — réponse de Discover.

Dans `/api/health/schema`, les champs attendus sont :

- `migrations.V35: true`
- `authentication.ready: true`
- `discover.ready: true`
- `discover.baseTables.posts: true`
- `discover.baseTables.reactions: true`
- `discover.baseTables.comments: true`
- `discover.baseTables.follows: true`

`discover.missingTables` et `discover.missingColumns` donnent les éléments précis qui empêchent encore Discover de fonctionner.

## Si des tables métier sont absentes

N'exécute pas de `CREATE TABLE` improvisé et ne crée pas des tables vides. Il faut retrouver et appliquer la migration d'origine qui crée le schéma de base Posts/Réactions/Commentaires/Abonnements, dans le bon ordre, après inspection de la branche Neon. Le script s'arrête avec un rapport précis.

## Contrôles réalisés dans l'archive

Le contrôle statique V70.1 couvre la lecture des sessions, les badges facultatifs, la requête login, le diagnostic de schéma, les quatre tables métier, le registre V35 et la confirmation avant écriture. Le build Next.js et les vérifications sur la vraie base Neon doivent être exécutés depuis le projet connecté : aucune connexion à ta base Neon n'est disponible dans cet environnement, donc V35 n'est pas déclarée appliquée ici.
