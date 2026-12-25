#!/usr/bin/env python3
"""Refresh data/uncrewed_deployments.json and data/uncrewed_deployments.js.

These two checked-in files are the snapshot behind the uncrewed layers.
Run by hand from the repo root:

    python3 tools/refresh_uncrewed_deployments.py
    python3 tools/refresh_uncrewed_deployments.py --self-test
    python3 tools/refresh_uncrewed_deployments.py --dry-run
    python3 tools/refresh_uncrewed_deployments.py --out-dir /tmp/uncrewed-snap --summary-json /tmp/uncrewed-summary.json
    python3 tools/refresh_uncrewed_deployments.py --now 2026-12-19T12:00:00Z --dry-run

The script writes only those two snapshot files, unless --out-dir names
another directory. Review the diff, then commit and push yourself. Nothing
here publishes anything.

Before writing, the script refuses a snapshot when gliders, Argo,
drifters, or NDBC offshore buoys return 0 rows, when those counts drop
sharply against the baseline snapshot, or when the generated .js payload
does not parse to the same object as the .json payload. NOAA Saildrone
missions can drop to 0 between field seasons, so a successful catalog
query that finds no recent missions is recorded as 0 and does not fail
the refresh. The refresh does fail when the PMEL allDatasets catalog
query fails or returns invalid data, when an active Saildrone dataset
query fails unexpectedly, or when the NDBC activestations.xml or
latest_obs.txt fetch fails, is empty, or is malformed or truncated. Pass
--allow-large-drop only after a reviewed count swing. --dry-run runs the
fetch, sanity checks, and diff summary without writing the snapshot files.

map.html (Ship map) reads this static repo snapshot when Uncrewed platforms
is turned on. The Ship map does not fetch IOOS, Argo, AOML, or PMEL ERDDAP
from the browser, and it does not fetch NDBC station files from the
browser. Uncrewed platforms starts off. Gliders start checked.
Argo floats, surface drifters, Saildrone missions, and NDBC offshore
buoys start unchecked.

map_classic.html (the previous map) still tries a live IOOS Glider DAC
fetch and falls back to this snapshot. Argo positions on that page always
come from this snapshot, because the Argo ERDDAP server sends no CORS
header. That page ignores the drifters, saildrones, and buoys blocks, so
adding them keeps the previous map compatible.

Sources (public, no keys):
 - IOOS Glider DAC ERDDAP (https://gliders.ioos.us/erddap/): datasets whose
   latest data time is within the last 3 days; latest position of each from
   tabledap orderByMax("time"). A -delayed dataset is dropped when the
   matching real-time deployment is also in that window, so each active
   glider deployment appears once.
 - Argo floats from the Ifremer Argo ERDDAP
   (https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats): latest profile
   position of each float with a profile in the last 12 days. Rows whose
   report timestamp is later than the UTC generation time, or whose
   coordinates are missing or invalid, are dropped. If that dataset query
   fails, the same Ifremer ERDDAP ArgoFloats-index table is reduced to the
   latest valid profile per float.
 - Surface drifters from the NOAA AOML Physical Oceanography Division
   near-real-time ERDDAP table
   (https://cwcgom.aoml.noaa.gov/erddap/tabledap/DRIFTERS_LAST_10_DAYS_LOCATIONS_TYPE).
   The last 10 days of reports are reduced to the latest valid point per
   platform_name. The AOML type field is a sensor code (0 pressure and
   wave, 1 pressure, 2 wave, 3 neither), not drogue status. Platform IDs
   are stored as AOML reports them.
 - NOAA-funded Saildrone missions from NOAA PMEL ERDDAP
   (https://data.pmel.noaa.gov/pmel/erddap/tabledap/allDatasets.json).
   Mission datasets are identified on each run from datasetID, title, and
   institution. Collection, sensor-only, delayed, and non-NOAA copies are
   left out. Only missions whose maxTime is within the last 3 days are
   kept. The latest valid position of each remaining dataset is stored.
 - NOAA NDBC offshore buoys and moorings from
   https://www.ndbc.noaa.gov/activestations.xml and
   https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt.
   Only station types buoy, tao, and dart are kept. Coastal fixed
   stations, oilrig, other, usv, and remaining types are left out.
   A station is kept only when it appears in latest_obs.txt with a valid
   observation timestamp that is not later than the UTC generation time.
   Station IDs are matched without regard to letter case. Positions come
   from the latest observation and are rounded to 0.01 degrees.
 - Voice of the Ocean Foundation (VOTO) gliders from the VOTO ERDDAP
   (https://erddap.observations.voiceoftheocean.org/erddap/tabledap/allDatasets.json).
   Only real-time trajectory datasets named like SEA055_M112_R or
   SHW003_M16_R, with institution VOTO, are considered. A deployment is
   kept when its catalog maxTime is within the last 3 days. The final rows
   of a VOTO trajectory often have empty coordinates, so the position is
   the latest row that has both latitude and longitude. A VOTO deployment
   is dropped when the IOOS Glider DAC list already has the same glider
   serial and deployment day. VOTO gliders are stored in their own
   voto_gliders block, and the Ship map draws them with the Gliders
   checkbox and icon. A count of 0 is valid between deployments. VOTO data
   are CC BY 4.0 and need the Voice of the Ocean Foundation acknowledgement.

Positions are rounded to 0.01 degrees (about 1 km), which is plenty for a
world map and keeps the file small.
"""
from __future__ import annotations

import argparse
import datetime
import io
import json
import math
import re
import sys
import tempfile
import time
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "researchvessels.org snapshot script (contact ships@oceandata.org)"
GLIDER_DAYS, ARGO_DAYS, DRIFTER_DAYS, SAILDRONE_DAYS = 3, 12, 10, 3
DELAYED_SUFFIX = "-delayed"
JSON_NAME = "uncrewed_deployments.json"
JS_NAME = "uncrewed_deployments.js"
DEFAULT_JSON = ROOT / "data" / JSON_NAME
GLIDER_DROP_MIN_BASELINE = 6
ARGO_DROP_MIN_BASELINE = 100
DRIFTER_DROP_MIN_BASELINE = 400
BUOY_DROP_MIN_BASELINE = 50
GLIDER_DROP_RATIO = 0.50
ARGO_DROP_RATIO = 0.35
DRIFTER_DROP_RATIO = 0.35
BUOY_DROP_RATIO = 0.35
DRIFTER_TABLE = (
    "https://cwcgom.aoml.noaa.gov/erddap/tabledap/DRIFTERS_LAST_10_DAYS_LOCATIONS_TYPE.json"
)
DRIFTER_QUERY = DRIFTER_TABLE + "?platform_name,time,latitude,longitude,type"
DRIFTER_PAGE = (
    "https://cwcgom.aoml.noaa.gov/erddap/tabledap/DRIFTERS_LAST_10_DAYS_LOCATIONS_TYPE.html"
)
DRIFTER_SOURCE = (
    "Drifter positions: NOAA Atlantic Oceanographic and Meteorological Laboratory (AOML), "
    "Physical Oceanography Division, Global Drifter Program."
)
DRIFTER_LICENSE = "Data may be used and redistributed for free; not intended for legal use"
DRIFTER_TYPE_NOTE = (
    "The AOML type field describes sensors (0 = pressure and wave, 1 = pressure, "
    "2 = wave, 3 = neither), not drogue status."
)
PMEL_CATALOG = (
    "https://data.pmel.noaa.gov/pmel/erddap/tabledap/allDatasets.json"
    "?datasetID,title,institution,minTime,maxTime"
)
PMEL_CATALOG_PAGE = "https://data.pmel.noaa.gov/pmel/erddap/tabledap/allDatasets.html"
PMEL_TABLEDAP = "https://data.pmel.noaa.gov/pmel/erddap/tabledap/"
PMEL_CATALOG_COLUMNS = ("datasetID", "title", "institution", "minTime", "maxTime")
SAILDRONE_SOURCE = (
    "Saildrone positions: NOAA Pacific Marine Environmental Laboratory (PMEL) ERDDAP, "
    "NOAA-funded missions."
)
SAILDRONE_LICENSE = "NOAA, CC0 1.0 public domain dedication"
SAILDRONE_NOTE = (
    "Only NOAA-funded Saildrone missions published on NOAA PMEL ERDDAP are included. "
    "A mission is kept when its catalog maxTime is within the last 3 days. "
    "A count of 0 is valid between field seasons."
)
SAILDRONE_MISSION_ID = re.compile(r"^sd\d+[A-Za-z0-9_.-]*$", re.I)
SAILDRONE_SKIP_MARKERS = ("_lwr", "_adcp", "sbe56", "template", "delayed")
ARGO_FLOATS_QUERY = (
    "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.json?platform_number,time,latitude,longitude&time%3E=now-"
    + str(ARGO_DAYS)
    + 'days&orderByMax(%22platform_number,time%22)'
)
ARGO_INDEX_QUERY = (
    "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats-index.json?file,date,latitude,longitude&date%3E=now-"
    + str(ARGO_DAYS)
    + "days"
)
ARGO_WMO = re.compile(r"^[0-9]{5,12}$")
NDBC_XML = "https://www.ndbc.noaa.gov/activestations.xml"
NDBC_OBS = "https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt"
NDBC_PAGE = "https://www.ndbc.noaa.gov/"
NDBC_SOURCE = (
    "Station positions and latest observations: NOAA National Data Buoy Center (NDBC)."
)
NDBC_LICENSE = "NOAA, public information"
NDBC_NOTE = (
    "Only NDBC station types buoy, tao, and dart are included. "
    "Coastal fixed stations and other station types are left out. "
    "A station is kept when latest_obs.txt has a valid observation timestamp."
)
NDBC_KEEP_TYPES = frozenset({"buoy", "tao", "dart"})
NDBC_STATION_ID = re.compile(r"^[A-Za-z0-9]{3,12}$")
VOTO_DAYS = 3
VOTO_TABLEDAP = "https://erddap.observations.voiceoftheocean.org/erddap/tabledap/"
VOTO_CATALOG = (
    VOTO_TABLEDAP
    + "allDatasets.json?datasetID,title,institution,cdm_data_type,minTime,maxTime"
)
VOTO_CATALOG_PAGE = VOTO_TABLEDAP + "allDatasets.html"
VOTO_PAGE = "https://erddap.observations.voiceoftheocean.org/erddap/index.html"
VOTO_CATALOG_COLUMNS = ("datasetID", "title", "institution", "cdm_data_type", "minTime", "maxTime")
VOTO_DATASET_ID = re.compile(r"^(?:SEA|SHW)\d+_M\d+_R$")
VOTO_INSTITUTION = "Voice of the Ocean Foundation"
VOTO_SOURCE = (
    "Glider positions: Voice of the Ocean Foundation (VOTO) ERDDAP, "
    "https://voiceoftheocean.org."
)
VOTO_LICENSE = "Creative Commons Attribution 4.0 (CC BY 4.0)"
VOTO_ACKNOWLEDGEMENT = (
    "This study used data collected and made freely available by Voice of the Ocean "
    "Foundation (https://voiceoftheocean.org) accessed from "
    "https://erddap.observations.voiceoftheocean.org/erddap/index.html"
)
VOTO_NOTE = (
    "Only VOTO real-time trajectory datasets (dataset IDs such as SEA055_M112_R) are included. "
    "A deployment is kept when its catalog maxTime is within the last 3 days. "
    "The position is the latest row with valid coordinates, because the final rows of a "
    "VOTO trajectory can have empty coordinates. A VOTO deployment is left out when the "
    "IOOS Glider DAC list already has the same glider serial and deployment day. "
    "The Ship map shows these gliders with the Gliders checkbox and icon. "
    "A count of 0 is valid between deployments."
)
JS_MARKER = "window.RV_DEPLOYMENTS="
JS_HEADER = (
    "/* Generated from data/uncrewed_deployments.json by tools/refresh_uncrewed_deployments.py. Do not edit. */\n"
)


class RefreshError(Exception):
    """Raised when a sanity check refuses to write the snapshot."""


def get_text(url, tries=3, timeout=180):
    err = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            raw = urllib.request.urlopen(req, timeout=timeout).read()
            if not raw:
                raise ValueError("empty response")
            return raw.decode("utf-8")
        except Exception as e:
            err = e
            time.sleep(3)
    raise SystemExit(f"fetch failed: {url}: {err}")


def get(url, tries=3, timeout=180):
    if url in (NDBC_XML, NDBC_OBS):
        return get_text(url, tries=tries, timeout=timeout)
    err = None
    for _ in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            return json.loads(urllib.request.urlopen(req, timeout=timeout).read().decode("utf-8"))
        except Exception as e:
            err = e
            time.sleep(3)
    raise SystemExit(f"fetch failed: {url}: {err}")


def rows(j):
    return j["table"]["rows"]


def parse_utc(value):
    """Parse an ERDDAP timestamp or date into an aware UTC datetime, or None."""
    if value is None:
        return None
    s = str(value).strip()
    if not s:
        return None
    if s.endswith("Z"):
        s = s[:-1] + "+00:00"
    try:
        dt = datetime.datetime.fromisoformat(s)
    except ValueError:
        try:
            dt = datetime.datetime.strptime(s[:10], "%Y-%m-%d")
        except ValueError:
            return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=datetime.timezone.utc)
    return dt.astimezone(datetime.timezone.utc)


