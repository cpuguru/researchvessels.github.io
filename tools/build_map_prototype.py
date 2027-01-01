#!/usr/bin/env python3
"""Build the default ship map: data/map_prototype.json and map.html.

The page is /map.html. /map_prototype.html is a separate redirect stub and is not written here.
/map_classic.html keeps the previous map and is not written here. A person runs this
script and reviews the output. GitHub Pages does not run it.

    python3 tools/build_map_prototype.py            # write both files
    python3 tools/build_map_prototype.py --check    # exit 1 if either file would change
    python3 tools/build_map_prototype.py --stats    # print counts only
    python3 tools/build_map_prototype.py --self-test

Inputs (all already published by the site):
  data/vessels.json, data/vessel_status.json, data/vessel_extra.json
  data/ais_tracks/manifest.json and data/ais_tracks/tracks/*.json (simplified worldwide AIS, 2021 to 2025)
  data/ais/index.json and data/ais/<year>/<mmsi>.json (US waters AIS, Marine Cadastre, simplified)
  data/positions.json (historic daily weather report positions, 2008 to 2014)
  data/berths.json, data/ports.json (World Port Index), data/r2r.js (R2R cruises and ports)
  data/schedules.json (compiled cruise schedule index), data/track_index.json,
  data/uncrewed_deployments.json (count only)

Output data/map_prototype.json holds one compact row per mapped ship: the
latest published simplified position (never raw AIS), a home port fallback,
recent R2R cruise ports, schedule pointers and link flags. At run time the
page also reads data/tracks/year_index.js and one data/tracks/years/YYYY.js
file (R2R, NCEI and JASADCP cruise tracks for the selected year, 2026 on
open), data/cruise_lines.json, data/ais_tracks/manifest.json and
data/ais_tracks/tracks/*.json (simplified AIS day lines), data/ais_tracks/daily.json
and, when that layer is switched on, data/uncrewed_deployments.json.

map.html references assets/map_prototype.css and assets/map_prototype.js with
?v= plus the first 10 hex digits of each file's sha256. The query is rebuilt
from the file bytes on every run, so --check fails when either file changes
and map.html is not regenerated. data/map_prototype.json is left unversioned:
the map script fetches that exact path, and a query on the download link would
not change that request. The JSON-LD contentUrl stays the stable dataset address.

Standard library only. Text is folded so no em or en dashes reach the page.
"""

from __future__ import annotations

import argparse
import hashlib
import html
import json
import re
import sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SITE = "https://researchvessels.org"
PAGE = "map.html"
DATA_OUT = ROOT / "data" / "map_prototype.json"
HTML_OUT = ROOT / PAGE
JS_ASSET = ROOT / "assets" / "map_prototype.js"
CSS_ASSET = ROOT / "assets" / "map_prototype.css"
DS_ASSET = ROOT / "assets" / "map_dataset_filters.js"
FLEET_FACETS = ROOT / "data" / "cruise_summaries" / "e62b51c0ea58dbb8" / "fleet_dataset_facets.v1.json"
RECENT_DAYS = 7  # Flagged assumption, see SPEC.md.


def asset_ver(path: Path) -> str:
    """First 10 hex digits of sha256(file bytes). Read on each call so a later edit is seen."""
    return hashlib.sha256(path.read_bytes()).hexdigest()[:10]

STATUS_LEVELS = ["Active", "Listed", "Probable", "Dormant", "Unconfirmed", "Under Construction", "Retired"]
SRC_LABEL = {
    "w": "Worldwide AIS position data, 2021 to 2025 (simplified daily lines)",
    "u": "US waters AIS (Marine Cadastre, BOEM/NOAA), simplified",
    "h": "Historic daily weather report positions, 2008 to 2014",
}


def fold(text) -> str:
    if text is None:
        return ""
    s = str(text).replace("\u2014", "-").replace("\u2013", "-")
    return re.sub(r"\s+", " ", s).strip()


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def load_js(path: Path):
    s = path.read_text(encoding="utf-8")
    i = s.index("=")
    return json.loads(s[i + 1:].strip().rstrip(";"))


def norm_status(s) -> str:
    t = "" if s is None else str(s).strip()
    if t in STATUS_LEVELS:
        return t
    low = t.lower()
    if low in ("out of service", "retired", "scrapped", "lost"):
        return "Retired"
    if low in ("under construction", "in construction", "building"):
        return "Under Construction"
    return "Unconfirmed"


def ok_pt(lon, lat) -> bool:
    return isinstance(lon, (int, float)) and isinstance(lat, (int, float)) and abs(lon) <= 180 and abs(lat) <= 90


def last_coord(geom):
    if not geom:
        return None
    t, c = geom.get("type"), geom.get("coordinates")
    try:
        if t == "Point":
            return c
        if t in ("LineString", "MultiPoint"):
            return c[-1]
        if t == "MultiLineString":
            return c[-1][-1]
    except (IndexError, TypeError):
        return None
    return None


