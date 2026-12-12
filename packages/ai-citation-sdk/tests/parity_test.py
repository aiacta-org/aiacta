import asyncio
import unittest
from aiacta import (
    MAX_BATCH_EVENTS,
    Citation,
    Attribution,
    CitationEvent,
    process_event,
    truncate_to_minute,
)


class ParityTests(unittest.TestCase):
    def test_truncate_to_minute_and_typed_event(self):
        self.assertEqual(truncate_to_minute("2026-03-24T09:14:37.500Z"), "2026-03-24T09:14:00Z")
        ev = CitationEvent.from_dict({
            "event_id": "evt_1",
            "idempotency_key": "idem_1",
            "timestamp": "2026-03-24T09:14:00Z",
            "citation": {"url": "https://example.com/p"},
            "attribution": {"display_type": "inline_link", "user_interface": "chat"},
        })
        self.assertIsInstance(ev, CitationEvent)
        self.assertIsInstance(ev.citation, Citation)
        self.assertIsInstance(ev.attribution, Attribution)
        self.assertEqual(MAX_BATCH_EVENTS, 100)

    def test_process_event_rejects_batch_over_100(self):
        seen = set()

        async def is_proc(k):
            return k in seen

        async def mark_proc(k):
            seen.add(k)

        async def on_ev(_):
            return None

        batch = {
            "events": [
                {"idempotency_key": f"k_{i}", "timestamp": "2026-03-24T09:14:00Z", "citation": {"url": "https://example.com"}}
                for i in range(101)
            ]
        }

        with self.assertRaises(ValueError):
            asyncio.run(process_event(batch, is_processed=is_proc, mark_processed=mark_proc, on_event=on_ev))
