"""
app/services/alerts.py — SubTerra
Service layer for Task 3 — Resource Evaluation + Alert Engine.
"""
import logging
from datetime import datetime, timedelta, timezone
from typing import Optional

import pandas as pd
from sqlalchemy.orm import Session

from app.models.station import DWLRReading, Station
from algorithms.task3_evaluation import (
    evaluate_station, evaluate_all_stations,
    generate_district_scorecard, generate_state_scorecard,
)

log = logging.getLogger("subterra.service.alerts")
ALERT_STATUSES = {"critical", "over_exploited"}
ALERT_PRIORITY = {"over_exploited": 2, "critical": 1}


def _build_alert_payload(result: dict) -> dict:
    status = result.get("status", "critical")
    current_level = result.get("current_level_m") or 0
    annual_depletion = result.get("annual_depletion_rate_m") or 0
    severity = "high" if status == "critical" else "severe"
    if status == "over_exploited":
        alert_type = "depletion_emergency"
        recommended_action = "Reduce groundwater extraction immediately and prioritize recharge intervention."
    else:
        alert_type = "critical_stress"
        recommended_action = "Monitor this station daily and prepare local conservation measures."

    return {
        **result,
        "severity": severity,
        "alert_type": alert_type,
        "headline": f"{result.get('station_name', result.get('station_id', 'Station'))} is {result.get('status_label', 'Critical')}",
        "message": (
            f"{result.get('district', 'This district')} is reporting a groundwater depth of "
            f"{current_level:.2f} m with an annual depletion rate of {annual_depletion:.2f} m."
        ),
        "recommended_action": recommended_action,
        "triggered_at": result.get("as_of"),
    }


def get_station_evaluation(
    station_id:   str,
    db:           Session,
    days:         int = 365,
    stage_of_dev: Optional[float] = None,
) -> dict:
    """Fetch readings and run Task 3 evaluation for one station."""
    station = db.query(Station).filter(Station.station_id == station_id).first()
    if not station:
        return {"error": f"Station {station_id} not found"}

    # Fetch ALL readings (no time filter)
    rows = (
        db.query(DWLRReading)
        .filter(DWLRReading.station_id == station_id)
        .order_by(DWLRReading.timestamp)
        .limit(15000)
        .all()
    )

    if not rows:
        return {"error": f"No readings for station {station_id}"}

    readings_df  = _readings_to_df(rows)
    station_meta = _station_to_dict(station)
    log.info(f"Task3 [{station_id}]: {len(readings_df)} readings")
    return evaluate_station(readings_df, station_meta, stage_of_dev)


def get_active_alerts(
    db:       Session,
    state:    Optional[str] = None,
    district: Optional[str] = None,
    days:     int = 2,
) -> list[dict]:
    """Return all stations currently in Critical or Over-Exploited status."""
    station_query = db.query(Station)
    if state:
        station_query = station_query.filter(Station.state.ilike(f"%{state}%"))
    if district:
        station_query = station_query.filter(Station.district.ilike(f"%{district}%"))

    stations = station_query.all()
    if not stations:
        return []

    station_ids  = [s.station_id for s in stations]
    reading_rows = (
        db.query(DWLRReading)
        .filter(DWLRReading.station_id.in_(station_ids))
        .limit(100000)
        .all()
    )

    if not reading_rows:
        return []

    readings_df = _readings_to_df(reading_rows)
    stations_df = pd.DataFrame([_station_to_dict(s) for s in stations])
    results     = evaluate_all_stations(readings_df, stations_df)
    alerts      = [_build_alert_payload(r) for r in results if r.get("status") in ALERT_STATUSES]
    alerts.sort(key=lambda x: (
        -ALERT_PRIORITY.get(x.get("status",""), 0),
        -(x.get("current_level_m") or 0),
    ))
    log.info(f"Active alerts: {len(alerts)}")
    return alerts


def get_district_scorecard(state: str, district: str, db: Session, days: int = 365) -> dict:
    stations = (
        db.query(Station)
        .filter(Station.state.ilike(f"%{state}%"), Station.district.ilike(f"%{district}%"))
        .all()
    )
    if not stations:
        return {"error": f"No stations in {district}, {state}"}

    station_ids  = [s.station_id for s in stations]
    reading_rows = db.query(DWLRReading).filter(DWLRReading.station_id.in_(station_ids)).limit(50000).all()
    readings_df  = _readings_to_df(reading_rows)
    stations_df  = pd.DataFrame([_station_to_dict(s) for s in stations])
    results      = evaluate_all_stations(readings_df, stations_df)
    scorecard    = generate_district_scorecard(results)
    scorecard["state"] = state; scorecard["district"] = district
    return scorecard


def get_state_scorecard(state: str, db: Session, days: int = 365) -> dict:
    districts = (
        db.query(Station.district)
        .filter(Station.state.ilike(f"%{state}%"))
        .distinct().all()
    )
    district_scorecards = {}
    for (district,) in districts:
        if district:
            card = get_district_scorecard(state, district, db, days)
            if "error" not in card:
                district_scorecards[district] = card
    if not district_scorecards:
        return {"error": f"No data for state: {state}"}
    scorecard = generate_state_scorecard(district_scorecards)
    scorecard["state"] = state
    return scorecard


def _readings_to_df(rows) -> pd.DataFrame:
    df = pd.DataFrame([{
        "station_id":        r.station_id,
        "timestamp":         r.timestamp,
        "water_level_m":     r.water_level_m,
        "data_quality_flag": r.data_quality_flag or "G",
    } for r in rows])
    if not df.empty:
        df["timestamp"] = pd.to_datetime(df["timestamp"])
        if df["timestamp"].dt.tz is None:
            df["timestamp"] = df["timestamp"].dt.tz_localize("Asia/Kolkata")
    return df


def _station_to_dict(s) -> dict:
    return {
        "station_id":   s.station_id,   "station_name": s.station_name,
        "state":        s.state,         "district":     s.district,
        "block":        s.block,         "aquifer_type": s.aquifer_type,
        "well_depth_m": s.well_depth_m,  "latitude":     s.latitude,
        "longitude":    s.longitude,
    }
