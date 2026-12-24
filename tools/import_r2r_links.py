#!/usr/bin/env python3
"""Build dated R2R link files for directory ships that already have an MV id.

Phase 1 of the R2R cruise-content plan. One bulk snapshot, no per-cruise calls,
no new vessel ids. Phase 2 (issue 136) stores the chief scientist name and
institution on every cruise that names one, not only on cruises that also
have a report, award, or repository link. Reads the public list endpoints (about six GETs, one second
apart) or an offline directory, then writes data/r2r/links/MV-XXXX.json.

The bare https://service.rvdata.us/api/cruise/ list is only cruise id and name.
R2R ignores the limit parameter and returns the full cruise model when any
query string is present, so the cruise GET is /api/cruise/?limit=0. That is
still one bulk response, not a per-cruise call.

Chief scientist rows come from one bulk GET of role "Scientist, Chief".
Only the name and the institution are kept. Person ids, profile URLs, ORCID
ids, and every other role are dropped.

Ships are matched with the same rules as tools/import_r2r_cruises.py
(IMO, MMSI, call sign, ICES, or one stored r2r_id). A name is not a match
key. Unmatched and ambiguous R2R vessels go to
data/r2r/review/unmatched_vessels.json. This script does not edit
data/vessels.json, data/cruises.json, or vessel records.

Reviewed NGDC geosamples corrections live in
data/sources/r2r/ngdc_link_corrections.json. build_links() replaces or
drops those URLs. Other links on the same cruise are left as stored.

    python3 tools/import_r2r_links.py
    python3 tools/import_r2r_links.py --self-test
    python3 tools/import_r2r_links.py --check
    python3 tools/import_r2r_links.py --fill-cruises
    python3 tools/import_r2r_links.py --fill-chiefs --offline /path/to/dumps
    python3 tools/import_r2r_links.py --offline /path/to/dumps

--fill-cruises does not use the network. It appends cruises from
data/r2r/cruises that are missing from the link snapshot. Existing rows,
counts, and the snapshot as-of date stay as they are. A new row keeps the
departure date and, when the cruise file has one, the cruise DOI. No chief
scientist is stored on an added row.

--fill-chiefs is the Phase 2 pass. It reads the bulk cruise list and the
bulk chief list from --offline DIR (it does not use the network) and fills
an empty chief cell on a committed row when R2R names a chief for that
cruise. Chief cells that are already stored stay as they are. Links, rows,
other counts, the snapshot as-of date, and the reviewed NGDC corrections
stay as they are. Run --fill-cruises first so every cruise is listed.

Offline dumps are vessel.json, cruise.json (full cruise model; cruise_full.json
is also accepted), document.json, award.json, related_data.json, and
person_chief.json. Each file may be an API object or a data array.
Standard library only.
"""
from __future__ import annotations

import argparse
import gzip
import json
import re
import time
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from datetime import datetime, timezone
from pathlib import Path

import import_r2r_cruises as R

ROOT = Path(__file__).resolve().parents[1]
NGDC_CORRECTIONS = ROOT / "data" / "sources" / "r2r" / "ngdc_link_corrections.json"
NGDC_SCHEMA = "rv-r2r-ngdc-link-corrections/1"
NGDC_REVIEW = "data/review/ngdc_r2r_links_2026-12-10.md"
NGDC_MARK = "ngdc.noaa.gov/geosamples-api/"
OUT_DIR = ROOT / "data" / "r2r" / "links"
REVIEW_JSON = ROOT / "data" / "r2r" / "review" / "unmatched_vessels.json"
ALLOW_JS = ROOT / "assets" / "r2r_links.js"

API = "https://service.rvdata.us/api"
VESSEL_API = API + "/vessel/"
CRUISE_API = API + "/cruise/?limit=0"
DOCUMENT_API = API + "/document/"
AWARD_API = API + "/award/"
RELATED_API = API + "/related_data/"
CHIEF_API = API + "/person/roletype_id/" + urllib.parse.quote("Scientist, Chief")
CRUISE_PAGE = "https://www.rvdata.us/search/cruise/"
CRUISE_DIR = ROOT / "data" / "r2r" / "cruises"
ROW_ID = re.compile(r"^[A-Za-z0-9][A-Za-z0-9-]{0,40}$")
DOI_TEXT = re.compile(r"^10\.\d{4,9}/\S+$")
DEPART_DAY = re.compile(r"^\d{4}-\d{2}-\d{2}$")
FILL_NOTE = (
    " Cruises with no report, award, or repository link are listed from "
    "data/r2r/cruises (cruise list as of 2026-12-04) with the departure date "
    "and the cruise DOI when that file has one. No chief scientist is stored "
    "on those added rows."
)
PHASE1_CHIEF_NOTE = "and only on a cruise that has a report, award, or repository link."
PHASE2_CHIEF_NOTE = "for every cruise that R2R names one for."
PHASE2_NOTE = (
    " Phase 2 (issue 136): chief scientist name and institution are stored for "
    "every listed cruise that R2R names a chief for, including cruises with no "
    "report, award, or repository link."
)
VESSEL_PAGE = "https://www.rvdata.us/search/vessel/"
UA = "researchvessels-data-batch/1.0 (ships@oceandata.org)"
GAP_SECONDS = 1.0

SCHEMA = "rv-r2r-links/1"
COLUMNS = ["id", "dep", "reports", "awards", "data", "chief"]
CHIEF_ROLE = "scientist, chief"
ATTRIBUTION = (
    "Rolling Deck to Repository (R2R), rvdata.us. "
    "Compilation CC BY 4.0, Doug White / researchvessels.org."
)
COMPILATION_ATTRIBUTION = "Data compiled by Doug White / researchvessels.org."
DOC_LABELS = {"cruisereport": "Cruise report", "techreport": "Technical report"}
NONE = {"", "none", "null"}


def today_utc() -> str:
    return datetime.now(timezone.utc).date().isoformat()


def load_allowlist() -> dict:
    text = ALLOW_JS.read_text(encoding="utf-8")
    start = text.find("/*rv-allow*/")
    end = text.find("/*rv-allow*/", start + 10)
    if start < 0 or end < 0:
        raise SystemExit("allowlist markers are missing from assets/r2r_links.js")
    blob = text[start + len("/*rv-allow*/") : end].strip()
    if blob.endswith(";"):
        blob = blob[:-1].strip()
    data = json.loads(blob)
    for key in ("r2r_suffixes", "nsf_suffixes", "repo_hosts"):
        if not isinstance(data.get(key), list) or not data[key]:
            raise SystemExit("allowlist is missing " + key)
    data["repo_hosts"] = [str(host).lower() for host in data["repo_hosts"]]
    return data


def host_kind(host: str, allow: dict) -> str:
    name = (host or "").lower().rstrip(".")
    if not name or "vesselconnect" in name:
        return ""
    for suffix in allow["r2r_suffixes"]:
        if name == suffix or name.endswith("." + suffix):
            return "r2r"
    for suffix in allow["nsf_suffixes"]:
        if name == suffix or name.endswith("." + suffix):
            return "nsf"
    if name in allow["repo_hosts"]:
        return "repo"
    return ""


def allow_url(url, allow: dict) -> str:
    if url is None:
        return ""
    raw = str(url).strip()
    raw = re.sub(r"[\x00-\x1f\x7f]", "", raw)
    if not raw or re.search(r"\s", raw) or "\\" in raw:
        return ""
    if "vesselconnect" in raw.lower():
        return ""
    parts = urllib.parse.urlsplit(raw)
    if parts.scheme != "https":
        return ""
    if parts.username or parts.password:
        return ""
    if parts.port not in (None, 443):
        return ""
    kind = host_kind(parts.hostname or "", allow)
    if not kind:
        return ""
    if kind == "nsf" and "award" not in (parts.path + "?" + parts.query).lower():
        return ""
    return urllib.parse.urlunsplit((parts.scheme, parts.netloc, parts.path, parts.query, ""))


def reject_reason(url, allow: dict) -> str:
    """Why a non-empty URL was not kept. Empty string means it is allowed."""
    if allow_url(url, allow):
        return ""
    raw = "" if url is None else str(url).strip().lower()
    if not raw or raw in NONE:
        return ""
    if "vesselconnect" in raw:
        return "vesselconnect"
    if raw.startswith("http:"):
        return "http"
    if "nsf.gov" in raw and "award" not in raw:
        return "nsf_not_award"
    return "host"


