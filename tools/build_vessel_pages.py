#!/usr/bin/env python3
"""Write static vessel pages and the vessel lines of sitemap.xml.

Stage 3 of the crawlable-pages proposal. A person runs this script and commits
the HTML. GitHub Pages does not run it. Internal directory links use
RV.vesselHref (Stage 2). This script still writes the static pages and sitemap.
Content pages carry a Vehicle, WebPage, and BreadcrumbList JSON-LD graph.
Stubs stay without JSON-LD.

    python3 tools/build_vessel_pages.py
    python3 tools/build_vessel_pages.py --check
    python3 tools/build_vessel_pages.py --self-test

--check renders every page in memory and exits non-zero when a committed page,
a stub, the sitemap vessel block, or data/vessel_pages_meta.json would change.
lastmod in the sitemap is the date stored next to a sha256 of that vessel's
source records. A rerun keeps the date when the hash matches.

Standard library only.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from datetime import date
from pathlib import Path
from urllib.parse import quote, urlsplit
import sys

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import vessel_spec_fields as SF  # noqa: E402
import specs_curated as SC  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
VESSELS_DIR = ROOT / "vessels"
META_PATH = ROOT / "data" / "vessel_pages_meta.json"
SITEMAP_PATH = ROOT / "sitemap.xml"
SITE = "https://researchvessels.org"
DATASET_ID = SITE + "/#vessel-registry"
OG_IMAGE = SITE + "/assets/hero-sharp.jpg"
SITE_NAME = "ResearchVessels.org"
TODAY = date.today().isoformat()

INTERNAL_DOMAINS = (
    "researchvessels.org",
    "oceandata.org",
    "macrofirm.org",
    "oceanbytes.org",
)

STATUS_LEVELS = (
    "Active",
    "Listed",
    "Probable",
    "Dormant",
    "Unconfirmed",
    "Under Construction",
    "Retired",
)
STATUS_CLASS = {
    "Active": "text-bg-success",
    "Listed": "text-bg-info",
    "Probable": "text-bg-primary",
    "Dormant": "text-bg-warning",
    "Unconfirmed": "bg-body-secondary text-body border border-secondary",
    "Under Construction": "text-bg-secondary",
    "Retired": "text-bg-dark",
}
STATUS_HELP = {
    "Active": "Used or published within about 12 months of the last check",
    "Listed": "Listed as current on the operator site or a fleet register; no dated use checked",
    "Probable": "Seen in use 2021-2025, nothing newer found",
    "Dormant": "Data trail stopped; no use found for several years",
    "Unconfirmed": "Not yet verified: a legacy record, only old evidence, or no evidence of use",
    "Under Construction": "Being built or fitted out; not yet delivered or in service",
    "Retired": "Reported retired, lost, replaced or out of service, or its program ended",
}

# Identity-row year. Where a sourced delivery or commission is the preferred
# date, that date replaces the directory year and the source is linked.
# Armstrong is the only page that also says the directory year out loud.
# Point Sur and Knorr already match the preferred year; the row still cites it.
YEAR_LINE = {
    "MV-0690": {
        "label": "Delivered",
        "value": "2015-09-23",
        "source": "https://www.navy.mil/Resources/Fact-Files/Display-FactFiles/Article/2222992/auxiliary-general-purpose-oceanographic-research-vessel-agor/",
        "note": "Directory year built is 1992, which differs from this 2015 delivery.",
    },
    "MV-0988": {
        "label": "Delivered",
        "value": "2014-06-06",
        "source": "https://www.uaf.edu/news/archives/news-archives-2010-2021/uaf-takes-delivery-research-vessel-sikuliaq.php",
    },
    "MV-0760": {
        "label": "Commissioned",
        "value": "1975-03-12",
        "source": "https://www.omao.noaa.gov/marine-operations/ships/oregon-ii",
    },
    "MV-0369": {
        "label": "Commissioned",
        "value": "1998-08-28",
        "source": "https://www.omao.noaa.gov/marine-operations/ships/gordon-gunter",
    },
    "MV-0673": {
        "label": "Commissioned",
        "value": "2004-05-10",
        "source": "https://www.omao.noaa.gov/marine-operations/ships/nancy-foster",
    },
    "MV-1064": {
        "label": "Commissioned",
        "value": "2003-07-08",
        "source": "https://www.omao.noaa.gov/marine-operations/ships/thomas-jefferson",
    },
    "MV-0803": {
        "label": "Commissioned",
        "value": "2009-11-06",
        "source": "https://www.omao.noaa.gov/marine-operations/ships/pisces",
    },
    "MV-0812": {
        "label": "Year built",
        "value": "1980",
        "source": "https://www.usm.edu/vessels/rv-point-sur.php",
    },
    "MV-0527": {
        "label": "Delivered",
        "value": "1970-04-15",
        "source": "https://www.whoi.edu/ocean-learning-hub/ocean-topics/ocean-human-lives/underwater-archaeology/rms-titanic/ships-technology/",
    },
}

# Directory operator is the owner. The delivery article is the sourced split.
PARTY_LINE = {
    "MV-0988": {
        "owner": "National Science Foundation",
        "operator": "University of Alaska Fairbanks",
        "source": "https://www.uaf.edu/news/archives/news-archives-2010-2021/uaf-takes-delivery-research-vessel-sikuliaq.php",
    },
}

SPEC_LABELS = {
    "loa_m": "Length overall",
    "lwl_m": "Length on the waterline",
    "length_m": "Length",
    "beam_m": "Beam",
    "draft_amidships_m": "Draft amidships",
    "draft_max_m": "Maximum draft",
    "draft_m": "Draft",
    "hull_depth_m": "Hull depth",
    "depth_to_main_deck_m": "Depth to main deck",
    "freeboard_m": "Freeboard",
    "side_rail_m": "Side rail",
    "lab_main_m2": "Main lab",
    "lab_wet_m2": "Wet lab",
    "lab_additional_m2": "Additional labs",
    "lab_library_m2": "Library, conference, and lounge",
    "lab_temperature_controlled_m2": "Temperature controlled lab",
    "lab_space_m2": "Lab space",
    "science_storage_m2": "Science storage",
    "hazmat_storage_m2": "Science hazmat area",
    "hazmat_storage_m3": "Science hazmat volume",
    "aft_deck_m2": "Aft deck",
    "work_deck_m2": "Work deck",
    "ctd_staging_hangar_m2": "CTD staging and hangar",
    "gross_tonnage_itc": "Gross tonnage (ITC)",
    "displacement_t": "Full-load displacement",
    "displacement_tons": "Displacement",
    "max_science_load_t": "Maximum scientific load",
    "speed_cruise_kn": "Cruise speed",
    "speed_max_kn": "Maximum speed",
    "speed_emergency_kn": "Emergency speed",
    "speed_kn": "Speed",
    "range_km": "Range",
    "endurance_days": "Endurance",
    "endurance_limited_by": "Endurance limited by",
    "fuel_capacity_l": "Fuel capacity",
    "fuel_consumption_l_per_day": "Fuel consumption",
    "bow_thruster_type": "Bow thruster",
    "bow_thruster_hp": "Bow thruster horsepower",
    "propulsion_type": "Propulsion",
    "propulsion_hp": "Propulsion horsepower",
    "urn_below_ices_209": "Underwater noise below ICES 209",
    "ice_class": "Ice class",
    "dp_class": "Dynamic positioning",
    "science_berths": "Science berths",
    "science_marine_tech_berths": "Science and marine technician berths",
    "crew_berths": "Crew berths",
    "crew_count": "Crew",
    "mobility_impaired": "Mobility-impaired berthing",
    "berthing_van": "Berthing van",
    "total_berths": "Total berths",
    "scientists_max": "Scientists (maximum complement)",
    "officers_commissioned": "Commissioned officers",
    "officers_licensed_deck": "Licensed deck officers",
    "engineers_licensed": "Licensed engineers",
    "engineers_unlicensed": "Unlicensed engineers",
    "complement_deck": "Deck department",
    "complement_survey": "Survey complement",
    "complement_stewards": "Stewards",
    "complement_electronic_technicians": "Electronic technicians",
    "complement_medical_officer": "Medical officer",
    "staterooms_single": "Single staterooms",
    "staterooms_double": "Double staterooms",
    "staterooms_other": "Other staterooms",
    "van_locations_20ft": "20 ft van locations",
    "stern_ramp": "Stern ramp",
    "removable_bulwarks": "Removable bulwarks",
    "hull_number": "Hull number",
    "call_sign": "Call sign",
    "builder": "Builder",
    "designer": "Designer",
    "launched": "Launched",
    "delivered": "Delivered",
    "commissioned": "Commissioned",
    "hull_description": "Hull description",
    "ship_type": "Ship type",
    "area_of_operations": "Area of operations",
    "home_port": "Home port",
}
SPEC_CATALOG = SF.load_catalog()
SPEC_FOREIGN_KEYS = SF.grouped_keys(SPEC_CATALOG)
SPEC_LABELS.update(SF.labels(SPEC_CATALOG))

UNIT_SUFFIX = {
    "m": " m",
    "m2": " m2",
    "m3": " m3",
    "t": " t",
    "km": " km",
    "kn": " kn",
    "day": " days",
    "L": " L",
    "L/day": " L/day",
    "hp": " hp",
    "kW": " kW",
    "tons": " tons",
}

CSP = (
    "default-src 'self'; script-src 'self' "
    "https://cdn.jsdelivr.net https://static.cloudflareinsights.com; "
    "style-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net; "
    "img-src 'self' data:; connect-src 'self' https://cloudflareinsights.com; "
    "font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; "
    "frame-ancestors 'none'"
)
STUB_CSP = (
    "default-src 'self'; script-src 'self' https://static.cloudflareinsights.com; "
    "style-src 'self' 'unsafe-inline'; img-src 'self'; "
    "connect-src 'self' https://cloudflareinsights.com; object-src 'none'; "
    "base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
)
BEACON = (
    "<script defer src=\"https://static.cloudflareinsights.com/beacon.min.js\" "
    "data-cf-beacon='{\"token\": \"b7f10efd09864c59bd0b72598efd9e74\"}'></script>"
)
BOOT_CSS = (
    "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/css/bootstrap.min.css"
)
BOOT_CSS_SRI = "sha384-yEPZ7jP9S0QKiUQ0m3jjsO4ProIW7wvR9gXkI7JOGa2XVsw53Yke2bsdkBbjmmiX"
BOOT_JS = (
    "https://cdn.jsdelivr.net/npm/bootstrap@5.3.9/dist/js/bootstrap.bundle.min.js"
)
BOOT_JS_SRI = "sha384-WyOxWvTyr1QaMPfiPJSv76iReVthorl5uWlFtZPyK0IEB0hGzo9y5Bp9mYanr8Bu"

TIER2 = ("imo", "mmsi", "cs", "owner", "operator", "homeport", "len", "built", "gt", "berths", "url")


def fold_dashes(text: str) -> str:
    return text.replace("\u2014", "-").replace("\u2013", "-")


def esc(value) -> str:
    if value is None:
        return ""
    text = fold_dashes(str(value))
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&#39;")
    )


def safe_url(value) -> str:
    if value is None:
        return ""
    raw = str(value).strip()
    raw = re.sub(r"[\x00\r\n\t]", "", raw)
    if not raw or raw.startswith("//") or raw.startswith("\\"):
        return ""
    try:
        parts = urlsplit(raw)
    except ValueError:
        return ""
    if parts.scheme not in ("http", "https"):
        return ""
    if not parts.netloc:
        return ""
    return raw


def is_internal(url: str) -> bool:
    host = urlsplit(url).hostname or ""
    host = host.lower().rstrip(".")
    return any(host == domain or host.endswith("." + domain) for domain in INTERNAL_DOMAINS)


def ext_attrs(url: str) -> str:
    if url and not is_internal(url):
        return ' target="_blank" rel="noopener"'
    return ""


def link(url: str, label: str) -> str:
    href = public_url(url)
    if not href:
        return esc(label)
    return f'<a href="{esc(href)}"{ext_attrs(href)}>{esc(label)}</a>'


# C17 concept URLs that returned HTTP 404 on 2026-12-11.
# https://vocab.nerc.ac.uk/collection/C17/current/ still returns 200, and other
# concept ids (checked: 91AA and 61TG) still return 200. The same id with no
# trailing slash, and the http scheme, also 404. The Wayback availability API
# returned no closest snapshot for either scheme, and the CDX index had no
# status-200 capture. The code stays as text until a same-id NVS URL or a
# snapshot URL returns 200.
ICES_NO_CONCEPT_PAGE = frozenset({
    "299C",
    "2MXC",
    "39JD",
    "57AV",
    "58PD",
    "61KK",
    "90YQ",
    "90YR",
    "BHFM",
    "CIRF",
    "MLUR",
    "PBXD",
    "PBYQ",
    "STAT",
})


def ices_href(code: str) -> str:
    if code in ICES_NO_CONCEPT_PAGE:
        return ""
    return "https://vocab.nerc.ac.uk/collection/C17/current/" + code + "/"


def norm_status(value) -> str:
    text = "" if value is None else str(value).strip()
    if text in STATUS_LEVELS:
        return text
    low = text.lower()
    if low in ("out of service", "retired", "scrapped", "lost"):
        return "Retired"
    if low in ("under construction", "in construction", "building"):
        return "Under Construction"
    return "Unconfirmed"


def num_text(value) -> str:
    if isinstance(value, bool) or value is None:
        return ""
    if isinstance(value, float):
        if value.is_integer():
            return str(int(value))
        return format(value, "f").rstrip("0").rstrip(".")
    if isinstance(value, int):
        return str(value)
    return str(value)


def short_url(url: str) -> str:
    parts = urlsplit(url)
    host = (parts.hostname or "").lower()
    if host.startswith("www."):
        host = host[4:]
    path = parts.path if parts.path != "/" else ""
    return (host + path)[:60]


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def legacy_ids(text: str) -> dict:
    found = {}
    for ship_id, mv in re.findall(r'"(\d+)"\s*:\s*"(MV-[0-9]+)"', text):
        found.setdefault(mv, []).append(ship_id)
    for mv in found:
        found[mv] = sorted(found[mv], key=lambda item: int(item))
    return found


def spec_value_occupied(field: dict) -> bool:
    value = field.get("value")
    if isinstance(value, bool):
        return True
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return True
    if isinstance(value, str) and value.strip():
        return True
    if isinstance(value, list) and value:
        return True
    return False


def specform_value(key: str, field: dict):
    """Compact value for the fillable spec PDF. None means omit the key."""
    spec = SPEC_CATALOG.get("fields", {}).get(key) or {}
    kind = spec.get("type")
    value = field.get("value") if isinstance(field, dict) else None
    if kind == "boolean":
        if value is True:
            return True
        if value is False:
            return False
        return None
    if kind == "tags":
        if isinstance(value, list):
            return [str(item) for item in value if item is not None and str(item).strip()]
        return None
    if kind == "array":
        if isinstance(value, list) and value:
            return value
        return None
    if value is None and isinstance(field, dict):
        if specform_flag_true(field.get("needs_operator_confirmation")) and not spec_value_occupied(field):
            return None
        published = field.get("published") or {}
        text = str(published.get("text") or field.get("published_text") or "").strip()
        if kind in ("boolean", "tags", "array"):
            return None
        return text or None
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return value
    text = str(value).strip() if value is not None else ""
    return text or None


def specform_flag_true(value) -> bool:
    return value is True or value == "true" or value == 1


def specform_alt_source(item: dict) -> str:
    if not isinstance(item, dict):
        return ""
    raw = item.get("source") or item.get("source_url") or item.get("source_name") or ""
    text = fold_dashes(str(raw)).strip()
    if not text or re.match(r"(?i)^\s*(javascript|data|vbscript):", text):
        return ""
    # Keep full http(s) URLs. Cap only non-URL source labels.
    if re.match(r"(?i)^https?://", text):
        return text
    return text[:80]


def specform_alternates(raw) -> list:
    if isinstance(raw, dict) and any(k in raw for k in ("value", "unit", "source", "source_url")):
        items = [raw]
    elif isinstance(raw, list):
        items = raw
    else:
        items = []
    out = []
    for item in items:
        if item is None:
            continue
        if not isinstance(item, dict):
            text = fold_dashes(str(item)).strip()
            if text:
                out.append({"value": text})
            continue
        value = item.get("value")
        if isinstance(value, bool):
            val = "yes" if value else "no"
        elif isinstance(value, (int, float)) and not isinstance(value, bool):
            val = str(value)
        else:
            val = fold_dashes(str(value)).strip() if value is not None else ""
        unit = fold_dashes(str(item.get("unit") or "")).strip()
        source = specform_alt_source(item)
        if not val and not unit and not source:
            continue
        entry = {"value": val}
        if unit:
            entry["unit"] = unit
        if source:
            entry["source"] = source
        published_text = fold_dashes(str(item.get("published_text") or "")).strip()
        if published_text:
            entry["published_text"] = published_text
        as_of = str(item.get("as_of") or "").strip()
        if as_of:
            entry["as_of"] = as_of
        out.append(entry)
    return out


def specform_confirm_info(field) -> dict | None:
    if not isinstance(field, dict):
        return None
    if not specform_flag_true(field.get("needs_operator_confirmation")):
        return None
    return {"needs": True, "alternates": specform_alternates(field.get("alternates"))}


def specform_confirm_map(spec_fields, overlay_fields) -> dict:
    out = {}
    src = spec_fields if isinstance(spec_fields, dict) else {}
    overlay = overlay_fields if isinstance(overlay_fields, dict) else {}
    keys = list(SPEC_CATALOG.get("fields") or {})
    for key in list(src) + list(overlay):
        if key not in keys:
            keys.append(key)
    for key in keys:
        info = specform_confirm_info(src.get(key)) or specform_confirm_info(overlay.get(key))
        if info:
            out[key] = info
    return out


def specform_keys(src=None) -> list:
    keys = list(SPEC_LABELS)
    seen = set(keys)
    if isinstance(src, dict):
        for key in src:
            if key not in seen:
                keys.append(key)
                seen.add(key)
    return keys


def specform_payload(vid: str, name: str, spec_fields, overlay_fields=None) -> dict:
    fields = {}
    src = spec_fields if isinstance(spec_fields, dict) else {}
    for key in specform_keys(src):
        field = src.get(key)
        if not SF.field_has_value(field):
            continue
        value = specform_value(key, field)
        if value is None or value == []:
            continue
        fields[key] = value
    payload = {"vessel_id": vid, "vessel_name": name, "fields": fields}
    confirm = specform_confirm_map(src, overlay_fields)
    if confirm:
        payload["confirm"] = confirm
    return payload


def specform_json(payload: dict) -> str:
    raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    return raw.replace("<", "\\u003c").replace("\u2013", "-").replace("\u2014", "-")


SPEC_FORM_BUTTON = "Download fillable spec form (PDF)"
SPEC_FORM_HELP = (
    "A fillable PDF of the specification fields, prefilled from this record. "
    "Fill it in offline and email it to ships@oceandata.org. "
    "Nothing is published until it is reviewed."
)
SPEC_FORM_BOOT = '<script src="/assets/specform-boot.js"></script>'


def spec_text(field: dict, key: str = "") -> str:
    return fold_dashes(SF.format_spec_value(key, field, SPEC_CATALOG))


def content_hash(payload: dict) -> str:
    raw = json.dumps(payload, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def json_ld(obj: dict) -> str:
    raw = json.dumps(obj, ensure_ascii=False, indent=2)
    return raw.replace("<", "\\u003c").replace("\u2013", "-").replace("\u2014", "-")


def social_meta(title: str, description: str, url: str) -> str:
    """Open Graph and Twitter card tags. Image is the site photo of R/V Hugh R. Sharp."""
    return (
        f'<meta property="og:type" content="website">\n'
        f'<meta property="og:locale" content="en">\n'
        f'<meta property="og:title" content="{esc(title)}">\n'
        f'<meta property="og:description" content="{esc(description)}">\n'
        f'<meta property="og:url" content="{esc(url)}">\n'
        f'<meta property="og:image" content="{esc(OG_IMAGE)}">\n'
        f'<meta property="og:site_name" content="{esc(SITE_NAME)}">\n'
        f'<meta name="twitter:card" content="summary_large_image">\n'
        f'<meta name="twitter:title" content="{esc(title)}">\n'
        f'<meta name="twitter:description" content="{esc(description)}">\n'
        f'<meta name="twitter:image" content="{esc(OG_IMAGE)}">'
    )


def json_number(value):
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        if value.is_integer():
            return int(value)
        return value
    text = str(value).strip()
    if re.fullmatch(r"-?\d+", text):
        return int(text)
    if re.fullmatch(r"-?\d+\.\d+", text):
        number = float(text)
        if number.is_integer():
            return int(number)
        return number
    return None


def quantitative(value, unit_code: str, unit_text: str) -> dict:
    return {
        "@type": "QuantitativeValue",
        "value": value,
        "unitCode": unit_code,
        "unitText": unit_text,
    }


def spec_field(spec_fields, key):
    if not isinstance(spec_fields, dict):
        return None
    field = spec_fields.get(key)
    return field if isinstance(field, dict) else None


def additional_type(vessel: dict) -> str:
    vc = vessel.get("vehicle_class")
    typ = vessel.get("type")
    if typ == "Fixed-wing aircraft":
        return "Fixed-wing aircraft"
    if vc == "HOV":
        return "Human occupied vehicle"
    if vc == "ROV":
        return "Remotely operated vehicle"
    return "Research vessel"


def party_names(vid: str, vessel: dict) -> tuple:
    party = PARTY_LINE.get(vid) or {}
    owner = party.get("owner") or vessel.get("owner") or ""
    operator = party.get("operator") or vessel.get("operator") or ""
    return (str(owner) if owner else "", str(operator) if operator else "", party)


def year_shown(vid: str, vessel: dict) -> tuple:
    year = YEAR_LINE.get(vid)
    if year:
        return year["label"], str(year["value"]), year
    if vessel.get("built") not in (None, ""):
        return "Year built", str(vessel.get("built")), None
    return "Year built", "", None


def length_shown(spec_fields, vessel: dict) -> tuple:
    loa = spec_field(spec_fields, "loa_m")
    length_field = spec_field(spec_fields, "length_m")
    if loa and loa.get("value") is not None:
        return "Length overall", json_number(loa.get("value")), loa, "loa_m"
    if length_field and length_field.get("value") is not None:
        return "Length", json_number(length_field.get("value")), length_field, "length_m"
    if vessel.get("len") not in (None, ""):
        return "Length", json_number(vessel.get("len")), None, "len"
    return "Length", None, None, None


def gt_shown(spec_fields, vessel: dict) -> tuple:
    field = spec_field(spec_fields, "gross_tonnage_itc")
    if field and field.get("value") is not None:
        return json_number(field.get("value")), field, "gross_tonnage_itc"
    if vessel.get("gt") not in (None, ""):
        return json_number(vessel.get("gt")), None, "gt"
    return None, None, None


def rebuilt_shown(rebuild: dict, vessel: dict):
    rebuilt_year = rebuild.get("rebuilt_year")
    built_year = str(vessel.get("built") or "")
    if isinstance(rebuilt_year, int) and 1000 <= rebuilt_year <= 2100:
        if not (re.fullmatch(r"\d{4}", built_year[:4]) and rebuilt_year < int(built_year[:4])):
            return str(rebuilt_year)
    return None


def is_vc_url(url: str) -> bool:
    href = (url or "").strip()
    if not href:
        return False
    try:
        host = (urlsplit(href).hostname or "").lower()
    except ValueError:
        return "vesselconnect.org" in href.lower()
    return host == "vesselconnect.org" or host.endswith(".vesselconnect.org")


def is_vc_text(text: str) -> bool:
    return "vesselconnect" in str(text or "").lower()


def public_url(url: str) -> str:
    href = safe_url(url)
    if not href or is_vc_url(href):
        return ""
    return href


def urls_equal(a: str, b: str) -> bool:
    left, right = (a or "").strip(), (b or "").strip()
    if not left or not right:
        return False
    if left == right:
        return True
    try:
        x, y = urlsplit(left), urlsplit(right)
    except ValueError:
        return False

    def norm(parts):
        host = (parts.hostname or "").lower()
        path = (parts.path or "/").rstrip("/") or "/"
        return (parts.scheme.lower(), host, path.lower(), parts.query)

    return norm(x) == norm(y)


def status_source_label(name: str) -> str:
    text = str(name or "")
    if is_vc_text(text):
        return "operator-supplied ship page"
    return text


def sources_line(vessel: dict) -> str:
    parts = [part.strip() for part in str(vessel.get("src") or "").split(";") if part.strip()]
    parts = [part for part in parts if part != "VesselConnect" and not is_vc_text(part)]
    return "; ".join(parts)


def spec_number(spec_fields, key):
    field = spec_field(spec_fields, key)
    if field and field.get("value") is not None:
        return json_number(field.get("value"))
    return None


def unresolved_conflict(cat: "Catalog", vid: str, field: str, shown) -> bool:
    if not cat.spec_conflicts.get((vid, field)):
        return False
    return json_number(shown) is None


def ld_script(html: str):
    found = re.search(
        r'<script type="application/ld\+json">\s*(.*?)\s*</script>',
        html,
        re.S,
    )
    if not found:
        return None
    return json.loads(found.group(1))


def ld_node(graph: dict, typ: str):
    for node in graph.get("@graph") or []:
        if node.get("@type") == typ:
            return node
    return None


def ld_prop(vehicle: dict, name: str):
    props = vehicle.get("additionalProperty") or []
    if isinstance(props, dict):
        props = [props]
    for item in props:
        if item.get("name") == name:
            return item
    return None


def page_json_ld(
    cat: "Catalog",
    vid: str,
    *,
    name: str,
    description: str,
    canonical: str,
    status: str,
    vessel: dict,
    spec_fields: dict,
    owner: str,
    operator: str,
    year_label: str,
    year_value: str,
    length_label: str,
    length_value,
    length_key,
    rebuilt_value,
    ices: str,
    wod: str,
    qid: str,
    wiki: str,
    r2r: str,
    inst: str,
    legacy: list,
) -> dict:
    vehicle_id = canonical + "#vessel"
    breadcrumb_id = canonical + "#breadcrumb"
    identifiers = []
    if vessel.get("imo"):
        identifiers.append({"@type": "PropertyValue", "propertyID": "IMO", "value": str(vessel.get("imo"))})
    if vessel.get("mmsi"):
        identifiers.append({"@type": "PropertyValue", "propertyID": "MMSI", "value": str(vessel.get("mmsi"))})
    if ices:
        ices_id = {
            "@type": "PropertyValue",
            "propertyID": "ICES platform code",
            "value": ices,
        }
        ices_url = ices_href(ices)
        if ices_url:
            ices_id["url"] = ices_url
        identifiers.append(ices_id)
    if wod:
        identifiers.append({"@type": "PropertyValue", "propertyID": "WOD platform code", "value": wod})
    if vessel.get("hull"):
        identifiers.append({"@type": "PropertyValue", "propertyID": "Hull number", "value": str(vessel.get("hull"))})
    identifiers.append({"@type": "PropertyValue", "propertyID": "ResearchVessels.org registry id", "value": vid})
    rvorg = str(vessel.get("rvorg") or "")
    ship_ids = []
    if rvorg and rvorg not in legacy:
        ship_ids = [rvorg]
    elif legacy:
        ship_ids = list(legacy)
    elif rvorg:
        ship_ids = [rvorg]
    for ship_id in ship_ids:
        identifiers.append(
            {
                "@type": "PropertyValue",
                "propertyID": "researchvessels.org shipID",
                "value": str(ship_id),
            }
        )
    if qid:
        identifiers.append(
            {
                "@type": "PropertyValue",
                "propertyID": "Wikidata",
                "value": qid,
                "url": "https://www.wikidata.org/wiki/" + qid,
            }
        )

    extras = []
    if operator:
        extras.append({"@type": "PropertyValue", "name": "Operator", "value": fold_dashes(operator)})
    if vessel.get("country"):
        extras.append({"@type": "PropertyValue", "name": "Flag / country", "value": fold_dashes(str(vessel.get("country")))})
    if vessel.get("homeport"):
        extras.append({"@type": "PropertyValue", "name": "Homeport", "value": fold_dashes(str(vessel.get("homeport")))})
    if (
        length_value is not None
        and not unresolved_conflict(cat, vid, length_key or "len", length_value)
    ):
        extras.append(
            {
                "@type": "PropertyValue",
                "name": length_label,
                "value": quantitative(length_value, "MTR", "m"),
            }
        )
    if year_value:
        extras.append({"@type": "PropertyValue", "name": year_label, "value": fold_dashes(year_value)})
    if rebuilt_value:
        extras.append({"@type": "PropertyValue", "name": "Rebuilt", "value": rebuilt_value})
    draft_max = spec_number(spec_fields, "draft_max_m")
    if draft_max is not None and not unresolved_conflict(cat, vid, "draft_max_m", draft_max):
        extras.append(
            {
                "@type": "PropertyValue",
                "name": "Maximum draft",
                "value": quantitative(draft_max, "MTR", "m"),
            }
        )
    gt_value, _gt_field, gt_key = gt_shown(spec_fields, vessel)
    if gt_value is not None and not unresolved_conflict(cat, vid, gt_key or "gt", gt_value):
        extras.append({"@type": "PropertyValue", "name": "Gross tonnage (ITC)", "value": gt_value})
    extras.append({"@type": "PropertyValue", "name": "Registry status", "value": status})
    for _gid, _glabel, rows in SF.group_filled(spec_fields, SPEC_CATALOG):
        for key, flabel, field in rows:
            text = spec_text(field, key)
            if text:
                extras.append({"@type": "PropertyValue", "name": flabel, "value": fold_dashes(text)})

    same = []
    if qid:
        same.append("https://www.wikidata.org/wiki/" + qid)
    if r2r:
        same.append(r2r)
    if wiki:
        same.append(wiki)
    if inst and not is_vc_url(inst):
        same.append(inst)
    same_out = []
    for url in same:
        if url not in same_out:
            same_out.append(url)

    alts = []
    variants = vessel.get("name_variants") if isinstance(vessel.get("name_variants"), list) else []
    former = vessel.get("former_names") if isinstance(vessel.get("former_names"), list) else []
    for item in list(variants) + list(former):
        text = fold_dashes(str(item)).strip()
        if text and text != name and text not in alts:
            alts.append(text)

    vehicle = {
        "@type": "Vehicle",
        "@id": vehicle_id,
        "name": name,
    }
    if alts:
        vehicle["alternateName"] = alts[0] if len(alts) == 1 else alts
    vehicle["additionalType"] = additional_type(vessel)
    vehicle["url"] = canonical
    vehicle["mainEntityOfPage"] = canonical
    vehicle["inLanguage"] = "en"
    vehicle["description"] = description
    if vessel.get("cs"):
        vehicle["callSign"] = str(vessel.get("cs"))
    vehicle["identifier"] = identifiers
    if owner:
        vehicle["owner"] = {"@type": "Organization", "name": fold_dashes(owner)}
    beam = spec_number(spec_fields, "beam_m")
    if beam is not None and not unresolved_conflict(cat, vid, "beam_m", beam):
        vehicle["width"] = quantitative(beam, "MTR", "m")
    speed = spec_number(spec_fields, "speed_max_kn")
    if speed is not None and not unresolved_conflict(cat, vid, "speed_max_kn", speed):
        vehicle["speed"] = quantitative(speed, "KNT", "kn")
    if extras:
        vehicle["additionalProperty"] = extras
    if same_out:
        vehicle["sameAs"] = same_out
    vehicle["subjectOf"] = {"@type": "Dataset", "@id": DATASET_ID}
    vehicle["publisher"] = {
        "@type": "Organization",
        "name": "ResearchVessels.org",
        "url": SITE + "/",
    }
    webpage = {
        "@type": "WebPage",
        "@id": canonical,
        "url": canonical,
        "name": name + " · ResearchVessels.org",
        "inLanguage": "en",
        "isPartOf": {"@id": DATASET_ID},
        "mainEntity": {"@id": vehicle_id},
        "breadcrumb": {"@id": breadcrumb_id},
    }
    breadcrumb = {
        "@type": "BreadcrumbList",
        "@id": breadcrumb_id,
        "itemListElement": [
            {
                "@type": "ListItem",
                "position": 1,
                "name": "Vessel directory",
                "item": SITE + "/vessels.html",
            },
            {
                "@type": "ListItem",
                "position": 2,
                "name": name,
                "item": canonical,
            },
        ],
    }
    return {
        "@context": "https://schema.org",
        "@graph": [vehicle, webpage, breadcrumb],
    }


class Catalog:
    def __init__(self):
        vessels = load_json(ROOT / "data" / "vessels.json")
        self.by_id = {row["id"]: row for row in vessels}
        extra = load_json(ROOT / "data" / "vessel_extra.json")
        self.extra = extra.get("vessels") or {}
        self.aliases = extra.get("aliases") or {}
        self.platform_aliases = extra.get("platform_aliases") or {}
        self.status = (load_json(ROOT / "data" / "vessel_status.json").get("vessels") or {})
        self.links = (load_json(ROOT / "data" / "vessel_links.json").get("links") or {})
        self.specs = SC.merge_specs_map(load_json(ROOT / "data" / "vessel_specs.json").get("vessels") or {})
        self.overlay_vessels = (SC.load_overlay().get("vessels") or {})
        self.rebuilds = (load_json(ROOT / "data" / "rebuilds.json").get("rebuilds") or {})
        self.legacy = legacy_ids((ROOT / "data" / "legacy_shipids.js").read_text(encoding="utf-8"))
        self.spec_conflicts = {}
        conflict_path = ROOT / "data" / "review" / "specs_conflicts.json"
        if conflict_path.exists():
            for row in load_json(conflict_path).get("conflicts") or []:
                if isinstance(row, dict) and row.get("vessel_id") and row.get("field"):
                    self.spec_conflicts.setdefault((row["vessel_id"], row["field"]), []).append(row)
        uw_path = ROOT / "data" / "underway_sensors.json"
        adcp_path = ROOT / "data" / "adcp.json"
        self.underway = {}
        self.underway_labels = {}
        if uw_path.exists():
            uw_doc = load_json(uw_path)
            self.underway = uw_doc.get("vessels") or {}
            self.underway_labels = uw_doc.get("labels") or {}
        self.adcp = (load_json(adcp_path).get("vessels") or {}) if adcp_path.exists() else {}
        self.schedules = {}
        sched_path = ROOT / "data" / "schedules.json"
        if sched_path.exists():
            self.schedules = (load_json(sched_path).get("ships") or {})
        link_path = ROOT / "data" / "r2r" / "links" / "index.json"
        self.r2r_links = {}
        self.r2r_link_as_of = ""
        if link_path.exists():
            link_doc = load_json(link_path)
            self.r2r_links = (link_doc.get("vessels") or {})
            self.r2r_link_as_of = link_doc.get("as_of") or ""
        self.intl_schedules = {}
        intl_path = ROOT / "data" / "schedules" / "intl" / "index.json"
        if intl_path.exists():
            self.intl_schedules = (load_json(intl_path).get("ships") or {})
        self.woce = {}
        self.woce_retrieved = ""
        self.woce_source_url = ""
        woce_path = ROOT / "data" / "woce" / "cruises.json"
        if woce_path.exists():
            woce_doc = load_json(woce_path)
            self.woce = woce_doc.get("vessels") or {}
            self.woce_retrieved = woce_doc.get("retrieved") or ""
            self.woce_source_url = woce_doc.get("source_url") or ""
        self.cchdo_repeat = {}
        self.cchdo_repeat_retrieved = ""
        self.cchdo_repeat_source_url = ""
        repeat_path = ROOT / "data" / "cchdo_repeat" / "cruises.json"
        if repeat_path.exists():
            repeat_doc = load_json(repeat_path)
            self.cchdo_repeat = repeat_doc.get("vessels") or {}
            self.cchdo_repeat_retrieved = repeat_doc.get("retrieved") or ""
            self.cchdo_repeat_source_url = repeat_doc.get("source_url") or ""
        self.glodap_carina = {}
        self.glodap_carina_retrieved = ""
        self.glodap_carina_source_url = ""
        carbon_path = ROOT / "data" / "glodap_carina" / "cruises.json"
        if carbon_path.exists():
            carbon_doc = load_json(carbon_path)
            self.glodap_carina = carbon_doc.get("vessels") or {}
            self.glodap_carina_retrieved = carbon_doc.get("retrieved") or ""
            self.glodap_carina_source_url = carbon_doc.get("source_url") or ""
        self.stage4 = {}
        self.stage4_retrieved = ""
        self.stage4_source_url = ""
        stage4_path = ROOT / "data" / "stage4" / "cruises.json"
        if stage4_path.exists():
            stage4_doc = load_json(stage4_path)
            self.stage4 = stage4_doc.get("vessels") or {}
            self.stage4_retrieved = stage4_doc.get("retrieved") or ""
            self.stage4_source_url = stage4_doc.get("source_url") or ""

    def payload(self, vid: str) -> dict:
        data = {
            "vessel": self.by_id.get(vid),
            "extra": self.extra.get(vid),
            "status": self.status.get(vid),
            "link": self.links.get(vid),
            "specs": (self.specs.get(vid) or {}).get("fields"),
            "rebuild": self.rebuilds.get(vid),
            "legacy": self.legacy.get(vid) or [],
            "year_line": YEAR_LINE.get(vid),
            "party_line": PARTY_LINE.get(vid),
        }
        if vid in self.underway:
            data["underway"] = self.underway.get(vid)
        if vid in self.schedules:
            data["schedule_preview"] = self.schedules.get(vid)
        if vid in self.r2r_links:
            data["r2r_links"] = self.r2r_links.get(vid)
        if vid in self.woce:
            data["woce"] = self.woce.get(vid)
        if vid in self.cchdo_repeat:
            data["cchdo_repeat"] = self.cchdo_repeat.get(vid)
        if vid in self.glodap_carina:
            data["glodap_carina"] = self.glodap_carina.get(vid)
        if vid in self.stage4:
            data["stage4"] = self.stage4.get(vid)
        return data

    def content_ids(self) -> list:
        return sorted(vid for vid in self.by_id if vid not in self.platform_aliases)

    def stub_ids(self) -> list:
        ids = set(self.platform_aliases) | set(self.aliases)
        return sorted(ids)


def r2r_catalog_html(cat: "Catalog", vid: str) -> str:
    """Counts and links only. The cruise table stays on vessel.html."""
    row = cat.r2r_links.get(vid)
    if not isinstance(row, dict) or not row.get("cruises"):
        return ""
    cruises = int(row.get("cruises") or 0)
    doi = int(row.get("with_doi") or 0)
    reports = int(row.get("cruises_with_report") or 0)
    awards = int(row.get("cruises_with_award") or 0)
    data_n = int(row.get("cruises_with_data") or 0)
    y0, y1 = row.get("first_year"), row.get("last_year")
    span = ""
    if isinstance(y0, int) and isinstance(y1, int):
        span = " from " + str(y0) + " to " + str(y1)
    sentence = (
        str(cruises) + " cruises" + span + ". " + str(doi) + " of " + str(cruises)
        + " have a DOI. " + str(reports) + " have a report link, " + str(awards)
        + " have an NSF award link, and " + str(data_n) + " have a data repository link."
    )
    as_of = cat.r2r_link_as_of if isinstance(cat.r2r_link_as_of, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", cat.r2r_link_as_of) else ""
    vessel_url = safe_url(row.get("vessel_url"))
    if not (vessel_url.startswith("https://www.rvdata.us/") or vessel_url.startswith("https://service.rvdata.us/")):
        vessel_url = ""
    bits = []
    if vessel_url:
        bits.append(link(vessel_url, "R2R vessel record"))
    bits.append('<a href="' + esc("/vessel.html?id=" + quote(vid) + "#cruises") + '">Open the cruise list</a>')
    credit = "Rolling Deck to Repository (R2R), CC0."
    if as_of:
        credit += " Snapshot as of " + as_of + "."
    return (
        '<section class="card mt-4" id="r2r-catalog" aria-labelledby="r2r-catalog-h"><div class="card-body">'
        '<h2 class="h5 card-title" id="r2r-catalog-h">R2R cruise catalog</h2>'
        '<p class="mb-2">' + esc(sentence) + "</p>"
        '<p class="small mb-2">' + " · ".join(bits) + "</p>"
        '<p class="small text-body-secondary mb-0">' + esc(credit) + "</p>"
        "</div></section>"
    )


def _woce_unknown(value) -> str:
    if value in (None, ""):
        return "unknown"
    return str(value)


def _woce_lines(value) -> str:
    if not isinstance(value, list) or not value:
        return "unknown"
    return ", ".join(str(item) for item in value if str(item))


def woce_section_html(cat: "Catalog", vid: str) -> str:
    """WOCE cruise rows from the oceandata.org index. Unknown fields stay unknown."""
    bucket = cat.woce.get(vid)
    if not isinstance(bucket, dict):
        return ""
    cruises = bucket.get("cruises") or []
    if not isinstance(cruises, list) or not cruises:
        return ""
    names = [str(name) for name in (bucket.get("display_ship_names") or []) if str(name)]
    retrieved = cat.woce_retrieved if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(cat.woce_retrieved or "")) else ""
    source = safe_url(cat.woce_source_url) or "https://www.oceandata.org/data/woce/cruises.json"
    n = len(cruises)
    probable_n = sum(1 for row in cruises if isinstance(row, dict) and row.get("confidence") == "probable")
    intro = (
        str(n)
        + (" cruise" if n == 1 else " cruises")
        + " in the oceandata.org WOCE cruise index "
        + ("links" if n == 1 else "link")
        + " to this ship."
    )
    if retrieved:
        intro += " Index retrieved " + retrieved + "."
    name_line = ""
    if names:
        name_line = "The index lists this ship as " + ", ".join(names) + "."
    probable_line = ""
    if probable_n:
        probable_line = (
            str(probable_n)
            + (" cruise is" if probable_n == 1 else " cruises are")
            + " a probable match. Probable matches are labeled Probable."
        )
    rows = []
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        expo = str(cruise.get("expocode") or "")
        href = safe_url(cruise.get("url"))
        expect = "https://www.oceandata.org/woce-data/cruise/" + expo + "/"
        if href != expect:
            href = ""
        expo_html = link(href, expo) if href else esc(expo or "unknown")
        start_html = esc(_woce_unknown(cruise.get("start")))
        end_html = esc(_woce_unknown(cruise.get("end")))
        line_html = esc(_woce_lines(cruise.get("lines")))
        confidence = cruise.get("confidence")
        if confidence == "probable":
            match_html = '<span class="badge text-bg-warning">Probable</span>'
        elif confidence == "high":
            match_html = "High"
        else:
            match_html = "unknown"
        note = cruise.get("match_note")
        if isinstance(note, str) and note.strip():
            match_html += '<div class="small text-body-secondary">' + esc(note.strip()) + "</div>"
        rows.append(
            "<tr><td data-label=\"Expocode\">" + expo_html
            + "</td><td class=\"text-nowrap\" data-label=\"Start\">" + start_html
            + "</td><td class=\"text-nowrap\" data-label=\"End\">" + end_html
            + "</td><td data-label=\"Line\">" + line_html
            + "</td><td data-label=\"Match\">" + match_html + "</td></tr>"
        )
    if not rows:
        return ""
    parts = [
        '<section class="card mt-4 rv-anchor" id="woce" aria-labelledby="woce-h"><div class="card-body">',
        '<h2 class="h5 card-title" id="woce-h">WOCE cruises</h2>',
        '<p class="mb-2">' + esc(intro) + "</p>",
    ]
    if name_line:
        parts.append('<p class="mb-2">' + esc(name_line) + "</p>")
    if probable_line:
        parts.append('<p class="mb-2">' + esc(probable_line) + "</p>")
    notes = []
    for cruise in cruises:
        if isinstance(cruise, dict) and isinstance(cruise.get("match_note"), str) and cruise.get("match_note").strip():
            note = cruise["match_note"].strip()
            if note not in notes:
                notes.append(note)
    for note in notes:
        parts.append('<p class="mb-2">' + esc(note) + "</p>")
    parts.append(
        '<div class="table-responsive"><table class="table table-sm small bg-body border mb-2 rv-woce-table">'
        '<caption class="visually-hidden">WOCE cruises linked to this ship</caption>'
        '<thead class="table-light"><tr>'
        '<th scope="col">Expocode</th><th scope="col">Start</th><th scope="col">End</th>'
        '<th scope="col">Line</th><th scope="col">Match</th>'
        "</tr></thead><tbody>"
        + "".join(rows)
        + "</tbody></table></div>"
    )
    credit = "Source: " + link(source, "oceandata.org WOCE cruise index") + ". Unknown dates and lines stay unknown."
    parts.append('<p class="small text-body-secondary mb-0">' + credit + "</p>")
    parts.append("</div></section>")
    return "".join(parts)


def cchdo_repeat_section_html(cat: "Catalog", vid: str) -> str:
    """CCHDO repeat hydrography rows. Unknown fields stay unknown."""
    bucket = cat.cchdo_repeat.get(vid)
    if not isinstance(bucket, dict):
        return ""
    cruises = bucket.get("cruises") or []
    if not isinstance(cruises, list) or not cruises:
        return ""
    names = [str(name) for name in (bucket.get("display_ship_names") or []) if str(name)]
    retrieved = cat.cchdo_repeat_retrieved if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(cat.cchdo_repeat_retrieved or "")) else ""
    source = safe_url(cat.cchdo_repeat_source_url) or "https://cchdo.ucsd.edu/api/v1/cruise/all"
    n = len(cruises)
    probable_n = sum(1 for row in cruises if isinstance(row, dict) and row.get("confidence") == "probable")
    intro = (
        str(n)
        + (" CCHDO repeat hydrography cruise" if n == 1 else " CCHDO repeat hydrography cruises")
        + " "
        + ("links" if n == 1 else "link")
        + " to this ship."
    )
    if retrieved:
        intro += " CCHDO list retrieved " + retrieved + "."
    name_line = ""
    if names:
        name_line = "CCHDO lists this ship as " + ", ".join(names) + "."
    probable_line = ""
    if probable_n:
        probable_line = (
            str(probable_n)
            + (" cruise is" if probable_n == 1 else " cruises are")
            + " a probable match. Probable matches are labeled Probable."
        )
    rows = []
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        expo = str(cruise.get("expocode") or "")
        href = safe_url(cruise.get("url"))
        expect = "https://cchdo.ucsd.edu/cruise/" + expo
        if href != expect:
            href = ""
        expo_html = link(href, expo) if href else esc(expo or "unknown")
        start_html = esc(_woce_unknown(cruise.get("start")))
        end_html = esc(_woce_unknown(cruise.get("end")))
        line_html = esc(_woce_lines(cruise.get("lines")))
        confidence = cruise.get("confidence")
        if confidence == "probable":
            match_html = '<span class="badge text-bg-warning">Probable</span>'
        elif confidence == "high":
            match_html = "High"
        else:
            match_html = "unknown"
        note = cruise.get("match_note")
        if isinstance(note, str) and note.strip():
            match_html += '<div class="small text-body-secondary">' + esc(note.strip()) + "</div>"
        rows.append(
            "<tr><td data-label=\"Expocode\">" + expo_html
            + "</td><td class=\"text-nowrap\" data-label=\"Start\">" + start_html
            + "</td><td class=\"text-nowrap\" data-label=\"End\">" + end_html
            + "</td><td data-label=\"Line\">" + line_html
            + "</td><td data-label=\"Match\">" + match_html + "</td></tr>"
        )
    if not rows:
        return ""
    parts = [
        '<section class="card mt-4 rv-anchor" id="cchdo-repeat" aria-labelledby="cchdo-repeat-h"><div class="card-body">',
        '<h2 class="h5 card-title" id="cchdo-repeat-h">CCHDO repeat hydrography cruises</h2>',
        '<p class="mb-2">' + esc(intro) + "</p>",
    ]
    if name_line:
        parts.append('<p class="mb-2">' + esc(name_line) + "</p>")
    if probable_line:
        parts.append('<p class="mb-2">' + esc(probable_line) + "</p>")
    notes = []
    for cruise in cruises:
        if isinstance(cruise, dict) and isinstance(cruise.get("match_note"), str) and cruise.get("match_note").strip():
            note = cruise["match_note"].strip()
            if note not in notes:
                notes.append(note)
    for note in notes:
        parts.append('<p class="mb-2">' + esc(note) + "</p>")
    parts.append(
        '<div class="table-responsive"><table class="table table-sm small bg-body border mb-2 rv-cchdo-repeat-table">'
        '<caption class="visually-hidden">CCHDO repeat hydrography cruises linked to this ship</caption>'
        '<thead class="table-light"><tr>'
        '<th scope="col">Expocode</th><th scope="col">Start</th><th scope="col">End</th>'
        '<th scope="col">Line</th><th scope="col">Match</th>'
        "</tr></thead><tbody>"
        + "".join(rows)
        + "</tbody></table></div>"
    )
    credit = "Source: " + link(source, "CCHDO cruise list") + ". Unknown dates and lines stay unknown."
    parts.append('<p class="small text-body-secondary mb-0">' + credit + "</p>")
    parts.append("</div></section>")
    return "".join(parts)


def glodap_carina_section_html(cat: "Catalog", vid: str) -> str:
    """GLODAP and CARINA rows. Unknown fields stay unknown."""
    bucket = cat.glodap_carina.get(vid)
    if not isinstance(bucket, dict):
        return ""
    cruises = bucket.get("cruises") or []
    if not isinstance(cruises, list) or not cruises:
        return ""
    names = [str(name) for name in (bucket.get("display_ship_names") or []) if str(name)]
    retrieved = cat.glodap_carina_retrieved if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(cat.glodap_carina_retrieved or "")) else ""
    source = safe_url(cat.glodap_carina_source_url) or "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html"
    n = len(cruises)
    probable_n = sum(1 for row in cruises if isinstance(row, dict) and row.get("confidence") == "probable")
    intro = (
        str(n)
        + (" GLODAP or CARINA cruise" if n == 1 else " GLODAP or CARINA cruises")
        + " "
        + ("links" if n == 1 else "link")
        + " to this ship."
    )
    if retrieved:
        intro += " Cruise tables retrieved " + retrieved + "."
    name_line = ""
    if names:
        name_line = "The cruise tables list this ship as " + ", ".join(names) + "."
    probable_line = ""
    if probable_n:
        probable_line = (
            str(probable_n)
            + (" cruise is" if probable_n == 1 else " cruises are")
            + " a probable match. Probable matches are labeled Probable."
        )
    rows = []
    allowed = (
        "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html",
        "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/CARINA/Carina_table.html",
    )
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        cruise_id = str(cruise.get("cruise_id") or "")
        href = safe_url(cruise.get("url"))
        if href not in allowed and not (href or "").startswith("https://cchdo.ucsd.edu/cruise/"):
            href = ""
        id_html = link(href, cruise_id) if href else esc(cruise_id or "unknown")
        start_html = esc(_woce_unknown(cruise.get("start")))
        end_html = esc(_woce_unknown(cruise.get("end")))
        program_html = esc(cruise.get("program") or "unknown")
        confidence = cruise.get("confidence")
        if confidence == "probable":
            match_html = '<span class="badge text-bg-warning">Probable</span>'
        elif confidence == "high":
            match_html = "High"
        else:
            match_html = "unknown"
        note = cruise.get("match_note")
        if isinstance(note, str) and note.strip():
            match_html += '<div class="small text-body-secondary">' + esc(note.strip()) + "</div>"
        rows.append(
            "<tr><td data-label=\"Cruise\">" + id_html
            + "</td><td class=\"text-nowrap\" data-label=\"Start\">" + start_html
            + "</td><td class=\"text-nowrap\" data-label=\"End\">" + end_html
            + "</td><td data-label=\"Program\">" + program_html
            + "</td><td data-label=\"Match\">" + match_html + "</td></tr>"
        )
    if not rows:
        return ""
    parts = [
        '<section class="card mt-4 rv-anchor" id="glodap-carina" aria-labelledby="glodap-carina-h"><div class="card-body">',
        '<h2 class="h5 card-title" id="glodap-carina-h">GLODAP and CARINA cruises</h2>',
        '<p class="mb-2">' + esc(intro) + "</p>",
    ]
    if name_line:
        parts.append('<p class="mb-2">' + esc(name_line) + "</p>")
    if probable_line:
        parts.append('<p class="mb-2">' + esc(probable_line) + "</p>")
    notes = []
    for cruise in cruises:
        if isinstance(cruise, dict) and isinstance(cruise.get("match_note"), str) and cruise.get("match_note").strip():
            note = cruise["match_note"].strip()
            if note not in notes:
                notes.append(note)
    for note in notes:
        parts.append('<p class="mb-2">' + esc(note) + "</p>")
    parts.append(
        '<div class="table-responsive"><table class="table table-sm small bg-body border mb-2 rv-glodap-carina-table">'
        '<caption class="visually-hidden">GLODAP and CARINA cruises linked to this ship</caption>'
        '<thead class="table-light"><tr>'
        '<th scope="col">Cruise</th><th scope="col">Start</th><th scope="col">End</th>'
        '<th scope="col">Program</th><th scope="col">Match</th>'
        "</tr></thead><tbody>"
        + "".join(rows)
        + "</tbody></table></div>"
    )
    credit = "Source: " + link(source, "GLODAP cruise table") + ". Unknown dates stay unknown."
    parts.append('<p class="small text-body-secondary mb-0">' + credit + "</p>")
    parts.append("</div></section>")
    return "".join(parts)


def stage4_section_html(cat: "Catalog", vid: str) -> str:
    """Hydrostation S, BATS, Line P, HOT, and CARINA rows. Unknown fields stay unknown."""
    bucket = cat.stage4.get(vid)
    if not isinstance(bucket, dict):
        return ""
    cruises = bucket.get("cruises") or []
    if not isinstance(cruises, list) or not cruises:
        return ""
    names = [str(name) for name in (bucket.get("display_ship_names") or []) if str(name)]
    retrieved = cat.stage4_retrieved if re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(cat.stage4_retrieved or "")) else ""
    source = safe_url(cat.stage4_source_url) or "https://cchdo.ucsd.edu/api/v1/cruise/all"
    n = len(cruises)
    probable_n = sum(1 for row in cruises if isinstance(row, dict) and row.get("confidence") == "probable")
    intro = (
        str(n)
        + (" time series or CARINA cruise" if n == 1 else " time series or CARINA cruises")
        + " "
        + ("links" if n == 1 else "link")
        + " to this ship. Rows are labeled by program, including Hydrostation S and BATS."
    )
    if retrieved:
        intro += " Sources retrieved " + retrieved + "."
    name_line = ""
    if names:
        name_line = "The source tables list this ship as " + ", ".join(names) + "."
    probable_line = ""
    if probable_n:
        probable_line = (
            str(probable_n)
            + (" cruise is" if probable_n == 1 else " cruises are")
            + " a probable match. Probable matches are labeled Probable."
        )
    rows = []
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        cruise_id = str(cruise.get("cruise_id") or "")
        href = safe_url(cruise.get("url"))
        if href != "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/CARINA/Carina_table.html" and not (href or "").startswith("https://cchdo.ucsd.edu/cruise/") and not (href or "").startswith("https://cchdo.ucsd.edu/data/"):
            href = ""
        id_html = link(href, cruise_id) if href else esc(cruise_id or "unknown")
        start_html = esc(_woce_unknown(cruise.get("start")))
        end_html = esc(_woce_unknown(cruise.get("end")))
        program_html = esc(cruise.get("program") or "unknown")
        confidence = cruise.get("confidence")
        if confidence == "probable":
            match_html = '<span class="badge text-bg-warning">Probable</span>'
        elif confidence == "high":
            match_html = "High"
        else:
            match_html = "unknown"
        note = cruise.get("match_note")
        if isinstance(note, str) and note.strip():
            match_html += '<div class="small text-body-secondary">' + esc(note.strip()) + "</div>"
        rows.append(
            "<tr><td data-label=\"Cruise\">" + id_html
            + "</td><td class=\"text-nowrap\" data-label=\"Start\">" + start_html
            + "</td><td class=\"text-nowrap\" data-label=\"End\">" + end_html
            + "</td><td data-label=\"Program\">" + program_html
            + "</td><td data-label=\"Match\">" + match_html + "</td></tr>"
        )
    if not rows:
        return ""
    parts = [
        '<section class="card mt-4 rv-anchor" id="time-series" aria-labelledby="time-series-h"><div class="card-body">',
        '<h2 class="h5 card-title" id="time-series-h">Hydrostation S, BATS, Line P, HOT, and CARINA cruises</h2>',
        '<p class="mb-2">' + esc(intro) + "</p>",
    ]
    if name_line:
        parts.append('<p class="mb-2">' + esc(name_line) + "</p>")
    if probable_line:
        parts.append('<p class="mb-2">' + esc(probable_line) + "</p>")
    notes = []
    for cruise in cruises:
        if isinstance(cruise, dict) and isinstance(cruise.get("match_note"), str) and cruise.get("match_note").strip():
            note = cruise["match_note"].strip()
            if note not in notes:
                notes.append(note)
    for note in notes:
        parts.append('<p class="mb-2">' + esc(note) + "</p>")
    parts.append(
        '<div class="table-responsive"><table class="table table-sm small bg-body border mb-2 rv-stage4-table">'
        '<caption class="visually-hidden">Hydrostation S, BATS, Line P, HOT, and CARINA cruises linked to this ship</caption>'
        '<thead class="table-light"><tr>'
        '<th scope="col">Cruise</th><th scope="col">Start</th><th scope="col">End</th>'
        '<th scope="col">Program</th><th scope="col">Match</th>'
        "</tr></thead><tbody>"
        + "".join(rows)
        + "</tbody></table></div>"
    )
    credit = "Source: " + link(source, "CCHDO cruise list") + ". Unknown dates stay unknown. Reversed intervals stay as published."
    parts.append('<p class="small text-body-secondary mb-0">' + credit + "</p>")
    parts.append("</div></section>")
    return "".join(parts)


def badge(status: str) -> str:
    return (
        f'<span class="badge {STATUS_CLASS[status]}" data-status="{esc(status)}" '
        f'title="{esc(STATUS_HELP[status])}">{esc(status)}</span>'
    )


def _schedule_lists(preview: dict) -> list:
    parts = []
    for label, key in (("Next", "next"), ("Recent", "recent")):
        rows = preview.get(key) or []
        if not rows:
            continue
        parts.append('<h3 class="h6 mt-3">' + esc(label) + "</h3><ul class=\"list-unstyled mb-2\">")
        for row in rows:
            if not isinstance(row, dict):
                continue
            title = esc(row.get("title") or row.get("entry_kind") or "entry")
            if row.get("title_en"):
                title += " (" + esc(row.get("title_en"))
                if row.get("title_en_unreviewed"):
                    title += ", unreviewed"
                title += ")"
            start = esc(row.get("start") or "")
            end = esc(row.get("end") or "")
            status = esc(row.get("status") or "")
            bits = '<span class="text-nowrap">' + start + "</span>"
            if end:
                bits += ' to <span class="text-nowrap">' + end + "</span>"
            bits += " · " + title
            if status:
                bits += " · " + status
            parts.append("<li>" + bits + "</li>")
        parts.append("</ul>")
    return parts


def schedule_section_html(cat: Catalog, vid: str) -> str:
    """US preview stays as published. International rows are listed when that ship has them.

    A card must not say there are no compiled entries when the international shard has rows.
    The US schedule index does not contain those rows.
    """
    us = cat.schedules.get(vid) or {}
    intl = cat.intl_schedules.get(vid) or {}
    us_n = us.get("n") or 0
    intl_n = intl.get("n") or 0
    href = "/schedule.html?kind=ship&ship=" + quote(vid)
    if intl_n:
        href += "&intl=1"
    parts = [
        '<section class="card mt-4 rv-anchor" id="schedule" aria-labelledby="schedule-h"><div class="card-body">',
        '<h2 id="schedule-h" class="h5 card-title">Schedule</h2>',
    ]
    if us_n:
        parts.append('<p class="small text-body-secondary">' + esc(str(us_n)) + " compiled entries.</p>")
        parts.extend(_schedule_lists(us))
    if intl_n:
        sentence = str(intl_n) + (" international compiled entries." if us_n else " compiled entries.")
        parts.append('<p class="small text-body-secondary">' + esc(sentence) + "</p>")
        parts.extend(_schedule_lists(intl))
    if not us_n and not intl_n:
        parts.append('<p class="small text-body-secondary">No compiled schedule entries for this ship yet.</p>')
    parts.append(
        '<p class="mb-0"><a href="' + esc(href) + '">All compiled schedule entries for this ship</a></p></div></section>'
    )
    return "".join(parts)


def dl_rows(rows: list) -> str:
    parts = []
    for label, html in rows:
        if not html:
            continue
        parts.append(
            '<dt class="col-5 col-sm-4 fw-normal text-body-secondary">'
            + esc(label)
            + '</dt><dd class="col-7 col-sm-8 mb-1 text-break">'
            + html
            + "</dd>"
        )
    return "".join(parts)


def operator_confirm_html(field: dict) -> str:
    if not field.get("needs_operator_confirmation"):
        return ""
    html = (
        ' <span class="rv-spec-confirm badge rounded-pill">'
        + esc(SC.CONFIRM_LABEL)
        + "</span>"
    )
    alts = field.get("alternates") or []
    if not alts:
        return html
    items = []
    for alt in alts:
        if not isinstance(alt, dict):
            continue
        bits = []
        if alt.get("value") not in (None, ""):
            piece = str(alt["value"])
            if alt.get("unit"):
                piece += " " + str(alt["unit"])
            bits.append(piece)
        if alt.get("published_text"):
            bits.append(str(alt["published_text"]))
        item = esc(" | ".join(bits) if bits else "other published figure")
        as_of = str(alt.get("as_of") or "")
        if re.fullmatch(r"\d{4}(-\d{2}){0,2}", as_of):
            item += f' <span class="text-body-secondary">as of {esc(as_of)}</span>'
        href = safe_url(alt.get("source_url"))
        if href:
            item += " " + link(href, "source")
        items.append("<li>" + item + "</li>")
    if items:
        html += (
            '<details class="rv-spec-alternates"><summary>'
            + esc("Other published figures")
            + "</summary><ul>"
            + "".join(items)
            + "</ul></details>"
        )
    return html


def source_badge(url: str) -> str:
    href = public_url(url)
    if not href:
        return ""
    return (
        ' <a class="small rv-spec-src" href="'
        + esc(href)
        + '"'
        + ext_attrs(href)
        + ">source</a>"
    )


def sourced_value(field: dict, key: str = "") -> str:
    text = spec_text(field, key)
    bits = esc(text)
    as_of = str(field.get("as_of") or "")
    if re.fullmatch(r"\d{4}(-\d{2}){0,2}", as_of):
        bits += f' <span class="text-body-secondary">as of {esc(as_of)}</span>'
    bits += source_badge(field.get("source_url"))
    bits += operator_confirm_html(field)
    return bits


def spec_field_visible(field, key: str = "") -> bool:
    if not isinstance(field, dict):
        return False
    if key in SPEC_FOREIGN_KEYS:
        return SF.field_has_value(field)
    if field.get("needs_operator_confirmation"):
        return True
    if field.get("value") is not None:
        return True
    return bool((field.get("published") or {}).get("text"))


def collect_spec_source_urls(field: dict) -> list:
    urls = []
    seen = set()

    def add(raw):
        href = safe_url(raw)
        if href and href not in seen:
            seen.add(href)
            urls.append(href)

    add(field.get("source_url"))
    for alt in field.get("alternates") or []:
        if isinstance(alt, dict):
            add(alt.get("source_url"))
    return urls


def sourced_specs_html(groups: list, source_urls: list) -> str:
    if not groups:
        return ""
    parts = [
        '<section class="mt-5 rv-anchor" id="sourced-specs" aria-labelledby="sourced-specs-h">',
        '<h2 class="h4 mb-3" id="sourced-specs-h">Sourced specifications</h2>',
        '<div class="row g-3 rv-sourced-specs">',
    ]
    col_class = "col-12" if len(groups) == 1 else "col-12 col-lg-6"
    for gid, glabel, rows in groups:
        heading_id = "spec-g-" + gid
        parts.append(
            '<div class="'
            + col_class
            + '">'
            '<section class="card h-100" data-spec-group="'
            + esc(gid)
            + '" aria-labelledby="'
            + esc(heading_id)
            + '">'
            '<div class="card-header py-2 bg-body-tertiary">'
            '<h3 class="h6 mb-0" id="'
            + esc(heading_id)
            + '">'
            + esc(glabel)
            + "</h3></div>"
            '<div class="card-body py-2"><dl class="row mb-0">'
            + dl_rows(rows)
            + "</dl></div></section></div>"
        )
    if source_urls:
        items = []
        for i, href in enumerate(source_urls, start=1):
            items.append(
                '<li id="spec-src-'
                + str(i)
                + '">'
                + link(href, short_url(href) or "source")
                + "</li>"
            )
        parts.append(
            '<div class="col-12">'
            '<h3 class="h6 mt-1 mb-2" id="sourced-specs-sources">Sources</h3>'
            '<ol class="small text-body-secondary mb-0 rv-spec-sources">'
            + "".join(items)
            + "</ol></div>"
        )
    parts.append("</div></section>")
    return "".join(parts)


UW_ORDER = (
    "hull_adcp",
    "meteorological_package",
    "underway_seawater",
    "echosounder",
    "gravimeter",
    "magnetometer",
    "gnss_attitude",
    "data_acquisition",
)
UH_ADCP_LIST = "https://currents.soest.hawaii.edu/uhdas_fromships_static.html"


def uw_make_model(item: dict) -> str:
    make = fold_dashes(str(item.get("make") or "")).strip()
    model = fold_dashes(str(item.get("model") or "")).strip()
    bits = []
    if make and make != "unknown":
        bits.append(make)
    if model and model != "unknown":
        bits.append(model)
    return " ".join(bits) if bits else "Unknown"


def uw_item_html(item: dict) -> str:
    label = uw_make_model(item)
    cat = str(item.get("system_category") or "")
    status = str(item.get("status") or "")
    ident = str(item.get("id") or "")
    comp = fold_dashes(str(item.get("component") or "")).strip()
    bits = ['<li class="mb-2" data-uw-item=""']
    if cat:
        bits.append(' data-uw-item-cat="' + esc(cat) + '"')
    if status:
        bits.append(' data-uw-status="' + esc(status) + '"')
    if ident:
        bits.append(' data-uw-id="' + esc(ident) + '"')
    bits.append("><div><span class=\"fw-semibold\">" + esc(label) + "</span>")
    if comp and comp != cat:
        bits.append(' <span class="text-body-secondary">(' + esc(comp) + ")</span>")
    if str(item.get("confidence") or "") == "low":
        bits.append(
            ' <span class="badge bg-warning-subtle text-warning-emphasis fw-normal ms-1">low confidence</span>'
        )
    bits.append("</div>")
    notes = fold_dashes(str(item.get("notes") or "")).strip()
    if notes:
        bits.append('<div class="text-body-secondary">' + esc(notes) + "</div>")
    src = safe_url(item.get("source_url"))
    name = fold_dashes(str(item.get("source_name") or "source")).strip() or "source"
    as_of = str(item.get("as_of") or "")
    src_html = link(src, name) if src else esc(name)
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", as_of):
        src_html += ", as of " + esc(as_of)
    bits.append('<div class="small">' + src_html + "</div></li>")
    return "".join(bits)


def uw_historical_html(items: list) -> str:
    vis = [it for it in items if it and it.get("display") is not False]
    if not vis:
        return ""
    return (
        '<details class="small mt-2" data-uw="historical"><summary>Historical / other listings</summary>'
        '<ul class="mb-0">'
        + "".join(uw_item_html(it) for it in vis)
        + "</ul></details>"
    )


def adcp_section_html(rec: dict) -> str:
    if not rec or str(rec.get("uhdas") or "") not in ("yes", "no"):
        return ""
    models = []
    for m in rec.get("adcp_models") or []:
        if isinstance(m, str):
            raw = fold_dashes(m).strip()
            paren = re.fullmatch(r"\(([^)]{1,40})\)", raw)
            models.append("(" + paren.group(1).strip() + ")" if paren else raw)
        elif isinstance(m, dict) and m.get("secondary") is True:
            models.append("(" + fold_dashes(str(m.get("model") or "")).strip() + ")")
        elif isinstance(m, dict):
            code = fold_dashes(str(m.get("model") or m.get("code") or "")).strip()
            if code:
                models.append(code)
    uh = str(rec.get("uhdas") or "")
    acq = fold_dashes(str(rec.get("adcp_acquisition") or "")).strip()[:40]
    proc = fold_dashes(str(rec.get("adcp_processing") or "")).strip()[:40]
    by = fold_dashes(str(rec.get("adcp_processing_by") or "")).strip()[:160]
    listed = str(rec.get("uhdas_on_uh_list") or "")
    if listed not in ("yes", "no"):
        listed = "yes" if uh == "yes" else "no"
    historical = rec.get("historical") is True
    hist_text = fold_dashes(str(rec.get("historical_text") or "")).strip()[:300]
    show_unknown = (
        not models
        and uh == "no"
        and acq == "unknown"
        and not historical
        and str(rec.get("fleet") or "") == "NOAA"
    )
    url = safe_url(rec.get("source_url"))
    src_label = (
        "University of Hawaii UHDAS ship list"
        if url == UH_ADCP_LIST
        else (fold_dashes(str(rec.get("source_name") or "")).strip()[:160] or "source")
    )
    as_of = str(rec.get("as_of") or "")
    notes = fold_dashes(str(rec.get("notes") or "")).strip()[:1000]
    parts = [
        '<div id="eq-adcp" class="border border-subtle rounded p-2 mb-3 bg-body-tertiary" data-section="hull-adcp">',
        '<h3 class="h6 mb-1" id="eq-adcp-h">Hull ADCP</h3>',
    ]
    if historical and hist_text:
        parts.append('<p class="small mb-1" data-adcp="historical">Historical: ' + esc(hist_text) + "</p>")
    if models or show_unknown:
        parts.append(
            '<p class="small mb-1" data-adcp="models">Hull ADCP: '
            + esc(", ".join(models) if models else "Unknown")
            + "</p>"
        )
    if acq == "UHDAS" or (not acq and uh == "yes"):
        acq_html = '<p class="small mb-1" data-adcp="acquisition">Acquisition: UHDAS'
        if listed == "no":
            acq_html += (
                ' <span class="text-body-secondary" data-adcp="uh-table">'
                "not on the UH static installation table</span>"
            )
        parts.append(acq_html + "</p>")
    elif acq:
        parts.append('<p class="small mb-1" data-adcp="acquisition">Acquisition: ' + esc(acq) + "</p>")
        if listed == "no":
            parts.append(
                '<p class="small mb-1" data-adcp="uh-list">Not on the public UHDAS list</p>'
            )
    elif uh == "no":
        parts.append(
            '<p class="small mb-1" data-adcp="acquisition">Not on the public UHDAS list</p>'
        )
    else:
        parts.append('<p class="small mb-1" data-adcp="acquisition">Acquisition: UHDAS</p>')
    if proc:
        proc_html = '<p class="small mb-1" data-adcp="processing">Processing: ' + esc(proc)
        if by:
            proc_html += ", by " + esc(by)
        parts.append(proc_html + "</p>")
    portals = rec.get("adcp_data_portals")
    if isinstance(portals, list):
        links = []
        for portal in portals:
            if not isinstance(portal, dict):
                continue
            name = fold_dashes(str(portal.get("name") or "")).strip()[:80]
            if not name:
                continue
            href = safe_url(portal.get("url"))
            links.append(link(href, name) if href else esc(name))
        parts.append(
            '<p class="small mb-1" data-adcp="data">Data: '
            + (", ".join(links) if links else "not confirmed")
            + "</p>"
        )
    src_html = link(url, src_label) if url else esc(src_label)
    as_bit = ", as of " + esc(as_of) + "." if re.fullmatch(r"\d{4}-\d{2}-\d{2}", as_of) else "."
    parts.append('<p class="small mb-0" data-adcp="source">Source: ' + src_html + as_bit + "</p>")
    if notes:
        parts.append('<p class="small text-body-secondary mt-1 mb-0" data-adcp="notes">' + esc(notes) + "</p>")
    parts.append("</div>")
    return "".join(parts)


def underway_section_html(cat: Catalog, vid: str) -> str:
    rec = cat.underway.get(vid)
    if not rec:
        return ""
    labels = cat.underway_labels or {}
    items = [it for it in (rec.get("items") or []) if isinstance(it, dict)]
    by = {key: {"current": [], "historical": []} for key in UW_ORDER}
    for it in items:
        key = str(it.get("system_category") or "")
        if key not in by:
            continue
        if it.get("display") is False:
            continue
        if it.get("status") == "current":
            by[key]["current"].append(it)
        elif it.get("status") == "historical":
            by[key]["historical"].append(it)
    notes = rec.get("category_notes") if isinstance(rec.get("category_notes"), dict) else {}
    parts = [
        '<section class="card mt-4" id="eq-underway" aria-labelledby="eq-underway-h">',
        '<div class="card-body">',
        '<h2 class="h5 card-title" id="eq-underway-h">Underway systems</h2>',
        '<p class="small text-body-secondary mb-2">Public operator, UNOLS, NOAA, R2R, and University of Hawaii listings. Categories with no public source are omitted.</p>',
    ]
    adcp_html = adcp_section_html(cat.adcp.get(vid) or {})
    note = fold_dashes(str(notes.get("hull_adcp") or "")).strip()
    hist = uw_historical_html(by["hull_adcp"]["historical"])
    if adcp_html or note or hist:
        parts.append('<div data-underway-adcp="">')
        if adcp_html:
            parts.append(adcp_html)
        if note:
            parts.append('<p class="small mb-1" data-uw-note="hull_adcp">' + esc(note) + "</p>")
        if hist:
            parts.append(hist)
        parts.append("</div>")
    for key in UW_ORDER:
        if key == "hull_adcp":
            continue
        G = by[key]
        note = fold_dashes(str(notes.get(key) or "")).strip()
        if not G["current"] and not G["historical"] and not note:
            continue
        label = fold_dashes(str(labels.get(key) or key))
        parts.append('<div class="border border-subtle rounded p-2 mb-3 bg-body-tertiary" data-uw-cat="' + esc(key) + '">')
        parts.append('<h3 class="h6 mb-1">' + esc(label) + "</h3>")
        if note:
            parts.append('<p class="small mb-1" data-uw-note="' + esc(key) + '">' + esc(note) + "</p>")
        if G["current"]:
            parts.append('<ul class="small mb-0">' + "".join(uw_item_html(it) for it in G["current"]) + "</ul>")
        hist = uw_historical_html(G["historical"])
        if hist:
            parts.append(hist)
        parts.append("</div>")
    parts.append("</div></section>")
    return "".join(parts)


def page_html(cat: Catalog, vid: str) -> str:
    vessel = cat.by_id[vid]
    extra = cat.extra.get(vid) or {}
    status_row = cat.status.get(vid) or {}
    link_row = cat.links.get(vid) or {}
    spec_fields = ((cat.specs.get(vid) or {}).get("fields") or {})
    name = fold_dashes(str(vessel.get("name") or vid))
    status = norm_status(status_row.get("status") if status_row.get("status") is not None else vessel.get("status"))
    owner, operator, party = party_names(vid, vessel)
    party_source = safe_url(party.get("source")) if party else ""

    def party_html(value: str) -> str:
        if not value:
            return ""
        if party_source:
            return esc(value) + " " + link(party_source, "source")
        return esc(value)

    year_label, year_value, year = year_shown(vid, vessel)
    year_html = ""
    year_note = ""
    if year:
        year_html = esc(year["value"])
        if year.get("source"):
            year_html += " " + link(year["source"], "source")
        year_note = year.get("note") or ""
    elif year_value:
        year_html = esc(year_value)

    length_label, length_value, length_field, length_key = length_shown(spec_fields, vessel)
    length_html = ""
    promoted = set()
    if length_key in ("loa_m", "length_m") and length_field:
        length_html = sourced_value(length_field)
        promoted.add(length_key)
    elif length_key == "len" and vessel.get("len") not in (None, ""):
        length_html = esc(num_text(vessel.get("len")) + " m")

    berth_field = spec_field(spec_fields, "science_berths")
    if berth_field and berth_field.get("value") is not None:
        berth_html = sourced_value(berth_field)
        promoted.add("science_berths")
    elif vessel.get("berths") not in (None, ""):
        berth_html = esc(vessel.get("berths"))
    else:
        berth_html = ""

    gt_value, gt_field, gt_key = gt_shown(spec_fields, vessel)
    if gt_key == "gross_tonnage_itc" and gt_field:
        gt_html = sourced_value(gt_field)
        promoted.add("gross_tonnage_itc")
    elif gt_key == "gt" and vessel.get("gt") not in (None, ""):
        gt_html = esc(vessel.get("gt"))
    else:
        gt_html = ""

    web = public_url(vessel.get("url"))
    inst = public_url(link_row.get("institution_url"))
    is_legacy = web.startswith("https://researchvessels.org/") or web.startswith("http://researchvessels.org/")
    if is_legacy:
        web = ""
    web_html = ""
    if inst:
        web_html = link(inst, short_url(inst))
        if web and not urls_equal(web, inst):
            web_html += f'<br><span class="small">{link(web, short_url(web))}</span>'
    elif web:
        web_html = link(web, short_url(web))

    ices = vessel.get("ices") if re.fullmatch(r"[0-9A-Z]{4}", str(vessel.get("ices") or "")) else ""
    ices_html = link(ices_href(ices), ices) if ices else ""
    former_ices = vessel.get("ices_former") if isinstance(vessel.get("ices_former"), list) else []
    ices_former_html = ", ".join(
        link(ices_href(code), code)
        for code in former_ices
        if re.fullmatch(r"[0-9A-Z]{4}", str(code or ""))
    )
    wod = str(vessel.get("wod") or "")
    wod_html = ""
    if re.fullmatch(r"[1-9][0-9]{0,5}", wod):
        wod_list = "https://www.ncei.noaa.gov/data/oceans/nodc/codelists/platformlist.txt"
        wod_html = esc(wod) + " " + link(wod_list, "NCEI platform list")
    qid = vessel.get("wikidata") if re.fullmatch(r"Q[1-9][0-9]*", str(vessel.get("wikidata") or "")) else ""
    wiki = safe_url(vessel.get("wikipedia"))

    legacy = cat.legacy.get(vid) or []
    rvorg = str(vessel.get("rvorg") or "")
    if rvorg and rvorg not in legacy:
        legacy_label = "researchvessels.org shipID " + rvorg
    elif legacy:
        legacy_label = "researchvessels.org shipID " + ", ".join(legacy)
    else:
        legacy_label = ""

    basis = status_row.get("status_basis")
    if not basis:
        basis = (
            "The legacy registry marks it out of service."
            if status == "Retired"
            else "Legacy record: not yet verified against a current source."
        )
    status_html = badge(status) + " <span class=\"small\">" + esc(basis) + "</span>"
    checked = status_row.get("status_date")
    if isinstance(checked, str) and re.fullmatch(r"\d{4}-\d{2}-\d{2}", checked):
        status_html += f' <span class="small text-body-secondary">Checked {esc(checked)}.</span>'
    status_url = safe_url(status_row.get("status_url"))
    source_name = status_source_label(status_row.get("status_source") or "")
    if status_url:
        status_html += ' <span class="small text-body-secondary">Source: ' + link(status_url, source_name or "source") + ".</span>"
    elif source_name:
        status_html += f' <span class="small text-body-secondary">Source: {esc(source_name)}.</span>'
    if status == "Unconfirmed":
        status_html += ' <span class="small text-body-secondary">Shown as unverified, not as active.</span>'

    schedule = status_row.get("schedule") if isinstance(status_row.get("schedule"), dict) else None
    sched_html = ""
    if schedule and safe_url(schedule.get("url")):
        kind = "unols" if schedule.get("kind") == "unols" else "operator"
        label = "see UNOLS vessel schedules" if kind == "unols" else "see operator page"
        sched_html = f'<a href="{esc(safe_url(schedule.get("url")))}"{ext_attrs(safe_url(schedule.get("url")))} data-schedule="{kind}">{esc(label)}</a>'
        if kind == "unols":
            klass = status_row.get("unols_class")
            klass_bit = ", UNOLS class " + esc(klass) if isinstance(klass, str) and re.fullmatch(r"[A-Z]", klass) else ""
            sched_html += (
                f' <span class="small text-body-secondary">(U.S. Academic Research Fleet{klass_bit}; '
                "current schedules are in Marine Facilities Planning, which replaced the retired UNOLS STRS)</span>"
            )
    r2r = safe_url(status_row.get("r2r_url")) if isinstance(status_row.get("r2r_url"), str) and status_row.get("r2r_url", "").startswith("https://www.rvdata.us/") else ""
    r2r_html = link(r2r, "R2R vessel record") if r2r else ""

    variants = vessel.get("name_variants") if isinstance(vessel.get("name_variants"), list) else []
    former = vessel.get("former_names") if isinstance(vessel.get("former_names"), list) else []
    also = "; ".join(str(item) for item in variants if item)
    former_html = esc("; ".join(str(item) for item in former if item))

    rebuild = cat.rebuilds.get(vid) or {}
    rebuild_html = '<span class="text-body-secondary">not recorded</span>'
    rebuilt_value = rebuilt_shown(rebuild, vessel)
    if rebuilt_value:
        note = str(rebuild.get("rebuilt_note") or "")
        rebuild_html = esc(rebuilt_value + ((" (" + note + ")") if note else ""))
        src = public_url(rebuild.get("rebuilt_source_url"))
        if src:
            rebuild_html += " " + link(src, "source")

    who_rows = [
        ("Status", status_html),
        ("Owner", party_html(str(owner) if owner else "")),
        ("Operator", party_html(str(operator) if operator else "")),
        ("Homeport", esc(vessel.get("homeport")) if vessel.get("homeport") else ""),
        ("Flag / country", esc(vessel.get("country")) if vessel.get("country") else ""),
        ("Schedule", sched_html),
        ("R2R", r2r_html),
    ]
    id_rows = [
        ("IMO", esc(vessel.get("imo")) if vessel.get("imo") else ""),
        ("MMSI", esc(vessel.get("mmsi")) if vessel.get("mmsi") else ""),
        ("Former MMSI", esc(vessel.get("mmsi_former")) if isinstance(vessel.get("mmsi_former"), str) and vessel.get("mmsi_former") else ""),
        ("Call sign", esc(vessel.get("cs")) if vessel.get("cs") else ""),
        ("Former call sign", esc(vessel.get("cs_former")) if isinstance(vessel.get("cs_former"), str) and vessel.get("cs_former") else ""),
        ("ICES platform code", ices_html),
        ("Former ICES platform code", ices_former_html),
        ("WOD platform code", wod_html),
        ("Hull number", esc(vessel.get("hull")) if vessel.get("hull") else ""),
        ("Also written", esc(also) if also else ""),
        ("Former names", former_html),
        (length_label, length_html),
        (year_label, year_html),
        ("Rebuilt", rebuild_html),
        ("Gross tonnage", gt_html),
        ("Science berths", berth_html),
        ("Website", web_html),
        ("Wikipedia", link(wiki, "article") if wiki else ""),
        ("Wikidata", link("https://www.wikidata.org/wiki/" + qid, qid) if qid else ""),
        ("Legacy ID", esc(legacy_label) if legacy_label else ""),
        ("Registry ID", esc(vid)),
        ("Autonomy", esc(vessel.get("autonomy")) if vessel.get("autonomy") else ""),
        ("Autonomy basis", esc(vessel.get("autonomy_basis")) if vessel.get("autonomy_basis") else ""),
    ]
    filled = sum(1 for key in TIER2 if vessel.get(key) not in (None, ""))
    src_shown = sources_line(vessel)
    src_html = f" Sources: {esc(src_shown)}." if src_shown else ""

    keyed_rows = {}
    source_urls = []
    source_seen = set()

    def remember_source(raw):
        href = public_url(raw)
        if href and href not in source_seen:
            source_seen.add(href)
            source_urls.append(href)

    for key, field in spec_fields.items():
        if key in promoted or not spec_field_visible(field, key):
            continue
        label = SPEC_LABELS.get(key, key.replace("_", " "))
        keyed_rows[key] = (label, sourced_value(field, key))
        for href in collect_spec_source_urls(field):
            remember_source(href)

    extra_rows = []
    for row in extra.get("specs") or []:
        if not isinstance(row, dict) or not row.get("label"):
            continue
        label = str(row.get("label"))
        low = label.lower()
        if "loa_m" in promoted and low in ("length", "length overall", "loa"):
            continue
        if "science_berths" in promoted and low == "science berths":
            continue
        value = esc(row.get("value"))
        if row.get("note"):
            value += f' <span class="text-body-secondary">({esc(row.get("note"))})</span>'
        value += source_badge(row.get("source_url"))
        extra_rows.append((label, value))
        remember_source(row.get("source_url"))

    spec_groups = SF.assemble_display_groups(keyed_rows, extra_rows, SPEC_LABELS)

    history = []
    for event in extra.get("timeline") or []:
        if not isinstance(event, dict):
            continue
        when = esc(event.get("date"))
        what = esc(event.get("event"))
        src = link(event.get("source_url"), "source") if safe_url(event.get("source_url")) else ""
        history.append(
            "<tr><td class=\"text-nowrap\">"
            + when
            + "</td><td>"
            + what
            + "</td><td>"
            + src
            + "</td></tr>"
        )

    relations = []
    for rel in extra.get("relations") or []:
        if not isinstance(rel, dict):
            continue
        other = str(rel.get("id") or "")
        other_name = (cat.by_id.get(other) or {}).get("name") or other
        if other in cat.platform_aliases:
            href = "/platform.html?id=" + quote(cat.platform_aliases[other])
        elif other in cat.by_id and other not in cat.platform_aliases:
            href = "/vessels/" + other + ".html"
        else:
            href = ""
        label = str(rel.get("rel") or "related").replace("_", " ")
        bit = esc(label[:1].upper() + label[1:]) + ": "
        if href:
            bit += f'<a href="{esc(href)}">{esc(other_name)} ({esc(other)})</a>'
        else:
            bit += esc(other_name)
        extra_bits = []
        if rel.get("text"):
            extra_bits.append(str(rel.get("text")).strip())
        if rel.get("note"):
            extra_bits.append(str(rel.get("note")).strip())
        if extra_bits:
            joined = extra_bits[0]
            for more in extra_bits[1:]:
                if joined and joined[-1] not in ".!?":
                    joined += "."
                joined += " " + more
            bit += ". " + esc(joined)
        relations.append("<li>" + bit + "</li>")

    name_history = []
    for item in extra.get("name_history") or []:
        if isinstance(item, dict):
            name_history.append(esc(item.get("years")) + " " + esc(item.get("name") or item.get("text") or ""))
        elif item:
            name_history.append(esc(item))

    sources = []
    for src in extra.get("sources") or []:
        if not isinstance(src, dict) or not src.get("title") or is_vc_text(src.get("title")):
            continue
        href = public_url(src.get("url"))
        sources.append(link(href, src.get("title")) if href else esc(src.get("title")))

    tour_html = ""
    if vid == "MV-0423":
        tour_html = '<p class="small mb-2"><a href="/panotour/rvhrsharp/">Take a virtual tour of R/V Hugh R. Sharp</a></p>\n'
    note_html = ""
    status_note = extra.get("status_note") if isinstance(extra.get("status_note"), dict) else None
    if status_note and status_note.get("text"):
        note_html = '<div class="alert alert-secondary small" role="note">' + esc(status_note.get("text"))
        cited = []
        for src in status_note.get("sources") or []:
            if not isinstance(src, dict) or not src.get("title") or is_vc_text(src.get("title")):
                continue
            href = public_url(src.get("url"))
            cited.append(link(href, src.get("title")) if href else esc(src.get("title")))
        if cited:
            note_html += " Sources: " + "; ".join(cited) + "."
        note_html += "</div>"
    if year_note:
        note_html += '<div class="alert alert-secondary small" role="note">' + esc(year_note) + "</div>"

    ais = bool(vessel.get("ais") or vessel.get("imo") or vessel.get("mmsi"))
    pills = [badge(status), '<span class="badge bg-primary-subtle text-primary-emphasis">' + esc(vessel.get("type") or "Vessel") + "</span>"]
    if vessel.get("autonomy"):
        pills.append('<span class="badge text-bg-primary">' + esc(vessel.get("autonomy")) + "</span>")
    if vessel.get("country"):
        pills.append('<span class="badge bg-primary-subtle text-primary-emphasis">' + esc(vessel.get("country")) + "</span>")
    pills.append(
        '<span class="badge text-bg-success">AIS-queryable</span>'
        if ais
        else '<span class="badge text-bg-warning">No IMO/MMSI yet</span>'
    )

    desc_bits = [f"{name} ({vid})"]
    if vessel.get("imo"):
        desc_bits.append("IMO " + str(vessel.get("imo")))
    if vessel.get("mmsi"):
        desc_bits.append("MMSI " + str(vessel.get("mmsi")))
    if operator:
        desc_bits.append("Operator: " + str(operator))
    desc_bits.append("Status: " + status)
    description = ". ".join(desc_bits[:1] + desc_bits[1:])
    if not description.endswith("."):
        description += "."
    description = fold_dashes(description)[:180]

    canonical = f"{SITE}/vessels/{vid}.html"
    interactive = "/vessel.html?id=" + quote(vid)
    graph = page_json_ld(
        cat,
        vid,
        name=name,
        description=description,
        canonical=canonical,
        status=status,
        vessel=vessel,
        spec_fields=spec_fields,
        owner=owner,
        operator=operator,
        year_label=year_label,
        year_value=year_value,
        length_label=length_label,
        length_value=length_value,
        length_key=length_key,
        rebuilt_value=rebuilt_value,
        ices=ices,
        wod=wod if wod_html else "",
        qid=qid,
        wiki=wiki,
        r2r=r2r,
        inst=inst,
        legacy=legacy,
    )

    spec_block = sourced_specs_html(spec_groups, source_urls)
    underway_block = underway_section_html(cat, vid)
    if underway_block:
        spec_block = (spec_block + "\n" if spec_block else "") + underway_block
    history_block = ""
    if history:
        history_block = (
            '<h2 class="h4 mt-5 mb-3">History</h2><div class="table-responsive">'
            '<table class="table table-sm small bg-body border mb-0"><caption class="visually-hidden">Vessel history</caption>'
            '<thead class="table-light"><tr><th scope="col">Date</th><th scope="col">Event</th><th scope="col">Source</th></tr></thead><tbody>'
            + "".join(history)
            + "</tbody></table></div>"
        )
    rel_block = "<ul>" + "".join(relations) + "</ul>" if relations else ""
    if rel_block:
        rel_block = '<h2 class="h4 mt-5 mb-3">Related records</h2>' + rel_block
    names_block = ""
    if name_history:
        names_block = '<h2 class="h4 mt-5 mb-3">Names</h2><ul>' + "".join("<li>" + item + "</li>" for item in name_history) + "</ul>"
    source_block = ""
    if sources:
        source_block = '<p class="small text-body-secondary mt-3 mb-0">Sources: ' + " · ".join(sources) + "</p>"
    schedule_block = schedule_section_html(cat, vid)
    r2r_catalog_block = r2r_catalog_html(cat, vid)
    if r2r_catalog_block:
        r2r_catalog_block = "\n" + r2r_catalog_block
    woce_block = woce_section_html(cat, vid)
    if woce_block:
        woce_block = "\n" + woce_block
    repeat_block = cchdo_repeat_section_html(cat, vid)
    if repeat_block:
        repeat_block = "\n" + repeat_block
    carbon_block = glodap_carina_section_html(cat, vid)
    if carbon_block:
        carbon_block = "\n" + carbon_block
    stage4_block = stage4_section_html(cat, vid)
    if stage4_block:
        stage4_block = "\n" + stage4_block

    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta http-equiv="Content-Security-Policy" content="{CSP}">
<title>{esc(name)} · ResearchVessels.org</title>
<link rel="canonical" href="{esc(canonical)}">
<meta name="description" content="{esc(description)}">
{social_meta(name + " · ResearchVessels.org", description, canonical)}
<link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/assets/favicon-32.png" type="image/png" sizes="32x32">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png" sizes="180x180">
<script src="/assets/theme.js"></script>
<link rel="stylesheet" href="{BOOT_CSS}" integrity="{BOOT_CSS_SRI}" crossorigin="anonymous">
<link rel="stylesheet" href="/assets/style.css">
<script src="{BOOT_JS}" integrity="{BOOT_JS_SRI}" crossorigin="anonymous" defer></script>
<script src="/assets/app.js"></script>
<script type="application/ld+json">
{json_ld(graph)}
</script>
</head>
<body class="d-flex flex-column min-vh-100 bg-body-tertiary">
<a class="visually-hidden-focusable position-absolute top-0 start-0 m-2 px-3 py-2 bg-body text-body rounded z-3" href="#content">Skip to content</a>
<nav class="navbar navbar-expand-lg navbar-dark bg-dark sticky-top" aria-label="Main navigation"><div class="container">
 <a class="navbar-brand fw-semibold d-flex align-items-center gap-2" href="/index.html"><img src="/assets/logo-rv.svg" width="32" height="32" alt="ResearchVessels.org"><span>ResearchVessels.org</span></a>
 <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#mainNav" aria-controls="mainNav" aria-expanded="false" aria-label="Toggle navigation"><span class="navbar-toggler-icon"></span></button>
 <div class="collapse navbar-collapse" id="mainNav"><ul class="navbar-nav ms-auto">
  <li class="nav-item"><a class="nav-link" href="/index.html">Home</a></li>
  <li class="nav-item"><a class="nav-link" href="/guide.html">Start here</a></li>
  <li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle active" id="navShips" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="navShipsMenu">Ships</button><ul class="dropdown-menu dropdown-menu-dark" id="navShipsMenu" aria-labelledby="navShips">
   <li><a class="dropdown-item active" aria-current="page" href="/vessels.html">Vessels</a></li>
   <li><a class="dropdown-item" href="/fleet.html">Fleet</a></li>
   <li><a class="dropdown-item" href="/uncrewed.html">Uncrewed</a></li>
   <li><a class="dropdown-item" href="/platforms.html">Platforms</a></li>
   <li><a class="dropdown-item" href="/institutions.html">Institutions</a></li>
   <li><a class="dropdown-item" href="/vans.html">Lab vans</a></li>
  </ul></li>
  <li class="nav-item"><a class="nav-link" href="/map.html">Ship map</a></li>
  <li class="nav-item"><a class="nav-link" href="/schedule.html">Schedules</a></li>
  <li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle" id="navScientists" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="navScientistsMenu">For scientists</button><ul class="dropdown-menu dropdown-menu-dark" id="navScientistsMenu" aria-labelledby="navScientists">
   <li><a class="dropdown-item" href="/ship-time.html">Get ship time</a></li>
   <li><a class="dropdown-item" href="/schedule.html">Cruise schedules</a></li>
   <li><a class="dropdown-item" href="/equipment-search.html">Equipment search</a></li>
   <li><a class="dropdown-item" href="/manuals.html">Manuals</a></li>
  </ul></li>
  <li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle" id="navTechnicians" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="navTechniciansMenu">For technicians</button><ul class="dropdown-menu dropdown-menu-dark" id="navTechniciansMenu" aria-labelledby="navTechnicians">
   <li><a class="dropdown-item" href="/manuals.html">Manuals</a></li>
   <li><a class="dropdown-item" href="/equipment-search.html">Equipment search</a></li>
   <li><a class="dropdown-item" href="/data-standards.html">Data standards</a></li>
   <li><a class="dropdown-item" href="/vans.html">Lab vans</a></li>
   <li><a class="dropdown-item" href="/vehicle_condition_form.html">Uncrewed Vehicle Condition Form</a></li>
  </ul></li>
  <li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle" id="navOperators" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="navOperatorsMenu">For operators</button><ul class="dropdown-menu dropdown-menu-dark" id="navOperatorsMenu" aria-labelledby="navOperators">
   <li><a class="dropdown-item" href="/operators.html">Operator portal</a></li>
   <li><a class="dropdown-item" href="/vehicle_condition_form.html">Uncrewed Vehicle Condition Form</a></li>
  </ul></li>
  <li class="nav-item dropdown"><button type="button" class="nav-link dropdown-toggle" id="navAbout" data-bs-toggle="dropdown" aria-expanded="false" aria-controls="navAboutMenu">About</button><ul class="dropdown-menu dropdown-menu-dark" id="navAboutMenu" aria-labelledby="navAbout">
   <li><a class="dropdown-item" href="/about.html">About</a></li>
   <li><a class="dropdown-item" href="/resources.html">Resources</a></li>
   <li><a class="dropdown-item" href="/data-standards.html">Data standards</a></li>
   <li><a class="dropdown-item" href="/faq.html">FAQ</a></li>
  </ul></li>
 </ul></div>
</div></nav>
<div class="alert alert-warning rounded-0 border-0 border-bottom small text-center py-1 mb-0" role="note">Beta: ship details are still being checked with operators, and some published sources disagree. See a mistake? <a class="alert-link" href="/operators.html#specform-op-body">Use the PDF form</a> or email <a class="alert-link" href="mailto:ships@oceandata.org">ships@oceandata.org</a>.</div>
<main id="content" class="container py-4 flex-grow-1">
<nav aria-label="breadcrumb"><ol class="breadcrumb small mb-2"><li class="breadcrumb-item"><a href="/vessels.html">Vessel directory</a></li><li class="breadcrumb-item active" aria-current="page">{esc(name)}</li></ol></nav>
<h1 class="mb-2">{esc(name)}</h1>
<p class="d-flex flex-wrap gap-1">{' '.join(pills)}</p>
<p class="small text-body-secondary">Registry id {esc(vid)}. Charts, cruise tracks, and cruise lists are on the <a href="{esc(interactive)}">interactive vessel page</a>.</p>
{tour_html}{note_html}
<div class="row g-4">
 <div class="col-12 col-lg-6"><section class="card h-100"><div class="card-body"><h2 class="h5 card-title">Who and where</h2><dl class="row mb-0">{dl_rows(who_rows)}</dl></div></section></div>
 <div class="col-12 col-lg-6"><section class="card h-100"><div class="card-body"><h2 class="h5 card-title">Identity and specs</h2><dl class="row mb-2">{dl_rows(id_rows)}</dl>
 <p class="small text-body-secondary mb-0">Registry fields filled: <strong>{filled} of {len(TIER2)}</strong> (not a check of accuracy).{src_html}</p>
 </div></section></div>
</div>
{schedule_block}{r2r_catalog_block}{woce_block}{repeat_block}{carbon_block}{stage4_block}
{spec_block}
{names_block}
{history_block}
{rel_block}
{source_block}
<h2 class="h4 mt-5 mb-3">Use this record</h2>
<p><a class="btn btn-outline-primary" href="{esc(interactive)}">Open the interactive page</a> <a class="btn btn-outline-primary" href="/operators.html?id={esc(quote(vid))}">Update this vessel (operator portal)</a></p>
<p class="mt-2 mb-2"><button type="button" class="btn btn-outline-primary" id="rv-specform-download">{SPEC_FORM_BUTTON}</button></p>
<p class="small text-body-secondary mb-2" id="rv-specform-help">{esc(SPEC_FORM_HELP)}</p>
<script type="application/json" id="rv-specform-prefill">{specform_json(specform_payload(vid, name, spec_fields, ((cat.overlay_vessels.get(vid) or {}).get("fields") or {})))}</script>
{SPEC_FORM_BOOT}
<p class="small mt-2 mb-2"><a id="rv-submit-correct" href="/operators.html?vessel={esc(quote(vid))}#update-h">Suggest a correction</a></p>
<p class="small text-body-secondary mb-0">Or email corrections to <a href="mailto:ships@oceandata.org">ships@oceandata.org</a>. Every change is reviewed before it appears. See <a href="/about.html#governance">how corrections and verification work</a>.</p>
</main>
<footer class="bg-dark text-white-50 py-4 mt-auto"><div class="container">
 <div class="col-12"><strong class="text-white">Contact:</strong> <a class="link-light" href="mailto:ships@oceandata.org">ships@oceandata.org</a></div>
 <div class="col-12 small"><a class="link-light" href="/manuals.html">Manuals and calibration</a></div>
 <div class="col-12 small"><a class="link-light" href="/data-standards.html">Data standards and tools</a></div>
 <div class="col-12 small"><a class="link-light" href="/ship-time.html">How to get ship time</a></div>
 <div class="col-12 small"><a class="link-light" href="/schedule.html">Schedules</a></div>
 <div class="col-12 small">An independently curated public ledger of research platforms, cruises, and where to find their data. Data compiled by Doug White / researchvessels.org. <a class="link-light" href="/about.html#license">Data license: CC BY 4.0</a> (upstream sources have their own licenses).</div>
 <div class="col-12 small">If you find this site useful, you can <a class="link-light" href="https://paypal.me/theCPUGuru" target="_blank" rel="noopener">support it on PayPal</a>.</div>
</div></footer>
{BEACON}</body>
</html>
"""


