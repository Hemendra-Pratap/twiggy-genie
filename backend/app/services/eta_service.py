"""Deterministic delivery ETA calculation service.

Rule: ETA = preparation_time + distance-based travel_time.
- Uses Haversine distance when user coordinates (lat, lng) are available.
- Falls back to deterministic city-center coordinates for the 6 dataset cities.
- Falls back to a fixed 15-minute travel estimate if neither coordinates nor
  a known city are available.
"""

from __future__ import annotations

import math

from app.schemas.restaurant import DeliveryETAResponse

CITY_CENTERS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}

AVERAGE_SPEED_KMH = 25.0
MIN_TRAVEL_MINUTES = 5
DEFAULT_TRAVEL_MINUTES = 15
DEFAULT_PREP_MINUTES = 20


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    """Compute great-circle distance in kilometers between two coordinates."""
    r = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)
    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    return 2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def calculate_delivery_eta(
    *,
    prep_minutes: int,
    restaurant_lat: float,
    restaurant_lng: float,
    user_lat: float | None = None,
    user_lng: float | None = None,
    user_city: str | None = None,
) -> DeliveryETAResponse:
    """Calculate deterministic delivery ETA."""
    if user_lat is not None and user_lng is not None:
        dist_km = round(
            haversine_km(restaurant_lat, restaurant_lng, user_lat, user_lng), 2
        )
        travel = max(MIN_TRAVEL_MINUTES, round((dist_km / AVERAGE_SPEED_KMH) * 60))
        return DeliveryETAResponse(
            prep_minutes=prep_minutes,
            travel_minutes=travel,
            total_eta_minutes=prep_minutes + travel,
            distance_km=dist_km,
            estimation_method="haversine_coordinates",
        )

    if user_city and user_city.strip().lower() in CITY_CENTERS:
        c_lat, c_lng = CITY_CENTERS[user_city.strip().lower()]
        dist_km = round(haversine_km(restaurant_lat, restaurant_lng, c_lat, c_lng), 2)
        travel = max(MIN_TRAVEL_MINUTES, round((dist_km / AVERAGE_SPEED_KMH) * 60))
        return DeliveryETAResponse(
            prep_minutes=prep_minutes,
            travel_minutes=travel,
            total_eta_minutes=prep_minutes + travel,
            distance_km=dist_km,
            estimation_method="city_center_fallback",
        )

    return DeliveryETAResponse(
        prep_minutes=prep_minutes,
        travel_minutes=DEFAULT_TRAVEL_MINUTES,
        total_eta_minutes=prep_minutes + DEFAULT_TRAVEL_MINUTES,
        distance_km=None,
        estimation_method="default_travel_fallback",
    )