def clean_piece(value, limit: int):
    text = R.clean_text(value, limit)
    if not text or text.lower() in NONE:
        return None
    if "vesselconnect" in text.lower() or "orcid" in text.lower():
        return None
    if any(ch in text for ch in "<>@") or "http" in text.lower():
        return None
    return text


def norm_person(value: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (value or "").lower())


def rows_of(payload):
    return R.rows_of(payload)


def fetch_json(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=300) as resp:
        body = resp.read()
    return json.loads(body.decode("utf-8"))


def fetch_bulk() -> dict:
    urls = [
        ("vessel", VESSEL_API),
        ("document", DOCUMENT_API),
        ("award", AWARD_API),
        ("related_data", RELATED_API),
        ("cruise", CRUISE_API),
        ("person_chief", CHIEF_API),
    ]
    out = {}
    for i, (key, url) in enumerate(urls):
        if i:
            time.sleep(GAP_SECONDS)
        print("GET", url, flush=True)
        out[key] = rows_of(fetch_json(url))
        print(" ", key, len(out[key]), flush=True)
    return out


def load_offline(path: Path) -> dict:
    def read(name, alternates=()):
        for candidate in (name,) + tuple(alternates):
            file = path / candidate
            if file.is_file():
                return rows_of(json.loads(file.read_text(encoding="utf-8")))
        raise SystemExit("offline dump is missing " + name)

    cruise = read("cruise.json", ("cruise_full.json",))
    if cruise and isinstance(cruise[0], dict) and "vessel_id" not in cruise[0]:
        full = path / "cruise_full.json"
        if full.is_file():
            cruise = rows_of(json.loads(full.read_text(encoding="utf-8")))
    if cruise and isinstance(cruise[0], dict) and "vessel_id" not in cruise[0]:
        raise SystemExit(
            "offline cruise.json is the short id list. "
            "Use the full cruise model from /api/cruise/?limit=0."
        )
    return {
        "vessel": read("vessel.json"),
        "document": read("document.json"),
        "award": read("award.json"),
        "related_data": read("related_data.json"),
        "cruise": cruise,
        "person_chief": read("person_chief.json"),
    }


def blank_date(value):
    text, bad = R.norm_date(value)
    return None if bad else text


def year_of(value):
    text = blank_date(value)
    if text and text[:4].isdigit():
        return int(text[:4])
    return None


def vessel_page(r2r_id: str) -> str:
    return VESSEL_PAGE + urllib.parse.quote(r2r_id, safe="")


def synthetic_catalog(cruises: list, known_ids: set) -> list:
    grouped = defaultdict(list)
    for row in cruises:
        if not isinstance(row, dict):
            continue
        rid = str(row.get("vessel_id") or "").strip()
        if rid and rid not in known_ids:
            grouped[rid].append(row)
    extra = []
    for rid, rows in sorted(grouped.items()):
        shorts = [str(row.get("vessel_shortname") or "").strip() for row in rows]
        shorts = [item for item in shorts if item]
        short = Counter(shorts).most_common(1)[0][0] if shorts else rid
        ices_values = {R.norm_ices(row.get("vessel_ices_code")) for row in rows}
        ices_values.discard("")
        extra.append({
            "id": rid,
            "shortname": short,
            "short_name": short,
            "ices_code": next(iter(ices_values)) if len(ices_values) == 1 else "",
            "outside_catalog": True,
        })
    return extra


def index_people(chiefs: list) -> dict:
    by_cruise = defaultdict(list)
    for row in chiefs:
        if not isinstance(row, dict):
            continue
        role = str(row.get("roletype_id") or "").strip().lower()
        if role != CHIEF_ROLE:
            continue
        cid = str(row.get("cruise_id") or "").strip()
        if cid:
            by_cruise[cid].append(row)
    return by_cruise


def institution_of(row: dict):
    acronym = clean_piece(row.get("institution_acronym"), 40)
    name = clean_piece(row.get("institution_name"), 160)
    return acronym or name


def chief_pair(cruise: dict, people: list):
    named = clean_piece(cruise.get("chief_scientist"), 160)
    chosen = named
    if not chosen:
        names = []
        for row in people:
            person = clean_piece(row.get("person_name"), 160)
            if person and person not in names:
                names.append(person)
        if len(names) == 1:
            chosen = names[0]
    if not chosen:
        return None
    key = norm_person(chosen)
    insts = []
    for row in people:
        person = clean_piece(row.get("person_name"), 160)
        if not person or norm_person(person) != key:
            continue
        inst = institution_of(row)
        if inst and inst not in insts:
            insts.append(inst)
    institution = insts[0] if len(insts) == 1 else None
    return [chosen, institution]


def load_ngdc_corrections(path=None) -> dict:
    """Reviewed replace or drop rules, keyed by R2R cruise id."""
    source = Path(path) if path else NGDC_CORRECTIONS
    doc = json.loads(source.read_text(encoding="utf-8"))
    if doc.get("schema") != NGDC_SCHEMA:
        raise SystemExit("bad schema in " + str(source))
    file_review = str(doc.get("review") or "").strip()
    if file_review != NGDC_REVIEW:
        raise SystemExit("ngdc corrections must point at " + NGDC_REVIEW)
    cruises = doc.get("cruises")
    if not isinstance(cruises, dict) or not cruises:
        raise SystemExit("ngdc corrections need a cruises object")
    rules = {}
    for cid, row in cruises.items():
        cruise_id = str(cid).strip()
        if not isinstance(row, dict) or not cruise_id:
            raise SystemExit("bad ngdc correction row")
        action = str(row.get("action") or "").strip()
        reason = str(row.get("reason") or "").strip()
        decided = str(row.get("decided") or "").strip()
        pointer = str(row.get("review") or file_review).strip()
        if not reason or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", decided) or pointer != NGDC_REVIEW:
            raise SystemExit("incomplete ngdc correction for " + cruise_id)
        if action == "drop":
            rules[cruise_id] = {"action": "drop", "reason": reason, "decided": decided}
            continue
        if action == "replace":
            label = str(row.get("label") or "").strip()
            url = str(row.get("url") or "").strip()
            if not label or not url.startswith("https://") or NGDC_MARK in url:
                raise SystemExit("bad ngdc replacement for " + cruise_id)
            rules[cruise_id] = {
                "action": "replace",
                "label": label,
                "url": url,
                "reason": reason,
                "decided": decided,
            }
            continue
        raise SystemExit("bad ngdc action for " + cruise_id)
    return rules


def reviewed_data_link(cruise_id: str, label: str, url, rules: dict):
    """Replace or drop a reviewed NGDC geosamples URL. Other URLs stay."""
    rule = rules.get(cruise_id)
    raw = str(url or "")
    if not rule or NGDC_MARK not in raw:
        return label, url
    if rule["action"] == "drop":
        return None
    return rule["label"], rule["url"]


def add_link(bucket: list, label: str, url: str, allow: dict, dropped: Counter):
    kept = allow_url(url, allow)
    if not kept:
        reason = reject_reason(url, allow)
        if reason:
            dropped[reason] += 1
            host = urllib.parse.urlsplit(str(url or "")).hostname or ""
            dropped["host:" + (host.lower() or "none") + ":" + reason] += 1
        return
    if any(item[1] == kept for item in bucket):
        return
    bucket.append([label, kept])
    host = urllib.parse.urlsplit(kept).hostname or ""
    dropped["kept:" + host.lower()] += 1


