#!/usr/bin/env python3
"""Refresh data/uncrewed_deployments.json and data/uncrewed_deployments.js.

These two checked-in files are the snapshot behind the uncrewed layers.
Run by hand from the repo root:

    python3 tools/refresh_uncrewed_deployments.py
    python3 tools/refresh_uncrewed_deployments.py --self-test
    python3 tools/refresh_uncrewed_deployments.py --dry-run
    python3 tools/refresh_uncrewed_deployments.py --out-dir /tmp/uncrewed-snap --summary-json /tmp/uncrewed-summary.json

The script writes only those two snapshot files, unless --out-dir names
another directory. Review the diff, then commit and push yourself. Nothing
here publishes anything.

Before writing, the script refuses a snapshot when gliders, Argo, or
drifters return 0 rows, when those counts drop sharply against the
baseline snapshot, or when the generated .js payload does not parse to the
same object as the .json payload. NOAA Saildrone missions can drop to 0
between field seasons, so a successful catalog query that finds no recent
missions is recorded as 0 and does not fail the refresh. The refresh does
fail when the PMEL allDatasets catalog query fails or returns invalid
data, or when an active Saildrone dataset query fails unexpectedly. Pass
--allow-large-drop only after a reviewed count swing. --dry-run runs the
fetch, sanity checks, and diff summary without writing the snapshot files.

map.html (Ship map) reads this static repo snapshot when Uncrewed platforms
is turned on. The Ship map does not fetch IOOS, Argo, AOML, or PMEL ERDDAP
from the browser. Uncrewed platforms starts off. Gliders start checked.
Argo floats, surface drifters, and Saildrone missions start unchecked.

map_classic.html (the previous map) still tries a live IOOS Glider DAC
fetch and falls back to this snapshot. Argo positions on that page always
come from this snapshot, because the Argo ERDDAP server sends no CORS
header. That page ignores the drifters and saildrones blocks, so adding
them keeps the previous map compatible.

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
   coordinates are missing or invalid, are dropped.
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
GLIDER_DROP_RATIO = 0.50
ARGO_DROP_RATIO = 0.35
DRIFTER_DROP_RATIO = 0.35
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
JS_MARKER = "window.RV_DEPLOYMENTS="
JS_HEADER = (
    "/* Generated from data/uncrewed_deployments.json by tools/refresh_uncrewed_deployments.py. Do not edit. */\n"
)


class RefreshError(Exception):
    """Raised when a sanity check refuses to write the snapshot."""


def get(url, tries=3, timeout=180):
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


def collect_argo(fetch, now):
    aq = (
        "https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.json?platform_number,time,latitude,longitude&time%3E=now-"
        + str(ARGO_DAYS)
        + 'days&orderByMax(%22platform_number,time%22)'
    )
    ar = []
    dropped_future = []
    dropped_coords = []
    dropped_time = []
    for wmo, t, lat, lon in rows(fetch(aq)):
        wid = str(wmo)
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
        ar.append([wid, round(float(lat), 2), round(float(lon), 2), str(t)[:10]])
    ar.sort(key=lambda x: x[0])
    return ar, {"future": dropped_future, "coords": dropped_coords, "time": dropped_time}


def snapshot_payload(gl, ar, stamp, dr=None, sd=None):
    drifters = [] if dr is None else dr
    saildrones = [] if sd is None else sd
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
    zero_rows = gliders == 0 or argo == 0 or drifters == 0
    if gliders == 0:
        errors.append("gliders count is 0; refusing to write snapshot")
    if argo == 0:
        errors.append("argo count is 0; refusing to write snapshot")
    if drifters == 0:
        errors.append("drifters count is 0; refusing to write snapshot")
    if not isinstance(out.get("saildrones"), dict) or not isinstance((out.get("saildrones") or {}).get("items"), list):
        errors.append("saildrones block is missing; refusing to write snapshot")
    large_drop = False
    if baseline is not None:
        old_gliders = item_count(baseline, "gliders")
        old_argo = item_count(baseline, "argo")
        old_drifters = item_count(baseline, "drifters")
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
        "errors": errors,
    }
    return status


def build_summary(out, baseline, gl_drop, ar_drop, dr_drop, sd_drop, sanity):
    new_gliders = item_count(out, "gliders")
    new_argo = item_count(out, "argo")
    new_drifters = item_count(out, "drifters")
    new_saildrones = item_count(out, "saildrones")
    old_generated = None
    old_gliders = None
    old_argo = None
    old_drifters = None
    old_saildrones = None
    added = []
    removed = []
    if baseline is not None:
        old_generated = baseline.get("generated")
        old_gliders = item_count(baseline, "gliders")
        old_argo = item_count(baseline, "argo")
        old_drifters = item_count(baseline, "drifters")
        old_saildrones = item_count(baseline, "saildrones")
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
        },
        "sanity": sanity,
    }


def print_diff_summary(summary, gl_drop, ar_drop, dr_drop, sd_drop, dry_run, out_dir):
    stamp = summary["new_generated"]
    if summary["old_gliders"] is None:
        print(
            "gliders {0}  argo floats {1}  surface drifters {2}  saildrones {3}  as of {4}".format(
                summary["new_gliders"], summary["new_argo"], summary["new_drifters"], summary["new_saildrones"], stamp
            )
        )
    else:
        print(
            "gliders {0} -> {1} ({2:+d})  argo floats {3} -> {4} ({5:+d})  surface drifters {6} -> {7} ({8:+d})  saildrones {9} -> {10} ({11:+d})  as of {12}".format(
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
        "dropped glider delayed {0}  dropped glider coords {1}  dropped argo future {2}  dropped argo coords {3}  dropped argo time {4}  dropped drifter future {5}  dropped drifter coords {6}  dropped drifter time {7}  dropped drifter id {8}  dropped saildrone coords {9}  dropped saildrone future {10}  dropped saildrone time {11}  dropped saildrone stale {12}".format(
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
        )
    )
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
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    out = snapshot_payload(gl, ar, stamp, dr, sd)
    json_text = snapshot_json_text(out)
    js_text = snapshot_js_text(out)
    baseline_path = resolve_baseline_path(baseline)
    baseline_payload = load_baseline(baseline_path) if baseline_path is not None else None
    sanity = sanity_check(out, baseline_payload, allow_large_drop, json_text, js_text)
    summary = build_summary(out, baseline_payload, gl_drop, ar_drop, dr_drop, sd_drop, sanity)
    dest = Path(out_dir) if out_dir else (ROOT / "data")
    print_diff_summary(summary, gl_drop, ar_drop, dr_drop, sd_drop, dry_run, dest if out_dir else None)
    if summary_json:
        write_summary_json(summary_json, summary)
    if not sanity["ok"]:
        raise RefreshError("; ".join(sanity["errors"]))
    if not dry_run:
        write_snapshot(out, dest)
    return out, gl_drop, ar_drop, dr_drop, sd_drop, summary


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
        'https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.json?platform_number,time,latitude,longitude&time%3E=now-12days&orderByMax(%22platform_number,time%22)': {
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
    }

    def fake_fetch(url):
        if url not in catalog:
            raise AssertionError("unexpected url " + url)
        return catalog[url]

    gl, gl_drop = collect_gliders(fake_fetch, now)
    ar, ar_drop = collect_argo(fake_fetch, now)
    dr, dr_drop = collect_drifters(fake_fetch, now)
    sd, sd_drop = collect_saildrones(fake_fetch, now)
    gl_ids = [g["id"] for g in gl]
    ar_ids = [a[0] for a in ar]
    dr_ids = [d[0] for d in dr]
    sd_ids = [s["id"] for s in sd]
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

    sample = snapshot_payload(gl, ar, "2026-12-19T12:00:00Z", dr, sd)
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

    def fetch_from(cat):
        def _fetch(url):
            if url not in cat:
                raise AssertionError("unexpected url " + url)
            return cat[url]
        return _fetch

    def catalog_with(glider_rows, argo_rows, extra=None, drifter_rows=None, saildrone_rows=None, saildrone_extra=None):
        cat = {
            "https://gliders.ioos.us/erddap/tabledap/allDatasets.json?datasetID,title,institution,minTime,maxTime&maxTime%3E=now-3days": {
                "table": {"rows": glider_rows}
            },
            'https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.json?platform_number,time,latitude,longitude&time%3E=now-12days&orderByMax(%22platform_number,time%22)': {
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
        }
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

    def baseline_payload(glider_n, argo_n, stamp="2026-12-01T00:00:00Z", drifter_n=0, saildrone_n=0):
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
        return snapshot_payload(gl_items, ar_items, stamp, dr_items, sd_items)

    data_json = ROOT / "data" / JSON_NAME
    data_js = ROOT / "data" / JS_NAME
    before_json = data_json.read_bytes() if data_json.is_file() else None
    before_js = data_js.read_bytes() if data_js.is_file() else None

    def run_main(argv, fetch):
        out_buf = io.StringIO()
        err_buf = io.StringIO()
        with redirect_stdout(out_buf), redirect_stderr(err_buf):
            code = main(argv, fetch=fetch)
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
        written_json = (out_dir / JSON_NAME).read_text(encoding="utf-8")
        written_js = (out_dir / JS_NAME).read_text(encoding="utf-8")
        check("out-dir js json parity", payloads_match(written_json, written_js))
        check("out-dir left data json unchanged", (data_json.read_bytes() if data_json.is_file() else None) == before_json)
        check("out-dir left data js unchanged", (data_js.read_bytes() if data_js.is_file() else None) == before_js)
        summary = json.loads(summary_path.read_text(encoding="utf-8"))
        check("summary json new counts", summary.get("new_gliders") == 2 and summary.get("new_argo") == 2 and summary.get("new_drifters") == 2 and summary.get("new_saildrones") == 2)
        check("summary json old counts", summary.get("old_gliders") == 10 and summary.get("old_argo") == 200 and summary.get("old_drifters") == 1400 and summary.get("old_saildrones") == 0)
        check("summary json deltas", summary.get("glider_delta") == -8 and summary.get("argo_delta") == -198 and summary.get("drifter_delta") == -1398 and summary.get("saildrone_delta") == 2)
        check("summary json sanity ok", summary.get("sanity", {}).get("ok") is True)
        check("summary json large drop recorded", summary.get("sanity", {}).get("large_drop") is True)
        check("diff summary printed", "gliders 10 -> 2" in out and "argo floats 200 -> 2" in out and "surface drifters 1400 -> 2" in out and "saildrones 0 -> 2" in out)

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


def main(argv=None, fetch=get):
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    ap.add_argument("--out-dir", metavar="DIR", help="write snapshot files into DIR instead of data/")
    ap.add_argument("--baseline", metavar="PATH", help="baseline JSON for count-swing checks and the diff summary")
    ap.add_argument("--dry-run", action="store_true", help="fetch, sanity-check, and summarize without writing snapshot files")
    ap.add_argument("--summary-json", metavar="PATH", help="write a JSON diff summary to PATH")
    ap.add_argument("--allow-large-drop", action="store_true", help="allow a sharp glider, Argo, or drifter count drop")
    args = ap.parse_args(argv)
    if args.self_test:
        return self_test()
    try:
        refresh(
            fetch=fetch,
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
