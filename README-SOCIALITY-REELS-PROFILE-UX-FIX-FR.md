# SOCIALITY — Correctifs Reels et profil (V51)

## Fichier livré

- `src/app/page.js` — version V51 corrigée, à déposer à ce chemin exact dans le dépôt SOCIALITY.

Aucun `package.json`, aucune migration SQL, aucun fichier de configuration ou secret n'est modifié par ce correctif.

## Problèmes relevés dans les captures

1. L'écran Réels pouvait laisser l'utilisateur sans commande de sortie visible lorsque le flux échouait ou restait en chargement.
2. Le message d'échec du flux ne donnait pas d'indication technique utile.
3. Dans l'éditeur de profil, plusieurs liens séparés par les caractères littéraux `\\n` pouvaient apparaître sur une seule ligne et être interprétés comme une seule URL.
4. Le formulaire de profil n'offrait pas une zone de défilement suffisamment encadrée sur les fenêtres plus petites.

## Correctifs

- Ajout d'un bouton fixe « Accueil » toujours visible dans l'écran Réels, y compris pendant le chargement et dans l'état d'erreur.
- Ajout d'une action « Retour à l'accueil » directement dans l'écran d'erreur.
- Ajout des raccourcis `Échap` et `Alt + ←` pour quitter Réels.
- Arrêt de l'attente infinie : après 15 secondes, l'interface affiche un état d'erreur récupérable.
- Affichage du statut HTTP et du code d'erreur renvoyés par l'API, lorsqu'ils sont disponibles.
- Normalisation des vrais retours à la ligne et des séparateurs littéraux `\\n`, `\\r` et `\\r\\n` pour les liens du profil.
- Fenêtre « Modifier ton profil » plus lisible, accessible et défilable, avec en-tête fixe et bouton de fermeture.

## Installation GitHub

1. Ouvrir le dépôt SOCIALITY, branche `main`.
2. Ouvrir `src/app/page.js` et remplacer son contenu par le fichier du même chemin dans cette livraison.
3. Commit le changement.
4. Laisser le déploiement existant se terminer, puis tester l'écran Réels sur PC et mobile.

Le ZIP ne contient que le fichier applicatif modifié et ce README. Il ne contient ni `node_modules`, ni `.git`, ni variables d'environnement, ni secrets.

## Contrôles réalisés sur le fichier livré

- Analyse syntaxique JSX/TypeScript : 0 diagnostic.
- Transpilation syntaxique JSX/TypeScript : 0 diagnostic.
- Test du traitement des liens : retours à la ligne normaux, `\\n` et `\\r\\n` convertis en lignes distinctes.
- Vérification statique des commandes de sortie Réels, du délai maximal, des détails HTTP et de la fenêtre de profil.

## Limite à connaître

Ce correctif garantit une sortie de l'écran Réels et améliore le diagnostic du chargement. Il ne peut pas réparer à lui seul une indisponibilité du service API, de Neon ou du stockage vidéo. Si SOCIALITY affiche toujours `HTTP 503` ou un code serveur, la cause backend devra être corrigée séparément à partir de ce code et des journaux du serveur.
