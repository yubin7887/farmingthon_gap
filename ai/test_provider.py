import io
import json
import os
import unittest
from unittest.mock import patch
from fastapi import HTTPException
from app import ConversationIn, conversation, conversation_status

CONFIG = {'AI_PROVIDER_CHAT_COMPLETIONS_URL': 'https://provider.example/v1/chat/completions',
          'AI_PROVIDER_MODEL': 'example-vision', 'AI_PROVIDER_API_KEY': 'synthetic-key'}
BODY = ConversationIn(requestId='synthetic', mode='CHAT', messages=[{'role': 'user', 'text': '합성 테스트'}])


class ProviderTests(unittest.TestCase):
    def test_incomplete_configuration_has_no_network_call(self):
        with patch.dict(os.environ, {'AI_PROVIDER_API_KEY': 'synthetic-key'}, clear=True), patch('urllib.request.build_opener') as opener:
            self.assertFalse(conversation_status().configured)
            with self.assertRaises(HTTPException):
                conversation(BODY)
            opener.assert_not_called()

    def test_configured_provider_gets_json_and_bearer(self):
        response = {'choices': [{'finish_reason': 'stop', 'message': {'content': '{"type":"REPLY","text":"예시"}'}}]}
        with patch.dict(os.environ, CONFIG, clear=True), patch('urllib.request.build_opener') as opener:
            self.assertTrue(conversation_status().configured)
            opener.return_value.open.return_value = io.BytesIO(json.dumps(response).encode())
            self.assertEqual(conversation(BODY).type, 'REPLY')
            req = opener.return_value.open.call_args.args[0]
            self.assertEqual(req.get_header('Authorization'), 'Bearer synthetic-key')
            self.assertEqual(json.loads(req.data)['model'], 'example-vision')