def parse_now(value):
    """Return an aware UTC datetime. None keeps the live clock."""
    if value is None:
        return None
    dt = parse_utc(value)
    if dt is None:
        raise RefreshError("invalid --now timestamp: " + str(value))
    return dt


def finite_number(value):
    if isinstance(value, bool) or value is None:
        return None
    try:
        n = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(n):
        return None
    return n


def valid_coords(lat, lon):
    la = finite_number(lat)
    lo = finite_number(lon)
    if la is None or lo is None:
        return False
    return abs(la) <= 90 and abs(lo) <= 180


def realtime_glider_id(dataset_id):
    did = str(dataset_id or "")
    if did.endswith(DELAYED_SUFFIX) and len(did) > len(DELAYED_SUFFIX):
        return did[: -len(DELAYED_SUFFIX)]
    return ""


def dedupe_delayed_gliders(items):
    """Drop a -delayed glider when the matching real-time deployment is present."""
    ids = {str(item.get("id") or "") for item in items}
    kept = []
    dropped = []
    for item in items:
        did = str(item.get("id") or "")
        base = realtime_glider_id(did)
        if base and base in ids:
            dropped.append(did)
            continue
        kept.append(item)
    return kept, dropped


def collect_gliders(fetch, now):
    base = "https://gliders.ioos.us/erddap/tabledap/"
    q = (
        "allDatasets.json?datasetID,title,institution,minTime,maxTime&maxTime%3E=now-"
        + str(GLIDER_DAYS)
        + "days"
    )
    gl = []
    dropped_coords = []
    for did, title, inst, t0, t1 in rows(fetch(base + q)):
        last = rows(fetch(base + urllib.parse.quote(str(did)) + '.json?time,latitude,longitude&orderByMax(%22time%22)'))
        if not last:
            dropped_coords.append(str(did))
            continue
        t, lat, lon = last[0]
        if not valid_coords(lat, lon):
            dropped_coords.append(str(did))
            continue
        gl.append(
            {
                "id": did,
                "title": title,
                "institution": inst,
                "start": t0,
                "time": t,
                "lat": round(float(lat), 2),
                "lon": round(float(lon), 2),
            }
        )
    gl, dropped_delayed = dedupe_delayed_gliders(gl)
    gl.sort(key=lambda x: x["id"])
    return gl, {"coords": dropped_coords, "delayed": dropped_delayed}


def table_columns(payload):
    table = payload.get("table") if isinstance(payload, dict) else None
    names = table.get("columnNames") if isinstance(table, dict) else None
    if isinstance(names, list) and names:
        return [str(name) for name in names]
    return []


def row_map(columns, row):
    if not isinstance(row, (list, tuple)):
        return {}
    if columns:
        out = {}
        for i, name in enumerate(columns):
            if i < len(row):
                out[name] = row[i]
        return out
    if len(row) >= 5:
        return {
            "platform_name": row[0],
            "time": row[1],
            "latitude": row[2],
            "longitude": row[3],
            "type": row[4],
        }
    return {}


def sensor_type(value):
    n = finite_number(value)
    if n is None:
        return None
    code = int(n)
    if code != n or code not in (0, 1, 2, 3):
        return None
    return code


def catalog_table_rows(payload, label):
    if not isinstance(payload, dict):
        raise RefreshError(label + " query returned invalid data")
    table = payload.get("table")
    if not isinstance(table, dict) or not isinstance(table.get("rows"), list):
        raise RefreshError(label + " query returned invalid data")
    return table["rows"]


def catalog_row_fields(row, label, columns=None):
    if not isinstance(row, (list, tuple)) or len(row) < 5:
        raise RefreshError(label + " query returned invalid data")
    if columns:
        rec = {}
        for i, name in enumerate(columns):
            if i < len(row):
                rec[str(name)] = row[i]
        missing = [name for name in PMEL_CATALOG_COLUMNS if name not in rec]
        if missing:
            raise RefreshError(label + " query returned invalid data")
        return tuple(rec[name] for name in PMEL_CATALOG_COLUMNS)
    return row[0], row[1], row[2], row[3], row[4]


def pmel_catalog_rows(payload):
    label = "PMEL allDatasets catalog"
    rows = catalog_table_rows(payload, label)
    names = payload.get("table", {}).get("columnNames") if isinstance(payload, dict) else None
    if not isinstance(names, list) or [str(name) for name in names] != list(PMEL_CATALOG_COLUMNS):
        raise RefreshError(label + " query returned invalid data")
    if not rows:
        raise RefreshError(label + " query returned invalid data")
    return rows, [str(name) for name in names]


def fetch_required(fetch, url, label):
    try:
        return fetch(url)
    except RefreshError:
        raise
    except SystemExit as e:
        raise RefreshError(label + ": " + str(e)) from e
    except Exception as e:
        raise RefreshError(label + ": " + str(e)) from e


def is_saildrone_mission(dataset_id, title, institution):
    did = str(dataset_id or "").strip()
    title_s = str(title or "")
    inst_s = str(institution or "")
    if not SAILDRONE_MISSION_ID.match(did):
        return False
    low_id = did.lower()
    if any(marker in low_id for marker in SAILDRONE_SKIP_MARKERS):
        return False
    blob = (did + " " + title_s).lower()
    if "saildrone" not in blob:
        return False
    return "noaa" in (inst_s + " " + title_s).lower()


def recent_max_time(max_time, now, days):
    stamp = parse_utc(max_time)
    if stamp is None:
        return False
    age_days = (now - stamp).total_seconds() / 86400.0
    return age_days <= float(days)


def saildrone_position_query(dataset_id, lat_name, lon_name):
    return (
        PMEL_TABLEDAP
        + urllib.parse.quote(str(dataset_id))
        + ".json?time,"
        + lat_name
        + ","
        + lon_name
        + '&orderByMax(%22time%22)'
    )


def latest_saildrone_position(fetch, dataset_id):
    queries = (
        saildrone_position_query(dataset_id, "latitude", "longitude"),
        saildrone_position_query(dataset_id, "lat", "lon"),
    )
    last_error = None
    for url in queries:
        try:
            payload = fetch_required(fetch, url, "saildrone dataset query failed for " + str(dataset_id))
        except RefreshError as e:
            last_error = e
            continue
        try:
            data_rows = catalog_table_rows(payload, "saildrone dataset " + str(dataset_id))
        except RefreshError as e:
            last_error = e
            continue
        columns = [name.lower() for name in table_columns(payload)]
        if not data_rows:
            return None
        row = data_rows[0]
        rec = {}
        if columns:
            for i, name in enumerate(columns):
                if i < len(row):
                    rec[name] = row[i]
        elif isinstance(row, (list, tuple)) and len(row) >= 3:
            rec = {"time": row[0], "latitude": row[1], "longitude": row[2]}
        lat = rec.get("latitude", rec.get("lat"))
        lon = rec.get("longitude", rec.get("lon"))
        if lat is None and lon is None and last_error is None and url == queries[0]:
            continue
        return rec.get("time"), lat, lon
    if last_error is not None:
        raise last_error
    raise RefreshError("saildrone dataset query failed for " + str(dataset_id))


def collect_saildrones(fetch, now):
    payload = fetch_required(fetch, PMEL_CATALOG, "PMEL allDatasets catalog query failed")
    catalog_rows, catalog_columns = pmel_catalog_rows(payload)
    items = []
    dropped_coords = []
    dropped_future = []
    dropped_time = []
    dropped_stale = []
    for row in catalog_rows:
        did, title, inst, t0, t1 = catalog_row_fields(row, "PMEL allDatasets catalog", catalog_columns)
        if not is_saildrone_mission(did, title, inst):
            continue
        if parse_utc(t1) is None:
            raise RefreshError(
                "PMEL catalog maxTime is missing or invalid for " + str(did)
            )
        if not recent_max_time(t1, now, SAILDRONE_DAYS):
            dropped_stale.append(str(did))
            continue
        last = latest_saildrone_position(fetch, did)
        if last is None:
            dropped_coords.append(str(did))
            continue
        t, lat, lon = last
        if not valid_coords(lat, lon):
            dropped_coords.append(str(did))
            continue
        stamp = parse_utc(t)
        if stamp is None:
            dropped_time.append(str(did))
            continue
        if stamp > now:
            dropped_future.append(str(did))
            continue
        items.append(
            {
                "id": str(did),
                "title": title,
                "institution": inst,
                "start": t0,
                "time": t,
                "lat": round(float(lat), 2),
                "lon": round(float(lon), 2),
            }
        )
    items.sort(key=lambda x: x["id"])
    return items, {
        "coords": dropped_coords,
        "future": dropped_future,
        "time": dropped_time,
        "stale": dropped_stale,
    }


def voto_catalog_rows(payload):
    label = "VOTO allDatasets catalog"
    rows = catalog_table_rows(payload, label)
    names = payload.get("table", {}).get("columnNames") if isinstance(payload, dict) else None
    if not isinstance(names, list) or [str(name) for name in names] != list(VOTO_CATALOG_COLUMNS):
        raise RefreshError(label + " query returned invalid data")
    if not rows:
        raise RefreshError(label + " query returned invalid data")
    return rows, [str(name) for name in names]


def voto_row_fields(row, columns):
    label = "VOTO allDatasets catalog"
    if not isinstance(row, (list, tuple)) or len(row) < len(VOTO_CATALOG_COLUMNS):
        raise RefreshError(label + " query returned invalid data")
    rec = {}
    for i, name in enumerate(columns):
        if i < len(row):
            rec[str(name)] = row[i]
    missing = [name for name in VOTO_CATALOG_COLUMNS if name not in rec]
    if missing:
        raise RefreshError(label + " query returned invalid data")
    return tuple(rec[name] for name in VOTO_CATALOG_COLUMNS)


def is_voto_realtime_trajectory(dataset_id, institution, cdm_data_type):
    did = str(dataset_id or "").strip()
    if not VOTO_DATASET_ID.match(did):
        return False
    if str(institution or "").strip().upper() != "VOTO":
        return False
    return str(cdm_data_type or "").strip().lower() == "trajectory"


def voto_position_query(dataset_id):
    """Latest row of a VOTO deployment that has both coordinates.

    The final rows of a VOTO real-time trajectory often have empty latitude
    and longitude (QC flag 4), so the query skips rows with missing
    coordinates and keeps the last valid position.
    """
    return (
        VOTO_TABLEDAP
        + urllib.parse.quote(str(dataset_id))
        + ".json?time,latitude,longitude&latitude!=NaN&longitude!=NaN&orderByMax(%22time%22)"
    )


def voto_deployment_key(dataset_id, title, start):
    """Return (serial, YYYYMMDD) for a VOTO deployment, for IOOS duplicate checks."""
    did = str(dataset_id or "").strip().upper()
    serial = did.split("_", 1)[0] if "_" in did else ""
    day = ""
    m = re.search(r"(\d{8})T\d{4}", str(title or ""))
    if m:
        day = m.group(1)
    else:
        stamp = parse_utc(start)
        if stamp is not None:
            day = stamp.strftime("%Y%m%d")
    if not serial or not day:
        return None
    return serial, day


def ioos_deployment_keys(gliders):
    keys = set()
    for item in gliders or []:
        if not isinstance(item, dict):
            continue
        text = (str(item.get("id") or "") + " " + str(item.get("title") or "")).upper()
        for serial, day in re.findall(r"(S[EH][AW]\d{3})[-_](\d{8})T\d{4}", text):
            keys.add((serial, day))
    return keys


def dedupe_voto_against_ioos(items, gliders):
    """Drop a VOTO deployment when the IOOS Glider DAC already lists the same serial and deployment day."""
    keys = ioos_deployment_keys(gliders)
    kept = []
    dropped = []
    for item in items:
        key = voto_deployment_key(item.get("id"), item.get("title"), item.get("start"))
        if key is not None and key in keys:
            dropped.append(str(item.get("id") or ""))
            continue
        kept.append(item)
    return kept, dropped


def collect_voto_gliders(fetch, now):
    payload = fetch_required(fetch, VOTO_CATALOG, "VOTO allDatasets catalog query failed")
    catalog_rows, catalog_columns = voto_catalog_rows(payload)
    items = []
    dropped_coords = []
    dropped_future = []
    dropped_time = []
    dropped_stale = []
    for row in catalog_rows:
        did, title, inst, cdm, t0, t1 = voto_row_fields(row, catalog_columns)
        if not is_voto_realtime_trajectory(did, inst, cdm):
            continue
        if parse_utc(t1) is None:
            raise RefreshError("VOTO catalog maxTime is missing or invalid for " + str(did))
        if not recent_max_time(t1, now, VOTO_DAYS):
            dropped_stale.append(str(did))
            continue
        pos = fetch_required(
            fetch,
            voto_position_query(did),
            "VOTO dataset query failed for " + str(did),
        )
        data_rows = catalog_table_rows(pos, "VOTO dataset " + str(did))
        if not data_rows:
            dropped_coords.append(str(did))
            continue
        last = data_rows[0]
        if not isinstance(last, (list, tuple)) or len(last) < 3:
            raise RefreshError("VOTO dataset " + str(did) + " query returned invalid data")
        t, lat, lon = last[0], last[1], last[2]
        if not valid_coords(lat, lon):
            dropped_coords.append(str(did))
            continue
        stamp = parse_utc(t)
        if stamp is None:
            dropped_time.append(str(did))
            continue
        if stamp > now:
            dropped_future.append(str(did))
            continue
        items.append(
            {
                "id": str(did),
                "title": title,
                "institution": VOTO_INSTITUTION,
                "start": t0,
                "time": t,
                "lat": round(float(lat), 2),
                "lon": round(float(lon), 2),
            }
        )
    items.sort(key=lambda x: x["id"])
    return items, {
        "coords": dropped_coords,
        "future": dropped_future,
        "time": dropped_time,
        "stale": dropped_stale,
        "ioos_duplicate": [],
    }


