from datetime import date, timedelta
import asyncio

import pytest

from laya.services.fares import compare_fares, nearby_city, search_fares
from laya.services.india_city_guide import get_india_city_guide
from laya.services.providers.railcore import RailCoreError, _signed_headers
from fastapi.testclient import TestClient
from tests.conftest import MockDatabase
from laya.api.app import create_app
import pytest


@pytest.fixture
def fare_client(monkeypatch, mock_db):
    monkeypatch.setattr("laya.api.app.connect_database", lambda: mock_db)
    monkeypatch.setattr("laya.api.app.close_database", lambda: None)
    return TestClient(create_app())


def test_fare_endpoint_validation(fare_client, monkeypatch):
    assert fare_client.post("/api/fares/search", json={"origin": "A", "destination": "B", "travel_date": "2030-01-01", "mode": "ships"}).status_code == 422
    assert fare_client.post("/api/fares/search", json={"origin": "Bengaluru", "destination": "Hyderabad", "travel_date": "not-a-date", "mode": "all"}).status_code == 422
    assert fare_client.post("/api/fares/search", json={"origin": "", "destination": "Goa", "travel_date": "2030-01-01", "mode": "flights"}).status_code == 422

    async def fake_hotel_search(**_kwargs):
        return {
            "hotels": [{"hotel_id": "h1", "name": "Taj Fort", "price_per_night": 8500, "currency": "INR"}],
            "source": "curated_catalog",
            "retrieved_at": "2026-12-15T00:00:00Z",
        }

    monkeypatch.setattr("laya.services.hotel_search.search_hotels_service", fake_hotel_search)
    hotel_res = fare_client.post("/api/fares/search", json={"origin": "", "destination": "Goa", "travel_date": "2030-01-01", "mode": "hotels"})
    assert hotel_res.status_code == 200
    assert hotel_res.json()["results"][0]["mode"] == "hotels"


def test_fare_endpoint_past_date_rejected(fare_client):
    response = fare_client.post("/api/fares/search", json={"origin": "Bengaluru", "destination": "Hyderabad", "travel_date": "2020-01-01", "mode": "all"})
    assert response.status_code == 422


def test_nearby_city_prefers_transport_city_over_neighborhood():
    assert nearby_city({"suburb": "Basavanagudi", "city": "Bengaluru"}) == "Bengaluru"
    assert nearby_city({"neighbourhood": "Nampally", "city": "Hyderabad"}) == "Hyderabad"
    assert nearby_city({"suburb": "Remote place"}) is None


def test_india_city_guide_has_mysore_food_and_local_transport():
    guide = get_india_city_guide("Mysore Palace, Mysuru, India")
    assert guide["city"] == "Mysuru"
    assert "Mysore pak" in guide["foods"]
    assert guide["transit"]


def test_fare_comparison_is_explicit_about_missing_modes():
    result = compare_fares([{"mode": "trains", "fare": 500, "currency": "INR", "journey": {"duration_minutes": 300}}])
    assert result["status"] == "single_mode"
    assert "other transport modes did not return" in result["explanation"]


def test_fare_comparison_converts_mixed_currencies():
    offers = [
        {"mode": "flights", "fare": 100, "currency": "USD", "journey": {"duration_minutes": 90}},
        {"mode": "trains", "fare": 8000, "currency": "INR", "journey": {"duration_minutes": 600}},
    ]
    result = compare_fares(offers, fx_rates={"USD": 1, "INR": 80}, fx_source="test_rates")
    assert result["status"] == "compared"
    assert "converted" in result["explanation"]


def test_railcore_auth_error_has_actionable_safe_message():
    error = RailCoreError(401)
    assert "rejected" in str(error)
    assert "RAILCORE_API_KEY" in str(error)
    assert "rk_live" not in str(error)


def test_railcore_hmac_request_signature_is_server_generated():
    headers, query = _signed_headers(api_key="key", signing_secret="signing-secret",
        path="/v1/stations/search", params={"q": "Mysore City", "limit": "5"},
        timestamp="1700000000", nonce="0123456789abcdef0123456789abcdef")
    assert query == "limit=5&q=Mysore%20City"
    assert headers["X-RailCore-Timestamp"] == "1700000000"
    assert headers["X-RailCore-Nonce"] == "0123456789abcdef0123456789abcdef"
    assert len(headers["X-RailCore-Signature"]) > 20


