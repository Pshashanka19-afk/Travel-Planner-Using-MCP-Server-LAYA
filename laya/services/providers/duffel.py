"""Duffel Flights v2 offer-search adapter (sandbox & live tokens)."""

from __future__ import annotations

from datetime import date, datetime, timezone
import re
from typing import Any

import httpx

from laya.services.airports import AIRPORTS_BY_IATA
from laya.services.currency import convert_amount, get_live_exchange_rates
from laya.services.providers.fares import (
    FlightProviderError,
    _format_duration,
    build_flight_booking_link,
)

DUFFEL_BASE_URL = "https://api.duffel.com"


def _duffel_headers(api_key: str) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {api_key.strip()}",
        "Duffel-Version": "v2",
        "Accept": "application/json",
        "Content-Type": "application/json",
    }


def _extract_duffel_error(response: httpx.Response) -> str:
    try:
        payload = response.json()
        errors = payload.get("errors") or []
        if errors and isinstance(errors, list):
            first = errors[0] or {}
            msg = first.get("message") or first.get("title") or first.get("code")
            if msg:
                return str(msg)
    except Exception:
        pass
    return f"HTTP {response.status_code}"


def _parse_iso_duration_minutes(raw: str | None) -> int | None:
    if not raw:
        return None
    match = re.fullmatch(r"P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?", str(raw).strip())
    if not match:
        return None
    days = int(match.group(1) or 0)
    hours = int(match.group(2) or 0)
    mins = int(match.group(3) or 0)
    return days * 1440 + hours * 60 + mins


def _airport_info(code: str, airport_obj: dict[str, Any] | None) -> dict[str, Any]:
    obj = airport_obj or {}
    local = AIRPORTS_BY_IATA.get(code)
    return {
        "iata": code,
        "name": obj.get("name") or (local.name if local else code),
        "city": obj.get("city_name") or (local.city if local else code),
        "country": obj.get("iata_country_code") or (local.country if local else ""),
    }


async def _resolve_iata_via_duffel(
    client: httpx.AsyncClient,
    headers: dict[str, str],
    place: str,
    explicit_code: str | None,
) -> str:
    if explicit_code and re.fullmatch(r"[A-Za-z]{3}", explicit_code.strip()):
        return explicit_code.strip().upper()
    if re.fullmatch(r"[A-Za-z]{3}", place.strip()):
        return place.strip().upper()

    resp = await client.get(
        f"{DUFFEL_BASE_URL}/places/suggestions",
        headers=headers,
        params={"query": place.strip()},
    )
    resp.raise_for_status()
    items = (resp.json() or {}).get("data") or []
    airport = next((x for x in items if x.get("type") == "airport" and x.get("iata_code")), None)
    city = next((x for x in items if x.get("iata_code")), None)
    picked = airport or city
    code = str((picked or {}).get("iata_code") or "").strip().upper()
    if not code:
        raise ValueError(
            f"Could not resolve a commercial airport for '{place}'. Select a nearby airport option instead."
        )
    return code


