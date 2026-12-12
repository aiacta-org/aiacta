"""Timestamp utilities for AIACTA webhook events (§3.2)."""
from __future__ import annotations

from datetime import datetime, timezone


def truncate_to_minute(value: datetime | str) -> str:
    """Truncate an ISO 8601 timestamp string or UTC datetime to minute precision (§3.2)."""
    if isinstance(value, datetime):
        dt = value.astimezone(timezone.utc) if value.tzinfo else value.replace(tzinfo=timezone.utc)
    elif isinstance(value, str):
        normalized = value.strip()
        if normalized.endswith("Z"):
            normalized = normalized[:-1] + "+00:00"
        dt = datetime.fromisoformat(normalized)
        dt = dt.astimezone(timezone.utc) if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    else:
        raise TypeError("Expected datetime or ISO 8601 string")

    truncated = dt.replace(second=0, microsecond=0)
    return truncated.strftime("%Y-%m-%dT%H:%M:00Z")