def test_fares_report_unconfigured_sources(monkeypatch):
    monkeypatch.setattr("laya.services.fares.get_provider_config", lambda: type("C", (), {"has_flight_fares": False, "has_train_fares": False})())
    result = asyncio.run(search_fares(origin="Bengaluru", destination="Hyderabad", travel_date=date.today()+timedelta(days=1), mode="all"))
    assert result["results"] == []
    assert result["availability"] == {"flights": "unavailable", "buses": "unavailable", "trains": "unavailable"}
    assert "No authorized bus" in result["messages"]["buses"]


def test_fares_use_amadeus_provider(monkeypatch):
    monkeypatch.setattr("laya.services.fares.get_provider_config", lambda: type("C", (), {
        "has_flight_fares": True, "amadeus_client_id": "id", "amadeus_client_secret": "secret",
        "amadeus_base_url": "https://example.test"})())
    async def fake_provider(**_kwargs):
        return [{"fare": 100, "currency": "USD", "provider": "Amadeus", "status": "live"}]
    monkeypatch.setattr("laya.services.fares.fetch_amadeus_flight_fares", fake_provider)
    result = asyncio.run(search_fares(origin="Bengaluru", destination="Hyderabad", travel_date=date.today()+timedelta(days=1), mode="flights"))
    assert result["availability"]["flights"] == "live"
    assert result["results"][0]["fare"] == 100


def test_fare_provider_errors_propagate(monkeypatch):
    monkeypatch.setattr("laya.services.fares.get_provider_config", lambda: type("C", (), {
        "has_flight_fares": True, "amadeus_client_id": "id", "amadeus_client_secret": "secret",
        "amadeus_base_url": "https://example.test"})())
    async def fail(**_kwargs):
        import httpx
        raise httpx.HTTPStatusError("provider failed", request=httpx.Request("GET", "https://example.test"), response=httpx.Response(503))
    monkeypatch.setattr("laya.services.fares.fetch_amadeus_flight_fares", fail)
    with pytest.raises(Exception):
        asyncio.run(search_fares(origin="Bengaluru", destination="Hyderabad", travel_date=date.today()+timedelta(days=1), mode="flights"))


def test_fares_use_railcore_train_provider(monkeypatch):
    monkeypatch.setattr("laya.services.fares.get_provider_config", lambda: type("C", (), {
        "has_flight_fares": False, "has_train_fares": True, "railcore_api_key": "test-key"})())
    async def fake_provider(**_kwargs):
        return [{"mode": "trains", "fare": 765, "currency": "INR", "provider": "RailCore", "status": "live",
                 "journey": {"train_name": "Express", "class_code": "SL"}}]
    monkeypatch.setattr("laya.services.fares.search_railcore_fares", fake_provider)
    result = asyncio.run(search_fares(origin="Bengaluru", destination="Hyderabad", travel_date=date.today()+timedelta(days=1), mode="trains"))
    assert result["availability"]["trains"] == "live"
    assert result["results"][0]["journey"]["train_name"] == "Express"


def test_airports_endpoint_resolves_sikkim_and_bengaluru():
    from fastapi.testclient import TestClient
    from laya.api.app import app

    client = TestClient(app)

    sikkim_res = client.get("/api/fares/airports", params={"q": "Sikkim"})
    assert sikkim_res.status_code == 200
    sikkim_data = sikkim_res.json()
    assert sikkim_data["has_direct_airport"] is False
    codes = [item["iata"] for item in sikkim_data["airports"]]
    assert "IXB" in codes
    assert "PYG" in codes

    blr_res = client.get("/api/fares/airports", params={"q": "Bengaluru"})
    assert blr_res.status_code == 200
    blr_data = blr_res.json()
    assert blr_data["airports"][0]["iata"] == "BLR"


