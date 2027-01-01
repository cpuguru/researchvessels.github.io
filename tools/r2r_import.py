#!/usr/bin/env python3
"""Fetch the R2R vessel catalog and propose empty-field fills for this directory.

Source: https://service.rvdata.us/api/vessel/ (Rolling Deck to Repository, CC0).
Length, max draft and max speed in that catalog are metres, metres and metres
per second (https://www.rvdata.us/about/technical-details/metadata). Speed is
stored in knots in vessel_extra, matching the other More specifications rows,
with the original m/s figure kept in the note.

    python3 tools/r2r_import.py                  # fetch, write data/review/*, no data edits
    python3 tools/r2r_import.py --apply          # also update the data files
    python3 tools/r2r_import.py --self-test      # check digit, MMSI, no-overwrite, join
    python3 tools/r2r_import.py --bundle FILE    # compare a saved API copy (keyword ignored)

Operator website URLs from the R2R payload are not copied. They are often stale.
Joins use IMO, MMSI, call sign, or name plus operator. A shared name alone is
never enough when more than one directory record uses it.

Standard library only, plus tools/apply_public_status.py so a rewrite keeps the public status fields.
"""
from __future__ import annotations

import argparse
import csv
import json
import re
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
from apply_public_status import apply_vessels  # noqa: E402
R2R_URL = "https://service.rvdata.us/api/vessel/"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
ICES_RE = re.compile(r"^[0-9A-Z]{4}$")
MMSI_RE = re.compile(r"^[0-9]{9}$")
CS_RE = re.compile(r"^[A-Z0-9]{3,7}$")
HULL_RE = re.compile(r"^[A-Z0-9][A-Z0-9 /-]{0,19}$")
STOP = {
    "of", "the", "and", "for", "de", "la", "da", "do", "van", "von",
    "university", "institute", "institution", "school", "college", "center",
    "centre", "laboratory", "lab", "marine", "national", "research", "ocean",
    "oceanography", "oceanographic", "department", "agency", "service",
}

# Schedule URLs already stored on these records. Copied into vessel_links only
# after a live GET returns 200. Checked again on every run.
SCHEDULE_LINK_IDS = [
    "MV-0393", "MV-0398", "MV-0524", "MV-0600", "MV-0690", "MV-0760",
    "MV-0876", "MV-0890", "MV-0893", "MV-0913", "MV-0988", "MV-1063",
]

# The four directory rows whose page said "No IMO/MMSI yet" while an identifier
# was present. The flag is set only when a valid IMO or 9-digit MMSI remains.
AIS_FLAG_IDS = ["MV-0264", "MV-0501", "MV-0502", "MV-0947"]


def imo_ok(value) -> bool:
    s = "" if value is None else str(value).strip()
    if not re.fullmatch(r"[0-9]{7}", s):
        return False
    weights = (7, 6, 5, 4, 3, 2)
    total = sum(int(s[i]) * weights[i] for i in range(6))
    return total % 10 == int(s[6])


def mmsi_ok(value) -> bool:
    return bool(MMSI_RE.fullmatch("" if value is None else str(value).strip()))


def empty(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str):
        return value.strip() == ""
    if isinstance(value, (list, dict)):
        return len(value) == 0
    return False


def add_src(rec: dict, token: str) -> None:
    cur = rec.get("src") or ""
    parts = [p.strip() for p in str(cur).split(";") if p.strip()]
    if token not in parts:
        parts.append(token)
    rec["src"] = "; ".join(parts)


def set_empty(rec: dict, key: str, value):
    """Write value only when the field is missing or blank. Returns True if written."""
    if key in rec and not empty(rec.get(key)):
        return False
    if key in rec:
        rec[key] = value
        return True
    items = list(rec.items())
    rec.clear()
    placed = False
    for k, v in items:
        if k == "src" and not placed:
            rec[key] = value
            placed = True
        rec[k] = v
    if not placed:
        rec[key] = value
    return True


def norm_name(value: str) -> str:
    s = (value or "").lower().replace("`", "").replace("'", "")
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    s = re.sub(r"^(r v|rv|ssv|uscg|uscgc|ev|noaa ship|noaa)\s+", "", s.strip())
    return re.sub(r"\s+", " ", s).strip()


def tokens(value: str) -> set:
    raw = re.sub(r"[^a-z0-9]+", " ", (value or "").lower())
    return {t for t in raw.split() if len(t) >= 4 and t not in STOP}


def acronym(value: str) -> str:
    words = re.sub(r"[^A-Za-z0-9]+", " ", value or "").split()
    letters = [w[0] for w in words if len(w) >= 2 and w.lower() not in {"of", "the", "and", "for", "de", "la"}]
    return "".join(letters).upper()


def same_org(a: str, b: str) -> bool:
    if empty(a) or empty(b):
        return False
    na, nb = norm_name(a), norm_name(b)
    if na == nb or na in nb or nb in na:
        return True
    aa, ab = acronym(a), acronym(b)
    if aa and ab and (aa == ab or aa == re.sub(r"[^A-Z0-9]", "", b.upper()) or ab == re.sub(r"[^A-Z0-9]", "", a.upper())):
        return True
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return False
    shared = ta & tb
    shorter = min(len(ta), len(tb))
    return len(shared) / shorter >= 0.5


def knots_from_ms(text):
    try:
        ms = float(str(text).strip())
    except (TypeError, ValueError):
        return None
    if not (0 < ms < 30):
        return None
    kn = ms * 3600.0 / 1852.0
    return ms, round(kn + 1e-12, 1)


def parse_metres(text):
    try:
        n = float(str(text).strip())
    except (TypeError, ValueError):
        return None
    if not (5 <= n <= 250):
        return None
    return round(n + 1e-12, 2)


def draft_metres(text):
    try:
        n = float(str(text).strip())
    except (TypeError, ValueError):
        return None
    if not (0.5 <= n <= 20):
        return None
    return n


def r2r_page(r2r_id: str) -> str:
    return "https://www.rvdata.us/search/vessel/" + urllib.parse.quote(r2r_id, safe="")


