#!/usr/bin/env python3
"""Fill high-confidence gaps in data/cruises.json from recovered UNOLS schedules.

Reads data/sources/unols_wayback/schedules.csv.gz (UNOLS 1991-2007 ship
schedules recovered from Wayback Machine captures and still-public PDF URLs).
Matches a recovered row to an existing cruise only when the ship resolves to
one vessel and the start date hits exactly one legacy cruise. The end date
breaks ties and is never written back.

Fills empty cells only:
  * chief_scientist (new column; names kept as published, see NAME POLICY)
  * agency, when the recovered funding agency maps cleanly onto a spelling
    already used in cruises.json

Does not add cruises, does not change dates, ports, area, detail, discipline,
or project, and does not overwrite a non-empty value. Institution is not a
cruise field, so it is not copied.

Stdlib only. From the repo root:

  python3 tools/merge_unols_wayback.py --dry-run
  python3 tools/merge_unols_wayback.py
  python3 tools/merge_unols_wayback.py --self-test
  python3 tools/merge_unols_wayback.py --check

The merge writes data/cruises.json and refuses to run again once
chief_scientist is present, so a second run cannot rebuild provenance from
cells it has already filled. --check re-validates the committed result.
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
CRUISES_JSON = ROOT / "data" / "cruises.json"
CRUISES_JS = ROOT / "data" / "cruises.js"
VESSELS_JSON = ROOT / "data" / "vessels.json"
SOURCE_CSV = ROOT / "data" / "sources" / "unols_wayback" / "schedules.csv.gz"
PROVENANCE_JSON = ROOT / "data" / "sources" / "unols_wayback" / "provenance.json"
DIGEST_JSON = ROOT / "data" / "sources" / "unols_wayback" / "legacy_digest.json"
REPORT_JSON = ROOT / "data" / "sources" / "unols_wayback" / "merge_report.json"
SOURCE_README = ROOT / "data" / "sources" / "unols_wayback" / "README.md"
REVIEW_CSV = ROOT / "data" / "review" / "unols_unmatched_1991_2007.csv"
REVIEW_README = ROOT / "data" / "review" / "README.md"
ADDED_ROWS_JSON = ROOT / "data" / "sources" / "legacy_ship_sched" / "added_rows.json"
PI_FILLS_JSON = ROOT / "data" / "sources" / "legacy_ship_sched" / "pi_fills.json"

JS_HEADER = (
    "/* Generated from data/cruises.json so pages work when opened from disk (file://). */\n"
)
ORIGINAL_FIELDS = [
    "start",
    "end",
    "from",
    "to",
    "area",
    "detail",
    "discipline",
    "agency",
    "project",
]
IMMUTABLE_FIELDS = [
    "start",
    "end",
    "from",
    "to",
    "area",
    "detail",
    "discipline",
    "project",
]
CHIEF_FIELD = "chief_scientist"
# Stage 2 appends these after chief_scientist. They are not part of the legacy digest.
JOIN_FIELDS = ["r2r_id", "r2r_url"]
R2R_CRUISE_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,40}$")
R2R_CRUISE_PAGE = "https://www.rvdata.us/search/cruise/"
EXPECTED_ROWS = 25214
EXPECTED_SHIPS = 188

# Parsed `ship` values that are the same hull as a registry name but do not
# normalize equal to it (file-name leftovers, shortened headers, one typo).
# Keys are norm_ship() of the CSV ship column. Values are registry names.
ALIASES = {
    "ALPHA HELIX SCHEDULE": "Alpha Helix",
    "ALPHA HELIX SHIP": "Alpha Helix",
    "ALPHA HLIX SCHEDULE": "Alpha Helix",
    "BLUE FIN": "Blue Fin (Replaced by RV Savannah)",
    "BLUE FIN 99 1": "Blue Fin (Replaced by RV Savannah)",
    "BLUE HERON 99 1": "Blue Heron",
    "BLUE HERON BLUE HERON": "Blue Heron",
    "CAPE HENLOPEN 0": "Cape Henlopen",
    "EDWIN LINK 99 1": "Edwin Link",
    "HATTERAS 0": "Cape Hatteras",
    "ISELIN": "Columbus Iselin",
    "MAURICE EWING OPS": "Maurice Ewing",
    "NEW HORIZON 1": "New Horizon",
    "SEA DIVER 99 1": "Sea Diver",
    "SEWARD JOHNSON 99 1": "Seward Johnson",
    "THOMAS THOMPSON": "Thomas G. Thompson",
    "WEATHERBIRD": "Weatherbird II",
}

ALIAS_NOTES = {
    "ALPHA HELIX SCHEDULE": "Title leftover on the 2002 Alpha Helix schedule. Same cruise rows as the 'Alpha Hlix' file.",
    "ALPHA HELIX SHIP": "Title leftover on alpha_helix_95.pdf.",
    "ALPHA HLIX SCHEDULE": "Typo in the file name '2002 Alpha Hlix Schedule.pdf'. Row for row the same cruises as ALPHA HELIX SCHEDULE.",
    "BLUE FIN": "Registry name is 'Blue Fin (Replaced by RV Savannah)' (MV-0151). Not the later ship Savannah.",
    "BLUE FIN 99 1": "Stem of blue_fin_99_1.pdf. Same hull as Blue Fin.",
    "BLUE HERON 99 1": "Stem of blue_heron_99_1.pdf.",
    "BLUE HERON BLUE HERON": "Doubled name in Blue_Heron_Blue_Heron_03.pdf.",
    "CAPE HENLOPEN 0": "Stem of 'cape henlopen_0.pdf'.",
    "EDWIN LINK 99 1": "Stem of edwin_link_99_1.pdf.",
    "HATTERAS 0": "Stem of hatteras_0.pdf. Cape Hatteras, not a second ship. Two registry rows share that name; only MV-0177 (Duke/UNC) has legacy cruises.",
    "ISELIN": "columbus_91.pdf and columbus_92.pdf use the shortened header ISELIN. Columbus Iselin.",
    "MAURICE EWING OPS": "Header on ewing_95.pdf reads MAURICE EWING OPS.",
    "NEW HORIZON 1": "Stem of 'new horizon_1.pdf'.",
    "SEA DIVER 99 1": "Stem of sea_diver_99_1.pdf.",
    "SEWARD JOHNSON 99 1": "Stem of seward_johnson_99_1.pdf. Seward Johnson, not Seward Johnson II.",
    "THOMAS THOMPSON": "thomas_thompson_01.pdf. Thomas G. Thompson, not Thomas Washington.",
    "WEATHERBIRD": "UNOLS files named weatherbird are the USF/BBSR ship. 428 of 430 start dates hit Weatherbird II (MV-1133). The separate Beaufort Oceanics vessel MV-1132 has no legacy cruises, so this short name is not attached to that hull.",
}

# Whole recovered chief cell must be a person. Tokens that are places, agencies,
# institutions, or schedule words are rejected even if they look like LAST I.
STOP_LAST = frozenset(
    """
    ALASKA ALABAMA ANTARCTIC ARCTIC ATLANTIC AZORES BAHAMA BAHAMAS BANK BAY
    BERMUDA CALCOFI CALIF CALIFORNIA CANCELLED CANCELED CAPE CARIBBEAN CAROLINA
    CLIVAR COAST COASTAL CRUISE DIEGO DOCK DOE DRYDOCK DUKE ECOHAB EPA EQUATOR
    FARALLON FLORIDA FREEPORT GALVESTON GEORGIA GEORGES GLOBEC GLOUCESTER GULF
    HAWAII HAWAIIAN HBOI HI HOLE HOLIDAY HONOLULU HARBOR HARBOUR IMPORT INDIAN
    INPORT INST INSTITUTE ISLAND ISLE JACKSONVILLE JGOFS KEY KEYS LAB LAKE
    LAYUP LI MAINE MARGINS MEDITERRANEAN MEXICO MICHIGAN MLML MMS MOORING
    MULTIPLE NANTUCKET NASA NAVO NOAA NONE NOPP NORTH NSF OCEAN OCEANOGRAPHY
    ONR OPEN OREGON OSU PACIFIC PENDING PIER PIERCE POINT PORT PRIVATE PUERTO
    REEF REPAIR RIDGE RIVER RSMAS SARGASSO SAVANNAH SCIENCE SEATTLE SHELF SHIP
    SHIPYARD SIO SLOPE SOUTH STANDBY STAFF STRAIT STRAITS SUPERIOR TAMU TBA TBD
    TEXAS TRAINING TRANSIT UCSC UCSD UCSB UAF UH UHI UM UNCW UNC UNIV UNIVERSITY
    UNKNOWN UNOLS URI USGS UW VIRGINIA WASHINGTON WEATHER WHOI WOODS WOCE YARD
    YORK AVAILABLE ASSIGNMENT VARIOUS CREW CAPTAIN MASTER ANON ANONYMOUS NULL
    TEST ENGINEERING EDUCATION OUTREACH MAINTENANCE NONOP NON SCHEDULE FINAL
    LEG AREA DAYS PURPOSE MONTEREY ATLANTIC BERMUDA SUPERIOR PACIFIC
    NC FL CA OR WA TX AK ME MA NY NJ VA GA LA AL MS SC MD RI NH PR VI BC
    NE NW SE SW NP EPR GOA
    ADCP AUV APL CTD GERG GPS JHU JIMO LDEO MBARI MN NA NERC NRL OBS PO RISE
    OTA ROV SCDNR SI SOEST SPAWAR SUNY TABS TSG UMN USBL VITIAZ XBT
    """.split()
)

NAME_RE = re.compile(
    r"^(?:(?P<particle>VAN|VON|DE|DEL|DI|DA|LA|LE|ST)\s+)?"
    r"(?P<last>[A-Za-z][A-Za-z'’\-]{1,40})"
    r"(?:,\s*|\s+)"
    r"(?P<init>[A-Za-z]\.?(?:[A-Za-z]\.?)?)$"
)
INITIAL_RE = re.compile(r"^[A-Za-z]\.?$")
# Early PDFs were split so the chief cell is only "D." and the area note ends
# with "/ Wilmot, purpose:...". One surname in that position is the published name.
NOTE_SURNAME_RE = re.compile(r"/\s*([A-Za-z][A-Za-z'’\-]{2,30})\s*,\s*purpose\b")
ETAL_RE = re.compile(r"(?:,?\s*ET\.?\s*AL\.?|,?\s*ETAL)\s*$", re.I)
AGENCY_STATUS_RE = re.compile(r"/(F|P|N|C)$", re.I)
AGENCY_TOKEN_RE = re.compile(r"^[A-Za-z][A-Za-z0-9.&+/-]{0,24}$")
AGENCY_REJECT = frozenset(
    {"f", "n/a", "na", "non-op", "nonop", "oth", "priv", "st", "st.", "n", "x"}
)

CSV_FIELDS = [
    "ship",
    "year",
    "cruise_leg_id",
    "start_date",
    "end_date",
    "ports",
    "chief_scientist",
    "institution",
    "funding_agency",
    "project",
    "notes",
    "source_capture_url",
    "source_timestamp",
    "source_file",
    "fetch_source",
    "format",
    "ship_raw",
]
REVIEW_FIELDS = CSV_FIELDS + ["vessel_id", "reason", "reason_detail"]


def norm_ship(value: str) -> str:
    """Fold a ship name for comparison. Does not apply the alias table."""
    text = (value or "").upper().replace("&", " AND ")
    text = text.replace(".", " ")
    text = re.sub(r"[^A-Z0-9]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"^(?:R V|RV|ORV)\s+", "", text)
    return text


def parse_iso(value: str) -> str | None:
    text = (value or "").strip()
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return None
    try:
        date.fromisoformat(text)
    except ValueError:
        return None
    return text


def last_name_ok(last: str) -> bool:
    parts = [part for part in last.upper().split("-") if part]
    if not parts:
        return False
    return all(len(part) >= 2 and part not in STOP_LAST for part in parts)


def clean_chief(value: str) -> str | None:
    """Return the published name, or None when the cell is not a person.

    The whole cell must be LAST plus one or two initials, optional particle
    (Van, Von, De, Del, Di, Da, La, Le, St), optional comma. A trailing
    'et al.' is removed first. Place names, agency codes, and column-bleed
    such as 'SAN DIEGO 32 NSF/F' or 'BAHAMAS YOUNG' are rejected. The stored
    text is the published spelling after whitespace collapse, not 'M. Purdy'.
    """
    if value is None:
        return None
    text = value.replace("\u00a0", " ").strip()
    text = ETAL_RE.sub("", text).strip(" ,")
    text = re.sub(r"\s+", " ", text).strip()
    if not text or len(text) > 40:
        return None
    if any(ch.isdigit() for ch in text):
        return None
    if not re.fullmatch(r"[A-Za-z][A-Za-z .'’,\-]*", text):
        return None
    match = NAME_RE.fullmatch(text)
    if not match:
        return None
    last = match.group("last")
    particle = (match.group("particle") or "").upper()
    if particle in STOP_LAST or not last_name_ok(last):
        return None
    if particle and f"{particle} {last.upper()}" in STOP_LAST:
        return None
    return text


def chief_from_note(rec: dict) -> str | None:
    """Join a lone initial in the chief cell with one surname in the area note.

    Accepts only `D.` (or `D`) in the chief cell and a single
    `/ Surname, purpose` in the notes. The stored text is the surname spelling
    from the note plus that initial, for example `Wilmot D`.
    """
    raw = (rec.get("chief_scientist") or "").strip()
    if not INITIAL_RE.fullmatch(raw):
        return None
    found = NOTE_SURNAME_RE.findall(rec.get("notes") or "")
    if len({item.upper() for item in found}) != 1:
        return None
    surname = found[0]
    if not last_name_ok(surname):
        return None
    return f"{surname} {raw[0].upper()}"


def recovered_chief(rec: dict) -> str | None:
    """Best chief-scientist string for one recovered row, or None.

    Order: the chief cell when the whole cell is a person; otherwise a lone
    initial joined to the surname in the area note; otherwise the institution
    cell when that whole cell is a person (early PDFs shifted the name one
    column into institution and left a place in the chief cell).
    """
    direct = clean_chief(rec.get("chief_scientist") or "")
    if direct:
        return direct
    noted = chief_from_note(rec)
    if noted:
        return noted
    return clean_chief(rec.get("institution") or "")


def chief_key(published: str) -> str:
    """Identity for conflict checks. Ignores case, periods, and the comma."""
    text = published.upper().replace(".", " ").replace(",", " ")
    text = text.replace("’", "'")
    return re.sub(r"\s+", " ", text).strip()


def choose_published(forms: list[str]) -> str:
    """Most common published spelling. Ties: shortest, then A to Z."""
    counts = Counter(forms)
    ranked = sorted(counts.items(), key=lambda item: (-item[1], len(item[0]), item[0]))
    return ranked[0][0]


def agency_canon_map(cruises: dict, index_of: dict) -> dict[str, str]:
    """casefold -> most common existing spelling."""
    counts: Counter[str] = Counter()
    agency_i = index_of["agency"]
    for rows in cruises.values():
        for row in rows:
            agency = row[agency_i]
            if agency:
                counts[str(agency)] += 1
    grouped: dict[str, list[tuple[int, str]]] = defaultdict(list)
    for spelling, count in counts.items():
        grouped[spelling.casefold()].append((count, spelling))
    canon = {}
    for folded, items in grouped.items():
        items.sort(key=lambda item: (-item[0], item[1]))
        canon[folded] = items[0][1]
    return canon


def clean_agency(value: str, canon: dict[str, str]) -> str | None:
    """Map NSF/F style codes onto an agency spelling already in cruises.json.

    A trailing /F, /P, /N, or /C status flag is removed. The remaining token
    must already occur as an agency. New spellings, bare status flags, and
    N/A are left blank.
    """
    text = re.sub(r"\s+", " ", (value or "").strip())
    if not text:
        return None
    text = AGENCY_STATUS_RE.sub("", text).strip()
    if not text or text.casefold() in AGENCY_REJECT:
        return None
    if not AGENCY_TOKEN_RE.fullmatch(text):
        return None
    return canon.get(text.casefold())


def load_recovered(path: Path) -> list[dict]:
    opener = gzip.open if path.suffix == ".gz" else open
    with opener(path, "rt", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        missing = [name for name in CSV_FIELDS if name not in (reader.fieldnames or [])]
        if missing:
            raise SystemExit(f"{path} is missing columns: {', '.join(missing)}")
        rows = []
        for raw in reader:
            rows.append({name: (raw.get(name) or "") for name in CSV_FIELDS})
        return rows


def vessel_index(vessels: list[dict]) -> dict[str, list[dict]]:
    grouped: dict[str, list[dict]] = defaultdict(list)
    for vessel in vessels:
        grouped[norm_ship(vessel.get("name") or "")].append(vessel)
    return grouped


def resolve_ship(ship: str, by_name: dict[str, list[dict]], cruise_ids: set[str]):
    key = norm_ship(ship)
    alias_target = ALIASES.get(key)
    if alias_target:
        candidates = list(by_name.get(norm_ship(alias_target), []))
    else:
        candidates = list(by_name.get(key, []))
    unique = []
    seen = set()
    for vessel in candidates:
        vid = vessel.get("id")
        if vid and vid not in seen:
            seen.add(vid)
            unique.append(vessel)
    with_cruises = [vessel for vessel in unique if vessel["id"] in cruise_ids]
    if len(with_cruises) == 1:
        return with_cruises[0], None
    if len(with_cruises) == 0:
        return None, "no_ship_match"
    return None, "ambiguous_ship"


def blank(value) -> bool:
    return value is None or value == ""


def row_count(cruises: dict) -> int:
    return sum(len(rows) for rows in cruises.values())


def immutable_hash(cruises: dict, index_of: dict) -> str:
    digest = hashlib.sha256()
    for vid, rows in cruises.items():
        for i, row in enumerate(rows):
            digest.update(vid.encode("utf-8"))
            digest.update(b"\t")
            digest.update(str(i).encode("ascii"))
            for field in IMMUTABLE_FIELDS:
                value = row[index_of[field]]
                digest.update(b"\t")
                if value is not None:
                    digest.update(str(value).encode("utf-8"))
            digest.update(b"\n")
    return digest.hexdigest()


def agency_bits_and_hash(cruises: dict, index_of: dict):
    agency_i = index_of["agency"]
    bits = []
    digest = hashlib.sha256()
    count = 0
    for vid, rows in cruises.items():
        for i, row in enumerate(rows):
            agency = row[agency_i]
            filled = not blank(agency)
            bits.append(1 if filled else 0)
            if filled:
                count += 1
                digest.update(vid.encode("utf-8"))
                digest.update(b"\t")
                digest.update(str(i).encode("ascii"))
                digest.update(b"\t")
                digest.update(str(agency).encode("utf-8"))
                digest.update(b"\n")
    return pack_bits(bits), digest.hexdigest(), count, len(bits)


def pack_bits(bits: list[int]) -> str:
    out = bytearray()
    acc = 0
    n = 0
    for bit in bits:
        acc = (acc << 1) | (1 if bit else 0)
        n += 1
        if n == 8:
            out.append(acc)
            acc = 0
            n = 0
    if n:
        out.append(acc << (8 - n))
    return out.hex()


def unpack_bits(hex_text: str, count: int) -> list[int]:
    raw = bytes.fromhex(hex_text)
    bits = []
    for byte in raw:
        for shift in range(7, -1, -1):
            if len(bits) == count:
                return bits
            bits.append((byte >> shift) & 1)
    if len(bits) != count:
        raise ValueError(f"bit count {len(bits)} != {count}")
    return bits


def vessel_row_hash(cruises: dict) -> str:
    digest = hashlib.sha256()
    for vid, rows in cruises.items():
        digest.update(vid.encode("utf-8"))
        digest.update(b"\t")
        digest.update(str(len(rows)).encode("ascii"))
        digest.update(b"\n")
    return digest.hexdigest()


def source_note(timestamps: list[str]) -> str:
    clean = sorted({ts for ts in timestamps if ts})
    if not clean:
        return "UNOLS archived schedule via Wayback"
    return "UNOLS archived schedule via Wayback, " + ", ".join(clean)


def merge(cruises_obj: dict, vessels: list[dict], recovered: list[dict]) -> dict:
    """Return a new cruises object plus review, provenance, and counts.

    `cruises_obj` is not modified.
    """
    fields = list(cruises_obj["fields"])
    if fields[: len(ORIGINAL_FIELDS)] != ORIGINAL_FIELDS:
        raise SystemExit("cruises.json fields are not the expected legacy list")
    had_chief = CHIEF_FIELD in fields
    if had_chief and fields != ORIGINAL_FIELDS + [CHIEF_FIELD]:
        raise SystemExit("chief_scientist is present but the field list is unexpected")

    cruises = {vid: [list(row) for row in rows] for vid, rows in cruises_obj["cruises"].items()}
    if any(len(row) != len(fields) for rows in cruises.values() for row in rows):
        raise SystemExit("a cruise row does not match the field list")

    index_of = {name: i for i, name in enumerate(fields)}
    pre_immutable = immutable_hash(cruises, index_of)
    pre_bits, pre_agency_hash, pre_agency_count, pre_bit_len = agency_bits_and_hash(
        cruises, index_of
    )
    pre_vessels = vessel_row_hash(cruises)
    pre_rows = row_count(cruises)

    if not had_chief:
        fields.append(CHIEF_FIELD)
        for rows in cruises.values():
            for row in rows:
                row.append(None)
        index_of[CHIEF_FIELD] = len(fields) - 1

    canon = agency_canon_map(cruises, index_of)
    by_name = vessel_index(vessels)
    cruise_ids = {vid for vid, rows in cruises.items() if rows}
    start_index: dict[tuple[str, str], list[int]] = defaultdict(list)
    for vid, rows in cruises.items():
        for i, row in enumerate(rows):
            start = row[index_of["start"]]
            if start:
                start_index[(vid, str(start))].append(i)

    groups: dict[tuple[str, int], list[dict]] = defaultdict(list)
    review = []
    stats = Counter()
    by_year: dict[str, Counter] = defaultdict(Counter)
    tiebreaks = 0
    year_mismatch = 0

    def add_review(rec: dict, reason: str, detail: str, vessel_id: str = "") -> None:
        item = {name: rec.get(name, "") for name in CSV_FIELDS}
        item["vessel_id"] = vessel_id
        item["reason"] = reason
        item["reason_detail"] = detail
        review.append(item)
        year = rec.get("year") or "unknown"
        by_year[year]["review"] += 1
        by_year[year][f"review_{reason}"] += 1
        stats["review"] += 1
        stats[f"review_{reason}"] += 1

    stats["recovered"] = len(recovered)
    for rec in recovered:
        year = rec.get("year") or "unknown"
        by_year[year]["recovered"] += 1
        if (rec.get("chief_scientist") or "").strip():
            stats["recovered_chief_nonempty"] += 1
        if recovered_chief(rec):
            stats["recovered_chief_clean"] += 1
        vessel, ship_error = resolve_ship(rec["ship"], by_name, cruise_ids)
        if ship_error:
            detail = f"normalized name {norm_ship(rec['ship'])!r} from ship {rec['ship']!r}"
            if ship_error == "ambiguous_ship":
                key = norm_ship(ALIASES.get(norm_ship(rec["ship"]), rec["ship"]))
                names = [
                    f"{item['id']} {item.get('name')}"
                    for item in by_name.get(key, [])
                    if item["id"] in cruise_ids
                ]
                detail = "more than one cruise-bearing vessel: " + "; ".join(names)
            add_review(rec, ship_error, detail)
            continue
        start = parse_iso(rec["start_date"])
        if not start:
            add_review(rec, "bad_date", f"start date {rec['start_date']!r} is not a real YYYY-MM-DD")
            continue
        if rec.get("year") and start[:4] != rec["year"]:
            year_mismatch += 1
        candidates = start_index.get((vessel["id"], start), [])
        chosen = None
        if len(candidates) == 1:
            chosen = candidates[0]
        elif len(candidates) > 1:
            end = parse_iso(rec.get("end_date") or "")
            if end:
                ended = [
                    i
                    for i in candidates
                    if str(cruises[vessel["id"]][i][index_of["end"]] or "") == end
                ]
                if len(ended) == 1:
                    chosen = ended[0]
                    tiebreaks += 1
                    stats["tiebreak_rows"] += 1
        if chosen is None:
            if not candidates:
                add_review(
                    rec,
                    "no_cruise_on_start_date",
                    f"no {vessel['name']} ({vessel['id']}) cruise starts on {start}",
                    vessel["id"],
                )
            else:
                end_text = rec.get("end_date") or "missing"
                add_review(
                    rec,
                    "multiple_candidates",
                    f"{len(candidates)} legacy cruises share start date {start}; "
                    f"end date {end_text} did not select one",
                    vessel["id"],
                )
            continue
        by_year[year]["matched"] += 1
        stats["matched"] += 1
        groups[(vessel["id"], chosen)].append(rec)

    provenance = []
    samples = {"chief_added": [], "agency_added": [], "agency_preserved": []}
    names = {vessel["id"]: vessel.get("name") or "" for vessel in vessels}

    for (vid, row_i), recs in groups.items():
        row = cruises[vid][row_i]
        start = str(row[index_of["start"]] or "")
        year = start[:4] or "unknown"
        chiefs = []
        agencies = []
        for rec in recs:
            chief = recovered_chief(rec)
            if chief:
                chiefs.append(chief)
            elif (rec.get("chief_scientist") or "").strip() or (rec.get("institution") or "").strip():
                stats["matched_chief_unclean"] += 1
            agency = clean_agency(rec.get("funding_agency") or "", canon)
            if agency:
                agencies.append(agency)
            if (rec.get("institution") or "").strip():
                stats["matched_institution_not_copied"] += 1
        chief_keys = {chief_key(value) for value in chiefs}
        agency_values = set(agencies)
        chief_conflict = len(chief_keys) > 1
        agency_conflict = len(agency_values) > 1
        added = {}

        if chief_conflict:
            stats["chief_conflict_cruises"] += 1
        elif chiefs:
            published = choose_published(chiefs)
            existing = row[index_of[CHIEF_FIELD]]
            if blank(existing):
                row[index_of[CHIEF_FIELD]] = published
                added[CHIEF_FIELD] = published
                stats["chief_added"] += 1
                by_year[year]["chief_added"] += 1
                if len(samples["chief_added"]) < 8:
                    samples["chief_added"].append(_sample(names, vid, row, index_of, added))
            else:
                stats["chief_already_present"] += 1

        if agency_conflict:
            stats["agency_conflict_cruises"] += 1
        elif agencies:
            published_agency = agencies[0]
            existing_agency = row[index_of["agency"]]
            if blank(existing_agency):
                row[index_of["agency"]] = published_agency
                added["agency"] = published_agency
                stats["agency_added"] += 1
                by_year[year]["agency_added"] += 1
                if len(samples["agency_added"]) < 5:
                    samples["agency_added"].append(_sample(names, vid, row, index_of, added))
            else:
                stats["agency_already_present"] += 1
                if (
                    len(samples["agency_preserved"]) < 3
                    and str(existing_agency) != published_agency
                ):
                    samples["agency_preserved"].append(
                        {
                            "vessel_id": vid,
                            "name": names.get(vid, ""),
                            "start": start,
                            "existing_agency": existing_agency,
                            "recovered_agency": published_agency,
                        }
                    )

        if chief_conflict or agency_conflict:
            parts = []
            if chief_conflict:
                shown = " | ".join(sorted(set(chiefs)))
                parts.append(f"chief scientist values disagree: {shown}")
            if agency_conflict:
                shown = " | ".join(sorted(agency_values))
                parts.append(f"funding agency values disagree: {shown}")
            if added:
                parts.append("other empty fields from the agreeing values were filled")
            detail = "; ".join(parts)
            for rec in recs:
                add_review(rec, "conflicting_values", detail, vid)

        if added:
            sources = []
            seen_sources = set()
            timestamps = []
            for rec in recs:
                timestamps.append(rec.get("source_timestamp") or "")
                stamp = (
                    rec.get("source_capture_url") or "",
                    rec.get("source_timestamp") or "",
                    rec.get("source_file") or "",
                    rec.get("fetch_source") or "",
                )
                if stamp in seen_sources:
                    continue
                seen_sources.add(stamp)
                sources.append(
                    {
                        "source_capture_url": stamp[0],
                        "source_timestamp": stamp[1],
                        "source_file": stamp[2],
                        "fetch_source": stamp[3],
                    }
                )
            provenance.append(
                {
                    "vessel_id": vid,
                    "vessel_name": names.get(vid, ""),
                    "row": row_i,
                    "start": start,
                    "added": added,
                    "note": source_note(timestamps),
                    "sources": sources,
                }
            )

    post_index = {name: i for i, name in enumerate(fields)}
    post_immutable = immutable_hash(cruises, post_index)
    if post_immutable != pre_immutable:
        raise SystemExit("merge changed a date, port, area, detail, discipline, or project")
    if row_count(cruises) != pre_rows:
        raise SystemExit("merge changed the cruise row count")
    if vessel_row_hash(cruises) != pre_vessels:
        raise SystemExit("merge changed which ships have cruises or how many")
    _assert_agencies_preserved(cruises_obj, cruises, fields)

    provenance.sort(key=lambda item: (item["vessel_id"], item["row"]))
    review.sort(key=lambda item: (item["year"], item["ship"], item["start_date"], item["reason"], item["source_file"]))

    new_obj = {
        "license": cruises_obj.get("license"),
        "attribution": cruises_obj.get("attribution"),
        "fields": fields,
        "source": (
            "Legacy researchvessels.org schedule database (shipsdb.mdb, ship_sched), 1990-2015. "
            "Chief scientist names are filled for 1991-2007 only where a high-confidence "
            "UNOLS archive match was found; other PI names remain omitted."
        ),
        "cruises": cruises,
    }
    # Preserve any unexpected top-level keys without dropping them.
    for key, value in cruises_obj.items():
        if key not in new_obj:
            new_obj[key] = value

    year_report = {}
    for year in sorted(by_year):
        bucket = by_year[year]
        year_report[year] = {
            "recovered": bucket["recovered"],
            "matched": bucket["matched"],
            "review": bucket["review"],
            "chief_added": bucket["chief_added"],
            "agency_added": bucket["agency_added"],
            "review_by_reason": {
                reason: bucket[f"review_{reason}"]
                for reason in (
                    "no_ship_match",
                    "ambiguous_ship",
                    "bad_date",
                    "no_cruise_on_start_date",
                    "multiple_candidates",
                    "conflicting_values",
                )
                if bucket[f"review_{reason}"]
            },
        }

    report = {
        "recovered_rows": stats["recovered"],
        "matched_rows": stats["matched"],
        "tiebreak_rows": stats["tiebreak_rows"],
        "chief_scientists_added": stats["chief_added"],
        "agencies_added": stats["agency_added"],
        "institutions_added": 0,
        "institution_note": (
            "cruises.json has no institution field. Recovered institutions were not copied. "
            f"{stats['matched_institution_not_copied']} matched recovered rows had an institution value."
        ),
        "review_rows": stats["review"],
        "review_by_reason": {
            reason: stats[f"review_{reason}"]
            for reason in (
                "no_ship_match",
                "ambiguous_ship",
                "bad_date",
                "no_cruise_on_start_date",
                "multiple_candidates",
                "conflicting_values",
            )
        },
        "recovered_chief_nonempty": stats["recovered_chief_nonempty"],
        "recovered_chief_clean": stats["recovered_chief_clean"],
        "matched_chief_unclean": stats["matched_chief_unclean"],
        "chief_already_present": stats["chief_already_present"],
        "agency_already_present": stats["agency_already_present"],
        "chief_conflict_cruises": stats["chief_conflict_cruises"],
        "agency_conflict_cruises": stats["agency_conflict_cruises"],
        "csv_year_differs_from_start_year": year_mismatch,
        "row_count": row_count(cruises),
        "ship_count": len(cruises),
        "by_year": year_report,
        "samples": samples,
    }
    digest = {
        "row_count": pre_rows,
        "vessel_count": len(cruises),
        "fields": fields,
        "immutable_sha256": pre_immutable,
        "agency_nonempty_sha256": pre_agency_hash,
        "agency_nonempty_count": pre_agency_count,
        "agency_nonempty_bits_hex": pre_bits,
        "agency_bit_count": pre_bit_len,
        "vessel_row_sha256": pre_vessels,
        "note": (
            "Computed from cruises.json before this merge filled empty cells. "
            "immutable_sha256 covers start, end, from, to, area, detail, discipline, and project "
            "in file order. agency_nonempty_bits_hex marks agencies that were already non-empty; "
            "those cells must stay unchanged."
        ),
    }
    return {
        "cruises_obj": new_obj,
        "review": review,
        "provenance": provenance,
        "report": report,
        "digest": digest,
    }


def _sample(names, vid, row, index_of, added) -> dict:
    return {
        "vessel_id": vid,
        "name": names.get(vid, ""),
        "start": row[index_of["start"]],
        "end": row[index_of["end"]],
        "from": row[index_of["from"]],
        "to": row[index_of["to"]],
        "agency": row[index_of["agency"]],
        "chief_scientist": row[index_of[CHIEF_FIELD]],
        "added": dict(added),
    }


def _assert_agencies_preserved(before_obj: dict, after: dict, after_fields: list[str]) -> None:
    before_fields = list(before_obj["fields"])
    before_agency = before_fields.index("agency")
    after_agency = after_fields.index("agency")
    if list(before_obj["cruises"]) != list(after):
        raise SystemExit("cruise ship order changed")
    for vid, before_rows in before_obj["cruises"].items():
        after_rows = after[vid]
        if len(before_rows) != len(after_rows):
            raise SystemExit(f"row count changed for {vid}")
        for i, before_row in enumerate(before_rows):
            after_row = after_rows[i]
            for field in ORIGINAL_FIELDS:
                b = before_row[before_fields.index(field)]
                a = after_row[after_fields.index(field)]
                if field == "agency":
                    if not blank(b) and a != b:
                        raise SystemExit(f"overwrote agency on {vid} row {i}")
                    if blank(b) and not blank(a) and not isinstance(a, str):
                        raise SystemExit(f"agency fill on {vid} row {i} is not a string")
                    continue
                if a != b:
                    raise SystemExit(f"changed {field} on {vid} row {i}")
            if not blank(before_row[before_agency]) and after_row[after_agency] != before_row[before_agency]:
                raise SystemExit(f"overwrote agency on {vid} row {i}")


def dumps_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":"))


def cruises_js_text(obj: dict) -> str:
    body = dumps_json(obj).replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029")
    return JS_HEADER + "window.RV_CRUISES=" + body + ";\n"


def write_outputs(result: dict) -> None:
    obj = result["cruises_obj"]
    CRUISES_JSON.write_text(dumps_json(obj), encoding="utf-8")
    CRUISES_JS.write_text(cruises_js_text(obj), encoding="utf-8")
    REVIEW_CSV.parent.mkdir(parents=True, exist_ok=True)
    with REVIEW_CSV.open("w", encoding="utf-8", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=REVIEW_FIELDS, lineterminator="\n")
        writer.writeheader()
        writer.writerows(result["review"])
    provenance_doc = {
        "description": (
            "Cruises whose empty chief_scientist and/or agency cells were filled from "
            "recovered UNOLS 1991-2007 schedules. Each note is 'UNOLS archived schedule "
            "via Wayback' plus the capture timestamp when the source row has one. "
            "source_capture_url is the URL recorded for that PDF (a Wayback id_ capture "
            "or the public unols.org file URL used when it still returned the PDF). "
            "Row indexes are positions in data/cruises.json for that vessel, starting at 0."
        ),
        "name_policy": (
            "Chief scientist names are stored as published after collapsing whitespace and "
            "removing a trailing et al. 'PURDY M' stays 'PURDY M' and is not rewritten to "
            "'M. Purdy'. 'PURDY M', 'PURDY M.', and 'PURDY, M' are treated as the same person "
            "so they do not conflict; the stored spelling is the most common published form "
            "(shortest, then A to Z, on a tie). A value is used only when it is a surname plus "
            "one or two initials. Three repairs are applied, and nothing else is guessed: "
            "the chief cell itself; a lone initial in the chief cell joined to the one surname "
            "in '/ Surname, purpose' in the area note (stored as 'Wilmot D'); or the institution "
            "cell when that whole cell is a person and the chief cell is not (early files shifted "
            "the name one column). Mixed cells such as 'BAHAMAS YOUNG' or 'SAN DIEGO 32 NSF/F' "
            "are left blank."
        ),
        "updates": result["provenance"],
    }
    PROVENANCE_JSON.write_text(
        json.dumps(provenance_doc, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    DIGEST_JSON.write_text(
        json.dumps(result["digest"], ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    REPORT_JSON.write_text(
        json.dumps(result["report"], ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    SOURCE_README.write_text(source_readme_text(), encoding="utf-8")
    REVIEW_README.write_text(review_readme_text(result["report"]), encoding="utf-8")


def source_readme_text() -> str:
    alias_lines = []
    for key in ALIASES:
        alias_lines.append(f"- `{key}` -> {ALIASES[key]}. {ALIAS_NOTES[key]}")
    alias_block = "\n".join(alias_lines)
    return f"""# UNOLS schedules recovered from the Wayback Machine (1991-2007)

