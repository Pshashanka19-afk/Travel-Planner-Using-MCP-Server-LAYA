"""Tests for Laya Recommendations (India top 3 + local places) and cartoon avatar gender support."""

from __future__ import annotations

import asyncio
from datetime import date
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from laya.api.app import create_app
from laya.services.laya_recommendations import get_laya_recommendations_service
from tests.conftest import MockDatabase


@pytest.fixture
def client(mock_db: MockDatabase, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    monkeypatch.setattr("laya.api.app.connect_database", lambda: mock_db)
    monkeypatch.setattr("laya.api.app.close_database", lambda: None)
    monkeypatch.setattr("laya.api.routes.health.get_database", lambda: mock_db)
    monkeypatch.setattr(mock_db, "command", lambda name: {"ok": 1}, raising=False)

    app = create_app()
    with TestClient(app) as tc:
        yield tc


def test_cartoon_avatar_assets_exist() -> None:
    assets_dir = Path(__file__).resolve().parent.parent / "laya" / "frontend" / "assets"
    assert (assets_dir / "avatar-boy.jpg").is_file()
    assert (assets_dir / "avatar-girl.jpg").is_file()
    assert (assets_dir / "avatar-explorer.jpg").is_file()


def test_register_and_switch_boy_girl_character(client: TestClient) -> None:
    boy_reg = client.post(
        "/api/auth/register",
        json={
            "name": "Alex",
            "email": "alex_boy@example.com",
            "password": "password123",
            "gender": "boy",
        },
    )
    assert boy_reg.status_code == 201
    boy_data = boy_reg.json()
    assert boy_data["user"]["gender"] == "male"

    token = boy_data["token"]
    switched = client.patch(
        "/api/auth/profile",
        headers={"Authorization": f"Bearer {token}"},
        json={"gender": "girl"},
    )
    assert switched.status_code == 200
    assert switched.json()["user"]["gender"] == "female"


def test_laya_recommendations_from_chennai_returns_india_top3_and_local_places(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fake_weather(location: str, *, start_date=None, end_date=None, geo=None):
        return {
            "location": location,
            "current_temp_c": 24.0,
            "current_summary": "Clear sky",
            "days": [
                {
                    "date": start_date or "2026-12-13",
                    "weather_summary": "Mostly clear",
                    "temp_min_c": 16.0,
                    "temp_max_c": 24.0,
                    "precipitation_probability_max": 10,
                }
            ],
        }

    async def fake_places(location: str, **kwargs):
        return {
            "resolved_location": "Chennai, Tamil Nadu, India",
            "source": "openstreetmap+wikipedia",
            "places": [
                {
                    "place_id": "osm_1",
                    "name": "Kapaleeshwarar Temple",
                    "category": "Religious Site",
                    "description": "Historic Dravidian temple in Mylapore.",
                    "distance_km": 4.2,
                    "latitude": 13.0338,
                    "longitude": 80.2699,
                    "wikipedia_url": "https://en.wikipedia.org/wiki/Kapaleeshwarar_Temple",
                },
                {
                    "place_id": "osm_2",
                    "name": "Marina Beach",
                    "category": "Beach",
                    "description": "Long urban coastline along the Bay of Bengal.",
                    "distance_km": 3.1,
                    "latitude": 13.05,
                    "longitude": 80.2824,
                },
            ],
        }

    monkeypatch.setattr("laya.services.laya_recommendations.get_weather_forecast_service", fake_weather)
    monkeypatch.setattr("laya.services.laya_recommendations.search_visiting_places_service", fake_places)

    result = asyncio.run(
        get_laya_recommendations_service(
            user_city="Chennai",
            user_name="Shashank",
            gender="male",
            days=3,
            reference_date=date(2026, 12, 13),
        )
    )

    assert result["user_city"] == "Chennai"
    assert result["window_days"] == 3
    assert len(result["india_recommendations"]) == 3
    recommended_names = [item["name"] for item in result["india_recommendations"]]
    assert "Chennai" not in recommended_names
    assert [item["rank"] for item in result["india_recommendations"]] == [1, 2, 3]
    assert all("Live 3-day forecast" in item["reason"] for item in result["india_recommendations"])

    assert "Chennai" in result["india_intro"]
    assert "Chennai" in result["local_intro"]
    local = result["local_places_around"]
    assert local["city"] == "Chennai"
    assert local["count"] == 2
    assert local["places"][0]["name"] == "Kapaleeshwarar Temple"
    assert local["city_guide"]["city"] == "Chennai"
    assert "Mahabalipuram Shore Temple" in local["suggested_day_trips"]


def test_laya_recommendations_endpoint(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    async def fake_service(**kwargs):
        return {
            "user_city": kwargs.get("user_city", "Chennai"),
            "resolved_user_city": "Chennai, India",
            "window_days": 3,
            "start_date": "2026-12-13",
            "end_date": "2026-12-15",
            "headline": "Laya Recommendations from Chennai",
            "india_intro": "Since you're in Chennai...",
            "local_intro": "And for local places right around Chennai:",
            "home_weather": {"available": True, "summary": "Clear · 22°C–29°C"},
            "india_recommendations": [
                {"rank": 1, "day_label": "Place 1 · Day 1", "name": "Munnar", "state": "Kerala", "query": "Munnar, Kerala, India", "vibe": "Misty Highlands", "reason": "Cool winter mist.", "weather": {"summary": "14°C–22°C"}},
                {"rank": 2, "day_label": "Place 2 · Day 2", "name": "Pondicherry", "state": "Puducherry", "query": "Puducherry, India", "vibe": "Coastal Heritage", "reason": "Pleasant sea breeze.", "weather": {"summary": "22°C–29°C"}},
                {"rank": 3, "day_label": "Place 3 · Day 3", "name": "Hampi", "state": "Karnataka", "query": "Hampi, Karnataka, India", "vibe": "UNESCO Heritage", "reason": "Crisp winter sun.", "weather": {"summary": "18°C–28°C"}},
            ],
            "local_places_around": {"city": "Chennai", "count": 1, "places": [{"name": "Marina Beach"}]},
        }

    monkeypatch.setattr("laya.api.routes.discovery.get_laya_recommendations_service", fake_service)
    resp = client.get("/api/recommendations/laya?city=Chennai&days=3")
    assert resp.status_code == 200
    body = resp.json()
    assert body["status"] == "ok"
    assert len(body["india_recommendations"]) == 3
    assert body["local_places_around"]["city"] == "Chennai"


def test_cinematic_intro_auth_and_chat_character_assets_served(client: TestClient) -> None:
    home = client.get("/")
    assert home.status_code == 200
    html = home.text
    for expected in (
        'id="cinematic-auth-canvas"',
        'id="cinematic-auth-caption"',
        'id="cinematic-skip-btn"',
        'id="chat-header-avatar"',
        "/static/js/layaCharacter3d.js",
        "/static/js/cinematicIntroAuth.js",
    ):
        assert expected in html

    char_js = client.get("/static/js/layaCharacter3d.js")
    assert char_js.status_code == 200
    for state_name in (
        '"Idle"',
        '"Walk"',
        '"Turn"',
        '"LookAround"',
        '"Welcome"',
        '"TurnAway"',
        '"CloseEyes"',
        '"PrivacyIdle"',
        '"OpenEyes"',
        '"ChatIdle"',
    ):
        assert state_name in char_js.text

    cinema_js = client.get("/static/js/cinematicIntroAuth.js")
    assert cinema_js.status_code == 200
    assert "playLoginSuccessTransition" in cinema_js.text
