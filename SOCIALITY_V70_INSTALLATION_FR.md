# SOCIALITY — Installation du patch cumulatif V70

Cette archive est cumulative : elle contient le correctif V69 ainsi que les changements V70 ALGO/Qwen et Premium. Elle est faite pour être extraite à la racine du dépôt SOCIALITY fourni, en conservant les chemins.

## 1. Préparer la base

- Sauvegarde la base Neon avant toute migration.
- Si la migration V69 n'a pas été appliquée, exécute `migrations/20261205_sociality_account_privacy_moderation_v69.sql`.
- Pour faire réapparaître les formules Premium, vérifie si V51 est déjà appliquée. Sinon, après vérification des prérequis du SQL, exécute `migrations/20261203_sociality_capabilities_v51.sql` dans Neon SQL Editor.
- Ne lance pas la purge des contenus comme étape d'installation.

## 2. Configurer Qwen pour ALGO

Dans les variables secrètes du serveur (Vercel ou autre hébergeur), configure :

```dotenv
ALGO_PROVIDER=qwen
QWEN_API_KEY=TA_CLE_API_PRIVEE
QWEN_MODEL=qwen3.8-flash
QWEN_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1
ALGO_QWEN_SHARE_APPROVED_MEMORY=false
```

La clé API doit correspondre à la région de l'endpoint. Un endpoint dédié à l'espace de travail est préférable lorsqu'il est disponible. Pour Singapour :

```dotenv
QWEN_BASE_URL=https://TON_WORKSPACE_ID.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1
```

Ne mets jamais la clé dans `NEXT_PUBLIC_*`, dans un fichier du dépôt ou dans une conversation. Elle doit rester dans le gestionnaire de secrets serveur. La documentation Alibaba Cloud recommande les domaines dédiés à l'espace de travail et confirme le chemin OpenAI-compatible de Model Studio.

Chaque membre doit activer explicitement **ALGO → Personnalité → Autoriser Qwen pour mes conversations**. Sans son accord, ALGO reste en local. L'envoi de souvenirs approuvés est désactivé par défaut.

## 3. Vérifier et déployer

Depuis la racine du projet :

```powershell
npm.cmd run check:sociality
npm.cmd run build
```

Déploie ensuite les fichiers sur l'environnement de test puis vérifie les parcours avec les rôles appropriés. La connexion réelle Qwen ne sera indiquée comme vérifiée qu'après une première réponse API réussie.

## 4. Ce qui n'est pas activé automatiquement

- Aucun prix Premium n'est inventé ; les quatre durées V51 ont leurs montants `NULL` et sont désactivées tant qu'ils ne sont pas configurés.
- Aucun prestataire de paiement n'est raccordé ; aucune souscription ni débit n'est créé.
- Aucune publication, story, vidéo ou compte n'est effacé par le patch.
- Le SSO central F&T entre applications, la gestion complète des appareils F&T ID et certains détails de profil restent à finaliser.

Le rapport `AUDIT-SOCIALITY-V70-FR.md` décrit précisément les éléments présents et les limites restantes.