def test_fares_search_endpoint_accepts_dd_mm_yyyy_and_reports_unconfigured(monkeypatch):
    from fastapi.testclient import TestClient
    from laya.api.app import app

    monkeypatch.setattr(
        "laya.services.fares.get_provider_config",
        lambda: type("C", (), {"has_flight_fares": False, "has_train_fares": False})(),
    )
    future_str = (date.today() + timedelta(days=5)).strftime("%d-%m-%Y")
    client = TestClient(app)
    res = client.post(
        "/api/fares/search",
        json={
            "origin": "Bengaluru",
            "destination": "Sikkim",
            "travel_date": future_str,
            "mode": "flights",
        },
    )
    assert res.status_code == 200
    data = res.json()
    assert data["provider_status"]["flights"] == "unconfigured"
    assert data["comparison"]["status"] == "provider_unconfigured"
    assert data["selected_airports"]["origin"] == "BLR"
    assert data["selected_airports"]["destination"] == "IXB"
    assert data["resolved_airports"]["destination"]["has_direct_airport"] is False
    assert data["recommended_flight_providers"]
    assert data["external_flight_lookup_url"]


def test_fetch_amadeus_flight_fares_parses_full_itinerary(monkeypatch):
    import httpx
    from laya.services.providers.fares import fetch_amadeus_flight_fares

    seen_urls = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_urls.append(str(request.url))
        if request.url.path.endswith("/v1/security/oauth2/token"):
            return httpx.Response(200, json={"access_token": "tok-123"})
        if request.url.path.endswith("/v2/shopping/flight-offers"):
            assert request.url.params["originLocationCode"] == "BLR"
            assert request.url.params["destinationLocationCode"] == "IXB"
            assert request.url.params["currencyCode"] == "INR"
            return httpx.Response(
                200,
                json={
                    "dictionaries": {"carriers": {"6E": "IndiGo"}},
                    "data": [
                        {
                            "price": {"grandTotal": "8450.00", "currency": "INR"},
                            "itineraries": [
                                {
                                    "duration": "PT4H55M",
                                    "segments": [
                                        {
                                            "carrierCode": "6E",
                                            "number": "512",
                                            "departure": {"iataCode": "BLR", "terminal": "1", "at": "2026-12-08T06:15:00"},
                                            "arrival": {"iataCode": "CCU", "terminal": "2", "at": "2026-12-08T08:55:00"},
                                        },
                                        {
                                            "carrierCode": "6E",
                                            "number": "891",
                                            "departure": {"iataCode": "CCU", "terminal": "2", "at": "2026-12-08T09:50:00"},
                                            "arrival": {"iataCode": "IXB", "at": "2026-12-08T11:10:00"},
                                        },
                                    ],
                                }
                            ],
                        }
                    ],
                },
            )
        raise AssertionError(f"Unexpected URL: {request.url}")

    transport = httpx.MockTransport(handler)
    real_async_client = httpx.AsyncClient
    monkeypatch.setattr(
        "laya.services.providers.fares.httpx.AsyncClient",
        lambda *args, **kwargs: real_async_client(transport=transport),
    )

    offers = asyncio.run(
        fetch_amadeus_flight_fares(
            origin="Bengaluru",
            destination="Sikkim",
            travel_date=date(2026, 12, 8),
            client_id="cid",
            client_secret="csec",
            base_url="https://test.api.amadeus.com",
            origin_iata="BLR",
            destination_iata="IXB",
            currency="INR",
        )
    )
    assert len(offers) == 1
    offer = offers[0]
    assert offer["fare"] == 8450.0
    assert offer["currency"] == "INR"
    journey = offer["journey"]
    assert journey["airline_code"] == "6E"
    assert journey["airline_name"] == "Indigo"
    assert journey["flight_number"] == "6E 512"
    assert journey["stops"] == 1
    assert "CCU" in journey["stop_airports"]
    assert journey["duration_label"] == "4h 55m"
    assert journey["duration_minutes"] == 295
    assert journey["origin_airport"]["iata"] == "BLR"
    assert journey["origin_airport"]["terminal"] == "1"
    assert journey["destination_airport"]["iata"] == "IXB"
    assert journey["booking_url"].startswith("https://")
    assert any("/v2/shopping/flight-offers" in u for u in seen_urls)