`schedules.csv.gz` holds 11,605 deduplicated cruise rows parsed from UNOLS ship-schedule PDFs for 1991 through 2007.

The year index pages on unols.org (for example the 1991 through 2007 "unols-ship-schedules" pages) returned Access Denied as of 1 December 2026. Those pages were still public in Wayback Machine captures (first captures 23-25 August 2019, latest captures into March 2026, all HTTP 200). PDFs were saved from the Wayback `id_` capture when needed, and from the public `unols.org` file URL when that URL still returned the same PDF. Each row keeps `source_capture_url`, `source_timestamp`, `source_file`, and `fetch_source`.

`tools/merge_unols_wayback.py` (Python standard library only) reads this CSV and `data/cruises.json`. It does not add cruises.

## Matching rules

1. Normalize the ship name: uppercase, `&` to `AND`, punctuation to spaces, collapse spaces, drop a leading `RV` / `R V` / `ORV`.
2. Apply the alias table below when the normalized name is listed. Otherwise require an exact normalized match to a vessel name in `data/vessels.json`.
3. If several vessels share that name, keep the match only when exactly one of them has legacy cruise rows.
4. The recovered start date must be a real `YYYY-MM-DD` and must equal the legacy cruise start date.
5. If several legacy cruises share that ship and start date, keep the one whose end date equals the recovered end date, and only when exactly one does. The end date is not written back.
6. Never overwrite a non-empty cell. Never change start, end, from, to, area, detail, discipline, or project.

