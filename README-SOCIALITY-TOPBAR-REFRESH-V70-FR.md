# SOCIALITY — Refonte de la Top Bar (base V70)

## Objectif

Remplacer l'ancienne barre supérieure, trop chargée et peu hiérarchisée, par un **SOCIALITY GLOBAL HEADER** plus proche des standards d'un réseau social moderne : marque lisible, navigation primaire, recherche, création, messagerie, notifications et accès au compte.

Ce patch cible le dépôt **après application de SOCIALITY V70**. Il ne contient pas V71 et ne modifie ni les migrations Neon, ni les données, ni les routes métier.

## Nouvelle organisation

### À gauche
- Bouton distinct « Menu principal » pour ouvrir le menu général SOCIALITY.
- Logo et nom SOCIALITY cliquables pour revenir à l'accueil.
- Suppression du slogan répétitif « YOUR UNIVERSE » dans la barre.

### Au centre (ordinateur)
- Navigation principale : Accueil, Découvrir et Réels.
- Recherche SOCIALITY avec résultats existants.
- Raccourci clavier réel : `Ctrl + K` sous Windows/Linux et `⌘ + K` sur macOS.

### À droite
- Action « Créer » reliée au centre de création existant.
- Messages avec le compteur non lu déjà fourni par l'application.
- Notifications avec panneau compact et accès aux réglages.
- Avatar ouvrant le menu du compte : Mon profil, Ton Centre, F&T ID, Personnalisation, Paramètres, Sociality Premium et déconnexion.

Les raccourcis redondants (favoris, réglages, apparence et ancien bouton de thème non effectif) ne prennent plus chacun une place permanente dans la barre. Ils restent accessibles via les espaces et menus existants.

## Adaptation des écrans

- **Mobile :** barre compacte, logo réduit, commandes tactiles espacées, bouton de création iconique. La recherche mobile existante sous la barre est conservée.
- **Tablette :** recherche accessible, navigation primaire compacte.
- **Ordinateur :** navigation primaire et recherche visibles.
- **Réels :** la barre globale est masquée pour préserver le lecteur immersif plein écran.
- Respect de `prefers-reduced-motion`.

## Fichiers modifiés

- `src/app/page.js` — nouveau JSX de la barre, menu du compte, raccourci clavier, fermeture des menus pendant la navigation, icône de déconnexion.
- `src/app/layout.js` — chargement de la feuille de style.
- `src/app/sociality-topbar-v70-refresh.css` — design et responsive.
- `scripts/check-sociality-topbar-v70-refresh.mjs` — contrôles de cohérence ciblés.
- `package.json` — commande de vérification et intégration aux vérifications projet/prébuild.

## Installation

1. Sauvegarder le dépôt actuellement déployé en V70.
2. Extraire le ZIP à la racine du dépôt, en conservant les chemins `src/`, `scripts/` et `package.json`.
3. Vérifier les changements puis lancer :

```powershell
npm.cmd run check:topbar:v70-refresh
npm.cmd run check:sociality
npm.cmd run build
```

4. Si les vérifications passent, committer et déployer.

Aucune migration SQL n'est requise. Aucun changement de schéma Neon n'est inclus.

## Limites de validation

Le contrôle ciblé vérifie le branchement et les éléments attendus dans le code. La syntaxe JSX/JavaScript a également été vérifiée avec le transpileur TypeScript disponible dans l'environnement de préparation. Le build Next.js complet et les essais visuels dans un vrai navigateur ou sur un téléphone ne sont pas déclarés comme effectués ici : ils doivent être réalisés dans le dépôt local avec ses dépendances installées.
