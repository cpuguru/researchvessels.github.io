#!/usr/bin/env python3
"""Set ship status to Active from dated cruises already in the repo.

Reads data/vessel_status.json and four local sources:

- data/r2r/cruises/ (R2R cruise catalog, CC0)
- data/sources/schedules/datacite_entries.json, skipping DOIs in
  data/sources/schedules/datacite_excludes.json
- UNOLS rows in data/sources/schedules/mfp_entries.json (id contains :unols:)
- data/cruises.json

A qualifying cruise or transit started on or after 2025-12-14 and on or
before 2026-12-14. Planned and cancelled rows do not count. Maintenance,
shipyard, standby, port periods, and in-port science days do not count.
The check date is 2026-12-14.

Retired and Under Construction stay as they are. This script never writes
a lower status than the one already stored. Ships with no qualifying cruise
are left unchanged.

The record shape is the existing overlay: status, status_basis,
status_date, status_source, and status_url when a source page is known.
legacy_status, schedule, and R2R identity fields are kept.

tools/apply_review_data.py is named in the overlay note and is not in this
tree. The .js mirror uses the same header and compact JSON as the other
status writers.

    python3 tools/refresh_dated_use_status.py
    python3 tools/refresh_dated_use_status.py --check
    python3 tools/refresh_dated_use_status.py --self-test

Stdlib only. Not a site build step.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from dataclasses import dataclass
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
STATUS_JSON = ROOT / "data" / "vessel_status.json"
STATUS_JS = ROOT / "data" / "vessel_status.js"
R2R_DIR = ROOT / "data" / "r2r" / "cruises"
DATACITE = ROOT / "data" / "sources" / "schedules" / "datacite_entries.json"
DATACITE_EXCLUDES = ROOT / "data" / "sources" / "schedules" / "datacite_excludes.json"
MFP = ROOT / "data" / "sources" / "schedules" / "mfp_entries.json"
CRUISES = ROOT / "data" / "cruises.json"
VESSELS = ROOT / "data" / "vessels.json"
LEGACY_REVIEW = ROOT / "data" / "review" / "legacy_import_review.json"

CHECK = date(2026, 12, 14)
WINDOW_START = date(2025, 12, 14)
FROZEN = {"Retired", "Under Construction"}
R2R_TYPES = {
    "op_science",
    "op_class",
    "op_inspection",
    "op_outreach",
    "op_service",
    "op_shakedown",
    "op_training",
    "transit",
}
COUNT_STATUS = {"completed", "confirmed"}
SKIP_TITLE = "in-port science day"
R2R_LABEL = "R2R cruise catalog (CC0)"
UNOLS_LABEL = "UNOLS vessel schedules (Marine Facilities Planning)"
DATACITE_LABEL = "R2R DataCite cruise record"
CRUISES_LABEL = "Legacy researchvessels.org schedule database"
NOTE_MARK = "2026-12-14: Dated use was checked"
NOTE = (
    "2026-12-14: Dated use was checked in the R2R cruise catalog (CC0, snapshot 2026-12-04), "
    "DataCite rows in data/sources/schedules/datacite_entries.json (retrieved 2026-12-14, "
    "with datacite_excludes.json), UNOLS Marine Facilities Planning rows (retrieved 2026-12-14), "
    "and data/cruises.json. A ship is Active when a cruise or transit started on or after "
    "2025-12-14 and on or before 2026-12-14. Planned rows, cancelled rows, maintenance, shipyard, "
    "standby, and in-port science days were left out of that test. Retired and Under Construction "
    "records were kept. A ship that was already Active stayed Active."
)
JS_HEADER = (
    "/* Generated from data/vessel_status.json so pages work when opened from disk (file://).\n"
    "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
)
JS_ASSIGN = "window.RV_VSTATUS="
DASHES = ("\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2212")
MONTHS = {
    "january": 1,
    "february": 2,
    "march": 3,
    "april": 4,
    "may": 5,
    "june": 6,
    "july": 7,
    "august": 8,
    "september": 9,
    "october": 10,
    "november": 11,
    "december": 12,
}
ISO_RE = re.compile(r"\d{4}-\d{2}-\d{2}")
DMY_RE = re.compile(
    r"\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{4})\b",
    re.I,
)
CHECKED_RE = re.compile(r"checked\s+\d{4}-\d{2}-\d{2}", re.I)


@dataclass(frozen=True)
class Evidence:
    vessel_id: str
    start: date
    cruise_id: str
    title: str
    kind: str
    source: str
    source_label: str
    url: str

    def rank(self) -> tuple:
        science = 0 if self.kind == "transit" else 1
        src = {"r2r": 3, "unols": 2, "datacite": 1, "cruises": 0}[self.source]
        return (self.start, science, src, self.cruise_id)


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def parse_day(value) -> date | None:
    if not isinstance(value, str) or len(value) < 10:
        return None
    try:
        return date.fromisoformat(value[:10])
    except ValueError:
        return None


def in_window(day: date | None) -> bool:
    return day is not None and WINDOW_START <= day <= CHECK


def clean_title(title: str) -> str:
    text = " ".join(str(title or "").split())
    if not text or text.casefold() == SKIP_TITLE:
        return ""
    if any(mark in text for mark in DASHES):
        return ""
    if len(text) > 180:
        return ""
    return text


def https_url(url: str) -> str:
    text = str(url or "").strip()
    if text.startswith("https://"):
        return text
    return ""


def basis_text(ev: Evidence) -> str:
    kind = "transit" if ev.kind == "transit" else "cruise"
    if ev.source == "r2r":
        lead = "R2R " + kind + " " + ev.cruise_id
    elif ev.source == "unols":
        lead = "UNOLS " + kind + " " + ev.cruise_id
    elif ev.source == "datacite":
        lead = "DataCite cruise " + ev.cruise_id
    else:
        lead = "Legacy cruise " + ev.cruise_id
    title = clean_title(ev.title)
    if title:
        lead += " (" + title + ")"
    text = lead + " started " + ev.start.isoformat() + " (" + ev.source_label + ")."
    if any(mark in text for mark in DASHES):
        raise ValueError("status basis contains a dash that is not a hyphen: " + ev.cruise_id)
    return text


def consider(found: list, vessel_id: str, start, cruise_id: str, title: str, kind: str, source: str, label: str, url: str) -> None:
    if not isinstance(vessel_id, str) or not vessel_id.startswith("MV-"):
        return
    day = start if isinstance(start, date) else parse_day(start)
    if not in_window(day):
        return
    cid = str(cruise_id or "").strip()
    if not cid:
        return
    found.append(
        Evidence(
            vessel_id=vessel_id,
            start=day,
            cruise_id=cid,
            title=str(title or ""),
            kind=kind if kind == "transit" else ("transit" if kind == "transit" else kind),
            source=source,
            source_label=label,
            url=https_url(url),
        )
    )


def from_r2r_cruises(vessel_id: str, rows: list) -> list:
    found = []
    for row in rows or []:
        if not isinstance(row, list) or len(row) < 4:
            continue
        kind = row[2]
        if kind not in R2R_TYPES:
            continue
        url = row[6] if len(row) > 6 else ""
        consider(found, vessel_id, row[3], row[0], row[1], "transit" if kind == "transit" else "cruise", "r2r", R2R_LABEL, url)
    return found


def skip_title(title: str) -> bool:
    return " ".join(str(title or "").split()).casefold() == SKIP_TITLE


def from_unols_entries(entries: list) -> list:
    found = []
    for entry in entries or []:
        if not isinstance(entry, dict):
            continue
        eid = str(entry.get("id") or "")
        if ":unols:" not in eid:
            continue
        kind = entry.get("entry_kind")
        if kind not in ("cruise", "transit"):
            continue
        if entry.get("status") not in COUNT_STATUS:
            continue
        if skip_title(entry.get("title") or ""):
            continue
        asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
        source = entry.get("source") if isinstance(entry.get("source"), dict) else {}
        consider(
            found,
            asset.get("id"),
            entry.get("start"),
            eid,
            entry.get("title") or "",
            kind,
            "unols",
            UNOLS_LABEL,
            source.get("url") or "",
        )
    return found


def from_datacite_entries(entries: list, excluded: set) -> list:
    found = []
    for entry in entries or []:
        if not isinstance(entry, dict):
            continue
        if entry.get("entry_kind") != "cruise":
            continue
        if entry.get("status") not in COUNT_STATUS:
            continue
        if skip_title(entry.get("title") or ""):
            continue
        eid = str(entry.get("id") or "")
        doi = eid.split("datacite:", 1)[-1] if eid.startswith("datacite:") else ""
        source = entry.get("source") if isinstance(entry.get("source"), dict) else {}
        url = str(source.get("url") or "")
        if url.startswith("https://doi.org/"):
            doi = url[len("https://doi.org/") :]
        if doi in excluded:
            continue
        asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
        cruise_id = str(entry.get("r2r_cruise_id") or eid or doi)
        consider(
            found,
            asset.get("id"),
            entry.get("start"),
            cruise_id,
            entry.get("title") or "",
            "cruise",
            "datacite",
            DATACITE_LABEL,
            url,
        )
    return found


def from_cruises(cruises_obj: dict) -> list:
    found = []
    rows_by_ship = cruises_obj.get("cruises") if isinstance(cruises_obj, dict) else None
    if not isinstance(rows_by_ship, dict):
        return found
    for vessel_id, rows in rows_by_ship.items():
        if not isinstance(rows, list):
            continue
        for index, row in enumerate(rows):
            if not isinstance(row, list) or not row:
                continue
            r2r_id = row[10] if len(row) > 10 and row[10] else ""
            project = row[8] if len(row) > 8 and row[8] else ""
            cruise_id = str(r2r_id or project or ("row-" + str(index)))
            url = row[11] if len(row) > 11 else ""
            consider(found, vessel_id, row[0], cruise_id, str(project or ""), "cruise", "cruises", CRUISES_LABEL, url or "")
    return found


def best_by_vessel(rows: list) -> dict:
    best = {}
    for ev in rows:
        prev = best.get(ev.vessel_id)
        if prev is None or ev.rank() > prev.rank():
            best[ev.vessel_id] = ev
    return best


def place_url(rec: dict, url: str) -> None:
    if not url:
        return
    if "status_url" in rec:
        rec["status_url"] = url
        return
    items = list(rec.items())
    rec.clear()
    placed = False
    for key, value in items:
        rec[key] = value
        if key == "status_source" and not placed:
            rec["status_url"] = url
            placed = True
    if not placed:
        rec["status_url"] = url


def apply_evidence(doc: dict, best: dict) -> dict:
    vessels = doc.get("vessels")
    if not isinstance(vessels, dict):
        raise ValueError("vessel_status.json vessels must be an object")
    before = {}
    for rec in vessels.values():
        if isinstance(rec, dict):
            before[rec.get("status")] = before.get(rec.get("status"), 0) + 1
    upgraded = []
    refreshed = []
    kept_frozen = []
    missing = []
    for vessel_id in sorted(best):
        ev = best[vessel_id]
        rec = vessels.get(vessel_id)
        if not isinstance(rec, dict):
            missing.append(vessel_id)
            continue
        previous = rec.get("status")
        if previous in FROZEN:
            kept_frozen.append(
                {
                    "id": vessel_id,
                    "status": previous,
                    "cruise_id": ev.cruise_id,
                    "start": ev.start.isoformat(),
                    "source": ev.source_label,
                }
            )
            continue
        basis = basis_text(ev)
        changed = (
            previous != "Active"
            or rec.get("status_basis") != basis
            or rec.get("status_date") != CHECK.isoformat()
            or rec.get("status_source") != ev.source_label
            or (ev.url and rec.get("status_url") != ev.url)
        )
        rec["status"] = "Active"
        rec["status_basis"] = basis
        rec["status_date"] = CHECK.isoformat()
        rec["status_source"] = ev.source_label
        place_url(rec, ev.url)
        row = {
            "id": vessel_id,
            "previous": previous,
            "cruise_id": ev.cruise_id,
            "title": clean_title(ev.title),
            "start": ev.start.isoformat(),
            "kind": "transit" if ev.kind == "transit" else "cruise",
            "source": ev.source_label,
            "basis": basis,
        }
        if previous == "Active":
            if changed:
                refreshed.append(row)
        else:
            upgraded.append(row)
    note = str(doc.get("note") or "").rstrip()
    if NOTE_MARK not in note:
        doc["note"] = (note + " " + NOTE).strip()
    doc["generated"] = CHECK.isoformat()
    after = {}
    for rec in vessels.values():
        if isinstance(rec, dict):
            after[rec.get("status")] = after.get(rec.get("status"), 0) + 1
    return {
        "before": before,
        "after": after,
        "upgraded": upgraded,
        "refreshed": refreshed,
        "kept_frozen": kept_frozen,
        "missing": missing,
    }


def use_dates(basis: str) -> list:
    text = CHECKED_RE.sub(" ", str(basis or ""))
    found = []
    for token in ISO_RE.findall(text):
        day = parse_day(token)
        if day:
            found.append(day)
    for match in DMY_RE.finditer(text):
        month = MONTHS[match.group(2).casefold()]
        try:
            found.append(date(int(match.group(3)), month, int(match.group(1))))
        except ValueError:
            continue
    return found


def stale_active(doc: dict, refreshed_ids: set) -> list:
    """Active ships whose stored use date is before the window.

    status_date is the check date, so it is not the use date. A phrase
    "checked YYYY-MM-DD" is removed before dates are read from status_basis.
    """
    stale = []
    vessels = doc.get("vessels") or {}
    for vessel_id, rec in vessels.items():
        if not isinstance(rec, dict) or rec.get("status") != "Active":
            continue
        if vessel_id in refreshed_ids:
            continue
        dates = use_dates(rec.get("status_basis") or "")
        if not dates:
            stale.append(
                {
                    "id": vessel_id,
                    "use_date": None,
                    "status_date": rec.get("status_date"),
                    "status_source": rec.get("status_source"),
                    "reason": "no use date could be read from status_basis",
                }
            )
            continue
        latest = max(dates)
        if latest < WINDOW_START:
            stale.append(
                {
                    "id": vessel_id,
                    "use_date": latest.isoformat(),
                    "status_date": rec.get("status_date"),
                    "status_source": rec.get("status_source"),
                    "reason": "latest use date read from status_basis is before 2025-12-14",
                }
            )
    return stale


def norm_ship_name(name: str) -> str:
    text = str(name or "").strip()
    text = re.sub(r"^(R/?V|RV|R/V|NOAA Ship|USCGC|USCG)\s+", "", text, flags=re.I)
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


def name_index(vessels: list) -> dict:
    by_name = {}
    for rec in vessels:
        if not isinstance(rec, dict):
            continue
        vid = rec.get("id")
        keys = [rec.get("name"), *(rec.get("name_variants") or []), *(rec.get("former_names") or [])]
        for key in keys:
            n = norm_ship_name(key or "")
            if not n:
                continue
            by_name.setdefault(n, [])
            if vid not in by_name[n]:
                by_name[n].append(vid)
    return by_name


def mfp_name_notes(mfp: dict, by_name: dict, names: dict) -> list:
    notes = []
    seen = set()
    for row in mfp.get("unmatched") or []:
        if not isinstance(row, dict):
            continue
        printed = str(row.get("name_as_published") or "")
        programme = str(row.get("programme") or "")
        key = (programme, printed)
        if key in seen:
            continue
        seen.add(key)
        hits = by_name.get(norm_ship_name(printed), [])
        if len(hits) == 1:
            kind = "unique directory name was not stored on the row"
        elif len(hits) > 1:
            kind = "name collision"
        else:
            kind = "printed name has no directory hit"
        notes.append(
            {
                "programme": programme or "mfp",
                "name_as_published": printed,
                "kind": kind,
                "reason": row.get("reason") or "",
                "candidate_ids": hits,
                "candidates": [vid + " " + names.get(vid, "") for vid in hits],
            }
        )
    notes.sort(key=lambda item: (item["programme"], item["name_as_published"]))
    return notes


def legacy_ambiguous(review: dict) -> list:
    """Name collisions recorded for data/cruises.json. Dates in that file end in 2015."""
    out = []
    known = review.get("known_cases") if isinstance(review, dict) else None
    if isinstance(known, dict):
        for name, text in known.items():
            if "held" in str(text).casefold():
                out.append({"name": name, "detail": text})
    return out


def collect(root: Path) -> tuple:
    r2r_index = load_json(root / "data" / "r2r" / "cruises" / "index.json")
    found = []
    for vessel_id, meta in (r2r_index.get("vessels") or {}).items():
        doc = load_json(root / "data" / "r2r" / "cruises" / meta["file"])
        found.extend(from_r2r_cruises(vessel_id, doc.get("cruises") or []))
    excludes = set()
    exclude_doc = load_json(root / "data" / "sources" / "schedules" / "datacite_excludes.json")
    for row in exclude_doc.get("dois") or []:
        if isinstance(row, dict) and row.get("doi"):
            excludes.add(str(row["doi"]))
    datacite = load_json(root / "data" / "sources" / "schedules" / "datacite_entries.json")
    found.extend(from_datacite_entries(datacite.get("entries") or [], excludes))
    mfp = load_json(root / "data" / "sources" / "schedules" / "mfp_entries.json")
    found.extend(from_unols_entries(mfp.get("entries") or []))
    cruises = load_json(root / "data" / "cruises.json")
    found.extend(from_cruises(cruises))
    vessels = load_json(root / "data" / "vessels.json")
    names = {rec.get("id"): rec.get("name") or "" for rec in vessels if isinstance(rec, dict)}
    notes = mfp_name_notes(mfp, name_index(vessels), names)
    legacy = []
    review_path = root / "data" / "review" / "legacy_import_review.json"
    if review_path.is_file():
        legacy = legacy_ambiguous(load_json(review_path))
    return best_by_vessel(found), notes, legacy, names, excludes


def dumps_status(doc: dict) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def dumps_js(doc: dict) -> str:
    body = json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
    return JS_HEADER + JS_ASSIGN + body + "\n"


def build(root: Path) -> tuple:
    doc = load_json(root / "data" / "vessel_status.json")
    best, notes, legacy, names, excludes = collect(root)
    summary = apply_evidence(doc, best)
    summary["ambiguous_schedule_names"] = notes
    summary["legacy_held"] = legacy
    summary["names"] = {row["id"]: names.get(row["id"], "") for row in summary["upgraded"] + summary["refreshed"]}
    for row in summary["kept_frozen"]:
        summary["names"][row["id"]] = names.get(row["id"], "")
    refreshed_ids = {row["id"] for row in summary["refreshed"]}
    upgraded_ids = {row["id"] for row in summary["upgraded"]}
    summary["stale_active"] = stale_active(doc, refreshed_ids | upgraded_ids)
    for row in summary["stale_active"]:
        summary["names"][row["id"]] = names.get(row["id"], "")
    summary["excluded_dois"] = sorted(excludes)
    return doc, summary


def format_report(summary: dict) -> str:
    lines = []
    lines.append("counts before: " + json.dumps(summary["before"], sort_keys=True))
    lines.append("counts after: " + json.dumps(summary["after"], sort_keys=True))
    lines.append("upgraded: " + str(len(summary["upgraded"])))
    for row in summary["upgraded"]:
        lines.append(
            "  {id} {name} was {previous}; {kind} {cruise_id} started {start}; {source}".format(
                name=summary["names"].get(row["id"], ""), **row
            )
        )
    lines.append("refreshed Active: " + str(len(summary["refreshed"])))
    for row in summary["refreshed"]:
        lines.append(
            "  {id} {name}; {kind} {cruise_id} started {start}; {source}".format(
                name=summary["names"].get(row["id"], ""), **row
            )
        )
    lines.append("frozen with qualifying cruise, unchanged: " + str(len(summary["kept_frozen"])))
    for row in summary["kept_frozen"]:
        lines.append(
            "  {id} {name} stays {status}; {cruise_id} started {start}".format(
                name=summary["names"].get(row["id"], ""), **row
            )
        )
    lines.append("stale Active: " + str(len(summary["stale_active"])))
    for row in summary["stale_active"]:
        lines.append(
            "  {id} {name} use {use_date} source {status_source} ({reason})".format(
                name=summary["names"].get(row["id"], ""), **row
            )
        )
    lines.append("ambiguous or unmatched schedule names:")
    for row in summary["ambiguous_schedule_names"]:
        shown = ", ".join(row["candidates"]) or "none"
        lines.append(
            "  "
            + row["programme"]
            + " "
            + row["name_as_published"]
            + ": "
            + row["kind"]
            + "; "
            + shown
        )
    lines.append("legacy cruises.json held name collisions (no start in the 12-month window):")
    for row in summary["legacy_held"]:
        lines.append("  {name}: {detail}".format(**row))
    return "\n".join(lines) + "\n"


def write_outputs(root: Path, doc: dict) -> None:
    (root / "data" / "vessel_status.json").write_text(dumps_status(doc), encoding="utf-8")
    (root / "data" / "vessel_status.js").write_text(dumps_js(doc), encoding="utf-8")


def check_outputs(root: Path, doc: dict) -> int:
    expect_json = dumps_status(doc)
    expect_js = dumps_js(doc)
    have_json = (root / "data" / "vessel_status.json").read_text(encoding="utf-8")
    have_js = (root / "data" / "vessel_status.js").read_text(encoding="utf-8")
    if have_json == expect_json and have_js == expect_js:
        print("refresh_dated_use_status: no change")
        return 0
    print("refresh_dated_use_status: changed")
    return 1


def self_test() -> int:
    fails = []

    def check(name: str, ok: bool) -> None:
        if not ok:
            fails.append(name)
        print(("ok " if ok else "FAIL ") + name)

    check("window start", in_window(date(2025, 12, 14)) and not in_window(date(2025, 12, 13)))
    check("window end", in_window(date(2026, 12, 14)) and not in_window(date(2026, 12, 15)))
    check("month precision skipped", parse_day("2026-06") is None)

    r2r = from_r2r_cruises(
        "MV-0001",
        [
            ["OLD", "Old", "op_science", "2025-12-13", "2025-12-20", "", "https://www.rvdata.us/search/cruise/OLD", "2026-12-04"],
            ["FUT", "Future", "op_science", "2026-12-15", "2026-12-20", "", "https://www.rvdata.us/search/cruise/FUT", "2026-12-04"],
            ["MNT", "Yard", "maintenance", "2026-06-01", "2026-06-02", "", "https://www.rvdata.us/search/cruise/MNT", "2026-12-04"],
            ["TR", "Transit Cruise", "transit", "2026-08-01", "2026-08-02", "", "https://www.rvdata.us/search/cruise/TR", "2026-12-04"],
            ["SCI", "Science One", "op_science", "2026-08-01", "2026-08-10", "", "https://www.rvdata.us/search/cruise/SCI", "2026-12-04"],
        ],
    )
    best = best_by_vessel(r2r)
    check("maintenance and out of window dropped", len(r2r) == 2)
    check("same day science beats transit", best["MV-0001"].cruise_id == "SCI")

    unols = from_unols_entries(
        [
            {"id": "mfp:unols:1", "entry_kind": "cruise", "status": "planned", "start": "2026-06-01", "title": "Future plan", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/"}},
            {"id": "mfp:unols:2", "entry_kind": "cruise", "status": "cancelled", "start": "2026-06-01", "title": "Dropped", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/"}},
            {"id": "mfp:unols:3", "entry_kind": "standby", "status": "completed", "start": "2026-06-01", "title": "Wait", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/"}},
            {"id": "mfp:unols:4", "entry_kind": "shipyard", "status": "completed", "start": "2026-06-01", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/"}},
            {"id": "mfp:unols:5", "entry_kind": "maintenance", "status": "completed", "start": "2026-06-01", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/"}},
            {"id": "mfp:unols:6", "entry_kind": "cruise", "status": "completed", "start": "2026-06-02", "title": "In-port Science Day", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/"}},
            {"id": "mfp:noaa:7", "entry_kind": "cruise", "status": "completed", "start": "2026-06-02", "title": "NOAA", "asset": {"id": "MV-0002"}, "source": {"url": "https://moms.omao.noaa.gov/"}},
            {"id": "mfp:unols:8", "entry_kind": "cruise", "status": "completed", "start": "2026-07-01", "title": "Real cruise", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/programme/gridtimeline"}},
            {"id": "mfp:unols:9", "entry_kind": "cruise", "status": "confirmed", "start": "2026-07-04", "title": "Confirmed", "asset": {"id": None, "name_as_published": "Rachel Carson"}, "source": {"url": "https://www.mfp.us/programme/gridtimeline"}},
        ]
    )
    check("unols keeps one completed cruise", [ev.cruise_id for ev in unols] == ["mfp:unols:8"])

    datacite = from_datacite_entries(
        [
            {"id": "datacite:10.7284/910992", "entry_kind": "cruise", "status": "completed", "start": "2026-06-01", "r2r_cruise_id": "PE26-00", "asset": {"id": "MV-0003"}, "source": {"url": "https://doi.org/10.7284/910992"}},
            {"id": "datacite:10.7284/1", "entry_kind": "cruise", "status": "completed", "start": "2026-06-02", "r2r_cruise_id": "KEEP1", "title": "Kept", "asset": {"id": "MV-0003"}, "source": {"url": "https://doi.org/10.7284/1"}},
        ],
        {"10.7284/910992"},
    )
    check("excluded doi dropped", [ev.cruise_id for ev in datacite] == ["KEEP1"])

    legacy_rows = from_cruises(
        {"cruises": {"MV-0004": [["2026-03-01", "2026-03-02", "A", "B", "C", None, None, "NSF", "Project Q", "Lee", "LEG1", "https://www.rvdata.us/search/cruise/LEG1"]]}}
    )
    check("legacy cruise in window", len(legacy_rows) == 1 and legacy_rows[0].cruise_id == "LEG1")

    doc = {
        "generated": "2026-11-28",
        "note": "Ship status example.",
        "vessels": {
            "MV-0001": {"legacy_status": "out of service", "status": "Retired", "status_basis": "Retired.", "status_date": None, "status_source": "x"},
            "MV-0005": {"legacy_status": "under construction", "status": "Under Construction", "status_basis": "Building.", "status_date": "2026-11-28", "status_source": "yard"},
            "MV-0002": {"legacy_status": "active", "status": "Listed", "status_basis": "Listed.", "status_date": "2026-11-18", "status_source": "operator", "status_url": "https://example.test/old", "schedule": {"kind": "unols"}},
            "MV-0006": {"legacy_status": "active", "status": "Active", "status_basis": "Latest recorded cruise or expedition starts 2024-01-02.", "status_date": "2026-11-27", "status_source": "old"},
            "MV-0007": {"legacy_status": "active", "status": "Active", "status_basis": "Page dated 10 November 2026 reports a cruise on 11 November 2026 (checked 2026-11-28).", "status_date": "2026-11-28", "status_source": "operator page"},
        },
    }
    picked = best_by_vessel(from_unols_entries([
        {"id": "mfp:unols:8", "entry_kind": "cruise", "status": "completed", "start": "2026-07-01", "title": "Real cruise", "asset": {"id": "MV-0002"}, "source": {"url": "https://www.mfp.us/programme/gridtimeline"}},
        {"id": "mfp:unols:10", "entry_kind": "cruise", "status": "completed", "start": "2026-05-01", "title": "Should not move", "asset": {"id": "MV-0001"}, "source": {"url": "https://www.mfp.us/programme/gridtimeline"}},
        {"id": "mfp:unols:11", "entry_kind": "cruise", "status": "completed", "start": "2026-05-02", "title": "Yard ship", "asset": {"id": "MV-0005"}, "source": {"url": "https://www.mfp.us/programme/gridtimeline"}},
    ]))
    summary = apply_evidence(doc, picked)
    check("listed becomes Active", doc["vessels"]["MV-0002"]["status"] == "Active")
    check("basis names the cruise", "mfp:unols:8" in doc["vessels"]["MV-0002"]["status_basis"] and "2026-07-01" in doc["vessels"]["MV-0002"]["status_basis"])
    check("check date stored", doc["vessels"]["MV-0002"]["status_date"] == "2026-12-14")
    check("source stored", doc["vessels"]["MV-0002"]["status_source"] == UNOLS_LABEL)
    check("status url replaced", doc["vessels"]["MV-0002"]["status_url"] == "https://www.mfp.us/programme/gridtimeline")
    check("schedule kept", doc["vessels"]["MV-0002"]["schedule"]["kind"] == "unols")
    check("legacy status kept", doc["vessels"]["MV-0002"]["legacy_status"] == "active")
    check("retired unchanged", doc["vessels"]["MV-0001"]["status"] == "Retired" and doc["vessels"]["MV-0001"]["status_basis"] == "Retired.")
    check("under construction unchanged", doc["vessels"]["MV-0005"]["status"] == "Under Construction")
    check("active without new cruise not downgraded", doc["vessels"]["MV-0006"]["status"] == "Active" and doc["vessels"]["MV-0006"]["status_date"] == "2026-11-27")
    check("one upgrade", len(summary["upgraded"]) == 1 and summary["upgraded"][0]["id"] == "MV-0002")
    check("frozen listed", {row["id"] for row in summary["kept_frozen"]} == {"MV-0001", "MV-0005"})
    stale = stale_active(doc, {"MV-0002"})
    check("old active is stale", any(row["id"] == "MV-0006" and row["use_date"] == "2024-01-02" for row in stale))
    check("recent active is not stale", all(row["id"] != "MV-0007" for row in stale))
    check("checked date is not the use date", use_dates("Cruise on 11 November 2026 (checked 2026-11-28).") == [date(2026, 11, 11)])
    check("note appended once", doc["note"].count(NOTE_MARK) == 1)
    apply_evidence(doc, picked)
    check("note not duplicated", doc["note"].count(NOTE_MARK) == 1)
    check("no en dash in new basis", "\u2013" not in doc["vessels"]["MV-0002"]["status_basis"] and "\u2014" not in doc["vessels"]["MV-0002"]["status_basis"])

    if STATUS_JSON.is_file():
        fresh = load_json(STATUS_JSON)
        live_best, notes, _legacy, _names, excludes = collect(ROOT)
        live = apply_evidence(json.loads(json.dumps(fresh)), live_best)
        frozen_ids = [vid for vid, rec in fresh["vessels"].items() if isinstance(rec, dict) and rec.get("status") in FROZEN]
        copy = json.loads(json.dumps(fresh))
        apply_evidence(copy, live_best)
        frozen_same = all(copy["vessels"][vid] == fresh["vessels"][vid] for vid in frozen_ids)
        check("live retired and under construction bytes stay", frozen_same)
        check("live apply does not downgrade", all(copy["vessels"][vid].get("status") == "Active" or fresh["vessels"][vid].get("status") != "Active" for vid in fresh["vessels"]))
        check("excluded doi set contains PE26-00", "10.7284/910992" in excludes)
        check("every live cruise is inside the window", all(in_window(ev.start) for ev in live_best.values()))
        check("rachel carson collision recorded", any(row["kind"] == "name collision" and row["name_as_published"] == "Rachel Carson" for row in notes))
        check("live upgraded bases have no en dash", all("\u2013" not in row["basis"] and "\u2014" not in row["basis"] for row in live["upgraded"] + live["refreshed"]))
        active_before = {vid for vid, rec in fresh["vessels"].items() if isinstance(rec, dict) and rec.get("status") == "Active"}
        active_after = {vid for vid, rec in copy["vessels"].items() if isinstance(rec, dict) and rec.get("status") == "Active"}
        check("live active set only grows", active_before <= active_after)

    if fails:
        print("self-test failed: " + ", ".join(fails))
        return 1
    print("self-test ok")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh Active status from dated cruises already in the repo")
    parser.add_argument("--check", action="store_true", help="fail if vessel_status.json or vessel_status.js would change")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    doc, summary = build(ROOT)
    sys.stdout.write(format_report(summary))
    if args.check:
        return check_outputs(ROOT, doc)
    write_outputs(ROOT, doc)
    print("wrote data/vessel_status.json and data/vessel_status.js")
    return 0


if __name__ == "__main__":
    sys.exit(main())
