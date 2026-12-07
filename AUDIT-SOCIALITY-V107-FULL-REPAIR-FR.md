# SOCIALITY V107 — périmètre de livraison

Le correctif traite en priorité les problèmes de sécurité et de fonctionnement identifiés dans le rapport du 7 décembre 2026 : authentification sans limitation, contrôle d'origine incomplet, divulgation de diagnostics, dépendance du centre BETA au worker vidéo, retrait trop agressif de publications après un 404, et compositeur ALGO masqué dans certains onglets.

La livraison utilise un patch d'application Node.js exécuté par GitHub Actions sur la branche `main`. Le script conserve les fichiers existants, vérifie les points d'ancrage et restaure les fichiers modifiés si son contrôle échoue.

## Validation disponible

Les contrôles du patch sont contenus dans `scripts/check-sociality-v107.mjs`. Le rapport de préparation antérieur indique que les tests ciblés et le parsing JSX de la copie de préparation ont réussi. Le build Next.js de production, l'accès réel à Neon et les parcours navigateur n'ont pas été exécutés dans l'environnement de préparation. La réussite de production dépend donc du build Vercel et des essais fonctionnels après intégration.

## Décisions de prudence

Aucune suppression de données utilisateur, aucune suppression automatique de copie de code, aucun refactor global de CSS/page.js et aucune modification du pool PostgreSQL ne sont inclus. Ces actions exigent une comparaison et des tests supplémentaires.