def ndbc_text(payload, label):
    if payload is None:
        raise RefreshError(label + " is empty")
    if not isinstance(payload, str):
        raise RefreshError(label + " returned invalid data")
    text = payload.strip()
    if not text:
        raise RefreshError(label + " is empty")
    return payload


def parse_ndbc_stations(text):
    raw = ndbc_text(text, "NDBC activestations.xml")
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as e:
        raise RefreshError("NDBC activestations.xml is malformed or truncated: " + str(e)) from e
    if root.tag != "stations":
        raise RefreshError("NDBC activestations.xml is malformed or truncated")
    stations = list(root.findall("station"))
    if not stations:
        raise RefreshError("NDBC activestations.xml is empty")
    count_raw = root.get("count")
    if count_raw is not None:
        try:
            expected = int(str(count_raw).strip())
        except ValueError as e:
            raise RefreshError("NDBC activestations.xml is malformed or truncated") from e
        if expected != len(stations):
            raise RefreshError("NDBC activestations.xml is malformed or truncated")
    items = []
    for station in stations:
        sid = str(station.get("id") or "").strip()
        stype = str(station.get("type") or "").strip().lower()
        if not sid or not NDBC_STATION_ID.match(sid):
            raise RefreshError("NDBC activestations.xml is malformed or truncated")
        items.append(
            {
                "id": sid,
                "type": stype,
                "name": str(station.get("name") or "").strip(),
                "owner": str(station.get("owner") or "").strip(),
                "lat": station.get("lat"),
                "lon": station.get("lon"),
            }
        )
    return items


def parse_ndbc_obs_time(year, month, day, hour, minute):
    try:
        stamp = datetime.datetime(
            int(year), int(month), int(day), int(hour), int(minute), tzinfo=datetime.timezone.utc
        )
    except (TypeError, ValueError):
        return None
    return stamp


def parse_ndbc_latest_obs(text):
    raw = ndbc_text(text, "NDBC latest_obs.txt")
    lines = raw.splitlines()
    if not lines or not any(line.startswith("#STN") for line in lines[:4]):
        raise RefreshError("NDBC latest_obs.txt is malformed or truncated")
    items = {}
    data_rows = 0
    for line in lines:
        stripped = line.strip()
        if not stripped or stripped.startswith("#"):
            continue
        parts = stripped.split()
        if len(parts) < 8:
            raise RefreshError("NDBC latest_obs.txt is malformed or truncated")
        sid = parts[0].strip()
        if not sid or not NDBC_STATION_ID.match(sid):
            raise RefreshError("NDBC latest_obs.txt is malformed or truncated")
        data_rows += 1
        items[sid.lower()] = {
            "id": sid,
            "lat": parts[1],
            "lon": parts[2],
            "time": parse_ndbc_obs_time(parts[3], parts[4], parts[5], parts[6], parts[7]),
        }
    if data_rows == 0:
        raise RefreshError("NDBC latest_obs.txt is empty")
    return items


def collect_buoys(fetch, now):
    xml_text = fetch_required(fetch, NDBC_XML, "NDBC activestations.xml fetch failed")
    obs_text = fetch_required(fetch, NDBC_OBS, "NDBC latest_obs.txt fetch failed")
    stations = parse_ndbc_stations(xml_text)
    observations = parse_ndbc_latest_obs(obs_text)
    items = []
    dropped_type = []
    dropped_missing = []
    dropped_coords = []
    dropped_future = []
    dropped_time = []
    for station in stations:
        sid = station["id"]
        stype = station["type"]
        if stype not in NDBC_KEEP_TYPES:
            dropped_type.append(sid)
            continue
        obs = observations.get(sid.lower())
        if obs is None:
            dropped_missing.append(sid)
            continue
        lat = obs.get("lat")
        lon = obs.get("lon")
        if not valid_coords(lat, lon):
            dropped_coords.append(sid)
            continue
        stamp = obs.get("time")
        if stamp is None:
            dropped_time.append(sid)
            continue
        if stamp > now:
            dropped_future.append(sid)
            continue
        item = {
            "id": sid,
            "type": stype,
            "lat": round(float(lat), 2),
            "lon": round(float(lon), 2),
            "time": stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
        }
        if station["name"]:
            item["name"] = station["name"]
        if station["owner"]:
            item["owner"] = station["owner"]
        items.append(item)
    items.sort(key=lambda x: x["id"].lower())
    return items, {
        "type": dropped_type,
        "missing": dropped_missing,
        "coords": dropped_coords,
        "future": dropped_future,
        "time": dropped_time,
    }


def collect_drifters(fetch, now):
    payload = fetch(DRIFTER_QUERY)
    columns = table_columns(payload)
    latest = {}
    dropped_future = []
    dropped_coords = []
    dropped_time = []
    dropped_id = []
    for row in rows(payload):
        rec = row_map(columns, row)
        pid = str(rec.get("platform_name") or "").strip()
        if not pid:
            dropped_id.append("")
            continue
        lat = rec.get("latitude")
        lon = rec.get("longitude")
        if not valid_coords(lat, lon):
            dropped_coords.append(pid)
            continue
        stamp = parse_utc(rec.get("time"))
        if stamp is None:
            dropped_time.append(pid)
            continue
        if stamp > now:
            dropped_future.append(pid)
            continue
        prev = latest.get(pid)
        if prev is not None and stamp <= prev[0]:
            continue
        item = [
            pid,
            round(float(lat), 2),
            round(float(lon), 2),
            stamp.strftime("%Y-%m-%dT%H:%M:%SZ"),
        ]
        code = sensor_type(rec.get("type"))
        if code is not None:
            item.append(code)
        latest[pid] = (stamp, item)
    items = [pair[1] for pair in latest.values()]
    items.sort(key=lambda x: x[0])
    return items, {
        "future": dropped_future,
        "coords": dropped_coords,
        "time": dropped_time,
        "id": dropped_id,
    }


def argo_wmo_from_index_file(path):
    parts = str(path or "").strip().split("/")
    if len(parts) < 2:
        return None
    wmo = parts[1].strip()
    if not ARGO_WMO.match(wmo):
        return None
    return wmo


def fetch_argo_rows(fetch):
    try:
        return "floats", rows(fetch(ARGO_FLOATS_QUERY))
    except (SystemExit, Exception):
        payload = fetch(ARGO_INDEX_QUERY)
        return "index", rows(payload)


def collect_argo(fetch, now):
    source, raw_rows = fetch_argo_rows(fetch)
    dropped_future = []
    dropped_coords = []
    dropped_time = []
    parsed = []
    if source == "floats":
        for wmo, t, lat, lon in raw_rows:
            parsed.append((str(wmo), t, lat, lon))
    else:
        for file_path, t, lat, lon in raw_rows:
            wid = argo_wmo_from_index_file(file_path)
            if not wid:
                dropped_time.append(str(file_path or ""))
                continue
            parsed.append((wid, t, lat, lon))
    latest = {}
    for wid, t, lat, lon in parsed:
        if not valid_coords(lat, lon):
            dropped_coords.append(wid)
            continue
        stamp = parse_utc(t)
        if stamp is None:
            dropped_time.append(wid)
            continue
        if stamp > now:
            dropped_future.append(wid)
            continue
        prev = latest.get(wid)
        if prev is None or stamp > prev[0]:
            latest[wid] = (stamp, [wid, round(float(lat), 2), round(float(lon), 2), str(t)[:10]])
    ar = [pair[1] for pair in latest.values()]
    ar.sort(key=lambda x: x[0])
    return ar, {"future": dropped_future, "coords": dropped_coords, "time": dropped_time}


def snapshot_payload(gl, ar, stamp, dr=None, sd=None, bu=None, vo=None):
    drifters = [] if dr is None else dr
    saildrones = [] if sd is None else sd
    buoys = [] if bu is None else bu
    voto_gliders = [] if vo is None else vo
    return {
        "about": "Snapshot of active uncrewed deployments for the map layer on map.html. Generated by tools/refresh_uncrewed_deployments.py. Positions are the latest reported, rounded to 0.01 degrees. Not a navigation aid.",
        "generated": stamp,
        "gliders": {
            "source": "IOOS Glider Data Assembly Center (NOAA IOOS), ERDDAP",
            "url": "https://gliders.ioos.us/",
            "as_of": stamp,
            "window_days": GLIDER_DAYS,
            "items": gl,
        },
        "argo": {
            "source": "Argo Program (Ifremer Argo ERDDAP)",
            "url": "https://argo.ucsd.edu/",
            "as_of": stamp,
            "window_days": ARGO_DAYS,
            "fields": ["wmo", "lat", "lon", "last_profile_date"],
            "items": ar,
        },
        "drifters": {
            "source": DRIFTER_SOURCE,
            "url": DRIFTER_PAGE,
            "license": DRIFTER_LICENSE,
            "as_of": stamp,
            "window_days": DRIFTER_DAYS,
            "fields": ["id", "lat", "lon", "time", "type"],
            "type_note": DRIFTER_TYPE_NOTE,
            "items": drifters,
        },
        "saildrones": {
            "source": SAILDRONE_SOURCE,
            "url": PMEL_CATALOG_PAGE,
            "license": SAILDRONE_LICENSE,
            "note": SAILDRONE_NOTE,
            "as_of": stamp,
            "window_days": SAILDRONE_DAYS,
            "items": saildrones,
        },
        "buoys": {
            "source": NDBC_SOURCE,
            "url": NDBC_PAGE,
            "license": NDBC_LICENSE,
            "note": NDBC_NOTE,
            "as_of": stamp,
            "fields": ["id", "type", "lat", "lon", "time", "name", "owner"],
            "items": buoys,
        },
        "voto_gliders": {
            "source": VOTO_SOURCE,
            "url": VOTO_PAGE,
            "license": VOTO_LICENSE,
            "acknowledgement": VOTO_ACKNOWLEDGEMENT,
            "note": VOTO_NOTE,
            "as_of": stamp,
            "window_days": VOTO_DAYS,
            "items": voto_gliders,
        },
        "sources": {
            "drifters": {
                "attribution": DRIFTER_SOURCE,
                "url": DRIFTER_PAGE,
                "dataset": DRIFTER_TABLE,
                "license": DRIFTER_LICENSE,
            },
            "saildrones": {
                "attribution": SAILDRONE_SOURCE,
                "url": PMEL_CATALOG_PAGE,
                "dataset": PMEL_CATALOG,
                "license": SAILDRONE_LICENSE,
                "note": SAILDRONE_NOTE,
            },
            "buoys": {
                "attribution": NDBC_SOURCE,
                "url": NDBC_PAGE,
                "dataset": NDBC_XML,
                "observations": NDBC_OBS,
                "license": NDBC_LICENSE,
                "note": NDBC_NOTE,
            },
            "voto_gliders": {
                "attribution": VOTO_SOURCE,
                "url": VOTO_PAGE,
                "dataset": VOTO_CATALOG,
                "license": VOTO_LICENSE,
                "acknowledgement": VOTO_ACKNOWLEDGEMENT,
                "note": VOTO_NOTE,
            },
        },
    }


def snapshot_json_text(out):
    return json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n"


def snapshot_js_text(out):
    js = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    return JS_HEADER + JS_MARKER + js + ";\n"


def parse_js_payload(text):
    raw = str(text or "")
    start = raw.find(JS_MARKER)
    if start < 0:
        raise RefreshError("generated .js is missing window.RV_DEPLOYMENTS=")
    payload = raw[start + len(JS_MARKER) :].strip()
    if payload.endswith(";"):
        payload = payload[:-1].strip()
    try:
        parsed = json.loads(payload)
    except json.JSONDecodeError as e:
        raise RefreshError("generated .js payload is not valid JSON: " + str(e)) from e
    if not isinstance(parsed, dict):
        raise RefreshError("generated .js payload is not a JSON object")
    return parsed


def payloads_match(json_text, js_text):
    try:
        json_obj = json.loads(json_text)
    except json.JSONDecodeError:
        return False
    try:
        js_obj = parse_js_payload(js_text)
    except RefreshError:
        return False
    return json_obj == js_obj


def item_count(payload, key):
    block = payload.get(key) if isinstance(payload, dict) else None
    items = block.get("items") if isinstance(block, dict) else None
    if not isinstance(items, list):
        return 0
    return len(items)


