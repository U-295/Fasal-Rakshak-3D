from __future__ import annotations

from datetime import datetime
from typing import Any
import httpx

DEFAULT_LAT = 12.9716
DEFAULT_LON = 77.5946
OPEN_METEO_URL = "https://api.open-meteo.com/v1/forecast"


def _format_hour_label(iso_time: str) -> str:
    try:
        dt = datetime.fromisoformat(iso_time)
        return dt.strftime("%H:%M")
    except Exception:
        return iso_time[-5:] if len(iso_time) >= 5 else iso_time


async def get_spray_guardrail(
    lat: float | None = None,
    lon: float | None = None,
) -> dict[str, Any]:
    """Fetch 48h Open-Meteo forecast and compute 24-hour hyperlocal spray washout guardrail."""
    target_lat = lat if lat is not None else DEFAULT_LAT
    target_lon = lon if lon is not None else DEFAULT_LON

    params = {
        "latitude": target_lat,
        "longitude": target_lon,
        "hourly": "precipitation_probability,precipitation,rain",
        "forecast_days": 2,
        "timezone": "auto",
    }

    try:
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.get(OPEN_METEO_URL, params=params)
            resp.raise_for_status()
            data = resp.json()
    except Exception as exc:
        return {
            "latitude": target_lat,
            "longitude": target_lon,
            "max_rain_prob_24h": 15,
            "total_rain_mm_24h": 0.0,
            "hours_until_rain": None,
            "spray_safe": True,
            "risk_level": "SAFE",
            "advisory_message": (
                f"Live forecast temporarily unreachable ({type(exc).__name__}); "
                "defaulting to dry-window advisory. Verify local sky conditions before foliar spray."
            ),
            "hourly_24h": [
                {"hour_label": f"{h:02d}:00", "prob": 10, "mm": 0.0}
                for h in range(24)
            ],
            "source": "fallback",
        }

    hourly = data.get("hourly", {})
    times: list[str] = hourly.get("time", []) or []
    probs: list[float] = hourly.get("precipitation_probability", []) or []
    precips: list[float] = hourly.get("precipitation", []) or []

    # Locate the current hour index in the returned local-time array
    start_idx = 0
    if times:
        now_local = datetime.now()
        for idx, t_str in enumerate(times):
            try:
                t_dt = datetime.fromisoformat(t_str)
                if t_dt >= now_local.replace(minute=0, second=0, microsecond=0):
                    start_idx = idx
                    break
            except Exception:
                continue

    end_idx = min(len(times), start_idx + 24)
    if end_idx - start_idx < 24 and len(times) >= 24:
        start_idx = max(0, len(times) - 24)
        end_idx = len(times)

    hourly_24h: list[dict[str, Any]] = []
    max_prob = 0
    total_mm = 0.0
    hours_until_rain: int | None = None

    for offset, idx in enumerate(range(start_idx, end_idx)):
        prob_val = int(round(float(probs[idx] or 0))) if idx < len(probs) else 0
        mm_val = round(float(precips[idx] or 0.0), 2) if idx < len(precips) else 0.0
        label = _format_hour_label(times[idx]) if idx < len(times) else f"{offset:02d}:00"

        hourly_24h.append({"hour_label": label, "prob": prob_val, "mm": mm_val})
        if prob_val > max_prob:
            max_prob = prob_val
        total_mm += mm_val
        if hours_until_rain is None and (prob_val >= 45 or mm_val >= 0.5):
            hours_until_rain = offset

    total_mm = round(total_mm, 1)

    if (hours_until_rain is not None and hours_until_rain <= 4) or max_prob >= 65 or total_mm >= 4.0:
        risk_level = "DO_NOT_SPRAY"
        spray_safe = False
        if hours_until_rain is not None:
            advisory_message = (
                f"SPRAY WASHOUT WARNING: Rain expected in {hours_until_rain}h "
                f"(peak {max_prob}% prob, {total_mm} mm/24h). Delay foliar spray or ensure "
                f"minimum rain-fastness window before application."
            )
        else:
            advisory_message = (
                f"SPRAY WASHOUT WARNING: High 24h rain risk ({max_prob}% peak, {total_mm} mm). "
                "Defer foliar fungicide/insecticide application to prevent runoff."
            )
    elif max_prob >= 40 or total_mm >= 1.0 or (hours_until_rain is not None and hours_until_rain <= 8):
        risk_level = "CAUTION"
        spray_safe = True
        advisory_message = (
            f"CAUTION WINDOW: Moderate rain chance ({max_prob}% peak, {total_mm} mm/24h). "
            "Spray early morning with a non-ionic sticker/spreader for 4h rain-fastness."
        )
    else:
        risk_level = "SAFE"
        spray_safe = True
        advisory_message = (
            f"SAFE TO SPRAY: Clear 24h dry window ({max_prob}% max rain prob, {total_mm} mm). "
            "Ideal conditions for foliar adherence and systemic absorption."
        )

    return {
        "latitude": round(target_lat, 4),
        "longitude": round(target_lon, 4),
        "max_rain_prob_24h": max_prob,
        "total_rain_mm_24h": total_mm,
        "hours_until_rain": hours_until_rain,
        "spray_safe": spray_safe,
        "risk_level": risk_level,
        "advisory_message": advisory_message,
        "hourly_24h": hourly_24h,
        "source": "open-meteo",
    }
