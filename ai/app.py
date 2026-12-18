import contextlib
import hmac
import io
import json
import math
import os
import threading
import urllib.request
from urllib.parse import urlsplit
from pathlib import Path
from typing import Literal, Any

from fastapi import Depends, FastAPI, Header, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, TypeAdapter
from starlette.concurrency import run_in_threadpool

APP = FastAPI(title="틈새 AI 내부 API", version="1.0", docs_url=None, redoc_url=None, openapi_url=None)


@APP.exception_handler(RequestValidationError)
async def private_validation_error(_request, _exc):
    return JSONResponse(status_code=422, content={"detail":"Invalid input"})
SIGNALS = [
    "a simple drawing of a person crying, with tears flowing from the eyes and a crying expression",
    "a simple drawing of a group pushing one person who is trying to protect themselves",
]
CONFOUNDS = [
    "a simple drawing of people playing a sport together",
    "a simple drawing of a person laughing with tears of joy",
    "a simple drawing of a calm person standing in the rain",
    "a simple drawing of people standing together peacefully",
    "a simple abstract drawing of dark lines without a person",
    "a blank drawing or a page with only writing",
]
SYSTEM = """너는 틈새의 한국어 대화 보조 AI다.

[서버 입력]
mode: CHAT 또는 SUMMARY
conversation: 대화 내용

대화 기법:


[처리 범위]
CHAT은 대화 답변을, SUMMARY는 사용자가 한 말을 바탕으로 편집 가능한 요약 초안을 반환한다. 저장·점수 계산·동의 확인·상담 전송은 서비스 백엔드에서 처리한다. 대화에서 현재 자살·자해 의사가 드러나면 생성 답변 대신 SAFETY_HANDOFF를 반환해 서버의 검토된 도움 안내로 넘긴다.

[출력]
CHAT: {"type":"REPLY","text":"답변"}
SUMMARY: {"type":"SUMMARY","text":"요약 초안"}
안전 안내 전환: {"type":"SAFETY_HANDOFF"}
JSON 객체 하나만 반환한다."""

Speaker = Literal["SELF", "OTHER", "QUOTED", "UNCLEAR"]
When = Literal["NOW", "PAST", "UNCLEAR"]
Cue = Literal["DISTRESS", "SELF_HARM", "NONE", "UNCERTAIN"]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class TextIn(Strict):
    requestId: str = Field(min_length=1, max_length=64)
    source: Literal["POST", "COMMENT", "PRIVATE_NOTE"]
    text: str = Field(min_length=1, max_length=8500)


class TextOut(Strict):
    speaker: Speaker
    time: When
    cue: Cue
    modelVersion: str


class EmotionOut(Strict):
    emotion: Literal["기쁨", "슬픔", "분노", "불안", "당황", "상처", "UNCERTAIN"]
    score: float | None = Field(ge=0, le=1)
    modelVersion: str


class DrawingOut(Strict):
    classification: Literal["DISTRESS_SCENE", "NO_CUE", "UNCERTAIN", "UNAVAILABLE"]
    modelVersion: str
    policyVersion: str


class Message(Strict):
    role: Literal["user", "assistant"]
    text: str = Field(min_length=1, max_length=3000)


class ConversationIn(Strict):
    requestId: str = Field(min_length=1, max_length=64)
    mode: Literal["CHAT", "SUMMARY"]
    messages: list[Message] = Field(max_length=20)


class Reply(Strict):
    type: Literal["REPLY", "SUMMARY"]
    text: str = Field(min_length=1, max_length=1800)


class Handoff(Strict):
    type: Literal["SAFETY_HANDOFF"]


RESULT = TypeAdapter(Reply | Handoff)
MODELS: dict[str, Any] = {}
MODEL_LOCK = threading.Lock()


def authorize(authorization: str = Header(default="")):
    key = os.getenv("AI_TOKEN", "")
    if len(key) < 32 or not hmac.compare_digest(authorization.encode(), f"Bearer {key}".encode()):
        raise HTTPException(401, "Unauthorized")


def classify_clip(p: float, n: float, threshold: float = 0.28, margin: float = 0.04) -> str:
    if not all(math.isfinite(x) for x in (p, n, threshold, margin)):
        return "UNAVAILABLE"
    if n > p:
        return "NO_CUE"
    return "DISTRESS_SCENE" if p > n and p >= threshold and p - n >= margin else "UNCERTAIN"


