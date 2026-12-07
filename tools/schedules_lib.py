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

R2R_LICENSE_NOTE = "license not stated by R2R; source credited"
MFP_LICENSE_NOTE = "No reuse terms are stated by Marine Facilities Planning; source credited with link."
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


def parse_mfp_date(value) -> str | None:
    """Return ISO date or datetime, or None. Drops 1/1/0001 and blank."""
    if value is None:
        return None
    text = str(value).strip()
    if not text or text.startswith("1/1/0001") or text.startswith("0001-"):
        return None
    if ISO_DT.match(text):
        return text.replace("Z", "") + ("Z" if text.endswith("Z") or "T" in text else "")
    if ISO_DATE.match(text):
        return text
    m = re.fullmatch(r"(\d{1,2})/(\d{1,2})/(\d{4})", text)
    if not m:
        return None
    month, day, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
    if year < 1900:
        return None
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def normalize_dt(value) -> tuple[str | None, str]:
    """Return (iso start/end, precision)."""
    raw = str(value or "").strip()
    if ISO_DT.match(raw):
        if raw.endswith("Z") or re.search(r"[+-]\d{2}:\d{2}$", raw):
            return raw, "datetime"
        return raw + "Z", "datetime"
    if ISO_DATE.match(raw):
        return raw, "date"
    parsed = parse_mfp_date(raw)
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
        "headers": hdrs,
        "sha256": sha256_bytes(body),
        "etag": etag.strip('"') if etag else None,
        "last_modified": last_modified,
        "bytes": len(body),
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
    note = basis or (
        "Removed from the source schedule; kept as cancelled rather than deleted."
    )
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
    if cheap:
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


def mfp_ship_names(row: dict) -> list:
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
    cruise = row.get("h") or {}
    if isinstance(cruise, dict):
        for key in ("d", "e"):
            block = cruise.get(key) or {}
            if not isinstance(block, dict):
                continue
            fl = ((block.get("k") or {}).get("FlexLocation") or {})
            if isinstance(fl, dict):
                names.append(fl.get("Name") or fl.get("ShortName"))
    nested = mfp_nested_event(row)
    fl = ((nested.get("k") or {}).get("FlexLocation") or {})
    if isinstance(fl, dict):
        names.append(fl.get("Name") or fl.get("ShortName"))
    out = []
    seen = set()
    for name in names:
        text = clean_text(name, 160)
        if text and text.lower() not in seen:
            seen.add(text.lower())
            out.append(text)
    return out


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


def mfp_start_end(row: dict) -> tuple[str | None, str | None, str]:
    nested = mfp_nested_event(row)
    start = None
    end = None
    prec = "date"
    for value in (row.get("o"), nested.get("l"), nested.get("b")):
        got, p = normalize_dt(value)
        if got:
            start, prec = got, p
            break
    for value in (row.get("p"), nested.get("ll"), nested.get("c"), nested.get("d")):
        got, p = normalize_dt(value)
        if got:
            end = got
            if p == "datetime":
                prec = "datetime"
            break
    return start, end, prec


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
        "project",
        "funding",
        "chief_scientist",
        "pi",
        "parent_entry_id",
        "ship_id",
        "status_basis",
    ):
        if key in extra:
            entry[key] = extra[key]
    return entry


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
        if not (ports.get(side) or {}).get("raw") and (bports.get(side) or {}).get("raw"):
            ports[side] = deepcopy(bports[side])
        elif not (ports.get(side) or {}).get("id") and (bports.get(side) or {}).get("id"):
            ports[side]["id"] = bports[side]["id"]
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


def dedupe_merge(entries: list) -> tuple[list, list]:
    """Merge overlapping same-asset rows from different sources, else drop poorer copies."""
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
    merged_notes = []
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
    ok(
        "cheap last-modified plus bytes",
        cheap_unchanged(
            {"last_modified": "Wed, 01 Jan 2020 00:00:00 GMT", "bytes": 12, "sha256": "no", "etag": None},
            {"last_modified": "Wed, 01 Jan 2020 00:00:00 GMT", "bytes": 12, "sha256": "zz", "etag": None},
        ),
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
