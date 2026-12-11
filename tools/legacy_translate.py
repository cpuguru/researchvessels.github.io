#!/usr/bin/env python3
"""Scan imported legacy free-text for non-English values.

Originals stay exactly as recorded. Vessel names, people names, and institution
names are not translated. Other non-English free-text gets an English machine
translation as optional *_en fields plus translation metadata
{method: 'machine', lang: '<iso639-1>', reviewed: false}. Unique original/English
pairs are written to data/review/legacy_translation_pairs.json.

    python3 tools/legacy_translate.py
    python3 tools/legacy_translate.py --self-test
    python3 tools/legacy_translate.py --check

Stdlib only. Network is used only when a non-English free-text string needs a
machine translation.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import re
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "data" / "sources" / "legacy_shipsdb"
PAIRS_JSON = ROOT / "data" / "review" / "legacy_translation_pairs.json"
TEXT_EN_JSON = ROOT / "data" / "sources" / "legacy_european" / "text_en.json"
CRUISES_JSON = ROOT / "data" / "cruises.json"
OLD_SCHED_JSON = ROOT / "data" / "legacy_old_ship_sched.json"
PLAN_JSON = ROOT / "data" / "legacy_cruise_plan_fy2002.json"
AS_OF = "2026-12-08"
SOURCE_SHA256 = {
    "European.json": "46ffa5998ca85771c4e076565e37afc23b4d54cc8119d276af8ee2a417bb6571",
}
DASH_RE = re.compile("[\u2014\u2013]")
WORD_RE = re.compile(r"[A-Za-zÀ-ÿ']+")
NON_LATIN_RE = re.compile(
    r"[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF"
    r"\u0900-\u097F\u3040-\u30FF\u3400-\u9FFF]"
)
SCRIPT_LANG = (
    (re.compile(r"[\u0400-\u04FF]"), "ru"),
    (re.compile(r"[\u0370-\u03FF]"), "el"),
    (re.compile(r"[\u0590-\u05FF]"), "he"),
    (re.compile(r"[\u0600-\u06FF]"), "ar"),
    (re.compile(r"[\u3040-\u30FF]"), "ja"),
    (re.compile(r"[\u3400-\u9FFF]"), "zh"),
)
MODEL_RE = re.compile(r"[A-Za-z]*\d[\w./-]*")
PERSON_RE = re.compile(
    r"^(?:dr|prof|mr|ms|mrs|ing|sir|capt|captain|cdr)\b|[A-Z]\.\s*[A-Z]",
    re.I,
)
VESSEL_PREFIX_RE = re.compile(
    r"^(?:r/?v|ccgs|cgs|noaa ship|fs|fgs|hms|usns|uscg|rss|ssv)\b",
    re.I,
)
INST_HINTS = (
    "institut", "institute", "universidad", "universit", "university",
    "gmbh", "s.a.", "s.p.a", " n.v", " ltd", " limited", " inc.", " corp",
    "minister", "bundesanstalt", "sjofartsverket", "sjöfartsverket",
    "veritas", "capitan", "academy", "academ", "consejo", "consiglio",
    "cnrs", "ifremer", "geomar", "nioz", "jamstec", "whoi", "noaa",
    "csic", "awi", "max planck", "stiftung", "fondation", "foundation",
    "gesellschaft", "centro", "centre ", "center ", "laboratorio",
    "laboratory", "dirección", "direccion", "servicio", "chantier",
    "shipyard", "dry dock", "werf", "werft", "nederlands instituut",
    "voor visserij", "capitanía", "capitanía", "sjöfartsverket",
    "burrard", "breton industries", "animal sciences group",
)
PROPER_NOUN_COLUMNS = {
    "shipname", "name", "ship", "Owner", "owner", "Operator_Name",
    "operator", "Contact", "contact", "Affiliation", "affiliation",
    "Operator_Add1", "Operator_Add2", "Operator_Add3", "homeport",
    "Email", "Phone", "Fax", "url_ship", "url_schedule", "url_operator",
    "url_ship_original", "url_schedule_original", "url_operator_original",
    "url_ship_status", "url_schedule_status", "url_operator_status",
    "contact_email", "Call_sign", "NODC_Code", "Inmarsat_ID", "chief_scientist",
    "PI", "pi", "agency", "from", "to",
}
IDENTIFIER_COLUMNS = {
    "shipID", "ID", "id", "Call_sign", "NODC_Code", "Inmarsat_ID", "IMO",
    "imo", "cs", "ices", "mmsi",
}
CONTACT_COLUMNS = {
    "Email", "Phone", "Fax", "url_ship", "url_schedule", "url_operator",
    "url_ship_original", "url_schedule_original", "url_operator_original",
    "url_ship_status", "url_schedule_status", "url_operator_status",
    "contact_email",
}
SCAN_SKIP_COLUMNS = IDENTIFIER_COLUMNS | CONTACT_COLUMNS
SKIP_CRUISE_FIELDS = {
    "r2r_id", "r2r_url", "start", "end", "overlap", "grid",
}
EN_FUNC = set(
    """
    the a an of and or to for in on at by with from as is are was were be been
    being this that these those it its not no yes if then than into over under
    also only both more most other such same new old high low all any some each
    every between during after before while about against through including until
    within without upon across behind beyond plus per via near around among off
    up out so than too very can may must should would could will shall do does
    did doing done have has had having there here where when who which what
    ocean oceanography marine research survey surveys coastal waters open
    fisheries fishery science scientific physical chemical biological geological
    hydrographic mapping sampling training education support operations
    operational vessel ship cruise cruises area areas sea seas north south east
    west atlantic pacific indian arctic antarctic gulf bay fjord fjords island
    islands coast offshore inshore deep water lake lakes river rivers strait
    channel equipment winch crane lab laboratory acoustic acoustics sonar radar
    gps gyro compass radio satellite multibeam echosounder profiler class ice
    icebreaker fishing used using including equipped fitted installed mounted
    based located operated operating available
    """.split()
)
OTHER_FUNC = {
    "de": {
        "der", "die", "das", "und", "für", "nicht", "eine", "einer", "einem",
        "eines", "auf", "im", "den", "dem", "des", "zur", "zum", "werden",
        "wird", "auch", "nach", "bei", "oder", "als", "über", "zwischen",
        "sowie", "durch", "vom", "bis", "mit", "sich", "ist", "sind", "war",
        "wurde", "einem", "einer",
    },
    "fr": {
        "les", "des", "une", "dans", "pour", "avec", "sur", "aux", "cette",
        "sont", "été", "être", "qui", "que", "par", "mais", "nous", "vous",
        "leur", "ses", "ces", "est", "du", "au", "pas", "plus", "le", "la",
        "en", "ce", "ne",
    },
    "es": {
        "los", "las", "una", "para", "con", "por", "del", "este", "esta",
        "como", "más", "que", "sus", "está", "son", "entre", "sobre", "sin",
    },
    "it": {
        "il", "gli", "della", "delle", "per", "che", "non", "sono", "nel",
        "nella", "con", "una", "degli", "alla", "del", "dei", "dello",
    },
    "pt": {
        "os", "as", "uma", "para", "com", "por", "não", "dos", "das", "está",
        "são", "pelo", "pela", "em", "do", "da",
    },
    "nl": {
        "het", "een", "voor", "niet", "aan", "naar", "ook", "van", "op",
        "bij", "met", "als", "deze", "geen", "worden",
    },
    "sv": {
        "och", "för", "med", "att", "är", "på", "av", "det", "ett", "som",
        "inte", "från", "den", "om",
    },
    "da": {
        "og", "ikke", "fra", "til", "på", "er", "det", "en", "et", "som",
        "med", "af",
    },
    "no": {
        "og", "ikke", "fra", "til", "på", "er", "det", "en", "et", "som",
        "med", "av",
    },
    "pl": {
        "się", "nie", "jest", "oraz", "przez", "jak", "też", "tylko", "czy",
        "lub",
    },
}

MYMEMORY = "https://api.mymemory.translated.net/get?{query}"


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def load_gz_json(name: str):
    raw = gzip.decompress((SRC / (name + ".gz")).read_bytes())
    digest = hashlib.sha256(raw).hexdigest()
    expected = SOURCE_SHA256.get(name)
    if expected and digest != expected:
        raise SystemExit(f"{name} sha256 {digest} != {expected}")
    return json.loads(raw.decode("utf-8"))


def words_of(text: str) -> list[str]:
    return [w.lower() for w in WORD_RE.findall(text)]


def script_lang(text: str) -> str | None:
    for pattern, lang in SCRIPT_LANG:
        if len(pattern.findall(text)) >= 3:
            return lang
    return None


def looks_like_equipment(text: str) -> bool:
    tokens = re.findall(r"[A-Za-z0-9./+-]+", text)
    if len(tokens) < 3:
        return False
    models = sum(1 for t in tokens if MODEL_RE.fullmatch(t) and any(c.isdigit() for c in t))
    return models >= max(2, len(tokens) // 3)


def looks_like_institution(text: str) -> bool:
    folded = text.lower().replace("\u00f6", "o").replace("\u00f3", "o")
    return any(hint in folded for hint in INST_HINTS)


def looks_like_person(text: str) -> bool:
    compact = " ".join(text.split())
    if PERSON_RE.search(compact):
        return True
    parts = [p for p in re.split(r"[\s,;/]+", compact) if p]
    if 2 <= len(parts) <= 4 and all(re.match(r"^[A-ZÁÉÍÓÚÑÜ][A-Za-zÀ-ÿ'.-]*$", p) for p in parts):
        if not any(w.lower() in EN_FUNC or any(w.lower() in ws for ws in OTHER_FUNC.values()) for w in parts):
            return True
    return False


def looks_like_vessel_name(text: str) -> bool:
    compact = " ".join(text.split())
    if VESSEL_PREFIX_RE.match(compact):
        return True
    return False


def proper_noun_reason(column: str, text: str) -> str | None:
    if column in PROPER_NOUN_COLUMNS or column in IDENTIFIER_COLUMNS:
        if column in {"chief_scientist", "Contact", "contact", "PI", "pi"}:
            return "person"
        if column in {"shipname", "name", "ship"}:
            return "vessel"
        if column in {"from", "to", "homeport"}:
            return "place"
        if column in IDENTIFIER_COLUMNS:
            return "identifier"
        return "institution"
    if looks_like_vessel_name(text):
        return "vessel"
    if looks_like_institution(text):
        return "institution"
    if looks_like_person(text):
        return "person"
    return None


def detect_lang(text: str) -> str | None:
    """Return iso639-1 when the value is non-English prose, else None."""
    value = (text or "").strip()
    if not value:
        return None
    script = script_lang(value)
    if script:
        return script
    if looks_like_equipment(value):
        return None
    tokens = words_of(value)
    if len(tokens) < 4:
        return None
    en = sum(1 for w in tokens if w in EN_FUNC)
    best = None
    for lang, vocab in OTHER_FUNC.items():
        n = sum(1 for w in tokens if w in vocab)
        if n and (best is None or n > best[1]):
            best = (lang, n)
    if best and best[1] >= 2 and en == 0:
        return best[0]
    if best and best[1] >= 3 and best[1] > en:
        return best[0]
    return None


def ascii_hyphen(text: str) -> str:
    return DASH_RE.sub("-", text)


def translation_meta(lang: str) -> dict:
    return {"method": "machine", "lang": lang, "reviewed": False}


def machine_translate(text: str, lang: str, backend=None) -> str:
    if backend is not None:
        return ascii_hyphen(backend(text, lang))
    query = urllib.parse.urlencode({"q": text, "langpair": f"{lang}|en"})
    req = urllib.request.Request(
        MYMEMORY.format(query=query),
        headers={"User-Agent": "researchvessels.org legacy import"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    translated = (
        (payload.get("responseData") or {}).get("translatedText")
        or ""
    ).strip()
    if not translated or translated.lower() == text.lower():
        raise RuntimeError(f"machine translation returned nothing for lang={lang}")
    return ascii_hyphen(translated)


def iter_object_cells(table: str, rows, skip_columns: set[str]):
    for rec in rows:
        if not isinstance(rec, dict):
            continue
        for column, value in rec.items():
            if column in skip_columns:
                continue
            if not isinstance(value, str) or not value.strip():
                continue
            yield table, column, value, rec


def iter_positional_cells(table: str, doc, skip_fields: set[str]):
    fields = doc.get("fields") or []
    for vid, rows in (doc.get("cruises") or {}).items():
        for row in rows:
            for i, cell in enumerate(row):
                if i >= len(fields):
                    continue
                field = fields[i]
                if field in skip_fields:
                    continue
                if not isinstance(cell, str) or not cell.strip():
                    continue
                yield table, field, cell, {"vessel_id": vid}


def collect_sources():
    sources = []
    european = load_gz_json("European.json")
    sources.append(("European", "object", european, SCAN_SKIP_COLUMNS))
    if CRUISES_JSON.exists():
        sources.append(
            ("cruises.json", "positional", load_json(CRUISES_JSON), SKIP_CRUISE_FIELDS)
        )
    if OLD_SCHED_JSON.exists():
        sources.append(
            ("legacy_old_ship_sched.json", "positional", load_json(OLD_SCHED_JSON), SKIP_CRUISE_FIELDS)
        )
    if PLAN_JSON.exists():
        sources.append(
            ("legacy_cruise_plan_fy2002.json", "positional", load_json(PLAN_JSON), SKIP_CRUISE_FIELDS)
        )
    return european, sources


def classify_cells(sources):
    stats = defaultdict(lambda: defaultdict(Counter))
    hits = []
    skipped = []
    seen_skip = set()
    for table, kind, payload, skip in sources:
        if kind == "object":
            cells = iter_object_cells(table, payload, skip)
        else:
            cells = iter_positional_cells(table, payload, skip)
        for table_name, column, value, rec in cells:
            lang = detect_lang(value)
            if lang is None:
                stats[table_name][column]["en_or_other"] += 1
                continue
            reason = proper_noun_reason(column, value)
            if reason:
                stats[table_name][column]["skipped_" + reason] += 1
                key = (table_name, column, value, reason)
                if key not in seen_skip:
                    seen_skip.add(key)
                    skipped.append({
                        "original": value,
                        "reason": reason,
                        "table": table_name,
                        "column": column,
                    })
                continue
            stats[table_name][column][lang] += 1
            hits.append({
                "table": table_name,
                "column": column,
                "original": value,
                "lang": lang,
                "rec": rec,
            })
    return stats, hits, skipped


def flag_columns(stats) -> list[dict]:
    flags = []
    for table, columns in sorted(stats.items()):
        for column, counts in sorted(columns.items()):
            english = counts.get("en_or_other", 0)
            skipped = sum(v for k, v in counts.items() if k.startswith("skipped_"))
            non_en = sum(
                v for k, v in counts.items()
                if k not in {"en_or_other"} and not k.startswith("skipped_")
            )
            total = english + skipped + non_en
            if total >= 3 and english == 0 and (non_en + skipped) == total:
                flags.append({
                    "table": table,
                    "column": column,
                    "non_english_values": non_en + skipped,
                    "note": "entirely non-English with no English version",
                })
    return flags


def flag_tables(stats, column_flags) -> list[str]:
    flagged_tables = []
    by_table = defaultdict(list)
    for item in column_flags:
        by_table[item["table"]].append(item)
    for table, columns in stats.items():
        free_text_cols = [
            col for col, counts in columns.items()
            if sum(counts.values()) >= 3
        ]
        if free_text_cols and table in by_table and len(by_table[table]) == len(free_text_cols):
            flagged_tables.append(table)
    return flagged_tables


def cached_backend(stored_pairs):
    mapping = {
        (item["original"], item.get("lang")): item.get("en")
        for item in stored_pairs
        if item.get("original") and item.get("en")
    }

    def backend(text, lang):
        cached = mapping.get((text, lang))
        if cached:
            return cached
        return machine_translate(text, lang)

    return backend


def pair_hits(hits, backend=None):
    unique = {}
    for item in hits:
        key = (item["original"], item["lang"])
        slot = unique.setdefault(key, {
            "original": item["original"],
            "lang": item["lang"],
            "en": None,
            "translation": translation_meta(item["lang"]),
            "occurrences": [],
            "count": 0,
        })
        slot["count"] += 1
        occ = next(
            (o for o in slot["occurrences"] if o["table"] == item["table"] and o["column"] == item["column"]),
            None,
        )
        if occ is None:
            slot["occurrences"].append({
                "table": item["table"],
                "column": item["column"],
                "count": 1,
            })
        else:
            occ["count"] += 1
    pairs = []
    for slot in unique.values():
        slot["en"] = machine_translate(slot["original"], slot["lang"], backend=backend)
        slot["translation"] = translation_meta(slot["lang"])
        pairs.append({k: slot[k] for k in ("original", "en", "lang", "translation", "occurrences", "count")})
    pairs.sort(key=lambda p: (-p["count"], p["original"]))
    return pairs


def european_text_en_rows(hits, pairs):
    by_original = {(p["original"], p["lang"]): p for p in pairs}
    grouped = defaultdict(list)
    for item in hits:
        if item["table"] != "European":
            continue
        rec = item["rec"]
        grouped[rec.get("shipID")].append(item)
    rows = []
    for ship_id, items in sorted(grouped.items(), key=lambda kv: (kv[0] is None, kv[0])):
        row = {"shipID": ship_id}
        for item in items:
            pair = by_original[(item["original"], item["lang"])]
            column = item["column"]
            row[column] = item["original"]
            row[column + "_en"] = pair["en"]
            row[column + "_translation"] = translation_meta(item["lang"])
        rows.append(row)
    return rows


def build(backend=None):
    european, sources = collect_sources()
    stats, hits, skipped = classify_cells(sources)
    column_flags = flag_columns(stats)
    table_flags = flag_tables(stats, column_flags)
    pairs = pair_hits(hits, backend=backend)
    text_rows = european_text_en_rows(hits, pairs)
    scanned_values = sum(sum(c.values()) for cols in stats.values() for c in cols.values())
    unique_originals = len({item["original"] for item in hits})
    review = {
        "as_of": AS_OF,
        "script": "tools/legacy_translate.py",
        "source": "Legacy researchvessels.org database tables used in this import",
        "note": (
            "Non-English free-text is kept exactly as recorded. An English machine "
            "translation is stored alongside as optional *_en fields. Vessel names, "
            "people names (PIs, chief scientists, crew), and institution names were "
            "not translated. Repeats are one pair. No table or column is rewritten "
            "in the gzipped source dump."
        ),
        "translation_default": {"method": "machine", "reviewed": False},
        "tables": [name for name, _, _, _ in sources],
        "counts": {
            "european_rows": len(european),
            "tables_scanned": len(sources),
            "free_text_values_scanned": scanned_values,
            "non_english_values": len(hits),
            "non_english_unique": unique_originals,
            "translated_unique": len(pairs),
            "skipped_proper_noun_unique": len(skipped),
            "entirely_non_english_tables": len(table_flags),
            "entirely_non_english_columns": len(column_flags),
        },
        "flags": {
            "entirely_non_english_tables": table_flags,
            "entirely_non_english_columns": column_flags,
        },
        "skipped_proper_nouns": skipped[:40],
        "pairs": pairs,
    }
    text_en = {
        "as_of": AS_OF,
        "source": "data/sources/legacy_shipsdb/European.json.gz",
        "note": (
            "Optional English machine translations of non-English European free-text. "
            "Original values stay in European.json.gz. Fields named *_en sit beside "
            "the original column. translation metadata is method machine, iso639-1 "
            "source language, reviewed false."
        ),
        "rows": text_rows,
    }
    return {"review": review, "text_en": text_en, "hits": hits, "stats": stats}


def write_outputs(result):
    PAIRS_JSON.parent.mkdir(parents=True, exist_ok=True)
    TEXT_EN_JSON.parent.mkdir(parents=True, exist_ok=True)
    PAIRS_JSON.write_text(
        json.dumps(result["review"], ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    TEXT_EN_JSON.write_text(
        json.dumps(result["text_en"], ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )


def check() -> None:
    stored = load_json(PAIRS_JSON)
    result = build(backend=cached_backend(stored.get("pairs") or []))
    text_en = load_json(TEXT_EN_JSON)
    if stored.get("counts") != result["review"]["counts"]:
        raise SystemExit("legacy_translation_pairs.json counts drifted")
    if stored.get("flags") != result["review"]["flags"]:
        raise SystemExit("legacy_translation_pairs.json flags drifted")
    if stored.get("tables") != result["review"]["tables"]:
        raise SystemExit("legacy_translation_pairs.json tables drifted")
    stored_pairs = {(p["original"], p.get("en")) for p in stored.get("pairs") or []}
    fresh_pairs = {(p["original"], p.get("en")) for p in result["review"]["pairs"]}
    if stored_pairs != fresh_pairs:
        raise SystemExit("legacy_translation_pairs.json pairs drifted")
    for pair in stored.get("pairs") or []:
        meta = pair.get("translation") or {}
        if meta.get("method") != "machine" or meta.get("reviewed") is not False:
            raise SystemExit("pair is missing machine translation metadata")
        if pair.get("original") == pair.get("en"):
            raise SystemExit("pair copies the original as English")
        if DASH_RE.search(pair.get("en") or ""):
            raise SystemExit("English translation contains an em or en dash")
    if text_en.get("rows") != result["text_en"]["rows"]:
        raise SystemExit("legacy_european/text_en.json drifted")
    for row in text_en.get("rows") or []:
        for key, value in row.items():
            if key.endswith("_translation"):
                if value.get("method") != "machine" or value.get("reviewed") is not False:
                    raise SystemExit("text_en row is missing translation metadata")
    print("check ok")
    print(
        "translated {translated_unique} unique strings; "
        "non-English values {non_english_values}; "
        "skipped proper nouns {skipped_proper_noun_unique}; "
        "entirely non-English columns {entirely_non_english_columns}".format(
            **stored["counts"]
        )
    )


def self_test() -> int:
    fails = []

    def ok(name, cond):
        if not cond:
            fails.append(name)

    german = "Forschung im Nordatlantik und in der Nordsee"
    french = "Campagnes scientifiques dans le golfe de Gascogne"
    english = "Physical oceanography in the North Atlantic"
    ok("detect german", detect_lang(german) == "de")
    ok("detect french", detect_lang(french) == "fr")
    ok("english none", detect_lang(english) is None)
    ok("equipment none", detect_lang("Simrad EM1002, EM300 and Topas PS018") is None)
    cyrillic = (
        "\u0413\u0438\u0434\u0440\u043e\u0433\u0440\u0430\u0444\u0438\u0447\u0435\u0441\u043a\u0438\u0435 "
        "\u0440\u0430\u0431\u043e\u0442\u044b \u0432 \u0411\u0430\u0440\u0435\u043d\u0446\u0435\u0432\u043e\u043c "
        "\u043c\u043e\u0440\u0435 \u0437\u0438\u043c\u043e\u0439"
    )
    ok("cyrillic", detect_lang(cyrillic) == "ru")
    ok("mojibake not greek", detect_lang("Singlet Oxygen\u0393\u00c7\u00dcs") is None)
    ok("skip vessel", proper_noun_reason("shipname", "Polarstern") == "vessel")
    ok("skip person", proper_noun_reason("Contact", "Dr. Hans Müller") == "person")
    ok("skip instit", proper_noun_reason("Vessel_class", "Sjöfartsverket") == "institution")
    ok("skip awi", proper_noun_reason("Notes", "Alfred-Wegener-Institut") == "institution")
    ok("skip dutch instit", proper_noun_reason(
        "Underwater_vehicles_rov",
        "Animal Sciences Group, Wageningen UR Nederlands Instituut voor Visserijonderzoek",
    ) == "institution")
    ok("ascii hyphen", ascii_hyphen("north\u2013south") == "north-south")

    def backend(text, lang):
        mapping = {
            german: "Research in the North Atlantic and the North Sea",
            french: "Scientific cruises in the Bay of Biscay",
        }
        return mapping[text]

    fake_hits = [
        {"table": "European", "column": "Notes", "original": german, "lang": "de", "rec": {"shipID": 1}},
        {"table": "European", "column": "Notes", "original": german, "lang": "de", "rec": {"shipID": 2}},
        {"table": "European", "column": "Main_Activity", "original": french, "lang": "fr", "rec": {"shipID": 3}},
    ]
    pairs = pair_hits(fake_hits, backend=backend)
    ok("dedupe", len(pairs) == 2)
    g = next(p for p in pairs if p["original"] == german)
    ok("german count 2", g["count"] == 2)
    ok("meta method", g["translation"] == {"method": "machine", "lang": "de", "reviewed": False})
    ok("en text", g["en"] == "Research in the North Atlantic and the North Sea")
    rows = european_text_en_rows(fake_hits, pairs)
    ok("sidecar rows", len(rows) == 3)
    ok("sidecar en field", rows[0]["Notes_en"] == g["en"])
    ok("sidecar meta", rows[0]["Notes_translation"]["method"] == "machine")
    ok("keep original", rows[0]["Notes"] == german)

    mock_stats = {
        "European": {
            "Notes": Counter({"de": 10}),
            "Main_Activity": Counter({"en_or_other": 100}),
        }
    }
    flags = flag_columns(mock_stats)
    ok("flag german notes", flags == [{
        "table": "European",
        "column": "Notes",
        "non_english_values": 10,
        "note": "entirely non-English with no English version",
    }])
    ok("do not flag mixed table", flag_tables(mock_stats, flags) == [])

    all_de = {"European": {"Notes": Counter({"de": 10}), "Main_Activity": Counter({"de": 8})}}
    ok("flag whole table", flag_tables(all_de, flag_columns(all_de)) == ["European"])

    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return 1
    print("ok german and french free-text detected")
    print("ok vessel, person, and institution names are not translated")
    print("ok repeats become one pair")
    print("ok entirely non-English columns are flagged")
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Translate non-English legacy free-text")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.check:
        check()
        return 0
    result = build()
    counts = result["review"]["counts"]
    print(
        "translated {translated_unique} unique strings from {non_english_values} values; "
        "skipped proper nouns {skipped_proper_noun_unique}; "
        "entirely non-English columns {entirely_non_english_columns}".format(**counts)
    )
    if args.dry_run:
        return 0
    write_outputs(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
