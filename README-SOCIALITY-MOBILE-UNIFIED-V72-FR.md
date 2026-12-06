# SOCIALITY V72 — Unification PC / mobile

## Objectif

Le téléphone doit retrouver la même expérience et les mêmes destinations que la version PC. On conserve les composants et les fonctions existantes ; seule la présentation s'adapte à la largeur, aux zones tactiles et aux petits écrans.

## Comparaison des vidéos du 6 décembre 2026

Les vidéos montrent le même fil, les mêmes Stories, le même compositeur et les mêmes zones de profil, mais l'interface mobile n'est pas alignée sur la version PC :

- Le dock mobile affichait simultanément les destinations PC et le groupe mobile, produisant deux rangées, des entrées Accueil/Profil en double et un bouton Créer décalé.
- Le groupe mobile remplaçait Réels et Messages par Découvrir et Notifications. V72 réutilise sur téléphone la même navigation que sur PC : Accueil, Réels, Créer, Messages, Profil. Découvrir reste disponible dans le menu principal ; Messages et Notifications restent également accessibles depuis la barre supérieure comme sur PC.
- Les quatre raccourcis du menu principal étaient comprimés sur une ligne et Premium était tronqué. Ils passent en grille 2 × 2 sur téléphone seulement.
- Le contenu réserve maintenant l'espace correspondant à un seul dock, avec la zone de sécurité du téléphone.

Les onglets du profil restent une rangée horizontale défilante : à 304 px, le début de l'onglet suivant peut être visible pour indiquer que d'autres onglets sont accessibles en glissant. Ce comportement est volontaire, pas une perte de contenu.

## Fichiers inclus

- `src/app/layout.js` — charge les feuilles topbar et Mobile Native V1/V2, puis le correctif V72.
- `src/app/sociality-mobile-unified-v72.css` — navigation PC commune sur mobile, dock sur une rangée et menu compact.
- `src/app/sociality-mobile-native-v1.css` et `sociality-mobile-native-v2.css` — styles mobiles existants conservés comme dépendances.
- `src/app/sociality-topbar-v70-refresh.css` — top bar existante conservée.
- `scripts/check-sociality-mobile-unified-v72.mjs` — contrôles statiques.

Aucune route API, migration SQL, table Neon, publication, conversation, média, identité ou règle d'autorisation n'est modifiée.

## Installation

1. Faire une copie du projet SOCIALITY.
2. Extraire l'archive à la racine du dépôt en conservant exactement les chemins.
3. Depuis le dossier du projet, exécuter :

```powershell
node scripts/check-sociality-mobile-unified-v72.mjs
npm.cmd run build
```

4. Déployer le projet, puis vérifier les vues téléphone et PC.

Le correctif suppose que `src/app/page.js` contient déjà la navigation Mobile Native V2 avec les classes `sociality-desktop-dock-item`, `sociality-mobile-dock-item` et `data-mobile-layout="native-v2"`.
