# SOCIALITY — Finalisation V51

## Portée de cette livraison

Ce patch est une mise à jour **incrémentale pour le projet V50**. Il ne remplace pas l'application et ne contient ni base de données distincte, ni nouvelle authentification. Il ajoute la migration additive V51, les API et les composants serveur correspondants, la fondation ALGO Native et le worker d'export avec filigrane.

Il faut avoir intégré le patch **SOCIALITY UNIFIED BETA V50** avant d'appliquer ce patch. La migration V51 exige les tables principales déjà présentes dans les versions antérieures. Elle s'arrête explicitement si ses prérequis ne sont pas là ; elle ne supprime aucune table ni donnée existante.

## Fonctionnalités ajoutées ou renforcées

### Demandes de messages

- Une demande est créée pour un premier contact qui n'est pas autorisé en conversation directe par la relation ou les préférences du destinataire.
- Le demandeur est limité à trois messages tant que la demande reste en attente. Le compteur est vérifié côté serveur dans une transaction et sous verrou de la demande.
- Une réponse du destinataire accepte la demande et ouvre l'échange normal.
- Le destinataire peut accepter, refuser, ignorer ou bloquer ; les deux parties peuvent signaler.
- Les demandes entrantes en attente sont séparées de la boîte normale.
- La protection anti-blocage est appliquée aux créations de conversation et aux envois.

Les notifications push et la validation sur une base Neon de production ne sont pas incluses dans les tests locaux de ce patch.

### Confidentialité du profil

- Règles par champ : public, abonnés, amis ou privé.
- Préférences de contact séparées.
- Redaction côté serveur dans les principales surfaces : profil, recherche, flux, Reels, Discover, stories, relations, demandes de message et réponses de stories.
- Les valeurs privées ne doivent pas être envoyées puis simplement masquées par le frontend.

La migration V51 doit être appliquée avant d'activer ces écrans. Une revue de sécurité et des tests avec plusieurs comptes de production restent nécessaires.

### Reels

- Les actions j'aime, commentaire/réponse, enregistrer et partager appellent les API persistantes.
- Les commentaires-réponses sont limités à un niveau et le parent doit appartenir à la même publication.
- Les publications et médias non visibles sont refusés côté serveur.
- Le patch V50 et son lecteur restent la base du flux ; cette livraison n'affirme pas une lecture testée en direct sur PC ou mobile.

### Export vidéo avec filigrane

- Le créateur contrôle l'autorisation de téléchargement et l'exception sans filigrane réservée aux conditions prévues.
- L'API place une tâche d'export en file ; le worker télécharge une copie du média, vérifie le propriétaire et le type, encode MP4 H.264/AAC et ajoute réellement le texte SOCIALITY avec FFmpeg.
- Le résultat est stocké dans un objet séparé et fourni par lien temporaire. L'original n'est pas modifié.

Un test local FFmpeg de l'incrustation `drawtext` et de la sortie MP4 H.264 a réussi. Le worker n'a pas été démarré contre Neon/S3 : les dépendances Node et les secrets d'infrastructure ne sont pas présents dans l'environnement de préparation.

### ALGO Native — fondation technique

- Transformer décodeur causal PyTorch.
- Tokenizer byte-level UTF-8 déterministe.
- Vérification du corpus : chaque entrée doit fournir texte, source et licence ; les doublons exacts et certains motifs PII sont refusés.
- Entraînement autoregressif, validation loss/perplexité, checkpoints reprenables et sauvegarde atomique.
- Service FastAPI interne avec secret Bearer et checkpoint requis ; aucune API d'IA externe n'est appelée.
- Mémoire utilisateur explicite, isolée par compte et non utilisée automatiquement pour entraîner le modèle.

**Limite essentielle : aucun checkpoint entraîné ni corpus légal n'est livré.** Le modèle est une fondation aléatoirement initialisée, pas encore une IA conversationnelle compétente. L'interface sociale peut conserver son moteur ALGO historique jusqu'à ce qu'un checkpoint propriétaire soit entraîné, évalué et configuré. Ne pas annoncer ALGO Native comme opérationnel avant cette étape.

### Premium et publicité

