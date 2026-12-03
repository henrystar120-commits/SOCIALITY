# ALGO NATIVE — FOUNDATION 0.1

## Ce qui est livré

- Un Transformer décodeur causal implémenté en PyTorch, initialisé aléatoirement.
- Un tokenizer byte-level UTF-8 déterministe (`algo-byte-v1`).
- Un script de validation de corpus avec provenance/licence obligatoires et détection de doublons et motifs PII simples.
- Un pipeline de préentraînement autoregressif avec séparation train/validation, mesure de loss/perplexity, checkpoints reprenables et clipping des gradients.
- Un service d'inférence FastAPI auto-hébergeable, protégé par bearer secret, sans appel vers une API IA externe.
- Un contrat de chat multi-tours qui accepte l'historique, du contexte documentaire RAG et uniquement les mémoires explicitement approuvées.

## Limite centrale

Le modèle livré est une **architecture non entraînée**. Aucun poids préentraîné n'est fourni. Il ne sera pas capable de conversation utile tant qu'un corpus légal et suffisamment grand n'aura pas été constitué, nettoyé puis entraîné. La taille Foundation (4 couches, 4 têtes, 256 dimensions, 512 tokens) est un prototype de recherche, pas un concurrent de ChatGPT. Une sortie 0/1 non entraînée ne doit jamais être présentée aux utilisateurs comme un modèle intelligent.

## Installation isolée (serveur dédié ALGO)

Python 3.11 ou 3.12 recommandé. Installer PyTorch adapté au CPU/GPU de l'hôte, puis :

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r algo-native/requirements.txt
```

Windows PowerShell :

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r algo-native/requirements.txt
```

## Données et entraînement

Le dossier `data/algo-native/` est volontairement vide. Ajoute seulement des textes que SOCIALITY peut légalement utiliser, chaque ligne avec `text`, `source` et `license`.

```bash
python -m algo_native.validate_dataset data/algo-native/train.jsonl
python -m algo_native.train --dataset data/algo-native/train.jsonl --steps 5000 --batch-size 16
```

Le script entraîne depuis une initialisation aléatoire. Pour continuer depuis un checkpoint :

```bash
python -m algo_native.train --dataset data/algo-native/train.jsonl --resume algo-native/models/algo-foundation.pt --steps 5000
```

L'entraînement sur CPU peut être très lent. GPU NVIDIA/CUDA conseillé, sans être obligatoire pour les petits tests. Les étapes et perplexités affichées sont des mesures de la loss du corpus, pas une preuve de capacité générale.

## Service d'inférence

Définis sur l'hôte privé :

- `ALGO_INFERENCE_TOKEN` : secret long et aléatoire, différent des autres secrets.
- `ALGO_MODEL_PATH` : chemin du checkpoint entraîné.
- `ALGO_BIND_HOST=127.0.0.1` si le reverse proxy est local, sinon une interface privée du réseau.
- `ALGO_BIND_PORT=8787`.

Puis :

```bash
PYTHONPATH=algo-native python algo-native/run.py
```

L'endpoint `/health` ne révèle aucune donnée utilisateur. Le service ne journalise pas les corps de requêtes et n'utilise pas les conversations pour réentraîner le modèle. Il faut le placer derrière le réseau privé ou un proxy TLS interne ; ne pas l'exposer directement à Internet.

## Raccordement SOCIALITY

Côté backend SOCIALITY, configurer `ALGO_INFERENCE_URL` (URL interne du service, sans chemin arbitraire) et `ALGO_INFERENCE_TOKEN`. Aucun secret ne va dans le navigateur. Si l'URL ou les poids ne sont pas configurés, SOCIALITY garde un mode de secours historique clairement marqué ; il ne prétend pas que le Transformer est prêt.

## Propriété et provenance

Le code du prototype, le tokenizer et les pipelines de ce répertoire sont développés pour ALGO/SOCIALITY. Les corpus doivent être construits séparément avec preuves de droits. Le contrôle du code et des poids entraînés ne dispense pas de respecter les licences du corpus.
