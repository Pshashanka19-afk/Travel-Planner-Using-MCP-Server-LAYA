"""SerpApi Google Flights adapter returning real live airline schedules and fares."""

from __future__ import annotations

from datetime import date, datetime, timezone
import re
from typing import Any

import httpx

from laya.services.airports import AIRPORTS_BY_IATA, resolve_airports_for_place
from laya.services.providers.fares import (
    FlightProviderError,
    _format_duration,
    build_flight_booking_link,
)

SERPAPI_SEARCH_URL = "https://serpapi.com/search.json"


async def _resolve_iata_code(place: str, explicit_code: str | None) -> str:
    if explicit_code and re.fullmatch(r"[A-Za-z]{3}", explicit_code.strip()):
        return explicit_code.strip().upper()
    if re.fullmatch(r"[A-Za-z]{3}", place.strip()):
        return place.strip().upper()

    resolved = await resolve_airports_for_place(place)
    airports = resolved.get("airports") or []
    if airports and airports[0].get("iata"):
        return str(airports[0]["iata"]).strip().upper()

    raise ValueError(
        f"Could not find a commercial airport IATA code for '{place}'. Enter an airport code like MAA, BLR, DEL, or BOM."
    )


def _airport_meta(code: str, airport_obj: dict[str, Any] | None) -> dict[str, Any]:
    obj = airport_obj or {}
    local = AIRPORTS_BY_IATA.get(code)
    return {
        "iata": code,
        "name": obj.get("name") or (local.name if local else code),
        "city": local.city if local else code,
        "country": local.country if local else "",
    }


def _normalize_iso_dt(raw: str | None) -> str | None:
    if not raw:
        return None
    # SerpApi returns "2026-12-18 12:40" -> normalize to ISO "2026-12-18T12:40:00"
    cleaned = str(raw).strip()
    if re.fullmatch(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}", cleaned):
        return cleaned.replace(" ", "T") + ":00"
    return cleaned