def stub_html(cat: Catalog, vid: str) -> str:
    if vid in cat.platform_aliases:
        target = "/platform.html?id=" + quote(str(cat.platform_aliases[vid]))
        canonical = SITE + target
        message = "This vessel record now lives on its platform page."
    else:
        dest = str(cat.aliases[vid])
        target = "/vessels/" + dest + ".html"
        canonical = SITE + target
        message = "This record was merged into " + dest + "."
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="robots" content="noindex">
<meta http-equiv="Content-Security-Policy" content="{STUB_CSP}">
<title>This page has moved · ResearchVessels.org</title>
<meta property="og:locale" content="en">
<link rel="canonical" href="{esc(canonical)}">
<script src="/assets/legacy-redirect.js" data-target="{esc(target)}"></script>
<noscript><meta http-equiv="refresh" content="0;url={esc(target)}"></noscript>
</head>
<body style="font-family:system-ui,sans-serif;margin:2rem">
<p>{esc(message)} If you are not redirected, go to <a href="{esc(target)}">{esc(canonical)}</a>.</p>
{BEACON}</body>
</html>
"""


def expected_files(cat: Catalog) -> dict:
    files = {vid: page_html(cat, vid) for vid in cat.content_ids()}
    files.update({vid: stub_html(cat, vid) for vid in cat.stub_ids()})
    return files


def load_meta() -> dict:
    if not META_PATH.exists():
        return {"pages": {}}
    data = load_json(META_PATH)
    pages = data.get("pages") if isinstance(data, dict) else None
    return {"pages": pages or {}}


def fresh_meta(cat: Catalog, previous: dict) -> dict:
    pages = {}
    old = previous.get("pages") or {}
    for vid in cat.content_ids():
        digest = content_hash(cat.payload(vid))
        prior = old.get(vid) or {}
        if prior.get("sha256") == digest and re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(prior.get("lastmod") or "")):
            lastmod = prior["lastmod"]
        else:
            lastmod = TODAY
        pages[vid] = {"sha256": digest, "lastmod": lastmod}
    return {
        "note": "sha256 of the source records for each static vessel page. lastmod changes only when that hash changes. tools/build_vessel_pages.py maintains this file.",
        "pages": pages,
    }


def meta_text(meta: dict) -> str:
    return json.dumps(meta, ensure_ascii=False, indent=1) + "\n"


def sitemap_text(existing: str, meta: dict) -> str:
    lines = existing.splitlines(keepends=True)
    start = next(i for i, line in enumerate(lines) if "vessel.html?id=" in line or "/vessels/MV-" in line)
    end = start
    while end < len(lines) and ("vessel.html?id=" in lines[end] or "/vessels/MV-" in lines[end]):
        end += 1
    block = []
    for vid in sorted(meta["pages"]):
        lastmod = meta["pages"][vid]["lastmod"]
        loc = f"{SITE}/vessels/{vid}.html"
        block.append(f"  <url><loc>{loc}</loc><lastmod>{lastmod}</lastmod></url>\n")
    return "".join(lines[:start] + block + lines[end:])


def write_outputs(files: dict, meta: dict, sitemap: str) -> None:
    VESSELS_DIR.mkdir(exist_ok=True)
    expected = {f"{vid}.html" for vid in files}
    for path in VESSELS_DIR.glob("*.html"):
        if path.name not in expected:
            path.unlink()
    for vid, html in files.items():
        path = VESSELS_DIR / f"{vid}.html"
        if not path.exists() or path.read_text(encoding="utf-8") != html:
            path.write_text(html, encoding="utf-8")
    META_PATH.write_text(meta_text(meta), encoding="utf-8")
    SITEMAP_PATH.write_text(sitemap, encoding="utf-8")


def check(cat: Catalog) -> int:
    fails = []
    files = expected_files(cat)
    previous = load_meta()
    meta = fresh_meta(cat, previous)
    if meta_text(meta) != (META_PATH.read_text(encoding="utf-8") if META_PATH.exists() else ""):
        fails.append("data/vessel_pages_meta.json does not match the source records")
    if not SITEMAP_PATH.exists() or sitemap_text(SITEMAP_PATH.read_text(encoding="utf-8"), meta) != SITEMAP_PATH.read_text(encoding="utf-8"):
        fails.append("sitemap.xml vessel URLs do not match the static pages")
    on_disk = {path.name for path in VESSELS_DIR.glob("*.html")} if VESSELS_DIR.exists() else set()
    expected_names = {vid + ".html" for vid in files}
    if on_disk != expected_names:
        fails.append("vessels/ file list does not match the registry (" + str(len(on_disk ^ expected_names)) + " names)")
    stale = []
    for vid, html in files.items():
        path = VESSELS_DIR / f"{vid}.html"
        if not path.exists() or path.read_text(encoding="utf-8") != html:
            stale.append(vid)
            if len(stale) >= 8:
                break
    if stale:
        fails.append("stale or missing pages: " + ", ".join(stale))
    if fails:
        print("FAIL vessel pages")
        for item in fails:
            print(" " + item)
        return 1
    print("ok vessel pages (" + str(len(cat.content_ids())) + " pages, " + str(len(cat.stub_ids())) + " stubs)")
    return 0


def self_test() -> int:
    fails = []

    def check_case(name, cond):
        if not cond:
            fails.append(name)
        print(("ok " if cond else "FAIL ") + name)

    check_case("every spec label key is in a display group", set(SPEC_LABELS) <= SF.display_grouped_keys())
    check_case("escape", esc('A & B <script>"\'') == "A &amp; B &lt;script&gt;&quot;&#39;")
    check_case("fold dash", "\u2013" not in fold_dashes("1997\u20132023") and fold_dashes("1997\u20132023") == "1997-2023")
    check_case("drop javascript", safe_url("javascript:alert(1)") == "")
    check_case("drop protocol relative", safe_url("//evil.example/a") == "")
    check_case("keep https", safe_url("https://www.whoi.edu/ship") == "https://www.whoi.edu/ship")
    check_case("external attrs", 'target="_blank"' in ext_attrs("https://www.whoi.edu/ship") and ext_attrs("https://researchvessels.org/about.html") == "")
    cat = Catalog()
    armstrong = page_html(cat, "MV-0690")
    check_case("armstrong delivery", "2015-09-23" in armstrong and "Directory year built is 1992, which differs from this 2015 delivery." in armstrong)
    check_case("armstrong length sourced", "72.542" in armstrong and "83.5" not in armstrong)
    check_case("armstrong no cruise table", "Cruise history" not in armstrong and 'href="/vessel.html?id=MV-0690"' in armstrong and "<table" not in (armstrong.split('id="r2r-catalog"', 1)[-1].split("</section>", 1)[0] if 'id="r2r-catalog"' in armstrong else ""))
    sars = page_html(cat, "MV-0344")
    sars_card = sars.split('id="schedule"', 1)[-1].split("</section>", 1)[0]
    check_case(
        "foreign ship card lists international cruises",
        "MV-0344" in cat.intl_schedules
        and "No compiled schedule entries for this ship yet." not in sars_card
        and "compiled entries." in sars_card
        and "/schedule.html?kind=ship&amp;ship=MV-0344&amp;intl=1" in sars_card,
    )
    armstrong_card = armstrong.split('id="schedule"', 1)[-1].split("</section>", 1)[0]
    check_case("us ship card does not force the international shard", "&amp;intl=1" not in armstrong_card)
    check_case("armstrong dashes", "\u2013" not in armstrong and "\u2014" not in armstrong)
    if "MV-0112" in cat.r2r_links:
        atlantis_page = page_html(cat, "MV-0112")
        catalog_bit = atlantis_page.split('id="r2r-catalog"', 1)[-1].split("</section>", 1)[0]
        check_case(
            "atlantis r2r catalog is counts and links",
            'id="r2r-catalog"' in atlantis_page
            and "R2R cruise catalog" in atlantis_page
            and "CC0" in catalog_bit
            and "Snapshot as of" in catalog_bit
            and "<table" not in catalog_bit
            and "Chief" not in catalog_bit
            and 'target="_blank"' in catalog_bit
            and 'rel="noopener"' in catalog_bit,
        )
    uncovered = next((item for item in cat.content_ids() if item not in cat.r2r_links), "")
    if uncovered:
        check_case("ship without a link file has no r2r catalog block", 'id="r2r-catalog"' not in page_html(cat, uncovered))
    check_case(
        "armstrong social meta",
        'property="og:image"' in armstrong
        and OG_IMAGE in armstrong
        and 'property="og:site_name"' in armstrong
        and "ResearchVessels.org" in armstrong
        and 'name="twitter:card"' in armstrong
        and "summary_large_image" in armstrong
        and 'property="og:type"' in armstrong
        and armstrong.count('property="og:title"') == 1,
    )
    check_case(
        "schedule section always present",
        'id="schedule"' in armstrong
        and "/schedule.html?kind=ship&amp;ship=MV-0690" in armstrong
        and 'href="/map.html">Ship map</a>' in armstrong
        and armstrong.count('href="/guide.html">Start here</a>') == 1
        and 'href="/map.html">Map/Tracks</a>' not in armstrong
        and armstrong.split('href="/map.html">Ship map</a>', 1)[-1].split("For scientists", 1)[0].count('href="/schedule.html">Schedules</a>') == 1
        and "Cruise schedules" in armstrong.split('id="navScientistsMenu"', 1)[-1].split("</ul>", 1)[0],
    )
    theme_i = armstrong.find('src="/assets/theme.js"')
    boot_i = armstrong.find("bootstrap@5.3.9/dist/css/bootstrap.min.css")
    check_case("armstrong theme pre-paint", theme_i != -1 and boot_i != -1 and theme_i < boot_i and 'src="/assets/app.js"' in armstrong)
    check_case(
        "armstrong bootstrap sri",
        f'href="{BOOT_CSS}" integrity="{BOOT_CSS_SRI}" crossorigin="anonymous"' in armstrong
        and f'src="{BOOT_JS}" integrity="{BOOT_JS_SRI}" crossorigin="anonymous"' in armstrong,
    )
    check_case("armstrong beacon", armstrong.count(BEACON) == 1 and armstrong.rstrip().endswith("</html>"))
    check_case(
        "armstrong footer paypal",
        'href="https://paypal.me/theCPUGuru" target="_blank" rel="noopener">support it on PayPal</a>' in armstrong
        and "If you find this site useful, you can" in armstrong
        and "buy me a beer" not in armstrong.lower(),
    )
    check_case(
        "beta banner",
        "Beta:" in armstrong
        and "Prototype." not in armstrong
        and "mockups" not in armstrong
        and "Sailwx" not in armstrong
        and 'href="/operators.html#specform-op-body"' in armstrong
        and "Use the PDF form" in armstrong
        and 'target="_blank"' not in armstrong.split("Use the PDF form", 1)[0][-400:],
    )
    sikuliaq = page_html(cat, "MV-0988")
    check_case(
        "sikuliaq preferred",
        "2014-06-06" in sikuliaq
        and "University of Alaska Fairbanks" in sikuliaq
        and "differs" not in sikuliaq
        and "Delivered" in sikuliaq,
    )
    oregon = page_html(cat, "MV-0760")
    check_case("oregon commissioned", "1975-03-12" in oregon and "1967" not in oregon and "differs" not in oregon)
    stub = stub_html(cat, "MV-0054")
    check_case("platform stub", 'content="noindex"' in stub and "/platform.html?id=whoi-alvin" in stub and "canonical" in stub)
    merged = stub_html(cat, "MV-0192")
    check_case("merged stub", "/vessels/MV-0191.html" in merged and "noindex" in merged)
    hostile = esc("<img src=x onerror=alert(1)>")
    check_case("hostile text", "<" not in hostile and "onerror" in hostile)
    check_case("json ld breakout", "\\u003c" in json_ld({"name": "</script><script>alert(1)"}))

    atlantis_html = page_html(cat, "MV-0112")
    check_case(
        "atlantis underway section",
        'id="eq-underway"' in atlantis_html
        and "Underway systems" in atlantis_html
        and 'id="eq-adcp"' in atlantis_html
        and "EM124" in atlantis_html
        and "Historical / other listings" in atlantis_html,
    )
    check_case(
        "underway boxes use theme tokens",
        'border border-subtle rounded p-2 mb-3 bg-body-tertiary' in atlantis_html
        and 'text-bg-light' not in atlantis_html.split('id="eq-underway"', 1)[-1],
    )
    check_case(
        "unconfirmed badge uses body tokens",
        STATUS_CLASS["Unconfirmed"] == "bg-body-secondary text-body border border-secondary"
        and "text-bg-light" not in STATUS_CLASS["Unconfirmed"],
    )
    sav_html = page_html(cat, "MV-0923")
    sav_uw = sav_html.split('id="eq-underway"', 1)[-1] if 'id="eq-underway"' in sav_html else ""
    check_case(
        "savannah underway scs",
        "NOAA SCS" in sav_uw and 'data-uw-cat="data_acquisition"' in sav_uw,
    )
    check_case("underway no dash", "\u2013" not in atlantis_html and "\u2014" not in sav_html)
    atlantis = ld_script(atlantis_html)
    atl_v = ld_node(atlantis, "Vehicle") or {}
    atl_types = {node.get("@type") for node in (atlantis or {}).get("@graph") or []}
    atl_ids = {item.get("propertyID"): item.get("value") for item in atl_v.get("identifier") or []}
    atl_len = ((ld_prop(atl_v, "Length overall") or {}).get("value") or {})
    atl_same = atl_v.get("sameAs") or []
    atl_blob = json.dumps(atlantis)
    check_case(
        "atlantis json ld",
        atlantis is not None
        and "Vehicle" in atl_types
        and "BreadcrumbList" in atl_types
        and "WebPage" in atl_types,
    )
    atl_page = ld_node(atlantis, "WebPage") or {}
    check_case(
        "atlantis english locale",
        'lang="en"' in atlantis_html
        and 'property="og:locale" content="en"' in atlantis_html
        and atl_v.get("inLanguage") == "en"
        and atl_page.get("inLanguage") == "en",
    )
    check_case(
        "atlantis identifiers",
        atl_ids.get("ResearchVessels.org registry id") == "MV-0112"
        and atl_ids.get("IMO") == "9105798"
        and atl_ids.get("researchvessels.org shipID") == "138",
    )
    check_case(
        "atlantis length overall",
        atl_len.get("value") == 83.515
        and atl_len.get("unitCode") == "MTR"
        and 83.5
        not in [
            ((ld_prop(atl_v, name) or {}).get("value") or {}).get("value")
            if isinstance((ld_prop(atl_v, name) or {}).get("value"), dict)
            else (ld_prop(atl_v, name) or {}).get("value")
            for name in ("Length overall", "Length")
        ],
    )
    check_case(
        "atlantis sameAs",
        "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/" in atl_same
        and all("vesselconnect.org" not in url for url in atl_same),
    )
    check_case(
        "atlantis omitted fields",
        "productionDate" not in atl_v
        and ld_prop(atl_v, "Science berths") is None
        and (ld_prop(atl_v, "Rebuilt") or {}).get("value") == "2021"
        and (ld_prop(atl_v, "Year built") or {}).get("value") == "1997",
    )
    check_case(
        "atlantis dataset link",
        (atl_v.get("subjectOf") or {}).get("@id") == DATASET_ID
        and (ld_node(atlantis, "WebPage") or {}).get("isPartOf", {}).get("@id") == DATASET_ID,
    )
    check_case(
        "atlantis html vesselconnect omitted",
        "Also on" not in atlantis_html
        and "vesselconnect.org" not in atlantis_html
        and "VesselConnect" not in atlantis_html,
    )
    slover_html = page_html(cat, "MV-0315")
    check_case(
        "slover rebuild year omits vesselconnect",
        ">2024 (refit; scope not stated)<" in slover_html
        and "vesselconnect.org" not in slover_html
        and "VesselConnect" not in slover_html
        and "Also on" not in slover_html,
    )
    western_html = page_html(cat, "MV-1138")
    check_case(
        "western flyer website empty without operator page fallback",
        "Sources: VesselConnect" not in western_html
        and "vesselconnect.org" not in western_html
        and ">Website<" not in western_html,
    )
    falkor_html = page_html(cat, "MV-0312")
    falkor_web = re.search(r"<dt[^>]*>Website</dt><dd[^>]*>(.*?)</dd>", falkor_html)
    falkor_web_html = falkor_web.group(1) if falkor_web else ""
    check_case(
        "falkor too website is a single operator link",
        falkor_web
        and falkor_web_html.count("<a ") == 1
        and "schmidtocean.org/falkortoo_specifications" in falkor_web_html
        and "<br>" not in falkor_web_html
        and "vesselconnect.org" not in falkor_html
        and urls_equal(
            "https://schmidtocean.org/falkortoo_specifications/",
            "https://schmidtocean.org/falkortoo_specifications",
        ),
    )
    check_case("atlantis json ld dashes", "\u2013" not in atl_blob and "\u2014" not in atl_blob)
    check_case(
        "atlantis omits empty foreign spec groups",
        "Persons on board (max)" not in atlantis_html
        and ld_prop(atl_v, "Classification society") is None
        and ld_prop(atl_v, "IMO DP class") is None,
    )
    check_case(
        "atlantis curated overlay fields",
        "ROV support" in atlantis_html
        and "Official registry number" not in atlantis_html
        and "Halter Marine of Pascagoula, Mississippi" in atlantis_html
        and "Her sister ships are R/V Thomas G. Tho" not in atlantis_html
        and "engineers at WHOI, the" not in atlantis_html
        and "WARL" not in atlantis_html.split('id="sourced-specs"', 1)[-1]
        and 'rel="noopener"' in atlantis_html
        and "whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications" in atlantis_html,
    )
    atl_overlay = (cat.overlay_vessels.get("MV-0112") or {}).get("fields") or {}
    atl_prefill = specform_payload(
        "MV-0112",
        "Atlantis",
        (cat.specs.get("MV-0112") or {}).get("fields") or {},
        atl_overlay,
    )
    atl_confirm = atl_prefill.get("confirm") or {}
    check_case(
        "atlantis spec form button",
        'id="rv-specform-download"' in atlantis_html
        and SPEC_FORM_BUTTON in atlantis_html
        and 'id="rv-specform-prefill"' in atlantis_html
        and 'src="/assets/specform-boot.js"' in atlantis_html
        and "<script>" not in atlantis_html
        and "'unsafe-inline'" not in (re.search(r"script-src\s+([^;]+)", atlantis_html).group(1))
        and 'href="/operators.html?vessel=MV-0112#update-h"' in atlantis_html
        and "Suggest a correction" in atlantis_html
        and "challenges.cloudflare.com" not in atlantis_html
        and "\u2013" not in SPEC_FORM_BUTTON
        and "\u2014" not in SPEC_FORM_HELP
        and atl_prefill["fields"].get("supports_rov") is True
        and atl_prefill["fields"].get("loa_m") == 83.515
        and atl_confirm.get("lab_space_m2", {}).get("needs") is True
        and atl_confirm.get("gross_tonnage_itc", {}).get("needs") is True
        and atl_confirm.get("speed_kn", {}).get("needs") is True
        and (atl_confirm.get("lab_space_m2", {}).get("alternates") or [{}])[0].get("source"),
    )
    long_alt_url = "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/"
    check_case(
        "specform alternate source keeps a full URL",
        specform_alt_source({"source": long_alt_url}) == long_alt_url
        and specform_alt_source({"source_url": long_alt_url}) == long_alt_url
        and len(long_alt_url) > 80,
    )
    check_case(
        "specform alternate source still caps a long non-URL label",
        specform_alt_source({"source_name": "A" * 90}) == "A" * 80,
    )
    atl_speed_src = ((atl_confirm.get("speed_kn") or {}).get("alternates") or [{}])[0].get("source") or ""
    check_case(
        "atlantis speed alternate keeps the full WHOI specifications URL",
        atl_speed_src == long_alt_url,
    )
    boot_js = (ROOT / "assets" / "specform-boot.js").read_text(encoding="utf-8")
    check_case(
        "spec form boot is an external file",
        "s.src='/assets/specform.js'" in boot_js
        and "textContent" in boot_js
        and "innerHTML" not in boot_js
        and "insertAdjacentHTML" not in boot_js,
    )
    fake_overlay = {
        "fuel_capacity_m3": {
            "value": 7.57,
            "needs_operator_confirmation": True,
            "alternates": [{"value": 416, "unit": "m3", "source": "https://example.org/sheet"}],
        }
    }
    fake_payload = specform_payload(
        "MV-0112",
        "Atlantis",
        (cat.specs.get("MV-0112") or {}).get("fields") or {},
        fake_overlay,
    )
    check_case(
        "specform confirm payload reads overlay flag",
        fake_payload.get("confirm", {}).get("fuel_capacity_m3", {}).get("needs") is True
        and fake_payload["confirm"]["fuel_capacity_m3"]["alternates"][0]["value"] == "416"
        and fake_payload["confirm"]["fuel_capacity_m3"]["alternates"][0]["unit"] == "m3",
    )
    anyo_html = page_html(cat, "MV-0071")
    check_case(
        "sparse spec form button",
        'id="rv-specform-download"' in anyo_html
        and "rv-specform-prefill" in anyo_html
        and 'href="/operators.html?vessel=MV-0071#update-h"' in anyo_html
        and specform_payload("MV-0071", "Anyo", (cat.specs.get("MV-0071") or {}).get("fields") or {})["fields"] == {},
    )
    check_case(
        "atlantis operator confirmation badge",
        "Sources differ; operator confirmation requested" in atlantis_html
        and "rv-spec-confirm" in atlantis_html
        and "Other published figures" in atlantis_html
        and "Laboratories: 3,517 sq. ft." in atlantis_html,
    )
    atl_specs = atlantis_html.split('id="sourced-specs"', 1)[-1].split('id="eq-underway"', 1)[0]
    check_case(
        "atlantis sourced specs are grouped cards",
        'data-spec-group="dimensions"' in atl_specs
        and 'data-spec-group="labs"' in atl_specs
        and 'id="spec-g-dimensions"' in atl_specs
        and ">Dimensions<" in atl_specs
        and ">Laboratories<" in atl_specs
        and ">Berths and crew counts<" in atl_specs
        and 'id="sourced-specs-h"' in atlantis_html
        and atl_specs.count("<section class=\"card") >= 4,
    )
    check_case(
        "atlantis empty spec groups stay hidden",
        'data-spec-group="helideck"' not in atl_specs
        and 'data-spec-group="winches"' not in atl_specs
        and ">Helideck<" not in atl_specs,
    )
    check_case(
        "atlantis sourced specs keep provenance",
        'class="small rv-spec-src"' in atl_specs
        and "whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications" in atl_specs
        and 'id="sourced-specs-sources"' in atl_specs
        and "rv-spec-sources" in atl_specs
        and atl_specs.count(">source</a>") >= 1,
    )
    manta_html = page_html(cat, "MV-0597")
    manta_specs = manta_html.split('id="sourced-specs"', 1)[-1] if 'id="sourced-specs"' in manta_html else ""
    check_case(
        "sparse sourced specs still render",
        "Moon pool" in manta_specs
        and 'data-spec-group="science_support"' in manta_specs
        and "flowergarden.noaa.gov" in manta_specs,
    )
    mirai_html = page_html(cat, "MV-0201")
    mirai_specs = mirai_html.split('id="sourced-specs"', 1)[-1] if 'id="sourced-specs"' in mirai_html else ""
    check_case(
        "international extra specs land in named groups",
        "210.0 m" in mirai_specs
        and 'data-spec-group="dimensions"' in mirai_specs
        and 'data-spec-group="tonnage"' in mirai_specs
        and 'data-spec-group="identity"' in mirai_specs
        and "Yokosuka" in mirai_specs,
    )

    def sourced_dt_count(html: str) -> int:
        if "rv-sourced-specs" not in html:
            return 0
        chunk = html.split("rv-sourced-specs", 1)[-1]
        if 'id="eq-underway"' in chunk:
            chunk = chunk.split('id="eq-underway"', 1)[0]
        if 'id="sourced-specs-sources"' in chunk:
            chunk = chunk.split('id="sourced-specs-sources"', 1)[0]
        return chunk.count("<dt ")

    packard_html = page_html(cat, "MV-0246")
    check_case("atlantis spec row count", sourced_dt_count(atlantis_html) == 49)
    sharp_html = page_html(cat, "MV-0423")
    kilo_html = page_html(cat, "MV-0524")
    sharp_tour = '<a href="/panotour/rvhrsharp/">Take a virtual tour of R/V Hugh R. Sharp</a>'
    check_case(
        "hugh r sharp page has one virtual tour link",
        sharp_html.count(sharp_tour) == 1
        and sharp_html.find("Registry id MV-0423.") < sharp_html.find(sharp_tour)
        and sharp_html.find(sharp_tour) < sharp_html.find('<div class="row g-4">'),
    )
    check_case("kilo moana page has no sharp virtual tour link", kilo_html.count(sharp_tour) == 0 and "panotour/rvhrsharp" not in kilo_html)
    check_case(
        "invalid records have no sharp virtual tour link",
        stub_html(cat, "MV-0054").count(sharp_tour) == 0
        and stub_html(cat, "MV-0192").count(sharp_tour) == 0
        and "panotour/rvhrsharp" not in stub_html(cat, "MV-0054")
        and "panotour/rvhrsharp" not in stub_html(cat, "MV-0192"),
    )
    sharp_specs = sharp_html.split('id="sourced-specs"', 1)[-1] if 'id="sourced-specs"' in sharp_html else ""
    check_case(
        "hugh r sharp sourced specs drop daiber bleed",
        "496 (Footnote 1: ITC is International Tonnage Convention.)" in sharp_html
        and "Bay Marine of Barrington, Rhode Island" in sharp_specs
        and "Delivery January 2006" in sharp_specs
        and "Dakota Creek Industries, Anacortes, Wash." in sharp_specs
        and "speed: 18 knots" not in sharp_specs
        and "Fuel Capacity: 400 gallons" not in sharp_specs
        and "Delivered in June 2014" not in sharp_specs
        and "It has a m" not in sharp_specs
        and '"speed_kn":18' not in sharp_html
        and '"fuel_capacity_m3":1.51' not in sharp_html
        and '"delivered":2006' in sharp_html,
    )
    daiber_html = page_html(cat, "MV-1177")
    daiber_specs = daiber_html.split('id="sourced-specs"', 1)[-1] if 'id="sourced-specs"' in daiber_html else ""
    check_case(
        "joanne daiber sourced specs drop sharp bleed",
        "Newton Boats" in daiber_specs
        and "Manufacturer: Newton Boats" in daiber_specs
        and "Cruising speed: 18 knots" in daiber_specs
        and "Fuel Capacity: 400 gallons" in daiber_specs
        and "Delivered in June 2014" in daiber_specs
        and "endurance of approximately 14 days" not in daiber_specs
        and "commissioned into service in May 2006" not in daiber_specs
        and "Dakota Creek Industries" not in daiber_specs
        and "depth_rating" not in daiber_specs
        and ">Speed</dt>" not in daiber_specs
        and '"speed_kn":18' not in daiber_html
        and '"hull_depth_m":200' not in daiber_html
        and '"endurance_days":14' not in daiber_html
        and '"commissioned":2006' not in daiber_html,
    )
    check_case(
        "packard drops the misread 10-day scientists figure",
        sourced_dt_count(packard_html) == 0 and 'id="sourced-specs"' not in packard_html,
    )
    check_case("manta spec row count", sourced_dt_count(manta_html) == 1)
    check_case("mirai spec row count", sourced_dt_count(mirai_html) == 6)
    foreign = json.loads((ROOT / "data/schema/vessel_specs_foreign_sample.json").read_text(encoding="utf-8"))
    foreign_groups = SF.group_filled(foreign.get("fields") or {}, SPEC_CATALOG)
    check_case(
        "foreign sample groups render",
        [g[1] for g in foreign_groups] == [g["label"] for g in SPEC_CATALOG["groups"]]
        and "yes" in spec_text(foreign["fields"]["has_moon_pool"], "has_moon_pool")
        and "no" in spec_text(foreign["fields"]["supports_hov"], "supports_hov")
        and "example.org" not in page_html(cat, "MV-0112"),
    )

    armstrong_ld = ld_script(armstrong)
    arm_v = ld_node(armstrong_ld, "Vehicle") or {}
    check_case(
        "armstrong json ld year",
        (ld_prop(arm_v, "Delivered") or {}).get("value") == "2015-09-23"
        and ld_prop(arm_v, "Year built") is None
        and "productionDate" not in arm_v
        and "1992" not in json.dumps(arm_v),
    )
    arm_len = ((ld_prop(arm_v, "Length overall") or {}).get("value") or {})
    check_case("armstrong json ld length", arm_len.get("value") == 72.542)

    anyo = ld_script(page_html(cat, "MV-0071"))
    anyo_v = ld_node(anyo, "Vehicle") or {}
    anyo_ids = {item.get("propertyID") for item in anyo_v.get("identifier") or []}
    anyo_names = {item.get("name") for item in anyo_v.get("additionalProperty") or []}
    check_case(
        "sparse json ld",
        anyo is not None
        and {node.get("@type") for node in anyo.get("@graph") or []} == {"Vehicle", "WebPage", "BreadcrumbList"}
        and "IMO" not in anyo_ids
        and "MMSI" not in anyo_ids
        and "Operator" not in anyo_names
        and "Length" not in anyo_names
        and "Length overall" not in anyo_names
        and "sameAs" not in anyo_v
        and "ResearchVessels.org registry id" in anyo_ids
        and "Registry status" in anyo_names,
    )

    rov = ld_node(ld_script(page_html(cat, "MV-0094")), "Vehicle") or {}
    hov = ld_node(ld_script(page_html(cat, "MV-0079")), "Vehicle") or {}
    plane = ld_node(ld_script(page_html(cat, "MV-0211")), "Vehicle") or {}
    check_case(
        "non-ship additionalType",
        rov.get("additionalType") == "Remotely operated vehicle"
        and hov.get("additionalType") == "Human occupied vehicle"
        and plane.get("additionalType") == "Fixed-wing aircraft"
        and rov.get("additionalType") != "Research vessel",
    )

    check_case("platform stub no json ld", "application/ld+json" not in stub)
    check_case("merged stub no json ld", "application/ld+json" not in merged)

    sikuliaq_ld = ld_script(sikuliaq)
    sik_v = ld_node(sikuliaq_ld, "Vehicle") or {}
    check_case(
        "sikuliaq json ld parties",
        (sik_v.get("owner") or {}).get("name") == "National Science Foundation"
        and (ld_prop(sik_v, "Operator") or {}).get("value") == "University of Alaska Fairbanks"
        and "url" not in (sik_v.get("owner") or {}),
    )

    isis = page_html(cat, "MV-0440")
    check_case(
        "dead c17 concept is plain text",
        "PBXD" in isis and "collection/C17/current/PBXD/" not in isis,
    )
    mercator = page_html(cat, "MV-1419")
    check_case(
        "dead c17 status url is not linked",
        "BHFM" in mercator and "collection/C17/current/BHFM/" not in mercator,
    )
    oceanx = page_html(cat, "MV-1196")
    check_case(
        "dead former c17 concept is plain text",
        "MLUR" in oceanx and "collection/C17/current/MLUR/" not in oceanx,
    )
    live_ices = page_html(cat, "MV-0445")
    check_case(
        "live c17 concept stays linked",
        'href="https://vocab.nerc.ac.uk/collection/C17/current/48IT/"' in live_ices
        and 'target="_blank"' in live_ices
        and 'rel="noopener"' in live_ices,
    )
    if cat.woce:
        moana = page_html(cat, "MV-0051")
        moana_bit = moana.split('id="woce"', 1)[-1].split("</section>", 1)[0] if 'id="woce"' in moana else ""
        check_case(
            "moana wave woce section",
            'id="woce"' in moana
            and "Moana Wave" in moana_bit
            and "32MW013_1" in moana_bit
            and 'href="https://www.oceandata.org/woce-data/cruise/32MW013_1/"' in moana_bit
            and "High" in moana_bit
            and 'target="_blank"' not in moana_bit,
        )
        bird = page_html(cat, "MV-1133")
        bird_bit = bird.split('id="woce"', 1)[-1].split("</section>", 1)[0] if 'id="woce"' in bird else ""
        check_case(
            "weatherbird probable woce matches",
            'id="woce"' in bird
            and "BIOS19900108" in bird_bit
            and "Probable" in bird_bit
            and "probable match" in bird_bit,
        )
        check_case("armstrong has no woce section", 'id="woce"' not in armstrong)
        multi = page_html(cat, "MV-0851")
        check_case(
            "alias index id lands on the canonical ship",
            'id="woce"' in multi and "MV-0850" not in multi.split('id="woce"', 1)[-1].split("</section>", 1)[0],
        )
        belg = page_html(cat, "MV-1215")
        old_belg = page_html(cat, "MV-1442")
        check_case(
            "Belgica 2022 cruise is on the 2020 ship",
            'id="woce"' in belg
            and "11BG20220517" in belg
            and "11BG20220517" not in old_belg,
        )
        hatt = page_html(cat, "MV-0177")
        check_case(
            "Cape Hatteras BIOS exception shows the relief note",
            "BIOS19930309" in hatt
            and "Cape Hatteras relieved Weatherbird II in early 1993." in hatt
            and "Probable" in hatt,
        )
    if cat.cchdo_repeat:
        ryofu = page_html(cat, "MV-1561")
        ryofu_bit = ryofu.split('id="cchdo-repeat"', 1)[-1].split("</section>", 1)[0] if 'id="cchdo-repeat"' in ryofu else ""
        check_case(
            "ryofu maru cchdo repeat section",
            'id="cchdo-repeat"' in ryofu
            and "CCHDO repeat hydrography cruises" in ryofu_bit
            and "49RY67_1" in ryofu_bit
            and 'href="https://cchdo.ucsd.edu/cruise/49RY67_1"' in ryofu_bit
            and "WOCE cruises" not in ryofu_bit,
        )
        cirolana = page_html(cat, "MV-0210")
        check_case(
            "cindy elizabeth cruise stays probable on Cirolana",
            "74CZ88_6" in cirolana
            and "Probable" in cirolana.split('id="cchdo-repeat"', 1)[-1]
            and "CINDY ELIZABETH" in cirolana,
        )
        coriolis_new = page_html(cat, "MV-1205")
        check_case(
            "2024 Coriolis has no 35CO cruise",
            "35CO" not in coriolis_new.split('id="cchdo-repeat"', 1)[-1] if 'id="cchdo-repeat"' in coriolis_new else             "35COPREFIL_4" not in coriolis_new,
        )
    if cat.glodap_carina:
        thompson = page_html(cat, "MV-1578")
        thompson_bit = thompson.split('id="glodap-carina"', 1)[-1].split("</section>", 1)[0] if 'id="glodap-carina"' in thompson else ""
        check_case(
            "1965 Thompson page shows the 1985 GLODAP cruises",
            'id="glodap-carina"' in thompson
            and "31TTTPS24_2" in thompson_bit
            and "325019850504" in thompson_bit
            and "GLODAP and CARINA cruises" in thompson_bit,
        )
        later = page_html(cat, "MV-1063")
        check_case(
            "1991 Thompson page does not take the 1985 cruises",
            "31TTTPS24_2" not in later and "325019850504" not in later,
        )
    if cat.stage4:
        vancouver = page_html(cat, "MV-1587")
        vancouver_bit = vancouver.split('id="time-series"', 1)[-1].split("</section>", 1)[0] if 'id="time-series"' in vancouver else ""
        check_case(
            "Vancouver page shows Line P cruises and the 18VC code note",
            'id="time-series"' in vancouver
            and "18VC19730531" in vancouver_bit
            and "18VC" in vancouver_bit
            and "Hydrostation S, BATS, Line P, HOT, and CARINA cruises" in vancouver_bit,
        )
        weatherbird = page_html(cat, "MV-1133")
        weather_bit = weatherbird.split('id="time-series"', 1)[-1].split("</section>", 1)[0] if 'id="time-series"' in weatherbird else ""
        check_case(
            "Weatherbird II page keeps the reversed BIOS20030122 interval",
            "BIOS20030122" in weather_bit
            and "2003-01-22" in weather_bit
            and "2003-01-04" in weather_bit,
        )

    crumb = ld_node(atlantis, "BreadcrumbList") or {}
    items = crumb.get("itemListElement") or []
    check_case(
        "breadcrumb trail",
        len(items) == 2
        and items[0].get("name") == "Vessel directory"
        and items[1].get("name") == "Atlantis"
        and "Home" not in json.dumps(crumb),
    )
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Write committed static vessel pages")
    parser.add_argument("--check", action="store_true", help="fail if committed pages, meta, or sitemap would change")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    cat = Catalog()
    if args.check:
        return check(cat)
    files = expected_files(cat)
    meta = fresh_meta(cat, load_meta())
    sitemap = sitemap_text(SITEMAP_PATH.read_text(encoding="utf-8"), meta)
    write_outputs(files, meta, sitemap)
    print("Wrote " + str(len(cat.content_ids())) + " pages and " + str(len(cat.stub_ids())) + " stubs")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
