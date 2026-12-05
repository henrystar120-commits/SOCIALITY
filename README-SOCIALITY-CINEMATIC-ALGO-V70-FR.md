# SOCIALITY V70 — Introduction cinématique et accueil ALGO

## Objectif

Ce correctif enrichit le premier accueil de SOCIALITY sans remplacer ALGO ni modifier les systèmes de compte, les routes API ou les données Neon.

## Contenu

- Introduction cinématique en trois scènes, d'environ 5,65 secondes, suivie d'une transition de sortie.
- Signature sonore synthétisée via Web Audio, désactivée par défaut et activable explicitement par l'utilisateur.
- Bouton « Passer » accessible pendant l'introduction.
- Présentation d'ALGO en trois séquences courtes, avec les expressions existantes `welcome`, `curious`, `excited` et `speaking` lorsque la voix est en cours de lecture.
- Apparence ALGO conservée : composant `AlgoFace`, visage, contour LED et animations déjà présents. Le correctif n'installe pas un second assistant.
- Texte révélé progressivement, avec prise en compte de `prefers-reduced-motion`.
- Lecture vocale via la synthèse vocale native du navigateur, uniquement après action de l'utilisateur avec « Écouter ALGO ».
- Étape de configuration conservant les centres d'intérêt, le style d'utilisation, le type de compte et la confidentialité pour la première connexion.
- Possibilité de revoir l'accueil depuis Paramètres.
- Le mode « revoir l'accueil » est en lecture seule : il ne réécrit pas le type de compte, la confidentialité, les préférences ou les marqueurs de première connexion.
- Adaptations PC, tablette et mobile, avec zones de sécurité et petits breakpoints.

## Pré-requis

Ce correctif est destiné au projet SOCIALITY V70 qui possède déjà :

1. le patch principal SOCIALITY V70 ;
2. le redesign TOP BAR V70 ;
3. le patch MOBILE NATIVE V2.

Ne pas appliquer ce patch sur V71. La branche de travail reste V70.

## Installation

1. Faire une copie de sauvegarde du projet.
2. Extraire le contenu de l'archive à la racine du dépôt SOCIALITY.
3. Conserver les chemins de fichiers et accepter le remplacement des fichiers fournis.
4. Depuis le dossier du projet, exécuter :

```powershell
npm.cmd run check:intro:algo:v70
npm.cmd run check:sociality
npm.cmd run build
```

Le contrôle d'introduction est également inclus dans `prebuild` et `check:sociality`.

## Première connexion

- Si l'utilisateur n'a jamais terminé l'accueil, SOCIALITY affiche l'introduction puis ALGO et l'étape de configuration.
- « Passer » sur l'introduction va directement à la configuration initiale.
- « Passer » dans la présentation d'ALGO va également à la configuration initiale.
- Une fois la configuration terminée, les marqueurs existants sont conservés et l'accueil ne se répète pas à chaque connexion.

## Revoir l'accueil

Dans Paramètres, « Revoir l'accueil de SOCIALITY » relance l'introduction et les trois séquences ALGO. À la fin, un écran permet de retourner dans SOCIALITY. Cette révision n'appelle pas l'enregistrement de la configuration initiale et ne modifie donc pas les préférences du compte.

## Audio et confidentialité

- Le son de l'introduction est facultatif, désactivé initialement, et sa préférence est enregistrée localement sur l'appareil.
- Les tonalités sont générées localement par Web Audio ; aucun fichier audio externe n'est téléchargé.
- La voix d'ALGO utilise `speechSynthesis` du navigateur. Elle n'est déclenchée qu'après clic. La disponibilité, la voix française et le rendu dépendent de l'appareil et du navigateur.
- Aucun contenu de conversation n'est envoyé à un fournisseur IA par ce parcours d'accueil.

## Aucune migration

Aucune migration SQL, aucun changement de schéma, aucune nouvelle route API et aucune suppression de donnée utilisateur ne sont inclus.