def glider_ids(payload):
    block = payload.get("gliders") if isinstance(payload, dict) else None
    items = block.get("items") if isinstance(block, dict) else None
    if not isinstance(items, list):
        return []
    ids = []
    for item in items:
        if isinstance(item, dict) and item.get("id") is not None:
            ids.append(str(item.get("id")))
    return ids


def load_baseline(path):
    try:
        payload = json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as e:
        raise RefreshError("baseline snapshot is missing or corrupt: " + str(path) + ": " + str(e)) from e
    if not isinstance(payload, dict):
        raise RefreshError("baseline snapshot is not a JSON object: " + str(path))
    return payload


def resolve_baseline_path(baseline):
    if baseline:
        return Path(baseline)
    if DEFAULT_JSON.is_file():
        return DEFAULT_JSON
    return None


def sharp_drop(old_count, new_count, min_baseline, max_ratio):
    if old_count < min_baseline or old_count <= 0:
        return False
    return ((old_count - new_count) / float(old_count)) > max_ratio


def sanity_check(out, baseline, allow_large_drop, json_text, js_text):
    errors = []
    gliders = item_count(out, "gliders")
    argo = item_count(out, "argo")
    drifters = item_count(out, "drifters")
    saildrones = item_count(out, "saildrones")
    buoys = item_count(out, "buoys")
    voto_gliders = item_count(out, "voto_gliders")
    zero_rows = gliders == 0 or argo == 0 or drifters == 0 or buoys == 0
    if gliders == 0:
        errors.append("gliders count is 0; refusing to write snapshot")
    if argo == 0:
        errors.append("argo count is 0; refusing to write snapshot")
    if drifters == 0:
        errors.append("drifters count is 0; refusing to write snapshot")
    if buoys == 0:
        errors.append("buoys count is 0; refusing to write snapshot")
    if not isinstance(out.get("saildrones"), dict) or not isinstance((out.get("saildrones") or {}).get("items"), list):
        errors.append("saildrones block is missing; refusing to write snapshot")
    if not isinstance(out.get("buoys"), dict) or not isinstance((out.get("buoys") or {}).get("items"), list):
        errors.append("buoys block is missing; refusing to write snapshot")
    if not isinstance(out.get("voto_gliders"), dict) or not isinstance((out.get("voto_gliders") or {}).get("items"), list):
        errors.append("voto_gliders block is missing; refusing to write snapshot")
    large_drop = False
    if baseline is not None:
        old_gliders = item_count(baseline, "gliders")
        old_argo = item_count(baseline, "argo")
        old_drifters = item_count(baseline, "drifters")
        old_buoys = item_count(baseline, "buoys")
        if sharp_drop(old_gliders, gliders, GLIDER_DROP_MIN_BASELINE, GLIDER_DROP_RATIO):
            large_drop = True
            if not allow_large_drop:
                errors.append(
                    "gliders dropped from {0} to {1} (more than 50%); pass --allow-large-drop to override".format(
                        old_gliders, gliders
                    )
                )
        if sharp_drop(old_argo, argo, ARGO_DROP_MIN_BASELINE, ARGO_DROP_RATIO):
            large_drop = True
            if not allow_large_drop:
                errors.append(
                    "argo dropped from {0} to {1} (more than 35%); pass --allow-large-drop to override".format(
                        old_argo, argo
                    )
                )
        if sharp_drop(old_drifters, drifters, DRIFTER_DROP_MIN_BASELINE, DRIFTER_DROP_RATIO):
            large_drop = True
            if not allow_large_drop:
                errors.append(
                    "drifters dropped from {0} to {1} (more than 35%); pass --allow-large-drop to override".format(
                        old_drifters, drifters
                    )
                )
        if sharp_drop(old_buoys, buoys, BUOY_DROP_MIN_BASELINE, BUOY_DROP_RATIO):
            large_drop = True
            if not allow_large_drop:
                errors.append(
                    "buoys dropped from {0} to {1} (more than 35%); pass --allow-large-drop to override".format(
                        old_buoys, buoys
                    )
                )
    parity = payloads_match(json_text, js_text)
    if not parity:
        errors.append("generated .js payload does not parse identically to the .json payload")
    status = {
        "ok": not errors,
        "zero_rows": zero_rows,
        "large_drop": large_drop,
        "allow_large_drop": bool(allow_large_drop),
        "js_json_parity": parity,
        "saildrones": saildrones,
        "buoys": buoys,
        "voto_gliders": voto_gliders,
        "errors": errors,
    }
    return status


def build_summary(out, baseline, gl_drop, ar_drop, dr_drop, sd_drop, bu_drop, sanity, vo_drop=None):
    new_gliders = item_count(out, "gliders")
    new_argo = item_count(out, "argo")
    new_drifters = item_count(out, "drifters")
    new_saildrones = item_count(out, "saildrones")
    new_buoys = item_count(out, "buoys")
    new_voto = item_count(out, "voto_gliders")
    if vo_drop is None:
        vo_drop = {"coords": [], "future": [], "time": [], "stale": [], "ioos_duplicate": []}
    old_generated = None
    old_gliders = None
    old_argo = None
    old_drifters = None
    old_saildrones = None
    old_buoys = None
    old_voto = None
    added = []
    removed = []
    if baseline is not None:
        old_generated = baseline.get("generated")
        old_gliders = item_count(baseline, "gliders")
        old_argo = item_count(baseline, "argo")
        old_drifters = item_count(baseline, "drifters")
        old_saildrones = item_count(baseline, "saildrones")
        old_buoys = item_count(baseline, "buoys")
        old_voto = item_count(baseline, "voto_gliders") if isinstance(baseline.get("voto_gliders"), dict) else None
        old_ids = set(glider_ids(baseline))
        new_ids = set(glider_ids(out))
        added = sorted(new_ids - old_ids)
        removed = sorted(old_ids - new_ids)
    return {
        "old_generated": old_generated,
        "new_generated": out.get("generated"),
        "old_gliders": old_gliders,
        "new_gliders": new_gliders,
        "glider_delta": None if old_gliders is None else new_gliders - old_gliders,
        "old_argo": old_argo,
        "new_argo": new_argo,
        "argo_delta": None if old_argo is None else new_argo - old_argo,
        "old_drifters": old_drifters,
        "new_drifters": new_drifters,
        "drifter_delta": None if old_drifters is None else new_drifters - old_drifters,
        "old_saildrones": old_saildrones,
        "new_saildrones": new_saildrones,
        "saildrone_delta": None if old_saildrones is None else new_saildrones - old_saildrones,
        "old_buoys": old_buoys,
        "new_buoys": new_buoys,
        "buoy_delta": None if old_buoys is None else new_buoys - old_buoys,
        "old_voto_gliders": old_voto,
        "new_voto_gliders": new_voto,
        "voto_glider_delta": None if old_voto is None else new_voto - old_voto,
        "added_glider_ids": added,
        "removed_glider_ids": removed,
        "dropped": {
            "glider_delayed": len(gl_drop["delayed"]),
            "glider_coords": len(gl_drop["coords"]),
            "argo_future": len(ar_drop["future"]),
            "argo_coords": len(ar_drop["coords"]),
            "argo_time": len(ar_drop["time"]),
            "drifter_future": len(dr_drop["future"]),
            "drifter_coords": len(dr_drop["coords"]),
            "drifter_time": len(dr_drop["time"]),
            "drifter_id": len(dr_drop["id"]),
            "saildrone_coords": len(sd_drop["coords"]),
            "saildrone_future": len(sd_drop["future"]),
            "saildrone_time": len(sd_drop["time"]),
            "saildrone_stale": len(sd_drop["stale"]),
            "buoy_type": len(bu_drop["type"]),
            "buoy_missing": len(bu_drop["missing"]),
            "buoy_coords": len(bu_drop["coords"]),
            "buoy_future": len(bu_drop["future"]),
            "buoy_time": len(bu_drop["time"]),
            "voto_coords": len(vo_drop["coords"]),
            "voto_future": len(vo_drop["future"]),
            "voto_time": len(vo_drop["time"]),
            "voto_stale": len(vo_drop["stale"]),
            "voto_ioos_duplicate": len(vo_drop["ioos_duplicate"]),
        },
        "sanity": sanity,
    }


def print_diff_summary(summary, gl_drop, ar_drop, dr_drop, sd_drop, bu_drop, dry_run, out_dir, vo_drop=None):
    stamp = summary["new_generated"]
    if summary["old_gliders"] is None:
        print(
            "gliders {0}  argo floats {1}  surface drifters {2}  saildrones {3}  offshore buoys {4}  as of {5}".format(
                summary["new_gliders"], summary["new_argo"], summary["new_drifters"], summary["new_saildrones"], summary["new_buoys"], stamp
            )
        )
    else:
        print(
            "gliders {0} -> {1} ({2:+d})  argo floats {3} -> {4} ({5:+d})  surface drifters {6} -> {7} ({8:+d})  saildrones {9} -> {10} ({11:+d})  offshore buoys {12} -> {13} ({14:+d})  as of {15}".format(
                summary["old_gliders"],
                summary["new_gliders"],
                summary["glider_delta"],
                summary["old_argo"],
                summary["new_argo"],
                summary["argo_delta"],
                summary["old_drifters"],
                summary["new_drifters"],
                summary["drifter_delta"],
                summary["old_saildrones"],
                summary["new_saildrones"],
                summary["saildrone_delta"],
                summary["old_buoys"],
                summary["new_buoys"],
                summary["buoy_delta"],
                stamp,
            )
        )
        if summary["old_generated"]:
            print("generated {0} -> {1}".format(summary["old_generated"], stamp))
        if summary["added_glider_ids"]:
            print("added glider ids: " + ", ".join(summary["added_glider_ids"]))
        if summary["removed_glider_ids"]:
            print("removed glider ids: " + ", ".join(summary["removed_glider_ids"]))
    print(
        "dropped glider delayed {0}  dropped glider coords {1}  dropped argo future {2}  dropped argo coords {3}  dropped argo time {4}  dropped drifter future {5}  dropped drifter coords {6}  dropped drifter time {7}  dropped drifter id {8}  dropped saildrone coords {9}  dropped saildrone future {10}  dropped saildrone time {11}  dropped saildrone stale {12}  dropped buoy type {13}  dropped buoy missing {14}  dropped buoy coords {15}  dropped buoy future {16}  dropped buoy time {17}".format(
            len(gl_drop["delayed"]),
            len(gl_drop["coords"]),
            len(ar_drop["future"]),
            len(ar_drop["coords"]),
            len(ar_drop["time"]),
            len(dr_drop["future"]),
            len(dr_drop["coords"]),
            len(dr_drop["time"]),
            len(dr_drop["id"]),
            len(sd_drop["coords"]),
            len(sd_drop["future"]),
            len(sd_drop["time"]),
            len(sd_drop["stale"]),
            len(bu_drop["type"]),
            len(bu_drop["missing"]),
            len(bu_drop["coords"]),
            len(bu_drop["future"]),
            len(bu_drop["time"]),
        )
    )
    if vo_drop is None:
        vo_drop = {"coords": [], "future": [], "time": [], "stale": [], "ioos_duplicate": []}
    if summary["old_voto_gliders"] is None:
        print("voto gliders {0}".format(summary["new_voto_gliders"]))
    else:
        print(
            "voto gliders {0} -> {1} ({2:+d})".format(
                summary["old_voto_gliders"], summary["new_voto_gliders"], summary["voto_glider_delta"]
            )
        )
    print(
        "dropped voto coords {0}  dropped voto future {1}  dropped voto time {2}  dropped voto stale {3}  dropped voto ioos duplicate {4}".format(
            len(vo_drop["coords"]),
            len(vo_drop["future"]),
            len(vo_drop["time"]),
            len(vo_drop["stale"]),
            len(vo_drop["ioos_duplicate"]),
        )
    )
    if vo_drop["ioos_duplicate"]:
        print("voto ids dropped as IOOS duplicates: " + ", ".join(vo_drop["ioos_duplicate"]))
    if gl_drop["delayed"]:
        print("delayed glider ids dropped: " + ", ".join(gl_drop["delayed"]))
    if ar_drop["future"]:
        print("future argo ids dropped: " + ", ".join(ar_drop["future"]))
    if dr_drop["future"]:
        print("future drifter ids dropped: " + ", ".join(dr_drop["future"]))
    if dry_run:
        print("dry-run: no snapshot files written")
    elif out_dir is not None:
        print("wrote snapshot files in " + str(out_dir))


def write_snapshot(out, out_dir):
    dest = Path(out_dir)
    dest.mkdir(parents=True, exist_ok=True)
    json_text = snapshot_json_text(out)
    js_text = snapshot_js_text(out)
    if not payloads_match(json_text, js_text):
        raise RefreshError("generated .js payload does not parse identically to the .json payload")
    (dest / JSON_NAME).write_text(json_text, encoding="utf-8")
    (dest / JS_NAME).write_text(js_text, encoding="utf-8")


