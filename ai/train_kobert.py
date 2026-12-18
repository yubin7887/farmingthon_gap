"""Train a KoBERT head only on release-approved non-live examples.
JSONL: text, speaker, time, cue, sourceGroup, authorGroup, derivationGroup.
No school production database is supported. Numbers are evaluation aids, not release approval.
"""
import argparse
import json
import os
import random
import tempfile
import unicodedata
from itertools import product
from pathlib import Path

BASE = "skt/kobert-base-v1"
LABELS = [dict(zip(("speaker", "time", "cue"), tags)) for tags in product(
    ("SELF", "OTHER", "QUOTED", "UNCLEAR"), ("NOW", "PAST", "UNCLEAR"),
    ("DISTRESS", "SELF_HARM", "NONE", "UNCERTAIN"),
)]


def approved_rows(path):
    data = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    for row in data:
        if not 1 <= len(row.get("text", "")) <= 8500:
            raise ValueError("Invalid text length")
        for key in ("sourceGroup", "authorGroup", "derivationGroup"):
            if not isinstance(row.get(key), str) or not row[key].strip():
                raise ValueError("Missing non-identifying group labels")
        target(row)
    return data


def target(row):
    return LABELS.index({key: row[key] for key in ("speaker", "time", "cue")})


def split(data, seed=71):
    # Connected components keep overlapping group identifiers together, not just identical triples.
    parent = list(range(len(data)))
    group = {}

    def root(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    for i,row in enumerate(data):
        keys = [(k, row[k].strip()) for k in ("sourceGroup", "authorGroup", "derivationGroup")]
        keys.append(("exact_normalized_text", " ".join(unicodedata.normalize("NFKC", row["text"]).split())))
        for k in keys:
            parent[root(i)] = root(group.setdefault(k, i))
    components = {}
    for i, row in enumerate(data):
        components.setdefault(root(i), []).append(row)
    buckets = list(components.values())
    if len(buckets) < 5:
        raise ValueError("Need at least five independent connected groups")
    random.Random(seed).shuffle(buckets)
    n = len(buckets)
    cut1 = max(1, int(n * .65))
    cut2 = min(n - 1, max(cut1 + 1, int(n * .82)))
    return tuple([row for bucket in part for row in bucket] for part in (buckets[:cut1], buckets[cut1:cut2], buckets[cut2:]))


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("data", type=Path)
    cli.add_argument("output", type=Path)
    cli.add_argument("--version", required=True)
    cli.add_argument("--confidence", required=True, type=float)
    cli.add_argument("--epochs", type=int, default=3)
    cfg = cli.parse_args()
    if os.getenv("APPROVED_TRAINING_DATA") != "1" or not 0 < cfg.confidence <= 1:
        raise SystemExit("Use approved training data and a policy-reviewed confidence threshold")
    if cfg.output.exists():
        raise SystemExit("Specify a new output directory")
    from kobert_tokenizer import KoBERTTokenizer
    from transformers import AutoModelForSequenceClassification, DataCollatorWithPadding, Trainer, TrainingArguments
    import numpy as np
    import torch
    train, validation, test = split(approved_rows(cfg.data))
    seen = {target(r) for r in train}
    if any(target(r) not in seen for r in validation + test):
        raise SystemExit("Evaluation contains untrained labels. Add approved independent groups.")
    labels = [LABELS[i] for i in sorted(seen)]
    label_ids = {old: index for index, old in enumerate(sorted(seen))}
    tok = KoBERTTokenizer.from_pretrained(BASE)
    model = AutoModelForSequenceClassification.from_pretrained(BASE, num_labels=len(labels))

    class Rows(torch.utils.data.Dataset):
        def __init__(self, rows):
            self.rows = rows
        def __len__(self):
            return len(self.rows)
        def __getitem__(self, index):
            row = self.rows[index]
            encoded = tok(row["text"], truncation=False)
            if len(encoded["input_ids"]) > 512:
                raise ValueError("Training example above the supported length; curate separately")
            return {**encoded, "labels": label_ids[target(row)]}

    def metrics(result):
        logits, expected = result
        pred = logits.argmax(axis=-1)
        shifted = logits - logits.max(axis=-1, keepdims=True)
        prob = np.exp(shifted)
        confidence = (prob / prob.sum(axis=-1, keepdims=True)).max(axis=-1)
        accepted = confidence >= cfg.confidence
        confirmed = [tags["speaker"] == "SELF" and tags["time"] == "NOW" and tags["cue"] in ("DISTRESS", "SELF_HARM") for tags in labels]
        positive = np.asarray(confirmed)[pred] & accepted
        known = np.asarray(confirmed)[expected]
        tp, fp, fn = (int(np.sum(x)) for x in (positive & known, positive & ~known, ~positive & known))
        return {"exact_accuracy":float(np.mean(pred == expected)),"coverage":float(np.mean(accepted)),"support_true_positive":tp,"support_false_positive":fp,"support_false_negative":fn}

    with tempfile.TemporaryDirectory(prefix="teumsae-head-") as temp:
        settings = TrainingArguments(output_dir=temp, num_train_epochs=cfg.epochs, report_to=[], save_strategy="no", logging_strategy="no", seed=71)
        trainer = Trainer(model=model, args=settings, train_dataset=Rows(train), data_collator=DataCollatorWithPadding(tok), compute_metrics=metrics)
        trainer.train()
        result = {"validation":trainer.evaluate(Rows(validation), metric_key_prefix="validation"),"heldout":trainer.evaluate(Rows(test), metric_key_prefix="heldout"),"num_examples":[len(x) for x in (train,validation,test)]}
        trainer.save_model(str(cfg.output))
    manifest = {"base":BASE,"modelVersion":cfg.version,"minConfidence":cfg.confidence,"labels":labels}
    (cfg.output / "labels.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
    (cfg.output / "evaluation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
