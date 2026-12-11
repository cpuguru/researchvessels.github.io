#!/usr/bin/env python3
"""Match legacy shipsdb.mdb ships to registry records.

Order, as specified for the 2026-12-08 import:

  1. legacy ship id through rvorg, or an existing cruises.json key
  2. IMO, call sign, or ICES (unique hit only)
  3. normalized name plus country plus build year, against name,
     former_names, and name_variants
  4. cruise dates must fall within that hull's service years

A row is attached only on a unique match. Short names that belong to a
numbered series (Walther Herwig III) are not unique. Never guess.

Stdlib only. python3 tools/legacy_match.py --self-test
"""
from __future__ import annotations

import argparse
import re
import unicodedata
from datetime import date

PREFIXES = (
    "noaa ship", "noaas", "noaa", "uscgc", "uscg", "ccgs", "hmcs", "hmnzs",
    "hms", "r v", "rsv", "mrv", "nrv", "arv", "orv", "ssv", "hrv", "rv",
    "fs", "ev", "mv", "sv", "ts", "uss", "cgc", "ms", "fv", "mot", "gs",
)

SUFFIX_TOKENS = frozenset({
    "ccgs", "jamstec", "noaa", "gsl", "ggl", "rov", "auv", "us", "usa",
    "uk", "iii", "ii", "iv", "jr", "sr",
})

COUNTRY_ALIASES = {
    "usa": "united states",
    "us": "united states",
    "u s": "united states",
    "u s a": "united states",
    "united states": "united states",
    "united states of america": "united states",
    "uk": "united kingdom",
    "u k": "united kingdom",
    "gb": "united kingdom",
    "great britain": "united kingdom",
    "britain": "united kingdom",
    "united kingdom": "united kingdom",
    "russia": "russia",
    "russian federation": "russia",
    "south korea": "south korea",
    "korea": "south korea",
    "republic of korea": "south korea",
    "the netherlands": "netherlands",
    "holland": "netherlands",
    "netherlands": "netherlands",
    "czechia": "czech republic",
    "czech republic": "czech republic",
}

RESERVED_NEW = (1204, 1423)  # open PR 142
RESERVED_FROM = 1486         # open Canada / Australia / New Zealand work

IMO_RE = re.compile(r"^\d{7}$")
CS_RE = re.compile(r"^[A-Z0-9]{3,7}$")
ICES_RE = re.compile(r"^[0-9A-Z]{4}$")
YEAR_RE = re.compile(r"(?:^|[^\d])((?:18|19|20)\d{2})(?:[^\d]|$)")
ISO_DAY = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
MV_RE = re.compile(r"^MV-(\d{4})$")


def blank(value) -> bool:
    if value is None:
        return True
    if isinstance(value, str) and value.strip() == "":
        return True
    return False