def test_fares_search_endpoint_returns_502_on_provider_error(monkeypatch):
    from fastapi.testclient import TestClient
    from laya.api.app import app
    from laya.services.providers.fares import FlightProviderError

    monkeypatch.setattr(
        "laya.services.fares.get_provider_config",
        lambda: type("C", (), {
            "has_flight_fares": True,
            "has_train_fares": False,
            "amadeus_client_id": "id",
            "amadeus_client_secret": "secret",
            "amadeus_base_url": "https://test.api.amadeus.com",
        })(),
    )

    async def fail_provider(**_kwargs):
        raise FlightProviderError("Amadeus rejected credentials", status_code=401)

    monkeypatch.setattr("laya.services.fares.fetch_amadeus_flight_fares", fail_provider)
    client = TestClient(app)
    res = client.post(
        "/api/fares/search",
        json={
            "origin": "Bengaluru",
            "destination": "Sikkim",
            "travel_date": (date.today() + timedelta(days=2)).isoformat(),
            "mode": "flights",
        },
    )
    assert res.status_code == 502
    assert "Amadeus rejected credentials" in res.json()["detail"]


def test_fares_use_duffel_provider(monkeypatch):
    monkeypatch.setattr(
        "laya.services.fares.get_provider_config",
        lambda: type(
            "C",
            (),
            {
                "has_duffel": True,
                "has_flight_fares": True,
                "has_train_fares": False,
                "duffel_api_key": "duffel_test_token",
            },
        )(),
    )

    async def fake_duffel(**_kwargs):
        return [
            {
                "mode": "flights",
                "fare": 3400.0,
                "currency": "INR",
                "provider": "Duffel (Sandbox)",
                "offer_id": "off_123",
                "journey": {
                    "origin": "MAA",
                    "destination": "BLR",
                    "airline_code": "ZZ",
                    "airline_name": "Duffel Airways",
                    "flight_number": "ZZ 4541",
                    "duration_minutes": 56,
                },
                "status": "estimated",
            }
        ]

    monkeypatch.setattr("laya.services.fares.fetch_duffel_flight_fares", fake_duffel)
    result = asyncio.run(
        search_fares(
            origin="Chennai",
            destination="Bengaluru",
            travel_date=date.today() + timedelta(days=3),
            mode="flights",
            currency="INR",
        )
    )
    assert result["availability"]["flights"] == "estimated"
    assert result["results"][0]["provider"] == "Duffel (Sandbox)"
    assert result["results"][0]["offer_id"] == "off_123"


def test_fetch_duffel_flight_fares_parses_offer_requests(monkeypatch):
    from laya.services.providers.duffel import fetch_duffel_flight_fares

    class DummyResponse:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

        def raise_for_status(self):
            if self.status_code >= 400:
                raise RuntimeError(f"HTTP {self.status_code}")

    seen_urls = []

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def post(self, url, **kwargs):
            seen_urls.append(url)
            return DummyResponse(
                201,
                {
                    "data": {
                        "offers": [
                            {
                                "id": "off_abc",
                                "total_amount": "50.00",
                                "total_currency": "INR",
                                "owner": {"iata_code": "ZZ", "name": "Duffel Airways"},
                                "slices": [
                                    {
                                        "duration": "PT1H15M",
                                        "origin": {"iata_code": "MAA", "name": "Chennai Intl", "city_name": "Chennai", "iata_country_code": "IN"},
                                        "destination": {"iata_code": "BLR", "name": "Bengaluru Intl", "city_name": "Bengaluru", "iata_country_code": "IN"},
                                        "segments": [
                                            {
                                                "departing_at": "2026-12-20T09:00:00",
                                                "arriving_at": "2026-12-20T10:15:00",
                                                "origin_terminal": "2",
                                                "destination_terminal": "1",
                                                "marketing_carrier": {"iata_code": "ZZ", "name": "Duffel Airways"},
                                                "marketing_carrier_flight_number": "101",
                                                "origin": {"iata_code": "MAA", "name": "Chennai Intl", "city_name": "Chennai", "iata_country_code": "IN"},
                                                "destination": {"iata_code": "BLR", "name": "Bengaluru Intl", "city_name": "Bengaluru", "iata_country_code": "IN"},
                                            }
                                        ],
                                    }
                                ],
                            }
                        ]
                    }
                },
            )

    monkeypatch.setattr("laya.services.providers.duffel.httpx.AsyncClient", DummyClient)
    offers = asyncio.run(
        fetch_duffel_flight_fares(
            api_key="duffel_test_fake",
            origin="Chennai",
            destination="Bengaluru",
            travel_date=date(2026, 12, 20),
            origin_iata="MAA",
            destination_iata="BLR",
            currency="INR",
        )
    )
    assert len(offers) == 1
    assert offers[0]["provider"] == "Duffel (Sandbox)"
    assert offers[0]["status"] == "estimated"
    assert offers[0]["fare"] == 50.0
    assert offers[0]["journey"]["flight_number"] == "ZZ 101"
    assert offers[0]["journey"]["duration_minutes"] == 75
    assert any("/air/offer_requests" in u for u in seen_urls)


