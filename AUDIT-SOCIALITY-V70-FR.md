# SOCIALITY — Audit global V70

Date de l'audit : 5 décembre 2026  
Base inspectée : projet SOCIALITY fourni, patch V69 intégré, puis changements V70.

Ce rapport distingue les éléments présents dans le code, ceux qui ont passé des contrôles structurels et ceux qui restent à brancher ou à tester sur l'environnement réel. Un contrôle statique ne prouve pas qu'une fonction marche sur la base Neon ou sur un téléphone de production.

## Résumé

- **Vérifications automatisées du projet : réussies.** `npm run check:sociality` se termine avec le code 0, dont les contrôles V68 (13/13), V69 (15/15) et V70 (17/17).
- **Qwen : adaptateur intégré au backend et opt-in utilisateur ajouté.** La vraie connexion Alibaba Cloud n'est pas encore vérifiée : aucune clé API n'était présente dans l'environnement de travail.
- **Premium : panneau et états serveur corrigés.** La migration V51 n'a pas été exécutée sur la base Neon distante ; les montants ne sont pas inventés et le paiement reste fermé.
- **Purge de contenus : outil d'aperçu et de confirmation conservé.** Aucune purge générale n'a été lancée.
- **Limite de validation :** aucun `npm run build` complet ni test E2E sur Neon/Vercel ou appareil réel n'a été possible dans cet environnement.

## Audit des 12 chantiers

### 1. Première connexion — largement couvert

Le guide de première visite est présent. Le choix du type de compte est séparé de la confidentialité public/privé ; l'état de fin d'onboarding est enregistré sur le profil serveur (`onboarding_completed_at`). Le contrôle V68 couvre 13 assertions et V69 en vérifie la persistance et l'indépendance du type de compte et du profil privé.

**À vérifier en production :** le parcours complet avec plusieurs comptes nouvellement créés et la migration V69 réellement appliquée sur Neon.

### 2. Profil — partiellement couvert

Le backend gère déjà le nom, le nom d'utilisateur, la biographie, l'avatar, la bannière, les liens HTTPS, le type de compte, le profil privé/public et une personnalisation de présentation. Les règles de visibilité par champ sont enregistrées côté serveur pour le nom, le pseudo, l'avatar, la bannière, la bio, les liens, les statistiques, les listes d'abonnés/abonnements, les informations d'éducation, de profession, de localisation, de contact et d'activité.

**Encore incomplet ou non vérifié :** pronoms, date d'anniversaire et sa visibilité, certaines coordonnées, prévisualisation exhaustive avant validation, épinglage et réorganisation complète des publications. Le profil ne doit donc pas être déclaré « entièrement reconstruit ».

### 3. Nettoyage des contenus — outil présent, purge non exécutée

Le centre administratif dispose d'un parcours de purge avec aperçu, comparaison du nombre d'éléments et confirmation textuelle explicite. La suppression passe par une transaction et protège les comptes, identifiants, rôles et abonnements. L'outil ne fait pas automatiquement une sauvegarde externe de la base.

**Aucune suppression globale n'a été effectuée.** Avant toute purge sur les données réelles, il faut exporter/sauvegarder la base et vérifier l'inventaire. La portée actuelle ne constitue pas une remise à zéro complète de tous les médias, stories persistantes et objets de stockage : cette couverture reste à finaliser et à vérifier.

### 4. Administration et modération — couverture backend/UI vérifiée structurellement

Le patch V69 ajoute les signalements de comptes, publications, vidéos, Réels et commentaires, le centre de modération, le retrait de contenu, la suspension temporaire, le bannissement et la réactivation. Les rôles sont contrôlés côté serveur ; les interventions sont auditées. Le contrôle V69 passe 15/15 assertions.

**Validation restante :** exécuter des tests fonctionnels sur une base de test avec chacun des rôles, puis confirmer les règles de permissions réelles de l'installation.

### 5. F&T ID / SIS — base d'identité présente, SSO incomplet

Le système SIS existe : type de compte, niveau d'abonnement, état de vérification, badges d'identité, séparation entre identité publique et permissions, attribution de badges protégée côté serveur et journal d'audit. L'authentification SOCIALITY possède des sessions avec jetons hachés et une déconnexion.

**Encore incomplet :** authentification unique réellement partagée entre SOCIALITY, SHOFT, WAVE et les autres branches F&T ; centre complet de gestion des appareils ; révocation d'une session choisie à distance ; récupération/réinitialisation de compte et parcours de sécurité complets. Le SIS actuel ne prouve pas un SSO F&T opérationnel.

### 6. SOCIALITY Premium — panneau restauré, paiement non raccordé

Le panneau lit les formules et abonnements depuis Neon. La route renvoie l'état de la migration V51, le catalogue, les souscriptions du compte et l'état du paiement. L'écran affiche explicitement le message V51 lorsque la migration est absente, ainsi que « Statut du paiement non vérifié ».

La migration V51 crée quatre durées de départ : 14, 30, 180 et 365 jours. Les prix sont volontairement `NULL` et les offres désactivées par défaut. Aucun montant fictif n'est présenté. Le checkout refuse de créer un abonnement tant qu'un prestataire de paiement vérifié n'est pas raccordé.

