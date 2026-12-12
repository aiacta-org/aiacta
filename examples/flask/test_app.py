import hashlib
import hmac
import json
import time

import pytest

from app import HeaderConflict, InMemoryIdempotencyStore, create_app

SECRET = "test-webhook-secret"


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
        "AIACTA-Webhook-Timestamp": timestamp,
        "AIACTA-Webhook-Signature": f"sha256={digest}",
        "Content-Type": "application/json",
    }


@pytest.fixture
def received():
    return []


@pytest.fixture
def store():
    return InMemoryIdempotencyStore()


@pytest.fixture
def client(store, received):
    async def on_event(event):
        received.append(event)

    app = create_app(
        {
            "TESTING": True,
            "WEBHOOK_SECRET": SECRET,
            "AIACTA_STORE": store,
            "AIACTA_ON_EVENT": on_event,
            "AIACTA_DEFER": False,
        }
    )
    return app.test_client()


def test_valid_signature_is_accepted_and_processed(client, received):
    event = make_event()
    body = json.dumps(event).encode()

    response = client.post(
        "/webhooks/ai-citations", data=body, headers=signed_headers(body)
    )

    assert response.status_code == 200
    assert response.get_json() == {"status": "accepted"}
    assert [e["idempotency_key"] for e in received] == ["idem_test_1"]


def test_duplicate_event_is_processed_once(client, received):
    event = make_event()
    body = json.dumps(event).encode()
    headers = signed_headers(body)

    first = client.post("/webhooks/ai-citations", data=body, headers=headers)
    second = client.post("/webhooks/ai-citations", data=body, headers=headers)

    assert first.status_code == 200
    assert second.status_code == 200
    assert len(received) == 1


def test_batch_is_processed_with_idempotency(client, received):
    batch = {
        "batch_id": "batch_test_1",
        "events": [make_event("idem_a"), make_event("idem_b")],
    }
    body = json.dumps(batch).encode()

    client.post("/webhooks/ai-citations", data=body, headers=signed_headers(body))
    client.post("/webhooks/ai-citations", data=body, headers=signed_headers(body))

    assert [e["idempotency_key"] for e in received] == ["idem_a", "idem_b"]


def test_tampered_body_is_rejected(client, received):
    body = json.dumps(make_event()).encode()
    headers = signed_headers(body)

    response = client.post(
        "/webhooks/ai-citations", data=body + b" ", headers=headers
    )

    assert response.status_code == 401
    assert received == []


def test_missing_signature_returns_400_not_500(client):
    body = json.dumps(make_event()).encode()
    headers = {
        "AIACTA-Webhook-Timestamp": str(int(time.time())),
        "Content-Type": "application/json",
    }

    response = client.post("/webhooks/ai-citations", data=body, headers=headers)

    assert response.status_code == 400


def test_missing_timestamp_returns_400_not_500(client):
    body = json.dumps(make_event()).encode()
    headers = signed_headers(body)
    del headers["AIACTA-Webhook-Timestamp"]

    response = client.post("/webhooks/ai-citations", data=body, headers=headers)

    assert response.status_code == 400


def test_non_numeric_timestamp_returns_400_not_500(client):
    body = json.dumps(make_event()).encode()

    response = client.post(
        "/webhooks/ai-citations",
        data=body,
        headers=signed_headers(body, timestamp="not-a-timestamp"),
    )

    assert response.status_code == 400


def test_stale_timestamp_returns_400(client):
    body = json.dumps(make_event()).encode()
    old = str(int(time.time()) - 400)

    response = client.post(
        "/webhooks/ai-citations", data=body, headers=signed_headers(body, timestamp=old)
    )

    assert response.status_code == 400


def test_non_ascii_signature_returns_400_not_500(client):
    body = json.dumps(make_event()).encode()
    headers = signed_headers(body)
    headers["AIACTA-Webhook-Signature"] = "sha256=\u00e9"

    response = client.post("/webhooks/ai-citations", data=body, headers=headers)

    assert response.status_code == 400


def test_legacy_header_is_accepted(client, received):
    body = json.dumps(make_event()).encode()
    headers = signed_headers(body)
    headers["X-AIACTA-Webhook-Timestamp"] = headers.pop(
        "AIACTA-Webhook-Timestamp"
    )
    headers["X-AIACTA-Webhook-Signature"] = headers.pop(
        "AIACTA-Webhook-Signature"
    )

    response = client.post("/webhooks/ai-citations", data=body, headers=headers)

    assert response.status_code == 200
    assert len(received) == 1


def test_conflicting_legacy_header_is_rejected(client):
    body = json.dumps(make_event()).encode()
    headers = signed_headers(body)
    headers["X-AIACTA-Webhook-Timestamp"] = "123"

    response = client.post("/webhooks/ai-citations", data=body, headers=headers)

    assert response.status_code == 400


def test_header_conflict_helper():
    with pytest.raises(HeaderConflict):
        from app import read_webhook_header

        read_webhook_header(
            {
                "AIACTA-Webhook-Timestamp": "1",
                "X-AIACTA-Webhook-Timestamp": "2",
            },
            "Webhook-Timestamp",
        )
