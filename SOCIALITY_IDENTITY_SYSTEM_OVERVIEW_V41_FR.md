# SOCIALITY IDENTITY SYSTEM (SIS) — Guide de conception V41

## Vision

Le SIS donne à chaque compte une identité lisible dans SOCIALITY sans mélanger la nature du compte, son abonnement, ses distinctions publiques et ses droits techniques. Un badge est une reconnaissance visuelle ; il ne constitue jamais une autorisation.

## 1. Catégories de comptes — « Qu'est-ce que ce compte représente ? »

| Catégorie | Identité | Usage attendu |
|---|---|---|
| Personnel | Membre | Usage individuel de SOCIALITY. |
| Créateur | Création | Publie régulièrement des contenus et développe une audience. |
| Artiste | Arts et culture | Musique, photographie, cinéma, scène, illustration ou autre pratique artistique. |
| Professionnel | Activité indépendante | Expert, consultant, indépendant ou prestataire. |
| Entreprise | Marque | Société, boutique, commerce ou marque. |
| Annonceur | Communication commerciale | Organisation qui prépare ou gère des campagnes publicitaires. |
| Média | Éditorial | Journal, chaîne, média numérique ou publication. |
| Organisation | Collectif | Association, communauté structurée ou collectif. |
| Institution | Institutionnel | Établissement ou institution publique ou privée. |
| Personnalité publique | Présence publique | Personne disposant d'une présence publique reconnue. |
| Compte officiel | Représentation officielle | Compte autorisé à parler au nom d'une marque, d'une organisation ou de SOCIALITY. |

La catégorie apparaît comme une pastille descriptive. Elle ne donne pas de privilège technique.

## 2. Abonnements — « Quel niveau de service est associé au compte ? »

| Offre | Positionnement |
|---|---|
| SOCIALITY Free | Fonctions essentielles. |
| SOCIALITY Premium | Personnalisation et expérience avancées. |
| Creator Premium | Outils et statistiques pour les créateurs. |
| Business Premium | Outils de présence et de gestion pour les entreprises. |
| Advertiser Premium | Outils publicitaires. |
| Creator Elite | Niveau avancé destiné à des créateurs sélectionnés. |

Les offres utilisent un emblème cristal/diamant, et non une couronne. Dans V41, la valeur d'offre est attribuée manuellement par l'administration : la facturation, les paiements et la vérification d'un abonnement actif ne sont pas encore connectés. Aucun avantage payant ne doit être considéré comme réglé tant qu'un futur service de facturation ne l'a pas confirmé côté serveur.

## 3. Distinctions publiques — « Pourquoi ce compte est-il reconnu ? »

| Distinction | Symbole | Direction visuelle et sens |
|---|---|---|
| Fondateur | Couronne bleue | Reconnaissance de fondation de SOCIALITY. |
| Cofondateur | Couronne blanche / argent | Reconnaissance de cofondation. |
| Testeur | Signal circulaire violet | Membre qui participe aux campagnes de test et transmet des retours. |
| Testeur Premium | Étoile Nova cyan et violet | Programme de test prioritaire, accès anticipé et retours approfondis. Ce n'est pas un abonnement payant. |
| Ambassadeur | Couronne rouge | Représente SOCIALITY dans un programme ambassadeur. |
| Partenaire officiel | Couronne noire sur médaillon clair | Partenaire reconnu par SOCIALITY. |
| Compte officiel | Couronne grise | Compte institutionnel autorisé. |
| Vérifié | Coche bleue | Identité ou représentation vérifiée par SOCIALITY. |

Les badges sont visibles dans les principales zones d'identité : fil, Découvrir, Réels, profils, fiche d'un compte et stories lorsque les données sont disponibles.

## 4. Rôles techniques — « Que peut faire ce compte ? »

Ces rôles sont renvoyés par l'authentification et contrôlés par le serveur. Ils ne sont jamais modifiables via les cases de badges.

| Rôle | Marqueur visuel | Accès V41 |
|---|---|---|
| `user` | Aucun insigne d'équipe | Usage standard. |
| `semi_admin` | Bouclier vert | Consultation du Centre des identités, en lecture seule. |
| `admin` | Bouclier bleu | Gestion des catégories, offres et distinctions ordinaires. |
| `super_admin` | Bouclier bleu renforcé avec étoile | Gestion complète, notamment des distinctions réservées et de l'identité officielle. |

Les marqueurs d'équipe sont des boucliers afin de ne pas être confondus avec les couronnes publiques. Les rôles supplémentaires tels que modérateur, support, community manager ou analyste pourront être ajoutés plus tard avec des permissions dédiées ; ils ne sont pas créés par ce correctif.

## 5. Modération — « Dans quel état se trouve le compte ? »

L'état opérationnel reste séparé de l'identité publique : actif, restreint, suspendu ou banni. Un bannissement n'est pas présenté comme un badge décoratif. Il relève des contrôles de modération et ne doit pas être confondu avec une distinction.

## 6. Combinaisons possibles

Un compte peut cumuler plusieurs axes. Par exemple :

- `Créateur` + `Creator Premium` + `Testeur` + `Vérifié` ;
- `Entreprise` + `Business Premium` + `Partenaire officiel` ;
- `Compte officiel` + `SOCIALITY Premium` + `Vérifié` ;
- `Personnel` + `Fondateur` + rôle technique `super_admin`.

Le profil affichera le nom, les distinctions et la catégorie de compte. Les droits resteront déterminés uniquement par le rôle technique.

## 7. Règles de gouvernance intégrées en V41

- L'inscription publique crée uniquement un compte standard `user` de catégorie `personal` et d'offre `free`.
- Les badges ne modifient jamais `role`.
- L'API d'administration exige une session authentifiée et vérifie le rôle côté serveur.
- `founder`, `cofounder` et `official` sont réservés à `super_admin`.
- La promotion ou le retrait de la catégorie `official` est également réservé à `super_admin`.
- Les changements d'identité et d'attribution de badges sont consignés dans la table d'audit SIS.
- Les valeurs Premium sont des affectations administratives tant qu'un service de facturation fiable n'est pas intégré.

## 8. Administration

Après installation de la migration et déploiement, ouvrir **Administration → Centre des identités**, rechercher un pseudo, sélectionner le compte, définir sa catégorie et son offre, puis choisir les distinctions disponibles. Les marqueurs de rôle apparaissent automatiquement à partir des données serveur et ne sont pas éditables dans ce panneau.

Pour le compte institutionnel SOCIALITY, un `super_admin` peut attribuer la catégorie **Compte officiel**, la distinction **Compte officiel** (couronne grise) et, si nécessaire, la coche de vérification. Le compte institutionnel ne doit pas être promu fondateur simplement parce qu'il est officiel.
