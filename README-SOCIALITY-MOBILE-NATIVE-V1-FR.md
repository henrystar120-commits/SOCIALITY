# SOCIALITY — Mobile Native Experience V1

## Base compatible

Ce correctif est destiné au projet **SOCIALITY V70 après installation du correctif TOP BAR REDESIGN V70**. Il ne contient aucun élément de V71.

## Objectif

Refaire l'expérience sur téléphone en véritable mise en page mobile, au lieu de réduire simplement l'interface desktop. Les changements ciblent en particulier les petits écrans Android/iOS comme le format de 304 × 642 pixels montré dans la vidéo.

## Changements

### Navigation et cadre de l'application
- Barre supérieure compacte, avec marque, menu, messages, notifications et compte.
- La recherche mobile reste distincte, sous la barre supérieure, avec un champ suffisamment grand pour éviter le zoom automatique iOS.
- Navigation inférieure recalibrée : cinq zones équilibrées, bouton Créer réduit, libellés lisibles et zones tactiles adaptées.
- Prise en compte des encoches, de la barre système et des zones de sécurité Android/iOS.
- Suppression du cadre LED décoratif sur téléphone uniquement ; il reste disponible sur les grands écrans.

### Accueil et découverte
- Stories en rail horizontal compact.
- Compositeur de publication dimensionné pour un téléphone.
- Filtres « Pour toi / Abonnements / Amis » sur une rangée défilante dédiée.
- Actions Actualiser/Découvrir en rangée distincte afin de ne pas écraser les filtres.
- Sélecteur de sujets empilé sous les filtres.
- Cartes de publication et médias limités à la largeur de l'écran.
- Créateurs de Discover présentés en lignes sur les téléphones étroits.

### Profil
- Correction du bloc « Gestion de ton compte » qui pouvait réduire le texte à quelques caractères par ligne.
- Avatar et identité organisés en deux colonnes.
- Bouton Modifier le profil placé sur une ligne pleine largeur.
- Statistiques et actions recalibrées pour les écrans étroits.
- Onglets de profil dans un rail horizontal défilant.
- Creator Space et ses statistiques réorganisés.

### Menus, messages et ALGO
- Menu principal transformé en panneau inférieur plein écran adapté au toucher.
- Menus Compte et Notifications positionnés dans la zone visible et sans débordement.
- Profils consultés en panneau mobile plein écran.
- ALGO utilise toute la hauteur du téléphone, sans sidebar desktop comprimée.
- Le lecteur Réels reste immersif et ne récupère pas la barre de navigation normale.

### Tablettes
- Canevas centré et élargi, sans imposer une composition desktop à deux colonnes.
- Espacements, titres et blocs de profil ajustés aux formats intermédiaires.

## Fichiers du correctif

- `src/app/page.js` — points de contrôle responsive et corrections du profil/recherche.
- `src/app/layout.js` — chargement de la nouvelle feuille mobile en dernier.
- `src/app/sociality-mobile-native-v1.css` — système responsive mobile/tablette.
- `scripts/check-sociality-mobile-native-v1.mjs` — vérification de la couche mobile.
- `package.json` — commande de vérification et intégration au contrôle global.

Aucune route backend, migration Neon, donnée de compte, publication, abonnement ou clé API n'est modifiée.

## Installation

1. Faire une copie du projet V70 actuellement déployé.
2. Extraire le ZIP à la racine du dépôt SOCIALITY, en conservant les chemins.
3. Remplacer les fichiers existants lorsque Windows le demande.
4. Depuis le dossier du projet, exécuter :

```powershell
npm.cmd run check:mobile:native:v1
npm.cmd run check:sociality
npm.cmd run build
```

5. Si les contrôles et le build passent, déployer avec la commande de déploiement habituelle de SOCIALITY.

## Limites de validation

Les contrôles statiques du correctif sont passés. Le JSX/JavaScript des fichiers modifiés a également été analysé. Le build Next.js complet et les tests sur téléphones physiques ne sont pas revendiqués ici : ils doivent être effectués dans l'environnement local du projet, avec les dépendances installées.
