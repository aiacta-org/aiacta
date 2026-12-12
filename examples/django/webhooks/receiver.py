"""Framework-independent helpers for the Django citation-webhook example."""

from __future__ import annotations

import asyncio
import threading

from aiacta import process_event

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


def process_payload(payload: dict, store, on_event) -> None:
    asyncio.run(
        process_event(
            payload,
            is_processed=store.exists,
            mark_processed=store.set,
            on_event=on_event,
        )
    )
