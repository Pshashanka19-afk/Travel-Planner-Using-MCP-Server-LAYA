"""SerpApi Google Hotels adapter returning live hotel nightly prices, ratings, and booking links."""

from __future__ import annotations

from datetime import date, timedelta
import re
from typing import Any

import httpx

from laya.models import HotelResult

SERPAPI_SEARCH_URL = "https://serpapi.com/search.json"


def _normalize_hotel_type(raw_type: str | None, requested_type: str | None, name: str) -> str:
    if requested_type and requested_type.strip().lower() not in {"any", ""}:
        return requested_type.strip().lower()
    low_name = f"{raw_type or ''} {name}".lower()
    if "resort" in low_name:
        return "resort"
    if "boutique" in low_name:
        return "boutique"
    if "hostel" in low_name:
        return "hostel"
    if "apartment" in low_name or "vacation rental" in low_name:
        return "apartment"
    if "luxury" in low_name or "palace" in low_name or "ritz" in low_name:
        return "luxury"
    return "hotel"


async def fetch_serpapi_hotels(
    api_key: str,
    location: str,
    *,
    guest_count: int = 1,
    hotel_type: str | None = None,
    limit: int = 12,
    check_in_date: date | None = None,
    check_out_date: date | None = None,
    currency: str = "USD",
) -> list[HotelResult]:
    """Fetch live hotel properties and nightly pricing via SerpApi (`engine=google_hotels`)."""
    token = (api_key or "").strip()
    if not token or not location.strip():
        return []

    c_in = check_in_date or (date.today() + timedelta(days=7))
    c_out = check_out_date or (c_in + timedelta(days=2))
    if c_out <= c_in:
        c_out = c_in + timedelta(days=1)

    query_type = (
        f" {hotel_type.strip()}"
        if hotel_type and hotel_type.strip().lower() not in {"any", "hotel", ""}
        else ""
    )
    params = {
        "engine": "google_hotels",
        "q": f"{location.strip()}{query_type} hotels",
        "check_in_date": c_in.isoformat(),
        "check_out_date": c_out.isoformat(),
        "adults": str(max(1, min(10, int(guest_count)))),
        "currency": (currency or "USD").strip().upper(),
        "hl": "en",
        "api_key": token,
    }

    async with httpx.AsyncClient(timeout=20.0) as client:
        response = await client.get(SERPAPI_SEARCH_URL, params=params)
        response.raise_for_status()
        body = response.json()

    if body.get("error"):
        return []

    properties = list(body.get("properties") or [])
    results: list[HotelResult] = []
    for idx, prop in enumerate(properties):
        if len(results) >= limit:
            break
        name = str(prop.get("name") or "").strip()
        if not name:
            continue

        rate_info = prop.get("rate_per_night") or {}
        raw_price = rate_info.get("extracted_lowest") or rate_info.get("extracted_before_taxes_fees")
        try:
            price = float(raw_price) if raw_price is not None else None
            if price is not None and price <= 0:
                price = None
        except (TypeError, ValueError):
            price = None

        raw_rating = prop.get("overall_rating")
        try:
            rating = float(raw_rating) if raw_rating is not None else None
            if rating is not None and not (1.0 <= rating <= 5.0):
                rating = None
        except (TypeError, ValueError):
            rating = None

        raw_reviews = prop.get("reviews")
        try:
            review_count = int(raw_reviews) if raw_reviews is not None and int(raw_reviews) >= 0 else None
        except (TypeError, ValueError):
            review_count = None

        coords = prop.get("gps_coordinates") or {}
        slug = re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")[:36] or f"prop_{idx}"
        amenities = [str(a).strip() for a in (prop.get("amenities") or []) if str(a).strip()][:10]

        results.append(
            HotelResult(
                hotel_id=f"serp_{idx}_{slug}",
                name=name,
                location=location.strip(),
                rating=rating,
                review_count=review_count,
                price_per_night=price,
                currency=(currency or "USD").strip().upper(),
                hotel_type=_normalize_hotel_type(prop.get("type"), hotel_type, name),
                latitude=coords.get("latitude"),
                longitude=coords.get("longitude"),
                amenities=amenities,
                website=str(prop.get("link"))[:2000] if prop.get("link") else None,
                source="google_hotels_serpapi",
            )
        )

    return results
