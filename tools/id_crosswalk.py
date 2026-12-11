#!/usr/bin/env python3
"""Fill vessel identifiers from ICES SHIPC, NERC C17, Wikidata, and the NCEI platform list.

Matching, in order: IMO, else call sign plus a normalized name, else MMSI plus a
normalized name. A name on its own is never a match. An existing non-empty value
is left as it is. When candidates disagree with each other, or a source disagrees
with a value already stored, the field is not written and the row is recorded in
data/review/id_crosswalk_conflicts.json.

    python3 tools/id_crosswalk.py --apply
    python3 tools/id_crosswalk.py --self-test

Python 3 standard library only. as_of for this run is 2026-12-04.
"""

from __future__ import annotations

import argparse
import json
import re
import ssl
import time
import unicodedata
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VESSELS_JSON = ROOT / "data" / "vessels.json"
VESSELS_JS = ROOT / "data" / "vessels.js"
SOURCES_JSON = ROOT / "data" / "id_sources.json"
CONFLICTS_JSON = ROOT / "data" / "review" / "id_crosswalk_conflicts.json"

AS_OF = "2026-12-04"
UA = "researchvessels-id-crosswalk/1.0 (https://researchvessels.org; public vessel identifier reconciliation)"

C17_URL = "https://vocab.nerc.ac.uk/collection/C17/current/?_profile=nvs&_mediatype=application/ld+json"
ICES_URL = "https://vocab.ices.dk/services/api/Code/SHIPC"
NCEI_URL = "https://www.ncei.noaa.gov/data/oceans/nodc/codelists/platformlist.txt"
WIKIDATA_URL = "https://query.wikidata.org/sparql"

C17_CODE = re.compile(r"/C17/current/([0-9A-Z]{4})/?$")
QID_RE = re.compile(r"(?:wikidata\.org/(?:wiki|entity)/)?(Q[1-9][0-9]*)\s*$", re.I)
NCEI_LINE = re.compile(
    r"^([0-9A-Z]{4})(?:\s+(\d{1,6}))?(?:\s+([A-Z0-9]{3,7}))?\s{2,}(\S.*?)\s*$"
)
PREFIXES = (
    "noaa ship", "noaas", "noaa", "uscgc", "uscgc", "uscg", "r v",
    "rsv", "mrv", "nrv", "arv", "orv", "ssv", "hrv", "rv", "fs", "ev",
    "mv", "sv", "ts", "uss", "cgc", "ms",
)

JS_HEADER = (
    "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
    "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
    "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n"
)

FIELD_ORDER = [
    "id", "name", "former_names", "imo", "mmsi", "mmsi_former", "cs", "cs_former",
    "ices", "ices_former", "wod", "hull", "name_variants", "country",
    "legacy_status", "status", "status_date", "status_source", "type", "owner",
    "operator", "homeport", "len", "built", "gt", "berths", "url", "wikipedia",
    "wikidata", "rvorg", "ais", "src",
]


def imo_ok(value: str) -> bool:
    if not re.fullmatch(r"\d{7}", value or ""):
        return False
    digits = [int(c) for c in value]
    return sum(d * (7 - i) for i, d in enumerate(digits[:6])) % 10 == digits[6]


def norm_imo(value) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return digits if imo_ok(digits) else ""


def norm_mmsi(value) -> str:
    digits = re.sub(r"\D", "", str(value or ""))
    return digits if re.fullmatch(r"[2-7][0-9]{8}", digits) else ""


def norm_cs(value) -> str:
    text = re.sub(r"[^A-Za-z0-9]", "", str(value or "")).upper()
    if re.fullmatch(r"[A-Z0-9]{3,7}", text) and re.search(r"[A-Z]", text):
        return text
    return ""


def norm_ices(value) -> str:
    text = str(value or "").strip().upper()
    return text if re.fullmatch(r"[0-9A-Z]{4}", text) else ""


def norm_wod(value) -> str:
    digits = re.sub(r"\D", "", str(value or "")).lstrip("0")
    return digits if re.fullmatch(r"[1-9][0-9]{0,5}", digits or "") else ""


def norm_qid(value) -> str:
    match = QID_RE.search(str(value or "").strip())
    return match.group(1).upper() if match else ""


def norm_wikipedia(value) -> str:
    text = str(value or "").strip()
    if not text:
        return ""
    try:
        parsed = urllib.parse.urlparse(text)
    except ValueError:
        return ""
    host = (parsed.hostname or "").lower()
    if parsed.scheme in ("http", "https") and (host == "wikipedia.org" or host.endswith(".wikipedia.org")):
        return text
    return ""