def load_json(path: Path):
    with path.open(encoding="utf-8") as f:
        return json.load(f)


def dump_json(path: Path, obj, pretty: bool) -> None:
    if pretty:
        text = json.dumps(obj, ensure_ascii=False, indent=1) + "\n"
    else:
        text = json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"
    path.write_text(text, encoding="utf-8")


def write_js(path: Path, header: str, assign: str, obj, pretty: bool) -> None:
    if pretty:
        body = json.dumps(obj, ensure_ascii=False, indent=1)
    else:
        body = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text(header + assign + body + "\n", encoding="utf-8")


def fetch_r2r(timeout=60):
    req = urllib.request.Request(R2R_URL, headers={"User-Agent": UA, "Accept": "application/json"})
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
        status = getattr(resp, "status", 200)
    rows = payload["data"] if isinstance(payload, dict) and "data" in payload else payload
    if not isinstance(rows, list):
        raise SystemExit("R2R payload was not a list")
    for row in rows:
        row.pop("keyword", None)
    return rows, status


def slim(rows):
    return [{k: v for k, v in row.items() if k != "keyword"} for row in rows]


def compare_catalogs(live, bundled):
    bm = {r.get("id"): r for r in bundled}
    only_live = sorted({r.get("id") for r in live} - set(bm))
    only_bundled = sorted(set(bm) - {r.get("id") for r in live})
    diffs = []
    for row in live:
        other = bm.get(row.get("id"))
        if not other:
            continue
        keys = set(row) | set(other)
        keys.discard("keyword")
        for key in sorted(keys):
            if row.get(key) != other.get(key):
                diffs.append({"id": row.get("id"), "field": key, "bundled": other.get(key), "live": row.get(key)})
    return {"only_live": only_live, "only_bundled": only_bundled, "n_diffs": len(diffs), "diffs": diffs[:50]}


def index_vessels(vessels):
    by_id = {v["id"]: v for v in vessels}
    imo, mmsi, cs, names = defaultdict(list), defaultdict(list), defaultdict(list), defaultdict(list)
    for v in vessels:
        if imo_ok(v.get("imo")):
            imo[str(v["imo"]).strip()].append(v["id"])
        if mmsi_ok(v.get("mmsi")):
            mmsi[str(v["mmsi"]).strip()].append(v["id"])
        call = str(v.get("cs") or "").strip().upper()
        if CS_RE.fullmatch(call):
            cs[call].append(v["id"])
        names[norm_name(v.get("name") or "")].append(v["id"])
    return by_id, imo, mmsi, cs, names


def name_operator_hits(row, by_id, names):
    name = norm_name(row.get("name") or row.get("id") or "")
    ids = names.get(name) or []
    if not ids:
        # directory name may omit the RV prefix that norm_name already stripped
        ids = names.get(norm_name(row.get("id") or "")) or []
    op = row.get("operator_name") or ""
    matched = [i for i in ids if same_org(op, by_id[i].get("operator") or "") or same_org(op, by_id[i].get("owner") or "")]
    return matched


def join_one(row, by_id, imo_i, mmsi_i, cs_i, names):
    """Return (vessel_id or None, reasons, note)."""
    reasons = []
    sets = []
    imo = str(row.get("imo_number") or "").strip()
    mmsi = str(row.get("mmsi_number") or "").strip()
    call = str(row.get("call_sign") or "").strip().upper()
    if imo_ok(imo) and imo_i.get(imo):
        sets.append(set(imo_i[imo]))
        reasons.append("imo")
    if mmsi_ok(mmsi) and mmsi_i.get(mmsi):
        sets.append(set(mmsi_i[mmsi]))
        reasons.append("mmsi")
    if CS_RE.fullmatch(call) and cs_i.get(call):
        sets.append(set(cs_i[call]))
        reasons.append("call_sign")
    if sets:
        hit = set.intersection(*sets) if len(sets) > 1 else sets[0]
        if len(hit) == 1:
            vid = next(iter(hit))
            name_ids = names.get(norm_name(row.get("id") or "")) or []
            extra = [i for i in name_ids if i != vid]
            note = ""
            if extra:
                note = "Name also matches " + ", ".join(extra) + "; those rows were not used because the identifier match is unique."
            return vid, reasons, note
        return None, reasons, "Identifier hits disagree or match more than one record: " + ", ".join(sorted(set.union(*sets)))
    name_hits = name_operator_hits(row, by_id, names)
    raw_name_ids = names.get(norm_name(row.get("id") or "")) or names.get(norm_name(row.get("name") or "")) or []
    if len(name_hits) == 1:
        note = ""
        if len(raw_name_ids) > 1:
            note = "Name matches " + ", ".join(raw_name_ids) + "; operator selected " + name_hits[0] + "."
        return name_hits[0], ["name+operator"], note
    if len(raw_name_ids) > 1:
        return None, ["name"], "Ambiguous name (" + ", ".join(raw_name_ids) + "); operator did not select exactly one. Not joined."
    if len(raw_name_ids) == 1 and not name_hits:
        other = by_id[raw_name_ids[0]]
        bits = []
        for label, rk, ok in (("IMO", "imo_number", "imo"), ("MMSI", "mmsi_number", "mmsi"), ("call sign", "call_sign", "cs")):
            rv, ov = str(row.get(rk) or "").strip(), str(other.get(ok) or "").strip()
            if rv or ov:
                bits.append(label + " R2R " + (rv or "(blank)") + " / directory " + (ov or "(blank)"))
        extra = ("; " + "; ".join(bits)) if bits else ""
        return None, ["name"], "Name matches " + raw_name_ids[0] + " but the operator does not, so it was not joined by name alone" + extra + "."
    return None, [], "No IMO, MMSI, call sign, or name-plus-operator match."


def http_status(url: str, timeout=20):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return getattr(resp, "status", 200), resp.geturl(), ""
    except urllib.error.HTTPError as exc:
        return exc.code, url, ""
    except Exception as exc:  # DNS, TLS, timeout
        return None, url, type(exc).__name__ + ": " + str(exc)


