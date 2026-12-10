#!/usr/bin/env python3
"""Turn parsed BSH and Ifremer pages into schedule rows. Stdlib only.

Imported by tools/import_schedule_bsh_ifremer.py. No network and no language model.
Translations come from data/sources/schedules/bsh_ifremer_phrases.json.
"""
from __future__ import annotations

import argparse
import calendar
import csv
import hashlib
import json
import re
import sys
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS
REPO = TOOLS.parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import schedules_lib as S  # noqa: E402

SOURCE_ID = "bsh_ifremer"
GAP_DAYS = 14          # pieces of one Ifremer campaign closer than this on one ship are one entry
YEAR_BLOCK_DAYS = 360  # a BSH row this long is a year-long block, not a cruise
DISCIPLINES = {"Biological oceanography", "Physical oceanography", "Chemical oceanography", "Marine geology",
               "Fisheries and aquaculture", "Atmosphere"}
DASH_RE = re.compile("[\u2014\u2013\u2212]")
TYPE_KIND = {
    "CNFH-CNFC-Autre Rech-OFEG": "cruise", "CNFH-CNFC-OFEG": "cruise", "Intérêt Public": "cruise",
    "Marine": "cruise", "Affrètement et Collaboration": "cruise",
    "Transit-Quai log": "transit", "Transit Valorisé": "transit",
    "Essais tech-Transit-Quai log": "maintenance",
    "Arrêt Technique et Essais Techniques": "maintenance", "Arrêt Technique": "maintenance",
    "Quai log": "port_period", "Attente": "standby", "Attente à quai effectif réduit": "standby",
}
# Type labels are internal Ifremer category names. English glosses are machine drafts for review.
TYPE_EN = {
    "CNFH-CNFC-Autre Rech-OFEG": None, "CNFH-CNFC-OFEG": None,
    "Intérêt Public": "Public interest", "Marine": "Navy",
    "Affrètement et Collaboration": "Charter and collaboration",
    "Transit-Quai log": "Transit and quay logistics", "Transit Valorisé": "Transit with science",
    "Essais tech-Transit-Quai log": "Technical trials, transit and quay logistics",
    "Arrêt Technique et Essais Techniques": "Technical stop and technical trials",
    "Arrêt Technique": "Technical stop",
    "Quai log": "Quay logistics", "Attente": "Waiting", "Attente à quai effectif réduit": "Waiting at quay, reduced crew",
}
INCLUDED_KINDS = {"cruise", "transit", "maintenance", "shipyard", "mobilization"}
PLACEHOLDER_RE = re.compile(r"^navire tiers", re.I)
# A14 / follow-up 5: credit and link, in the file-level sources block only (repo pattern: data/schedules/intl/index.json sources[])
SOURCE_META = {
    "bsh": {"credit": "Bundesamt f\u00fcr Seeschifffahrt und Hydrographie (BSH), Fahrtplanung der Forschungsschiffe",
            "link": "https://www2.bsh.de/aktdat/dod/fahrtplanung/", "operator": "BSH"},
    "ifremer": {"credit": "Ifremer, Flotte oc\u00e9anographique fran\u00e7aise (flotteoceanographique.fr), calendriers et bilans des navires",
                "link": "https://www.flotteoceanographique.fr/La-Flotte-en-action/Calendriers", "operator": "Ifremer"},
}
# A3: "verified" is not in schedules_lib.CONFIDENCE (machine, parsed, ocr_verified, manual); the nearest valid value is used.
VERIFIED_CONFIDENCE = "manual"
DRY_DOCK_SUBS = {"Chantier", "travaux", "?", None, "ESC", "Attente", "Attente \u00e0 quai avec Equipage",
                 "Attente \u00e0 quai sans Equipage", "Attente \u00e0 quai effectif r\u00e9duit"}


def load_verified():
    for p in (ROOT / "verified_ids.json", REPO / "data/sources/schedules/bsh_ifremer_verified.json"):
        if p.exists():
            return set(json.loads(p.read_text(encoding="utf-8"))["ids"])
    return set()




