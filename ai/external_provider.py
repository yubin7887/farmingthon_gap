"""Server-only connection to a school-approved, multimodal chat-completions deployment."""
import base64
import json
import os
import urllib.request
from urllib.parse import urlsplit


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def configuration():
    if os.getenv('PROVIDER_REVIEWED') != '1':
        return None
    endpoint = os.getenv('AI_PROVIDER_CHAT_COMPLETIONS_URL', '').strip()
    key = os.getenv('AI_PROVIDER_API_KEY', '').strip()
    model = os.getenv('AI_PROVIDER_MODEL', '').strip()
    try:
        parsed = urlsplit(endpoint)
        host = (parsed.hostname or '').lower().rstrip('.')
        _ = parsed.port
        if (parsed.scheme != 'https' or not host or host in ('googleapis.com', 'google.com')
                or host.endswith(('.googleapis.com', '.google.com')) or parsed.username is not None
                or parsed.password is not None or parsed.query or parsed.fragment):
            return None
    except ValueError:
        return None
    return (endpoint, key, model) if key and model else None


def generate(config, system, data, png=None):
    endpoint, key, model = config
    text = json.dumps(data, ensure_ascii=False)
    content = text if png is None else [
        {'type': 'text', 'text': text},
        {'type': 'image_url', 'image_url': {'url': 'data:image/png;base64,' + base64.b64encode(png).decode('ascii')}},
    ]
    payload = {'model': model, 'messages': [{'role': 'system', 'content': system}, {'role': 'user', 'content': content}],
               'response_format': {'type': 'json_object'}, 'max_completion_tokens': 900}
    req = urllib.request.Request(endpoint, data=json.dumps(payload, ensure_ascii=False).encode(),
                                 headers={'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key})
    with urllib.request.build_opener(NoRedirect()).open(req, timeout=15) as response:
        raw = response.read(64001)
    if len(raw) > 64000:
        raise ValueError('Response too large')
    choice = json.loads(raw)['choices'][0]
    if choice.get('finish_reason') != 'stop':
        raise ValueError('Incomplete response')
    return choice['message']['content']
