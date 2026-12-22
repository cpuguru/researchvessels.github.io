#!/usr/bin/env python3
"""Write data-freshness.html from committed data-file metadata.

Reads generated, retrieved, updated, and similar fields, plus coverage notes
already stored in data/ files. Does not invent dates, counts, or sources.

    python3 tools/build_data_freshness.py
    python3 tools/build_data_freshness.py --check
    python3 tools/build_data_freshness.py --self-test

--check rebuilds the page in memory and exits non-zero when the committed
HTML or the sitemap entry would change. Stdlib only. Not a CI step.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGE_NAME = "data-freshness.html"
PAGE_PATH = ROOT / PAGE_NAME
SITEMAP_PATH = ROOT / "sitemap.xml"
SITE = "https://researchvessels.org"
PAGE_URL = SITE + "/" + PAGE_NAME

# SHA-256 of lowercase words that must not appear. The words themselves are not stored.
FORBIDDEN_HASHES = {
    "8aa27f40201f446bbbc28266c61fc3ada12522422ef34f51ce733bd65960cf54",
    "bccba6a7c818a6d0c31a71542312dc7816cbf799d5e185b4ce9a96ec833ce6f7",
    "4e541aceede37c32519ea5177dd6f3c562a2408073f6038ffda9be09e121aac4",
    "9e08b457f4d95a6ac558cf1a3fae6d4ad46fcd8a2f10ce13c32fda042cd5845a",
    "45a4148ff1628ee7d2ca96d451ea70a86f8e3706d561266e7c14748685f942e9",
    "9bc0dd34691d17fa9ee26006712eb3acffa645cca675b0a67754fa3cd5fc722e",
    "0bb52a44f3f30f7ef78363829103e2e9d7f93f9e4e3ecb1a9814937dba1d013b",
    "93c6715134f201b699f443cf8c3a485143b1ee7aec20d6945c538a7ccb05eda7",
    "8420d30b644564f4d7bff4a9d5ce2fa7c10cd07b1e0149b75c5b55fce1181b25",
}

CSP = (
    "default-src 'self'; script-src 'self' blob: "
    "https://unpkg.com https://cdn.jsdelivr.net https://static.cloudflareinsights.com; "
    "style-src 'self' 'unsafe-inline' https://unpkg.com https://cdn.jsdelivr.net; "
    "img-src 'self' data: blob: https://tiles.openfreemap.org; worker-src blob:; "
    "child-src blob:; connect-src 'self' https://tiles.openfreemap.org "
    "https://unpkg.com https://cloudflareinsights.com; font-src 'self'; "
    "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)
BOOT_CSS = "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css"
BOOT_CSS_SRI = "sha384-yEPZ7jP9S0QKiUQ0m3jjsO4ProIW7wvR9gXkI7JOGa2XVsw53Yke2bsdkBbjmmiX"
BOOT_JS = "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js"
BOOT_JS_SRI = "sha384-WyOxWvTyr1QaMPfiPJSv76iReVthorl5uWlFtZPyK0IEB0hGzo9y5Bp9mYanr8Bu"
BEACON = (
    '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" '
    "data-cf-beacon='{\"token\": \"b7f10efd09864c59bd0b72598efd9e74\"}'></script>"
)
ISO_DAY = re.compile(r"^(\d{4}-\d{2}-\d{2})")
TRACK_FILE = re.compile(r"^tracks_MV-\d{4}\.js$")
WORLDWIDE_AIS_NAME = "the 2021-2025 worldwide AIS set"
NOT_STORED = "Not stored in this file"

# Rows the page must include, in display order.
ROW_IDS = (
    "vessels",
    "vessel_status",
    "platforms",
    "institutions",
    "cruises",
    "schedules",
    "matched",
    "tracks",
    "ais",
    "ais_tracks",
)


def fold_dashes(text: str) -> str:
    return text.replace("\u2014", "-").replace("\u2013", "-")


def esc(value) -> str:
    if value is None:
        return ""
    text = fold_dashes(str(value))
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def iso_day(value) -> str:
    if value is None:
        return ""
    match = ISO_DAY.match(str(value).strip())
    return match.group(1) if match else ""


def comma(n: int) -> str:
    return format(n, ",")


def span(start: str, end: str) -> str:
    a, b = str(start or ""), str(end or "")
    if a and b:
        return a + " to " + b
    return a or b


def forbidden_words(text: str) -> list[str]:
    found = []
    for word in re.findall(r"[A-Za-z]+", text):
        digest = hashlib.sha256(word.lower().encode("utf-8")).hexdigest()
        if digest in FORBIDDEN_HASHES:
            found.append(word)
    return found


def ext_a(href: str, label: str) -> str:
    return f'<a href="{esc(href)}" target="_blank" rel="noopener">{esc(label)}</a>'


def int_a(href: str, label: str) -> str:
    return f'<a href="{esc(href)}">{esc(label)}</a>'


def code_files(paths: list[str]) -> str:
    return ", ".join(f"<code>{esc(p)}</code>" for p in paths)


def compiled_html(row: dict) -> str:
    """Cruise track rows keep the date span visible and collapse per-file timestamps."""
    text = esc(row.get("compiled") or "")
    if row.get("id") != "tracks":
        return text
    items = list(row.get("compiled_files") or [])
    if not items:
        return text
    n = len(items)
    listing = "; ".join(esc(name) + " " + esc(day) for name, day in items)
    return (
        text
        + ' <details class="mt-2">'
        + "<summary>"
        + esc("Show all " + str(n) + " cruise track file dates")
        + "</summary>"
        + '<p class="mb-0 mt-2">'
        + listing
        + "</p>"
        + "</details>"
    )


def covers_html(row: dict) -> str:
    intro = row["covers"]
    if row.get("id") != "tracks":
        return intro
    items = row.get("track_sources") or []
    if not items:
        return intro
    notes = "; ".join(esc(vid) + " (" + esc(label) + ")" for vid, label in items)
    return (
        intro + ' <details class="mt-2"><summary>'
        + esc(f"Show all {len(items)} cruise track sources")
        + '</summary><p class="mb-0 mt-2">Ships in this index: '
        + notes + '.</p></details>'
    )


def files_html(row: dict) -> str:
    """Cruise track rows keep the index visible and collapse the per-ship file list."""
    paths = list(row.get("files") or [])
    if row.get("id") != "tracks":
        return code_files(paths)
    index_paths = [p for p in paths if not Path(p).name.startswith("tracks_MV-")]
    track_paths = [p for p in paths if Path(p).name.startswith("tracks_MV-")]
    parts = []
    if index_paths:
        parts.append(code_files(index_paths))
    if track_paths:
        n = len(track_paths)
        summary = "Show all " + str(n) + " cruise track files"
        parts.append(
            '<details class="mt-2">'
            "<summary>" + esc(summary) + "</summary>"
            '<p class="mb-0 mt-2">' + code_files(track_paths) + "</p>"
            "</details>"
        )
    if len(parts) == 2:
        return parts[0] + ". " + parts[1]
    return "".join(parts)


def drop_draft_label(sentence: str) -> str:
    """Public covers text omits a leading all-caps DRAFT label. Schema strings stay."""
    if not sentence.startswith("DRAFT "):
        return sentence
    text = sentence[6:]
    if text[:1].islower():
        text = text[0].upper() + text[1:]
    return text


def first_sentence(note: str) -> str:
    """First sentence, without splitting on initials such as U.S."""
    text = fold_dashes(str(note or "")).strip()
    if not text:
        return ""
    for i, ch in enumerate(text):
        if ch != ".":
            continue
        nxt = text[i + 1] if i + 1 < len(text) else ""
        if nxt and nxt not in " \n":
            continue
        prev = text[i - 1] if i else ""
        prev2 = text[i - 2] if i >= 2 else ""
        if prev.isalpha() and prev.isupper() and (i < 2 or prev2 in " ."):
            continue
        return text[: i + 1]
    return text if text.endswith(".") else text + "."


def cruise_start_years(cruises_obj: dict) -> tuple[int, int, int, int]:
    fields = list(cruises_obj.get("fields") or [])
    start_i = fields.index("start") if "start" in fields else 0
    ships = cruises_obj.get("cruises") or {}
    years = []
    rows = 0
    for recs in ships.values():
        for row in recs or []:
            rows += 1
            start = row[start_i] if isinstance(row, list) and len(row) > start_i else None
            day = iso_day(start)
            if day:
                years.append(int(day[:4]))
    if not years:
        raise ValueError("cruises.json has no start dates")
    return min(years), max(years), rows, len(ships)


def ais_index_span(idx: dict) -> tuple[str, str, int, int]:
    years = idx.get("years") or {}
    firsts = []
    lasts = []
    files = 0
    vessels = set()
    for rows in years.values():
        for row in rows or []:
            files += 1
            vid = row.get("vessel_id")
            if vid:
                vessels.add(vid)
            d0 = iso_day(row.get("first_utc"))
            d1 = iso_day(row.get("last_utc"))
            if d0:
                firsts.append(d0)
            if d1:
                lasts.append(d1)
    if not firsts or not lasts:
        raise ValueError("data/ais/index.json has no first_utc/last_utc")
    return min(firsts), max(lasts), files, len(vessels)


def track_headers(root: Path) -> dict[str, dict[str, str]]:
    out = {}
    for path in sorted((root / "data").glob("tracks_MV-*.js")):
        if not TRACK_FILE.match(path.name):
            continue
        head = path.read_text(encoding="utf-8")[:4000]
        rec = {}
        gen = re.search(r'"generated"\s*:\s*"([^"]+)"', head)
        src = re.search(r'"source"\s*:\s*"([^"]+)"', head)
        if gen:
            rec["generated"] = iso_day(gen.group(1)) or gen.group(1)
        if src:
            rec["source"] = fold_dashes(src.group(1))
        if rec:
            out[path.name] = rec
    return out


def collect(root: Path) -> list[dict]:
    vessels = load_json(root / "data" / "vessels.json")
    status = load_json(root / "data" / "vessel_status.json")
    platforms = load_json(root / "data" / "platforms.json")
    institutions = load_json(root / "data" / "institutions.json")
    cruises_obj = load_json(root / "data" / "cruises.json")
    schedules = load_json(root / "data" / "schedules.json")
    cruise_index = load_json(root / "data" / "cruise_index.json")
    cruise_lines = load_json(root / "data" / "cruise_lines.json")
    track_index = load_json(root / "data" / "track_index.json")
    ais_index = load_json(root / "data" / "ais" / "index.json")
    ais_manifest = load_json(root / "data" / "ais_tracks" / "manifest.json")
    ais_readme = (root / "data" / "ais_tracks" / "README.md").read_text(encoding="utf-8")
    if "AIS position data" not in ais_readme:
        raise ValueError("data/ais_tracks/README.md must name AIS position data")

    n_vessels = len(vessels) if isinstance(vessels, list) else 0
    n_status = len(status.get("vessels") or {})
    n_platforms = len(platforms.get("platforms") or [])
    n_institutions = len(institutions.get("institutions") or [])
    y0, y1, n_cruise_rows, n_cruise_ships = cruise_start_years(cruises_obj)
    cruise_source = fold_dashes(str(cruises_obj.get("source") or ""))
    sched_years = [str(y.get("year") or "") for y in (schedules.get("years") or []) if y.get("year")]
    sched_retrieved = [iso_day(s.get("retrieved")) for s in (schedules.get("sources") or [])]
    sched_retrieved = [d for d in sched_retrieved if d]
    sched_counts = schedules.get("counts") or {}
    ci_meta = cruise_index.get("meta") or {}
    ci_period = ci_meta.get("period") or {}
    ci_method = fold_dashes(str(ci_meta.get("method_note") or ""))
    n_matched = len(cruise_index.get("cruises") or [])
    n_lines = len(cruise_lines.get("features") or [])
    tracks = track_index.get("tracks") or {}
    track_heads = track_headers(root)
    track_gen = {name: rec["generated"] for name, rec in track_heads.items() if rec.get("generated")}
    okeanos_src = (track_heads.get("tracks_MV-0751.js") or {}).get("source") or ""
    ais_years = sorted(str(y) for y in (ais_index.get("years") or {}))
    ais_first, ais_last, ais_files, ais_vessels = ais_index_span(ais_index)
    feed = ais_manifest.get("feed_coverage") or {}
    totals = ais_manifest.get("totals") or {}
    processing = ais_manifest.get("processing") or {}
    cadence = fold_dashes(str(processing.get("cadence_note") or ""))
    ww_first = iso_day(feed.get("first_hour"))
    ww_last = iso_day(feed.get("last_hour"))
    ror_note = re.search(
        r"ROR ids were looked up on ror\.org on \d{4}-\d{2}-\d{2}",
        str(institutions.get("note") or ""),
    )
    ror_range = ror_note.group(0) + " (from the file note)" if ror_note else "Not a dated time series"
    okeanos_range = (
        "Per-file source notes. MV-0751 source field: " + okeanos_src
        if okeanos_src
        else "Per-file source notes"
    )
    track_sources = [(vid, str((rec or {}).get("label") or "")) for vid, rec in tracks.items()]
    track_days = sorted({day for day in track_gen.values() if day})
    if not track_days:
        track_span = "unset"
    elif track_days[0] == track_days[-1]:
        track_span = track_days[0]
    else:
        track_span = track_days[0] + " to " + track_days[-1]
    track_compiled = (
        "track_index.json generated "
        + (iso_day(track_index.get("generated")) or "unset")
        + ". Per-file generated dates: "
        + track_span
        + "."
    )
    track_compiled_files = sorted(track_gen.items())

    rows = [
        {
            "id": "vessels",
            "title": "Vessel registry",
            "page": "vessels.html",
            "page_label": "Vessel directory",
            "files": ["data/vessels.json"],
            "covers": (
                "Ship records shown in the vessel directory. "
                + esc(comma(n_vessels))
                + " records in the committed file. "
                "About describes this as the master vessel list (2026), merged from the "
                "legacy researchvessels.org database, GMSO, and Wikipedia/Wikidata. "
                "The JSON file is a bare array, so it has no generated field. "
                "The matching data/vessels.js header states the CC BY 4.0 license. "
                "As of 2026-12-11, status on each record is the reviewed ship status "
                "(Active, Listed, Probable, Dormant, Unconfirmed, Under Construction, or Retired). "
                "legacy_status keeps the previous public value (active, out of service, under construction, or null). "
                "status_date and status_source are copied from the vessel status overlay."
            ),
            "date_range": "Not a dated time series",
            "compiled": NOT_STORED,
            "compiled_iso": "",
        },
        {
            "id": "vessel_status",
            "title": "Vessel status overlay",
            "page": "vessels.html",
            "page_label": "Vessel directory",
            "files": ["data/vessel_status.json"],
            "covers": (
                esc(first_sentence(status.get("note")))
                + " "
                + esc(comma(n_status))
                + " overlay entries. The same reviewed status is copied onto data/vessels.json. "
                "This file is also published at /api/v1/vessel_status.json."
            ).strip(),
            "date_range": "Status check dates vary by ship",
            "compiled": iso_day(status.get("generated")) or NOT_STORED,
            "compiled_iso": iso_day(status.get("generated")),
        },
        {
            "id": "platforms",
            "title": "Platforms",
            "page": "platforms.html",
            "page_label": "Platforms",
            "files": ["data/platforms.json"],
            "covers": (
                esc(drop_draft_label(first_sentence(platforms.get("note"))))
                + " "
                + esc(comma(n_platforms))
                + " platform records. Schema "
                + esc(str(platforms.get("schema_version") or ""))
                + "."
            ).strip(),
            "date_range": "Not a dated time series",
            "compiled": iso_day(platforms.get("generated")) or NOT_STORED,
            "compiled_iso": iso_day(platforms.get("generated")),
        },
        {
            "id": "institutions",
            "title": "Institutions",
            "page": "institutions.html",
            "page_label": "Institutions",
            "files": ["data/institutions.json"],
            "covers": (
                esc(drop_draft_label(first_sentence(institutions.get("note"))))
                + " "
                + esc(comma(n_institutions))
                + " institution records. Schema "
                + esc(str(institutions.get("schema_version") or ""))
                + "."
            ).strip(),
            "date_range": ror_range,
            "compiled": iso_day(institutions.get("generated")) or NOT_STORED,
            "compiled_iso": iso_day(institutions.get("generated")),
        },
        {
            "id": "cruises",
            "title": "Legacy cruises",
            "page": "fleet.html",
            "page_label": "Fleet dashboards",
            "files": ["data/cruises.json"],
            "covers": (
                esc(cruise_source)
                + " "
                + esc(comma(n_cruise_rows))
                + " cruise rows on "
                + esc(comma(n_cruise_ships))
                + " ships. Fleet dashboards chart these counts by year and agency."
            ).strip(),
            "date_range": (
                span(str(y0), str(y1))
                + " (start dates in the file; the source field names the same span)"
            ),
            "compiled": NOT_STORED,
            "compiled_iso": "",
        },
        {
            "id": "schedules",
            "title": "Compiled schedules",
            "page": "schedule.html",
            "page_label": "Cruise schedules",
            "files": ["data/schedules.json"],
            "covers": (
                esc(fold_dashes(str(schedules.get("note") or "")))
                + " "
                + esc(comma(int(sched_counts.get("entries") or 0)))
                + " entries in the index."
            ).strip(),
            "date_range": (
                span(sched_years[0], sched_years[-1]) + " (years listed in the index)"
                if sched_years
                else NOT_STORED
            ),
            "compiled": (
                "Latest source retrieved field: " + max(sched_retrieved)
                if sched_retrieved
                else NOT_STORED
            ),
            "compiled_iso": max(sched_retrieved) if sched_retrieved else "",
        },
        {
            "id": "matched",
            "title": "Matched cruises",
            "page": "map.html",
            "page_label": "Map/Tracks",
            "files": ["data/cruise_index.json", "data/cruise_lines.json"],
            "covers": (
                esc(ci_method)
                + " cruise_index.json lists "
                + esc(comma(n_matched))
                + " cruises. cruise_lines.json is a GeoJSON FeatureCollection with "
                + esc(comma(n_lines))
                + " features and the same cruise ids. cruise_lines.json has no generated field."
            ).strip(),
            "date_range": (
                span(str(ci_period.get("start") or ""), str(ci_period.get("end") or ""))
                + " (period in cruise_index.json meta; the AIS position window used for matching)"
            ),
            "compiled": iso_day(ci_meta.get("generated")) or NOT_STORED,
            "compiled_iso": iso_day(ci_meta.get("generated")),
        },
        {
            "id": "tracks",
            "title": "Cruise tracks",
            "page": "map.html",
            "page_label": "Map/Tracks",
            "files": ["data/track_index.json"]
            + [f"data/{name}" for name in sorted(track_gen)],
            "covers": (
                esc(first_sentence(track_index.get("note")))
                + " Vessel pages and the map load tracks only from this list."
            ).strip(),
            "track_sources": track_sources,
            "date_range": okeanos_range,
            "compiled": track_compiled,
            "compiled_files": track_compiled_files,
            "compiled_iso": iso_day(track_index.get("generated")),
        },
        {
            "id": "ais",
            "title": "US-waters AIS",
            "page": "map.html",
            "page_label": "Map/Tracks",
            "files": ["data/ais/index.json", "data/ais/all_years.json"],
            "covers": (
                esc(fold_dashes(str(ais_index.get("source") or "")))
                + ". "
                + esc(comma(ais_files))
                + " year files for "
                + esc(comma(ais_vessels))
                + " vessels. "
                "AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office "
                "for Coastal Management, "
                + ext_a("https://marinecadastre.gov/", "MarineCadastre.gov")
                + ". The full 1-minute archive is not hosted here. "
                "data/ais/all_years.json is a further simplified display copy "
                "(Douglas-Peucker 0.05 degrees) used when the map year is All years."
            ).strip(),
            "date_range": (
                ((span(ais_years[0], ais_years[-1]) + " (year folders in the index). ") if ais_years else "")
                + "Position timestamps in the index run "
                + span(ais_first, ais_last)
                + "."
            ),
            "compiled": iso_day(ais_index.get("generated")) or NOT_STORED,
            "compiled_iso": iso_day(ais_index.get("generated")),
        },
        {
            "id": "ais_tracks",
            "title": WORLDWIDE_AIS_NAME,
            "page": "map.html",
            "page_label": "Map/Tracks",
            "files": ["data/ais_tracks/manifest.json", "data/ais_tracks/README.md"],
            "covers": (
                "Simplified vessel tracks in data/ais_tracks/. Source field: AIS position data. "
                + (esc(cadence[0].upper() + cadence[1:]) + ". " if cadence else "")
                + esc(comma(int(totals.get("vessels") or 0)))
                + " vessels in the manifest."
            ).strip(),
            "date_range": (
                span(ww_first, ww_last)
                + " (feed_coverage first_hour to last_hour in the manifest)"
            ),
            "compiled": iso_day(ais_manifest.get("generated")) or NOT_STORED,
            "compiled_iso": iso_day(ais_manifest.get("generated")),
        },
    ]
    got = [r["id"] for r in rows]
    if got != list(ROW_IDS):
        raise ValueError("row ids drifted: " + ",".join(got))
    return rows


def newest_compiled(rows: list[dict]) -> str:
    days = [r["compiled_iso"] for r in rows if r.get("compiled_iso")]
    return max(days) if days else ""


def row_html(row: dict) -> str:
    page = ""
    if row.get("page"):
        page = (
            '<dt class="col-sm-3">Shown on</dt><dd class="col-sm-9">'
            + int_a(row["page"], row.get("page_label") or row["page"])
            + "</dd>"
        )
    return f"""<section class="card mb-3 rv-anchor" id="{esc(row['id'])}" aria-labelledby="{esc(row['id'])}-h">