def spec_labels(extra_rec):
    return [str(s.get("label") or "") for s in (extra_rec or {}).get("specs") or [] if isinstance(s, dict)]


def has_spec(extra_rec, needle: str) -> bool:
    n = needle.lower()
    return any(n in lab.lower() for lab in spec_labels(extra_rec))


def ensure_extra(extra, vid):
    vessels = extra.setdefault("vessels", {})
    rec = vessels.get(vid)
    if not isinstance(rec, dict):
        rec = {}
        vessels[vid] = rec
    return rec


def add_spec(extra_rec, label, value, source_url, note):
    specs = extra_rec.setdefault("specs", [])
    for s in specs:
        if str(s.get("label") or "").strip().lower() == label.lower():
            return False
    specs.append({"label": label, "value": value, "source_url": source_url, "note": note})
    return True


def add_source(extra_rec, title, url):
    sources = extra_rec.setdefault("sources", [])
    if any(s.get("url") == url for s in sources if isinstance(s, dict)):
        return
    sources.append({"title": title, "url": url})


def apply_r2r(vessels, extra, status, rows):
    by_id, imo_i, mmsi_i, cs_i, names = index_vessels(vessels)
    conflicts = []
    joins = []
    fills = defaultdict(list)  # field -> [id]
    # refresh indexes as we fill so a later ship cannot take the same new IMO
    def remember(vid, key, value):
        if key == "imo" and imo_ok(value):
            imo_i[str(value)].append(vid)
        if key == "mmsi" and mmsi_ok(value):
            mmsi_i[str(value)].append(vid)
        if key == "cs" and CS_RE.fullmatch(str(value)):
            cs_i[str(value)].append(vid)

    for row in rows:
        vid, reasons, note = join_one(row, by_id, imo_i, mmsi_i, cs_i, names)
        proposed = []
        if vid:
            rec = by_id[vid]
            src_url = r2r_page(row["id"])

            def conflict(field, existing, incoming, why):
                conflicts.append({
                    "vessel_id": vid, "name": rec.get("name"), "r2r_id": row["id"],
                    "field": field, "existing": existing, "r2r": incoming, "why": why,
                })

            def take(field, value, store=None):
                if empty(value):
                    return
                stored = value if store is None else store
                current = rec.get(field)
                if not empty(current):
                    if str(current).strip() != str(stored).strip() and not nearly_same(field, current, stored):
                        conflict(field, current, value, "Existing value kept.")
                    return
                # do not introduce a duplicate identifier
                if field == "imo" and imo_i.get(str(stored)):
                    conflict(field, "", stored, "IMO already used by " + ", ".join(imo_i[str(stored)]) + ". Not copied.")
                    return
                if field == "mmsi" and mmsi_i.get(str(stored)):
                    conflict(field, "", stored, "MMSI already used by " + ", ".join(mmsi_i[str(stored)]) + ". Not copied.")
                    return
                if set_empty(rec, field, stored):
                    fills[field].append(vid)
                    add_src(rec, "R2R")
                    remember(vid, field, stored)
                    proposed.append(field)
                    if field in ("imo", "mmsi") and not rec.get("ais"):
                        rec["ais"] = True
                        fills["ais"].append(vid)

            imo = str(row.get("imo_number") or "").strip()
            if imo and imo_ok(imo):
                take("imo", imo)
            elif imo:
                conflict("imo", rec.get("imo") or "", imo, "R2R IMO failed the check digit or is not 7 digits. Not copied.")
            mmsi = str(row.get("mmsi_number") or "").strip()
            if mmsi and mmsi_ok(mmsi):
                take("mmsi", mmsi)
            elif mmsi:
                conflict("mmsi", rec.get("mmsi") or "", mmsi, "R2R MMSI is not 9 digits. Not copied.")
            call = str(row.get("call_sign") or "").strip().upper()
            if call and CS_RE.fullmatch(call):
                take("cs", call)
            elif call:
                conflict("cs", rec.get("cs") or "", call, "R2R call sign is not 3 to 7 letters or digits. Not copied.")
            ices = str(row.get("ices_code") or "").strip().upper()
            if ices and ICES_RE.fullmatch(ices):
                take("ices", ices)
            elif ices:
                conflict("ices", rec.get("ices") or "", ices, "Not a 4-character ICES platform code. Not copied.")
            length = parse_metres(row.get("length"))
            if length is not None:
                if empty(rec.get("len")):
                    take("len", length, length)
                elif not nearly_same("len", rec.get("len"), length):
                    conflict("len", rec.get("len"), length, "Existing length kept. R2R length is metres.")
            hull = str(row.get("designation") or "").strip().upper()
            if hull and HULL_RE.fullmatch(hull):
                take("hull", hull)
            # Affiliation is filled only when the field is empty and it does not
            # contradict the operator or owner already on the record. A renamed
            # hull (Alpha Crucis, ex-Moana Wave) keeps the current operator.
            if empty(rec.get("operator")) and row.get("operator_name"):
                if empty(rec.get("owner")) or same_org(row["operator_name"], rec.get("owner") or ""):
                    take("operator", row["operator_name"])
                else:
                    conflict("operator", "", row["operator_name"], "Operator left empty: R2R operator does not match the owner already on the record.")
            elif row.get("operator_name") and not same_org(rec.get("operator") or "", row["operator_name"]):
                conflict("operator", rec.get("operator") or "", row["operator_name"], "Existing operator kept. R2R operator URL was not copied.")
            if empty(rec.get("owner")) and row.get("owner_name"):
                if empty(rec.get("operator")) or same_org(row["owner_name"], rec.get("operator") or ""):
                    take("owner", row["owner_name"])
                else:
                    conflict("owner", "", row["owner_name"], "Owner left empty: R2R owner does not match the operator already on the record.")
            elif row.get("owner_name") and not same_org(rec.get("owner") or "", row["owner_name"]):
                conflict("owner", rec.get("owner") or "", row["owner_name"], "Existing owner kept.")
            if empty(rec.get("former_names")) and norm_name(rec.get("name") or "") != norm_name(row.get("id") or ""):
                if set_empty(rec, "former_names", [row["id"]]):
                    fills["former_names"].append(vid)
                    add_src(rec, "R2R")
                    proposed.append("former_names")
                    ex = ensure_extra(extra, vid)
                    ex.setdefault("formerly", [row["id"]])

            ex = extra.get("vessels", {}).get(vid) if isinstance(extra.get("vessels"), dict) else None
            speed = knots_from_ms(row.get("max_speed"))
            draft = draft_metres(row.get("max_draft"))
            wrote_extra = False
            if speed and not has_spec(ex, "speed"):
                ex = ensure_extra(extra, vid)
                kn = speed[1]
                note_s = "R2R max speed " + str(row.get("max_speed")).strip() + " m/s"
                if add_spec(ex, "Max speed", f"{kn:.1f} kn", src_url, note_s):
                    fills["speed"].append(vid)
                    wrote_extra = True
                    proposed.append("speed")
            elif speed and has_spec(ex, "speed"):
                conflict("speed", "vessel_extra", str(row.get("max_speed")) + " m/s", "A speed row is already in More specifications. Not duplicated.")
            if draft is not None and not has_spec(ex, "draft") and not has_spec(ex, "draught"):
                ex = ensure_extra(extra, vid)
                if add_spec(ex, "Max draft", f"{draft:.1f} m", src_url, "R2R max draft, metres"):
                    fills["draft"].append(vid)
                    wrote_extra = True
                    proposed.append("draft")
            elif draft is not None and (has_spec(ex, "draft") or has_spec(ex, "draught")):
                conflict("draft", "vessel_extra", f"{draft:.1f} m", "A draft row is already in More specifications. Not duplicated.")
            if wrote_extra:
                add_source(ex, "R2R vessel catalog (CC0)", R2R_URL)
                add_src(by_id[vid], "R2R")

            st = status.get("vessels", {}).get(vid)
            if isinstance(st, dict):
                uclass = str(row.get("unols_class") or "").strip().upper()
                if uclass and re.fullmatch(r"[A-Z]", uclass) and empty(st.get("unols_class")):
                    st["unols_class"] = uclass
                    fills["unols_class"].append(vid)
                    proposed.append("unols_class")
                if empty(st.get("r2r_url")):
                    st["r2r_url"] = src_url
                    fills["r2r_url"].append(vid)
                    proposed.append("r2r_url")

        joins.append({
            "r2r_id": row.get("id"),
            "r2r_name": row.get("name"),
            "vessel_id": vid or "",
            "reasons": "+".join(reasons),
            "note": note,
            "fills": "; ".join(proposed),
            "imo": row.get("imo_number") or "",
            "mmsi": row.get("mmsi_number") or "",
            "call_sign": row.get("call_sign") or "",
            "ices": row.get("ices_code") or "",
            "length_m": row.get("length") or "",
            "max_speed_m_s": row.get("max_speed") or "",
            "max_draft_m": row.get("max_draft") or "",
            "operator": row.get("operator_name") or "",
            "is_active": row.get("is_active"),
        })
    # Rachel Carson: R2R still carries the UK call sign VQNK9. NERC C17 33IY and
    # the University of Washington spec sheet give the current call sign WDJ7333,
    # which is already on MV-0874, so VQNK9 is recorded as the former call sign.
    rc = by_id.get("MV-0874")
    if rc and empty(rc.get("cs_former")) and str(rc.get("cs") or "").upper() == "WDJ7333":
        if set_empty(rc, "cs_former", "VQNK9"):
            fills["cs_former"].append("MV-0874")
            add_src(rc, "R2R")
    return joins, conflicts, fills


