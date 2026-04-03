"""
SubTerra — Database Connection & Session Management
backend/app/db/database.py

Architecture:
  - Sync SQLAlchemy engine + session → used by all FastAPI routes and services
  - Async init_db() → called once at app startup (lifespan)
  - check_db_connection() → sync, used by /health endpoint

Why sync (not async)?
  The full pipeline (scraper → clean_data → db_writer) is synchronous psycopg2.
  All three Phase 2 service files (analytics, recharge, alerts) are sync.
  Mixing one async DB layer into a sync stack causes generator/await conflicts.
  Sync SQLAlchemy is simpler, equally performant for this use case, and consistent.

Both the pipeline (psycopg2 direct writes) and FastAPI routes (SQLAlchemy reads)
talk to the same three tables defined in app/models/station.py:
  - stations
  - dwlr_readings
  - rainfall
"""

import logging
import random
from datetime import date, datetime, timedelta, timezone
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker, Session
from sqlalchemy.pool import StaticPool

from app.config import settings                 # backend/config.py
from app.models.station import Base, DWLRReading, Rainfall, Station

log = logging.getLogger("subterra.database")
IS_SQLITE = settings.DATABASE_URL.startswith("sqlite")


# ─────────────────────────────────────────────
# ENGINE — sync, connection pooled
# ─────────────────────────────────────────────
engine_kwargs = {
    "echo": settings.DEBUG,
}
if IS_SQLITE:
    engine_kwargs["connect_args"] = {"check_same_thread": False}
    if settings.DATABASE_URL in {"sqlite://", "sqlite:///:memory:"}:
        engine_kwargs["poolclass"] = StaticPool
else:
    engine_kwargs.update({
        "pool_size": 10,
        "max_overflow": 20,
        "pool_pre_ping": True,
        "pool_recycle": 3600,
    })

engine = create_engine(settings.DATABASE_URL, **engine_kwargs)


# ─────────────────────────────────────────────
# SESSION FACTORY
# One session per request — never share sessions across requests.
# ─────────────────────────────────────────────
SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,                 # keep objects usable after commit
)


# ─────────────────────────────────────────────
# DEPENDENCY — injected into every FastAPI route
# ─────────────────────────────────────────────
def get_db():
    """
    FastAPI dependency — provides a DB session per request.
    Commits on success, rolls back on any exception,
    always closes the session when the request is done.

    Usage in any route:
        from sqlalchemy.orm import Session
        from fastapi import Depends
        from app.db.database import get_db

        @router.get("/something")
        def my_route(db: Session = Depends(get_db)):
            return db.query(Station).all()
    """
    db: Session = SessionLocal()
    try:
        yield db
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


# ─────────────────────────────────────────────
# INIT — called once at startup from main.py lifespan
# Kept as a regular function (not async) — engine.begin() is sync.
# main.py calls it inside the lifespan context manager.
# ─────────────────────────────────────────────
def init_db():
    """
    Creates all three tables if they don't already exist:
      - stations       (from Station model)
      - dwlr_readings  (from DWLRReading model)
      - rainfall       (from Rainfall model)

    Also enables TimescaleDB hypertable on dwlr_readings
    for fast 7-day chunk time-series queries.
    Falls back silently if TimescaleDB is not available.

    Safe to call multiple times — all DDL uses IF NOT EXISTS.
    db_writer.py also calls ensure_schema() via psycopg2 on pipeline
    startup — both are idempotent, no conflict.
    """
    with engine.begin() as conn:

        # Create all tables from station.py models
        Base.metadata.create_all(conn)
        log.info("  Tables created (stations, dwlr_readings, rainfall) ✅")

        # TimescaleDB hypertable — 7-day chunks on dwlr_readings
        # Makes "last 30 days for station X" queries extremely fast
        if not IS_SQLITE:
            try:
                conn.execute(text("""
                    SELECT create_hypertable(
                        'dwlr_readings',
                        'timestamp',
                        if_not_exists       => TRUE,
                        migrate_data        => TRUE,
                        chunk_time_interval => INTERVAL '7 days'
                    );
                """))
                log.info("  TimescaleDB hypertable enabled on dwlr_readings ✅")
            except Exception as e:
                log.warning(f"  Hypertable skipped (plain PostgreSQL fallback): {e}")

        # Indexes
        try:
            conn.execute(text("""
                CREATE INDEX IF NOT EXISTS idx_readings_station_time
                ON dwlr_readings (station_id, timestamp DESC);
            """))
            conn.execute(text("""
                CREATE INDEX IF NOT EXISTS idx_stations_state
                ON stations (state);
            """))
            conn.execute(text("""
                CREATE INDEX IF NOT EXISTS idx_stations_district
                ON stations (district);
            """))
            log.info("  Indexes created ✅")
        except Exception as e:
            log.warning(f"  Index creation skipped: {e}")

        _seed_demo_data_if_empty(conn)


