# SOCIALITY V70 — Suppression des publications et Studio Photo

Ce patch est destiné à la base **SOCIALITY V70** déjà déployée. Il ne contient aucune migration SQL et ne cible pas V71.

## Ce que le patch corrige

### Suppression des publications

- La disponibilité du bouton de suppression ne dépend plus uniquement du booléen `post.own`, qui peut être faux dans un cache client même lorsque l'auteur correspond au compte connecté.
- Le client compare également l'identifiant d'auteur au compte connecté, sans distinction de casse.
- Le serveur reste l'autorité : `DELETE /api/posts/:id` vérifie la session et l'identifiant propriétaire en base. Un utilisateur ne peut pas supprimer le contenu d'un autre compte en manipulant l'interface.
- La publication est marquée supprimée de manière idempotente. Elle disparaît alors des flux, de Discover, des Réels et des routes média qui excluent les publications supprimées.
- Le serveur nettoie les originaux image/vidéo, les manifestes et variantes vidéo, ainsi que les fichiers de traitement associés. Les lignes média ne sont retirées de la base qu'après confirmation du nettoyage des objets.
- Le nettoyage est répétable : un objet déjà absent est considéré comme supprimé. Le client effectue une seconde tentative lorsque la première réponse indique une erreur temporaire ou un nettoyage incomplet.
- Les publications supprimées sont retirées des listes locales du fil, du profil, de Discover et des Réels.

Le bouton de suppression est disponible depuis le menu d'une publication, le détail d'une publication dans le profil et le rail d'actions d'un Réel appartenant au compte connecté.

### Studio Photo

Un nouvel éditeur plein écran est disponible depuis le menu d'une publication contenant des photos. Chaque photo d'un carrousel peut être retouchée séparément.

Fonctions incluses :

- Préréglages Original, Doux, Vif, Cinéma et Noir & Blanc.
- Luminosité, contraste, saturation, chaleur, adoucissement et vignette.
- Cadrage Original, 1:1, 4:5 et 16:9.
- Rotation gauche/droite et retournement horizontal.
- Aperçu en direct et export JPEG jusqu'à 2560 px sur le grand côté.
- Enregistrement vers le même média de la publication : pas de nouvelle publication et pas de faux succès local.

L'API exige une session, vérifie le propriétaire du post et de la photo, crée un ticket signé, attend la confirmation du fichier dans Neon Object Storage, puis remplace la référence média dans une transaction. L'ancien fichier n'est supprimé qu'après le commit de la nouvelle référence.

## Installation

1. Sauvegarde le dépôt et vérifie que tu es bien sur la branche V70.
2. Extrais cette archive à la racine du projet SOCIALITY en conservant les chemins.
3. Remplace les fichiers existants par ceux de l'archive.
4. Vérifie que les variables existantes de connexion Neon et Neon Object Storage sont présentes dans l'environnement de déploiement. Aucune clé ne doit être ajoutée au frontend.
5. Lance les contrôles dans PowerShell :

```powershell
npm.cmd run check:post-delete:photo-editor:v70
npm.cmd run check:sociality
npm.cmd run build
```

6. Déploie sur le même projet Vercel/Cloudflare que V70.
7. Teste avec le compte propriétaire : supprime une publication image, une publication vidéo puis un Réel. Vérifie ensuite que leurs URLs média répondent en 404 et que les cartes n'apparaissent plus après actualisation.
8. Sur une publication image, ouvre `Plus d'options` → `Retoucher la photo`, applique un filtre ou un recadrage et enregistre. Recharge ensuite le fil et vérifie l'image modifiée.

## Réponse en cas de stockage indisponible

Si Neon Object Storage refuse la suppression, l'API masque tout de même la publication et renvoie `cleanupPending`. L'interface indique alors que le nettoyage est incomplet. Les fichiers restent non accessibles depuis SOCIALITY parce que le média parent est supprimé, mais le nettoyage physique du stockage devra être relancé après rétablissement du service. Consulter les logs serveur `SOCIALITY_POST_DELETE_STORAGE_CLEANUP_PENDING` pour identifier le code de stockage.

## Portée

- Aucune donnée Neon n'est modifiée lors de l'installation du patch.
- Aucune suppression globale n'est lancée.
- Les règles de confidentialité et les contrôles d'accès restent côté serveur.
- Le Studio Photo traite uniquement les images. Les outils vidéo existants (Video Studio+, transcodage et ALGO) sont conservés.
