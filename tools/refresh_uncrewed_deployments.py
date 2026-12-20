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

Before writing, the script refuses a snapshot when either source returns
0 rows, when glider or Argo counts drop sharply against the baseline
snapshot, or when the generated .js payload does not parse to the same
object as the .json payload. Pass --allow-large-drop only after a reviewed
count swing. --dry-run runs the fetch, sanity checks, and diff summary
without writing the snapshot files.

map.html (Ship map) reads this static repo snapshot when Uncrewed platforms
is turned on. The Ship map does not fetch IOOS or Argo ERDDAP from the
browser. Uncrewed platforms starts off. Gliders start checked and Argo
floats start unchecked.

map_classic.html (the previous map) still tries a live IOOS Glider DAC
fetch and falls back to this snapshot. Argo positions on that page always
come from this snapshot, because the Argo ERDDAP server sends no CORS
header.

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

Positions are rounded to 0.01 degrees (about 1 km), which is plenty for a
world map and keeps the file small.
"""
from __future__ import annotations

import argparse
import datetime
import io
import json
import math
import sys
import tempfile
import time
import urllib.parse
import urllib.request
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "researchvessels.org snapshot script (contact ships@oceandata.org)"
GLIDER_DAYS, ARGO_DAYS = 3, 12
DELAYED_SUFFIX = "-delayed"
JSON_NAME = "uncrewed_deployments.json"
JS_NAME = "uncrewed_deployments.js"
DEFAULT_JSON = ROOT / "data" / JSON_NAME
GLIDER_DROP_MIN_BASELINE = 6
ARGO_DROP_MIN_BASELINE = 100
GLIDER_DROP_RATIO = 0.50
ARGO_DROP_RATIO = 0.35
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


def snapshot_payload(gl, ar, stamp):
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
    zero_rows = gliders == 0 or argo == 0
    if gliders == 0:
        errors.append("gliders count is 0; refusing to write snapshot")
    if argo == 0:
        errors.append("argo count is 0; refusing to write snapshot")
    large_drop = False
    if baseline is not None:
        old_gliders = item_count(baseline, "gliders")
        old_argo = item_count(baseline, "argo")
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
    parity = payloads_match(json_text, js_text)
    if not parity:
        errors.append("generated .js payload does not parse identically to the .json payload")
    status = {
        "ok": not errors,
        "zero_rows": zero_rows,
        "large_drop": large_drop,
        "allow_large_drop": bool(allow_large_drop),
        "js_json_parity": parity,
        "errors": errors,
    }
    return status


def build_summary(out, baseline, gl_drop, ar_drop, sanity):
    new_gliders = item_count(out, "gliders")
    new_argo = item_count(out, "argo")
    old_generated = None
    old_gliders = None
    old_argo = None
    added = []
    removed = []
    if baseline is not None:
        old_generated = baseline.get("generated")
        old_gliders = item_count(baseline, "gliders")
        old_argo = item_count(baseline, "argo")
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
        "added_glider_ids": added,
        "removed_glider_ids": removed,
        "dropped": {
            "glider_delayed": len(gl_drop["delayed"]),
            "glider_coords": len(gl_drop["coords"]),
            "argo_future": len(ar_drop["future"]),
            "argo_coords": len(ar_drop["coords"]),
            "argo_time": len(ar_drop["time"]),
        },
        "sanity": sanity,
    }


def print_diff_summary(summary, gl_drop, ar_drop, dry_run, out_dir):
    stamp = summary["new_generated"]
    if summary["old_gliders"] is None:
        print("gliders {0}  argo floats {1}  as of {2}".format(summary["new_gliders"], summary["new_argo"], stamp))
    else:
        print(
            "gliders {0} -> {1} ({2:+d})  argo floats {3} -> {4} ({5:+d})  as of {6}".format(
                summary["old_gliders"],
                summary["new_gliders"],
                summary["glider_delta"],
                summary["old_argo"],
                summary["new_argo"],
                summary["argo_delta"],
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
        "dropped glider delayed {0}  dropped glider coords {1}  dropped argo future {2}  dropped argo coords {3}  dropped argo time {4}".format(
            len(gl_drop["delayed"]),
            len(gl_drop["coords"]),
            len(ar_drop["future"]),
            len(ar_drop["coords"]),
            len(ar_drop["time"]),
        )
    )
    if gl_drop["delayed"]:
        print("delayed glider ids dropped: " + ", ".join(gl_drop["delayed"]))
    if ar_drop["future"]:
        print("future argo ids dropped: " + ", ".join(ar_drop["future"]))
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
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    out = snapshot_payload(gl, ar, stamp)
    json_text = snapshot_json_text(out)
    js_text = snapshot_js_text(out)
    baseline_path = resolve_baseline_path(baseline)
    baseline_payload = load_baseline(baseline_path) if baseline_path is not None else None
    sanity = sanity_check(out, baseline_payload, allow_large_drop, json_text, js_text)
    summary = build_summary(out, baseline_payload, gl_drop, ar_drop, sanity)
    dest = Path(out_dir) if out_dir else (ROOT / "data")
    print_diff_summary(summary, gl_drop, ar_drop, dry_run, dest if out_dir else None)
    if summary_json:
        write_summary_json(summary_json, summary)
    if not sanity["ok"]:
        raise RefreshError("; ".join(sanity["errors"]))
    if not dry_run:
        write_snapshot(out, dest)
    return out, gl_drop, ar_drop, summary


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
    }

    def fake_fetch(url):
        if url not in catalog:
            raise AssertionError("unexpected url " + url)
        return catalog[url]

    gl, gl_drop = collect_gliders(fake_fetch, now)
    ar, ar_drop = collect_argo(fake_fetch, now)
    gl_ids = [g["id"] for g in gl]
    ar_ids = [a[0] for a in ar]
    check("collect drops delayed pair", gl_ids == ["only-delayed-delayed", "rt-1"])
    check("collect drops bad glider coords", gl_drop["coords"] == ["bad-ll"])
    check("collect delayed drop list", gl_drop["delayed"] == ["rt-1-delayed"])
    check("collect keeps past and equal argo", ar_ids == ["1900001", "1900006"])
    check("collect drops future argo", ar_drop["future"] == ["1900002"])
    check("collect drops bad argo coords", ar_drop["coords"] == ["1900003", "1900004"])
    check("collect drops bad argo time", ar_drop["time"] == ["1900005"])
    check("argo date stays YYYY-MM-DD", ar[0][3] == "2026-12-18" and ar[1][3] == "2026-12-19")
    check("glider coords rounded", gl[1]["lat"] == 10.13 and gl[1]["lon"] == 20.12)

    sample = snapshot_payload(gl, ar, "2026-12-19T12:00:00Z")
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

    def fetch_from(cat):
        def _fetch(url):
            if url not in cat:
                raise AssertionError("unexpected url " + url)
            return cat[url]
        return _fetch

    def catalog_with(glider_rows, argo_rows, extra=None):
        cat = {
            "https://gliders.ioos.us/erddap/tabledap/allDatasets.json?datasetID,title,institution,minTime,maxTime&maxTime%3E=now-3days": {
                "table": {"rows": glider_rows}
            },
            'https://erddap.ifremer.fr/erddap/tabledap/ArgoFloats.json?platform_number,time,latitude,longitude&time%3E=now-12days&orderByMax(%22platform_number,time%22)': {
                "table": {"rows": argo_rows}
            },
        }
        if extra:
            cat.update(extra)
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
    healthy = catalog_with(healthy_gliders, healthy_argo, healthy_extra)
    empty_gliders = catalog_with([], healthy_argo)
    empty_argo = catalog_with(healthy_gliders, [], healthy_extra)

    def baseline_payload(glider_n, argo_n, stamp="2026-12-01T00:00:00Z"):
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
        return snapshot_payload(gl_items, ar_items, stamp)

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

        drop_baseline = tmp_path / "drop-baseline.json"
        drop_baseline.write_text(json.dumps(baseline_payload(10, 200), ensure_ascii=False) + "\n", encoding="utf-8")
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
        check("summary json new counts", summary.get("new_gliders") == 2 and summary.get("new_argo") == 2)
        check("summary json old counts", summary.get("old_gliders") == 10 and summary.get("old_argo") == 200)
        check("summary json deltas", summary.get("glider_delta") == -8 and summary.get("argo_delta") == -198)
        check("summary json sanity ok", summary.get("sanity", {}).get("ok") is True)
        check("summary json large drop recorded", summary.get("sanity", {}).get("large_drop") is True)
        check("diff summary printed", "gliders 10 -> 2" in out and "argo floats 200 -> 2" in out)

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
        mild_baseline.write_text(json.dumps(baseline_payload(2, 2), ensure_ascii=False) + "\n", encoding="utf-8")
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
    ap.add_argument("--allow-large-drop", action="store_true", help="allow a sharp glider or Argo count drop")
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
