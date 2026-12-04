#!/usr/bin/env python3
"""Fill rv-vessel-specs/2026-12 from public UNOLS, NOAA, R2R, and operator pages.

Does not edit data/vessels.json. Disagreements go to data/review/specs_conflicts.json,
not timeline_conflicts.json.

    python3 tools/build_vessel_specs.py --self-test
    python3 tools/build_vessel_specs.py --write

Needs pdftotext (poppler) for --write. Standard library otherwise.
"""
from __future__ import annotations

import argparse
import html as html_lib
import json
import re
import ssl
import subprocess
import sys
import urllib.parse
import urllib.request
from collections import defaultdict
from decimal import Decimal
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "tools"))
import vessel_specs_units as U  # noqa: E402
import r2r_import as R  # noqa: E402

FETCHED = "2026-12-04"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
VS_URL = "https://www.unols.org/sites/default/files/VesselSpecs_18Aug15.pdf"
SP_URL = "https://www.unols.org/sites/default/files/specs.pdf"
CP_URL = "https://www.unols.org/vessel-schedules/cruise-planning-information/us-academic-research-fleet-cruise-planning-websites"
R2R_PAGE = "https://www.rvdata.us/search/vessel/"
CACHE = Path("/tmp/specs-src")

RANK = {"NP": 1, "OP": 2, "NS": 3, "NF": 4, "CP": 5, "VS": 6, "SP": 7, "R2": 8}
RANK_WHY = {
    "NP": "The current OMAO ship page prints this field.",
    "OP": "A newer operator page prints this field.",
    "NS": "SCSShore prints this field and the OMAO page does not.",
    "NF": "The NOAA characteristics sheet prints this field.",
    "CP": "The cruise planning table prints LENGTH (ft).",
    "VS": "VesselSpecs, updated 18 August 2015.",
    "SP": "The 5 July 2002 UNOLS specs page.",
    "R2": "R2R vessel metadata, used where the field was still empty.",
}

