# SOCIALITY V51 — Story fidèle à l'aperçu et publication photo

## Ce correctif répare le rendu après publication

- Le lecteur de Story reprend la composition du studio : canevas portrait 9:16, média pleine surface en `object-cover`, voile de contraste, avatar/en-tête, texte superposé, position/alignement/police/couleur, stickers interactifs et audio.
- L'image ou la vidéo n'est plus affichée dans un petit bloc séparé au-dessus du texte. La Story publiée ressemble maintenant à son aperçu de création.
- L'API Stories ajoute toujours `media_url` et `audio_url`, même si l'auteur n'a pas de contexte de confidentialité personnalisé. Les quiz continuent de ne révéler la bonne réponse qu'à leur propriétaire.
- Le mapper client sait reconstruire les URL de média/audio à partir des identifiants en dernier recours.
- Le composer photo conserve sa zone de contenu défilante et son pied de fenêtre fixe avec le bouton « Publier la photo » accessible.
- Le menu compact du projet (version précédente de ce correctif) est conservé ; aucune refonte de navigation ou authentification n'est effectuée.

## Fichiers inclus

- `src/app/page.js`
- `src/app/api/stories/route.js`
- `src/lib/client/sociality-api.js`

## Installation

Téléverser les trois chemins à la racine du dépôt SOCIALITY via GitHub → Add file → Upload files, puis commit. Le déploiement Vercel s'effectue ensuite automatiquement.

Aucune migration SQL, aucun secret et aucun worker ne sont modifiés.

## Vérifications effectuées dans cette préparation

- Contrôle syntaxique JavaScript/JSX par le parseur TypeScript : à exécuter après génération.
- Vérification de la présence de la logique de média, d'apparence et des contrôles interactifs dans le lecteur.
- Vérification du bloc serveur pour la génération systématique des URL de média/audio.

Un build Vercel complet et un test navigateur réel nécessitent le dépôt et l'environnement de déploiement ; ils ne sont pas déclarés réussis ici.