async def fetch_serpapi_flight_fares(
    *,
    api_key: str,
    origin: str,
    destination: str,
    travel_date: date,
    origin_iata: str | None = None,
    destination_iata: str | None = None,
    currency: str = "INR",
    max_offers: int = 12,
) -> list[dict[str, Any]]:
    """Fetch real Google Flights offers via SerpApi (`engine=google_flights`)."""
    token = (api_key or "").strip()
    if not token:
        raise FlightProviderError(
            "SerpApi key is missing. Set SERPAPI_KEY in .env.",
            error_type="auth_error",
            status_code=401,
        )

    origin_code = await _resolve_iata_code(origin, origin_iata)
    destination_code = await _resolve_iata_code(destination, destination_iata)
    if origin_code == destination_code:
        raise ValueError(
            f"Origin and destination resolved to the same airport ({origin_code}). Choose a different airport."
        )

    req_currency = (currency or "INR").strip().upper()
    params = {
        "engine": "google_flights",
        "departure_id": origin_code,
        "arrival_id": destination_code,
        "outbound_date": travel_date.isoformat(),
        "type": "2",  # One-way
        "currency": req_currency,
        "hl": "en",
        "api_key": token,
    }

    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            response = await client.get(SERPAPI_SEARCH_URL, params=params)
            if response.status_code in (401, 403):
                raise FlightProviderError(
                    "SerpApi rejected SERPAPI_KEY. Check your API key and account status.",
                    error_type="auth_error",
                    status_code=response.status_code,
                )
            if response.status_code == 429:
                raise FlightProviderError(
                    "SerpApi monthly search quota or rate limit reached. Wait or upgrade your SerpApi plan.",
                    error_type="rate_limit",
                    status_code=429,
                )
            response.raise_for_status()
            body = response.json()
    except (ValueError, FlightProviderError):
        raise
    except httpx.TimeoutException as exc:
        raise FlightProviderError(
            "SerpApi Google Flights timed out while fetching fares. Please retry.",
            error_type="network_timeout",
        ) from exc
    except httpx.HTTPStatusError as exc:
        raise FlightProviderError(
            f"SerpApi Google Flights returned HTTP {exc.response.status_code}.",
            error_type="upstream_error",
            status_code=exc.response.status_code,
        ) from exc
    except httpx.HTTPError as exc:
        raise FlightProviderError(
            "Unable to reach SerpApi over the network. Check internet connectivity and retry.",
            error_type="network_error",
        ) from exc

    if body.get("error"):
        err_msg = str(body["error"])
        if "invalid api key" in err_msg.lower() or "api key" in err_msg.lower():
            raise FlightProviderError(
                "SerpApi rejected SERPAPI_KEY. Verify SERPAPI_KEY in .env.",
                error_type="auth_error",
                status_code=401,
            )
        if "no results" in err_msg.lower() or "hasn't returned any results" in err_msg.lower():
            return []
        raise FlightProviderError(
            f"SerpApi Google Flights error: {err_msg}",
            error_type="upstream_error",
            status_code=502,
        )

    combined = list(body.get("best_flights") or []) + list(body.get("other_flights") or [])
    retrieved = datetime.now(timezone.utc).isoformat()
    meta = body.get("search_metadata") or {}
    booking_link = str(
        meta.get("google_flights_url")
        or build_flight_booking_link(origin_code, destination_code, travel_date)
    )

    offers: list[dict[str, Any]] = []
    for item in combined[:max_offers]:
        price = item.get("price")
        if price is None:
            continue
        segments = item.get("flights") or []
        if not segments:
            continue
        first = segments[0]
        last = segments[-1]
        dep_obj = first.get("departure_airport") or {}
        arr_obj = last.get("arrival_airport") or {}
        dep_code = str(dep_obj.get("id") or origin_code).upper()
        arr_code = str(arr_obj.get("id") or destination_code).upper()

        flight_no = str(first.get("flight_number") or "").strip()
        carrier_code = flight_no.split()[0] if flight_no else ""
        airline_name = str(first.get("airline") or carrier_code or "Airline")
        duration_minutes = item.get("total_duration")
        if duration_minutes is None:
            seg_durs = [int(s["duration"]) for s in segments if s.get("duration") is not None]
            duration_minutes = sum(seg_durs) if seg_durs else None

        layovers = item.get("layovers") or []
        stop_airports = [
            str(lv.get("id"))
            for lv in layovers
            if lv.get("id")
        ] or [
            str((seg.get("arrival_airport") or {}).get("id"))
            for seg in segments[:-1]
            if (seg.get("arrival_airport") or {}).get("id")
        ]

        offers.append(
            {
                "mode": "flights",
                "fare": float(price),
                "currency": req_currency,
                "provider": "Google Flights (SerpApi)",
                "journey": {
                    "origin": dep_code,
                    "destination": arr_code,
                    "origin_airport": _airport_meta(dep_code, dep_obj),
                    "destination_airport": _airport_meta(arr_code, arr_obj),
                    "airline_code": carrier_code,
                    "airline_name": airline_name,
                    "flight_number": flight_no or airline_name,
                    "airplane": first.get("airplane"),
                    "airline_logo": first.get("airline_logo") or item.get("airline_logo"),
                    "departure": _normalize_iso_dt(dep_obj.get("time")),
                    "arrival": _normalize_iso_dt(arr_obj.get("time")),
                    "stops": max(0, len(segments) - 1),
                    "stop_airports": stop_airports,
                    "duration_minutes": int(duration_minutes) if duration_minutes is not None else None,
                    "duration_label": _format_duration(
                        int(duration_minutes) if duration_minutes is not None else None
                    ),
                    "booking_url": booking_link,
                },
                "retrieved_at": retrieved,
                "status": "live",
            }
        )

    offers.sort(key=lambda row: float(row.get("fare") or 0.0))
    return offers
