# SOCIALITY V75 — Stabilisation structurelle

## Base et portée
Correctif overlay construit sur `SOCIALITY-main (6).zip` (révision fournie, 551 entrées dans l'archive) avec les fichiers du patch V74 conservés. V75 n'est pas une reconstruction de l'application : il ajoute un garde-fou de cohérence de livraison et conserve les corrections V72/V73/V74.

## Changement V75
- Ajout de `scripts/check-sociality-release-integrity-v75.mjs`.
- Ajout de ce contrôle à `prebuild` et `check:sociality`.
- Ajout de `npm run check:release:v75` pour lancer uniquement le contrôle V75.
- Le contrôle vérifie les fichiers ciblés par les commandes Node déclarées dans `package.json` et résout les imports locaux statiques/dynamiques/require dans `src` (alias `@/` compris).
- Le contrôle échoue explicitement si un script npm référence un fichier absent ou si un import local de production est introuvable. Cela prévient notamment une répétition du problème Vercel `MODULE_NOT_FOUND` causé par un script de contrôle manquant.

## Corrections V74 conservées
- Badges d'identité facultatifs et indépendants de la session.
- Nettoyage compensatoire des médias qui vérifie d'abord les références DB et préserve les objets si l'état du commit est ambigu.
- Préférences de confidentialité privées par défaut déjà présentes.
- Suppression avec nettoyage réessayable et conservation des références si le stockage n'a pas confirmé la suppression.
- Feuilles de style et contrôles V72/V73 conservés.

## Tests exécutés dans l'environnement de préparation
- `npm run prebuild` : code de sortie 0.
- V73 Identity Badges : 16/16.
- V74 Hardening : 7/7.
- V72 Mobile Unified : 14/14.
- Nouveau contrôle V75 : 28 scripts npm et 188 imports locaux contrôlés sur 111 fichiers source, sans erreur.
- Le contrôle Vercel existant a inspecté 84 points d'entrée serveur et 82 routes API configurées en Node.js.

## Limites importantes
- `npm run build` Next.js n'a pas été exécuté ici : les dépendances ne sont pas installées dans l'environnement de préparation.
- Aucune connexion aux variables secrètes Vercel, à Neon production, au bucket objet ou aux comptes réels n'a été effectuée.
- Aucun test multi-utilisateur de bout en bout n'a été réalisé. La réussite de `prebuild` est un contrôle statique, pas une certification d'absence de bugs.
- Aucun SQL n'est exécuté automatiquement et aucune migration n'est requise par V75.

## Installation
Décompresser à la racine du dépôt SOCIALITY et remplacer les fichiers correspondants en conservant les chemins. Commit/push sur GitHub puis vérifier le build de production dans Vercel. Ne pas remplacer le projet entier par ce ZIP : c'est un patch overlay.