def test_provider_config_accepts_duffle_env_alias(monkeypatch):
    from laya.config import get_provider_config

    monkeypatch.delenv("DUFFEL_API_KEY", raising=False)
    monkeypatch.setenv("DUFFLE", "duffel_test_alias")
    cfg = get_provider_config(reload_env=False)
    assert cfg.has_duffel is True
    assert cfg.has_flight_fares is True


def test_fares_use_serpapi_provider(monkeypatch):
    monkeypatch.setattr(
        "laya.services.fares.get_provider_config",
        lambda: type(
            "C",
            (),
            {
                "has_serpapi": True,
                "has_duffel": True,
                "has_flight_fares": True,
                "has_train_fares": False,
                "serpapi_key": "serp_test_key",
            },
        )(),
    )

    async def fake_serp(**_kwargs):
        return [
            {
                "mode": "flights",
                "fare": 4401.0,
                "currency": "INR",
                "provider": "Google Flights (SerpApi)",
                "journey": {
                    "origin": "MAA",
                    "destination": "BLR",
                    "airline_code": "6E",
                    "airline_name": "IndiGo",
                    "flight_number": "6E 6209",
                    "duration_minutes": 65,
                },
                "status": "live",
            }
        ]

    monkeypatch.setattr("laya.services.fares.fetch_serpapi_flight_fares", fake_serp)
    result = asyncio.run(
        search_fares(
            origin="Chennai",
            destination="Bengaluru",
            travel_date=date.today() + timedelta(days=3),
            mode="flights",
            currency="INR",
        )
    )
    assert result["availability"]["flights"] == "live"
    assert result["results"][0]["provider"] == "Google Flights (SerpApi)"
    assert result["results"][0]["journey"]["airline_name"] == "IndiGo"


def test_fetch_serpapi_flight_fares_parses_google_flights(monkeypatch):
    from laya.services.providers.serpapi_flights import fetch_serpapi_flight_fares

    class DummyResponse:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

        def raise_for_status(self):
            if self.status_code >= 400:
                raise RuntimeError(f"HTTP {self.status_code}")

    seen_params = []

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None, **kwargs):
            seen_params.append((url, params))
            return DummyResponse(
                200,
                {
                    "search_metadata": {"google_flights_url": "https://www.google.com/travel/flights?sample=1"},
                    "best_flights": [
                        {
                            "price": 4401,
                            "total_duration": 65,
                            "flights": [
                                {
                                    "departure_airport": {"name": "Chennai International Airport", "id": "MAA", "time": "2026-12-18 12:40"},
                                    "arrival_airport": {"name": "Kempegowda International Airport", "id": "BLR", "time": "2026-12-18 13:45"},
                                    "duration": 65,
                                    "airline": "IndiGo",
                                    "flight_number": "6E 6209",
                                    "airplane": "Airbus A321neo",
                                }
                            ],
                        }
                    ],
                    "other_flights": [],
                },
            )

    monkeypatch.setattr("laya.services.providers.serpapi_flights.httpx.AsyncClient", DummyClient)
    offers = asyncio.run(
        fetch_serpapi_flight_fares(
            api_key="serp_key_fake",
            origin="Chennai",
            destination="Bengaluru",
            travel_date=date(2026, 12, 18),
            origin_iata="MAA",
            destination_iata="BLR",
            currency="INR",
        )
    )
    assert len(offers) == 1
    assert offers[0]["provider"] == "Google Flights (SerpApi)"
    assert offers[0]["status"] == "live"
    assert offers[0]["fare"] == 4401.0
    assert offers[0]["journey"]["airline_code"] == "6E"
    assert offers[0]["journey"]["flight_number"] == "6E 6209"
    assert offers[0]["journey"]["departure"] == "2026-12-18T12:40:00"
    assert seen_params[0][1]["engine"] == "google_flights"


