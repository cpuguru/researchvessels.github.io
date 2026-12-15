#!/usr/bin/env python3
"""CCHDO cruise page links for GO-SHIP rows in the R2R cruise files.

Stage 1. Reads data/r2r/cruises/MV-*.json, keeps rows whose name mentions
GO-SHIP, and matches them to CCHDO only by an exact R2R cruise id or an exact
R2R DOI. A shared ship name or a shared date is not a match.

The public list https://cchdo.ucsd.edu/api/v1/cruise/all already carries each
cruise's expocode, references, dates, and license. A numeric-id cruise
endpoint returns that same object. This script therefore fetches the list
once, after robots.txt, about one request per second, and does not sign in.
It does not write the list. The list includes track geometry and contact
emails, and those fields are dropped.

Output is data/sources/cchdo_links.json and a JS twin the vessel page loads.
Each link stores the R2R cruise id, vessel id, expocode, stable cruise page
URL (https://cchdo.ucsd.edu/cruise/<expocode>), license, and check date.
Download URLs are not stored. A cruise with no license field is recorded as
CC0, which is CCHDO's collection default. A cruise that names another license
keeps that short license string only.

    python3 tools/import_cchdo_links.py
    python3 tools/import_cchdo_links.py --offline /path/to/cruise_all.json
    python3 tools/import_cchdo_links.py --self-test
    python3 tools/import_cchdo_links.py --check

An empty list, a list with no cruise records, or a list with no R2R cruise
ids and no R2R DOIs exits before matching or writing. A matched count of 0,
or a count under half the committed overlay, also exits before writing
unless --allow-drop is set. The committed files stay as they are.

Standard library only. Does not edit vessel pages or the R2R link snapshot.
"""
from __future__ import annotations

import argparse
import json
import re
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
import urllib.robotparser
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CRUISE_DIR = ROOT / "data" / "r2r" / "cruises"
OUT_JSON = ROOT / "data" / "sources" / "cchdo_links.json"
OUT_JS = ROOT / "data" / "sources" / "cchdo_links.js"

API = "https://cchdo.ucsd.edu/api/v1/cruise/all"
ROBOTS = "https://cchdo.ucsd.edu/robots.txt"
HOME = "https://cchdo.ucsd.edu/"
CRUISE_PAGE = "https://cchdo.ucsd.edu/cruise/"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
GAP_SECONDS = 1.0
SCHEMA = "rv-cchdo-links/1"
HOST = "cchdo.ucsd.edu"

EXPO_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_-]{0,40}$")
CRUISE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,40}$")
DOI_RE = re.compile(r"^10\.\d{4,9}/\S+$")
DAY_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
LICENSE_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9 .+/()-]{0,60}$")
GOSHIP_RE = re.compile(r"GO-SHIP", re.IGNORECASE)
DASHES = ("\u2013", "\u2014")
JS_HEADER = (
    "/* Generated from data/sources/cchdo_links.json by tools/import_cchdo_links.py. "
    "Do not edit. Cruise page links only. */\n"
)


def today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def bare_doi(value) -> str:
    text = str(value or "").strip()
    text = re.sub(r"^https?://(dx\.)?doi\.org/", "", text, flags=re.IGNORECASE)
    text = re.sub(r"^doi:", "", text, flags=re.IGNORECASE).strip()
    if not DOI_RE.fullmatch(text):
        return ""
    return text


def cruise_page(expocode: str) -> str:
    if not EXPO_RE.fullmatch(expocode or ""):
        return ""
    url = CRUISE_PAGE + expocode
    if "?" in url or "#" in url or "@" in url:
        return ""
    return url


def license_of(cruise: dict) -> tuple[str, str]:
    raw = cruise.get("license") if isinstance(cruise, dict) else None
    text = ""
    if isinstance(raw, str):
        text = raw.strip()
    elif isinstance(raw, dict):
        inner = raw.get("license")
        if isinstance(inner, str):
            text = inner.strip()
    if text and LICENSE_RE.fullmatch(text) and "@" not in text and "http" not in text.lower():
        return text, "cruise"
    return "CC0", "cchdo_default"