# ─────────────────────────────────────────────
# HEALTH CHECK — used by GET /health
# Both names exported so main.py and routes can use either.
# ─────────────────────────────────────────────
def check_connection() -> bool:
    """
    Ping the database. Returns True if reachable, False if not.
    Sync — called by GET /api/health in api/main.py.
    """
    try:
        with SessionLocal() as db:
            db.execute(text("SELECT 1"))
        return True
    except Exception as e:
        log.warning(f"  DB health check failed: {e}")
        return False


# Alias — your original database.py exported this name
# Phase 2 main.py uses check_connection(), both work.
check_db_connection = check_connection


STATE_SEED_POINTS = {
    "Andhra Pradesh": {"lat": 15.9129, "lon": 79.7400, "base": 13.0},
    "Arunachal Pradesh": {"lat": 28.2180, "lon": 94.7278, "base": 7.5},
    "Assam": {"lat": 26.2006, "lon": 92.9376, "base": 6.0},
    "Bihar": {"lat": 25.0961, "lon": 85.3131, "base": 7.0},
    "Chhattisgarh": {"lat": 21.2787, "lon": 81.8661, "base": 11.0},
    "Goa": {"lat": 15.2993, "lon": 74.1240, "base": 8.0},
    "Gujarat": {"lat": 22.2587, "lon": 71.1924, "base": 22.0},
    "Haryana": {"lat": 29.0588, "lon": 76.0856, "base": 11.0},
    "Himachal Pradesh": {"lat": 31.1048, "lon": 77.1734, "base": 15.0},
    "Jharkhand": {"lat": 23.6102, "lon": 85.2799, "base": 9.0},
    "Karnataka": {"lat": 15.3173, "lon": 75.7139, "base": 9.0},
    "Kerala": {"lat": 10.8505, "lon": 76.2711, "base": 7.0},
    "Madhya Pradesh": {"lat": 22.9734, "lon": 78.6569, "base": 14.0},
    "Maharashtra": {"lat": 19.7515, "lon": 75.7139, "base": 8.0},
    "Manipur": {"lat": 24.6637, "lon": 93.9063, "base": 8.5},
    "Meghalaya": {"lat": 25.4670, "lon": 91.3662, "base": 7.0},
    "Mizoram": {"lat": 23.1645, "lon": 92.9376, "base": 8.2},
    "Nagaland": {"lat": 26.1584, "lon": 94.5624, "base": 8.8},
    "Odisha": {"lat": 20.9517, "lon": 85.0985, "base": 8.0},
    "Punjab": {"lat": 31.1471, "lon": 75.3412, "base": 12.0},
    "Rajasthan": {"lat": 27.0238, "lon": 74.2179, "base": 18.0},
    "Sikkim": {"lat": 27.5330, "lon": 88.5122, "base": 9.0},
    "Tamil Nadu": {"lat": 11.1271, "lon": 78.6569, "base": 10.0},
    "Telangana": {"lat": 18.1124, "lon": 79.0193, "base": 16.0},
    "Tripura": {"lat": 23.9408, "lon": 91.9882, "base": 7.5},
    "Uttar Pradesh": {"lat": 26.8467, "lon": 80.9462, "base": 6.0},
    "Uttarakhand": {"lat": 30.0668, "lon": 79.0193, "base": 12.0},
    "West Bengal": {"lat": 22.9868, "lon": 87.8550, "base": 5.0},
}