## Alias table

{alias_block}

Jason (ROV) is not aliased. Legacy Jason II / Medea cruises start in 2011, and the generic `ROV` vessel is a different record.

Same-name registry rows resolved by rule 3 include Cape Hatteras (MV-0177 has the cruises; MV-0178 does not), Gyre (MV-0384), and Moana Wave (MV-0643).

## What gets filled

- `chief_scientist`, a new column. Names stay as published (`PURDY M` is not rewritten to `M. Purdy`). A value is kept only when it is a surname plus one or two initials, with an optional particle (Van, Von, De, Del, Di, Da, La, Le, St). A trailing `et al.` is removed. Three sources are accepted, in this order: the chief cell when the whole cell is a person; a lone initial in the chief cell joined to the single surname in `/ Surname, purpose` in the area note (stored as `Wilmot D`); the institution cell when that whole cell is a person and the chief cell is not, which is the early-file column shift that put `SMITH C` in institution and a place in the chief cell. Place names, agency codes, instrument codes, and column-bleed such as `SAN DIEGO 32 NSF/F` or `BAHAMAS YOUNG` are left blank.
- `agency`, only when the legacy cell is empty. A trailing `/F`, `/P`, `/N`, or `/C` status flag is removed (`NSF/F` becomes `NSF`) and the token must already occur as an agency spelling in the legacy file. The most common existing spelling is used.
- Institution is not a cruise field, so it is not copied.

