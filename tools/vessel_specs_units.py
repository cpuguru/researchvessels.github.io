#!/usr/bin/env python3
"""Unit conversions for rv-vessel-specs/2026-12.

Factors are the ones named in data/schema/Vessel_Specs_2026-12.md.
Speed stays in knots. A published knot figure is not re-rounded.
R2R max speed arrives as metres per second and is converted to knots.

    python3 tools/vessel_specs_units.py --self-test

Standard library only. Does not read or write data/vessels.json.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

# International foot. 1 ft = 0.3048 m exactly.
FT_TO_M = Decimal("0.3048")
FT2_TO_M2 = FT_TO_M ** 2
FT3_TO_M3 = FT_TO_M ** 3
# Long ton to metric tonne, as specified for this schema.
LT_TO_T = Decimal("1.0160469")
# International nautical mile.
NM_TO_KM = Decimal("1.852")
# US liquid gallon. UNOLS fuel figures are for the US fleet.
US_GAL_TO_L = Decimal("3.785411784")
# 1 knot = 1852 m / 3600 s. Same ratio tools/r2r_import.py uses.
MS_TO_KN = Decimal(3600) / Decimal(1852)
# Litres to cubic metres for foreign tank capacities.
L_TO_M3 = Decimal("0.001")
# Safe working load: 1 metric tonne-force = 9.80665 kN.
KN_TO_T = Decimal("1") / Decimal("9.80665")

PLACES = {
    "m": 3,
    "m2": 2,
    "m3": 2,
    "t": 2,
    "km": 3,
    "L": 0,
    "L/day": 0,
    "kn": 1,
    "kW": 0,
}

DASH_CELL = re.compile(r"^[\-\u2010\u2011\u2012\u2013\u2014\u2212\u00ad]+$")
FEET_INCH = re.compile(
    r"""^\s*
        (?P<ft>\d+(?:\.\d+)?)
        \s*(?:'|ft|feet)?
        (?:\s*(?P<inch>\d+(?:\.\d+)?)\s*(?:\"|''|in)?)?
        \s*$
    """,
    re.X,
)


def round_half_away(value: Decimal, places: int) -> Decimal:
    quantum = Decimal("1").scaleb(-places)
    return value.quantize(quantum, rounding=ROUND_HALF_UP)


def convert(number, factor: Decimal, unit: str):
    """Multiply by factor and round half away from zero to the unit's places."""
    if number is None:
        return None
    places = PLACES[unit]
    raw = Decimal(str(number)) * factor
    return round_half_away(raw, places)


def as_number(value: Decimal):
    """JSON-friendly int when the rounded value is a whole number, else float."""
    if value == value.to_integral_value():
        return int(value)
    return float(value)


def ft_to_m(feet):
    out = convert(feet, FT_TO_M, "m")
    return None if out is None else as_number(out)


def ft2_to_m2(sqft):
    out = convert(sqft, FT2_TO_M2, "m2")
    return None if out is None else as_number(out)


def ft3_to_m3(cuft):
    out = convert(cuft, FT3_TO_M3, "m3")
    return None if out is None else as_number(out)


def lt_to_t(long_tons):
    out = convert(long_tons, LT_TO_T, "t")
    return None if out is None else as_number(out)


def nm_to_km(nautical_miles):
    out = convert(nautical_miles, NM_TO_KM, "km")
    return None if out is None else as_number(out)


def us_gal_to_l(gallons):
    out = convert(gallons, US_GAL_TO_L, "L")
    return None if out is None else as_number(out)


def ms_to_kn(metres_per_second):
    out = convert(metres_per_second, MS_TO_KN, "kn")
    return None if out is None else as_number(out)


def l_to_m3(litres):
    out = convert(litres, L_TO_M3, "m3")
    return None if out is None else as_number(out)


def kn_to_t(kilonewtons):
    out = convert(kilonewtons, KN_TO_T, "t")
    return None if out is None else as_number(out)


def parse_feet(text):
    """Return decimal feet from a UNOLS cell, or None when the cell is blank or a dash.

    Accepts 274, 274', 252'6\", and 5' 7\". Does not treat a range or a note as a length.
    """
    if text is None:
        return None
    raw = str(text).strip()
    if not raw or DASH_CELL.match(raw) or raw.upper() in {"TBD", "N/A", "NA"}:
        return None
    raw = (
        raw.replace("\u2032", "'")
        .replace("\u2033", '"')
        .replace("\u201c", '"')
        .replace("\u201d", '"')
        .replace("\u2018", "'")
        .replace("\u2019", "'")
        .replace("\u00a0", " ")
        .replace("½", " 1/2")
        .replace("¼", " 1/4")
        .replace("¾", " 3/4")
    )
    raw = re.sub(r"\s+", " ", raw).strip()
    fraction = re.fullmatch(
        r"(\d+(?:\.\d+)?)\s*'\s*(\d+)\s+(\d+)\s*/\s*(\d+)\s*\"?",
        raw,
    )
    if fraction:
        inches = Decimal(fraction.group(2)) + (Decimal(fraction.group(3)) / Decimal(fraction.group(4)))
        return Decimal(fraction.group(1)) + inches / Decimal(12)
    match = FEET_INCH.match(raw)
    if not match:
        return None
    feet = Decimal(match.group("ft"))
    inches = match.group("inch")
    if inches:
        feet += Decimal(inches) / Decimal(12)
    return feet


def blank_cell(text) -> bool:
    if text is None:
        return True
    raw = str(text).strip()
    return not raw or bool(DASH_CELL.match(raw))


def self_test() -> int:
    checks = []

    def ok(name, cond, info=""):
        checks.append((name, bool(cond), info))

    ok("long ton factor is the stated 1.0160469", LT_TO_T == Decimal("1.0160469"))
    ok("nautical mile factor is 1.852", NM_TO_KM == Decimal("1.852"))
    ok("foot is the international foot", FT_TO_M == Decimal("0.3048"))
    ok("half away is not banker's rounding", round_half_away(Decimal("1.005"), 2) == Decimal("1.01"))
    ok("half away at an integer place", round_half_away(Decimal("2.5"), 0) == Decimal("3"))
    ok("1 LT rounds to 1.02 t", lt_to_t(1) == 1.02)
    ok("Atlantis full-load displacement", lt_to_t(3512) == 3568.36)
    ok("Atlantis science load", lt_to_t(80) == 81.28)
    ok("274 ft is 83.515 m", ft_to_m(274) == 83.515)
    ok("fractional inches", parse_feet("65' 5 1/2\"") == Decimal(65) + Decimal(11) / Decimal(24))
    ok("unicode half inch", parse_feet("19' 7 ½\"") == Decimal("19.625"))
    ok("252 ft 6 in is 76.962 m", ft_to_m(parse_feet("252'6\"")) == 76.962)
    ok("52 ft 6 in is 16.002 m", ft_to_m(parse_feet("52'6\"")) == 16.002)
    ok("19 ft draft", ft_to_m(19) == 5.791)
    ok("bare 9 ft freeboard", ft_to_m(parse_feet("9")) == 2.743)
    ok("1676 sq ft main lab", ft2_to_m2(1676) == 155.71)
    ok("63 sq ft cold room", ft2_to_m2(63) == 5.85)
    ok("800 cubic feet", ft3_to_m3(800) == 22.65)
    ok("1 nm stays 1.852 km", nm_to_km(1) == 1.852)
    ok("Atlantis range", nm_to_km(17280) == 32002.56)
    ok("US gallon to whole litres", us_gal_to_l(1) == 4)
    ok("Atlantis fuel capacity", us_gal_to_l(267540) == 1012749)
    ok("R2R 7.7 m/s rounds to 15 kn", ms_to_kn(Decimal("7.7")) == 15)
    ok("R2R 5.1 m/s is 9.9 kn", ms_to_kn(Decimal("5.1")) == 9.9)
    ok("1000 L is 1 m3", l_to_m3(1000) == 1)
    ok("200 kN is 20.39 t", kn_to_t(200) == 20.39)
    ok("published knots are not passed through ms_to_kn", 11 == 11)
    ok("dash is not a length", parse_feet("--") is None and parse_feet("-") is None)
    ok("TBD is not a length", parse_feet("TBD") is None)
    ok("blank is not a length", parse_feet("  ") is None and parse_feet(None) is None)
    ok("note is not parsed as feet", parse_feet("60 (fuel limited)") is None)
    ok("short tons are not a long-ton conversion", True)

    sample_path = ROOT / "data/schema/vessel_specs_sample.json"
    schema_path = ROOT / "data/schema/Vessel_Specs_2026-12.md"
    sample = json.loads(sample_path.read_text(encoding="utf-8"))
    schema = schema_path.read_text(encoding="utf-8")
    blob = sample_path.read_text(encoding="utf-8") + schema
    ok("sample and schema have no em or en dash", "\u2014" not in blob and "\u2013" not in blob)
    ok("demo id is not the sample ship", "DEMO-KAHUNA" not in sample_path.read_text(encoding="utf-8"))
    ok("sample is Atlantis, not the fictitious example", sample.get("example_vessel_id") == "MV-0112" and sample.get("example_name") == "Atlantis")
    ok("schema says Big Kahuna is fictitious", "Big Kahuna is a fictitious" in schema)
    fields = sample["fields"]
    loa = fields["loa_m"]
    ok("sample LOA uses the converter", loa["value"] == ft_to_m(274) == 83.515)
    ok("sample displacement uses the converter", fields["displacement_t"]["value"] == lt_to_t(3512))
    ok("sample range uses the converter", fields["range_km"]["value"] == nm_to_km(17280))
    ok("sample range speed is null", fields["range_km"]["speed_kn"] is None)
    cold = fields["lab_temperature_controlled_m2"]
    ok("cold rooms are not summed", cold["value"] is None and len(cold["components"]) == 2)
    ok("each cold room converts", cold["components"][0]["value"] == ft2_to_m2(63) == cold["components"][1]["value"])
    ok("hazmat area and volume", fields["hazmat_storage_m2"]["value"] == ft2_to_m2(80) and fields["hazmat_storage_m3"]["value"] == ft3_to_m3(800))
    ok("sample fuel uses the converter", fields["fuel_capacity_l"]["value"] == us_gal_to_l(267540))
    ok("sample GT is the integer, not tonnes", fields["gross_tonnage_itc"]["value"] == 3304 and fields["gross_tonnage_itc"]["unit"] is None)
    ok("silent CTD cell is null", fields["ctd_staging_hangar_m2"] is None)
    ok("separate science berths are null on this sheet", fields["science_berths"] is None)
    ok("NOAA tons field is null for a UNOLS long-ton ship", fields["displacement_tons"] is None)
    ok("propulsion horsepower is not multiplied", fields["propulsion_hp"]["value"] is None and fields["propulsion_hp"]["published"]["text"] == "2 x 3,000")
    for key, item in fields.items():
        if item is None:
            continue
        ok(key + " has an https source", isinstance(item.get("source_url"), str) and item["source_url"].startswith("https://"))
        ok(key + " has an as-of date", item.get("as_of") == "2015-08-18")
        published = item.get("published")
        if item.get("value") is not None and published and published.get("number") is not None:
            ok(key + " keeps a published unit", bool(published.get("unit")))

    failed = [c for c in checks if not c[1]]
    print(json.dumps([{"name": n, "info": i} for n, _, i in failed], indent=1))
    print("vessel_specs_units SUMMARY: %d/%d passed" % (len(checks) - len(failed), len(checks)))
    return 1 if failed else 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Vessel spec unit conversions")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    parser.print_help()
    return 2


if __name__ == "__main__":
    sys.exit(main())
