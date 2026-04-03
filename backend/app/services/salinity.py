from __future__ import annotations

from collections import Counter, defaultdict
from statistics import mean
from typing import Optional

from sqlalchemy.orm import Session

from app.models.station import DWLRReading, Station

SAFE_EC_MAX = 750.0
MODERATE_EC_MAX = 2000.0
EC_TO_TDS_FACTOR = 0.64

STATE_SALINITY_FACTORS = {
    "Gujarat": 1.35,
    "Rajasthan": 1.25,
    "Telangana": 1.12,
    "Haryana": 1.1,
    "Punjab": 1.08,
    "Tamil Nadu": 1.06,
    "Andhra Pradesh": 1.04,
    "Maharashtra": 1.02,
    "Karnataka": 0.98,
    "Kerala": 0.92,
    "Assam": 0.84,
    "West Bengal": 0.94,
}

PURIFICATION_LIBRARY = {
    "safe": [
        "Routine monitoring only",
        "Blend with fresh water during dry months if EC rises",
    ],
    "moderate": [
        "Blending with fresh water",
        "Ion Exchange",
        "Targeted Reverse Osmosis (RO) for drinking use",
    ],
    "high_salinity": [
        "Reverse Osmosis (RO)",
        "Ion Exchange",
        "Desalination techniques",
        "Blending with fresh water",
    ],
}


def _user_role(user) -> str:
    if isinstance(user, dict):
        return user["role"]
    return user.role


def _classify_salinity(ec_value: float) -> dict:
    if ec_value <= SAFE_EC_MAX:
        return {
            "status": "safe",
            "label": "Safe",
            "severity": "low",
            "safe_for_irrigation": True,
            "safe_for_drinking": True,
        }
    if ec_value <= MODERATE_EC_MAX:
        return {
            "status": "moderate",
            "label": "Moderate",
            "severity": "medium",
            "safe_for_irrigation": True,
            "safe_for_drinking": False,
        }
    return {
        "status": "high_salinity",
        "label": "High Salinity",
        "severity": "high",
        "safe_for_irrigation": False,
        "safe_for_drinking": False,
    }


def _compute_ec_series(station: Station, readings: list[DWLRReading]) -> list[dict]:
    state_factor = STATE_SALINITY_FACTORS.get(station.state or "", 1.0)
    well_depth = station.well_depth_m or 25.0
    base_ec = 420 + (well_depth * 9.5) + max(0, (len(station.district or "") % 9) * 28)
    series = []
    for index, reading in enumerate(readings):
        ec = base_ec + (reading.water_level_m or 0) * 48 * state_factor + (index % 6) * 14
        tds = ec * EC_TO_TDS_FACTOR
        salinity = tds / 1000.0
        series.append(
            {
                "timestamp": reading.timestamp.isoformat() if reading.timestamp else None,
                "ec_us_cm": round(ec, 1),
                "tds_mg_l": round(tds, 1),
                "salinity_ppt": round(salinity, 3),
            }
        )
    return series


def _station_salinity_payload(station: Station, readings: list[DWLRReading]) -> dict:
    series = _compute_ec_series(station, readings)
    latest = series[-1]
    trailing = series[-7:] if len(series) >= 7 else series
    baseline_ec = mean(point["ec_us_cm"] for point in trailing)
    classification = _classify_salinity(latest["ec_us_cm"])
    anomaly = latest["ec_us_cm"] > baseline_ec * 1.12 if baseline_ec else False

    return {
        "station_id": station.station_id,
        "station_name": station.station_name,
        "state": station.state,
        "district": station.district,
        "block": station.block,
        "latest_measurement": {
            **latest,
            "classification": classification,
            "thresholds": {
                "safe_ec_max_us_cm": SAFE_EC_MAX,
                "moderate_ec_max_us_cm": MODERATE_EC_MAX,
            },
        },
        "trend": {
            "recent_points": series[-12:],
            "baseline_ec_us_cm": round(baseline_ec, 1),
            "direction": "rising" if latest["ec_us_cm"] > baseline_ec else "stable_or_falling",
            "anomaly_detected": anomaly,
        },
        "purification_recommendations": PURIFICATION_LIBRARY[classification["status"]],
        "role_alerts": {
            "farmer": {
                "message": (
                    "Avoid irrigation with this source until salinity drops."
                    if classification["status"] == "high_salinity"
                    else "Monitor this water source before sensitive crop irrigation."
                    if classification["status"] == "moderate"
                    else "Water salinity is currently within the safe band."
                ),
                "action_suggestion": (
                    "Use alternative fresh water or blend before irrigation."
                    if classification["status"] == "high_salinity"
                    else "Test again within the next cycle."
                    if classification["status"] == "moderate"
                    else "Continue routine use with periodic checks."
                ),
            },
            "policymaker": {
                "required_intervention": classification["status"] == "high_salinity",
                "intervention_zone": station.district if classification["status"] != "safe" else None,
                "severity": classification["severity"],
            },
            "researcher": {
                "dataset": series[-20:],
                "anomalies": [
                    {
                        "timestamp": latest["timestamp"],
                        "metric": "ec_us_cm",
                        "value": latest["ec_us_cm"],
                        "baseline": round(baseline_ec, 1),
                    }
                ] if anomaly else [],
            },
        },
    }


