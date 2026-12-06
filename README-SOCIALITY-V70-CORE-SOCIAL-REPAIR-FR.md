# SOCIALITY V70.1 — Full patch : socle social + identité

Ce correctif est un patch incrémental complet pour le projet SOCIALITY V70. Il vise en priorité les parcours qui semblaient vides ou inopérants : recherche de membres, abonnements, demandes d'abonnement, conversations, messages, Discover et retrait des anciennes cartes de publications déjà supprimées.

## Correctif de compilation intégré

Cette archive reprend intégralement les 55 entrées du patch V70 fourni et remplace uniquement `src/lib/server/sociality.js` par sa version corrigée. Elle ajoute l’export nommé `identityBadgesForUser(user)`, attendu par les routes API et absent du fichier V70 initial. Les autres fichiers du patch V70 sont conservés.

## Avant installation

1. Faire une copie du projet local.
2. Vérifier que le dépôt correspond bien à la branche V70 déployée en production.
3. Ne pas ajouter de fausses tables ni de faux comptes pour contourner un schéma incomplet.
4. Ne jamais publier `DATABASE_URL` dans GitHub ni la transmettre dans une conversation.

## Fichiers

Le ZIP respecte l'arborescence du projet. Il met à jour les routes sociales, le diagnostic de schéma, les utilitaires serveur, la page principale, les scripts et les tests. Il ne contient ni `node_modules`, ni `.git`, ni fichier `.env`.

## Installation Windows / PowerShell

À la racine du dossier SOCIALITY :

```powershell
# À faire seulement si les dépendances locales ne sont pas installées
npm.cmd ci

# Contrôles ciblés avant d'accéder à Neon
npm.cmd run check:core-repair:v70
npm.cmd run check:post-delete:photo-editor:v70

# Contrôle complet du projet
npm.cmd run check:sociality
```

### Appliquer le socle de base sur Neon

1. Dans `.env.local`, définir `DATABASE_URL` avec la chaîne de connexion de la branche Neon Production réellement utilisée par le projet Vercel. Ne pas mettre cette chaîne dans un fichier suivi par Git.
2. Exécuter :

```powershell
npm.cmd run db:repair:social:v70
```

3. Le script affiche le nom de la base, sans afficher l'URL ni le mot de passe. Il vérifie le socle historique avant toute écriture.
4. Si les tables historiques indispensables sont absentes, le script s'arrête sans appliquer de migration. Il faut alors retrouver/appliquer les migrations de base V1–V26 correspondantes. Ne crée pas des tables vides à la main.
5. Si le pré-contrôle réussit, relire la base cible puis saisir exactement :

```text
APPLIQUER-SOCIALITY-CORE-V70
```

Le script applique les migrations additives/rejouables dans cet ordre : V35, V30, V51, V62, V69 et V70. Après V35, il vérifie explicitement que `sociality_post_media` existe et possède ses colonnes avant de poursuivre vers V51/V62. Les contenus et comptes existants ne sont pas purgés.

### Vérification après migration

Redéployer la même branche V70 sur Vercel, puis ouvrir :

```text
/api/health/social-core
```

Le résultat attendu est `ready: true`, avec `features.authentication.ready`, `features.follows.ready`, `features.messaging.ready` et `features.discover.ready` tous à `true`.

Si `ready` vaut `false`, le JSON liste `missingRelations` et `missingColumns`. Corriger le schéma indiqué avant de tester les interactions. Vérifier que Vercel et le script local utilisent bien la même branche/base Neon.

## Test fonctionnel conseillé avec deux comptes de test existants

1. Se connecter au compte A.
2. Dans la recherche, essayer le pseudo du compte B, avec ou sans `@`.
3. Ouvrir le profil B et utiliser « Suivre ». Un compte public doit produire un abonnement confirmé. Un compte privé doit créer une demande en attente.
4. Depuis le profil B, choisir « Message ». La conversation doit s'ouvrir après confirmation du serveur, sans attendre que la liste des conversations soit rechargée.
5. Si le premier contact est soumis à une demande, A peut envoyer jusqu'à trois messages initiaux. B doit ouvrir « Messages → Demandes » puis accepter la demande pour poursuivre l'échange.
6. Recharger l'application et contrôler que la relation et l'historique viennent toujours de Neon.

Les préférences de confidentialité peuvent empêcher certains messages : `everyone`, `followers`, `friends` ou `nobody`. Un refus issu de ce réglage n'est pas un bug à contourner.

## Build

```powershell
npm.cmd run build
```

Le build doit être exécuté sur la machine du projet ou dans la CI Vercel, où les dépendances du `package-lock.json` peuvent être installées.
