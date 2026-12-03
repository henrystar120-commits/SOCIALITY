import json
import tempfile
import unittest
from pathlib import Path

import torch

from algo_native.config import ModelConfig
from algo_native.model import AlgoTransformer, count_parameters
from algo_native.tokenizer import AlgoByteTokenizer, BOS, EOS, SEP
from algo_native.train import load_records


class AlgoFoundationTests(unittest.TestCase):
    def test_byte_tokenizer_round_trip_french(self):
        text = "Bonjour SOCIALITY — ALGO comprend le français."
        tokenizer = AlgoByteTokenizer()
        encoded = tokenizer.encode(text, add_bos=True, add_eos=True)
        self.assertEqual(encoded[0], BOS)
        self.assertEqual(encoded[-1], EOS)
        self.assertEqual(tokenizer.decode(encoded), text)
        self.assertEqual(tokenizer.vocab_size, 259)
        self.assertEqual(SEP, 258)

    def test_transformer_forward_and_training_gradient(self):
        config = ModelConfig(block_size=128, n_layer=1, n_head=2, n_embd=64)
        model = AlgoTransformer(config)
        x = torch.randint(0, config.vocab_size, (2, 32), dtype=torch.long)
        targets = torch.randint(0, config.vocab_size, (2, 32), dtype=torch.long)
        logits, loss = model(x, targets)
        self.assertEqual(tuple(logits.shape), (2, 32, config.vocab_size))
        self.assertIsNotNone(loss)
        self.assertTrue(torch.isfinite(loss).item())
        loss.backward()
        gradients = [parameter.grad for parameter in model.parameters() if parameter.grad is not None]
        self.assertTrue(gradients)
        self.assertTrue(all(torch.isfinite(gradient).all().item() for gradient in gradients))
        self.assertGreater(count_parameters(model), 0)

    def test_context_limit_is_enforced(self):
        model = AlgoTransformer(ModelConfig(block_size=128, n_layer=1, n_head=2, n_embd=64))
        tokens = torch.zeros((1, 129), dtype=torch.long)
        with self.assertRaises(ValueError):
            model(tokens)

    def test_training_corpus_requires_provenance_and_license(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "corpus.jsonl"
            path.write_text(json.dumps({"text": "Un texte suffisamment long pour vérifier la provenance du corpus."}), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Provenance et licence"):
                load_records(path)

    def test_training_corpus_rejects_duplicate_text(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "corpus.jsonl"
            row = {"text": "Un texte suffisamment long pour vérifier la qualité des données." , "source": "synthetic-test", "license": "internal-test"}
            path.write_text("\n".join(json.dumps(row) for _ in range(2)), encoding="utf-8")
            with self.assertRaisesRegex(ValueError, "Doublon exact"):
                load_records(path)


if __name__ == "__main__":
    unittest.main()