def nearly_same(field, current, incoming) -> bool:
    if field not in ("len", "draft", "speed"):
        return str(current).strip() == str(incoming).strip()
    try:
        return abs(float(current) - float(incoming)) <= 0.2
    except (TypeError, ValueError):
        return False


def apply_quality(vessels, extra, status):
    """Verified fixes that are not taken from the R2R catalog. Idempotent."""
    by_id = {v["id"]: v for v in vessels}
    notes = []

    def blank_imo(vid, why):
        rec = by_id[vid]
        old = rec.get("imo")
        if empty(old):
            notes.append({"id": vid, "action": "imo already empty", "detail": why})
            return
        if not imo_ok(old):
            del rec["imo"]
            notes.append({"id": vid, "action": "imo cleared", "detail": why, "was": old})
        else:
            notes.append({"id": vid, "action": "imo left in place", "detail": "Value is a valid IMO; not cleared.", "was": old})

    # Gardline's own vessel sheet (call sign 3FXF3, MMSI 372145000, the same pair
    # already on this record) gives IMO 9267388. 926738 is that number with the
    # check digit missing. 9267388 checks.
    og = by_id["MV-0726"]
    if og.get("imo") in ("926738", "9267388") or empty(og.get("imo")):
        if og.get("imo") != "9267388":
            og["imo"] = "9267388"
            add_src(og, "Gardline")
        if not og.get("ais"):
            og["ais"] = True
        notes.append({"id": "MV-0726", "action": "imo corrected", "detail": "9267388 from the Gardline Ocean Geograph vessel sheet. Call sign 3FXF3 and MMSI 372145000 already matched that sheet and were not changed.", "source": "https://gardline.com/media/uxpdptdj/oceangeograph_vesselsheet.pdf"})
    blank_imo("MV-0207", "Chulabhorn IMO 9460621 fails the check digit. No operator or flag-state source for a replacement was found, so the field was cleared rather than guessed.")
    blank_imo("MV-0264", "DISCOVERY II value 1262392 is not a 7-digit IMO with a valid check digit (it looks like a hull id). Cleared. No replacement was found.")
    blank_imo("MV-0341", "Fulmar IMO 9007985 fails the check digit. No replacement was confirmed, so the field was cleared.")
    blank_imo("MV-0466", "Jim Franks value 1266500 is not a valid IMO. Cleared. No replacement was found.")
    blank_imo("MV-0698", "Nicolay Matusevitch IMO 8138823 fails the check digit. Cleared. No replacement was confirmed.")
    blank_imo("MV-0754", "Onnuri IMO 8717352 fails the check digit. A commercial fleet page lists 9011583 beside MMSI 440452000, which is this record's MMSI, but that page is not an operator or flag-state source. The bad IMO was cleared and 9011583 was not written.")
    blank_imo("MV-1133", "Weatherbird II value 652213 is 6 digits. The Florida Institute of Oceanography page describes the ship and does not publish an IMO. Cleared. Nothing was guessed.")
    blank_imo("MV-1156", "Xiang Yang Hong No. 7 IMO 8521767 fails the check digit. A commercial map lists 8833142, which was not confirmed from an operator or administration source. Cleared and not replaced.")

    # AIS index: Hokko Maru rows name the ship and list only MV-0414.
    # Kairei rows name Kairei but vessel_ids are MV-0498 and MV-1184, and
    # MV-1184 (Kaiyo Maru, 2023) already carries 431899000. Not copied.
    hk = by_id["MV-0414"]
    if empty(hk.get("mmsi")) and not any(v.get("mmsi") == "431800050" for v in vessels):
        set_empty(hk, "mmsi", "431800050")
        add_src(hk, "Marine Cadastre AIS")
        if not hk.get("ais"):
            hk["ais"] = True
        notes.append({"id": "MV-0414", "action": "mmsi filled", "detail": "431800050 from data/ais/index.json years 2017-2020. Each row is named Hokko Maru and lists only MV-0414.", "source": "data/ais/index.json"})
    notes.append({"id": "MV-0498", "action": "mmsi not filled", "detail": "AIS index MMSI 431899000 is named Kairei but vessel_ids are MV-0498 and MV-1184. MV-1184 already has 431899000. The number was not copied onto Kairei."})

    # 210 feet on the University of Hawaii HOT page. 210 * 0.3048 = 64.008 m.
    mw = by_id.get("MV-0642")
    if mw and mw.get("len") in (210, 210.0, "210", "210.0"):
        mw["len"] = 64.0
        add_src(mw, "UH HOT")
        notes.append({"id": "MV-0642", "action": "length converted", "detail": "210 ft on the UH HOT Moana Wave page, stored as 64.0 m. A SOEST poster gives 64.6 m after the 1984 stretch; that figure was not substituted.", "source": "https://www.soest.hawaii.edu/HOT_WOCE/moanawave.html"})

    # ICES, home port, GT already sitting in vessel_extra for the retired NOAA pair.
    for vid, code in (("MV-1180", "31OC"), ("MV-1181", "31DS")):
        rec = by_id[vid]
        ex = extra["vessels"][vid]
        ident = " ".join(str(i.get("value") or "") for i in ex.get("identifiers") or [])
        if code in ident and empty(rec.get("ices")):
            set_empty(rec, "ices", code)
            notes.append({"id": vid, "action": "ices copied from vessel_extra", "detail": code + " (the extra record marks it deprecated)."})
        if empty(rec.get("homeport")):
            for spec in ex.get("specs") or []:
                if str(spec.get("label") or "").lower().startswith("homeport") and spec.get("value"):
                    set_empty(rec, "homeport", spec["value"])
                    notes.append({"id": vid, "action": "homeport copied from vessel_extra", "detail": spec["value"], "source": spec.get("source_url")})
                    break
        if not empty(rec.get("gt")):
            notes.append({"id": vid, "action": "gt left in place", "detail": "vessels.json already has gross tonnage " + str(rec.get("gt")) + ". The extra text was not copied over it."})

    # Phantom 300 is UNCW's small ROV, not a 1 m ship. Length 1.0 m is left as the
    # rounded vehicle length (the UNCW guide lists 38 in / 96.5 cm).
    ph = by_id["MV-0795"]
    if ph.get("vehicle_class") != "ROV":
        ph["vehicle_class"] = "ROV"
        ph["autonomy"] = "remotely operated"
        ph["autonomy_basis"] = "UNCW Undersea Vehicles Program lists the Phantom 300 as a remotely operated vehicle, not a ship."
        add_src(ph, "UNCW UVP")
        notes.append({"id": "MV-0795", "action": "class set to ROV", "detail": "Length 1.0 m was left as published. The UNCW user's guide describes a vehicle about 96.5 cm long.", "source": "https://www.uncw.edu/research/major-programs/undersea-vehicles/equipment"})

    # Thuwal II: Freire launched it in April 2026 and lists delivery in 2027.
    tw = by_id["MV-1067"]
    if tw.get("built") in ("2027", 2027):
        del tw["built"]
        add_src(tw, "Freire Shipyard")
    tw["status"] = "under construction"
    st = status["vessels"].setdefault("MV-1067", {})
    st["legacy_status"] = st.get("legacy_status") or "active"
    st["status"] = "Under Construction"
    st["status_basis"] = "Freire Shipyard launched RV Thuwal II for KAUST in April 2026 and lists delivery in 2027. The directory year 2027 was a delivery year, so it was removed. Not yet in service."
    st["status_date"] = "2026-11-30"
    st["status_source"] = "Freire Shipyard: RV Thuwal II"
    st["status_url"] = "https://freireshipyard.com/en/buque/oceanographic-offshore-eng/rv-thuwal-ii-en/"
    notes.append({"id": "MV-1067", "action": "status Under Construction, year cleared", "detail": st["status_basis"], "source": st["status_url"]})

    # Mtafiti: one hull. MV-0654 and MV-0655 share MMSI 634124000. MV-0654 holds
    # IMO 8424903 and call sign 5ZZI. MV-0655 holds the KMFRI operator, Mombasa,
    # 1977 and 56.6 m. Wikipedia's RV Zeeleeuw page is this ship (donated to Kenya
    # in 2013, IMO 8424903, MMSI 634124000). MV-0653 is the same name and the same
    # KMFRI operator with no conflicting identifier. Canonical record is MV-0655.
    # The 2026-11-30 merge kept call sign ORBB and did not write 5ZZI over it.
    # The 2026-12-04 identifier review later set 5ZZI and kept ORBB as cs_former.
    # This function still does not overwrite a call sign that is already filled.
    keep = by_id["MV-0655"]
    other = by_id.get("MV-0654")
    if other and empty(keep.get("imo")) and imo_ok(other.get("imo")):
        set_empty(keep, "imo", str(other["imo"]))
        add_src(keep, "Wikipedia RV Zeeleeuw")
    if empty(keep.get("former_names")):
        set_empty(keep, "former_names", ["Zeeleeuw"])
    merged = list(keep.get("merged_ids") or [])
    for alias in ("MV-0653", "MV-0654"):
        if alias not in merged:
            merged.append(alias)
    keep["merged_ids"] = merged
    ex = ensure_extra(extra, "MV-0655")
    ex["formerly"] = ex.get("formerly") or ["Zeeleeuw"]
    ex.setdefault("sources", [])
    add_source(ex, "Wikipedia: RV Zeeleeuw", "https://en.wikipedia.org/wiki/RV_Zeeleeuw")
    extra.setdefault("aliases", {})["MV-0653"] = "MV-0655"
    extra["aliases"]["MV-0654"] = "MV-0655"
    extra.setdefault("alias_notes", {})["MV-0653"] = "Merged 2026-11-30: same KMFRI ship as MV-0655 (RV Mtafiti, ex-Zeeleeuw). This row had the name and operator and no separate identifier."
    extra["alias_notes"]["MV-0654"] = "Merged 2026-11-30: same hull as MV-0655. Both carried MMSI 634124000. IMO 8424903 was kept on MV-0655. Call sign 5ZZI on this row was not written over ORBB. On 2026-12-04 the reviewed identifier pass set the call sign on MV-0655 to 5ZZI and kept ORBB as cs_former."
    notes.append({"id": "MV-0655", "action": "canonical Mtafiti", "detail": "MV-0653 and MV-0654 removed from the directory and kept as aliases. IMO 8424903 copied onto the empty IMO field. Call sign ORBB kept; 5ZZI not applied.", "source": "https://en.wikipedia.org/wiki/RV_Zeeleeuw"})
    vessels[:] = [v for v in vessels if v["id"] not in ("MV-0653", "MV-0654")]
    for alias in ("MV-0653", "MV-0654"):
        status.get("vessels", {}).pop(alias, None)

    for vid in AIS_FLAG_IDS:
        rec = by_id.get(vid)
        if not rec or rec["id"] not in {v["id"] for v in vessels}:
            # removed records are absent; the four are not removed
            rec = next((v for v in vessels if v["id"] == vid), None)
        if not rec:
            continue
        good = imo_ok(rec.get("imo")) or mmsi_ok(rec.get("mmsi"))
        if good and not rec.get("ais"):
            rec["ais"] = True
            notes.append({"id": vid, "action": "ais flag set", "detail": "A valid IMO or MMSI is present, so the page no longer says there is no IMO or MMSI."})
        elif not good:
            notes.append({"id": vid, "action": "ais flag left unset", "detail": "No valid IMO or MMSI remains, so the 'No IMO/MMSI yet' badge is accurate."})
    return notes


