#!/usr/bin/env python3
"""Build data/ais/all_years.json, a simplified copy of every U.S. waters AIS year.

The fleet map loads this one file when Year is All years. A chosen year still
uses the full files in data/ais/<year>/. Geometry is Douglas-Peucker at 0.05
degrees, with endpoints kept. Source files and the index are not modified.

Usage: python3 tools/build_ais_all_years.py
"""
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
INDEX = ROOT / 'data' / 'ais' / 'index.json'
OUT = ROOT / 'data' / 'ais' / 'all_years.json'
EPS = 0.05
MAX_PARTS = 200
MAX_LINE_PTS = 800
MAX_POINT_PTS = 2000


def dist(p, a, b):
    dx, dy = b[0] - a[0], b[1] - a[1]
    den = dx * dx + dy * dy
    if den == 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / den
    if t < 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    if t > 1:
        return math.hypot(p[0] - b[0], p[1] - b[1])
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def douglas(pts, eps):
    n = len(pts)
    if n <= 2:
        return pts
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        s, e = stack.pop()
        a, b = pts[s], pts[e]
        mx, mi = 0.0, -1
        for i in range(s + 1, e):
            d = dist(pts[i], a, b)
            if d > mx:
                mx, mi = d, i
        if mi >= 0 and mx > eps:
            keep[mi] = True
            stack.append((s, mi))
            stack.append((mi, e))
    return [p for p, k in zip(pts, keep) if k]


def cap_line(pts):
    if len(pts) <= MAX_LINE_PTS:
        return pts
    step = (len(pts) - 1) / (MAX_LINE_PTS - 1)
    out = []
    for i in range(MAX_LINE_PTS):
        p = pts[int(round(i * step))]
        if not out or p != out[-1]:
            out.append(p)
    if out[-1] != pts[-1]:
        out.append(pts[-1])
    return out


def rnd(p):
    return [round(p[0], 4), round(p[1], 4)]


def ok_pt(p):
    return (isinstance(p, (list, tuple)) and len(p) >= 2
            and isinstance(p[0], (int, float)) and isinstance(p[1], (int, float))
            and math.isfinite(p[0]) and math.isfinite(p[1])
            and abs(p[0]) <= 180 and abs(p[1]) <= 90)


def split_jumps(line):
    parts, cur = [], []
    for p in line:
        if not ok_pt(p):
            if len(cur) >= 2:
                parts.append(cur)
            cur = []
            continue
        xy = [p[0], p[1]]
        if cur and abs(xy[0] - cur[-1][0]) > 180:
            if len(cur) >= 2:
                parts.append(cur)
            cur = [xy]
        else:
            cur.append(xy)
    if len(cur) >= 2:
        parts.append(cur)
    return parts


def thin_lines(raw_parts):
    out = []
    for line in raw_parts:
        if len(out) >= MAX_PARTS:
            break
        for part in split_jumps(line):
            if len(out) >= MAX_PARTS:
                break
            th = cap_line(douglas(part, EPS))
            if len(th) >= 2:
                out.append([rnd(p) for p in th])
    return out


def main():
    idx = json.loads(INDEX.read_text())
    features = []
    skipped = 0
    years = set()
    vessels = set()
    line_pts = 0
    fix_pts = 0
    for year in sorted(idx['years']):
        for row in idx['years'][year]:
            path = ROOT / row['file']
            if not path.is_file():
                skipped += 1
                continue
            try:
                fc = json.loads(path.read_text())
            except (OSError, json.JSONDecodeError):
                skipped += 1
                continue
            vid = row['vessel_id']
            ids = row.get('vessel_ids') or [vid]
            base = {
                'vid': vid,
                'ids': ' '.join(ids),
                'name': row.get('name') or '',
                'year': str(year),
                'mmsi': str(row.get('mmsi') or ''),
            }
            got = False
            for feat in fc.get('features') or []:
                g = feat.get('geometry') or {}
                pr = feat.get('properties') or {}
                kind = g.get('type')
                if kind in ('LineString', 'MultiLineString'):
                    raw = [g.get('coordinates') or []] if kind == 'LineString' else (g.get('coordinates') or [])
                    parts = thin_lines(raw)
                    if not parts:
                        continue
                    dates = pr.get('dates') if isinstance(pr.get('dates'), str) else ''
                    features.append({
                        'type': 'Feature',
                        'properties': {**base, 'dates': dates, 'cid': 'AIS-' + str(year)},
                        'geometry': {'type': 'MultiLineString', 'coordinates': parts},
                    })
                    line_pts += sum(len(p) for p in parts)
                    got = True
                elif kind in ('Point', 'MultiPoint'):
                    raw = [g.get('coordinates')] if kind == 'Point' else (g.get('coordinates') or [])
                    pts = [rnd(p) for p in raw if ok_pt(p)][:MAX_POINT_PTS]
                    if not pts:
                        continue
                    features.append({
                        'type': 'Feature',
                        'properties': {**base, 'dates': '', 'cid': 'AIS-' + str(year) + '-isolated'},
                        'geometry': {'type': 'MultiPoint', 'coordinates': pts},
                    })
                    fix_pts += len(pts)
                    got = True
            if got:
                years.add(str(year))
                vessels.add(vid)
            else:
                skipped += 1
    doc = {
        'type': 'FeatureCollection',
        'about': 'Simplified display copy of U.S. waters AIS positions for 2015 to 2025. Douglas-Peucker tolerance 0.05 degrees. One chosen year still uses the full files under data/ais/.',
        'tolerance_deg': EPS,
        'features': features,
    }
    OUT.write_text(json.dumps(doc, separators=(',', ':'), ensure_ascii=False))
    print(json.dumps({
        'bytes': OUT.stat().st_size,
        'features': len(features),
        'years': sorted(years),
        'vessels': len(vessels),
        'line_pts': line_pts,
        'fix_pts': fix_pts,
        'skipped': skipped,
    }))


if __name__ == '__main__':
    main()
