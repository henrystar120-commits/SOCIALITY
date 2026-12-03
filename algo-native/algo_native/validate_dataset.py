from __future__ import annotations

import argparse
import json
import re
from pathlib import Path

EMAIL = re.compile(r"\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b", re.I)
PHONE = re.compile(r"(?<!\d)(?:\+?\d[\d .()-]{7,}\d)(?!\d)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Valide un corpus ALGO documenté avant entraînement.")
    parser.add_argument("dataset", nargs="?", default="data/algo-native/train.jsonl")
    args = parser.parse_args()
    path = Path(args.dataset)
    if not path.is_file():
        raise SystemExit(f"Dataset absent: {path}")
    seen: set[str] = set()
    failures: list[str] = []
    total = 0
    for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        total += 1
        try:
            row = json.loads(line)
        except json.JSONDecodeError:
            failures.append(f"ligne {line_no}: JSON invalide")
            continue
        text = str(row.get("text", "")).strip()
        source = str(row.get("source", "")).strip()
        license_name = str(row.get("license", "")).strip()
        if len(text) < 20:
            failures.append(f"ligne {line_no}: texte trop court")
        if not source or not license_name:
            failures.append(f"ligne {line_no}: source et licence obligatoires")
        if EMAIL.search(text) or PHONE.search(text):
            failures.append(f"ligne {line_no}: motif de donnée personnelle détecté — retirer ou anonymiser")
        key = " ".join(text.casefold().split())
        if key in seen:
            failures.append(f"ligne {line_no}: doublon exact")
        seen.add(key)
    if failures:
        print(json.dumps({"ok": False, "records": total, "errors": failures[:100]}, ensure_ascii=False, indent=2))
        raise SystemExit(1)
    print(json.dumps({"ok": True, "records": total, "unique_records": len(seen)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