<div class="card-body">
<h2 id="{esc(row['id'])}-h" class="h5 card-title">{esc(row['title'])}</h2>
<dl class="row mb-0">
<dt class="col-sm-3">Covers</dt><dd class="col-sm-9">{covers_html(row)}</dd>
<dt class="col-sm-3">Date range</dt><dd class="col-sm-9">{esc(row['date_range'])}</dd>
<dt class="col-sm-3">Last compiled</dt><dd class="col-sm-9">{compiled_html(row)}</dd>
<dt class="col-sm-3">Files</dt><dd class="col-sm-9">{files_html(row)}</dd>
{page}
</dl>
</div></section>
"""


def nav_html(rows: list[dict]) -> str:
    items = []
    for row in rows:
        items.append(
            '<li class="nav-item"><a class="nav-link border" href="#'
            + esc(row["id"])
            + '">'
            + esc(row["title"])
            + "</a></li>"
        )
    return (
        '<nav aria-label="On this page" class="mb-4"><ul class="nav nav-pills gap-2 flex-wrap">'
        + "".join(items)
        + "</ul></nav>\n"
    )


def page_html(rows: list[dict]) -> str:
    newest = newest_compiled(rows)
    intro_compiled = (
        "The newest generated or retrieved date among these files is " + newest + "."
        if newest
        else "None of these files stores a generated date."
    )
    body_rows = "".join(row_html(r) for r in rows)
    return f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<title>Data freshness · ResearchVessels.org</title>
<link rel="canonical" href="{PAGE_URL}">
<meta name="description" content="When each ResearchVessels.org dataset was compiled, what it covers, and the dates stored in the data files.">
<meta property="og:type" content="website">
<meta property="og:locale" content="en">
<meta property="og:title" content="Data freshness · ResearchVessels.org">
<meta property="og:description" content="When each ResearchVessels.org dataset was compiled, what it covers, and the dates stored in the data files.">
<meta property="og:url" content="{PAGE_URL}">
<meta property="og:image" content="https://researchvessels.org/assets/hero-sharp.jpg">
<meta property="og:site_name" content="ResearchVessels.org">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="Data freshness · ResearchVessels.org">
<meta name="twitter:description" content="When each ResearchVessels.org dataset was compiled, what it covers, and the dates stored in the data files.">
<meta name="twitter:image" content="https://researchvessels.org/assets/hero-sharp.jpg">
<link rel="icon" href="assets/favicon.svg" type="image/svg+xml"><link rel="icon" href="assets/favicon-32.png" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="assets/apple-touch-icon.png" sizes="180x180">
<script src="assets/theme.js"></script>
<link rel="stylesheet" href="{BOOT_CSS}" integrity="{BOOT_CSS_SRI}" crossorigin="anonymous">
<link rel="stylesheet" href="assets/style.css">
<script src="{BOOT_JS}" integrity="{BOOT_JS_SRI}" crossorigin="anonymous" defer></script>
<script src="assets/app.js"></script><script src="assets/external-links.js"></script>
</head>
<body class="d-flex flex-column min-vh-100 bg-body-tertiary">
<main id="content" class="container py-4 flex-grow-1">
<h1 class="mb-2">Data freshness</h1>
<p class="lead text-body-secondary">When each dataset on this site was compiled, what it covers, and the date range stored in the file.</p>
<p>Dates and counts below are copied from fields already in the committed data files (generated, retrieved, source, note, period, year folders, and start dates). A compiled date of "{esc(NOT_STORED)}" means that file has no generated (or similar) field. {esc(intro_compiled)} License and upstream credits: {int_a("about.html#license", "About")} and {int_a("DATA_LICENSE.md", "DATA_LICENSE.md")}.</p>
<p>Cruise counts on the {int_a("fleet.html", "Fleet dashboards")} come from the legacy schedule database. Start dates in <code>data/cruises.json</code> run from 1990 to 2015.</p>
{nav_html(rows)}{body_rows}</main>
{BEACON}</body></html>
"""