def write_summary_json(path, summary):
    dest = Path(path)
    dest.parent.mkdir(parents=True, exist_ok=True)
    dest.write_text(json.dumps(summary, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def refresh(
    fetch=get,
    now=None,
    out_dir=None,
    baseline=None,
    dry_run=False,
    summary_json=None,
    allow_large_drop=False,
):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    gl, gl_drop = collect_gliders(fetch, now)
    ar, ar_drop = collect_argo(fetch, now)
    dr, dr_drop = collect_drifters(fetch, now)
    sd, sd_drop = collect_saildrones(fetch, now)
    bu, bu_drop = collect_buoys(fetch, now)
    vo, vo_drop = collect_voto_gliders(fetch, now)
    vo, vo_dupes = dedupe_voto_against_ioos(vo, gl)
    vo_drop["ioos_duplicate"] = vo_dupes
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    out = snapshot_payload(gl, ar, stamp, dr, sd, bu, vo)
    json_text = snapshot_json_text(out)
    js_text = snapshot_js_text(out)
    baseline_path = resolve_baseline_path(baseline)
    baseline_payload = load_baseline(baseline_path) if baseline_path is not None else None
    sanity = sanity_check(out, baseline_payload, allow_large_drop, json_text, js_text)
    summary = build_summary(out, baseline_payload, gl_drop, ar_drop, dr_drop, sd_drop, bu_drop, sanity, vo_drop)
    dest = Path(out_dir) if out_dir else (ROOT / "data")
    print_diff_summary(summary, gl_drop, ar_drop, dr_drop, sd_drop, bu_drop, dry_run, dest if out_dir else None, vo_drop)
    if summary_json:
        write_summary_json(summary_json, summary)
    if not sanity["ok"]:
        raise RefreshError("; ".join(sanity["errors"]))
    if not dry_run:
        write_snapshot(out, dest)
    return out, gl_drop, ar_drop, dr_drop, sd_drop, bu_drop, summary


def self_test():
    fails = []

    def check(name, cond):
        if not cond:
            fails.append(name)

    now = datetime.datetime(2026, 12, 19, 12, 0, 0, tzinfo=datetime.timezone.utc)
    check("valid coords", valid_coords(1.5, -40.2))
    check("missing lat", not valid_coords(None, 10))
    check("missing lon", not valid_coords(10, None))
    check("nan lat", not valid_coords(float("nan"), 10))
    check("out of range", not valid_coords(91, 0) and not valid_coords(0, 181))
    check("parse zulu", parse_utc("2026-12-19T11:00:00Z") == datetime.datetime(2026, 12, 19, 11, 0, 0, tzinfo=datetime.timezone.utc))
    check("future stamp", parse_utc("2026-12-19T12:00:01Z") > now)
    check("equal stamp is not future", parse_utc("2026-12-19T12:00:00Z") == now)

    items = [
        {"id": "amlr06-20261121T1403", "lat": 1, "lon": 2},
        {"id": "amlr06-20261121T1403-delayed", "lat": 1.1, "lon": 2.1},
        {"id": "solo-20260101T0000-delayed", "lat": 3, "lon": 4},
        {"id": "keep-rt", "lat": 5, "lon": 6},
    ]
    kept, dropped = dedupe_delayed_gliders(items)
    kept_ids = [x["id"] for x in kept]
    check("delayed dropped when realtime exists", "amlr06-20261121T1403-delayed" not in kept_ids)
    check("realtime kept", "amlr06-20261121T1403" in kept_ids)
    check("delayed kept when no realtime match", "solo-20260101T0000-delayed" in kept_ids)
    check("unrelated realtime kept", "keep-rt" in kept_ids)
    check("one delayed drop", dropped == ["amlr06-20261121T1403-delayed"])

    catalog = {
        "https://gliders.ioos.us/erddap/tabledap/allDatasets.json?datasetID,title,institution,minTime,maxTime&maxTime%3E=now-3days": {
            "table": {
                "rows": [
                    ["rt-1", "rt-1", "Inst A", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"],
                    ["rt-1-delayed", "rt-1 delayed", "Inst A", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"],
                    ["only-delayed-delayed", "only delayed", "Inst B", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"],
                    ["bad-ll", "bad", "Inst C", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"],
                ]
            }
        },
        "https://gliders.ioos.us/erddap/tabledap/rt-1.json?time,latitude,longitude&orderByMax(%22time%22)": {
            "table": {"rows": [["2026-12-19T01:00:00Z", 10.126, 20.124]]}
        },
        "https://gliders.ioos.us/erddap/tabledap/rt-1-delayed.json?time,latitude,longitude&orderByMax(%22time%22)": {
            "table": {"rows": [["2026-12-19T02:00:00Z", 10.2, 20.2]]}
        },
        "https://gliders.ioos.us/erddap/tabledap/only-delayed-delayed.json?time,latitude,longitude&orderByMax(%22time%22)": {
            "table": {"rows": [["2026-12-19T03:00:00Z", 11.0, 21.0]]}
        },
        "https://gliders.ioos.us/erddap/tabledap/bad-ll.json?time,latitude,longitude&orderByMax(%22time%22)": {
            "table": {"rows": [["2026-12-19T03:00:00Z", None, 21.0]]}
        },
        ARGO_FLOATS_QUERY: {
            "table": {
                "rows": [
                    ["1900001", "2026-12-18T13:23:06Z", 1.619, 44.627],
                    ["1900002", "2026-12-20T00:00:00Z", 2.0, 45.0],
                    ["1900003", "2026-12-18T00:00:00Z", None, 45.0],
                    ["1900004", "2026-12-18T00:00:00Z", 2.0, 200.0],
                    ["1900005", "not-a-time", 2.0, 45.0],
                    ["1900006", "2026-12-19T12:00:00Z", -10.555, -20.444],
                ]
            }
        },
        DRIFTER_QUERY: {
            "table": {
                "columnNames": ["platform_name", "time", "latitude", "longitude", "type"],
                "rows": [
                    ["1101570", "2026-12-18T10:00:00Z", 10.126, 20.124, 0],
                    ["1101570", "2026-12-19T11:00:00Z", 10.555, 20.444, 1],
                    ["1101571", "2026-12-20T00:00:00Z", 2.0, 45.0, 2],
                    ["1101572", "2026-12-18T00:00:00Z", None, 45.0, 3],
                    ["1101573", "2026-12-18T00:00:00Z", 2.0, 200.0, 3],
                    ["1101574", "not-a-time", 2.0, 45.0, 3],
                    ["", "2026-12-18T00:00:00Z", 2.0, 45.0, 3],
                    ["1101575", "2026-12-19T12:00:00Z", -10.555, -20.444, 3],
                    ["1101576", "2026-12-19T09:00:00Z", 1.0, 2.0, 9],
                ],
            }
        },
        PMEL_CATALOG: {
            "table": {
                "columnNames": ["datasetID", "title", "institution", "minTime", "maxTime"],
                "rows": [
                    ["sd1033_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1033", "NOAA PMEL", "2026-08-22T16:01:00Z", "2026-12-19T10:00:00Z"],
                    ["sd1092_coco2_2026", "NOAA PMEL COCO2 2026 Saildrone 1092", "NOAA PMEL", "2026-09-22T13:01:00Z", "2026-12-19T11:00:00Z"],
                    ["sd1080_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1080", "NOAA PMEL", "2026-08-19T03:01:00Z", "2026-12-10T06:00:00Z"],
                    ["sd1090_ecmwf_ags_2021", "ECMWF Atlantic Gulf Stream 2021 NRT Saildrone 1090", "European Centre for Medium-Range Weather Forecasts", "2021-12-09T16:00:00Z", "2026-12-19T09:00:00Z"],
                    ["all_swfsc_2023", "NOAA SWFSC 2023 Collection Saildrone", "NOAA Southwest Fisheries Science Center", "2023-07-20T12:00:00Z", "2026-12-19T09:00:00Z"],
                    ["sd1033_tpos_2024_LWR", "NOAA PMEL TPOS 2024 Saildrone SD1033 1-minute Kipp and Zonen LWR", "NOAA/PMEL", "2024-10-28T00:00:00Z", "2026-12-19T09:00:00Z"],
                    ["sd1040_hurricane_2026", "NOAA AOML PMEL Hurricane Monitoring 2026 Saildrone 1040", "NOAA Atlantic Oceanographic and Meteorological Laboratory, NOAA PMEL", "2026-07-21T00:00:00Z", "2026-12-19T08:00:00Z"],
                    ["sd1077_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1077", "NOAA PMEL", "2026-08-19T01:01:00Z", "2026-12-19T07:00:00Z"],
                    ["sd1088_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1088", "NOAA PMEL", "2026-08-19T01:01:00Z", "2026-12-19T07:00:00Z"],
                    ["osmc_rt_60", "OSMC 60-day Real-time Data", "Observing System Monitoring Center", "2026-10-21T00:00:00Z", "2026-12-19T12:00:00Z"],
                ],
            }
        },
        saildrone_position_query("sd1033_tpos_2026", "latitude", "longitude"): {
            "table": {
                "columnNames": ["time", "latitude", "longitude"],
                "rows": [["2026-12-19T10:00:00.000Z", 0.0383198, -141.1831296]],
            }
        },
        saildrone_position_query("sd1092_coco2_2026", "latitude", "longitude"): {
            "table": {
                "columnNames": ["time", "latitude", "longitude"],
                "rows": [["2026-12-19T11:00:00.000Z", -45.7191008, -30.8782432]],
            }
        },
        saildrone_position_query("sd1040_hurricane_2026", "latitude", "longitude"): {
            "table": {
                "columnNames": ["time", "latitude", "longitude"],
                "rows": [["2026-12-20T00:00:00.000Z", 12.0, -40.0]],
            }
        },
        saildrone_position_query("sd1077_tpos_2026", "latitude", "longitude"): {
            "table": {
                "columnNames": ["time", "latitude", "longitude"],
                "rows": [["2026-12-19T07:00:00.000Z", None, -141.0]],
            }
        },
        saildrone_position_query("sd1088_tpos_2026", "latitude", "longitude"): {
            "table": {
                "columnNames": ["time", "lat", "lon"],
                "rows": [["not-a-time", 1.0, 2.0]],
            }
        },
        NDBC_XML: """<?xml version="1.0" encoding="utf-8"?><stations created="2026-12-19T12:00:00UTC" count="10">
  <station id="41001" lat="34.7" lon="-72.7" name="EAST HATTERAS" owner="NDBC" type="buoy"/>
  <station id="32303" lat="5" lon="-95" name="5N 95W" owner="NDBC" type="tao"/>
  <station id="21413" lat="32.3" lon="145.3" name="SOUTHEAST TOKYO" owner="NDBC" type="dart"/>
  <station id="ssbn7" lat="33.838" lon="-78.484" name="Sunset Beach" owner="CORMP" type="buoy"/>
  <station id="44009" lat="38.46" lon="-74.70" name="DELAWARE BAY" owner="NDBC" type="fixed"/>
  <station id="42001" lat="25.9" lon="-89.7" name="bad time" owner="NDBC" type="buoy"/>
  <station id="42002" lat="25.8" lon="-93.6" name="future" owner="NDBC" type="buoy"/>
  <station id="42003" lat="25.9" lon="-85.9" name="bad coords" owner="NDBC" type="buoy"/>
  <station id="51001" lat="23.4" lon="-162.3" name="missing obs" owner="NDBC" type="buoy"/>
  <station id="oil1" lat="28.0" lon="-90.0" name="rig" owner="Private" type="oilrig"/>
</stations>
""",
        NDBC_OBS: """#STN       LAT      LON  YYYY MM DD hh mm WDIR WSPD   GST WVHT  DPD APD MWD   PRES  PTDY  ATMP  WTMP  DEWP  VIS   TIDE
#text      deg      deg   yr mo day hr mn degT  m/s   m/s   m   sec sec degT   hPa   hPa  degC  degC  degC  nmi     ft
41001    34.726  -72.731 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
32303     5.012  -95.024 2026 12 19 10 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
21413    32.302  145.334 2026 12 19 09 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
SSBN7    33.838  -78.484 2026 12 19 12 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
44009    38.461  -74.703 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
42001    25.900  -89.700 2026 12 xx 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
42002    25.800  -93.600 2026 12 20 00 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
42003    91.000    0.000 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
OIL1     28.000  -90.000 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
""",
    }

    def fake_fetch(url):
        if url not in catalog:
            raise AssertionError("unexpected url " + url)
        return catalog[url]

    gl, gl_drop = collect_gliders(fake_fetch, now)
    ar, ar_drop = collect_argo(fake_fetch, now)
    dr, dr_drop = collect_drifters(fake_fetch, now)
    sd, sd_drop = collect_saildrones(fake_fetch, now)
    bu, bu_drop = collect_buoys(fake_fetch, now)
    gl_ids = [g["id"] for g in gl]
    ar_ids = [a[0] for a in ar]
    dr_ids = [d[0] for d in dr]
    sd_ids = [s["id"] for s in sd]
    bu_ids = [b["id"] for b in bu]
    check("collect drops delayed pair", gl_ids == ["only-delayed-delayed", "rt-1"])
    check("collect drops bad glider coords", gl_drop["coords"] == ["bad-ll"])
    check("collect delayed drop list", gl_drop["delayed"] == ["rt-1-delayed"])
    check("collect keeps past and equal argo", ar_ids == ["1900001", "1900006"])
    check("collect drops future argo", ar_drop["future"] == ["1900002"])
    check("collect drops bad argo coords", ar_drop["coords"] == ["1900003", "1900004"])
    check("collect drops bad argo time", ar_drop["time"] == ["1900005"])
    check("argo date stays YYYY-MM-DD", ar[0][3] == "2026-12-18" and ar[1][3] == "2026-12-19")
    check("glider coords rounded", gl[1]["lat"] == 10.13 and gl[1]["lon"] == 20.12)
    check("collect keeps latest valid drifter", dr_ids == ["1101570", "1101575", "1101576"])
    check("collect keeps latest drifter point", dr[0][1] == 10.55 and dr[0][2] == 20.44 and dr[0][3] == "2026-12-19T11:00:00Z" and dr[0][4] == 1)
    check("collect drops future drifter", dr_drop["future"] == ["1101571"])
    check("collect drops bad drifter coords", dr_drop["coords"] == ["1101572", "1101573"])
    check("collect drops bad drifter time", dr_drop["time"] == ["1101574"])
    check("collect drops empty drifter id", dr_drop["id"] == [""])
    check("unknown sensor type is omitted", len(dr[2]) == 4)
    check("equal stamp drifter kept", dr[1][0] == "1101575" and dr[1][4] == 3)
    check("collect keeps recent NOAA saildrones", sd_ids == ["sd1033_tpos_2026", "sd1092_coco2_2026"])
    check("saildrone coords rounded", sd[0]["lat"] == 0.04 and sd[0]["lon"] == -141.18)
    check("collect drops stale saildrone", "sd1080_tpos_2026" in sd_drop["stale"])
    check("collect drops non NOAA saildrone", "sd1090_ecmwf_ags_2021" not in sd_ids)
    check("collect drops collection and sensor copies", "all_swfsc_2023" not in sd_ids and "sd1033_tpos_2024_LWR" not in sd_ids)
    check("collect drops future saildrone", sd_drop["future"] == ["sd1040_hurricane_2026"])
    check("collect drops bad saildrone coords", sd_drop["coords"] == ["sd1077_tpos_2026"])
    check("collect drops bad saildrone time", sd_drop["time"] == ["sd1088_tpos_2026"])
    check("mission id helper keeps NOAA mission", is_saildrone_mission("sd1033_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1033", "NOAA PMEL"))
    check("mission id helper rejects ECMWF", not is_saildrone_mission("sd1090_ecmwf_ags_2021", "ECMWF Atlantic Gulf Stream 2021 NRT Saildrone 1090", "European Centre for Medium-Range Weather Forecasts"))
    check("3 day window keeps recent maxTime", recent_max_time("2026-12-19T10:00:00Z", now, SAILDRONE_DAYS))
    check("3 day window drops older maxTime", not recent_max_time("2026-12-10T06:00:00Z", now, SAILDRONE_DAYS))
    check("collect keeps offshore buoy tao and dart", bu_ids == ["21413", "32303", "41001", "ssbn7"])
    check("buoy coords rounded", bu[2]["lat"] == 34.73 and bu[2]["lon"] == -72.73)
    check("collect matches station ids without regard to case", "ssbn7" in bu_ids)
    check("collect drops coastal fixed station", "44009" not in bu_ids and "44009" in bu_drop["type"])
    check("collect drops oilrig station", "oil1" not in bu_ids and "oil1" in bu_drop["type"])
    check("collect drops buoy missing from latest obs", bu_drop["missing"] == ["51001"])
    check("collect drops future buoy", bu_drop["future"] == ["42002"])
    check("collect drops bad buoy coords", bu_drop["coords"] == ["42003"])
    check("collect drops bad buoy time", bu_drop["time"] == ["42001"])
    check("equal stamp buoy kept", bu[3]["id"] == "ssbn7" and bu[3]["time"] == "2026-12-19T12:00:00Z")

    def argo_index_fetch(url):
        if url == ARGO_FLOATS_QUERY:
            raise SystemExit("fetch failed: ArgoFloats")
        if url == ARGO_INDEX_QUERY:
            return {
                "table": {
                    "rows": [
                        ["aoml/1900001/profiles/R1900001_001.nc", "2026-12-18T13:23:06Z", 1.619, 44.627],
                        ["aoml/1900001/profiles/R1900001_002.nc", "2026-12-19T01:00:00Z", 1.700, 44.700],
                        ["aoml/1900002/profiles/R1900002_001.nc", "2026-12-20T00:00:00Z", 2.0, 45.0],
                        ["aoml/1900003/profiles/R1900003_001.nc", "2026-12-18T00:00:00Z", None, 45.0],
                        ["aoml/1900006/profiles/R1900006_001.nc", "2026-12-19T12:00:00Z", -10.555, -20.444],
                        ["bad-path", "2026-12-18T00:00:00Z", 1.0, 2.0],
                    ]
                }
            }
        raise AssertionError("unexpected url " + url)

    ar_fb, ar_fb_drop = collect_argo(argo_index_fetch, now)
    check("argo index fallback keeps latest valid profile", [a[0] for a in ar_fb] == ["1900001", "1900006"] and ar_fb[0][1] == 1.7 and ar_fb[0][3] == "2026-12-19")
    check("argo index fallback drops future profile", ar_fb_drop["future"] == ["1900002"])
    check("argo index fallback drops bad coords", ar_fb_drop["coords"] == ["1900003"])
    check("argo index fallback drops unreadable file path", "bad-path" in ar_fb_drop["time"])

    sample = snapshot_payload(gl, ar, "2026-12-19T12:00:00Z", dr, sd, bu)
    json_text = snapshot_json_text(sample)
    js_text = snapshot_js_text(sample)
    check("js json parity", payloads_match(json_text, js_text))
    check("js json parity rejects mismatch", not payloads_match(json_text, js_text.replace("1900001", "1900999")))
    slash_sample = snapshot_payload(
        [{"id": "slash-1", "title": "a</b>", "institution": "Inst", "start": "2026-12-18T00:00:00Z", "time": "2026-12-19T00:00:00Z", "lat": 1.0, "lon": 2.0}],
        ar,
        "2026-12-19T12:00:00Z",
    )
    check("js json parity survives escaped slash", payloads_match(snapshot_json_text(slash_sample), snapshot_js_text(slash_sample)))
    check("snapshot stores AOML attribution", sample["sources"]["drifters"]["attribution"] == DRIFTER_SOURCE)
    check("snapshot stores AOML license summary", sample["drifters"]["license"] == DRIFTER_LICENSE)
    check("snapshot type note is not drogue status", "drogue" in sample["drifters"]["type_note"] and "not drogue status" in sample["drifters"]["type_note"])
    check("snapshot stores PMEL saildrone attribution", sample["sources"]["saildrones"]["attribution"] == SAILDRONE_SOURCE)
    check("snapshot stores saildrone license summary", sample["saildrones"]["license"] == SAILDRONE_LICENSE)
    check("snapshot saildrone note names NOAA-funded PMEL missions", "NOAA-funded" in sample["saildrones"]["note"] and "PMEL ERDDAP" in sample["saildrones"]["note"])
    check("snapshot saildrone window is 3 days", sample["saildrones"]["window_days"] == 3)
    check("snapshot stores VOTO attribution", sample["sources"]["voto_gliders"]["attribution"] == VOTO_SOURCE)
    check("snapshot stores VOTO CC BY 4.0 license", sample["voto_gliders"]["license"] == VOTO_LICENSE and "CC BY 4.0" in sample["voto_gliders"]["license"])
    check("snapshot stores VOTO acknowledgement", "made freely available by Voice of the Ocean" in sample["voto_gliders"]["acknowledgement"])
    check("snapshot voto window is 3 days", sample["voto_gliders"]["window_days"] == 3)
    check("snapshot stores NDBC attribution", sample["sources"]["buoys"]["attribution"] == NDBC_SOURCE)
    check("snapshot stores NDBC license summary", sample["buoys"]["license"] == NDBC_LICENSE)
    check("snapshot buoy note names offshore types", "buoy, tao, and dart" in sample["buoys"]["note"] and "Coastal fixed" in sample["buoys"]["note"])

    def fetch_from(cat):
        def _fetch(url):
            if url not in cat:
                raise AssertionError("unexpected url " + url)
            return cat[url]
        return _fetch

    healthy_ndbc_xml = """<?xml version="1.0" encoding="utf-8"?><stations created="2026-12-19T12:00:00UTC" count="3">
  <station id="41001" lat="34.7" lon="-72.7" name="EAST HATTERAS" owner="NDBC" type="buoy"/>
  <station id="32303" lat="5" lon="-95" name="5N 95W" owner="NDBC" type="tao"/>
  <station id="44009" lat="38.46" lon="-74.70" name="DELAWARE BAY" owner="NDBC" type="fixed"/>
</stations>
"""
    healthy_ndbc_obs = """#STN       LAT      LON  YYYY MM DD hh mm WDIR WSPD   GST WVHT  DPD APD MWD   PRES  PTDY  ATMP  WTMP  DEWP  VIS   TIDE
#text      deg      deg   yr mo day hr mn degT  m/s   m/s   m   sec sec degT   hPa   hPa  degC  degC  degC  nmi     ft
41001    34.726  -72.731 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
32303     5.012  -95.024 2026 12 19 10 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
44009    38.461  -74.703 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
"""

    healthy_voto_rows = [
        ["SEA055_M112_R", "sea055_20261207T1034_R M112 Kaprifol", "VOTO", "Trajectory", "2026-12-07T10:35:09Z", "2026-12-19T08:28:52Z"],
        ["SHW003_M16_R", "shw003_20261206T1334_R M16 Carson", "VOTO", "Trajectory", "2026-12-06T13:38:11Z", "2026-12-19T05:35:19Z"],
    ]
    healthy_voto_extra = {
        voto_position_query("SEA055_M112_R"): {
            "table": {"rows": [["2026-12-19T08:28:52Z", 60.0469, 19.5597]]}
        },
        voto_position_query("SHW003_M16_R"): {
            "table": {"rows": [["2026-12-19T05:33:23Z", 55.4016, 16.1583]]}
        },
    }

    def catalog_with(glider_rows, argo_rows, extra=None, drifter_rows=None, saildrone_rows=None, saildrone_extra=None, ndbc_xml=None, ndbc_obs=None, voto_rows=None, voto_extra=None):
        cat = {
            "https://gliders.ioos.us/erddap/tabledap/allDatasets.json?datasetID,title,institution,minTime,maxTime&maxTime%3E=now-3days": {
                "table": {"rows": glider_rows}
            },
            ARGO_FLOATS_QUERY: {
                "table": {"rows": argo_rows}
            },
            DRIFTER_QUERY: {
                "table": {
                    "columnNames": ["platform_name", "time", "latitude", "longitude", "type"],
                    "rows": [] if drifter_rows is None else drifter_rows,
                }
            },
            PMEL_CATALOG: {
                "table": {
                    "columnNames": ["datasetID", "title", "institution", "minTime", "maxTime"],
                    "rows": [] if saildrone_rows is None else saildrone_rows,
                }
            },
            NDBC_XML: healthy_ndbc_xml if ndbc_xml is None else ndbc_xml,
            NDBC_OBS: healthy_ndbc_obs if ndbc_obs is None else ndbc_obs,
            VOTO_CATALOG: {
                "table": {
                    "columnNames": list(VOTO_CATALOG_COLUMNS),
                    "rows": healthy_voto_rows if voto_rows is None else voto_rows,
                }
            },
        }
        cat.update(healthy_voto_extra if voto_extra is None else voto_extra)
        if extra:
            cat.update(extra)
        if saildrone_extra:
            cat.update(saildrone_extra)
        return cat

    healthy_gliders = [
        ["g1", "g1", "Inst A", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"],
        ["g2", "g2", "Inst A", "2026-12-18T00:00:00Z", "2026-12-19T00:00:00Z"],
    ]
    healthy_extra = {
        "https://gliders.ioos.us/erddap/tabledap/g1.json?time,latitude,longitude&orderByMax(%22time%22)": {
            "table": {"rows": [["2026-12-19T01:00:00Z", 10.0, 20.0]]}
        },
        "https://gliders.ioos.us/erddap/tabledap/g2.json?time,latitude,longitude&orderByMax(%22time%22)": {
            "table": {"rows": [["2026-12-19T02:00:00Z", 11.0, 21.0]]}
        },
    }
    healthy_argo = [
        ["1900101", "2026-12-18T13:23:06Z", 1.5, 44.5],
        ["1900102", "2026-12-18T14:00:00Z", 2.5, 45.5],
    ]
    healthy_drifters = [
        ["1101570", "2026-12-19T11:00:00Z", 10.5, 20.5, 1],
        ["1101575", "2026-12-19T12:00:00Z", -10.5, -20.5, 3],
    ]
    healthy_saildrones = [
        ["sd1033_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1033", "NOAA PMEL", "2026-08-22T16:01:00Z", "2026-12-19T10:00:00Z"],
        ["sd1092_coco2_2026", "NOAA PMEL COCO2 2026 Saildrone 1092", "NOAA PMEL", "2026-09-22T13:01:00Z", "2026-12-19T11:00:00Z"],
    ]
    healthy_saildrone_extra = {
        saildrone_position_query("sd1033_tpos_2026", "latitude", "longitude"): {
            "table": {"columnNames": ["time", "latitude", "longitude"], "rows": [["2026-12-19T10:00:00Z", 0.04, -141.18]]}
        },
        saildrone_position_query("sd1092_coco2_2026", "latitude", "longitude"): {
            "table": {"columnNames": ["time", "latitude", "longitude"], "rows": [["2026-12-19T11:00:00Z", -45.72, -30.88]]}
        },
    }
    voto_rows = [
        ["SEA055_M112_R", "sea055_20261207T1034_R M112 Kaprifol", "VOTO", "Trajectory", "2026-12-07T10:35:09Z", "2026-12-19T08:28:52Z"],
        ["SHW003_M16_R", "shw003_20261206T1334_R M16 Carson", "VOTO", "Trajectory", "2026-12-06T13:38:11Z", "2026-12-19T05:35:19Z"],
        ["SEA069_M73_R", "sea069_20261222T0943_R M73 Kalmus", "VOTO", "Trajectory", "2026-12-17T09:44:27Z", "2026-12-19T11:42:44Z"],
        ["SEA068_M57_R", "sea068_20261118T1219_R M57 Aster", "VOTO", "Trajectory", "2026-11-18T12:17:49Z", "2026-12-15T04:32:03Z"],
        ["SEA055_M112_D", "sea055_20261207T1034_D M112 Kaprifol", "VOTO", "Trajectory", "2026-12-07T10:35:09Z", "2026-12-19T08:28:52Z"],
        ["nrt_SEA055_M112", "KaprifolSEA055-20261207T1037", "Voice of the Ocean Foundation", "TimeSeries", "2026-12-07T10:35:09Z", "2026-12-19T08:28:52Z"],
        ["SEA079_M52_R", "sea079_20261215T0827_R M52 Minna", "VOTO", "Trajectory", "2026-12-15T08:27:38Z", "2026-12-19T05:50:11Z"],
        ["SEA077_M55_R", "sea077_20261019T1817_R M55 Smilla", "VOTO", "Trajectory", "2026-12-16T19:15:36Z", "2026-12-19T07:48:14Z"],
        ["SEA067_M96_R", "sea067_20261029T1307_R M96 Marviol", "VOTO", "Trajectory", "2026-12-16T14:19:34Z", "2026-12-19T09:44:43Z"],
        ["SEA044_M20_R", "sea044_20260812T1310_R M20 Selma", "VOTO", "Trajectory", "2026-12-16T13:21:43Z", "2026-12-19T16:39:09Z"],
    ]
    voto_catalog = {
        VOTO_CATALOG: {"table": {"columnNames": list(VOTO_CATALOG_COLUMNS), "rows": voto_rows}},
        voto_position_query("SEA055_M112_R"): {"table": {"rows": [["2026-12-19T08:28:52Z", 60.0469, 19.5597]]}},
        voto_position_query("SHW003_M16_R"): {"table": {"rows": [["2026-12-19T05:33:23Z", 55.4016, 16.1583]]}},
        voto_position_query("SEA069_M73_R"): {"table": {"rows": []}},
        voto_position_query("SEA079_M52_R"): {"table": {"rows": [["2026-12-20T05:48:38Z", 58.357, 19.8927]]}},
        voto_position_query("SEA077_M55_R"): {"table": {"rows": [["2026-12-19T07:48:14Z", None, 19.1]]}},
        voto_position_query("SEA067_M96_R"): {"table": {"rows": [["not-a-time", 57.1, 19.1]]}},
        voto_position_query("SEA044_M20_R"): {"table": {"rows": [["2026-12-19T06:00:00Z", 58.5, 18.5]]}},
    }

    def voto_fetch(url):
        if url not in voto_catalog:
            raise AssertionError("unexpected url " + url)
        return voto_catalog[url]

    vo, vo_drop = collect_voto_gliders(voto_fetch, now)
    vo_ids = [x["id"] for x in vo]
    check("collect keeps recent VOTO real-time trajectories", vo_ids == ["SEA044_M20_R", "SEA055_M112_R", "SHW003_M16_R"])
    check("voto coords rounded", vo[1]["lat"] == 60.05 and vo[1]["lon"] == 19.56)
    check("voto institution is Voice of the Ocean Foundation", all(x["institution"] == VOTO_INSTITUTION for x in vo))
    check("collect drops stale voto", vo_drop["stale"] == ["SEA068_M57_R"])
    check("collect drops voto with no valid coordinates", vo_drop["coords"] == ["SEA069_M73_R", "SEA077_M55_R"])
    check("collect drops future voto", vo_drop["future"] == ["SEA079_M52_R"])
    check("collect drops bad voto time", vo_drop["time"] == ["SEA067_M96_R"])
    check("voto delayed and nrt copies are not queried", "SEA055_M112_D" not in vo_ids and "nrt_SEA055_M112" not in vo_ids)
    check("voto position query skips rows without coordinates", "latitude!=NaN&longitude!=NaN" in voto_position_query("SEA055_M112_R"))
    check("voto id helper keeps real-time trajectory", is_voto_realtime_trajectory("SEA055_M112_R", "VOTO", "Trajectory"))
    check("voto id helper rejects delayed trajectory", not is_voto_realtime_trajectory("SEA055_M112_D", "VOTO", "Trajectory"))
    check("voto id helper rejects other institution", not is_voto_realtime_trajectory("SEA055_M112_R", "Other", "Trajectory"))
    check("voto deployment key from title", voto_deployment_key("SEA044_M20_R", "sea044_20260812T1310_R M20 Selma", "2026-08-12T13:21:43Z") == ("SEA044", "20260812"))
    vo_kept, vo_dupes = dedupe_voto_against_ioos(
        vo,
        [{"id": "SEA044-20260812T1310", "title": "SEA044-20260812T1310"}, {"id": "sp013-20261012T1606", "title": "sp013-20261012T1606"}],
    )
    check("voto duplicate of IOOS deployment dropped", vo_dupes == ["SEA044_M20_R"] and [x["id"] for x in vo_kept] == ["SEA055_M112_R", "SHW003_M16_R"])
    vo_kept2, vo_dupes2 = dedupe_voto_against_ioos(vo, [{"id": "SEA044-20260901T1310", "title": "SEA044-20260901T1310"}])
    check("voto kept when IOOS has the same serial on another day", vo_dupes2 == [] and len(vo_kept2) == 3)

    healthy = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra)
    empty_gliders = catalog_with([], healthy_argo, None, healthy_drifters, healthy_saildrones, healthy_saildrone_extra)
    empty_argo = catalog_with(healthy_gliders, [], healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra)
    empty_drifters = catalog_with(healthy_gliders, healthy_argo, healthy_extra, [], healthy_saildrones, healthy_saildrone_extra)
    empty_saildrones = catalog_with(
        healthy_gliders,
        healthy_argo,
        healthy_extra,
        healthy_drifters,
        [["osmc_rt_60", "OSMC 60-day Real-time Data", "Observing System Monitoring Center", None, None]],
        None,
    )
    empty_pmel_catalog = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, [], None)
    wrong_pmel_columns = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra)
    wrong_pmel_columns[PMEL_CATALOG] = {
        "table": {
            "columnNames": ["datasetID", "title", "institution"],
            "rows": healthy_saildrones,
        }
    }
    invalid_saildrone_catalog = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra)
    invalid_saildrone_catalog[PMEL_CATALOG] = {"table": {"rows": "bad"}}
    truncated_saildrone_catalog = catalog_with(
        healthy_gliders,
        healthy_argo,
        healthy_extra,
        healthy_drifters,
        [["sd1033_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1033", "NOAA PMEL"]],
        healthy_saildrone_extra,
    )
    missing_saildrone_maxtime = catalog_with(
        healthy_gliders,
        healthy_argo,
        healthy_extra,
        healthy_drifters,
        [["sd1033_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1033", "NOAA PMEL", "2026-08-22T16:01:00Z", None]],
        healthy_saildrone_extra,
    )
    invalid_saildrone_maxtime = catalog_with(
        healthy_gliders,
        healthy_argo,
        healthy_extra,
        healthy_drifters,
        [["sd1033_tpos_2026", "NOAA PMEL TPOS 2026 Saildrone 1033", "NOAA PMEL", "2026-08-22T16:01:00Z", "not-a-time"]],
        healthy_saildrone_extra,
    )
    failing_saildrone_dataset = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, None)
    empty_ndbc_xml = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra, ndbc_xml="")
    malformed_ndbc_xml = catalog_with(
        healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra,
        ndbc_xml="<?xml version='1.0'?><stations><station id='41001'",
    )
    truncated_ndbc_xml = catalog_with(
        healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra,
        ndbc_xml='<?xml version="1.0" encoding="utf-8"?><stations created="2026-12-19T12:00:00UTC" count="3"><station id="41001" lat="34.7" lon="-72.7" name="EAST HATTERAS" owner="NDBC" type="buoy"/>',
    )
    empty_ndbc_obs = catalog_with(healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra, ndbc_obs="")
    malformed_ndbc_obs = catalog_with(
        healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra,
        ndbc_obs="not a latest obs table\n41001 34.7\n",
    )
    truncated_ndbc_obs = catalog_with(
        healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra,
        ndbc_obs="#STN LAT LON YYYY MM DD hh mm\n#text deg deg yr mo day hr mn\n41001 34.726 -72.731 2026 12\n",
    )
    coastal_only_ndbc = catalog_with(
        healthy_gliders, healthy_argo, healthy_extra, healthy_drifters, healthy_saildrones, healthy_saildrone_extra,
        ndbc_xml="""<?xml version="1.0" encoding="utf-8"?><stations created="2026-12-19T12:00:00UTC" count="1">
  <station id="44009" lat="38.46" lon="-74.70" name="DELAWARE BAY" owner="NDBC" type="fixed"/>
</stations>
""",
        ndbc_obs="""#STN       LAT      LON  YYYY MM DD hh mm WDIR WSPD   GST WVHT  DPD APD MWD   PRES  PTDY  ATMP  WTMP  DEWP  VIS   TIDE
#text      deg      deg   yr mo day hr mn degT  m/s   m/s   m   sec sec degT   hPa   hPa  degC  degC  degC  nmi     ft
44009    38.461  -74.703 2026 12 19 11 00  MM    MM    MM   MM  MM   MM  MM     MM    MM    MM    MM    MM   MM     MM
""",
    )

    def baseline_payload(glider_n, argo_n, stamp="2026-12-01T00:00:00Z", drifter_n=0, saildrone_n=0, buoy_n=0):
        gl_items = [
            {
                "id": "base-g{0}".format(i),
                "title": "base-g{0}".format(i),
                "institution": "Inst",
                "start": "2026-11-01T00:00:00Z",
                "time": "2026-12-01T00:00:00Z",
                "lat": 1.0,
                "lon": 2.0,
            }
            for i in range(glider_n)
        ]
        ar_items = [["19{0:05d}".format(i), 1.0, 2.0, "2026-12-01"] for i in range(argo_n)]
        dr_items = [["11{0:05d}".format(i), 1.0, 2.0, "2026-12-01T00:00:00Z", 3] for i in range(drifter_n)]
        sd_items = [
            {
                "id": "sd-base-{0}".format(i),
                "title": "base saildrone {0}".format(i),
                "institution": "NOAA PMEL",
                "start": "2026-11-01T00:00:00Z",
                "time": "2026-12-01T00:00:00Z",
                "lat": 1.0,
                "lon": 2.0,
            }
            for i in range(saildrone_n)
        ]
        bu_items = [
            {
                "id": "41{0:03d}".format(i),
                "type": "buoy",
                "lat": 1.0,
                "lon": 2.0,
                "time": "2026-12-01T00:00:00Z",
                "name": "base buoy {0}".format(i),
                "owner": "NDBC",
            }
            for i in range(buoy_n)
        ]
        return snapshot_payload(gl_items, ar_items, stamp, dr_items, sd_items, bu_items)

    data_json = ROOT / "data" / JSON_NAME
    data_js = ROOT / "data" / JS_NAME
    before_json = data_json.read_bytes() if data_json.is_file() else None
    before_js = data_js.read_bytes() if data_js.is_file() else None

    def run_main(argv, fetch):
        out_buf = io.StringIO()
        err_buf = io.StringIO()
        with redirect_stdout(out_buf), redirect_stderr(err_buf):
            code = main(argv, fetch=fetch, now=now)
        return code, out_buf.getvalue(), err_buf.getvalue()

    with tempfile.TemporaryDirectory() as tmp:
        tmp_path = Path(tmp)
        baseline_path = tmp_path / "baseline.json"
        baseline_path.write_text(json.dumps(baseline_payload(10, 200), ensure_ascii=False) + "\n", encoding="utf-8")
        out_dir = tmp_path / "out"
        summary_path = tmp_path / "summary.json"

        code, _out, err = run_main(
            ["--out-dir", str(out_dir), "--baseline", str(baseline_path)],
            fetch_from(empty_gliders),
        )
        check("zero glider rows rejected", code != 0 and "gliders count is 0" in err)
        check("zero glider rows wrote no snapshot", not (out_dir / JSON_NAME).exists())

        code, _out, err = run_main(
            ["--out-dir", str(out_dir), "--baseline", str(baseline_path)],
            fetch_from(empty_argo),
        )
        check("zero argo rows rejected", code != 0 and "argo count is 0" in err)
        check("zero argo rows wrote no snapshot", not (out_dir / JSON_NAME).exists())

        code, _out, err = run_main(
            ["--out-dir", str(out_dir), "--baseline", str(baseline_path)],
            fetch_from(empty_drifters),
        )
        check("zero drifter rows rejected", code != 0 and "drifters count is 0" in err)
        check("zero drifter rows wrote no snapshot", not (out_dir / JSON_NAME).exists())

        zero_sd_dir = tmp_path / "zero-sd"
        zero_sd_baseline = tmp_path / "zero-sd-baseline.json"
        zero_sd_baseline.write_text(json.dumps(baseline_payload(2, 2, drifter_n=2), ensure_ascii=False) + "\n", encoding="utf-8")
        code, out, err = run_main(
            ["--out-dir", str(zero_sd_dir), "--baseline", str(zero_sd_baseline)],
            fetch_from(empty_saildrones),
        )
        check("zero saildrone rows accepted", code == 0 and (zero_sd_dir / JSON_NAME).is_file())
        zero_sd_payload = json.loads((zero_sd_dir / JSON_NAME).read_text(encoding="utf-8"))
        check("zero saildrone snapshot records 0", isinstance(zero_sd_payload.get("saildrones"), dict) and zero_sd_payload["saildrones"]["items"] == [])
        check("non Saildrone catalog row without maxTime is ignored", code == 0)

        empty_catalog_dir = tmp_path / "empty-sd-catalog"
        code, _out, err = run_main(
            ["--out-dir", str(empty_catalog_dir), "--baseline", str(baseline_path)],
            fetch_from(empty_pmel_catalog),
        )
        check("empty PMEL catalog rejected", code != 0 and "invalid data" in err)
        check("empty PMEL catalog wrote no snapshot", not (empty_catalog_dir / JSON_NAME).exists())

        wrong_columns_dir = tmp_path / "wrong-sd-columns"
        code, _out, err = run_main(
            ["--out-dir", str(wrong_columns_dir), "--baseline", str(baseline_path)],
            fetch_from(wrong_pmel_columns),
        )
        check("PMEL catalog missing expected columns rejected", code != 0 and "invalid data" in err)
        check("PMEL catalog missing expected columns wrote no snapshot", not (wrong_columns_dir / JSON_NAME).exists())

        bad_catalog_dir = tmp_path / "bad-sd-catalog"
        code, _out, err = run_main(
            ["--out-dir", str(bad_catalog_dir), "--baseline", str(baseline_path)],
            fetch_from(invalid_saildrone_catalog),
        )
        check("invalid saildrone catalog rejected", code != 0 and "invalid data" in err)
        check("invalid saildrone catalog wrote no snapshot", not (bad_catalog_dir / JSON_NAME).exists())

        truncated_catalog_dir = tmp_path / "truncated-sd-catalog"
        code, _out, err = run_main(
            ["--out-dir", str(truncated_catalog_dir), "--baseline", str(baseline_path)],
            fetch_from(truncated_saildrone_catalog),
        )
        check("truncated saildrone catalog row rejected", code != 0 and "invalid data" in err)
        check("truncated saildrone catalog row wrote no snapshot", not (truncated_catalog_dir / JSON_NAME).exists())

        missing_maxtime_dir = tmp_path / "missing-sd-maxtime"
        code, _out, err = run_main(
            ["--out-dir", str(missing_maxtime_dir), "--baseline", str(baseline_path)],
            fetch_from(missing_saildrone_maxtime),
        )
        check("missing saildrone maxTime rejected", code != 0 and "maxTime is missing or invalid" in err)
        check("missing saildrone maxTime wrote no snapshot", not (missing_maxtime_dir / JSON_NAME).exists())

        invalid_maxtime_dir = tmp_path / "invalid-sd-maxtime"
        code, _out, err = run_main(
            ["--out-dir", str(invalid_maxtime_dir), "--baseline", str(baseline_path)],
            fetch_from(invalid_saildrone_maxtime),
        )
        check("invalid saildrone maxTime rejected", code != 0 and "maxTime is missing or invalid" in err)
        check("invalid saildrone maxTime wrote no snapshot", not (invalid_maxtime_dir / JSON_NAME).exists())

        fail_sd_dir = tmp_path / "fail-sd-dataset"
        code, _out, err = run_main(
            ["--out-dir", str(fail_sd_dir), "--baseline", str(baseline_path)],
            fetch_from(failing_saildrone_dataset),
        )
        check("failed saildrone dataset query rejected", code != 0 and "saildrone dataset query failed" in err)
        check("failed saildrone dataset query wrote no snapshot", not (fail_sd_dir / JSON_NAME).exists())

        empty_xml_dir = tmp_path / "empty-ndbc-xml"
        code, _out, err = run_main(
            ["--out-dir", str(empty_xml_dir), "--baseline", str(baseline_path)],
            fetch_from(empty_ndbc_xml),
        )
        check("empty NDBC xml rejected", code != 0 and "activestations.xml is empty" in err)
        check("empty NDBC xml wrote no snapshot", not (empty_xml_dir / JSON_NAME).exists())

        bad_xml_dir = tmp_path / "bad-ndbc-xml"
        code, _out, err = run_main(
            ["--out-dir", str(bad_xml_dir), "--baseline", str(baseline_path)],
            fetch_from(malformed_ndbc_xml),
        )
        check("malformed NDBC xml rejected", code != 0 and "malformed or truncated" in err)
        check("malformed NDBC xml wrote no snapshot", not (bad_xml_dir / JSON_NAME).exists())

        truncated_xml_dir = tmp_path / "truncated-ndbc-xml"
        code, _out, err = run_main(
            ["--out-dir", str(truncated_xml_dir), "--baseline", str(baseline_path)],
            fetch_from(truncated_ndbc_xml),
        )
        check("truncated NDBC xml rejected", code != 0 and "malformed or truncated" in err)
        check("truncated NDBC xml wrote no snapshot", not (truncated_xml_dir / JSON_NAME).exists())

        empty_obs_dir = tmp_path / "empty-ndbc-obs"
        code, _out, err = run_main(
            ["--out-dir", str(empty_obs_dir), "--baseline", str(baseline_path)],
            fetch_from(empty_ndbc_obs),
        )
        check("empty NDBC obs rejected", code != 0 and "latest_obs.txt is empty" in err)
        check("empty NDBC obs wrote no snapshot", not (empty_obs_dir / JSON_NAME).exists())

        bad_obs_dir = tmp_path / "bad-ndbc-obs"
        code, _out, err = run_main(
            ["--out-dir", str(bad_obs_dir), "--baseline", str(baseline_path)],
            fetch_from(malformed_ndbc_obs),
        )
        check("malformed NDBC obs rejected", code != 0 and "malformed or truncated" in err)
        check("malformed NDBC obs wrote no snapshot", not (bad_obs_dir / JSON_NAME).exists())

        truncated_obs_dir = tmp_path / "truncated-ndbc-obs"
        code, _out, err = run_main(
            ["--out-dir", str(truncated_obs_dir), "--baseline", str(baseline_path)],
            fetch_from(truncated_ndbc_obs),
        )
        check("truncated NDBC obs rejected", code != 0 and "malformed or truncated" in err)
        check("truncated NDBC obs wrote no snapshot", not (truncated_obs_dir / JSON_NAME).exists())

        coastal_dir = tmp_path / "coastal-ndbc"
        code, _out, err = run_main(
            ["--out-dir", str(coastal_dir), "--baseline", str(baseline_path)],
            fetch_from(coastal_only_ndbc),
        )
        check("coastal only NDBC stations rejected", code != 0 and "buoys count is 0" in err)
        check("coastal only NDBC stations wrote no snapshot", not (coastal_dir / JSON_NAME).exists())

        drop_baseline = tmp_path / "drop-baseline.json"
        drop_baseline.write_text(json.dumps(baseline_payload(10, 200, drifter_n=1400), ensure_ascii=False) + "\n", encoding="utf-8")
        code, _out, err = run_main(
            ["--out-dir", str(out_dir), "--baseline", str(drop_baseline)],
            fetch_from(healthy),
        )
        check("sharp drop rejected", code != 0 and "dropped from" in err)
        check("sharp drop wrote no snapshot", not (out_dir / JSON_NAME).exists())

        code, out, err = run_main(
            [
                "--out-dir",
                str(out_dir),
                "--baseline",
                str(drop_baseline),
                "--allow-large-drop",
                "--summary-json",
                str(summary_path),
            ],
            fetch_from(healthy),
        )
        check("allow large drop override", code == 0)
        check("out-dir wrote json", (out_dir / JSON_NAME).is_file())
        check("out-dir wrote js", (out_dir / JS_NAME).is_file())
        check("self-test pins fixture clock", json.loads((out_dir / JSON_NAME).read_text(encoding="utf-8")).get("generated") == "2026-12-19T12:00:00Z")
        written_json = (out_dir / JSON_NAME).read_text(encoding="utf-8")
        written_js = (out_dir / JS_NAME).read_text(encoding="utf-8")
        check("out-dir js json parity", payloads_match(written_json, written_js))
        check("out-dir left data json unchanged", (data_json.read_bytes() if data_json.is_file() else None) == before_json)
        check("out-dir left data js unchanged", (data_js.read_bytes() if data_js.is_file() else None) == before_js)
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
        check("summary json new counts", summary.get("new_gliders") == 2 and summary.get("new_argo") == 2 and summary.get("new_drifters") == 2 and summary.get("new_saildrones") == 2 and summary.get("new_buoys") == 2)
        check("summary json old counts", summary.get("old_gliders") == 10 and summary.get("old_argo") == 200 and summary.get("old_drifters") == 1400 and summary.get("old_saildrones") == 0 and summary.get("old_buoys") == 0)
        check("summary json deltas", summary.get("glider_delta") == -8 and summary.get("argo_delta") == -198 and summary.get("drifter_delta") == -1398 and summary.get("saildrone_delta") == 2 and summary.get("buoy_delta") == 2)
        check("summary json sanity ok", summary.get("sanity", {}).get("ok") is True)
        check("summary json large drop recorded", summary.get("sanity", {}).get("large_drop") is True)
        check("diff summary printed", "gliders 10 -> 2" in out and "argo floats 200 -> 2" in out and "surface drifters 1400 -> 2" in out and "saildrones 0 -> 2" in out and "offshore buoys 0 -> 2" in out)

        dry_dir = tmp_path / "dry"
        dry_summary = tmp_path / "dry-summary.json"
        code, out, err = run_main(
            [
                "--dry-run",
                "--out-dir",
                str(dry_dir),
                "--baseline",
                str(drop_baseline),
                "--allow-large-drop",
                "--summary-json",
                str(dry_summary),
            ],
            fetch_from(healthy),
        )
        check("dry-run succeeded", code == 0)
        check("dry-run wrote no json", not (dry_dir / JSON_NAME).exists())
        check("dry-run wrote no js", not (dry_dir / JS_NAME).exists())
        check("dry-run wrote summary json", dry_summary.is_file())
        check("dry-run printed notice", "dry-run: no snapshot files written" in out)

        mild_baseline = tmp_path / "mild-baseline.json"
        mild_baseline.write_text(json.dumps(baseline_payload(2, 2, drifter_n=2), ensure_ascii=False) + "\n", encoding="utf-8")
        mild_dir = tmp_path / "mild"
        code, _out, err = run_main(
            ["--out-dir", str(mild_dir), "--baseline", str(mild_baseline)],
            fetch_from(healthy),
        )
        check("small baseline writes without drop guard", code == 0 and (mild_dir / JSON_NAME).is_file())

    after_json = data_json.read_bytes() if data_json.is_file() else None
    after_js = data_js.read_bytes() if data_js.is_file() else None
    check("self-test left committed json unchanged", after_json == before_json)
    check("self-test left committed js unchanged", after_js == before_js)

    print("refresh_uncrewed_deployments self-test:", "OK" if not fails else "FAILED: " + ", ".join(fails))
    return 1 if fails else 0


def main(argv=None, fetch=get, now=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--out-dir", metavar="DIR", help="write snapshot files into DIR instead of data/")
    ap.add_argument("--baseline", metavar="PATH", help="baseline JSON for count-swing checks and the diff summary")
    ap.add_argument("--dry-run", action="store_true", help="fetch, sanity-check, and summarize without writing snapshot files")
    ap.add_argument("--summary-json", metavar="PATH", help="write a JSON diff summary to PATH")
    ap.add_argument("--allow-large-drop", action="store_true", help="allow a sharp glider, Argo, drifter, or buoy count drop")
    ap.add_argument("--now", metavar="ISO", help="UTC timestamp used as the current time")
    args = ap.parse_args(argv)
    if args.self_test:
        return self_test()
    try:
        if now is None:
            now = parse_now(args.now)
        refresh(
            fetch=fetch,
            now=now,
            out_dir=args.out_dir,
            baseline=args.baseline,
            dry_run=args.dry_run,
            summary_json=args.summary_json,
            allow_large_drop=args.allow_large_drop,
        )
    except RefreshError as e:
        print("error: " + str(e), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