def worldwide_positions():
    """Last fix per ship from the simplified worldwide tracks (features sorted by start)."""
    man = load_json(ROOT / "data" / "ais_tracks" / "manifest.json")
    out = {}
    for vid, rel in (man.get("by_vessel_id") or {}).items():
        f = ROOT / "data" / "ais_tracks" / rel
        if not f.exists():
            continue
        feats = load_json(f).get("features") or []
        best = None
        for ft in feats:
            end = str((ft.get("properties") or {}).get("end") or "")
            if not re.match(r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$", end):
                continue
            if best is None or end > best[0]:
                best = (end, ft)
        if not best:
            continue
        c = last_coord(best[1].get("geometry"))
        if c and ok_pt(c[0], c[1]):
            out[vid] = (best[0][:10], round(c[0], 3), round(c[1], 3), "w")
    return out


def us_waters_positions():
    """Last listed fix per ship from the US waters AIS files. Assumes the last segment ends with the latest fix."""
    idx = load_json(ROOT / "data" / "ais" / "index.json")
    latest = {}
    for year, rows in (idx.get("years") or {}).items():
        for r in rows:
            vids = r.get("vessel_ids") or ([r.get("vessel_id")] if r.get("vessel_id") else [])
            last = str(r.get("last_utc") or "")
            if not re.match(r"^\d{4}-\d{2}-\d{2}T", last):
                continue
            for vid in vids:
                if vid and (vid not in latest or last > latest[vid][0]):
                    latest[vid] = (last, r.get("file"))
    out = {}
    for vid, (last, rel) in latest.items():
        f = ROOT / str(rel or "")
        if not rel or not f.exists():
            continue
        feats = load_json(f).get("features") or []
        main = [ft for ft in feats if (ft.get("geometry") or {}).get("type") == "MultiLineString"] or feats
        c = last_coord(main[0].get("geometry")) if main else None
        if c and ok_pt(c[0], c[1]):
            out[vid] = (last[:10], round(c[0], 3), round(c[1], 3), "u")
    return out


def historic_positions():
    d = load_json(ROOT / "data" / "positions.json")
    out = {}
    for row in d.get("points") or []:
        try:
            vid, lat, lon, day, _k = row[:5]
        except ValueError:
            continue
        if not ok_pt(lon, lat) or not re.match(r"^\d{4}-\d{2}-\d{2}$", str(day)):
            continue
        if vid not in out or day > out[vid][0]:
            out[vid] = (day, round(lon, 3), round(lat, 3), "h")
    return out


class Homes:
    """Python port of RV.resolveHome (assets/app.js): vessel berth, WPI crosswalk, project supplement, R2R port name."""

    def __init__(self, extra, r2r_ports):
        self.berths = [b for b in load_json(ROOT / "data" / "berths.json").get("berths", [])
                       if isinstance(b, dict) and ok_pt(b.get("lon"), b.get("lat")) and isinstance(b.get("applies_to"), list)]
        w = load_json(ROOT / "data" / "ports.json")
        fields = w.get("fields") or ["wpi_number", "name", "unlocode", "country", "lat", "lon"]
        self.wpi = {}
        for r in w.get("ports") or []:
            p = dict(zip(fields, r))
            if ok_pt(p.get("lon"), p.get("lat")) and p.get("wpi_number") is not None:
                self.wpi.setdefault(str(p["wpi_number"]), []).append(p)
        self.wpi_home = w.get("home") or {}
        self.wpi_r2r = w.get("r2r") or {}
        self.extra = extra
        self.r2r_ports = r2r_ports

    def _short(self, v):
        hp = v.get("homeport")
        return ", ".join([s.strip() for s in str(hp).split(",") if s.strip()][:2]) if hp else ""

    def port(self, vid, pid):
        key = "r2r:" + str(pid)
        isv = lambda a: any(str(x).startswith("MV-") for x in a)
        b = next((b for b in self.berths if vid in b["applies_to"] and key in b["applies_to"]), None) or \
            next((b for b in self.berths if not isv(b["applies_to"]) and key in b["applies_to"]), None)
        r2r = self.r2r_ports.get(str(pid))
        name = fold(r2r[0]) if r2r else ""
        if b:
            return (b["lon"], b["lat"], name or fold(b.get("name")))
        n = self.wpi_r2r.get(str(pid))
        if n not in (None, "") and self.wpi.get(str(n)):
            p = self.wpi[str(n)][0]
            return (p["lon"], p["lat"], fold(p.get("name")))
        if r2r and ok_pt(r2r[2], r2r[1]):
            return (r2r[2], r2r[1], name)
        return None

    def home(self, v):
        vid = v["id"]
        b = next((b for b in self.berths if b.get("home") is True and vid in b["applies_to"]), None)
        n = self.wpi_home.get(vid)
        wpi = self.wpi.get(str(n))[0] if n not in (None, "") and self.wpi.get(str(n)) else None
        if b:
            return (b["lon"], b["lat"], self._short(v) or fold(b.get("name")), "berth")
        if wpi:
            return (wpi["lon"], wpi["lat"], fold(wpi.get("name")), "wpi")
        hs = ((self.extra.get("vessels") or {}).get(vid) or {}).get("home_supplement")
        if isinstance(hs, dict) and ok_pt(hs.get("lon"), hs.get("lat")):
            return (hs["lon"], hs["lat"], fold(hs.get("name")), "supplement")
        if not v.get("homeport"):
            return None
        hp = ", ".join(s.strip().lower() for s in str(v["homeport"]).split(",")[:2])
        pid = next((k for k, p in self.r2r_ports.items() if str(p[0]).lower() == hp), None)
        if pid:
            r = self.port(vid, pid)
            if r:
                return (r[0], r[1], r[2], "r2r")
        return None


def days_between(a: str, b: str) -> int:
    return (date.fromisoformat(b) - date.fromisoformat(a)).days


def build():
    vessels = load_json(ROOT / "data" / "vessels.json")
    status = (load_json(ROOT / "data" / "vessel_status.json").get("vessels") or {})
    extra = load_json(ROOT / "data" / "vessel_extra.json")
    aliases = extra.get("aliases") or {}
    paliases = extra.get("platform_aliases") or {}
    r2r = load_js(ROOT / "data" / "r2r.js")
    r2r_ports = r2r.get("ports") or {}
    r2r_vessels = r2r.get("vessels") or {}
    sched = load_json(ROOT / "data" / "schedules.json").get("ships") or {}
    track_index = load_json(ROOT / "data" / "track_index.json").get("tracks") or {}
    ais_man = load_json(ROOT / "data" / "ais_tracks" / "manifest.json").get("by_vessel_id") or {}
    platforms = load_json(ROOT / "data" / "platforms.json").get("platforms") or []
    deps = load_json(ROOT / "data" / "uncrewed_deployments.json")
    homes = Homes(extra, r2r_ports)

    directory = [v for v in vessels if v.get("id") not in paliases]
    mapped = [v for v in directory if v.get("id") not in aliases]

    # Newest day among the published sources this function already read:
    # simplified worldwide lines, US waters files listed in data/ais/index.json
    # (every year in that index, including a later year when one is published),
    # and historic positions. Not a fixed date.
    srcs = [worldwide_positions(), us_waters_positions(), historic_positions()]
    source_end = {k: max((p[0] for p in s.values()), default="") for k, s in zip("wuh", srcs)}
    latest_any = max(source_end.values())

    rows = []
    stats = {"recent": 0, "stale": 0, "none_home": 0, "none_unplaced": 0, "by_source": {"w": 0, "u": 0, "h": 0},
             "recent_per_source_end": 0}
    for v in mapped:
        vid = v["id"]
        st = status.get(vid) if isinstance(status.get(vid), dict) else None
        legacy = v.get("legacy_status", v.get("status"))
        stat = norm_status(st.get("status") if st and st.get("status") is not None else legacy)
        cands = [s[vid] for s in srcs if vid in s]
        pos = max(cands, key=lambda p: p[0]) if cands else None
        row = {"id": vid, "n": fold(v.get("name")) or vid, "s": STATUS_LEVELS.index(stat)}
        for k_in, k_out in (("imo", "imo"), ("mmsi", "mmsi"), ("cs", "cs"), ("country", "c"), ("operator", "op"), ("homeport", "hp")):
            if v.get(k_in) not in (None, ""):
                row[k_out] = fold(v.get(k_in))
        alt = [fold(x) for x in (v.get("former_names") or []) + (v.get("name_variants") or []) if x]
        if isinstance(v.get("former_names"), str):
            alt = [fold(v["former_names"])]
        if alt:
            row["alt"] = sorted(set(alt))[:12]
        if pos:
            row["p"] = [pos[1], pos[2], pos[0], pos[3]]
            age = days_between(pos[0], latest_any)
            row["r"] = "r" if age <= RECENT_DAYS else "s"
            stats["recent" if row["r"] == "r" else "stale"] += 1
            stats["by_source"][pos[3]] += 1
            if days_between(pos[0], source_end[pos[3]]) <= RECENT_DAYS:
                stats["recent_per_source_end"] += 1
        else:
            row["r"] = "n"
        hm = homes.home(v)
        if hm:
            row["h"] = [round(hm[0], 3), round(hm[1], 3), hm[2]]
        if not pos:
            stats["none_home" if hm else "none_unplaced"] += 1
        # Cruise info: compiled schedule index (next and most recent entry).
        sc = sched.get(vid)
        if sc:
            pick = lambda e: [
                fold(e.get("title")),
                e.get("start") or "",
                e.get("end") or "",
                e.get("status") or "",
                fold(e.get("entry_kind")),
            ]
            row["sc"] = {"n": sc.get("n", 0),
                         "next": [pick(e) for e in (sc.get("next") or [])[:2]],
                         "recent": [pick(e) for e in (sc.get("recent") or [])[:2]]}
        # R2R cruises: most recent three, plus departure and arrival ports of the last ten.
        rv = r2r_vessels.get(vid)
        if rv and rv.get("cr"):
            f = rv.get("crf") or []
            crs = [dict(zip(f, c)) for c in rv["cr"]]
            crs = [c for c in crs if c.get("dep")]
            crs.sort(key=lambda c: (c.get("dep") or "", c.get("id") or ""), reverse=True)
            pname = lambda pid: fold(r2r_ports[str(pid)][0]) if pid is not None and str(pid) in r2r_ports else ""
            row["r2r"] = {"n": len(crs), "last": [[c.get("id") or "", fold(c.get("name")), c.get("dep") or "", c.get("arr") or "",
                                                  pname(c.get("dport")), pname(c.get("aport"))] for c in crs[:3]]}
            calls = {}
            for c in crs[:10]:
                for pid, day in ((c.get("aport"), c.get("arr")), (c.get("dport"), c.get("dep"))):
                    nm = pname(pid)
                    if nm and (nm not in calls or (day or "") > calls[nm]):
                        calls[nm] = day or ""
            row["pc"] = sorted(([k, d] for k, d in calls.items()), key=lambda x: x[1], reverse=True)[:6]
        links = []
        if vid in track_index and (ROOT / "api" / "v1" / "tracks" / (vid + ".geojson")).exists():
            links.append("t")
        if vid in ais_man:
            links.append("a")
        if sc:
            links.append("s")
        if links:
            row["l"] = links
        if vid in ais_man:
            row["af"] = "data/ais_tracks/" + ais_man[vid]
        if st and isinstance(st.get("r2r_url"), str) and st["r2r_url"].startswith("https://www.rvdata.us/"):
            row["r2u"] = st["r2r_url"]
        rows.append(row)

    rows.sort(key=lambda r: r["id"])
    dep_counts = {k: len((deps.get(k) or {}).get("items") or []) for k in ("gliders", "argo", "drifters", "saildrones", "buoys") if isinstance(deps.get(k), dict)}
    meta = {
        "generated_from": "data/vessels.json, data/vessel_status.json, data/ais_tracks, data/ais, data/positions.json, data/berths.json, data/ports.json, data/r2r.js, data/schedules.json",
        "note": "PROTOTYPE. Latest published simplified position per ship. Not live and not for navigation. Raw AIS is not included.",
        "latest_position_date": latest_any,
        "source_end": source_end,
        "recent_days": RECENT_DAYS,
        "status_levels": STATUS_LEVELS,
        "source_labels": SRC_LABEL,
        "counts": {
            "vessels_json_records": len(vessels),
            "platform_aliases": len(paliases),
            "directory": len(directory),
            "merged_aliases": len(aliases),
            "mapped_ships": len(mapped),
            "with_position": stats["recent"] + stats["stale"],
            "recent": stats["recent"],
            "stale": stats["stale"],
            "none_shown_at_home_port": stats["none_home"],
            "none_not_placeable": stats["none_unplaced"],
            "position_by_source": stats["by_source"],
            "recent_if_measured_per_source_end": stats["recent_per_source_end"],
            "platforms": len(platforms),
            "platforms_with_coordinates": 0,
            "uncrewed_deployments": dep_counts,
        },
    }
    return {"meta": meta, "v": rows}


def fmt_day(d: str) -> str:
    try:
        x = date.fromisoformat(d)
    except ValueError:
        return d
    return f"{x.day} {x.strftime('%b')} {x.year}"


def json_ld(obj) -> str:
    raw = json.dumps(obj, ensure_ascii=False, indent=1)
    return raw.replace("<", "\\u003c").replace("\u2013", "-").replace("\u2014", "-")


def min_toggle(btn_id, controls, expanded, label):
    """One header caret for every minimizable panel. Down while open, up while collapsed."""
    state = "true" if expanded else "false"
    return (
        f'<button type="button" class="mp-min-toggle ms-auto flex-shrink-0" id="{btn_id}" '
        f'aria-expanded="{state}" aria-controls="{controls}" aria-label="{label}">'
        '<span class="mp-min-caret" aria-hidden="true"></span></button>'
    )


def render_html(data) -> str:
    m = data["meta"]
    c = m["counts"]
    url = SITE + "/" + PAGE
    title = "Ship map · ResearchVessels.org"
    desc = (f"Ship map of {c['mapped_ships']:,} research ships: hover a marker for its name, click for details, "
            f"search by name, IMO or MMSI, and play back daily positions. Latest published position date: {fmt_day(m['latest_position_date'])}.")
    placed = [r for r in data["v"] if "p" in r]
    placed.sort(key=lambda r: (r["p"][2]), reverse=True)
    item_list = {
        "@type": "ItemList",
        "@id": url + "#ships",
        "name": "Research ships with a published position",
        "numberOfItems": len(placed),
        "itemListOrder": "https://schema.org/ItemListOrderDescending",
        "itemListElement": [
            {"@type": "ListItem", "position": i + 1, "url": SITE + "/vessels/" + r["id"] + ".html", "name": r["n"]}
            for i, r in enumerate(placed)
        ],
    }
    dataset = {
        "@type": "Dataset",
        "@id": url + "#positions",
        "name": "Latest published research ship positions (simplified)",
        "description": ("One simplified latest position per research ship, taken from the site's published simplified AIS lines "
                        "(2021 to 2025), US waters AIS (Marine Cadastre, BOEM/NOAA) and historic daily weather report positions "
                        "(2008 to 2014). Not live and not for navigation."),
        "url": url,
        "license": "https://creativecommons.org/licenses/by/4.0/",
        "creator": {"@type": "Organization", "name": "ResearchVessels.org", "url": SITE + "/"},
        "isAccessibleForFree": True,
        "temporalCoverage": "2008-01-01/" + m["latest_position_date"],
        "spatialCoverage": {"@type": "Place", "geo": {"@type": "GeoShape", "box": "-90 -180 90 180"}},
        "isPartOf": {"@type": "Dataset", "@id": SITE + "/#vessel-registry"},
        "distribution": [{"@type": "DataDownload", "encodingFormat": "application/json",
                          "contentUrl": SITE + "/data/map_prototype.json"}],
    }
    webpage = {
        "@type": "WebPage",
        "@id": url,
        "url": url,
        "name": title,
        "description": desc,
        "inLanguage": "en",
        "isPartOf": {"@type": "WebSite", "@id": SITE + "/#website", "url": SITE + "/", "name": "ResearchVessels.org"},
        "mainEntity": {"@id": url + "#ships"},
        "about": {"@id": url + "#positions"},
    }
    ld = json_ld({"@context": "https://schema.org", "@graph": [webpage, dataset, item_list]})

    e = lambda s: html.escape(fold(s), quote=True)
    rec = {"r": "Recent", "s": "Older", "n": "No position"}
    li = []
    for r in placed:
        li.append(f'<li><a href="vessels/{e(r["id"])}.html">{e(r["n"])}</a> '
                  f'<span class="text-body-secondary">{rec[r["r"]]} position, {e(fmt_day(r["p"][2]))}'
                  f'{(", IMO " + e(r["imo"])) if r.get("imo") else ""}</span></li>')
    shiplist = "\n".join(li)
    recent_lbl = f"within {m['recent_days']} days of {fmt_day(m['latest_position_date'])}"
    css_v = asset_ver(CSS_ASSET)
    js_v = asset_ver(JS_ASSET)
    ds_v = asset_ver(DS_ASSET) if DS_ASSET.exists() else "0" * 10

    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="Content-Security-Policy" content="default-src 'self'; script-src 'self' 'unsafe-inline' blob: https://unpkg.com https://cdn.jsdelivr.net https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; img-src 'self' data: blob: https://tiles.openfreemap.org https://gibs.earthdata.nasa.gov; worker-src blob:; child-src blob:; connect-src 'self' https://tiles.openfreemap.org https://gibs.earthdata.nasa.gov https://unpkg.com https://cloudflareinsights.com; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'">
<title>{e(title)}</title><link rel="canonical" href="{url}">
<meta name="description" content="{e(desc)}">
<meta property="og:type" content="website"><meta property="og:locale" content="en">
<meta property="og:title" content="{e(title)}"><meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}"><meta property="og:image" content="{SITE}/assets/hero-sharp.jpg">
<meta property="og:site_name" content="ResearchVessels.org"><meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{e(title)}"><meta name="twitter:description" content="{e(desc)}"><meta name="twitter:image" content="{SITE}/assets/hero-sharp.jpg">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml">
<script src="assets/theme.js"></script>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css" integrity="sha384-yEPZ7jP9S0QKiUQ0m3jjsO4ProIW7wvR9gXkI7JOGa2XVsw53Yke2bsdkBbjmmiX" crossorigin="anonymous">
<link rel="stylesheet" href="assets/style.css">
<link href="https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.css" rel="stylesheet" integrity="sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK" crossorigin="anonymous">
<link rel="stylesheet" href="assets/map_prototype.css?v={css_v}">
<script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js" integrity="sha384-WyOxWvTyr1QaMPfiPJSv76iReVthorl5uWlFtZPyK0IEB0hGzo9y5Bp9mYanr8Bu" crossorigin="anonymous" defer></script>
<script src="assets/app.js"></script><script src="assets/external-links.js"></script>
<script type="application/ld+json">
{ld}
</script>
</head>
<body class="d-flex flex-column min-vh-100 bg-body-tertiary">
<main id="content" class="flex-grow-1 d-flex flex-column">
<div class="mp-viewport" id="mp-viewport">
<div class="container-fluid px-2 px-md-3 pt-2">
 <div class="d-flex flex-wrap align-items-baseline gap-2">
  <h1 class="h4 mb-1">Ship map</h1>
  <p class="small text-body-secondary mb-1" id="mp-summary">{c['with_position']:,} of {c['mapped_ships']:,} ships have a published position. Newest position in the data: {e(fmt_day(m['latest_position_date']))}. Positions are archive data, not live.</p>
 </div>
 <form class="mp-search mx-auto" role="search" id="mp-search-form" autocomplete="off">
  <label class="visually-hidden" for="mp-q">Find a ship by name, vessel ID, call sign, IMO or MMSI</label>
  <div class="input-group shadow-sm">
   <span class="input-group-text" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 16 16" fill="currentColor"><path d="M11.7 10.3a6.5 6.5 0 1 0-1.4 1.4l3.6 3.6 1.4-1.4-3.6-3.6zM6.5 11a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"/></svg></span>
   <input class="form-control" id="mp-q" type="search" placeholder="Find a ship: name, vessel ID, call sign, IMO or MMSI" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="mp-results" aria-describedby="mp-q-help" disabled>
  </div>
  <p class="visually-hidden" id="mp-q-help">Type at least two characters. Use the up and down arrow keys to move through matches and Enter to open one.</p>
  <ul class="list-group mp-results shadow" id="mp-results" role="listbox" aria-label="Matching ships" hidden></ul>
 </form>
