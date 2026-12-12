import asyncio
import unittest
from aiacta.retry import RETRY_DELAYS_SECONDS, with_retry, parse_retry_after_seconds


class HttpError(Exception):
    def __init__(self, message, status_code, headers=None):
        super().__init__(message)
        self.status_code = status_code
        self.headers = headers or {}


class RetryTests(unittest.IsolatedAsyncioTestCase):
    async def test_default_schedule_exact_delays(self):
        delays = []
        attempts = 0

        async def fake_sleep(sec):
            delays.append(sec)

        async def fail_fn():
            nonlocal attempts
            attempts += 1
            raise HttpError("server error", 503)

        with self.assertRaises(RuntimeError):
            await with_retry(fail_fn, sleep_fn=fake_sleep)

        self.assertEqual(attempts, 6)
        self.assertEqual(delays, [30.0, 300.0, 1800.0, 7200.0, 43200.0])

    async def test_permanent_4xx_not_retried_except_408_429(self):
        attempts = 0

        async def bad_req():
            nonlocal attempts
            attempts += 1
            raise HttpError("bad request", 400)

        with self.assertRaises(HttpError):
            await with_retry(bad_req, sleep_fn=lambda _: asyncio.sleep(0))

        self.assertEqual(attempts, 1)

    async def test_retry_after_timeout_and_cancellation(self):
        delays = []
        calls = 0

        async def fake_sleep(sec):
            delays.append(sec)

        async def flaky():
            nonlocal calls
            calls += 1
            if calls == 1:
                raise HttpError("rate limit", 429, headers={"Retry-After": "90"})
            return "ok"

        res = await with_retry(flaky, jitter=True, sleep_fn=fake_sleep)
        self.assertEqual(res, "ok")
        self.assertGreaterEqual(delays[0], 90.0)
        self.assertEqual(parse_retry_after_seconds(HttpError("x", 429, {"Retry-After": "15"})), 15.0)

        cancel = asyncio.Event()
        cancel.set()
        with self.assertRaises(asyncio.CancelledError):
            await with_retry(flaky, cancel_event=cancel)
