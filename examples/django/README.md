# Django citation-webhook receiver

A minimal [Django](https://www.djangoproject.com/) endpoint that accepts signed
AIACTA citation events (Proposal 2, §3.4) and demonstrates the delivery
contract in §3.5: verify the signature on the raw body, acknowledge within
10 seconds, then process the event asynchronously with idempotency.

## Run it

```bash
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt

# When developing inside this repository, use the local Python SDK:
# pip install -e ../../packages/ai-citation-sdk/src/python

export AIACTA_WEBHOOK_SECRET="the-secret-from-your-provider-portal"
python manage.py runserver 3000
```

Register `https://yourdomain.com/webhooks/ai-citations` as your
`Citation-Webhook` in the provider's Publisher Portal.

## How the handler works

1. Reads `request.body` — the **raw bytes** — because HMAC verification must
   not use re-serialised JSON.
2. Reads `AIACTA-Webhook-Timestamp` and `AIACTA-Webhook-Signature`. The
   deprecated `X-AIACTA-*` aliases are accepted when the canonical headers are
   absent, and a request with conflicting values is rejected (see
   [`docs/headers.md`](../../docs/headers.md)).
3. Calls `verify_webhook_signature(raw_body, timestamp, signature, secret)`.
   Bad timestamps, missing headers and other malformed input become `400`
   responses. This works around issue #197, where the Python verifier raises
   `ValueError` / `TypeError` / `AttributeError` instead of returning `False`;
   malformed requests never become HTTP 500s.
4. Returns `200 {"status": "accepted"}` before processing. The event is handled
   in a daemon thread so the provider's 10-second timeout is never hit.
5. Uses the SDK's `process_event` with an idempotency store, so redelivery of
   the same `idempotency_key` (or a batch containing duplicates) is skipped.

The `InMemoryIdempotencyStore` is only a demo. In production replace it with
Redis, your database, or another durable store and use a real job queue
(Celery, RQ, Cloud Tasks, …) instead of a thread. The view is intentionally
`csrf_exempt` because AI providers cannot supply a CSRF token; the HMAC
signature is the authentication mechanism.

## Configuration

| Setting | Environment variable | Default |
|---------|----------------------|---------|
| HMAC secret | `AIACTA_WEBHOOK_SECRET` (or `WEBHOOK_SECRET`) | empty |
| Idempotency store | `AIACTA_STORE` | `InMemoryIdempotencyStore` |
| Event handler | `AIACTA_ON_EVENT` | logs the citation |
| Defer processing | `AIACTA_DEFER` | `True` |

Set these in `aiacta_example/settings.py` or override them in your project's
settings. `AIACTA_DEFER=False` makes processing synchronous, which is useful in
tests.

## Tests

```bash
# From the repository root:
python -m pytest examples/django -v

# Or with Django's runner, from examples/django:
cd examples/django
python manage.py test
```

The tests cover valid signatures, tampered bodies, duplicate events, batches,
missing / stale / non-numeric timestamps, non-ASCII signatures, legacy header
fallback and conflicting headers.
