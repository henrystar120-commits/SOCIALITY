# SOCIALITY — réparation globale V54

## Objectif

Cette livraison consolide la chaîne de publication photo/vidéo et corrige plusieurs cas où une erreur réseau ou une réponse PostgreSQL ambiguë pouvait supprimer un fichier alors que la publication avait déjà été enregistrée.

## Correctifs appliqués

- **Publication photo/vidéo classique :** après un échec, SOCIALITY vérifie dans PostgreSQL si les objets sont déjà liés à une publication avant de les supprimer. Si la base ne permet pas de confirmer l'état, les fichiers sont conservés plutôt que de risquer de casser une publication existante.
- **Compositeur :** une fois la requête `complete` envoyée, le navigateur ne déclenche plus de requête `abort` concurrente. Cela évite de supprimer le fichier pendant que le serveur peut encore valider la publication.
- **Vidéo du Studio :** le nettoyage vérifie également que le média n'a pas déjà été rattaché à une publication avant toute suppression.
- **Ancien parcours multipart :** les routes de création et de modification conservent les objets lorsque l'accusé de réception de `COMMIT` est ambigu. Une transaction peut avoir été validée côté Neon même si la connexion a été interrompue juste après.
- **Documentation du stockage :** correction de la dépendance SQL annoncée. Le dépôt fourni ne contient pas de migration V52. La route V53 utilise la table de médias de V38 et les champs d'identité V41 ; V48 est nécessaire aux traitements vidéo du Studio. La variable `AWS_REGION` est également rappelée, car les routes génériques utilisant le Files SDK en ont besoin.
- **Contrôle pré-build :** ajout d'un contrôle V54 aux commandes `prebuild` et `check:sociality` pour éviter la régression de ces protections.

Aucun fichier utilisateur n'est volontairement supprimé par ce patch. Aucun changement d'interface n'est introduit.

## Fichiers à téléverser dans GitHub

Le ZIP ne contient que les fichiers nouveaux ou modifiés :

- `package.json`
- `README-SOCIALITY-MEDIA-PUBLISH-V53-FR.md`
- `README-SOCIALITY-GLOBAL-REPAIR-V54-FR.md`
- `PATCH_CONTENTS.txt`
- `src/app/page.js`
- `src/app/api/posts/media-upload/route.js`
- `src/app/api/posts/video-upload/route.js`
- `src/app/api/posts/route.js`
- `src/app/api/posts/[id]/route.js`
- `scripts/check-sociality-global-repair-v54.mjs`

## Installation GitHub

1. Téléverse le contenu du ZIP dans le dépôt SOCIALITY avec **Add file → Upload files**.
2. Conserve exactement l'arborescence `src/...` et `scripts/...`.
3. Fais un commit, par exemple : `SOCIALITY V54 — global media reliability repair`.
4. Laisse le déploiement Vercel se terminer, puis consulte les journaux de build.

Ce patch ne contient **aucune migration SQL**. Ne relance pas V35, V38, V41, V48 ou une migration supposée V52 uniquement pour installer ce correctif.

## Configuration de stockage à vérifier dans Vercel

Les variables doivent exister côté serveur et correspondre au projet/à la branche Neon utilisés :

- `DATABASE_URL`
- `AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY`
- `AWS_ENDPOINT_URL_S3`
- `AWS_REGION`
- `NEON_STORAGE_BUCKET` seulement si le bucket n'est pas `uploads`

Le bucket doit rester privé. Son CORS doit autoriser les origines exactes du site SOCIALITY, la méthode `PUT` et l'en-tête `Content-Type` (les requêtes de pré-vérification CORS sont gérées par le navigateur). Ne place aucune de ces valeurs secrètes dans GitHub.

Après déploiement, un Admin/Semi-Admin peut consulter `/api/health/social-features` pour le diagnostic de la base, du schéma et le test réel Neon Object Storage. Le test de santé vérifie temporairement l'écriture, la lecture et la suppression d'un petit objet ; il ne remplace pas un essai depuis le compositeur avec une photo et une vidéo.

## Vérifications effectuées ici

- `npm run check:sociality` : **toutes les vérifications intégrées passent**, dont 11/11 contrôles V53 et 9/9 contrôles V54.
- Analyse syntaxique TypeScript/JSX des **134 fichiers JavaScript/TypeScript** du dépôt : aucune erreur de parsing.
- Les contrôles d'identité V41, ALGO V44/V46, médias V45, Réels V47, moteur vidéo V48, bêta V49/V50 et capacités V51 passent également.

## À propos des anciens contrôles historiques

L'archive conserve aussi des scripts de validation V28/V32/V33/V34/V35 et un ancien `check-hotfix.mjs`. Certains vérifient encore des détails de l'ancienne architecture Cloudflare R2 ou des anciennes interfaces, et peuvent échouer lorsqu'on les lance isolément sur la version Neon/V53 actuelle. Ils ne font pas partie de `npm run check:sociality` ni du `prebuild` actuel. Je les ai laissés inchangés plutôt que de maquiller leurs anciens résultats.

## Ce qui reste à confirmer après téléversement

L'installation des dépendances (`npm ci`) a été tentée, mais le registre npm n'a pas terminé le téléchargement dans l'environnement de vérification. Le build complet Next.js/Vercel n'a donc pas pu être exécuté ici. Je ne peux pas non plus tester le bucket de production, les secrets Vercel ni les comptes Neon depuis cette archive.

Après déploiement, teste successivement une photo, une vidéo MP4/WebM, un carrousel, la lecture après actualisation et la lecture depuis un second compte autorisé. Vérifie également les erreurs réseau/CORS dans les outils du navigateur si un transfert échoue.