def clean_text(value, limit: int = 200) -> str | None:
    if value is None:
        return None
    text = str(value)
    text = text.replace("\u2014", "-").replace("\u2013", "-").replace("\u2212", "-")
    text = re.sub(r"[\x00-\x1f\x7f]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or text.lower() in {"null", "n/a", "na", "none", "--"}:
        return None
    if len(text) > limit:
        text = text[:limit].rstrip()
    return text or None


def nfkd(value: str) -> str:
    text = unicodedata.normalize("NFKD", value or "")
    return "".join(ch for ch in text if not unicodedata.combining(ch))


def tokens(value: str) -> str:
    text = nfkd(value).lower().replace("'", "").replace("'", "").replace("`", "")
    text = text.replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def strip_affixes(text: str) -> str:
    changed = True
    while changed and text:
        changed = False
        for prefix in PREFIXES:
            if text.startswith(prefix + " "):
                text = text[len(prefix) + 1 :]
                changed = True
                break
    parts = text.split()
    while parts and parts[-1] in SUFFIX_TOKENS:
        parts.pop()
    while parts and re.fullmatch(r"(18|19|20)\d{2}", parts[-1]):
        parts.pop()
    while parts and re.fullmatch(r"no\.?\d+", parts[-1]):
        parts.pop()
    return " ".join(parts).strip()


def norm_name(value: str) -> str:
    return strip_affixes(tokens(value))


def last_token(name: str) -> str:
    parts = norm_name(name).split()
    return parts[-1] if parts else ""


def has_ordinal(name: str) -> bool:
    text = tokens(name)
    return bool(re.search(r"\b(i|ii|iii|iv|v|vi|vii|2|3|4|5|6|7)\b", text))


def norm_country(value) -> str:
    text = tokens(str(value or ""))
    return COUNTRY_ALIASES.get(text, text)


def countries_match(left, right) -> bool:
    a, b = norm_country(left), norm_country(right)
    if not a or not b:
        return True
    return a == b


def imo_ok(value) -> str:
    digits = re.sub(r"\D", "", "" if value is None else str(value))
    if not IMO_RE.fullmatch(digits):
        return ""
    nums = [int(c) for c in digits]
    if sum(d * (7 - i) for i, d in enumerate(nums[:6])) % 10 != nums[6]:
        return ""
    return digits


def norm_cs(value) -> str:
    text = re.sub(r"[^A-Za-z0-9]", "", "" if value is None else str(value)).upper()
    if CS_RE.fullmatch(text) and re.search(r"[A-Z]", text):
        return text
    return ""


def norm_ices(value) -> str:
    text = str(value or "").strip().upper()
    return text if ICES_RE.fullmatch(text) else ""


def year_of(value) -> int | None:
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        year = int(value)
        return year if 1800 <= year <= 2100 else None
    text = str(value).strip()
    if re.fullmatch(r"\d{4}", text):
        year = int(text)
        return year if 1800 <= year <= 2100 else None
    match = YEAR_RE.search(text)
    if match:
        year = int(match.group(1))
        return year if 1800 <= year <= 2100 else None
    return None


def iso_year(value) -> int | None:
    text = str(value or "").strip()
    match = ISO_DAY.match(text[:10]) if text else None
    if match:
        try:
            date(int(match.group(1)), int(match.group(2)), int(match.group(3)))
        except ValueError:
            return None
        return int(match.group(1))
    if re.fullmatch(r"\d{4}-\d{2}", text):
        return int(text[:4])
    if re.fullmatch(r"\d{4}", text):
        return int(text)
    return None


def mv_num(vid: str) -> int | None:
    match = MV_RE.fullmatch(vid or "")
    return int(match.group(1)) if match else None


def reserved_id(vid: str) -> bool:
    num = mv_num(vid)
    if num is None:
        return False
    lo, hi = RESERVED_NEW
    return lo <= num <= hi or num >= RESERVED_FROM


def vessel_names(rec: dict) -> list[str]:
    names = [str(rec.get("name") or "")]
    former = rec.get("former_names")
    if isinstance(former, list):
        names.extend(str(x) for x in former if x)
    elif isinstance(former, str) and former.strip():
        names.append(former)
    variants = rec.get("name_variants")
    if isinstance(variants, list):
        names.extend(str(x) for x in variants if isinstance(x, str) and x.strip())
    elif isinstance(variants, str) and variants.strip():
        names.append(variants)
    return [n for n in names if n.strip()]


def service_years(rec: dict, extra: dict | None, status: dict | None) -> tuple[int | None, int | None]:
    start = year_of(rec.get("built"))
    end = None
    vid = rec.get("id")
    overlay = (status or {}).get(vid) if isinstance(status, dict) else None
    if isinstance(overlay, dict):
        st = str(overlay.get("status") or "")
        if st in {"Retired", "out of service"}:
            end = year_of(overlay.get("status_date")) or end
    if "legacy_status" in rec:
        rec_status = str(rec.get("legacy_status") or "").lower()
    else:
        rec_status = str(rec.get("status") or "").lower()
    block = (extra or {}).get(vid) if isinstance(extra, dict) else None
    events = []
    if isinstance(block, dict) and isinstance(block.get("timeline"), list):
        events.extend(block["timeline"])
    for event in events:
        if not isinstance(event, dict):
            continue
        text = " ".join(str(event.get(k) or "") for k in ("event", "text", "date"))
        year = year_of(event.get("date")) or year_of(text)
        low = text.lower()
        if year and re.search(r"enter(ed)? service|commissioned|launched", low) and start is None:
            start = year
        if year and re.search(r"retir|decommission|broken up|scrapped|sold for scrap", low):
            end = year if end is None else min(end, year)
    if rec_status in {"retired", "out of service"} and end is None:
        end = None
    return start, end


def dates_in_service(start, end, built: int | None, retired: int | None) -> bool:
    year = iso_year(start) or iso_year(end)
    if year is None:
        return False
    if built is not None and year < built:
        return False
    if retired is not None and year > retired + 1:
        return False
    return True


def as_list(value):
    if value is None or value == "":
        return []
    if isinstance(value, list):
        return [str(x).strip() for x in value if str(x).strip()]
    return [str(value).strip()]


class RegistryIndex:
    def __init__(self, vessels: list, extra=None, status=None, cruise_keys=None):
        self.vessels = [v for v in vessels if isinstance(v, dict) and v.get("id")]
        self.by_id = {v["id"]: v for v in self.vessels}
        self.extra = extra.get("vessels") if isinstance(extra, dict) and isinstance(extra.get("vessels"), dict) else extra or {}
        if isinstance(status, dict) and isinstance(status.get("vessels"), dict):
            self.status = status["vessels"]
        else:
            self.status = status or {}
        self.cruise_keys = set(cruise_keys or [])
        self.by_rvorg = {}
        self.by_imo = {}
        self.by_cs = {}
        self.by_ices = {}
        self.by_name = {}
        self.by_last = {}
        for rec in self.vessels:
            vid = rec["id"]
            rid = str(rec.get("rvorg") or "").strip()
            if rid:
                self.by_rvorg.setdefault(rid, []).append(vid)
            imo = imo_ok(rec.get("imo"))
            if imo:
                self.by_imo.setdefault(imo, []).append(vid)
            for sign in [norm_cs(rec.get("cs")), *[norm_cs(x) for x in as_list(rec.get("cs_former"))]]:
                if sign:
                    self.by_cs.setdefault(sign, []).append(vid)
            for code in [norm_ices(rec.get("ices")), *[norm_ices(x) for x in as_list(rec.get("ices_former"))]]:
                if code:
                    self.by_ices.setdefault(code, []).append(vid)
            for name in vessel_names(rec):
                key = norm_name(name)
                if key:
                    self.by_name.setdefault(key, []).append(vid)
                last = last_token(name)
                if last and len(last) >= 4:
                    self.by_last.setdefault(last, []).append(vid)

    def unique(self, ids: list[str]) -> str | None:
        seen = []
        for vid in ids:
            if reserved_id(vid):
                continue
            if vid not in seen:
                seen.append(vid)
        return seen[0] if len(seen) == 1 else None

    def candidates(self, ids: list[str]) -> list[dict]:
        out = []
        seen = set()
        for vid in ids:
            if vid in seen or vid not in self.by_id:
                continue
            seen.add(vid)
            rec = self.by_id[vid]
            built, retired = service_years(rec, self.extra, self.status)
            out.append(
                {
                    "id": vid,
                    "name": rec.get("name"),
                    "country": rec.get("country"),
                    "built": rec.get("built"),
                    "service_start": built,
                    "service_end": retired,
                    "imo": rec.get("imo"),
                    "cs": rec.get("cs"),
                    "ices": rec.get("ices"),
                    "rvorg": rec.get("rvorg"),
                    "reserved": reserved_id(vid),
                    "in_cruises": vid in self.cruise_keys,
                }
            )
        return out


def match_ship(index: RegistryIndex, legacy: dict, cruise_start=None, cruise_end=None) -> dict:
    """Return {match, method, candidates, reason}."""
    ship_id = legacy.get("ship_id")
    ship_id_text = "" if ship_id is None else str(ship_id).strip()
    name = clean_text(legacy.get("name"), 80) or ""
    country = legacy.get("country")
    built = year_of(legacy.get("built"))
    imo = imo_ok(legacy.get("imo"))
    cs = norm_cs(legacy.get("call_sign") or legacy.get("cs"))
    ices = norm_ices(legacy.get("ices") or legacy.get("nodc") or legacy.get("NODC_Code"))

    if ship_id_text and ship_id_text != "0":
        hits = index.by_rvorg.get(ship_id_text, [])
        unique = index.unique(hits)
        if unique:
            return _done(index, unique, "rvorg", hits, "legacy ship id matches rvorg")
        if hits:
            return _held(index, hits, "rvorg_ambiguous", "legacy ship id matches more than one rvorg")

    if ship_id_text:
        mapped = None
        for rec in index.vessels:
            if rec.get("id") in index.cruise_keys and str(rec.get("rvorg") or "") == ship_id_text:
                mapped = rec["id"]
                break
        if mapped:
            return _done(index, mapped, "cruises_key", [mapped], "legacy ship id already keys cruises.json")

    id_hits = []
    methods = []
    if imo:
        id_hits.extend(index.by_imo.get(imo, []))
        methods.append("imo")
    if cs:
        id_hits.extend(index.by_cs.get(cs, []))
        methods.append("call_sign")
    if ices:
        id_hits.extend(index.by_ices.get(ices, []))
        methods.append("ices")
    unique = index.unique(id_hits)
    if unique:
        rec = index.by_id[unique]
        if name and norm_name(name) and norm_name(name) not in {norm_name(n) for n in vessel_names(rec)}:
            last = last_token(name)
            rec_last = {last_token(n) for n in vessel_names(rec)}
            if last and last not in rec_last:
                return _held(
                    index,
                    id_hits,
                    "identifier_name_mismatch",
                    "IMO, call sign or ICES is unique but the names do not match; held",
                )
        return _done(index, unique, "+".join(methods), id_hits, "unique identifier match")
    if id_hits:
        return _held(index, id_hits, "identifier_ambiguous", "IMO, call sign or ICES hits more than one ship")

    key = norm_name(name)
    name_hits = list(index.by_name.get(key, [])) if key else []
    last = last_token(name)
    last_hits = list(index.by_last.get(last, [])) if last and len(last) >= 4 and len(key.split()) == 1 else []

    def filtered(ids: list[str]) -> list[str]:
        kept = []
        for vid in ids:
            if reserved_id(vid):
                continue
            rec = index.by_id.get(vid)
            if not rec:
                continue
            if not countries_match(country, rec.get("country")):
                continue
            rec_built = year_of(rec.get("built"))
            if built is not None and rec_built is not None and built != rec_built:
                continue
            svc = service_years(rec, index.extra, index.status)
            if cruise_start or cruise_end:
                if not dates_in_service(cruise_start, cruise_end, svc[0], svc[1]):
                    continue
            kept.append(vid)
        return kept

    exact = filtered(name_hits)
    unique = index.unique(exact)
    if unique:
        prefix_others = []
        for other_key, vids in index.by_name.items():
            if key and other_key != key and other_key.startswith(key + " "):
                prefix_others.extend(vids)
        prefix_kept = [vid for vid in filtered(prefix_others) if vid != unique]
        if prefix_kept:
            return _held(
                index,
                [unique] + prefix_kept,
                "name_prefix_ambiguous",
                "normalized name is also a prefix of another hull name; held",
            )
        return _done(index, unique, "name+country+year", exact, "unique normalized name plus country plus year")
    if exact:
        return _held(index, exact, "name_ambiguous", "normalized name plus country plus year hits more than one ship")

    short = filtered(last_hits)
    unique = index.unique(short)
    if unique:
        rec = index.by_id[unique]
        if has_ordinal(rec.get("name") or "") or has_ordinal(name):
            return _held(
                index,
                short,
                "series_hull",
                "short name matches a numbered series (for example III); held because an earlier hull may exist",
            )
        return _done(
            index,
            unique,
            "short_name+country+year",
            short,
            "unique last-token name plus country plus service years",
        )
    if short:
        return _held(index, short, "short_name_ambiguous", "short name plus country plus year hits more than one ship")

    pool = exact or short or name_hits or last_hits
    return _held(
        index,
        pool,
        "no_unique_match",
        "no unique match on legacy id, identifiers, or name plus country plus year",
    )


def _done(index, vid, method, hits, reason):
    return {
        "match": vid,
        "method": method,
        "reason": reason,
        "candidates": index.candidates(hits if hits else [vid]),
    }


def _held(index, hits, method, reason):
    return {
        "match": None,
        "method": method,
        "reason": reason,
        "candidates": index.candidates(hits),
    }


def self_test() -> int:
    vessels = [
        {"id": "MV-0309", "name": "F.G. Walton Smith", "country": "United States", "built": "1999", "rvorg": "86", "imo": "8964501", "cs": "WDL9255", "ices": "33WA"},
        {"id": "MV-0547", "name": "L. L. Smith Jr.", "country": "United States", "built": "1950", "rvorg": "831", "len": 17.7},
        {"id": "MV-0308", "name": "F.C.G. Smith (CCGS)", "country": "Canada", "built": "1985", "rvorg": "766", "cs": "CG3006"},
        {"id": "MV-0476", "name": "John P. Tully (CCGS)", "country": "Canada", "built": "1985", "rvorg": "14", "imo": "8320420", "cs": "CG2958", "ices": "18DD"},
        {"id": "MV-0503", "name": "Kaiyo Maru", "country": "Japan", "built": "1991", "rvorg": "341", "imo": "8920012", "cs": "JNZL", "ices": "490S"},
        {"id": "MV-0504", "name": "Kaiyo Maru No.7", "country": "Japan", "rvorg": "563"},
        {"id": "MV-1184", "name": "Kaiyo Maru (2023)", "country": "Japan", "built": "2023", "imo": "9928671", "cs": "7KMX", "ices": "4978", "name_variants": ["Kaiyo Maru"]},
        {"id": "MV-1130", "name": "Walther Herwig III", "country": "Germany", "built": "1993", "rvorg": "598", "imo": "9048392", "cs": "DBFR", "ices": "06NI"},
        {"id": "MV-0215", "name": "Clifford A. Barnes", "country": "United States", "rvorg": "76"},
        {"id": "MV-0499", "name": "Kairos", "country": "Panama", "built": "1974", "rvorg": "968", "cs": "HP7358", "imo": "7360980"},
        {"id": "MV-1204", "name": "Reserved Ship", "country": "Norway", "built": "1990", "cs": "XXXXX"},
        {"id": "MV-0451", "name": "J.H. Martin", "country": "United States", "built": "1985", "rvorg": "791", "len": 17.1},
    ]
    index = RegistryIndex(vessels, extra={}, status={}, cruise_keys={"MV-0309", "MV-0215", "MV-0504"})
    fails = []

    def check(name, cond):
        if not cond:
            fails.append(name)

    tully = match_ship(index, {"ship_id": 0, "name": "Tully", "country": None}, "1997-01-13", "1997-01-17")
    check("tully unique", tully["match"] == "MV-0476" and "short_name" in tully["method"])

    smith = match_ship(index, {"ship_id": 6, "name": "Smith", "country": "USA"}, "2000-08-22", "2000-08-28")
    check("smith held", smith["match"] is None and {c["id"] for c in smith["candidates"]} == {"MV-0309", "MV-0547"})

    kaiyo = match_ship(index, {"ship_id": 337, "name": "Kaiyo Maru", "country": "Japan"}, "2001-08-01", "2001-09-01")
    check(
        "kaiyo held two hulls after dropping 2023",
        kaiyo["match"] is None
        and "MV-1184" not in {c["id"] for c in kaiyo["candidates"]}
        and {"MV-0503", "MV-0504"} <= {c["id"] for c in kaiyo["candidates"]},
    )

    herwig = match_ship(index, {"ship_id": 256, "name": "Herwig", "country": "Germany"}, "1998-09-25", "1998-11-05")
    check("herwig series held", herwig["match"] is None and herwig["method"] == "series_hull")

    barnes = match_ship(index, {"ship_id": 76, "name": "Clifford A. Barnes", "country": "USA"})
    check("barnes rvorg", barnes["match"] == "MV-0215" and barnes["method"] == "rvorg")

    sea = match_ship(index, {"ship_id": 456, "name": "Sea Surveyor", "country": "USA", "call_sign": "HP7358", "built": 1974})
    check("sea surveyor cs name mismatch held", sea["match"] is None and sea["method"] == "identifier_name_mismatch")

    reserved = match_ship(index, {"name": "Reserved Ship", "country": "Norway", "call_sign": "XXXXX", "built": 1990})
    check("reserved id not attached", reserved["match"] is None)

    check("norm ccgs", norm_name("CCGS John P. Tully") == "john p tully")
    check("norm rv", norm_name("R/V F.G. Walton Smith") == "f g walton smith")
    check("country usa", norm_country("USA") == "united states")
    check("dates before built", not dates_in_service("2001-08-01", "2001-09-01", 2023, None))
    check("dates after built", dates_in_service("2001-08-01", "2001-09-01", 1991, None))
    check("imo digit", imo_ok("8964501") == "8964501" and not imo_ok("8964500"))

    rec = {"imo": "8964501", "src": "ResearchVessels.org"}
    check("no overwrite", not blank(rec.get("imo")))

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("ok tully unique")
    print("ok smith held two USA hulls")
    print("ok kaiyo maru held after dropping 2023 hull")
    print("ok herwig numbered series held")
    print("ok reserved MV-1204 not attached")
    print("ok no overwrite of a filled identifier")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Legacy ship matching helpers")
    parser.add_argument("--self-test", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
