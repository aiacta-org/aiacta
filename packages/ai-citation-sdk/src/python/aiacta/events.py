"""Typed event structures for AIACTA citation webhooks (§3.2–§3.3)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Optional


@dataclass
class Citation:
    url: str
    citation_type: str = "factual_source"
    context_summary: Optional[str] = None
    query_category_l1: Optional[str] = None
    query_category_l2: Optional[str] = None
    model: Optional[str] = None
    response_locale: Optional[str] = None
    user_country: Optional[str] = None

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Citation":
        return cls(
            url=data.get("url", ""),
            citation_type=data.get("citation_type", "factual_source"),
            context_summary=data.get("context_summary"),
            query_category_l1=data.get("query_category_l1"),
            query_category_l2=data.get("query_category_l2"),
            model=data.get("model"),
            response_locale=data.get("response_locale"),
            user_country=data.get("user_country"),
        )


@dataclass
class Attribution:
    display_type: str = "inline_link"
    user_interface: str = "chat"

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "Attribution":
        return cls(
            display_type=data.get("display_type", "inline_link"),
            user_interface=data.get("user_interface", "chat"),
        )


@dataclass
class CitationEvent:
    event_id: str
    idempotency_key: str
    timestamp: str
    citation: Citation
    schema_version: str = "1.0"
    provider: str = ""
    event_type: str = "citation.generated"
    attribution: Attribution = field(default_factory=Attribution)

    @classmethod
    def from_dict(cls, data: dict[str, Any]) -> "CitationEvent":
        citation_raw = data.get("citation") or {}
        attr_raw = data.get("attribution") or {}
        return cls(
            schema_version=data.get("schema_version", "1.0"),
            provider=data.get("provider", data.get("provider_id", "")),
            event_type=data.get("event_type", "citation.generated"),
            event_id=data.get("event_id", ""),
            idempotency_key=data.get("idempotency_key", ""),
            timestamp=data.get("timestamp", ""),
            citation=citation_raw if isinstance(citation_raw, Citation) else Citation.from_dict(citation_raw),
            attribution=attr_raw if isinstance(attr_raw, Attribution) else Attribution.from_dict(attr_raw),
        )
