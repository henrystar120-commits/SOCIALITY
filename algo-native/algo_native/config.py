from dataclasses import asdict, dataclass
import os


@dataclass(frozen=True)
class ModelConfig:
    vocab_size: int = 259
    block_size: int = 512
    n_layer: int = 4
    n_head: int = 4
    n_embd: int = 256
    dropout: float = 0.0

    def validate(self) -> "ModelConfig":
        if self.n_embd % self.n_head:
            raise ValueError("n_embd doit être divisible par n_head")
        if self.vocab_size != 259:
            raise ValueError("Le tokenizer ALGO byte-level attend vocab_size=259")
        if not (128 <= self.block_size <= 8192):
            raise ValueError("block_size hors limites (128..8192)")
        if not (1 <= self.n_layer <= 24 and 1 <= self.n_head <= 24):
            raise ValueError("Configuration de couches/têtes hors limites")
        if not (64 <= self.n_embd <= 2048):
            raise ValueError("n_embd hors limites")
        return self

    def to_dict(self) -> dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, value: dict) -> "ModelConfig":
        keys = {k: value[k] for k in cls.__dataclass_fields__ if k in value}
        return cls(**keys).validate()


def model_config_from_env() -> ModelConfig:
    return ModelConfig(
        block_size=int(os.getenv("ALGO_BLOCK_SIZE", "512")),
        n_layer=int(os.getenv("ALGO_LAYERS", "4")),
        n_head=int(os.getenv("ALGO_HEADS", "4")),
        n_embd=int(os.getenv("ALGO_EMBEDDING", "256")),
        dropout=float(os.getenv("ALGO_DROPOUT", "0.0")),
    ).validate()
