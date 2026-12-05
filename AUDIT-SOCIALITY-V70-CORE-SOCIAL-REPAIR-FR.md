# AUDIT — SOCIALITY V70 / Socle social

## Résumé

Les symptômes signalés — recherche qui ne trouve personne, abonnements inopérants, conversations qui ne s'ouvrent pas, messagerie vide et ancienne carte de publication qui reste après suppression — sont compatibles avec une défaillance du socle API/Neon et plusieurs fragilités dans le client. Ils ne prouvent pas à eux seuls que la base de production est vide. Le correctif sépare maintenant l'état « réellement vide » d'une API ou d'un schéma indisponible.

## Causes techniques identifiées dans le code

### 1. Recherche de membres

La recherche comparait `sociality_users.id` directement à un paramètre typé texte (`id <> $1::text` dans la variante précédente). Si la colonne est UUID, PostgreSQL peut refuser l'opérateur UUID/TEXT. La requête compare maintenant `id::text <> $1`, accepte un préfixe `@`, vérifie les tables/colonnes requises et remonte un diagnostic exploitable.

### 2. Abonnements et variantes UUID/TEXT

Les lectures des abonnés/abonnements, les relations et les contrôles de blocage utilisent des comparaisons normalisées pour éviter les erreurs de type entre installations historiques. La mutation conserve la vérification d'authentification, le contrôle des blocages, les demandes de compte privé, la transaction et l'idempotence.

### 3. Discover

La requête de classement des créateurs contenait une jointure brute `sociality_follows.following_id = sociality_users.id`. Elle est normalisée en comparaison texte. Discover vérifie désormais ses relations/colonnes avant la requête et renvoie les détails du schéma manquant au lieu d'un message générique. Les éléments de média sont également inclus dans les lignes de découverte.

### 4. Messagerie

- L'ouverture d'une conversation ne dépend plus du succès d'une seconde lecture de la liste : après la confirmation POST du serveur, le client ouvre immédiatement l'identifiant retourné. Le rafraîchissement de la liste est secondaire.
- L'historique textuel reste lisible lorsque la table optionnelle `sociality_media_assets` n'est pas installée. Le chargement des messages texte ne dépend plus de la présence des pièces jointes.
- Les jointures de participants et d'identifiants sont normalisées.
- Les routes de demandes de message pré-vérifient le schéma requis et normalisent les jointures utilisateur.
- Les demandes en attente restent soumises aux protections prévues : limites de premier contact, blocages et préférences de messagerie.

### 5. Confidentialité des profils

La lecture des préférences de confidentialité compare maintenant les identifiants utilisateur en texte, ce qui tolère les schémas historiques TEXT/UUID sans désactiver les règles de visibilité.

### 6. Publication supprimée mais carte encore visible

La suppression d'une publication déjà absente du serveur est maintenant idempotente : le serveur confirme `alreadyAbsent: true` après authentification et le client retire la copie périmée de ses surfaces (fil, profil, Discover, Réels et états associés). Une réponse `POST_NOT_FOUND` d'un ancien déploiement est également traitée comme un nettoyage local de la carte ancienne.

### 7. Préparation de la base Neon

Le script de réparation vérifie d'abord le socle historique. Il permet à V35 de créer/réparer `sociality_post_media`, puis contrôle ses colonnes avant V51/V62. Il refuse de fabriquer des tables principales manquantes. La séquence applique seulement des migrations additives/rejouables : V35, V30, V51, V62, V69, V70.

## Contrôles exécutés dans l'espace de travail

- Syntaxe Node.js : routes et scripts modifiés vérifiés.
- Transpilation JSX de `src/app/page.js` : zéro diagnostic de syntaxe.
- `npm run check:sociality` : suite complète passée, y compris les contrôles V69, V70, Top Bar, Mobile Native V2, présentation ALGO, suppression/éditeur photo et réparation du socle.
- `scripts/check-sociality-core-repair-v70.mjs` : 26/26.
- `scripts/check-sociality-post-delete-photo-editor-v70.mjs` : 27/27.

## Limites non négociables

- La base Neon de production n'est pas connectée à cet environnement : les migrations n'ont pas été exécutées sur la base réelle.
- Les tests avec deux sessions utilisateurs réelles n'ont pas été exécutés.
- Le build Next.js complet a été tenté, mais l'environnement n'a pas le binaire `next` (`next: not found`). Le build doit être vérifié après installation des dépendances (`npm.cmd ci`) localement ou par la CI Vercel.
- Les performances de livraison temps réel ne sont pas transformées en WebSocket : l'interface actuelle actualise les messages par polling périodique.
- Aucun utilisateur, publication, abonnement ou message fictif n'a été créé. Aucune purge de données n'a été exécutée.

## Conclusion honnête

Les correctifs de code sont préparés et les vérifications structurelles locales passent. Les symptômes de production ne peuvent être considérés comme réparés qu'après application/vérification des migrations sur la même branche Neon que Vercel, déploiement de ces fichiers, `GET /api/health/social-core` avec `ready: true`, puis essais avec deux comptes réels.