</div>
<div class="mp-stage" id="mp-stage">
<div class="mp-wrap flex-grow-1" id="mp-wrap">
 <div id="map" class="mp-map" role="region" aria-label="Map of research ship positions and cruise tracks for the selected year. Hover a marker to see the ship name; click it for details. The search box and the ship list below the map give the same information without a pointer."></div>
 <div class="mp-corner" id="mp-corner">
 <div class="mp-corner-bar">
  <button type="button" class="btn btn-sm btn-outline-secondary" id="mp-legend-toggle" aria-expanded="false" aria-controls="mp-legend-body">Legend</button>
  <button type="button" class="btn btn-sm btn-outline-secondary" id="mp-layers-toggle" aria-expanded="true" aria-controls="mp-layers-body">Layers</button>
 </div>
 <div class="card mp-legend shadow-sm small mp-min mp-shut" id="mp-legend">
  <div class="card-body p-2">
   <div class="d-flex align-items-start gap-1 mp-pop-head">
    <h2 class="h6 mb-0" id="mp-legend-title">Map legend</h2>
    {min_toggle("mp-legend-min", "mp-legend-body", False, "Expand legend panel")}
   </div>
   <div class="mp-min-body" id="mp-legend-body">
   <p class="mb-1 fw-semibold" id="mp-legend-year">Year 2026</p>
   <p class="mb-1" id="mp-legend-ships">Vessel positions are off.</p>
   <p class="mb-1" id="mp-legend-home">Ships with no position are not shown at their home port.</p>
   <ul class="list-unstyled mb-1 mt-1" id="mp-legend-list">
     <li data-ship-legend hidden data-key="r"><span class="mp-sym" data-sym="r" aria-hidden="true"></span> Recent position ({e(recent_lbl)}) <span class="text-body-secondary" data-count="r"></span></li>
     <li data-ship-legend hidden data-key="s"><span class="mp-sym" data-sym="s" aria-hidden="true"></span> Older position <span class="text-body-secondary" data-count="s"></span></li>
     <li data-ship-legend hidden data-key="n"><span class="mp-sym" data-sym="n" aria-hidden="true"></span> No position, shown at home port <span class="text-body-secondary" data-count="n"></span></li>
     <li data-ship-legend hidden><span class="mp-sym" data-sym="c" aria-hidden="true"></span> Group of ships (click to zoom in)</li>
    </ul>
   <p class="mb-1 fw-semibold" id="mp-legend-tracks-h">Tracks drawn for this year</p>
   <ul class="list-unstyled mb-1 mt-1" id="mp-legend-tracks">
     <li data-track-legend="solid"><span class="mp-line mp-line-solid" aria-hidden="true"></span> Solid recorded cruise line, click to open the ship</li>
     <li data-track-legend="join"><span class="mp-line mp-line-join" aria-hidden="true"></span> Dashed approximate connector, click to open the ship</li>
     <li data-track-legend="matched" hidden><span class="mp-line mp-line-matched" aria-hidden="true"></span> Matched cruise line, click to open the cruise</li>
     <li data-track-legend="ais" hidden><span class="mp-line mp-line-ais" aria-hidden="true"></span> Worldwide AIS day line</li>
    </ul>
   <p class="mb-1" id="mp-legend-ais">AIS dates: 9 Aug 2021 to 17 Apr 2025. <a href="data-freshness.html#ais_tracks">Coverage dates</a></p>
   <p class="mb-1" id="mp-legend-ais-jump"><button type="button" class="btn btn-sm btn-outline-secondary" id="mp-ais-year-jump" aria-label="Show worldwide AIS day lines for 2025">Show AIS day lines for 2025</button></p>
    <p class="mb-0 text-body-secondary">Registry status (Active, Listed, Unconfirmed and so on) is separate. It appears as a badge in each ship's details.</p>
   </div>
  </div>
 </div>
 <div class="card mp-layers shadow-sm mp-min mp-min-open" id="mp-layers">
  <div class="card-body p-2">
   <div class="d-flex align-items-center gap-1 mp-pop-head">
    <h2 class="h6 mb-0" id="mp-layers-title">Layers</h2>
    {min_toggle("mp-layers-min", "mp-layers-body", True, "Minimize layers panel")}
   </div>
   <div class="mp-min-body" id="mp-layers-body">
   <fieldset class="mp-fleet border-0 p-0 mb-1" id="mp-fleet">
    <legend class="form-label fw-semibold small mb-1">Fleet</legend>
    <div id="mp-fleet-list"></div>
    <p class="small text-body-secondary mb-0" id="mp-fleet-count" hidden></p>
   </fieldset>
   <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="ly-base" checked disabled><label class="form-check-label" for="ly-base">Basemap</label></div>
   <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="ly-ships"><label class="form-check-label" for="ly-ships">Vessel positions</label></div>
   <div class="ms-4 small">
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-home" disabled><label class="form-check-label" for="ly-home">Ships with no position, at home port</label></div>
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-retired" disabled><label class="form-check-label" for="ly-retired">Include retired ships</label></div>
   </div>
   <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="ly-ais" checked><label class="form-check-label" for="ly-ais">Worldwide AIS, 2021 to 2025</label></div>
   <hr class="my-1">
   <p class="small text-body-secondary mb-1">Add one at a time:</p>
   <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="ly-depth"><label class="form-check-label" for="ly-depth">Ocean depth (GEBCO_2026)</label></div>
   <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="ly-tracks" checked><label class="form-check-label" for="ly-tracks">Cruise tracks (R2R / NCEI)</label></div>
   <div class="mp-datasets-launch"><button type="button" class="btn btn-sm btn-outline-secondary" id="mp-datasets" aria-expanded="false" aria-controls="mp-dataset-panel" hidden>Datasets</button>
   <div id="mp-dataset-panel" class="mp-dataset-panel" hidden></div></div>
   <div class="form-check form-switch"><input class="form-check-input" type="checkbox" role="switch" id="ly-plat"><label class="form-check-label" for="ly-plat">Uncrewed platforms</label></div>
   <div class="ms-4 small" id="ly-plat-types">
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-gl" checked disabled><label class="form-check-label" for="ly-gl">Gliders</label></div>
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-ar" disabled><label class="form-check-label" for="ly-ar">Argo floats</label></div>
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-dr" disabled><label class="form-check-label" for="ly-dr">Surface drifters</label></div>
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-sd" disabled><label class="form-check-label" for="ly-sd">Saildrone (NOAA missions)</label></div>
    <div class="form-check"><input class="form-check-input" type="checkbox" id="ly-bu" disabled><label class="form-check-label" for="ly-bu">Offshore buoys (NDBC)</label></div>
   </div>
   <div class="small mt-1" id="mp-plat-credit" hidden></div>
   <p class="small text-body-secondary mb-0 mt-1" id="mp-layer-status" aria-live="polite"></p>
   </div>
  </div>
 </div>
 </div>
 <aside class="mp-panel shadow mp-min" id="mp-panel" aria-labelledby="mp-panel-title" hidden tabindex="-1">
  <div class="mp-panel-head d-flex align-items-start gap-2 p-3 border-bottom">
   <h2 class="h5 mb-0 flex-grow-1" id="mp-panel-title" tabindex="-1">Details</h2>
   {min_toggle("mp-panel-min", "mp-panel-body", False, "Expand details panel")}
   <button type="button" class="mp-panel-x flex-shrink-0" id="mp-panel-x" aria-label="Close details" hidden><span aria-hidden="true">&times;</span></button>
  </div>
  <div class="mp-panel-body mp-min-body p-3" id="mp-panel-body"></div>
 </aside>
 <div class="mp-tip" id="mp-tip" role="tooltip" hidden></div>
 <div class="mp-box" id="mp-box" hidden></div>