**À faire en production :** appliquer V51 après sauvegarde, configurer les tarifs réels côté serveur, puis intégrer un prestataire, ses webhooks signés et les règles d'activation. Creator Pro et Video Studio+ disposent d'écrans/fonctions existants, mais leur couverture complète et tous les droits serveur n'ont pas été vérifiés dans cette passe.

### 7. Deep Personalization — noyau déjà connecté, couverture partielle

Le centre de préférences et son API enregistrent des réglages de thème clair/sombre/automatique, palettes, polices, échelle typographique, densité, arrondis, transparence/effets de verre, fonds d'écran, positionnement/ajustements du fond, apparence du profil, fonds par section et jusqu'à 30 thèmes sauvegardés. Les préférences sont synchronisées au compte et utilisent une révision serveur. Les médias de fond image peuvent être stockés dans le stockage SOCIALITY.

**À vérifier/compléter :** export/import de préférences, application réelle de chaque réglage sur toutes les pages et tous les appareils, davantage de variantes de navigation et contrôle de tous les réglages de notifications. Le contrôle statique ne remplace pas une vérification visuelle de chaque paramètre.

### 8. ALGO — aspect conservé, Qwen ajouté

Le moteur ALGO CORE et ses connaissances restent présents. Le visage kawaii et les adaptations associées viennent du patch V69. V70 ajoute un adaptateur serveur Qwen, avec préférence par compte enregistrée dans Neon et désactivée par défaut. Sans consentement, la conversation reste sur le moteur local. Les souvenirs personnels ne sont pas transmis par défaut. L'écran de statut ne lance aucun appel API facturable ; une première réponse autorisée vérifie réellement le fournisseur.

Le modèle par défaut est `qwen3.8-flash`, via l'API Chat Completions compatible OpenAI de Model Studio. La documentation Alibaba Cloud actuelle répertorie ce modèle et l'API compatible. citeturn550442search3turn550442search5

**Non vérifié :** la connexion réelle, car aucune clé API Qwen n'était présente. Il faudra ajouter la clé dans les variables secrètes serveur, dans la même région que l'endpoint, puis redéployer. Ne jamais mettre cette clé dans le frontend ou dans GitHub. Les clés et endpoints Model Studio sont liés à leur région. citeturn550442search1turn550442search2

### 9. Menu supérieur — à finaliser

Les composants et accès existants sont conservés pour éviter une régression. Une refonte complète du menu supérieur — hiérarchie, raccourcis, recherche, notifications, messages, avatar, Premium et F&T ID — n'a pas fait l'objet d'une validation visuelle complète dans cette passe. Ce point reste ouvert.

### 10. Mobile / tablette / ordinateur — adaptations présentes, validation réelle restante

Le projet inclut une feuille responsive mobile dédiée V66, complétée par les adaptations V69 pour l'onboarding, les profils et la modération. Les contrôles structurels vérifient les éléments mobiles et les styles de première visite.

**Non vérifié sur appareils réels :** fluidité tactile, petits écrans, tablettes, clavier mobile, orientation, Safari/Chrome mobile, scroll et débordements à l'exécution. Une recette sur plusieurs dimensions est encore nécessaire.

### 11. Audit technique — contrôles automatisés réussis

`npm run check:sociality` a terminé avec succès. Le contrôle runtime a vérifié 79 points d'entrée serveur, dont 77 routes API configurées en Node.js. Les contrôles de l'identité SIS V41 ont passé 17 assertions ; V68 13/13 ; V69 15/15 ; V70 17/17. Les contrôles antérieurs du flux, médias, Reels, stockage, vidéo et synchronisation ont également réussi dans cette suite.

Les fichiers JavaScript serveur V70 passent `node --check` et `src/app/page.js` passe la transpilation de syntaxe JSX avec TypeScript.

### 12. Livraison — patch cumulatif

L'archive V70 contient le patch V69 et les changements V70, avec leurs chemins d'origine, afin de pouvoir être superposée au dépôt SOCIALITY fourni. Elle ne contient ni `node_modules`, ni fichier `.env`, ni clé, ni secret.

**Non exécuté :** build Next.js complet (dépendances locales absentes), migrations sur la base distante, appel réel Qwen, suppression massive de contenu et tests en navigateur/appareil réel.

## Ordre d'installation

1. Faire une sauvegarde Neon avant toute migration.
2. Si V69 n'est pas encore appliquée, exécuter `migrations/20261205_sociality_account_privacy_moderation_v69.sql`.
3. Pour rétablir les formules Premium, vérifier les prérequis puis exécuter `migrations/20261203_sociality_capabilities_v51.sql` si V51 n'est pas déjà appliquée.
4. Ajouter les variables Qwen côté serveur uniquement, puis redéployer.
5. Lancer `npm.cmd run check:sociality`, puis `npm.cmd run build` dans le dépôt avec ses dépendances installées.
6. Tester sur un environnement de préproduction avec plusieurs rôles avant la production. Ne lancer aucune purge générale sans sauvegarde, inventaire et confirmation explicite.