NOAA = {
    "MV-0138": ("Bell M. Shimada", "R227", "bell-m-shimada", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf"),
    "MV-0310": ("Fairweather", "S220", "fairweather", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Fairweather%20-%20Final%206Dec2013.pdf"),
    "MV-0316": ("Ferdinand R. Hassler", "S250", "ferdinand-r-hassler", None),
    "MV-0369": ("Gordon Gunter", "R336", "gordon-gunter", None),
    "MV-0403": ("Henry B. Bigelow", "R225", "henry-b-bigelow", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf"),
    "MV-0673": ("Nancy Foster", "R352", "nancy-foster", None),
    "MV-0751": ("Okeanos Explorer", "R337", "okeanos-explorer", None),
    "MV-0760": ("Oregon II", "R332", "oregon-ii", None),
    "MV-0763": ("Oscar Dyson", "R224", "oscar-dyson", None),
    "MV-0764": ("Oscar Elton Sette", "R335", "oscar-elton-sette", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf"),
    "MV-0803": ("Pisces", "R226", "pisces", None),
    "MV-0876": ("Rainier", "S221", "rainier", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf"),
    "MV-0882": ("Reuben Lasker", "R228", "reuben-lasker", None),
    "MV-0894": ("Ronald H. Brown", "R104", "ronald-h-brown", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf"),
    "MV-1064": ("Thomas Jefferson", "S222", "thomas-jefferson", None),
}

VS_ALIAS = {
    "atlantis": "Atlantis",
    "langseth": "Marcus G Langseth",
    "revelle": "Roger Revelle",
    "sikuliaq": "Sikuliaq",
    "thompson": "Thomas G. Thompson",
    "atlantic explorer": "Atlantic Explorer",
    "explorer atlantic": "Atlantic Explorer",
    "explorer": "Atlantic Explorer",
    "endeavor": "Endeavor",
    "kilo moana": "Kilo Moana",
    "oceanus": "Oceanus",
    "sharp": "Hugh R. Sharp",
    "barnes": "Clifford A. Barnes",
    "blue heron": "Blue Heron",
    "pelican": "Pelican",
    "savannah": "Savannah",
    "sproul": "Robert Gordon Sproul",
    "walton smith": "F.G. Walton Smith",
    "f g walton smith": "F.G. Walton Smith",
}
VS_SKIP = {
    "vessel", "globals", "regional", "ocean intermediate", "ocean/intermediate",
    "coastal local", "coastal/local", "ocrv", "rcrv",
}

FIELD_ORDER = list(json.loads((ROOT / "data/schema/vessel_specs_sample.json").read_text(encoding="utf-8"))["fields"])


def clean(text: str) -> str:
    text = html_lib.unescape(text or "")
    text = text.replace("\u00ad", "").replace("\u00a0", " ").replace("\t", " ")
    for ch in ("\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2212"):
        text = text.replace(ch, "-")
    text = text.replace("\u2032", "'").replace("\u2033", '"')
    text = re.sub(r"-{2,}", "-", text)
    text = re.sub(r"-\s+(?=[A-Za-z])", "-", text)
    return re.sub(r"\s+", " ", text).strip()


def norm_name(value: str) -> str:
    return R.norm_name(value or "")


def plain(value):
    """Hyphen instead of a dash, including names copied out of the directory."""
    if not isinstance(value, str):
        return value
    for ch in ("\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2212"):
        value = value.replace(ch, "-")
    return value


def blankish(text: str) -> bool:
    raw = clean(text)
    if not raw or raw.upper() in {"TBD", "N/A", "NA", "NONE"}:
        return True
    if U.DASH_CELL.match(raw) or re.fullmatch(r"[-.\s]+", raw):
        return True
    return False


def peel_markers(text: str):
    """Split a numeric cell from a footnote token such as 2030AE1 or AE1 2030.

    The marker stays out of the number. The caller keeps the original text.
    """
    notes = []

    def glued(match):
        notes.append(match.group(2))
        return match.group(1)

    peeled = re.sub(r"([\d,]+(?:\.\d+)?)([A-Z]{1,3}\d{1,2})\b", glued, text)
    kept = []
    for token in peeled.split():
        if re.fullmatch(r"[A-Z]{1,3}\d{1,2}", token):
            notes.append(token)
        else:
            kept.append(token)
    return " ".join(kept), notes


def with_markers(made, notes):
    if made and notes:
        extra = "Footnote marker " + ", ".join(notes) + " was not included in the number."
        made["note"] = (made["note"] + " " + extra).strip() if made.get("note") else extra
    return made


def num(text):
    if text is None:
        return None
    raw = str(text).strip().replace(",", "")
    if not re.fullmatch(r"-?\d+(?:\.\d+)?", raw):
        return None
    return Decimal(raw)


def pack(value, unit, text, number, pub_unit, url, as_of, source, basis=None, note=None, speed_kn=None, components=None):
    if isinstance(value, Decimal):
        value = U.as_number(value)
    if isinstance(number, Decimal):
        number = U.as_number(number)
    obj = {
        "value": value,
        "unit": unit,
        "published": {"text": text, "number": number, "unit": pub_unit},
        "source_url": url,
        "as_of": as_of,
        "_rank": RANK[source],
        "_source": source,
    }
    if basis is not None:
        obj["basis"] = basis
    if note:
        obj["note"] = note
    if speed_kn is not None or unit == "km":
        obj["speed_kn"] = speed_kn
    if components is not None:
        obj["components"] = components
    return obj


def feet_measure(text, url, as_of, source, basis, unit_out="m"):
    original = clean(text)
    if blankish(original):
        return None
    raw, notes = peel_markers(original)
    feet = U.parse_feet(raw)
    if feet is None and re.fullmatch(r"\d+(?:\.\d+)?", raw):
        feet = Decimal(raw)
    if feet is None:
        return pack(None, unit_out, original, None, "ft", url, as_of, source, basis=basis, note="The cell is not a single length.")
    return with_markers(pack(U.ft_to_m(feet), "m", original, feet, "ft", url, as_of, source, basis=basis), notes)


def area_measure(text, url, as_of, source):
    original = clean(text)
    if blankish(original):
        return None
    raw, notes = peel_markers(original)
    m = re.match(r"^([\d,]+(?:\.\d+)?)\b", raw)
    if not m:
        return pack(None, "m2", original, None, "ft2", url, as_of, source, note="The cell is not a single area.")
    sq = Decimal(m.group(1).replace(",", ""))
    note = None
    if raw != m.group(1) and not re.fullmatch(r"[\d,]+(?:\.\d+)?", raw):
        note = "Extra words in the cell were not added into the number."
    return with_markers(pack(U.ft2_to_m2(sq), "m2", original, sq, "ft2", url, as_of, source, note=note), notes)


def lt_measure(text, url, as_of, source, basis):
    original = clean(text)
    if blankish(original):
        return None
    raw, notes = peel_markers(original)
    m = re.match(r"^([\d,]+(?:\.\d+)?)\b", raw)
    if not m:
        return pack(None, "t", original, None, "LT", url, as_of, source, basis=basis, note="The cell is not a single long-ton figure.")
    lt = Decimal(m.group(1).replace(",", ""))
    return with_markers(pack(U.lt_to_t(lt), "t", original, lt, "LT", url, as_of, source, basis=basis), notes)


def count_measure(text, url, as_of, source, unit, basis=None, note=None):
    original = clean(text)
    if blankish(original):
        return None
    raw, notes = peel_markers(original)
    m = re.fullmatch(r"([\d,]+)", raw)
    if not m:
        return pack(None, unit, original, None, unit, url, as_of, source, basis=basis, note=note or "The cell is not a single count.")
    n = int(m.group(1).replace(",", ""))
    return with_markers(pack(n, unit, original, n, unit, url, as_of, source, basis=basis, note=note), notes)


def text_measure(text, url, as_of, source, note=None, basis=None):
    raw = clean(text)
    if blankish(raw):
        return None
    return pack(raw, None, raw, None, None, url, as_of, source, basis=basis, note=note)


def range_measure(text, url, as_of, source):
    raw = clean(text)
    if blankish(raw):
        return None
    m = re.match(r"^([\d,]+(?:\.\d+)?)(?:\s*@\s*([\d.]+)\s*kts?)?", raw, re.I)
    if not m:
        return pack(None, "km", raw, None, "nm", url, as_of, source, basis="unstated_speed", speed_kn=None, note="The cell is not a single range.")
    nm = Decimal(m.group(1).replace(",", ""))
    speed = Decimal(m.group(2)) if m.group(2) else None
    basis = "at_stated_speed" if speed is not None else "unstated_speed"
    note = None if speed is not None else "The cell does not name the speed. UNOLS footnote 2 says range depends on speed."
    return pack(U.nm_to_km(nm), "km", raw, nm, "nm", url, as_of, source, basis=basis, speed_kn=U.as_number(speed) if speed is not None else None, note=note)


def tons_unstated(text, url, as_of, source):
    raw = clean(text)
    m = re.search(r"([\d,]+(?:\.\d+)?)\s*tons?", raw, re.I)
    if not m:
        return None
    n = Decimal(m.group(1).replace(",", ""))
    return pack(U.as_number(n), "tons", raw, n, "tons", url, as_of, source, note="The source says tons and does not say long tons or metric tonnes, so this is not converted.")


def fetch(url: str, timeout=60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    ctx = ssl.create_default_context()
    with urllib.request.urlopen(req, timeout=timeout, context=ctx) as resp:
        return resp.read()


def pdftotext_layout(pdf: Path, first=None, last=None) -> str:
    cmd = ["pdftotext", "-layout", "-enc", "UTF-8"]
    if first:
        cmd += ["-f", str(first), "-l", str(last or first)]
    cmd += [str(pdf), "-"]
    return subprocess.check_output(cmd, text=True, errors="replace")


def bbox_pages(pdf: Path):
    raw = subprocess.check_output(["pdftotext", "-bbox-layout", "-enc", "UTF-8", str(pdf), "-"], text=True, errors="replace")
    pat = re.compile(r'<word xMin="([\d.]+)" yMin="([\d.]+)" xMax="([\d.]+)" yMax="([\d.]+)">(.*?)</word>', re.S)
    pages = []
    for chunk in re.split(r"<page\b[^>]*>", raw)[1:]:
        words = []
        for x0, y0, x1, y1, text in pat.findall(chunk):
            t = clean(text)
            if t:
                words.append({"x": float(x0), "y": float(y0), "t": t})
        pages.append(words)
    return pages


def vs_columns(words):
    heads = [w for w in words if 60 < w["y"] < 102 and w["x"] > 170]
    heads.sort(key=lambda w: w["x"])
    cols = []
    for w in heads:
        if cols and w["x"] - cols[-1]["x"] < 36:
            cols[-1]["words"].append(w)
        else:
            cols.append({"x": w["x"], "words": [w]})
    ships = []
    for col in cols:
        name = " ".join(w["t"] for w in sorted(col["words"], key=lambda w: (w["y"], w["x"])))
        name = clean(name).rstrip(":")
        # Class labels sit in the header band and stick to the nearest ship name.
        name = re.sub(r"\b(Globals|Regional|Ocean/Intermediate|Coastal/Local)\b", "", name).strip()
        name = re.sub(r"\s+", " ", name)
        key = norm_name(name)
        if not name or key in VS_SKIP or key.startswith("page"):
            continue
        xs = [w["x"] for w in col["words"]]
        ships.append({"x": sum(xs) / len(xs), "header": name, "name": VS_ALIAS.get(key, name)})
    return ships


def column_text(words, col_x, y0, y1):
    bits = [w for w in words if y0 <= w["y"] <= y1 and abs(w["x"] - col_x) < 46 and w["x"] > 215]
    bits.sort(key=lambda w: (w["y"], w["x"]))
    return clean(" ".join(w["t"] for w in bits))


def vs_ship_fields(words, col_x):
    """Scalar rows from one VesselSpecs column. Equipment rows are not read."""
    url, as_of, src = VS_URL, "2015-08-18", "VS"
    rows = {
        "loa_m": (128, 142, lambda t: feet_measure(t, url, as_of, src, "length_overall")),
        "lwl_m": (143, 155, lambda t: feet_measure(t, url, as_of, src, "waterline")),
        "beam_m": (156, 168, lambda t: feet_measure(t, url, as_of, src, "beam")),
        "draft_amidships_m": (169, 181, lambda t: feet_measure(t, url, as_of, src, "amidships")),
        "hull_depth_m": (182, 194, lambda t: feet_measure(t, url, as_of, src, "amidships")),
        "freeboard_m": (412, 426, lambda t: feet_measure(t, url, as_of, src, "freeboard")),
        "side_rail_m": (400, 412, lambda t: feet_measure(t, url, as_of, src, "side_rail")),
        "lab_main_m2": (236, 250, lambda t: area_measure(t, url, as_of, src)),
        "lab_wet_m2": (251, 265, lambda t: area_measure(t, url, as_of, src)),
        "lab_additional_m2": (266, 286, lambda t: area_measure(t, url, as_of, src)),
        "lab_library_m2": (287, 308, lambda t: area_measure(t, url, as_of, src)),
        "science_storage_m2": (334, 348, lambda t: area_measure(t, url, as_of, src)),
        "aft_deck_m2": (370, 388, lambda t: area_measure(t, url, as_of, src)),
        "ctd_staging_hangar_m2": (388, 400, lambda t: area_measure(t, url, as_of, src)),
        "gross_tonnage_itc": (195, 210, lambda t: count_measure(t, url, as_of, src, None, note="Footnote 1: ITC is International Tonnage Convention.")),
        "displacement_t": (210, 224, lambda t: lt_measure(t, url, as_of, src, "full_load_long_tons")),
        "max_science_load_t": (426, 440, lambda t: lt_measure(t, url, as_of, src, "full_load_long_tons")),
        "speed_cruise_kn": (118, 132, lambda t: speed_cell(t, url, as_of, src, "cruise")),
        "speed_max_kn": (132, 145, lambda t: speed_cell(t, url, as_of, src, "max")),
        "endurance_days": (158, 172, lambda t: endurance_cell(t, url, as_of, src)),
        "van_locations_20ft": (438, 452, lambda t: count_measure(t, url, as_of, src, None)),
        "stern_ramp": (452, 468, lambda t: text_measure(t, url, as_of, src)),
        "removable_bulwarks": (468, 488, lambda t: text_measure(t, url, as_of, src, note="The sheet spells the row Removeable Bulwarks.")),
        "science_marine_tech_berths": (500, 514, lambda t: count_measure(t, url, as_of, src, None, note="Science and marine technicians are one count on this sheet.")),
        "mobility_impaired": (514, 528, lambda t: text_measure(t, url, as_of, src)),
        "crew_berths": (528, 541, lambda t: count_measure(t, url, as_of, src, None, basis="berths_section", note="Printed under Berths, so this is a berth count.")),
        "berthing_van": (541, 554, lambda t: text_measure(t, url, as_of, src)),
        "total_berths": (554, 570, lambda t: count_measure(t, url, as_of, src, None)),
        "fuel_capacity_l": (172, 184, lambda t: gallons(t, url, as_of, src, "L")),
        "fuel_consumption_l_per_day": (184, 200, lambda t: gallons(t, url, as_of, src, "L/day")),
        "bow_thruster_hp": (240, 270, lambda t: count_measure(t, url, as_of, src, "hp")),
        "urn_below_ices_209": (370, 390, lambda t: text_measure(t, url, as_of, src)),
        "dp_class": (436, 456, lambda t: text_measure(t, url, as_of, src, note="Dynamic Positioning Certification cell.")),
        "range_km": (145, 158, lambda t: range_measure(t, url, as_of, src)),
    }
    # Performance rows share y bands with the next page's layout. Only apply them
    # when this page actually has a Performance heading.
    perf = any(w["t"] == "Performance" and w["x"] < 80 for w in words)
    dims = any(w["t"] == "Dimensions" and w["x"] < 80 for w in words)
    out = {}
    if dims:
        for key in ("loa_m", "lwl_m", "beam_m", "draft_amidships_m", "hull_depth_m", "freeboard_m", "side_rail_m", "lab_main_m2", "lab_wet_m2", "lab_additional_m2", "lab_library_m2", "science_storage_m2", "aft_deck_m2", "ctd_staging_hangar_m2", "gross_tonnage_itc", "displacement_t", "max_science_load_t", "van_locations_20ft", "stern_ramp", "removable_bulwarks", "science_marine_tech_berths", "mobility_impaired", "crew_berths", "berthing_van", "total_berths"):
            y0, y1, fn = rows[key]
            cell = column_text(words, col_x, y0, y1)
            made = fn(cell) if cell else None
            if made:
                out[key] = made
        cold = column_text(words, col_x, 308, 334)
        made = cold_cell(cold, url, as_of, src)
        if made:
            out["lab_temperature_controlled_m2"] = made
        haz = column_text(words, col_x, 348, 362)
        area, vol = haz_cell(haz, url, as_of, src)
        if area:
            out["hazmat_storage_m2"] = area
        if vol:
            out["hazmat_storage_m3"] = vol
    if perf:
        for key in ("speed_cruise_kn", "speed_max_kn", "range_km", "endurance_days", "fuel_capacity_l", "fuel_consumption_l_per_day", "bow_thruster_hp", "urn_below_ices_209", "dp_class"):
            y0, y1, fn = rows[key]
            cell = column_text(words, col_x, y0, y1)
            made = fn(cell) if cell else None
            if made:
                out[key] = made
        bow = column_text(words, col_x, 205, 236)
        if bow and not blankish(bow):
            out["bow_thruster_type"] = text_measure(bow.replace(" o ", " degree ").replace("o azimuthing", "degree azimuthing"), url, as_of, src, note="A superscript o after 360 is read as degrees.")
        prop = column_text(words, col_x, 280, 340)
        if prop and not blankish(prop):
            out["propulsion_type"] = text_measure(prop, url, as_of, src)
        hp = column_text(words, col_x, 345, 370)
        if hp and not blankish(hp):
            out["propulsion_hp"] = propulsion_hp(hp, url, as_of, src)
        ice = column_text(words, col_x, 398, 432)
        if ice and not blankish(ice):
            out["ice_class"] = text_measure(ice, url, as_of, src)
        lim = column_text(words, col_x, 158, 172)
        if lim and "limited" in lim.lower():
            out["endurance_limited_by"] = text_measure(lim, url, as_of, src)
    for key, obj in list(out.items()):
        if obj.get("value") is None and obj.get("components") is None and (not obj.get("published") or blankish(obj["published"].get("text") or "")):
            out.pop(key)
    return out


def speed_cell(text, url, as_of, source, basis):
    raw = clean(text)
    if blankish(raw):
        return None
    if re.search(r"\d\s*-\s*\d", raw):
        return pack(None, "kn", raw, None, "kn", url, as_of, source, basis=basis, note="The cell prints a range of speeds, not one speed.")
    return kn_simple(raw, url, as_of, source, basis)


def kn_simple(text, url, as_of, source, basis):
    raw = clean(text)
    n = num(raw.replace(",", ""))
    if n is None:
        m = re.match(r"^([\d.]+)", raw)
        n = Decimal(m.group(1)) if m else None
    if n is None:
        return None
    return pack(U.as_number(n), "kn", raw, n, "kn", url, as_of, source, basis=basis)


def gallons(text, url, as_of, source, unit):
    raw = clean(text)
    m = re.match(r"^([\d,]+)", raw)
    if not m:
        return None
    gal = Decimal(m.group(1).replace(",", ""))
    return pack(U.us_gal_to_l(gal), unit, raw, gal, "US gal" if unit == "L" else "US gal/day", url, as_of, source, note="Treated as US gallons. The sheet says gallons and does not say imperial.")


def endurance_cell(text, url, as_of, source):
    raw = clean(text)
    m = re.match(r"^(\d+)", raw)
    if not m:
        return None
    note = "The cell also names a limit." if "limited" in raw.lower() else None
    return pack(int(m.group(1)), "day", raw, int(m.group(1)), "day", url, as_of, source, note=note)


def propulsion_hp(text, url, as_of, source):
    raw = clean(text)
    if re.search(r"\bx\b|/", raw, re.I) or re.search(r"\d\s*x\s*\d", raw, re.I):
        return pack(None, "hp", raw, None, "hp", url, as_of, source, note="More than one figure. They are not multiplied.")
    return count_measure(raw, url, as_of, source, "hp")


def cold_cell(text, url, as_of, source):
    raw = clean(text)
    if blankish(raw):
        return None
    parts = re.findall(r"(\d[\d,]*)\s*\((fridge|freezer)\)", raw, re.I)
    if not parts:
        return area_measure(raw, url, as_of, source)
    comps = []
    for n, kind in parts:
        sq = Decimal(n.replace(",", ""))
        comps.append({"value": U.ft2_to_m2(sq), "unit": "m2", "published": {"text": n + " (" + kind.lower() + ")", "number": U.as_number(sq), "unit": "ft2"}, "note": kind.lower()})
    return pack(None, "m2", raw, None, "ft2", url, as_of, source, basis="fridge_and_freezer_not_summed", components=comps, note="The sheet prints separate areas and does not print a total. They are not added together.")


def haz_cell(text, url, as_of, source):
    raw = clean(text)
    if blankish(raw):
        return None, None
    area = area_measure(raw, url, as_of, source)
    vol = None
    m = re.search(r"\((\d[\d,]*)\s*ft3\)", raw.replace(" ", ""), re.I)
    if not m:
        m = re.search(r"\((\d[\d,]*)\s*ft\s*3\)", raw, re.I)
    if m:
        cu = Decimal(m.group(1).replace(",", ""))
        vol = pack(U.ft3_to_m3(cu), "m3", raw, cu, "ft3", url, as_of, source, note="Volume from the same cell as the area.")
        if area:
            area["note"] = "The same cell also states a cubic-foot volume, stored as hazmat_storage_m3."
    return area, vol


def parse_vesselspecs(pdf: Path):
    pages = bbox_pages(pdf)
    found = {}
    for words in pages:
        # A physical page is either dimensions or performance, not both.
        # The PDF repeats the ship headers on each page of a group.
        for ship in vs_columns(words):
            fields = vs_ship_fields(words, ship["x"])
            if not fields:
                continue
            slot = found.setdefault(ship["name"], {"header": ship["header"], "fields": {}})
            slot["fields"].update(fields)
    return found


SP_ALIAS = {
    "T.G. THOMPSON": "Thomas G. Thompson",
    "R. REVELLE": "Roger Revelle",
    "R. SPROUL": "Robert Gordon Sproul",
    "EWING": "Maurice Ewing",
}
# Character columns on the 5 July 2002 page, from the header line.
SP_COLS = (("loa_m", 28), ("draft_m", 34), ("science_berths", 47), ("range_km", 55), ("endurance_days", 66), ("speed_kn", 77), ("lab_space_m2", 86), ("work_deck_m2", 97))


def parse_specs_pdf(pdf: Path):
    text = pdftotext_layout(pdf)
    rows = {}
    url, as_of, src = SP_URL, "2002-07-05", "SP"
    for raw_line in text.splitlines():
        if not re.search(r"\d", raw_line):
            continue
        name = clean(raw_line[:23])
        if not name or name.upper().startswith("ARRV") or "LOA" in name or "BERTH" in name:
            continue
        nums = [(m.start(), m.group()) for m in re.finditer(r"\d[\d.\-]*", raw_line)]
        picked = {}
        for start, token in nums:
            if start < 23:
                continue
            field, col = min(SP_COLS, key=lambda item: abs(item[1] - start))
            if abs(col - start) <= 8 and field not in picked:
                picked[field] = token
        fields = {}
        if "loa_m" in picked:
            fields["loa_m"] = feet_measure(picked["loa_m"], url, as_of, src, "length_overall")
        if "draft_m" in picked:
            fields["draft_m"] = feet_measure(picked["draft_m"], url, as_of, src, "unstated")
        if "science_berths" in picked:
            fields["science_berths"] = count_measure(picked["science_berths"], url, as_of, src, None)
        if "range_km" in picked:
            fields["range_km"] = range_measure(picked["range_km"], url, as_of, src)
        if "endurance_days" in picked:
            fields["endurance_days"] = count_measure(picked["endurance_days"], url, as_of, src, "day")
        if "speed_kn" in picked and "-" not in picked["speed_kn"]:
            fields["speed_kn"] = kn_simple(picked["speed_kn"], url, as_of, src, "unlabeled")
        elif "speed_kn" in picked:
            fields["speed_kn"] = pack(None, "kn", picked["speed_kn"], None, "kn", url, as_of, src, basis="unlabeled", note="The page prints a range of speeds, not one speed.")
        if "lab_space_m2" in picked:
            fields["lab_space_m2"] = area_measure(picked["lab_space_m2"], url, as_of, src)
        if "work_deck_m2" in picked:
            fields["work_deck_m2"] = area_measure(picked["work_deck_m2"], url, as_of, src)
        if fields:
            rows[SP_ALIAS.get(name, name)] = fields
    return rows


def parse_cruise_html(page: str):
    table = re.search(r"<table[\s\S]*?</table>", page, re.I)
    if not table:
        return []
    out = []
    for row in re.findall(r"<tr[\s\S]*?</tr>", table.group(0), re.I):
        cells = re.findall(r"<t[dh][^>]*>([\s\S]*?)</t[dh]>", row, re.I)
        texts = [clean(re.sub(r"<[^>]+>", " ", c)) for c in cells]
        if len(texts) < 4 or not re.fullmatch(r"\d+", texts[-1] or ""):
            continue
        out.append({"institution": texts[0], "ship": texts[1], "owner": texts[2], "length_ft": texts[3]})
    return out


def parse_noaa_page(page: str, url: str):
    fields = {}
    pairs = re.findall(r'class="field__item__spec label">([^<]+)</span>\s*<span([^>]*)>([\s\S]*?)</span>', page)
    for label, attrs, body in pairs:
        label = clean(label).rstrip(":")
        content = clean(re.sub(r"<[^>]+>", " ", body))
        attr_n = re.search(r'content="([^"]+)"', attrs)
        if label in {"Commanding Officer", "Homeport Phone Number", "Facebook", "Ship's Email Address", "Additional Specs"}:
            continue
        if label == "Type of Ship" and content:
            fields["ship_type"] = text_measure(content, url, FETCHED, "NP")
        elif label == "Hull Number" and content:
            fields["hull_number"] = text_measure(content, url, FETCHED, "NP")
        elif label == "Length":
            feet = attr_n.group(1) if attr_n else content
            fields["length_m"] = feet_measure(feet, url, FETCHED, "NP", "unlabeled_length")
        elif label == "Range":
            raw = attr_n.group(1) if attr_n else content
            fields["range_km"] = range_measure(raw, url, FETCHED, "NP")
        elif label == "Endurance":
            raw = attr_n.group(1) if attr_n else content
            fields["endurance_days"] = count_measure(str(int(Decimal(raw))) if num(raw) is not None else raw, url, FETCHED, "NP", "day")
        elif label == "Speed":
            raw = attr_n.group(1) if attr_n else content
            fields["speed_kn"] = kn_simple(raw, url, FETCHED, "NP", "unlabeled")
        elif label == "Homeport" and content:
            fields["home_port"] = text_measure(content, url, FETCHED, "NP")
    return fields


def parse_scsshore(page: str, url: str):
    rows = {}
    for tr in re.findall(r"<tr[\s\S]*?</tr>", page, re.I):
        cells = [clean(re.sub(r"<[^>]+>", " ", c)) for c in re.findall(r"<t[dh][^>]*>([\s\S]*?)</t[dh]>", tr, re.I)]
        if len(cells) >= 2:
            rows[cells[0]] = cells[1]
    fields = {}
    def take_ft(label, field, basis):
        if rows.get(label):
            fields[field] = feet_measure(rows[label], url, FETCHED, "NS", basis)
    take_ft("LOA Feet", "loa_m", "length_overall")
    take_ft("Beam Feet", "beam_m", "beam")
    take_ft("Draft Feet", "draft_m", "unstated")
    if rows.get("Displacement Tons"):
        fields["displacement_tons"] = tons_unstated(rows["Displacement Tons"] + " tons", url, FETCHED, "NS")
    if rows.get("Cruising Speed Knots"):
        fields["speed_cruise_kn"] = kn_simple(rows["Cruising Speed Knots"], url, FETCHED, "NS", "cruise")
    if rows.get("Range NM"):
        fields["range_km"] = range_measure(rows["Range NM"], url, FETCHED, "NS")
    if rows.get("Endurance Days"):
        fields["endurance_days"] = count_measure(rows["Endurance Days"], url, FETCHED, "NS", "day")
    mapping = {
        "Commissioned Officers": "officers_commissioned",
        "Licensed Deck Officers": "officers_licensed_deck",
        "Licensed Engineers": "engineers_licensed",
        "Crew": "crew_count",
        "Scientists": "scientists_max",
    }
    for label, field in mapping.items():
        if rows.get(label):
            fields[field] = count_measure(rows[label], url, FETCHED, "NS", None)
    if rows.get("Call Letters"):
        fields["call_sign"] = text_measure(rows["Call Letters"], url, FETCHED, "NS")
    if rows.get("Hull Number"):
        fields["hull_number"] = text_measure(rows["Hull Number"], url, FETCHED, "NS")
    if rows.get("Home Port"):
        fields["home_port"] = text_measure(rows["Home Port"], url, FETCHED, "NS")
    if rows.get("Op Area"):
        fields["area_of_operations"] = text_measure(rows["Op Area"], url, FETCHED, "NS")
    return fields


def parse_flier_text(text: str, url: str, as_of: str):
    """Same-line values from a NOAA characteristics sheet. A wrapped or cut-off line is skipped."""
    fields = {}
    src = "NF"
    flat = clean(text)
    def grab(pattern):
        m = re.search(pattern, flat, re.I)
        return m.group(1) if m else None
    loa = grab(r"Length \(LOA[^0-9]{0,24}(\d+(?:\.\d+)?)")
    if loa:
        fields["loa_m"] = feet_measure(loa, url, as_of, src, "length_overall")
    br = grab(r"Breadth[^0-9]{0,24}(\d+(?:\.\d+)?)")
    if br:
        fields["beam_m"] = feet_measure(br, url, as_of, src, "moulded_breadth")
    dr = grab(r"Draft, Maximum[^0-9]{0,16}(\d+(?:\.\d+)?)")
    if dr:
        fields["draft_max_m"] = feet_measure(dr, url, as_of, src, "maximum")
    depth = grab(r"Depth to Main[^0-9]{0,24}(\d+(?:\.\d+)?)")
    if depth:
        fields["depth_to_main_deck_m"] = feet_measure(depth, url, as_of, src, "to_main_deck")
    disp = grab(r"Displacement:\s*([\d,]+)\s*tons")
    if disp:
        fields["displacement_tons"] = tons_unstated(disp + " tons", url, as_of, src)
    emer = grab(r"Emergency Speed[^0-9]{0,16}(\d+(?:\.\d+)?)")
    if emer:
        fields["speed_emergency_kn"] = kn_simple(emer, url, as_of, src, "emergency")
    cruise = grab(r"Cruising Speed[^0-9]{0,16}(\d+(?:\.\d+)?)")
    if cruise:
        fields["speed_cruise_kn"] = kn_simple(cruise, url, as_of, src, "cruise")
    rng = grab(r"Range \(nm\):\s*([\d,]+)")
    if rng:
        fields["range_km"] = range_measure(rng, url, as_of, src)
    end = grab(r"Endurance \(days\):\s*(\d+)")
    if end:
        fields["endurance_days"] = count_measure(end, url, as_of, src, "day")
    con = grab(r"Endurance Constraint:\s*([A-Za-z][A-Za-z ]{1,20})")
    if con and not con.endswith(" ") and "compliment" not in con.lower():
        fields["endurance_limited_by"] = text_measure(con.strip(), url, as_of, src)
    crew = grab(r"Total Crew\s+(\d+)")
    if crew:
        fields["crew_count"] = count_measure(crew, url, as_of, src, None)
    sci = grab(r"Scientists\s+(\d+)")
    if sci:
        fields["scientists_max"] = count_measure(sci, url, as_of, src, None)
    berth = grab(r"Total Berths:\s*(\d+)")
    if berth:
        fields["total_berths"] = count_measure(berth, url, as_of, src, None)
    return fields


def flier_as_of(text: str) -> str:
    m = re.search(r"Updated\s+(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if m:
        return f"{int(m.group(3)):04d}-{int(m.group(1)):02d}-{int(m.group(2)):02d}"
    m = re.search(r"(\d{1,2})([A-Z]{3})(\d{4})", text)
    return FETCHED


def whoi_specs(text: str, url: str):
    """WHOI specification pages use 'Label:' lines. Fetched pages print no as-of date."""
    lines = [clean(l) for l in re.sub(r"<[^>]+>", "\n", text).splitlines()]
    lines = [l for l in lines if l]
    blob = "\n".join(lines)
    fields = {}
    src = "OP"
    m = re.search(r"Overall \(LOA\):\s*([\d.]+)\s*ft", blob)
    if m:
        fields["loa_m"] = feet_measure(m.group(1), url, FETCHED, src, "length_overall")
    elif re.search(r"Length:\s*([\d.]+)\s*ft", blob):
        m = re.search(r"Length:\s*([\d.]+)\s*ft", blob)
        fields["length_m"] = feet_measure(m.group(1), url, FETCHED, src, "unlabeled_length")
    m = re.search(r"Waterline \(LWL\):\s*([\d.]+)\s*ft", blob)
    if m:
        fields["lwl_m"] = feet_measure(m.group(1), url, FETCHED, src, "waterline")
    m = re.search(r"Beam:\s*([\d.]+)\s*ft", blob)
    if m:
        fields["beam_m"] = feet_measure(m.group(1), url, FETCHED, src, "beam")
    m = re.search(r"Draft:\s*([\d.]+)\s*(?:ft|feet)", blob)
    if m:
        fields["draft_m"] = feet_measure(m.group(1), url, FETCHED, src, "unstated")
    m = re.search(r"Displacement:\s*([\d,]+)\s*LT", blob)
    if m:
        fields["displacement_t"] = lt_measure(m.group(1), url, FETCHED, src, "full_load_long_tons")
    m = re.search(r"Speed:\s*([\d.]+)\s*kts\.\s*\(sustained\)", blob)
    if m:
        fields["speed_cruise_kn"] = kn_simple(m.group(1), url, FETCHED, src, "sustained")
        fields["speed_cruise_kn"]["note"] = "The page says sustained, not cruising."
    m = re.search(r"Speed:\s*([\d.]+)\s*kts\.\s*cruising", blob)
    if m:
        fields["speed_cruise_kn"] = kn_simple(m.group(1), url, FETCHED, src, "cruise")
    m = re.search(r"Range:\s*([\d,]+)\s*nm", blob, re.I)
    if m:
        fields["range_km"] = range_measure(m.group(1), url, FETCHED, src)
    m = re.search(r"Endurance:\s*(\d+)\s*days", blob)
    if m:
        fields["endurance_days"] = count_measure(m.group(1), url, FETCHED, src, "day")
    m = re.search(r"Fuel Capacity:\s*([\d,]+)\s*gal", blob)
    if m:
        fields["fuel_capacity_l"] = gallons(m.group(1), url, FETCHED, src, "L")
    m = re.search(r"Crew berths:\s*(\d+)", blob)
    if m:
        fields["crew_berths"] = count_measure(m.group(1), url, FETCHED, src, None, basis="berths_section")
    m = re.search(r"Science berths:\s*(\d+)\s*$", blob, re.M)
    if m:
        fields["science_berths"] = count_measure(m.group(1), url, FETCHED, src, None)
    alvin = re.findall(r"Science berths \(([^)]+)\):\s*(\d+)", blob)
    if len(alvin) >= 2:
        text_v = "; ".join(n + " (" + label + ")" for label, n in alvin)
        fields["science_berths"] = pack(None, None, text_v, None, "berth", url, FETCHED, src, note="The page gives two science-berth figures and does not say which one to store as the single count.")
    m = re.search(r"Portable Van Space:\s*up to (\w+) 20 ft", blob)
    words = {"four": 4, "six": 6, "two": 2, "three": 3, "five": 5}
    if m and m.group(1).lower() in words:
        n = words[m.group(1).lower()]
        fields["van_locations_20ft"] = pack(n, None, "up to " + m.group(1) + " 20 ft vans", n, "location", url, FETCHED, src, note="The page says up to this many.")
    m = re.search(r"Delivered:\s*(\d{4})", blob)
    if m:
        fields["delivered"] = text_measure(m.group(1), url, FETCHED, src)
    m = re.search(r"Propulsion:\s*(.+)", blob)
    if m:
        fields["propulsion_type"] = text_measure(m.group(1), url, FETCHED, src)
    return fields


def thompson_specs(text: str, url: str):
    blob = clean(re.sub(r"<[^>]+>", " ", text))
    m = re.search(r"(\d+(?:\.\d+)?) ft in length, (\d+(?:\.\d+)?) ft\.? beam, and at full load has a (\d+(?:\.\d+)?) foot draft\. The normal cruising speed is (\d+(?:\.\d+)?) knots", blob)
    if not m:
        return {}
    m2 = re.search(r"complement of (\d+) officers and crew, \d+ marine technicians, and berthing for up to (\d+) scientists", blob)
    fields = {
        "length_m": feet_measure(m.group(1), url, FETCHED, "OP", "unlabeled_length"),
        "beam_m": feet_measure(m.group(2), url, FETCHED, "OP", "beam"),
        "draft_m": feet_measure(m.group(3), url, FETCHED, "OP", "full_load"),
        "speed_cruise_kn": kn_simple(m.group(4), url, FETCHED, "OP", "cruise"),
    }
    if m2:
        fields["crew_count"] = count_measure(m2.group(1), url, FETCHED, "OP", None, note="The page says officers and crew.")
        fields["science_berths"] = pack(int(m2.group(2)), None, "up to " + m2.group(2), int(m2.group(2)), "berth", url, FETCHED, "OP", note="The page says berthing for up to this many scientists.")
    return fields


def resolve_name(vessels, name, operator=None, hull=None):
    """Unique normalized name, or name plus operator, or a unique hull. Never a shared name alone."""
    by_name = defaultdict(list)
    by_hull = defaultdict(list)
    for v in vessels:
        by_name[norm_name(v.get("name") or "")].append(v)
        if v.get("hull"):
            by_hull[str(v["hull"]).upper().replace(" ", "")].append(v)
    if hull:
        hits = by_hull.get(hull.upper().replace(" ", ""), [])
        if len(hits) == 1:
            return hits[0]["id"], "hull"
        if len(hits) > 1:
            return None, "hull matches more than one record"
    hits = by_name.get(norm_name(name), [])
    if len(hits) == 1:
        return hits[0]["id"], "name"
    if len(hits) > 1 and operator:
        picked = [v for v in hits if R.same_org(operator, v.get("operator") or "") or R.same_org(operator, v.get("owner") or "")]
        if len(picked) == 1:
            return picked[0]["id"], "name+operator"
        return None, "ambiguous name " + ", ".join(v["id"] for v in hits)
    if len(hits) > 1:
        return None, "ambiguous name " + ", ".join(v["id"] for v in hits)
    return None, "no registry name"


def same_value(a, b, unit=None) -> bool:
    """True when two stored numbers are the same after the schema's rounding step."""
    if a is None or b is None:
        return a is b
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        step = {
            "m": 0.001, "m2": 0.01, "m3": 0.01, "t": 0.01, "km": 0.001, "kn": 0.1,
        }.get(unit, 0)
        return abs(float(a) - float(b)) <= step
    return str(a).strip().lower() == str(b).strip().lower()


def public_copy(obj):
    out = {}
    for k, v in obj.items():
        if k.startswith("_"):
            continue
        out[k] = v
    return out


def merge_fields(candidates):
    """candidates: list of (field, obj). Returns fields, conflicts."""
    grouped = defaultdict(list)
    for field, obj in candidates:
        grouped[field].append(obj)
    fields = {}
    conflicts = []
    for field, objs in grouped.items():
        objs.sort(key=lambda o: o["_rank"])
        winner = objs[0]
        fields[field] = winner
        for other in objs[1:]:
            if same_value(winner.get("value"), other.get("value"), winner.get("unit")) and (winner.get("value") is not None or winner.get("published", {}).get("text") == other.get("published", {}).get("text")):
                continue
            conflicts.append((field, winner, other, False))
    # An unlabeled length that matches LOA is not stored twice.
    loa = fields.get("loa_m")
    length = fields.get("length_m")
    if loa and length and loa.get("value") is not None and same_value(loa.get("value"), length.get("value"), "m"):
        fields.pop("length_m", None)
    elif loa and length and loa.get("value") is not None and length.get("value") is not None and not same_value(loa.get("value"), length.get("value"), "m"):
        conflicts.append(("loa_m", loa, length, True))
    return fields, conflicts


def r2r_fields(row):
    url = R2R_PAGE + urllib.parse.quote(str(row.get("id") or ""), safe="")
    fields = {}
    if row.get("length") not in (None, ""):
        try:
            n = Decimal(str(row["length"]).strip())
        except Exception:
            n = None
        if n is not None:
            fields["length_m"] = pack(U.as_number(U.round_half_away(n, 3)), "m", str(row["length"]), n, "m", url, FETCHED, "R2", basis="r2r_length", note="R2R calls this Length, not LOA. The catalogue figure is already in metres.")
    if row.get("max_draft") not in (None, ""):
        try:
            n = Decimal(str(row["max_draft"]).strip())
        except Exception:
            n = None
        if n is not None:
            fields["draft_max_m"] = pack(U.as_number(U.round_half_away(n, 3)), "m", str(row["max_draft"]), n, "m", url, FETCHED, "R2", basis="maximum", note="R2R max draft, already in metres.")
    if row.get("max_speed") not in (None, ""):
        kn = U.ms_to_kn(Decimal(str(row["max_speed"]).strip()))
        if kn is not None:
            fields["speed_max_kn"] = pack(kn, "kn", str(row["max_speed"]) + " m/s", Decimal(str(row["max_speed"]).strip()), "m/s", url, FETCHED, "R2", basis="max", note="Converted from metres per second. 1 knot = 1852/3600 m/s.")
    return fields


def build(write: bool):
    vessels = json.loads((ROOT / "data/vessels.json").read_text(encoding="utf-8").replace(":NaN", ":null"))
    by_id = {v["id"]: v for v in vessels}
    unmatched = []
    per = defaultdict(list)  # vid -> [(field, obj)]

    def add(vid, fields, why=""):
        if not vid:
            return
        for k, obj in fields.items():
            if obj:
                per[vid].append((k, obj))

    # VesselSpecs
    vs_pdf = CACHE / "VesselSpecs_18Aug15.pdf"
    if not vs_pdf.exists():
        vs_pdf.parent.mkdir(parents=True, exist_ok=True)
        vs_pdf.write_bytes(fetch(VS_URL))
    for name, slot in parse_vesselspecs(vs_pdf).items():
        vid, how = resolve_name(vessels, name)
        if not vid:
            unmatched.append({"source": "VesselSpecs", "name": name, "header": slot["header"], "reason": how})
            continue
        add(vid, slot["fields"])

    sp_pdf = CACHE / "specs.pdf"
    if not sp_pdf.exists():
        sp_pdf.write_bytes(fetch(SP_URL))
    for name, fields in parse_specs_pdf(sp_pdf).items():
        vid, how = resolve_name(vessels, name.title() if name.isupper() else name)
        if not vid:
            # the regex keeps the printed capitals; try the alias table and a direct norm
            vid, how = resolve_name(vessels, name)
        if not vid:
            unmatched.append({"source": "specs.pdf", "name": name, "reason": how})
            continue
        add(vid, fields)

    cp_path = CACHE / "cruise.html"
    if not cp_path.exists():
        cp_path.write_bytes(fetch(CP_URL))
    for row in parse_cruise_html(cp_path.read_text(encoding="utf-8", errors="replace")):
        vid, how = resolve_name(vessels, row["ship"], operator=row["institution"])
        if not vid:
            unmatched.append({"source": "cruise planning", "name": row["ship"], "reason": how})
            continue
        add(vid, {"loa_m": feet_measure(row["length_ft"], CP_URL, FETCHED, "CP", "cruise_planning_length")})

    for vid, (name, hull, slug, flier) in NOAA.items():
        page_url = "https://www.omao.noaa.gov/marine-operations/ships/" + slug
        page_path = CACHE / "noaa" / (slug + ".html")
        if not page_path.exists():
            page_path.parent.mkdir(parents=True, exist_ok=True)
            page_path.write_bytes(fetch(page_url))
        page_fields = parse_noaa_page(page_path.read_text(encoding="utf-8", errors="replace"), page_url)
        got_hull = (page_fields.get("hull_number") or {}).get("value")
        if got_hull and str(got_hull).upper() != hull:
            unmatched.append({"source": "OMAO page", "name": name, "reason": "page hull " + str(got_hull) + " != " + hull})
        else:
            resolved, how = resolve_name(vessels, name, hull=hull)
            if resolved != vid:
                unmatched.append({"source": "OMAO page", "name": name, "reason": how})
            else:
                add(vid, page_fields)
        stats_url = "https://scsshore.noaa.gov/FSDB/ShipStats?shipName=" + urllib.parse.quote(name)
        stats_path = CACHE / "noaa" / (name.replace(" ", "_") + ".stats.html")
        if not stats_path.exists():
            stats_path.write_bytes(fetch(stats_url))
        stats = parse_scsshore(stats_path.read_text(encoding="utf-8", errors="replace"), stats_url)
        if (stats.get("hull_number") or {}).get("value") not in (None, hull):
            unmatched.append({"source": "SCSShore", "name": name, "reason": "hull " + str(stats["hull_number"]["value"])})
        else:
            add(vid, stats)
        if flier:
            pdf_path = CACHE / "fliers" / (slug + ".pdf")
            if not pdf_path.exists():
                pdf_path.parent.mkdir(parents=True, exist_ok=True)
                pdf_path.write_bytes(fetch(flier))
            text = pdftotext_layout(pdf_path, 1, 2)
            add(vid, parse_flier_text(text, flier, flier_as_of(text)))

    # Operator pages read on 4 December 2026. A page is used only when the parser matches its wording.
    op_pages = [
        ("MV-0690", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", whoi_specs),
        ("MV-0112", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", whoi_specs),
        ("MV-1063", "https://www.ocean.washington.edu/story/RV_Thomas_G_Thompson", thompson_specs),
    ]
    for vid, url, parser in op_pages:
        path = CACHE / "ops" / (vid + ".html")
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            try:
                path.write_bytes(fetch(url))
            except Exception as exc:
                unmatched.append({"source": "operator", "name": by_id[vid]["name"], "reason": type(exc).__name__})
                continue
        fields = parser(path.read_text(encoding="utf-8", errors="replace"), url)
        if not fields:
            unmatched.append({"source": "operator", "name": by_id[vid]["name"], "reason": "page did not match the spec pattern"})
        add(vid, fields)

    # R2R for ships not already holding that field. Join uses the existing R2R rules.
    r2r_path = CACHE / "r2r-vessel.json"
    if not r2r_path.exists():
        r2r_path.write_bytes(fetch(R.R2R_URL))
    payload = json.loads(r2r_path.read_text(encoding="utf-8"))
    rows = payload["data"] if isinstance(payload, dict) else payload
    _by, imo_i, mmsi_i, cs_i, names = R.index_vessels(vessels)
    for row in rows:
        vid, reasons, note = R.join_one(row, _by, imo_i, mmsi_i, cs_i, names)
        r2r_name = row.get("name") or row.get("id")
        if not vid:
            unmatched.append({"source": "R2R", "name": r2r_name, "reason": note or "not joined"})
            continue
        # An IMO can survive a rebuild and a rename. Do not copy dimensions across different names.
        if not (R.tokens(r2r_name) & R.tokens(by_id[vid].get("name") or "")):
            unmatched.append({
                "source": "R2R",
                "name": r2r_name,
                "reason": "Joined " + vid + " " + plain(str(by_id[vid].get("name"))) + " by " + ",".join(reasons) + ", but the names do not share a word, so the dimensions were not copied.",
            })
            continue
        add(vid, r2r_fields(row))

    records = {}
    conflict_rows = []
    for vid, cand in per.items():
        fields, conflicts = merge_fields(cand)
        # Drop unlabeled length when it repeats LOA. Already done in merge.
        full = {k: None for k in FIELD_ORDER}
        sources = {}
        for k, obj in fields.items():
            if k not in full:
                continue
            sources[k] = obj.get("_source")
            full[k] = public_copy(obj)
        if not any(v is not None for v in full.values()):
            continue
        records[vid] = {"name": plain(by_id[vid].get("name")), "fields": full}
        for field, winner, other, both_kept in conflicts:
            if both_kept:
                reason = "Unlabeled length and LOA differ by more than 0.001 m. Both are kept on their own fields. They were not averaged."
            else:
                reason = RANK_WHY.get(winner.get("_source"), "Preferred source kept.") + " The other value was not stored."
            conflict_rows.append({
                "vessel_id": vid,
                "name": plain(by_id[vid].get("name")),
                "field": field,
                "kind": "disagreement",
                "kept_source": winner.get("_source"),
                "kept_value": winner.get("value"),
                "kept_published": (winner.get("published") or {}).get("text"),
                "kept_url": winner.get("source_url"),
                "kept_as_of": winner.get("as_of"),
                "other_source": other.get("_source"),
                "other_value": other.get("value"),
                "other_published": (other.get("published") or {}).get("text"),
                "other_url": other.get("source_url"),
                "other_as_of": other.get("as_of"),
                "reason": reason,
            })
        loa = full.get("loa_m") or full.get("length_m")
        directory = by_id[vid].get("len")
        if loa and loa.get("value") is not None and directory not in (None, ""):
            try:
                diff = abs(float(loa["value"]) - float(directory))
            except (TypeError, ValueError):
                diff = None
            if diff is not None and diff > 0.2:
                conflict_rows.append({
                    "vessel_id": vid,
                    "name": plain(by_id[vid].get("name")),
                    "field": "loa_m" if full.get("loa_m") else "length_m",
                    "kind": "directory_len",
                    "kept_source": sources.get("loa_m") or sources.get("length_m"),
                    "kept_value": loa.get("value"),
                    "kept_published": (loa.get("published") or {}).get("text"),
                    "kept_url": loa.get("source_url"),
                    "kept_as_of": loa.get("as_of"),
                    "other_source": "vessels.json len",
                    "other_value": directory,
                    "other_published": str(directory) + " m",
                    "other_url": None,
                    "other_as_of": None,
                    "reason": "Directory len was left unchanged. The difference is larger than 0.2 m.",
                })

    histogram = defaultdict(int)
    field_counts = {k: 0 for k in FIELD_ORDER}
    for vid in by_id:
        n = 0
        rec = records.get(vid)
        if rec:
            for k, v in rec["fields"].items():
                if v is not None:
                    n += 1
                    field_counts[k] += 1
        histogram[str(n)] += 1
    covered = set(records)
    def fleet_block(ids):
        missing = [i for i in ids if i not in covered]
        return {"ships": len(ids), "with_any_spec": len(ids) - len(missing), "missing": [{"id": i, "name": plain(by_id[i].get("name"))} for i in missing]}
    fleets = json.loads((ROOT / "data/fleet_memberships.json").read_text(encoding="utf-8"))
    unols_ids = [i for i, tags in fleets["vessels"].items() if "unols" in tags]
    noaa_ids = list(NOAA)
    not_covered = []
    for v in vessels:
        if v["id"] in covered:
            continue
        not_covered.append({
            "id": v["id"],
            "name": plain(v.get("name")),
            "country": plain(v.get("country")),
            "operator": plain(v.get("operator")),
            "reason": "No value in the UNOLS sheets, the cruise planning table, an OMAO ship page, SCSShore, a fetched operator spec page, or a joined R2R vessel profile.",
        })
    doc = {
        "schema": "rv-vessel-specs/2026-12",
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "extracted": FETCHED,
        "note": "Sourced specifications. A null field means none of the checked sources published it for that ship. Ships with no published value are omitted here and listed in data/review/specs_coverage.json. This file does not change data/vessels.json. Personnel names, phone numbers, and email addresses from NOAA pages are not stored.",
        "vessels": {vid: records[vid] for vid in sorted(records)},
    }
    conflicts = {
        "schema": "rv-vessel-specs-conflicts/2026-12",
        "extracted": FETCHED,
        "note": "Places where two checked sources disagree, or where a sourced length differs from data/vessels.json len by more than 0.2 m. The directory value was not changed. These rows are not copied into timeline_conflicts.json.",
        "conflicts": conflict_rows,
    }
    coverage = {
        "schema": "rv-vessel-specs-coverage/2026-12",
        "extracted": FETCHED,
        "directory_ships": len(vessels),
        "with_any_spec": len(records),
        "histogram_fields_filled": {k: histogram[k] for k in sorted(histogram, key=lambda s: int(s))},
        "field_counts": field_counts,
        "fleets": {"unols_current": fleet_block(unols_ids), "noaa_current": fleet_block(noaa_ids)},
        "operator_pages_without_specs": [
            {"id": "MV-0812", "name": "Point Sur", "url": "https://lumcon.edu/vessels/rv-pt-sur/", "note": "The page says a specification sheet is available from the vessel operations office and does not print the numbers."},
            {"id": "MV-0913", "name": "Sally Ride", "url": "https://scripps.ucsd.edu/ships/sally-ride", "note": "The public ship page that was fetched does not print a length or a specification table. A specs URL under that site returned 404."},
            {"id": "MV-0398", "name": "Healy", "url": "https://www.pacificarea.uscg.mil/Our-Organization/Cutters/CGC-Healy/", "note": "The Coast Guard page returned 403. No specification numbers were taken from it."},
            {"id": "MV-0988", "name": "Sikuliaq", "url": "https://www.sikuliaq.alaska.edu/", "note": "The operator host did not resolve from this run. Specifications are from the 2015 UNOLS sheet and the cruise planning table."},
        ],
        "unmatched": unmatched,
        "not_covered_count": len(not_covered),
        "not_covered": not_covered,
    }
    # Atlantis guard: the 2015 sheet's LOA must survive unless a preferred source replaces it with a logged conflict.
    atl = records.get("MV-0112", {}).get("fields", {}).get("loa_m")
    if not atl or atl.get("value") != U.ft_to_m(274):
        raise SystemExit("Atlantis LOA was not 274 ft after the merge: " + json.dumps(atl))
    if write:
        dump(ROOT / "data/vessel_specs.json", doc)
        write_js(ROOT / "data/vessel_specs.js", doc)
        dump(ROOT / "data/review/specs_conflicts.json", conflicts)
        dump(ROOT / "data/review/specs_coverage.json", coverage)
    return doc, conflicts, coverage


def dump(path: Path, obj):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def write_js(path: Path, obj):
    body = json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
    path.write_text("/* Twin of data/vessel_specs.json. Do not edit. */\nwindow.RV_VESSEL_SPECS=" + body + "\n", encoding="utf-8")


def self_test() -> int:
    checks = []
    def ok(name, cond):
        checks.append((name, bool(cond)))
    vessels = [
        {"id": "MV-0112", "name": "Atlantis", "operator": "WHOI", "hull": "AGOR-25"},
        {"id": "MV-0873", "name": "Rachel Carson", "operator": "MBARI", "owner": "MBARI"},
        {"id": "MV-0874", "name": "Rachel Carson", "operator": "University of Washington School of Oceanography", "owner": "Univ of Washington"},
        {"id": "MV-0801", "name": "Pisces", "operator": "Buffalo State", "hull": None},
        {"id": "MV-0803", "name": "Pisces", "operator": "NOAA", "hull": "R226"},
    ]
    vid, how = resolve_name(vessels, "Atlantis")
    ok("unique name joins Atlantis", vid == "MV-0112" and how == "name")
    vid, how = resolve_name(vessels, "Rachel Carson")
    ok("shared name does not join", vid is None and "ambiguous" in how)
    vid, how = resolve_name(vessels, "Rachel Carson", operator="University of Washington")
    ok("operator selects the UW Rachel Carson", vid == "MV-0874" and how == "name+operator")
    vid, how = resolve_name(vessels, "Pisces", hull="R226")
    ok("hull selects NOAA Pisces", vid == "MV-0803" and how == "hull")
    page = '<span class="field__item__spec label">Length:</span><span content="224.00" class="field__item__spec">224.00 ft</span>'
    page += '<span class="field__item__spec label">Commanding Officer:</span><span class="field__item__spec">CDR Example</span>'
    got = parse_noaa_page(page, "https://example.test/ship")
    ok("NOAA length converts and the officer name is dropped", got["length_m"]["value"] == U.ft_to_m(Decimal("224")) and "Commanding" not in json.dumps(got))
    flier = "Length (LOA - ft.): 224\nCruising Speed (KTS): 10\nDisplacement: 2,014 tons\nTotal Crew 22\n"
    parsed = parse_flier_text(flier, "https://example.test/flier.pdf", "2013-12-06")
    ok("flier LOA and unstated tons stay apart", parsed["loa_m"]["value"] == U.ft_to_m(224) and parsed["displacement_tons"]["unit"] == "tons" and "displacement_t" not in parsed)
    whoi = "Overall (LOA): 238 ft.\nScience berths (Alvin cruise): 24\nScience berths (non-Alvin cruise): 34\n"
    w = whoi_specs(whoi, "https://example.test/whoi")
    ok("two science berth figures are not collapsed", w["science_berths"]["value"] is None and "24" in w["science_berths"]["published"]["text"] and "34" in w["science_berths"]["published"]["text"])
    th = "Thompson is 274 ft in length, 52.5 ft. beam, and at full load has a 19 foot draft. The normal cruising speed is 11 knots, and Thompson offers a ships complement of 21 officers and crew, 2 marine technicians, and berthing for up to 35 scientists."
    tfields = thompson_specs(th, "https://example.test/thompson")
    ok("Thompson sentence parses", tfields["length_m"]["value"] == U.ft_to_m(274) and tfields["speed_cruise_kn"]["value"] == 11 and tfields["science_berths"]["value"] == 35)
    a = pack(1, "m", "1", 1, "m", "https://a.example", "2015-08-18", "VS")
    b = pack(2, "m", "2", 2, "m", "https://b.example", FETCHED, "OP")
    fields, conf = merge_fields([("loa_m", a), ("loa_m", b)])
    ok("newer operator page wins and the older value is a conflict", fields["loa_m"]["_source"] == "OP" and conf and conf[0][2]["_source"] == "VS")
    same = pack(U.ft_to_m(274), "m", "274", 274, "ft", "https://r.example", FETCHED, "R2", basis="r2r_length")
    loa = pack(U.ft_to_m(274), "m", "274'", 274, "ft", VS_URL, "2015-08-18", "VS", basis="length_overall")
    fields, conf = merge_fields([("loa_m", loa), ("length_m", same)])
    ok("matching unlabeled length is not stored beside LOA", "length_m" not in fields and not conf)
    blob = json.dumps({"a": a, "b": b, "w": w, "t": tfields})
    ok("fixtures have no em or en dash", "\u2014" not in blob and "\u2013" not in blob)
    failed = [n for n, c in checks if not c]
    print(json.dumps(failed, indent=1))
    print("build_vessel_specs SUMMARY: %d/%d passed" % (len(checks) - len(failed), len(checks)))
    return 1 if failed else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Build data/vessel_specs.json")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--write", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.write:
        build(True)
        print("wrote data/vessel_specs.json")
        return 0
    parser.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())
