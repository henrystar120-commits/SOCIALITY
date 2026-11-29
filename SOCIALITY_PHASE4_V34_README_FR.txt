SOCIALITY — V34 / DÉMARRAGE PHASE 4 + CORRECTIFS STORIES & PROFIL

OBJECTIF DE CETTE LIVRAISON
1. Corriger le schéma absent qui empêchait les stories avec média d'être insérées.
2. Rendre l'upload des photos de profil et bannières plus tolérant aux MIME envoyés par les navigateurs mobiles.
3. Corriger la lecture des fichiers BYTEA PostgreSQL quand le driver renvoie un Uint8Array.
4. Ajouter un diagnostic authentifié des tables/colonnes nécessaires.
5. Démarrer le Video Studio Phase 4 avec plusieurs médias, réordonnancement, trim individuel, pistes vidéo/audio/texte, sauvegarde locale IndexedDB et export WebM/MP4 selon le navigateur.

PRÉREQUIS
- Le dépôt doit déjà contenir les bases SOCIALITY et les routes d'authentification.
- Conserver src/lib/server/sociality.js et la configuration Cloudflare/Hyperdrive.
- Cette livraison est un patch incrémental, pas une reconstruction du dépôt.

ÉTAPE 1 — MIGRATION NEON (OBLIGATOIRE)
1. Ouvrir Neon > SQL Editor.
2. Copier le contenu de migrations/20261129_sociality_phase4_media_repair_v34.sql.
3. Exécuter le script en entier.
4. Vérifier que Neon affiche une exécution réussie.

La migration V34 est additive et idempotente. Elle regroupe les dépendances qui pouvaient manquer si certaines anciennes migrations n'avaient pas été exécutées : colonnes de personnalisation/profil V27, table média privé V29, stockage avatar/bannière V31, tables médias/vues/amis proches V32, puis réponses/highlights/audio/Discover V33. Elle ajoute notamment profile_customization, qui est lu par GET /api/profile après un upload : son absence pouvait faire échouer la relecture du profil après que le fichier avait déjà été écrit.
Elle ne supprime ni utilisateur ni publication et n'écrase pas les préférences déjà enregistrées. Elle suppose que les tables socles sociality_users et sociality_stories existent déjà.

ÉTAPE 2 — GITHUB
1. Extraire le ZIP à la racine du dépôt SOCIALITY.
2. Ouvrir GitHub > dépôt SOCIALITY > branche main.
3. Add file > Upload files.
4. Glisser le contenu extrait en gardant exactement l'arborescence src/, migrations/ et scripts/.
5. Commit changes.

Ne supprimer aucun fichier existant. Ne remplacer ni src/lib/server/sociality.js, ni package.json, ni les fichiers de configuration de déploiement.

ÉTAPE 3 — DIAGNOSTIC APRÈS DÉPLOIEMENT
Se connecter à SOCIALITY puis ouvrir :
/api/health/social-features

Le diagnostic affiche profileMedia.ready, stories.ready et les tables/colonnes manquantes. Il est authentifié et ne renvoie aucune donnée personnelle.
Si migrationV34Ready vaut false, relancer le SQL V34 et réessayer.

CORRECTIFS STORIES
- Validation par signature réelle du fichier au lieu de dépendre uniquement de file.type.
- JPG/PNG/WebP, MP4/WebM et MOV détectés avec leurs signatures.
- Message d'erreur précis en cas de migration manquante.
- Bouton bloqué durant l'envoi pour éviter les doubles publications.
- Routes d'enregistrement des vues et de gestion des amis proches incluses.
- Taille story : 4 Mo maximum par média, selon la limite BYTEA actuelle.

CORRECTIFS PHOTO DE PROFIL / BANNIÈRE
- MIME déterminé depuis le contenu réel du fichier (et extension de secours).
- JPG/PNG/WebP.
- Photo de profil : 4,7 Mo maximum ; bannière : 5 Mo maximum.
- Relecture du profil via GET après l'upload pour confirmer la valeur venant du serveur.
- Lecture compatible Buffer et Uint8Array côté route média.

PHASE 4 — VIDEO STUDIO PRO (PREMIÈRE ÉTAPE)
- Import de plusieurs clips vidéo et photos.
- Réordonnancement des clips.
- Découpage début/fin par clip.
- Piste audio personnelle et piste texte.
- Cadrage cover/contain, formats 9:16, 1:1 et 16:9, vitesse globale.
- Sauvegarde automatique locale IndexedDB et reprise d'un brouillon sur le même appareil.
- Export réel côté navigateur avec Canvas + MediaRecorder (WebM ou MP4 si le navigateur le produit).

LIMITES EXPLICITES
- Les brouillons ne sont pas encore synchronisés entre appareils.
- L'éditeur n'a pas encore transitions avancées, sous-titres, voix off, effets professionnels, caméra intégrée ni vrai multipiste audio indépendant.
- La publication vidéo serveur est volontairement désactivée. Le projet n'a pas encore de bucket R2/S3 (stockage objet durable) configuré. Ne pas déclarer une vidéo publiée tant qu'un upload objet résumable, une validation serveur et une insertion du média au fil ne sont pas opérationnels.
- Les stories restent stockées dans PostgreSQL BYTEA avec une limite de 4 Mo : à remplacer par R2 avant une bêta élargie.
- Si la publication échoue encore après la migration, ouvre /api/health/social-features avec une session active et partage le JSON (sans cookie ni donnée privée) : il indiquera les tables/colonnes manquantes. Les codes HTTP 413/415 signifient respectivement taille dépassée ou format/signature refusé, pas une erreur de session.

VÉRIFICATIONS
Exécuter depuis la racine du dépôt :
node scripts/check-sociality-phase4-v34.mjs

Ce script vérifie l'existence des fichiers et analyse la syntaxe JS/JSX. Il ne remplace pas un build complet ni les tests réseau sur Neon/Cloudflare.
