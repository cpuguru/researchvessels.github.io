#!/usr/bin/env python3
"""Refresh data/uncrewed_deployments.json and data/uncrewed_deployments.js.

These two checked-in files are the snapshot behind the uncrewed layers.
Run by hand from the repo root:

    python3 tools/refresh_uncrewed_deployments.py
    python3 tools/refresh_uncrewed_deployments.py --self-test

The script writes only those two snapshot files. Review the diff, then commit
and push yourself. Nothing here publishes anything.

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
import json
import math
import sys
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
UA = "researchvessels.org snapshot script (contact ships@oceandata.org)"
GLIDER_DAYS, ARGO_DAYS = 3, 12
DELAYED_SUFFIX = "-delayed"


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


def write_snapshot(out):
    (ROOT / "data/uncrewed_deployments.json").write_text(
        json.dumps(out, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    js = json.dumps(out, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/")
    (ROOT / "data/uncrewed_deployments.js").write_text(
        "/* Generated from data/uncrewed_deployments.json by tools/refresh_uncrewed_deployments.py. Do not edit. */\nwindow.RV_DEPLOYMENTS="
        + js
        + ";\n",
        encoding="utf-8",
    )


def refresh(fetch=get, now=None):
    now = now or datetime.datetime.now(datetime.timezone.utc)
    gl, gl_drop = collect_gliders(fetch, now)
    ar, ar_drop = collect_argo(fetch, now)
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    out = snapshot_payload(gl, ar, stamp)
    write_snapshot(out)
    print(f"gliders {len(gl)}  argo floats {len(ar)}  as of {stamp}")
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
    return out, gl_drop, ar_drop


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

    print("refresh_uncrewed_deployments self-test:", "OK" if not fails else "FAILED: " + ", ".join(fails))
    return 1 if fails else 0


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--self-test", action="store_true")
    args = ap.parse_args(argv)
    if args.self_test:
        return self_test()
    refresh()
    return 0


if __name__ == "__main__":
    sys.exit(main())
