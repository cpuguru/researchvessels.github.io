#!/usr/bin/env python3
"""Audit and clean sourced specification text.

The stage-2 overlay was filled by an extractor that truncated sentences,
copied another ship's page onto the wrong hull, and stored endurance-day
figures as crew or scientist counts. This module finds those rows, drops
values the cited source does not support, and rewrites a value only when
the same source URL already in the row actually prints the replacement.

    python3 tools/specs_quality.py --self-test
    python3 tools/specs_quality.py --audit
    python3 tools/specs_quality.py --clean --write

Does not write data/vessel_specs.json or data/vessels.json.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import specs_curated as SC  # noqa: E402

REVIEW_PATH = ROOT / "data/review/specs_quality_audit.json"

YEAR_FIELDS = ("launched", "delivered", "commissioned")
COUNT_FIELDS = {
    "crew_count",
    "scientists_max",
    "crew_berths",
    "science_berths",
    "total_berths",
    "persons_on_board_max",
}
IDENTITY_FIELDS = {"call_sign", "official_registry_number", "hull_number"}
BROCHURE_MARK = "vessels-and-vehicles-brochure"

# Operator URL path that belongs to one hull. A row on any other hull is bleed.
URL_SHIP_HINTS = (
    (re.compile(r"ships-atlantis(?:/|$)", re.I), "MV-0112"),
    (re.compile(r"ships-neil-armstrong", re.I), "MV-0690"),
    (re.compile(r"ships-tioga", re.I), "MV-1073"),
    (re.compile(r"/rv-falkor(?:/|$)", re.I), "MV-0311"),
    (re.compile(r"falkortoo", re.I), "MV-0312"),
    (re.compile(r"mbari\.org/.*/r-v-rachel-carson", re.I), "MV-0873"),
)

STOP_ENDINGS = {
    "the", "a", "an", "and", "of", "to", "for", "by", "at", "with", "from",
    "as", "its", "their", "this", "that", "which", "in",
}
STATE_ABBR = {
    "al", "ak", "az", "ar", "ca", "co", "ct", "dc", "de", "fl", "ga", "hi",
    "ia", "id", "il", "in", "ks", "ky", "la", "ma", "md", "me", "mi", "mn",
    "mo", "ms", "mt", "nc", "nd", "ne", "nh", "nj", "nm", "nv", "ny", "oh",
    "ok", "or", "pa", "ri", "sc", "sd", "tn", "tx", "ut", "va", "vt", "wa",
    "wi", "wv", "wy",
}
KEEP_ABBR = {
    "us", "un", "uk", "rv", "ii", "iii", "llc", "inc", "co", "st", "mt",
    "ft", "nm", "hp", "kw", "gt", "dp", "noaa", "whoi", "unols", "abs",
    "dnv", "imo", "itc", "loa", "lwl", "auv", "rov", "hov", "scs", "pdf",
    "ltd",
} | STATE_ABBR

LABELISH = re.compile(
    r"^(launched|delivered|commissioned|built|builder|designer|designed|"
    r"call sign|imo number|homeport|home port|length|beam|draft|speed|"
    r"range|endurance|fuel capacity)\b[\s:|]*",
    re.I,
)

# Operator pages that print a mistyped or superseded call sign. Overlay cells
# with these values are dropped on every clean (including overlay --write) so
# they cannot return. The directory (data/vessels.json) holds the FCC / ITU
# current sign. Retrieved 2026-12-06.
DROP_OVERLAY_CALL_SIGNS = {
    ("MV-0178", "WDH2987"): (
        "CFCC spec page transposition of WDH2897. FCC ULS license 3552838 "
        "(Cape Fear Community College, official ship NC9072P, expires 16 Jan 2034) "
        "and ITU MARS list WDH2897 / 367740000. Retrieved 2026-12-06. "
        "WDH2987 is an unrelated expired yacht license (licKey=3555047)."
    ),
    ("MV-0812", "WDI6566"): (
        "USM page lists expired LUMCON license 3788886 (expired Mar 2026, canceled May 2026). "
        "Current FCC ULS license 5377607 (granted 30 Oct 2026, licensee Louisiana Universities Marine Consortium) "
        "and ITU MARS list WDR5050 / 367720010. Retrieved 2026-12-06."
    ),
}

# Cited WHOI Atlantis page, fetched 6 December 2026. The extractor cut
# "Thompson" to "Tho". The page names the builder; sister-ship prose is not
# stored as the builder value.
CONFIRMED_FIXES = {
    ("MV-0112", "builder"): {
        "value": "Halter Marine of Pascagoula, Mississippi",
        "published_text": "designed and built by Halter Marine of Pascagoula, Mississippi",
        "source_url": "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/",
        "reason": "WHOI Atlantis page names Halter Marine of Pascagoula, Mississippi. The stored cell was cut at Thomas G. Tho.",
    },
}


def fold(text) -> str:
    return SC.fold_dashes(text or "")


def collapse(text) -> str:
    return re.sub(r"\s+", " ", fold(str(text or ""))).strip()


def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (name or "").lower()).strip("-")


def year_of(value):
    if isinstance(value, bool):
        return None
    if isinstance(value, int) and 1000 <= value <= 2100:
        return value
    if isinstance(value, float) and value.is_integer() and 1000 <= int(value) <= 2100:
        return int(value)
    if isinstance(value, str):
        match = re.search(r"\b((?:18|19|20)\d{2})\b", value)
        if match:
            return int(match.group(1))
    return None


def occupied_value(field) -> bool:
    if not isinstance(field, dict):
        return False
    return SC.value_occupied(field)


def published_text(field) -> str:
    if not isinstance(field, dict):
        return ""
    pub = field.get("published") or {}
    return collapse(pub.get("text") or field.get("published_text") or "")


def last_token(text: str) -> str:
    bits = re.split(r"[\s/]+", collapse(text))
    return (bits[-1] if bits else "").strip(".,;:()[]\"'")


def looks_truncated(text) -> str | None:
    """Return a short reason when text is a cut-off fragment, else None."""
    if not isinstance(text, str):
        return None
    raw = fold(text).strip()
    compact = collapse(text)
    if len(compact) < 8:
        return None
    if compact[-1] in ".!?\"":
        return None
    last = last_token(compact)
    low = last.lower()
    if low in STATE_ABBR and "," in compact:
        return None
    if low in KEEP_ABBR:
        return None
    if low in STOP_ENDINGS:
        return "ends_mid_clause"
    if re.fullmatch(r"[A-Z]", last) and len(compact) > 20:
        return "ends_mid_word"
    if re.fullmatch(r"[A-Z][a-z]{1,3}", last) and len(compact) > 24:
        return "ends_mid_word"
    short_ok = {"ice", "lab", "van", "aft", "bow", "yes", "no", "max", "min", "wet", "dry", "port", "crew", "ship", "hull", "deck", "all", "not", "one", "two", "six", "ten"}
    if (
        last.isalpha()
        and last.islower()
        and 2 <= len(last) <= 3
        and last not in KEEP_ABBR
        and last not in short_ok
        and len(compact) > 50
    ):
        return "ends_mid_word"
    if re.search(r"(?i)the ship was commissioned on\b", compact) and not re.search(
        r"(?i)commissioned on [A-Za-z]+ \d", compact
    ):
        return "cut_mid_sentence"
    if "\n" in raw and compact[-1].islower() and low in STOP_ENDINGS:
        return "ends_mid_clause"
    return None


def prose_not_datum(key: str, value) -> str | None:
    if not isinstance(value, str):
        return None
    text = collapse(value)
    if not text:
        return None
    if key == "home_port":
        if text[:1].islower():
            return "home_port_fragment"
        if re.search(r"(?i)\b(gangway|charge rate|inspection and repairs|headquarters)\b", text):
            return "home_port_prose"
        if text.startswith(",") or text.startswith("on ") or text.startswith("from "):
            return "home_port_fragment"
    if key in {"builder", "designer"} and text[:1].islower():
        return "starts_lowercase"
    if key == "designer" and re.search(r"(?i)\bengineers at\b", text) and looks_truncated(text):
        return "designer_fragment"
    if key == "hull_depth_m" or key == "hull_depth":
        return None
    return None


def days_taken_as_count(key: str, value, published: str) -> bool:
    if key not in COUNT_FIELDS:
        return False
    if not isinstance(value, (int, float)) or isinstance(value, bool):
        return False
    number = str(int(value)) if float(value) == int(value) else str(value)
    blob = collapse(published)
    if not blob:
        return False
    if re.search(rf"\b{re.escape(number)}\s*days?\b", blob, re.I):
        if re.search(rf"\b{re.escape(number)}\s*(personnel|scientists|crew|people|persons|berths)\b", blob, re.I):
            return False
        return True
    if re.search(rf"(?i)(utilization|exceeds)\s+[^\n.]{{0,40}}\b{re.escape(number)}\s*days?", blob):
        return True
    return False


def wrong_quantity_field(key: str, value, published: str) -> str | None:
    blob = collapse(published)
    if not blob:
        return None
    if key in {"hull_depth_m", "hull_depth"} and re.search(r"(?i)\b(salinity|dissolved oxygen|\bpH\b|water quality)\b", blob):
        return "sensor_depth_not_hull"
    if days_taken_as_count(key, value, published):
        return "days_stored_as_count"
    return None


def hinted_vessel(url: str) -> str | None:
    text = url or ""
    for pattern, vid in URL_SHIP_HINTS:
        if pattern.search(text):
            return vid
    return None


def url_for_other_ship(vid: str, url: str, name: str) -> str | None:
    hinted = hinted_vessel(url)
    if hinted and hinted != vid:
        return hinted
    path = (urlparse(url or "").path or "").lower()
    own = slug(name)
    if own and len(own) >= 6:
        compact_path = re.sub(r"[^a-z0-9]+", "", path)
        own_c = own.replace("-", "")
        if own_c in compact_path:
            return None
    return None


def identity_mismatch(key: str, value, directory: dict) -> str | None:
    if key == "call_sign":
        have = collapse(str(value or "")).upper().rstrip(".")
        have = re.sub(r"^(IS|CALL SIGN)\s+", "", have)
        have = have.replace(" ", "")
        want = collapse(str(directory.get("cs") or "")).upper().replace(" ", "")
        if have and want and have != want:
            return "call_sign %s != directory %s" % (have, want)
    if key == "official_registry_number":
        have = collapse(str(value or ""))
        imo = collapse(str(directory.get("imo") or ""))
        hull = collapse(str(directory.get("hull") or ""))
        if have and imo and have != imo:
            if hull and have.upper().replace(" ", "") == hull.upper().replace(" ", ""):
                return "hull_stored_as_registry"
            if re.fullmatch(r"[A-Z]\d{2,4}", have.upper()):
                return "hull_stored_as_registry"
            return "registry %s != directory IMO %s" % (have, imo)
    return None


def wrap_identity_cleanup(key: str, value, directory: dict):
    """Return a cleaned identity value when the published wrapper is the only junk."""
    if key != "call_sign" or not isinstance(value, str):
        return None
    have = collapse(value).upper().rstrip(".")
    have = re.sub(r"^(IS|CALL SIGN)\s+", "", have)
    have = have.replace(" ", "")
    want = collapse(str(directory.get("cs") or "")).upper().replace(" ", "")
    if have and want and have == want:
        return want
    return None


def folded_call_sign(value) -> str:
    have = collapse(str(value or "")).upper().rstrip(".")
    have = re.sub(r"^(IS|CALL SIGN)\s+", "", have)
    return have.replace(" ", "")


def overlay_call_sign_rejected(vid: str, key: str, value) -> str | None:
    """Return the drop reason when an overlay call sign is a known registry error."""
    if key != "call_sign":
        return None
    return DROP_OVERLAY_CALL_SIGNS.get((vid, folded_call_sign(value)))


def home_port_place(value: str, published: str):
    blob = collapse(published or value or "")
    match = re.search(r"(?i)home\s*ports?\s+is\s+([A-Z][A-Za-z .'-]+,\s*[A-Z][A-Za-z .'-]+)", blob)
    if not match:
        return None
    place = collapse(match.group(1)).rstrip(".,; ")
    if looks_truncated(place):
        return None
    if re.search(r"(?i)\b(and it is|under the control)\b", place):
        place = re.split(r"(?i)\band\b", place, maxsplit=1)[0].strip("., ")
    if len(place) >= 6 and "," in place:
        return place
    return None


def brochure_bleed(key: str, field: dict, directory: dict) -> bool:
    url = (field.get("source_url") or "").lower()
    if BROCHURE_MARK not in url:
        return False
    if key in {"designer"} and (looks_truncated(field.get("value")) or looks_truncated(published_text(field))):
        return True
    if key in YEAR_FIELDS:
        year = year_of(field.get("value"))
        built = year_of(directory.get("built"))
        if year and built and abs(year - built) > 15:
            return True
        if key in {"launched", "commissioned"} and year in {1964, 2004}:
            return True
    if key in COUNT_FIELDS and days_taken_as_count(key, field.get("value"), published_text(field)):
        return True
    return False


def date_order_issue(fields: dict) -> list:
    years = {}
    for key in YEAR_FIELDS:
        field = fields.get(key)
        if isinstance(field, dict):
            year = year_of(field.get("value"))
            if year:
                years[key] = year
    out = []
    launched = years.get("launched")
    delivered = years.get("delivered")
    commissioned = years.get("commissioned")
    if launched and commissioned and launched > commissioned:
        out.append(("launched", "launched %s after commissioned %s" % (launched, commissioned)))
    if launched and delivered and launched > delivered:
        out.append(("launched", "launched %s after delivered %s" % (launched, delivered)))
    return out


def published_adds_information(key: str, value, formatted: str, published: str) -> bool:
    """False when published text is only a restatement of the stored value."""
    pub = collapse(published)
    text = collapse(formatted)
    if not pub:
        return False
    if looks_truncated(pub):
        return False
    if pub == collapse(str(value if value is not None else "")):
        return False
    if pub in text:
        return False
    val = collapse(str(value if value is not None else ""))
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        number = str(int(value)) if float(value) == int(value) else collapse(str(value))
        if re.fullmatch(rf"(?i)(launched|delivered|commissioned)\s+in\s+{re.escape(number)}", pub):
            return False
        stripped = LABELISH.sub("", pub)
        stripped = re.sub(r"^(in|on|by|:|\|)\s+", "", stripped, flags=re.I).strip(" .|")
        if stripped == number or stripped == val:
            return False
        return True
    if val and val in pub:
        remainder = pub.replace(val, "", 1)
        remainder = LABELISH.sub("", remainder)
        remainder = re.sub(r"(?i)\b(built by|designed by|designed|built|in|on|by|:|\|)\b", " ", remainder)
        remainder = re.sub(r"(?i)\b(and|the|a|an|of|to|for)\b", " ", remainder)
        remainder = collapse(remainder).strip(" .,|")
        if not remainder:
            return False
    return True


def find_issues(vid: str, name: str, key: str, field: dict, directory: dict, fields: dict) -> list:
    if not isinstance(field, dict):
        return []
    value = field.get("value")
    pub = published_text(field)
    url = field.get("source_url") or ""
    found = []

    if isinstance(value, str) and not isinstance(value, bool):
        reason = looks_truncated(value)
        if reason:
            found.append(("truncated", reason))

    prose = prose_not_datum(key, value)
    if prose:
        found.append(("prose_fragment", prose))

    wrong = wrong_quantity_field(key, value, pub)
    if wrong:
        found.append(("wrong_field", wrong))

    other = url_for_other_ship(vid, url, name)
    if other:
        found.append(("cross_vessel_url", other))

    ident = identity_mismatch(key, value, directory)
    if ident:
        found.append(("identity", ident))

    rejected = overlay_call_sign_rejected(vid, key, value)
    if rejected:
        found.append(("identity_registry", rejected))

    if brochure_bleed(key, field, directory):
        found.append(("brochure_bleed", key))

    if key in YEAR_FIELDS:
        year = year_of(value)
        if year and (year < 1850 or year > 2027):
            found.append(("year_range", str(year)))
        for date_key, detail in date_order_issue(fields):
            if date_key == key:
                found.append(("date_order", detail))

    return found


def audit_overlay(overlay: dict | None = None, vessels: list | None = None) -> dict:
    overlay = overlay if overlay is not None else SC.load_overlay()
    if vessels is None:
        vessels = json.loads((ROOT / "data/vessels.json").read_text(encoding="utf-8").replace(":NaN", ":null"))
    by_id = {row["id"]: row for row in vessels}
    rows = []
    counts = Counter()
    for vid, rec in (overlay.get("vessels") or {}).items():
        name = rec.get("name") or (by_id.get(vid) or {}).get("name") or vid
        fields = rec.get("fields") or {}
        directory = by_id.get(vid) or {}
        seen_keys = set()
        for key, field in fields.items():
            issues = find_issues(vid, name, key, field, directory, fields)
            for code, detail in issues:
                counts[code] += 1
                rows.append(_row(vid, name, key, field, code, detail))
                seen_keys.add(key)
        for key, detail in date_order_issue(fields):
            if key in seen_keys and any(r["code"] == "brochure_bleed" and r["field"] == key and r["vessel_id"] == vid for r in rows):
                continue
            counts["date_order"] += 1
            rows.append(_row(vid, name, key, fields.get(key) or {}, "date_order", detail))
    return {
        "schema": "rv-specs-quality-audit/2026-12",
        "overlay_vessels": len(overlay.get("vessels") or {}),
        "issue_rows": len(rows),
        "unique_fields": len({(r["vessel_id"], r["field"]) for r in rows}),
        "counts": dict(counts),
        "rows": rows,
    }


def _row(vid, name, key, field, code, detail) -> dict:
    return {
        "vessel_id": vid,
        "name": name,
        "field": key,
        "code": code,
        "detail": detail,
        "value": field.get("value") if isinstance(field, dict) else None,
        "published_text": published_text(field) if isinstance(field, dict) else None,
        "source_url": (field.get("source_url") if isinstance(field, dict) else None),
        "kind": (field.get("kind") if isinstance(field, dict) else None),
    }


def should_drop(issues: list) -> bool:
    codes = {code for code, _ in issues}
    return bool(codes & {
        "truncated",
        "prose_fragment",
        "wrong_field",
        "cross_vessel_url",
        "brochure_bleed",
        "date_order",
        "identity_registry",
    })


def apply_confirmed_fix(vid: str, key: str, field: dict) -> dict | None:
    spec = CONFIRMED_FIXES.get((vid, key))
    if not spec:
        return None
    url = field.get("source_url") or ""
    if spec["source_url"] not in url and url not in spec["source_url"]:
        return None
    out = dict(field)
    out["value"] = spec["value"]
    out["published_text"] = spec["published_text"]
    published = dict(out.get("published") or {})
    published["text"] = spec["published_text"]
    out["published"] = published
    return out


def clean_field(vid: str, name: str, key: str, field: dict, directory: dict, fields: dict) -> tuple[dict | None, dict]:
    """Return (new_field_or_None_to_drop, change_record)."""
    issues = find_issues(vid, name, key, field, directory, fields)
    old_value = field.get("value")
    url = field.get("source_url")
    change = {
        "vessel_id": vid,
        "name": name,
        "field": key,
        "old": old_value,
        "new": old_value,
        "source": url,
        "action": "keep",
        "reason": "",
        "issues": ["%s:%s" % (a, b) for a, b in issues],
    }

    fixed = apply_confirmed_fix(vid, key, field)
    if fixed is not None:
        change["action"] = "correct"
        change["new"] = fixed.get("value")
        change["reason"] = CONFIRMED_FIXES[(vid, key)]["reason"]
        return fixed, change

    cleaned_id = wrap_identity_cleanup(key, old_value, directory)
    if cleaned_id and cleaned_id != old_value:
        out = dict(field)
        out["value"] = cleaned_id
        change["action"] = "correct"
        change["new"] = cleaned_id
        change["reason"] = "Stripped wrapper words; remaining call sign matches the directory and the published text."
        return out, change

    if key == "home_port":
        place = home_port_place(str(old_value or ""), published_text(field))
        if place and place != old_value:
            out = dict(field)
            out["value"] = place
            change["action"] = "correct"
            change["new"] = place
            change["reason"] = "Kept the place name the cited cell actually prints."
            return out, change

    rejected = overlay_call_sign_rejected(vid, key, old_value)
    if rejected:
        change["action"] = "drop"
        change["new"] = None
        change["reason"] = rejected
        return None, change

    ident = identity_mismatch(key, old_value, directory)
    if ident and url_for_other_ship(vid, url, name):
        change["action"] = "drop"
        change["new"] = None
        change["reason"] = "Identity value came from another ship's page (%s)." % ident
        return None, change
    if ident == "hull_stored_as_registry":
        change["action"] = "drop"
        change["new"] = None
        change["reason"] = "Stored a hull number on official_registry_number. The cited cell is not an IMO or official number."
        return None, change

    if should_drop(issues):
        change["action"] = "drop"
        change["new"] = None
        change["reason"] = "; ".join("%s (%s)" % pair for pair in issues)
        return None, change

    if ident and not url_for_other_ship(vid, url, name):
        change["action"] = "flag"
        change["reason"] = ident
        return field, change

    if issues:
        change["action"] = "flag"
        change["reason"] = "; ".join("%s (%s)" % pair for pair in issues)
        return field, change

    return field, change


def recount(overlay: dict) -> dict:
    counts = {"fill_empty": 0, "no_spec_row": 0, "new_field": 0, "confirms": 0, "replace": 0}
    for rec in (overlay.get("vessels") or {}).values():
        for entry in (rec.get("fields") or {}).values():
            kind = entry.get("kind")
            if kind in counts:
                counts[kind] += 1
            else:
                counts[kind] = counts.get(kind, 0) + 1
    overlay["counts"] = counts
    return counts


def clean_overlay(overlay: dict | None = None, vessels: list | None = None) -> tuple[dict, list, list]:
    overlay = overlay if overlay is not None else SC.load_overlay()
    if vessels is None:
        vessels = json.loads((ROOT / "data/vessels.json").read_text(encoding="utf-8").replace(":NaN", ":null"))
    by_id = {row["id"]: row for row in vessels}
    cleaned = {
        "schema": overlay.get("schema"),
        "license": overlay.get("license"),
        "attribution": overlay.get("attribution"),
        "extracted": overlay.get("extracted"),
        "note": overlay.get("note"),
        "counts": overlay.get("counts"),
        "vessels": {},
    }
    quality_note = (
        " 2026-12-06 quality pass: dropped truncated sentences, other-ship URL bleed, "
        "brochure year mix-ups, and endurance days stored as crew or scientist counts. "
        "Rewrote a value only when the same cited URL already prints the replacement."
    )
    note = cleaned.get("note") or ""
    if "2026-12-06 quality pass" not in note:
        cleaned["note"] = (note.rstrip() + quality_note) if note else quality_note.strip()
    changes = []
    flagged = []
    for vid, rec in (overlay.get("vessels") or {}).items():
        name = rec.get("name") or (by_id.get(vid) or {}).get("name") or vid
        directory = by_id.get(vid) or {}
        fields_in = rec.get("fields") or {}
        fields_out = {}
        for key, field in fields_in.items():
            if not isinstance(field, dict):
                continue
            new_field, change = clean_field(vid, name, key, field, directory, fields_in)
            if change["action"] in {"drop", "correct"}:
                changes.append(change)
            elif change["action"] == "flag":
                flagged.append(change)
            if new_field is not None:
                fields_out[key] = new_field
        if fields_out:
            out_rec = dict(rec)
            out_rec["name"] = name
            out_rec["fields"] = fields_out
            cleaned["vessels"][vid] = out_rec
    recount(cleaned)
    return cleaned, changes, flagged


def write_cleaned(overlay: dict, excluded_doc: dict | None = None) -> None:
    if excluded_doc is None:
        excluded_doc = SC.load_json(SC.EXCLUDED_PATH) if SC.EXCLUDED_PATH.exists() else {"pairs": []}
    SC.write_overlay(overlay, excluded_doc)


def dump_audit(before: dict, after: dict, changes: list, flagged: list) -> dict:
    doc = {
        "schema": "rv-specs-quality-audit/2026-12",
        "note": "Sourced-spec text quality. Overlay rows the cleaner dropped or rewrote, plus items left for the owner. data/vessel_specs.json was not changed.",
        "before": {
            "issue_rows": before.get("issue_rows"),
            "unique_fields": before.get("unique_fields"),
            "counts": before.get("counts"),
        },
        "after": {
            "issue_rows": after.get("issue_rows"),
            "unique_fields": after.get("unique_fields"),
            "counts": after.get("counts"),
        },
        "changes": changes,
        "flagged": flagged,
    }
    SC.dump_json(REVIEW_PATH, doc)
    return doc


def self_test() -> int:
    checks = []

    def ok(name, cond, info=None):
        checks.append((name, bool(cond), info))
        print(("ok " if cond else "FAIL ") + name + ("" if cond or info is None else " " + str(info)))

    ok("mid-word Thompson", looks_truncated("Her sister ships are R/V Thomas G. Tho") == "ends_mid_word")
    ok("mid-clause the", looks_truncated("engineers at WHOI, the") == "ends_mid_clause")
    ok("Food is not truncated", looks_truncated("Food") is None)
    ok("Newport OR is not truncated", looks_truncated("Newport, OR") is None)
    ok(
        "days as scientists",
        days_taken_as_count("scientists_max", 60, "research expeditions lasting up to 60 days") is True,
    )
    ok(
        "personnel count kept",
        days_taken_as_count("persons_on_board_max", 44, "Endurance with 44 personnel aboard | 36 days") is False,
    )
    ok(
        "Armstrong URL on Atlantis",
        url_for_other_ship("MV-0112", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "Atlantis") == "MV-0690",
    )
    ok(
        "Atlantis URL on Atlantis",
        url_for_other_ship("MV-0112", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/", "Atlantis") is None,
    )
    ok(
        "Falkor too own specs",
        url_for_other_ship("MV-0312", "https://schmidtocean.org/falkortoo_specifications/", "Falkor (too)") is None,
    )
    ok(
        "Falkor page on Falkor too",
        url_for_other_ship("MV-0312", "https://schmidtocean.org/rv-falkor/ship-specifications/", "Falkor (too)") == "MV-0311",
    )
    ok(
        "launched in year is an echo",
        published_adds_information("launched", 2004, "2004", "Launched in 2004") is False,
    )
    ok(
        "delivered month is kept",
        published_adds_information("delivered", 1997, "1997", "Delivered to Woods Hole in April 1997") is True,
    )
    ok(
        "converted feet are kept",
        published_adds_information("loa_m", 83.515, "83.515 m", "274'") is True,
    )
    ok(
        "truncated published text is not echoed",
        published_adds_information(
            "class_notation",
            "ABS A1 AMS",
            "ABS A1 AMS",
            "Classification | American Bureau of Shipping as A1 AMS Research Vessel. U.S. Coa",
        )
        is False,
    )
    ok(
        "designed and built by is an echo",
        published_adds_information(
            "builder",
            "Halter Marine of Pascagoula, Mississippi",
            "Halter Marine of Pascagoula, Mississippi",
            "designed and built by Halter Marine of Pascagoula, Mississippi",
        )
        is False,
    )
    field = {
        "value": "Halter Marine of Pascagoula, Mississippi. Her sister ships are R/V Thomas G. Tho",
        "source_url": "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/",
        "published_text": "built by Halter Marine of Pascagoula, Mississippi. Her sister ships are R/V Thomas G. Tho",
        "published": {"text": "built by Halter Marine of Pascagoula, Mississippi. Her sister ships are R/V Thomas G. Tho"},
        "kind": "fill_empty",
        "as_of": "2026-12-05",
    }
    new, change = clean_field("MV-0112", "Atlantis", "builder", field, {"built": "1997"}, {"builder": field})
    ok("Atlantis builder is completed from the cited page", new is not None and new["value"] == "Halter Marine of Pascagoula, Mississippi", change)
    days = {
        "value": 60,
        "source_url": "https://www.whoi.edu/wp-content/uploads/2023/03/Vessels-and-Vehicles-Brochure-2023.pdf",
        "published_text": "lasting up to 60 days",
        "published": {"text": "lasting up to 60 days"},
        "kind": "fill_empty",
        "as_of": "2026-12-05",
    }
    new, change = clean_field("MV-0112", "Atlantis", "scientists_max", days, {"built": "1997"}, {"scientists_max": days})
    ok("60 days is not stored as scientists", new is None and change["action"] == "drop")
    warl = {
        "value": "WARL",
        "source_url": "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/",
        "published_text": "Call Sign: WARL",
        "published": {"text": "Call Sign: WARL"},
        "kind": "fill_empty",
        "as_of": "2026-12-05",
    }
    new, change = clean_field("MV-0112", "Atlantis", "call_sign", warl, {"cs": "KAQP", "imo": "9105798"}, {"call_sign": warl})
    ok("Armstrong call sign is dropped from Atlantis", new is None)
    cfcc = {
        "value": "WDH2987",
        "source_url": "https://cfcc.edu/marine-technology/r-v-cape-hatteras/ship-description-and-specifications/",
        "published_text": "Radio Call Sign | WDH2987",
        "published": {"text": "Radio Call Sign | WDH2987"},
        "kind": "fill_empty",
        "as_of": "2026-12-05",
    }
    new, change = clean_field(
        "MV-0178",
        "Cape Hatteras",
        "call_sign",
        cfcc,
        {"cs": "WDH2897", "mmsi": "367740000"},
        {"call_sign": cfcc},
    )
    ok("CFCC typo WDH2987 is dropped from Cape Hatteras overlay", new is None and change["action"] == "drop")
    point = {
        "value": "WDI6566",
        "source_url": "https://www.usm.edu/vessels/rv-point-sur.php",
        "published_text": "CALL SIGN: WDI6566",
        "published": {"text": "CALL SIGN: WDI6566"},
        "kind": "fill_empty",
        "as_of": "2026-12-05",
    }
    new, change = clean_field(
        "MV-0812",
        "Point Sur",
        "call_sign",
        point,
        {"cs": "WDR5050", "mmsi": "367720010"},
        {"call_sign": point},
    )
    ok("expired WDI6566 is dropped from Point Sur overlay", new is None and change["action"] == "drop")
    joides = {
        "value": "5BMM3",
        "source_url": "https://iodp.tamu.edu/labs/ship/ship_brochure.pdf",
        "published_text": "Call Sign: 5BMM3",
        "published": {"text": "Call Sign: 5BMM3"},
        "kind": "fill_empty",
        "as_of": "2026-12-05",
    }
    new, change = clean_field(
        "MV-0480",
        "JOIDES Resolution",
        "call_sign",
        joides,
        {"cs": "5BMM3", "cs_former": "D5BC"},
        {"call_sign": joides},
    )
    ok("JOIDES overlay keeps 5BMM3 when the directory matches", new is not None and new["value"] == "5BMM3" and change["action"] == "keep")

    overlay = {
        "schema": "rv-specs-curated/2026-12",
        "vessels": {
            "MV-0112": {
                "name": "Atlantis",
                "fields": {
                    "builder": field,
                    "call_sign": warl,
                    "loa_m": {
                        "value": 83.515,
                        "kind": "confirms",
                        "source_url": "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/",
                        "published_text": "Length: 274 ft.",
                        "published": {"text": "Length: 274 ft."},
                        "as_of": "2026-12-05",
                    },
                },
            }
        },
    }
    vessels = [{"id": "MV-0112", "name": "Atlantis", "cs": "KAQP", "imo": "9105798", "built": "1997"}]
    cleaned, changes, _flagged = clean_overlay(overlay, vessels)
    atl = cleaned["vessels"]["MV-0112"]["fields"]
    ok("clean keeps LOA", atl["loa_m"]["value"] == 83.515)
    ok("clean drops WARL", "call_sign" not in atl)
    ok("clean rewrites builder", atl["builder"]["value"] == "Halter Marine of Pascagoula, Mississippi")
    ok("changes recorded", len(changes) >= 2)

    blob = Path(__file__).read_text(encoding="utf-8")
    prod = blob.split("def self_test", 1)[0]
    ok("module has no em or en dash", "\u2014" not in blob and "\u2013" not in blob)
    ok("module does not credit Spire", not re.search(r"\bspire\b", prod, re.I))

    failed = [c[0] for c in checks if not c[1]]
    print("specs_quality SUMMARY: %d/%d passed" % (len(checks) - len(failed), len(checks)))
    return 1 if failed else 0


def print_audit(doc: dict, title: str) -> None:
    print(title)
    print("  issue_rows", doc.get("issue_rows"), "unique_fields", doc.get("unique_fields"))
    for key, count in sorted((doc.get("counts") or {}).items(), key=lambda item: (-item[1], item[0])):
        print("  %4d %s" % (count, key))


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Audit and clean sourced spec text")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--audit", action="store_true")
    parser.add_argument("--clean", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    overlay = SC.load_overlay()
    before = audit_overlay(overlay)
    if args.audit and not args.clean:
        print_audit(before, "before")
        SC.dump_json(REVIEW_PATH, {"schema": "rv-specs-quality-audit/2026-12", "before": before})
        print("wrote", REVIEW_PATH)
        return 0
    if args.clean:
        cleaned, changes, flagged = clean_overlay(overlay)
        after = audit_overlay(cleaned)
        print_audit(before, "before")
        print_audit(after, "after")
        print("changes", len(changes), "flagged", len(flagged))
        dump_audit(before, after, changes, flagged)
        if args.write:
            write_cleaned(cleaned)
            print("wrote", SC.JSON_PATH)
            print("counts", json.dumps(cleaned.get("counts")))
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
