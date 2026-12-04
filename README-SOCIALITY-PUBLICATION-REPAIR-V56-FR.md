# SOCIALITY — réparation publication photo/vidéo V56

## Cause identifiée

Le code exécuté par SOCIALITY lit `sociality_posts.download_allowed` et `sociality_posts.premium_no_watermark_allowed`, mais la base Neon connectée ne possède pas au moins la première de ces colonnes. PostgreSQL renvoie donc `column p.download_allowed does not exist` pendant les lectures et la finalisation des publications.

Le voyant « Neon PostgreSQL OK » confirme que la connexion SQL répond. Le voyant « Neon Object Storage OK » confirme le test serveur d'écriture/lecture/suppression du bucket. Ces deux contrôles ne prouvaient pas que toutes les colonnes et tables attendues par le code de publication existaient. Le panneau administrateur vérifie maintenant aussi le schéma photo/vidéo réellement attendu.

## Contenu de V56

- Migration additive et rejouable `migrations/20261204_sociality_publication_repair_v56.sql` : ajoute les deux colonnes de permissions manquantes ; complète les colonnes de suivi vidéo ; restaure la file durable, ses réglages, les tables de variantes HLS, de workers et d'audit utilisées par le moteur vidéo V48.
- Contrôle serveur avant l'envoi : les API photo et vidéo vérifient les colonnes et tables requises avant de délivrer une URL d'envoi. En cas de schéma incomplet, elles bloquent avant le transfert et renvoient un code exploitable.
- Lectures du fil et des Réels tolérantes aux anciens schémas : les permissions absentes sont lues comme `false` en attendant la migration, au lieu de faire échouer la lecture.
- Le Studio vidéo affiche la raison et le code d'échec dans son état de publication ; l'export local reste conservé.
- Le centre administrateur affiche désormais une ligne dédiée « Schéma publication photo/vidéo ». Le statut général ne s'affiche « LIVE » que lorsque PostgreSQL, SIS, stockage et schéma publication sont tous prêts.
- Le contrôle V56 est intégré à `prebuild` et `check:sociality`.

## Installation GitHub

1. Extraire le ZIP.
2. Téléverser les fichiers en conservant exactement leur arborescence à la racine du dépôt SOCIALITY.
3. Remplacer les fichiers existants lorsqu'ils sont présents.
4. Commit les changements et laisser le déploiement se terminer.

Le ZIP contient les fichiers nouveaux/modifiés cumulés depuis le projet source fourni, y compris les correctifs V53–V55 précédents.

## Étape Neon obligatoire — exécuter V56

Le déploiement GitHub ne peut pas modifier les tables de ta base. Après le déploiement du code :

1. Ouvre le projet Neon utilisé par l'environnement Production de SOCIALITY.
2. Sélectionne la même branche et la même base que celle visée par `DATABASE_URL` sur l'hébergement.
3. Ouvre **SQL Editor**.
4. Ouvre `migrations/20261204_sociality_publication_repair_v56.sql` depuis le ZIP, copie tout son contenu et exécute-le une seule fois.
5. Reviens dans SOCIALITY, actualise le Centre administrateur puis vérifie la ligne **Schéma publication photo/vidéo**.

La migration est conçue pour être rejouable et ne supprime aucune publication ni aucun média. Elle requiert les tables de base `sociality_users`, `sociality_posts` et `sociality_post_media` (V38). Si Neon indique qu'une table prérequise manque, ne force pas la migration : le schéma de base ciblé n'est pas encore au niveau attendu.

## Validation après déploiement

- La ligne « Schéma publication photo/vidéo » doit afficher **OK**.
- Le test Neon Object Storage doit rester **OK**.
- Publie ensuite une petite image, puis vérifie qu'elle apparaît après actualisation du fil.
- Fais ensuite un essai vidéo MP4/WebM conforme aux limites actuelles de l'application.

Si le contrôle de schéma est vert mais que le navigateur échoue pendant le PUT, le problème restant est au niveau de la requête navigateur vers l'endpoint S3 (réseau/CORS, URL signée ou origine utilisée), et non de la colonne PostgreSQL. Le test d'écriture lancé côté serveur ne simule pas à lui seul un PUT lancé depuis le navigateur.

## Tests effectués ici

- `npm run check:sociality` : réussi, toutes les vérifications existantes et V56 passent.
- Analyse syntaxique Node des routes et helpers JavaScript modifiés : réussie.
- Analyse syntaxique JSX/React de `src/app/page.js` et `src/app/video-studio-pro.jsx` : réussie.
- Build Next.js complet non exécuté ici : le dossier source fourni ne contient pas `node_modules`.
- La migration n'a pas été exécutée sur ton Neon : je n'ai pas accès à ton projet/base distante depuis cet environnement.