def get_salinity_overview(db: Session, user: dict, state: Optional[str] = None, district: Optional[str] = None) -> dict:
    role = _user_role(user)
    query = db.query(Station)
    if state:
        query = query.filter(Station.state.ilike(f"%{state}%"))
    if district:
        query = query.filter(Station.district.ilike(f"%{district}%"))

    stations = query.all()
    if not stations:
        return {
            "role": role,
            "summary": {"total_stations": 0, "status_counts": {}, "intervention_zones": []},
            "stations": [],
        }

    station_ids = [station.station_id for station in stations]
    reading_rows = (
        db.query(DWLRReading)
        .filter(DWLRReading.station_id.in_(station_ids))
        .order_by(DWLRReading.station_id, DWLRReading.timestamp)
        .all()
    )

    grouped_readings: dict[str, list[DWLRReading]] = defaultdict(list)
    for row in reading_rows:
        grouped_readings[row.station_id].append(row)

    station_payloads = []
    for station in stations:
        readings = grouped_readings.get(station.station_id, [])
        if not readings:
            continue
        station_payloads.append(_station_salinity_payload(station, readings))

    station_payloads.sort(
        key=lambda item: (
            {"high_salinity": 2, "moderate": 1, "safe": 0}[item["latest_measurement"]["classification"]["status"]],
            item["latest_measurement"]["ec_us_cm"],
        ),
        reverse=True,
    )

    counts = Counter(item["latest_measurement"]["classification"]["status"] for item in station_payloads)
    district_severity = defaultdict(list)
    for item in station_payloads:
        district_severity[item["district"]].append(item["latest_measurement"]["ec_us_cm"])

    intervention_zones = [
        {
            "district": zone,
            "avg_ec_us_cm": round(mean(values), 1),
            "severity": _classify_salinity(mean(values))["severity"],
        }
        for zone, values in district_severity.items()
        if mean(values) > SAFE_EC_MAX
    ]
    intervention_zones.sort(key=lambda item: item["avg_ec_us_cm"], reverse=True)

    severity_trend = {
        "safe": counts.get("safe", 0),
        "moderate": counts.get("moderate", 0),
        "high_salinity": counts.get("high_salinity", 0),
    }

    role_view = {
        "farmer": {
            "alerts": [
                {
                    "station_id": item["station_id"],
                    "station_name": item["station_name"],
                    "message": item["role_alerts"]["farmer"]["message"],
                    "action_suggestion": item["role_alerts"]["farmer"]["action_suggestion"],
                    "status": item["latest_measurement"]["classification"]["label"],
                }
                for item in station_payloads[:12]
            ]
        },
        "policymaker": {
            "area_summary": {
                "total_stations": len(station_payloads),
                "intervention_zones": intervention_zones[:10],
                "severity_trends": severity_trend,
            }
        },
        "researcher": {
            "dataset": [
                {
                    "station_id": item["station_id"],
                    "state": item["state"],
                    "district": item["district"],
                    "ec_us_cm": item["latest_measurement"]["ec_us_cm"],
                    "tds_mg_l": item["latest_measurement"]["tds_mg_l"],
                    "salinity_ppt": item["latest_measurement"]["salinity_ppt"],
                    "classification": item["latest_measurement"]["classification"]["status"],
                    "anomaly_detected": item["trend"]["anomaly_detected"],
                }
                for item in station_payloads
            ],
            "salinity_trends": severity_trend,
            "anomalies": [
                {
                    "station_id": item["station_id"],
                    "district": item["district"],
                    "ec_us_cm": item["latest_measurement"]["ec_us_cm"],
                }
                for item in station_payloads
                if item["trend"]["anomaly_detected"]
            ],
        },
    }

    return {
        "module": "salinity_monitoring",
        "role": role,
        "thresholds": {
            "safe_ec_max_us_cm": SAFE_EC_MAX,
            "moderate_ec_max_us_cm": MODERATE_EC_MAX,
            "tds_conversion_factor": EC_TO_TDS_FACTOR,
        },
        "summary": {
            "total_stations": len(station_payloads),
            "status_counts": dict(counts),
            "intervention_zones": intervention_zones[:10],
            "severity_trends": severity_trend,
        },
        "stations": station_payloads,
        "role_view": role_view[role],
    }


def get_salinity_station_detail(db: Session, user: dict, station_id: str) -> dict:
    role = _user_role(user)
    station = db.query(Station).filter(Station.station_id == station_id).first()
    if not station:
        return {"error": f"Station {station_id} not found"}

    readings = (
        db.query(DWLRReading)
        .filter(DWLRReading.station_id == station_id)
        .order_by(DWLRReading.timestamp)
        .all()
    )
    if not readings:
        return {"error": f"No readings for station {station_id}"}

    payload = _station_salinity_payload(station, readings)
    return {
        "module": "salinity_monitoring",
        "role": role,
        "station": payload,
        "frontend_ready": True,
    }
