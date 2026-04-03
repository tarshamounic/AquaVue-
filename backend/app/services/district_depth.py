import csv
from functools import lru_cache
from pathlib import Path


DATA_PATH = Path(__file__).resolve().parents[2] / "data" / "district_groundwater_depth.csv"
YEAR_REMAP = {
    2019: 2023,
    2020: 2024,
    2021: 2025,
}

# The source CSV contains three malformed range labels. Based on the ordering of
# the series and common groundwater depth banding, we normalize them to 2-5,
# 5-10, and 10-20 mbgl for display and API responses.
DEPTH_BUCKETS = [
    {
        "key": "0_2",
        "label": "0-2 mbgl",
        "no_column": "Depth to Water Level (mbgl) - 0 - 2 - No",
        "pct_column": "Depth to Water Level (mbgl) - 0 - 2 - %",
    },
    {
        "key": "2_5",
        "label": "2-5 mbgl",
        "no_column": "Depth to Water Level (mbgl) - 45048 - No",
        "pct_column": "Depth to Water Level (mbgl) - 45048 - %",
    },
    {
        "key": "5_10",
        "label": "5-10 mbgl",
        "no_column": "Depth to Water Level (mbgl) - 45204 - No",
        "pct_column": "Depth to Water Level (mbgl) - 45204 - %",
    },
    {
        "key": "10_20",
        "label": "10-20 mbgl",
        "no_column": "Depth to Water Level (mbgl) - 44105 - No",
        "pct_column": "Depth to Water Level (mbgl) - 44105 - %",
    },
    {
        "key": "20_40",
        "label": "20-40 mbgl",
        "no_column": "Depth to Water Level (mbgl) - 20 - 40 - No",
        "pct_column": "Depth to Water Level (mbgl) - 20 - 40 - %",
    },
    {
        "key": "gt_40",
        "label": ">40 mbgl",
        "no_column": "Depth to Water Level (mbgl) - > 40 - No",
        "pct_column": "Depth to Water Level (mbgl) - > 40 - %",
    },
]


def _to_int(value: str | None) -> int:
    try:
        return int(float((value or "0").strip()))
    except (TypeError, ValueError, AttributeError):
        return 0


def _to_float(value: str | None) -> float:
    try:
        return round(float((value or "0").strip()), 1)
    except (TypeError, ValueError, AttributeError):
        return 0.0


def _bucket_payload(row: dict) -> list[dict]:
    buckets = []
    for bucket in DEPTH_BUCKETS:
        buckets.append(
            {
                "key": bucket["key"],
                "label": bucket["label"],
                "count": _to_int(row.get(bucket["no_column"])),
                "percentage": _to_float(row.get(bucket["pct_column"])),
            }
        )
    return buckets


def _enrich_record(record: dict) -> dict:
    buckets = record["buckets"]
    dominant_bucket = max(buckets, key=lambda bucket: bucket["count"])
    shallow_share = round(sum(bucket["percentage"] for bucket in buckets[:2]), 1)
    moderate_share = round(sum(bucket["percentage"] for bucket in buckets[2:4]), 1)
    stressed_share = round(sum(bucket["percentage"] for bucket in buckets[3:]), 1)
    critical_share = round(sum(bucket["percentage"] for bucket in buckets[4:]), 1)
    return {
        **record,
        "dominant_bucket": dominant_bucket["label"],
        "shallow_share": shallow_share,
        "moderate_share": moderate_share,
        "stressed_share": stressed_share,
        "critical_share": critical_share,
    }