</div>
<div class="mp-dock" id="mp-dock">
 <div class="rv-map-year" id="map-year" role="group" aria-label="Year">
  <button type="button" class="rv-map-year-btn" id="map-year-prev" aria-label="Previous year"><span class="rv-map-year-arrow rv-map-year-arrow-prev" aria-hidden="true"></span></button>
  <span class="rv-map-year-readout" id="map-year-readout" aria-live="polite">
   <span id="map-year-value">2026</span>
   <span id="map-year-note" class="rv-map-year-note"></span>
  </span>
  <button type="button" class="rv-map-year-btn" id="map-year-next" aria-label="Next year"><span class="rv-map-year-arrow rv-map-year-arrow-next" aria-hidden="true"></span></button>
 </div>
 <div class="mp-dock-toggles">
 <div class="mp-tools shadow-sm" id="mp-tools">
  <button type="button" class="btn btn-sm btn-outline-secondary mp-tools-toggle" id="mp-tools-toggle" aria-expanded="false" aria-controls="mp-tools-body">Map tools</button>
  <div id="mp-tools-body" class="mp-tools-body">
   <div class="btn-group-vertical" role="group" aria-label="Area">
   <button type="button" class="btn btn-light btn-sm" id="mp-draw" aria-pressed="false">Draw an area</button>
   <button type="button" class="btn btn-light btn-sm" id="mp-latlon" aria-expanded="false" aria-controls="mp-box-form">Enter Lat/Lon</button>
   </div>
   <div class="btn-group-vertical" role="group" aria-label="Map tools">
   <button type="button" class="btn btn-light btn-sm" id="mp-globe" aria-pressed="false">Globe view</button>
   <button type="button" class="btn btn-light btn-sm" id="mp-spin" aria-pressed="false">Spin globe</button>
   <button type="button" class="btn btn-light btn-sm" id="mp-reset">Reset view</button>
   </div>
   <form id="mp-box-form" class="mp-box-form mp-min mp-min-open" aria-labelledby="mp-box-h" hidden>
    <div class="d-flex align-items-start gap-1 mb-1 mp-pop-head">
     <p class="small fw-semibold mb-0 flex-grow-1" id="mp-box-h">Cruise tracks in a box</p>
     {min_toggle("mp-box-min", "mp-box-fields", True, "Minimize area panel")}
    </div>
    <div class="mp-min-body" id="mp-box-fields">
    <div class="row g-1">
     <div class="col-6"><label class="form-label" for="mp-box-n">North</label><input class="form-control form-control-sm" id="mp-box-n" name="north" type="text" inputmode="decimal" autocomplete="off" aria-describedby="mp-box-help"></div>
     <div class="col-6"><label class="form-label" for="mp-box-s">South</label><input class="form-control form-control-sm" id="mp-box-s" name="south" type="text" inputmode="decimal" autocomplete="off" aria-describedby="mp-box-help"></div>
     <div class="col-6"><label class="form-label" for="mp-box-e">East</label><input class="form-control form-control-sm" id="mp-box-e" name="east" type="text" inputmode="decimal" autocomplete="off" aria-describedby="mp-box-help"></div>
     <div class="col-6"><label class="form-label" for="mp-box-w">West</label><input class="form-control form-control-sm" id="mp-box-w" name="west" type="text" inputmode="decimal" autocomplete="off" aria-describedby="mp-box-help"></div>
    </div>
    <p class="small text-body-secondary mb-1" id="mp-box-help">Decimal degrees. A box that crosses the date line has West greater than East.</p>
    <div class="d-flex gap-1">
     <button type="submit" class="btn btn-primary btn-sm" id="mp-box-go">Show tracks</button>
     <button type="button" class="btn btn-outline-secondary btn-sm" id="mp-box-clear">Clear</button>
    </div>
    <p class="small mb-0 mt-1" id="mp-box-msg" role="status"></p>
    </div>
   </form>
  </div>
 </div>
 </div>