- Les quatre durées Premium sont inscrites comme plans désactivés : 14, 30, 180 et 365 jours.
- Le checkout échoue volontairement en mode fermé tant qu'un prestataire, un compte marchand, des webhooks signés et une vérification serveur ne sont pas configurés. Aucun faux paiement ni abonnement n'est créé.
- Les campagnes publicitaires peuvent être enregistrées en brouillon et soumises à examen. La diffusion et la facturation restent désactivées.

## Installation

1. Vérifier que le patch V50 est déjà intégré au dépôt GitHub.
2. Décompresser le ZIP V51 et téléverser son contenu à la racine du dépôt via **Add file → Upload files → Commit changes**. Garder exactement l'arborescence.
3. Sauvegarder la base Neon avant toute migration.
4. Vérifier que les migrations de base et V48, V49 et V50 sont déjà appliquées. Exécuter ensuite `migrations/20261203_sociality_capabilities_v51.sql` dans Neon. Ne pas exécuter V51 sur une base qui ne contient pas les tables requises : la migration doit échouer proprement dans ce cas.
5. Sur un environnement Node.js 22 correspondant au projet, installer les dépendances :

   ```bash
   npm ci
   npm run check:sociality
   npm run build
   ```

6. Configurer les secrets côté serveur uniquement, jamais dans le navigateur. Les deux workers vidéo nécessitent au minimum `DATABASE_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` et `AWS_ENDPOINT_URL_S3`. Le bucket utilise `NEON_STORAGE_BUCKET` ou `uploads` par défaut. FFmpeg et FFprobe doivent être installés sur l'hôte du worker.
7. Démarrer les processus sur un hôte persistant :

   ```bash
   npm run video:worker
   npm run media:export:worker
   ```

   Ces commandes démarrent deux processus séparés ; les superviser avec le gestionnaire de processus de l'infrastructure.
8. Pour ALGO Native, créer un environnement Python isolé, installer `algo-native/requirements.txt`, fournir uniquement un corpus dont les droits sont documentés, puis lancer le validateur et l'entraînement selon `algo-native/README.md`. Déployer l'inférence dans un réseau privé, renseigner `ALGO_INFERENCE_URL` et `ALGO_INFERENCE_TOKEN` côté serveur SOCIALITY et vérifier `/api/algo/status` avec un compte connecté.

## Configuration absente dans l'environnement de préparation

Aucune valeur exploitable n'était disponible ici pour `DATABASE_URL`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3` ou un prestataire de paiement. Il était donc impossible d'appliquer V51 à Neon, de vérifier les données de production, de lancer les workers sur les médias réels ou de confirmer des paiements. N'ajoute jamais de secrets dans ce dépôt ou dans le ZIP.

## Rapport de validation réalisé

