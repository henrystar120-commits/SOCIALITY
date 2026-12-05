# Audit du correctif mobile SOCIALITY V70 — Mobile Native Experience V1

## Défauts visibles dans la vidéo de référence

1. L'interface conserve une organisation de desktop comprimée dans une largeur d'environ 304 px.
2. La barre supérieure concentre trop d'actions et la marque perd sa hiérarchie.
3. La recherche et les commandes de fil se concurrencent visuellement.
4. Les filtres du flux et les boutons d'action partagent une rangée trop étroite.
5. Sur le profil, le bloc de gestion du compte peut étrangler le texte entre deux boutons, jusqu'à provoquer un retour à la ligne caractère par caractère.
6. Le profil cumule plusieurs rangées d'actions qui deviennent très serrées.
7. Le menu principal ressemble à une fenêtre desktop réduite.
8. La barre inférieure et le bouton central prennent trop de place par rapport à la largeur utile.

## Réponses apportées

| Zone | Refonte |
|---|---|
| App bar | Ligne compacte et actions secondaires allégées |
| Recherche mobile | Rangée distincte, hauteur et cible tactile adaptées |
| Accueil | Stories horizontales, compositeur mobile, filtres défilants et actions séparées |
| Posts | Largeur contrainte à l'écran, typographie et espacements revus |
| Profil | Grille identité, statistiques et actions réorganisées |
| Gestion du compte | Texte sur toute la largeur, boutons en deux colonnes |
| Menu global | Panneau bas plein écran |
| Menu du compte/notifications | Popovers adaptés à la largeur du mobile |
| Navigation basse | Cinq colonnes homogènes et bouton Créer compact |
| ALGO | Espace plein écran sur téléphone |
| Discover | Présentation plus verticale sur les petits formats |
| Tablettes | Règles responsive intermédiaires dédiées |

## Contrôles effectués

- 17 contrôles statiques du nouveau système mobile : **17/17 réussis**.
- Analyse syntaxique PostCSS de la feuille mobile : réussie.
- Analyse syntaxique JSX/JavaScript de `page.js` : réussie.
- Analyse syntaxique de `layout.js` : réussie.
- Vérification des breakpoints 640 px, 360 px et 320 px : réussie.
- Vérification de la règle tablette 641–1024 px : réussie.
- Vérification des safe areas : réussie.
- Vérification que la navigation standard reste masquée dans Réels : réussie.

## Non exécuté / à faire localement

- Build Next.js de production.
- Test visuel avec les vraies données de Neon et les vrais médias.
- Test tactile physique sur au moins un petit Android, un grand Android et un iPhone.
- Vérification du clavier virtuel, du mode paysage, des barres système et de la rotation.

## Périmètre de sécurité

Ce correctif ne modifie aucun schéma, aucune donnée utilisateur, aucune publication, aucun système d'abonnement ni les fournisseurs d'ALGO/Qwen. Il ne réintroduit pas V71.
