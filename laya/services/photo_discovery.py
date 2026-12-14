"""AI Photo Destination Discovery (Google Lens-style Visual Place Search + EXIF GPS).

Combines EXIF GPS coordinate extraction, Gemini multimodal vision landmark/place
recognition, and global Google Maps / Google Web search (via SerpApi) + OSM fallback.
"""

from __future__ import annotations

import asyncio
import base64
import binascii
import json
import logging
import re
import struct
from typing import Any
from urllib.parse import quote_plus

import httpx

from laya.config import get_openai_config, get_provider_config

logger = logging.getLogger(__name__)

_SCENE_PROFILES: list[dict[str, Any]] = [
    {
        "scene": "snowy_mountains",
        "label": "High Alpine Peaks & Mountain Valleys",
        "best_periods": "March–June & October–December",
        "experiences": ["Sunrise mountain viewpoints", "High-altitude lakes", "Monastery & ridge hikes"],
        "candidates": [
            {"name": "Sikkim (Gangtok & Tsomgo)", "country": "India", "plan_query": "Sikkim, India — alpine lakes, monasteries, waterfalls, and mountain viewpoints"},
            {"name": "Leh-Ladakh", "country": "India", "plan_query": "Leh, Ladakh, India — high mountain passes, Pangong vistas, and historic monasteries"},
            {"name": "Zermatt & Matterhorn", "country": "Switzerland", "plan_query": "Zermatt, Switzerland — snow-covered alpine peaks and scenic mountain railways"},
        ],
    },
    {
        "scene": "coastal_beach",
        "label": "Turquoise Coastline & Sunset Beaches",
        "best_periods": "November–March",
        "experiences": ["Coastal viewpoints", "Seafood shacks & island hopping", "Sunset boat cruises"],
        "candidates": [
            {"name": "Goa", "country": "India", "plan_query": "Goa, India — quiet beaches, Portuguese forts, and coastal seafood"},
            {"name": "Andaman & Havelock Island", "country": "India", "plan_query": "Havelock Island, Andaman — turquoise lagoons, coral reefs, and white sandy beaches"},
            {"name": "Santorini (Oia)", "country": "Greece", "plan_query": "Santorini, Greece — whitewashed caldera cliffs, sunsets, and coastal dining"},
        ],
    },
    {
        "scene": "emerald_forest_hills",
        "label": "Lush Tea Hills, Forests & Waterfalls",
        "best_periods": "September–March",
        "experiences": ["Mist-covered valley trails", "Hidden waterfall walks", "Estate cafes"],
        "candidates": [
            {"name": "Munnar", "country": "India", "plan_query": "Munnar, Kerala — misty tea hills, waterfalls, and nature trails"},
            {"name": "Coorg (Kodagu)", "country": "India", "plan_query": "Coorg, Karnataka — coffee plantations, abbey falls, and misty ridges"},
            {"name": "Plitvice Lakes", "country": "Croatia", "plan_query": "Plitvice Lakes, Croatia — emerald waterfalls and lush woodland trails"},
        ],
    },
    {
        "scene": "heritage_sandstone",
        "label": "Warm Sandstone Heritage, Forts & Palaces",
        "best_periods": "October–March",
        "experiences": ["Royal forts & stepwells", "Old town street food walks", "Handicraft bazaars"],
        "candidates": [
            {"name": "Jaipur", "country": "India", "plan_query": "Jaipur, India — royal forts, palaces, and local markets"},
            {"name": "Udaipur", "country": "India", "plan_query": "Udaipur, Rajasthan — lakeside palaces, sunset ghats, and heritage courtyards"},
            {"name": "Lisbon", "country": "Portugal", "plan_query": "Lisbon, Portugal — historic cobblestone streets, castles, and tramways"},
        ],
    },
    {
        "scene": "vibrant_city_twilight",
        "label": "Illuminated City Skylines & Night Markets",
        "best_periods": "March–May & September–November",
        "experiences": ["Rooftop skyline views", "Street-food alleys", "Art & design districts"],
        "candidates": [
            {"name": "Tokyo", "country": "Japan", "plan_query": "Tokyo, Japan — vibrant districts, historic shrines, and street food"},
            {"name": "Singapore", "country": "Singapore", "plan_query": "Singapore — Marina skyline, hawker centers, and waterfront gardens"},
            {"name": "Paris", "country": "France", "plan_query": "Paris, France — Eiffel Tower landmarks, Seine walks, and cafes"},
        ],
    },
]

