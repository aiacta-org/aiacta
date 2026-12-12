"""Django view that receives AIACTA citation webhooks.

Implements Proposal 2, §3.4 (signature verification / idempotency) and §3.5
(acknowledge within 10 seconds, process afterwards). See README.md for setup.

``verify_webhook_signature`` can raise on malformed input until issue #197 is
fixed, so the view catches ``ValueError``, ``TypeError`` and
``AttributeError`` and returns a 4xx response instead of an HTTP 500.
"""

from __future__ import annotations

import json
import logging
import os
import threading

from django.conf import settings
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from aiacta import verify_webhook_signature

from .receiver import (
    HeaderConflict,
    InMemoryIdempotencyStore,
    process_payload,
    read_webhook_header,
)

logger = logging.getLogger(__name__)

default_store = InMemoryIdempotencyStore()

# Serialise processing so two rapid redeliveries cannot both pass the
# idempotency check. A real deployment should use a job queue instead.
_processing_lock = threading.Lock()


async def default_on_event(event: dict) -> None:
    """Replace this with your analytics/database write."""
    logger.info(
        "[aiacta] citation received: %s %s",
        event.get("provider"),
        event.get("citation", {}).get("url"),
    )


def _setting(name: str, default):
    return getattr(settings, name, default)


def _secret() -> str:
    return (
        _setting("AIACTA_WEBHOOK_SECRET", None)
        or _setting("WEBHOOK_SECRET", None)
        or os.environ.get("AIACTA_WEBHOOK_SECRET")
        or os.environ.get("WEBHOOK_SECRET", "")
    )


def _dispatch(payload: dict) -> None:
    try:
        with _processing_lock:
            process_payload(
                payload,
                _setting("AIACTA_STORE", default_store),
                _setting("AIACTA_ON_EVENT", default_on_event),
            )
    except Exception:  # pragma: no cover - example logging path
        logger.exception("[aiacta] failed to process citation event")


@csrf_exempt
@require_POST
def citation_webhook(request):
    raw_body = request.body

    try:
        timestamp = read_webhook_header(request.headers, "Webhook-Timestamp")
        signature = read_webhook_header(request.headers, "Webhook-Signature")
    except HeaderConflict as exc:
        return JsonResponse({"error": str(exc)}, status=400)

    if not timestamp or not signature:
        return JsonResponse({"error": "Missing AIACTA webhook headers"}, status=400)

    # §3.4: HMAC-SHA256 over "<timestamp>.<raw body>".
    try:
        valid = verify_webhook_signature(raw_body, timestamp, signature, _secret())
    except (ValueError, TypeError, AttributeError) as exc:
        # Issue #197: the Python verifier may raise on malformed input.
        return JsonResponse({"error": str(exc)}, status=400)

    if not valid:
        return JsonResponse({"error": "Invalid signature"}, status=401)

    try:
        payload = json.loads(raw_body)
    except (ValueError, UnicodeDecodeError):
        return JsonResponse({"error": "Invalid JSON body"}, status=400)

    # §3.5: acknowledge immediately, then process in the background.
    if _setting("AIACTA_DEFER", True):
        threading.Thread(target=_dispatch, args=(payload,), daemon=True).start()
    else:
        _dispatch(payload)

    return JsonResponse({"status": "accepted"}, status=200)


# Friendly aliases for projects that prefer a shorter name in urls.py.
webhook = citation_webhook
receive_citation = citation_webhook
