"""Local, pre-trained KoBERT emotion classifier for synthetic demos.

No training, personal data uploads, remote tokenizer code or risk scoring.
"""
import math
import threading
from pathlib import Path

MODEL_ID = "jeongyoonhuh/kobert-emotion-6class"
REVISION = "5b9f63e19feacf1ba60944ee3e130667483a1e84"
MODEL_VERSION = f"{MODEL_ID}@{REVISION}"
LABELS = ("기쁨", "슬픔", "분노", "불안", "당황", "상처")
MAX_TOKENS = 256
# Demo heuristic, not a calibrated or clinically validated threshold.
MIN_CONFIDENCE = 0.70
FILES = ("config.json", "model.safetensors", "tokenizer_78b3253a26.model", "vocab.txt")
_lock = threading.Lock()
_backend = None


def snapshot(*, download=False):
    from huggingface_hub import snapshot_download

    return Path(snapshot_download(
        repo_id=MODEL_ID, revision=REVISION, allow_patterns=list(FILES),
        local_files_only=not download, token=False,
    ))


def backend():
    global _backend
    with _lock:
        if _backend is None:
            from transformers import AutoModelForSequenceClassification, XLNetTokenizer

            path = snapshot()
            # The checkpoint uses monologg's KoBERT SentencePiece tokenizer.
            # XLNet's slow tokenizer has the same SentencePiece preprocessing;
            # map pieces using the checkpoint's own vocab.txt (not XLNet IDs)
            # and construct BERT special tokens in encode() below.
            tokenizer = XLNetTokenizer(
                vocab_file=str(path / "tokenizer_78b3253a26.model"),
                do_lower_case=False, remove_space=True, keep_accents=False,
                bos_token="[CLS]", eos_token="[SEP]", cls_token="[CLS]",
                sep_token="[SEP]", pad_token="[PAD]", unk_token="[UNK]",
                mask_token="[MASK]", additional_special_tokens=[],
            )
            words = (path / "vocab.txt").read_text(encoding="utf-8").splitlines()
            vocab = {word.strip(): i for i, word in enumerate(words)}
            model, info = AutoModelForSequenceClassification.from_pretrained(
                str(path), local_files_only=True, trust_remote_code=False,
                use_safetensors=True, output_loading_info=True,
            )
            if (model.config.model_type != "bert"
                    or tuple(model.config.id2label[i] for i in range(model.config.num_labels)) != LABELS
                    or len(words) != model.config.vocab_size
                    or len(vocab) != len(words)
                    or not {"[UNK]", "[CLS]", "[SEP]", "[PAD]"}.issubset(vocab)
                    or vocab["[PAD]"] != model.config.pad_token_id
                    or info["missing_keys"] or info["mismatched_keys"]):
                raise ValueError("Unexpected KoBERT checkpoint")
            _backend = tokenizer, vocab, model.eval()
        return _backend


def encode(tokenizer, vocab, text):
    pieces = tokenizer.tokenize(text)
    if not pieces or len(pieces) + 2 > MAX_TOKENS:
        return None
    unknown = vocab["[UNK]"]
    return [vocab["[CLS]"], *(vocab.get(piece, unknown) for piece in pieces), vocab["[SEP]"]]


def prediction(probabilities):
    if (len(probabilities) != len(LABELS)
            or not all(math.isfinite(p) and 0 <= p <= 1 for p in probabilities)):
        raise ValueError("Invalid model scores")
    index = max(range(len(LABELS)), key=probabilities.__getitem__)
    score = probabilities[index]
    if score < MIN_CONFIDENCE:
        return "UNCERTAIN", None
    return LABELS[index], score


def infer(text):
    import torch

    tokenizer, vocab, model = backend()
    ids = encode(tokenizer, vocab, text)
    if ids is None:
        return "UNCERTAIN", None
    inputs = torch.tensor([ids], dtype=torch.long)
    with torch.inference_mode():
        probabilities = model(input_ids=inputs, attention_mask=torch.ones_like(inputs),
                              token_type_ids=torch.zeros_like(inputs)).logits[0].softmax(dim=-1).tolist()
    return prediction(probabilities)


if __name__ == "__main__":
    # Only this setup command contacts the public model repository. No user
    # content is sent. Exercise real local inference with a synthetic sentence.
    snapshot(download=True)
    label, _ = infer("오늘 좋은 일이 생겨서 정말 기뻐요.")
    print(f"KoBERT ready: {label} ({MODEL_VERSION})")
