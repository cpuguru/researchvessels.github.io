#!/usr/bin/env python3
"""Build data/ais_tracks/daily.json for the preview globe (globe-anim.html).

Reads data/ais_tracks/manifest.json and the track files it names.
Does not fetch anything and does not read any other AIS source.
Standard library only.

One record per vessel. Each record holds the simplified features already
in the track file: a track (kind 1), a stay (kind 2), or a fix (kind 3).
Times are integer minutes since t0 at 00:00 UTC. Coordinates are integers,
longitude and latitude times 10000 (4 decimal degrees, the track precision).

A track that crosses the antimeridian is already split in the source.
This tool splits again if a part still jumps by more than 180 degrees, and
shares that feature's time across the parts by arc length.

An isolated fix is expanded to its whole UTC day when that day has no track
and no stay. Overlapping features are not expected. If one appears, the
higher rank wins (track, then stay, then fix) and the other is dropped.

The page plays one frame per UTC day and interpolates inside a track.
assets/globe-anim.js must keep SCALE 10000 and HOLD_MIN 720, matching this file.

    python3 tools/build_globe_anim.py
    python3 tools/build_globe_anim.py --check
    python3 tools/build_globe_anim.py --self-test
"""
from __future__ import annotations

import argparse
import gzip
import json
import math
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "data" / "ais_tracks" / "manifest.json"
TRACK_DIR = ROOT / "data" / "ais_tracks"
OUT = TRACK_DIR / "daily.json"

