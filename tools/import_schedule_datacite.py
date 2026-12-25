#!/usr/bin/env python3
"""Import R2R cruise DOIs from the DataCite REST API into schedule staging.

DataCite records use prefix 10.7284, resourceTypeGeneral Event, and resource
type Field_expedition. The cruise id, vessel name, collected dates, abstract
title, and DOI are the only fields stored. Ports, chief scientists,
institutions, and funding are left empty.

Reviewed names in data/sources/schedules/datacite_aliases.json are applied
only by this importer, after the US MFP alias table. That file does not
change MFP matching. Reviewed DOIs in
data/sources/schedules/datacite_excludes.json stay off the schedule and are
listed as skipped. That list is not a same-date automatic dedupe.

A cruise already present in the R2R schedule staging file or in
data/r2r/cruises/ is not written again. The same ship and identical start
and end dates also skip a row when the cruise ids match after normalization
(case, hyphens, underscores, spaces, a trailing letter suffix, or a _suffix),
when the titles are near-identical, or when one title is empty or only a
cruise id. Ambiguous matches stay off the site and are listed as skipped.
build_schedules.py also drops a DataCite row when a live R2R row has the
same DOI or cruise id, or the same ship and identical dates make it a
likely or ambiguous duplicate. A future row in that case is removed, not
kept as cancelled.

Sikuliaq cruise ids that end in P (SKQ202001P and the same pattern) are
in-port, layup, or shipyard periods. They are not imported.

    python3 tools/import_schedule_datacite.py
    python3 tools/import_schedule_datacite.py --check
    python3 tools/import_schedule_datacite.py --self-test
    python3 tools/import_schedule_datacite.py --offline DIR

Offline DIR may contain datacite.json, page-*.json, or a datacite/ folder of
page-*.json files. Each file is a DataCite JSON:API document or a data array.
Stdlib only. Not a CI step.

--check fetches (or reads the offline dir), compares the SHA-256 of the
canonical attribute list in data/sources/schedule_state.json, and prints an
entry diff. It does not write site data or the state file. Exit 0 means no
entry-level change. Exit 10 means the entry list changed. A matching SHA-256
still exits 10 when the selected rows change, including when a cruise is now
in the R2R schedule ingest or the R2R cruise files, including a same-ship
same-date likely duplicate. Check keeps the same rows a write would keep: a
row now on R2R is dropped, and a future row that leaves DataCite stays as
cancelled. A future likely duplicate is removed before that cancellation
step, so it is not published as cancelled beside the R2R row.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
import urllib.parse
from datetime import date
from pathlib import Path

import schedules_lib as S
from import_schedule_mfp import load_aliases, resolve_ship

SOURCE_ID = "datacite"
SOURCE_LABEL = "R2R DataCite record"
QUERY = "prefix:10.7284 AND types.resourceTypeGeneral:Event AND types.resourceType:Field_expedition"
FIELDS = "doi,titles,dates,descriptions,identifiers,types,publisher"
API = "https://api.datacite.org/dois"
STAGING = Path("data/sources/schedules/datacite_entries.json")
STATE = Path("data/sources/schedule_state.json")
R2R_STAGING = Path("data/sources/schedules/r2r_entries.json")
CRUISE_DIR = Path("data/r2r/cruises")
ALIASES = Path("data/sources/schedules/mfp_us_aliases.json")
DATACITE_ALIASES = Path("data/sources/schedules/datacite_aliases.json")
EXCLUDES = Path("data/sources/schedules/datacite_excludes.json")

CRUISE_URL_RE = re.compile(r"https?://data\.rvdata\.us/id/cruise/([^/?#\s]+)", re.I)
TITLE_RE = re.compile(r"^Cruise\s+(\S+)\s+on\s+(.+)$")
CRUISE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$")
DOI_RE = re.compile(r"^10\.7284/\S+$", re.I)
IN_PORT_RE = re.compile(r"^SKQ\d+P$")
PUBLISHER_MARK = "rolling deck to repository"

NOTE = (
    "R2R cruise DOIs from the DataCite REST API (prefix 10.7284, resource type "
    "Field_expedition) that are not already in the R2R schedule ingest or the "
    "R2R cruise files. The 2026-12-14 backfill was approved by Doug White. "
    "Later runs repeat this import. Sikuliaq cruise ids that end in P are "
    "in-port, layup, or shipyard periods and are not imported. Stored fields "
    "are the cruise id, vessel name, dates, title, and DOI. Ports, chief "
    "scientists, institutions, and funding are not filled in. An empty "
    "DataCite abstract stays an empty title. A row on the same ship with the "
    "same dates is skipped when it looks like a cruise already on the site. "
    "DOIs on the reviewed exclude list stay off the schedule."
)
IN_PORT_REASON = (
    "Sikuliaq cruise id ends in P. R2R uses that suffix for in-port, layup, and shipyard periods, which are not cruises."
)


def norm_doi(value) -> str:
    text = str(value or "").strip()
    text = re.sub(r"^https?://(dx\.)?doi\.org/", "", text, flags=re.I)
    return text.lower()


def iso_day(value) -> str | None:
    text = str(value or "").strip()
    if len(text) < 10:
        return None
    day = text[:10]
    if not S.ISO_DATE.match(day):
        return None
    try:
        date.fromisoformat(day)
    except ValueError:
        return None
    return day


def cruise_id_of(value) -> str | None:
    text = urllib.parse.unquote(str(value or "").strip())
    if CRUISE_ID_RE.fullmatch(text):
        return text
    return None


def canonical_bytes(items: list) -> bytes:
    """Stable bytes for the cheap SHA-256 signal.

    Cursor page URLs change between fetches, so the hash covers the record
    attributes only, sorted by DOI.
    """
    rows = []
    for item in items:
        if not isinstance(item, dict):
            continue
        attrs = item.get("attributes") if isinstance(item.get("attributes"), dict) else item
        if not isinstance(attrs, dict):
            continue
        rows.append(
            {
                "doi": attrs.get("doi"),
                "titles": attrs.get("titles") or [],
                "dates": attrs.get("dates") or [],
                "descriptions": attrs.get("descriptions") or [],
                "identifiers": attrs.get("identifiers") or [],
                "types": attrs.get("types") or {},
                "publisher": attrs.get("publisher"),
            }
        )
    rows.sort(key=lambda row: (str(row.get("doi") or "").lower(), json.dumps(row, sort_keys=True)))
    return json.dumps(rows, ensure_ascii=True, sort_keys=True, separators=(",", ":")).encode("utf-8")


def signal_for(items: list, retrieved: str) -> dict:
    raw = canonical_bytes(items)
    return {
        "url": API + "?" + urllib.parse.urlencode({"query": QUERY}),
        "etag": None,
        "last_modified": None,
        "sha256": S.sha256_bytes(raw),
        "bytes": len(raw),
        "retrieved": retrieved,
        "status": 200,
        "entry_count": len(items),
    }


def items_of(doc) -> list:
    if isinstance(doc, dict) and isinstance(doc.get("data"), list):
        return doc["data"]
    if isinstance(doc, list):
        return doc
    raise SystemExit("DataCite file has no data array")


def load_offline_items(folder: Path) -> list:
    single = folder / "datacite.json"
    if single.exists():
        files = [single]
    else:
        nested = folder / "datacite"
        base = nested if nested.is_dir() else folder
        files = sorted(
            base.glob("page-*.json"),
            key=lambda path: int(path.stem.split("-")[-1]) if path.stem.split("-")[-1].isdigit() else 0,
        )
    if not files:
        raise SystemExit("datacite offline dir has no datacite.json or page-*.json")
    items = []
    for path in files:
        items.extend(items_of(json.loads(path.read_text(encoding="utf-8"))))
    return items


def fetch_live() -> list:
    params = urllib.parse.urlencode(
        {
            "query": QUERY,
            "page[size]": "1000",
            "page[cursor]": "1",
            "fields[dois]": FIELDS,
        }
    )
    url = API + "?" + params
    items = []
    seen = set()
    pages = 0
    while url and pages < 30:
        if url in seen:
            break
        seen.add(url)
        got = S.fetch_url(url, extra_headers={"Accept": "application/vnd.api+json"})
        if got.get("status") != 200 or not got.get("body"):
            raise SystemExit("DataCite fetch failed with status " + str(got.get("status")))
        doc = json.loads(got["body"].decode("utf-8"))
        batch = items_of(doc)
        items.extend(batch)
        pages += 1
        url = str((doc.get("links") or {}).get("next") or "")
        if not batch:
            break
    if not items:
        raise SystemExit("DataCite returned no R2R cruise records")
    return items


def parse_item(item: dict) -> tuple[dict | None, str | None]:
    """Return (record, skip_reason). record is None when the row cannot be used."""
    attrs = item.get("attributes") if isinstance(item.get("attributes"), dict) else item
    if not isinstance(attrs, dict):
        return None, "not a DataCite record"
    publisher = str(attrs.get("publisher") or "")
    if publisher and PUBLISHER_MARK not in publisher.lower():
        return None, "publisher is not R2R"
    types = attrs.get("types") if isinstance(attrs.get("types"), dict) else {}
    if types.get("resourceTypeGeneral") not in (None, "Event"):
        return None, "not an Event"
    if types.get("resourceType") not in (None, "Field_expedition"):
        return None, "not a Field_expedition"
    doi = str(attrs.get("doi") or "").strip()
    if not DOI_RE.fullmatch(doi):
        return None, "DOI is not an R2R 10.7284 record"
    titles = attrs.get("titles") if isinstance(attrs.get("titles"), list) else []
    title0 = ""
    if titles and isinstance(titles[0], dict):
        title0 = str(titles[0].get("title") or "").strip()
    title_match = TITLE_RE.match(title0)
    title_cid = cruise_id_of(title_match.group(1)) if title_match else None
    vessel = title_match.group(2).strip() if title_match else ""
    cid = None
    identifiers = attrs.get("identifiers") if isinstance(attrs.get("identifiers"), list) else []
    for ident in identifiers:
        if not isinstance(ident, dict):
            continue
        match = CRUISE_URL_RE.search(str(ident.get("identifier") or "").strip())
        if match:
            cid = cruise_id_of(match.group(1))
            if cid:
                break
    if not cid:
        cid = title_cid
    if not cid:
        return None, "no cruise id"
    if not vessel:
        return None, "no vessel name"
    start = end = None
    dates = attrs.get("dates") if isinstance(attrs.get("dates"), list) else []
    for row in dates:
        if not isinstance(row, dict) or row.get("dateType") != "Collected":
            continue
        parts = str(row.get("date") or "").split("/")
        start = iso_day(parts[0]) if parts else None
        end = iso_day(parts[-1]) if parts else None
        break
    if not start or not end:
        return None, "no collected dates"
    if end < start:
        return None, "end date is before the start date"
    abstract = ""
    descriptions = attrs.get("descriptions") if isinstance(attrs.get("descriptions"), list) else []
    for desc in descriptions:
        if not isinstance(desc, dict):
            continue
        if str(desc.get("descriptionType") or "") != "Abstract":
            continue
        text = desc.get("description")
        if text:
            abstract = str(text).strip()
            break
    return {
        "doi": doi,
        "cid": cid,
        "vessel": vessel,
        "start": start,
        "end": end,
        "abstract": abstract,
    }, None


def known_identities(root: Path) -> tuple[set, set]:
    """Cruise ids and DOIs already published from the R2R ingest or cruise files."""
    dois = set()
    cids = set()
    staging = root / R2R_STAGING
    if staging.exists():
        doc = S.load_json(staging)
        for entry in doc.get("entries") or []:
            if not isinstance(entry, dict):
                continue
            cid = S.entry_cruise_id(entry)
            if cid:
                cids.add(cid)
            doi = S.entry_doi(entry)
            if doi:
                dois.add(doi)
    cruise_dir = root / CRUISE_DIR
    if cruise_dir.is_dir():
        for path in cruise_dir.glob("MV-*.json"):
            doc = S.load_json(path)
            columns = doc.get("columns") or []
            if "id" not in columns:
                continue
            id_at = columns.index("id")
            doi_at = columns.index("doi") if "doi" in columns else None
            for row in doc.get("cruises") or []:
                if not isinstance(row, list) or id_at >= len(row):
                    continue
                cid = str(row[id_at] or "").strip()
                if cid:
                    cids.add(cid)
                if doi_at is not None and doi_at < len(row) and row[doi_at]:
                    dois.add(norm_doi(row[doi_at]))
    return dois, cids


def load_excludes(root: Path) -> dict:
    """Reviewed DOI excludes. Missing file means none."""
    path = root / EXCLUDES
    if not path.exists():
        return {}
    doc = S.load_json(path)
    out = {}
    for row in doc.get("dois") or []:
        if not isinstance(row, dict):
            continue
        doi = norm_doi(row.get("doi") or "")
        if not doi:
            continue
        out[doi] = {
            "reason": str(row.get("reason") or "reviewed exclude"),
            "decided": str(row.get("decided") or ""),
        }
    return out


def drop_excluded(records: list, excludes: dict, skipped: list, counts: dict) -> list:
    """Skip reviewed DOIs. Other same-date DataCite rows stay."""
    counts["excluded"] = 0
    if not excludes:
        return records
    kept = []
    for record in records:
        rule = excludes.get(norm_doi(record.get("doi") or ""))
        if not rule:
            kept.append(record)
            continue
        counts["excluded"] += 1
        row = {
            "doi": record["doi"],
            "cruise_id": record["cid"],
            "vessel": record["vessel"],
            "reason": rule["reason"],
        }
        if rule.get("decided"):
            row["decided"] = rule["decided"]
        skipped.append(row)
    skipped.sort(key=lambda row: (row.get("doi") or "", row.get("reason") or ""))
    return kept


def drop_old_excluded(old_entries: list, excludes: dict) -> list:
    """Do not keep an excluded DOI as a cancelled future row."""
    if not excludes:
        return old_entries
    kept = []
    for entry in old_entries:
        if not isinstance(entry, dict):
            kept.append(entry)
            continue
        doi = S.entry_doi(entry)
        if doi and norm_doi(doi) in excludes:
            continue
        kept.append(entry)
    return kept


def load_datacite_aliases(root: Path, valid_ids: set[str]) -> dict:
    """US MFP aliases, then the DataCite-only table.

    The DataCite table is not read by the MFP importer.
    """
    aliases = load_aliases(root, valid_ids) if (root / ALIASES).exists() else {}
    if (root / DATACITE_ALIASES).exists():
        aliases.update(load_aliases(root, valid_ids, DATACITE_ALIASES))
    return aliases


norm_cruise_key = S.norm_cruise_key
title_key = S.title_key
titles_near = S.titles_near
title_is_only_an_id = S.title_is_only_an_id
likely_duplicate = S.likely_duplicate


def site_cruise_index(root: Path) -> dict:
    """Existing R2R cruises keyed by vessel id and identical start and end."""
    index = {}

    def add(vessel_id, start, end, cid, title) -> None:
        if not vessel_id or not start or not end or not cid:
            return
        key = (str(vessel_id), str(start)[:10], str(end)[:10])
        rows = index.setdefault(key, [])
        if any(row["cid"] == cid for row in rows):
            return
        rows.append({"cid": cid, "title": title or ""})

    staging = root / R2R_STAGING
    if staging.exists():
        doc = S.load_json(staging)
        for entry in doc.get("entries") or []:
            if not isinstance(entry, dict):
                continue
            asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
            add(asset.get("id"), entry.get("start"), entry.get("end"), S.entry_cruise_id(entry), entry.get("title") or "")
    cruise_dir = root / CRUISE_DIR
    if cruise_dir.is_dir():
        for path in sorted(cruise_dir.glob("MV-*.json")):
            doc = S.load_json(path)
            columns = doc.get("columns") or []
            if "id" not in columns:
                continue
            id_at = columns.index("id")
            name_at = columns.index("name") if "name" in columns else None
            dep_at = columns.index("dep") if "dep" in columns else None
            arr_at = columns.index("arr") if "arr" in columns else None
            for row in doc.get("cruises") or []:
                if not isinstance(row, list) or id_at >= len(row):
                    continue
                cid = str(row[id_at] or "").strip()
                title = str(row[name_at]).strip() if name_at is not None and name_at < len(row) and row[name_at] else ""
                start = str(row[dep_at] or "")[:10] if dep_at is not None and dep_at < len(row) else ""
                end = str(row[arr_at] or "")[:10] if arr_at is not None and arr_at < len(row) else ""
                add(path.stem, start, end, cid, title)
    return index


def likely_duplicate(record: dict, vessel_id: str | None, index: dict) -> str | None:
    """Skip a same-ship same-date row that is a likely or ambiguous duplicate.

    A different id and a clearly different title on those dates is kept.
    """
    if not vessel_id:
        return None
    hits = index.get((vessel_id, record["start"], record["end"])) or []
    if not hits:
        return None
    new_key = norm_cruise_key(record.get("cid") or "")
    for hit in hits:
        if new_key and new_key == norm_cruise_key(hit["cid"]):
            return "likely duplicate of " + hit["cid"]
    for hit in hits:
        if titles_near(record.get("abstract") or "", hit.get("title") or ""):
            return "likely duplicate of " + hit["cid"]
    for hit in hits:
        if title_is_only_an_id(hit.get("title") or "", hit["cid"], record.get("cid") or "") or title_is_only_an_id(
            record.get("abstract") or "", record.get("cid") or "", hit["cid"]
        ):
            return "likely duplicate of " + hit["cid"]
    return None


def drop_likely_duplicates(records: list, idx: dict, aliases: dict, index: dict, skipped: list, counts: dict) -> list:
    kept = []
    counts["likely_duplicate"] = 0
    for record in records:
        vessel_id, _reason = resolve_ship(record["vessel"], idx, aliases)
        reason = likely_duplicate(record, vessel_id, index)
        if reason:
            counts["likely_duplicate"] += 1
            skipped.append(
                {
                    "doi": record["doi"],
                    "cruise_id": record["cid"],
                    "vessel": record["vessel"],
                    "reason": reason,
                }
            )
            continue
        kept.append(record)
    skipped.sort(key=lambda row: (row.get("doi") or "", row.get("reason") or ""))
    return kept


def classify(records: list, known_dois: set, known_cids: set) -> tuple[list, list, dict]:
    """Split parsed records into rows to add and rows to skip."""
    chosen = []
    skipped = []
    seen_doi = set()
    counts = {"parsed": 0, "already_present": 0, "in_port": 0, "duplicate_doi": 0, "unparsed": 0}
    for record, reason in records:
        if record is None:
            counts["unparsed"] += 1
            if reason:
                skipped.append({"reason": reason})
            continue
        counts["parsed"] += 1
        doi_key = norm_doi(record["doi"])
        if doi_key in seen_doi:
            counts["duplicate_doi"] += 1
            continue
        seen_doi.add(doi_key)
        if doi_key in known_dois or record["cid"] in known_cids:
            counts["already_present"] += 1
            continue
        if IN_PORT_RE.fullmatch(record["cid"]):
            counts["in_port"] += 1
            skipped.append(
                {
                    "doi": record["doi"],
                    "cruise_id": record["cid"],
                    "vessel": record["vessel"],
                    "reason": IN_PORT_REASON,
                }
            )
            continue
        chosen.append(record)
    chosen.sort(key=lambda row: (row["start"], row["doi"]))
    skipped.sort(key=lambda row: (row.get("doi") or "", row.get("reason") or ""))
    return chosen, skipped, counts


def build_entry(record: dict, vessel_id: str | None, retrieved: str) -> dict:
    title = S.clean_text(record.get("abstract"), 500)
    return S.make_entry(
        eid="datacite:" + record["doi"],
        kind="cruise",
        asset_type="ship",
        asset_id=vessel_id,
        name_as_published=record["vessel"],
        start=record["start"],
        end=record["end"],
        precision="date",
        source_url="https://doi.org/" + record["doi"],
        source_type=SOURCE_ID,
        retrieved=retrieved,
        ingest_method="api",
        license_note=S.R2R_LICENSE_NOTE,
        status=S.r2r_status(record["end"] or record["start"]),
        r2r_cruise_id=record["cid"],
        title=title,
        confidence="machine",
    )


def entries_from(records: list, idx: dict, aliases: dict, retrieved: str) -> tuple[list, list]:
    entries = []
    unmatched = []
    seen_names = set()
    for record in records:
        vessel_id, reason = resolve_ship(record["vessel"], idx, aliases)
        if not vessel_id and record["vessel"] not in seen_names:
            seen_names.add(record["vessel"])
            unmatched.append(
                {
                    "source": SOURCE_ID,
                    "asset_type": "ship",
                    "name_as_published": record["vessel"],
                    "reason": reason,
                }
            )
        entries.append(build_entry(record, vessel_id, retrieved))
    entries.sort(key=lambda entry: (entry.get("start") or "", entry.get("id") or ""))
    return entries, unmatched


def stored_entries(root: Path) -> list:
    path = root / STAGING
    if not path.exists():
        return []
    doc = S.load_json(path)
    return list(doc.get("entries") or [])


def drop_now_on_r2r(old_entries: list, known_dois: set, known_cids: set) -> list:
    """A row that the R2R ingest now carries is not kept here as cancelled."""
    kept = []
    for entry in old_entries:
        cid = S.entry_cruise_id(entry)
        doi = S.entry_doi(entry)
        if (cid and cid in known_cids) or (doi and doi in known_dois):
            continue
        kept.append(entry)
    return kept


def drop_old_likely_duplicates(old_entries: list, index: dict) -> list:
    """Do not cancel a retained row that is a likely duplicate of a site cruise.

    Uses the same matcher as drop_likely_duplicates. Exact DOI and cruise id
    matches are already removed by drop_now_on_r2r.
    """
    kept = []
    for entry in old_entries:
        if not isinstance(entry, dict):
            kept.append(entry)
            continue
        asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
        if likely_duplicate(S.entry_duplicate_record(entry), asset.get("id"), index):
            continue
        kept.append(entry)
    return kept


def write_staging(root: Path, entries, unmatched, skipped, retrieved: str, counts: dict, signal: dict) -> None:
    doc = {
        "schema": S.SCHEMA,
        "source": SOURCE_ID,
        "label": SOURCE_LABEL,
        "retrieved": retrieved,
        "license_note": S.R2R_LICENSE_NOTE,
        "note": NOTE,
        "counts": counts,
        "signals": signal,
        "unmatched": unmatched,
        "skipped": skipped,
        "entries": [S.compact_entry(entry) for entry in entries],
    }
    S.write_json(root / STAGING, doc)
    state = S.load_state(root / STATE)
    state["sources"][SOURCE_ID] = signal
    S.write_json(root / STATE, state)


def import_items(root: Path, items: list, check: bool, idx: dict | None = None, aliases: dict | None = None) -> int:
    retrieved = S.now_iso()
    signal = signal_for(items, retrieved)
    state = S.load_state(root / STATE)
    stored = (state.get("sources") or {}).get(SOURCE_ID) or {}
    cheap = S.cheap_unchanged(stored, signal)
    if idx is None:
        idx = S.directory_indexes(root)
    if aliases is None:
        aliases = load_datacite_aliases(root, set(idx["names"]))
    known_dois, known_cids = known_identities(root)
    parsed = [parse_item(item) for item in items]
    chosen, skipped, counts = classify(parsed, known_dois, known_cids)
    excludes = load_excludes(root)
    chosen = drop_excluded(chosen, excludes, skipped, counts)
    cruise_index = site_cruise_index(root)
    chosen = drop_likely_duplicates(chosen, idx, aliases, cruise_index, skipped, counts)
    entries, unmatched = entries_from(chosen, idx, aliases, retrieved)
    old = stored_entries(root)
    # Check and write select the same rows. A future row that leaves DataCite
    # stays cancelled. A row the R2R ingest now carries is dropped, not cancelled,
    # including a same-ship same-date likely duplicate still present in DataCite.
    old_for_keep = drop_now_on_r2r(old, known_dois, known_cids)
    old_for_keep = drop_old_likely_duplicates(old_for_keep, cruise_index)
    old_for_keep = drop_old_excluded(old_for_keep, excludes)
    entries = S.apply_removed_future(old_for_keep, entries)
    counts["entries"] = len(entries)
    counts["unmatched_vessels"] = len(unmatched)
    counts["datacite_records"] = len(items)
    diff = S.diff_entries(old, entries)
    if check:
        S.print_check_report(SOURCE_ID, signal, cheap, diff, {"counts": counts})
        return S.EXIT_CHANGED if S.diff_changed(diff) else S.EXIT_NOCHANGE
    write_staging(root, entries, unmatched, skipped, retrieved, counts, signal)
    print(
        "datacite wrote",
        counts["entries"],
        "entries,",
        counts["already_present"],
        "already on the site,",
        counts["in_port"],
        "in-port periods skipped,",
        counts["unmatched_vessels"],
        "unmatched vessel names",
    )
    return 0


def run(root: Path, offline: Path | None, check: bool) -> int:
    items = load_offline_items(offline) if offline else fetch_live()
    return import_items(root, items, check)


def _item(doi, cid, vessel, start, end, abstract=None, identifier=True, publisher=True):
    attrs = {
        "doi": doi,
        "titles": [{"title": "Cruise " + cid + " on " + vessel}],
        "dates": [{"date": start + "/" + end, "dateType": "Collected"}],
        "descriptions": [{"descriptionType": "Abstract"}],
        "identifiers": [],
        "types": {"resourceType": "Field_expedition", "resourceTypeGeneral": "Event"},
        "publisher": "Rolling Deck to Repository (R2R) Program" if publisher else "Other Publisher",
    }
    if abstract:
        attrs["descriptions"] = [{"description": abstract, "descriptionType": "Abstract"}]
    if identifier:
        attrs["identifiers"] = [{"identifier": "http://data.rvdata.us/id/cruise/" + cid, "identifierType": "URL"}]
    return {"attributes": attrs}


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))
        print(("ok " if pred else "FAIL ") + name + ((" " + str(info)) if info and not pred else ""))

    empty = parse_item(_item("10.7284/910558", "AT50-16Transit", "RV Atlantis", "2023-09-21", "2023-09-21"))
    ok("empty abstract parses", empty[0] and empty[0]["abstract"] == "" and empty[0]["cid"] == "AT50-16Transit")
    ok("empty abstract dates and vessel", empty[0]["start"] == "2023-09-21" and empty[0]["end"] == "2023-09-21" and empty[0]["vessel"] == "RV Atlantis")
    titled = parse_item(_item("10.7284/905490", "NBP0304B", "RV Nathaniel B. Palmer", "2003-08-22", "2003-09-08", abstract="POTATOE \u2013 leg"))
    ok("title mapping keeps the abstract", titled[0] and titled[0]["abstract"].startswith("POTATOE"))
    no_ident = parse_item(_item("10.7284/908968", "WS19113", "RV F.G. Walton Smith", "2019-04-23", "2019-04-24", abstract="WS19113", identifier=False))
    ok("cruise id falls back to the DataCite title", no_ident[0] and no_ident[0]["cid"] == "WS19113")
    foreign = parse_item(_item("10.7284/1", "XX1", "RV Other", "2020-01-01", "2020-01-02", publisher=False))
    ok("non-R2R publisher is skipped", foreign[0] is None)

    idx = {
        "by_name": {
            "atlantis ii": ["MV-0113"],
            "rachel carson": ["MV-0873", "MV-0874"],
            "townsend cromwell": ["MV-1083"],
        },
        "aliases": {},
        "names": {"MV-0113": "Atlantis II", "MV-0112": "Atlantis", "MV-0873": "Rachel Carson", "MV-0874": "Rachel Carson", "MV-1083": "Townsend Cromwell"},
    }
    aliases = {"atlantis": {"id": "MV-0112", "name": "Atlantis", "note": ""}}
    ok("reviewed alias links RV Atlantis", resolve_ship("RV Atlantis", idx, aliases)[0] == "MV-0112")
    ok("Atlantis II uses the directory name", resolve_ship("Atlantis II", idx, aliases)[0] == "MV-0113")
    ok("two Rachel Carson records stay unlinked", resolve_ship("RV Rachel Carson", idx, aliases)[0] is None)
    ok("NOAAS prefix is not stripped", resolve_ship("NOAAS Townsend Cromwell", idx, aliases)[0] is None)

    real = S.directory_indexes(S.ROOT)
    real_aliases = load_aliases(S.ROOT, set(real["names"]))
    ok("directory Atlantis II is MV-0113", resolve_ship("Atlantis II", real, real_aliases)[0] == "MV-0113")
    ok("directory SSP Kaimalino is MV-1192", resolve_ship("SSP Kaimalino", real, real_aliases)[0] == "MV-1192")
    ok("directory RV Na'Ina is MV-1193", resolve_ship("RV Na'Ina", real, real_aliases)[0] == "MV-1193")
    ok("directory RV Kila is MV-0523", resolve_ship("RV Kila", real, real_aliases)[0] == "MV-0523")
    ok("US MFP table leaves NOAAS Townsend Cromwell unmatched", resolve_ship("NOAAS Townsend Cromwell", real, real_aliases)[0] is None)
    ok(
        "US MFP table maps RV Rachel Carson to the UW ship",
        resolve_ship("RV Rachel Carson", real, real_aliases)[0] == "MV-0874"
        and resolve_ship("Rachel Carson", real, real_aliases)[0] == "MV-0874",
    )
    ok("directory RV Atlantis is MV-0112", resolve_ship("RV Atlantis", real, real_aliases)[0] == "MV-0112")
    dc_aliases = load_datacite_aliases(S.ROOT, set(real["names"]))
    ok(
        "DataCite alias links Rachel Carson to the UW ship",
        resolve_ship("RV Rachel Carson", real, dc_aliases)[0] == "MV-0874"
        and resolve_ship("Rachel Carson", real, dc_aliases)[0] == "MV-0874",
    )
    ok(
        "DataCite alias links NOAAS Townsend Cromwell",
        resolve_ship("NOAAS Townsend Cromwell", real, dc_aliases)[0] == "MV-1083",
    )
    ok(
        "DataCite alias does not select the MBARI Rachel Carson",
        resolve_ship("RV Rachel Carson", real, dc_aliases)[0] != "MV-0873"
        and real_aliases.get("rachel carson", {}).get("id") == "MV-0874",
    )
    rc_row = {"doi": "10.7284/909463", "cid": "RC0057A", "vessel": "RV Rachel Carson", "start": "2021-06-19", "end": "2021-06-20", "abstract": "PSO for Langseth"}
    hot_row = {"doi": "10.7284/907013", "cid": "HOT-044", "vessel": "NOAAS Townsend Cromwell", "start": "1993-01-18", "end": "1993-01-22", "abstract": "Hawaii Ocean Timeseries (HOT), Cruise 44"}
    linked_rows, _linked_un = entries_from([rc_row, hot_row], real, dc_aliases, "2026-12-14T00:00:00Z")
    linked_by = {entry["r2r_cruise_id"]: entry for entry in linked_rows}
    kept_mbari, _mbari_un = entries_from([rc_row], real, real_aliases, "2026-12-14T00:00:00Z")
    ok(
        "RC0057A and HOT-044 link through the DataCite table",
        linked_by["RC0057A"]["asset"]["id"] == "MV-0874"
        and linked_by["RC0057A"]["asset"]["name_as_published"] == "RV Rachel Carson"
        and linked_by["HOT-044"]["asset"]["id"] == "MV-1083"
        and linked_by["HOT-044"]["asset"]["name_as_published"] == "NOAAS Townsend Cromwell",
    )
    ok(
        "the same Rachel Carson name maps to the UW ship from the MFP table and stays off MV-0873",
        kept_mbari[0]["asset"]["id"] == "MV-0874",
    )

    items = [
        _item("10.7284/910558", "AT50-16Transit", "RV Atlantis", "2023-09-21", "2023-09-21"),
        _item("10.7284/905490", "NBP0304B", "RV Nathaniel B. Palmer", "2003-08-22", "2003-09-08", abstract="POTATOE \u2013 leg"),
        _item("10.7284/909124", "EN667y", "RV Endeavor", "2021-04-24", "2021-05-14", abstract="Task Force Ocean", identifier=False),
        _item("10.7284/909034", "SKQ202001P", "RV Sikuliaq", "2020-01-01", "2020-02-17", abstract="Seattle Port at dock", identifier=False),
        _item("10.7284/910992", "PE26-00", "RV Pelican", "2025-06-14", "2025-07-06", abstract="LISTEN full"),
        _item("10.7284/910928", "PE25-28", "RV Pelican", "2025-06-14", "2025-07-06", abstract="LISTEN short..."),
    ]
    parsed = [parse_item(item) for item in items]
    chosen, skipped, counts = classify(parsed, set(), {"EN667y"})
    ids = [row["cid"] for row in chosen]
    ok("known cruise id is not added", "EN667y" not in ids and counts["already_present"] == 1)
    ok("in-port period is not added", "SKQ202001P" not in ids and counts["in_port"] == 1 and skipped and skipped[0]["cruise_id"] == "SKQ202001P")
    ok("classify still returns both same-date pelican cruises", ids.count("PE26-00") == 1 and ids.count("PE25-28") == 1)
    excludes = load_excludes(S.ROOT)
    ok(
        "exclude list records the PE26-00 decision",
        excludes.get("10.7284/910992", {}).get("reason")
        == "duplicate of PE25-28 (10.7284/910928): same ship, dates, ports and project leader"
        and excludes.get("10.7284/910992", {}).get("decided") == "2026-12-14"
        and "10.7284/910928" not in excludes,
    )
    chosen = drop_excluded(chosen, excludes, skipped, counts)
    ids = [row["cid"] for row in chosen]
    skipped_reason = {row.get("doi"): row.get("reason") for row in skipped}
    ok(
        "reviewed exclude drops PE26-00 and keeps PE25-28",
        "PE26-00" not in ids and ids.count("PE25-28") == 1 and counts["excluded"] == 1
        and skipped_reason.get("10.7284/910992")
        == "duplicate of PE25-28 (10.7284/910928): same ship, dates, ports and project leader",
    )
    other_same_date = drop_excluded(
        [
            {"doi": "10.7284/910001", "cid": "AA1", "vessel": "RV Pelican", "start": "2025-06-14", "end": "2025-07-06"},
            {"doi": "10.7284/910002", "cid": "AA2", "vessel": "RV Pelican", "start": "2025-06-14", "end": "2025-07-06"},
        ],
        excludes,
        [],
        {},
    )
    ok(
        "same-date DataCite rows that are not excluded are both kept",
        [row["cid"] for row in other_same_date] == ["AA1", "AA2"],
    )
    excluded_future = build_entry(
        {"doi": "10.7284/910992", "cid": "PE26-00", "vessel": "RV Pelican", "start": "2027-06-14", "end": "2027-07-06", "abstract": ""},
        "MV-0789",
        "2026-12-14T00:00:00Z",
    )
    kept_old = drop_old_excluded([excluded_future], excludes)
    retained_ex = S.apply_removed_future(kept_old, [], today=date(2026, 12, 14))
    ok("an excluded future DOI is removed and not cancelled", kept_old == [] and retained_ex == [])
    built, unmatched = entries_from(chosen, idx, aliases, "2026-12-14T00:00:00Z")
    by_id = {entry["id"]: entry for entry in built}
    sample = by_id["datacite:10.7284/910558"]
    ok("DOI link", sample["source"]["url"] == "https://doi.org/10.7284/910558" and sample["source"]["type"] == "datacite")
    ok("license note matches R2R", sample["license_note"] == S.R2R_LICENSE_NOTE)
    ok("empty title is omitted", "title" not in S.compact_entry(sample))
    ok("no ports chief scientist funding or institution", not any(key in sample for key in ("ports", "chief_scientist", "funding", "institution_id", "pi")))
    folded = by_id["datacite:10.7284/905490"]["title"]
    ok("abstract dash is folded", folded == "POTATOE - leg" and "\u2013" not in folded)
    ok(
        "PE25-28 has no invented port and PE26-00 is not built",
        "ports" not in by_id["datacite:10.7284/910928"] and "datacite:10.7284/910992" not in by_id,
    )

    ok("normalized id drops a hyphen", norm_cruise_key("TN-427") == norm_cruise_key("TN427") == "tn427")
    ok("normalized id drops a _suffix", norm_cruise_key("AR100_Pioneer") == norm_cruise_key("AR100") == "ar100")
    ok("normalized id drops a trailing letter suffix", norm_cruise_key("TN411B") == "tn411" and norm_cruise_key("HRS1702KB") == "hrs1702")
    site = site_cruise_index(S.ROOT)
    dup_cases = [
        ("TN-427", "RV Thomas G. Thompson", "2023-12-30", "2024-01-11", "Sr. Thesis Cruise UW", "TN427"),
        ("AR100_Pioneer", "RV Neil Armstrong", "2026-04-25", "2026-05-12", "OOI-Pioneer Spring 2026", "AR100"),
        ("HRS1702", "RV Hugh R. Sharp", "2017-03-04", "2017-04-08", "Seabed Acoustics", "HRS1702KB"),
        ("TN411B", "RV Thomas G. Thompson", "2023-01-13", "2023-01-19", "Relocation of vessel to begin operations in the southern and western Pacific including multibeam pat", "TN411"),
        ("KM2122", "RV Kilo Moana", "2022-01-15", "2022-02-22", "Collaborative Research: Do improved absolute plate motion models based on Cretaceous Western Pacific seamounts relate Louisville to Ontong-Java?", "KM2201"),
        ("WS19274", "RV F.G. Walton Smith", "2019-10-04", "2019-10-07", "27N Cable Calibration", "WS19277"),
    ]
    for cid, vessel, start, end, abstract, expect in dup_cases:
        vid, _why = resolve_ship(vessel, real, real_aliases)
        got = likely_duplicate({"cid": cid, "vessel": vessel, "start": start, "end": end, "abstract": abstract}, vid, site)
        ok(cid + " is a likely duplicate", got == "likely duplicate of " + expect, got)
    for cid, vessel, start, end, abstract in (
        ("TN391B", "RV Thomas G. Thompson", "2021-06-08", "2021-06-18", "seep larval dispersa"),
        ("EN697", "RV Endeavor", "2023-02-02", "2023-03-06", "Rapid-Mocha 2023"),
    ):
        vid, _why = resolve_ship(vessel, real, real_aliases)
        got = likely_duplicate({"cid": cid, "vessel": vessel, "start": start, "end": end, "abstract": abstract}, vid, site)
        ok(cid + " is kept", got is None, got)
    distinct = {
        ("MV-1", "2020-01-01", "2020-01-02"): [{"cid": "AB1", "title": "Alpha survey of the shelf"}],
    }
    ok(
        "different title and id on the same dates is kept",
        likely_duplicate(
            {"cid": "ZZ9", "start": "2020-01-01", "end": "2020-01-02", "abstract": "A different mooring service"},
            "MV-1",
            distinct,
        )
        is None,
    )

    import tempfile

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        (root / "data" / "sources" / "schedules").mkdir(parents=True)
        (root / "data" / "r2r" / "cruises").mkdir(parents=True)
        S.write_json(
            root / R2R_STAGING,
            {"entries": [{"id": "r2r:EN667y", "r2r_cruise_id": "EN667y", "project": "10.7284/909124", "source": {"type": "r2r", "url": "https://www.rvdata.us/search/cruise/EN667y"}}]},
        )
        first = import_items(root, items, False, idx=idx, aliases=aliases)
        staging = (root / STAGING).read_text(encoding="utf-8")
        state_text = (root / STATE).read_text(encoding="utf-8")
        doc = json.loads(staging)
        ok("write exits 0", first == 0)
        ok("staging omits the known id and the in-port period", all(entry["r2r_cruise_id"] not in ("EN667y", "SKQ202001P") for entry in doc["entries"]))
        ok("staging keeps the empty-title cruise", any(entry["id"] == "datacite:10.7284/910558" and "title" not in entry for entry in doc["entries"]))
        second = import_items(root, items, True, idx=idx, aliases=aliases)
        ok("check with the same payload exits 0", second == S.EXIT_NOCHANGE)
        ok("check does not write", (root / STAGING).read_text(encoding="utf-8") == staging and (root / STATE).read_text(encoding="utf-8") == state_text)
        extra = items + [_item("10.7284/911541", "AR100_Pioneer", "RV Neil Armstrong", "2026-04-25", "2026-05-12", abstract="OOI-Pioneer Spring 2026")]
        third = import_items(root, extra, True, idx=idx, aliases=aliases)
        ok("check exits 10 when a cruise is added", third == S.EXIT_CHANGED)
        ok("changed check still does not write", (root / STAGING).read_text(encoding="utf-8") == staging)

        import contextlib
        import io

        import check_schedules

        def check_report(payload):
            buf = io.StringIO()
            with contextlib.redirect_stdout(buf):
                code = import_items(root, payload, True, idx=idx, aliases=aliases)
            text = buf.getvalue()
            report, _end = json.JSONDecoder().raw_decode(text[text.find("{") :])
            return code, report, text.strip().splitlines()[-1]

        future_item = _item("10.7284/999999", "FUT1", "RV Atlantis", "2027-04-01", "2027-04-10", abstract="Future leg")
        gone_item = _item("10.7284/999997", "GONE1", "RV Atlantis", "2027-08-01", "2027-08-05", abstract="Leaves DataCite")
        with_future = items + [future_item, gone_item]
        wrote_future = import_items(root, with_future, False, idx=idx, aliases=aliases)
        staging_future = (root / STAGING).read_text(encoding="utf-8")
        state_future = (root / STATE).read_text(encoding="utf-8")
        same_future, _same_report, _same_line = check_report(with_future)
        ok("future cruises write", wrote_future == 0)
        ok("unchanged payload that includes a future cruise exits 0", same_future == S.EXIT_NOCHANGE)
        r2r_doc = json.loads((root / R2R_STAGING).read_text(encoding="utf-8"))
        r2r_doc["entries"].append(
            {
                "id": "r2r:FUT1",
                "r2r_cruise_id": "FUT1",
                "project": "10.7284/999999",
                "source": {"type": "r2r", "url": "https://www.rvdata.us/search/cruise/FUT1"},
            }
        )
        S.write_json(root / R2R_STAGING, r2r_doc)
        known_code, known_report, known_line = check_report(with_future)
        known_diff = known_report["diff"]
        known_changed = [row["id"] for row in known_diff["changed"]]
        ok(
            "check exits 10 when the payload is unchanged and the cruise is now on R2R",
            known_code == S.EXIT_CHANGED and known_report.get("cheap_unchanged") is True,
            known_line,
        )
        ok(
            "check drops the row now on R2R instead of cancelling it",
            "datacite:10.7284/999999" in known_diff["removed"] and "datacite:10.7284/999999" not in known_changed,
            known_diff["counts"],
        )
        ok(
            "identity check does not write",
            (root / STAGING).read_text(encoding="utf-8") == staging_future and (root / STATE).read_text(encoding="utf-8") == state_future,
        )
        without_gone = items + [future_item]
        gone_code, gone_report, _gone_line = check_report(without_gone)
        gone_diff = gone_report["diff"]
        gone_status = [row for row in gone_diff["changed"] if row["id"] == "datacite:10.7284/999997"]
        ok(
            "a future row that leaves DataCite is cancelled in check, and the R2R row stays removed",
            gone_code == S.EXIT_CHANGED
            and "datacite:10.7284/999999" in gone_diff["removed"]
            and "datacite:10.7284/999997" not in gone_diff["removed"]
            and gone_status
            and gone_status[0]["to"]["status"] == "cancelled",
            gone_diff["counts"],
        )
        for name, obj in (
            ("vessels.json", []),
            ("vessel_extra.json", {}),
            ("vessel_status.json", {"vessels": {}}),
            ("platforms.json", {"platforms": []}),
            ("vans.json", {"vans": []}),
            ("institutions.json", {"institutions": []}),
            ("ports.json", {"ports": []}),
        ):
            S.write_json(root / "data" / name, obj)
        offline = root / "offline"
        offline.mkdir()
        (offline / "datacite.json").write_text(json.dumps({"data": with_future}), encoding="utf-8")
        sched_row = check_schedules.run_one("import_schedule_datacite.py", root, ["--offline", str(offline)])
        ok(
            "check_schedules reports the importer changed from the exit code",
            sched_row["exit"] == S.EXIT_CHANGED
            and check_schedules.combine([sched_row]) == S.EXIT_CHANGED
            and "removed" in sched_row["summary"],
            {"exit": sched_row["exit"], "summary": sched_row["summary"], "stderr": sched_row["stderr"]},
        )
        ok(
            "check_schedules does not write",
            (root / STAGING).read_text(encoding="utf-8") == staging_future,
        )
        import_items(root, with_future, False, idx=idx, aliases=aliases)
        written = {entry["id"]: entry for entry in json.loads((root / STAGING).read_text(encoding="utf-8"))["entries"]}
        ok(
            "a real import drops the same R2R row and does not cancel it",
            "datacite:10.7284/999999" not in written and written["datacite:10.7284/999997"]["status"] != "cancelled",
        )
        r2r_variant = json.loads((root / R2R_STAGING).read_text(encoding="utf-8"))
        r2r_variant["entries"].append(
            {
                "id": "r2r:TN427",
                "r2r_cruise_id": "TN427",
                "start": "2024-02-01",
                "end": "2024-02-10",
                "title": "Sr. Thesis Cruise UW",
                "asset": {"id": "MV-0112", "type": "ship"},
                "source": {"type": "r2r", "url": "https://www.rvdata.us/search/cruise/TN427"},
            }
        )
        S.write_json(root / R2R_STAGING, r2r_variant)
        variant_item = _item("10.7284/910225", "TN-427", "RV Atlantis", "2024-02-01", "2024-02-10", abstract="Sr. Thesis Cruise UW")
        kept_leg = _item("10.7284/909442", "TN391B", "RV Atlantis", "2024-03-01", "2024-03-08", abstract="seep larval dispersa")
        import_items(root, [variant_item, kept_leg], False, idx=idx, aliases=aliases)
        variant_doc = json.loads((root / STAGING).read_text(encoding="utf-8"))
        variant_ids = {entry.get("r2r_cruise_id") for entry in variant_doc["entries"]}
        variant_reasons = {row.get("cruise_id"): row.get("reason") for row in variant_doc.get("skipped") or []}
        ok(
            "import skips a same-date id variant and keeps a different-date leg",
            "TN-427" not in variant_ids
            and variant_reasons.get("TN-427") == "likely duplicate of TN427"
            and "TN391B" in variant_ids,
            variant_reasons.get("TN-427"),
        )
        future_variant = _item(
            "10.7284/910225", "TN-427", "RV Atlantis", "2027-06-01", "2027-06-10", abstract="Sr. Thesis Cruise UW"
        )
        import_items(root, [future_variant], False, idx=idx, aliases=aliases)
        staged_variant = {
            entry["id"]: entry for entry in json.loads((root / STAGING).read_text(encoding="utf-8"))["entries"]
        }
        ok(
            "future variant is staged before the R2R twin exists",
            staged_variant.get("datacite:10.7284/910225", {}).get("status") != "cancelled"
            and "datacite:10.7284/910225" in staged_variant,
        )
        r2r_twin = json.loads((root / R2R_STAGING).read_text(encoding="utf-8"))
        r2r_twin["entries"] = [
            row
            for row in r2r_twin["entries"]
            if row.get("id") != "r2r:TN427"
        ]
        r2r_twin["entries"].append(
            {
                "id": "r2r:TN427",
                "r2r_cruise_id": "TN427",
                "start": "2027-06-01",
                "end": "2027-06-10",
                "title": "Sr. Thesis Cruise UW",
                "asset": {"id": "MV-0112", "type": "ship"},
                "project": "10.7284/910382",
                "source": {"type": "r2r", "url": "https://www.rvdata.us/search/cruise/TN427"},
            }
        )
        S.write_json(root / R2R_STAGING, r2r_twin)
        staged_before = (root / STAGING).read_text(encoding="utf-8")
        twin_code, twin_report, twin_line = check_report([future_variant])
        twin_diff = twin_report["diff"]
        twin_changed = [row["id"] for row in twin_diff["changed"]]
        ok(
            "check removes the future variant instead of cancelling it",
            twin_code == S.EXIT_CHANGED
            and "datacite:10.7284/910225" in twin_diff["removed"]
            and "datacite:10.7284/910225" not in twin_changed,
            twin_line,
        )
        ok(
            "variant check does not write",
            (root / STAGING).read_text(encoding="utf-8") == staged_before,
        )
        (offline / "datacite.json").write_text(json.dumps({"data": [future_variant]}), encoding="utf-8")
        S.write_json(root / "data" / "vessels.json", [{"id": "MV-0112", "name": "Atlantis"}])
        twin_sched = check_schedules.run_one("import_schedule_datacite.py", root, ["--offline", str(offline)])
        ok(
            "check_schedules reports the future variant removed",
            twin_sched["exit"] == S.EXIT_CHANGED
            and check_schedules.combine([twin_sched]) == S.EXIT_CHANGED
            and "removed" in twin_sched["summary"],
            {"exit": twin_sched["exit"], "summary": twin_sched["summary"], "stderr": twin_sched["stderr"]},
        )
        import_items(root, [future_variant], False, idx=idx, aliases=aliases)
        written_twin = {
            entry["id"]: entry for entry in json.loads((root / STAGING).read_text(encoding="utf-8"))["entries"]
        }
        ok(
            "write removes the future variant and does not cancel it",
            "datacite:10.7284/910225" not in written_twin,
        )

        future = build_entry(
            {"doi": "10.7284/999999", "cid": "FUT1", "vessel": "RV Atlantis", "start": "2027-04-01", "end": "2027-04-10", "abstract": ""},
            "MV-0112",
            "2026-12-14T00:00:00Z",
        )
        past = build_entry(
            {"doi": "10.7284/999998", "cid": "PAST1", "vessel": "RV Atlantis", "start": "2020-01-01", "end": "2020-01-02", "abstract": ""},
            "MV-0112",
            "2026-12-14T00:00:00Z",
        )
        moved = build_entry(
            {"doi": "10.7284/909124", "cid": "EN667y", "vessel": "RV Endeavor", "start": "2027-01-01", "end": "2027-01-05", "abstract": ""},
            None,
            "2026-12-14T00:00:00Z",
        )
        retained = S.apply_removed_future(drop_now_on_r2r([future, past, moved], set(), {"EN667y"}), [], today=date(2026, 12, 14))
        retained_ids = {entry["id"]: entry for entry in retained}
        ok("future row missing from DataCite is cancelled", retained_ids.get("datacite:10.7284/999999", {}).get("status") == "cancelled")
        ok("past row missing from DataCite is not kept", "datacite:10.7284/999998" not in retained_ids)
        ok("row now on R2R is not cancelled here", "datacite:10.7284/909124" not in retained_ids)

    fails = [name for name, pred, _info in checks if not pred]
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return S.EXIT_ERROR
    print("self-test ok")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import DataCite R2R cruises into schedule staging")
    S.add_common_args(parser)
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    root = Path(args.root)
    try:
        offline = Path(args.offline) if args.offline else None
        return run(root, offline, args.check)
    except Exception as exc:
        print("datacite import error:", exc, file=sys.stderr)
        return S.EXIT_ERROR


if __name__ == "__main__":
    raise SystemExit(main())
