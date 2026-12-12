import hashlib
import hmac
import json
import time

from django.test import Client, SimpleTestCase, override_settings

from .receiver import HeaderConflict, InMemoryIdempotencyStore, read_webhook_header

SECRET = "test-webhook-secret"
URL = "/webhooks/ai-citations"


def make_event(key="idem_test_1"):
    return {
        "schema_version": "1.0",
        "provider": "example-provider",
        "event_type": "citation.generated",
        "event_id": "evt_test_1",
        "idempotency_key": key,
        "timestamp": "2026-03-24T09:14:00Z",
        "citation": {
            "url": "https://publisher.example/article",
            "citation_type": "factual_source",
        },
        "attribution": {"display_type": "inline_link", "user_interface": "chat"},
    }


def signed_headers(body: bytes, secret=SECRET, timestamp=None):
    timestamp = timestamp or str(int(time.time()))
    digest = hmac.new(
        secret.encode(), f"{timestamp}.".encode() + body, hashlib.sha256
    ).hexdigest()
    return {
        "HTTP_AIACTA_WEBHOOK_TIMESTAMP": timestamp,
        "HTTP_AIACTA_WEBHOOK_SIGNATURE": f"sha256={digest}",
        "CONTENT_TYPE": "application/json",
    }


class CitationWebhookTests(SimpleTestCase):
    def setUp(self):
        self.store = InMemoryIdempotencyStore()
        self.received = []

        async def on_event(event):
            self.received.append(event)

        self.override = override_settings(
            AIACTA_WEBHOOK_SECRET=SECRET,
            AIACTA_STORE=self.store,
            AIACTA_ON_EVENT=on_event,
            AIACTA_DEFER=False,
        )
        self.override.enable()
        self.addCleanup(self.override.disable)
        self.client = Client()

    def post(self, body, headers):
        return self.client.post(URL, data=body, content_type="application/json", **headers)

    def test_valid_signature_is_accepted_and_processed(self):
        event = make_event()
        body = json.dumps(event).encode()

        response = self.post(body, signed_headers(body))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "accepted"})
        self.assertEqual(
            [e["idempotency_key"] for e in self.received], ["idem_test_1"]
        )

    def test_duplicate_event_is_processed_once(self):
        body = json.dumps(make_event()).encode()
        headers = signed_headers(body)

        self.assertEqual(self.post(body, headers).status_code, 200)
        self.assertEqual(self.post(body, headers).status_code, 200)
        self.assertEqual(len(self.received), 1)

    def test_batch_is_processed_with_idempotency(self):
        batch = {
            "batch_id": "batch_test_1",
            "events": [make_event("idem_a"), make_event("idem_b")],
        }
        body = json.dumps(batch).encode()

        self.post(body, signed_headers(body))
        self.post(body, signed_headers(body))

        self.assertEqual(
            [e["idempotency_key"] for e in self.received], ["idem_a", "idem_b"]
        )

    def test_tampered_body_is_rejected(self):
        body = json.dumps(make_event()).encode()

        response = self.post(body + b" ", signed_headers(body))

        self.assertEqual(response.status_code, 401)
        self.assertEqual(self.received, [])

    def test_missing_signature_returns_400_not_500(self):
        body = json.dumps(make_event()).encode()
        headers = signed_headers(body)
        del headers["HTTP_AIACTA_WEBHOOK_SIGNATURE"]

        response = self.post(body, headers)

        self.assertEqual(response.status_code, 400)

    def test_missing_timestamp_returns_400_not_500(self):
        body = json.dumps(make_event()).encode()
        headers = signed_headers(body)
        del headers["HTTP_AIACTA_WEBHOOK_TIMESTAMP"]

        response = self.post(body, headers)

        self.assertEqual(response.status_code, 400)

    def test_non_numeric_timestamp_returns_400_not_500(self):
        body = json.dumps(make_event()).encode()

        response = self.post(body, signed_headers(body, timestamp="not-a-timestamp"))

        self.assertEqual(response.status_code, 400)

    def test_stale_timestamp_returns_400(self):
        body = json.dumps(make_event()).encode()
        old = str(int(time.time()) - 400)

        response = self.post(body, signed_headers(body, timestamp=old))

        self.assertEqual(response.status_code, 400)

    def test_non_ascii_signature_returns_400_not_500(self):
        body = json.dumps(make_event()).encode()
        headers = signed_headers(body)
        headers["HTTP_AIACTA_WEBHOOK_SIGNATURE"] = "sha256=\u00e9"

        response = self.post(body, headers)

        self.assertEqual(response.status_code, 400)

    def test_legacy_header_is_accepted(self):
        body = json.dumps(make_event()).encode()
        headers = signed_headers(body)
        headers["HTTP_X_AIACTA_WEBHOOK_TIMESTAMP"] = headers.pop(
            "HTTP_AIACTA_WEBHOOK_TIMESTAMP"
        )
        headers["HTTP_X_AIACTA_WEBHOOK_SIGNATURE"] = headers.pop(
            "HTTP_AIACTA_WEBHOOK_SIGNATURE"
        )

        response = self.post(body, headers)

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(self.received), 1)

    def test_conflicting_legacy_header_is_rejected(self):
        body = json.dumps(make_event()).encode()
        headers = signed_headers(body)
        headers["HTTP_X_AIACTA_WEBHOOK_TIMESTAMP"] = "123"

        response = self.post(body, headers)

        self.assertEqual(response.status_code, 400)

    def test_header_conflict_helper(self):
        with self.assertRaises(HeaderConflict):
            read_webhook_header(
                {
                    "AIACTA-Webhook-Timestamp": "1",
                    "X-AIACTA-Webhook-Timestamp": "2",
                },
                "Webhook-Timestamp",
            )
