# SOCIALITY V110 — Refonte Instagram × SOCIALITY

V110 est un patch à appliquer **sur le dépôt SOCIALITY qui contient déjà V109**. Il modifie l'expérience d'accueil, la barre de Stories, la présentation des publications et l'interface des Réels sans remplacer l'application.

## Ce qui change

- **Accueil inspiré d'Instagram** : colonne de contenu plus lisible, navigation des flux simplifiée, publications présentées dans l'ordre profil → média → actions → légende.
- **Stories restaurées** : barre horizontale au-dessus du fil, cercle « Ta story » avec ajout, regroupement des stories par auteur, anneau vu/non vu, navigation dans les stories d'un même compte et progression automatique.
- **Interactions de publication** : actions J'aime, commentaires, partage et enregistrement présentées comme sur Instagram. Le double-clic sur un média déclenche le J'aime. Un bouton Suivre apparaît auprès des autres auteurs.
- **Réels retravaillés** : affichage vertical immersif, commandes d'action plus discrètes, profil du créateur, bouton Suivre, J'aime au double-clic, commentaires, favoris et partage.
- **Identité SOCIALITY** : graphite/noir, surfaces translucides discrètes et accent SOCIALITY. Le thème clair déjà disponible reste pris en charge.
- **Responsive** : rail vertical sur grand écran, navigation inférieure conservée sur les petits écrans, médias adaptés au mobile et aux zones de sécurité.

## Données et sécurité

V110 réutilise les stories, publications et Réels déjà chargés par SOCIALITY ainsi que les gestionnaires et routes API existants. La barre de Stories n'ajoute pas de comptes ou de stories de démonstration.

Aucune migration SQL n'est fournie ou requise par ce patch. Il ne modifie ni Neon, ni les comptes, ni les rôles, ni les variables d'environnement, ni les routes API. Les permissions et opérations serveur existantes restent la référence.

## Installation sur GitHub

1. Ouvre le ZIP et conserve les chemins de dossiers.
2. Dans le dépôt GitHub qui contient déjà V109, dépose les fichiers `src/app/page.js`, `src/app/layout.js` et `src/app/sociality-nextgen-v110.css` aux mêmes chemins.
3. Ajoute aussi ce README et `FILES_INCLUDED_V110.txt` à la racine du dépôt, ou garde-les comme notes de livraison.
4. Fais le commit. Vercel lancera ensuite le déploiement connecté au dépôt.

**Important :** V110 importe `src/app/sociality-nextgen-v109.css`. Ce fichier doit déjà être présent dans le dépôt grâce à la livraison V109. Il n'est volontairement pas dupliqué dans ce patch.

## Vérifications effectuées

- Analyse syntaxique JSX/JavaScript de `page.js` : réussie, aucune erreur de syntaxe détectée.
- Analyse syntaxique de `layout.js` : réussie.
- Analyse CSS de V110 : réussie.
- Vérification des imports CSS référencés par le layout : à faire après fusion avec V109 dans le dépôt GitHub.
- Build Next.js complet et test navigateur : non exécutés dans cet environnement, car les dépendances du projet (`node_modules`) ne sont pas installées ici. Le build Vercel doit donc être confirmé après commit.

Ce ZIP contient uniquement les fichiers remplacés ou ajoutés par V110. Il ne contient ni `node_modules`, ni `.git`, ni `.env`.
