"""Content hash helper for AIACTA citation events (§3.4B, D-012)."""
from __future__ import annotations

import hashlib
import re
import unicodedata

CONTENT_HASH_PATTERN = re.compile(r"^sha256:[a-f0-9]{64}$")
_ASCII_WHITESPACE_RE = re.compile(r"[ \t\n\r\f\v]+")


def normalize_body_text(body_text: str) -> str:
    """Normalize body text per D-012: Unicode NFC, collapse ASCII whitespace, and trim."""
    if not isinstance(body_text, str):
        raise TypeError("body_text must be a str")
    nfc = unicodedata.normalize("NFC", body_text)
    return _ASCII_WHITESPACE_RE.sub(" ", nfc).strip(" \t\n\r\f\v")


def content_hash(body_text: str) -> str:
    """Compute the §3.4B content_hash ('sha256:<64-hex>') for body text."""
    normalized = normalize_body_text(body_text)
    digest = hashlib.sha256(normalized.encode("utf-8")).hexdigest()
    return f"sha256:{digest}"


def is_valid_content_hash(value: object) -> bool:
    """Return True if value matches ^sha256:[a-f0-9]{64}$."""
    return isinstance(value, str) and bool(CONTENT_HASH_PATTERN.match(value))
