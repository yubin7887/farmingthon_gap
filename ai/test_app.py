import json
import os
import tempfile
import unittest
from unittest.mock import patch, Mock
from fastapi import HTTPException
from kobert_emotion import prediction, encode, MODEL_VERSION
from app import APP, classify_clip, emotion_analysis, text_analysis, TextIn


class Rules(unittest.TestCase):
    def test_clip_boundaries(self):
        self.assertEqual(classify_clip(.33,.25), "DISTRESS_SCENE")
        self.assertEqual(classify_clip(.30,.28), "UNCERTAIN")
        self.assertEqual(classify_clip(.26,.18), "UNCERTAIN")
        self.assertEqual(classify_clip(.28,.30), "NO_CUE")
        self.assertEqual(classify_clip(.28,.28), "UNCERTAIN")
        self.assertEqual(classify_clip(float('nan'),.30), "UNAVAILABLE")

    def test_openapi(self):
        schema = APP.openapi()
        self.assertIn('/internal/v1/conversation/status', schema['paths'])
        self.assertEqual(len(schema['paths']), 5)
        self.assertIn('image/png', schema['paths']['/internal/v1/drawing-analysis']['post']['requestBody']['content'])

class Emotion(unittest.TestCase):
    def test_prediction(self):
        self.assertEqual(prediction([.8,.04,.04,.04,.04,.04]), ("기쁨", .8))
        self.assertEqual(prediction([.2,.2,.2,.2,.1,.1]), ("UNCERTAIN", None))
        with self.assertRaises(ValueError):
            prediction([float("nan")]*6)

    def test_encode_uses_checkpoint_vocabulary(self):
        tok = Mock()
        vocab = {"[CLS]": 2, "[SEP]": 3, "[UNK]": 0, "테스트": 5}
        tok.tokenize.return_value = ["테스트", "unknown"]
        self.assertEqual(encode(tok, vocab, "synthetic"), [2, 5, 0, 3])
        tok.tokenize.return_value = ["테스트"] * 255
        self.assertIsNone(encode(tok, vocab, "synthetic"))

    def test_demo_endpoint_and_risk_separation(self):
        body = TextIn(requestId="synthetic", source="POST", text="오늘 정말 기뻐요")
        with patch.dict(os.environ, {"KOBERT_EMOTION_ENABLED": "0", "KOBERT_APPROVED_HEAD": ""}), patch("kobert_emotion.infer") as infer:
            with self.assertRaises(HTTPException) as e:
                emotion_analysis(body)
            self.assertEqual(e.exception.status_code, 503)
            infer.assert_not_called()
        with patch.dict(os.environ, {"KOBERT_EMOTION_ENABLED": "1", "KOBERT_APPROVED_HEAD": ""}), patch("kobert_emotion.infer", return_value=("기쁨", .9)) as infer:
            self.assertEqual(emotion_analysis(body).model_dump(), {"emotion": "기쁨", "score": .9, "modelVersion": MODEL_VERSION})
            with self.assertRaises(HTTPException) as e:
                emotion_analysis(body.model_copy(update={"source": "PRIVATE_NOTE"}))
            self.assertEqual(e.exception.status_code, 422)
            with self.assertRaises(HTTPException) as e:
                text_analysis(body)
            self.assertEqual(e.exception.status_code, 503)
            infer.assert_called_once_with(body.text)
            infer.side_effect = RuntimeError("private content")
            with self.assertRaises(HTTPException) as e:
                emotion_analysis(body)
            self.assertEqual(e.exception.detail, "Emotion analysis unavailable")


if __name__ == '__main__':
    unittest.main()
