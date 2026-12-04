#!/usr/bin/env python3
"""Import R2R cruise lists for directory ships the catalog actually covers.

Official public API (Rolling Deck to Repository, CC0), as documented at
https://service.rvdata.us/api.php :

    https://service.rvdata.us/api/vessel/                 vessel catalog
    https://service.rvdata.us/api/cruise/vessel/{short}   cruises for one vessel
    https://service.rvdata.us/api/cruise_types/           cruise type codes

The vessel short name in the path is the catalog shortname. A query string on
/api/cruise/ is not a vessel filter: unknown parameters are ignored and the
response is not the per-vessel list. This script does not use that form.

A directory ship matches one catalog vessel only when IMO, MMSI, call sign,
and ICES hit sets that are non-empty intersect in exactly one ship, or when
no crosswalk identifier hits and exactly one directory ship already stores
that r2r_id. A name is never a match key. Identifier checks are the same
ones used by tools/id_crosswalk.py (IMO check digit, MMSI, call sign, ICES).

Writes one file per matched ship under data/r2r/cruises/ plus an index.
The R2R cruise id is column 0 of every row. as_of and source_url are on
every row. Ships that do not match, and matches that are ambiguous, go to
data/review/r2r_cruise_unmatched.json. Does not edit data/cruises.json,
data/vessels.json, vessel.html, or data/review/id_crosswalk_conflicts.json.

    python3 tools/import_r2r_cruises.py
    python3 tools/import_r2r_cruises.py --self-test
    python3 tools/import_r2r_cruises.py --offline /path/to/dumps

Offline dumps are vessel.json and cruise_types.json (API objects or data
arrays) plus cruises.json, a map of catalog shortname to a cruise array or
an API object. Standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from datetime import date, datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VESSELS_JSON = ROOT / "data" / "vessels.json"
STATUS_JSON = ROOT / "data" / "vessel_status.json"
EQ_INDEX = ROOT / "data" / "equipment" / "r2r" / "index.json"
R2R_JS = ROOT / "data" / "r2r.js"
OUT_DIR = ROOT / "data" / "r2r" / "cruises"
REVIEW_JSON = ROOT / "data" / "review" / "r2r_cruise_unmatched.json"

API = "https://service.rvdata.us/api"
VESSEL_API = API + "/vessel/"
CRUISE_TYPES_API = API + "/cruise_types/"
CRUISE_BY_VESSEL = API + "/cruise/vessel/"
CRUISE_PAGE = "https://www.rvdata.us/search/cruise/"
VESSEL_PAGE = "https://www.rvdata.us/search/vessel/"
OPENAPI = "https://service.rvdata.us/api.php"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"

SCHEMA = "rv-r2r-cruises/1"
COLUMNS = ["id", "name", "type", "dep", "arr", "doi", "source_url", "as_of"]
MV_RE = re.compile(r"^MV-[0-9]{4}$")
CRUISE_ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,40}$")
TYPE_RE = re.compile(r"^[a-z0-9_]{1,40}$")
DOI_RE = re.compile(r"^10\.7284/\d+$")
DOI_SUFFIX_RE = re.compile(r"^\d{4,9}$")

ATTRIBUTION = (
    "Rolling Deck to Repository (R2R), rvdata.us. "
    "Compilation CC BY 4.0, Doug White / researchvessels.org."
)


def imo_ok(value) -> str:
    digits = re.sub(r"\D", "", "" if value is None else str(value))
    if not re.fullmatch(r"\d{7}", digits):
        return ""
    nums = [int(c) for c in digits]
    if sum(d * (7 - i) for i, d in enumerate(nums[:6])) % 10 != nums[6]:
        return ""
    return digits


def norm_mmsi(value) -> str:
    digits = re.sub(r"\D", "", "" if value is None else str(value))
    return digits if re.fullmatch(r"[2-7][0-9]{8}", digits) else ""


def norm_cs(value) -> str:
    text = re.sub(r"[^A-Za-z0-9]", "", "" if value is None else str(value)).upper()
    if re.fullmatch(r"[A-Z0-9]{3,7}", text) and re.search(r"[A-Z]", text):
        return text
    return ""


def norm_ices(value) -> str:
    text = str(value or "").strip().upper()
    return text if re.fullmatch(r"[0-9A-Z]{4}", text) else ""


def blank(value) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def clean_text(value, limit: int) -> str | None:
    if value is None:
        return None
    text = str(value)
    text = text.replace("\u2014", "-").replace("\u2013", "-").replace("\u2212", "-")
    text = re.sub(r"[\x00-\x1f\x7f]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or text.lower() == "null":
        return None
    if len(text) > limit:
        text = text[:limit].rstrip()
    return text or None


def norm_type(value) -> str | None:
    text = str(value or "").strip()
    if not text or text.lower() == "null":
        return None
    return text if TYPE_RE.fullmatch(text) else None


def norm_date(value):
    """Return (YYYY-MM-DD or None, bad). A blank is not bad. Anything else is."""
    if value is None:
        return None, False
    text = str(value).strip()
    if not text or text.lower() == "null":
        return None, False
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        try:
            date.fromisoformat(text)
        except ValueError:
            return None, True
        return text, False
    return None, True


def norm_doi(value):
    """Return (doi or None, prefixed_from_suffix, unexpected)."""
    text = str(value or "").strip()
    if not text or text.lower() == "null":
        return None, False, False
    if DOI_RE.fullmatch(text):
        return text, False, False
    if DOI_SUFFIX_RE.fullmatch(text):
        return "10.7284/" + text, True, False
    return None, False, True


def cruise_page(cruise_id: str) -> str:
    return CRUISE_PAGE + urllib.parse.quote(cruise_id, safe="")


def vessel_page(r2r_id: str) -> str:
    return VESSEL_PAGE + urllib.parse.quote(r2r_id, safe="")


def cruise_api(shortname: str) -> str:
    return CRUISE_BY_VESSEL + urllib.parse.quote(shortname, safe="")


def today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=180) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
            status = getattr(resp, "status", 200)
    except urllib.error.HTTPError as exc:
        if exc.code == 204:
            return {"status": 204, "data": []}
        raise
    if isinstance(payload, dict) and payload.get("data") is None and status == 204:
        payload["data"] = []
    return payload


def rows_of(payload):
    if isinstance(payload, dict) and isinstance(payload.get("data"), list):
        return payload["data"]
    if isinstance(payload, list):
        return payload
    raise SystemExit("API payload has no data array")


def shortname_of(row: dict):
    short = str(row.get("shortname") or "").strip()
    other = str(row.get("short_name") or "").strip()
    if short and other and short != other:
        return "", "catalog shortname and short_name differ"
    return short or other, ""


def index_directory(vessels: list, r2r_by_ship: dict) -> dict:
    by_imo, by_mmsi, by_cs, by_ices = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    by_id = {}
    for rec in vessels:
        if not isinstance(rec, dict) or not MV_RE.fullmatch(str(rec.get("id") or "")):
            continue
        vid = rec["id"]
        by_id[vid] = rec
        imo = imo_ok(rec.get("imo"))
        mmsi = norm_mmsi(rec.get("mmsi"))
        cs = norm_cs(rec.get("cs"))
        ices = norm_ices(rec.get("ices"))
        if imo:
            by_imo[imo].append(vid)
        if mmsi:
            by_mmsi[mmsi].append(vid)
        if cs:
            by_cs[cs].append(vid)
        if ices:
            by_ices[ices].append(vid)
    by_r2r = defaultdict(list)
    for vid, rid in r2r_by_ship.items():
        if vid in by_id and isinstance(rid, str) and rid.strip():
            by_r2r[rid.strip()].append(vid)
    return {
        "by_id": by_id,
        "by_imo": by_imo,
        "by_mmsi": by_mmsi,
        "by_cs": by_cs,
        "by_ices": by_ices,
        "by_r2r": by_r2r,
    }


def stored_norm(rec: dict, field: str) -> str:
    if field == "imo":
        return imo_ok(rec.get("imo"))
    if field == "mmsi":
        return norm_mmsi(rec.get("mmsi"))
    if field == "cs":
        return norm_cs(rec.get("cs"))
    if field == "ices":
        return norm_ices(rec.get("ices"))
    return ""


def decide(row: dict, index: dict) -> dict:
    """Match one catalog vessel. Never uses the ship name."""
    rid = str(row.get("id") or "").strip()
    short, short_problem = shortname_of(row)
    raw = {
        "imo": row.get("imo_number"),
        "mmsi": row.get("mmsi_number"),
        "cs": row.get("call_sign"),
        "ices": row.get("ices_code"),
    }
    normed = {
        "imo": imo_ok(raw["imo"]),
        "mmsi": norm_mmsi(raw["mmsi"]),
        "cs": norm_cs(raw["cs"]),
        "ices": norm_ices(raw["ices"]),
    }
    notes = []
    for field, value in normed.items():
        if not blank(raw[field]) and not value:
            notes.append({
                "kind": "invalid_identifier",
                "r2r_id": rid,
                "field": field,
                "r2r_value": str(raw[field]).strip(),
                "detail": "The value failed the check used for that field, so it was not a match key.",
            })
    voted = []
    hit_sets = []
    for field in ("imo", "mmsi", "cs", "ices"):
        value = normed[field]
        if not value:
            continue
        hits = index["by_" + field].get(value, [])
        if hits:
            voted.append(field)
            hit_sets.append(set(hits))
    holders = list(index["by_r2r"].get(rid, []))
    inter = set.intersection(*hit_sets) if hit_sets else set()

    def pack(status, vessel_id, how, reason, candidates, kept_notes):
        return {
            "status": status,
            "r2r_id": rid,
            "shortname": short,
            "vessel_id": vessel_id,
            "match": how,
            "reason": reason,
            "candidates": candidates,
            "notes": kept_notes,
            "imo": normed["imo"],
            "mmsi": normed["mmsi"],
            "cs": normed["cs"],
            "ices": normed["ices"],
            "catalog_cruises": row.get("r2r_cruises"),
        }

    if short_problem:
        return pack("ambiguous", None, "", short_problem, sorted(holders), notes)

    def with_ship(vid, how):
        rec = index["by_id"][vid]
        ship_notes = []
        for field, hits in zip(voted, hit_sets):
            extra = sorted(hits - {vid})
            if extra:
                ship_notes.append({
                    "kind": "shared_identifier",
                    "r2r_id": rid,
                    "vessel_id": vid,
                    "field": field,
                    "also": extra,
                    "detail": (
                        "This identifier also matches other directory ships. "
                        "The cruise list was imported only for the ship in every hit set."
                    ),
                })
        for field in ("imo", "mmsi", "cs", "ices"):
            value = normed[field]
            stored = stored_norm(rec, field)
            if value and stored and stored != value:
                ship_notes.append({
                    "kind": "identifier_disagreement",
                    "r2r_id": rid,
                    "vessel_id": vid,
                    "field": field,
                    "r2r_value": value,
                    "directory_value": stored,
                    "detail": (
                        "The cruise list was imported because the identifier intersection "
                        "selects this one ship. This field does not agree."
                    ),
                })
        if vid in holders:
            extra_holders = sorted(h for h in holders if h != vid)
            if extra_holders:
                ship_notes.append({
                    "kind": "r2r_id_also_stored",
                    "r2r_id": rid,
                    "vessel_id": vid,
                    "also": extra_holders,
                    "detail": (
                        "The same r2r_id is stored on other directory ships that are not "
                        "in the identifier intersection. The cruise list was not copied onto those ships."
                    ),
                })
        else:
            ship_notes.append({
                "kind": "no_stored_r2r_id",
                "r2r_id": rid,
                "vessel_id": vid,
                "detail": "No directory ship had this r2r_id stored. The match uses the crosswalk identifiers only.",
            })
        ship_notes.extend(notes)
        for note in ship_notes:
            note["vessel_id"] = vid
            note["r2r_id"] = rid
        return pack("matched", vid, how, "", [vid], ship_notes)

    if len(inter) > 1:
        ids = ", ".join(sorted(inter))
        return pack(
            "ambiguous",
            None,
            "",
            "identifiers match more than one directory ship: " + ids,
            sorted(inter),
            notes,
        )
    if len(inter) == 1:
        vid = next(iter(inter))
        if holders and vid not in holders:
            ids = ", ".join(sorted(set(holders) | {vid}))
            return pack(
                "ambiguous",
                None,
                "",
                "stored r2r_id points at different ships than the identifier intersection: " + ids,
                sorted(set(holders) | {vid}),
                notes,
            )
        how = "+".join(voted + (["r2r_id"] if vid in holders else []))
        return with_ship(vid, how)
    if hit_sets:
        union = set()
        for hits in hit_sets:
            union |= hits
        return pack(
            "ambiguous",
            None,
            "",
            "identifier hits disagree: " + ", ".join(sorted(union)),
            sorted(union),
            notes,
        )
    if len(holders) == 1:
        vid = holders[0]
        rec = index["by_id"][vid]
        conflicts = []
        for field in ("imo", "mmsi", "cs", "ices"):
            value = normed[field]
            stored = stored_norm(rec, field)
            if value and stored and stored != value:
                conflicts.append(field + " " + value + " vs directory " + stored)
        if conflicts:
            return pack(
                "ambiguous",
                None,
                "",
                "stored r2r_id selects " + vid + " but disagrees with " + "; ".join(conflicts),
                [vid],
                notes,
            )
        return with_ship(vid, "r2r_id")
    if len(holders) > 1:
        return pack(
            "ambiguous",
            None,
            "",
            "r2r_id is stored on more than one directory ship and no crosswalk identifier selects one",
            sorted(holders),
            notes,
        )
    return pack(
        "unmatched",
        None,
        "",
        "no IMO, MMSI, call sign, ICES, or stored r2r_id selects one directory ship",
        [],
        notes,
    )


def match_catalog(catalog: list, index: dict) -> list:
    decisions = [decide(row, index) for row in catalog if isinstance(row, dict)]
    by_ship = defaultdict(list)
    for item in decisions:
        if item["status"] == "matched":
            by_ship[item["vessel_id"]].append(item)
    for vid, group in by_ship.items():
        if len(group) < 2:
            continue
        ids = ", ".join(sorted(item["r2r_id"] for item in group))
        for item in group:
            item["status"] = "ambiguous"
            item["vessel_id"] = None
            item["match"] = ""
            item["candidates"] = sorted({vid})
            item["reason"] = "more than one R2R vessel matches " + vid + ": " + ids
            item["notes"] = [n for n in item["notes"] if n.get("kind") == "invalid_identifier"]
    return decisions


def slim_cruises(rows: list, r2r_id: str, as_of: str):
    """Keep rows for this catalog vessel. Drop a cruise id that is not one row."""
    grouped = {}
    order = []
    other_vessels = {}
    bad_ids = []
    bad_dates = []
    bad_types = []
    bad_dois = []
    doi_suffix = 0
    for row in rows:
        if not isinstance(row, dict):
            continue
        if str(row.get("vessel_id") or "").strip() != r2r_id:
            other = str(row.get("vessel_id") or "").strip() or "(blank)"
            other_vessels[other] = other_vessels.get(other, 0) + 1
            continue
        cid = str(row.get("cruise_id") or "").strip()
        if not CRUISE_ID_RE.fullmatch(cid):
            bad_ids.append(cid)
            continue
        dep, dep_bad = norm_date(row.get("depart_date"))
        arr, arr_bad = norm_date(row.get("arrive_date"))
        if dep_bad or arr_bad:
            bad_dates.append(cid)
        cruise_type = norm_type(row.get("cruise_type"))
        if row.get("cruise_type") not in (None, "") and cruise_type is None:
            bad_types.append(cid)
        doi, prefixed, unexpected = norm_doi(row.get("cruise_doi"))
        if prefixed:
            doi_suffix += 1
        if unexpected:
            bad_dois.append(cid)
        slim = [
            cid,
            clean_text(row.get("cruise_name"), 300),
            cruise_type,
            dep,
            arr,
            doi,
            cruise_page(cid),
            as_of,
        ]
        if cid not in grouped:
            grouped[cid] = []
            order.append(cid)
        grouped[cid].append(slim)
    cruises = []
    dup_ids = []
    for cid in order:
        unique = []
        seen = set()
        for slim in grouped[cid]:
            key = tuple(json.dumps(cell, ensure_ascii=False) for cell in slim)
            if key not in seen:
                seen.add(key)
                unique.append(slim)
        if len(unique) == 1:
            cruises.append(unique[0])
        else:
            dup_ids.append(cid)
    cruises.sort(key=lambda item: (item[3] is None, item[3] or "", item[0]))
    stats = {
        "other_vessels": other_vessels,
        "bad_ids": bad_ids,
        "bad_dates": bad_dates,
        "bad_types": bad_types,
        "bad_dois": bad_dois,
        "doi_suffix": doi_suffix,
        "dup_ids": dup_ids,
    }
    return cruises, stats


def drop_shared_cruise_ids(bundles: list) -> list:
    """A cruise id on two ships is not a join key. Remove it from both."""
    owners = defaultdict(list)
    for bundle in bundles:
        for row in bundle["cruises"]:
            owners[row[0]].append(bundle["id"])
    shared = {cid: sorted(set(vids)) for cid, vids in owners.items() if len(set(vids)) > 1}
    if not shared:
        return []
    reported = []
    for cid, vids in sorted(shared.items()):
        reported.append({"cruise_id": cid, "vessel_ids": vids, "reason": "same cruise id on more than one ship"})
    for bundle in bundles:
        bundle["cruises"] = [row for row in bundle["cruises"] if row[0] not in shared]
    return reported


def type_map(payload) -> dict:
    out = {}
    for row in rows_of(payload):
        if not isinstance(row, dict):
            continue
        code = norm_type(row.get("id") or row.get("cruise_type"))
        label = clean_text(row.get("description") or row.get("name"), 120)
        if code and label:
            out[code] = label
    return out


def collect_stored_ids(status: dict, equipment: dict, r2r_vessels: dict):
    """r2r_id values already stored in the repo. Disagreeing sources are not used."""
    found = defaultdict(dict)
    for vid, rec in (status or {}).items():
        if isinstance(rec, dict):
            rid = rec.get("r2r_id")
            if isinstance(rid, str) and rid.strip() and MV_RE.fullmatch(str(vid)):
                found[vid]["vessel_status"] = rid.strip()
    for vid, rec in (equipment.get("vessels") or {}).items():
        rid = rec.get("r2r_id") if isinstance(rec, dict) else None
        if isinstance(rid, str) and rid.strip() and MV_RE.fullmatch(str(vid)):
            found[vid]["equipment"] = rid.strip()
    for vid, rec in (r2r_vessels or {}).items():
        rid = rec.get("r2r_id") if isinstance(rec, dict) else None
        if isinstance(rid, str) and rid.strip() and MV_RE.fullmatch(str(vid)):
            found[vid]["r2r.js"] = rid.strip()
    by_ship = {}
    conflicts = []
    for vid, sources in sorted(found.items()):
        values = sorted(set(sources.values()))
        if len(values) == 1:
            by_ship[vid] = values[0]
        else:
            conflicts.append({
                "vessel_id": vid,
                "reason": "directory ship stores more than one r2r_id",
                "r2r_ids": values,
                "sources": sources,
            })
    extras = []
    for row in equipment.get("skipped") or []:
        rid = row.get("r2r_id") if isinstance(row, dict) else None
        if isinstance(rid, str) and rid.strip():
            extras.append({"r2r_id": rid.strip(), "where": ["equipment_skipped"], "vessel_ids": []})
    return by_ship, conflicts, extras


def load_r2r_js() -> dict:
    if not R2R_JS.is_file():
        return {}
    text = R2R_JS.read_text(encoding="utf-8")
    data = json.loads(text[text.index("{") :].rstrip().rstrip(";"))
    vessels = data.get("vessels") if isinstance(data, dict) else None
    return vessels if isinstance(vessels, dict) else {}


def review_row(item: dict, names: dict) -> dict:
    row = {
        "r2r_id": item["r2r_id"],
        "reason": item["reason"],
        "vessel_ids": [item["vessel_id"]] if item.get("vessel_id") else list(item.get("candidates") or []),
        "vessel_names": [names.get(vid, "") for vid in ([item["vessel_id"]] if item.get("vessel_id") else item.get("candidates") or [])],
        "shortname": item.get("shortname") or "",
        "imo": item.get("imo") or "",
        "mmsi": item.get("mmsi") or "",
        "cs": item.get("cs") or "",
        "ices": item.get("ices") or "",
        "catalog_cruises": item.get("catalog_cruises"),
    }
    return row


def build(catalog, cruise_lists, types, vessels, r2r_by_ship, stored_conflicts, extras, as_of: str):
    index = index_directory(vessels, r2r_by_ship)
    names = {vid: str(rec.get("name") or "") for vid, rec in index["by_id"].items()}
    decisions = match_catalog(catalog, index)
    matched = [item for item in decisions if item["status"] == "matched"]
    ambiguous = [item for item in decisions if item["status"] == "ambiguous"]
    unmatched = [item for item in decisions if item["status"] == "unmatched"]

    catalog_ids = {item["r2r_id"] for item in decisions}
    absent = []
    seen_absent = set()
    for vid, rid in sorted(r2r_by_ship.items()):
        if rid in catalog_ids or rid in seen_absent:
            continue
        holders = sorted(v for v, stored in r2r_by_ship.items() if stored == rid)
        absent.append({
            "r2r_id": rid,
            "reason": "stored r2r_id is not in the current R2R vessel catalog, so no cruise list was fetched",
            "vessel_ids": holders,
            "vessel_names": [names.get(v, "") for v in holders],
            "shortname": "",
            "imo": "",
            "mmsi": "",
            "cs": "",
            "ices": "",
            "catalog_cruises": None,
        })
        seen_absent.add(rid)
    for extra in extras:
        rid = extra["r2r_id"]
        if rid in catalog_ids or rid in seen_absent:
            continue
        absent.append({
            "r2r_id": rid,
            "reason": "stored r2r_id is not in the current R2R vessel catalog, so no cruise list was fetched",
            "vessel_ids": extra.get("vessel_ids") or [],
            "vessel_names": [],
            "shortname": "",
            "imo": "",
            "mmsi": "",
            "cs": "",
            "ices": "",
            "catalog_cruises": None,
            "where": extra.get("where") or [],
        })
        seen_absent.add(rid)
    for conflict in stored_conflicts:
        for rid in conflict["r2r_ids"]:
            if rid in catalog_ids or rid in seen_absent:
                continue
            absent.append({
                "r2r_id": rid,
                "reason": "stored r2r_id is not in the current R2R vessel catalog, so no cruise list was fetched",
                "vessel_ids": [conflict["vessel_id"]],
                "vessel_names": [names.get(conflict["vessel_id"], "")],
                "shortname": "",
                "imo": "",
                "mmsi": "",
                "cs": "",
                "ices": "",
                "catalog_cruises": None,
            })
            seen_absent.add(rid)

    bundles = []
    notes = []
    count_differences = []
    cruise_problems = []
    for item in matched:
        if item["vessel_id"] in {c["vessel_id"] for c in stored_conflicts}:
            conflict = next(c for c in stored_conflicts if c["vessel_id"] == item["vessel_id"])
            item["notes"].append({
                "kind": "stored_r2r_id_conflict",
                "r2r_id": item["r2r_id"],
                "vessel_id": item["vessel_id"],
                "r2r_ids": conflict["r2r_ids"],
                "detail": "This directory ship stores more than one r2r_id, so the stored id was not a match key.",
            })
        rows = cruise_lists.get(item["shortname"])
        if rows is None:
            raise SystemExit("no cruise list for shortname " + item["shortname"])
        if rows and all(str(r.get("vessel_id") or "").strip() != item["r2r_id"] for r in rows if isinstance(r, dict)):
            raise SystemExit("cruise list for " + item["shortname"] + " did not return " + item["r2r_id"])
        cruises, stats = slim_cruises(rows, item["r2r_id"], as_of)
        if stats["other_vessels"]:
            cruise_problems.append({
                "r2r_id": item["r2r_id"],
                "vessel_id": item["vessel_id"],
                "kind": "other_vessel",
                "vessels": stats["other_vessels"],
                "detail": "Rows whose vessel_id was not this catalog vessel were left out of this file.",
            })
        if stats["bad_ids"] or stats["dup_ids"] or stats["bad_dates"] or stats["bad_dois"] or stats["bad_types"]:
            cruise_problems.append({
                "r2r_id": item["r2r_id"],
                "vessel_id": item["vessel_id"],
                "kind": "row_problems",
                "bad_ids": stats["bad_ids"],
                "duplicate_ids": stats["dup_ids"],
                "bad_dates": stats["bad_dates"],
                "bad_dois": stats["bad_dois"],
                "bad_types": stats["bad_types"],
            })
        catalog_n = item.get("catalog_cruises")
        try:
            catalog_n = int(catalog_n) if catalog_n is not None and str(catalog_n).strip() != "" else None
        except (TypeError, ValueError):
            catalog_n = None
        notes.extend(item["notes"])
        bundles.append({
            "id": item["vessel_id"],
            "name": names.get(item["vessel_id"], ""),
            "r2r_id": item["r2r_id"],
            "shortname": item["shortname"],
            "match": item["match"],
            "cruises": cruises,
            "catalog_cruises": catalog_n,
            "api": cruise_api(item["shortname"]),
            "doi_suffix": stats["doi_suffix"],
        })

    shared = drop_shared_cruise_ids(bundles)
    for item in bundles:
        catalog_n = item["catalog_cruises"]
        if catalog_n is not None and catalog_n != len(item["cruises"]):
            count_differences.append({
                "r2r_id": item["r2r_id"],
                "vessel_id": item["id"],
                "catalog_cruises": catalog_n,
                "imported": len(item["cruises"]),
                "detail": "The vessel field r2r_cruises is " + str(catalog_n) + ". After checks, " + str(len(item["cruises"])) + " rows were imported.",
            })
    bundles.sort(key=lambda item: item["id"])
    notes.sort(key=lambda item: (item.get("r2r_id") or "", item.get("kind") or "", item.get("field") or "", item.get("vessel_id") or ""))
    count_differences.sort(key=lambda item: item.get("r2r_id") or "")

    index_doc = {
        "schema": SCHEMA,
        "source": "R2R",
        "license": "CC0",
        "attribution": ATTRIBUTION,
        "as_of": as_of,
        "api": {
            "vessel": VESSEL_API,
            "cruise_by_vessel": CRUISE_BY_VESSEL + "{shortname}",
            "cruise_types": CRUISE_TYPES_API,
            "cruise_page": CRUISE_PAGE,
            "openapi": OPENAPI,
        },
        "columns": COLUMNS,
        "cruise_types": types,
        "note": (
            "One file per matched ship. Cruises are the R2R /api/cruise/vessel/{shortname} list. "
            "Column 0 is the R2R cruise id. as_of is the UTC fetch date and is repeated on every row. "
            "source_url is the public cruise page. Ships were matched on IMO, MMSI, call sign, ICES, "
            "or an r2r_id already stored in this repo. A name was not used. "
            "data/cruises.json and vessel.html are not edited."
        ),
        "counts": {
            "catalog_vessels": len(decisions),
            "matched": len(bundles),
            "cruises": sum(len(item["cruises"]) for item in bundles),
            "unmatched": len(unmatched) + len(absent),
            "ambiguous": len(ambiguous) + len(stored_conflicts),
        },
        "vessels": {},
    }
    files = {}
    for item in bundles:
        doc = {
            "schema": SCHEMA,
            "id": item["id"],
            "name": item["name"],
            "r2r_id": item["r2r_id"],
            "r2r_shortname": item["shortname"],
            "match": item["match"],
            "as_of": as_of,
            "source": "R2R",
            "license": "CC0",
            "api": item["api"],
            "vessel_url": vessel_page(item["r2r_id"]),
            "columns": COLUMNS,
            "cruises": item["cruises"],
        }
        files[item["id"]] = doc
        index_doc["vessels"][item["id"]] = {
            "file": item["id"] + ".json",
            "r2r_id": item["r2r_id"],
            "r2r_shortname": item["shortname"],
            "url": vessel_page(item["r2r_id"]),
            "api": item["api"],
            "match": item["match"],
            "vessel_name": item["name"],
            "cruises": len(item["cruises"]),
            "catalog_cruises": item["catalog_cruises"],
        }
    review = {
        "as_of": as_of,
        "script": "tools/import_r2r_cruises.py",
        "source": VESSEL_API,
        "cruise_api": CRUISE_BY_VESSEL + "{shortname}",
        "note": (
            "R2R catalog vessels that were not given a cruise file, stored r2r_ids that are not "
            "in the current catalog, and notes on ships that were imported. This is not a join "
            "to data/cruises.json. A name was not used as a match key."
        ),
        "unmatched": [review_row(item, names) for item in unmatched] + absent,
        "ambiguous": [review_row(item, names) for item in ambiguous] + [
            {
                "r2r_id": "",
                "reason": conflict["reason"],
                "vessel_ids": [conflict["vessel_id"]],
                "vessel_names": [names.get(conflict["vessel_id"], "")],
                "r2r_ids": conflict["r2r_ids"],
                "sources": conflict["sources"],
            }
            for conflict in stored_conflicts
        ],
        "notes": notes,
        "count_differences": count_differences,
        "cruise_problems": cruise_problems,
        "shared_cruise_ids": shared,
        "counts": {
            "unmatched": len(unmatched) + len(absent),
            "ambiguous": len(ambiguous) + len(stored_conflicts),
            "notes": len(notes),
            "count_differences": len(count_differences),
            "shared_cruise_ids": len(shared),
        },
    }
    review["unmatched"].sort(key=lambda item: item.get("r2r_id") or "")
    review["ambiguous"].sort(key=lambda item: (item.get("r2r_id") or "", ",".join(item.get("vessel_ids") or [])))
    return {"index": index_doc, "files": files, "review": review}


def write_outputs(result: dict) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    REVIEW_JSON.parent.mkdir(parents=True, exist_ok=True)
    for vid, doc in result["files"].items():
        if not MV_RE.fullmatch(vid):
            raise SystemExit("refusing to write " + vid)
        text = json.dumps(doc, ensure_ascii=False, indent=1) + "\n"
        if "\u2014" in text or "\u2013" in text:
            raise SystemExit("em or en dash in " + vid)
        (OUT_DIR / (vid + ".json")).write_text(text, encoding="utf-8")
    keep = {vid + ".json" for vid in result["files"]}
    keep.update({"index.json", "index.js"})
    for path in OUT_DIR.glob("MV-*.json"):
        if path.name not in keep:
            path.unlink()
    index_text = json.dumps(result["index"], ensure_ascii=False, indent=1) + "\n"
    (OUT_DIR / "index.json").write_text(index_text, encoding="utf-8")
    (OUT_DIR / "index.js").write_text(
        "/* Generated from data/r2r/cruises/index.json by tools/import_r2r_cruises.py. Do not edit. */\n"
        "window.RV_R2R_CRUISES=" + json.dumps(result["index"], ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    review_text = json.dumps(result["review"], ensure_ascii=False, indent=1) + "\n"
    if "\u2014" in review_text or "\u2013" in review_text:
        raise SystemExit("em or en dash in review file")
    REVIEW_JSON.write_text(review_text, encoding="utf-8")


def load_offline(folder: Path):
    def load(name):
        return json.loads((folder / name).read_text(encoding="utf-8"))
    catalog = rows_of(load("vessel.json"))
    types_path = folder / "cruise_types.json"
    types = type_map(load("cruise_types.json")) if types_path.is_file() else {}
    raw = load("cruises.json")
    lists = {}
    if not isinstance(raw, dict):
        raise SystemExit("cruises.json must be an object keyed by shortname")
    for short, payload in raw.items():
        lists[str(short)] = rows_of(payload) if not isinstance(payload, list) else payload
    return catalog, types, lists


def fetch_cruise_lists(matched_shortnames: list) -> dict:
    lists = {}
    for short in matched_shortnames:
        url = cruise_api(short)
        last = None
        for _attempt in range(3):
            try:
                payload = fetch_json(url)
                lists[short] = rows_of(payload)
                last = None
                break
            except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
                last = exc
        if last is not None:
            raise SystemExit("cruise fetch failed for " + short + ": " + str(last))
        print("fetched", short, len(lists[short]))
    return lists


def self_test() -> int:
    fails = []

    def check(name, cond):
        print(("ok " if cond else "FAIL ") + name)
        if not cond:
            fails.append(name)

    check("sharp imo", imo_ok("9388443") == "9388443")
    check("sproul imo rejected", imo_ok("8128747") == "")
    check("mmsi mid", norm_mmsi("367063060") == "367063060" and norm_mmsi("123456789") == "")
    check("call sign shape", norm_cs("wdc6908") == "WDC6908" and norm_cs("12345") == "")
    check("ices shape", norm_ices("33h5") == "33H5" and norm_ices("NAUTILUS") == "")
    check("no em dash in module docstring", "\u2014" not in (__doc__ or "") and "\u2013" not in (__doc__ or ""))

    vessels = [
        {"id": "MV-0100", "name": "Hugh R. Sharp", "imo": "9388443", "mmsi": "367063060", "cs": "WDL9840", "ices": "33H5"},
        {"id": "MV-0101", "name": "Hugh R. Sharp", "imo": "", "mmsi": "", "cs": "", "ices": ""},
        {"id": "MV-0102", "name": "Twin A", "imo": "2222224", "ices": "22TW"},
        {"id": "MV-0103", "name": "Twin B", "imo": "2222224", "ices": "22TW"},
        {"id": "MV-0104", "name": "Ices Ship", "ices": "44ZZ"},
        {"id": "MV-0105", "name": "Ghost", "imo": "", "mmsi": "", "cs": "", "ices": ""},
        {"id": "MV-0106", "name": "Name Trap"},
        {"id": "MV-0200", "name": "Decoy Holder", "imo": "1000007"},
        {"id": "MV-0201", "name": "Decoy Hull", "imo": "3333331"},
        {"id": "MV-0300", "name": "Nautilus", "imo": "6711883", "mmsi": "376404000", "cs": "J8B3605", "ices": "NAUT"},
    ]
    r2r_by_ship = {
        "MV-0100": "Hugh R. Sharp",
        "MV-0102": "Twin",
        "MV-0103": "Twin",
        "MV-0105": "Ghost",
        "MV-0200": "Decoy",
    }
    index = index_directory(vessels, r2r_by_ship)
    catalog = [
        {"id": "Hugh R. Sharp", "shortname": "Sharp", "short_name": "Sharp", "imo_number": "9388443", "mmsi_number": "367063060", "call_sign": "WDC6908", "ices_code": "33H5", "r2r_cruises": 2},
        {"id": "Twin", "shortname": "Twin", "short_name": "Twin", "imo_number": "2222224", "ices_code": "22TW", "r2r_cruises": 1},
        {"id": "Ices Only", "shortname": "Ices", "short_name": "Ices", "ices_code": "44ZZ", "r2r_cruises": 1},
        {"id": "Ghost", "shortname": "Ghost", "short_name": "Ghost", "r2r_cruises": 1},
        {"id": "Name Trap", "shortname": "Trap", "short_name": "Trap", "name": "Name Trap", "r2r_cruises": 4},
        {"id": "Decoy", "shortname": "Decoy", "short_name": "Decoy", "imo_number": "3333331", "r2r_cruises": 1},
        {"id": "Nautilus", "shortname": "Nautilus", "short_name": "Nautilus", "imo_number": "6711883", "mmsi_number": "376404000", "call_sign": "J8B3605", "ices_code": "NAUTILUS", "r2r_cruises": 1},
        {"id": "Split Name", "shortname": "A", "short_name": "B", "imo_number": "1000007"},
    ]
    decisions = {item["r2r_id"]: item for item in match_catalog(catalog, index)}
    sharp = decisions["Hugh R. Sharp"]
    check("call sign disagreement still imports on imo", sharp["status"] == "matched" and sharp["vessel_id"] == "MV-0100" and sharp["match"] == "imo+mmsi+ices+r2r_id")
    check("name twin is not selected", "MV-0101" not in sharp["candidates"])
    check(
        "disagreement note kept",
        any(n["kind"] == "identifier_disagreement" and n["field"] == "cs" and n["r2r_value"] == "WDC6908" for n in sharp["notes"]),
    )
    check("ambiguous twins not imported", decisions["Twin"]["status"] == "ambiguous" and decisions["Twin"]["vessel_id"] is None)
    check("ices only matches", decisions["Ices Only"]["status"] == "matched" and decisions["Ices Only"]["vessel_id"] == "MV-0104" and decisions["Ices Only"]["match"] == "ices")
    check("r2r_id alone matches when no identifier hits", decisions["Ghost"]["status"] == "matched" and decisions["Ghost"]["match"] == "r2r_id")
    check("name alone does not match", decisions["Name Trap"]["status"] == "unmatched")
    check("r2r_id and imo pointing at different ships is ambiguous", decisions["Decoy"]["status"] == "ambiguous" and "MV-0201" in decisions["Decoy"]["candidates"] and "MV-0200" in decisions["Decoy"]["candidates"])
    check("invalid ices is not a match key", decisions["Nautilus"]["status"] == "matched" and decisions["Nautilus"]["vessel_id"] == "MV-0300" and "ices" not in decisions["Nautilus"]["match"].split("+"))
    check("invalid ices noted", any(n["kind"] == "invalid_identifier" and n["field"] == "ices" for n in decisions["Nautilus"]["notes"]))
    check("disagreeing shortname is not fetched", decisions["Split Name"]["status"] == "ambiguous" and decisions["Split Name"]["shortname"] == "")

    as_of = "2026-12-04"
    rows = [
        {"cruise_id": "AT21-04", "cruise_name": "Science \u2014 leg", "cruise_type": "op_science", "depart_date": "2011-07-01", "arrive_date": "2011-07-20", "cruise_doi": "10.7284/901234", "vessel_id": "Hugh R. Sharp"},
        {"cruise_id": "OTHER1", "cruise_name": "Wrong ship", "cruise_type": "op_science", "depart_date": "2011-01-01", "arrive_date": "2011-01-02", "vessel_id": "Atlantis"},
        {"cruise_id": "BAD ID", "cruise_name": "nope", "vessel_id": "Hugh R. Sharp", "depart_date": "2011-01-01"},
        {"cruise_id": "HRS1", "cruise_name": "One", "cruise_type": "transit", "depart_date": "2012-01-01", "arrive_date": "2012-01-02", "vessel_id": "Hugh R. Sharp"},
        {"cruise_id": "HRS1", "cruise_name": "Two", "cruise_type": "transit", "depart_date": "2012-02-01", "arrive_date": "2012-02-02", "vessel_id": "Hugh R. Sharp"},
        {"cruise_id": "SUFFIX", "cruise_name": "Doi suffix", "cruise_type": "op_science", "depart_date": "2013-05-06", "arrive_date": None, "cruise_doi": "906689", "vessel_id": "Hugh R. Sharp"},
    ]
    cruises, stats = slim_cruises(rows, "Hugh R. Sharp", as_of)
    ids = [row[0] for row in cruises]
    check("cruise from another vessel is dropped", stats["other_vessels"] == {"Atlantis": 1} and "OTHER1" not in ids)
    check("bad cruise id dropped", "BAD ID" not in ids and "BAD ID" in stats["bad_ids"])
    check("disagreeing duplicate cruise id dropped", "HRS1" not in ids and "HRS1" in stats["dup_ids"])
    check("em dash in a cruise name is stored as a hyphen", any(row[0] == "AT21-04" and row[1] == "Science - leg" and "\u2014" not in row[1] for row in cruises))
    at = next(row for row in cruises if row[0] == "AT21-04")
    check("row carries id, source url, and as_of", at[6] == "https://www.rvdata.us/search/cruise/AT21-04" and at[7] == as_of and at[3] == "2011-07-01")
    check("doi suffix uses the R2R prefix", any(row[0] == "SUFFIX" and row[5] == "10.7284/906689" for row in cruises) and stats["doi_suffix"] == 1)
    check("bad calendar date becomes null", norm_date("2011-02-31") == (None, True) and norm_date("") == (None, False))
    check("datetime is not trimmed", norm_date("2011-07-01T00:00:00Z")[0] is None)

    bundles = [
        {"id": "MV-0100", "cruises": [["SAME", "a", None, "2011-01-01", None, None, cruise_page("SAME"), as_of]]},
        {"id": "MV-0104", "cruises": [["SAME", "b", None, "2011-01-02", None, None, cruise_page("SAME"), as_of]]},
    ]
    shared = drop_shared_cruise_ids(bundles)
    check("shared cruise id removed from both ships", shared and shared[0]["cruise_id"] == "SAME" and bundles[0]["cruises"] == [] and bundles[1]["cruises"] == [])

    cruise_lists = {
        "Sharp": [rows[0]],
        "Ices": [{"cruise_id": "ZZ1", "cruise_name": "Ices cruise", "cruise_type": "op_science", "depart_date": "2001-01-01", "arrive_date": "2001-01-02", "vessel_id": "Ices Only"}],
        "Ghost": [{"cruise_id": "GH1", "cruise_name": "Ghost cruise", "cruise_type": "maintenance", "depart_date": "2002-03-04", "arrive_date": "2002-03-05", "vessel_id": "Ghost"}],
        "Nautilus": [{"cruise_id": "NA1", "cruise_name": "Nautilus cruise", "cruise_type": "op_science", "depart_date": "2003-01-01", "arrive_date": "2003-01-02", "vessel_id": "Nautilus"}],
    }
    # Rebuild from the same catalog but only ships we will pretend to fetch.
    # match_catalog already classified the others. build() fetches every match, so pass lists for each match.
    matched_names = [item["shortname"] for item in match_catalog(catalog, index) if item["status"] == "matched"]
    check("matched shortnames", set(matched_names) == {"Sharp", "Ices", "Ghost", "Nautilus"})
    built = build(catalog, cruise_lists, {"op_science": "Operational: Science Mission"}, vessels, r2r_by_ship, [], [{"r2r_id": "Atlantis II", "where": ["vessel_status"], "vessel_ids": ["MV-0113"]}], as_of)
    ids_out = set(built["index"]["vessels"])
    check("build keeps the four matches", ids_out == {"MV-0100", "MV-0104", "MV-0105", "MV-0300"})
    check("build leaves twins and the name trap out", "MV-0102" not in ids_out and "MV-0106" not in ids_out and "MV-0201" not in ids_out)
    check("absent stored id is unmatched", any(row["r2r_id"] == "Atlantis II" and "MV-0113" in row["vessel_ids"] for row in built["review"]["unmatched"]))
    check("name trap is unmatched", any(row["r2r_id"] == "Name Trap" for row in built["review"]["unmatched"]))
    sharp_rows = built["files"]["MV-0100"]["cruises"]
    check("built row has no em dash", sharp_rows and "\u2014" not in json.dumps(sharp_rows) and sharp_rows[0][1] == "Science - leg")

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("self-test ok")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import R2R cruise lists keyed by R2R cruise id.")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and do not write files or use the network")
    parser.add_argument("--offline", metavar="DIR", help="read vessel.json, cruise_types.json, and cruises.json from DIR")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    as_of = today_utc()
    if args.offline:
        catalog, types, lists = load_offline(Path(args.offline))
    else:
        catalog = rows_of(fetch_json(VESSEL_API))
        types = type_map(fetch_json(CRUISE_TYPES_API))
        lists = None
    vessels = json.loads(VESSELS_JSON.read_text(encoding="utf-8"))
    status = json.loads(STATUS_JSON.read_text(encoding="utf-8")).get("vessels") or {}
    equipment = json.loads(EQ_INDEX.read_text(encoding="utf-8"))
    r2r_by_ship, stored_conflicts, extras = collect_stored_ids(status, equipment, load_r2r_js())
    if lists is None:
        index = index_directory(vessels, r2r_by_ship)
        preview = match_catalog(catalog, index)
        shorts = sorted({item["shortname"] for item in preview if item["status"] == "matched" and item["shortname"]})
        lists = fetch_cruise_lists(shorts)
    result = build(catalog, lists, types, vessels, r2r_by_ship, stored_conflicts, extras, as_of)
    write_outputs(result)
    counts = result["index"]["counts"]
    print("as_of", as_of)
    print("catalog", counts["catalog_vessels"], "matched", counts["matched"], "cruises", counts["cruises"])
    print("unmatched", counts["unmatched"], "ambiguous", counts["ambiguous"], "notes", result["review"]["counts"]["notes"])
    for vid, row in result["index"]["vessels"].items():
        print("{id} {r2r} {n} {how}".format(id=vid, r2r=row["r2r_id"], n=row["cruises"], how=row["match"]))
    for row in result["review"]["unmatched"]:
        print("unmatched", row["r2r_id"], row["reason"])
    for row in result["review"]["ambiguous"]:
        print("ambiguous", row.get("r2r_id") or row.get("vessel_ids"), row["reason"])
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
