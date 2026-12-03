# SOCIALITY — SIS V41 (Identity System)

Ce correctif ajoute le **SOCIALITY Identity System (SIS)** au projet existant. Il ne reconstruit pas l'application et ne supprime aucune donnée utilisateur.

## 1. Ce que SIS sépare

Le système distingue quatre notions qui ne doivent jamais être confondues :

- **Catégorie de compte** : explique ce que représente le compte.
- **Offre / abonnement** : décrit le niveau de produit associé au compte.
- **Distinctions publiques** : affichent une reconnaissance ou l'appartenance à un programme.
- **Rôle technique** : décide réellement des autorisations serveur.

Un badge Fondateur, Officiel, Premium, Testeur ou Ambassadeur ne donne **aucun** droit d'administration. Les rôles techniques ne sont pas modifiables dans le centre SIS.

## 2. Catégories de comptes

- Personnel
- Créateur
- Artiste
- Professionnel
- Entreprise
- Annonceur
- Média
- Organisation
- Institution
- Personnalité publique
- Compte officiel

Les catégories sont des étiquettes publiques attribuées par l'administration dans cette première version. Elles ne changent pas les droits de connexion ou de publication.

## 3. Offres / niveaux de produit

- SOCIALITY Free
- SOCIALITY Premium
- Creator Premium
- Business Premium
- Advertiser Premium
- Creator Elite

Les niveaux apparaissent dans l'identité publique sous forme de distinctions de type cristal/diamant. **La migration V41 n'intègre pas encore la facturation** : modifier cette valeur depuis l'administration est une affectation manuelle de statut, pas une preuve de paiement ni une transaction. Les avantages payants devront être validés par un futur backend de facturation avant d'être activés.

## 4. Distinctions et direction visuelle

| Clé | Nom affiché | Direction visuelle |
|---|---|---|
| `founder` | Fondateur | Couronne bleue |
| `cofounder` | Cofondateur | Couronne blanche / argent |
| `tester` | Testeur | Signal violet pulsé |
| `tester_premium` | Testeur Premium | Étoile Nova cyan et violet |
| `ambassador` | Ambassadeur | Couronne rouge |
| `partner` | Partenaire officiel | Couronne noire sur médaillon clair |
| `official` | Compte officiel | Couronne grise |
| `verified` | Vérifié | Coche bleue |

Les abonnements ont leurs propres marques cristallines et ne réutilisent pas les couronnes réservées aux distinctions de programme.

## 5. Rôles techniques et sécurité

Les rôles techniques existants restent distincts :

- `user` : membre standard.
- `semi_admin` : consultation en lecture seule du centre d'identité.
- `admin` : gestion des catégories, offres et distinctions ordinaires.
- `super_admin` : gestion complète, y compris les distinctions réservées Fondateur, Cofondateur et Compte officiel.

Les distinctions `founder`, `cofounder` et `official`, ainsi que la promotion ou le retrait de la catégorie `official`, ne peuvent être effectués que par `super_admin`. Un administrateur standard peut modifier les autres champs d'un compte qui porte déjà l'une de ces distinctions, sans pouvoir la retirer.

Les statuts de modération comme actif, restreint, suspendu ou banni restent séparés. Un bannissement n'est pas présenté comme un badge décoratif public.

## 6. Installation — ordre obligatoire

### Étape A — Extraire le ZIP

Extrais le patch à la racine du projet SOCIALITY. Conserve exactement les chemins de dossiers.

### Étape B — Appliquer la migration Neon AVANT de déployer le code

Depuis le dossier du projet et avec le fichier `.env.local` déjà configuré localement :

```powershell
node --env-file=.env.local .\scripts\apply-sociality-identity-v41.mjs
```

Vérifie le nom de la base et du schéma affichés, puis saisis exactement :

```text
APPLY-SOCIALITY-IDENTITY-V41
```

La migration ajoute quatre colonnes à `sociality_users` et crée deux tables d'identité/audit. Elle ne supprime ni compte ni publication.

### Étape C — Initialiser le premier super-administrateur, uniquement s'il n'en existe aucun

Utilise **le pseudo du compte personnel du fondateur**, déjà créé et actif. N'utilise pas le pseudo du compte institutionnel `SOCIALITY` à moins que ce compte soit réellement le compte personnel fondateur.

```powershell
node --env-file=.env.local .\scripts\bootstrap-sociality-super-admin-v41.mjs TON_PSEUDO_PERSONNEL
```

Le script affiche le compte cible et demande deux confirmations. Il refuse de fonctionner si un rôle `admin` ou `super_admin` existe déjà, et la transaction est protégée par un verrou consultatif Neon. Il attribue alors le rôle technique `super_admin` et la distinction publique Fondateur au compte choisi.

**Ne partage jamais `.env.local`, la chaîne Neon, les clés ou les mots de passe.** Le bootstrap est un script local, pas une route publique.

Si un administrateur existe déjà, ne lance pas ce script : utilise le compte administrateur existant.

### Étape D — Déployer le patch

Une fois la migration effectuée :

1. Dans GitHub, ouvre le dépôt SOCIALITY.
2. Choisis `Add file → Upload files`.
3. Téléverse tous les fichiers du patch en gardant leurs chemins.
4. Fais le commit et laisse Vercel déployer.

### Étape E — Attribuer les identités

Connecte-toi avec le super-administrateur et ouvre **Administration → Centre des identités**.

- Cherche le compte institutionnel de SOCIALITY.
- Choisis la catégorie **Compte officiel**.
- Attribue la distinction **Compte officiel** (couronne grise).
- Attribue les distinctions Testeur, Testeur Premium, Ambassadeur et Partenaire aux comptes concernés.
- Utilise Cofondateur uniquement pour les personnes réellement reconnues comme cofondatrices.

## 7. Tests à effectuer après déploiement

1. Ouvrir `/api/health` pour confirmer que l'application reste connectée à Neon.
2. Se connecter avec le compte administrateur.
3. Rechercher un compte dans le Centre des identités.
4. Attribuer une distinction ordinaire, enregistrer, actualiser et vérifier qu'elle persiste.
5. Vérifier les badges à côté des noms dans le fil, Découvrir, les stories et les profils.
6. Vérifier qu'un compte sans rôle admin ne peut pas appeler `POST /api/admin/identity`.
7. Vérifier qu'un administrateur standard ne peut ni ajouter ni retirer Fondateur, Cofondateur ou Compte officiel.

La migration Neon, le déploiement Vercel et les tests en production doivent être exécutés dans l'environnement du propriétaire du projet ; ils ne sont pas exécutés depuis la création de ce ZIP.

### Marqueurs des rôles d'équipe

Les marqueurs de l’équipe sont volontairement des boucliers (Administrateur bleu, Super-administrateur bleu renforcé avec étoile, Semi-administrateur vert) pour ne pas les confondre avec les couronnes publiques Fondateur, Cofondateur, Ambassadeur, Partenaire et Compte officiel. Ils sont calculés directement à partir du rôle authentifié côté serveur. Ils ne sont pas des badges que l'on peut cocher dans l'administration et ne peuvent pas être fabriqués par un profil utilisateur.

Les comptes personnels restent visuellement neutres. Les catégories Créateur, Artiste, Entreprise, Annonceur, Média, Organisation, Institution, Personnalité publique et Compte officiel reçoivent des pastilles de catégorie avec des accents distincts.
