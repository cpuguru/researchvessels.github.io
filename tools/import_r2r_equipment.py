#!/usr/bin/env python3
"""Import R2R underway inventories into the equipment files.

Reads the public Rolling Deck to Repository APIs (CC0):

    https://service.rvdata.us/api/underway          type, make, model, serial, location
    https://service.rvdata.us/api/operator_cruise/  fileset_types and depart_date
    https://service.rvdata.us/api/devices/          device-type names
    https://service.rvdata.us/api/vessel/           IMO and ICES, used only to join

Matches an R2R vessel to data/vessels.json by r2r_id (when that field is present),
then by IMO, then by ICES. A name match is not used. Serial numbers are dropped.
Operator-entered and other non-R2R items already in data/equipment.json are kept.

Writes one file per matched vessel under data/equipment/r2r/ plus an index.
Refreshes R2R items inside data/equipment.json only for vessels that file already
lists, so the two compiled operator records are not rewritten. Also refreshes
data/equipment.js, data/equipment/r2r/index.js, and a slim search index
(data/equipment/r2r/search.json) used by the equipment search page. The site
has no build step.

    python3 tools/import_r2r_equipment.py
    python3 tools/import_r2r_equipment.py --self-test
    python3 tools/import_r2r_equipment.py --write-search
    python3 tools/import_r2r_equipment.py --offline /path/to/api-dumps

Offline dumps are the raw API JSON objects (with a "data" array), named
underway.json, operator_cruise.json, devices.json and vessel.json.

Standard library only. Does not edit data/vessels.json.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import urllib.request
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
EQ_JSON = ROOT / "data" / "equipment.json"
EQ_JS = ROOT / "data" / "equipment.js"
OUT_DIR = ROOT / "data" / "equipment" / "r2r"
VESSELS_JSON = ROOT / "data" / "vessels.json"

API = "https://service.rvdata.us/api"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
RECENT_YEAR = 2023
ID_RE = re.compile(r"^MV-[0-9]{4}$")
ICES_RE = re.compile(r"^[0-9A-Z]{4}$")
ITEM_ID_RE = re.compile(r"^[A-Za-z0-9._-]{1,64}$")
DEVICE_RE = re.compile(r"^[A-Za-z0-9:_-]{1,40}$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

# Device types that are not in /api/devices/ but appear on underway rows.
EXTRA_TYPES = {
    "acqsys": "Data acquisition system",
    "sensor:temperature": "Temperature sensor",
    "camera": "Camera",
}

ACOUSTICS = {"adcp", "multibeam", "singlebeam", "splitbeam", "subbottom", "usbl", "hdss"}
CTD = {"ctd", "expendableprobe"}
WINCH = {"winch"}
COMMS = {"acqsys", "timeserver"}

# L05 codes already used for these device types on the compiled R2R rows.
L05_BY_TYPE = {
    "adcp": "115",
    "multibeam": "157",
    "singlebeam": "156",
    "splitbeam": "400",
    "ctd": "130",
    "tsg": "133",
    "fluorometer": "113",
    "transmissometer": "124",
    "radiometer": "122",
    "metstation": "102",
    "anemometer": "101",
    "gravimeter": "158",
    "magnetometer": "159",
    "gnss": "POS02",
    "ins": "POS19",
    "usbl": "POS26",
}

MAKE_EQUIV = {
    "rdi": "rdi",
    "teledynerdi": "rdi",
    "seabird": "seabird",
    "rmyoung": "rmyoung",
    "wetlabs": "wetlabs",
}


def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=180) as resp:
        return json.loads(resp.read().decode("utf-8"))


def rows_of(payload):
    if isinstance(payload, dict) and isinstance(payload.get("data"), list):
        return payload["data"]
    if isinstance(payload, list):
        return payload
    raise SystemExit("API payload has no data array")


def today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def squash(value) -> str:
    return re.sub(r"[^a-z0-9]+", "", str(value or "").lower())


def make_key(value) -> str:
    key = squash(value)
    return MAKE_EQUIV.get(key, key)


def clean(value, limit: int) -> str:
    text = str(value or "")
    text = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text[:limit]


def norm_imo(value) -> str:
    digits = re.sub(r"\D", "", "" if value is None else str(value))
    return digits if len(digits) == 7 else ""


def norm_ices(value) -> str:
    text = str(value or "").strip().upper()
    return text if ICES_RE.fullmatch(text) else ""


def r2r_page(r2r_id: str) -> str:
    from urllib.parse import quote
    return "https://www.rvdata.us/search/vessel/" + quote(r2r_id, safe="")


def is_r2r_item(item: dict) -> bool:
    if not isinstance(item, dict):
        return False
    source = str((item.get("prov") or {}).get("source") or "")
    item_id = str(item.get("id") or "")
    return "R2R" in source or "Rolling Deck" in source or "-r2r-" in item_id


def parse_pg_array(value) -> list:
    if value is None:
        return []
    text = str(value).strip()
    if not text or text in {"null", "{NULL}", "{}"}:
        return []
    if text.startswith("{") and text.endswith("}"):
        text = text[1:-1]
    out = []
    for part in text.split(","):
        token = part.strip().strip('"')
        if token and token.upper() != "NULL":
            out.append(token)
    return out


def device_label(type_id: str, names: dict) -> str:
    if type_id in names:
        label = names[type_id]
    elif type_id.lower() in EXTRA_TYPES:
        label = EXTRA_TYPES[type_id.lower()]
    elif type_id.lower() in names:
        label = names[type_id.lower()]
    else:
        label = type_id
    if label.islower():
        label = label[:1].upper() + label[1:]
    return clean(label, 120) or "Instrument"


def category_for(type_id: str) -> str:
    key = type_id.lower()
    if key in ACOUSTICS:
        return "acoustics"
    if key in CTD:
        return "ctd"
    if key in WINCH:
        return "winches"
    if key in COMMS:
        return "comms"
    if key == "camera":
        return "other"
    return "underway"


def blank_item_shell():
    return {
        "l22": None,
        "quantity": 1,
        "specs": "",
        "measure": None,
        "status": "installed",
        "notes": {},
        "notes_original_lang": None,
        "updated_by_role": "ResearchVessels.org compiler",
    }


def l22_crosswalk(equipment: dict) -> dict:
    """make+model -> (l22, l05) from items already compiled in this repo."""
    found = {}
    vessels = equipment.get("vessels") if isinstance(equipment, dict) else None
    if not isinstance(vessels, dict):
        return found
    for rec in vessels.values():
        if not isinstance(rec, dict):
            continue
        for item in rec.get("items") or []:
            if not isinstance(item, dict):
                continue
            code = item.get("l22")
            if not isinstance(code, str) or not re.fullmatch(r"TOOL[0-9]{4}", code):
                continue
            key = (make_key(item.get("make")), squash(item.get("model")))
            if not key[0] or not key[1]:
                continue
            prev = found.get(key)
            l05 = item.get("l05") if isinstance(item.get("l05"), str) else None
            if prev is None:
                found[key] = (code, l05)
            elif prev[0] != code:
                found[key] = (None, None)
    return {k: v for k, v in found.items() if v[0]}


def index_directory(vessels: list) -> dict:
    by_r2r = defaultdict(list)
    by_imo = defaultdict(list)
    by_ices = defaultdict(list)
    by_id = {}
    for rec in vessels:
        if not isinstance(rec, dict) or not ID_RE.fullmatch(str(rec.get("id") or "")):
            continue
        by_id[rec["id"]] = rec
        for field in ("r2r_id", "r2r"):
            token = rec.get(field)
            if isinstance(token, str) and token.strip():
                by_r2r[token.strip()].append(rec)
        imo = norm_imo(rec.get("imo"))
        ices = norm_ices(rec.get("ices"))
        if imo:
            by_imo[imo].append(rec)
        if ices:
            by_ices[ices].append(rec)
    return {"by_r2r": by_r2r, "by_imo": by_imo, "by_ices": by_ices, "by_id": by_id}


def unique(recs: list):
    ids = []
    seen = set()
    for rec in recs:
        if rec["id"] not in seen:
            seen.add(rec["id"])
            ids.append(rec)
    return ids


def identifiers_conflict(rec: dict, imo: str, ices: str) -> str:
    rv_imo = norm_imo(rec.get("imo"))
    rv_ices = norm_ices(rec.get("ices"))
    if imo and rv_imo and imo != rv_imo:
        return "IMO " + imo + " vs directory " + rv_imo
    if ices and rv_ices and ices != rv_ices:
        return "ICES " + ices + " vs directory " + rv_ices
    return ""


def match_vessel(r2r_id: str, meta: dict, index: dict):
    """Return (directory record or None, match label, imo, ices, notes)."""
    imo = norm_imo(meta.get("imo_number") if meta else "")
    ices = norm_ices(meta.get("ices_code") if meta else "")
    notes = []

    def accept(recs, how):
        recs = unique(recs)
        if not recs:
            return None
        if len(recs) > 1:
            notes.append(how + " matches " + ", ".join(rec["id"] for rec in recs))
            return None
        conflict = identifiers_conflict(recs[0], imo, ices)
        if conflict:
            notes.append(how + " conflict (" + conflict + ")")
            return None
        return recs[0], how

    hit = accept(index["by_r2r"].get(r2r_id, []), "r2r_id")
    if hit:
        return hit[0], hit[1], imo, ices, notes
    if any(note.startswith("r2r_id conflict") for note in notes):
        return None, "", imo, ices, notes
    hit = accept(index["by_imo"].get(imo, []), "imo") if imo else None
    if hit:
        how = "imo+ices" if ices and norm_ices(hit[0].get("ices")) == ices else "imo"
        return hit[0], how, imo, ices, notes
    hit = accept(index["by_ices"].get(ices, []), "ices") if ices else None
    if hit:
        how = "imo+ices" if imo and norm_imo(hit[0].get("imo")) == imo else "ices"
        return hit[0], how, imo, ices, notes
    return None, "", imo, ices, notes


def last_seen_years(cruises: list) -> dict:
    """r2r vessel name -> {device type lower: latest depart year}."""
    out = defaultdict(dict)
    for row in cruises:
        if not isinstance(row, dict):
            continue
        name = str(row.get("vessel_name") or row.get("vessel") or "").strip()
        depart = str(row.get("depart_date") or "")
        if not name or len(depart) < 4 or not depart[:4].isdigit():
            continue
        year = int(depart[:4])
        if year < 1900 or year > 2100:
            continue
        for token in parse_pg_array(row.get("fileset_types")):
            key = token.lower()
            prev = out[name].get(key)
            if prev is None or year > prev:
                out[name][key] = year
    return out


def recency_for(year):
    if year is None:
        return "unverified", None
    if year >= RECENT_YEAR:
        return "recent", year
    return "legacy", year


def item_id(vessel_id: str, dedupe_key: str) -> str:
    digest = hashlib.sha1(dedupe_key.encode("utf-8")).hexdigest()[:8]
    return vessel_id + "-r2r-" + digest


def build_items(vessel_id: str, r2r_id: str, raw_rows: list, years: dict, names: dict, crosswalk: dict, fetched: str):
    groups = {}
    order = []
    for row in raw_rows:
        if not isinstance(row, dict):
            continue
        type_id = clean(row.get("device_type"), 40)
        if not type_id or not DEVICE_RE.fullmatch(type_id):
            continue
        make = clean(row.get("make"), 80)
        model = clean(row.get("model"), 80)
        location = clean(row.get("location"), 200)
        # Serial is intentionally not read into the published item.
        key = type_id.lower() + "|" + make.lower() + "|" + model.lower()
        bucket = groups.get(key)
        if bucket is None:
            bucket = {"type_id": type_id, "make": make, "model": model, "locations": [], "n": 0}
            groups[key] = bucket
            order.append(key)
        bucket["n"] += 1
        if location and location not in bucket["locations"]:
            bucket["locations"].append(location)
    items = []
    for key in order:
        bucket = groups[key]
        type_id = bucket["type_id"]
        label = device_label(type_id, names)
        year = years.get(type_id.lower())
        if year is None:
            year = years.get(type_id)
        flag, seen = recency_for(year)
        location = clean("; ".join(bucket["locations"]), 200)
        l22, l05 = crosswalk.get((make_key(bucket["make"]), squash(bucket["model"])), (None, None))
        if l05 is None:
            l05 = L05_BY_TYPE.get(type_id.lower())
        item = blank_item_shell()
        item.update({
            "id": item_id(vessel_id, key),
            "category": category_for(type_id),
            "name": label,
            "make": bucket["make"] or None,
            "model": bucket["model"] or None,
            "l22": l22,
            "l05": l05,
            "quantity": min(bucket["n"], 999),
            "device_type": type_id,
            "location": location or None,
            "last_seen": seen,
            "recency": flag,
            "updated_at": fetched,
            "prov": {
                "verification": "compiled",
                "source": "R2R",
                "source_url": r2r_page(r2r_id),
                "by_role": "ResearchVessels.org compiler",
                "at": fetched,
            },
        })
        if item["category"] == "other":
            item["category_other"] = label[:60]
        items.append(item)
    items.sort(key=lambda it: (str(it["name"]).lower(), str(it.get("make") or "").lower(), str(it.get("model") or "").lower(), it["id"]))
    return items


def validate_item(item: dict) -> list:
    errors = []
    if not ITEM_ID_RE.fullmatch(str(item.get("id") or "")):
        errors.append("bad id")
    if item.get("category") not in {"acoustics", "ctd", "winches", "handling", "labs", "vehicles", "underway", "comms", "other"}:
        errors.append("bad category")
    if not item.get("name") or len(item["name"]) > 120:
        errors.append("bad name")
    for field, limit in (("make", 80), ("model", 80)):
        value = item.get(field)
        if value is not None and (not isinstance(value, str) or len(value) > limit):
            errors.append("bad " + field)
    if item.get("l22") is not None and not re.fullmatch(r"TOOL[0-9]{4}", str(item.get("l22"))):
        errors.append("bad l22")
    if item.get("status") != "installed":
        errors.append("bad status")
    if not DATE_RE.fullmatch(str(item.get("updated_at") or "")):
        errors.append("bad updated_at")
    if item.get("recency") not in {"recent", "legacy", "unverified"}:
        errors.append("bad recency")
    if "serial" in item or "serial_number" in item:
        errors.append("serial published")
    blob = json.dumps(item)
    if re.search(r'"serial"\s*:', blob):
        errors.append("serial key")
    prov = item.get("prov") or {}
    if prov.get("source") != "R2R":
        errors.append("source")
    if not str(prov.get("source_url") or "").startswith("https://www.rvdata.us/"):
        errors.append("source_url")
    return errors


def count_flags(items: list) -> dict:
    counts = {"items": len(items), "recent": 0, "legacy": 0, "unverified": 0}
    for item in items:
        flag = item.get("recency")
        if flag in counts:
            counts[flag] += 1
    return counts


def merge_equipment(equipment: dict, docs: dict, fetched: str) -> dict:
    """Replace R2R items on vessels this file already contains. Leave every other record alone."""
    out = json.loads(json.dumps(equipment))
    vessels = out.setdefault("vessels", {})
    for vessel_id, doc in docs.items():
        rec = vessels.get(vessel_id)
        if not isinstance(rec, dict):
            continue
        kept = [item for item in (rec.get("items") or []) if isinstance(item, dict) and not is_r2r_item(item)]
        rec["items"] = kept + doc["items"]
        if not rec.get("vessel_id"):
            rec["vessel_id"] = vessel_id
        if doc.get("ices_code") and not rec.get("ices_code"):
            rec["ices_code"] = doc["ices_code"]
    note = str(out.get("note") or "")
    extra = (
        " R2R underway inventories for matched ships are stored one vessel per file in "
        "data/equipment/r2r/. R2R items already in this file are refreshed from that import. "
        "Operator-compiled items are left in place."
    )
    if "data/equipment/r2r/" not in note:
        out["note"] = note.rstrip() + extra
    out["updated"] = fetched
    return out


def build(vessels, r2r_vessels, underway, cruises, devices, equipment, fetched: str):
    names = {}
    for row in devices:
        if isinstance(row, dict) and row.get("id") and row.get("name"):
            names[str(row["id"])] = str(row["name"])
    catalog = {}
    for row in r2r_vessels:
        if isinstance(row, dict) and row.get("id"):
            catalog[str(row["id"])] = row
    by_ship = defaultdict(list)
    for row in underway:
        if isinstance(row, dict) and row.get("vessel"):
            by_ship[str(row["vessel"])].append(row)
    years = last_seen_years(cruises)
    index = index_directory(vessels)
    crosswalk = l22_crosswalk(equipment)
    previous = {}
    for vessel_id, rec in (equipment.get("vessels") or {}).items():
        items = rec.get("items") if isinstance(rec, dict) else None
        previous[vessel_id] = sum(1 for item in (items or []) if is_r2r_item(item))

    docs = {}
    skipped = []
    for r2r_id in sorted(by_ship):
        meta = catalog.get(r2r_id) or {}
        rec, how, imo, ices, notes = match_vessel(r2r_id, meta, index)
        if rec is None:
            if notes:
                reason = "; ".join(notes)
            elif not meta:
                reason = "not in the R2R vessel catalog, so there is no IMO or ICES to join"
            elif imo or ices:
                reason = "IMO " + (imo or "-") + " and ICES " + (ices or "-") + " are not on a directory vessel"
            else:
                reason = "no R2R id, IMO, or ICES match in data/vessels.json"
            skipped.append({
                "r2r_id": r2r_id,
                "reason": reason,
                "imo": imo or None,
                "ices": ices or None,
                "rows": len(by_ship[r2r_id]),
            })
            continue
        rv_ices = norm_ices(rec.get("ices")) or ices or None
        items = build_items(rec["id"], r2r_id, by_ship[r2r_id], years.get(r2r_id, {}), names, crosswalk, fetched)
        problems = []
        seen_ids = set()
        for item in items:
            problems.extend(validate_item(item))
            if item["id"] in seen_ids:
                problems.append("duplicate id " + item["id"])
            seen_ids.add(item["id"])
        if problems:
            raise SystemExit(r2r_id + " failed validation: " + "; ".join(problems[:8]))
        counts = count_flags(items)
        docs[rec["id"]] = {
            "schema": "rv-equipment/1",
            "source": "R2R",
            "fetched": fetched,
            "vessel_id": rec["id"],
            "vessel_name": rec.get("name"),
            "r2r_id": r2r_id,
            "r2r_url": r2r_page(r2r_id),
            "match": how,
            "ices_code": rv_ices,
            "items": items,
            "counts": counts,
            "previous_r2r_items": previous.get(rec["id"], 0),
        }
    catalog_index = {
        "schema": "rv-equipment-r2r/1",
        "source": "R2R",
        "license": "CC0",
        "attribution": "Rolling Deck to Repository (R2R), rvdata.us. Compilation CC BY 4.0, Doug White / researchvessels.org.",
        "fetched": fetched,
        "api": {
            "underway": API + "/underway",
            "operator_cruise": API + "/operator_cruise/",
            "devices": API + "/devices/",
            "vessel": API + "/vessel/",
        },
        "recent_from_year": RECENT_YEAR,
        "note": (
            "One file per matched vessel. Items use the rv-equipment/1 item fields plus device_type, "
            "location, last_seen and recency. recency is recent when that device type appears in an "
            "R2R cruise fileset in " + str(RECENT_YEAR) + " or later, legacy when the latest fileset "
            "of that type is older, and unverified when the underway inventory lists it and no cruise "
            "fileset names the type. Serial numbers are not stored. data/vessels.json is not edited."
        ),
        "vessels": {},
        "skipped": skipped,
    }
    for vessel_id in sorted(docs):
        doc = docs[vessel_id]
        counts = doc["counts"]
        catalog_index["vessels"][vessel_id] = {
            "file": vessel_id + ".json",
            "r2r_id": doc["r2r_id"],
            "url": doc["r2r_url"],
            "match": doc["match"],
            "vessel_name": doc["vessel_name"],
            "items": counts["items"],
            "recent": counts["recent"],
            "legacy": counts["legacy"],
            "unverified": counts["unverified"],
            "previous_r2r_items": doc["previous_r2r_items"],
        }
    updated = merge_equipment(equipment, docs, fetched)
    return {"docs": docs, "index": catalog_index, "equipment": updated, "search": search_document(docs, fetched)}


def public_r2r_url(url: str) -> str:
    text = str(url or "").strip()
    if text.startswith("https://www.rvdata.us/") or text.startswith("https://rvdata.us/"):
        return text
    return ""


def search_document(docs: dict, fetched: str) -> dict:
    """Slim rows for equipment search. No serials, locations, or provenance blobs."""
    labels = {}
    vessels = {}
    for vessel_id in sorted(docs):
        doc = docs[vessel_id]
        if not isinstance(doc, dict) or not ID_RE.fullmatch(str(vessel_id)):
            continue
        rows = []
        for item in doc.get("items") or []:
            if not isinstance(item, dict):
                continue
            type_id = str(item.get("device_type") or "")
            recency = item.get("recency")
            if not DEVICE_RE.fullmatch(type_id) or recency not in {"recent", "legacy", "unverified"}:
                continue
            make = clean(item.get("make"), 80)
            model = clean(item.get("model"), 80)
            label = clean(item.get("name"), 120) or type_id
            labels.setdefault(type_id, label)
            rows.append([type_id, make, model, recency])
        rows.sort(key=lambda row: (row[0].lower(), row[1].lower(), row[2].lower(), row[3]))
        vessels[vessel_id] = {"url": public_r2r_url(doc.get("r2r_url")), "rows": rows}
    types = [{"id": key, "label": labels[key]} for key in sorted(labels, key=lambda key: (labels[key].lower(), key))]
    return {
        "schema": "rv-equipment-r2r-search/1",
        "source": "R2R",
        "fetched": fetched if DATE_RE.fullmatch(str(fetched or "")) else "",
        "columns": ["device_type", "make", "model", "recency"],
        "note": (
            "Slim index for the equipment search page. Each row is device_type, make, model, recency. "
            "Device type names are in types. Serial numbers, locations, and full provenance stay out of "
            "this file. The vessel page still loads one MV-####.json when that ship is opened."
        ),
        "types": types,
        "vessels": vessels,
    }


def search_from_disk() -> dict:
    docs = {}
    fetched = ""
    for path in sorted(OUT_DIR.glob("MV-*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        vessel_id = str(doc.get("vessel_id") or path.stem)
        docs[vessel_id] = doc
        if not fetched:
            fetched = str(doc.get("fetched") or "")
    return search_document(docs, fetched)


def write_text(path: Path, text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def write_outputs(result) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    keep = set()
    for vessel_id, doc in result["docs"].items():
        public = {
            "schema": doc["schema"],
            "source": "R2R",
            "fetched": doc["fetched"],
            "vessel_id": doc["vessel_id"],
            "vessel_name": doc["vessel_name"],
            "r2r_id": doc["r2r_id"],
            "r2r_url": doc["r2r_url"],
            "match": doc["match"],
            "ices_code": doc["ices_code"],
            "items": doc["items"],
        }
        name = vessel_id + ".json"
        keep.add(name)
        write_text(OUT_DIR / name, json.dumps(public, ensure_ascii=False, indent=1) + "\n")
    for path in OUT_DIR.glob("MV-*.json"):
        if path.name not in keep:
            path.unlink()
    write_text(OUT_DIR / "index.json", json.dumps(result["index"], ensure_ascii=False, indent=1) + "\n")
    write_text(
        OUT_DIR / "index.js",
        "/* Generated from data/equipment/r2r/index.json by tools/import_r2r_equipment.py. Do not edit. */\n"
        "window.RV_EQ_R2R=" + json.dumps(result["index"], ensure_ascii=False, separators=(",", ":")) + ";\n",
    )
    write_search(result["search"])
    write_text(EQ_JSON, json.dumps(result["equipment"], ensure_ascii=False, indent=1) + "\n")
    write_text(
        EQ_JS,
        "/* Generated from data/equipment.json by tools/import_r2r_equipment.py. Do not edit. */\n"
        "window.RV_EQUIP=" + json.dumps(result["equipment"], ensure_ascii=False, separators=(",", ":")) + ";\n",
    )


def write_search(doc: dict) -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    write_text(OUT_DIR / "search.json", json.dumps(doc, ensure_ascii=False, indent=1) + "\n")
    write_text(
        OUT_DIR / "search.js",
        "/* Generated from data/equipment/r2r/search.json by tools/import_r2r_equipment.py. Do not edit. */\n"
        "window.RV_EQ_R2R_SEARCH=" + json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + ";\n",
    )


def load_offline(folder: Path):
    def load(name):
        return json.loads((folder / name).read_text(encoding="utf-8"))
    return load("vessel.json"), load("underway.json"), load("operator_cruise.json"), load("devices.json")


def self_test() -> None:
    vessels = [
        {"id": "MV-0001", "name": "Operator Ship", "imo": "1000007"},
        {"id": "MV-0002", "name": "Taani", "imo": "9900019"},
        {"id": "MV-0003", "name": "Sikuliaq", "imo": "9651125"},
        {"id": "MV-0004", "name": "Sharp", "imo": "9388443", "ices": "33H5", "r2r_id": "Hugh R. Sharp"},
        {"id": "MV-0005", "name": "Twin A", "imo": "2222224"},
        {"id": "MV-0006", "name": "Twin B", "imo": "2222224"},
    ]
    r2r_vessels = [
        {"id": "Hugh R. Sharp", "imo_number": "9388443", "ices_code": "33H5"},
        {"id": "Sikuliaq", "imo_number": "9578945", "ices_code": "33BI"},
        {"id": "Twin", "imo_number": "2222224", "ices_code": "22TW"},
        {"id": "Ices Only", "imo_number": "", "ices_code": "44ZZ"},
    ]
    vessels.append({"id": "MV-0007", "name": "Ices Ship", "ices": "44ZZ"})
    underway = [
        {"vessel": "Hugh R. Sharp", "device_type": "adcp", "make": "RDI", "model": "WM-300", "serial": "SECRET1", "location": "hull"},
        {"vessel": "Hugh R. Sharp", "device_type": "adcp", "make": "RDI", "model": "WM-300", "serial": "SECRET2", "location": "hull"},
        {"vessel": "Hugh R. Sharp", "device_type": "ctd", "make": "SeaBird", "model": "SBE-911+", "serial": None, "location": ""},
        {"vessel": "Hugh R. Sharp", "device_type": "winch", "make": "Markey", "model": "DUSH-5", "serial": "WINCH-9", "location": "main deck"},
        {"vessel": "Taani", "device_type": "gnss", "make": "Furuno", "model": "GP-170", "serial": "NOPE", "location": "bridge"},
        {"vessel": "Seward Johnson", "device_type": "gnss", "make": "Furuno", "model": "GP-90", "serial": "NOPE2", "location": ""},
        {"vessel": "Sikuliaq", "device_type": "adcp", "make": "RDI", "model": "OS-75", "serial": "X", "location": ""},
        {"vessel": "Twin", "device_type": "gnss", "make": "A", "model": "B", "serial": "T", "location": ""},
        {"vessel": "Ices Only", "device_type": "metstation", "make": "Vaisala", "model": "WXT520", "serial": "", "location": "mast"},
    ]
    cruises = [
        {"vessel_name": "Hugh R. Sharp", "depart_date": "2024-05-01", "fileset_types": "{adcp}"},
        {"vessel_name": "Hugh R. Sharp", "depart_date": "2019-01-01", "fileset_types": "{ctd,adcp}"},
        {"vessel_name": "Ices Only", "depart_date": "2023-06-01", "fileset_types": "{metstation}"},
    ]
    devices = [
        {"id": "adcp", "name": "ADCP"},
        {"id": "ctd", "name": "CTD"},
        {"id": "gnss", "name": "GNSS"},
        {"id": "winch", "name": "winch"},
        {"id": "metstation", "name": "Met Station"},
    ]
    equipment = {
        "schema": "rv-equipment/1",
        "updated": "2020-01-01",
        "note": "Operator-maintained.",
        "vessels": {
            "MV-0004": {
                "vessel_id": "MV-0004",
                "items": [
                    {
                        "id": "MV-0004-r2r-001",
                        "category": "acoustics",
                        "name": "ADCP",
                        "make": "Teledyne RDI",
                        "model": "WM-300",
                        "l22": "TOOL0749",
                        "l05": "115",
                        "status": "installed",
                        "updated_at": "2020-01-01",
                        "prov": {"source": "Rolling Deck to Repository (R2R) vessel instrument list, CC0"},
                    },
                    {
                        "id": "MV-0004-op-1",
                        "category": "labs",
                        "name": "Wet lab",
                        "make": "",
                        "model": "",
                        "status": "installed",
                        "updated_at": "2020-01-01",
                        "prov": {"verification": "operator-verified", "source": "Operator"},
                    },
                ],
            },
            "MV-0001": {
                "vessel_id": "MV-0001",
                "items": [
                    {
                        "id": "MV-0001-x-001",
                        "category": "labs",
                        "name": "Fish lab",
                        "status": "installed",
                        "updated_at": "2020-01-01",
                        "prov": {"source": "Operator technical specification / brochure (compiled)"},
                    }
                ],
            },
        },
    }
    first = build(vessels, r2r_vessels, underway, cruises, devices, equipment, "2026-12-01")
    second = build(vessels, r2r_vessels, underway, cruises, devices, equipment, "2026-12-01")
    docs = first["docs"]
    assert set(docs) == {"MV-0004", "MV-0007"}, sorted(docs)
    sharp = docs["MV-0004"]
    assert sharp["match"] == "r2r_id"
    assert len(sharp["items"]) == 3
    by_type = {item["device_type"]: item for item in sharp["items"]}
    adcp = by_type["adcp"]
    assert adcp["quantity"] == 2
    assert adcp["recency"] == "recent" and adcp["last_seen"] == 2024
    assert adcp["l22"] == "TOOL0749"
    assert adcp["location"] == "hull"
    assert by_type["ctd"]["recency"] == "legacy" and by_type["ctd"]["last_seen"] == 2019
    assert by_type["winch"]["recency"] == "unverified" and by_type["winch"]["last_seen"] is None
    assert by_type["winch"]["name"] == "Winch"
    blob = json.dumps(sharp)
    assert "SECRET" not in blob and "WINCH-9" not in blob and '"serial"' not in blob
    assert sharp["items"][0]["id"] == second["docs"]["MV-0004"]["items"][0]["id"]
    merged = first["equipment"]["vessels"]["MV-0004"]["items"]
    assert [item["id"] for item in merged if item["id"] == "MV-0004-op-1"] == ["MV-0004-op-1"]
    assert merged[0]["prov"]["verification"] == "operator-verified"
    assert all(item.get("prov", {}).get("source") == "R2R" for item in merged if item["id"] != "MV-0004-op-1")
    assert first["equipment"]["vessels"]["MV-0001"]["items"][0]["name"] == "Fish lab"
    assert "MV-0001" not in docs
    skipped = {row["r2r_id"]: row["reason"] for row in first["index"]["skipped"]}
    assert "Taani" in skipped and "Seward Johnson" in skipped and "Sikuliaq" in skipped and "Twin" in skipped
    assert "NOPE" not in json.dumps(first["index"])
    search = first["search"]
    assert set(search["vessels"]) == set(docs)
    assert search["columns"] == ["device_type", "make", "model", "recency"]
    sharp_rows = search["vessels"]["MV-0004"]["rows"]
    assert ["adcp", "RDI", "WM-300", "recent"] in sharp_rows
    assert ["winch", "Markey", "DUSH-5", "unverified"] in sharp_rows
    assert search["vessels"]["MV-0004"]["url"].startswith("https://www.rvdata.us/search/vessel/")
    labels = {row["id"]: row["label"] for row in search["types"]}
    assert labels["adcp"] == "ADCP" and labels["winch"] == "Winch"
    search_blob = json.dumps(search)
    assert "SECRET" not in search_blob and "WINCH-9" not in search_blob and "NOPE" not in search_blob
    assert '"serial"' not in search_blob
    assert "Taani" not in search_blob and "MV-0001" not in search["vessels"]
    ices = docs["MV-0007"]["items"][0]
    assert ices["recency"] == "recent" and ices["last_seen"] == 2023
    print("self-test ok", len(docs), "vessels,", len(skipped), "skipped")


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import R2R underway inventories into data/equipment/r2r/.")
    parser.add_argument("--self-test", action="store_true", help="run the fixture checks and exit")
    parser.add_argument("--offline", metavar="DIR", help="read API dumps from DIR instead of the network")
    parser.add_argument(
        "--write-search",
        action="store_true",
        help="rebuild data/equipment/r2r/search.json from the MV-*.json files already on disk",
    )
    args = parser.parse_args(argv)
    if args.self_test:
        self_test()
        return 0
    if args.write_search:
        doc = search_from_disk()
        write_search(doc)
        print("search", len(doc["vessels"]), "vessels,", len(doc["types"]), "device types")
        return 0
    equipment = json.loads(EQ_JSON.read_text(encoding="utf-8"))
    vessels = json.loads(VESSELS_JSON.read_text(encoding="utf-8"))
    if args.offline:
        r2r_vessels, underway, cruises, devices = load_offline(Path(args.offline))
    else:
        r2r_vessels = fetch_json(API + "/vessel/")
        underway = fetch_json(API + "/underway")
        cruises = fetch_json(API + "/operator_cruise/")
        devices = fetch_json(API + "/devices/")
    result = build(
        vessels,
        rows_of(r2r_vessels),
        rows_of(underway),
        rows_of(cruises),
        rows_of(devices),
        equipment,
        today_utc(),
    )
    write_outputs(result)
    index = result["index"]
    print("fetched", index["fetched"])
    print("matched", len(index["vessels"]), "skipped", len(index["skipped"]))
    for vessel_id, row in index["vessels"].items():
        print(
            "{id} {name} items {items} recent {recent} legacy {legacy} unverified {unverified} previous {prev}".format(
                id=vessel_id,
                name=row["r2r_id"],
                items=row["items"],
                recent=row["recent"],
                legacy=row["legacy"],
                unverified=row["unverified"],
                prev=row["previous_r2r_items"],
            )
        )
    for row in index["skipped"]:
        print("skipped", row["r2r_id"], row["reason"])
    return 0


if __name__ == "__main__":
    sys.exit(main())