## Provenance and checks

- `provenance.json` maps each updated cruise (vessel id and row index) to the source URL, timestamp, and file.
- `legacy_digest.json` is the pre-merge fingerprint. `python3 tools/merge_unols_wayback.py --check` reloads `cruises.json` and checks that it is valid JSON, the row count is still {EXPECTED_ROWS}, immutable fields match the digest, and agencies that were already non-empty are unchanged.
- Rows that do not match, and rows that matched one cruise but disagreed with each other, are in `data/review/unols_unmatched_1991_2007.csv`.

## Known gaps

- 2007 is short. Nine ships on that year page link to STRS (`diu_schedule_view.aspx`) and had no Wayback captures: Atlantic Explorer, Blue Heron, Cape Hatteras, Endeavor, Hugh R. Sharp, Marcus G. Langseth, Pelican, Savannah, and Walton Smith.
- `pelican_93.pdf` was linked from the 1993 year page, later dropped, and was not found on the live site or in the Wayback CDX index.
- 2008 and later (STRS, then Marine Facilities Planning) are out of scope.
- Fixed-width PDF parsing is imperfect. This merge leaves unclean cells blank instead of guessing.
"""


def review_readme_text(report: dict) -> str:
    reasons = report["review_by_reason"]
    lines = [
        f"- `no_ship_match`: {reasons['no_ship_match']} rows. The ship name did not resolve through the alias table to one cruise-bearing vessel.",
        f"- `ambiguous_ship`: {reasons['ambiguous_ship']} rows. More than one cruise-bearing vessel shared the name.",
        f"- `bad_date`: {reasons['bad_date']} rows. The start date was missing or not a real calendar date.",
        f"- `no_cruise_on_start_date`: {reasons['no_cruise_on_start_date']} rows. The ship matched, and no legacy cruise starts on that date.",
        f"- `multiple_candidates`: {reasons['multiple_candidates']} rows. Several legacy cruises share the ship and start date, and the end date did not select exactly one.",
        f"- `conflicting_values`: {reasons['conflicting_values']} rows. Those rows did match one cruise, but the recovered chief scientist or funding agency disagreed, so the conflicting field was not written. They are listed here so the disagreement is not dropped.",
    ]
    reason_block = "\n".join(lines)
    return f"""# Review files