async def fetch_duffel_flight_fares(
    *,
    api_key: str,
    origin: str,
    destination: str,
    travel_date: date,
    origin_iata: str | None = None,
    destination_iata: str | None = None,
    currency: str = "INR",
    max_offers: int = 10,
) -> list[dict[str, Any]]:
    """Fetch flight offers from Duffel Air API v2 (`offer_requests`)."""
    token = (api_key or "").strip()
    if not token:
        raise FlightProviderError(
            "Duffel API token is missing. Set DUFFEL_API_KEY in .env.",
            error_type="auth_error",
            status_code=401,
        )

    headers = _duffel_headers(token)
    req_currency = (currency or "INR").strip().upper()

    try:
        async with httpx.AsyncClient(timeout=22.0) as client:
            origin_code = await _resolve_iata_via_duffel(client, headers, origin, origin_iata)
            destination_code = await _resolve_iata_via_duffel(client, headers, destination, destination_iata)
            if origin_code == destination_code:
                raise ValueError(
                    f"Origin and destination resolved to the same airport ({origin_code}). Choose a different airport."
                )

            response = await client.post(
                f"{DUFFEL_BASE_URL}/air/offer_requests",
                headers=headers,
                params={"return_offers": "true"},
                json={
                    "data": {
                        "slices": [
                            {
                                "origin": origin_code,
                                "destination": destination_code,
                                "departure_date": travel_date.isoformat(),
                            }
                        ],
                        "passengers": [{"type": "adult"}],
                        "cabin_class": "economy",
                    }
                },
            )
            if response.status_code in (401, 403):
                raise FlightProviderError(
                    "Duffel authentication failed. Verify DUFFEL_API_KEY in .env.",
                    error_type="auth_error",
                    status_code=response.status_code,
                )
            if response.status_code in (400, 422):
                raise ValueError(
                    f"Duffel rejected the route {origin_code} → {destination_code}: {_extract_duffel_error(response)}"
                )
            if response.status_code == 429:
                raise FlightProviderError(
                    "Duffel API rate limit reached. Wait a moment and retry.",
                    error_type="rate_limit",
                    status_code=429,
                )
            response.raise_for_status()
            body = response.json()
    except (ValueError, FlightProviderError):
        raise
    except httpx.TimeoutException as exc:
        raise FlightProviderError(
            "Duffel flight API timed out while fetching offers. Please retry.",
            error_type="network_timeout",
        ) from exc
    except httpx.HTTPStatusError as exc:
        status = exc.response.status_code
        raise FlightProviderError(
            f"Duffel flight API returned an error ({_extract_duffel_error(exc.response)}).",
            error_type="upstream_error",
            status_code=status,
        ) from exc
    except httpx.HTTPError as exc:
        raise FlightProviderError(
            "Unable to reach Duffel flight API over the network. Check internet connectivity and retry.",
            error_type="network_error",
        ) from exc

    raw_offers = list(((body.get("data") or {}).get("offers")) or [])[:max_offers]
    retrieved = datetime.now(timezone.utc).isoformat()
    is_test_token = token.startswith("duffel_test_")
    result_status = "estimated" if is_test_token else "live"
    provider_label = "Duffel (Sandbox)" if is_test_token else "Duffel"
    booking_link = build_flight_booking_link(origin_code, destination_code, travel_date)

    # Optionally convert Duffel account settlement currency into user's requested currency
    fx_rates: dict[str, float] | None = None
    if raw_offers:
        first_curr = str(raw_offers[0].get("total_currency") or "").upper()
        if first_curr and first_curr != req_currency:
            try:
                fx_payload = await get_live_exchange_rates("USD")
                fx_rates = fx_payload.get("rates")
            except Exception:
                fx_rates = None

    offers: list[dict[str, Any]] = []
    for offer in raw_offers:
        slices = offer.get("slices") or [{}]
        slice0 = slices[0] if slices else {}
        segments = slice0.get("segments") or []
        first = segments[0] if segments else {}
        last = segments[-1] if segments else {}

        dep_airport = first.get("origin") or slice0.get("origin") or {}
        arr_airport = last.get("destination") or slice0.get("destination") or {}
        dep_code = str(dep_airport.get("iata_code") or origin_code)
        arr_code = str(arr_airport.get("iata_code") or destination_code)

        carrier = first.get("marketing_carrier") or offer.get("owner") or {}
        carrier_code = str(carrier.get("iata_code") or "")
        airline_name = str(carrier.get("name") or carrier_code or "Airline")
        flight_no = (
            f"{carrier_code} {first.get('marketing_carrier_flight_number')}".strip()
            if first.get("marketing_carrier_flight_number")
            else carrier_code
        )

        duration_minutes = _parse_iso_duration_minutes(slice0.get("duration"))
        stop_airports = [
            str((seg.get("destination") or {}).get("iata_code"))
            for seg in segments[:-1]
            if (seg.get("destination") or {}).get("iata_code")
        ]

        raw_amount = float(offer.get("total_amount") or 0.0)
        raw_currency = str(offer.get("total_currency") or req_currency).upper()
        display_amount = raw_amount
        display_currency = raw_currency
        if fx_rates and raw_currency != req_currency and raw_currency in fx_rates and req_currency in fx_rates:
            display_amount = round(
                convert_amount(
                    raw_amount,
                    from_currency=raw_currency,
                    to_currency=req_currency,
                    rates_from_base=fx_rates,
                ),
                2,
            )
            display_currency = req_currency

        offers.append(
            {
                "mode": "flights",
                "fare": display_amount,
                "currency": display_currency,
                "provider": provider_label,
                "offer_id": offer.get("id"),
                "journey": {
                    "origin": dep_code,
                    "destination": arr_code,
                    "origin_airport": {
                        **_airport_info(dep_code, dep_airport),
                        "terminal": first.get("origin_terminal"),
                    },
                    "destination_airport": {
                        **_airport_info(arr_code, arr_airport),
                        "terminal": last.get("destination_terminal"),
                    },
                    "airline_code": carrier_code,
                    "airline_name": airline_name,
                    "flight_number": flight_no,
                    "departure": first.get("departing_at"),
                    "arrival": last.get("arriving_at"),
                    "stops": max(0, len(segments) - 1),
                    "stop_airports": stop_airports,
                    "duration_minutes": duration_minutes,
                    "duration_label": _format_duration(duration_minutes),
                    "booking_url": booking_link,
                },
                "retrieved_at": retrieved,
                "status": result_status,
            }
        )

    offers.sort(key=lambda row: float(row.get("fare") or 0.0))
    return offers