def as_list(payload):
    if isinstance(payload, list):
        return payload
    if isinstance(payload, dict):
        for key in ("cruises", "data", "results"):
            if isinstance(payload.get(key), list):
                return payload[key]
    raise SystemExit("CCHDO cruise list is not a list")


def index_cchdo(cruises: list) -> tuple[dict, dict]:
    by_id: dict[str, list] = {}
    by_doi: dict[str, list] = {}
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        for ref in cruise.get("references") or []:
            if not isinstance(ref, dict):
                continue
            if ref.get("organization") != "R2R":
                continue
            kind = ref.get("type") or ""
            value = str(ref.get("value") or "").strip()
            if kind == "alias" and CRUISE_ID_RE.fullmatch(value):
                by_id.setdefault(value, []).append(cruise)
            elif kind == "doi":
                doi = bare_doi(value)
                if doi:
                    by_doi.setdefault(doi, []).append(cruise)
    return by_id, by_doi


def unique_cruises(rows: list) -> list:
    found = {}
    for cruise in rows:
        if not isinstance(cruise, dict):
            continue
        key = cruise.get("id")
        if key in found:
            continue
        found[key] = cruise
    return list(found.values())


def load_goship(cruise_dir: Path | None = None) -> list[dict]:
    folder = cruise_dir or CRUISE_DIR
    rows = []
    for path in sorted(folder.glob("MV-*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(doc, dict):
            continue
        vessel_id = str(doc.get("id") or path.stem)
        columns = doc.get("columns") or []
        if not isinstance(columns, list):
            continue
        index = {name: i for i, name in enumerate(columns)}
        for key in ("id", "name", "dep", "arr", "doi"):
            if key not in index:
                raise SystemExit(path.name + " is missing column " + key)
        for raw in doc.get("cruises") or []:
            if not isinstance(raw, list):
                continue
            name = raw[index["name"]] if len(raw) > index["name"] else ""
            if not isinstance(name, str) or not GOSHIP_RE.search(name):
                continue
            cruise_id = str(raw[index["id"]] or "").strip()
            doi = bare_doi(raw[index["doi"]] if len(raw) > index["doi"] else "")
            dep = str(raw[index["dep"]] or "").strip()
            arr = str(raw[index["arr"]] or "").strip()
            rows.append({
                "vessel_id": vessel_id,
                "id": cruise_id,
                "name": name,
                "doi": doi,
                "dep": dep if DAY_RE.fullmatch(dep) else "",
                "arr": arr if DAY_RE.fullmatch(arr) else "",
            })
    return rows


def match_goship(local_rows: list[dict], cchdo_cruises: list, checked: str) -> dict:
    by_id, by_doi = index_cchdo(cchdo_cruises)
    links = []
    unmatched = []
    for row in local_rows:
        cruise_id = row["id"]
        doi = row["doi"]
        id_hits = unique_cruises(by_id.get(cruise_id, []))
        doi_hits = unique_cruises(by_doi.get(doi, [])) if doi else []
        reason = ""
        chosen = None
        matched_by = []
        if len(id_hits) > 1:
            reason = "More than one CCHDO cruise has this R2R cruise id."
        elif len(doi_hits) > 1:
            reason = "More than one CCHDO cruise has this DOI."
        elif id_hits and doi_hits and id_hits[0].get("id") != doi_hits[0].get("id"):
            reason = "R2R cruise id and DOI point at different CCHDO cruises."
        elif id_hits or doi_hits:
            chosen = id_hits[0] if id_hits else doi_hits[0]
            if id_hits:
                matched_by.append("r2r_id")
            if doi_hits:
                matched_by.append("doi")
        else:
            reason = "No CCHDO cruise lists this R2R cruise id or this DOI."
        if chosen is not None:
            expocode = str(chosen.get("expocode") or "").strip()
            url = cruise_page(expocode)
            if not url:
                reason = "CCHDO expocode cannot be used in a stable cruise page URL."
                chosen = None
        if chosen is None:
            unmatched.append({
                "r2r_id": cruise_id,
                "vessel_id": row["vessel_id"],
                "doi": doi,
                "r2r_start": row["dep"],
                "r2r_end": row["arr"],
                "reason": reason,
            })
            continue
        license_name, license_source = license_of(chosen)
        cchdo_start = str(chosen.get("startDate") or "").strip()
        cchdo_end = str(chosen.get("endDate") or "").strip()
        if not DAY_RE.fullmatch(cchdo_start):
            cchdo_start = ""
        if not DAY_RE.fullmatch(cchdo_end):
            cchdo_end = ""
        links.append({
            "r2r_id": cruise_id,
            "vessel_id": row["vessel_id"],
            "expocode": str(chosen.get("expocode") or "").strip(),
            "url": url,
            "license": license_name,
            "license_source": license_source,
            "checked": checked,
            "matched_by": matched_by,
            "doi": doi,
            "r2r_start": row["dep"],
            "r2r_end": row["arr"],
            "cchdo_start": cchdo_start,
            "cchdo_end": cchdo_end,
        })
    links.sort(key=lambda item: (item["vessel_id"], item["r2r_id"]))
    unmatched.sort(key=lambda item: (item["vessel_id"], item["r2r_id"]))
    diffs = date_differences(links)
    return {
        "schema": SCHEMA,
        "source": "CCHDO",
        "source_url": HOME,
        "api": API,
        "license": "CC0",
        "attribution": "Hydrographic data: CCHDO (CC0). A cruise row names a different license when CCHDO does.",
        "compilation_license": "CC BY 4.0",
        "compilation_attribution": "Data compiled by Doug White / researchvessels.org.",
        "checked": checked,
        "note": (
            "GO-SHIP cruises in data/r2r/cruises matched to CCHDO only by an exact "
            "R2R cruise id or an exact R2R DOI. Cruise page URLs only. Track lines are not included."
        ),
        "counts": {
            "goship": len(local_rows),
            "matched": len(links),
            "unmatched": len(unmatched),
            "date_differences": len(diffs),
        },
        "links": links,
        "unmatched": unmatched,
        "date_differences": diffs,
    }


def date_differences(links: list) -> list:
    diffs = []
    for link in links:
        pairs = (
            ("start", link.get("r2r_start") or "", link.get("cchdo_start") or ""),
            ("end", link.get("r2r_end") or "", link.get("cchdo_end") or ""),
        )
        for field, ours, theirs in pairs:
            if ours and theirs and ours != theirs:
                diffs.append({
                    "r2r_id": link["r2r_id"],
                    "vessel_id": link["vessel_id"],
                    "field": field,
                    "r2r": ours,
                    "cchdo": theirs,
                })
    diffs.sort(key=lambda item: (item["r2r_id"], item["field"]))
    return diffs


def render(doc: dict) -> tuple[str, str]:
    body = json.dumps(doc, indent=1, ensure_ascii=True, sort_keys=False) + "\n"
    js = JS_HEADER + "window.RV_CCHDO_LINKS=" + json.dumps(
        doc, ensure_ascii=True, separators=(",", ":"), sort_keys=False
    ) + ";\n"
    dash_free(body, "json")
    dash_free(js, "js")
    blob = body.lower()
    for banned in ("geometry", "coordinates", "@", "x-amz-", "awsaccesskeyid", "vesselconnect"):
        if banned in blob:
            raise SystemExit("refusing to write restricted text: " + banned)
    if len(body.encode("utf-8")) > 200_000:
        raise SystemExit("overlay is unexpectedly large")
    return body, js


def write_out(doc: dict) -> None:
    body, js = render(doc)
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(body, encoding="utf-8")
    OUT_JS.write_text(js, encoding="utf-8")


def robots_allow(lines: list[str], url: str) -> bool:
    parser = urllib.robotparser.RobotFileParser()
    parser.parse(lines)
    return bool(parser.can_fetch(UA, url))


def fetch_bytes(url: str, accept: str) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": accept})
    try:
        with urllib.request.urlopen(req, timeout=120) as resp:
            final = urllib.parse.urlparse(resp.geturl())
            host = (final.hostname or "").lower().rstrip(".")
            if host != HOST:
                raise SystemExit("refusing a response from " + host)
            if resp.status != 200:
                raise SystemExit("CCHDO status " + str(resp.status) + " for " + url)
            body = resp.read()
    except urllib.error.HTTPError as exc:
        raise SystemExit("CCHDO HTTP " + str(exc.code) + " for " + url) from exc
    time.sleep(GAP_SECONDS)
    return body


def fetch_list() -> list:
    try:
        robots_body = fetch_bytes(ROBOTS, "text/plain")
    except SystemExit as exc:
        message = str(exc)
        if "HTTP 404" in message:
            allowed = True
        else:
            raise
    else:
        allowed = robots_allow(robots_body.decode("utf-8", "replace").splitlines(), API)
    if not allowed:
        raise SystemExit("robots.txt disallows " + API + " for this user agent. Not requested.")
    payload = json.loads(fetch_bytes(API, "application/json").decode("utf-8"))
    return as_list(payload)


def load_offline(path: Path) -> list:
    return as_list(json.loads(path.read_text(encoding="utf-8")))


def refuse_unusable_source(cruises: list) -> None:
    """Stop before matching when the CCHDO list cannot support a real result."""
    if not isinstance(cruises, list) or not cruises:
        raise SystemExit(
            "refusing to write: CCHDO source list is empty. The committed overlay was kept."
        )
    if not any(isinstance(item, dict) for item in cruises):
        raise SystemExit(
            "refusing to write: CCHDO source list has no cruise records. The committed overlay was kept."
        )
    by_id, by_doi = index_cchdo(cruises)
    if not by_id and not by_doi:
        raise SystemExit(
            "refusing to write: CCHDO source list has no R2R cruise ids and no R2R DOIs. "
            "The committed overlay was kept."
        )


def committed_matched_count() -> int | None:
    if not OUT_JSON.is_file():
        return None
    try:
        doc = json.loads(OUT_JSON.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None
    if not isinstance(doc, dict):
        return None
    links = doc.get("links")
    if isinstance(links, list):
        return len(links)
    counts = doc.get("counts")
    matched = counts.get("matched") if isinstance(counts, dict) else None
    if isinstance(matched, int):
        return matched
    return None


def refuse_match_drop(previous: int | None, new_count: int, allow_drop: bool) -> None:
    """Keep the committed overlay when the new match count falls to 0 or under half."""
    if allow_drop or previous is None or previous <= 0:
        return
    if new_count == 0:
        raise SystemExit(
            "refusing to write: matched count dropped to 0 from "
            + str(previous)
            + ". The committed overlay was kept. Pass --allow-drop to replace it."
        )
    if new_count * 2 < previous:
        raise SystemExit(
            "refusing to write: matched count dropped from "
            + str(previous)
            + " to "
            + str(new_count)
            + " (under half the committed matches). The committed overlay was kept. "
            "Pass --allow-drop to replace it."
        )


def check_committed() -> int:
    fails = []
    if not OUT_JSON.is_file() or not OUT_JS.is_file():
        print("FAIL missing CCHDO overlay")
        return 1
    raw = OUT_JSON.read_text(encoding="utf-8")
    js = OUT_JS.read_text(encoding="utf-8")
    doc = json.loads(raw)
    if not js.startswith(JS_HEADER) or "window.RV_CCHDO_LINKS=" not in js:
        fails.append("js header")
    else:
        payload = js.split("window.RV_CCHDO_LINKS=", 1)[1].strip()
        if payload.endswith(";"):
            payload = payload[:-1]
        if json.loads(payload) != doc:
            fails.append("js twin does not match json")
    local = load_goship()
    local_ids = {row["id"]: row for row in local}
    if doc.get("schema") != SCHEMA or doc.get("license") != "CC0" or doc.get("source") != "CCHDO":
        fails.append("schema, source, or license")
    if doc.get("compilation_license") != "CC BY 4.0":
        fails.append("compilation license")
    if not DAY_RE.fullmatch(str(doc.get("checked") or "")):
        fails.append("checked date")
    links = doc.get("links") or []
    unmatched = doc.get("unmatched") or []
    seen = []
    for link in links:
        cruise_id = link.get("r2r_id")
        seen.append(cruise_id)
        row = local_ids.get(cruise_id)
        if row is None or row["vessel_id"] != link.get("vessel_id"):
            fails.append("link is not a local GO-SHIP cruise: " + str(cruise_id))
            continue
        if link.get("doi") != row["doi"]:
            fails.append("doi changed for " + str(cruise_id))
        url = cruise_page(str(link.get("expocode") or ""))
        if not url or link.get("url") != url:
            fails.append("url is not the stable cruise page for " + str(cruise_id))
        if "?" in str(link.get("url") or "") or "X-Amz-" in str(link.get("url") or ""):
            fails.append("signed or query url for " + str(cruise_id))
        if link.get("license_source") not in ("cchdo_default", "cruise"):
            fails.append("license source for " + str(cruise_id))
        if not LICENSE_RE.fullmatch(str(link.get("license") or "")):
            fails.append("license text for " + str(cruise_id))
        if "r2r_id" not in (link.get("matched_by") or []) and "doi" not in (link.get("matched_by") or []):
            fails.append("match key missing for " + str(cruise_id))
        if link.get("checked") != doc.get("checked"):
            fails.append("check date differs for " + str(cruise_id))
    for item in unmatched:
        cruise_id = item.get("r2r_id")
        seen.append(cruise_id)
        row = local_ids.get(cruise_id)
        if row is None or row["vessel_id"] != item.get("vessel_id"):
            fails.append("unmatched is not a local GO-SHIP cruise: " + str(cruise_id))
        if not item.get("reason"):
            fails.append("unmatched reason missing for " + str(cruise_id))
    if sorted(seen) != sorted(local_ids):
        fails.append("overlay cruise ids do not match local GO-SHIP rows")
    if len(seen) != len(set(seen)):
        fails.append("a cruise is both linked and unmatched, or repeated")
    if date_differences(links) != (doc.get("date_differences") or []):
        fails.append("date differences do not match the stored dates")
    counts = doc.get("counts") or {}
    if counts.get("matched") != len(links) or counts.get("unmatched") != len(unmatched):
        fails.append("counts")
    if counts.get("goship") != len(local):
        fails.append("goship count")
    blob = raw.lower()
    for banned in ("geometry", "coordinates", "@", "x-amz-", "awsaccesskeyid", "vesselconnect"):
        if banned in blob:
            fails.append("restricted text " + banned)
    for ch in DASHES:
        if ch in raw or ch in js:
            fails.append("dash character")
    if fails:
        print("FAIL cchdo links")
        for item in fails:
            print(" " + item)
        return 1
    print(
        "ok cchdo links ("
        + str(len(links))
        + " matched, "
        + str(len(unmatched))
        + " unmatched, checked "
        + str(doc.get("checked"))
        + ")"
    )
    return 0


def self_test() -> int:
    checks = []

    def check(name: str, cond: bool) -> None:
        checks.append(name)
        print(("ok " if cond else "FAIL ") + name)
        if not cond:
            raise SystemExit("self-test failed: " + name)

    check("GO-SHIP in a cruise name is the mention test",
          bool(GOSHIP_RE.search("US GO-SHIP line")) and bool(GOSHIP_RE.search("go-ship leg"))
          and not GOSHIP_RE.search("GOSHIP repeat") and not GOSHIP_RE.search("Hydrography"))
    sample = {
        "id": "MV-0001",
        "columns": ["id", "name", "type", "dep", "arr", "doi", "source_url", "as_of"],
        "cruises": [
            ["KEEP1", "US GO-SHIP line", "op_science", "2020-01-02", "2020-01-09", "10.7284/1", "https://www.rvdata.us/search/cruise/KEEP1", "2026-12-15"],
            ["SKIP1", "Hydrography", "op_science", "2020-08-01", "2020-08-02", "10.7284/8", "https://www.rvdata.us/search/cruise/SKIP1", "2026-12-15"],
            ["SKIP2", "GOSHIP repeat", "op_science", "2020-11-01", "2020-11-02", "10.7284/11", "https://www.rvdata.us/search/cruise/SKIP2", "2026-12-15"],
        ],
    }
    with tempfile.TemporaryDirectory() as folder:
        (Path(folder) / "MV-0001.json").write_text(json.dumps(sample), encoding="utf-8")
        loaded = load_goship(Path(folder))
    check("the cruise file loader keeps GO-SHIP mentions only",
          [row["id"] for row in loaded] == ["KEEP1"] and loaded[0]["vessel_id"] == "MV-0001" and loaded[0]["doi"] == "10.7284/1")
    check(
        "robots allows an empty disallow",
        robots_allow(["User-agent: *", "Disallow:"], API) is True,
    )
    check(
        "robots blocks the cruise list when the API path is disallowed",
        robots_allow(["User-agent: *", "Disallow: /api/"], API) is False,
    )
    check("slash expocode is not a cruise page", cruise_page("BAD/CODE") == "")
    check("plain expocode is a stable cruise page", cruise_page("33RR20160208") == CRUISE_PAGE + "33RR20160208")

    local = [
        {"vessel_id": "MV-0001", "id": "BOTH", "name": "US GO-SHIP line", "doi": "10.7284/1", "dep": "2020-01-02", "arr": "2020-01-09"},
        {"vessel_id": "MV-0001", "id": "DOI1", "name": "GO-SHIP", "doi": "10.7284/2", "dep": "2020-02-01", "arr": "2020-02-02"},
        {"vessel_id": "MV-0001", "id": "ID1", "name": "GO-SHIP", "doi": "10.7284/3", "dep": "2020-03-01", "arr": "2020-03-02"},
        {"vessel_id": "MV-0001", "id": "CONF", "name": "GO-SHIP", "doi": "10.7284/4", "dep": "2020-04-01", "arr": "2020-04-02"},
        {"vessel_id": "MV-0001", "id": "DATE", "name": "GO-SHIP", "doi": "10.7284/5", "dep": "2020-05-01", "arr": "2020-05-02"},
        {"vessel_id": "MV-0001", "id": "AMBIG", "name": "GO-SHIP", "doi": "10.7284/6", "dep": "2020-06-01", "arr": "2020-06-02"},
        {"vessel_id": "MV-0001", "id": "CCBY", "name": "go-ship leg", "doi": "10.7284/7", "dep": "2020-07-01", "arr": "2020-07-02"},
        {"vessel_id": "MV-0001", "id": "PLAIN", "name": "Hydrography", "doi": "10.7284/8", "dep": "2020-08-01", "arr": "2020-08-02"},
        {"vessel_id": "MV-0001", "id": "OTHERDOI", "name": "GO-SHIP", "doi": "10.7284/9", "dep": "2020-09-01", "arr": "2020-09-02"},
        {"vessel_id": "MV-0001", "id": "BADX", "name": "GO-SHIP", "doi": "10.7284/10", "dep": "2020-10-01", "arr": "2020-10-02"},
        {"vessel_id": "MV-0001", "id": "GOSHIP", "name": "GOSHIP repeat", "doi": "10.7284/11", "dep": "2020-11-01", "arr": "2020-11-02"},
    ]
    # The loader, not match_goship, decides which names mention GO-SHIP.
    # self_test passes a prefiltered list, so drop the non-mentions here too.
    local = [row for row in local if GOSHIP_RE.search(row["name"])]
    cchdo = [
        {
            "id": 1, "expocode": "EXBOTH", "startDate": "2020-01-01", "endDate": "2020-01-09",
            "geometry": {"track": {"coordinates": [[1, 2]]}},
            "participants": [{"email": "secret@example.com", "name": "Hidden"}],
            "references": [
                {"organization": "R2R", "type": "alias", "value": "BOTH"},
                {"organization": "R2R", "type": "doi", "value": "10.7284/1"},
                {"organization": "NCEI", "type": "doi", "value": "10.9999/nope"},
            ],
        },
        {
            "id": 2, "expocode": "EXDOI", "startDate": "2020-02-01", "endDate": "2020-02-02",
            "references": [{"organization": "R2R", "type": "doi", "value": "https://doi.org/10.7284/2"}],
        },
        {
            "id": 3, "expocode": "EXID", "startDate": "2020-03-01", "endDate": "2020-03-02",
            "references": [{"organization": "R2R", "type": "alias", "value": "ID1"}],
        },
        {
            "id": 4, "expocode": "EXA", "startDate": "2020-04-01", "endDate": "2020-04-02",
            "references": [{"organization": "R2R", "type": "alias", "value": "CONF"}],
        },
        {
            "id": 5, "expocode": "EXB", "startDate": "2020-04-01", "endDate": "2020-04-02",
            "license": {"name": "A Person", "email": "a@b.c", "license": "CC BY 4.0", "institution": "Lab"},
            "references": [{"organization": "R2R", "type": "doi", "value": "10.7284/4"}],
        },
        {
            "id": 6, "expocode": "EXDATE", "startDate": "2020-05-01", "endDate": "2020-05-02",
            "ship": "Same Day", "references": [],
        },
        {
            "id": 7, "expocode": "EXDUP1", "startDate": "2020-06-01", "endDate": "2020-06-02",
            "references": [{"organization": "R2R", "type": "alias", "value": "AMBIG"}],
        },
        {
            "id": 8, "expocode": "EXDUP2", "startDate": "2020-06-01", "endDate": "2020-06-02",
            "references": [{"organization": "R2R", "type": "alias", "value": "AMBIG"}],
        },
        {
            "id": 9, "expocode": "EXCC", "startDate": "2020-07-01", "endDate": "2020-07-02",
            "license": {"license": "CC BY 4.0", "email": "secret@example.com"},
            "references": [
                {"organization": "R2R", "type": "alias", "value": "CCBY"},
                {"organization": "R2R", "type": "doi", "value": "10.7284/7"},
            ],
        },
        {
            "id": 10, "expocode": "EXPLA", "startDate": "2020-08-01", "endDate": "2020-08-02",
            "references": [
                {"organization": "R2R", "type": "alias", "value": "PLAIN"},
                {"organization": "R2R", "type": "doi", "value": "10.7284/8"},
            ],
        },
        {
            "id": 11, "expocode": "EXNCEI", "startDate": "2020-09-01", "endDate": "2020-09-02",
            "references": [{"organization": "NCEI", "type": "doi", "value": "10.7284/9"}],
        },
        {
            "id": 12, "expocode": "BAD/CODE", "startDate": "2020-10-01", "endDate": "2020-10-02",
            "references": [
                {"organization": "R2R", "type": "alias", "value": "BADX"},
                {"organization": "R2R", "type": "doi", "value": "10.7284/10"},
            ],
        },
        {
            "id": 13, "expocode": "EXGOSHIP", "startDate": "2020-11-01", "endDate": "2020-11-02",
            "references": [
                {"organization": "R2R", "type": "alias", "value": "GOSHIP"},
                {"organization": "R2R", "type": "doi", "value": "10.7284/11"},
            ],
        },
    ]
    doc = match_goship(local, cchdo, "2026-12-15")
    by = {link["r2r_id"]: link for link in doc["links"]}
    missing = {item["r2r_id"]: item["reason"] for item in doc["unmatched"]}
    check("id and doi on one cruise match, and the start date difference is kept",
          by["BOTH"]["matched_by"] == ["r2r_id", "doi"]
          and by["BOTH"]["url"] == CRUISE_PAGE + "EXBOTH"
          and by["BOTH"]["license"] == "CC0"
          and by["BOTH"]["license_source"] == "cchdo_default"
          and any(item["r2r_id"] == "BOTH" and item["field"] == "start" and item["r2r"] == "2020-01-02" and item["cchdo"] == "2020-01-01" for item in doc["date_differences"]))
    check("doi alone matches", by["DOI1"]["matched_by"] == ["doi"] and "r2r_id" not in by["DOI1"]["matched_by"])
    check("cruise id alone matches", by["ID1"]["matched_by"] == ["r2r_id"] and by["ID1"]["expocode"] == "EXID")
    check("id and doi on different cruises stay unmatched", "CONF" in missing and "CONF" not in by and "different CCHDO" in missing["CONF"])
    check("same dates without an id or DOI stay unmatched", "DATE" in missing and "DATE" not in by)
    check("two cruises with the same R2R id stay unmatched", "AMBIG" in missing and "More than one" in missing["AMBIG"])
    check("a named cruise license is kept and the contact email is not",
          by["CCBY"]["license"] == "CC BY 4.0" and by["CCBY"]["license_source"] == "cruise")
    check("a DOI from another organization is not a match", "OTHERDOI" in missing and "OTHERDOI" not in by)
    check("an expocode that cannot make a cruise page is not linked", "BADX" in missing and "BADX" not in by and "BAD/CODE" not in json.dumps(doc))
    blob = json.dumps(doc)
    check("geometry, emails, and the non GO-SHIP cruise are absent",
          "secret@example.com" not in blob and "a@b.c" not in blob and "coordinates" not in blob
          and "PLAIN" not in blob and "GOSHIP" not in blob and "EXPLA" not in blob)
    check("a date difference is not stored for an unmatched cruise",
          not any(item["r2r_id"] == "DATE" for item in doc["date_differences"]))

    def expect_refuse(name: str, fn, needle: str) -> None:
        try:
            fn()
        except SystemExit as exc:
            check(name, needle in str(exc))
            return
        check(name, False)

    before_json = OUT_JSON.read_bytes()
    before_js = OUT_JS.read_bytes()
    expect_refuse(
        "an empty CCHDO list is refused before writing",
        lambda: refuse_unusable_source([]),
        "source list is empty",
    )
    expect_refuse(
        "a junk CCHDO list with no cruise records is refused before writing",
        lambda: refuse_unusable_source([1, "nope", None]),
        "no cruise records",
    )
    expect_refuse(
        "a CCHDO list with no R2R references is refused before writing",
        lambda: refuse_unusable_source([
            {"id": 1, "expocode": "EXNONE", "references": []},
            {"id": 2, "references": [{"organization": "NCEI", "type": "doi", "value": "10.7284/9"}]},
        ]),
        "no R2R cruise ids and no R2R DOIs",
    )
    expect_refuse(
        "a drop to zero matches is refused",
        lambda: refuse_match_drop(13, 0, False),
        "dropped to 0 from 13",
    )
    expect_refuse(
        "a sharp drop under half the committed matches is refused",
        lambda: refuse_match_drop(13, 6, False),
        "dropped from 13 to 6",
    )
    kept = True
    try:
        refuse_unusable_source([{
            "id": 1,
            "references": [{"organization": "R2R", "type": "alias", "value": "RR1603"}],
        }])
        refuse_match_drop(13, 0, True)
        refuse_match_drop(13, 7, False)
        refuse_match_drop(None, 0, False)
    except SystemExit:
        kept = False
    check("a real R2R reference, --allow-drop, and a count of at least half do not refuse", kept)
    check(
        "refused source checks leave the committed overlay bytes unchanged",
        OUT_JSON.read_bytes() == before_json and OUT_JS.read_bytes() == before_js,
    )
    print("SELF-TEST OK")
    return 0


def summarize(doc: dict) -> None:
    print("checked", doc["checked"])
    print("matched", doc["counts"]["matched"])
    for link in doc["links"]:
        print(
            " ",
            link["vessel_id"],
            link["r2r_id"],
            link["expocode"],
            link["license"],
            ",".join(link["matched_by"]),
        )
    print("unmatched", doc["counts"]["unmatched"])
    for item in doc["unmatched"]:
        print(" ", item["vessel_id"], item["r2r_id"], item["doi"], item["reason"])
    print("date differences", doc["counts"]["date_differences"])
    for item in doc["date_differences"]:
        print(" ", item["r2r_id"], item["field"], "R2R", item["r2r"], "CCHDO", item["cchdo"])


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the CCHDO GO-SHIP cruise page overlay.")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and do not write files or use the network")
    parser.add_argument("--check", action="store_true", help="validate the committed overlay and do not use the network")
    parser.add_argument("--offline", type=Path, help="read a saved CCHDO cruise list instead of fetching")
    parser.add_argument(
        "--allow-drop",
        action="store_true",
        help="write even when the matched count falls to 0 or under half the committed overlay",
    )
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        return check_committed()
    checked = today_utc()
    cruises = load_offline(args.offline) if args.offline else fetch_list()
    refuse_unusable_source(cruises)
    doc = match_goship(load_goship(), cruises, checked)
    refuse_match_drop(committed_matched_count(), doc["counts"]["matched"], args.allow_drop)
    write_out(doc)
    summarize(doc)
    print("wrote", OUT_JSON.relative_to(ROOT), "and", OUT_JS.relative_to(ROOT))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
