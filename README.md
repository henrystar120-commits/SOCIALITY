# SOCIALITY — restauration de l'ancienne application + réparation interne

Cette livraison repart du ZIP principal `SOCIALITY-main (8).zip`. Elle conserve l'application SOCIALITY historique et rétablit son fonctionnement avec son propre backend et son propre schéma Neon.

## Ce qui est conservé

- L'interface et l'expérience utilisateur originales : page principale, connexion/inscription, navigation PC/mobile, profils, Discover, Réels, stories, messagerie, Premium, ALGO, PWA et administration.
- Les routes API SOCIALITY existantes et leurs contrôles d'accès.
- Les tables historiques `sociality_users`, `sociality_sessions`, `sociality_posts`, `sociality_follows`, `sociality_conversations`, etc.
- Les migrations et les styles de la version principale.

Aucun fichier original de l'archive principale n'a été supprimé. Les 482 fichiers originaux sont présents ; seuls `package.json` (scripts de nettoyage et de vérification) et ce `README.md` (consignes de restauration) ont été adaptés. Six fichiers complémentaires assurent la compatibilité, le nettoyage et la documentation.

## Comment le nouveau correctif est relié

Le starter autonome `SOCIALITY V1 COMPLETE` utilisait un deuxième schéma (`users`, `sessions`, `posts`, `conversations`) et son propre système d'authentification. Le copier par-dessus SOCIALITY aurait fait apparaître une base vide aux utilisateurs et remplacé l'interface historique.

Cette livraison ne lance donc pas deux systèmes parallèles. Elle garde les services internes natifs de SOCIALITY, qui couvrent déjà les publications, réactions, commentaires, stories, abonnements, messagerie, notifications, médias et administration, avec les permissions et règles de confidentialité du projet principal.

Un alias `/api/feed` est ajouté pour les clients qui utilisent le nom de route V1 ; il délègue à `/api/posts` et utilise les tables `sociality_*`. Les API historiques restent la source de vérité.

## Comptes et base Neon — lire avant déploiement

- La livraison ne contient aucune migration destructive et n'exécute aucune commande SQL sur Neon.
- Elle ne crée pas de nouvelle base et ne bascule pas l'authentification vers une table `users` vide.
- **Ne lance pas** les migrations du starter autonome `001_initial_schema.sql` et `002_social_platform.sql` sur la base Neon historique.
- Ne supprime, ne réinitialise et ne remplace pas les tables `sociality_*`.
- Si le projet Neon et sa branche de production n'ont pas été supprimés ou réinitialisés, les comptes historiques doivent toujours être dans `sociality_users`. Une reconnexion peut être nécessaire après le changement de cookie de session.

Le fichier `CHECK-ANCIENS-COMPTES-READONLY.sql` est une vérification strictement en lecture seule ; il n'est pas nécessaire de l'exécuter pour déployer.

## Déploiement GitHub / Vercel

1. Décompresser cette archive.
2. Téléverser **le contenu de l'archive** à la racine du dépôt `henrystar120-commits/SOCIALITY`, branche `main` (les chemins doivent commencer par `src/`, `scripts/`, `migrations/`, etc., et non par un dossier parent).
3. Remplacer les fichiers de mêmes chemins et valider le commit.
4. Garder les variables d'environnement Vercel/Neon actuelles ; ne pas créer de nouvelle base pour cette livraison.
5. Laisser Vercel installer et compiler le projet.

Le projet cible Node.js `22.x`. Le hook `prebuild` retire uniquement les chemins identifiés comme propres au starter V1, puis exécute les vérifications de cohérence SOCIALITY. Il ne touche pas à Neon ni aux tables de comptes.

## Vérifications

`npm run check:sociality` a été exécuté localement sur cette archive et tous les contrôles statiques disponibles sont passés, y compris les vérifications des routes API, de l'authentification, de la messagerie, des médias, de l'identité, de la modération, de Premium et de la navigation mobile.

Le build Next.js de production et une connexion réelle à Neon/Vercel ne peuvent pas être certifiés hors de ton environnement de déploiement. Le résultat Vercel restera le test final.