def norm_name(value: str) -> str:
    text = unicodedata.normalize("NFKD", value or "")
    text = "".join(ch for ch in text if not unicodedata.combining(ch))
    text = text.lower().replace("'", "").replace("'", "").replace("`", "")
    text = text.replace("&", " and ")
    text = re.sub(r"[^a-z0-9]+", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    changed = True
    while changed and text:
        changed = False
        for prefix in PREFIXES:
            if text.startswith(prefix + " "):
                text = text[len(prefix) + 1:]
                changed = True
                break
    return text


def names_match(left, right) -> bool:
    a = {norm_name(x) for x in left if norm_name(x)}
    b = {norm_name(x) for x in right if norm_name(x)}
    a = {x for x in a if len(x) >= 3}
    b = {x for x in b if len(x) >= 3}
    return bool(a & b)


def literals(value):
    if value is None:
        return []
    if isinstance(value, str):
        text = value.strip()
        return [text] if text else []
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return [str(int(value)) if float(value).is_integer() else str(value)]
    if isinstance(value, dict):
        if "@value" in value:
            return literals(value.get("@value"))
        return []
    if isinstance(value, list):
        out = []
        for item in value:
            out.extend(literals(item))
        return out
    return []


def as_list(value):
    if value is None or value == "":
        return []
    if isinstance(value, list):
        return [str(x).strip() for x in value if str(x).strip()]
    return [str(value).strip()]


def blank(value) -> bool:
    return value is None or (isinstance(value, str) and value.strip() == "")


def vessel_names(rec) -> list:
    names = [str(rec.get("name") or "")]
    former = rec.get("former_names")
    if isinstance(former, list):
        names.extend(str(x) for x in former if x)
    elif isinstance(former, str) and former.strip():
        names.append(former)
    variants = rec.get("name_variants")
    if isinstance(variants, list):
        names.extend(str(x) for x in variants if isinstance(x, str) and x.strip())
    return names


def insert_key(rec: dict, key: str, value) -> None:
    if key in rec:
        rec[key] = value
        return
    items = list(rec.items())
    pos = len(items)
    if key in FIELD_ORDER:
        key_i = FIELD_ORDER.index(key)
        best = -1
        for i, (existing, _) in enumerate(items):
            if existing in FIELD_ORDER and FIELD_ORDER.index(existing) < key_i and FIELD_ORDER.index(existing) >= best:
                best = FIELD_ORDER.index(existing)
                pos = i + 1
        if best < 0:
            for i, (existing, _) in enumerate(items):
                if existing == "src":
                    pos = i
                    break
    items.insert(pos, (key, value))
    rec.clear()
    rec.update(items)


def replace_wiki(rec: dict, wikipedia: str, qid: str) -> None:
    items = [(k, v) for k, v in rec.items() if k != "wiki"]
    pos = list(rec.keys()).index("wiki") if "wiki" in rec else len(items)
    extra = []
    if wikipedia:
        extra.append(("wikipedia", wikipedia))
    if qid:
        extra.append(("wikidata", qid))
    items[pos:pos] = extra
    rec.clear()
    rec.update(items)


class Index:
    def __init__(self):
        self.by_imo = {}
        self.by_cs = {}
        self.by_mmsi = {}

    def add(self, rec: dict) -> None:
        imo = norm_imo(rec.get("imo"))
        cs = norm_cs(rec.get("cs"))
        mmsi = norm_mmsi(rec.get("mmsi"))
        stored = dict(rec)
        stored["imo"] = imo
        stored["cs"] = cs
        stored["mmsi"] = mmsi
        stored["ices"] = norm_ices(rec.get("ices"))
        stored["wod"] = norm_wod(rec.get("wod"))
        stored["qid"] = norm_qid(rec.get("qid"))
        stored["names"] = [n for n in as_list(rec.get("names")) if n]
        if imo:
            self.by_imo.setdefault(imo, []).append(stored)
        if cs:
            self.by_cs.setdefault(cs, []).append(stored)
        if mmsi:
            self.by_mmsi.setdefault(mmsi, []).append(stored)


def is_imo_stub(rec: dict, imo: str) -> bool:
    labels = {norm_name(n) for n in rec.get("names") or [] if norm_name(n)}
    stubs = {norm_name("IMO " + imo), norm_name(imo)}
    if not labels or not labels <= stubs:
        return False
    return not rec.get("mmsi") and not rec.get("cs")


def drop_stubs(hits, imo: str):
    real = [h for h in hits if not is_imo_stub(h, imo)]
    return real


def split_imo(hits, vessel_imo: str, vessel_names_list, require_name: bool):
    usable = []
    blocked = []
    for hit in hits:
        if require_name and not names_match(vessel_names_list, hit.get("names") or []):
            continue
        hit_imo = hit.get("imo") or ""
        if vessel_imo and hit_imo and hit_imo != vessel_imo:
            blocked.append(hit)
            continue
        usable.append(hit)
    return usable, blocked


def choose(index: Index, imo: str, cs: str, mmsi: str, names, drop_imo_stubs: bool):
    """Return (usable hits, match label, blocked hits)."""
    if imo:
        hits = index.by_imo.get(imo, [])
        if drop_imo_stubs:
            hits = drop_stubs(hits, imo)
        if hits:
            return hits, "imo", []
    if cs:
        usable, blocked = split_imo(index.by_cs.get(cs, []), imo, names, True)
        if usable:
            return usable, "callsign+name", []
        if blocked:
            return [], "callsign+name", blocked
    if mmsi:
        usable, blocked = split_imo(index.by_mmsi.get(mmsi, []), imo, names, True)
        if usable:
            return usable, "mmsi+name", []
        if blocked:
            return [], "mmsi+name", blocked
    return [], "", []


def tag(hits, match: str):
    tagged = []
    for hit in hits:
        copy = dict(hit)
        copy["match"] = match
        tagged.append(copy)
    return tagged


def candidate_view(hit: dict, field: str, match: str) -> dict:
    value = hit.get(field) or ""
    view = {
        "source": hit.get("source") or "",
        "value": value,
        "name": (hit.get("names") or [""])[0],
        "match": hit.get("match") or match,
    }
    if hit.get("ices"):
        view["ices"] = hit["ices"]
    if hit.get("qid"):
        view["qid"] = hit["qid"]
    if hit.get("nodc"):
        view["nodc"] = hit["nodc"]
    return view


def values_for(hits, field: str):
    found = []
    for hit in hits:
        value = hit.get(field) or ""
        if value and value not in found:
            found.append(value)
    return found


def add_conflict(conflicts, rec, field, reason, existing, views):
    conflicts.append({
        "id": rec.get("id") or "",
        "name": rec.get("name") or "",
        "field": field,
        "reason": reason,
        "existing": "" if blank(existing) else str(existing),
        "candidates": views,
    })


def consider(rec, field, existing, hits, match, conflicts, fills, source_field=None):
    """Fill field when every candidate agrees and the cell is empty. Otherwise record a conflict."""
    source_field = source_field or field
    vals = values_for(hits, source_field)
    views = []
    seen = set()
    for hit in hits:
        value = hit.get(source_field) or ""
        if not value or value in seen:
            continue
        seen.add(value)
        views.append(candidate_view(hit, source_field, match))
    if not vals:
        return
    current = "" if blank(existing) else str(existing)
    if current:
        if current not in vals:
            add_conflict(rec and conflicts, rec, field, "source disagrees with the existing value", current, views)
        return
    if len(vals) == 1:
        insert_key(rec, field, vals[0])
        sources = []
        for hit in hits:
            if hit.get(source_field) == vals[0] and hit.get("source") and hit["source"] not in sources:
                sources.append(hit["source"])
        fills.setdefault(rec["id"], {})[field] = "+".join(sources)
        return
    add_conflict(conflicts, rec, field, "candidates disagree", "", views)


def record_blocked(rec, blocked, match, conflicts):
    if len(blocked) < 1:
        return
    views = []
    for hit in blocked:
        view = candidate_view(hit, "imo", match)
        view["value"] = hit.get("imo") or ""
        views.append(view)
    existing = "" if blank(rec.get("imo")) else str(rec.get("imo"))
    # Two sides: the identifier already on the vessel, and each blocked source row.
    if len(views) == 1 and existing:
        add_conflict(conflicts, rec, "imo", "call sign or MMSI and name match, but the source IMO disagrees", existing, views)
    else:
        add_conflict(conflicts, rec, "imo", "candidates disagree", existing, views)


def split_existing_wiki(rec, fills):
    if "wiki" not in rec:
        return
    raw = rec.get("wiki")
    wikipedia = norm_wikipedia(raw)
    qid = "" if wikipedia else norm_qid(raw)
    if not wikipedia and not qid and not blank(raw):
        # Kept only in the review file so the original string is not dropped.
        return "unparsed", str(raw)
    replace_wiki(rec, wikipedia, qid)
    if wikipedia:
        fills.setdefault(rec["id"], {})["wikipedia"] = "existing_wiki"
    if qid:
        fills.setdefault(rec["id"], {})["wikidata"] = "existing_wiki"
    return "", ""


def crosswalk(vessels, platforms, wikidata, ncei):
    """Return (vessels, conflicts, fills). vessels is a new list; inputs are not mutated."""
    platform_index = Index()
    for row in platforms:
        if row.get("deprecated"):
            continue
        platform_index.add(row)
    wiki_index = Index()
    for row in wikidata:
        wiki_index.add(row)
    ncei_index = Index()
    for row in ncei:
        ncei_index.add(row)

    conflicts = []
    fills = {}
    out = []
    for original in vessels:
        rec = json.loads(json.dumps(original, ensure_ascii=False))
        unparsed = split_existing_wiki(rec, fills)
        if unparsed and unparsed[0] == "unparsed":
            add_conflict(conflicts, rec, "wiki", "existing wiki value is neither a Wikipedia URL nor a Wikidata Q-id", unparsed[1], [])
            # Leave the original key in place when it cannot be classified.
            rec = json.loads(json.dumps(original, ensure_ascii=False))
        names = vessel_names(rec)
        imo = norm_imo(rec.get("imo"))
        # A stored IMO that fails the check digit is still the value we must not overwrite,
        # but it is not used as a lookup key.
        cs = norm_cs(rec.get("cs"))
        mmsi = norm_mmsi(rec.get("mmsi"))

        platform_hits, platform_match, platform_blocked = choose(platform_index, imo, cs, mmsi, names, False)
        platform_hits = tag(platform_hits, platform_match)
        if platform_blocked:
            record_blocked(rec, tag(platform_blocked, platform_match), platform_match, conflicts)
        wiki_hits, wiki_match, wiki_blocked = choose(wiki_index, imo, cs, mmsi, names, True)
        wiki_hits = tag(wiki_hits, wiki_match)
        if wiki_blocked:
            record_blocked(rec, tag(wiki_blocked, wiki_match), wiki_match, conflicts)
        ncei_hits = []
        ncei_match = ""
        if cs:
            usable, blocked = split_imo(ncei_index.by_cs.get(cs, []), imo, names, True)
            if usable:
                ncei_hits, ncei_match = tag(usable, "callsign+name"), "callsign+name"

        if platform_hits:
            consider(rec, "ices", rec.get("ices"), platform_hits, platform_match, conflicts, fills)
            consider(rec, "imo", rec.get("imo"), platform_hits, platform_match, conflicts, fills)
            consider(rec, "mmsi", rec.get("mmsi"), platform_hits, platform_match, conflicts, fills)
            consider(rec, "cs", rec.get("cs"), platform_hits, platform_match, conflicts, fills)
        wod_hits = [hit for hit in platform_hits if hit.get("wod")]
        wod_hits.extend(hit for hit in ncei_hits if hit.get("wod"))
        if wod_hits:
            consider(rec, "wod", rec.get("wod"), wod_hits, platform_match or ncei_match, conflicts, fills)

        if wiki_hits:
            # Do not let a Wikidata IMO/MMSI/call sign overwrite a value just taken from C17
            # in this same pass when they agree; consider() already keeps an agreement.
            consider(rec, "wikidata", rec.get("wikidata"), wiki_hits, wiki_match, conflicts, fills, "qid")
            consider(rec, "imo", rec.get("imo"), wiki_hits, wiki_match, conflicts, fills)
            consider(rec, "mmsi", rec.get("mmsi"), wiki_hits, wiki_match, conflicts, fills)
            consider(rec, "cs", rec.get("cs"), wiki_hits, wiki_match, conflicts, fills)
        out.append(rec)
    conflicts.sort(key=lambda row: (row["id"], row["field"], row["reason"]))
    return out, conflicts, fills


def count_fields(vessels) -> dict:
    keys = ["imo", "mmsi", "cs", "ices", "wikipedia", "wikidata", "wod", "wiki"]
    counts = {"n": len(vessels)}
    for key in keys:
        counts[key] = sum(1 for rec in vessels if not blank(rec.get(key)))
    return counts


def parse_c17(payload: bytes, deprecated_codes: set) -> list:
    data = json.loads(payload.decode("utf-8"))
    graph = data.get("@graph") if isinstance(data, dict) else data
    rows = []
    for node in graph or []:
        if not isinstance(node, dict):
            continue
        match = C17_CODE.search(str(node.get("@id") or ""))
        if not match:
            continue
        code = match.group(1)
        deprecated = str(node.get("owl:deprecated")).lower() == "true" or code in deprecated_codes
        definition = node.get("skos:definition")
        raw = ""
        if isinstance(definition, dict):
            raw = definition.get("@value") or ""
        elif isinstance(definition, str):
            raw = definition
        body = {}
        if raw:
            try:
                parsed = json.loads(raw)
                if isinstance(parsed, dict) and isinstance(parsed.get("node"), dict):
                    body = parsed["node"]
            except json.JSONDecodeError:
                body = {}
        names = literals(node.get("skos:prefLabel")) + literals(node.get("skos:altLabel"))
        for key in ("synonym", "synonyms", "previous_name", "native_name"):
            names.extend(literals(body.get(key)))
        rows.append({
            "source": "nerc_c17",
            "ices": code,
            "names": names,
            "imo": body.get("IMO"),
            "mmsi": body.get("MMSI"),
            "cs": body.get("callsign"),
            "wod": body.get("WOD"),
            "deprecated": deprecated,
        })
    return rows


def parse_ices(payload: bytes):
    data = json.loads(payload.decode("utf-8"))
    deprecated = set()
    names = {}
    for row in data if isinstance(data, list) else []:
        code = norm_ices(row.get("key"))
        if not code:
            continue
        if row.get("deprecated"):
            deprecated.add(code)
        desc = str(row.get("description") or "").strip()
        if desc:
            names.setdefault(code, []).append(desc)
    return deprecated, names


def attach_ices_names(platforms, names) -> None:
    for row in platforms:
        extra = names.get(row.get("ices") or "") or []
        have = {norm_name(n) for n in row.get("names") or []}
        for name in extra:
            if norm_name(name) and norm_name(name) not in have:
                row.setdefault("names", []).append(name)
                have.add(norm_name(name))


def parse_ncei(payload: bytes) -> list:
    text = payload.decode("utf-8", "replace")
    rows = []
    for line in text.splitlines():
        match = NCEI_LINE.match(line)
        if not match:
            continue
        nodc, wod, cs, name = match.groups()
        rows.append({
            "source": "ncei_platformlist",
            "nodc": nodc,
            "wod": wod or "",
            "cs": cs or "",
            "names": [name],
            "imo": "",
            "mmsi": "",
        })
    return rows


def parse_wikidata(bindings) -> list:
    grouped = {}
    for row in bindings:
        item = ((row.get("item") or {}).get("value") or "")
        qid = norm_qid(item)
        if not qid:
            continue
        bucket = grouped.setdefault(qid, {"qid": qid, "names": [], "imos": [], "mmsis": [], "css": []})
        label = ((row.get("label") or {}).get("value") or "").strip()
        if label and label not in bucket["names"]:
            bucket["names"].append(label)
        imo = norm_imo(((row.get("imo") or {}).get("value")))
        mmsi = norm_mmsi(((row.get("mmsi") or {}).get("value")))
        cs = norm_cs(((row.get("cs") or {}).get("value")))
        if imo and imo not in bucket["imos"]:
            bucket["imos"].append(imo)
        if mmsi and mmsi not in bucket["mmsis"]:
            bucket["mmsis"].append(mmsi)
        if cs and cs not in bucket["css"]:
            bucket["css"].append(cs)
    rows = []
    for qid, bucket in grouped.items():
        rows.append({
            "source": "wikidata",
            "qid": qid,
            "names": bucket["names"],
            "imo": bucket["imos"][0] if len(bucket["imos"]) == 1 else "",
            "mmsi": bucket["mmsis"][0] if len(bucket["mmsis"]) == 1 else "",
            "cs": bucket["css"][0] if len(bucket["css"]) == 1 else "",
            # Extra values stay visible so a one-value vote is not invented.
            "imos": bucket["imos"],
            "mmsis": bucket["mmsis"],
            "css": bucket["css"],
        })
    # Index only the single value. Ambiguous multi-values are expanded as separate
    # index rows that share the Q-id, so a lookup still finds the item, and the
    # fill step sees more than one value and refuses it.
    expanded = []
    for row in rows:
        imos = row["imos"] or [""]
        mmsis = row["mmsis"] or [""]
        css = row["css"] or [""]
        if len(imos) <= 1 and len(mmsis) <= 1 and len(css) <= 1:
            expanded.append(row)
            continue
        for imo in imos:
            for mmsi in mmsis:
                for cs in css:
                    copy = dict(row)
                    copy["imo"] = imo
                    copy["mmsi"] = mmsi
                    copy["cs"] = cs
                    expanded.append(copy)
    return expanded


def fetch(url: str, data=None, headers=None, timeout=180) -> bytes:
    hdrs = {"User-Agent": UA, "Accept": "application/json"}
    if headers:
        hdrs.update(headers)
    request = urllib.request.Request(url, data=data, headers=hdrs)
    context = ssl.create_default_context()
    last = None
    for attempt in range(5):
        try:
            with urllib.request.urlopen(request, timeout=timeout, context=context) as response:
                return response.read()
        except urllib.error.HTTPError as exc:
            last = exc
            if exc.code not in (429, 502, 503, 504):
                raise
            time.sleep(2 ** attempt)
        except urllib.error.URLError as exc:
            last = exc
            time.sleep(2 ** attempt)
    raise RuntimeError("fetch failed for " + url + ": " + str(last))


def sparql(query: str):
    body = urllib.parse.urlencode({"query": query}).encode("utf-8")
    raw = fetch(WIKIDATA_URL, data=body, headers={
        "Accept": "application/sparql-results+json",
        "Content-Type": "application/x-www-form-urlencoded",
    }, timeout=120)
    data = json.loads(raw.decode("utf-8"))
    return ((data.get("results") or {}).get("bindings") or [])


def batched(values, size):
    values = list(values)
    for start in range(0, len(values), size):
        yield values[start:start + size]


def query_wikidata(imos, mmsis) -> list:
    bindings = []
    for chunk in batched(sorted(set(imos)), 40):
        values = " ".join('"%s"' % item for item in chunk)
        query = (
            "SELECT ?item ?imo ?mmsi ?cs ?label WHERE {"
            " VALUES ?imo { " + values + " }"
            " ?item wdt:P458 ?imo ."
            " OPTIONAL { ?item wdt:P587 ?mmsi }"
            " OPTIONAL { ?item wdt:P2317 ?cs }"
            " OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = \"en\") }"
            "}"
        )
        bindings.extend(sparql(query))
        time.sleep(0.4)
    for chunk in batched(sorted(set(mmsis)), 40):
        values = " ".join('"%s"' % item for item in chunk)
        query = (
            "SELECT ?item ?imo ?mmsi ?cs ?label WHERE {"
            " VALUES ?mmsi { " + values + " }"
            " ?item wdt:P587 ?mmsi ."
            " OPTIONAL { ?item wdt:P458 ?imo }"
            " OPTIONAL { ?item wdt:P2317 ?cs }"
            " OPTIONAL { ?item rdfs:label ?label FILTER(LANG(?label) = \"en\") }"
            "}"
        )
        bindings.extend(sparql(query))
        time.sleep(0.4)
    return parse_wikidata(bindings)


def lookup_keys(vessels, platforms):
    """IMOs and MMSIs worth asking Wikidata about: stored on a vessel, or on a platform row that matches one."""
    imos = set()
    mmsis = set()
    for rec in vessels:
        imo = norm_imo(rec.get("imo"))
        mmsi = norm_mmsi(rec.get("mmsi"))
        if imo:
            imos.add(imo)
        if mmsi:
            mmsis.add(mmsi)
    index = Index()
    for row in platforms:
        if not row.get("deprecated"):
            index.add(row)
    for rec in vessels:
        names = vessel_names(rec)
        imo = norm_imo(rec.get("imo"))
        cs = norm_cs(rec.get("cs"))
        mmsi = norm_mmsi(rec.get("mmsi"))
        hits, _match, _blocked = choose(index, imo, cs, mmsi, names, False)
        for hit in hits:
            if hit.get("imo"):
                imos.add(hit["imo"])
            if hit.get("mmsi"):
                mmsis.add(hit["mmsi"])
    return imos, mmsis


def write_outputs(vessels, conflicts, fills, before, after):
    text = json.dumps(vessels, ensure_ascii=False, separators=(",", ":")) + "\n"
    VESSELS_JSON.write_text(text, encoding="utf-8")
    VESSELS_JS.write_text(JS_HEADER + "window.RV_VESSELS=" + text, encoding="utf-8")
    field_sources = {
        "wikipedia": {"source": ["existing_wiki"], "as_of": AS_OF,
                      "note": "Wikipedia URLs already stored on the vessel. No new Wikipedia URL was fetched."},
        "wikidata": {"source": ["existing_wiki", "wikidata"], "as_of": AS_OF,
                     "note": "Q-id. Existing Wikidata URLs were reduced to the Q-id. New Q-ids come from Wikidata SPARQL matched on IMO (P458) or on MMSI (P587) plus the normalized name."},
        "ices": {"source": ["nerc_c17", "ices_shipc"], "as_of": AS_OF,
                 "note": "ICES platform code. NERC C17 carries the code with IMO, call sign, MMSI and names. ICES SHIPC marks deprecated codes, which are not filled."},
        "imo": {"source": ["nerc_c17", "wikidata"], "as_of": AS_OF,
                "note": "Filled only when the source IMO passes the check digit and the match is IMO, or call sign plus name, or MMSI plus name."},
        "mmsi": {"source": ["nerc_c17", "wikidata"], "as_of": AS_OF},
        "cs": {"source": ["nerc_c17", "wikidata"], "as_of": AS_OF},
        "wod": {"source": ["nerc_c17", "ncei_platformlist"], "as_of": AS_OF,
               "note": "World Ocean Database platform code, only where the C17 record or the NCEI platform list states one. The cruise-table NCEI search link is unchanged."},
    }
    filled = {}
    for vid, fields in sorted(fills.items()):
        filled[vid] = {key: fields[key] for key in sorted(fields)}
    sources = {
        "as_of": AS_OF,
        "script": "tools/id_crosswalk.py",
        "note": "Per-field provenance for the identifier crosswalk. Vessel records do not each carry a source.",
        "sources": {
            "existing_wiki": {"title": "Wikipedia and Wikidata URLs already in the wiki field"},
            "nerc_c17": {"title": "NERC Vocabulary Server collection C17", "url": "https://vocab.nerc.ac.uk/collection/C17/current/", "fetched": AS_OF},
            "ices_shipc": {"title": "ICES Platform Codes, code type SHIPC", "url": "https://vocab.ices.dk/", "api": ICES_URL, "fetched": AS_OF},
            "wikidata": {"title": "Wikidata SPARQL", "url": WIKIDATA_URL, "properties": {"imo": "P458", "mmsi": "P587", "call_sign": "P2317"}, "fetched": AS_OF},
            "ncei_platformlist": {"title": "NCEI platform code list", "url": NCEI_URL, "fetched": AS_OF},
        },
        "fields": field_sources,
        "counts": {"before": before, "after": after},
        "fills": filled,
    }
    SOURCES_JSON.write_text(json.dumps(sources, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    review = {
        "as_of": AS_OF,
        "note": "Nothing in this file was written onto a vessel. A row means two candidates disagreed, or a source disagreed with a value already stored.",
        "count": len(conflicts),
        "conflicts": conflicts,
    }
    CONFLICTS_JSON.parent.mkdir(parents=True, exist_ok=True)
    CONFLICTS_JSON.write_text(json.dumps(review, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")


def cached(path: Path, url: str, refresh: bool) -> bytes:
    if path.exists() and not refresh:
        return path.read_bytes()
    data = fetch(url, headers={"Accept": "*/*"})
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    return data


def apply(cache_dir: Path, refresh: bool) -> int:
    print("fetch ICES SHIPC")
    ices_raw = cached(cache_dir / "ices_shipc.json", ICES_URL, refresh)
    deprecated, ices_names = parse_ices(ices_raw)
    print("ICES codes", len(ices_names), "deprecated", len(deprecated))
    print("fetch NERC C17")
    c17_raw = cached(cache_dir / "c17.jsonld", C17_URL, refresh)
    platforms = parse_c17(c17_raw, deprecated)
    attach_ices_names(platforms, ices_names)
    print("C17 concepts", len(platforms), "usable", sum(1 for row in platforms if not row["deprecated"]))
    print("fetch NCEI platform list")
    ncei_raw = cached(cache_dir / "platformlist.txt", NCEI_URL, refresh)
    ncei = parse_ncei(ncei_raw)
    print("NCEI rows", len(ncei))
    vessels = json.loads(VESSELS_JSON.read_text(encoding="utf-8"))
    before = count_fields(vessels)
    # A filled IMO or MMSI can match a further Wikidata row. Repeat from the
    # updated rows until neither the identifiers nor the records change.
    current = json.loads(json.dumps(vessels, ensure_ascii=False))
    seen_i, seen_m = set(), set()
    wikidata = []
    conflicts, fills = [], {}
    for _round in range(6):
        imos, mmsis = lookup_keys(current, platforms)
        new_i, new_m = imos - seen_i, mmsis - seen_m
        if new_i or new_m:
            print("Wikidata query IMOs", len(new_i), "MMSIs", len(new_m))
            wikidata.extend(query_wikidata(new_i, new_m))
            seen_i |= new_i
            seen_m |= new_m
        updated, conflicts, new_fills = crosswalk(current, platforms, wikidata, ncei)
        for vid, fields in new_fills.items():
            fills.setdefault(vid, {}).update(fields)
        if json.dumps(updated, ensure_ascii=False) == json.dumps(current, ensure_ascii=False) and not (lookup_keys(updated, platforms)[0] - seen_i or lookup_keys(updated, platforms)[1] - seen_m):
            current = updated
            break
        current = updated
    updated = current
    print("Wikidata items", len({row["qid"] for row in wikidata}))
    after = count_fields(updated)
    write_outputs(updated, conflicts, fills, before, after)
    print("before", json.dumps(before))
    print("after", json.dumps(after))
    print("conflicts", len(conflicts))
    print("wrote", VESSELS_JSON, SOURCES_JSON, CONFLICTS_JSON)
    return 0


def self_test() -> int:
    fails = []

    def check(name, cond):
        print(("ok " if cond else "FAIL ") + name)
        if not cond:
            fails.append(name)

    check("healy imo", imo_ok("9083380"))
    check("bad imo rejected", not imo_ok("8717352") and norm_imo("8717352") == "")
    check("mmsi", norm_mmsi("303902000") == "303902000" and norm_mmsi("12345") == "")
    check("call sign shape", norm_cs("nepp") == "NEPP" and norm_cs("MISSMOLLY") == "" and norm_cs("NOTAVAILABLE") == "")
    check("name prefix", norm_name("R/V Atlantis") == "atlantis" and norm_name("USCGC Healy") == "healy")
    check("atlantis ii stays distinct", norm_name("Atlantis II") != norm_name("Atlantis") and not names_match(["Atlantis II"], ["Atlantis"]))
    check("nuyina prefix", names_match(["Nuyina"], ["RSV Nuyina"]))

    platforms = [
        {"source": "nerc_c17", "ices": "33HQ", "names": ["Healy", "USCGC Healy"], "imo": "9083380", "mmsi": "303902000", "cs": "NEPP", "wod": "8979"},
        {"source": "nerc_c17", "ices": "33ZZ", "names": ["Healy"], "imo": "9083380", "mmsi": "303902000", "cs": "NEPP", "wod": "8979"},
        {"source": "nerc_c17", "ices": "09NX", "names": ["Nuyina"], "imo": "9797060", "mmsi": "503000183", "cs": "VMIC", "wod": "12143"},
        {"source": "nerc_c17", "ices": "31OLD", "names": ["Old Name"], "imo": "1234567", "mmsi": "", "cs": "OLDS", "wod": "", "deprecated": True},
        {"source": "nerc_c17", "ices": "77CS", "names": ["Call Sign Ship"], "imo": "9075228", "mmsi": "366123456", "cs": "WXYZ", "wod": ""},
        {"source": "nerc_c17", "ices": "77MM", "names": ["Mmsi Ship"], "imo": "9388443", "mmsi": "367000111", "cs": "ABCD", "wod": "55"},
    ]
    # 9075228 and 9388443 must be valid or the fixture is useless. Compute if needed.
    # Verify the fixture IMOs. If a fixture IMO is invalid, the test should fail loudly.
    wikidata = [
        {"source": "wikidata", "qid": "Q1563220", "names": ["USCGC Healy"], "imo": "9083380", "mmsi": "303902000", "cs": "NEPP"},
        {"source": "wikidata", "qid": "Q83567310", "names": ["IMO 9083380"], "imo": "9083380", "mmsi": "", "cs": ""},
        {"source": "wikidata", "qid": "Q42891707", "names": ["RSV Nuyina"], "imo": "9797060", "mmsi": "", "cs": ""},
        {"source": "wikidata", "qid": "Q111", "names": ["Call Sign Ship"], "imo": "", "mmsi": "366123456", "cs": "WXYZ"},
        {"source": "wikidata", "qid": "Q222", "names": ["Other Ship"], "imo": "1000009", "mmsi": "367000111", "cs": "ZZZZ"},
    ]
    ncei = [
        {"source": "ncei_platformlist", "nodc": "33HQ", "wod": "8979", "cs": "NEPP", "names": ["USCGC Healy"], "imo": "", "mmsi": ""},
        {"source": "ncei_platformlist", "nodc": "00WW", "wod": "4242", "cs": "ONLY", "names": ["Only Ncei"], "imo": "", "mmsi": ""},
        {"source": "ncei_platformlist", "nodc": "00W2", "wod": "111", "cs": "CLSH", "names": ["Clash"], "imo": "", "mmsi": ""},
        {"source": "ncei_platformlist", "nodc": "00W3", "wod": "222", "cs": "CLSH", "names": ["Clash"], "imo": "", "mmsi": ""},
    ]
    vessels = [
        {"id": "MV-H", "name": "Healy", "mmsi": "303902000", "cs": "NEPP", "imo": "9083380", "wiki": "https://en.wikipedia.org/wiki/USCGC_Healy", "src": "x"},
        {"id": "MV-N", "name": "Nuyina", "imo": "9797060", "src": "x"},
        {"id": "MV-C", "name": "Call Sign Ship", "cs": "WXYZ", "src": "x"},
        {"id": "MV-M", "name": "Mmsi Ship", "mmsi": "367000111", "src": "x"},
        {"id": "MV-NAME", "name": "Healy", "src": "x"},
        {"id": "MV-KEEP", "name": "Healy", "imo": "9083380", "mmsi": "999999999", "cs": "NEPP", "ices": "33HQ", "src": "x"},
        {"id": "MV-WD", "name": "Aegaeo", "wiki": "https://www.wikidata.org/wiki/Q52329894", "src": "x"},
        {"id": "MV-NCEI", "name": "Only Ncei", "cs": "ONLY", "src": "x"},
        {"id": "MV-CLASH", "name": "Clash", "cs": "CLSH", "src": "x"},
        {"id": "MV-DEP", "name": "Old Name", "cs": "OLDS", "src": "x"},
        {"id": "MV-II", "name": "Atlantis", "cs": "KAQP", "src": "x"},
    ]
    # Atlantis is not in the fixture sources, so it must stay empty.
    updated, conflicts, fills = crosswalk(vessels, platforms, wikidata, ncei)
    by = {rec["id"]: rec for rec in updated}

    check("wiki split wikipedia", by["MV-H"].get("wikipedia") == "https://en.wikipedia.org/wiki/USCGC_Healy" and "wiki" not in by["MV-H"])
    check("wiki split qid", by["MV-WD"].get("wikidata") == "Q52329894" and "wiki" not in by["MV-WD"] and "wikipedia" not in by["MV-WD"])
    check("healy keeps imo and gains wikidata", by["MV-H"]["imo"] == "9083380" and by["MV-H"].get("wikidata") == "Q1563220")
    check("two ices codes do not fill", "ices" not in by["MV-H"] or by["MV-H"].get("ices") in (None, ""))
    check("healy wod agrees", by["MV-H"].get("wod") == "8979")
    check("nuyina filled from imo", by["MV-N"].get("ices") == "09NX" and by["MV-N"].get("mmsi") == "503000183" and by["MV-N"].get("cs") == "VMIC" and by["MV-N"].get("wikidata") == "Q42891707" and by["MV-N"].get("wod") == "12143")
    check("call sign plus name fills imo", by["MV-C"].get("imo") == "9075228" and by["MV-C"].get("ices") == "77CS" and by["MV-C"].get("wikidata") == "Q111")
    check("mmsi plus name fills", by["MV-M"].get("ices") == "77MM" and by["MV-M"].get("imo") == "9388443")
    check("mmsi name blocks a second imo", by["MV-M"].get("imo") == "9388443" and not any(c["id"] == "MV-M" and c["field"] == "imo" and c["reason"] == "candidates disagree" for c in conflicts) or by["MV-M"].get("imo") != "1000009")
    check("name alone does not match", "ices" not in by["MV-NAME"] and "wikidata" not in by["MV-NAME"] and "imo" not in by["MV-NAME"])
    check("no overwrite mmsi", by["MV-KEEP"]["mmsi"] == "999999999" and by["MV-KEEP"]["ices"] == "33HQ")
    check("disagreement recorded", any(c["id"] == "MV-KEEP" and c["field"] == "mmsi" and len(c["candidates"]) >= 1 and c["existing"] == "999999999" for c in conflicts))
    check("ncei wod only", by["MV-NCEI"].get("wod") == "4242" and "ices" not in by["MV-NCEI"])
    check("ncei clash not filled", "wod" not in by["MV-CLASH"] and any(c["id"] == "MV-CLASH" and c["field"] == "wod" and len(c["candidates"]) >= 2 for c in conflicts))
    check("deprecated not used", "ices" not in by["MV-DEP"])
    check("unrelated ship untouched", "ices" not in by["MV-II"] and "wiki" not in by["MV-II"])
    check("fills recorded", fills["MV-N"].get("ices") == "nerc_c17" and fills["MV-WD"].get("wikidata") == "existing_wiki")
    check("ncei line", parse_ncei(b"09NX     12143     VMIC        NUYINA\n0611      6965                 BERLIN\n")[0]["wod"] == "12143")
    check("ncei berlin has no call sign", parse_ncei(b"0611      6965                 BERLIN\n")[0]["cs"] == "")
    parsed = parse_c17(json.dumps({"@graph": [{
        "@id": "http://vocab.nerc.ac.uk/collection/C17/current/09NX/",
        "owl:deprecated": "false",
        "skos:prefLabel": {"@value": "Nuyina"},
        "skos:definition": {"@value": json.dumps({"node": {"IMO": 9797060, "MMSI": 503000183, "callsign": "VMIC", "WOD": 12143}})},
    }, {
        "@id": "http://vocab.nerc.ac.uk/collection/C17/current/09NX/2/",
        "skos:prefLabel": {"@value": "old version"},
    }]}).encode(), set())
    check("c17 parser skips versions", len(parsed) == 1 and parsed[0]["ices"] == "09NX" and parsed[0]["imo"] == 9797060)
    dep = parse_c17(json.dumps({"@graph": [{
        "@id": "http://vocab.nerc.ac.uk/collection/C17/current/31OC/",
        "owl:deprecated": "false",
        "skos:prefLabel": {"@value": "Oceanographer"},
        "skos:definition": {"@value": "{}"},
    }]}).encode(), {"31OC"})
    check("ices deprecated flag", dep[0]["deprecated"] is True)

    # The call-sign fixture IMO must actually validate, otherwise the fill test is vacuous.
    check("fixture call sign imo valid", norm_imo("9075228") == "9075228")
    check("fixture mmsi imo valid", norm_imo("9388443") == "9388443")
    # Second Wikidata item on the same MMSI must not supply its IMO when the name differs.
    check("mmsi does not take the other ship's imo", by["MV-M"].get("imo") != "1000009")
    check("ices_former follows ices", FIELD_ORDER.index("ices_former") == FIELD_ORDER.index("ices") + 1)
    check("no em dash in module docstring", "\u2014" not in (__doc__ or "") and "\u2013" not in (__doc__ or ""))

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Vessel identifier crosswalk (ICES, NERC C17, Wikidata, NCEI).")
    parser.add_argument("--apply", action="store_true", help="fetch sources and write data/vessels.json, data/id_sources.json, and the review file")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and exit")
    parser.add_argument("--cache-dir", type=Path, default=Path("/tmp/rv-id-crosswalk"), help="reuse downloaded source files")
    parser.add_argument("--refresh", action="store_true", help="download sources again even when the cache exists")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.apply:
        return apply(args.cache_dir, args.refresh)
    parser.print_help()
    return 2


if __name__ == "__main__":
    raise SystemExit(main())
