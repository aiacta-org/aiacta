"""Processes CitationEvent or CitationBatch with idempotency (§3.2, §3.6)."""
from __future__ import annotations

from dataclasses import asdict
from typing import Any

MAX_BATCH_EVENTS = 100


def _normalize_item(item: Any) -> dict[str, Any]:
    if hasattr(item, "__dataclass_fields__"):
        return asdict(item)
    return item


async def process_event(event: Any, *, is_processed, mark_processed, on_event):
    raw = _normalize_item(event)
    events = raw.get("events") if isinstance(raw, dict) and "events" in raw else [raw]
    if len(events) > MAX_BATCH_EVENTS:
        raise ValueError(f"Batch size {len(events)} exceeds maximum of {MAX_BATCH_EVENTS} events (§3.6)")

    for item in events:
        e = _normalize_item(item)
        key = e["idempotency_key"]
        if await is_processed(key):
            continue
        await on_event(e)
        await mark_processed(key)
