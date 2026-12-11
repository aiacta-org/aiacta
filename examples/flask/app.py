"""Flask receiver for AIACTA citation webhooks.

Implements Proposal 2, §3.4 (signature verification / idempotency) and §3.5
(acknowledge within 10 seconds, process afterwards). See README.md for setup.

The handler deliberately catches ``ValueError``, ``TypeError`` and
``AttributeError`` around ``verify_webhook_signature``: until issue #197 is
fixed, the Python SDK can raise on missing or malformed headers instead of
returning ``False``. A malformed request must become a 4xx response, never a
500.
"""

from __future__ import annotations

import asyncio
import json
import os
import threading

from flask import Flask, jsonify, request

from aiacta import process_event, verify_webhook_signature

CANONICAL_PREFIX = "AIACTA-"
LEGACY_PREFIX = "X-AIACTA-"


class HeaderConflict(ValueError):
    """Raised when canonical and legacy AIACTA headers disagree."""


class InMemoryIdempotencyStore:
    """Tiny store for the example. Use Redis or your database in production."""

    def __init__(self) -> None:
        self._keys: set[str] = set()
        self._lock = threading.Lock()

    async def exists(self, key: str) -> bool:
        with self._lock:
            return key in self._keys

    async def set(self, key: str, value: bool = True) -> None:
        with self._lock:
            self._keys.add(key)

    def reset(self) -> None:
        with self._lock:
            self._keys.clear()


def read_webhook_header(headers, name: str):
    """Read an ``AIACTA-*`` header, accepting the legacy ``X-AIACTA-*`` alias.

    Mirrors docs/headers.md: canonical wins, and mixed values are rejected.
    """
    canonical = headers.get(f"{CANONICAL_PREFIX}{name}")
    legacy = headers.get(f"{LEGACY_PREFIX}{name}")
    if canonical is not None and legacy is not None and canonical != legacy:
        raise HeaderConflict(
            f"Conflicting AIACTA-{name} and X-AIACTA-{name} headers"
        )
    return canonical if canonical is not None else legacy


async def default_on_event(event: dict) -> None:
    """Replace this with your analytics/database write."""
    print(
        "[aiacta] citation received:",
        event.get("provider"),
        event.get("citation", {}).get("url"),
    )


def _process(payload: dict, store, on_event) -> None:
    asyncio.run(
        process_event(
            payload,
            is_processed=store.exists,
            mark_processed=store.set,
            on_event=on_event,
        )
    )


def create_app(config: dict | None = None) -> Flask:
    secret = (
        os.environ.get("AIACTA_WEBHOOK_SECRET")
        or os.environ.get("WEBHOOK_SECRET", "")
    )
    app = Flask(__name__)
    app.config.from_mapping(
        AIACTA_WEBHOOK_SECRET=secret,
        WEBHOOK_SECRET=secret,
        AIACTA_STORE=InMemoryIdempotencyStore(),
        AIACTA_ON_EVENT=default_on_event,
        AIACTA_DEFER=True,
    )
    if config:
        app.config.update(config)

    def secret():
        return (
            app.config.get("AIACTA_WEBHOOK_SECRET")
            or app.config.get("WEBHOOK_SECRET", "")
        )

    # Serialise processing so two rapid redeliveries cannot both pass the
    # idempotency check. A real deployment should use a job queue instead.
    processing_lock = threading.Lock()

    def dispatch(payload: dict) -> None:
        try:
            with processing_lock:
                _process(
                    payload,
                    app.config["AIACTA_STORE"],
                    app.config["AIACTA_ON_EVENT"],
                )
        except Exception:  # pragma: no cover - example logging path
            app.logger.exception("[aiacta] failed to process citation event")

    @app.post("/webhooks/ai-citations", strict_slashes=False)
    def receive_citation():
        raw_body = request.get_data(cache=True)

        try:
            timestamp = read_webhook_header(request.headers, "Webhook-Timestamp")
            signature = read_webhook_header(request.headers, "Webhook-Signature")
        except HeaderConflict as exc:
            return jsonify({"error": str(exc)}), 400

        if not timestamp or not signature:
            return jsonify({"error": "Missing AIACTA webhook headers"}), 400

        # §3.4: HMAC-SHA256 over "<timestamp>.<raw body>".
        try:
            valid = verify_webhook_signature(
                raw_body, timestamp, signature, secret()
            )
        except (ValueError, TypeError, AttributeError) as exc:
            # Issue #197: the Python verifier may raise on malformed input.
            return jsonify({"error": str(exc)}), 400

        if not valid:
            return jsonify({"error": "Invalid signature"}), 401

        try:
            payload = json.loads(raw_body)
        except (ValueError, UnicodeDecodeError):
            return jsonify({"error": "Invalid JSON body"}), 400

        # §3.5: acknowledge immediately, then process in the background.
        if app.config["AIACTA_DEFER"]:
            threading.Thread(target=dispatch, args=(payload,), daemon=True).start()
        else:
            dispatch(payload)

        return jsonify({"status": "accepted"}), 200

    return app


app = create_app()

if __name__ == "__main__":  # pragma: no cover
    app.run(port=int(os.environ.get("PORT", "3000")))