def sitemap_text(existing: str, lastmod: str) -> str:
    line = f"  <url><loc>{PAGE_URL}</loc><lastmod>{esc(lastmod)}</lastmod></url>\n"
    marker = f"<loc>{PAGE_URL}</loc>"
    lines = existing.splitlines(keepends=True)
    for i, row in enumerate(lines):
        if marker in row:
            lines[i] = line
            return "".join(lines)
    insert_at = None
    for i, row in enumerate(lines):
        if "<loc>https://researchvessels.org/about.html</loc>" in row:
            insert_at = i + 1
            break
    if insert_at is None:
        raise ValueError("sitemap.xml has no about.html line to insert after")
    return "".join(lines[:insert_at] + [line] + lines[insert_at:])


def expected(root: Path) -> tuple[str, str, str]:
    rows = collect(root)
    html = page_html(rows)
    lastmod = newest_compiled(rows)
    sitemap = sitemap_text(SITEMAP_PATH.read_text(encoding="utf-8"), lastmod)
    return html, sitemap, lastmod


def write_outputs(html: str, sitemap: str) -> None:
    PAGE_PATH.write_text(html, encoding="utf-8")
    SITEMAP_PATH.write_text(sitemap, encoding="utf-8")


def check(root: Path) -> int:
    html, sitemap, lastmod = expected(root)
    fails = []
    have_html = PAGE_PATH.read_text(encoding="utf-8") if PAGE_PATH.exists() else ""
    if have_html != html:
        fails.append(PAGE_NAME + " would change")
    have_sm = SITEMAP_PATH.read_text(encoding="utf-8") if SITEMAP_PATH.exists() else ""
    if have_sm != sitemap:
        fails.append("sitemap.xml data-freshness entry would change")
    if fails:
        print("FAIL data freshness")
        for item in fails:
            print(" " + item)
        return 1
    print("ok data freshness (lastmod " + lastmod + ")")
    return 0