def build_links(cruises, documents, awards, related, people, decisions, names, allow, as_of, corrections=None):
    by_r2r = {item["r2r_id"]: item for item in decisions if item.get("r2r_id")}
    docs = defaultdict(list)
    for row in documents:
        if isinstance(row, dict) and row.get("cruise_id"):
            docs[str(row["cruise_id"]).strip()].append(row)
    award_rows = defaultdict(list)
    for row in awards:
        if isinstance(row, dict) and row.get("cruise_id"):
            award_rows[str(row["cruise_id"]).strip()].append(row)
    data_rows = defaultdict(list)
    for row in related:
        if isinstance(row, dict) and row.get("cruise_id"):
            data_rows[str(row["cruise_id"]).strip()].append(row)

    rules = load_ngdc_corrections() if corrections is None else corrections
    file_dois, vessels_with_cruise_file = cruise_file_dois()
    dropped = Counter()
    bundles = {}
    seen_ids = defaultdict(set)
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        cid = str(cruise.get("cruise_id") or "").strip()
        rid = str(cruise.get("vessel_id") or "").strip()
        if not cid or not R.CRUISE_ID_RE.fullmatch(cid) or not rid:
            continue
        decision = by_r2r.get(rid)
        if not decision or decision.get("status") != "matched":
            continue
        vid = decision["vessel_id"]
        if vid in seen_ids and cid in seen_ids[vid]:
            continue
        seen_ids[vid].add(cid)
        reports, award_links, data_links = [], [], []
        reviewed_drop = False
        for row in docs.get(cid, []):
            label = DOC_LABELS.get(str(row.get("document_type") or "").strip())
            if not label:
                dropped["document_type"] += 1
                continue
            add_link(reports, label, row.get("url"), allow, dropped)
        for row in award_rows.get(cid, []):
            award_id = clean_piece(row.get("award_id"), 20) or ""
            label = clean_piece(row.get("label"), 40) or ("NSF " + award_id if award_id else "NSF award")
            add_link(award_links, label, row.get("award_url"), allow, dropped)
        for row in data_rows.get(cid, []):
            label = clean_piece(row.get("facility_id"), 40) or clean_piece(row.get("facility_name"), 40)
            if not label:
                dropped["facility_label"] += 1
                continue
            corrected = reviewed_data_link(cid, label, row.get("data_url"), rules)
            if corrected is None:
                dropped["ngdc_reviewed"] += 1
                reviewed_drop = True
                continue
            label, url = corrected
            add_link(data_links, label, url, allow, dropped)
        chief = chief_pair(cruise, people.get(cid, []))
        dep = blank_date(cruise.get("depart_date"))
        doi = str(cruise.get("cruise_doi") or "").strip()
        has_doi = bool(doi) and doi.lower() not in NONE
        bundle = bundles.setdefault(vid, {
            "decision": decision,
            "rows": [],
            "cruises": 0,
            "with_doi": 0,
            "years": [],
            "named_chiefs": 0,
        })
        bundle["cruises"] += 1
        if has_doi:
            bundle["with_doi"] += 1
        if chief:
            bundle["named_chiefs"] += 1
        year = year_of(cruise.get("depart_date"))
        if year:
            bundle["years"].append(year)
        # Phase 2 (issue 136): chief name and institution are stored on every
        # cruise that names a chief, with or without a report, award, or
        # repository link. A cruise with no kept link and no chief is listed
        # later from data/r2r/cruises by --fill-cruises. A reviewed NGDC drop
        # keeps the cruise row, with an empty data list, so the chief is not
        # discarded with the dead URL.
        # A cruise listed only because it names a chief has no report, award,
        # or repository link, so it keeps the cruise DOI the same way
        # --fill-cruises stores it for a cruise it adds: the DOI from
        # data/r2r/cruises when the vessel has a cruise file, otherwise the
        # DOI from the bulk cruise list. Otherwise a rebuild would list the
        # cruise without its DOI, and --fill-cruises skips cruise ids that
        # are already listed. A reviewed NGDC drop keeps its empty data list.
        if chief and not reports and not award_links and not data_links and not reviewed_drop:
            if vid in vessels_with_cruise_file:
                doi_source = file_dois.get((vid, cid))
            else:
                doi_source = cruise.get("cruise_doi")
            doi_href = cruise_doi_href(doi_source)
            if doi_href:
                add_link(data_links, "DOI", doi_href, allow, dropped)
        if reports or award_links or data_links or chief or reviewed_drop:
            bundle["rows"].append({
                "id": cid,
                "dep": dep,
                "reports": reports,
                "awards": award_links,
                "data": data_links,
                "chief": chief,
                "sort": dep or "",
            })

    files = {}
    index_vessels = {}
    for vid in sorted(bundles):
        bundle = bundles[vid]
        decision = bundle["decision"]
        rows = sorted(bundle["rows"], key=lambda item: (item["sort"], item["id"]))
        packed = []
        for item in rows:
            packed.append([
                item["id"],
                item["dep"],
                item["reports"] or None,
                item["awards"] or None,
                item["data"] or None,
                item["chief"],
            ])
        report_cruises = sum(1 for item in rows if item["reports"])
        award_cruises = sum(1 for item in rows if item["awards"])
        data_cruises = sum(1 for item in rows if item["data"])
        report_links = sum(len(item["reports"]) for item in rows)
        award_n = sum(len(item["awards"]) for item in rows)
        data_n = sum(len(item["data"]) for item in rows)
        chiefs = sum(1 for item in rows if item["chief"])
        years = bundle["years"]
        r2r_id = decision["r2r_id"]
        doc = {
            "schema": SCHEMA,
            "id": vid,
            "name": names.get(vid) or decision["r2r_id"],
            "r2r_id": r2r_id,
            "r2r_shortname": decision.get("shortname") or "",
            "match": decision.get("match") or "",
            "outside_catalog": bool(decision.get("outside_catalog")),
            "as_of": as_of,
            "source": "R2R",
            "license": "CC0",
            "attribution": ATTRIBUTION,
            "compilation_license": "CC BY 4.0",
            "compilation_attribution": COMPILATION_ATTRIBUTION,
            "vessel_url": vessel_page(r2r_id),
            "api": {
                "vessel": VESSEL_API,
                "cruise": CRUISE_API,
                "document": DOCUMENT_API,
                "award": AWARD_API,
                "related_data": RELATED_API,
                "chief": CHIEF_API,
            },
            "columns": COLUMNS,
            "note": (
                "Link snapshot only. Chief scientist is name and institution, "
                "for every cruise that R2R names one for. "
                "No other person fields are stored. URLs are https and limited "
                "to R2R, NSF award pages, and the repository host allowlist."
            ),
            "counts": {
                "cruises": bundle["cruises"],
                "with_doi": bundle["with_doi"],
                "first_year": min(years) if years else None,
                "last_year": max(years) if years else None,
                "cruises_with_report": report_cruises,
                "cruises_with_award": award_cruises,
                "cruises_with_data": data_cruises,
                "report_links": report_links,
                "award_links": award_n,
                "data_links": data_n,
                "chiefs": chiefs,
                "named_chiefs": bundle["named_chiefs"],
            },
            "links": packed,
        }
        files[vid] = doc
        index_vessels[vid] = {
            "file": vid + ".json",
            "r2r_id": r2r_id,
            "r2r_shortname": decision.get("shortname") or "",
            "match": decision.get("match") or "",
            "outside_catalog": bool(decision.get("outside_catalog")),
            "vessel_name": doc["name"],
            "vessel_url": doc["vessel_url"],
            "cruises": bundle["cruises"],
            "with_doi": bundle["with_doi"],
            "first_year": doc["counts"]["first_year"],
            "last_year": doc["counts"]["last_year"],
            "cruises_with_report": report_cruises,
            "cruises_with_award": award_cruises,
            "cruises_with_data": data_cruises,
            "report_links": report_links,
            "award_links": award_n,
            "data_links": data_n,
            "chiefs": chiefs,
            "named_chiefs": bundle["named_chiefs"],
        }
    return files, index_vessels, dropped


def apply_prior(decisions: list, prior: dict) -> None:
    """Do not move a link file onto a different ship than the committed cruise list.

    A fresh identifier intersection can select the other hull record. That
    disagreement is a review row, not a silent reassignment. Doug assigned
    the Cape Hatteras list to MV-0177 on 2026-12-08, so that pair now agrees.
    """
    for item in decisions:
        if item.get("status") != "matched":
            continue
        previous = prior.get(item.get("r2r_id") or "")
        if not previous or previous == item.get("vessel_id"):
            continue
        chosen = item.get("vessel_id")
        item["status"] = "ambiguous"
        item["match"] = ""
        item["vessel_id"] = None
        item["candidates"] = sorted({previous, chosen} - {None})
        item["reason"] = (
            "identifier intersection selects " + str(chosen)
            + " but the committed R2R cruise list is on " + str(previous)
        )


def review_from(decisions, names) -> dict:
    unmatched, ambiguous, outside = [], [], []
    for item in decisions:
        row = {
            "r2r_id": item.get("r2r_id") or "",
            "reason": item.get("reason") or item.get("status") or "",
            "vessel_ids": [item["vessel_id"]] if item.get("vessel_id") else list(item.get("candidates") or []),
            "vessel_names": [
                names.get(vid, "")
                for vid in ([item["vessel_id"]] if item.get("vessel_id") else item.get("candidates") or [])
            ],
            "shortname": item.get("shortname") or "",
            "imo": item.get("imo") or "",
            "mmsi": item.get("mmsi") or "",
            "cs": item.get("cs") or "",
            "ices": item.get("ices") or "",
            "outside_catalog": bool(item.get("outside_catalog")),
        }
        if item.get("status") == "matched" and item.get("outside_catalog"):
            flagged = dict(row)
            flagged["vessel_id"] = item.get("vessel_id")
            flagged["match"] = item.get("match") or ""
            outside.append(flagged)
        elif item.get("status") == "ambiguous":
            ambiguous.append(row)
        elif item.get("status") != "matched":
            unmatched.append(row)
    unmatched.sort(key=lambda item: item["r2r_id"])
    ambiguous.sort(key=lambda item: item["r2r_id"])
    outside.sort(key=lambda item: item["r2r_id"])
    return {"unmatched": unmatched, "ambiguous": ambiguous, "matched_outside_catalog": outside}