def test_railcore_resolves_goa_to_madgaon_and_returns_empty_on_404(monkeypatch):
    from laya.services.providers.railcore import search_railcore_fares

    class DummyResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    station_queries = []
    route_queries = []

    class DummyAsyncClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None, headers=None):
            if "/stations/search" in url:
                station_queries.append(url)
                if "Chennai" in url:
                    return DummyResp(200, {"data": {"results": [{"station_code": "MAS", "name": "MGR CHENNAI CENTRAL", "is_major": True}]}})
                return DummyResp(200, {"data": {"results": [{"station_code": "GOA", "name": "GOHAD ROAD HALT", "is_major": False}]}})
            if "/routes/trains" in url:
                route_queries.append(url)
                return DummyResp(404, {"detail": "No direct trains found"})
            return DummyResp(200, {"data": {}})

    monkeypatch.setattr("laya.services.providers.railcore.httpx.AsyncClient", DummyAsyncClient)
    offers = asyncio.run(
        search_railcore_fares(
            api_key="rk_live_test",
            origin="Chennai",
            destination="Goa",
            travel_date=date.today() + timedelta(days=3),
        )
    )
    assert offers == []
    assert route_queries
    assert "to=MAO" in route_queries[0]


def test_fares_mode_all_keeps_flights_when_trains_unavailable(monkeypatch):
    monkeypatch.setattr(
        "laya.services.fares.get_provider_config",
        lambda: type(
            "C",
            (),
            {
                "has_flight_fares": True,
                "has_serpapi": True,
                "serpapi_key": "serp_key",
                "has_duffel": False,
                "duffel_api_key": None,
                "amadeus_client_id": None,
                "amadeus_client_secret": None,
                "amadeus_base_url": None,
                "has_train_fares": True,
                "railcore_api_key": "rk_live_test",
                "railcore_hmac_secret": None,
            },
        )(),
    )

    async def fake_flights(**_kwargs):
        return [{"mode": "flights", "fare": 4200, "currency": "INR", "provider": "Google Flights (SerpApi)", "status": "live"}]

    async def fake_trains_error(**_kwargs):
        raise RailCoreError(404)

    monkeypatch.setattr("laya.services.fares.fetch_serpapi_flight_fares", fake_flights)
    monkeypatch.setattr("laya.services.fares.search_railcore_fares", fake_trains_error)
    result = asyncio.run(
        search_fares(
            origin="Chennai",
            destination="Goa",
            travel_date=date.today() + timedelta(days=3),
            mode="all",
        )
    )
    assert result["availability"]["flights"] == "live"
    assert result["availability"]["trains"] == "unavailable"
    assert len(result["results"]) == 1
    assert "RailCore" in result["messages"]["trains"]