`unols_unmatched_1991_2007.csv` is the UNOLS 1991-2007 schedule rows that were not applied to `data/cruises.json`. The other CSV and JSON files in this directory are from earlier reviews (R2R and the operator batch) and are unchanged.

## Provenance

These rows come from UNOLS ship-schedule PDFs for 1991 through 2007. The year index pages on unols.org are behind an Access Denied wall (confirmed 1 December 2026). The PDFs were recovered from Wayback Machine captures of those year pages, using the `id_` capture URL, and from the public PDF URL when unols.org still returned the file. Nothing here was taken from a logged-in session.

Every row keeps the recovery columns:

- `source_capture_url`: the capture or file URL the PDF was read from
- `source_timestamp`: the Wayback capture timestamp when one was recorded (for example `20260315053905`)
- `source_file`: the path on unols.org, such as `/sites/default/files/atlantis_2_91.pdf`
- `fetch_source`: `cached` when a local copy of that public PDF was used, or the Wayback fetch note recorded by the recovery

The parser and the coverage notes live with the CSV in `data/sources/unols_wayback/README.md`. `tools/merge_unols_wayback.py` is the program that produced this file.

## How to review

1. Read `reason` and `reason_detail`.
2. Compare `ship` and `start_date` with the cruises for that vessel in `data/cruises.json`. Ship name variants that are safe to use are already in the alias table. Do not assume a near name is the same hull (Atlantis and Atlantis II are different ships; Seward Johnson and Seward Johnson II are different ships).
3. Treat ports, chief scientist, institution, and funding agency as untrusted parse output. A value such as `SAN DIEGO 32 NSF/F` is column bleed from a fixed-width PDF, not a port.
4. Do not bulk-import this file. A row belongs in the live data only after the ship and the dates are confirmed against the legacy cruise, and only into empty cells.