| Fonctionnalité | Modifications et tests | Statut | Reste à configurer |
|---|---|---|---|
| Contrôles statiques SOCIALITY historiques V40–V50 | Suite `npm run check:sociality` exécutée ; les vérifications V40 à V50 passent | TERMINÉ ET TESTÉ | Aucun pour ces contrôles statiques ; ils ne remplacent pas les essais de production |
| API, routes et JSX | 71 routes API vérifiées avec `node --check` ; 122 fichiers JS/TS parcourus par le parseur TypeScript ; 0 erreur de syntaxe | TERMINÉ ET TESTÉ | Build Next.js et tests d'intégration |
| Imports relatifs locaux | 122 fichiers inspectés ; 0 import relatif introuvable | TERMINÉ ET TESTÉ | Compilation complète |
| ALGO Transformer Foundation | 5 tests unitaires réussis : tokenizer FR, forward/backprop, limite de contexte, provenance/licence et déduplication | TERMINÉ ET TESTÉ | Aucun corpus ni checkpoint conversationnel ; entraînement de production et benchmark à effectuer |
| Reprise d'entraînement ALGO | Smoke test CPU de 2 étapes puis reprise à l'étape 3 ; checkpoint relu, configuration et état optimiseur restaurés | TERMINÉ ET TESTÉ | Corpus légal représentatif, temps GPU et évaluation avant toute mise à disposition |
| ALGO Native conversationnel | Architecture, tokenizer, pipeline et API interne présents ; aucun poids entraîné | PARTIELLEMENT TERMINÉ | Corpus autorisé, entraînement, modèle évalué, hôte privé, secret et tests de charge |
| Demande de message à trois messages | Compteur transactionnel, actions du destinataire, blocage, signalement et séparation de l'inbox ajoutés ; vérifications statiques passées | PARTIELLEMENT TERMINÉ | Migration V51, Neon et tests multi-comptes en environnement déployé ; notifications temps réel/push |
| Confidentialité par champ | API et filtrage côté serveur ajoutés aux principales surfaces ; tests statiques passés | PARTIELLEMENT TERMINÉ | Migration V51 et tests adversariaux avec plusieurs rôles/relations sur Neon |
| Reels — actions serveur | Likes, commentaires/réponses, saves/shares et visibilité branchés sur les routes de base de données ; syntaxe et contrôles statiques réussis | PARTIELLEMENT TERMINÉ | Migration V51, tests de persistance Neon et essais lecture/navigation PC/mobile |
| Export vidéo avec filigrane | API, file et worker ajoutés ; test local FFmpeg/MP4 H.264 réussi ; test du worker contre S3 impossible | PARTIELLEMENT TERMINÉ | Dépendances Node, migration V51, Neon, accès S3 et test complet d'un média réel |
| Premium — abonnements et checkout | Plans 14/30/180/365 jours ajoutés ; checkout refuse tout faux paiement | BLOQUÉ PAR UNE DÉPENDANCE | Prestataire choisi, compte marchand, identifiants serveur, webhooks signés et validation légale/comptable |
| Publicité | CRUD de brouillons et soumission à examen ; diffusion explicitement désactivée | PARTIELLEMENT TERMINÉ | Moteur de diffusion, contrôles de politique, facturation, mesure et approbation |
| Migration V51 | SQL additive et transactionnelle générée ; prérequis vérifiés dans le script | BLOQUÉ PAR UNE DÉPENDANCE | Accès Neon, sauvegarde et migrations précédentes appliquées |
| Build Next.js | `prebuild` complet réussi ; `next build` s'arrête sur `next: not found` | BLOQUÉ PAR UNE DÉPENDANCE | `npm ci` réussi sur Node 22 dans l'environnement de déploiement |
| Workers vidéo et export | FFmpeg/FFprobe présents ; démarrage non possible car dépendance Node `pg`, connexion Neon et secrets S3 absents | BLOQUÉ PAR UNE DÉPENDANCE | Installer les dépendances, fournir les secrets et vérifier le stockage |
| Paiements réels | Aucun fournisseur/compte marchand n'est configuré ; aucun débit ne peut être testé | BLOQUÉ PAR UNE DÉPENDANCE | Prestataire et webhooks |
| Tests physiques Windows, Galaxy S10, Android et iPhone | Aucun de ces appareils n'était accessible dans cet environnement | TERMINÉ MAIS NON TESTÉ SUR APPAREIL RÉEL | Tests physiques et navigateurs réels à effectuer |
| Ouverture de la Bêta publique | Les dépendances critiques et tests de production ci-dessus sont en attente | NON TERMINÉ | Ne pas ouvrir au public avant validation du build, migrations, workers, stockage, Reels et sécurité |

## Résultats d'environnement

- Node disponible pendant la préparation : `v22.16.0` ; le projet demande Node `22.x`.
- FFmpeg et FFprobe présents ; le filtre `drawtext` est disponible.
- PyTorch CPU présent ; CUDA/GPU non disponible dans cet environnement.
- `npm run check:sociality` : réussite de tous les contrôles, dont **20/20** assertions V51.
- Tests ALGO : **5/5** réussis.
- Build : non réussi, car `next` n'est pas installé après l'échec/expiration de l'installation des dépendances.
- Migration : non appliquée à Neon.
- Aucun test de lecture vidéo en production ou sur appareil physique n'a été possible.

**Conclusion : ce patch termine plusieurs raccordements de code, mais SOCIALITY n'est pas encore certifié prêt pour une Bêta publique.** Les blocages listés doivent être levés et testés sur l'environnement déployé avant d'inviter les premiers utilisateurs.
