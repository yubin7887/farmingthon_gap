import json
import os
import socket
import subprocess
import sys
import time
import unittest
import urllib.error
import urllib.request

TEST_TOKEN = "synthetic-test-token-only-0123456789"


class HttpContract(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        clean = {name: value for name, value in os.environ.items() if name not in {"KOBERT_APPROVED_HEAD", "KOBERT_EMOTION_ENABLED", "CLIP_ENABLED", "CONVERSATION_MODE", "APPROVED_CONVERSATION_URL", "PROVIDER_REVIEWED", "APPROVED_CONVERSATION_TOKEN"}}
        cls.app = subprocess.Popen([sys.executable, "-m", "uvicorn", "app:APP", "--host", "127.0.0.1", "--port", str(port), "--no-access-log"], env={**clean, "AI_TOKEN":TEST_TOKEN, "GEMINI_API_KEY":"not-a-real-key-test-only"}, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        cls.addClassCleanup(cls.stop)
        cls.url = f"http://127.0.0.1:{port}"
        for _ in range(100):
            try:
                cls.request("GET", "/openapi.json")
                return
            except OSError:
                assert cls.app.poll() is None
                time.sleep(.05)
        raise RuntimeError("FastAPI did not start")

    @classmethod
    def stop(cls):
        cls.app.terminate()
        cls.app.wait(timeout=8)

    @classmethod
    def request(cls, method, path, data=None, headers=None):
        req = urllib.request.Request(cls.url + path, data=data, headers=headers or {}, method=method)
        try:
            response = urllib.request.urlopen(req, timeout=3)
        except urllib.error.HTTPError as err:
            response = err
        with response:
            return response.code, json.loads(response.read())

    def test_provider_is_not_used_when_unconfigured(self):
        path = "/internal/v1/conversation"
        payload = json.dumps({"requestId":"synthetic", "mode":"CHAT", "messages":[{"role":"user", "text":"테스트"}]}).encode()
        self.assertEqual(self.request("POST", path, payload, {"Content-Type":"application/json"})[0], 401)
        self.assertEqual(self.request("POST", path, payload, {"Content-Type":"application/json", "Authorization":f"Bearer {TEST_TOKEN}"})[0], 503)

    def test_gemini_key_alone_never_enables_student_chat(self):
        path = "/internal/v1/conversation/status"
        self.assertEqual(self.request("GET", path)[0], 401)
        self.assertEqual(self.request("GET", path, headers={"Authorization":f"Bearer {TEST_TOKEN}"}), (200, {"configured":False}))

    def test_emotion_disabled_and_authenticated(self):
        path = "/internal/v1/emotion-analysis"
        payload = json.dumps({"requestId":"synthetic", "source":"POST", "text":"테스트"}).encode()
        self.assertEqual(self.request("POST", path, payload, {"Content-Type":"application/json"})[0], 401)
        self.assertEqual(self.request("POST", path, payload, {"Content-Type":"application/json", "Authorization":f"Bearer {TEST_TOKEN}"})[0], 503)

    def test_validation_does_not_echo_input(self):
        headers = {"Content-Type":"application/json", "Authorization":f"Bearer {TEST_TOKEN}"}
        self.assertEqual(self.request("POST", "/internal/v1/text-analysis", b'{"text":"synthetic private sample"}', headers), (422, {"detail":"Invalid input"}))
        self.assertEqual(self.request("GET", "/openapi.json")[0], 404)


if __name__ == "__main__":
    unittest.main()
