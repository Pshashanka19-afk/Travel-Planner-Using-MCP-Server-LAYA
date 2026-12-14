"""Live Indian Railways train schedules and fare estimation via RailRadar API."""

from __future__ import annotations

from datetime import date
import re
from typing import Any

import httpx

RAILRADAR_BASE_URL = "https://api.railradar.in"

_MAJOR_RAILHEAD_OVERRIDES: dict[str, str] = {
    "chennai": "MAS",
    "bengaluru": "SBC",
    "bangalore": "SBC",
    "mumbai": "CSMT",
    "bombay": "CSMT",
    "delhi": "NDLS",
    "new delhi": "NDLS",
    "hyderabad": "SC",
    "secunderabad": "SC",
    "kolkata": "HWH",
    "calcutta": "HWH",
    "pune": "PUNE",
    "jaipur": "JP",
    "ahmedabad": "ADI",
    "kochi": "ERS",
    "cochin": "ERS",
    "ernakulam": "ERS",
    "thiruvananthapuram": "TVC",
    "trivandrum": "TVC",
    "mysuru": "MYS",
    "mysore": "MYS",
    "madurai": "MDU",
    "coimbatore": "CBE",
    "visakhapatnam": "VSKP",
    "bhubaneswar": "BBS",
    "lucknow": "LKO",
    "varanasi": "BSB",
    "agra": "AGC",
    "amritsar": "ASR",
    "chandigarh": "CDG",
    "guwahati": "GHY",
    "udaipur": "UDZ",
    "jodhpur": "JU",
    "goa": "MAO",
    "north goa": "THVM",
    "south goa": "MAO",
    "panaji": "KRMI",
    "panjim": "KRMI",
    "madgaon": "MAO",
    "margao": "MAO",
    "calangute": "THVM",
    "baga": "THVM",
    "munnar": "AWY",
    "alleppey": "ALLP",
    "alappuzha": "ALLP",
    "coorg": "MYS",
    "kodagu": "MYS",
    "madikeri": "MYS",
    "ooty": "MTP",
    "udhagamandalam": "MTP",
    "kodaikanal": "KQN",
    "gangtok": "NJP",
    "sikkim": "NJP",
    "darjeeling": "NJP",
    "pondicherry": "PDY",
    "puducherry": "PDY",
    "manali": "CDG",
    "shimla": "KLK",
    "rishikesh": "YNRK",
    "leh": "JAT",
    "ladakh": "JAT",
    "imphal": "DMV",
    "shillong": "GHY",
    "kanyakumari": "CAPE",
    "rameswaram": "RMM",
    "rameshwaram": "RMM",
    "tirupati": "TPTY",
    "vijayawada": "BZA",
    "kozhikode": "CLT",
    "calicut": "CLT",
    "thrissur": "TCR",
    "mangalore": "MAQ",
    "mangaluru": "MAQ",
    "patna": "PNBE",
    "nagpur": "NGP",
    "bhopal": "BPL",
    "indore": "INDB",
    "surat": "ST",
    "vadodara": "BRC",
    "kota": "KOTA",
    "puri": "PURI",
    "dehradun": "DDN",
    "haridwar": "HW",
    "hampi": "HPT",
    "gokarna": "GOK",
    "lonavala": "LNL",
    "shirdi": "SNSI",
    "ajmer": "AII",
    "pushkar": "AII",
    "jaisalmer": "JSM",
    "bikaner": "BKN",
}


class RailRadarError(RuntimeError):
    """Raised when RailRadar rejects credentials or suffers a server failure."""

    def __init__(self, status_code: int, message: str = "") -> None:
        if status_code in (401, 403):
            msg = "RailRadar rejected RAILRADAR_API_KEY."
        elif status_code == 429:
            msg = "RailRadar rate limit reached. Wait briefly and try again."
        elif status_code >= 500:
            msg = f"RailRadar server error (HTTP {status_code})."
        else:
            msg = message or f"RailRadar could not complete the lookup (HTTP {status_code})."
        super().__init__(msg)
        self.status_code = status_code