def schedule_links(status, links, check):
    """Return (copied rows, skipped rows). check(url) -> (status, final, error)."""
    copied, skipped = [], []
    cache = {}
    linkmap = links.setdefault("links", {})
    for vid in SCHEDULE_LINK_IDS:
        st = status.get("vessels", {}).get(vid) or {}
        sch = st.get("schedule") or {}
        url = sch.get("url") or ""
        if vid in linkmap and not empty(linkmap[vid].get("institution_url")):
            skipped.append({"id": vid, "url": url, "reason": "institution_url already set"})
            continue
        if not url.startswith("http"):
            skipped.append({"id": vid, "url": url, "reason": "no schedule URL"})
            continue
        if url not in cache:
            cache[url] = check(url)
        code, final, err = cache[url]
        if code == 200:
            linkmap[vid] = {
                "vessel_id": vid,
                "institution_url": url,
                "source": "vessel_status schedule URL",
                "checked": "2026-11-30",
                "http_status": 200,
                "note": "Copied from the schedule field after HTTP 200. Final URL " + final,
            }
            copied.append({"id": vid, "url": url, "final": final})
        else:
            skipped.append({"id": vid, "url": url, "reason": "HTTP " + str(code) if code else err or "request failed"})
    return copied, skipped


def same_name_pairs(vessels):
    groups = defaultdict(list)
    for v in vessels:
        groups[norm_name(v.get("name") or "")].append(v)
    rows = []
    for name, group in sorted(groups.items()):
        if len(group) < 2 or not name:
            continue
        rows.append({
            "name": group[0].get("name"),
            "ids": " ".join(v["id"] for v in group),
            "detail": "; ".join(v["id"] + " (" + str(v.get("country") or "") + ", " + str(v.get("operator") or "") + ", " + str(v.get("len") or "") + " m)" for v in group),
        })
    return rows


