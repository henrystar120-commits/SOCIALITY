# Audit comparatif et correctif — SOCIALITY V72

## Sources

- Vidéo 1 : capture mobile Android, 58,73 s, 304 × 642 encodés.
- Vidéo 2 : capture PC, 42,31 s, 1920 × 1008.
- Sources de projet SOCIALITY V70/V71 et correctifs Mobile Native V2 issus des fichiers de projet disponibles.

## Différences visibles confirmées

| Zone | Capture mobile | Capture PC | Correction V72 |
|---|---|---|---|
| Dock inférieur | Deux groupes affichés en même temps, deux rangées et entrées Accueil/Profil dupliquées. | Une rangée : Accueil, Réels, Créer, Messages, Profil. | Réutilise le groupe PC sur téléphone et masque le groupe mobile parallèle. |
| Destinations | Le dock proposait Découvrir et Notifications à la place de Réels et Messages. | Réels et Messages dans le dock ; Découvrir en haut et Notifications dans la barre supérieure. | Même répartition de destinations que PC, avec adaptation des tailles. |
| Menu principal | Raccourcis sur une ligne étroite, Premium partiellement coupé. | Les quatre raccourcis tiennent sur une ligne. | Grille 2 × 2 uniquement sous 768 px. |
| Fil et composition | Stories, compositeur, filtres et publications dans le même ordre, adaptés en pleine largeur. | Mêmes composants dans une colonne centrale plus large. | Conserve l'empilement mobile et les contenus partagés. |
| Profil | Même identité et statistiques ; onglets de contenus défilants horizontalement. | Profil plus large avec davantage d'espace horizontal. | Règles responsives existantes conservées ; défilement horizontal des onglets maintenu sur petit écran. |

## Cause de la double rangée

`page.js` rend deux groupes de boutons dans le même dock : `.sociality-desktop-dock-item` et `.sociality-mobile-dock-item`. Les règles Mobile Native V2 masquaient le groupe PC sur téléphone et activaient le groupe mobile. Dans la vidéo, les deux groupes sont visibles, ce qui indique que ces règles n'étaient pas chargées/appliquées dans la version capturée. V72 charge les feuilles attendues puis force explicitement le groupe PC commun à tous les appareils et masque l'autre groupe.

## Contrôles effectués

Le script V72 contrôle les imports CSS, les deux groupes de navigation, le choix du groupe PC sous 768 px, la grille à cinq cellules, le raccourci Créer et le menu 2 × 2. Résultat dans l'arbre de vérification fourni : 14/14 contrôles statiques.

Ces contrôles ne remplacent pas un build Next.js, un test navigateur ou une recette sur appareil réel. Le build complet n'est pas déclaré validé ici.

## Limites

Les captures ne permettent pas de confirmer les erreurs d'API, la persistance Neon, le suivi réel, l'envoi de messages, les autorisations ou la suppression des médias. V72 ne touche pas à ces comportements serveur et ne prétend pas les avoir réparés.