SOURCE = "AIS position data"
SCALE = 10000
HOLD_MIN = 720
SCHEMA = 1
ISO_RE = re.compile(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
VID_RE = re.compile(r"^MV-\d{4}$")
FILE_RE = re.compile(r"^tracks/(MV-\d{4})_IMO(\d{7})\.json$")

# Colors already used for these ships on the home globe (data/globe_tracks.js).
# The eight ships that are not on that globe get a fixed extra color.
GLOBE_COLORS = {
    "MV-0110": "#e6194b",
    "MV-0112": "#f58231",
    "MV-0152": "#911eb4",
    "MV-0309": "#f032e6",
    "MV-0312": "#9a6324",
    "MV-0398": "#3cb44b",
    "MV-0423": "#808000",
    "MV-0524": "#800000",
    "MV-0600": "#000000",
    "MV-0690": "#c2185b",
    "MV-0751": "#ff5722",
    "MV-0789": "#6a1b9a",
    "MV-0874": "#bf360c",
    "MV-0890": "#5d4037",
    "MV-0893": "#ad1457",
    "MV-0913": "#7cb342",
    "MV-0988": "#ff1744",
    "MV-1063": "#4a148c",
}
EXTRA_COLORS = {
    "MV-0013": "#0072b2",
    "MV-0295": "#e69f00",
    "MV-0311": "#009e73",
    "MV-0554": "#56b4e9",
    "MV-0741": "#cc79a7",
    "MV-0819": "#332288",
    "MV-0894": "#117733",
    "MV-0923": "#882255",
}
# Used only if a future manifest row has no color above.
FALLBACK_COLORS = [
    "#d4a000",
    "#2e7d32",
    "#5e4fa2",
    "#f46d43",
    "#66c2a5",
    "#fdae61",
    "#3288bd",
    "#abdda4",
]
RANK = {1: 3, 2: 2, 3: 1}


def qcoord(v: float) -> int:
    """Quantize a degree value to 4 decimal places as an integer."""
    return int(f"{float(v):.4f}".replace(".", ""))


def deg_dist(a, b) -> float:
    mid = math.radians((a[1] + b[1]) / 2.0)
    dx = (b[0] - a[0]) * math.cos(mid)
    dy = b[1] - a[1]
    return math.hypot(dx, dy)


def split_jump(points):
    """Split a part where longitude jumps by more than 180 degrees."""
    if not points:
        return []
    parts = [[points[0]]]
    for p in points[1:]:
        if abs(p[0] - parts[-1][-1][0]) > 180:
            parts.append([p])
        else:
            parts[-1].append(p)
    return [p for p in parts if p]


def allocate_time(t0: int, t1: int, lengths):
    span = max(0, t1 - t0)
    n = len(lengths)
    if n == 0:
        return []
    if n == 1 or span == 0:
        return [(t0, t1)]
    total = sum(lengths)
    if total <= 0:
        step = span / n
        out = []
        cursor = t0
        for i in range(n):
            end = t1 if i == n - 1 else t0 + int(round((i + 1) * step))
            if end < cursor:
                end = cursor
            out.append((cursor, end))
            cursor = end
        return out
    out = []
    acc = 0.0
    cursor = t0
    for i, length in enumerate(lengths):
        acc += length
        end = t1 if i == n - 1 else t0 + int(round(span * acc / total))
        if end < cursor:
            end = cursor
        out.append((cursor, end))
        cursor = end
    return out


def quant_points(points):
    out = []
    for lon, lat in points:
        if not (math.isfinite(lon) and math.isfinite(lat)):
            continue
        if abs(lon) > 180 or abs(lat) > 90:
            continue
        pair = [qcoord(lon), qcoord(lat)]
        if out and out[-1] == pair:
            continue
        out.append(pair)
    return out


def make_seg(kind: int, t0: int, t1: int, pts):
    return {"k": kind, "t0": int(t0), "t1": int(t1), "pts": pts}


def track_segments(t0: int, t1: int, lines):
    parts = []
    for line in lines:
        if not isinstance(line, list):
            continue
        clean = []
        for p in line:
            if isinstance(p, list) and len(p) >= 2:
                try:
                    clean.append((float(p[0]), float(p[1])))
                except (TypeError, ValueError):
                    continue
        parts.extend(split_jump(clean))
    if not parts:
        return []
    lengths = []
    for part in parts:
        dist = 0.0
        for i in range(1, len(part)):
            dist += deg_dist(part[i - 1], part[i])
        lengths.append(dist)
    spans = allocate_time(t0, t1, lengths)
    out = []
    for part, (a, b) in zip(parts, spans):
        pts = quant_points(part)
        if not pts or b <= a:
            continue
        kind = 1 if len(pts) >= 2 else 2
        out.append(make_seg(kind, a, b, pts))
    return out


def point_segment(kind: int, t0: int, t1: int, coord):
    if not isinstance(coord, list) or len(coord) < 2:
        return None
    try:
        lon, lat = float(coord[0]), float(coord[1])
    except (TypeError, ValueError):
        return None
    pts = quant_points([(lon, lat)])
    if not pts or t1 < t0:
        return None
    return make_seg(kind, t0, t1, pts)


def resolve(segs):
    """Drop a lower rank feature that overlaps a higher one. Same rank: trim."""
    ordered = sorted(segs, key=lambda s: (s["t0"], -RANK[s["k"]]))
    out = []
    for raw in ordered:
        s = {"k": raw["k"], "t0": raw["t0"], "t1": raw["t1"], "pts": list(raw["pts"])}
        if s["t1"] < s["t0"] or not s["pts"]:
            continue
        if not out:
            out.append(s)
            continue
        prev = out[-1]
        if s["t0"] >= prev["t1"]:
            out.append(s)
            continue
        if RANK[s["k"]] > RANK[prev["k"]]:
            if s["t0"] > prev["t0"]:
                prev["t1"] = s["t0"]
                if prev["t1"] <= prev["t0"]:
                    out.pop()
                out.append(s)
            else:
                out[-1] = s
        elif s["t1"] > prev["t1"]:
            s["t0"] = prev["t1"]
            if s["t1"] > s["t0"]:
                out.append(s)
    return [s for s in out if s["t1"] > s["t0"] and s["pts"]]


def days_covered(seg):
    if seg["t1"] <= seg["t0"]:
        return {seg["t0"] // 1440}
    last = seg["t1"] - 1
    return set(range(seg["t0"] // 1440, last // 1440 + 1))


def position_at(segs, minute, hold=HOLD_MIN):
    """Same contain-or-hold rule as assets/globe-anim.js. Returns a point or None."""
    lo, hi, idx = 0, len(segs) - 1, -1
    while lo <= hi:
        mid = (lo + hi) // 2
        if segs[mid]["t0"] <= minute:
            idx = mid
            lo = mid + 1
        else:
            hi = mid - 1
    if idx < 0:
        return None
    seg = segs[idx]
    if minute <= seg["t1"]:
        return seg["pts"][-1] if minute >= seg["t1"] else seg["pts"][0]
    nxt = segs[idx + 1] if idx + 1 < len(segs) else None
    limit = seg["t1"] + hold
    if nxt is not None:
        limit = min(limit, nxt["t0"])
    if minute < limit:
        return seg["pts"][-1]
    return None


def vessel_segments(fc, epoch):
    tracks = []
    fixes = []
    for feat in fc.get("features") or []:
        props = feat.get("properties") or {}
        geom = feat.get("geometry") or {}
        kind = props.get("kind")
        start, end = props.get("start"), props.get("end")
        if kind not in ("track", "stay", "fix"):
            continue
        if not (isinstance(start, str) and isinstance(end, str) and ISO_RE.match(start) and ISO_RE.match(end)):
            continue
        if end < start:
            continue
        t0 = minute_of(start, epoch)
        t1 = minute_of(end, epoch)
        if kind == "track" and geom.get("type") == "MultiLineString":
            tracks.extend(track_segments(t0, t1, geom.get("coordinates") or []))
        elif kind in ("stay", "fix") and geom.get("type") == "Point":
            seg = point_segment(2 if kind == "stay" else 3, t0, t1, geom.get("coordinates"))
            if not seg:
                continue
            if kind == "stay":
                tracks.append(seg)
            else:
                fixes.append(seg)
    covered = set()
    for seg in tracks:
        covered |= days_covered(seg)
    for fix in fixes:
        day = fix["t0"] // 1440
        if day in covered:
            continue
        day0 = day * 1440
        tracks.append(make_seg(3, day0, day0 + 1440, fix["pts"]))
    return resolve(tracks)


def minute_of(iso: str, epoch: datetime) -> int:
    dt = datetime.strptime(iso, "%Y-%m-%dT%H:%MZ").replace(tzinfo=timezone.utc)
    return int((dt - epoch).total_seconds() // 60)


def color_for(vid: str, used: set) -> str:
    chosen = GLOBE_COLORS.get(vid) or EXTRA_COLORS.get(vid)
    if chosen and chosen not in used:
        used.add(chosen)
        return chosen
    for color in FALLBACK_COLORS:
        if color not in used:
            used.add(color)
            return color
    raise SystemExit("no color left for " + vid)


def build_document():
    manifest = json.loads(MANIFEST.read_text())
    if manifest.get("source") != SOURCE:
        raise SystemExit("manifest source is not AIS position data")
    rows = []
    for row in manifest.get("vessels") or []:
        vid = row.get("vessel_id")
        rel = row.get("file")
        m = FILE_RE.match(rel or "")
        if not (isinstance(vid, str) and VID_RE.match(vid) and m and m.group(1) == vid):
            raise SystemExit("bad manifest row " + str(vid))
        imo = str(row.get("imo"))
        if imo != m.group(2):
            raise SystemExit("imo mismatch " + vid)
        path = TRACK_DIR / rel
        fc = json.loads(path.read_text())
        if fc.get("source") != SOURCE:
            raise SystemExit("track source " + vid)
        if str(fc.get("vessel_id")) != vid or str(fc.get("imo")) != imo:
            raise SystemExit("track header " + vid)
        name = row.get("name")
        if not isinstance(name, str) or not name.strip() or name != fc.get("name"):
            raise SystemExit("name mismatch " + vid)
        rows.append({"id": vid, "imo": imo, "name": name.strip(), "fc": fc})
    if len(rows) != 26:
        raise SystemExit("expected 26 vessels, got %d" % len(rows))

    first = None
    last = None
    for row in rows:
        for feat in row["fc"].get("features") or []:
            props = feat.get("properties") or {}
            start, end = props.get("start"), props.get("end")
            if isinstance(start, str) and ISO_RE.match(start):
                day = start[:10]
                first = day if first is None or day < first else first
            if isinstance(end, str) and ISO_RE.match(end):
                day = end[:10]
                last = day if last is None or day > last else last
    if not first or not last:
        raise SystemExit("no dates")
    epoch = datetime.strptime(first, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    end_day = datetime.strptime(last, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    days = (end_day - epoch).days + 1

    used = set()
    vessels = []
    for row in sorted(rows, key=lambda r: r["id"]):
        segs = vessel_segments(row["fc"], epoch)
        if not segs:
            raise SystemExit("no segments " + row["id"])
        flat = []
        for seg in segs:
            nums = [seg["k"], seg["t0"], seg["t1"]]
            for pt in seg["pts"]:
                nums.extend(pt)
            flat.append(nums)
        vessels.append({
            "id": row["id"],
            "imo": row["imo"],
            "name": row["name"],
            "c": color_for(row["id"], used),
            "s": flat,
            "_segs": segs,
        })

    counts = [0] * days
    for vessel in vessels:
        segs = vessel["_segs"]
        for day in range(days):
            if position_at(segs, day * 1440 + 720) is not None:
                counts[day] += 1
    mid = (days - 1) / 2.0
    still = max(range(days), key=lambda d: (counts[d], -abs(d - mid)))

    public = []
    for vessel in vessels:
        public.append({
            "id": vessel["id"],
            "imo": vessel["imo"],
            "name": vessel["name"],
            "c": vessel["c"],
            "s": vessel["s"],
        })
    doc = {
        "schema": SCHEMA,
        "source": SOURCE,
        "generated": manifest.get("generated") if isinstance(manifest.get("generated"), str) else "",
        "t0": first,
        "t1": last,
        "days": days,
        "frames": days,
        "scale": SCALE,
        "hold_min": HOLD_MIN,
        "still": still,
        "still_count": counts[still],
        "v": public,
    }
    return doc


def dumps(doc) -> str:
    return json.dumps(doc, separators=(",", ":"), ensure_ascii=True) + "\n"


def stats(doc, raw: bytes) -> str:
    gz = len(gzip.compress(raw, 9))
    segs = sum(len(v["s"]) for v in doc["v"])
    return (
        "vessels %d\nframes %d\nrange %s to %s\nstill %d (%s) ships %d\n"
        "segments %d\nbytes %d\ngzip %d"
        % (
            len(doc["v"]),
            doc["frames"],
            doc["t0"],
            doc["t1"],
            doc["still"],
            add_days(doc["t0"], doc["still"]),
            doc["still_count"],
            segs,
            len(raw),
            gz,
        )
    )


def add_days(day: str, n: int) -> str:
    dt = datetime.strptime(day, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    from datetime import timedelta
    return (dt + timedelta(days=n)).strftime("%Y-%m-%d")


def overlaps(segs) -> int:
    n = 0
    for a, b in zip(segs, segs[1:]):
        if a["t0"] < b["t1"] and b["t0"] < a["t1"]:
            n += 1
    return n


def self_test() -> int:
    fails = []

    def check(name, ok):
        if not ok:
            fails.append(name)

    check("quantize", qcoord(-157.3639) == -1573639 and qcoord(21.3663) == 213663 and qcoord(180) == 1800000 and qcoord(-180) == -1800000 and qcoord(0.0001) == 1)
    parts = split_jump([(179.0, 1.0), (179.5, 1.2), (-179.5, 1.4), (-179.0, 1.5)])
    check("antimeridian split", len(parts) == 2 and len(parts[0]) == 2 and len(parts[1]) == 2)
    spans = allocate_time(0, 100, [1.0, 3.0])
    check("time split", spans[0][0] == 0 and spans[-1][1] == 100 and spans[0][1] == spans[1][0] and spans[0][1] == 25)

    hold_segs = [
        {"k": 1, "t0": 0, "t1": 120, "pts": [[0, 0], [1000, 1000]]},
        {"k": 2, "t0": 1000, "t1": 3000, "pts": [[-1400000, 200000]]},
    ]
    check("inside track", position_at(hold_segs, 60) == [0, 0] or position_at(hold_segs, 60) == [1000, 1000])
    check("hold within 12h", position_at(hold_segs, 150) == [1000, 1000])
    check("no hold across a long gap", position_at(hold_segs, 120 + HOLD_MIN) is None)
    check("inside stay", position_at(hold_segs, 2000) == [-1400000, 200000])

    dropped = resolve([
        {"k": 3, "t0": 0, "t1": 1440, "pts": [[1, 2]]},
        {"k": 1, "t0": 600, "t1": 1400, "pts": [[3, 4], [5, 6]]},
    ])
    check("track outranks an overlapping fix", len(dropped) == 2 and dropped[0]["k"] == 3 and dropped[0]["t1"] == 600 and dropped[1]["k"] == 1)

    doc = build_document()
    raw = dumps(doc).encode()
    check("26 vessels", len(doc["v"]) == 26)
    check("source label", doc["source"] == SOURCE)
    check("date range", doc["t0"] == "2021-08-09" and doc["t1"] == "2025-04-17" and doc["days"] == 1348 and doc["frames"] == 1348)
    check("scale and hold", doc["scale"] == SCALE and doc["hold_min"] == HOLD_MIN and doc["schema"] == SCHEMA)
    check("still day", isinstance(doc["still"], int) and 0 <= doc["still"] < doc["days"] and doc["still_count"] >= 12)
    colors = [v["c"] for v in doc["v"]]
    check("colors", len(set(colors)) == 26 and all(re.fullmatch(r"#[0-9a-f]{6}", c) for c in colors))
    check("home globe color kept", next(v["c"] for v in doc["v"] if v["id"] == "MV-0398") == "#3cb44b")
    ids = [v["id"] for v in doc["v"]]
    check("sorted ids include Agulhas", ids == sorted(ids) and "MV-0013" in ids and "MV-0751" in ids)
    healy_hi = False
    jump = False
    bad_overlap = 0
    okeanos = None
    for vessel in doc["v"]:
        prev = None
        decoded = []
        for seg in vessel["s"]:
            if seg[0] not in (1, 2, 3) or seg[2] <= seg[1] or len(seg) < 5 or (len(seg) - 3) % 2:
                check("seg shape " + vessel["id"], False)
                break
            pts = []
            for i in range(3, len(seg), 2):
                lon, lat = seg[i], seg[i + 1]
                if abs(lon) > 180 * SCALE or abs(lat) > 90 * SCALE:
                    check("coord " + vessel["id"], False)
                if vessel["id"] == "MV-0398" and lat > 85 * SCALE:
                    healy_hi = True
                if pts and abs(lon - pts[-1][0]) > 180 * SCALE:
                    jump = True
                pts.append([lon, lat])
            decoded.append({"k": seg[0], "t0": seg[1], "t1": seg[2], "pts": pts})
            if prev is not None and prev > seg[1]:
                bad_overlap += 1
            prev = seg[2]
        if vessel["id"] == "MV-0751":
            okeanos = decoded
    check("Healy latitude kept above 85", healy_hi)
    check("no antimeridian jump inside a segment", not jump)
    check("no overlapping segments", bad_overlap == 0)
    noon = None
    if okeanos:
        # 2025-04-01 is inside the Hawaii stay.
        target = minute_of("2025-04-01T12:00Z", datetime(2021, 8, 9, tzinfo=timezone.utc))
        hit = None
        for seg in okeanos:
            if seg["t0"] <= target <= seg["t1"]:
                hit = seg
                break
        noon = hit
    check(
        "Okeanos stay on 1 Apr 2025",
        noon is not None and noon["k"] in (2, 3) and noon["pts"] == [[-1579659, 213663]],
    )
    check("size", len(raw) < 2_000_000 and len(gzip.compress(raw, 9)) < 900_000)
    on_disk = OUT.read_text().encode() if OUT.exists() else b""
    check("daily.json matches this build", on_disk == raw)
    if fails:
        print("SELF-TEST FAILED")
        for name in fails:
            print(" - " + name)
        return 1
    print(stats(doc, raw))
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description="Build the daily globe positions file.")
    ap.add_argument("--check", action="store_true", help="Fail if daily.json differs from a fresh build.")
    ap.add_argument("--self-test", action="store_true", help="Check the builder and that daily.json is current.")
    args = ap.parse_args(argv)
    if args.self_test:
        return self_test()
    doc = build_document()
    raw = dumps(doc).encode()
    if args.check:
        have = OUT.read_bytes() if OUT.exists() else b""
        if have != raw:
            print("daily.json is out of date. Run python3 tools/build_globe_anim.py", file=sys.stderr)
            return 1
        print(stats(doc, raw))
        print("CHECK OK")
        return 0
    OUT.write_bytes(raw)
    print(stats(doc, raw))
    print("wrote " + str(OUT.relative_to(ROOT)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
