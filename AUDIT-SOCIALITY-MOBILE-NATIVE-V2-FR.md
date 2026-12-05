# Audit de livraison — SOCIALITY Mobile Native V2

## Problèmes précis observés

La capture fournie montre un profil consulté dont le nom « Marc fred De la croix » est affiché en quatre blocs verticaux. Les actions Suivre et Message partagent la même ligne flex que le nom et réduisent trop fortement la largeur disponible. Les statistiques sont affichées sur deux rangées au lieu d'une rangée compacte. L'ensemble donne l'impression d'une boîte desktop réduite.

La refonte corrige la cause de mise en page : identité sous forme de grille avec 72 px (66 px sur très petits écrans) pour l'avatar et une colonne `minmax(0,1fr)` pour l'identité ; boutons placés dans une rangée séparée pleine largeur. Le texte peut revenir à la ligne sur les espaces, jamais caractère par caractère.

## Fichiers modifiés

- `src/app/page.js` — classes de structure, navigation mobile, état de discussion mobile, suivi de `VisualViewport`, repères de profil et de messagerie.
- `src/app/layout.js` — import de la feuille V2 après les styles mobile existants.
- `src/app/sociality-mobile-native-v2.css` — adaptation mobile, très petits écrans, tablette, safe areas, profil, messagerie, fil et navigation.
- `src/app/sociality-mobile-native-v1.css` — conservée, aucune suppression.
- `src/app/sociality-topbar-v70-refresh.css` — conservée et fournie dans l'archive pour cohérence du socle V70.
- `scripts/check-sociality-mobile-native-v1.mjs` — accepte explicitement la révision native V2 tout en conservant ses contrôles V1.
- `scripts/check-sociality-mobile-native-v2.mjs` — nouveau contrôle de structure et de branchement.
- `package.json` — ajoute le contrôle V2 aux commandes `prebuild` et `check:sociality`, plus `check:mobile:native:v2`.

## Fonctionnalités préservées

- Suivi / désabonnement : gestionnaire existant `toggleAccountFollow`.
- Ouverture de conversation depuis le profil : `startConversation`.
- Envoi de messages et pièces jointes : `sendMessage` et les fonctions existantes.
- Likes, commentaires et partages du fil : gestionnaires existants du fil.
- Notifications : panneau existant, pas de compteur simulé.
- Création : `openCreateHub` existant.
- Accès à Messages : icône existante de la Top Bar.
- Composants desktop et routes de données : conservés.

Aucun faux follower, compteur, message ou contenu n'a été créé. Aucun système de données locales n'a remplacé les appels existants.

## Résultats des contrôles

| Contrôle | Résultat |
|---|---:|
| Mobile Native V2 | 23/23 |
| Mobile Native V1 (compatibilité V2) | 17/17 |
| Top Bar V70 | 18/18 |
| Qwen/Premium V70 | 17/17 |
| Contrôle global `npm run check:sociality` | Réussi |
| Analyse JSX de `page.js` | 0 diagnostic |
| Analyse PostCSS V2 | Réussie |

## Non validé à ce stade

- Build Next.js : le `prebuild` s'est terminé avec succès, mais l'étape Next.js a échoué car `next` n'était pas installé (`next: not found`).
- Rendu réel aux largeurs 320, 360, 375, 390, 412 et 430 px : règles responsive présentes, mais captures navigateur automatisées non obtenues dans l'environnement de préparation.
- Clavier virtuel et safe areas : implémentation CSS/VisualViewport ajoutée, mais essais physiques Android et iOS non réalisés.
- Envoi/réception, Follow et compteurs synchronisés : les handlers existants ont été conservés ; un essai de bout en bout avec Neon et plusieurs comptes reste requis.

La refonte n'est donc pas déclarée « 10/10 » avant le build de production et les essais sur appareils réels.
