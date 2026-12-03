from __future__ import annotations

import argparse
import json
import math
import os
import random
from pathlib import Path

import torch
from torch.nn import functional as F

from .config import ModelConfig
from .model import AlgoTransformer, count_parameters
from .tokenizer import AlgoByteTokenizer, BOS, EOS
from .validate_dataset import EMAIL, PHONE


def load_records(path: Path) -> list[str]:
    if not path.is_file():
        raise FileNotFoundError(f"Dataset introuvable: {path}")
    records: list[str] = []
    seen: set[str] = set()
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            item = json.loads(line)
        except json.JSONDecodeError as error:
            raise ValueError(f"JSON invalide à la ligne {number}: {error.msg}") from error
        if not isinstance(item, dict):
            raise ValueError(f"La ligne {number} doit être un objet JSON.")
        text = str(item.get("text", "")).strip()
        source = str(item.get("source", "")).strip()
        license_name = str(item.get("license", "")).strip()
        if len(text) < 20:
            raise ValueError(f"Texte trop court à la ligne {number} (minimum 20 caractères).")
        if not source or not license_name:
            raise ValueError(f"Provenance et licence obligatoires à la ligne {number}.")
        if EMAIL.search(text) or PHONE.search(text):
            raise ValueError(f"Motif de donnée personnelle détecté à la ligne {number}; retire ou anonymise ce texte.")
        key = " ".join(text.casefold().split())
        if key in seen:
            raise ValueError(f"Doublon exact détecté à la ligne {number}.")
        seen.add(key)
        records.append(text)
    if not records:
        raise ValueError("Le dataset ne contient aucun champ text exploitable")
    return records


def encode_records(records: list[str]) -> torch.Tensor:
    tokenizer = AlgoByteTokenizer()
    ids: list[int] = []
    for text in records:
        ids.extend(tokenizer.encode(text, add_bos=True, add_eos=True))
    if len(ids) < 1000:
        raise ValueError("Dataset trop petit : au moins 1 000 tokens sont requis pour cet entraînement expérimental")
    return torch.tensor(ids, dtype=torch.long)


def get_batch(data: torch.Tensor, batch_size: int, block_size: int, device: str):
    starts = torch.randint(0, len(data) - block_size - 1, (batch_size,))
    x = torch.stack([data[i:i + block_size] for i in starts])
    y = torch.stack([data[i + 1:i + block_size + 1] for i in starts])
    return x.to(device), y.to(device)