def berth_rows(vessels):
    rows = []
    for v in vessels:
        if v.get("berths") in (None, ""):
            continue
        try:
            b = float(v["berths"])
            length = float(v["len"]) if v.get("len") not in (None, "") else None
        except (TypeError, ValueError):
            continue
        kind = ""
        if b == 0:
            kind = "berths_zero"
        elif length is not None and length >= 100 and b >= 80:
            kind = "berths_maybe_complement"
        elif length is not None and length < 30 and b >= 40:
            kind = "berths_unlikely"
        if kind:
            rows.append({"id": v["id"], "name": v.get("name"), "len_m": v.get("len"), "berths": v.get("berths"), "kind": kind})
    return rows


def field_rates(vessels, extra):
    keys = ["imo", "mmsi", "cs", "ices", "len", "hull", "owner", "operator", "homeport"]
    n = len(vessels)
    out = {"n": n}
    for key in keys:
        c = sum(1 for v in vessels if not empty(v.get(key)))
        out[key] = {"count": c, "pct": round(100.0 * c / n, 1) if n else 0}
    ev = extra.get("vessels") or {}
    for needle, label in (("draft", "draft"), ("speed", "speed")):
        c = 0
        for rec in ev.values():
            if has_spec(rec, needle) or (needle == "draft" and has_spec(rec, "draught")):
                c += 1
        out[label] = {"count": c, "pct_of_extra_records": c}
    return out


