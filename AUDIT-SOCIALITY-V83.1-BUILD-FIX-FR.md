# Audit V83.1 — Correctif du build Vercel

## Erreur observée

Le journal de déploiement Vercel montre que les contrôles V76 réussissent (20/20), puis que le contrôle V80 termine à 9/10. Le seul échec est `session lookup enforces expiry and active account status`.

## Cause

Le code V80 utilise deux niveaux de validation :

1. L'expiration est filtrée par PostgreSQL avec `s.expires_at > NOW()`.
2. Le statut du compte est interprété après lecture de `to_jsonb(u)` ; les comptes qui ne sont pas actifs sont rejetés, tandis qu'une suspension temporaire expirée peut être réactivée après une mise à jour conditionnelle.

Le test précédent exigeait exclusivement la présence de `u.status = 'active'` dans la requête SQL. Il ne reconnaissait pas la validation JavaScript, et signalait donc à tort une absence de garde de statut.

## Correction

Le test inspecte maintenant le corps de `currentUser` et accepte soit :

- un filtre SQL explicite sur `u.status = 'active'`,
- soit la lecture du statut suivie d'un rejet explicite lorsque le statut est différent de `active`.

Dans les deux cas, il exige toujours le contrôle de l'expiration `s.expires_at > NOW()`. Le contrôle n'est ni supprimé ni neutralisé.

Le module serveur V80 est inclus dans l'archive afin que l'implémentation examinée corresponde au test corrigé.

## Vérifications

- V80 session/messaging : 10/10.
- Prebuild global exécuté dans l'arborescence fusionnée : code de sortie 0.
- Next.js build complet : non exécuté ici, faute de `node_modules`; Vercel doit le confirmer après installation et déploiement.
