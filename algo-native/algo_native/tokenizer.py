"""Tokenizer byte-level UTF-8: compact, lossless, deterministic, no provider dependency."""

from __future__ import annotations

BOS = 256
EOS = 257
SEP = 258
VOCAB_SIZE = 259


class AlgoByteTokenizer:
    name = "algo-byte-v1"
    vocab_size = VOCAB_SIZE

    def encode(self, text: str, *, add_bos: bool = False, add_eos: bool = False) -> list[int]:
        if not isinstance(text, str):
            raise TypeError("Le texte à tokeniser doit être une chaîne.")
        result = list(text.encode("utf-8", errors="replace"))
        if add_bos:
            result.insert(0, BOS)
        if add_eos:
            result.append(EOS)
        return result

    def decode(self, token_ids: list[int]) -> str:
        raw = bytearray()
        for token in token_ids:
            value = int(token)
            if 0 <= value <= 255:
                raw.append(value)
        return bytes(raw).decode("utf-8", errors="replace")

    def save(self, path: str) -> None:
        import json
        from pathlib import Path
        Path(path).write_text(json.dumps({
            "name": self.name,
            "vocab_size": self.vocab_size,
            "special_tokens": {"bos": BOS, "eos": EOS, "sep": SEP},
            "description": "UTF-8 byte-level tokenizer; exact byte round-trip for valid UTF-8 text.",
        }, ensure_ascii=False, indent=2), encoding="utf-8")
