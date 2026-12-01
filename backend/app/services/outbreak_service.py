from __future__ import annotations

import json
import logging
import math
import os
import uuid
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import httpx
from groq import Groq

logger = logging.getLogger(__name__)

REPORTS_PATH = Path(__file__).resolve().parent.parent / "data" / "outbreak_reports.json"
GEOFENCE_RADIUS_KM = 3.0
OPEN_METEO_WIND_URL = "https://api.open-meteo.com/v1/forecast"


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute exact great-circle Haversine distance in kilometers."""
    r = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lam = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lam / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return r * c


def _destination_point(
    lat: float, lon: float, bearing_deg: float, distance_km: float
) -> list[float]:
    """Compute [lat, lon] at distance_km along bearing_deg from (lat, lon)."""
    r = 6371.0
    ang_dist = distance_km / r
    bearing = math.radians(bearing_deg)
    lat1 = math.radians(lat)
    lon1 = math.radians(lon)

    lat2 = math.asin(
        math.sin(lat1) * math.cos(ang_dist)
        + math.cos(lat1) * math.sin(ang_dist) * math.cos(bearing)
    )
    lon2 = lon1 + math.atan2(
        math.sin(bearing) * math.sin(ang_dist) * math.cos(lat1),
        math.cos(ang_dist) - math.sin(lat1) * math.sin(lat2),
    )
    return [round(math.degrees(lat2), 5), round(math.degrees(lon2), 5)]


def _build_plume_polygon(
    center_lat: float,
    center_lon: float,
    downwind_bearing: float,
    range_km: float,
) -> list[list[float]]:
    """Build a 45-degree downwind sector wedge polygon."""
    pts: list[list[float]] = [[round(center_lat, 5), round(center_lon, 5)]]
    half_angle = 22.5
    steps = 7
    for i in range(steps + 1):
        b = (downwind_bearing - half_angle + (2.0 * half_angle * i / steps)) % 360.0
        pts.append(_destination_point(center_lat, center_lon, b, range_km))
    pts.append([round(center_lat, 5), round(center_lon, 5)])
    return pts


def _fetch_wind_telemetry(lat: float, lon: float) -> tuple[float, float]:
    """Fetch live 10m wind speed (km/h) and direction (deg) from Open-Meteo with clean fallback."""
    try:
        resp = httpx.get(
            OPEN_METEO_WIND_URL,
            params={
                "latitude": lat,
                "longitude": lon,
                "current": "wind_speed_10m,wind_direction_10m",
            },
            timeout=3.0,
        )
        resp.raise_for_status()
        current = resp.json().get("current") or {}
        speed = float(current.get("wind_speed_10m", 14.5))
        direction = float(current.get("wind_direction_10m", 245.0))
        return round(speed, 1), round(direction, 1)
    except Exception:
        return 14.5, 245.0


def _load_reports() -> list[dict[str, Any]]:
    if not REPORTS_PATH.exists():
        return []
    with REPORTS_PATH.open("r", encoding="utf-8") as f:
        return json.load(f)


def _save_reports(reports: list[dict[str, Any]]) -> None:
    REPORTS_PATH.parent.mkdir(parents=True, exist_ok=True)
    with REPORTS_PATH.open("w", encoding="utf-8") as f:
        json.dump(reports, f, indent=2, ensure_ascii=False)


def _infer_district_taluk(lat: float, lon: float) -> tuple[str, str]:
    anchors = [
        (13.293, 77.539, "Bengaluru Rural", "Doddaballapura"),
        (13.247, 77.713, "Bengaluru Rural", "Devanahalli"),
        (13.136, 78.129, "Kolar", "Kolar"),
        (13.004, 77.938, "Kolar", "Malur"),
        (13.435, 77.727, "Chikkaballapur", "Chikkaballapur"),
        (12.522, 76.895, "Mandya", "Mandya"),
        (15.849, 74.497, "Belagavi", "Belagavi"),
    ]
    best = min(anchors, key=lambda a: haversine_km(lat, lon, a[0], a[1]))
    return best[2], best[3]


def _template_trilingual_alerts(
    district: str,
    taluk: str,
    farm_count: int,
    crop: str,
    pathogen: str,
    scientific_name: str,
) -> dict[str, str]:
    return {
        "kn": (
            f"KVK ಎಚ್ಚರಿಕೆ ({taluk}, {district}): 3 ಕಿ.ಮೀ ವ್ಯಾಪ್ತಿಯಲ್ಲಿ {farm_count} ತೋಟಗಳಲ್ಲಿ "
            f"{crop} ಬೆಳೆಗೆ {pathogen} ({scientific_name}) ರೋಗ ಪತ್ತೆಯಾಗಿದೆ. ರೈತರು ತಕ್ಷಣ ಕೆಳಗಿನ ಎಲೆಗಳನ್ನು "
            f"ಪರಿಶೀಲಿಸಿ, ICAR ಶಿಫಾರಸು ಮಾಡಿದ ರಕ್ಷಣಾತ್ಮಕ ಸಿಂಪಡಣೆ (Mancozeb 2.0 g/L ಅಥವಾ Azoxystrobin 1.0 ml/L) ಕೈಗೊಳ್ಳಿ."
        ),
        "hi": (
            f"KVK अलर्ट ({taluk}, {district}): 3 किमी दायरे में {farm_count} खेतों में "
            f"{crop} फसल पर {pathogen} ({scientific_name}) की पुष्टि हुई है। किसान तुरंत निचली पत्तियों की जांच करें "
            f"और ICAR द्वारा अनुशंसित सुरक्षात्मक छिड़काव (Mancozeb 2.0 g/L या Azoxystrobin 1.0 ml/L) करें।"
        ),
        "en": (
            f"KVK 3 km Geofence Advisory ({taluk}, {district}): {farm_count} farms within 3.0 km "
            f"reported {pathogen} ({scientific_name}) on {crop}. Inspect lower foliage immediately, prune necrotic "
            f"basal leaves, and apply ICAR buffer-zone protective spray (200 L/acre) during a dry weather window."
        ),
    }


def _generate_trilingual_alerts(
    district: str,
    taluk: str,
    farm_count: int,
    crop: str,
    pathogen: str,
    scientific_name: str,
    use_llm: bool = False,
) -> dict[str, str]:
    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if use_llm and groq_key:
        try:
            client = Groq(api_key=groq_key)
            prompt = (
                f"Generate a concise KVK 3 km geofence outbreak preventive alert in JSON with keys 'kn' (Kannada), "
                f"'hi' (Hindi), and 'en' (English) for {farm_count} farms within 3 km in {taluk}, {district} "
                f"affected by {pathogen} ({scientific_name}) on {crop}. Warn nearby farmers to inspect lower leaves "
                f"and apply ICAR-recommended protective spray."
            )
            resp = client.chat.completions.create(
                model="llama-3.3-70b-versatile",
                temperature=0.2,
                response_format={"type": "json_object"},
                messages=[{"role": "user", "content": prompt}],
            )
            parsed = json.loads((resp.choices[0].message.content or "").strip())
            if all(k in parsed and parsed[k] for k in ("kn", "hi", "en")):
                return {
                    "kn": str(parsed["kn"]),
                    "hi": str(parsed["hi"]),
                    "en": str(parsed["en"]),
                }
        except Exception as exc:
            logger.warning("Groq alert generation failed (%s); using trilingual template.", exc)

    return _template_trilingual_alerts(
        district, taluk, farm_count, crop, pathogen, scientific_name
    )


def _compute_clusters(
    reports: list[dict[str, Any]],
    use_llm_for_cluster: bool = False,
) -> list[dict[str, Any]]:
    by_pathogen: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for r in reports:
        key = str(r.get("pathogen", "Unknown")).strip()
        by_pathogen[key].append(r)

    clusters: list[dict[str, Any]] = []

    for pathogen, items in by_pathogen.items():
        if len(items) < 3:
            continue

        # Connected-component / neighborhood clustering within 3.0 km
        visited: set[int] = set()
        for i in range(len(items)):
            if i in visited:
                continue
            component_indices = {i}
            queue = [i]
            while queue:
                curr = queue.pop(0)
                for j in range(len(items)):
                    if j in component_indices:
                        continue
                    dist = haversine_km(
                        items[curr]["lat"],
                        items[curr]["lon"],
                        items[j]["lat"],
                        items[j]["lon"],
                    )
                    if dist <= GEOFENCE_RADIUS_KM:
                        component_indices.add(j)
                        queue.append(j)

            visited.update(component_indices)
            if len(component_indices) < 3:
                continue

            comp = [items[idx] for idx in sorted(component_indices)]
            center_lat = round(sum(c["lat"] for c in comp) / len(comp), 4)
            center_lon = round(sum(c["lon"] for c in comp) / len(comp), 4)
            farm_count = len(comp)
            district = comp[0].get("district", "Bengaluru Rural")
            taluk = comp[0].get("taluk", "Doddaballapura")
            crop = comp[0].get("crop", "Crop")
            sci_name = comp[0].get("scientific_name", pathogen)
            alert_level = "CRITICAL_OUTBREAK" if farm_count >= 4 else "WARNING"
            cluster_id = f"CLU-{abs(hash(f'{pathogen}-{taluk}')) % 10000:04d}"

            alerts = _generate_trilingual_alerts(
                district=district,
                taluk=taluk,
                farm_count=farm_count,
                crop=crop,
                pathogen=pathogen,
                scientific_name=sci_name,
                use_llm=use_llm_for_cluster,
            )

            wind_speed_kmh, wind_direction_deg = _fetch_wind_telemetry(center_lat, center_lon)
            downwind_bearing = round((wind_direction_deg + 180.0) % 360.0, 1)
            plume_polygon_now = _build_plume_polygon(
                center_lat, center_lon, downwind_bearing, 4.5
            )
            plume_polygon_72h = _build_plume_polygon(
                center_lat, center_lon, downwind_bearing, 7.5
            )

            clusters.append(
                {
                    "cluster_id": cluster_id,
                    "district": district,
                    "taluk": taluk,
                    "center_lat": center_lat,
                    "center_lon": center_lon,
                    "radius_km": GEOFENCE_RADIUS_KM,
                    "farm_count": farm_count,
                    "crop": crop,
                    "pathogen": pathogen,
                    "scientific_name": sci_name,
                    "alert_level": alert_level,
                    "report_ids": [c["report_id"] for c in comp],
                    "alerts": alerts,
                    "wind_speed_kmh": wind_speed_kmh,
                    "wind_direction_deg": wind_direction_deg,
                    "downwind_bearing": downwind_bearing,
                    "plume_polygon_now": plume_polygon_now,
                    "plume_polygon_72h": plume_polygon_72h,
                }
            )

    clusters.sort(key=lambda c: c["farm_count"], reverse=True)
    return clusters


def get_outbreak_radar(use_llm: bool = False) -> dict[str, Any]:
    reports = _load_reports()
    clusters = _compute_clusters(reports, use_llm_for_cluster=use_llm)

    clustered_ids = set()
    for c in clusters:
        clustered_ids.update(c.get("report_ids", []))

    pathogen_counts = Counter(r.get("pathogen", "Unknown") for r in reports)
    high_risk_pathogen = (
        pathogen_counts.most_common(1)[0][0] if pathogen_counts else "None"
    )

    return {
        "pins": reports,
        "clusters": clusters,
        "stats": {
            "total_scans": len(reports),
            "active_3km_zones": len(clusters),
            "farms_in_buffer": len(clustered_ids),
            "high_risk_pathogen": high_risk_pathogen,
        },
    }


def add_outbreak_report(
    lat: float,
    lon: float,
    crop: str,
    pathogen: str,
    scientific_name: str,
    severity: str = "moderate",
    confidence: float = 90.0,
) -> dict[str, Any]:
    reports = _load_reports()
    before_clusters = _compute_clusters(reports, use_llm_for_cluster=False)
    before_count = len(before_clusters)

    anon_lat = round(float(lat), 3)
    anon_lon = round(float(lon), 3)
    district, taluk = _infer_district_taluk(anon_lat, anon_lon)

    new_report = {
        "report_id": f"RPT-KA-{uuid.uuid4().hex[:5].upper()}",
        "district": district,
        "taluk": taluk,
        "lat": anon_lat,
        "lon": anon_lon,
        "crop": crop,
        "pathogen": pathogen,
        "scientific_name": scientific_name,
        "severity": severity if severity in {"low", "moderate", "severe"} else "moderate",
        "confidence": round(float(confidence), 1),
        "timestamp": datetime.now(timezone.utc).isoformat(),
    }
    reports.append(new_report)
    _save_reports(reports)

    radar = get_outbreak_radar(use_llm=True)
    triggered_new_zone = len(radar["clusters"]) > before_count

    return {
        **radar,
        "new_report": new_report,
        "geofence_triggered": triggered_new_zone or len(radar["clusters"]) > 0,
    }


def simulate_outbreak_cluster(
    lat: float | None = None,
    lon: float | None = None,
    crop: str | None = None,
    pathogen: str | None = None,
) -> dict[str, Any]:
    """Inject 3 anonymized neighbor reports within 2.2 km to trigger a live 3 km geofence alert."""
    base_lat = round(float(lat if lat is not None else 13.136), 3)
    base_lon = round(float(lon if lon is not None else 78.129), 3)
    target_crop = crop or "Tomato (Solanum lycopersicum)"
    target_pathogen = pathogen or "Late Blight"
    sci_name = (
        "Phytophthora infestans"
        if "late" in target_pathogen.lower()
        else "Alternaria solani"
    )

    district, taluk = _infer_district_taluk(base_lat, base_lon)
    reports = _load_reports()

    offsets = [
        (0.000, 0.000, "severe"),
        (0.011, 0.009, "moderate"),
        (-0.009, 0.012, "severe"),
    ]
    now_iso = datetime.now(timezone.utc).isoformat()
    injected: list[dict[str, Any]] = []

    for d_lat, d_lon, sev in offsets:
        rec = {
            "report_id": f"RPT-SIM-{uuid.uuid4().hex[:4].upper()}",
            "district": district,
            "taluk": taluk,
            "lat": round(base_lat + d_lat, 3),
            "lon": round(base_lon + d_lon, 3),
            "crop": target_crop,
            "pathogen": target_pathogen,
            "scientific_name": sci_name,
            "severity": sev,
            "confidence": 93.4,
            "timestamp": now_iso,
        }
        reports.append(rec)
        injected.append(rec)

    _save_reports(reports)
    radar = get_outbreak_radar(use_llm=True)
    return {
        **radar,
        "injected_reports": injected,
        "geofence_triggered": True,
    }