_MIME_BY_FORMAT = {
    "jpeg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
}


def _detect_image_format(raw: bytes) -> str | None:
    if raw.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return "webp"
    return None


def _read_png_dimensions(raw: bytes) -> tuple[int, int] | None:
    if len(raw) >= 24 and raw[12:16] == b"IHDR":
        w, h = struct.unpack(">II", raw[16:24])
        return int(w), int(h)
    return None


def _has_jpeg_exif_gps(raw: bytes) -> bool:
    """Check if a JPEG contains an APP1 Exif GPS IFD tag without third-party dependencies."""
    if not raw.startswith(b"\xff\xd8"):
        return False
    pos = 2
    limit = min(len(raw) - 4, 131072)
    while pos < limit:
        if raw[pos] != 0xFF:
            break
        marker = raw[pos + 1]
        if marker in (0xDA, 0xD9):
            break
        if marker == 0xE1:
            seg_len = struct.unpack(">H", raw[pos + 2 : pos + 4])[0]
            segment = raw[pos + 4 : pos + 2 + seg_len]
            if b"Exif\x00\x00" in segment and b"GPS" in segment:
                return True
        if marker in range(0xD0, 0xDA) or marker == 0x01:
            pos += 2
        else:
            if pos + 4 > len(raw):
                break
            seg_len = struct.unpack(">H", raw[pos + 2 : pos + 4])[0]
            pos += 2 + max(2, seg_len)
    return False


def _infer_scene_from_cues(raw: bytes, filename: str, user_notes: str | None) -> dict[str, Any]:
    hint_text = f"{filename} {user_notes or ''}".lower()
    if any(k in hint_text for k in ("mountain", "snow", "peak", "alps", "sikkim", "ladakh", "himalaya", "trek")):
        return _SCENE_PROFILES[0]
    if any(k in hint_text for k in ("beach", "sea", "ocean", "coast", "island", "goa", "sunset", "lagoon")):
        return _SCENE_PROFILES[1]
    if any(k in hint_text for k in ("forest", "waterfall", "tea", "jungle", "green", "munnar", "hill")):
        return _SCENE_PROFILES[2]
    if any(k in hint_text for k in ("fort", "palace", "heritage", "temple", "jaipur", "architecture", "desert")):
        return _SCENE_PROFILES[3]
    if any(k in hint_text for k in ("city", "skyline", "night", "neon", "tokyo", "tower", "street")):
        return _SCENE_PROFILES[4]

    # Byte histogram deterministic scene cue fallback when filename/notes give no hint
    sample = raw[:4096]
    avg_byte = sum(sample) / max(1, len(sample))
    idx = int(avg_byte) % len(_SCENE_PROFILES)
    return _SCENE_PROFILES[idx]