## Counts from the merge

Recovered rows: {report['recovered_rows']}. Matched to one legacy cruise: {report['matched_rows']}. Chief scientists added: {report['chief_scientists_added']}. Funding agencies added: {report['agencies_added']}. Institutions added: 0 (the cruise schema has no institution field). Rows in this file: {report['review_rows']}.

{reason_block}

## Known gaps in the recovery

- 2007 has nine ships that linked to STRS with no captures: Atlantic Explorer, Blue Heron, Cape Hatteras, Endeavor, Hugh R. Sharp, Marcus G. Langseth, Pelican, Savannah, and Walton Smith. That is why 2007 has fewer rows.
- `pelican_93.pdf` was linked from the August 2019 capture of the 1993 page, was plain text with no link on the 15 March 2026 capture, returned 404 on the live site, and has no Wayback CDX record.
- 2008 and later schedules (STRS, then Marine Facilities Planning) were not part of this recovery.
"""


def load_added_pairs() -> set[tuple[str, int]]:
    if not ADDED_ROWS_JSON.is_file():
        return set()
    doc = json.loads(ADDED_ROWS_JSON.read_text(encoding="utf-8"))
    pairs = set()
    for item in doc.get("added") or []:
        vid = item.get("vessel_id")
        row = item.get("row")
        if isinstance(vid, str) and isinstance(row, int):
            pairs.add((vid, row))
    return pairs


def load_pi_fills() -> dict[tuple[str, int], str]:
    if not PI_FILLS_JSON.is_file():
        return {}
    doc = json.loads(PI_FILLS_JSON.read_text(encoding="utf-8"))
    fills = {}
    for item in doc.get("fills") or []:
        vid = item.get("vessel_id")
        row = item.get("row")
        chief = item.get("chief_scientist")
        if isinstance(vid, str) and isinstance(row, int) and isinstance(chief, str) and chief.strip():
            fills[(vid, row)] = chief
    return fills


def core_cruises(cruises: dict, added: set[tuple[str, int]]) -> dict:
    if not added:
        return cruises
    out = {}
    for vid, rows in cruises.items():
        kept = [row for i, row in enumerate(rows) if (vid, i) not in added]
        if kept:
            out[vid] = kept
    return out


def check() -> None:
    errors = []

    def fail(message: str) -> None:
        errors.append(message)

    try:
        cruises_obj = json.loads(CRUISES_JSON.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise SystemExit(f"cruises.json is not valid JSON: {exc}") from exc
    try:
        digest = json.loads(DIGEST_JSON.read_text(encoding="utf-8"))
        provenance_doc = json.loads(PROVENANCE_JSON.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        raise SystemExit(f"could not read digest or provenance: {exc}") from exc

    fields = cruises_obj.get("fields")
    cruises_all = cruises_obj.get("cruises")
    added_pairs = load_added_pairs()
    pi_fills = load_pi_fills()
    cruises = core_cruises(cruises_all if isinstance(cruises_all, dict) else {}, added_pairs)
    base_fields = ORIGINAL_FIELDS + [CHIEF_FIELD]
    if fields != base_fields and fields != base_fields + JOIN_FIELDS:
        fail(f"fields are {fields}")
    if not isinstance(cruises, dict):
        fail("cruises is not an object")
        raise SystemExit("\n".join(errors))
    total = row_count(cruises)
    if total != EXPECTED_ROWS:
        fail(f"row count is {total}, expected {EXPECTED_ROWS}")
    if len(cruises) != EXPECTED_SHIPS:
        fail(f"ship count is {len(cruises)}, expected {EXPECTED_SHIPS}")
    if digest.get("row_count") != EXPECTED_ROWS:
        fail("digest row_count does not match the expected legacy count")
    index_of = {name: i for i, name in enumerate(fields or [])}
    source_all = cruises_all if isinstance(cruises_all, dict) else {}
    for vid, rows in source_all.items():
        if not isinstance(rows, list):
            fail(f"{vid} cruises are not a list")
            continue
        for i, row in enumerate(rows):
            if not isinstance(row, list) or len(row) != len(fields):
                fail(f"{vid} row {i} length {len(row) if isinstance(row, list) else 'n/a'}")
                break
            chief = row[index_of[CHIEF_FIELD]]
            if chief is not None and (not isinstance(chief, str) or not chief.strip()):
                fail(f"{vid} row {i} has an empty or non-string chief scientist")
            if any(ch in (chief or "") for ch in "<>&"):
                fail(f"{vid} row {i} chief scientist contains HTML metacharacters")
            if "r2r_id" in index_of:
                rid = row[index_of["r2r_id"]]
                url = row[index_of["r2r_url"]]
                if rid is None and url is None:
                    pass
                elif (
                    isinstance(rid, str)
                    and R2R_CRUISE_ID.fullmatch(rid)
                    and url == R2R_CRUISE_PAGE + quote(rid, safe="")
                    and not any(ch in rid for ch in "<>&\"'")
                ):
                    pass
                else:
                    fail(f"{vid} row {i} has a bad R2R cruise id or link")

    if not errors:
        if immutable_hash(cruises, index_of) != digest.get("immutable_sha256"):
            fail("immutable fields (dates, ports, area, detail, discipline, project) do not match the pre-merge digest")
        if vessel_row_hash(cruises) != digest.get("vessel_row_sha256"):
            fail("per-ship row counts do not match the pre-merge digest")
        try:
            bits = unpack_bits(digest["agency_nonempty_bits_hex"], digest["agency_bit_count"])
        except (KeyError, ValueError) as exc:
            fail(f"agency bitset: {exc}")
            bits = []
        if len(bits) != total:
            fail(f"agency bitset covers {len(bits)} rows, file has {total}")
        else:
            digest_hash = hashlib.sha256()
            nonempty = 0
            flat = 0
            agency_i = index_of["agency"]
            provenance_agency = {}
            for item in provenance_doc.get("updates", []):
                if "agency" in item.get("added", {}):
                    provenance_agency[(item["vessel_id"], item["row"])] = item["added"]["agency"]
            for vid, rows in cruises.items():
                for i, row in enumerate(rows):
                    agency = row[agency_i]
                    if bits[flat]:
                        nonempty += 1
                        if blank(agency):
                            fail(f"{vid} row {i} lost a non-empty agency")
                        digest_hash.update(vid.encode("utf-8"))
                        digest_hash.update(b"\t")
                        digest_hash.update(str(i).encode("ascii"))
                        digest_hash.update(b"\t")
                        digest_hash.update(str(agency).encode("utf-8"))
                        digest_hash.update(b"\n")
                        if (vid, i) in provenance_agency:
                            fail(f"{vid} row {i} is marked both originally filled and newly filled")
                    else:
                        if not blank(agency) and provenance_agency.get((vid, i)) != agency:
                            fail(f"{vid} row {i} agency {agency!r} was not in the legacy file or the provenance fills")
                    flat += 1
            if digest_hash.hexdigest() != digest.get("agency_nonempty_sha256"):
                fail("a previously non-empty agency value changed")
            if nonempty != digest.get("agency_nonempty_count"):
                fail("non-empty legacy agency count changed")

        chief_from_prov = {}
        for item in provenance_doc.get("updates", []):
            added = item.get("added") or {}
            if CHIEF_FIELD in added:
                chief_from_prov[(item["vessel_id"], item["row"])] = added[CHIEF_FIELD]
            note = item.get("note") or ""
            if not note.startswith("UNOLS archived schedule via Wayback"):
                fail(f"provenance note for {item.get('vessel_id')} row {item.get('row')} is missing the source label")
        seen_chiefs = 0
        extra_chiefs = 0
        for vid, rows in cruises.items():
            for i, row in enumerate(rows):
                chief = row[index_of[CHIEF_FIELD]]
                if chief is None:
                    if (vid, i) in chief_from_prov:
                        fail(f"{vid} row {i} provenance claims a chief scientist but the cell is empty")
                    continue
                seen_chiefs += 1
                if chief_from_prov.get((vid, i)) == chief:
                    continue
                if pi_fills.get((vid, i)) == chief:
                    extra_chiefs += 1
                    continue
                fail(f"{vid} row {i} chief scientist {chief!r} has no matching provenance entry")
        if seen_chiefs != len(chief_from_prov) + extra_chiefs:
            fail("provenance chief count does not match cruises.json")

    js_text = CRUISES_JS.read_text(encoding="utf-8")
    if not js_text.startswith(JS_HEADER) or "window.RV_CRUISES=" not in js_text:
        fail("cruises.js header is missing")
    else:
        body = js_text[len(JS_HEADER):]
        prefix = "window.RV_CRUISES="
        if not body.startswith(prefix) or not body.endswith(";\n"):
            fail("cruises.js wrapper is unexpected")
        else:
            payload = body[len(prefix):-2].replace("<\\/", "</")
            try:
                js_obj = json.loads(payload)
            except json.JSONDecodeError as exc:
                fail(f"cruises.js payload is not JSON: {exc}")
            else:
                if js_obj != cruises_obj:
                    fail("cruises.js does not match cruises.json")

    if errors:
        raise SystemExit("validation failed:\n- " + "\n- ".join(errors))
    print(
        f"ok: cruises.json is valid, {EXPECTED_ROWS} rows, "
        f"{EXPECTED_SHIPS} ships, immutable fields and non-empty agencies match the pre-merge digest"
    )


def self_test() -> None:
    def cruise(start, end, agency):
        return [start, end, "San Diego", "Honolulu", "Pacific", None, None, agency, None]

    cruises_obj = {
        "license": "CC BY 4.0",
        "attribution": "test",
        "fields": list(ORIGINAL_FIELDS),
        "source": "test",
        "cruises": {
            "MV-A": [
                cruise("1991-01-07", "1991-02-04", "NSF"),
                cruise("1991-03-01", "1991-03-10", None),
                cruise("1991-06-01", "1991-06-05", "Other"),
                cruise("1991-06-01", "1991-06-20", None),
            ],
            "MV-B": [cruise("1994-01-05", "1994-01-09", None)],
            "MV-C": [cruise("1999-01-01", "1999-01-02", "STATE")],
            "MV-D": [cruise("2000-03-24", "2000-03-30", None)],
        },
    }
    # Make STATE more common than State, and Other more common than OTHER, so canon is stable.
    cruises_obj["cruises"]["MV-A"].append(cruise("1992-01-01", "1992-01-02", "Other"))
    cruises_obj["cruises"]["MV-A"].append(cruise("1992-02-01", "1992-02-02", "NOAA"))
    cruises_obj["cruises"]["MV-A"].append(cruise("1992-03-01", "1992-03-02", "ONR"))
    vessels = [
        {"id": "MV-A", "name": "Atlantis II"},
        {"id": "MV-B", "name": "Weatherbird II"},
        {"id": "MV-W", "name": "Weatherbird"},
        {"id": "MV-C", "name": "Cape Hatteras"},
        {"id": "MV-C2", "name": "Cape Hatteras"},
        {"id": "MV-S", "name": "Savannah"},
        {"id": "MV-BF", "name": "Blue Fin (Replaced by RV Savannah)"},
        {"id": "MV-D", "name": "ROV"},
        {"id": "MV-J", "name": "Jason II/ Medea (ROV)"},
    ]
    # MV-C2 has no cruises. MV-W has no cruises. MV-J has no cruises.
    recovered = [
        _rec("Atlantis II", "1991", "1991-01-07", "1991-02-04", "PURDY M", "WHOI", "NSF/F"),
        _rec("Atlantis II", "1991", "1991-03-01", "1991-03-10", "SAN DIEGO 32 NSF/F", "X", "NOAA/F"),
        _rec("Atlantis II", "1991", "1991-03-01", "1991-03-10", "HAYMON R", "UCSB", "NOAA/F"),
        _rec("Atlantis II", "1991", "1991-06-01", "1991-06-05", "SMITH J", "WHOI", "ONR/F"),
        _rec("Atlantis II", "1991", "1991-06-01", "1991-06-20", "JONES K", "WHOI", "NSF/F"),
        _rec("Weatherbird", "1994", "1994-01-05", "1994-01-09", "TOOLE J,ETAL", "BBSR", "State/F"),
        _rec("Hatteras 0", "1999", "1999-01-01", "1999-01-02", "BAHAMAS YOUNG", "DUKE", "NSF/F"),
        _rec("Blue Fin", "1991", "1991-01-23", "1991-01-24", "LEE T", "SKIO", "NSF/F"),
        _rec("Jason (ROV)", "2000", "2000-03-24", "2000-03-30", "BALLARD R", "WHOI", "NSF/F"),
        _rec("No Such Ship", "1991", "1991-01-01", "1991-01-02", "PURDY M", "WHOI", "NSF/F"),
        _rec("Atlantis II", "1991", "1991-01-07", "1991-02-04", "PURDY, M.", "WHOI", "NSF"),
        _rec("Atlantis II", "1991", "1991-07-01", "1991-07-02", "OTHER J", "WHOI", "NSF/F"),
        _rec("Atlantis II", "1991", "not-a-date", "1991-07-02", "OTHER J", "WHOI", "NSF/F"),
        _rec("Atlantis", "1991", "1991-01-07", "1991-02-04", "DOE J", "WHOI", "NSF/F"),
    ]
    # Conflict on a dedicated cruise: two chiefs, one date that matches a single row.
    cruises_obj["cruises"]["MV-A"].append(cruise("1993-04-04", "1993-04-08", None))
    recovered.append(_rec("Atlantis II", "1993", "1993-04-04", "1993-04-08", "ONE A", "WHOI", "NSF/F"))
    recovered.append(_rec("Atlantis II", "1993", "1993-04-04", "1993-04-08", "TWO B", "WHOI", "ONR/F"))
    # Blue Fin needs a cruise row to receive LEE T.
    cruises_obj["cruises"]["MV-BF"] = [cruise("1991-01-23", "1991-01-24", None)]

    before = json.loads(json.dumps(cruises_obj))
    result = merge(cruises_obj, vessels, recovered)
    out = result["cruises_obj"]["cruises"]
    fields = result["cruises_obj"]["fields"]
    assert fields == ORIGINAL_FIELDS + [CHIEF_FIELD]
    assert row_count(out) == row_count(before["cruises"])

    a_rows = out["MV-A"]
    # Existing NSF preserved, chief added as published PURDY M (not M. Purdy).
    assert a_rows[0][0] == "1991-01-07"
    assert a_rows[0][7] == "NSF"
    assert a_rows[0][9] == "PURDY M"
    # Dirty chief rejected; NOAA/F fills the empty agency. Second row's HAYMON R wins
    # because the dirty cell contributes no chief. Both agencies agree on NOAA.
    assert a_rows[1][7] == "NOAA"
    assert a_rows[1][9] == "HAYMON R"
    assert a_rows[1][2] == "San Diego"
    # Tie break: SMITH J on the 06-05 end, JONES K on the 06-20 end. Other preserved.
    by_end = {row[1]: row for row in a_rows if row[0] == "1991-06-01"}
    assert by_end["1991-06-05"][7] == "Other"
    assert by_end["1991-06-05"][9] == "SMITH J"
    assert by_end["1991-06-20"][7] == "NSF"
    assert by_end["1991-06-20"][9] == "JONES K"
    # Conflict cruise: nothing written.
    conflict = [row for row in a_rows if row[0] == "1993-04-04"][0]
    assert conflict[7] is None
    assert conflict[9] is None

    assert out["MV-B"][0][9] == "TOOLE J"
    assert out["MV-B"][0][7] == "STATE"
    # Hatteras 0 alias. Unclean chief skipped. Agency already STATE, not overwritten by NSF.
    assert out["MV-C"][0][7] == "STATE"
    assert out["MV-C"][0][9] is None
    # Blue Fin alias, not Savannah.
    assert out["MV-BF"][0][9] == "LEE T"
    assert "MV-S" not in out
    # Jason (ROV) must not attach to the generic ROV cruise.
    assert out["MV-D"][0][9] is None
    assert out["MV-D"][0][7] is None

    reasons = Counter(item["reason"] for item in result["review"])
    assert reasons["no_ship_match"] >= 2  # No Such Ship and Atlantis (different hull)
    assert reasons["bad_date"] == 1
    assert reasons["no_cruise_on_start_date"] >= 1  # July cruise, and Blue Fin's agency row is matched
    assert reasons["conflicting_values"] == 2
    assert all(item["ship"] != "Hatteras 0" or item["reason"] != "no_ship_match" for item in result["review"])
    assert not any("<" in (row[9] or "") for rows in out.values() for row in rows)

    # Second pass does not overwrite the chief we just stored.
    second = merge(result["cruises_obj"], vessels, [
        _rec("Atlantis II", "1991", "1991-01-07", "1991-02-04", "CHANGED Z", "WHOI", "ONR/F"),
    ])
    assert second["cruises_obj"]["cruises"]["MV-A"][0][9] == "PURDY M"
    assert second["cruises_obj"]["cruises"]["MV-A"][0][7] == "NSF"
    assert second["report"]["chief_scientists_added"] == 0
    assert second["report"]["agencies_added"] == 0

    # Cleaner rejects markup and column bleed, keeps published form.
    assert clean_chief("PURDY M") == "PURDY M"
    assert clean_chief("  purdy   m. ") == "purdy m."
    assert clean_chief("<img src=x onerror=alert(1)>") is None
    assert clean_chief("SAN DIEGO 32 NSF/F") is None
    assert clean_chief("J.") is None
    assert clean_chief("HAWAII") is None
    assert clean_chief("MONTEREY BAY") is None
    assert clean_chief("VAN DOVER C") == "VAN DOVER C"
    assert clean_chief("ADCP UW") is None
    assert clean_chief("GLOBEC-NEP S") is None
    assert clean_chief("TABS G") is None
    assert chief_key("PURDY M") == chief_key("PURDY, M.")
    noted = _rec("Atlantis II", "1991", "1991-05-01", "1991-05-02", "D.", "SIO", "NSF/F")
    noted["notes"] = "area:NP9/Sta Monica outfall/ Wilmot, purpose:clam collections"
    assert recovered_chief(noted) == "Wilmot D"
    shifted = _rec("Atlantis II", "1991", "1991-02-18", "1991-02-24", "SAN CLEMENTE", "SMITH C", "NSF/F")
    assert recovered_chief(shifted) == "SMITH C"
    assert recovered_chief(_rec("Atlantis II", "1991", "1991-01-01", "1991-01-02", "J.", "WHOI", "NSF/F")) is None

    print("self-test ok")


def _rec(ship, year, start, end, chief, inst, agency):
    return {
        "ship": ship,
        "year": year,
        "cruise_leg_id": "",
        "start_date": start,
        "end_date": end,
        "ports": "",
        "chief_scientist": chief,
        "institution": inst,
        "funding_agency": agency,
        "project": "",
        "notes": "",
        "source_capture_url": "https://web.archive.org/web/20260315053905id_/https://www.unols.org/example.pdf",
        "source_timestamp": "20260315053905",
        "source_file": "/sites/default/files/example.pdf",
        "fetch_source": "wayback",
        "format": "pdf",
        "ship_raw": ship,
    }


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description="Merge recovered UNOLS 1991-2007 schedules into cruises.json")
    parser.add_argument("--dry-run", action="store_true", help="print counts and do not write")
    parser.add_argument("--check", action="store_true", help="validate cruises.json against the pre-merge digest")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks")
    parser.add_argument("--csv", type=Path, default=SOURCE_CSV, help="recovered schedules CSV or CSV.GZ")
    parser.add_argument("--dump-names", action="store_true", help="print accepted chief-scientist spellings and exit")
    args = parser.parse_args(argv)

    if args.self_test:
        self_test()
        return 0
    if args.check:
        check()
        return 0

    cruises_obj = json.loads(CRUISES_JSON.read_text(encoding="utf-8"))
    if CHIEF_FIELD in cruises_obj.get("fields", []):
        raise SystemExit(
            "cruises.json already has chief_scientist. Refusing to merge again "
            "(a second run would not rebuild provenance for cells already filled). "
            "Use --check to validate."
        )
    vessels = json.loads(VESSELS_JSON.read_text(encoding="utf-8"))
    if not isinstance(vessels, list):
        raise SystemExit("vessels.json is not a list")
    recovered = load_recovered(args.csv)
    if args.dump_names:
        accepted = Counter()
        rejected = Counter()
        for rec in recovered:
            raw = rec.get("chief_scientist") or ""
            cleaned = recovered_chief(rec)
            if cleaned:
                accepted[cleaned] += 1
            elif raw.strip():
                rejected[raw.strip()] += 1
        print(f"accepted forms {len(accepted)} rows {sum(accepted.values())}")
        for name, count in accepted.most_common():
            print(f"  {count:4} {name}")
        print(f"rejected nonempty forms {len(rejected)} rows {sum(rejected.values())}")
        return 0

    result = merge(cruises_obj, vessels, recovered)
    report = result["report"]
    print(
        f"recovered {report['recovered_rows']} matched {report['matched_rows']} "
        f"chiefs {report['chief_scientists_added']} agencies {report['agencies_added']} "
        f"review {report['review_rows']}"
    )
    if args.dry_run:
        print(json.dumps(report["review_by_reason"], indent=2))
        print(json.dumps(report["by_year"], indent=2))
        return 0
    write_outputs(result)
    check()
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
