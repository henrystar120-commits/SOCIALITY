# SOCIALITY — Correctif critique du flux Réels V47

## Cause du plantage identifiée

Dans la carte de chaque Réel, le rendu React parcourait `filteredReels` avec la variable `reel`, mais le bouton de favori référençait `post.id`. Dès qu'au moins un Réel était rendu, cette variable n'existait pas dans ce scope et déclenchait une `ReferenceError` pendant le rendu. Cela pouvait faire échouer toute la page au lieu d'afficher le flux.

Le bouton utilise maintenant l'identifiant de la variable réellement parcourue (`reel.id`). Le contrôle V47 ajouté au prébuild empêche la réintroduction de cette référence.

## Modifications livrées

- Correction de la référence JavaScript qui faisait planter le rendu des Reels.
- Nouvelle API `GET /api/reels`, qui récupère directement les publications vidéo publiées depuis PostgreSQL.
- Respect des règles serveur de visibilité : auteur, public, abonnés et amis proches.
- Chargement du flux lors de l'ouverture de Réels, avec état de chargement, état vide réel et nouvelle tentative sans actualiser toute l'application.
- Gestion locale des erreurs de lecture vidéo avec bouton de nouvelle tentative.
- Préchargement prioritaire de la vidéo active et des métadonnées de la vidéo suivante ; les autres vidéos ne sont pas préchargées.
- Détection de la première vidéo dans une publication contenant plusieurs médias, au lieu de supposer que le premier média est toujours une vidéo.
- Ajout de `check-sociality-reels-v47.mjs` aux contrôles `prebuild` et `check:sociality`.

## Fichiers inclus dans ce ZIP

- `src/app/page.js`
- `src/app/api/reels/route.js`
- `scripts/check-sociality-reels-v47.mjs`
- `package.json`
- `README-SOCIALITY-REELS-V47-FR.md`

Aucune migration SQL ni nouvelle variable d'environnement n'est requise par ce correctif.

## Installation GitHub

1. Extraire ce ZIP.
2. Dans GitHub, ouvrir le dépôt SOCIALITY puis **Add file → Upload files**.
3. Déposer les fichiers extraits en conservant leurs dossiers (`src/...`, `scripts/...`) et remplacer `package.json`.
4. Valider avec **Commit changes**.

Ne téléverser aucun `.env`, `.env.local`, secret ou dossier `node_modules`.

## Vérifications effectuées ici

- Contrôle structurel V47 : OK.
- Contrôle de l'intégrité SOCIALITY : OK.
- Contrôle SIS V41 : OK.
- Contrôle ALGO V44 et V46 : OK.
- Contrôle média Neon/S3 V45 : OK.
- Contrôle de la version bêta V1 : OK.
- Contrôle des routes Vercel/Node : OK, 51 points d'entrée analysés et aucune route corrigée automatiquement.
- Syntaxe Node des nouvelles routes et du script de contrôle : OK.

Le build Next.js complet et les essais dans un navigateur authentifié n'ont pas pu être exécutés dans l'environnement de préparation : l'installation des dépendances a dépassé le délai disponible. Le correctif ne doit donc pas être présenté comme validé en production avant le déploiement et les essais réels après connexion, actualisation, navigation depuis l'accueil, et sur mobile.

## Extension V48 incluse dans le ZIP combiné

Le ZIP combiné ne se limite pas au correctif Reels : il inclut maintenant le moteur de traitement FFmpeg asynchrone, les variantes HLS, les profils Standard et Pro, le suivi des jobs créateur ainsi que le Video Control Center décrit dans `README-SOCIALITY-VIDEO-ENGINE-V48-FR.md`.

Limite à retenir : les améliorations exécutées sont des filtres vidéo FFmpeg, pas un modèle neuronal d'IA. Le 2160p peut être natif si la source est déjà 4K, ou rééchantillonné en Pro depuis une source Full HD ; dans ce dernier cas, il ne recrée pas les détails perdus. Le ZIP ne prétend pas non plus avoir activé toutes les fonctions de modération, de paiement et de communication du vaste cahier des charges initial.