def main() -> None:
    parser = argparse.ArgumentParser(description="Entraîne ALGO FOUNDATION depuis zéro.")
    parser.add_argument("--dataset", default="data/algo-native/train.jsonl")
    parser.add_argument("--validation", default="")
    parser.add_argument("--output", default="algo-native/models/algo-foundation.pt")
    parser.add_argument("--steps", type=int, default=5000)
    parser.add_argument("--eval-every", type=int, default=250)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--learning-rate", type=float, default=3e-4)
    parser.add_argument("--block-size", type=int, default=512)
    parser.add_argument("--layers", type=int, default=4)
    parser.add_argument("--heads", type=int, default=4)
    parser.add_argument("--embedding", type=int, default=256)
    parser.add_argument("--resume", default="")
    parser.add_argument("--seed", type=int, default=20261203)
    args = parser.parse_args()
    if args.steps < 1 or args.steps > 2_000_000:
        raise ValueError("steps doit être compris entre 1 et 2 000 000")
    if args.eval_every < 1 or args.batch_size < 1 or args.learning_rate <= 0:
        raise ValueError("eval-every, batch-size et learning-rate doivent être positifs")
    random.seed(args.seed)
    torch.manual_seed(args.seed)
    device = "cuda" if torch.cuda.is_available() else "cpu"

    # En reprise, le checkpoint fait autorité pour la forme du modèle.
    # Le modèle doit être recréé AVANT l'optimiseur pour que celui-ci pointe
    # sur les bons paramètres (sinon il conserverait ceux de l'ancien modèle).
    checkpoint = None
    if args.resume:
        checkpoint = torch.load(args.resume, map_location=device, weights_only=True)
        config = ModelConfig.from_dict(checkpoint["model_config"])
    else:
        config = ModelConfig(block_size=args.block_size, n_layer=args.layers,
                             n_head=args.heads, n_embd=args.embedding).validate()

    dataset = encode_records(load_records(Path(args.dataset)))
    if args.validation:
        train_data = dataset
        val_data = encode_records(load_records(Path(args.validation)))
    else:
        split = int(len(dataset) * 0.95)
        train_data, val_data = dataset[:split], dataset[split:]
        if len(val_data) <= config.block_size + 1:
            if len(train_data) <= config.block_size + 1:
                raise ValueError("Corpus trop petit pour la fenêtre de contexte choisie.")
            val_data = train_data[-(config.block_size + 2):]
    if len(train_data) <= config.block_size + 1 or len(val_data) <= config.block_size + 1:
        raise ValueError(f"Chaque partition doit contenir au moins {config.block_size + 2} tokens pour ce block_size.")

    model = AlgoTransformer(config).to(device)
    if checkpoint is not None:
        model.load_state_dict(checkpoint["model_state_dict"])
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.learning_rate, weight_decay=0.1)
    start_step = 0
    trained_from_scratch = bool(checkpoint.get("trained_from_scratch", True)) if checkpoint is not None else True
    if checkpoint is not None:
        if "optimizer_state_dict" in checkpoint:
            optimizer.load_state_dict(checkpoint["optimizer_state_dict"])
        start_step = int(checkpoint.get("step", 0))
    output = Path(args.output)
    output.parent.mkdir(parents=True, exist_ok=True)
    model_version = f"algo-foundation-{args.seed}-{start_step + args.steps}"
    print(json.dumps({"event": "training_started", "device": device, "parameters": count_parameters(model),
                      "train_tokens": len(train_data), "validation_tokens": len(val_data), "version": model_version}))

    def evaluate() -> dict:
        model.eval()
        result = {}
        with torch.no_grad():
            for name, data in (("train", train_data), ("validation", val_data)):
                losses = []
                for _ in range(10):
                    x, y = get_batch(data, min(args.batch_size, 8), config.block_size, device)
                    _, loss = model(x, y)
                    if loss is not None and torch.isfinite(loss):
                        losses.append(float(loss.item()))
                result[name] = sum(losses) / max(1, len(losses))
                result[f"{name}_perplexity"] = math.exp(min(result[name], 20))
        model.train()
        return result

    model.train()
    for step in range(start_step + 1, start_step + args.steps + 1):
        x, y = get_batch(train_data, args.batch_size, config.block_size, device)
        _, loss = model(x, y)
        optimizer.zero_grad(set_to_none=True)
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        optimizer.step()
        if step % args.eval_every == 0 or step == start_step + args.steps:
            metrics = evaluate()
            print(json.dumps({"event": "evaluation", "step": step, "loss": float(loss.item()), **metrics}))
            checkpoint_payload = {"model_version": model_version, "model_config": config.to_dict(),
                                  "model_state_dict": model.state_dict(), "optimizer_state_dict": optimizer.state_dict(),
                                  "step": step, "tokenizer": "algo-byte-v1", "trained_from_scratch": trained_from_scratch,
                                  "training_device": device, "dataset_path": Path(args.dataset).name}
            temporary = output.with_suffix(output.suffix + ".tmp")
            torch.save(checkpoint_payload, temporary)
            os.replace(temporary, output)
    AlgoByteTokenizer().save(str(output.with_suffix(".tokenizer.json")))
    print(json.dumps({"event": "training_complete", "checkpoint": str(output), "model_version": model_version}))


if __name__ == "__main__":
    main()
