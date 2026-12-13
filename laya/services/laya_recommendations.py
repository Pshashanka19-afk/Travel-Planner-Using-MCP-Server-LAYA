"""Location-, weather-, and season-aware 'Laya Recommendations' service.

Recommends:
1. Next 3 days' top 3 destinations across India (Place 1, Place 2, Place 3) scored
   from live Open-Meteo 3-day weather forecasts and seasonal/event context.
2. Real local places around the user's current city (e.g., Chennai) using
   OpenStreetMap/Wikipedia discovery, live local weather, and curated city notes.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date, timedelta
from typing import Any

from laya.models import GeoLocation
from laya.services.india_city_guide import get_india_city_guide
from laya.services.places import search_visiting_places_service
from laya.services.weather import get_weather_forecast_service

logger = logging.getLogger(__name__)


_INDIA_DESTINATION_CATALOG: list[dict[str, Any]] = [
    {
        "name": "Munnar",
        "state": "Kerala",
        "query": "Munnar, Kerala, India",
        "region": "south",
        "vibe": "Misty Highlands",
        "image": "/static/assets/dest-munnar.jpg",
        "best_months": [9, 10, 11, 12, 1, 2, 3],
        "events_by_month": {
            12: "Crisp winter tea-estate mist, Eravikulam viewpoints, and cool valley mornings",
            1: "Peak winter clear ridge views and calm spice-plantation trails",
            2: "Pleasant hill breezes and golden tea-garden sunsets",
            3: "Cool morning escapes before summer heat sets in across the plains",
            6: "Lush early monsoon waterfalls across the Western Ghats",
            7: "Full monsoon cascades and emerald mist-covered slopes",
            8: "Post-monsoon greenery and blooming valleys",
            9: "Fresh post-monsoon air, overflowing waterfalls, and clear vistas",
            10: "Pleasant autumn mountain weather and spice harvest vibes",
            11: "Cool early-winter mornings and crisp hilltop sunrises",
        },
        "default_reason": "Emerald tea plantations, waterfalls, and cool Western Ghats mountain air.",
        "nearby_hubs": ["chennai", "bengaluru", "kochi", "coimbatore", "madurai"],
    },
    {
        "name": "Pondicherry",
        "state": "Puducherry",
        "query": "Puducherry, India",
        "region": "south",
        "vibe": "Coastal Heritage",
        "image": "/static/assets/dest-goa.jpg",
        "best_months": [10, 11, 12, 1, 2, 3],
        "events_by_month": {
            12: "Winter coastal breeze along Promenade Beach, White Town cafes, and festive twilight markets",
            1: "Pongal cultural festivities and calm winter seafront mornings",
            2: "Auroville & Pondicherry Heritage Festival season with pleasant evenings",
            10: "Post-summer coastal calm and heritage architecture walks",
            11: "Pleasant sea breeze and quiet French Quarter cycling weather",
        },
        "default_reason": "French Quarter boulevards, seaside promenades, and easy coastal cafés.",
        "nearby_hubs": ["chennai", "bengaluru", "trichy", "madurai"],
    },
    {
        "name": "Hampi",
        "state": "Karnataka",
        "query": "Hampi, Karnataka, India",
        "region": "south",
        "vibe": "UNESCO Heritage",
        "image": "/static/assets/dest-jaipur.jpg",
        "best_months": [10, 11, 12, 1, 2],
        "events_by_month": {
            11: "Hampi Utsav heritage season and pleasant post-monsoon boulder sunsets",
            12: "Ideal cool winter days for exploring Vijayanagara ruins and Tungabhadra coracle rides",
            1: "Crisp winter sunrises from Matanga Hill and open-air temple trails",
            2: "Comfortable dry weather for cycling between Hampi's historic monuments",
            10: "Refreshing early-autumn breeze over Virupaksha Temple and riverbanks",
        },
        "default_reason": "Dramatic boulder landscapes, UNESCO Vijayanagara ruins, and glowing hill sunsets.",
        "nearby_hubs": ["bengaluru", "hyderabad", "chennai", "goa"],
    },
    {
        "name": "Udaipur",
        "state": "Rajasthan",
        "query": "Udaipur, Rajasthan, India",
        "region": "west",
        "vibe": "Royal Lakes",
        "image": "/static/assets/dest-jaipur.jpg",
        "best_months": [10, 11, 12, 1, 2, 3],
        "events_by_month": {
            12: "Shilpgram Crafts Mela winter festival season and golden evenings by Lake Pichola",
            1: "Cool royal winter weather ideal for City Palace and rooftop lake views",
            2: "Pleasant sunlit palace courtyards and calm boat rides",
            3: "Mewar spring cultural atmosphere and warm lakeside nights",
            10: "Festive autumn glow across ghats and Aravalli hills",
            11: "Crisp desert-winter evenings and bustling artisan bazaars",
        },
        "default_reason": "Lakeside marble palaces, Aravalli sunset viewpoints, and vibrant craft bazaars.",
        "nearby_hubs": ["jaipur", "ahmedabad", "delhi", "mumbai"],
    },
    {
        "name": "Jaipur",
        "state": "Rajasthan",
        "query": "Jaipur, Rajasthan, India",
        "region": "north",
        "vibe": "Royal Heritage",
        "image": "/static/assets/dest-jaipur.jpg",
        "best_months": [10, 11, 12, 1, 2, 3],
        "events_by_month": {
            12: "Cool sunlit winter mornings at Amber Fort and lively Johari Bazaar evenings",
            1: "Jaipur Literature Festival & Kite Festival season with crisp desert skies",
            2: "Mild royal winter temperatures for forts, stepwells, and palace cafés",
            10: "Festive Diwali-season palace illuminations and autumn warmth",
            11: "Pleasant winter onset for heritage walks across the Pink City",
        },
        "default_reason": "Sunlit sandstone forts, Hawa Mahal heritage lanes, and artisan courtyard markets.",
        "nearby_hubs": ["delhi", "agra", "udaipur", "ahmedabad"],
    },
    {
        "name": "Goa",
        "state": "Goa",
        "query": "Goa, India",
        "region": "west",
        "vibe": "Breeze & Coast",
        "image": "/static/assets/dest-goa.jpg",
        "best_months": [11, 12, 1, 2, 3],
        "events_by_month": {
            12: "Peak December coastal season — Serendipity Arts Festival vibe, golden beaches, and cool sea breeze",
            1: "Sunny beach days, heritage Latin Quarter walks, and calm Arabian Sea sunsets",
            2: "Goa Carnival season with pleasant coastal weather and live beach shacks",
            11: "Fresh post-monsoon greenery, quiet coves, and warm sunlit shores",
            6: "Lush green monsoon spice plantations and dramatic coastal forts",
            7: "Monsoon Dudhsagar waterfalls and peaceful misty backwaters",
        },
        "default_reason": "Golden Arabian Sea beaches, Portuguese heritage forts, and sunset coastal dining.",
        "nearby_hubs": ["mumbai", "pune", "bengaluru", "hyderabad"],
    },
    {
        "name": "Kochi",
        "state": "Kerala",
        "query": "Kochi, Kerala, India",
        "region": "south",
        "vibe": "Backwaters & Art",
        "image": "/static/assets/dest-munnar.jpg",
        "best_months": [11, 12, 1, 2, 3],
        "events_by_month": {
            12: "Cochin Carnival & Fort Kochi winter art season with breezy harbor sunsets",
            1: "Pleasant coastal mornings by Chinese fishing nets and spice markets",
            2: "Mild backwater weather and historic Mattancherry walks",
            11: "Refreshing post-monsoon sea air and Water Metro harbor rides",
        },
        "default_reason": "Historic Fort Kochi spice lanes, Chinese fishing nets, and serene backwaters.",
        "nearby_hubs": ["chennai", "bengaluru", "coimbatore", "kochi"],
    },
    {
        "name": "Coorg (Madikeri)",
        "state": "Karnataka",
        "query": "Madikeri, Coorg, Karnataka, India",
        "region": "south",
        "vibe": "Coffee Highlands",
        "image": "/static/assets/dest-munnar.jpg",
        "best_months": [10, 11, 12, 1, 2, 3, 4, 5],
        "events_by_month": {
            12: "Coffee harvest season with cool misty mornings and Abbey Falls trails",
            1: "Crisp winter forest walks and golden Raja's Seat valley views",
            2: "Fragrant coffee-blossom season and pleasant hill station weather",
            3: "Cool shaded estate escapes from city heat",
            4: "Refreshing summer hill retreat surrounded by evergreen forests",
            5: "Pre-monsoon mist and calm plantation stays",
        },
        "default_reason": "Fragrant coffee estates, misty viewpoints, and cascading forest waterfalls.",
        "nearby_hubs": ["bengaluru", "mysuru", "chennai", "mangaluru"],
    },
    {
        "name": "Gangtok & Sikkim",
        "state": "Sikkim",
        "query": "Gangtok, Sikkim, India",
        "region": "northeast",
        "vibe": "Himalayan Ridges",
        "image": "/static/assets/hero-travel.jpg",
        "best_months": [3, 4, 5, 10, 11, 12],
        "events_by_month": {
            12: "Crystal-clear winter Himalayan views of Kanchenjunga and Losoong cultural spirit",
            3: "Spring rhododendron blooms along mountain passes and monastery trails",
            4: "Clear crisp Himalayan skies and vibrant valley blossoms",
            5: "Pleasant alpine weather before summer clouds arrive",
            10: "Post-monsoon crystal clarity over Kanchenjunga peaks",
            11: "Cool crisp mountain mornings and peaceful monastery visits",
        },
        "default_reason": "Snow-dusted Kanchenjunga panoramas, serene monasteries, and alpine lakes.",
        "nearby_hubs": ["kolkata", "siliguri", "guwahati"],
    },
    {
        "name": "Kodaikanal",
        "state": "Tamil Nadu",
        "query": "Kodaikanal, Tamil Nadu, India",
        "region": "south",
        "vibe": "Cloud Forests",
        "image": "/static/assets/dest-munnar.jpg",
        "best_months": [1, 2, 3, 4, 5, 9, 10, 11, 12],
        "events_by_month": {
            12: "Crisp winter pine-forest walks, misty Coaker's Walk, and calm Kodaikanal Lake boating",
            1: "Clear chilly hill mornings and starlit winter nights",
            4: "Cool summer escape from Tamil Nadu's coastal heat",
            5: "Summer flower show season and refreshing 20°C mountain air",
        },
        "default_reason": "Pine forests, misty valley cliffs, and serene lakeside walks in the Palani Hills.",
        "nearby_hubs": ["chennai", "madurai", "coimbatore", "bengaluru"],
    },
    {
        "name": "Leh, Ladakh",
        "state": "Ladakh",
        "query": "Leh, Ladakh, India",
        "region": "north",
        "vibe": "High Himalayas",
        "image": "/static/assets/hero-travel.jpg",
        "best_months": [5, 6, 7, 8, 9],
        "events_by_month": {
            6: "Hemis Festival season & clear high-altitude passes",
            7: "Peak summer window for Pangong Lake and Nubra Valley",
            8: "Sunny Himalayan valleys and clear turquoise mountain lakes",
            9: "Golden autumn willow valleys and fewer crowds",
        },
        "default_reason": "High-altitude monasteries, turquoise Pangong waters, and dramatic mountain passes.",
        "nearby_hubs": ["delhi", "chandigarh", "srinagar"],
    },
    {
        "name": "Rann of Kutch",
        "state": "Gujarat",
        "query": "Bhuj, Kutch, Gujarat, India",
        "region": "west",
        "vibe": "White Desert & Culture",
        "image": "/static/assets/dest-jaipur.jpg",
        "best_months": [11, 12, 1, 2],
        "events_by_month": {
            12: "Rann Utsav festival in full swing — folk music, Kutchi crafts, and moonlit white salt desert",
            1: "Rann Utsav winter season with crisp starry desert nights",
            2: "Mild desert mornings and vibrant artisan villages before winter closes",
            11: "Opening weeks of Rann Utsav under clear desert skies",
        },
        "default_reason": "Endless white salt flats under moonlight, folk culture, and Kutchi heritage crafts.",
        "nearby_hubs": ["ahmedabad", "mumbai", "surat"],
    },
    {
        "name": "Varanasi",
        "state": "Uttar Pradesh",
        "query": "Varanasi, Uttar Pradesh, India",
        "region": "north",
        "vibe": "Sacred Ghats",
        "image": "/static/assets/dest-jaipur.jpg",
        "best_months": [10, 11, 12, 1, 2, 3],
        "events_by_month": {
            11: "Dev Deepawali illuminated ghats and pleasant river breezes",
            12: "Misty Ganga dawn boat rides and cool comfortable heritage exploration",
            1: "Crisp winter mornings along ancient ghats and Sarnath trails",
            2: "Mahashivratri cultural atmosphere and mild spring mornings",
        },
        "default_reason": "Dawn boat rides on the Ganga, timeless evening Aarti, and ancient alleyway culture.",
        "nearby_hubs": ["lucknow", "delhi", "patna", "kolkata"],
    },
]


_LOCAL_CITY_HIGHLIGHTS: dict[str, dict[str, Any]] = {
    "chennai": {
        "season_note": "Margazhi Music & Dance Season vibes in Mylapore and pleasant coastal mornings along Marina & Elliot's Beach.",
        "nearby_spots": ["Mahabalipuram Shore Temple", "DakshinaChitra Heritage Museum", "Pulicat Lake"],
    },
    "bengaluru": {
        "season_note": "Cool breezy mornings across Cubbon Park and Lalbagh, plus easy drives to Nandi Hills sunrises.",
        "nearby_spots": ["Nandi Hills", "Bannerghatta Biological Park", "Mysuru Palace"],
    },
    "mumbai": {
        "season_note": "Pleasant sea-breeze evenings along Marine Drive, Colaba heritage walks, and ferry rides to Elephanta Caves.",
        "nearby_spots": ["Elephanta Caves", "Alibaug Coast", "Lonavala Hills"],
    },
    "delhi": {
        "season_note": "Crisp sunlit winter afternoons ideal for Humayun's Tomb, Lodhi Art District, and Old Delhi food walks.",
        "nearby_spots": ["Agra Taj Mahal", "Sultanpur Bird Sanctuary", "Neemrana Fort"],
    },
    "hyderabad": {
        "season_note": "Comfortable weather for Golconda Fort climbs, Charminar bazaar walks, and Hussain Sagar evenings.",
        "nearby_spots": ["Golconda Fort", "Ramoji Film City", "Ananthagiri Hills"],
    },
    "kolkata": {
        "season_note": "Festive winter cultural spirit across Park Street, Victoria Memorial gardens, and Hooghly riverfront.",
        "nearby_spots": ["Victoria Memorial", "Sundarbans Gateway", "Shantiniketan"],
    },
}


def _city_matches(a: str, b: str) -> bool:
    clean_a = a.strip().lower().split(",")[0].strip()
    clean_b = b.strip().lower().split(",")[0].strip()
    if not clean_a or not clean_b:
        return False
    return clean_a == clean_b or clean_a in clean_b or clean_b in clean_a


def _city_region(city: str) -> str:
    low = city.lower()
    if any(k in low for k in ("chennai", "madras", "bengaluru", "bangalore", "kochi", "hyderabad", "madurai", "mysuru", "coimbatore", "trivandrum", "pondicherry", "puducherry")):
        return "south"
    if any(k in low for k in ("mumbai", "pune", "goa", "ahmedabad", "surat", "udaipur", "nagpur")):
        return "west"
    if any(k in low for k in ("kolkata", "guwahati", "siliguri", "gangtok", "bhubaneswar", "patna")):
        return "northeast"
    return "north"


def _summarize_weather_window(forecast: dict[str, Any] | None, target_dates: list[str]) -> dict[str, Any]:
    if not forecast or not isinstance(forecast, dict):
        return {
            "available": False,
            "summary": "Live forecast unavailable right now",
            "avg_max_c": None,
            "avg_min_c": None,
            "max_rain_pct": None,
            "comfort_score": 0.0,
            "days": [],
        }

    raw_days = forecast.get("days") or []
    selected_days = [d for d in raw_days if str(d.get("date")) in target_dates] or raw_days[:3]
    max_temps = [float(d["temp_max_c"]) for d in selected_days if d.get("temp_max_c") is not None]
    min_temps = [float(d["temp_min_c"]) for d in selected_days if d.get("temp_min_c") is not None]
    rains = [float(d["precipitation_probability_max"]) for d in selected_days if d.get("precipitation_probability_max") is not None]

    avg_max = round(sum(max_temps) / len(max_temps), 1) if max_temps else forecast.get("current_temp_c")
    avg_min = round(sum(min_temps) / len(min_temps), 1) if min_temps else None
    max_rain = round(max(rains), 0) if rains else None

    # Score pleasant travel weather (ideal 16-29°C daytime, low rain)
    comfort = 15.0
    if avg_max is not None:
        if 18 <= float(avg_max) <= 29:
            comfort += 22.0
        elif 12 <= float(avg_max) <= 33:
            comfort += 12.0
        else:
            comfort += 3.0
    if max_rain is not None:
        if max_rain <= 20:
            comfort += 15.0
        elif max_rain <= 45:
            comfort += 8.0
        else:
            comfort -= 5.0

    cond = (
        selected_days[0].get("weather_summary")
        if selected_days and selected_days[0].get("weather_summary")
        else forecast.get("current_summary")
        or "Clear to partly cloudy"
    )
    if avg_min is not None and avg_max is not None:
        summary = f"{cond} · {round(avg_min)}°C–{round(avg_max)}°C"
    elif avg_max is not None:
        summary = f"{cond} · ~{round(avg_max)}°C"
    else:
        summary = str(cond)
    if max_rain is not None:
        summary += f" · {int(max_rain)}% rain risk"

    return {
        "available": True,
        "summary": summary,
        "condition": cond,
        "avg_max_c": avg_max,
        "avg_min_c": avg_min,
        "max_rain_pct": max_rain,
        "comfort_score": comfort,
        "days": selected_days[:3],
    }


def _score_candidate(
    dest: dict[str, Any],
    *,
    month: int,
    user_city: str,
    user_region: str,
    weather_info: dict[str, Any],
) -> float:
    score = 0.0
    if month in dest["best_months"]:
        score += 35.0
    if month in dest.get("events_by_month", {}):
        score += 12.0
    low_city = user_city.lower()
    if any(hub in low_city for hub in dest.get("nearby_hubs", [])):
        score += 14.0
    elif dest["region"] == user_region:
        score += 7.0
    score += float(weather_info.get("comfort_score") or 0.0)
    return round(score, 2)


async def get_laya_recommendations_service(
    *,
    user_city: str = "Chennai",
    user_name: str | None = None,
    gender: str = "neutral",
    lat: float | None = None,
    lon: float | None = None,
    days: int = 3,
    reference_date: date | None = None,
) -> dict[str, Any]:
    """Generate Laya's next-3-days India recommendations + local places around user_city."""
    clean_city = (user_city or "").strip() or "Chennai"
    short_city = clean_city.split(",")[0].strip()
    clamped_days = max(1, min(7, int(days)))
    base_date = reference_date or date.today()
    target_dates = [(base_date + timedelta(days=i)).isoformat() for i in range(clamped_days)]
    start_str = target_dates[0]
    end_str = target_dates[-1]
    month = base_date.month
    user_region = _city_region(short_city)

    # Pick top seasonal candidates (excluding user's own home city)
    eligible = [d for d in _INDIA_DESTINATION_CATALOG if not _city_matches(d["name"], short_city)]
    # Pre-sort by seasonal fit + hub proximity to fetch live weather for top 6 candidates
    eligible.sort(
        key=lambda d: (
            -(35 if month in d["best_months"] else 0)
            -(14 if any(h in short_city.lower() for h in d.get("nearby_hubs", [])) else 0)
            -(10 if month in d.get("events_by_month", {}) else 0)
        )
    )
    shortlist = eligible[:6]

    async def _safe_weather(loc: str) -> dict[str, Any] | None:
        try:
            return await asyncio.wait_for(
                get_weather_forecast_service(loc, start_date=start_str, end_date=end_str),
                timeout=8.0,
            )
        except Exception as exc:
            logger.debug("Weather lookup skipped for %s: %s", loc, exc)
            return None

    async def _safe_local_places() -> dict[str, Any]:
        try:
            geo = (
                GeoLocation(query=clean_city, display_name=clean_city, latitude=lat, longitude=lon)
                if lat is not None and lon is not None
                else None
            )
            return await asyncio.wait_for(
                search_visiting_places_service(
                    clean_city,
                    limit=8,
                    page=1,
                    page_size=8,
                    sort_by="distance" if (lat is not None and lon is not None) else "relevance",
                    lat=lat,
                    lon=lon,
                    radius_km=35.0,
                    persist_search=False,
                    geo=geo,
                ),
                timeout=10.0,
            )
        except Exception as exc:
            logger.debug("Local places lookup skipped for %s: %s", clean_city, exc)
            return {"places": [], "resolved_location": clean_city, "source": "unavailable"}

    weather_tasks = [_safe_weather(d["query"]) for d in shortlist]
    local_weather_task = _safe_weather(clean_city)
    local_places_task = _safe_local_places()

    results = await asyncio.gather(*weather_tasks, local_weather_task, local_places_task, return_exceptions=True)
    candidate_weathers = results[: len(shortlist)]
    local_weather_raw = results[len(shortlist)]
    local_places_raw = results[len(shortlist) + 1]

    if isinstance(local_weather_raw, Exception):
        local_weather_raw = None
    if isinstance(local_places_raw, Exception) or not isinstance(local_places_raw, dict):
        local_places_raw = {"places": [], "resolved_location": clean_city, "source": "unavailable"}

    home_weather = _summarize_weather_window(local_weather_raw, target_dates)

    scored_cards: list[dict[str, Any]] = []
    for idx, dest in enumerate(shortlist):
        raw_w = candidate_weathers[idx] if not isinstance(candidate_weathers[idx], Exception) else None
        w_summary = _summarize_weather_window(raw_w, target_dates)
        score = _score_candidate(
            dest,
            month=month,
            user_city=short_city,
            user_region=user_region,
            weather_info=w_summary,
        )
        event_reason = dest.get("events_by_month", {}).get(month) or dest["default_reason"]
        weather_reason = (
            f"Live {clamped_days}-day forecast: {w_summary['summary']}."
            if w_summary["available"]
            else "Ideal seasonal travel window right now."
        )
        contrast_note = ""
        if (
            home_weather["available"]
            and w_summary["available"]
            and home_weather["avg_max_c"] is not None
            and w_summary["avg_max_c"] is not None
            and float(home_weather["avg_max_c"]) - float(w_summary["avg_max_c"]) >= 4.0
        ):
            contrast_note = f" Cooler than {short_city} (~{round(float(home_weather['avg_max_c']))}°C)."

        scored_cards.append(
            {
                "name": dest["name"],
                "state": dest["state"],
                "query": dest["query"],
                "vibe": dest["vibe"],
                "image": dest["image"],
                "score": score,
                "reason": f"{event_reason} {weather_reason}{contrast_note}".strip(),
                "event_highlight": event_reason,
                "weather": w_summary,
                "nearby_from_user_city": any(h in short_city.lower() for h in dest.get("nearby_hubs", [])),
            }
        )

    # Pick top 3 with vibe diversity so user gets 3 distinct Indian experiences
    scored_cards.sort(key=lambda item: -item["score"])
    top_three: list[dict[str, Any]] = []
    seen_vibes: set[str] = set()
    for card in scored_cards:
        if card["vibe"] not in seen_vibes:
            top_three.append(card)
            seen_vibes.add(card["vibe"])
        if len(top_three) == 3:
            break
    for card in scored_cards:
        if len(top_three) == 3:
            break
        if card not in top_three:
            top_three.append(card)

    for rank, card in enumerate(top_three, start=1):
        card["rank"] = rank
        card["day_label"] = f"Place {rank} · Day {rank}"
        card["recommended_date"] = target_dates[min(rank - 1, len(target_dates) - 1)]

    local_places = list(local_places_raw.get("places") or [])[:8]
    city_guide = get_india_city_guide(short_city)
    city_extra = _LOCAL_CITY_HIGHLIGHTS.get(short_city.lower(), {})

    clean_first = (user_name or "").strip().split()[0] if user_name and user_name.strip() else ""
    greeting_prefix = f"Hey {clean_first}! " if clean_first else "Hey! "
    if gender == "male":
        tone_tag = "Ready to roll"
    elif gender == "female":
        tone_tag = "Curated just for you"
    else:
        tone_tag = "Picked for your dates"

    place_names = ", ".join(c["name"] for c in top_three)
    india_intro = (
        f"{greeting_prefix}Since you're in {short_city}, my recommendations for the next {clamped_days} days "
        f"across India ({start_str} to {end_str}) are {place_names} — matched to live weather and seasonal events ({tone_tag})."
    )
    local_intro = (
        f"And for local places right around {short_city} over the next {clamped_days} days:"
    )

    return {
        "user_city": short_city,
        "resolved_user_city": local_places_raw.get("resolved_location") or clean_city,
        "window_days": clamped_days,
        "start_date": start_str,
        "end_date": end_str,
        "headline": f"Laya Recommendations from {short_city}",
        "india_intro": india_intro,
        "local_intro": local_intro,
        "home_weather": home_weather,
        "india_recommendations": top_three,
        "local_places_around": {
            "city": short_city,
            "season_note": city_extra.get("season_note"),
            "suggested_day_trips": city_extra.get("nearby_spots", []),
            "city_guide": city_guide,
            "source": local_places_raw.get("source", "openstreetmap"),
            "count": len(local_places),
            "places": local_places,
        },
    }