STATE_CODES = {
    "Andhra Pradesh": "APR",
    "Arunachal Pradesh": "ARP",
    "Assam": "ASM",
    "Bihar": "BHR",
    "Chhattisgarh": "CHG",
    "Goa": "GOA",
    "Gujarat": "GUJ",
    "Haryana": "HRY",
    "Himachal Pradesh": "HMP",
    "Jharkhand": "JHK",
    "Karnataka": "KAR",
    "Kerala": "KER",
    "Madhya Pradesh": "MDP",
    "Maharashtra": "MHR",
    "Manipur": "MNP",
    "Meghalaya": "MEG",
    "Mizoram": "MZR",
    "Nagaland": "NAG",
    "Odisha": "ODS",
    "Punjab": "PNJ",
    "Rajasthan": "RAJ",
    "Sikkim": "SKM",
    "Tamil Nadu": "TMN",
    "Telangana": "TLG",
    "Tripura": "TRP",
    "Uttar Pradesh": "UTP",
    "Uttarakhand": "UTK",
    "West Bengal": "WBG",
}

AQUIFER_TYPES = ["Alluvial", "Hard Rock", "Basalt", "Fractured Granite"]
STATIONS_PER_STATE = 6
READINGS_PER_STATION = 60
RAINFALL_DAYS = 30


def _seed_demo_data_if_empty(conn) -> None:
    session = Session(bind=conn)
    try:
        existing = session.query(Station).count()
        if existing > 0:
            return

        stations = []
        station_profiles = {}
        for state, cfg in STATE_SEED_POINTS.items():
            state_rng = random.Random(f"stations:{state}")
            state_code = STATE_CODES[state]
            for index in range(STATIONS_PER_STATE):
                station_id = f"CGWB_{state_code}_{index + 1:03d}"
                district = f"{state} District {index + 1}"
                stations.append(
                    Station(
                        station_id=station_id,
                        station_name=f"{state} Station {index + 1}",
                        latitude=round(cfg["lat"] + state_rng.uniform(-1.2, 1.2), 4),
                        longitude=round(cfg["lon"] + state_rng.uniform(-1.6, 1.6), 4),
                        state=state,
                        district=district,
                        block=f"Block {index + 1}",
                        well_depth_m=round(state_rng.uniform(18, 85), 1),
                        aquifer_type=state_rng.choice(AQUIFER_TYPES),
                    )
                )
                station_profiles[station_id] = {
                    "base": cfg["base"] + state_rng.uniform(-3.2, 3.2),
                    "step": state_rng.uniform(-0.018, 0.028),
                    "anomaly_points": {44, 51, 59} if index == 0 and cfg["base"] >= 16 else set(),
                }
        session.add_all(stations)

        now = datetime.now(timezone.utc)
        readings = []
        for station in stations:
            profile = station_profiles[station.station_id]
            for idx in range(READINGS_PER_STATION):
                ts = now - timedelta(hours=(READINGS_PER_STATION - idx) * 12)
                level = round(profile["base"] + profile["step"] * idx, 3)
                readings.append(DWLRReading(
                    station_id=station.station_id,
                    timestamp=ts,
                    water_level_m=level,
                    data_quality_flag="G",
                    is_anomaly=idx in profile["anomaly_points"],
                    anomaly_reason="Rapid deepening trend" if idx in profile["anomaly_points"] else "",
                ))
        session.add_all(readings)

        rainfall_rows = []
        for station in stations:
            for offset in range(RAINFALL_DAYS):
                rainfall_rows.append(Rainfall(
                    state=station.state,
                    district=station.district,
                    date=date.today() - timedelta(days=offset),
                    rainfall_mm=round(4.5 + ((offset * 2 + len(station.state)) % 17), 2),
                ))
        deduped = {(row.state, row.district, row.date): row for row in rainfall_rows}
        session.add_all(deduped.values())
        session.flush()
        log.info("  Demo seed inserted: %s stations, %s readings, %s rainfall rows ✅", len(stations), len(readings), len(deduped))
    finally:
        session.close()