def test_railradar_station_resolution_and_schedule_offers(monkeypatch):
    from laya.services.providers.railradar import search_railradar_fares

    class DummyResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    seen = []

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None, headers=None):
            seen.append(url)
            if "/v1/stations/search" in url:
                return DummyResp(200, {"success": True, "data": [{"code": "MAS", "name": "MGR Chennai Central", "popularity": 199}]})
            if "/v1/trains/between/MAS/SBC" in url:
                return DummyResp(
                    200,
                    {
                        "success": True,
                        "data": {
                            "from": {"code": "MAS", "name": "MGR Chennai Central"},
                            "to": {"code": "SBC", "name": "KSR Bengaluru"},
                            "trains": [
                                {
                                    "train": {"number": "20607", "name": "Chennai Central - Mysuru Vande Bharat Express", "type": "Vande Bharat Express"},
                                    "from": {"code": "MAS", "name": "MGR Chennai Central", "departure": "05:50"},
                                    "to": {"code": "SBC", "name": "KSR Bengaluru", "arrival": "10:00"},
                                    "distance": 359,
                                    "duration": 250,
                                    "totalHaltsBetween": 1,
                                }
                            ],
                        },
                    },
                )
            return DummyResp(404, {})

    monkeypatch.setattr("laya.services.providers.railradar.httpx.AsyncClient", DummyClient)
    offers = asyncio.run(
        search_railradar_fares(
            api_key="rg_test_key",
            origin="Chennai",
            destination="SBC",
            travel_date=date.today() + timedelta(days=4),
        )
    )
    assert len(offers) == 1
    assert offers[0]["provider"] == "RailRadar"
    assert offers[0]["status"] == "live"
    assert offers[0]["journey"]["train_number"] == "20607"
    assert offers[0]["fare"] > 0


def test_railradar_resolves_short_city_names_delhi_goa_kochi(monkeypatch):
    from laya.services.providers.railradar import search_railradar_fares

    seen_urls = []

    class DummyResp:
        def __init__(self, status_code, payload):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    class DummyClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None, headers=None):
            seen_urls.append(url)
            if "/v1/trains/between/MAS/NDLS" in url:
                return DummyResp(
                    200,
                    {
                        "success": True,
                        "data": {
                            "from": {"code": "MAS", "name": "MGR Chennai Central"},
                            "to": {"code": "NDLS", "name": "New Delhi"},
                            "trains": [
                                {
                                    "train": {"number": "12615", "name": "Grand Trunk Express", "type": "Superfast"},
                                    "from": {"code": "MAS", "name": "MGR Chennai Central", "departure": "18:50"},
                                    "to": {"code": "NDLS", "name": "New Delhi", "arrival": "06:30"},
                                    "distance": 2182,
                                    "duration": 2140,
                                    "totalHaltsBetween": 35,
                                }
                            ],
                        },
                    },
                )
            return DummyResp(200, {"success": True, "data": {"trains": []}})

    monkeypatch.setattr("laya.services.providers.railradar.httpx.AsyncClient", DummyClient)
    offers = asyncio.run(
        search_railradar_fares(
            api_key="rg_test_key",
            origin="Chennai",
            destination="Delhi",
            travel_date=date.today() + timedelta(days=4),
        )
    )
    assert len(offers) == 1
    assert offers[0]["journey"]["train_number"] == "12615"
    assert any("/v1/trains/between/MAS/NDLS" in u for u in seen_urls)
    assert all("/DELHI" not in u for u in seen_urls)


def test_fares_falls_back_from_serpapi_to_duffel(monkeypatch):
    from laya.services.providers.fares import FlightProviderError

    monkeypatch.setattr(
        "laya.services.fares.get_provider_config",
        lambda: type(
            "C",
            (),
            {
                "has_flight_fares": True,
                "has_serpapi": True,
                "serpapi_key": "serp_key",
                "has_duffel": True,
                "duffel_api_key": "duffel_test_key",
                "amadeus_client_id": "",
                "amadeus_client_secret": "",
                "amadeus_base_url": "",
                "has_railradar": False,
                "has_train_fares": False,
                "railradar_api_key": "",
                "railcore_api_key": "",
            },
        )(),
    )

    async def failing_serp(**_kwargs):
        raise FlightProviderError("SerpApi quota exhausted", error_type="rate_limit", status_code=429)

    async def fake_duffel(**_kwargs):
        return [{"mode": "flights", "fare": 5100.0, "currency": "INR", "provider": "Duffel", "status": "live"}]

    monkeypatch.setattr("laya.services.fares.fetch_serpapi_flight_fares", failing_serp)
    monkeypatch.setattr("laya.services.fares.fetch_duffel_flight_fares", fake_duffel)
    result = asyncio.run(
        search_fares(
            origin="Chennai",
            destination="Delhi",
            travel_date=date.today() + timedelta(days=4),
            mode="flights",
            currency="INR",
        )
    )
    assert result["availability"]["flights"] == "live"
    assert result["results"][0]["provider"] == "Duffel"
