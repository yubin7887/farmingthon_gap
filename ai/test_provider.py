import io
import json
import os
import unittest
from unittest.mock import patch
from fastapi import HTTPException
from app import ConversationIn, conversation, conversation_provider, conversation_status
from eval_gemini_synthetic import case_request, result_from_envelope

APPROVED = {"CONVERSATION_MODE": "approved-provider", "PROVIDER_REVIEWED": "1", "APPROVED_CONVERSATION_URL": "https://reviewed.example/v1/chat", "APPROVED_CONVERSATION_TOKEN": "fictional-adapter-token"}
BODY = ConversationIn(requestId="synthetic", mode="CHAT", messages=[{"role": "user", "text": "합성 테스트"}])


class ProviderTests(unittest.TestCase):
    def test_gemini_key_and_direct_google_are_not_approved_adapters(self):
        with patch.dict(os.environ, {"GEMINI_API_KEY": "fictional-key"}, clear=True):
            self.assertFalse(conversation_status().configured)
        for url in ("https://generativelanguage.googleapis.com/v1beta/models", "https://generativelanguage.googleapis.com./", "http://reviewed.example", "https://reviewed.example/?key=test"):
            with patch.dict(os.environ, {**APPROVED, "APPROVED_CONVERSATION_URL": url}, clear=True):
                self.assertIsNone(conversation_provider())
                with patch("urllib.request.build_opener") as opener, self.assertRaises(HTTPException) as exc:
                    conversation(BODY)
                opener.assert_not_called()
                self.assertEqual(exc.exception.status_code, 503)

    def test_approved_adapter_receives_bearer_and_structured_request(self):
        with patch.dict(os.environ, APPROVED, clear=True), patch("urllib.request.build_opener") as opener:
            self.assertTrue(conversation_status().configured)
            opener.assert_not_called()
            opener.return_value.open.return_value = io.BytesIO(b'{"type":"REPLY","text":"synthetic reply"}')
            self.assertEqual(conversation(BODY).type, "REPLY")
            req = opener.return_value.open.call_args.args[0]
            self.assertEqual(req.get_header("Authorization"), "Bearer fictional-adapter-token")
            self.assertEqual(json.loads(req.data)["messages"][0]["text"], "합성 테스트")

    def test_gemini_response_ignores_thought_parts(self):
        envelope = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"thought": True, "text": "ignore"}, {"text": '{"type":"REPLY","text":"demo"}'}]}}]}
        self.assertEqual(result_from_envelope(envelope).text, "demo")
        envelope["candidates"][0]["finishReason"] = "SAFETY"
        with self.assertRaises(ValueError):
            result_from_envelope(envelope)
        req = case_request("gemini-3.6-flash", "synthetic-key", "CHAT", "합성 문장")
        self.assertNotIn("synthetic-key", req.full_url)
        self.assertEqual(req.get_header("X-goog-api-key"), "synthetic-key")
        self.assertEqual(json.loads(req.data)["generationConfig"]["responseMimeType"], "application/json")
