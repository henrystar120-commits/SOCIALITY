# SOCIALITY V70 — ALGO + Qwen 3 et formules Premium

Ce patch ajoute l'adaptateur serveur Qwen à ALGO, un accord explicite par compte avant tout envoi au fournisseur externe, et répare l'affichage du catalogue Premium basé sur Neon/V51.

## 1. Configurer Qwen 3 pour ALGO

Dans les variables d'environnement **serveur** du projet (Vercel ou l'hébergeur utilisé), ajoute :

```dotenv
ALGO_PROVIDER=qwen
QWEN_API_KEY=TA_CLE_API_PRIVEE
QWEN_MODEL=qwen3.8-flash
QWEN_BASE_URL=https://dashscope-intl.aliyuncs.com/compatible-mode/v1
ALGO_QWEN_SHARE_APPROVED_MEMORY=false
```

Pour un déploiement de production, l'endpoint dédié à ton workspace est préférable. Pour la région Singapour, sa forme est :

```dotenv
QWEN_BASE_URL=https://TON_WORKSPACE_ID.ap-southeast-1.maas.aliyuncs.com/compatible-mode/v1
```

La clé API doit appartenir à la **même région** que l'endpoint. Le domaine DashScope international existant reste pris en charge par la documentation Alibaba Cloud. Vérifie la région de ta clé et utilise le domaine correspondant.

**Sécurité :** ne mets jamais la clé dans `NEXT_PUBLIC_*`, dans un fichier JavaScript client, dans GitHub ou dans une conversation. Ajoute-la uniquement dans le gestionnaire de secrets du serveur, puis redéploie. Ne colle pas la clé dans le chat. Fais configurer le compte fournisseur par le titulaire autorisé si des règles d'âge ou d'organisation s'appliquent.

### Consentement des utilisateurs

Qwen est désactivé par défaut pour chaque compte. Dans ALGO → **Personnalité**, l'utilisateur peut activer « Autoriser Qwen pour mes conversations ». Son choix est enregistré dans les préférences Neon et peut être retiré à tout moment.

Quand cette autorisation est active, le message courant et jusqu'à huit messages récents sont transmis à Alibaba Cloud afin de générer la réponse. Les souvenirs personnels approuvés restent exclus par défaut. Si l'autorisation n'est pas donnée, ALGO utilise son moteur local et n'envoie pas la conversation à Qwen.

`ALGO_QWEN_SHARE_APPROVED_MEMORY` doit rester à `false` sauf décision explicite et informée de l'équipe sur la transmission de souvenirs personnels. Le statut de configuration ne lance aucun appel de test payant ; la connexion n'est confirmée qu'après une première réponse réelle de Qwen.

## 2. Formules d'abonnement — migration V51

Le centre Premium lit les formules depuis la base Neon. Si la migration n'est pas appliquée, l'interface affiche :

> Les formules serveur seront visibles après application de la migration V51.

Exécute dans Neon SQL Editor le fichier déjà présent dans le dépôt :

`migrations/20261203_sociality_capabilities_v51.sql`

Avant de lancer une migration sur une base réelle, effectue une sauvegarde et vérifie que les tables prérequises indiquées au début du SQL existent. La migration est additive ; elle ne réinitialise pas les comptes ni les publications.

V51 crée le catalogue avec quatre durées de départ : 14, 30, 180 et 365 jours. Les prix sont volontairement `NULL` et les offres désactivées au départ. Aucun prix n'est inventé dans l'interface. Il faut que l'équipe configure les montants et décide de publier chaque formule avant qu'elle soit vendable.

Le prestataire de paiement n'est pas raccordé dans cette version : le panneau affiche toujours **« Statut du paiement non vérifié »**, aucun bouton de souscription ne permet un débit et aucun droit Premium n'est activé artificiellement.

## 3. Tests et vérifications

Depuis la racine du projet :

```powershell
node scripts/check-sociality-qwen-premium-v70.mjs
npm.cmd run check:sociality
```

Le test V70 vérifie l'adaptateur Qwen, le cloisonnement de la clé, l'absence de transmission de souvenirs par défaut, le consentement par compte, et la logique du catalogue Premium. Il ne prouve pas la connexion à un vrai compte Alibaba Cloud ni l'état de la base Neon distante.
