"""Retry schedule and helper for outbound webhook delivery (§3.5).

Intended for sender-side components such as vwp-gateway and AI provider
outbound webhook dispatchers.
"""
from __future__ import annotations

import asyncio
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import inspect
import random
from typing import Any, Awaitable, Callable, Optional, Sequence, TypeVar

T = TypeVar("T")

RETRY_DELAYS_SECONDS: list[int] = [0, 30, 300, 1800, 7200, 43200]
DEFAULT_ATTEMPT_TIMEOUT_SECONDS: float = 10.0


def _get_status_code(exc: BaseException) -> Optional[int]:
    raw = getattr(exc, "status", None)
    if raw is None:
        raw = getattr(exc, "status_code", None)
    if raw is None:
        resp = getattr(exc, "response", None)
        if resp is not None:
            raw = getattr(resp, "status_code", getattr(resp, "status", None))
    if isinstance(raw, int) and 100 <= raw <= 599:
        return raw
    return None


def parse_retry_after_seconds(exc: Optional[BaseException], now: Optional[datetime] = None) -> Optional[float]:
    """Extract Retry-After delay in seconds (delta-seconds or HTTP-date) from an exception."""
    if exc is None:
        return None
    header_val: Any = getattr(exc, "retry_after", None)
    if header_val is None:
        headers = getattr(exc, "headers", None)
        if headers is None:
            resp = getattr(exc, "response", None)
            headers = getattr(resp, "headers", None) if resp is not None else None
        if isinstance(headers, dict):
            header_val = headers.get("Retry-After") or headers.get("retry-after")
    if header_val is None:
        return None

    text = str(header_val).strip()
    if not text:
        return None
    try:
        secs = float(text)
        return max(0.0, secs)
    except ValueError:
        pass

    try:
        dt = parsedate_to_datetime(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        ref = now or datetime.now(timezone.utc)
        return max(0.0, (dt - ref).total_seconds())
    except (TypeError, ValueError):
        return None


def default_should_retry(exc: BaseException) -> bool:
    """Skip permanent 4xx client errors except 408 and 429."""
    if isinstance(exc, asyncio.CancelledError):
        return False
    status = _get_status_code(exc)
    if status is not None and 400 <= status < 500:
        return status in (408, 429)
    return True


async def _sleep_with_cancel(
    delay: float,
    cancel_event: Optional[asyncio.Event],
    sleep_fn: Callable[[float], Awaitable[None]],
) -> None:
    if cancel_event is not None and cancel_event.is_set():
        raise asyncio.CancelledError("Retry operation cancelled")
    if delay <= 0:
        return
    if cancel_event is None:
        await sleep_fn(delay)
        return

    sleep_task = asyncio.create_task(sleep_fn(delay))
    cancel_task = asyncio.create_task(cancel_event.wait())
    try:
        done, pending = await asyncio.wait(
            {sleep_task, cancel_task},
            return_when=asyncio.FIRST_COMPLETED,
        )
        for task in pending:
            task.cancel()
        if cancel_task in done and cancel_event.is_set():
            raise asyncio.CancelledError("Retry operation cancelled")
    finally:
        for task in (sleep_task, cancel_task):
            if not task.done():
                task.cancel()


async def with_retry(
    fn: Callable[[], Awaitable[T]],
    *,
    should_retry: Callable[[BaseException], bool] = default_should_retry,
    jitter: bool = False,
    timeout: Optional[float] = DEFAULT_ATTEMPT_TIMEOUT_SECONDS,
    delays_seconds: Sequence[int] = RETRY_DELAYS_SECONDS,
    max_delay_seconds: Optional[float] = None,
    cancel_event: Optional[asyncio.Event] = None,
    sleep_fn: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> T:
    """Execute async ``fn`` using the AIACTA §3.5 delivery retry schedule."""
    last_exc: Optional[BaseException] = None
    delays = list(delays_seconds)

    for attempt, base_delay in enumerate(delays):
        if cancel_event is not None and cancel_event.is_set():
            raise asyncio.CancelledError("Retry operation cancelled")

        if attempt > 0:
            delay = float(base_delay)
            if jitter and delay > 0:
                delay = random.uniform(0.0, delay)
            retry_after = parse_retry_after_seconds(last_exc)
            if retry_after is not None:
                delay = max(delay, retry_after)
            if max_delay_seconds is not None:
                delay = min(delay, max(0.0, float(max_delay_seconds)))
            await _sleep_with_cancel(delay, cancel_event, sleep_fn)

        try:
            coro = fn()
            if not inspect.isawaitable(coro):
                return coro  # type: ignore[return-value]
            if timeout is not None and timeout > 0:
                return await asyncio.wait_for(coro, timeout=timeout)
            return await coro
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_exc = exc
            if cancel_event is not None and cancel_event.is_set():
                raise asyncio.CancelledError("Retry operation cancelled") from exc
            if not should_retry(exc):
                raise
            if attempt == len(delays) - 1:
                raise RuntimeError(
                    f"Dead-lettered after {len(delays)} attempts: {exc}"
                ) from exc

    raise RuntimeError("Retry schedule exhausted without executing attempts")
