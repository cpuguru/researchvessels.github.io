#!/usr/bin/env python3
"""Shared helpers for cruise and van schedule import.

Stdlib only. Used by tools/import_schedule_*.py, tools/build_schedules.py,
and tools/check_schedules.py. Identifiers, dashes, and URL safety follow the
same rules as tools/import_r2r_cruises.py.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import re
import socket
import ssl
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from copy import deepcopy
from datetime import date, datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))

import import_r2r_cruises as R2R  # noqa: E402

SCHEMA = "rv-schedules/0.1-draft"
STATE_SCHEMA = "rv-schedule-state/1"
UA = "researchvessels-schedule-import/0.1 (ships@oceandata.org)"
EXIT_NOCHANGE = 0
EXIT_CHANGED = 10
EXIT_ERROR = 1

ASSET_TYPES = ("ship", "platform", "van", "equipment", "aircraft")
ENTRY_KINDS = (
    "cruise",
    "transit",
    "port_period",
    "mobilization",
    "shipyard",
    "maintenance",
    "standby",
    "van_transport",
    "van_storage",
    "deployment",
)
STATUSES = ("planned", "tentative", "confirmed", "completed", "cancelled")
PRECISION = ("date", "datetime")
CONFIDENCE = ("machine", "parsed", "ocr_verified", "spot-checked")
TRANSLATION_METHODS = ("machine", "manual")
DATE_LOCALES = ("dmy", "mdy")

R2R_LICENSE_NOTE = "license not stated by R2R; source credited"
MFP_LICENSE_NOTE = "No reuse terms are stated by Marine Facilities Planning; source credited with link."
REMOVED_FROM_SOURCE_BASIS = (
    "Removed from the source schedule; kept as cancelled rather than deleted."
)
CRUISE_LIKE_KINDS = frozenset({"cruise", "transit", "deployment"})
IN_PORT_KINDS = frozenset(
    {"shipyard", "maintenance", "standby", "port_period", "mobilization"}
)
MFP_APP_ID_RE = re.compile(r"^\d+$")
WCVP_LICENSE_NOTE = "No reuse terms are stated by the West Coast Van Pool calendar; source credited with link."
ECVP_LICENSE_NOTE = "No reuse terms are stated by the East Coast Van Pool; source credited with link."

R2R_FALLBACK_IP = {
    "service.rvdata.us": "129.236.29.235",
    "www.rvdata.us": "129.236.29.112",
}

AIRCRAFT_HINTS = (
    "king air",
    "beechcraft",
    "aircraft",
    "wp-3",
    "wp3",
    "p-3",
    "g-iv",
    "gulfstream",
    "twin otter",
    "c-130",
    "lockheed",
    "hercules",
    "ncar",
    "noaa corps aircraft",
)

PHONE_RE = re.compile(
    r"(?:\+?1[\s.-]*)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}"
)
EMAIL_RE = re.compile(r"[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}")
DASH_RE = re.compile(r"[\u2014\u2013\u2212]")
HTML_TAG_RE = re.compile(r"<[^>]+>")
ISO_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ISO_DT = re.compile(r"^\d{4}-\d{2}-\d{2}T")
MV_RE = re.compile(r"^MV-[0-9]{4}$")
VAN_CODE_RE = re.compile(
    r"^(GP-?\d|R-?\d|C-?\d|CAL-?\d|NSF-GP)\b",
    re.I,
)

MFP_APP_FIELDS = {
    "MetaInformation": "a",
    "Organisation_id": "b",
    "CruiseApplication_id": "c",
    "Workflow_id": "d",
    "Mobilisation": "e",
    "Demobilisation": "f",
    "Cruise_id": "g",
    "Cruise": "h",
    "InPortEvent": "i",
    "AffiliatedOrganisation": "j",
    "PrincipleScientist": "k",
    "StartDate": "o",
    "EndDate": "p",
    "LatestEndDate": "q",
    "ScienceLocationGeneral": "v",
    "Workflow": "z",
    "Funding": "A",
    "Fundings": "B",
    "Ships": "C",
    "FlexLocation_id": "D",
    "ShortName": "J",
    "DestinationFundings": "K",
    "VoyageEventTypeName": "M",
    "Name": "N",
    "Users": "O",
    "Legs": "P",
}

WCVP_VAN_IDS = {
    "gp-1": "gp-1",
    "gp1": "gp-1",
    "gp-2": "gp-2",
    "gp2": "gp-2",
    "r-3": "r-3",
    "r3": "r-3",
    "r-4": "r-4",
    "r4": "r-4",
    "r-5": "r-5",
    "r5": "r-5",
    "c-1": "c-1",
    "c1": "c-1",
    "c-2": "c-2",
    "c2": "c-2",
}

MFP_KIND = {
    "at sea for science": "cruise",
    "science": "cruise",
    "project": "cruise",
    "outreach": "cruise",
    "charter": "cruise",
    "gear trials": "cruise",
    "ort": "cruise",
    "hsrr": "cruise",
    "in-port science day": "cruise",
    "transit cruise": "transit",
    "transit": "transit",
    "passage": "transit",
    "general upkeep and outfitting": "maintenance",
    "inspection": "maintenance",
    "fleet inspection": "maintenance",
    "out of service": "maintenance",
    "overhaul or repair": "shipyard",
    "post industrial period": "shipyard",
    "dockside repair period": "shipyard",
    "5 year drydock repair period": "shipyard",
    "intermediate dry dock repair period": "shipyard",
    "standby days": "standby",
    "available for service": "standby",
    "work day in port": "port_period",
}

R2R_KIND = {
    "transit": "transit",
    "deadhead": "transit",
    "deadhead_transit": "transit",
    "op_transit": "transit",
}


def today_utc() -> date:
    return datetime.now(timezone.utc).date()


def now_iso() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def fold_dashes(text: str) -> str:
    return text.replace("\u2014", "-").replace("\u2013", "-").replace("\u2212", "-")


def clean_text(value, limit: int = 400) -> str | None:
    if value is None:
        return None
    text = fold_dashes(HTML_TAG_RE.sub("", str(value)))
    text = re.sub(r"[\x00-\x1f\x7f]", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    if not text or text.lower() in ("null", "none", "to be confirmed"):
        return None
    if len(text) > limit:
        text = text[:limit].rstrip()
    return text or None


def strip_contact(text: str | None) -> str | None:
    if not text:
        return None
    out = PHONE_RE.sub("", text)
    out = EMAIL_RE.sub("", out)
    out = re.sub(r"\s+", " ", out).strip(" ,;/-")
    return out or None


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


PDF_DATE_RE = re.compile(rb"/(CreationDate|ModDate)\s*\(\s*(?:D:)?(\d{8,14})")
XMP_DATE_RE = re.compile(
    rb"(?:xmp:(?:CreateDate|ModifyDate)|photoshop:DateCreated)>([^<]{10,40})"
)


def pdf_dates(body: bytes) -> dict:
    """Cheap PDF document / revision dates. Empty on non-PDF bytes."""
    out = {}
    if not body or not body.lstrip().startswith(b"%PDF"):
        return out
    for match in PDF_DATE_RE.finditer(body):
        key = match.group(1).decode("ascii").lower()
        raw = match.group(2).decode("ascii")
        iso = raw[:4] + "-" + raw[4:6] + "-" + raw[6:8]
        if len(raw) >= 14:
            iso = iso + "T" + raw[8:10] + ":" + raw[10:12] + ":" + raw[12:14]
        out["pdf_" + key] = iso
    for match in XMP_DATE_RE.finditer(body[:200000]):
        text = match.group(1).decode("ascii", "replace")
        if "pdf_moddate" not in out:
            out["pdf_moddate"] = text[:19]
        if "pdf_creationdate" not in out:
            out["pdf_creationdate"] = text[:19]
    return out


def fake_fetch(path: Path, url: str) -> dict:
    body = path.read_bytes()
    row = {
        "url": url,
        "status": 200,
        "body": body,
        "headers": {},
        "sha256": sha256_bytes(body),
        "etag": None,
        "last_modified": None,
        "bytes": len(body),
        "retrieved": now_iso(),
    }
    row.update(pdf_dates(body))
    return row


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_json(obj) -> str:
    return json.dumps(obj, ensure_ascii=True, indent=1) + "\n"


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(dump_json(obj), encoding="utf-8")


def write_js(path: Path, global_name: str, obj, header: str) -> None:
    body = json.dumps(obj, ensure_ascii=True, separators=(",", ":"))
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(header.rstrip() + "\n" + global_name + "=" + body + ";\n", encoding="utf-8")


def parse_iso_date(value) -> date | None:
    text = str(value or "").strip()
    if ISO_DT.match(text):
        text = text[:10]
    if not ISO_DATE.match(text):
        return None
    try:
        return date.fromisoformat(text)
    except ValueError:
        return None


NUMERIC_DATE_RE = re.compile(r"^(\d{1,2})([/\-])(\d{1,2})\2(\d{4})$")
MONTH_ONLY_NUM_RE = re.compile(r"^(?:(\d{4})[/\-](\d{1,2})|(\d{1,2})[/\-](\d{4}))$")
MONTH_NAMES = (
    "january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december",
    "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec",
)
MONTH_ONLY_NAME_RE = re.compile(
    r"^(" + "|".join(MONTH_NAMES) + r")\s+\d{4}$",
    re.I,
)


def _blank_mfp_date(text: str) -> bool:
    raw = text.strip()
    return (
        not raw
        or raw.startswith("1/1/0001")
        or raw.startswith("01/01/0001")
        or raw.startswith("0001-")
    )


def numeric_date_parts(value) -> tuple[int, int, int] | None:
    """Return (first, second, year) for d/m/Y or m/d/Y with / or - separators."""
    text = str(value or "").strip()
    match = NUMERIC_DATE_RE.fullmatch(text)
    if not match:
        return None
    return int(match.group(1)), int(match.group(3)), int(match.group(4))


def numeric_date_reading(first: int, second: int) -> str:
    """dmy, mdy, ambiguous, or invalid. A part over 12 is proof. Never a guess."""
    if first > 12 and second <= 12:
        return "dmy"
    if second > 12 and first <= 12:
        return "mdy"
    if first <= 12 and second <= 12:
        return "ambiguous"
    return "invalid"


def is_mfp_month_only(value) -> bool:
    """True when the text is a year and month and has no day. Never invents a day."""
    text = str(value or "").strip()
    if not text or ISO_DATE.match(text) or ISO_DT.match(text):
        return False
    if MONTH_ONLY_NAME_RE.fullmatch(text):
        return True
    match = MONTH_ONLY_NUM_RE.fullmatch(text)
    if not match:
        return False
    if match.group(1):
        month = int(match.group(2))
    else:
        month = int(match.group(3))
    return 1 <= month <= 12


def detect_mfp_locale(rows) -> str | None:
    """Day-first or month-first only when the same instance proves it.

    One numeric date with a part over 12 is proof. Ambiguous dates do not
    vote. Mixed proof returns None. Callers must not guess.
    """
    proofs = set()
    for row in rows or []:
        if not isinstance(row, dict):
            continue
        for text in mfp_date_field_strings(row):
            parts = numeric_date_parts(text)
            if not parts:
                continue
            reading = numeric_date_reading(parts[0], parts[1])
            if reading in DATE_LOCALES:
                proofs.add(reading)
    if proofs == {"dmy"}:
        return "dmy"
    if proofs == {"mdy"}:
        return "mdy"
    return None


def parse_mfp_date(value, locale: str | None = None) -> str | None:
    """Return ISO date or datetime, or None. Drops 1/1/0001 and blank.

    ISO values are taken as written. A numeric date is day-first or
    month-first only when that value is unambiguous, or when locale was
    proved from the same instance. Ambiguous values are not guessed.
    Month-only values return None.
    """
    if value is None:
        return None
    text = str(value).strip()
    if _blank_mfp_date(text):
        return None
    if ISO_DT.match(text):
        return text.replace("Z", "") + ("Z" if text.endswith("Z") or "T" in text else "")
    if ISO_DATE.match(text):
        return text
    if is_mfp_month_only(text):
        return None
    parts = numeric_date_parts(text)
    if not parts:
        return None
    first, second, year = parts
    if year < 1900 or year > 2200:
        return None
    reading = numeric_date_reading(first, second)
    if reading == "invalid":
        return None
    if reading == "ambiguous":
        if locale not in DATE_LOCALES:
            return None
        reading = locale
    if reading == "dmy":
        day, month = first, second
    else:
        month, day = first, second
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def normalize_dt(value, locale: str | None = None) -> tuple[str | None, str]:
    """Return (iso start/end, precision)."""
    raw = str(value or "").strip()
    if ISO_DT.match(raw):
        if raw.endswith("Z") or re.search(r"[+-]\d{2}:\d{2}$", raw):
            return raw, "datetime"
        return raw + "Z", "datetime"
    if ISO_DATE.match(raw):
        return raw, "date"
    parsed = parse_mfp_date(raw, locale=locale)
    if parsed:
        return parsed, "datetime" if "T" in parsed else "date"
    return None, "date"


def overlaps(a_start, a_end, b_start, b_end) -> bool:
    a0 = parse_iso_date(a_start)
    a1 = parse_iso_date(a_end) or a0
    b0 = parse_iso_date(b_start)
    b1 = parse_iso_date(b_end) or b0
    if not a0 or not b0 or not a1 or not b1:
        return False
    return a0 <= b1 and b0 <= a1


def fetch_url(url: str, timeout: int = 180, extra_headers: dict | None = None):
    """GET url. Returns dict with body, headers, status, sha256, etag, last_modified."""
    parsed = urllib.parse.urlparse(url)
    host = parsed.hostname or ""
    headers = {"User-Agent": UA, "Accept": "*/*"}
    if extra_headers:
        headers.update(extra_headers)
    req = urllib.request.Request(url, headers=headers)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            body = resp.read()
            hdrs = {k.lower(): v for k, v in resp.headers.items()}
            status = getattr(resp, "status", 200)
    except urllib.error.HTTPError as exc:
        if exc.code != 304:
            raise
        hdrs = {k.lower(): v for k, v in (exc.headers.items() if exc.headers else [])}
        body = b""
        status = 304
    except (urllib.error.URLError, TimeoutError, socket.timeout, ssl.SSLError):
        body = None
        hdrs = {}
        status = 0
        if host in R2R_FALLBACK_IP:
            body, hdrs, status = _fetch_sni(url, R2R_FALLBACK_IP[host], timeout, headers)
        if body is None:
            raise
    etag = hdrs.get("etag")
    last_modified = hdrs.get("last-modified")
    row = {
        "url": url,
        "status": status,
        "body": body,
        "not_modified": status == 304,
        "headers": hdrs,
        "sha256": None if status == 304 else sha256_bytes(body),
        "etag": etag.strip('"') if etag else None,
        "last_modified": last_modified,
        "bytes": 0 if status == 304 else len(body),
        "retrieved": now_iso(),
    }
    row.update(pdf_dates(body or b""))
    return row


def _fetch_sni(url: str, ip: str, timeout: int, headers: dict):
    parsed = urllib.parse.urlparse(url)
    host = parsed.hostname or ""
    path = parsed.path or "/"
    if parsed.query:
        path += "?" + parsed.query
    ctx = ssl.create_default_context()
    sock = socket.create_connection((ip, 443), timeout=timeout)
    ssock = ctx.wrap_socket(sock, server_hostname=host)
    try:
        conn = http_client_on(ssock, host, timeout)
        conn.request("GET", path, headers={"Host": host, **headers})
        resp = conn.getresponse()
        body = resp.read()
        hdrs = {k.lower(): v for k, v in resp.getheaders()}
        return body, hdrs, resp.status
    finally:
        try:
            ssock.close()
        except OSError:
            pass


def http_client_on(ssock, host, timeout):
    import http.client

    conn = http.client.HTTPSConnection(host, timeout=timeout)
    conn.sock = ssock
    return conn


def load_state(path: Path) -> dict:
    if not path.exists():
        return {"schema": STATE_SCHEMA, "sources": {}}
    data = load_json(path)
    if not isinstance(data, dict):
        return {"schema": STATE_SCHEMA, "sources": {}}
    data.setdefault("schema", STATE_SCHEMA)
    data.setdefault("sources", {})
    return data


def source_signal(fetched: dict, extra: dict | None = None) -> dict:
    row = {
        "url": fetched.get("url"),
        "etag": fetched.get("etag"),
        "last_modified": fetched.get("last_modified"),
        "sha256": fetched.get("sha256"),
        "bytes": fetched.get("bytes"),
        "retrieved": fetched.get("retrieved"),
        "status": fetched.get("status"),
    }
    for key in ("pdf_moddate", "pdf_creationdate"):
        if fetched.get(key):
            row[key] = fetched[key]
    if extra:
        row.update(extra)
    return row


def cheap_unchanged(stored: dict | None, fetched: dict) -> bool:
    if not stored:
        return False
    if stored.get("sha256") and stored.get("sha256") == fetched.get("sha256"):
        return True
    if stored.get("etag") and fetched.get("etag") and stored.get("etag") == fetched.get("etag"):
        return True
    if (
        stored.get("last_modified")
        and fetched.get("last_modified")
        and stored.get("last_modified") == fetched.get("last_modified")
        and stored.get("bytes") == fetched.get("bytes")
    ):
        return True
    pdf_keys = ("pdf_moddate", "pdf_creationdate")
    if any(stored.get(k) and fetched.get(k) and stored.get(k) == fetched.get(k) for k in pdf_keys):
        if stored.get("bytes") == fetched.get("bytes"):
            return True
    return False


def entry_fingerprint(entry: dict) -> dict:
    ports = entry.get("ports") or {}
    return {
        "id": entry.get("id"),
        "start": entry.get("start"),
        "end": entry.get("end"),
        "status": entry.get("status"),
        "title": entry.get("title"),
        "depart": ((ports.get("depart") or {}).get("raw") or (ports.get("depart") or {}).get("id")),
        "arrive": ((ports.get("arrive") or {}).get("raw") or (ports.get("arrive") or {}).get("id")),
    }


def diff_entries(old_entries: list, new_entries: list, today: date | None = None) -> dict:
    today = today or today_utc()
    old_by = {e["id"]: e for e in old_entries if isinstance(e, dict) and e.get("id")}
    new_by = {e["id"]: e for e in new_entries if isinstance(e, dict) and e.get("id")}
    added = sorted(set(new_by) - set(old_by))
    removed = sorted(set(old_by) - set(new_by))
    changed = []
    for eid in sorted(set(old_by) & set(new_by)):
        a, b = entry_fingerprint(old_by[eid]), entry_fingerprint(new_by[eid])
        fields = [k for k in ("start", "end", "status", "title", "depart", "arrive") if a.get(k) != b.get(k)]
        if fields:
            changed.append({"id": eid, "fields": fields, "from": a, "to": b})
    future_removed = []
    past_removed = []
    for eid in removed:
        old = old_by[eid]
        start = parse_iso_date(old.get("start"))
        if start and start >= today:
            future_removed.append(eid)
        else:
            past_removed.append(eid)
    return {
        "added": added,
        "changed": changed,
        "removed": removed,
        "removed_future": future_removed,
        "removed_past": past_removed,
        "counts": {
            "old": len(old_by),
            "new": len(new_by),
            "added": len(added),
            "changed": len(changed),
            "removed": len(removed),
            "removed_future": len(future_removed),
        },
    }


def apply_removed_future(old_entries: list, new_entries: list, today: date | None = None, basis: str | None = None) -> list:
    """Keep removed future rows as cancelled instead of dropping them."""
    today = today or today_utc()
    note = basis or REMOVED_FROM_SOURCE_BASIS
    old_by = {e["id"]: e for e in old_entries if isinstance(e, dict) and e.get("id")}
    new_ids = {e["id"] for e in new_entries if isinstance(e, dict) and e.get("id")}
    out = list(new_entries)
    for eid, old in old_by.items():
        if eid in new_ids:
            continue
        start = parse_iso_date(old.get("start"))
        if start and start >= today:
            row = deepcopy(old)
            row["status"] = "cancelled"
            row["status_basis"] = note
            out.append(row)
    return out


def diff_changed(diff: dict) -> bool:
    c = diff.get("counts") or {}
    return bool(c.get("added") or c.get("changed") or c.get("removed"))


def print_check_report(source_id: str, fetched: dict | None, cheap: bool, diff: dict | None, extra: dict | None = None) -> None:
    report = {
        "source": source_id,
        "retrieved": (fetched or {}).get("retrieved"),
        "url": (fetched or {}).get("url"),
        "sha256": (fetched or {}).get("sha256"),
        "etag": (fetched or {}).get("etag"),
        "last_modified": (fetched or {}).get("last_modified"),
        "bytes": (fetched or {}).get("bytes"),
        "cheap_unchanged": cheap,
        "diff": diff,
    }
    if extra:
        report.update(extra)
    print(json.dumps(report, ensure_ascii=True, indent=2))
    if cheap and not (diff and diff_changed(diff)):
        print(source_id + ": no change (etag / Last-Modified / sha256 match)")
        return
    if not diff:
        print(source_id + ": payload compared, no entry list")
        return
    c = diff["counts"]
    print(
        source_id
        + ": added "
        + str(c["added"])
        + ", changed "
        + str(c["changed"])
        + ", removed "
        + str(c["removed"])
        + " ("
        + str(c["removed_future"])
        + " future)"
    )


def norm_ship_name(name: str) -> str:
    text = fold_dashes(str(name or "")).strip()
    text = re.sub(r"^(R/?V|RV|R/V|NOAA Ship|USCGC|USCG)\s+", "", text, flags=re.I)
    text = re.sub(r"\s+", " ", text).strip().lower()
    return text


def directory_indexes(root: Path | None = None) -> dict:
    root = root or ROOT
    vessels = load_json(root / "data" / "vessels.json")
    extra = load_json(root / "data" / "vessel_extra.json")
    status = load_json(root / "data" / "vessel_status.json").get("vessels") or {}
    eq = {}
    eq_index = root / "data" / "equipment" / "r2r" / "index.json"
    if eq_index.exists():
        eq = load_json(eq_index)
    r2r_js = R2R.load_r2r_js()
    r2r_by_ship, _conflicts, _extras = R2R.collect_stored_ids(status, eq, r2r_js)
    vindex = R2R.index_directory(vessels, r2r_by_ship)
    names = {}
    by_name = defaultdict(list)
    for rec in vessels:
        if not isinstance(rec, dict):
            continue
        vid = rec.get("id")
        if not MV_RE.fullmatch(str(vid or "")):
            continue
        names[vid] = rec.get("name") or ""
        n = norm_ship_name(rec.get("name") or "")
        if n:
            by_name[n].append(vid)
        for alias in rec.get("name_variants") or []:
            an = norm_ship_name(alias)
            if an:
                by_name[an].append(vid)
        for alias in rec.get("former_names") or []:
            an = norm_ship_name(alias)
            if an:
                by_name[an].append(vid)
    aliases = extra.get("aliases") or {}
    platforms = load_json(root / "data" / "platforms.json").get("platforms") or []
    plat_by_name = defaultdict(list)
    plat_by_id = {}
    for rec in platforms:
        if not isinstance(rec, dict):
            continue
        pid = rec.get("platform_id") or rec.get("id")
        if not pid:
            continue
        plat_by_id[pid] = rec
        n = norm_ship_name(rec.get("name") or "")
        if n:
            plat_by_name[n].append(pid)
        for alias in rec.get("aliases") or rec.get("name_variants") or []:
            an = norm_ship_name(alias)
            if an:
                plat_by_name[an].append(pid)
    vans = load_json(root / "data" / "vans.json").get("vans") or []
    van_by_id = {v["id"]: v for v in vans if isinstance(v, dict) and v.get("id")}
    van_by_unit = defaultdict(list)
    for v in vans:
        if not isinstance(v, dict):
            continue
        for key in (v.get("id"), v.get("unit_id"), v.get("name")):
            n = re.sub(r"\s+", "", str(key or "")).lower()
            if n:
                van_by_unit[n].append(v.get("id"))
    inst = load_json(root / "data" / "institutions.json").get("institutions") or []
    inst_by_id = {i["institution_id"]: i for i in inst if isinstance(i, dict) and i.get("institution_id")}
    inst_by_name = defaultdict(list)
    for i in inst:
        if not isinstance(i, dict):
            continue
        iid = i.get("institution_id")
        for key in [i.get("name"), i.get("short_name"), *(i.get("aliases") or []), *(i.get("vessel_operator_match") or [])]:
            n = norm_ship_name(key or "")
            if n:
                inst_by_name[n].append(iid)
    ports_doc = load_json(root / "data" / "ports.json")
    wpi_by_num = {}
    wpi_by_name = defaultdict(list)
    for row in ports_doc.get("ports") or []:
        if not isinstance(row, list) or len(row) < 2:
            continue
        num, name = row[0], row[1]
        wpi_by_num[str(num)] = {"id": str(num), "name": name, "locode": row[2] if len(row) > 2 else None}
        n = norm_ship_name(name)
        if n:
            wpi_by_name[n].append(str(num))
    r2r_ports = {str(k): str(v) for k, v in (ports_doc.get("r2r") or {}).items()}
    return {
        "vessels": vessels,
        "vindex": vindex,
        "names": names,
        "by_name": {k: sorted(set(v)) for k, v in by_name.items()},
        "aliases": aliases,
        "plat_by_name": {k: sorted(set(v)) for k, v in plat_by_name.items()},
        "plat_by_id": plat_by_id,
        "van_by_id": van_by_id,
        "van_by_unit": {k: sorted(set(v)) for k, v in van_by_unit.items()},
        "inst_by_id": inst_by_id,
        "inst_by_name": {k: sorted(set(v)) for k, v in inst_by_name.items()},
        "wpi_by_num": wpi_by_num,
        "wpi_by_name": {k: sorted(set(v)) for k, v in wpi_by_name.items()},
        "r2r_ports": r2r_ports,
        "r2r_by_ship": r2r_by_ship,
    }


def unique_or_none(ids: list) -> str | None:
    got = sorted({i for i in ids if i})
    if len(got) == 1:
        return got[0]
    return None


def match_ship_name(name: str, idx: dict) -> tuple[str | None, str]:
    n = norm_ship_name(name)
    if not n:
        return None, "blank name"
    hits = idx["by_name"].get(n) or []
    vid = unique_or_none(hits)
    if vid:
        return idx["aliases"].get(vid, vid), "unique_name"
    return None, "no unique directory name"


def match_platform_name(name: str, idx: dict) -> tuple[str | None, str]:
    n = norm_ship_name(name)
    if not n:
        return None, "blank name"
    hits = idx["plat_by_name"].get(n) or []
    pid = unique_or_none(hits)
    if pid:
        return pid, "unique_name"
    return None, "no unique platform name"


def looks_like_aircraft(name: str) -> bool:
    n = norm_ship_name(name)
    return any(h in n for h in AIRCRAFT_HINTS)


def match_van_code(token: str, idx: dict) -> tuple[str | None, str]:
    raw = re.sub(r"\s+", "", str(token or "")).lower()
    raw = raw.replace("_", "-")
    mapped = WCVP_VAN_IDS.get(raw)
    if mapped and mapped in idx["van_by_id"]:
        return mapped, "unit_id"
    hits = idx["van_by_unit"].get(raw) or []
    vid = unique_or_none(hits)
    if vid:
        return vid, "unit_id"
    return None, "no unique van id"


def match_institution(name: str, idx: dict) -> str | None:
    n = norm_ship_name(name)
    if not n:
        return None
    return unique_or_none(idx["inst_by_name"].get(n) or [])


def port_record(raw_name: str | None, r2r_port_id: str | None, idx: dict) -> dict:
    rec = {"id": None, "raw": clean_text(raw_name, 160)}
    if r2r_port_id:
        wpi = idx["r2r_ports"].get(str(r2r_port_id))
        if wpi and wpi in idx["wpi_by_num"]:
            rec["id"] = wpi
            return rec
    n = norm_ship_name(raw_name or "")
    if n:
        vid = unique_or_none(idx["wpi_by_name"].get(n) or [])
        if vid:
            rec["id"] = vid
    return rec


def r2r_kind(cruise_type: str | None) -> str:
    key = str(cruise_type or "").strip().lower()
    return R2R_KIND.get(key, "cruise")


def mfp_kind(event_name: str | None) -> str:
    key = str(event_name or "").strip().lower()
    return MFP_KIND.get(key, "cruise")


def mfp_vessel_token(asset_id, name: str | None) -> str:
    if asset_id:
        return str(asset_id)
    n = norm_ship_name(name or "") or "unmatched"
    return n.replace(" ", "-")


def mfp_row_id(
    programme: str,
    app_id,
    title: str | None,
    start: str | None,
    asset_id,
    name: str | None,
    kind: str | None = None,
) -> str:
    """Stable MFP id. Numeric application ids stay as mfp:programme:id.

    Dates and titles are not unique across ships, so other rows append the
    vessel token and entry kind. A later refresh must not move one id to another ship.
    """
    token = str(app_id if app_id not in (None, "") else (title or (start or "")[:10] or "row")).strip()
    base = "mfp:" + programme + ":" + token
    if MFP_APP_ID_RE.fullmatch(token):
        return base
    return base + ":" + mfp_vessel_token(asset_id, name) + ":" + (kind or "cruise")


def qualify_legacy_mfp_id(entry: dict) -> str:
    eid = str(entry.get("id") or "")
    parts = eid.split(":")
    if len(parts) != 3 or parts[0] != "mfp":
        return eid
    token = parts[2]
    if MFP_APP_ID_RE.fullmatch(token):
        return eid
    asset = entry.get("asset") or {}
    kind = entry.get("entry_kind") or "cruise"
    return eid + ":" + mfp_vessel_token(asset.get("id"), asset.get("name_as_published")) + ":" + kind


def rewrite_qualified_mfp_id(entry: dict) -> str:
    """Keep a nonnumeric MFP id aligned with the current vessel token.

    A later alias match can change an unmatched name token to an MV id.
    Numeric application ids stay unchanged.
    """
    eid = qualify_legacy_mfp_id(entry)
    parts = eid.split(":")
    if len(parts) != 5 or parts[0] != "mfp":
        return eid
    token = parts[2]
    if MFP_APP_ID_RE.fullmatch(token):
        return eid
    asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
    kind = entry.get("entry_kind") or parts[4] or "cruise"
    return parts[0] + ":" + parts[1] + ":" + token + ":" + mfp_vessel_token(asset.get("id"), asset.get("name_as_published")) + ":" + kind


def retained_removed_from_source(entry: dict) -> bool:
    return entry.get("status") == "cancelled" and (entry.get("status_basis") or "") == REMOVED_FROM_SOURCE_BASIS


def _unique_clean_names(names: list) -> list:
    out = []
    seen = set()
    for name in names:
        text = clean_text(name, 160)
        if text and text.lower() not in seen:
            seen.add(text.lower())
            out.append(text)
    return out


def _mfp_flexlocation_name(block) -> str | None:
    if not isinstance(block, dict):
        return None
    fl = ((block.get("k") or {}).get("FlexLocation") or {})
    if not isinstance(fl, dict):
        return None
    return fl.get("Name") or fl.get("ShortName")


def mfp_assigned_ship_names(row: dict) -> list:
    """Ship names from the nested event FlexLocation, then cruise and in-port blocks."""
    names = []
    nested = mfp_nested_event(row)
    names.append(_mfp_flexlocation_name(nested))
    for parent_key in ("h", "i"):
        parent = row.get(parent_key) or {}
        if not isinstance(parent, dict):
            continue
        for key in ("d", "e"):
            names.append(_mfp_flexlocation_name(parent.get(key)))
    return _unique_clean_names(names)


def mfp_requested_ship_names(row: dict) -> list:
    """Requested ships from row C. These are not the assigned hull."""
    names = []
    ships = row.get("C") or []
    if isinstance(ships, dict):
        ships = [ships]
    for item in ships:
        if not isinstance(item, dict):
            continue
        loc = item.get("b") or item.get("FlexLocation") or {}
        if isinstance(loc, dict):
            names.append(loc.get("Name") or loc.get("ShortName") or loc.get("Prefix"))
    return _unique_clean_names(names)


def mfp_ship_names(row: dict) -> list:
    """Assigned FlexLocation names win. Requested ships are used only when none is assigned."""
    assigned = mfp_assigned_ship_names(row)
    if assigned:
        return assigned
    return mfp_requested_ship_names(row)


def mfp_row_title(row: dict) -> str | None:
    workflow = row.get("z") if isinstance(row.get("z"), dict) else {}
    return clean_text(row.get("N") or workflow.get("Name"), 300)


def mfp_skip_untitled_in_port(row: dict) -> bool:
    """True for an in-port science day with no cruise title. Named legs stay."""
    event = str(row.get("M") or "").strip().lower()
    return event == "in-port science day" and not mfp_row_title(row)


def mfp_funding(row: dict) -> tuple[str | None, str | None]:
    funds = row.get("K") or []
    if isinstance(funds, dict):
        funds = [funds]
    agency = None
    status = None
    for item in funds:
        if not isinstance(item, dict):
            continue
        agency = clean_text(item.get("b") or item.get("c"), 80) or agency
        status = clean_text(item.get("f"), 40) or status
        if agency or status:
            break
    return agency, status


def mfp_date_blocks(row: dict) -> list[dict]:
    """Cruise start, cruise end, and in-port blocks. Nested slash dates live here."""
    blocks = []
    cruise = row.get("h") if isinstance(row.get("h"), dict) else {}
    in_port = row.get("i") if isinstance(row.get("i"), dict) else {}
    for parent in (cruise, in_port):
        for key in ("d", "e"):
            block = parent.get(key)
            if isinstance(block, dict):
                blocks.append(block)
    return blocks


def mfp_date_field_strings(row: dict) -> list[str]:
    """Date strings used for locale proof. Sentinels are ignored."""
    texts = []
    for key in ("o", "p", "q"):
        if row.get(key) not in (None, ""):
            texts.append(str(row.get(key)).strip())
    for block in mfp_date_blocks(row):
        for key in ("b", "c", "l", "ll"):
            if block.get(key) not in (None, ""):
                texts.append(str(block.get(key)).strip())
    return [text for text in texts if text and not _blank_mfp_date(text)]


def mfp_nested_event(row: dict) -> dict:
    cruise = row.get("h") or {}
    if isinstance(cruise, dict):
        block = cruise.get("d") or cruise.get("e") or {}
        if isinstance(block, dict) and (block.get("b") or block.get("l")):
            return block
    port = row.get("i") or {}
    if isinstance(port, dict):
        block = port.get("d") or {}
        if isinstance(block, dict):
            return block
    return {}


def _mfp_pick_instant(candidates: list[tuple[str, object]], locale: str | None) -> dict:
    """First usable instant. Never invents a day and never guesses an ambiguous date."""
    saw_month = False
    saw_ambiguous = False
    saw_text = False
    for origin, raw in candidates:
        if raw in (None, "") or isinstance(raw, (dict, list)):
            continue
        text = str(raw).strip()
        if _blank_mfp_date(text):
            continue
        saw_text = True
        if is_mfp_month_only(text):
            saw_month = True
            continue
        iso, prec = normalize_dt(text, locale=locale)
        if iso:
            return {"iso": iso, "precision": prec, "origin": origin, "issue": None}
        parts = numeric_date_parts(text)
        if parts and numeric_date_reading(parts[0], parts[1]) == "ambiguous" and locale not in DATE_LOCALES:
            saw_ambiguous = True
    if saw_ambiguous:
        issue = "ambiguous_date"
    elif saw_month:
        issue = "month_only"
    elif saw_text:
        issue = "no_reliable_date"
    else:
        issue = "no_reliable_date"
    return {"iso": None, "precision": "date", "origin": None, "issue": issue}


def mfp_row_dates(row: dict, locale: str | None = None) -> dict:
    """Start and end for one application.

    ISO StartDate and EndDate win when they parse. Nested planned and actual
    dates on the cruise and in-port blocks are the fallback, which recovers
    the slash field a month-first reading used to drop. A month with no day,
    or a numeric date that this instance has not proved, is an issue.
    """
    start = _mfp_pick_instant(
        [("iso", row.get("o"))]
        + [(f"nested.{key}", block.get(key)) for block in mfp_date_blocks(row) for key in ("l", "b")],
        locale,
    )
    end = _mfp_pick_instant(
        [("iso", row.get("p")), ("iso", row.get("q"))]
        + [(f"nested.{key}", block.get(key)) for block in mfp_date_blocks(row) for key in ("ll", "c")],
        locale,
    )
    precision = "datetime" if end["precision"] == "datetime" else start["precision"]
    return {
        "start": start["iso"],
        "end": end["iso"] or start["iso"],
        "precision": precision,
        "origin": start["origin"],
        "issue": None if start["iso"] else start["issue"],
    }


def mfp_start_end(row: dict, locale: str | None = None) -> tuple[str | None, str | None, str]:
    """Prefer application StartDate/EndDate, else nested planned/actual departure and arrival.

    The US importer uses this. International rows use mfp_voyage_dates instead.
    """
    dates = mfp_row_dates(row, locale=locale)
    return dates["start"], dates["end"], dates["precision"]


def _mfp_request_window(row: dict, locale: str | None) -> dict | None:
    """ISO application window. A month with no day is omitted, not given a day."""
    start = _mfp_pick_instant([("iso", row.get("o"))], locale)
    end = _mfp_pick_instant([("iso", row.get("p")), ("iso", row.get("q"))], locale)
    window = {}
    if start["iso"]:
        window["start"] = start["iso"]
    if end["iso"]:
        window["end"] = end["iso"]
    return window or None


def mfp_voyage_dates(row: dict, locale: str | None = None) -> dict:
    """Actual voyage start and end from the nested voyage fields.

    Actual instants (l, ll) win over planned dates (b, c). The cruise block
    is read before the in-port block. The ISO application window is not a
    voyage date. A month with no day, a missing voyage date, or an unproved
    ambiguous date is an issue and is not given a day.
    """
    cruise = row.get("h") if isinstance(row.get("h"), dict) else {}
    port = row.get("i") if isinstance(row.get("i"), dict) else {}
    depart = [cruise.get("d"), port.get("d")]
    arrive = [cruise.get("e"), port.get("e"), cruise.get("d"), port.get("d")]

    def candidates(blocks: list, keys: tuple[str, ...]) -> list[tuple[str, object]]:
        out = []
        for block in blocks:
            if not isinstance(block, dict):
                continue
            for key in keys:
                out.append(("voyage." + key, block.get(key)))
        return out

    start = _mfp_pick_instant(candidates(depart, ("l", "b")), locale)
    end = _mfp_pick_instant(candidates(arrive, ("ll", "c")), locale)

    def issue_for(item: dict) -> str | None:
        if item["iso"]:
            return None
        if item["issue"] == "month_only":
            return "month_only"
        if item["issue"] == "ambiguous_date":
            return "ambiguous_date"
        return "missing_voyage_date"

    issue = issue_for(start) or issue_for(end)
    precision = "date"
    if start["precision"] == "datetime" or end["precision"] == "datetime":
        precision = "datetime"
    return {
        "start": start["iso"],
        "end": end["iso"],
        "precision": precision if start["iso"] else "date",
        "origin": start["origin"],
        "issue": issue,
        "request_window": _mfp_request_window(row, locale),
    }


def mfp_port(block: dict | None, idx: dict) -> dict:
    block = block or {}
    name = block.get("f") or block.get("Name")
    return port_record(name, None, idx)


def mfp_status(funding_display: str | None, start: str | None, end: str | None, today: date | None = None) -> tuple[str, dict]:
    today = today or today_utc()
    disp = (funding_display or "").strip()
    fund = {"agency": None, "status": disp or None}
    end_d = parse_iso_date(end) or parse_iso_date(start)
    start_d = parse_iso_date(start)
    if disp.lower() == "pending":
        return "planned", {"agency": fund["agency"], "status": "Pending"}
    if disp.lower() == "withdrawn":
        return "cancelled", fund
    if disp.lower() == "funded":
        fund["status"] = "Funded"
        if end_d and end_d < today:
            return "completed", fund
        return "confirmed", fund
    if end_d and end_d < today:
        return "completed", fund
    if start_d and start_d > today:
        return "planned", fund
    return "confirmed", fund


def r2r_status(end: str | None, today: date | None = None) -> str:
    today = today or today_utc()
    end_d = parse_iso_date(end)
    if end_d and end_d < today:
        return "completed"
    return "confirmed"


def make_entry(
    *,
    eid: str,
    kind: str,
    asset_type: str,
    asset_id: str | None,
    name_as_published: str | None,
    start: str | None,
    end: str | None,
    precision: str,
    source_url: str,
    source_type: str,
    retrieved: str,
    ingest_method: str,
    license_note: str,
    **extra,
) -> dict:
    entry = {
        "id": eid,
        "entry_kind": kind if kind in ENTRY_KINDS else "cruise",
        "asset": {
            "type": asset_type if asset_type in ASSET_TYPES else "ship",
            "id": asset_id,
            "name_as_published": clean_text(name_as_published, 160),
        },
        "start": start,
        "end": end or start,
        "precision": precision if precision in PRECISION else "date",
        "tz": extra.pop("tz", "UTC"),
        "source": {
            "url": source_url,
            "type": source_type,
            "doc_date": extra.pop("doc_date", None),
            "retrieved": retrieved,
            "ingest_method": ingest_method,
        },
        "license_note": license_note,
        "status": extra.pop("status", "planned"),
    }
    source_sha = extra.pop("source_sha256", None)
    source_seen = extra.pop("source_last_seen", None)
    if source_sha:
        entry["source"]["sha256"] = source_sha
    if source_seen:
        entry["source"]["last_seen"] = source_seen
    for key in (
        "institution_id",
        "scheduler_id",
        "ports",
        "area_text",
        "bbox",
        "cruise_id",
        "r2r_cruise_id",
        "leg",
        "title",
        "title_en",
        "project",
        "project_en",
        "purpose_en",
        "kind_label",
        "kind_label_en",
        "funding",
        "chief_scientist",
        "pi",
        "parent_entry_id",
        "ship_id",
        "status_basis",
        "confidence",
        "review",
        "translation",
        "notes",
        "notes_en",
        "request_window",
    ):
        if extra.get(key) not in (None, "", [], {}):
            entry[key] = extra[key]
    return entry


def chief_record(name, institution=None) -> dict | None:
    """Name and institution only. Phone, email, and an empty name are dropped."""
    person = strip_contact(clean_text(name, 160))
    org = strip_contact(clean_text(institution, 160))
    if not person:
        return None
    rec = {"name": person}
    if org:
        rec["institution"] = org
    return rec


def _translation_leaf_error(obj) -> str | None:
    if not isinstance(obj, dict):
        return "translation must be an object"
    if obj.get("method") not in TRANSLATION_METHODS:
        return "translation method"
    if not re.fullmatch(r"[a-z]{2}", str(obj.get("lang") or "")):
        return "translation lang"
    if not isinstance(obj.get("reviewed"), bool):
        return "translation reviewed"
    return None


def validate_optional_schedule(entry: dict) -> list[str]:
    """Optional provenance and translation fields. Absent fields are valid.

    A US row with none of these keys passes. A bad value fails.
    """
    errors = []
    if not isinstance(entry, dict):
        return ["entry"]
    confidence = entry.get("confidence")
    if confidence is not None and confidence not in CONFIDENCE:
        errors.append("confidence")
    translation = entry.get("translation")
    if translation is not None:
        if not isinstance(translation, dict):
            errors.append("translation")
        elif "method" in translation:
            err = _translation_leaf_error(translation)
            if err:
                errors.append(err)
        else:
            for key, leaf in translation.items():
                err = _translation_leaf_error(leaf)
                if err:
                    errors.append(str(key) + " " + err)
    for key in ("title_en", "purpose_en", "project_en", "kind_label_en", "notes_en", "kind_label", "notes"):
        if key in entry and entry[key] is not None and not isinstance(entry[key], str):
            errors.append(key)
    chief = entry.get("chief_scientist")
    if isinstance(chief, dict):
        if set(chief) - {"name", "institution"} or not clean_text(chief.get("name"), 160):
            errors.append("chief_scientist")
        blob = json.dumps(chief)
        if EMAIL_RE.search(blob) or PHONE_RE.search(blob):
            errors.append("chief contact")
    source = entry.get("source") if isinstance(entry.get("source"), dict) else {}
    sha = source.get("sha256")
    if sha is not None and not re.fullmatch(r"[0-9a-f]{64}", str(sha)):
        errors.append("sha256")
    review = entry.get("review")
    if review is not None and not isinstance(review, dict):
        errors.append("review")
    window = entry.get("request_window")
    if window is not None:
        if (
            not isinstance(window, dict)
            or not window
            or set(window) - {"start", "end"}
            or any(not isinstance(window.get(side), str) or not re.match(r"^\d{4}-\d{2}-\d{2}", window[side]) for side in window)
        ):
            errors.append("request_window")
    return errors


def retain_missing_planned(old_entries: list, new_entries: list) -> tuple[list, list]:
    """Keep a planned entry that a later snapshot dropped.

    Status becomes tentative. The row is not deleted and not cancelled.
    last_seen stays at the previous snapshot. Completed and already
    cancelled rows that leave the snapshot are not kept. Confirmed rows
    are kept the same way, because cancelled is only for a source that
    says so.
    """
    old_by = {e["id"]: e for e in old_entries if isinstance(e, dict) and e.get("id")}
    new_ids = {e["id"] for e in new_entries if isinstance(e, dict) and e.get("id")}
    out = list(new_entries)
    report = []
    for eid, old in old_by.items():
        if eid in new_ids:
            continue
        if old.get("status") not in ("planned", "tentative", "confirmed"):
            continue
        row = deepcopy(old)
        previous = row.get("status")
        row["status"] = "tentative"
        row["status_basis"] = (
            "Missing from a later snapshot. Kept as tentative and not cancelled."
        )
        seen = (row.get("source") or {}).get("last_seen") or (row.get("source") or {}).get("retrieved")
        if isinstance(row.get("source"), dict) and seen:
            row["source"]["last_seen"] = seen
        out.append(row)
        report.append({
            "id": eid,
            "name_as_published": (row.get("asset") or {}).get("name_as_published"),
            "title": row.get("title"),
            "previous_status": previous,
            "status": "tentative",
            "last_seen": seen,
        })
    out.sort(key=lambda e: (e.get("start") or "", e.get("id") or ""))
    return out, report


def asset_key(entry: dict) -> tuple:
    asset = entry.get("asset") or {}
    return (
        asset.get("type") or "",
        asset.get("id") or "",
        norm_ship_name(asset.get("name_as_published") or ""),
    )


def dedupe_overlap(entries: list) -> tuple[list, list]:
    """Drop later duplicates with the same asset and overlapping dates. Prefer richer rows."""

    def score(e):
        return (
            1 if (e.get("asset") or {}).get("id") else 0,
            1 if e.get("r2r_cruise_id") else 0,
            1 if e.get("funding") else 0,
            1 if e.get("chief_scientist") or e.get("pi") else 0,
            1 if (e.get("ports") or {}).get("depart") else 0,
            len(json.dumps(e)),
        )

    ordered = sorted(
        enumerate(entries),
        key=lambda item: (-sum(score(item[1])), item[0]),
    )
    kept = []
    dropped = []
    for _i, entry in ordered:
        hit = None
        for other in kept:
            if asset_key(entry) != asset_key(other):
                continue
            if overlaps(entry.get("start"), entry.get("end"), other.get("start"), other.get("end")):
                hit = other
                break
        if hit is None:
            kept.append(entry)
        else:
            dropped.append({"kept": hit.get("id"), "dropped": entry.get("id")})
    kept.sort(key=lambda e: (e.get("start") or "", e.get("id") or ""))
    return kept, dropped


def kinds_can_merge(a: dict, b: dict) -> bool:
    """Same-asset date overlap is not enough to merge in-port rows into a cruise."""
    ka = a.get("entry_kind") or ""
    kb = b.get("entry_kind") or ""
    if ka == kb:
        return True
    a_in_port, b_in_port = ka in IN_PORT_KINDS, kb in IN_PORT_KINDS
    a_cruise, b_cruise = ka in CRUISE_LIKE_KINDS, kb in CRUISE_LIKE_KINDS
    if (a_in_port and b_cruise) or (b_in_port and a_cruise):
        return False
    return True


def port_names_agree(raw_a, raw_b) -> bool:
    na = norm_ship_name(raw_a or "")
    nb = norm_ship_name(raw_b or "")
    return bool(na) and na == nb


def merge_port_side(dst, src) -> dict:
    """Copy a port id only onto an empty port, or when published names match.

    Incoming id never fills or overrides a port whose published raw name differs.
    When the kept port is empty, id and raw are copied together.
    """
    dst = dst if isinstance(dst, dict) else {}
    src = src if isinstance(src, dict) else {}
    dst_raw = str(dst.get("raw") or "").strip()
    src_raw = str(src.get("raw") or "").strip()
    if not dst_raw and not dst.get("id"):
        if src.get("id") or src_raw:
            return deepcopy(src)
        return {"id": dst.get("id"), "raw": dst.get("raw")}
    out = {"id": dst.get("id"), "raw": dst.get("raw")}
    if out.get("id"):
        return out
    if src.get("id") and port_names_agree(out.get("raw"), src.get("raw")):
        out["id"] = src.get("id")
    return out


def merge_pair(a: dict, b: dict) -> dict:
    out = deepcopy(a)
    for key, val in b.items():
        if key in ("asset", "source", "ports", "funding"):
            continue
        if out.get(key) in (None, "", [], {}) and val not in (None, "", [], {}):
            out[key] = val
    if not (out.get("asset") or {}).get("id") and (b.get("asset") or {}).get("id"):
        out["asset"] = deepcopy(b["asset"])
    ports = out.setdefault("ports", {"depart": {"id": None, "raw": None}, "arrive": {"id": None, "raw": None}, "via": []})
    bports = b.get("ports") or {}
    for side in ("depart", "arrive"):
        ports[side] = merge_port_side(ports.get(side), bports.get(side))
    if not out.get("funding") and b.get("funding"):
        out["funding"] = deepcopy(b["funding"])
    src_a = out.get("source") or {}
    src_b = b.get("source") or {}
    if src_b.get("type") == "mfp" and src_a.get("type") == "r2r":
        if b.get("pi") and not out.get("pi"):
            out["pi"] = b.get("pi")
        if b.get("funding"):
            out["funding"] = deepcopy(b["funding"])
        if b.get("title") and not out.get("title"):
            out["title"] = b.get("title")
        if b.get("status") in STATUSES and out.get("status") == "completed" and parse_iso_date(out.get("end")) and parse_iso_date(out.get("end")) >= today_utc():
            out["status"] = b["status"]
    if src_a.get("type") == "mfp" and src_b.get("type") == "r2r":
        if b.get("r2r_cruise_id"):
            out["r2r_cruise_id"] = b["r2r_cruise_id"]
        if b.get("bbox") and not out.get("bbox"):
            out["bbox"] = b["bbox"]
        if b.get("chief_scientist") and not out.get("chief_scientist"):
            out["chief_scientist"] = b["chief_scientist"]
    return out


def _span(entry: dict) -> tuple[date | None, date | None]:
    start = parse_iso_date(entry.get("start"))
    end = parse_iso_date(entry.get("end")) or start
    return start, end


def _spans_overlap(a: tuple, b: tuple) -> bool:
    a0, a1 = a
    b0, b1 = b
    if not a0 or not b0 or not a1 or not b1:
        return False
    return a0 <= b1 and b0 <= a1


_DOI_IN_TEXT = re.compile(r"10\.\d{4,9}/\S+")


def entry_source_type(entry: dict) -> str:
    source = entry.get("source") if isinstance(entry.get("source"), dict) else {}
    return str(source.get("type") or "")


def entry_doi(entry: dict) -> str | None:
    """DOI stored on a schedule row, from project or the source URL."""
    project = str(entry.get("project") or "").strip()
    match = _DOI_IN_TEXT.search(project)
    if not match:
        source = entry.get("source") if isinstance(entry.get("source"), dict) else {}
        match = _DOI_IN_TEXT.search(str(source.get("url") or ""))
    if not match:
        return None
    return match.group(0).rstrip(").,;").lower()


def entry_cruise_id(entry: dict) -> str | None:
    for key in ("r2r_cruise_id", "cruise_id"):
        text = str(entry.get(key) or "").strip()
        if text:
            return text
    eid = str(entry.get("id") or "")
    if eid.startswith("r2r:"):
        return eid[4:] or None
    return None


def is_datacite_entry(entry: dict) -> bool:
    if entry_source_type(entry) == "datacite":
        return True
    return str(entry.get("id") or "").startswith("datacite:")


def is_r2r_entry(entry: dict) -> bool:
    if entry_source_type(entry) == "r2r":
        return True
    return str(entry.get("id") or "").startswith("r2r:")


def same_cruise_identity(a: dict, b: dict) -> bool:
    """True when both rows name the same cruise id or the same DOI."""
    left_id, right_id = entry_cruise_id(a), entry_cruise_id(b)
    if left_id and right_id and left_id == right_id:
        return True
    left_doi, right_doi = entry_doi(a), entry_doi(b)
    return bool(left_doi and right_doi and left_doi == right_doi)


def norm_cruise_key(cid: str) -> str:
    """Compare cruise ids after separators and a trailing suffix are removed.

    Case, spaces, hyphens, and underscores are ignored. A _suffix is removed
    first (AR100_Pioneer). Trailing letters after a digit are removed next
    (TN411B, HRS1702KB).
    """
    text = str(cid or "").strip().casefold()
    text = re.sub(r"_.*$", "", text)
    text = re.sub(r"[\s-]+", "", text)
    text = re.sub(r"(?<=\d)[a-z]+$", "", text)
    return text


def title_key(title: str) -> str:
    text = clean_text(title, 500) or ""
    text = text.casefold().strip()
    text = re.sub(r"^project:\s*", "", text)
    text = re.sub(r"\s+", " ", text).strip()
    text = re.sub(r"(?:\.{3})+$", "", text).strip()
    return text


def titles_near(left: str, right: str) -> bool:
    a, b = title_key(left), title_key(right)
    if not a or not b:
        return False
    if a == b:
        return True
    short, long = (a, b) if len(a) <= len(b) else (b, a)
    return len(short) >= 24 and long.startswith(short)


def title_is_only_an_id(title: str, *ids: str) -> bool:
    """Empty, or equal to a cruise id, so the dates do not show a distinct cruise."""
    key = title_key(title)
    if not key:
        return True
    for cid in ids:
        if not cid:
            continue
        if key == str(cid).strip().casefold() or key == norm_cruise_key(cid):
            return True
    return False


def likely_duplicate(record: dict, vessel_id: str | None, index: dict) -> str | None:
    """Skip a same-ship same-date row that is a likely or ambiguous duplicate.

    A different id and a clearly different title on those dates is kept.
    record uses cid, start, end, and abstract. index is keyed by
    (vessel id, start, end) to rows with cid and title.
    """
    if not vessel_id:
        return None
    hits = index.get((vessel_id, record["start"], record["end"])) or []
    if not hits:
        return None
    new_key = norm_cruise_key(record.get("cid") or "")
    for hit in hits:
        if new_key and new_key == norm_cruise_key(hit["cid"]):
            return "likely duplicate of " + hit["cid"]
    for hit in hits:
        if titles_near(record.get("abstract") or "", hit.get("title") or ""):
            return "likely duplicate of " + hit["cid"]
    for hit in hits:
        if title_is_only_an_id(hit.get("title") or "", hit["cid"], record.get("cid") or "") or title_is_only_an_id(
            record.get("abstract") or "", record.get("cid") or "", hit["cid"]
        ):
            return "likely duplicate of " + hit["cid"]
    return None


def cruise_date_index(entries: list) -> dict:
    """R2R rows keyed by vessel id and identical start and end."""
    index = {}
    for entry in entries:
        if not isinstance(entry, dict) or not is_r2r_entry(entry):
            continue
        asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
        vid = asset.get("id")
        start = str(entry.get("start") or "")[:10]
        end = str(entry.get("end") or "")[:10]
        cid = entry_cruise_id(entry)
        if not vid or not start or not end or not cid:
            continue
        key = (str(vid), start, end)
        rows = index.setdefault(key, [])
        if any(row["cid"] == cid for row in rows):
            continue
        rows.append({"cid": cid, "title": entry.get("title") or "", "id": entry.get("id")})
    return index


def entry_duplicate_record(entry: dict) -> dict:
    return {
        "cid": entry_cruise_id(entry) or "",
        "start": str(entry.get("start") or "")[:10],
        "end": str(entry.get("end") or "")[:10],
        "abstract": entry.get("title") or "",
    }


def drop_datacite_shadowed_by_r2r(entries: list) -> tuple[list, list]:
    """Drop a DataCite row when a live R2R row is the same cruise.

    Exact cruise id or DOI wins with no date requirement. The same ship and
    identical dates also drop a likely or ambiguous duplicate, including a
    cancelled future row. The R2R row is kept as published.
    """
    by_cid = {}
    by_doi = {}
    for entry in entries:
        if not isinstance(entry, dict) or not is_r2r_entry(entry):
            continue
        cid = entry_cruise_id(entry)
        doi = entry_doi(entry)
        if cid and cid not in by_cid:
            by_cid[cid] = entry.get("id")
        if doi and doi not in by_doi:
            by_doi[doi] = entry.get("id")
    date_index = cruise_date_index(entries)
    kept = []
    notes = []
    for entry in entries:
        if isinstance(entry, dict) and is_datacite_entry(entry):
            cid = entry_cruise_id(entry)
            doi = entry_doi(entry)
            kept_id = by_cid.get(cid) if cid else None
            reason = "same cruise id"
            if not kept_id and doi:
                kept_id = by_doi.get(doi)
                reason = "same doi"
            if not kept_id:
                asset = entry.get("asset") if isinstance(entry.get("asset"), dict) else {}
                reason = likely_duplicate(entry_duplicate_record(entry), asset.get("id"), date_index)
                if reason:
                    match_cid = reason.split(" of ", 1)[-1]
                    kept_id = next(
                        (row["id"] for rows in date_index.values() for row in rows if row["cid"] == match_cid),
                        None,
                    )
            if kept_id:
                notes.append({"kept": kept_id, "merged": entry.get("id"), "reason": reason})
                continue
        kept.append(entry)
    return kept, notes


def dedupe_merge(entries: list) -> tuple[list, list]:
    """Merge overlapping same-asset rows from different sources, else drop poorer copies.

    A DataCite row is omitted when an R2R row has the same cruise id or DOI,
    or the same ship and identical dates make it a likely or ambiguous
    duplicate. Two DataCite rows with different cruise ids stay separate even
    when the dates are the same. An R2R row and an MFP row still merge on
    date overlap.
    """
    entries, shadowed = drop_datacite_shadowed_by_r2r(entries)
    by_asset = defaultdict(list)
    for entry in entries:
        by_asset[asset_key(entry)].append(entry)
    groups = []
    for rows in by_asset.values():
        spans = [_span(e) for e in rows]
        used = set()
        for i, entry in enumerate(rows):
            if i in used:
                continue
            cluster = [entry]
            used.add(i)
            for j, other in enumerate(rows):
                if j in used:
                    continue
                if retained_removed_from_source(entry) or retained_removed_from_source(other):
                    continue
                if not kinds_can_merge(entry, other):
                    continue
                if (is_datacite_entry(entry) or is_datacite_entry(other)) and not same_cruise_identity(entry, other):
                    continue
                if _spans_overlap(spans[i], spans[j]):
                    cluster.append(other)
                    used.add(j)
            acc = cluster[0]
            notes = []
            for extra in cluster[1:]:
                notes.append({"kept": acc.get("id"), "merged": extra.get("id")})
                acc = merge_pair(acc, extra)
            acc["_merge_notes"] = notes
            groups.append(acc)
    merged_notes = list(shadowed)
    out = []
    for acc in groups:
        merged_notes.extend(acc.pop("_merge_notes", []))
        out.append(acc)
    out.sort(key=lambda e: (e.get("start") or "", e.get("id") or ""))
    return out, merged_notes


def extract_mfp_array(html: str) -> list:
    marker = "dataProvider.init"
    pos = html.find(marker)
    if pos < 0:
        pos = html.find("data: [")
    start = html.find("data: [", pos if pos >= 0 else 0)
    if start < 0:
        raise ValueError("MFP page has no embedded data array")
    i = html.find("[", start)
    depth = 0
    for j, ch in enumerate(html[i:], i):
        if ch == "[":
            depth += 1
        elif ch == "]":
            depth -= 1
            if depth == 0:
                return json.loads(html[i : j + 1])
    raise ValueError("MFP data array was not closed")


def ical_unfold(text: str) -> str:
    return re.sub(r"\r?\n[ \t]", "", text.replace("\r\n", "\n"))


def parse_vevents(ics: str) -> list:
    """Parse VEVENT blocks. DESCRIPTION is discarded and never returned."""
    text = ical_unfold(ics)
    events = []
    for block in re.findall(r"BEGIN:VEVENT\n(.*?)END:VEVENT", text, re.S):
        fields = {}
        for line in block.split("\n"):
            if not line or ":" not in line:
                continue
            key, val = line.split(":", 1)
            name = key.split(";", 1)[0].upper()
            if name == "DESCRIPTION":
                continue
            fields[name] = val.replace("\\n", " ").replace("\\,", ",").replace("\\;", ";")
        events.append(fields)
    return events


def ical_date(value: str, end: bool = False) -> tuple[str | None, str]:
    text = str(value or "").strip()
    if not text:
        return None, "date"
    if "T" in text:
        raw = text.replace("Z", "")
        if text.endswith("Z"):
            return raw + "Z", "datetime"
        return raw, "datetime"
    if re.fullmatch(r"\d{8}", text):
        d = date(int(text[:4]), int(text[4:6]), int(text[6:8]))
        if end:
            d = d - timedelta(days=1)
        return d.isoformat(), "date"
    return None, "date"


def parse_wcvp_summary(summary: str) -> dict:
    """Parse 'R-4: Langseth, K. Popendorf, SAN-SAN'. Never reads a description."""
    text = strip_contact(clean_text(summary, 240)) or ""
    out = {"van_token": None, "ship": None, "pi": None, "depart_raw": None, "arrive_raw": None, "kind": "deployment"}
    if re.search(r"\btransport\b", text, re.I):
        out["kind"] = "van_transport"
    if re.search(r"storage|remains on", text, re.I):
        out["kind"] = "van_storage"
    m = re.match(r"^(GP-?\d|R-?\d|C-?\d|CAL-?\d|NSF-GP(?:\s+Van)?)\s*[:\-]\s*(.*)$", text, re.I)
    rest = text
    if m:
        out["van_token"] = re.sub(r"\s+Van$", "", m.group(1), flags=re.I)
        rest = m.group(2).strip()
    else:
        m2 = re.search(r"\b(GP-?\d|R-?\d|C-?\d)\b", text, re.I)
        if m2:
            out["van_token"] = m2.group(1)
    parts = [p.strip() for p in rest.split(",") if p.strip()]
    port = None
    if parts:
        last = parts[-1]
        if re.search(r"[-/]", last) and len(last) <= 40:
            bits = re.split(r"\s*[-/]\s*", last)
            if len(bits) == 2 and all(re.fullmatch(r"[A-Za-z][A-Za-z0-9 .]{1,20}", b) for b in bits):
                out["depart_raw"], out["arrive_raw"] = bits[0], bits[1]
                port = last
                parts = parts[:-1]
        elif re.fullmatch(r"[A-Za-z]{3,8}", last):
            out["depart_raw"] = out["arrive_raw"] = last
            port = last
            parts = parts[:-1]
    if parts:
        out["ship"] = parts[0]
        if len(parts) > 1:
            out["pi"] = ", ".join(parts[1:])
    if not out["ship"] and rest and not port:
        out["ship"] = rest
    return out


def bbox_of(row: dict):
    try:
        west = float(row.get("longitude_min"))
        east = float(row.get("longitude_max"))
        south = float(row.get("latitude_min"))
        north = float(row.get("latitude_max"))
    except (TypeError, ValueError):
        return None
    return [west, south, east, north]


def year_of(entry: dict) -> str:
    start = str(entry.get("start") or "")
    if len(start) >= 4 and start[:4].isdigit():
        return start[:4]
    return "unknown"


def compact_entry(entry: dict) -> dict:
    """Keep schema fields; drop empty optional keys to limit page weight."""
    keep_empty = {"id", "entry_kind", "asset", "start", "end", "precision", "status", "source", "license_note"}
    out = {}
    for key, val in entry.items():
        if key in keep_empty or val not in (None, "", [], {}):
            out[key] = val
    return out


def entries_have_contact(entries: list) -> list:
    bad = []
    blob = json.dumps(entries)
    if PHONE_RE.search(blob):
        bad.append("phone")
    # calendar UIDs use @google.com; only flag non-id emails
    for e in entries:
        text = json.dumps({k: v for k, v in e.items() if k != "id"})
        if EMAIL_RE.search(text):
            bad.append("email:" + e.get("id", "?"))
    return bad


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))
        print(("ok " if pred else "FAIL ") + name + ((" " + str(info)) if info and not pred else ""))

    ok("fold dash", fold_dashes("1997\u20132023") == "1997-2023")
    ics = (
        "BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART;VALUE=DATE:20260423\n"
        "DTEND;VALUE=DATE:20260607\nSUMMARY:R-4: Langseth\\, K. Popendorf\\, SAN-SAN\n"
        "DESCRIPTION:Call 541-555-0100 or ship@example.edu\nUID:abc@google.com\n"
        "END:VEVENT\nEND:VCALENDAR\n"
    )
    ev = parse_vevents(ics)
    ok("ical strips description", ev and "DESCRIPTION" not in ev[0] and "SUMMARY" in ev[0])
    parsed = parse_wcvp_summary(ev[0]["SUMMARY"])
    ok("wcvp summary", parsed["van_token"] == "R-4" and parsed["ship"] == "Langseth" and parsed["pi"] == "K. Popendorf" and parsed["depart_raw"] == "SAN")
    start, prec = ical_date(ev[0]["DTSTART"])
    end, _ = ical_date(ev[0]["DTEND"], end=True)
    ok("ical exclusive end", start == "2026-04-23" and end == "2026-06-06" and prec == "date")
    ok("no phone in parse", not PHONE_RE.search(json.dumps(parsed)))
    old = [
        make_entry(
            eid="a",
            kind="cruise",
            asset_type="ship",
            asset_id="MV-0001",
            name_as_published="Test",
            start="2027-01-01",
            end="2027-01-10",
            precision="date",
            source_url="https://example.org/a",
            source_type="mfp",
            retrieved="2026-12-06T00:00:00Z",
            ingest_method="html",
            license_note="x",
            status="confirmed",
        ),
        make_entry(
            eid="b",
            kind="cruise",
            asset_type="ship",
            asset_id="MV-0001",
            name_as_published="Test",
            start="2020-01-01",
            end="2020-01-10",
            precision="date",
            source_url="https://example.org/b",
            source_type="r2r",
            retrieved="2026-12-06T00:00:00Z",
            ingest_method="api",
            license_note="x",
            status="completed",
            title="Old",
        ),
    ]
    new = [
        deepcopy(old[1]),
        make_entry(
            eid="c",
            kind="cruise",
            asset_type="ship",
            asset_id="MV-0001",
            name_as_published="Test",
            start="2027-06-01",
            end="2027-06-10",
            precision="date",
            source_url="https://example.org/c",
            source_type="mfp",
            retrieved="2026-12-06T00:00:00Z",
            ingest_method="html",
            license_note="x",
            status="planned",
        ),
    ]
    new[0]["title"] = "Renamed"
    d = diff_entries(old, new, today=date(2026, 12, 6))
    ok("diff added", d["added"] == ["c"])
    ok("diff removed future", d["removed_future"] == ["a"])
    ok("diff changed title", d["changed"] and d["changed"][0]["fields"] == ["title"])
    kept = apply_removed_future(old, new, today=date(2026, 12, 6))
    cancelled = [e for e in kept if e["id"] == "a"]
    ok("future not deleted", cancelled and cancelled[0]["status"] == "cancelled" and cancelled[0].get("status_basis"))
    cheap = cheap_unchanged({"sha256": "abc", "etag": "1"}, {"sha256": "abc", "etag": "1"})
    ok("cheap match", cheap)
    ok("cheap miss", not cheap_unchanged({"sha256": "abc"}, {"sha256": "zzz", "etag": None, "last_modified": None}))
    a = make_entry(
        eid="r2r:1",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0112",
        name_as_published="Atlantis",
        start="2026-01-01",
        end="2026-01-20",
        precision="date",
        source_url="https://www.rvdata.us/search/cruise/1",
        source_type="r2r",
        retrieved="2026-12-06T00:00:00Z",
        ingest_method="api",
        license_note=R2R_LICENSE_NOTE,
        status="completed",
        r2r_cruise_id="AT1",
    )
    b = make_entry(
        eid="mfp:1",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0112",
        name_as_published="Atlantis",
        start="2026-01-05",
        end="2026-01-18",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-06T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="confirmed",
        funding={"agency": "NSF/OCE", "status": "Funded"},
        pi="Doe, Jane",
    )
    merged, notes = dedupe_merge([a, b])
    ok("dedupe merge one row", len(merged) == 1 and notes)
    ok("merge keeps r2r id and funding", merged[0].get("r2r_cruise_id") == "AT1" and (merged[0].get("funding") or {}).get("status") == "Funded")
    cruise_ports = make_entry(
        eid="mfp:unols:4261",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0110",
        name_as_published="Atlantic Explorer",
        start="2026-06-10",
        end="2026-07-22",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="planned",
        title="ICONIC 4 of 5",
        ports={
            "depart": {"id": None, "raw": "St. George's"},
            "arrive": {"id": None, "raw": "St. George's"},
            "via": [],
        },
    )
    shipyard_ports = make_entry(
        eid="mfp:unols:2026-07-20:MV-0110:shipyard",
        kind="shipyard",
        asset_type="ship",
        asset_id="MV-0110",
        name_as_published="Atlantic Explorer",
        start="2026-07-20",
        end="2026-07-20",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="planned",
        title="Shipyard",
        ports={
            "depart": {"id": "8500", "raw": "Charleston"},
            "arrive": {"id": "8500", "raw": "Charleston"},
            "via": [],
        },
    )
    mixed_kind, mixed_notes = dedupe_merge([cruise_ports, shipyard_ports])
    mixed_by_id = {e["id"]: e for e in mixed_kind}
    ok(
        "shipyard does not merge into an overlapping cruise",
        len(mixed_kind) == 2
        and not mixed_notes
        and mixed_by_id["mfp:unols:4261"]["ports"]["depart"]["id"] is None
        and mixed_by_id["mfp:unols:4261"]["ports"]["depart"]["raw"] == "St. George's"
        and mixed_by_id["mfp:unols:2026-07-20:MV-0110:shipyard"]["ports"]["depart"]["id"] == "8500",
    )
    filled_empty = merge_pair(
        make_entry(
            eid="kept-empty-port",
            kind="cruise",
            asset_type="ship",
            asset_id="MV-0110",
            name_as_published="Atlantic Explorer",
            start="2026-01-01",
            end="2026-01-10",
            precision="date",
            source_url="https://example.org/a",
            source_type="mfp",
            retrieved="2026-12-14T00:00:00Z",
            ingest_method="html",
            license_note=MFP_LICENSE_NOTE,
            status="planned",
            ports={"depart": {"id": None, "raw": None}, "arrive": {"id": None, "raw": None}, "via": []},
        ),
        shipyard_ports,
    )
    ok(
        "empty kept port copies incoming id and raw together",
        filled_empty["ports"]["depart"]["id"] == "8500"
        and filled_empty["ports"]["depart"]["raw"] == "Charleston",
    )
    mismatched = merge_pair(cruise_ports, shipyard_ports)
    ok(
        "incoming port id does not fill a different published name",
        mismatched["ports"]["depart"]["id"] is None
        and mismatched["ports"]["depart"]["raw"] == "St. George's"
        and mismatched["ports"]["arrive"]["id"] is None
        and mismatched["ports"]["arrive"]["raw"] == "St. George's",
    )
    same_name = merge_pair(
        cruise_ports,
        make_entry(
            eid="mfp:same-name-port",
            kind="cruise",
            asset_type="ship",
            asset_id="MV-0110",
            name_as_published="Atlantic Explorer",
            start="2026-06-12",
            end="2026-07-20",
            precision="date",
            source_url="https://example.org/b",
            source_type="r2r",
            retrieved="2026-12-14T00:00:00Z",
            ingest_method="api",
            license_note=R2R_LICENSE_NOTE,
            status="planned",
            ports={
                "depart": {"id": "1234", "raw": "St. George's"},
                "arrive": {"id": "1234", "raw": "St. George's"},
                "via": [],
            },
        ),
    )
    ok(
        "matching published names may fill a missing port id",
        same_name["ports"]["depart"]["id"] == "1234"
        and same_name["ports"]["depart"]["raw"] == "St. George's",
    )
    cancelled_overlap = make_entry(
        eid="mfp:old-transit",
        kind="transit",
        asset_type="ship",
        asset_id="MV-1063",
        name_as_published="Thompson",
        start="2027-04-19",
        end="2027-04-27",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="cancelled",
        title="Transit Cruise",
    )
    cancelled_overlap["status_basis"] = REMOVED_FROM_SOURCE_BASIS
    replacement = make_entry(
        eid="mfp:new-outreach",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-1063",
        name_as_published="Thompson",
        start="2027-04-19",
        end="2027-04-27",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="planned",
        title="Outreach",
    )
    kept_pair, pair_notes = dedupe_merge([cancelled_overlap, replacement])
    by_id = {e["id"]: e for e in kept_pair}
    ok(
        "removed-from-source cancelled stays separate from an overlapping replacement",
        len(kept_pair) == 2
        and not pair_notes
        and by_id["mfp:old-transit"]["status"] == "cancelled"
        and by_id["mfp:new-outreach"]["status"] == "planned"
        and not by_id["mfp:new-outreach"].get("status_basis"),
    )
    withdrawn = make_entry(
        eid="mfp:unols:6358",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0913",
        name_as_published="Sally Ride",
        start="2026-02-02",
        end="2026-09-13",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="cancelled",
        title="Calibrations",
    )
    r2r_overlap = make_entry(
        eid="r2r:SR2601",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0913",
        name_as_published="Sally Ride",
        start="2026-03-01",
        end="2026-03-10",
        precision="date",
        source_url="https://www.rvdata.us/search/cruise/SR2601",
        source_type="r2r",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="api",
        license_note=R2R_LICENSE_NOTE,
        status="completed",
        r2r_cruise_id="SR2601",
    )
    merged_w, notes_w = dedupe_merge([withdrawn, r2r_overlap])
    ok(
        "withdrawn cancelled without a removal note still merges",
        len(merged_w) == 1 and notes_w and merged_w[0].get("r2r_cruise_id") == "SR2601",
    )
    ok(
        "numeric MFP application id stays unqualified",
        mfp_row_id("unols", 7788, "Outreach", "2027-04-19", "MV-1063", "Thompson") == "mfp:unols:7788",
    )
    ok(
        "date fallback includes the vessel so two ships keep distinct ids",
        mfp_row_id("unols", None, None, "2026-12-12", "MV-0690", "RV Neil Armstrong", "maintenance")
        == "mfp:unols:2026-12-12:MV-0690:maintenance"
        and mfp_row_id("unols", None, None, "2026-12-12", "MV-0923", "RV Savannah", "standby")
        == "mfp:unols:2026-12-12:MV-0923:standby",
    )
    ok(
        "qualified unmatched token rewrites to the matched vessel id",
        rewrite_qualified_mfp_id(
            {
                "id": "mfp:unols:2027-03-16:rachel-carson:standby",
                "asset": {"id": "MV-0874", "name_as_published": "RV Rachel Carson"},
                "entry_kind": "standby",
            }
        )
        == "mfp:unols:2027-03-16:MV-0874:standby",
    )
    ok(
        "legacy date id is qualified from the stored asset",
        qualify_legacy_mfp_id(
            {
                "id": "mfp:unols:2027-01-01",
                "asset": {"id": "MV-0988", "name_as_published": "R/V Sikuliaq"},
                "entry_kind": "shipyard",
            }
        )
        == "mfp:unols:2027-01-01:MV-0988:shipyard",
    )
    st, fund = mfp_status("Pending", "2027-01-01", "2027-01-10", today=date(2026, 12, 6))
    ok("pending is planned", st == "planned" and fund["status"] == "Pending")
    st, fund = mfp_status("Funded", "2027-01-01", "2027-01-10", today=date(2026, 12, 6))
    ok("funded future confirmed", st == "confirmed" and fund["status"] == "Funded")
    st, fund = mfp_status("Funded", "2020-01-01", "2020-01-10", today=date(2026, 12, 6))
    ok("funded past completed", st == "completed")
    html = 'dataProvider.init({ data: [{"M":"Transit","N":"Go"}] });'
    # extract needs data: [
    html = "dataProvider.init({\n            data: [{\"M\":\"Transit\",\"N\":\"Go\"}]\n});"
    arr = extract_mfp_array(html)
    ok("mfp extract", arr and arr[0]["M"] == "Transit")
    ok("asset types documented", set(ASSET_TYPES) == {"ship", "platform", "van", "equipment", "aircraft"})
    pdf_sample = b"%PDF-1.7\n1 0 obj\n<</CreationDate(D:20260617100814)/ModDate(D:20260617100814)>>"
    dates = pdf_dates(pdf_sample)
    ok("pdf dates", dates.get("pdf_creationdate", "").startswith("2026-06-17") and dates.get("pdf_moddate", "").startswith("2026-06-17"))
    ok("pdf dates skip non pdf", pdf_dates(b"not a pdf") == {})
    nested = {
        "o": None,
        "p": None,
        "i": {"d": {"b": "3/17/2027", "c": "3/18/2027", "k": {"FlexLocation": {"Name": "RV Hugh R. Sharp"}}}},
        "M": "Standby Days",
    }
    ns, ne, np = mfp_start_end(nested)
    ok("mfp nested in-port dates", ns == "2027-03-17" and ne == "2027-03-18" and np == "date")
    assigned_row = {
        "C": [
            {"b": {"Name": "RV  Taani"}},
            {"b": {"Name": "RV Atlantis"}},
        ],
        "h": {
            "d": {"k": {"FlexLocation": {"Name": "RV Rachel Carson", "ShortName": "Rachel Carson"}}},
            "e": {"k": {"FlexLocation": {"Name": "RV Rachel Carson"}}},
        },
        "M": "At Sea for Science",
        "N": "Endeavour EXTEND",
    }
    ok(
        "assigned FlexLocation wins over requested ships",
        mfp_ship_names(assigned_row) == ["RV Rachel Carson"]
        and mfp_requested_ship_names(assigned_row)[0] == "RV Taani",
    )
    requested_only = {"C": [{"b": {"Name": "RV Savannah"}}], "M": "At Sea for Science", "N": "SEFIS"}
    ok("requested ship is used when none is assigned", mfp_ship_names(requested_only) == ["RV Savannah"])
    untitled_in_port = {
        "C": [{"b": {"Name": "RV Savannah"}}],
        "M": "In-port Science Day",
        "N": None,
        "i": {"d": {"b": "11/13/2026", "c": "11/13/2026", "k": {"FlexLocation": {"Name": "RV Savannah"}}}},
    }
    named_in_port = dict(untitled_in_port, N="In-port Science Day")
    named_leg = {
        "C": [{"b": {"Name": "RV Savannah"}}],
        "M": "Science",
        "N": "SEFIS",
        "h": {"d": {"k": {"FlexLocation": {"Name": "RV Savannah"}}}},
    }
    untitled_cruise = {"C": [{"b": {"Name": "RV Savannah"}}], "M": "At Sea for Science", "N": None}
    ok("untitled in-port science day is skipped", mfp_skip_untitled_in_port(untitled_in_port))
    ok("named in-port science day is kept", not mfp_skip_untitled_in_port(named_in_port))
    ok("named science leg is kept", not mfp_skip_untitled_in_port(named_leg))
    ok("untitled at-sea cruise is not treated as an in-port day", not mfp_skip_untitled_in_port(untitled_cruise))
    ok("unambiguous mdy parses alone", parse_mfp_date("3/17/2027") == "2027-03-17")
    ok("unambiguous dmy parses alone", parse_mfp_date("31/01/2027") == "2027-01-31")
    ok("ambiguous date is not guessed", parse_mfp_date("02/03/2027") is None)
    ok("proved dmy locale", parse_mfp_date("02/03/2027", locale="dmy") == "2027-03-02")
    ok("proved mdy locale", parse_mfp_date("02/03/2027", locale="mdy") == "2027-02-03")
    ok("month only has no day", is_mfp_month_only("March 2027") and parse_mfp_date("2027-03") is None)
    dmy_rows = [{"o": None, "h": {"d": {"b": "31/01/2027", "c": "02/03/2027"}}}]
    ok("instance locale from one proof", detect_mfp_locale(dmy_rows) == "dmy")
    mixed_rows = [{"h": {"d": {"b": "31/01/2027"}}}, {"h": {"d": {"b": "01/31/2027"}}}]
    ok("mixed locale is not guessed", detect_mfp_locale(mixed_rows) is None)
    nested_slash = {"o": None, "p": None, "h": {"d": {"b": "22/01/2027"}, "e": {"c": "28/01/2027"}}}
    recovered = mfp_row_dates(nested_slash, locale="dmy")
    ok(
        "nested slash date recovered",
        recovered["start"] == "2027-01-22" and recovered["end"] == "2027-01-28" and str(recovered["origin"]).startswith("nested"),
    )
    sentinel = {"o": "01/01/0001", "h": {"d": {"b": "01/01/0001"}, "e": {"b": "15/06/2027", "c": "20/06/2027"}}}
    skipped = mfp_row_dates(sentinel, locale="dmy")
    ok("sentinel date skipped", skipped["start"] == "2027-06-15" and skipped["end"] == "2027-06-20")
    month_row = mfp_row_dates({"o": "March 2027", "p": "April 2027"}, locale="dmy")
    ok("month only is an issue", month_row["start"] is None and month_row["issue"] == "month_only")
    ambiguous_row = mfp_row_dates({"o": "02/03/2027", "p": "04/03/2027"}, locale=None)
    ok("ambiguous row is an issue", ambiguous_row["start"] is None and ambiguous_row["issue"] == "ambiguous_date")
    iso_row = mfp_row_dates({"o": "2027-08-01", "p": "2027-08-10", "h": {"d": {"b": "01/08/2027", "c": "10/08/2027"}}}, locale="dmy")
    ok("iso date preferred", iso_row["start"] == "2027-08-01" and iso_row["origin"] == "iso")
    voyage = mfp_voyage_dates(
        {"o": "2027-08-01T00:00:00Z", "p": "2027-08-31T00:00:00Z", "h": {"d": {"l": "2027-08-05T12:00:00Z", "b": "01/08/2027"}, "e": {"c": "12/08/2027"}}},
        locale="dmy",
    )
    ok(
        "voyage date wins over the request window",
        voyage["start"] == "2027-08-05T12:00:00Z" and voyage["end"] == "2027-08-12" and voyage["issue"] is None
        and voyage["request_window"] == {"start": "2027-08-01T00:00:00Z", "end": "2027-08-31T00:00:00Z"},
    )
    month_voyage = mfp_voyage_dates({"o": "2027-03-01", "p": "2027-03-31", "h": {"d": {"b": "March 2027"}, "e": {"c": "March 2027"}}}, locale="dmy")
    ok("month only voyage is not given a day", month_voyage["start"] is None and month_voyage["issue"] == "month_only" and month_voyage["request_window"]["start"] == "2027-03-01")
    missing_voyage = mfp_voyage_dates({"o": "2027-04-01", "p": "2027-04-20"}, locale="dmy")
    ok("missing voyage date is not filled from the request window", missing_voyage["start"] is None and missing_voyage["issue"] == "missing_voyage_date")
    chief = chief_record("Ada Lovelace ada@example.edu 555-010-1234", "Institute of Example")
    ok("chief drops contact", chief == {"name": "Ada Lovelace", "institution": "Institute of Example"})
    ok("chief omitted when empty", chief_record("555-010-1234", "Somewhere") is None)
    us_like = make_entry(
        eid="mfp:unols:1",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0001",
        name_as_published="Atlantis",
        start="2027-03-17",
        end="2027-03-18",
        precision="date",
        source_url="https://www.mfp.us/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-08T00:00:00Z",
        ingest_method="html",
        license_note=MFP_LICENSE_NOTE,
        status="planned",
        title="A cruise",
        pi="Doe, Jane",
    )
    ok("us row without translation stays valid", validate_optional_schedule(us_like) == [])
    translated = make_entry(
        eid="mfp:eu:1",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0344",
        name_as_published="G.O. Sars",
        start="2027-01-22",
        end="2027-01-28",
        precision="date",
        source_url="https://mi.marinefacilitiesplanning.com/programme/gridtimeline",
        source_type="mfp",
        retrieved="2026-12-08T00:00:00Z",
        ingest_method="html",
        license_note="No reuse terms stated by Institute of Marine Research; source credited with link",
        status="planned",
        scheduler_id="no.imr",
        title="Vintertoktet",
        title_en="The winter survey",
        confidence="machine",
        translation={"method": "machine", "lang": "no", "reviewed": False},
        chief_scientist=chief,
        source_sha256="a" * 64,
    )
    ok("optional translation validates", validate_optional_schedule(translated) == [] and translated["title"] == "Vintertoktet")
    bad = dict(translated)
    bad["translation"] = {"method": "guess", "lang": "norwegian", "reviewed": "no"}
    ok("bad translation fails", bool(validate_optional_schedule(bad)))
    kept_v, report_v = retain_missing_planned(
        [dict(translated, id="mfp:eu:gone", status="planned")],
        [],
    )
    ok(
        "vanished planned stays tentative",
        kept_v and kept_v[0]["status"] == "tentative" and kept_v[0]["status"] != "cancelled" and report_v and report_v[0]["id"] == "mfp:eu:gone",
    )
    ok(
        "cheap last-modified plus bytes",
        cheap_unchanged(
            {"last_modified": "Wed, 01 Jan 2020 00:00:00 GMT", "bytes": 12, "sha256": "no", "etag": None},
            {"last_modified": "Wed, 01 Jan 2020 00:00:00 GMT", "bytes": 12, "sha256": "zz", "etag": None},
        ),
    )

    def dc_row(eid, cid, doi, title="LISTEN"):
        return make_entry(
            eid=eid,
            kind="cruise",
            asset_type="ship",
            asset_id="MV-0789",
            name_as_published="RV Pelican",
            start="2025-06-14",
            end="2025-07-06",
            precision="date",
            source_url="https://doi.org/" + doi,
            source_type="datacite",
            retrieved="2026-12-14T00:00:00Z",
            ingest_method="api",
            license_note=R2R_LICENSE_NOTE,
            status="completed",
            r2r_cruise_id=cid,
            title=title,
        )

    live = make_entry(
        eid="r2r:PE26-00",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0789",
        name_as_published="RV Pelican",
        start="2025-06-14",
        end="2025-07-06",
        precision="date",
        source_url="https://www.rvdata.us/search/cruise/PE26-00",
        source_type="r2r",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="api",
        license_note=R2R_LICENSE_NOTE,
        status="completed",
        r2r_cruise_id="PE26-00",
        project="10.7284/910992",
        title="LISTEN GoMex survey of the shelf break waters",
        ports={"depart": {"id": None, "raw": "Cocodrie"}, "arrive": {"id": None, "raw": "Cocodrie"}, "via": []},
    )
    kept_dc, dc_notes = dedupe_merge(
        [
            live,
            dc_row("datacite:10.7284/910992", "PE26-00", "10.7284/910992"),
            dc_row("datacite:10.7284/910928", "PE25-28", "10.7284/910928", title="A separate cruise on these dates"),
        ]
    )
    kept_ids = {e["id"] for e in kept_dc}
    by_kept = {e["id"]: e for e in kept_dc}
    ok(
        "datacite duplicate drops and the sibling cruise stays",
        kept_ids == {"r2r:PE26-00", "datacite:10.7284/910928"}
        and any(n.get("merged") == "datacite:10.7284/910992" and n.get("kept") == "r2r:PE26-00" for n in dc_notes),
        sorted(kept_ids),
    )
    live_kept = by_kept["r2r:PE26-00"]
    ok(
        "r2r row is not rewritten when datacite overlaps it",
        live_kept["source"]["url"].endswith("/PE26-00") and (live_kept.get("ports") or {}).get("depart", {}).get("raw") == "Cocodrie",
    )
    variant = make_entry(
        eid="datacite:10.7284/910225",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0112",
        name_as_published="RV Atlantis",
        start="2027-06-01",
        end="2027-06-10",
        precision="date",
        source_url="https://doi.org/10.7284/910225",
        source_type="datacite",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="api",
        license_note=R2R_LICENSE_NOTE,
        status="cancelled",
        status_basis=REMOVED_FROM_SOURCE_BASIS,
        r2r_cruise_id="TN-427",
        title="Sr. Thesis Cruise UW",
    )
    twin = make_entry(
        eid="r2r:TN427",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0112",
        name_as_published="RV Thomas G. Thompson",
        start="2027-06-01",
        end="2027-06-10",
        precision="date",
        source_url="https://www.rvdata.us/search/cruise/TN427",
        source_type="r2r",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="api",
        license_note=R2R_LICENSE_NOTE,
        status="confirmed",
        r2r_cruise_id="TN427",
        project="10.7284/910382",
        title="Sr. Thesis Cruise UW",
    )
    kept_var, notes_var = dedupe_merge([variant, twin])
    ok(
        "builder drops a cancelled id variant beside its R2R twin",
        {e["id"] for e in kept_var} == {"r2r:TN427"}
        and any(n.get("merged") == "datacite:10.7284/910225" and n.get("reason") == "likely duplicate of TN427" for n in notes_var),
        [n.get("reason") for n in notes_var],
    )
    other_leg = make_entry(
        eid="datacite:10.7284/909442",
        kind="cruise",
        asset_type="ship",
        asset_id="MV-0112",
        name_as_published="RV Atlantis",
        start="2027-07-01",
        end="2027-07-08",
        precision="date",
        source_url="https://doi.org/10.7284/909442",
        source_type="datacite",
        retrieved="2026-12-14T00:00:00Z",
        ingest_method="api",
        license_note=R2R_LICENSE_NOTE,
        status="confirmed",
        r2r_cruise_id="TN391B",
        title="seep larval dispersa",
    )
    kept_leg, _notes_leg = dedupe_merge([twin, other_leg])
    ok(
        "builder keeps a different-date leg beside an R2R cruise",
        {e["id"] for e in kept_leg} == {"r2r:TN427", "datacite:10.7284/909442"},
    )
    fails = [n for n, p, _ in checks if not p]
    if fails:
        print("SELF-TEST FAILED: " + ", ".join(fails))
        return EXIT_ERROR
    print("self-test ok")
    print("SELF-TEST OK")
    return 0


def add_common_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--offline", metavar="DIR", help="read cached source files from DIR")
    parser.add_argument("--check", action="store_true", help="fetch and diff; do not write site data")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--root", default=str(ROOT), help=argparse.SUPPRESS)


if __name__ == "__main__":
    raise SystemExit(self_test())
