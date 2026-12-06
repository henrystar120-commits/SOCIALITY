# SOCIALITY V76 — FULL VALIDATION & STABILIZATION GATE

V76 est un patch overlay à appliquer à la racine du dépôt SOCIALITY déjà mis à jour jusqu'à V75. Il conserve les fichiers V72, V73, V74 et V75 et ajoute une porte de validation plus large.

## Installation
1. Sauvegarder le dépôt.
2. Décompresser le ZIP à la racine de SOCIALITY.
3. Accepter le remplacement de `package.json` et l'ajout des scripts V76.
4. Commit/push sur GitHub.
5. Lire le résultat du build Vercel. Le `prebuild` exécute maintenant aussi le contrôle de couverture V76.

## Commandes
- `npm run prebuild` : contrôles statiques historiques + V72/V73/V74/V75/V76.
- `npm run build` : build Next.js de production (Vercel l'exécute aussi selon la configuration du projet).
- `npm run check:full-coverage:v76` : contrôle des routes critiques et des diagnostics de schéma.
- `npm run smoke:production:v76` : tests HTTP en lecture seule sur une instance déjà déployée.

Pour le smoke test public :
`SOCIALITY_BASE_URL=https://votre-domaine.vercel.app npm run smoke:production:v76`

Pour inclure les diagnostics réservés à l'administrateur, définir aussi `SOCIALITY_ADMIN_COOKIE` avec le cookie de session d'un compte admin de test. Ne jamais mettre ce cookie dans Git, un fichier de configuration commité ou un rapport.

## Limites et sécurité
- Le smoke test ne crée, ne modifie et ne supprime aucune donnée.
- Les tests multi-comptes avec mutations (suivre, envoyer un message, publier, supprimer) doivent être exécutés sur un environnement STAGING avec deux comptes de test dédiés. Ne pas les exécuter sur les comptes réels de production.
- V76 ne lance aucune migration SQL et ne modifie pas les données Neon.
- Un `prebuild` réussi ne prouve pas le bon fonctionnement des appels externes, des permissions réelles, du stockage ou de la stabilité sur plusieurs jours.

Voir `AUDIT-SOCIALITY-V76-FINAL-FR.md` pour les résultats réellement obtenus et les validations restantes.