</div>
<div class="mp-active small" id="mp-active" aria-live="polite"><span class="fw-semibold">Showing:</span> <span id="mp-active-list">Basemap, AIS on, outside coverage, Cruise tracks</span><div id="mp-dataset-chips" class="mp-dataset-chips"></div><div id="mp-dataset-status" class="mp-dataset-status"></div></div>
</div>
<div class="mp-play border-top bg-body px-2 px-md-3 py-2" id="mp-play" role="group" aria-labelledby="mp-play-h">
 <div class="d-flex flex-wrap align-items-center gap-2">
  <h2 class="h6 mb-0" id="mp-play-h">Daily positions</h2>
  <button type="button" class="btn btn-primary btn-sm" id="pb-play" aria-pressed="false" disabled>Play</button>
  <label class="visually-hidden" for="pb-day">Day</label>
  <input class="form-range flex-grow-1 mp-range" type="range" id="pb-day" min="0" max="0" value="0" step="1" aria-describedby="pb-help" disabled>
  <span class="fw-semibold small mp-date" id="pb-label" aria-live="polite">Latest positions</span>
  <label class="small mb-0" for="pb-speed">Speed</label>
  <select class="form-select form-select-sm w-auto" id="pb-speed" disabled>
   <option value="1">1 day per second</option><option value="3">3 days per second</option><option value="7" selected>1 week per second</option><option value="30">1 month per second</option>
  </select>
  <label class="small mb-0" for="pb-date">Jump to date</label>
  <input class="form-control form-control-sm w-auto" type="date" id="pb-date" disabled>
  <button type="button" class="btn btn-outline-secondary btn-sm" id="pb-go" disabled>Go</button>
  <button type="button" class="btn btn-outline-secondary btn-sm" id="pb-exit" disabled>Back to latest positions</button>
 </div>
 <p class="small text-body-secondary mb-0" id="pb-help">Daily positions follow the year selected above, for the ships in the worldwide AIS set. All years uses 9 Aug 2021 to 17 Apr 2025. A year outside that range has no daily positions. Left and right arrow keys step one day. Shift with an arrow steps 30 days. Home and End jump to the first and last day of the selected range.</p>
