# SOCIALITY V83.1 — FULL PATCH + BUILD FIX

Cette archive reprend **l'intégralité du patch V83 Mobile & Desktop Unification** et ajoute le correctif du contrôle `prebuild` V80 qui faisait échouer le déploiement Vercel.

## Cause exacte du build bloqué

Dans les logs Vercel, le contrôle `check-sociality-session-messaging-v80.mjs` échouait sur :

`FAIL session lookup enforces expiry and active account status`

Le code V80 valide l'expiration de la session dans SQL (`s.expires_at > NOW()`), puis valide l'état du compte en JavaScript après lecture de `to_jsonb(u)` (`status !== "active"`). Cette stratégie sert à garder les champs de profil facultatifs hors de la requête d'autorisation.

L'ancien test ne reconnaissait que la forme SQL `u.status = 'active'`. Il produisait donc un **faux négatif** sur le contrôle, et `npm run prebuild` arrêtait le build avant Next.js. V83.1 corrige le test pour accepter les deux formes, tout en exigeant toujours une validation d'expiration et une validation du statut du compte.

## Contenu

- Tous les fichiers du patch V83 : navigation, Discover, interactions de publications, Réels, profil mobile, ALGO plein écran, Studio vidéo mobile, fonds 1–9 et Service Worker.
- `src/lib/server/sociality.js` : implémentation V80 conservée, avec champs facultatifs lus de façon tolérante.
- `scripts/check-sociality-session-messaging-v80.mjs` : contrôle corrigé, sans désactiver ni contourner la sécurité.
- Audit et manifeste SHA-256.

## Installation

1. Sauvegarder le dépôt actuel.
2. Décompresser cette archive à la racine du projet, au même niveau que `package.json`.
3. Fusionner les dossiers et remplacer les fichiers correspondants.
4. Envoyer les modifications sur GitHub et laisser Vercel redéployer.
5. Vérifier dans les logs que `SOCIALITY V80 SESSION/MESSAGING: 10/10` apparaît, puis que le build Next.js se termine.

Aucune migration Neon supplémentaire n'est nécessaire pour ce correctif de contrôle de build.

## Validation effectuée ici

- Contrôle V80 session/messaging : **10/10**.
- `npm run prebuild` sur l'arborescence projet fusionnée : **réussi**, y compris les suites V72, V73, V74, V75, V76, V80, V81, V82 et V83.
- Le build Next.js complet n'a pas été exécuté ici : les dépendances du projet ne sont pas installées dans cet environnement. Il devra être confirmé par Vercel après push.