def _estimate_train_fare_inr(distance_km: float, train_type: str) -> tuple[float, str, str]:
    """Compute realistic Indian Railways base fare estimate (INR) from distance & train type."""
    dist = max(50.0, float(distance_km or 300.0))
    kind = (train_type or "").lower()
    if "vande bharat" in kind:
        return round(max(480.0, 220.0 + dist * 2.45)), "CC", "AC Chair Car"
    if "shatabdi" in kind:
        return round(max(440.0, 180.0 + dist * 2.15)), "CC", "AC Chair Car"
    if "rajdhani" in kind or "duronto" in kind or "tejas" in kind:
        return round(max(780.0, 320.0 + dist * 2.15)), "3A", "AC 3 Tier"
    if "garib rath" in kind:
        return round(max(420.0, 140.0 + dist * 1.15)), "3A", "AC 3 Tier"
    return round(max(360.0, 160.0 + dist * 1.45)), "3A", "AC 3 Tier"


def _duration_label(minutes: int) -> str:
    mins = max(0, int(minutes or 0))
    hrs, rem = divmod(mins, 60)
    return f"{hrs}h {rem}m" if hrs else f"{rem}m"


async def search_railradar_fares(
    *,
    api_key: str,
    origin: str,
    destination: str,
    travel_date: date,
) -> list[dict[str, Any]]:
    """Query RailRadar station codes and trains between stations."""
    cleaned_key = (api_key or "").strip()
    if not cleaned_key:
        raise ValueError("RailRadar API key is not configured.")

    headers = {
        "Authorization": f"Bearer {cleaned_key}",
        "X-Api-Key": cleaned_key,
        "Accept": "application/json",
    }

    async with httpx.AsyncClient(timeout=18.0) as client:

        _CITY_TERMINUS_ALTS: dict[str, list[str]] = {
            "chennai": ["MAS", "MS", "TBM"],
            "bengaluru": ["SBC", "YPR", "SMVB"],
            "bangalore": ["SBC", "YPR", "SMVB"],
            "mumbai": ["CSMT", "LTT", "MMCT", "BDTS"],
            "delhi": ["NDLS", "DLI", "DEE", "NZM"],
            "new delhi": ["NDLS", "DLI", "DEE", "NZM"],
            "hyderabad": ["SC", "HYB", "KCG"],
            "kolkata": ["HWH", "SDAH", "SHM"],
            "goa": ["MAO", "VSG", "KRMI"],
        }

        async def resolve_station_list(query: str) -> list[str]:
            raw = (query or "").strip()
            if not raw:
                return []
            # Check city/destination mappings BEFORE assuming raw is an IRCTC station code,
            # so 2-5 letter cities like "Delhi", "Goa", "Kochi", "Agra", "Ooty" resolve properly.
            primary = raw.lower().split(",")[0].strip()
            if primary in _CITY_TERMINUS_ALTS:
                return _CITY_TERMINUS_ALTS[primary]
            if primary in _MAJOR_RAILHEAD_OVERRIDES:
                return [_MAJOR_RAILHEAD_OVERRIDES[primary]]
            if raw.isupper() and re.fullmatch(r"[A-Z]{2,5}", raw):
                return [raw]
            resp = await client.get(
                f"{RAILRADAR_BASE_URL}/v1/stations/search",
                params={"q": raw.split(",")[0].strip()},
                headers=headers,
            )
            if resp.status_code == 404:
                return []
            if resp.status_code in (401, 403, 429) or resp.status_code >= 500:
                raise RailRadarError(resp.status_code)
            if resp.status_code >= 400:
                return []
            rows = (resp.json() or {}).get("data") or []
            if isinstance(rows, dict):
                rows = rows.get("results") or []
            codes = []
            for r in rows[:3]:
                c = str((r or {}).get("code") or (r or {}).get("station_code") or "").upper()
                if c and c not in codes:
                    codes.append(c)
            if not codes and re.fullmatch(r"[A-Za-z]{2,5}", raw):
                codes.append(raw.upper())
            return codes

        from_codes = await resolve_station_list(origin)
        to_codes = await resolve_station_list(destination)
        if not from_codes or not to_codes:
            return []

        async def fetch_pair(fc: str, tc: str, *, include_date: bool = True) -> list[tuple[dict[str, Any], dict[str, Any], dict[str, Any], bool]]:
            if fc == tc:
                return []
            params = {"date": travel_date.isoformat()} if include_date else {}
            resp = await client.get(
                f"{RAILRADAR_BASE_URL}/v1/trains/between/{fc}/{tc}",
                params=params,
                headers=headers,
            )
            if resp.status_code == 404:
                return []
            if resp.status_code in (401, 403, 429) or resp.status_code >= 500:
                raise RailRadarError(resp.status_code)
            if resp.status_code >= 400:
                return []
            payload = (resp.json() or {}).get("data") or {}
            rows = payload.get("trains") or []
            fmeta = payload.get("from") or {"code": fc}
            tmeta = payload.get("to") or {"code": tc}
            return [(entry, fmeta, tmeta, include_date) for entry in rows]

        raw_entries: list[tuple[dict[str, Any], dict[str, Any], dict[str, Any], bool]] = []
        pairs = [(fc, tc) for fc in from_codes[:2] for tc in to_codes[:2] if fc != tc][:3]
        for fc, tc in pairs:
            raw_entries.extend(await fetch_pair(fc, tc, include_date=True))
            if len(raw_entries) >= 8:
                break

        # If no direct train runs on that exact weekday, check weekly schedules without date filter
        if not raw_entries and pairs:
            for fc, tc in pairs[:2]:
                raw_entries.extend(await fetch_pair(fc, tc, include_date=False))
                if raw_entries:
                    break

        seen_nums: set[str] = set()
        offers: list[dict[str, Any]] = []
        for entry, from_meta, to_meta, matched_date in raw_entries:
            t_info = entry.get("train") or {}
            dep_info = entry.get("from") or {}
            arr_info = entry.get("to") or {}
            number = str(t_info.get("number") or "").strip()
            if not number or number in seen_nums:
                continue
            seen_nums.add(number)
            name = str(t_info.get("name") or f"Train {number}").strip()
            t_type = str(t_info.get("type") or "Express").strip()
            run_days = [str(d).upper() for d in (t_info.get("runDays") or [])]
            dist_km = float(entry.get("distance") or 300.0)
            dur_mins = int(entry.get("duration") or 0)
            est_fare, cls_code, cls_name = _estimate_train_fare_inr(dist_km, t_type)
            dep_time = str(dep_info.get("departure") or "")
            arr_time = str(arr_info.get("arrival") or "")
            fc_code = str(dep_info.get("code") or from_meta.get("code") or from_codes[0])
            tc_code = str(arr_info.get("code") or to_meta.get("code") or to_codes[0])
            sched_note = (
                "Live RailRadar schedule · Estimated IRCTC tariff"
                if matched_date
                else f"Weekly RailRadar schedule (Runs: {', '.join(run_days) or 'Select days'}) · Estimated IRCTC tariff"
            )

            offers.append(
                {
                    "mode": "trains",
                    "fare": est_fare,
                    "currency": "INR",
                    "provider": "RailRadar",
                    "status": "live",
                    "fare_note": sched_note,
                    "journey": {
                        "train_number": number,
                        "train_name": name,
                        "train_type": t_type,
                        "class_code": cls_code,
                        "class_name": cls_name,
                        "run_days": run_days,
                        "departure": dep_time,
                        "arrival": arr_time,
                        "departure_time": dep_time,
                        "arrival_time": arr_time,
                        "duration_minutes": dur_mins,
                        "duration_label": _duration_label(dur_mins),
                        "distance_km": dist_km,
                        "stops": int(entry.get("totalHaltsBetween") or 0),
                        "origin_station": {
                            "code": fc_code,
                            "name": str(dep_info.get("name") or from_meta.get("name") or origin),
                        },
                        "destination_station": {
                            "code": tc_code,
                            "name": str(arr_info.get("name") or to_meta.get("name") or destination),
                        },
                        "origin": str(dep_info.get("name") or from_meta.get("name") or fc_code),
                        "destination": str(arr_info.get("name") or to_meta.get("name") or tc_code),
                        "booking_url": "https://www.irctc.co.in/nget/train-search",
                    },
                }
            )
            if len(offers) >= 12:
                break

        offers.sort(key=lambda o: (float(o.get("fare") or 0), int((o.get("journey") or {}).get("duration_minutes") or 9999)))
        return offers