@lru_cache(maxsize=1)
def _load_rows() -> list[dict]:
    if not DATA_PATH.exists():
        raise FileNotFoundError(f"District depth dataset not found at {DATA_PATH}")

    records: list[dict] = []
    with DATA_PATH.open("r", encoding="utf-8-sig", newline="") as file_obj:
        reader = csv.DictReader(file_obj)
        for row in reader:
            year = (row.get("Year") or "").strip()
            district = (row.get("District") or "").strip()
            if not year or not district or year.lower() == "total" or district.lower() == "total":
                continue

            source_year = int(year)
            records.append(
                _enrich_record(
                    {
                        "year": YEAR_REMAP.get(source_year, source_year),
                        "district": district,
                        "station_count": _to_int(row.get("No of station")),
                        "buckets": _bucket_payload(row),
                    }
                )
            )
    return records


def _aggregate_rows(rows: list[dict]) -> dict:
    total_stations = sum(row["station_count"] for row in rows)
    bucket_counts = {bucket["key"]: 0 for bucket in DEPTH_BUCKETS}
    for row in rows:
        for bucket in row["buckets"]:
            bucket_counts[bucket["key"]] += bucket["count"]

    buckets = []
    for bucket in DEPTH_BUCKETS:
        count = bucket_counts[bucket["key"]]
        pct = round((count / total_stations) * 100, 1) if total_stations else 0.0
        buckets.append(
            {
                "key": bucket["key"],
                "label": bucket["label"],
                "count": count,
                "percentage": pct,
            }
        )

    return _enrich_record(
        {
            "year": rows[0]["year"] if rows else None,
            "district": "All Districts",
            "station_count": total_stations,
            "buckets": buckets,
        }
    )


def get_available_years() -> list[int]:
    return sorted({row["year"] for row in _load_rows()})


def get_available_districts() -> list[str]:
    return sorted({row["district"] for row in _load_rows()})


def get_district_depth_overview() -> dict:
    rows = _load_rows()
    years = get_available_years()
    latest_year = years[-1]
    latest_rows = [row for row in rows if row["year"] == latest_year]
    aggregate = _aggregate_rows(latest_rows)
    top_stressed = max(latest_rows, key=lambda row: (row["critical_share"], row["stressed_share"], row["station_count"]))

    return {
        "dataset_name": "District groundwater depth distribution",
        "region": "Tamil Nadu",
        "source_file": DATA_PATH.name,
        "years": years,
        "latest_year": latest_year,
        "district_count": len(get_available_districts()),
        "record_count": len(rows),
        "latest_summary": aggregate,
        "top_stressed_district": {
            "district": top_stressed["district"],
            "critical_share": top_stressed["critical_share"],
            "stressed_share": top_stressed["stressed_share"],
            "station_count": top_stressed["station_count"],
        },
    }


def get_year_summary(year: int | None = None) -> dict:
    years = get_available_years()
    selected_year = year or years[-1]
    if selected_year not in years:
        raise ValueError(f"No district depth data found for year {selected_year}")

    rows = [row for row in _load_rows() if row["year"] == selected_year]
    rows.sort(key=lambda row: (-row["critical_share"], -row["stressed_share"], row["district"]))

    return {
        "year": selected_year,
        "district_count": len(rows),
        "summary": _aggregate_rows(rows),
        "districts": rows,
    }


def get_district_detail(district: str) -> dict:
    requested = district.strip().lower()
    matches = [row for row in _load_rows() if row["district"].lower() == requested]
    if not matches:
        raise ValueError(f"No district depth data found for district '{district}'")

    matches.sort(key=lambda row: row["year"])
    latest = matches[-1]
    worst = max(matches, key=lambda row: (row["critical_share"], row["stressed_share"]))
    best = min(matches, key=lambda row: (row["critical_share"], row["stressed_share"]))

    return {
        "district": latest["district"],
        "latest_year": latest["year"],
        "latest": latest,
        "trend": matches,
        "best_year": {
            "year": best["year"],
            "critical_share": best["critical_share"],
            "stressed_share": best["stressed_share"],
        },
        "worst_year": {
            "year": worst["year"],
            "critical_share": worst["critical_share"],
            "stressed_share": worst["stressed_share"],
        },
    }