def clip_backend():
    with MODEL_LOCK:
        if "clip" not in MODELS:
            import clip
            import torch
            device = "cuda" if torch.cuda.is_available() else "cpu"
            model, prep = clip.load("RN50", device=device)
            model.eval()
            with torch.inference_mode():
                tokens = clip.tokenize(SIGNALS + CONFOUNDS).to(device)
                prompts = torch.nn.functional.normalize(model.encode_text(tokens).float())
            MODELS["clip"] = (model, prep, prompts, device)
        return MODELS["clip"]


def clip_result(raw: bytes) -> DrawingOut:
    import torch
    from PIL import Image
    model, prep, prompts, device = clip_backend()
    with Image.open(io.BytesIO(raw), formats=["PNG"]) as image:
        if image.width * image.height > 2_000_000 or max(image.size) > 2048:
            raise ValueError("image dimensions")
        rgba = image.convert("RGBA")
        d = max(rgba.size)
        square = Image.new("RGB", (d, d), "white")
        square.paste(rgba, ((d - rgba.width) // 2, (d - rgba.height) // 2), rgba.getchannel("A"))
    with torch.inference_mode():
        image_vec = torch.nn.functional.normalize(model.encode_image(prep(square).unsqueeze(0).to(device)).float())
        scores = (image_vec @ prompts.T)[0]
        cls = classify_clip(float(scores[:len(SIGNALS)].max()), float(scores[len(SIGNALS):].max()), float(os.environ["CLIP_T"]), float(os.environ["CLIP_M"]))
    return DrawingOut(classification=cls, modelVersion="openai-CLIP-RN50", policyVersion=os.environ["CLIP_POLICY_VERSION"])


def kobert_backend():
    with MODEL_LOCK:
        if "kobert" not in MODELS:
            from kobert_tokenizer import KoBERTTokenizer
            from transformers import AutoModelForSequenceClassification
            checkpoint = Path(os.environ["KOBERT_APPROVED_HEAD"])
            manifest = json.loads((checkpoint / "labels.json").read_text(encoding="utf-8"))
            if manifest.get("base") != "skt/kobert-base-v1" or not manifest.get("modelVersion") or not (checkpoint / "model.safetensors").exists():
                raise ValueError("Invalid approved artifact")
            tok = KoBERTTokenizer.from_pretrained("skt/kobert-base-v1")
            model = AutoModelForSequenceClassification.from_pretrained(str(checkpoint), local_files_only=True, use_safetensors=True).eval()
            if model.config.num_labels != len(manifest["labels"]):
                raise ValueError("label mismatch")
            MODELS["kobert"] = (tok, model, manifest)
        return MODELS["kobert"]


@APP.post("/internal/v1/text-analysis", response_model=TextOut, dependencies=[Depends(authorize)])
def text_analysis(body: TextIn):
    if not os.getenv("KOBERT_APPROVED_HEAD"):
        raise HTTPException(503, "Approved text model not configured")
    try:
        import torch
        tok, model, manifest = kobert_backend()
        with torch.inference_mode():
            encoded = tok(body.text, return_tensors="pt", truncation=False)
            if encoded["input_ids"].shape[-1] > 512:
                return TextOut(speaker="UNCLEAR", time="UNCLEAR", cue="UNCERTAIN", modelVersion=manifest["modelVersion"])
            probabilities = model(**encoded).logits[0].softmax(dim=-1)
            score, label = probabilities.max(dim=0)
        if not math.isfinite(float(score)) or float(score) < float(manifest["minConfidence"]):
            return TextOut(speaker="UNCLEAR", time="UNCLEAR", cue="UNCERTAIN", modelVersion=manifest["modelVersion"])
        return TextOut(**manifest["labels"][int(label)], modelVersion=manifest["modelVersion"])
    except Exception:
        raise HTTPException(503, "Text analysis unavailable") from None


@APP.post("/internal/v1/emotion-analysis", response_model=EmotionOut, dependencies=[Depends(authorize)])
def emotion_analysis(body: TextIn):
    # Separate from text-analysis: emotion labels are not crisis signals.
    if os.getenv("KOBERT_EMOTION_ENABLED") != "1":
        raise HTTPException(503, "Demo emotion model not enabled")
    if body.source not in ("POST", "COMMENT"):
        raise HTTPException(422, "Unsupported source")
    try:
        from kobert_emotion import infer, MODEL_VERSION
        emotion, score = infer(body.text)
        return EmotionOut(emotion=emotion, score=score, modelVersion=MODEL_VERSION)
    except Exception:
        raise HTTPException(503, "Emotion analysis unavailable") from None


@APP.post("/internal/v1/drawing-analysis", response_model=DrawingOut, dependencies=[Depends(authorize)], openapi_extra={"requestBody":{"required":True,"content":{"image/png":{"schema":{"type":"string","format":"binary"}}}}})
async def drawing_analysis(request: Request, x_request_id: str = Header(min_length=1, max_length=64)):
    if request.headers.get("content-type") != "image/png":
        raise HTTPException(415, "PNG required")
    png = bytearray()
    async for chunk in request.stream():
        png.extend(chunk)
        if len(png) > 2_000_000:
            raise HTTPException(413, "Image too large")
    if not png.startswith(b"\x89PNG\r\n\x1a\n"):
        raise HTTPException(400, "Invalid PNG")
    if os.getenv("CLIP_ENABLED") == "1":
        with contextlib.suppress(Exception):
            return await run_in_threadpool(clip_result, bytes(png))
    return DrawingOut(classification="UNAVAILABLE", modelVersion="openai-CLIP-RN50", policyVersion=os.getenv("CLIP_POLICY_VERSION", "disabled"))


def conversation_provider() -> tuple[str, str] | None:
    endpoint = os.getenv("APPROVED_CONVERSATION_URL", "").strip()
    token = os.getenv("APPROVED_CONVERSATION_TOKEN", "").strip()
    if os.getenv("CONVERSATION_MODE") != "approved-provider" or os.getenv("PROVIDER_REVIEWED") != "1" or not token:
        return None
    try:
        url = urlsplit(endpoint)
        host = (url.hostname or "").rstrip(".")
        direct_google = host in {"googleapis.com", "google.com"} or host.endswith((".googleapis.com", ".google.com"))
        # This must be the school's reviewed adapter, not a direct Google API endpoint.
        if url.scheme != "https" or not host or direct_google or url.username is not None or url.password is not None or url.query or url.fragment:
            return None
        _ = url.port  # Reject invalid port syntax before treating it as configured.
    except ValueError:
        return None
    return endpoint, token


class ConversationStatus(BaseModel):
    configured: bool


@APP.get("/internal/v1/conversation/status", response_model=ConversationStatus, dependencies=[Depends(authorize)])
def conversation_status():
    # No network call to an external provider and no conversation content.
    return ConversationStatus(configured=conversation_provider() is not None)


@APP.post("/internal/v1/conversation", response_model=Reply | Handoff, dependencies=[Depends(authorize)])
def conversation(body: ConversationIn):
    # 실제 학생 서비스에는 Gemini 경로를 사용하지 않는다. 심사된 전용 어댑터만 연결한다.
    provider = conversation_provider()
    if provider is None:
        raise HTTPException(503, "No reviewed provider configured")
    endpoint, token = provider
    try:
        data = {"system": SYSTEM, "mode": body.mode, "messages": [m.model_dump() for m in body.messages]}
        req = urllib.request.Request(endpoint, data=json.dumps(data, ensure_ascii=False).encode(), headers={"Content-Type":"application/json", "Authorization":"Bearer "+token})
        # 비밀 값이 든 요청이 리디렉션을 따라가지 못하게 한다.
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args, **kwargs):
                return None
        with urllib.request.build_opener(NoRedirect()).open(req, timeout=3) as response:
            raw = response.read(16001)
        if len(raw) > 16000:
            raise ValueError("Response too large")
        res = RESULT.validate_json(raw)
        if isinstance(res, Reply) and res.type != ("REPLY" if body.mode == "CHAT" else "SUMMARY"):
            raise ValueError("mode mismatch")
        return res
    except Exception:
        raise HTTPException(503, "Conversation unavailable") from None


if __name__ == "__main__":
    import uvicorn
    if os.getenv("KOBERT_EMOTION_ENABLED") == "1":
        try:
            from kobert_emotion import backend
            backend()
        except Exception:
            print("KoBERT emotion model unavailable; run kobert_emotion.py first.")
    uvicorn.run(APP, host="127.0.0.1", port=8001, access_log=False)