def gzip_size(blob: bytes) -> int:
    return len(gzip.compress(blob, compresslevel=6, mtime=0))


def dump(doc) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def served_bytes(files: dict) -> int:
    return sum(gzip_size(dump(doc).encode("utf-8")) for doc in files.values())


def kept_hosts(dropped: Counter) -> dict:
    hosts = {}
    for key, count in dropped.items():
        if key.startswith("kept:"):
            hosts[key[5:]] = count
    return dict(sorted(hosts.items()))


def dropped_summary(dropped: Counter) -> dict:
    return {
        "http": dropped.get("http", 0),
        "host": dropped.get("host", 0),
        "nsf_not_award": dropped.get("nsf_not_award", 0),
        "vesselconnect": dropped.get("vesselconnect", 0),
        "document_type": dropped.get("document_type", 0),
        "facility_label": dropped.get("facility_label", 0),
    }


def build(vessels, status, equipment, r2r_vessels, catalog, cruises, documents, awards, related, chiefs, as_of, allow, prior=None):
    names = {}
    for rec in vessels:
        if isinstance(rec, dict) and R.MV_RE.fullmatch(str(rec.get("id") or "")):
            names[rec["id"]] = str(rec.get("name") or "")
    r2r_by_ship, stored_conflicts, _extras = R.collect_stored_ids(status, equipment, r2r_vessels)
    known = {str(row.get("id") or "").strip() for row in catalog if isinstance(row, dict)}
    catalog_rows = [row for row in catalog if isinstance(row, dict)]
    extra = synthetic_catalog(cruises, known)
    for row in extra:
        row["outside_catalog"] = True
    index = R.index_directory(vessels, r2r_by_ship)
    decisions = R.match_catalog(catalog_rows + extra, index)
    extra_ids = {row["id"] for row in extra}
    for item in decisions:
        if item.get("r2r_id") in extra_ids:
            item["outside_catalog"] = True
    apply_prior(decisions, prior or {})
    files, index_vessels, dropped = build_links(
        cruises, documents, awards, related, index_people(chiefs), decisions, names, allow, as_of
    )
    review_body = review_from(decisions, names)
    new_ids = sorted(set(files) - set(names))
    if new_ids:
        raise SystemExit("refusing to write link files for ids that are not in the directory: " + ", ".join(new_ids))
    counts = {
        "catalog_vessels": len(catalog_rows),
        "cruise_vessels": len({str(row.get("vessel_id") or "").strip() for row in cruises if isinstance(row, dict) and str(row.get("vessel_id") or "").strip()}),
        "matched": sum(1 for item in decisions if item.get("status") == "matched"),
        "unmatched": len(review_body["unmatched"]),
        "ambiguous": len(review_body["ambiguous"]),
        "matched_outside_catalog": len(review_body["matched_outside_catalog"]),
        "cruises": sum(item["cruises"] for item in index_vessels.values()),
        "cruises_with_doi": sum(item["with_doi"] for item in index_vessels.values()),
        "cruises_with_report": sum(item["cruises_with_report"] for item in index_vessels.values()),
        "cruises_with_award": sum(item["cruises_with_award"] for item in index_vessels.values()),
        "cruises_with_data": sum(item["cruises_with_data"] for item in index_vessels.values()),
        "report_links": sum(item["report_links"] for item in index_vessels.values()),
        "award_links": sum(item["award_links"] for item in index_vessels.values()),
        "data_links": sum(item["data_links"] for item in index_vessels.values()),
        "chiefs": sum(item["chiefs"] for item in index_vessels.values()),
        "named_chiefs": sum(item["named_chiefs"] for item in index_vessels.values()),
        "stored_r2r_id_conflicts": len(stored_conflicts),
    }
    index_doc = {
        "schema": SCHEMA,
        "source": "R2R",
        "license": "CC0",
        "attribution": ATTRIBUTION,
        "compilation_license": "CC BY 4.0",
        "compilation_attribution": COMPILATION_ATTRIBUTION,
        "as_of": as_of,
        "api": {
            "vessel": VESSEL_API,
            "cruise": CRUISE_API,
            "document": DOCUMENT_API,
            "award": AWARD_API,
            "related_data": RELATED_API,
            "chief": CHIEF_API,
        },
        "columns": COLUMNS,
        "note": (
            "One file per matched directory ship. Built from the R2R bulk list "
            "endpoints. Chief scientist is name and institution only. "
            "No new MV ids are created."
        ),
        "counts": counts,
        "dropped": dropped_summary(dropped),
        "kept_hosts": kept_hosts(dropped),
        "vessels": index_vessels,
    }
    review = {
        "as_of": as_of,
        "script": "tools/import_r2r_links.py",
        "source": VESSEL_API,
        "note": (
            "R2R vessels that did not uniquely match one existing directory ship. "
            "No new MV ids were created. matched_outside_catalog lists ships that "
            "are absent from /api/vessel/ but named on cruise rows and matched a "
            "stored r2r_id or identifier already in the directory. "
            "A name was not used as a match key. A match that disagrees with "
            "the committed cruise list in data/r2r/cruises/ is left for review "
            "instead of moving the links onto the other ship."
        ),
        "counts": {
            "unmatched": len(review_body["unmatched"]),
            "ambiguous": len(review_body["ambiguous"]),
            "matched_outside_catalog": len(review_body["matched_outside_catalog"]),
        },
        "unmatched": review_body["unmatched"],
        "ambiguous": review_body["ambiguous"],
        "matched_outside_catalog": review_body["matched_outside_catalog"],
        "stored_r2r_id_conflicts": stored_conflicts,
        "dropped": dropped_summary(dropped),
    }
    return {"files": files, "index": index_doc, "review": review, "names": names}