def write_reviews(review: Path, joins, conflicts, fills, rates_before, rates_after, quality, copied, skipped, names, berths, compare):
    review.mkdir(parents=True, exist_ok=True)
    (review / "r2r_join.json").write_text(json.dumps({
        "source": R2R_URL,
        "license": "CC0",
        "fetched": "2026-11-30",
        "n_api": len(joins),
        "compare_to_gap_bundle": compare,
        "fills": {k: v for k, v in sorted(fills.items())},
        "rows": joins,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    with (review / "r2r_conflicts.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, ["vessel_id", "name", "r2r_id", "field", "existing", "r2r", "why"])
        w.writeheader()
        for row in conflicts:
            w.writerow({k: row.get(k, "") for k in w.fieldnames})
    with (review / "batch1_review.csv").open("w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, ["section", "id", "name", "detail", "source"])
        w.writeheader()
        for row in quality:
            w.writerow({"section": "quality", "id": row.get("id", ""), "name": "", "detail": row.get("action", "") + ": " + row.get("detail", ""), "source": row.get("source", "")})
        for row in skipped:
            w.writerow({"section": "schedule_url_not_copied", "id": row["id"], "name": "", "detail": row["reason"] + " " + row.get("url", ""), "source": row.get("url", "")})
        for row in copied:
            w.writerow({"section": "schedule_url_copied", "id": row["id"], "name": "", "detail": row["url"], "source": row["final"]})
        for row in names:
            w.writerow({"section": "same_name_not_merged", "id": row["ids"], "name": row["name"], "detail": row["detail"], "source": ""})
        for row in berths:
            w.writerow({"section": "berths_not_changed", "id": row["id"], "name": row["name"], "detail": row["kind"] + " len " + str(row["len_m"]) + " berths " + str(row["berths"]), "source": ""})
        for row in joins:
            if not row["vessel_id"]:
                w.writerow({"section": "r2r_unmatched_or_ambiguous", "id": "", "name": row["r2r_id"], "detail": row["note"] or row["reasons"], "source": ""})
            elif row["note"]:
                w.writerow({"section": "r2r_join_note", "id": row["vessel_id"], "name": row["r2r_id"], "detail": row["note"], "source": row["reasons"]})
    (review / "r2r_fill_rates.json").write_text(json.dumps({
        "before": rates_before, "after": rates_after, "fills": {k: v for k, v in sorted(fills.items())},
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def sync_js(extra, status, links, vessels):
    write_js(ROOT / "data/vessels.js",
             "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
             "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
             "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n",
             "window.RV_VESSELS=", vessels, False)
    write_js(ROOT / "data/vessel_extra.js", "/* Generated from data/vessel_extra.json (curated). */\n", "window.RV_EXTRA=", extra, False)
    write_js(ROOT / "data/vessel_links.js", "/* Generated from data/vessel_links.json. Curated institution vessel pages. */\n", "window.RV_LINKS=", links, False)
    write_js(ROOT / "data/vessel_status.js",
             "/* Generated from data/vessel_status.json so pages work when opened from disk (file://).\n"
             "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n",
             "window.RV_VSTATUS=", status, False)


def retarget_legacy(removed):
    path = ROOT / "data/legacy_shipids.js"
    text = path.read_text(encoding="utf-8")
    for old in removed:
        text = text.replace('"' + old + '"', '"MV-0655"')
    path.write_text(text, encoding="utf-8")


def retarget_sitemap(removed):
    path = ROOT / "sitemap.xml"
    lines = path.read_text(encoding="utf-8").splitlines(keepends=True)
    kept = [ln for ln in lines if not any(("id=" + old in ln) or ("/vessels/" + old + ".html" in ln) for old in removed)]
    path.write_text("".join(kept), encoding="utf-8")


def self_test() -> int:
    fails = []

    def check(name, cond):
        if not cond:
            fails.append(name)
        print(("ok " if cond else "FAIL ") + name)

    check("healy imo", imo_ok("9083380"))
    check("ocean geograph corrected", imo_ok("9267388"))
    check("ocean geograph short rejected", not imo_ok("926738"))
    check("weatherbird short rejected", not imo_ok("652213"))
    check("onnuri bad rejected", not imo_ok("8717352"))
    check("mtafiti imo", imo_ok("8424903"))
    check("mmsi 9", mmsi_ok("303902000") and mmsi_ok("431800050"))
    check("mmsi short rejected", not mmsi_ok("12345") and not mmsi_ok("43189900"))
    rec = {"imo": "9083380", "src": "ResearchVessels.org"}
    check("no overwrite", set_empty(rec, "imo", "0000000") is False and rec["imo"] == "9083380")
    check("fill empty", set_empty(rec, "ices", "33HQ") is True and rec["ices"] == "33HQ" and rec["imo"] == "9083380")
    check("knots", knots_from_ms("8.8")[1] == 17.1)
    # two Cape Hatteras, R2R identifiers match only the second
    vessels = [
        {"id": "MV-0177", "name": "Cape Hatteras", "cs": "WRZ934", "operator": "Duke/UNC Oceanographic Consortium"},
        {"id": "MV-0178", "name": "Cape Hatteras", "imo": "8023541", "mmsi": "366929330", "cs": "WRZ8934", "operator": "Cape Fear Community College"},
        {"id": "MV-0679", "name": "Nautilus", "imo": "9223708", "operator": "TBI Brooks International"},
        {"id": "MV-0680", "name": "Nautilus", "imo": "6711883", "mmsi": "376404000", "cs": "J8B3605", "operator": "Leeway Marine"},
        {"id": "MV-0873", "name": "Rachel Carson", "imo": "8983210", "operator": "Monterey Bay Aquarium Research Institute (MBARI)"},
        {"id": "MV-0874", "name": "Rachel Carson", "mmsi": "368005670", "cs": "WDJ7333", "operator": "University of Washington School of Oceanography"},
    ]
    by_id, imo_i, mmsi_i, cs_i, names = index_vessels(vessels)
    vid, reasons, note = join_one({"id": "Cape Hatteras", "name": "RV Cape Hatteras", "imo_number": "8023541", "mmsi_number": "366929330", "call_sign": "WRZ8934", "operator_name": "Duke University"}, by_id, imo_i, mmsi_i, cs_i, names)
    check("cape hatteras by imo", vid == "MV-0178" and "imo" in reasons and "MV-0177" in note)
    vid, reasons, note = join_one({"id": "Nautilus", "imo_number": "6711883", "mmsi_number": "376404000", "call_sign": "J8B3605", "operator_name": "Ocean Exploration Trust"}, by_id, imo_i, mmsi_i, cs_i, names)
    check("nautilus by imo", vid == "MV-0680" and "imo" in reasons)
    vid, reasons, note = join_one({"id": "Rachel Carson", "imo_number": "9261463", "call_sign": "VQNK9", "operator_name": "University of Washington"}, by_id, imo_i, mmsi_i, cs_i, names)
    check("rachel carson by operator", vid == "MV-0874" and reasons == ["name+operator"])
    vid, reasons, note = join_one({"id": "Mystery", "name": "RV Mystery", "operator_name": "Nobody"}, by_id, imo_i, mmsi_i, cs_i, names)
    check("unknown not joined", vid is None)
    check("ices shape", ICES_RE.fullmatch("33HQ") and not ICES_RE.fullmatch("NAUTILUS"))
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv):
    p = argparse.ArgumentParser(description="R2R vessel import for researchvessels.org")
    p.add_argument("--apply", action="store_true", help="write data files")
    p.add_argument("--self-test", action="store_true")
    p.add_argument("--bundle", type=Path, help="gap-analysis r2r_api_vessels.json to compare")
    p.add_argument("--input", type=Path, help="use this JSON instead of a live fetch")
    p.add_argument("--skip-url-check", action="store_true", help="do not GET schedule URLs (they are then not copied)")
    args = p.parse_args(argv)
    if args.self_test:
        return self_test()

    if args.input:
        payload = json.loads(args.input.read_text(encoding="utf-8"))
        rows = payload["data"] if isinstance(payload, dict) and "data" in payload else payload
        for row in rows:
            row.pop("keyword", None)
        fetched_status = "file"
    else:
        rows, fetched_status = fetch_r2r()
    compare = None
    if args.bundle:
        bundled = json.loads(args.bundle.read_text(encoding="utf-8"))
        if isinstance(bundled, dict) and "data" in bundled:
            bundled = bundled["data"]
        compare = compare_catalogs(rows, slim(bundled))
        compare["bundle"] = str(args.bundle)
        compare["live_http"] = fetched_status

    vessels = load_json(ROOT / "data/vessels.json")
    extra = load_json(ROOT / "data/vessel_extra.json")
    status = load_json(ROOT / "data/vessel_status.json")
    links = load_json(ROOT / "data/vessel_links.json")
    rates_before = field_rates(vessels, extra)

    # Quality blanks invalid IMOs before the import so a bad value cannot block,
    # and so R2R cannot be asked to overwrite it (the import only fills empties).
    quality = apply_quality(vessels, extra, status)
    joins, conflicts, fills = apply_r2r(vessels, extra, status, rows)
    if args.skip_url_check or not args.apply:
        copied, skipped = [], [{"id": i, "url": "", "reason": "URL check runs on --apply"} for i in SCHEDULE_LINK_IDS]
        if args.apply and args.skip_url_check:
            copied, skipped = [], [{"id": i, "url": (status["vessels"].get(i, {}).get("schedule") or {}).get("url", ""), "reason": "skipped by --skip-url-check"} for i in SCHEDULE_LINK_IDS]
    else:
        copied, skipped = schedule_links(status, links, http_status)
    # same-name and berth lists are computed on the post-merge directory
    names = same_name_pairs(vessels)
    berths = berth_rows(vessels)
    rates_after = field_rates(vessels, extra)
    extra["updated"] = "2026-11-30"
    note = status.get("note") or ""
    sentence = " 2026-11-30: Thuwal II (MV-1067) set to Under Construction from the Freire Shipyard page (launched April 2026, delivery 2027). The directory year 2027 was removed."
    if sentence.strip() not in note:
        status["note"] = note + sentence

    review = ROOT / "data/review"
    # Dry runs still write the review files so a later batch can diff them,
    # but they do not touch the vessel data files unless --apply is set.
    # Re-read originals for the dry-run rates_after? The in-memory objects are
    # already edited. Dry-run must not save those edits. Review files describe
    # the proposed result either way.
    write_reviews(review, joins, conflicts, fills, rates_before, rates_after, quality, copied if args.apply else [], skipped, names, berths, compare)

    summary = {
        "n_api": len(rows),
        "joined": sum(1 for j in joins if j["vessel_id"]),
        "unmatched": [j["r2r_id"] for j in joins if not j["vessel_id"]],
        "fills": {k: len(v) for k, v in sorted(fills.items())},
        "n_conflicts": len(conflicts),
        "n_vessels": len(vessels),
        "compare": compare,
        "schedule_copied": copied if args.apply else [],
        "schedule_skipped": skipped,
        "rates_before": rates_before,
        "rates_after": rates_after,
    }
    print(json.dumps(summary, ensure_ascii=False, indent=1))
    if not args.apply:
        print("Dry run. Review files written. Pass --apply to update data.")
        return 0

    vessels = apply_vessels(vessels, status)
    dump_json(ROOT / "data/vessels.json", vessels, False)
    dump_json(ROOT / "data/vessel_extra.json", extra, True)
    dump_json(ROOT / "data/vessel_status.json", status, True)
    dump_json(ROOT / "data/vessel_links.json", links, True)
    sync_js(extra, status, links, vessels)
    retarget_legacy(["MV-0653", "MV-0654"])
    retarget_sitemap(["MV-0653", "MV-0654"])
    print("Applied.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
