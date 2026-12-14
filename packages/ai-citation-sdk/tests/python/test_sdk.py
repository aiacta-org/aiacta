import hashlib
import hmac
import json
import os
import sys
import time
import unittest

SDK_PYTHON_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../src/python'))
VECTORS_PATH = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../../shared/test-vectors.json'))
sys.path.insert(0, SDK_PYTHON_DIR)

from aiacta import verify_webhook_signature, process_event  # noqa: E402


class TestSharedVectors(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with open(VECTORS_PATH, 'r', encoding='utf-8') as f:
            cls.vectors = json.load(f)

    def _sign(self, ts: str, payload: str, secret: str) -> str:
        digest = hmac.new(secret.encode(), f'{ts}.{payload}'.encode(), hashlib.sha256).hexdigest()
        return f'sha256={digest}'

    def test_valid_signature(self):
        vec = self.vectors['webhook_signature']
        ts = str(int(time.time()))
        sig = self._sign(ts, vec['payload'], vec['secret'])
        self.assertTrue(verify_webhook_signature(vec['payload'].encode(), ts, sig, vec['secret']))

    def test_vector_cases(self):
        vec = self.vectors['webhook_signature']
        ts = str(int(time.time()))
        for case in vec['cases']:
            sec = case.get('secret', vec['secret'])
            sig = case.get('sig_header', self._sign(ts, vec['payload'], sec or 'fallback'))
            if case.get('expected_error'):
                with self.assertRaises(ValueError):
                    verify_webhook_signature(vec['payload'].encode(), ts, sig, sec)
            else:
                self.assertEqual(
                    verify_webhook_signature(vec['payload'].encode(), ts, sig, sec),
                    case['expected_valid'],
                    msg=case['name'],
                )

    def test_process_event_idempotency(self):
        seen = set()
        handled = []
        event = {'idempotency_key': 'k1', 'citation': {'url': 'https://example.com'}}
        process_event(event, lambda k: k in seen, lambda k: seen.add(k), lambda e: handled.append(e))
        process_event(event, lambda k: k in seen, lambda k: seen.add(k), lambda e: handled.append(e))
        self.assertEqual(len(handled), 1)


if __name__ == '__main__':
    unittest.main()