def self_test() -> int:
    fails = []

    def check_case(name, cond, info=None):
        if not cond:
            fails.append(name if info is None else name + ": " + str(info))
        print(("ok " if cond else "FAIL ") + name)

    check_case("esc folds dashes and escapes markup", esc("a\u2013b <x>") == "a-b &lt;x&gt;")
    check_case("iso_day keeps a date prefix", iso_day("2026-12-07T12:24:58Z") == "2026-12-07")
    check_case("iso_day rejects junk", iso_day("soon") == "")
    check_case(
        "first_sentence keeps U.S. together",
        first_sentence("NOAA, U.S. Navy (public information only) and others. Next.")
        == "NOAA, U.S. Navy (public information only) and others.",
    )
    check_case(
        "drop_draft_label removes only a leading DRAFT label",
        drop_draft_label("DRAFT prototype of platforms.") == "Prototype of platforms."
        and drop_draft_label("DRAFT list of institutions.") == "List of institutions."
        and drop_draft_label("Already public.") == "Already public.",
    )
    check_case("span uses to", span("1990", "2015") == "1990 to 2015")

    rows = collect(ROOT)
    html = page_html(rows)
    by_id = {r["id"]: r for r in rows}
    named = forbidden_words(html)
    check_case("page has no forbidden vendor words", named == [], named)
    check_case("row ids are complete", [r["id"] for r in rows] == list(ROW_IDS))
    check_case("page has no em or en dash", "\u2013" not in html and "\u2014" not in html)
    check_case("page does not write data with innerHTML", "innerHTML" not in html)
    check_case("page names the worldwide AIS set only that way", WORLDWIDE_AIS_NAME in html)
    check_case("worldwide title is the set name", by_id["ais_tracks"]["title"] == WORLDWIDE_AIS_NAME)
    check_case("legacy cruise start years are 1990 to 2015", "1990 to 2015" in by_id["cruises"]["date_range"])
    check_case("page states 1990 to 2015 for fleet cruise counts", "1990 to 2015" in html)
    check_case(
        "page does not claim NOAA counts stop or thin",
        not re.search(r"NOAA counts (stop|thin)", html, re.I),
    )
    check_case("Marine Cadastre link is external noopener", 'href="https://marinecadastre.gov/" target="_blank" rel="noopener"' in html)
    check_case("sections use rv-anchor so in-page jumps clear the sticky nav", 'class="card mb-3 rv-anchor"' in html)
    check_case("page does not add its own opens-in-new-tab span", "opens in new tab" not in html.lower())
    check_case("theme.js loads before Bootstrap CSS", html.find("assets/theme.js") < html.find("bootstrap@5.3.9"))
    check_case("beacon sits just before body end", html.rstrip().endswith(BEACON + "</body></html>"))
    check_case("h1 is unique", html.count("<h1 ") == 1)
    check_case(
        "public platform and institution covers drop the DRAFT label",
        by_id["platforms"]["covers"].startswith("Prototype of non-ship")
        and by_id["institutions"]["covers"].startswith("List of institutions")
        and not by_id["platforms"]["covers"].startswith("DRAFT")
        and not by_id["institutions"]["covers"].startswith("DRAFT")
        and "0.5-draft" in by_id["platforms"]["covers"]
        and "0.2-draft" in by_id["institutions"]["covers"],
    )
    check_case("vessels compiled date is not invented", by_id["vessels"]["compiled"] == NOT_STORED)
    check_case("cruises compiled date is not invented", by_id["cruises"]["compiled"] == NOT_STORED)
    track_files = [p for p in (by_id["tracks"].get("files") or []) if Path(p).name.startswith("tracks_MV-")]
    n_tracks = len(track_files)
    tracks_html = files_html(by_id["tracks"])
    check_case(
        "cruise track files collapse in a closed details toggle",
        n_tracks > 0
        and "<details" in tracks_html
        and " open" not in tracks_html
        and ("Show all " + str(n_tracks) + " cruise track files") in tracks_html
        and all(("<code>" + esc(p) + "</code>") in tracks_html for p in track_files)
        and "<code>data/track_index.json</code>" in tracks_html
        and "onclick" not in tracks_html.lower()
        and "innerHTML" not in tracks_html,
    )
    check_case(
        "page keeps the collapsed cruise track file list",
        '<details class="mt-2"><summary>Show all '
        + str(n_tracks)
        + " cruise track files</summary>"
        in html
        and html.count("<details") == 3
        and all(("<code>" + esc(p) + "</code>") in html for p in track_files),
    )
    compiled_files = list(by_id["tracks"].get("compiled_files") or [])
    compiled_markup = compiled_html(by_id["tracks"])
    check_case(
        "cruise track compiled dates collapse in a closed details toggle",
        n_tracks > 0
        and len(compiled_files) == n_tracks
        and "<details" in compiled_markup
        and " open" not in compiled_markup
        and ("Show all " + str(n_tracks) + " cruise track file dates") in compiled_markup
        and all((esc(name) + " " + esc(day)) in compiled_markup for name, day in compiled_files)
        and "Per-file generated dates:" in compiled_markup
        and "tracks_MV-" not in (by_id["tracks"].get("compiled") or "")
        and "onclick" not in compiled_markup.lower()
        and "innerHTML" not in compiled_markup,
    )
    check_case(
        "page keeps the collapsed cruise track compiled dates",
        '<details class="mt-2"><summary>Show all '
        + str(n_tracks)
        + " cruise track file dates</summary>"
        in html
        and all((esc(name) + " " + esc(day)) in html for name, day in compiled_files),
    )
    track_sources = list(by_id["tracks"].get("track_sources") or [])
    n_sources = len(track_sources)
    covers_markup = covers_html(by_id["tracks"])
    covers_intro = covers_markup.split("<details", 1)[0]
    source_ids = [vid for vid, _label in track_sources]
    index_ids = list((load_json(ROOT / "data" / "track_index.json").get("tracks") or {}))
    check_case(
        "cruise track source notes collapse in a closed details toggle",
        n_sources > 0
        and n_sources == n_tracks
        and source_ids == index_ids
        and "<details" in covers_markup
        and " open" not in covers_markup
        and ("Show all " + str(n_sources) + " cruise track sources") in covers_markup
        and "Ships in this index:" in covers_markup
        and all((esc(vid) + " (" + esc(label) + ")") in covers_markup for vid, label in track_sources)
        and all(vid not in covers_intro for vid in source_ids)
        and "onclick" not in covers_markup.lower()
        and "innerHTML" not in covers_markup,
    )
    check_case(
        "page keeps the collapsed cruise track source notes",
        '<details class="mt-2"><summary>Show all '
        + str(n_sources)
        + " cruise track sources</summary>"
        in html
        and html.count("<details") == 3
        and all((esc(vid) + " (" + esc(label) + ")") in html for vid, label in track_sources),
    )
    check_case(
        "covers_html leaves other rows unchanged",
        all(covers_html(row) == row["covers"] for row in rows if row.get("id") != "tracks"),
    )
    check_case(
        "covers_html returns the intro when track sources are empty",
        covers_html({"id": "tracks", "covers": "Intro sentence.", "track_sources": []}) == "Intro sentence."
        and covers_html({"id": "tracks", "covers": "Intro sentence."}) == "Intro sentence.",
    )
    escaped_covers = covers_html(
        {
            "id": "tracks",
            "covers": "Intro sentence.",
            "track_sources": [("MV-0001", '<img src=x onerror=alert(1)>'), ("MV-0002", "A & B")],
        }
    )
    check_case(
        "covers_html escapes track source ids and labels",
        "MV-0001 (&lt;img src=x onerror=alert(1)&gt;)" in escaped_covers
        and "MV-0002 (A &amp; B)" in escaped_covers
        and "<img" not in escaped_covers
        and "Show all 2 cruise track sources" in escaped_covers,
    )
    n_match = comma(len((load_json(ROOT / "data" / "cruise_index.json").get("cruises") or [])))
    n_feat = comma(len((load_json(ROOT / "data" / "cruise_lines.json").get("features") or [])))
    check_case(
        "matched count equals cruise_lines features",
        n_match == n_feat and n_match in by_id["matched"]["covers"] and n_feat in by_id["matched"]["covers"],
    )
    lastmod = newest_compiled(rows)
    sm = sitemap_text(SITEMAP_PATH.read_text(encoding="utf-8"), lastmod)
    check_case("sitemap patch is idempotent", sitemap_text(sm, lastmod) == sm)
    check_case("sitemap lists the page", PAGE_URL in sm)
    if fails:
        print("SELF-TEST FAILED")
        for name in fails:
            print(" - " + name)
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Write the data freshness page from data-file metadata")
    parser.add_argument("--check", action="store_true", help="fail if the committed page or sitemap would change")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and do not write")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    html, sitemap, lastmod = expected(ROOT)
    named = forbidden_words(html)
    if named:
        print("refusing to write forbidden words: " + ", ".join(named), file=sys.stderr)
        return 1
    if args.check:
        return check(ROOT)
    write_outputs(html, sitemap)
    print("wrote " + PAGE_NAME + " (lastmod " + lastmod + ")")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