def slug(name: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", S.norm_ship_name(name).encode("ascii", "ignore").decode().lower()).strip("-") or "ship"


def fold(text):
    return DASH_RE.sub("-", text) if isinstance(text, str) else text


def load(name):
    return json.load(open(ROOT / name, encoding="utf-8"))


def month_len(y, m):
    return calendar.monthrange(y, m)[1]


# ---------------------------------------------------------------- translation cache
class Translator:
    def __init__(self, path):
        self.path = path
        raw = json.load(open(path, encoding="utf-8")) if path.exists() else {}
        if isinstance(raw, dict) and isinstance(raw.get("phrases"), dict):
            raw = raw["phrases"]
        self.cache = raw if isinstance(raw, dict) else {}
        self.wanted = set()
        self.missing = set()
        self.allow_missing = False

    def want(self, text):
        if text and text.strip():
            self.wanted.add(text)

    def get(self, text):
        """Return (english, lang) when the text is not English, else (None, None). None, 'missing' if not cached."""
        if not text or not text.strip():
            return None, None
        rec = self.cache.get(text)
        if rec is None:
            self.missing.add(text)
            return (None, None) if self.allow_missing else (None, "missing")
        lang = rec.get("lang")
        en = fold(rec.get("en") or "")
        if lang == "en" or not en or en.strip() == text.strip():
            return None, None
        return en, lang


def translation_object(pairs):
    if not pairs:
        return None
    langs = {lang for _f, lang in pairs}
    if len(langs) == 1:
        return {"method": "machine", "lang": pairs[0][1], "reviewed": False}
    return {f: {"method": "machine", "lang": lang, "reviewed": False} for f, lang in pairs}


# ---------------------------------------------------------------- shared helpers
def status_for(end_iso, today):
    end_d = S.parse_iso_date(end_iso)
    if end_d and end_d < today:
        return "completed"
    return "planned"


def port_rec(raw, idx, strip_code=False):
    raw = S.clean_text(raw, 160)
    if not raw:
        return None
    look = re.sub(r"\s*\([^)]*\)", "", raw).strip() if strip_code else raw
    rec = S.port_record(look, None, idx)
    rec["raw"] = raw
    return rec


def build_alias(path, valid_ids):
    doc = json.load(open(path, encoding="utf-8"))
    ships = {}
    for row in doc["ships"]:
        if row["id"] is not None and row["id"] not in valid_ids:
            raise ValueError("alias id not in vessel directory: " + str(row["id"]))
        ships[S.norm_ship_name(row["name"])] = row
    return ships, doc


# ---------------------------------------------------------------- BSH
def bsh_rows(parsed, aliases, idx, tr, today, retrieved_default):
    pages = {p["file"][4:-4]: p for p in parsed["pages"]}
    rows, excluded, review, unmatched = [], [], [], {}
    seen_ids = Counter()
    for r in parsed["records"]:
        page = pages.get(r.get("ship_page"), {})
        ship = r.get("ship_label") or r.get("ship_page")
        alias = aliases.get(S.norm_ship_name(ship))
        url = r.get("source_url") or page.get("url")
        base = {"source": "bsh", "ship_as_published": ship, "cruise_no": r.get("cruise_no"), "period_raw": r.get("period_raw"),
                "source_url": url}
        if r.get("issue") == "short_row":
            review.append(dict(base, category="uncertain_parse", detail="Row has fewer than 7 cells; not parsed", start="", end="", title=""))
            continue
        if not alias or alias.get("id") is None:
            unmatched[ship] = {"source": SOURCE_ID, "programme": "bsh", "name_as_published": ship, "scheduler_id": None,
                               "asset_id": None, "reason": "not in the reviewed alias table"}
        if r["issue"] == "month_only":
            excluded.append(dict(base, reason="month_only"))
            review.append(dict(base, category="month_only", detail="Period has no day; not given a day", start="", end="", title=" | ".join(r["topic_lines"])[:120]))
            continue
        if r["issue"] in ("no_date", "invalid_date", "single_date") or not r["start"]:
            review.append(dict(base, category="uncertain_parse", detail="Period not readable as a date range (%s)" % r["issue"], start="", end="", title=""))
            excluded.append(dict(base, reason=r["issue"]))
            continue
        start, end = r["start"], r["end"]
        if end < start:
            review.append(dict(base, category="uncertain_parse", detail="End date before start date", start=start, end=end, title=""))
            excluded.append(dict(base, reason="end_before_start"))
            continue
        span = (S.parse_iso_date(end) - S.parse_iso_date(start)).days + 1
        lines = r["topic_lines"]
        tags = [l for l in lines if l in DISCIPLINES]
        projects = [re.sub(r"^Projekt\s+", "", l) for l in lines if l.startswith("Projekt ")]
        free = [l for l in lines if l not in DISCIPLINES and not l.startswith("Projekt ")]
        title = fold(" ; ".join(free)) if free else None
        year_long = span >= YEAR_BLOCK_DAYS
        if year_long:
            review.append(dict(base, category="year_long_included", detail="%d day block kept as an entry (Doug, A11); entry_kind set to cruise, confirm the kind" % span, start=start, end=end, title=title or ""))
        kind = "transit" if (title or "").strip().lower() == "transit" else "cruise"
        # chief scientist, exactly as printed
        cl = r["chief_lines"]
        chief = None
        if cl:
            first = cl[0]
            inst_lines = cl[1:]
            if " / " in first and not inst_lines:
                nm, inst = first.split(" / ", 1)
                nm, inst_txt = nm.strip(), inst.strip()
            else:
                nm = first.rstrip().rstrip("/").strip()
                inst_txt = " ".join(inst_lines).strip().rstrip("/").strip()
            if nm.lower() not in ("", "unknown", "unbekannt", "n.n.", "nn", "-", "tba", "tbd"):
                chief = S.chief_record(nm, inst_txt or None)
        ports_raw = r.get("ports_raw")
        ports = None
        if ports_raw:
            parts = [p.strip() for p in re.split(r"\s+-\s+", ports_raw) if p.strip()]
            if parts:
                dep = port_rec(parts[0], idx)
                arr = port_rec(parts[-1], idx) if len(parts) > 1 else None
                via = [port_rec(p, idx) for p in parts[1:-1]]
                ports = {"depart": dep, "arrive": arr or dep, "via": via}
        pairs, extra = [], {}
        t_en, t_lang = tr.get(title) if title else (None, None)
        if t_lang == "missing":
            excluded.append(dict(base, reason="untranslated", title=title))
            review.append(dict(base, category="untranslated", detail="Title not in translation cache", start=start, end=end, title=title or ""))
            continue
        if t_en:
            extra["title_en"] = t_en
            pairs.append(("title", t_lang))
        area = S.clean_text(r.get("area_raw"), 400)
        a_en, a_lang = tr.get(area) if area else (None, None)
        if a_lang == "missing":
            excluded.append(dict(base, reason="untranslated", title=title))
            review.append(dict(base, category="untranslated", detail="Area not in translation cache", start=start, end=end, title=title or ""))
            continue
        if a_en:
            extra["purpose_en"] = a_en
            pairs.append(("purpose", a_lang))
        base_id = "bsh:%s:%s" % (slug(ship), r["cruise_no"])
        seen_ids[base_id] += 1
        eid = base_id if seen_ids[base_id] == 1 else "%s:%s" % (base_id, start)
        sched = alias.get("scheduler_id") if alias else None
        operator = "BSH"
        entry = S.make_entry(
            eid=eid, kind=kind, asset_type="ship", asset_id=alias.get("id") if alias else None,
            name_as_published=ship, start=start, end=end, precision="date",
            source_url=url, source_type="bsh-html", retrieved=r.get("retrieved") or retrieved_default,
            ingest_method="html", license_note="No reuse terms stated by BSH; source credited with link",
            status=status_for(end, today), doc_date=page.get("doc_date"),
            source_sha256=r.get("source_sha256"), source_last_seen=r.get("retrieved") or retrieved_default,
            scheduler_id=sched, ports=ports, area_text=area, title=title,
            project=", ".join(projects) if projects else None,
            notes=("Disciplines: " + "; ".join(tags)) if tags else None,
            chief_scientist=chief, confidence=("verified" if eid in load_verified() else "parsed"), translation=translation_object(pairs), **extra)
        if entry.get("confidence") == "verified":
            entry["confidence"] = VERIFIED_CONFIDENCE
        entry["_year_long"] = year_long
        entry["_operator"] = alias.get("operator") if alias else None
        entry["_source"] = "bsh"
        entry["_dash"] = bool(DASH_RE.search(json.dumps(entry, ensure_ascii=False)))
        problems = S.validate_optional_schedule(entry)
        if problems:
            review.append(dict(base, category="uncertain_parse", detail="Validation: " + ", ".join(problems), start=start, end=end, title=title or ""))
            excluded.append(dict(base, reason="invalid_optional"))
            continue
        if title and re.search(r"(?i)fahrtleit|Dr\.\s", title):
            review.append(dict(base, category="person_name_in_title", detail="Title text prints extra people names (kept as printed)", start=start, end=end, title=title))
        rows.append(entry)
    return rows, excluded, review, unmatched


# ---------------------------------------------------------------- Ifremer
def infer_span(c, fy):
    """Printed 'du dd/mm au dd/mm' to dates. Year chosen so the span covers the file year and this ship's pieces."""
    if "sd" not in c:
        return None
    pcs = c["pieces"]
    ds = []
    for p in pcs:
        try:
            ds.append(date(p["year"], p["month"], min(max(p["d1"], 1), month_len(p["year"], p["month"]))))
            ds.append(date(p["year"], p["month"], min(max(p["d2"], 1), month_len(p["year"], p["month"]))))
        except ValueError:
            pass
    if not ds:
        return None
    lo, hi = min(ds), max(ds)
    cands = []
    for ys in (fy - 1, fy):
        ye = ys if (c["em"], c["ed"]) >= (c["sm"], c["sd"]) else ys + 1
        try:
            s, e = date(ys, c["sm"], c["sd"]), date(ye, c["em"], c["ed"])
        except ValueError:
            continue
        if s <= date(fy, 12, 31) and e >= date(fy, 1, 1) and s <= hi + timedelta(days=3) and e >= lo - timedelta(days=3):
            cands.append((s, e))
    return cands[0] if len(cands) == 1 else None


def piece_days(p):
    y, m = p["year"], p["month"]
    d1 = max(p["d1"], 1)
    d2 = min(p["d2"], month_len(y, m))
    if d2 < d1:
        d2 = d1
    return [date(y, m, d) for d in range(d1, d2 + 1)]


def parse_task(txt):
    m = re.match(r"(\d\d)/(\d\d)\s*:\s*(.*)$", txt or "")
    return (int(m.group(1)), int(m.group(2)), m.group(3).strip()) if m else None


def ifremer_rows(files, aliases, idx, tr, today):
    rows, excluded, review, unmatched, quay, dry = [], [], [], {}, [], []
    cands = []
    first_cov = date(min(int(f["file"].split("_")[1]) if f["kind"] == "bilan" else 2026 for f in files), 1, 1)
    last_cov = date(2026, 12, 31)
    clusters = {}
    for f in files:
        fy = int(f["file"].split("_")[1]) if f["kind"] == "bilan" else 2026
        for c in f["cruises"]:
            days, sea = set(), set()
            for p in c["pieces"]:
                pd_ = piece_days(p)
                days.update(pd_)
                if p.get("subtitle") not in ("MOB", "DEMOB"):
                    sea.update(pd_)
            if not days:
                continue
            span = infer_span(c, fy)
            key = (c["row_ship"], c["cruise_attr"], c["title"], c["type_label"], c.get("dates_printed"), span)
            cl = clusters.setdefault(key, {"days": set(), "sea": set(), "units": []})
            cl["days"].update(days)
            cl["sea"].update(sea)
            cl["units"].append((f["doc_date"] or "", f, c, fy))
    units_of = defaultdict(list)
    for key, cl in clusters.items():
        units_of[(key[0], key[1], key[2], key[3])].extend(cl["units"])
    for key, cl in clusters.items():
        ship, attr, title0, type_label0, printed, span = key
        is_dry = False
        units = sorted(cl["units"], key=lambda u: u[0])
        _dd, f, c, fy = units[-1]          # newest file's tooltip and provenance
        title = fold(c["title"]) if c["title"] else None
        type_label = c["type_label"] or ""
        if True:
            D = sorted(cl["days"])
            base = {"source": "ifremer", "ship_as_published": ship, "cruise_no": attr, "period_raw": c.get("dates_printed"),
                    "source_url": f.get("url"), "start": str(D[0]), "end": str(D[-1]), "title": title or ""}
            if PLACEHOLDER_RE.match(ship):
                excluded.append(dict(base, reason="placeholder"))
                continue
            alias = aliases.get(S.norm_ship_name(ship))
            if not alias or alias.get("id") is None:
                unmatched[ship] = {"source": SOURCE_ID, "programme": "ifremer", "name_as_published": ship, "scheduler_id": None,
                                   "asset_id": None, "reason": "not in the reviewed alias table"}
            kind = TYPE_KIND.get(type_label)
            if kind is None:
                excluded.append(dict(base, reason="unknown_type", type_label=type_label))
                review.append(dict(base, category="unknown_type", detail="Type label %r is not in the type map" % type_label))
                continue
            subs = Counter(p.get("subtitle") for u in units for p in u[2]["pieces"])
            if type_label == "Essais tech-Transit-Quai log":
                top = subs.most_common(1)[0][0] if subs else None
                kind = {"ESC": "port_period", "Transit": "transit"}.get(top, "maintenance")
            if kind == "maintenance" and subs.get("Chantier", 0) > sum(v for k, v in subs.items() if k != "Chantier"):
                kind = "shipyard"
            if kind == "shipyard" and set(subs) <= DRY_DOCK_SUBS:
                is_dry = True
                dry.append(dict(base, reason="dry_dock_only", kind="shipyard", type_label=type_label))
                review.append(dict(base, category="dry_dock_only", detail="Shipyard row with only yard work (Chantier or similar) and no trials, mission or transit. Kept in the data and shown normally on the schedule page and vessel previews. Shipyard rows must not appear as part of the cruise tracks on the map. Counted per campaign.", title=title or ""))
            N = len(D)
            Dsea = sorted(cl["sea"]) if kind == "cruise" else D
            if kind == "cruise" and not Dsea:
                excluded.append(dict(base, reason="mob_demob_only"))
                review.append(dict(base, category="mob_demob_only", detail="Only mobilization or demobilization blocks on this ship for this campaign; no sea days, so no cruise row (A8)", title=title or ""))
                continue
            groups, basis, note = None, "blocks", None
            if span:
                s0, e0 = span
                sc, ec = max(s0, first_cov), min(e0, last_cov)
                consistent = abs((D[0] - sc).days) <= 3 and abs((D[-1] - ec).days) <= 3
                sparse = (e0 - s0).days + 1 > 3 * N + 21
                outside = D[0] < s0 - timedelta(days=3) or D[-1] > e0 + timedelta(days=3)
                if outside:
                    review.append(dict(base, category="uncertain_parse",
                                       detail="Calendar blocks %s to %s fall outside the printed dates %s to %s" % (D[0], D[-1], s0, e0)))
                    excluded.append(dict(base, reason="span_mismatch"))
                    continue
                if consistent and not sparse:
                    groups, basis = ([(Dsea[0], Dsea[-1])] if kind == "cruise" else [(s0, e0)]), "printed"
                elif sparse:
                    note = "series"
            else:
                review.append(dict(base, category="uncertain_parse", detail="Printed dates %s cannot be placed in a year from the calendar blocks" % c.get("dates_printed")))
                excluded.append(dict(base, reason="span_mismatch"))
                continue
            if groups is None:
                groups = [[Dsea[0], Dsea[0]]]
                for d in Dsea[1:]:
                    if (d - groups[-1][1]).days - 1 > GAP_DAYS:
                        groups.append([d, d])
                    else:
                        groups[-1][1] = d
                groups = [tuple(g) for g in groups]
            for gs, ge in groups:
                cands.append({"dry": is_dry, "ship": ship, "attr": attr, "title": title, "type_label": type_label, "kind": kind, "start": gs, "end": ge,
                              "basis": basis, "note": note, "file": f, "c": c, "alias": alias, "printed": c.get("dates_printed")})
    # cross-file merge: identical rows, then adjacent calendar-block rows
    cands.sort(key=lambda x: (x["ship"], x["attr"], x["title"] or "", x["start"], x["end"]))
    merged = []
    for x in cands:
        prev = merged[-1] if merged else None
        same = prev and (prev["ship"], prev["attr"], prev["title"], prev["type_label"]) == (x["ship"], x["attr"], x["title"], x["type_label"])
        if same and prev["start"] == x["start"] and prev["end"] == x["end"]:
            if (x["file"]["doc_date"] or "") >= (prev["file"]["doc_date"] or ""):
                merged[-1] = x
            continue
        if same and prev["basis"] == "blocks" and x["basis"] == "blocks" and (x["start"] - prev["end"]).days <= 1:
            prev["end"] = max(prev["end"], x["end"])
            if (x["file"]["doc_date"] or "") >= (prev["file"]["doc_date"] or ""):
                prev["file"], prev["c"] = x["file"], x["c"]
            continue
        merged.append(x)
    verified = load_verified()
    legs = Counter((x["ship"], x["attr"], x["title"]) for x in merged)
    id_seen = Counter()
    leg_no = Counter()
    for x in merged:
        ship, attr, title, c, f = x["ship"], x["attr"], x["title"], x["c"], x["file"]
        start, end = x["start"].isoformat(), x["end"].isoformat()
        kind, type_label, alias = x["kind"], x["type_label"], x["alias"]
        eid = "ifremer:%s:%s:%s" % (slug(ship), attr, start)
        id_seen[eid] += 1
        if id_seen[eid] > 1:
            review.append({"category": "id_collision", "source": "ifremer", "ship_as_published": ship, "cruise_no": attr, "period_raw": x["printed"],
                           "start": start, "end": end, "title": title or "", "detail": "Same ship, campaign id and start as another row; suffix added",
                           "source_url": f.get("url")})
            eid = "%s:%d" % (eid, id_seen[eid])
        row_base = {"source": "ifremer", "ship_as_published": ship, "cruise_no": attr, "period_raw": x["printed"], "source_url": f.get("url"),
                    "start": start, "end": end, "title": title or ""}
        if kind in ("port_period", "standby"):
            quay.append({"id": eid, "ship": ship, "kind": kind, "start": start, "end": end, "title": title, "type_label": type_label, "file": f["file"]})
            continue
        key = (ship, attr, title)
        leg = None
        if legs[key] > 1:
            leg_no[key] += 1
            leg = str(leg_no[key])
        chief = None
        if c.get("chief") and c["chief"] not in ("?", "-"):
            chief = S.chief_record(c["chief"], c.get("organisation"))
        tasks = []
        for lab in ("mob", "demob"):
            for t in c.get(lab) or []:
                pt = parse_task(t)
                if not pt:
                    continue
                dd, mm, name = pt
                for yy in {x["start"].year, x["end"].year}:
                    try:
                        dt_ = date(yy, mm, dd)
                    except ValueError:
                        continue
                    # MOB and DEMOB days sit just outside the sea-day dates, so the window is widened by 5 days
                    if x["start"] - timedelta(days=5) <= dt_ <= x["end"] + timedelta(days=5):
                        tasks.append((dt_, name))
        tasks = sorted(set(tasks))
        tasks = [t for t in tasks if not re.match(r"^Mer\b", t[1])]
        ports = None
        if tasks:
            dep = port_rec(tasks[0][1], idx, strip_code=True)
            arr = port_rec(tasks[-1][1], idx, strip_code=True)
            via, seen_n = [], {tasks[0][1], tasks[-1][1]}
            for _d, nm in tasks[1:-1]:
                if nm not in seen_n:
                    seen_n.add(nm)
                    via.append(port_rec(nm, idx, strip_code=True))
            ports = {"depart": dep, "arrive": arr, "via": via}
        extra, pairs = {}, []
        def newest(field):
            for u in reversed(sorted(units_of[(x["ship"], x["attr"], x["title"], x["type_label"])], key=lambda u: u[0])):
                if u[2].get(field):
                    return u[2][field]
            return None
        theme = S.clean_text(newest("thematique"), 4000)
        work = S.clean_text(newest("travaux"), 4000)
        notes_text = "\n".join(p for p in (("Theme: " + theme) if theme else None, ("Work: " + work) if work else None) if p) or None
        missing_here = False
        if title:
            en, lang = tr.get(title)
            if lang == "missing":
                missing_here = True
            elif en:
                extra["title_en"] = en
                pairs.append(("title", lang))
        parts_en, langs, any_en = [], [], False
        for label, text in (("Theme", theme), ("Work", work)):
            if not text:
                continue
            en, lang = tr.get(text)
            if lang == "missing":
                missing_here = True
                continue
            if en:
                any_en = True
                langs.append(lang)
            parts_en.append("%s: %s" % (label, en or text))
        if any_en and not missing_here:
            extra["notes_en"] = "\n".join(parts_en)
            pairs.append(("notes", langs[0]))
        if missing_here:
            excluded.append(dict(row_base, reason="untranslated"))
            review.append(dict(row_base, category="untranslated", detail="Text not in translation cache"))
            continue
        kl_en = TYPE_EN.get(type_label)
        if kl_en:
            extra["kind_label_en"] = kl_en
            pairs.append(("kind_label", "fr"))
        entry = S.make_entry(
            eid=eid, kind=kind, asset_type="ship", asset_id=alias.get("id") if alias else None,
            name_as_published=ship, start=start, end=end, precision="date",
            source_url=f.get("url"), source_type="ifremer-html", retrieved=f.get("retrieved"),
            ingest_method="html", license_note="No reuse terms stated by Ifremer; source credited with link",
            status=status_for(end, today), doc_date=f.get("doc_date"),
            source_sha256=f.get("sha256"), source_last_seen=f.get("retrieved"),
            scheduler_id=alias.get("scheduler_id") if alias else None, ports=ports, title=title,
            kind_label=type_label or None, leg=leg, notes=notes_text, chief_scientist=chief,
            confidence=("verified" if eid in verified else "parsed"), translation=translation_object(pairs), **extra)
        if entry.get("confidence") == "verified":
            entry["confidence"] = VERIFIED_CONFIDENCE
        entry["_dry"] = bool(x.get("dry"))
        entry["_source"] = "ifremer"
        entry["_basis"] = x["basis"]
        entry["_printed"] = x["printed"]
        entry["_series"] = x["note"]
        problems = S.validate_optional_schedule(entry)
        if problems:
            review.append(dict(row_base, category="uncertain_parse", detail="Validation: " + ", ".join(problems)))
            excluded.append(dict(row_base, reason="invalid_optional"))
            continue
        rows.append(entry)
    return rows, excluded, review, unmatched, quay, dry


# ---------------------------------------------------------------- MFP overlap
def mfp_overlaps(entries, mfp_rows):
    by_asset = defaultdict(list)
    for m in mfp_rows:
        aid = (m.get("asset") or {}).get("id")
        if aid:
            by_asset[aid].append(m)
    out = []
    for e in entries:
        aid = (e.get("asset") or {}).get("id")
        if not aid:
            continue
        for m in by_asset.get(aid, ()):
            if S.overlaps(e["start"], e["end"], str(m["start"])[:10], str(m["end"])[:10]):
                out.append((e, m))
    return out


def collect_strings(bsh_parsed, ifr_files):
    out = set()
    for r in bsh_parsed["records"]:
        if r.get("issue") == "short_row" or not r.get("topic_lines"):
            pass
        lines = r.get("topic_lines") or []
        free = [l for l in lines if l not in DISCIPLINES and not l.startswith("Projekt ")]
        if free:
            out.add(fold(" ; ".join(free)))
        if r.get("area_raw"):
            out.add(S.clean_text(r["area_raw"], 400))
    for f in ifr_files:
        for c in f["cruises"]:
            if TYPE_KIND.get(c["type_label"]) in ("port_period", "standby", None):
                continue
            if c.get("title"):
                out.add(fold(c["title"]))
            for fld in ("thematique", "travaux"):
                th = S.clean_text(c.get(fld), 4000)
                if th:
                    out.add(th)
    return sorted(x for x in out if x)


def run_build(repo: Path, work: Path, today: date | None = None, allow_untranslated: bool = False) -> list:
    """Parse products in work/ into draft_rows_YYYY.json. No network. Returns the clean rows."""
    global ROOT, REPO
    ROOT = Path(work)
    REPO = Path(repo)
    class Args:
        collect = False
        allow_untranslated = allow_untranslated
    args = Args()
    args.today = today.isoformat() if today else None
    _main(args)
    rows = []
    for path in sorted(ROOT.glob("draft_rows_[0-9][0-9][0-9][0-9].json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        rows.extend(doc.get("entries") or [])
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--collect", action="store_true")
    ap.add_argument("--today", default=None)
    ap.add_argument("--allow-untranslated", action="store_true")
    args = ap.parse_args()
    _main(args)


def _main(args):
    today = date.fromisoformat(args.today) if getattr(args, "today", None) else S.today_utc()
    bsh = load("parsed_bsh.json")
    ifr = load("parsed_ifremer.json")
    if args.collect:
        strings = collect_strings(bsh, ifr)
        json.dump(strings, open(ROOT / "to_translate.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
        print("strings to translate:", len(strings))
        return
    idx = S.directory_indexes(REPO)
    valid = {v["id"] for v in idx["vessels"] if isinstance(v, dict)}
    alias_path = ROOT / "bsh_ifremer_aliases.json"
    if not alias_path.exists():
        alias_path = REPO / "data/sources/schedules/bsh_ifremer_aliases.json"
    aliases, alias_doc = build_alias(alias_path, valid)
    phrase_path = ROOT / "translations_cache.json"
    if not phrase_path.exists():
        phrase_path = REPO / "data/sources/schedules/bsh_ifremer_phrases.json"
    tr = Translator(phrase_path)
    tr.allow_missing = args.allow_untranslated
    manifest = load("manifest.json")
    retrieved_default = manifest[1].get("fetched_at")
    b_rows, b_exc, b_rev, b_unm = bsh_rows(bsh, aliases, idx, tr, today, retrieved_default)
    i_rows, i_exc, i_rev, i_unm, quay, dry = ifremer_rows(ifr, aliases, idx, tr, today)
    rows = b_rows + i_rows
    # MFP overlap
    mfp_rows = []
    intl_files = sorted((REPO / "data" / "schedules" / "intl").glob("[0-9][0-9][0-9][0-9].json"))
    for p in intl_files:
        mfp_rows += json.load(open(p, encoding="utf-8"))["entries"]
    overlaps = mfp_overlaps(rows, mfp_rows)
    dry_review_keys = {(r["ship_as_published"], r["start"]) for r in i_rev if r["category"] == "dry_dock_only"}
    other_rows = []
    for p in sorted((REPO / "data" / "schedules").glob("[0-9][0-9][0-9][0-9].json")):
        other_rows += json.load(open(p, encoding="utf-8")).get("entries", [])
    other_overlaps = mfp_overlaps(rows, other_rows)
    review = b_rev + i_rev
    for e, m in overlaps:
        review.append({"category": "mfp_duplicate", "source": e["_source"], "ship_as_published": e["asset"]["name_as_published"],
                       "cruise_no": e["id"], "period_raw": "", "start": e["start"], "end": e["end"], "title": e.get("title") or "",
                       "detail": "Overlaps MFP row %s (%s to %s) %s" % (m["id"], str(m["start"])[:10], str(m["end"])[:10], (m.get("title") or "")[:80]),
                       "source_url": e["source"]["url"]})
    unmatched = {**b_unm, **i_unm}
    for u in unmatched.values():
        review.append({"category": "unmatched_ship", "source": u["programme"], "ship_as_published": u["name_as_published"], "cruise_no": "", "period_raw": "",
                       "start": "", "end": "", "title": "", "detail": u["reason"], "source_url": ""})
    for e in rows:
        if e.get("_dry"):
            k = (e["asset"]["name_as_published"], e["start"])
            if k not in dry_review_keys:
                review.append({"category": "dry_dock_only", "source": "ifremer", "ship_as_published": e["asset"]["name_as_published"], "cruise_no": e["id"].split(":")[2],
                               "period_raw": "", "start": e["start"], "end": e["end"], "title": e.get("title") or "",
                               "detail": "Extra leg of a dry-dock campaign that is split into legs; shown normally on the schedule page; must not appear as part of the cruise tracks on the map", "source_url": e["source"]["url"]})
    for a in alias_doc["ships"]:
        if "Needs Doug" in a["note"]:
            review.append({"category": "alias_to_confirm", "source": "ifremer", "ship_as_published": a["name"], "cruise_no": "", "period_raw": "",
                           "start": "", "end": "", "title": "", "detail": a["note"], "source_url": ""})
    if tr.missing and not args.allow_untranslated:
        print("untranslated strings:", len(tr.missing))
    # year shards
    by_year = defaultdict(list)
    for e in rows:
        by_year[S.year_of(e)].append(e)
    for old in ROOT.glob("draft_rows_[0-9][0-9][0-9][0-9].json"):
        old.unlink()
    summary = {"today": today.isoformat(), "years": {}, "by_source": Counter(), "by_ship": Counter(), "by_scheduler": Counter(),
               "by_kind": Counter(), "matched_ships": sorted({e["asset"]["name_as_published"] for e in rows if e["asset"]["id"]}),
               "unmatched_ships": sorted(unmatched), "mfp_duplicates": len(overlaps), "quay_wait_rows": len(quay)}
    for year in sorted(by_year):
        ent = sorted(by_year[year], key=lambda e: (e["start"], e["id"]))
        clean = [S.compact_entry({k: v for k, v in e.items() if not k.startswith("_")}) for e in ent]
        doc = {"schema": S.SCHEMA, "year": year, "source": SOURCE_ID, "status": "DRAFT, not for import until Doug signs off",
               "counts": {"entries": len(clean)}, "entries": clean}
        (ROOT / ("draft_rows_%s.json" % year)).write_text(S.dump_json(doc), encoding="utf-8")
        summary["years"][year] = {"total": len(clean), "bsh": sum(1 for e in ent if e["_source"] == "bsh"), "ifremer": sum(1 for e in ent if e["_source"] == "ifremer")}
    for e in rows:
        summary["by_source"][e["_source"]] += 1
        summary["by_ship"][e["asset"]["name_as_published"]] += 1
        summary["by_scheduler"][e.get("scheduler_id")] += 1
        summary["by_kind"][e["entry_kind"]] += 1
    summary["entries"] = len(rows)
    summary["mfp_intl_files"] = [p.name for p in intl_files]
    summary["mfp_intl_rows_checked"] = len(mfp_rows)
    summary["other_schedule_rows_checked"] = len(other_rows)
    summary["other_schedule_overlaps"] = len(other_overlaps)
    summary["dry_dock_only_flagged"] = len(dry)
    summary["year_long_bsh_included"] = sum(1 for e in rows if e.get("_year_long"))
    summary["verified_rows"] = sum(1 for e in rows if e.get("confidence") == VERIFIED_CONFIDENCE)
    summary["ifremer_dates_basis"] = Counter(e["_basis"] for e in rows if e["_source"] == "ifremer")
    summary["ifremer_series_flagged"] = sum(1 for e in rows if e["_source"] == "ifremer" and e.get("_series"))
    summary["single_day_rows"] = Counter(e["_source"] for e in rows if e["start"] == e["end"])
    summary["excluded"] = Counter(x["reason"] for x in b_exc + i_exc)
    summary["review"] = Counter(r["category"] for r in review)
    summary["quay_by_kind"] = Counter(q["kind"] for q in quay)
    summary["untranslated_missing"] = len(tr.missing)
    json.dump(summary, open(ROOT / "draft_summary.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False, default=dict)
    json.dump({"schema": "rv-bsh-ifremer-excluded/1", "note": "Rows left out of the draft. Reasons: placeholder, year_long_block, month_only, span_mismatch, untranslated, unknown_type, invalid_optional.",
               "excluded": b_exc + i_exc}, open(ROOT / "excluded.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    json.dump({"schema": "rv-bsh-ifremer-quay-wait/1", "note": "Ifremer quay logistics (port_period) and waiting (standby) periods. Not in draft rows. Listed so Doug can decide.", "rows": quay},
              open(ROOT / "excluded_quay_wait.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    json.dump({"schema": "rv-bsh-ifremer-dry-dock/1", "note": "Ifremer shipyard rows with only yard work and no trials, mission or transit. Flagged in review.csv; kept in the draft unless DROP_DRY_DOCK is set.", "rows": dry},
              open(ROOT / "dry_dock_flagged.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    json.dump({"schema": "rv-bsh-ifremer-unmatched/1", "unmatched": list(unmatched.values())}, open(ROOT / "unmatched.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    # staging file, same idea as data/sources/schedules/mfp_intl_entries.json
    stage = {"schema": S.SCHEMA, "source": SOURCE_ID, "retrieved": retrieved_default, "note": "Staging for the draft. Not committed anywhere.",
             "sources": [{"id": k, "url": v["link"], "entries": sum(1 for e in rows if e["_source"] == k), "license_note": "No reuse terms stated by %s; source credited with link" % v["operator"],
                          "credit": v["credit"], "scheduler_ids": sorted({e.get("scheduler_id") for e in rows if e["_source"] == k and e.get("scheduler_id")})} for k, v in SOURCE_META.items()],
             "counts": {"entries": len(rows)}, "entries": sorted([S.compact_entry({k: v for k, v in e.items() if not k.startswith("_")}) for e in rows], key=lambda e: (e["start"], e["id"]))}
    (ROOT / "bsh_ifremer_entries.json").write_text(S.dump_json(stage), encoding="utf-8")
    # draft international index, same shape as data/schedules/intl/index.json on main (sources[] carries url and license_note)
    src_list = [{"id": k, "url": v["link"], "entries": sum(1 for e in rows if e["_source"] == k), "license_note": "No reuse terms stated by %s; source credited with link" % v["operator"],
                          "credit": v["credit"], "scheduler_ids": sorted({e.get("scheduler_id") for e in rows if e["_source"] == k and e.get("scheduler_id")})} for k, v in SOURCE_META.items()]
    ymeta = [{"year": y, "entries": len(v), "by_asset_type": {"ship": len(v)}} for y, v in sorted(by_year.items())]
    shipmap = defaultdict(list)
    for e in rows:
        if e["asset"].get("id"):
            shipmap[e["asset"]["id"]].append(e)
    dindex = {"schema": S.SCHEMA, "source": SOURCE_ID, "status": "DRAFT, not for import until Doug signs off",
              "note": "Draft international BSH and Ifremer schedules. All rows, including shipyard rows, are shown normally on the schedule page and vessel previews. Any future schedule-to-map overlay must exclude entry_kind shipyard.",
              "years": ymeta, "sources": src_list,
              "counts": {"entries": len(rows), "years": len(ymeta), "ships": len(shipmap)}}
    (ROOT / "draft_intl_index.json").write_text(S.dump_json(dindex), encoding="utf-8")
    cols = ["category", "source", "ship_as_published", "cruise_no", "period_raw", "start", "end", "title", "detail", "source_url"]
    with open(ROOT / "review.csv", "w", encoding="utf-8", newline="") as fh:
        w = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        for r in sorted(review, key=lambda r: (r["category"], r.get("source", ""), r.get("ship_as_published") or "", r.get("start") or "")):
            w.writerow({k: fold(r.get(k, "")) if isinstance(r.get(k, ""), str) else r.get(k, "") for k in cols})
    if tr.missing:
        json.dump(sorted(tr.missing), open(ROOT / "missing_translations.json", "w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(json.dumps({k: (dict(v) if isinstance(v, Counter) else v) for k, v in summary.items() if k not in ("matched_ships", "by_ship")}, ensure_ascii=False)[:2500])


if __name__ == "__main__":
    main()