def write_outputs(result) -> int:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    REVIEW_JSON.parent.mkdir(parents=True, exist_ok=True)
    files = result["files"]
    served = served_bytes(files)
    result["index"]["served_gzip_bytes"] = served
    expected = {vid + ".json" for vid in files} | {"index.json"}
    for path in OUT_DIR.glob("*.json"):
        if path.name not in expected:
            path.unlink()
    for vid, doc in files.items():
        (OUT_DIR / (vid + ".json")).write_text(dump(doc), encoding="utf-8")
    (OUT_DIR / "index.json").write_text(
        json.dumps(result["index"], ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    index_js = {
        "as_of": result["index"]["as_of"],
        "ids": sorted(files),
    }
    (OUT_DIR / "index.js").write_text(
        "/* Generated from data/r2r/links/index.json by tools/import_r2r_links.py. Do not edit. */\n"
        "window.RV_R2R_LINKS_INDEX=" + json.dumps(index_js, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )
    REVIEW_JSON.write_text(
        json.dumps(result["review"], ensure_ascii=False, indent=1) + "\n",
        encoding="utf-8",
    )
    return served


def load_prior_matches() -> dict:
    path = ROOT / "data" / "r2r" / "cruises" / "index.json"
    if not path.is_file():
        return {}
    data = json.loads(path.read_text(encoding="utf-8"))
    prior = {}
    for vid, meta in (data.get("vessels") or {}).items():
        if isinstance(meta, dict) and meta.get("r2r_id"):
            prior[meta["r2r_id"]] = vid
    return prior


def directory_inputs():
    vessels = json.loads(R.VESSELS_JSON.read_text(encoding="utf-8"))
    status = json.loads(R.STATUS_JSON.read_text(encoding="utf-8")).get("vessels") or {}
    equipment = json.loads(R.EQ_INDEX.read_text(encoding="utf-8"))
    return vessels, status, equipment, R.load_r2r_js()


def cruise_file_dois(directory=None) -> tuple:
    """Cruise DOI per (vessel id, cruise id) from data/r2r/cruises, plus the vessels that have a cruise file."""
    base = CRUISE_DIR if directory is None else Path(directory)
    dois = {}
    vessels = set()
    for path in sorted(base.glob("MV-*.json")):
        vessels.add(path.stem)
        cru = json.loads(path.read_text(encoding="utf-8"))
        for rec in cru.get("cruises") or []:
            if isinstance(rec, list) and len(rec) >= 6 and rec[0]:
                dois[(path.stem, str(rec[0]))] = rec[5]
    return dois, vessels


def cruise_doi_href(doi) -> str:
    text = "" if doi is None else str(doi).strip()
    text = re.sub(r"^https?://(?:dx\.)?doi\.org/", "", text, flags=re.I)
    if not DOI_TEXT.fullmatch(text):
        return ""
    if any(ch in text for ch in " <>\"'\\"):
        return ""
    parts = [urllib.parse.quote(part, safe="") for part in text.split("/")]
    joined = "/".join(parts)
    if joined.startswith("10%2E"):
        joined = "10." + joined[len("10%2E") :]
    return "https://doi.org/" + joined


def depart_day(value) -> str:
    text = "" if value is None else str(value).strip()
    return text if DEPART_DAY.fullmatch(text) else ""


def fill_doc(doc: dict, cruises: list, allow: dict) -> int:
    """Append cruise-file rows that the link snapshot does not already list.

    Existing rows are left in place. Counts and as_of are not changed.
    One exception: an existing row that lists a chief but has no report,
    award, or data link gets the cruise DOI from the cruise file, unless
    the cruise is a reviewed NGDC drop. A snapshot rebuilt by build_links()
    before it stored that DOI is repaired this way.
    """
    existing = doc.get("links") if isinstance(doc.get("links"), list) else []
    have = set()
    by_id = {}
    for row in existing:
        if isinstance(row, list) and row and ROW_ID.fullmatch(str(row[0] or "")):
            have.add(str(row[0]))
            by_id.setdefault(str(row[0]), row)
    rules = None
    supplemented = 0
    added = []
    for rec in cruises:
        if not isinstance(rec, list) or len(rec) < 6:
            continue
        cid = str(rec[0] or "")
        if not ROW_ID.fullmatch(cid):
            continue
        if cid in have:
            row = by_id.get(cid)
            if (
                isinstance(row, list) and len(row) == 6
                and row[5] and not row[2] and not row[3] and not row[4]
            ):
                if rules is None:
                    rules = load_ngdc_corrections()
                rule = rules.get(cid)
                doi = cruise_doi_href(rec[5])
                kept = allow_url(doi, allow) if doi else ""
                if kept and not (rule and rule.get("action") == "drop"):
                    row[4] = [["DOI", kept]]
                    supplemented += 1
            continue
        doi = cruise_doi_href(rec[5])
        data = None
        if doi:
            kept = allow_url(doi, allow)
            if kept:
                data = [["DOI", kept]]
        added.append([cid, depart_day(rec[3]), None, None, data, None])
        have.add(cid)
    if not added:
        return supplemented
    added.sort(key=lambda row: (row[1], row[0]))
    doc["links"] = list(existing) + added
    note = str(doc.get("note") or "")
    if FILL_NOTE.strip() not in note:
        doc["note"] = note.rstrip() + FILL_NOTE
    return len(added) + supplemented


def fill_cruises() -> int:
    """Merge data/r2r/cruises into the committed link files. No network."""
    allow = load_allowlist()
    added = 0
    touched = 0
    for path in sorted(CRUISE_DIR.glob("MV-*.json")):
        link_path = OUT_DIR / path.name
        if not link_path.is_file():
            print("skip", path.name, "no link file")
            continue
        doc = json.loads(link_path.read_text(encoding="utf-8"))
        cru = json.loads(path.read_text(encoding="utf-8"))
        n = fill_doc(doc, cru.get("cruises") or [], allow)
        if not n:
            continue
        link_path.write_text(dump(doc), encoding="utf-8")
        added += n
        touched += 1
        print(path.stem, n)
    index_path = OUT_DIR / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    served = 0
    for path in OUT_DIR.glob("MV-*.json"):
        served += gzip_size(path.read_bytes())
    index["served_gzip_bytes"] = served
    index_note = str(index.get("note") or "")
    if FILL_NOTE.strip() not in index_note:
        index["note"] = index_note.rstrip() + FILL_NOTE
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("added", added, "files", touched, "gzip", served)
    return 0


def missing_cruise_ids() -> list:
    missing = []
    for path in sorted(CRUISE_DIR.glob("MV-*.json")):
        link_path = OUT_DIR / path.name
        if not link_path.is_file():
            missing.append(path.stem + " has cruises but no link file")
            continue
        link_ids = set()
        for row in json.loads(link_path.read_text(encoding="utf-8")).get("links") or []:
            if isinstance(row, list) and row:
                link_ids.add(str(row[0]))
        for rec in json.loads(path.read_text(encoding="utf-8")).get("cruises") or []:
            if isinstance(rec, list) and rec and str(rec[0]) not in link_ids:
                missing.append(path.stem + " " + str(rec[0]))
                if len(missing) > 12:
                    return missing
    return missing


def ngdc_snapshot_failures(rules: dict) -> list:
    """Committed link files must already show the reviewed replacements and drops."""
    fails = []
    found = {cid: False for cid, rule in rules.items() if rule["action"] == "replace"}
    for path in sorted(OUT_DIR.glob("MV-*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        for row in doc.get("links") or []:
            if not isinstance(row, list) or len(row) < 5:
                continue
            cid = row[0]
            for pair in row[4] or []:
                url = str(pair[1] if isinstance(pair, list) and len(pair) > 1 else "")
                if NGDC_MARK in url:
                    fails.append(path.name + " " + str(cid) + " still has a geosamples API url")
                rule = rules.get(cid)
                if rule and rule["action"] == "replace" and url == rule["url"]:
                    if pair[0] != rule["label"]:
                        fails.append(str(cid) + " replacement label")
                    found[cid] = True
    for cid, ok in found.items():
        if not ok:
            fails.append(cid + " replacement url is not in the snapshot")
    return fails


def chief_lookup(cruises: list, chiefs: list) -> dict:
    """Chief name and institution per R2R cruise id, from the bulk lists."""
    people = index_people(chiefs)
    out = {}
    for cruise in cruises:
        if not isinstance(cruise, dict):
            continue
        cid = str(cruise.get("cruise_id") or "").strip()
        if not cid or not R.CRUISE_ID_RE.fullmatch(cid):
            continue
        pair = chief_pair(cruise, people.get(cid, []))
        if pair:
            out[cid] = pair
    return out


def phase2_note(note: str) -> str:
    text = str(note or "")
    text = text.replace(PHASE1_CHIEF_NOTE, PHASE2_CHIEF_NOTE)
    if PHASE2_NOTE.strip() not in text:
        text = text.rstrip() + PHASE2_NOTE
    return text


def fill_chiefs_doc(doc: dict, lookup: dict) -> int:
    """Fill empty chief cells from the bulk lists. Stored chiefs stay."""
    filled = 0
    for row in doc.get("links") or []:
        if not isinstance(row, list) or len(row) != 6 or row[5] is not None:
            continue
        pair = lookup.get(str(row[0] or ""))
        if pair:
            row[5] = [pair[0], pair[1]]
            filled += 1
    counts = doc.get("counts")
    if isinstance(counts, dict):
        counts["chiefs"] = sum(1 for row in doc.get("links") or [] if isinstance(row, list) and len(row) == 6 and row[5])
    doc["note"] = phase2_note(doc.get("note") or "")
    return filled


def fill_chiefs(offline: Path) -> int:
    """Phase 2: store chiefs on committed rows that have none. No network."""
    bulk = load_offline(offline)
    lookup = chief_lookup(bulk["cruise"], bulk["person_chief"])
    index_path = OUT_DIR / "index.json"
    index = json.loads(index_path.read_text(encoding="utf-8"))
    total = 0
    for path in sorted(OUT_DIR.glob("MV-*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        n = fill_chiefs_doc(doc, lookup)
        path.write_text(dump(doc), encoding="utf-8")
        meta = (index.get("vessels") or {}).get(doc.get("id"))
        if isinstance(meta, dict):
            meta["chiefs"] = doc["counts"]["chiefs"]
        total += n
        print(path.stem, "filled", n, "chiefs", doc["counts"]["chiefs"])
    index["counts"]["chiefs"] = sum(
        int(meta.get("chiefs") or 0) for meta in (index.get("vessels") or {}).values()
    )
    index["note"] = phase2_note(index.get("note") or "")
    served = sum(gzip_size(path.read_bytes()) for path in OUT_DIR.glob("MV-*.json"))
    index["served_gzip_bytes"] = served
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("filled", total, "chiefs", index["counts"]["chiefs"], "named", index["counts"].get("named_chiefs"), "gzip", served)
    return 0


def check_committed() -> int:
    allow = load_allowlist()
    fails = []
    index_path = OUT_DIR / "index.json"
    if not index_path.is_file():
        print("FAIL missing data/r2r/links/index.json")
        return 1
    index = json.loads(index_path.read_text(encoding="utf-8"))
    vessels = json.loads(R.VESSELS_JSON.read_text(encoding="utf-8"))
    known = {row["id"] for row in vessels if isinstance(row, dict) and row.get("id")}
    served = 0
    for vid, meta in (index.get("vessels") or {}).items():
        if vid not in known:
            fails.append(vid + " is not an existing directory id")
        path = OUT_DIR / meta["file"]
        if not path.is_file():
            fails.append("missing " + meta["file"])
            continue
        raw = path.read_text(encoding="utf-8")
        served += gzip_size(raw.encode("utf-8"))
        doc = json.loads(raw)
        if doc.get("schema") != SCHEMA or doc.get("id") != vid or doc.get("license") != "CC0":
            fails.append(vid + " schema, id, or license")
        if not doc.get("as_of") or "R2R" not in (doc.get("attribution") or ""):
            fails.append(vid + " as_of or attribution")
        for row in doc.get("links") or []:
            if not isinstance(row, list) or len(row) != 6:
                fails.append(vid + " row width")
                break
            chief = row[5]
            if chief is not None and (not isinstance(chief, list) or len(chief) != 2):
                fails.append(vid + " chief width")
                break
            for bucket in (row[2], row[3], row[4]):
                if bucket is None:
                    continue
                for pair in bucket:
                    if not allow_url(pair[1], allow):
                        fails.append(vid + " kept a rejected url")
                        break
    if index.get("served_gzip_bytes") != served:
        fails.append("served_gzip_bytes " + str(index.get("served_gzip_bytes")) + " != " + str(served))
    for item in missing_cruise_ids():
        fails.append("cruise not listed: " + item)
    fails.extend(ngdc_snapshot_failures(load_ngdc_corrections()))
    if fails:
        print("FAIL r2r links")
        for item in fails:
            print(" " + item)
        return 1
    print("ok r2r links (" + str(len(index.get("vessels") or {})) + " files, gzip " + str(served) + ")")
    return 0


def self_test() -> int:
    allow = load_allowlist()
    checks = []

    def check(name, cond):
        checks.append(name)
        print(("ok " if cond else "FAIL ") + name)
        if not cond:
            raise SystemExit("self-test failed: " + name)

    check("https repository kept", allow_url("https://www.bco-dmo.org/deployment/1", allow).startswith("https://www.bco-dmo.org/"))
    check("http rejected", allow_url("http://www.bco-dmo.org/deployment/1", allow) == "")
    check("odd host rejected", allow_url("https://evil.example/a", allow) == "")
    check("script url rejected", allow_url("javascript:alert(1)", allow) == "")
    check("nsf award kept", "AWD_ID=0453993" in allow_url("https://www.nsf.gov/awardsearch/showAward?AWD_ID=0453993", allow))
    check("nsf non-award rejected", allow_url("https://www.nsf.gov/about", allow) == "")
    check("r2r document kept", allow_url("https://service.rvdata.us/data/cruise/HRS1/doc/a.pdf", allow).endswith("/a.pdf"))
    check("suffix impostor rejected", allow_url("https://rvdata.us.evil.com/a", allow) == "")
    check("vesselconnect rejected", allow_url("https://vesselconnect.org/ship", allow) == "" and allow_url("https://www.bco-dmo.org/vesselconnect", allow) == "")
    check("userinfo rejected", allow_url("https://user:pass@www.bco-dmo.org/x", allow) == "")
    check("youtube rejected", allow_url("https://www.youtube.com/watch?v=1", allow) == "")

    vessels = [
        {"id": "MV-0100", "name": "Hugh R. Sharp", "imo": "9388443", "mmsi": "367063060", "cs": "WDL9840", "ices": "33H5"},
        {"id": "MV-0101", "name": "Other"},
        {"id": "MV-0113", "name": "Atlantis II"},
    ]
    status = {"MV-0100": {"r2r_id": "Hugh R. Sharp"}, "MV-0113": {"r2r_id": "Atlantis II"}}
    catalog = [{
        "id": "Hugh R. Sharp",
        "shortname": "Sharp",
        "short_name": "Sharp",
        "imo_number": "9388443",
        "mmsi_number": "367063060",
        "call_sign": "WDC6908",
        "ices_code": "33H5",
    }]
    cruises = [
        {"cruise_id": "HRS1", "vessel_id": "Hugh R. Sharp", "vessel_shortname": "Sharp", "depart_date": "2020-01-02", "cruise_doi": "10.7284/123", "chief_scientist": "Kirchman, David"},
        {"cruise_id": "HRS2", "vessel_id": "Hugh R. Sharp", "vessel_shortname": "Sharp", "depart_date": "2021-05-01", "cruise_doi": None, "chief_scientist": None},
        {"cruise_id": "HRS3", "vessel_id": "Hugh R. Sharp", "vessel_shortname": "Sharp", "depart_date": "2022-03-01", "cruise_doi": "10.7284/124", "chief_scientist": "Only, Chief"},
        {"cruise_id": "AII1", "vessel_id": "Atlantis II", "vessel_shortname": "Atlantis II", "depart_date": "1980-06-01", "cruise_doi": "10.7284/9", "chief_scientist": "Sclater, John"},
        {"cruise_id": "BAD1", "vessel_id": "Ghost Ship", "vessel_shortname": "Ghost", "depart_date": "2022-01-01", "chief_scientist": "Nobody, Ann"},
    ]
    documents = [
        {"cruise_id": "HRS1", "document_type": "cruisereport", "url": "https://service.rvdata.us/data/cruise/HRS1/doc/a.pdf"},
        {"cruise_id": "HRS1", "document_type": "cruisereport", "url": "javascript:alert(1)"},
        {"cruise_id": "HRS1", "document_type": "techreport", "url": "http://service.rvdata.us/data/cruise/HRS1/doc/b.pdf"},
        {"cruise_id": "HRS2", "document_type": "cruisereport", "url": "https://www.youtube.com/watch?v=1"},
        {"cruise_id": "AII1", "document_type": "cruisereport", "url": "https://service.rvdata.us/data/cruise/AII1/doc/a.pdf"},
    ]
    awards = [
        {"cruise_id": "HRS1", "award_id": "0453993", "label": "NSF 04-53993", "award_url": "https://www.nsf.gov/awardsearch/showAward?AWD_ID=0453993", "person_id": "Kirchman, David"},
        {"cruise_id": "HRS1", "award_id": "1", "label": "about", "award_url": "https://www.nsf.gov/about"},
        {"cruise_id": "HRS1", "award_id": "2", "label": "http", "award_url": "http://www.nsf.gov/awardsearch/showAward?AWD_ID=2"},
    ]
    related = [
        {"cruise_id": "HRS1", "facility_id": "BCO-DMO", "data_url": "https://www.bco-dmo.org/deployment/1"},
        {"cruise_id": "HRS1", "facility_id": "BCO-DMO", "data_url": "http://www.bco-dmo.org/deployment/2"},
        {"cruise_id": "HRS1", "facility_id": "VC", "data_url": "https://vesselconnect.org/x"},
        {"cruise_id": "HRS2", "facility_id": "MGDS", "data_url": "https://www.marine-geo.org/tools/search/entry.php?id=1"},
        {"cruise_id": "BAD1", "facility_id": "BCO-DMO", "data_url": "https://www.bco-dmo.org/deployment/9"},
    ]
    chiefs = [
        {"cruise_id": "HRS1", "person_name": "Kirchman, David", "roletype_id": "Scientist, Chief", "institution_acronym": "UDel", "institution_name": "University of Delaware", "person_id": "Kirchman, David", "person_url": "http://orcid.org/0000-0000"},
        {"cruise_id": "HRS1", "person_name": "Student, Sam", "roletype_id": "Student", "institution_acronym": "X", "person_url": "http://orcid.org/1111"},
        {"cruise_id": "AII1", "person_name": "Sclater, John", "roletype_id": "Scientist, Chief", "institution_acronym": "SIO", "institution_name": "Scripps Institution of Oceanography", "person_id": "Sclater, John"},
        {"cruise_id": "HRS3", "person_name": "Only, Chief", "roletype_id": "Scientist, Chief", "institution_acronym": "UDel", "person_id": "Only, Chief", "person_url": "https://orcid.org/0000-0001"},
    ]
    result = build(
        vessels, status, {"vessels": {}, "skipped": []}, {},
        catalog, cruises, documents, awards, related, chiefs, "2026-12-08", allow,
    )
    files = result["files"]
    check("no new MV ids", set(files) <= {"MV-0100", "MV-0113"} and "MV-0101" not in files and "MV-9999" not in files)
    sharp = files["MV-0100"]
    check("cc0 r2r credit and as_of", sharp["license"] == "CC0" and sharp["as_of"] == "2026-12-08" and "Rolling Deck to Repository (R2R)" in sharp["attribution"])
    by_id = {row[0]: row for row in sharp["links"]}
    hrs1 = by_id["HRS1"]
    check("report award and data kept", hrs1[2] == [["Cruise report", "https://service.rvdata.us/data/cruise/HRS1/doc/a.pdf"]] and hrs1[3][0][1].startswith("https://www.nsf.gov/awardsearch/") and hrs1[4] == [["BCO-DMO", "https://www.bco-dmo.org/deployment/1"]])
    check("chief is name and institution", hrs1[5] == ["Kirchman, David", "UDel"])
    blob = dump(sharp)
    check("no orcid person id or vesselconnect", "orcid" not in blob.lower() and "person_id" not in blob and "vesselconnect" not in blob.lower() and "Student, Sam" not in blob)
    check("youtube and ghost ship dropped", "youtube" not in blob and "Ghost Ship" not in blob and "BAD1" not in blob)
    check("mgds https kept on the second cruise", by_id["HRS2"][4][0][0] == "MGDS")
    check("ghost ship is unmatched", any(row["r2r_id"] == "Ghost Ship" for row in result["review"]["unmatched"]))
    check("atlantis ii matches the stored id and is flagged", files["MV-0113"]["outside_catalog"] is True and files["MV-0113"]["links"][0][5] == ["Sclater, John", "SIO"] and any(row["r2r_id"] == "Atlantis II" for row in result["review"]["matched_outside_catalog"]))
    check("sharp counts", sharp["counts"]["cruises"] == 3 and sharp["counts"]["with_doi"] == 2 and sharp["counts"]["cruises_with_report"] == 1 and sharp["counts"]["named_chiefs"] == 2 and sharp["counts"]["chiefs"] == 2)
    check("chief without a link is stored with name, institution, and cruise DOI", "HRS3" in by_id and by_id["HRS3"] == ["HRS3", "2022-03-01", None, None, [["DOI", "https://doi.org/10.7284/124"]], ["Only, Chief", "UDel"]] and "orcid.org" not in blob)
    rebuilt = json.loads(dump(sharp))
    refill_rows = [
        ["HRS3", "Only chief", "op_science", "2022-03-01", "2022-03-05", "10.7284/124", "https://www.rvdata.us/search/cruise/HRS3", "2026-12-04"],
        ["HRS2", "No chief", "op_science", "2021-05-01", "2021-05-02", "", "https://www.rvdata.us/search/cruise/HRS2", "2026-12-04"],
    ]
    refill = fill_doc(rebuilt, refill_rows, allow)
    rebuilt_by_id = {row[0]: row for row in rebuilt["links"]}
    check("fill after a rebuild keeps the chief-only DOI and chief without a second row", refill == 0 and rebuilt_by_id["HRS3"] == ["HRS3", "2022-03-01", None, None, [["DOI", "https://doi.org/10.7284/124"]], ["Only, Chief", "UDel"]] and [row[0] for row in rebuilt["links"]].count("HRS3") == 1)
    nodoi_files, _, _ = build_links(
        [{"cruise_id": "HRS4", "vessel_id": "Hugh R. Sharp", "depart_date": "2023-04-01", "cruise_doi": None, "chief_scientist": "Nodo, Chief"}],
        [], [], [], {"HRS4": [{"person_name": "Nodo, Chief", "institution_acronym": "UDel"}]},
        [{"r2r_id": "Hugh R. Sharp", "vessel_id": "MV-0100", "status": "matched"}],
        {"MV-0100": "Hugh R. Sharp"}, allow, "2026-12-08",
    )
    nodoi = {row[0]: row for row in nodoi_files["MV-0100"]["links"]}
    check("chief-only cruise without a DOI stays listed with no data link", nodoi.get("HRS4") == ["HRS4", "2023-04-01", None, None, None, ["Nodo, Chief", "UDel"]])
    stale = {
        "note": "Link snapshot only.",
        "links": [
            ["HRS3", "2022-03-01", None, None, None, ["Only, Chief", "UDel"]],
            ["HRS5", "2023-05-01", None, None, None, ["Only, Chief", "UDel"]],
            ["AE0801", "2008-01-14", None, None, None, ["Knap, Anthony", "BIOS"]],
            ["HRS1", "2020-01-02", [["Cruise report", "https://service.rvdata.us/data/cruise/HRS1/doc/a.pdf"]], None, None, ["Kirchman, David", "UDel"]],
            ["KEEP2", "2020-02-02", None, None, [["BCO-DMO", "https://www.bco-dmo.org/deployment/2"]], ["Kept, Chief", "WHOI"]],
        ],
    }
    stale_rows = [
        ["HRS3", "Only chief", "op_science", "2022-03-01", "2022-03-05", "10.7284/124", "", "2026-12-04"],
        ["HRS5", "Only chief, no doi", "op_science", "2023-05-01", "2023-05-05", None, "", "2026-12-04"],
        ["AE0801", "Reviewed drop", "op_science", "2008-01-14", "2008-02-01", "10.7284/903161", "", "2026-12-04"],
        ["HRS1", "Report", "op_science", "2020-01-02", "2020-01-09", "10.7284/123", "", "2026-12-04"],
        ["KEEP2", "Data", "op_science", "2020-02-02", "2020-02-09", "10.7284/125", "", "2026-12-04"],
    ]
    stale_n = fill_doc(stale, stale_rows, allow)
    stale_by_id = {row[0]: row for row in stale["links"]}
    check("fill restores the cruise DOI on a listed chief-only row that lost it", stale_n == 1 and stale_by_id["HRS3"][4] == [["DOI", "https://doi.org/10.7284/124"]] and stale_by_id["HRS3"][5] == ["Only, Chief", "UDel"] and len(stale["links"]) == 5 and fill_doc(stale, stale_rows, allow) == 0)
    check("fill leaves a chief-only row without a cruise file DOI empty", stale_by_id["HRS5"][4] is None)
    check("fill does not add a DOI to a reviewed NGDC drop", stale_by_id["AE0801"][4] is None)
    check("fill does not add a DOI beside a report or an existing data link", stale_by_id["HRS1"][4] is None and stale_by_id["KEEP2"][4] == [["BCO-DMO", "https://www.bco-dmo.org/deployment/2"]])
    check("cruise with no link and no chief is not added by the build", "HRS2" in by_id and by_id["HRS2"][5] is None)
    check("phase 2 note replaces the phase 1 chief limit", PHASE2_CHIEF_NOTE in sharp["note"] and PHASE1_CHIEF_NOTE not in sharp["note"])
    check("name is not a match key", not any(item.get("match") == "name" for item in files.values()))
    sample = {
        "schema": SCHEMA,
        "as_of": "2026-12-08",
        "note": "Link snapshot only.",
        "counts": {"cruises": 2},
        "links": [
            ["KEEP1", "2020-01-02", [["Cruise report", "https://service.rvdata.us/data/cruise/KEEP1/doc/a.pdf"]], None, [["BCO-DMO", "https://www.bco-dmo.org/deployment/1"]], ["Knox, Robert", "SIO"]],
        ],
    }
    catalog_rows = [
        ["KEEP1", "Kept cruise", "op_science", "2020-01-02", "2020-01-09", "10.7284/1", "https://www.rvdata.us/search/cruise/KEEP1", "2026-12-04"],
        ["NEW1", "New cruise", "op_science", "2026-03-10", "2026-05-01", "10.7284/911452", "https://www.rvdata.us/search/cruise/NEW1", "2026-12-04"],
        ["NEW2", "No doi", "transit", "2026-04-01", "2026-04-02", "", "https://www.rvdata.us/search/cruise/NEW2", "2026-12-04"],
        ["NEW1", "duplicate", "op_science", "2026-03-10", "2026-05-01", "10.7284/911452", "https://www.rvdata.us/search/cruise/NEW1", "2026-12-04"],
    ]
    n_added = fill_doc(sample, catalog_rows, allow)
    by_fill = {row[0]: row for row in sample["links"]}
    check("fill keeps the existing row and appends missing cruises", n_added == 2 and by_fill["KEEP1"][2][0][0] == "Cruise report" and by_fill["KEEP1"][5] == ["Knox, Robert", "SIO"] and by_fill["NEW1"] == ["NEW1", "2026-03-10", None, None, [["DOI", "https://doi.org/10.7284/911452"]], None] and by_fill["NEW2"][4] is None and by_fill["NEW2"][5] is None and sample["as_of"] == "2026-12-08" and sample["counts"]["cruises"] == 2)
    check("fill does not invent a chief or a second copy", "Only, Chief" not in dump(sample) and [row[0] for row in sample["links"]].count("NEW1") == 1)
    lookup = chief_lookup(cruises, chiefs)
    phase1_doc = {
        "note": (
            "Link snapshot only. Chief scientist is name and institution, "
            "and only on a cruise that has a report, award, or repository link."
            + FILL_NOTE
        ),
        "counts": {"chiefs": 1},
        "links": [
            ["HRS1", "2020-01-02", [["Cruise report", "https://service.rvdata.us/data/cruise/HRS1/doc/a.pdf"]], None, None, ["Kept, Chief", "WHOI"]],
            ["HRS3", "2022-03-01", None, None, [["DOI", "https://doi.org/10.7284/124"]], None],
            ["HRS2", "2021-05-01", None, None, None, None],
        ],
    }
    filled = fill_chiefs_doc(phase1_doc, lookup)
    filled_by_id = {row[0]: row for row in phase1_doc["links"]}
    check("fill chiefs stores a chief on a cruise with no link", filled == 1 and filled_by_id["HRS3"][5] == ["Only, Chief", "UDel"] and filled_by_id["HRS3"][4] == [["DOI", "https://doi.org/10.7284/124"]])
    check("fill chiefs keeps a stored chief and leaves an unnamed cruise empty", filled_by_id["HRS1"][5] == ["Kept, Chief", "WHOI"] and filled_by_id["HRS2"][5] is None and phase1_doc["counts"]["chiefs"] == 2)
    check("fill chiefs updates the note once", PHASE1_CHIEF_NOTE not in phase1_doc["note"] and PHASE2_CHIEF_NOTE in phase1_doc["note"] and phase1_doc["note"].count(PHASE2_NOTE.strip()) == 1 and fill_chiefs_doc(phase1_doc, lookup) == 0 and phase1_doc["note"].count(PHASE2_NOTE.strip()) == 1)
    moved = [{"status": "matched", "r2r_id": "Cape Hatteras", "vessel_id": "MV-0177", "match": "imo", "candidates": ["MV-0177"], "reason": ""}]
    apply_prior(moved, {"Cape Hatteras": "MV-0178"})
    check("committed cruise ship is not silently replaced", moved[0]["status"] == "ambiguous" and moved[0]["vessel_id"] is None and moved[0]["candidates"] == ["MV-0177", "MV-0178"])
    rules = load_ngdc_corrections()
    drops = [cid for cid, rule in rules.items() if rule["action"] == "drop"]
    replaces = [cid for cid, rule in rules.items() if rule["action"] == "replace"]
    check("28 reviewed ngdc corrections", len(drops) == 26 and replaces == ["7TOW05WT", "7TOW06WT"] and all(rules[cid]["decided"] == "2026-12-15" for cid in rules))
    dead = "https://www.ngdc.noaa.gov/geosamples-api/api/cruises/name?cruise={cid}&cruise_year=1970"
    ngdc_files, _, ngdc_dropped = build_links(
        [
            {"cruise_id": "7TOW05WT", "vessel_id": "Thomas Washington", "depart_date": "1970-01-01"},
            {"cruise_id": "AE0801", "vessel_id": "Atlantic Explorer", "depart_date": "2008-01-01", "cruise_doi": "10.7284/903161", "chief_scientist": "Knap, Anthony"},
        ],
        [],
        [],
        [
            {"cruise_id": "7TOW05WT", "facility_id": "IMLGS", "data_url": dead.format(cid="7TOW05WT")},
            {"cruise_id": "7TOW05WT", "facility_id": "SESAR", "data_url": "https://app.geosamples.org/sample/igsn"},
            {"cruise_id": "AE0801", "facility_id": "IMLGS", "data_url": dead.format(cid="AE0801")},
        ],
        {"AE0801": [{"person_name": "Knap, Anthony", "institution_name": "BIOS"}]},
        [
            {"r2r_id": "Thomas Washington", "vessel_id": "MV-1065", "status": "matched"},
            {"r2r_id": "Atlantic Explorer", "vessel_id": "MV-0110", "status": "matched"},
        ],
        {"MV-1065": "Thomas Washington", "MV-0110": "Atlantic Explorer"},
        allow,
        "2026-12-08",
    )
    tow = {row[0]: row for row in ngdc_files["MV-1065"]["links"]}["7TOW05WT"]
    ae = {row[0]: row for row in ngdc_files["MV-0110"]["links"]}["AE0801"]
    check("7TOW05WT replaces the dead NGDC url", tow[4] == [[rules["7TOW05WT"]["label"], rules["7TOW05WT"]["url"]], ["SESAR", "https://app.geosamples.org/sample/igsn"]])
    check("AE0801 drops the dead NGDC url", ae[4] is None and ae[5] == ["Knap, Anthony", "BIOS"] and ngdc_dropped["ngdc_reviewed"] == 1)
    check("reviewed NGDC drop keeps its empty data list and gets no cruise DOI", ae[4] is None and "doi.org" not in dump(ngdc_files["MV-0110"]))
    check("committed snapshots match the corrections", ngdc_snapshot_failures(rules) == [])
    print("SELF-TEST OK")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Import R2R report, award, and repository links.")
    parser.add_argument("--self-test", action="store_true", help="run fixture checks and do not write files or use the network")
    parser.add_argument("--check", action="store_true", help="validate committed link files and do not use the network")
    parser.add_argument("--fill-cruises", action="store_true", help="list cruises from data/r2r/cruises that the link snapshot omits; no network")
    parser.add_argument("--fill-chiefs", action="store_true", help="Phase 2: fill empty chief cells on committed rows from --offline dumps; no network")
    parser.add_argument("--offline", metavar="DIR", help="read bulk JSON dumps from DIR")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    if args.fill_chiefs:
        if not args.offline:
            raise SystemExit("--fill-chiefs needs --offline DIR with the bulk cruise and chief lists")
        return fill_chiefs(Path(args.offline))
    if args.fill_cruises:
        return fill_cruises()
    if args.check:
        return check_committed()
    allow = load_allowlist()
    as_of = today_utc()
    if args.offline:
        bulk = load_offline(Path(args.offline))
    else:
        bulk = fetch_bulk()
    vessels, status, equipment, r2r_vessels = directory_inputs()
    result = build(
        vessels, status, equipment, r2r_vessels,
        bulk["vessel"], bulk["cruise"], bulk["document"], bulk["award"],
        bulk["related_data"], bulk["person_chief"], as_of, allow, load_prior_matches(),
    )
    served = write_outputs(result)
    counts = result["index"]["counts"]
    print("as_of", as_of)
    print("catalog", counts["catalog_vessels"], "cruise_vessels", counts["cruise_vessels"], "matched", counts["matched"])
    print("unmatched", counts["unmatched"], "ambiguous", counts["ambiguous"], "outside", counts["matched_outside_catalog"])
    print("cruises", counts["cruises"], "doi", counts["cruises_with_doi"])
    print("reports", counts["cruises_with_report"], "awards", counts["cruises_with_award"], "data", counts["cruises_with_data"])
    print("links", counts["report_links"], counts["award_links"], counts["data_links"], "chiefs", counts["chiefs"])
    print("dropped", json.dumps(result["index"]["dropped"]))
    print("served_gzip_bytes", served)
    for vid, row in result["index"]["vessels"].items():
        print("{id} {r2r} cruises {n} report {r} award {a} data {d}".format(
            id=vid, r2r=row["r2r_id"], n=row["cruises"], r=row["cruises_with_report"],
            a=row["cruises_with_award"], d=row["cruises_with_data"],
        ))
    for row in result["review"]["unmatched"]:
        print("unmatched", row["r2r_id"], row["reason"])
    for row in result["review"]["ambiguous"]:
        print("ambiguous", row["r2r_id"], row["reason"])
    for row in result["review"]["matched_outside_catalog"]:
        print("outside", row["r2r_id"], row.get("vessel_id"), row.get("match"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
