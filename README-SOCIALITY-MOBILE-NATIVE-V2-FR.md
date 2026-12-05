# SOCIALITY — Refonte mobile Native V2

## Base et périmètre

Ce correctif est conçu pour SOCIALITY V70 avec les correctifs V70.1, la Top Bar V70 et la base Mobile Native V1 déjà intégrés. Il remplace les versions concernées de `page.js`, `layout.js` et des scripts de contrôle, conserve la feuille Mobile Native V1 et ajoute une couche V2 prioritaire.

Aucune migration SQL n'est ajoutée. Aucune donnée Neon, publication, conversation ou identité n'est supprimée. Aucune route API ni règle d'autorisation serveur n'est volontairement changée par cette refonte.

## Changements

### Profil consulté

- La zone identité passe à une grille dédiée : avatar à gauche, nom et identifiant à droite.
- Les actions « Suivre » et « Message » passent sur une ligne pleine largeur distincte. Le nom n'est donc plus comprimé par les boutons et ne se casse plus en colonnes de mots comme dans la capture fournie.
- Les boutons gardent les gestionnaires existants `toggleAccountFollow` et `startConversation`.
- Les quatre métriques réelles sont maintenues dans une rangée compacte, avec chiffres tabulaires et libellés sans retour à la ligne.
- La bannière, le défilement du profil, le champ de surnom et la grille de publications sont dimensionnés pour le viewport mobile.

### Profil personnel et relations

- La ligne identité du profil personnel est structurée en deux colonnes avec actions sous l'identité.
- Les quatre statistiques sont conservées et restent liées aux données existantes.
- Les listes abonnés/abonnements deviennent une feuille inférieure mobile, avec accès au profil et au bouton de suivi existant.

### Messagerie

- La liste de conversations s'affiche sur toute la largeur en mode téléphone.
- L'ouverture d'une conversation active un écran de discussion plein écran au lieu d'un panneau desktop réduit.
- L'app-bar globale, la navigation inférieure, le titre de page et la zone Notes sont masqués uniquement pendant cette discussion mobile.
- L'en-tête de conversation, l'historique et le compositeur ont des zones de disposition indépendantes.
- `window.visualViewport` est suivi pour ajuster la hauteur et la position du panneau quand le clavier Android/iOS apparaît.
- Le champ utilise une taille de texte de 16 px et `enterKeyHint="send"` pour limiter le zoom automatique et faciliter l'envoi.
- Le formulaire conserve le gestionnaire serveur existant `sendMessage`, les pièces jointes et les actions déjà présentes.

### Navigation et fil

- La navigation mobile dispose de quatre destinations : Accueil, Découvrir, Notifications et Profil, avec l'action Créer au centre.
- Notifications ouvre le panneau existant ; aucun compteur artificiel n'est affiché.
- Le bouton Messages reste accessible depuis la Top Bar existante.
- Les zones tactiles du fil, des commentaires, des Stories et des actions sont renforcées sans remplacer les fonctions existantes.

### Responsive et bureau

- Règles mobiles jusqu'à 767 px, y compris écrans étroits sous 360 px.
- Zones système iOS/Android respectées avec `safe-area-inset-*`.
- Règles d'équilibrage tablette à 768–1024 px.
- Les règles de présentation mobile sont isolées dans `sociality-mobile-native-v2.css`. La navigation desktop est explicitement conservée et les nouveaux boutons mobiles sont cachés hors mobile.
- La version ordinateur n'est pas volontairement remaquettée.

## Installation

1. Faire une copie de sauvegarde du projet V70 actuel.
2. Extraire le contenu de `SOCIALITY-V70-MOBILE-NATIVE-REWORK-V2.zip` à la racine du projet, en conservant les chemins et en autorisant le remplacement des fichiers.
3. Dans PowerShell, depuis le dossier du projet :

```powershell
npm.cmd run check:mobile:native:v2
npm.cmd run check:sociality
npm.cmd run build
```

Le script `prebuild` exécute également le contrôle V2 automatiquement.

## Validation effectuée dans l'environnement de préparation

- Contrôle V2 : 23/23.
- Contrôle Mobile Native V1 adapté à la révision V2 : 17/17.
- Contrôle Top Bar V70 : 18/18.
- Contrôle Qwen/Premium V70 : 17/17.
- `npm run check:sociality` : réussi.
- Transpilation de syntaxe JSX de `page.js` : 0 diagnostic.
- Analyse PostCSS de la feuille V2 : réussie.

Le build Next.js complet n'a pas abouti ici : le script `prebuild` et ses contrôles ont réussi, puis l'exécutable `next` était absent (`next: not found`) car les dépendances du projet ne sont pas installées dans cet environnement. Les tests de rendu dans un navigateur réel et sur appareils Android/iOS restent nécessaires après installation des dépendances.

## Important

Les boutons Suivre, Message, envoyer un message, aimer, commenter, partager et naviguer conservent les gestionnaires de l'application. Les contrôles statiques confirment la présence de ces branchements, mais seuls des essais connectés à Neon sur plusieurs comptes peuvent valider le comportement de bout en bout.