</div>
</div>
<div class="container-fluid px-2 px-md-3 py-3">
 <details class="card" id="mp-list"><summary class="card-header">All {len(placed):,} ships with a published position (newest first)</summary>
  <div class="card-body"><ul class="mp-shiplist small mb-0">
{shiplist}
  </ul></div></details>
 <p class="small text-body-secondary mt-2 mb-0">Sources: simplified AIS position data (2021 to 2025); US waters AIS from Marine Cadastre (BOEM/NOAA, public domain); historic daily weather report positions (2008 to 2014); home ports from curated berths and the World Port Index (NGA); cruise ports from R2R (CC0). Basemap imagery: <a href="https://nasa-gibs.github.io/gibs-api-docs/" target="_blank" rel="noopener">NASA Blue Marble / GIBS</a>. Place names and borders: <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a>, <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a>, <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>. Not for navigation. Download: <a href="data/map_prototype.json">data/map_prototype.json</a>.</p>
</div>
<noscript><div class="container"><p>The interactive map needs JavaScript. The list above links every ship with a published position.</p></div></noscript>
</main>
<script src="https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js" integrity="sha384-nXMl9YiLoSG5KBPTFgvxVuIqQQcqIvo0bFrvoEaGJC6r7IibIzF1S36Zbf/sKBtL" crossorigin="anonymous"></script>
<script src="data/jasadcp_tracks/ties.js"></script>
<script src="assets/jasadcp_tracks.js"></script>
<script src="data/sources/cchdo_links.js"></script>
<script src="assets/cchdo_links.js"></script>
<script src="data/fleet_memberships.js"></script>
<script src="assets/cruise_records.js"></script>
<script src="data/vessel_extra.js"></script>
<script type="application/json" id="mp-ds-asset">{{"href":"assets/map_dataset_filters.js?v={ds_v}"}}</script>
<script src="assets/map_prototype.js?v={js_v}"></script>
<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{{"token": "b7f10efd09864c59bd0b72598efd9e74"}}'></script></body></html>
"""


def self_test() -> int:
    fails = []
    def check(name, cond):
        if not cond:
            fails.append(name)
    check("fold dashes", fold("a \u2013 b \u2014 c") == "a - b - c")
    check("status legacy active", norm_status("active") == "Unconfirmed")
    check("status out of service", norm_status("out of service") == "Retired")
    check("status reviewed kept", norm_status("Listed") == "Listed")
    check("days", days_between("2025-12-24", "2025-12-31") == 7)
    check("last coord multiline", last_coord({"type": "MultiLineString", "coordinates": [[[0, 0], [1, 1]], [[2, 2], [3, 3]]]}) == [3, 3])
    check("bad point", not ok_pt(200, 0))
    tiny = {"meta": {"latest_position_date": "2025-12-31", "recent_days": 7, "counts": {"with_position": 1, "mapped_ships": 1}},
            "v": [{"id": "MV-9999", "n": "Evil </script><b>x</b> \u2014 ship", "r": "r", "p": [1, 2, "2025-12-30", "u"], "imo": "1234567"}]}
    page = render_html(tiny)
    check("no raw script break in list", "</script><b>" not in page)
    check("json-ld escapes <", "\\u003c/script" in page)
    check("no em or en dash", "\u2014" not in page and "\u2013" not in page)
    check("home first nav not overridden", 'id="mainNav"' not in page)
    check("page url is /map.html", "https://researchvessels.org/map.html" in page and "map_prototype.html" not in page)
    check("position download stays data/map_prototype.json", "/data/map_prototype.json" in page)
    check("year arrows and default track layers", 'id="map-year-prev"' in page and 'aria-label="Previous year"' in page and 'aria-label="Next year"' in page and 'id="ly-tracks" checked' in page and 'id="ly-ais" checked' in page)
    check("layers panel starts open beside the legend button", 'id="mp-corner"' in page and 'id="mp-layers-toggle" aria-expanded="true" aria-controls="mp-layers-body"' in page and 'class="card mp-layers shadow-sm mp-min mp-min-open" id="mp-layers"' in page and 'id="mp-legend-toggle" aria-expanded="false"' in page and 'class="card mp-legend shadow-sm small mp-min mp-shut" id="mp-legend"' in page and 'input-group-lg' not in page and 'form-control-lg' not in page and 'id="mp-layer-status"' in page)
    check("panels share one minimize caret", page.count('class="mp-min-caret"') == 4 and 'id="mp-layers-min" aria-expanded="true" aria-controls="mp-layers-body" aria-label="Minimize layers panel"' in page and 'id="mp-legend-min" aria-expanded="false" aria-controls="mp-legend-body" aria-label="Expand legend panel"' in page and 'id="mp-panel-min" aria-expanded="false" aria-controls="mp-panel-body" aria-label="Expand details panel"' in page and 'id="mp-box-min" aria-expanded="true" aria-controls="mp-box-fields" aria-label="Minimize area panel"' in page and 'Close layers' not in page and 'Close legend' not in page and 'Close coordinates' not in page)
    check("ship details keep a close button", 'id="mp-panel-x" aria-label="Close details" hidden' in page)
    check("fleet picker sits in the layers panel", page.count('id="mp-fleet"') == 1 and 'id="mp-fleet-list"' in page and 'id="mp-fleet-count"' in page and 'data/fleet_memberships.js' in page)
    check("cchdo cruise links load on the map", 'src="data/sources/cchdo_links.js"' in page and 'src="assets/cchdo_links.js"' in page)
    check("merged vessel aliases load on the map", 'src="data/vessel_extra.js"' in page)
    check("playback help follows the selected year", "follow the year selected above" in page and "no daily positions" in page)
    check("area box fields", 'id="mp-box-n"' in page and 'id="mp-box-s"' in page and 'id="mp-box-e"' in page and 'id="mp-box-w"' in page and "West greater than East" in page and 'id="mp-tools-body"' in page and 'id="mp-latlon"' in page and 'aria-controls="mp-box-form"' in page and "Enter Lat/Lon" in page and 'id="mp-box-form" class="mp-box-form mp-min mp-min-open" aria-labelledby="mp-box-h" hidden' in page and 'id="mp-box-fields"' in page)
    check("argo checkbox starts unchecked", 'id="ly-ar"' in page and 'id="ly-ar" checked' not in page)
    check("surface drifters checkbox starts unchecked", 'id="ly-dr"' in page and 'id="ly-dr" checked' not in page and 'id="ly-dr" disabled' in page)
    check("saildrone checkbox starts unchecked", 'id="ly-sd"' in page and 'id="ly-sd" checked' not in page and 'id="ly-sd" disabled' in page)
    check("offshore buoy checkbox starts unchecked", 'id="ly-bu"' in page and 'id="ly-bu" checked' not in page and 'id="ly-bu" disabled' in page)
    check("uncrewed credit host stays hidden until the layer is on", 'id="mp-plat-credit" hidden' in page)
    check("uncrewed platforms start off", 'id="ly-plat"' in page and 'id="ly-plat" checked' not in page)
    tracks_at = page.find('id="ly-tracks"')
    ds_at = page.find('id="mp-datasets"')
    plat_at = page.find('id="ly-plat"')
    check("datasets launcher sits below cruise tracks and above uncrewed platforms", tracks_at != -1 and ds_at != -1 and plat_at != -1 and tracks_at < ds_at < plat_at)
    check("datasets launcher starts hidden", 'id="mp-datasets"' in page and 'id="mp-datasets" aria-expanded="false" aria-controls="mp-dataset-panel" hidden' in page)
    check("dataset chips and status sit beside the showing list", 'id="mp-active-list"' in page and 'id="mp-dataset-chips"' in page and 'id="mp-dataset-status"' in page and page.find('id="mp-active-list"') < page.find('id="mp-dataset-chips"') < page.find('id="mp-dataset-status"'))
    check("dataset chooser is not the details panel", 'id="mp-dataset-panel"' in page and 'id="mp-panel"' in page)
    check("no facet data in the html", "fleet_dataset_facets" not in page)
    ds_v = asset_ver(DS_ASSET)
    ds_href = f'assets/map_dataset_filters.js?v={ds_v}'
    check("deferred dataset module hash is recorded", ds_href in page and page.count("map_dataset_filters.js?v=") == 1)
    disk_page = HTML_OUT.read_text(encoding="utf-8")
    check("map.html deferred dataset hash matches the file", ds_href in disk_page)
    if FLEET_FACETS.exists():
        facet = json.loads(FLEET_FACETS.read_text(encoding="utf-8"))
        check("fleet facet release matches the summary directory", facet.get("release") == "e62b51c0ea58dbb8" and FLEET_FACETS.parent.name == "e62b51c0ea58dbb8")
        check("cruise records release matches the fleet file", "e62b51c0ea58dbb8" in (ROOT / "assets" / "cruise_records.js").read_text(encoding="utf-8"))
    check("vessel positions start off", 'id="ly-ships" checked' not in page and 'id="mp-legend-ships"' in page and "Vessel positions are off." in page and 'id="mp-active-list">Basemap, AIS on, outside coverage, Cruise tracks' in page)
    check("legend names the active year and the tracks drawn", 'id="mp-legend-title">Map legend' in page and 'id="mp-legend-year">Year 2026' in page and 'data-track-legend="solid"' in page and "Solid recorded cruise line" in page and 'data-track-legend="join"' in page and "Dashed approximate connector" in page and 'data-track-legend="ais"' in page and "Worldwide AIS day line" in page and 'href="data-freshness.html#ais_tracks"' in page and 'id="mp-ais-year-jump"' in page and "Registry status (Active, Listed, Unconfirmed and so on) is separate." in page)
    check("home port markers start off", 'id="ly-home" checked' not in page and 'id="ly-home" disabled' in page and 'id="mp-legend-home"' in page and "not shown at their home port" in page)
    check("beacon before body end", page.rstrip().endswith("</script></body></html>"))
    js_v = asset_ver(JS_ASSET)
    css_v = asset_ver(CSS_ASSET)
    js_url = f'src="assets/map_prototype.js?v={js_v}"'
    css_url = f'href="assets/map_prototype.css?v={css_v}"'
    check("asset ver is 10 hex", re.fullmatch(r"[0-9a-f]{10}", js_v) is not None and re.fullmatch(r"[0-9a-f]{10}", css_v) is not None)
    check("asset ver follows file bytes", hashlib.sha256(b"").hexdigest()[:10] == "e3b0c44298")
    check("rendered page js hash", js_url in page and page.count("assets/map_prototype.js?v=") == 1)
    check("rendered page css hash", css_url in page and page.count("assets/map_prototype.css?v=") == 1)
    check("json download link stays unversioned", 'href="data/map_prototype.json"' in page and "map_prototype.json?" not in page)
    disk = HTML_OUT.read_text(encoding="utf-8")
    check("map.html js url carries the current file hash", js_url in disk)
    check("map.html css url carries the current file hash", css_url in disk)
    bogus = "0" * 10 if js_v != "0" * 10 else "1" * 10
    check("a stale js query is not a fresh page", page.replace(js_url, f'src="assets/map_prototype.js?v={bogus}"', 1) != page)
    data = build()
    ae = next((r for r in data["v"] if r.get("id") == "MV-0110"), None)
    ae_sc = (ae or {}).get("sc") or {}
    ae_rows = (ae_sc.get("next") or []) + (ae_sc.get("recent") or [])
    check(
        "Atlantic Explorer schedule pointers include entry kind",
        bool(ae_rows)
        and all(isinstance(e, list) and len(e) >= 5 and (e[0] or e[4]) for e in ae_rows),
    )
    c = data["meta"]["counts"]
    check("directory count is vessels minus platform aliases", c["directory"] == c["vessels_json_records"] - c["platform_aliases"])
    check("every row has a valid recency", all(r["r"] in ("r", "s", "n") for r in data["v"]))
    check("no row without a position is marked recent or stale", all(("p" in r) == (r["r"] != "n") for r in data["v"]))
    check("every position uses a known published source", all(r["p"][3] in SRC_LABEL for r in data["v"] if "p" in r))
    pos_days = [r["p"][2] for r in data["v"] if "p" in r]
    latest = data["meta"]["latest_position_date"]
    check("newest position date is the latest published fix", bool(pos_days) and latest == max(pos_days) == max(data["meta"]["source_end"].values()))
    real = render_html(data)
    check("page states the computed newest position date", f"Newest position in the data: {fmt_day(latest)}" in real and f"within {data['meta']['recent_days']} days of {fmt_day(latest)}" in real)
    print("build_map_prototype self-test:", "OK" if not fails else "FAILED: " + ", ".join(fails))
    return 1 if fails else 0


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    ap.add_argument("--stats", action="store_true")
    ap.add_argument("--self-test", action="store_true")
    a = ap.parse_args(argv)
    if a.self_test:
        return self_test()
    data = build()
    if a.stats:
        print(json.dumps(data["meta"], indent=1))
        return 0
    js = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    js = js.replace("\u2013", "-").replace("\u2014", "-")
    page = render_html(data)
    for ch in ("\u2013", "\u2014"):
        assert ch not in page and ch not in js, "dash found"
    if a.check:
        bad = [p.name for p, t in ((DATA_OUT, js), (HTML_OUT, page)) if not p.exists() or p.read_text(encoding="utf-8") != t]
        if bad:
            print("would change:", ", ".join(bad))
            return 1
        print("up to date")
        return 0
    DATA_OUT.write_text(js, encoding="utf-8")
    HTML_OUT.write_text(page, encoding="utf-8")
    print(f"wrote {DATA_OUT.relative_to(ROOT)} ({len(js):,} bytes) and {HTML_OUT.relative_to(ROOT)} ({len(page):,} bytes)")
    print(json.dumps(data["meta"]["counts"], indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