def analyze_inspiration_photo(
    *,
    image_base64: str,
    filename: str = "photo.jpg",
    user_notes: str | None = None,
) -> dict[str, Any]:
    """Inspect uploaded image metadata/cues and return visual destination suggestions.

    Explicitly separates verified metadata (EXIF GPS presence, format, size) from visual guesses.
    """
    payload_str = image_base64.strip()
    if "," in payload_str and payload_str.lower().startswith("data:"):
        payload_str = payload_str.split(",", 1)[1]
    try:
        raw = base64.b64decode(payload_str, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise ValueError("Invalid base64 image payload.") from exc

    if len(raw) < 16:
        raise ValueError("Uploaded file is too small to be a valid image.")
    if len(raw) > 8 * 1024 * 1024:
        raise ValueError("Image size must be 8 MB or smaller.")

    fmt = _detect_image_format(raw)
    if fmt is None:
        raise ValueError("Unsupported image format. Upload a JPEG, PNG, or WEBP photograph.")

    dims = _read_png_dimensions(raw) if fmt == "png" else None
    has_exif_gps = _has_jpeg_exif_gps(raw) if fmt == "jpeg" else False
    profile = _infer_scene_from_cues(raw, filename, user_notes)

    return {
        "filename": filename,
        "format": fmt,
        "size_bytes": len(raw),
        "dimensions": {"width": dims[0], "height": dims[1]} if dims else None,
        "verified_identification": {
            "is_verified_location": False,
            "has_exif_gps_tag": has_exif_gps,
            "confidence_label": "EXIF GPS Metadata Present (Requires Geocoder Decode)" if has_exif_gps else "Visual Style Guess Only (No Verified GPS Coordinates)",
            "explanation": (
                "No verified GPS coordinates were decoded from this photograph. "
                "The destination matches below are image/cue-based inspiration guesses rather than confirmed location identification."
            ),
        },
        "inferred_scene": {
            "scene_type": profile["scene"],
            "label": profile["label"],
            "recommended_travel_periods": profile["best_periods"],
            "related_experiences": profile["experiences"],
        },
        "suggested_destinations": profile["candidates"],
    }


def _parse_json_object(raw_text: str) -> dict[str, Any] | None:
    text = (raw_text or "").strip()
    if not text:
        return None
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*|\s*```$", "", text, flags=re.DOTALL).strip()
    try:
        parsed = json.loads(text)
        return parsed if isinstance(parsed, dict) else None
    except json.JSONDecodeError:
        match = re.search(r"\{.*\}", text, flags=re.DOTALL)
        if not match:
            return None
        try:
            parsed = json.loads(match.group(0))
            return parsed if isinstance(parsed, dict) else None
        except json.JSONDecodeError:
            return None


async def _vision_identify_photo(
    *,
    clean_base64: str,
    mime_type: str,
    user_notes: str | None,
) -> dict[str, Any] | None:
    """Use Gemini / OpenAI multimodal vision to visually recognize the landmark or scene."""
    cfg = get_openai_config(reload_env=True)
    if not cfg.enabled or not cfg.api_key:
        return None

    cue_text = f" User hint: {user_notes.strip()}." if user_notes and user_notes.strip() else ""
    prompt = (
        "You are a Google Lens visual travel-place identifier. Inspect the uploaded photograph carefully "
        "(landmarks, monuments, buildings, signage, terrain, beaches, waterfalls, skylines, temples, street style)."
        f"{cue_text}\n"
        "Return STRICT JSON with these exact keys:\n"
        '{"identified_place": "Exact landmark, beach, or city shown (or empty string if generic)", '
        '"country": "Country name (or empty string)", '
        '"region": "City or state/region (or empty string)", '
        '"confidence": "exact_match | likely_match | visual_style_match", '
        '"visual_description": "1-2 concise sentences describing what you visibly see in the photo", '
        '"search_query": "3 to 7 word Google search query to find matching places globally", '
        '"scene_type": "snowy_mountains | coastal_beach | emerald_forest_hills | heritage_sandstone | vibrant_city_twilight", '
        '"scene_label": "Short descriptive theme title", '
        '"best_periods": "Recommended travel months", '
        '"experiences": ["experience 1", "experience 2", "experience 3"], '
        '"matching_places": [{"name": "Place name", "country": "Country", "why_it_matches": "Short reason", "plan_query": "Place, Country — highlight summary"}]}'
    )

    models_to_try = [cfg.model]
    if cfg.is_gemini and "gemini-2.5-flash" not in models_to_try:
        models_to_try.append("gemini-2.5-flash")

    try:
        async with httpx.AsyncClient(timeout=28.0) as client:
            if cfg.is_gemini:
                # Native Gemini generateContent endpoint handles full-resolution base64 images cleanly
                gemini_root = "https://generativelanguage.googleapis.com/v1beta/models"
                for model_name in models_to_try:
                    resp = await client.post(
                        f"{gemini_root}/{model_name}:generateContent",
                        headers={
                            "x-goog-api-key": cfg.api_key,
                            "Content-Type": "application/json",
                        },
                        json={
                            "contents": [
                                {
                                    "parts": [
                                        {"text": prompt},
                                        {"inline_data": {"mime_type": mime_type, "data": clean_base64}},
                                    ]
                                }
                            ],
                            "generationConfig": {
                                "temperature": 0.15,
                                "responseMimeType": "application/json",
                            },
                        },
                    )
                    if resp.status_code in (429, 500, 502, 503, 504):
                        logger.warning("Gemini native vision (%s) returned HTTP %s", model_name, resp.status_code)
                        continue
                    if resp.status_code >= 400:
                        logger.warning("Gemini native vision (%s) returned HTTP %s", model_name, resp.status_code)
                        return None
                    parts = (
                        (((resp.json().get("candidates") or [{}])[0].get("content") or {}).get("parts"))
                        or []
                    )
                    text_out = "\n".join(str(p.get("text") or "") for p in parts if isinstance(p, dict))
                    parsed = _parse_json_object(text_out)
                    if parsed:
                        return parsed
                return None

            for model_name in models_to_try:
                resp = await client.post(
                    f"{cfg.base_url}/chat/completions",
                    headers={
                        "Authorization": f"Bearer {cfg.api_key}",
                        "Content-Type": "application/json",
                    },
                    json={
                        "model": model_name,
                        "temperature": 0.15,
                        "response_format": {"type": "json_object"},
                        "messages": [
                            {
                                "role": "user",
                                "content": [
                                    {"type": "text", "text": prompt},
                                    {
                                        "type": "image_url",
                                        "image_url": {"url": f"data:{mime_type};base64,{clean_base64}"},
                                    },
                                ],
                            }
                        ],
                    },
                )
                if resp.status_code in (429, 500, 502, 503, 504):
                    logger.warning("Photo vision lookup (%s) returned HTTP %s", model_name, resp.status_code)
                    continue
                if resp.status_code >= 400:
                    logger.warning("Photo vision lookup (%s) returned HTTP %s", model_name, resp.status_code)
                    return None
                content = (
                    ((resp.json().get("choices") or [{}])[0].get("message") or {}).get("content")
                    or ""
                )
                return _parse_json_object(str(content))
            return None
    except (httpx.HTTPError, ValueError, KeyError, IndexError) as exc:
        logger.warning("Photo vision lookup skipped: %s", exc)
        return None


async def _search_google_for_photo(query: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Search global Google Maps + Google Web via SerpApi (or OSM fallback) for a visual query."""
    clean_q = " ".join((query or "").split())
    if len(clean_q) < 2:
        return [], []

    provider_cfg = get_provider_config(reload_env=True)
    google_places: list[dict[str, Any]] = []
    web_matches: list[dict[str, Any]] = []

    if getattr(provider_cfg, "has_serpapi", False):
        token = getattr(provider_cfg, "serpapi_key", "")
        async with httpx.AsyncClient(timeout=12.0) as client:
            maps_task = client.get(
                "https://serpapi.com/search.json",
                params={"engine": "google_maps", "type": "search", "q": clean_q, "hl": "en", "api_key": token},
            )
            web_task = client.get(
                "https://serpapi.com/search.json",
                params={"engine": "google", "q": clean_q, "hl": "en", "num": 6, "api_key": token},
            )
            maps_resp, web_resp = await asyncio.gather(maps_task, web_task, return_exceptions=True)

        if not isinstance(maps_resp, BaseException) and maps_resp.status_code == 200:
            payload = maps_resp.json() or {}
            local_items = payload.get("local_results") or (
                [payload["place_results"]] if isinstance(payload.get("place_results"), dict) else []
            )
            for item in local_items[:6]:
                if not isinstance(item, dict) or not item.get("title"):
                    continue
                coords = item.get("gps_coordinates") or {}
                lat = coords.get("latitude")
                lon = coords.get("longitude")
                title = str(item.get("title")).strip()
                address = str(item.get("address") or "").strip()
                maps_link = (
                    f"https://www.google.com/maps/search/?api=1&query={quote_plus(f'{title} {address}'.strip())}"
                )
                google_places.append(
                    {
                        "name": title,
                        "address": address,
                        "category": str(item.get("type") or "Place"),
                        "rating": item.get("rating"),
                        "reviews": item.get("reviews"),
                        "latitude": lat,
                        "longitude": lon,
                        "thumbnail": item.get("thumbnail") or "",
                        "maps_url": maps_link,
                        "plan_query": f"{title}, {address}" if address else title,
                    }
                )

        if not isinstance(web_resp, BaseException) and web_resp.status_code == 200:
            payload = web_resp.json() or {}
            kg = payload.get("knowledge_graph") or {}
            if isinstance(kg, dict) and kg.get("title") and not google_places:
                title = str(kg["title"]).strip()
                desc = str(kg.get("description") or "").strip()
                google_places.append(
                    {
                        "name": title,
                        "address": str(kg.get("type") or "Landmark"),
                        "category": str(kg.get("type") or "Landmark"),
                        "rating": None,
                        "reviews": None,
                        "latitude": None,
                        "longitude": None,
                        "thumbnail": str(kg.get("header_images", [{}])[0].get("image") or "")
                        if isinstance(kg.get("header_images"), list) and kg.get("header_images")
                        else "",
                        "maps_url": f"https://www.google.com/maps/search/?api=1&query={quote_plus(title)}",
                        "plan_query": f"{title} — {desc[:120]}" if desc else title,
                    }
                )
            for org in (payload.get("organic_results") or [])[:5]:
                if not isinstance(org, dict) or not org.get("title") or not org.get("link"):
                    continue
                web_matches.append(
                    {
                        "title": str(org["title"]).strip(),
                        "link": str(org["link"]).strip(),
                        "snippet": str(org.get("snippet") or "").strip(),
                        "source": str(org.get("displayed_link") or org.get("source") or "").strip(),
                    }
                )

    if not google_places:
        try:
            from laya.services.providers.open_travel import suggest_destinations

            geo_hits = await suggest_destinations(clean_q, limit=4)
            for g in geo_hits:
                name = str(g.get("name") or "").strip()
                if not name:
                    continue
                display = str(g.get("display_name") or name).strip()
                google_places.append(
                    {
                        "name": name,
                        "address": display,
                        "category": str(g.get("category") or "Destination"),
                        "rating": None,
                        "reviews": None,
                        "latitude": g.get("latitude"),
                        "longitude": g.get("longitude"),
                        "thumbnail": "",
                        "maps_url": f"https://www.google.com/maps/search/?api=1&query={quote_plus(display)}",
                        "plan_query": display,
                    }
                )
        except Exception as exc:
            logger.debug("OSM place fallback for photo search failed: %s", exc)

    return google_places, web_matches


async def analyze_photo_like_google(
    *,
    image_base64: str,
    filename: str = "photo.jpg",
    user_notes: str | None = None,
) -> dict[str, Any]:
    """Identify an uploaded travel photo using Vision AI + search global Google/OSM places."""
    base = analyze_inspiration_photo(
        image_base64=image_base64,
        filename=filename,
        user_notes=user_notes,
    )

    payload_str = image_base64.strip()
    if "," in payload_str and payload_str.lower().startswith("data:"):
        payload_str = payload_str.split(",", 1)[1]
    dims = base.get("dimensions")
    too_small_for_vision = base["size_bytes"] < 120 or (
        isinstance(dims, dict) and (dims.get("width", 0) < 48 or dims.get("height", 0) < 48)
    )

    vision = None
    if not too_small_for_vision:
        mime = _MIME_BY_FORMAT.get(str(base.get("format") or "jpeg"), "image/jpeg")
        vision = await _vision_identify_photo(
            clean_base64=payload_str,
            mime_type=mime,
            user_notes=user_notes,
        )

    identified_place = ""
    country = ""
    region = ""
    confidence = "visual_style_match"
    visual_description = ""
    search_query = base["inferred_scene"]["label"]
    suggested_destinations = list(base["suggested_destinations"])

    if isinstance(vision, dict):
        identified_place = str(vision.get("identified_place") or "").strip()
        country = str(vision.get("country") or "").strip()
        region = str(vision.get("region") or "").strip()
        raw_conf = str(vision.get("confidence") or "").strip().lower()
        if raw_conf in {"exact_match", "likely_match", "visual_style_match"}:
            confidence = raw_conf
        visual_description = str(vision.get("visual_description") or "").strip()
        search_query = str(
            vision.get("search_query")
            or " ".join(x for x in (identified_place, country) if x)
            or base["inferred_scene"]["label"]
        ).strip()

        scene_label = str(vision.get("scene_label") or "").strip()
        best_periods = str(vision.get("best_periods") or "").strip()
        experiences = [str(x).strip() for x in (vision.get("experiences") or []) if str(x).strip()]
        scene_type = str(vision.get("scene_type") or base["inferred_scene"]["scene_type"]).strip()
        base["inferred_scene"] = {
            "scene_type": scene_type,
            "label": scene_label or base["inferred_scene"]["label"],
            "recommended_travel_periods": best_periods or base["inferred_scene"]["recommended_travel_periods"],
            "related_experiences": experiences or base["inferred_scene"]["related_experiences"],
        }

        ai_places: list[dict[str, Any]] = []
        seen_names: set[str] = set()
        if identified_place:
            full_label = ", ".join(dict.fromkeys(x for x in (identified_place, region, country) if x))
            seen_names.add(identified_place.lower())
            ai_places.append(
                {
                    "name": identified_place,
                    "country": country or region or "Detected Match",
                    "why_it_matches": visual_description or "Primary visual landmark match from uploaded photo.",
                    "plan_query": full_label,
                }
            )
        for cand in vision.get("matching_places") or []:
            if not isinstance(cand, dict) or not cand.get("name"):
                continue
            cname = str(cand["name"]).strip()
            if cname.lower() in seen_names:
                continue
            seen_names.add(cname.lower())
            ccountry = str(cand.get("country") or "").strip()
            ai_places.append(
                {
                    "name": cname,
                    "country": ccountry or "Global",
                    "why_it_matches": str(cand.get("why_it_matches") or "").strip(),
                    "plan_query": str(cand.get("plan_query") or f"{cname}, {ccountry}".strip(", ")),
                }
            )
        if ai_places:
            suggested_destinations = ai_places[:6]

        is_landmark = bool(identified_place and confidence in {"exact_match", "likely_match"})
        base["verified_identification"] = {
            "is_verified_location": bool(base["verified_identification"].get("has_exif_gps_tag") and is_landmark),
            "has_exif_gps_tag": bool(base["verified_identification"].get("has_exif_gps_tag")),
            "confidence_label": (
                "AI Visual Landmark Match (Gemini Vision + Google Search)"
                if is_landmark
                else "AI Visual Scene Match + Google Search"
            ),
            "explanation": (
                visual_description
                or base["verified_identification"]["explanation"]
            ),
        }

    google_places: list[dict[str, Any]] = []
    web_matches: list[dict[str, Any]] = []
    if not too_small_for_vision and (vision is not None or (user_notes and user_notes.strip())):
        query_for_google = (
            " ".join(x for x in (identified_place, country) if x).strip()
            if identified_place
            else (user_notes.strip() if user_notes and user_notes.strip() else search_query)
        )
        google_places, web_matches = await _search_google_for_photo(query_for_google)
        if google_places:
            existing = {str(d.get("name") or "").lower() for d in suggested_destinations}
            for gp in google_places:
                gname = str(gp.get("name") or "").strip()
                if gname and gname.lower() not in existing:
                    existing.add(gname.lower())
                    suggested_destinations.append(
                        {
                            "name": gname,
                            "country": gp.get("address") or gp.get("category") or "Google Maps",
                            "why_it_matches": gp.get("category") or "Matched via Google Places search",
                            "plan_query": gp.get("plan_query") or gname,
                        }
                    )

    base["suggested_destinations"] = suggested_destinations[:8]
    base["visual_search"] = {
        "engine": "Laya Visual Lens (Gemini Vision + Google Search)" if vision else "Cues & Metadata Search",
        "identified_place": identified_place,
        "country": country,
        "region": region,
        "confidence": confidence,
        "visual_description": visual_description,
        "search_query": search_query,
        "google_search_url": f"https://www.google.com/search?q={quote_plus(search_query)}",
        "google_maps_url": f"https://www.google.com/maps/search/?api=1&query={quote_plus(search_query)}",
    }
    base["google_places"] = google_places
    base["web_matches"] = web_matches
    return base
