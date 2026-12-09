#!/usr/bin/env python3
"""Import JASADCP shipboard ADCP cruise tracks (UH Sea Level Center, 1985 to 2020).

Reads the public inventory and {SAC}/{SAC}.cru navigation files, simplifies
each cruise with Douglas-Peucker at 0.005 degrees (same tolerance as the R2R
track files), and writes per-year files under data/jasadcp_tracks/. Existing
R2R track files and data/track_index.json are not modified.

A cruise is not imported when the same ship already has an R2R track whose
dates overlap within 2 days. That skip does not remove an explicit tie.

Explicit ties (data/jasadcp_tracks/ties.json) come only from:
  * data/adcp_cruises.json, when a record has both sac_ids and r2r_url
  * the inventory CRUISE id, when it matches an R2R cruise id on the same ship

Same ship and dates within 7 days, without one of those ties, is written to
data/review/jasadcp_r2r_near.json and is not linked on the site.

Usage:
  python3 tools/import_jasadcp_tracks.py
  python3 tools/import_jasadcp_tracks.py --self-test
"""

from __future__ import annotations

import argparse
import gzip
import json
import math
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT_DIR = ROOT / "data" / "jasadcp_tracks"
REVIEW_PATH = ROOT / "data" / "review" / "jasadcp_r2r_near.json"
ADCP_PATH = ROOT / "data" / "adcp_cruises.json"
VESSEL_PATH = ROOT / "data" / "vessels.json"
R2R_CRUISE_DIR = ROOT / "data" / "r2r" / "cruises"
TRACK_INDEX = ROOT / "data" / "track_index.json"

INVENTORY_URL = "https://uhslc.soest.hawaii.edu/sadcp/INVNTORY/total.html"
CRU_URL = "https://uhslc.soest.hawaii.edu/sadcp/DATABASE/{sac}/{sac}.cru"
PAGE_URL = "https://uhslc.soest.hawaii.edu/sadcp/DATABASE/{sac}.html"
R2R_CRUISE_PAGE = "https://www.rvdata.us/search/cruise/{cid}"
COLLECTION_DOI = "10.25921/g961-ya97"
TOLERANCE_DEG = 0.005
OVERLAP_DAYS = 2
REVIEW_DAYS = 7
UA = "researchvessels.org jasadcp-track-import/1.0 (+https://researchvessels.org/)"
LICENSE_NOTE = (
    "Some of the data in this dataset has been dedicated to the public domain "
    "under the Creative Commons CC0 1.0 Universal (CC0 1.0) Public Domain Dedication."
)
SOURCE = "JASADCP"
BASIS_ADCP = "adcp_cruises.json:r2r_url"
BASIS_CRUISE = "jasadcp_inventory:CRUISE"

SONAR_RE = re.compile(r"^[A-Za-z]{2,4}\d{2,4}[A-Za-z]{0,4}$")
LEG_RE = re.compile(r"_leg\d+$")
ID_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9_.+/-]{0,40}$")
SAC_RE = re.compile(r"^\d{4,8}$")
TR_RE = re.compile(r"<TR>(.*?)</TR>", re.I | re.S)
TD_RE = re.compile(r"<TD>(.*?)</TD>", re.I | re.S)
TAG_RE = re.compile(r"<[^>]+>")
CTRL_RE = re.compile(r"[\x00-\x1f]")
R2R_URL_RE = re.compile(
    r"^https://(?:www\.rvdata\.us/search/cruise|service\.rvdata\.us/data/cruise)/"
    r"([A-Za-z0-9%][A-Za-z0-9%_.+-]{0,120})(?:/|$)",
    re.I,
)
DATE_SPAN_RE = re.compile(r"^(\d{4}-\d{2}-\d{2}) to (\d{4}-\d{2}-\d{2})$")

# (vessel id, mapping). mapping is "name" or "uncertain".
# Year splits are (last year inclusive, vessel id) in ascending order.
NAME_MAP = {
    "WECOMA": ("MV-1134", "name"),
    "KILO MOANA": ("MV-0524", "name"),
    "LAURENCE M. GOULD": ("MV-0560", "name"),
    "N.B. PALMER": ("MV-0677", "name"),
    "POINT SUR": ("MV-0812", "name"),
    "KA`IMIKAI-O-KANALO": ("MV-0497", "name"),
    "RON BROWN": ("MV-0894", "name"),
    "FALKOR": ("MV-0311", "name"),
    "KNORR": ("MV-0527", "name"),
    "TOWNSEND CROMWELL": ("MV-1083", "name"),
    "ENDEAVOR": ("MV-0295", "name"),
    "MELVILLE": ("MV-0620", "name"),
    "OCEANUS": ("MV-0741", "name"),
    "REVELLE": ("MV-0893", "name"),
    "ROGER REVELLE": ("MV-0893", "name"),
    "NEW HORIZON": ("MV-0695", "name"),
    "MARION DUFRESNE": ("MV-0605", "name"),
    "MARION DUFRESNE II": ("MV-0605", "name"),
    "ATLANTIS": ("MV-0112", "name"),
    "DAVID STARR JORDAN": ("MV-0247", "name"),
    "FRANKLIN": ("MV-0334", "name"),
    "METEOR": ("MV-0622", "name"),
    "HI'IALAKAI": ("MV-0409", "name"),
    "SIKULIAQ": ("MV-0988", "name"),
    "POLARSTERN": ("MV-0822", "name"),
    "MIRAI": ("MV-0632", "name"),
    "USCGC HEALY": ("MV-0398", "name"),
    "CCGS HUDSON": ("MV-1502", "name"),
    "HUDSON": ("MV-1502", "name"),
    "PELICAN": ("MV-0789", "name"),
    "AURORA AUSTRALIS": ("MV-0118", "name"),
    "MARCUS G. LANGSETH": ("MV-0600", "name"),
    "ALPHA HELIX": ("MV-0052", "name"),
    "XIANG YANG HONG 14": ("MV-1153", "name"),
    "J.W. POWELL": ("MV-0449", "name"),
    "MCARTHUR": ("MV-0614", "name"),
    "SEWARD JOHNSON": ("MV-0960", "name"),
    "L'ATALANTE": ("MV-0544", "name"),
    "ALBATROSS IV": ("MV-0037", "name"),
    "ATLANTIC EXPLORER": ("MV-0110", "name"),
    "XIANG YANG HONG 5": ("MV-1155", "name"),
    "JOHN V. VICKERS": ("MV-0477", "name"),
    "OSCAR ELTON SETTE": ("MV-0764", "name"),
    "THOMAS WASHINGTON": ("MV-1065", "name"),
    "SHI YAN 3": ("MV-1302", "name"),
    "KEXUE": ("MV-1296", "name"),
    "JOHN P. TULLY": ("MV-0476", "name"),
    "JAMES CLARK ROSS": ("MV-0456", "name"),
    "EDWIN A. LINK": ("MV-0285", "name"),
    "GYRE": ("MV-0384", "name"),
    "R.G. SPROUL": ("MV-0890", "name"),
    "NANCY FOSTER": ("MV-0673", "name"),
    "NEIL ARMSTRONG": ("MV-0690", "name"),
    "POSEIDON": ("MV-0824", "name"),
    "MILLER FREEMAN": ("MV-0629", "name"),
    "MAURICE EWING": ("MV-0611", "name"),
    "COLUMBUS ISELIN": ("MV-0225", "name"),
    "SUROIT": ("MV-0562", "name"),
    "ALGOA": ("MV-0043", "name"),
    "HUGH R. SHARP": ("MV-0423", "name"),
    "BLUE HERON": ("MV-0152", "name"),
    "F.G. WALTON SMITH": ("MV-0309", "name"),
    "MALCOMB BALDRIGE": ("MV-0594", "name"),
    # Doug confirmed these four on 2026-12-09. They use the normal year files.
    "MOANA WAVE": ("MV-0051", "confirmed"),
    "DISCOVERER": ("MV-1181", "confirmed"),
    "KA'IMIMOANA": ("MV-0734", "confirmed"),
    "CHARLES DARWIN": ("MV-0729", "confirmed"),
}
CONFIRMED_ON = "2026-12-09"
CONFIRMED_BY = "Doug"
YEAR_SPLIT = {
    # RRS Discovery through 2012 is MV-0263. The 2013 ship is MV-1424.
    "RRS DISCOVERY": ((2012, "MV-0263"), (9999, "MV-1424")),
    # Sonne through 2014 is MV-1003. The later ship is MV-1004.
    "SONNE": ((2014, "MV-1003"), (9999, "MV-1004")),
}
UNRESOLVED = {
    "KAIYO (49XK)",
    "THOMPSON,THOMAS G.",
    "THOMAS G. THOMPSON",
}
UNMAPPED = {
    "LE NOROIT",
    "FIRST JUPITER",
    "M.V. OLEANDER (COM",
    "MS NORRONA (RO-RO/",
}
NAME_TOKEN = {
    "MV-1134": "wecoma", "MV-0524": "kilo moana", "MV-0560": "gould",
    "MV-0677": "palmer", "MV-0812": "point sur", "MV-0497": "kanaloa",
    "MV-0894": "brown", "MV-0311": "falkor", "MV-0527": "knorr",
    "MV-1083": "cromwell", "MV-0295": "endeavor", "MV-0620": "melville",
    "MV-0741": "oceanus", "MV-0893": "revelle", "MV-0695": "horizon",
    "MV-0605": "dufresne", "MV-0112": "atlantis", "MV-0247": "jordan",
    "MV-0334": "franklin", "MV-0622": "meteor", "MV-0409": "ialakai",
    "MV-0988": "sikuliaq", "MV-0263": "discovery", "MV-1424": "discovery",
    "MV-0822": "polarstern", "MV-0632": "mirai", "MV-0398": "healy",
    "MV-1502": "hudson", "MV-0789": "pelican", "MV-0118": "aurora",
    "MV-0600": "langseth", "MV-0052": "alpha helix", "MV-1153": "xiang",
    "MV-0449": "powell", "MV-0614": "mcarthur", "MV-0960": "seward",
    "MV-0544": "atalante", "MV-1003": "sonne", "MV-1004": "sonne",
    "MV-0037": "albatross", "MV-0110": "atlantic explorer", "MV-1155": "xiang",
    "MV-0477": "vickers", "MV-0764": "sette", "MV-1065": "washington",
    "MV-1302": "shi yan", "MV-1296": "xue", "MV-0476": "tully",
    "MV-0456": "ross", "MV-0285": "link", "MV-0384": "gyre",
    "MV-0890": "sproul", "MV-0673": "foster", "MV-0690": "armstrong",
    "MV-0824": "poseidon", "MV-0629": "freeman", "MV-0611": "ewing",
    "MV-0225": "iselin", "MV-0562": "suroit", "MV-0043": "algoa",
    "MV-0423": "sharp", "MV-0152": "heron", "MV-0309": "walton",
    "MV-0594": "baldrige", "MV-0051": "alpha", "MV-1181": "discoverer",
    "MV-0734": "titan", "MV-0729": "researcher",
}


def cell_text(raw: str) -> str:
    text = TAG_RE.sub(" ", raw)
    text = CTRL_RE.sub(" ", text)
    return re.sub(r"\s+", " ", text).strip()


def split_inventory_cruise(raw: str) -> tuple[str, str]:
    text = re.sub(r"\s+", " ", raw).strip()
    if not text:
        return "", ""
    if ":" in text:
        left, right = text.split(":", 1)
        tok = right.strip().split(" ", 1)[0].rstrip(",")
        if SONAR_RE.fullmatch(tok):
            return left.strip(), tok.upper()
    return text.split(" ", 1)[0].strip(), ""


def norm_cruise_id(raw: str) -> str:
    s = CTRL_RE.sub("", str(raw or "")).strip().casefold()
    if ":" in s:
        left, right = s.split(":", 1)
        tok = right.strip().split(" ", 1)[0].rstrip(",")
        if SONAR_RE.fullmatch(tok):
            s = left.strip()
    return LEG_RE.sub("", s)


def parse_ymd(text: str) -> date | None:
    text = (text or "").strip().replace("/", "-")
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
        return None
    try:
        return datetime.strptime(text, "%Y-%m-%d").date()
    except ValueError:
        return None


def gap_days(a0: date, a1: date, b0: date, b1: date) -> int:
    """Days between two closed intervals. 0 when they overlap or touch."""
    if a1 < b0:
        return (b0 - a1).days
    if b1 < a0:
        return (a0 - b1).days
    return 0


def dist(p, a, b) -> float:
    dx, dy = b[0] - a[0], b[1] - a[1]
    den = dx * dx + dy * dy
    if den == 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / den
    if t < 0:
        return math.hypot(p[0] - a[0], p[1] - a[1])
    if t > 1:
        return math.hypot(p[0] - b[0], p[1] - b[1])
    return math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy))


def douglas(pts, eps: float):
    n = len(pts)
    if n <= 2:
        return list(pts)
    keep = [False] * n
    keep[0] = keep[-1] = True
    stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j <= i + 1:
            continue
        a, b = pts[i], pts[j]
        best, best_d = i, -1.0
        for k in range(i + 1, j):
            d = dist(pts[k], a, b)
            if d > best_d:
                best, best_d = k, d
        if best_d > eps:
            keep[best] = True
            stack.append((i, best))
            stack.append((best, j))
    return [pts[k] for k in range(n) if keep[k]]


def normalize_lon(lon: float) -> float:
    while lon > 180:
        lon -= 360
    while lon < -180:
        lon += 360
    return lon


def parse_cru(text: str) -> list[list[list[float]]]:
    """Return line parts as [lon, lat] after lon wrap, day sort, and antimeridian splits."""
    rows = []
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split()
        if len(parts) < 2:
            continue
        try:
            lon = normalize_lon(float(parts[0]))
            lat = float(parts[1])
            day = float(parts[2]) if len(parts) > 2 else float(len(rows))
        except ValueError:
            continue
        if not (-90 <= lat <= 90 and -180 <= lon <= 180):
            continue
        rows.append((day, lon, lat))
    if len(rows) < 2:
        return []
    rows.sort(key=lambda r: r[0])
    ordered = []
    shift = 0.0
    prev = None
    for day, lon, lat in rows:
        stamped = day + shift
        if prev is not None and stamped < prev - 180:
            shift += 365
            stamped = day + shift
        prev = stamped
        ordered.append((stamped, lon, lat))
    ordered.sort(key=lambda r: r[0])
    lines: list[list[list[float]]] = []
    cur: list[list[float]] = []
    for _, lon, lat in ordered:
        if cur and abs(lon - cur[-1][0]) > 180:
            if len(cur) >= 2:
                lines.append(cur)
            cur = [[lon, lat]]
        else:
            cur.append([lon, lat])
    if len(cur) >= 2:
        lines.append(cur)
    return lines


def simplify_lines(lines, eps: float = TOLERANCE_DEG) -> list[list[list[float]]]:
    out = []
    for line in lines:
        simple = douglas(line, eps)
        rounded = []
        for lon, lat in simple:
            pt = [round(lon, 4), round(lat, 4)]
            if not rounded or pt != rounded[-1]:
                rounded.append(pt)
        if len(rounded) >= 2:
            out.append(rounded)
    return out


def map_platform(platform: str, year: int) -> tuple[str, str] | None:
    """Return (vessel id, mapping) or None when the platform is left out."""
    if platform in YEAR_SPLIT:
        for last, vid in YEAR_SPLIT[platform]:
            if year <= last:
                return vid, "name"
        return None
    return NAME_MAP.get(platform)


def r2r_cruise_id_from_url(url: str) -> str:
    m = R2R_URL_RE.match((url or "").strip())
    if not m:
        return ""
    return urllib.parse.unquote(m.group(1))


def cruise_page(cid: str) -> str:
    return R2R_CRUISE_PAGE.format(cid=urllib.parse.quote(cid, safe=""))


class RateLimiter:
    def __init__(self, per_sec: float):
        self.gap = 1.0 / per_sec
        self.lock = threading.Lock()
        self.next_t = 0.0

    def wait(self):
        with self.lock:
            now = time.monotonic()
            delay = self.next_t - now
            if delay < 0:
                delay = 0.0
                self.next_t = now + self.gap
            else:
                self.next_t += self.gap
        if delay:
            time.sleep(delay)


def fetch_bytes(url: str, timeout: int = 60) -> tuple[int, bytes]:
    req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "*/*"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        return err.code, b""


def download_one(sac: str, cache: Path, limiter: RateLimiter, refresh: bool) -> tuple[str, str, int]:
    """Return (sac, status, nbytes). status is '200', '404', 'empty', or 'error'."""
    body_path = cache / "cru" / f"{sac}.cru"
    meta_path = cache / "meta" / f"{sac}.txt"
    if not refresh and meta_path.exists():
        meta = meta_path.read_text().strip().split()
        kind = meta[0] if meta else "error"
        if kind == "200" and body_path.exists() and body_path.stat().st_size > 0:
            return sac, "200", body_path.stat().st_size
        if kind in ("404", "empty"):
            return sac, kind, 0
    url = CRU_URL.format(sac=sac)
    status, body = 0, b""
    last = "error"
    for attempt in range(4):
        limiter.wait()
        try:
            status, body = fetch_bytes(url)
        except (urllib.error.URLError, TimeoutError, OSError):
            last = "error"
            time.sleep(2 ** attempt)
            continue
        if status == 200:
            if not body.strip():
                last = "empty"
            else:
                last = "200"
            break
        if status == 404:
            last = "404"
            break
        last = "error"
        time.sleep(2 ** attempt)
    meta_path.parent.mkdir(parents=True, exist_ok=True)
    body_path.parent.mkdir(parents=True, exist_ok=True)
    if last == "200":
        body_path.write_bytes(body)
        meta_path.write_text(f"200 {len(body)}\n")
        return sac, "200", len(body)
    if body_path.exists():
        body_path.unlink()
    meta_path.write_text(last + "\n")
    return sac, last, 0


def load_inventory(cache: Path, refresh: bool) -> str:
    path = cache / "total.html"
    if path.exists() and not refresh:
        return path.read_text(encoding="utf-8", errors="replace")
    path.parent.mkdir(parents=True, exist_ok=True)
    status, body = fetch_bytes(INVENTORY_URL, timeout=180)
    if status != 200 or not body:
        raise SystemExit(f"inventory fetch failed: HTTP {status}")
    path.write_bytes(body)
    return body.decode("utf-8", errors="replace")


def parse_inventory_rows(html: str) -> list[dict]:
    rows = []
    for tr in TR_RE.findall(html):
        tds = TD_RE.findall(tr)
        if len(tds) < 7:
            continue
        sac = cell_text(tds[0])
        if not SAC_RE.fullmatch(sac):
            continue
        platform = cell_text(tds[1])
        start = parse_ymd(cell_text(tds[2]))
        end = parse_ymd(cell_text(tds[3]))
        cruise, sonar = split_inventory_cruise(cell_text(tds[6]))
        rows.append({
            "sac_id": sac,
            "platform": platform,
            "start": start,
            "end": end,
            "cruise": cruise,
            "sonar": sonar,
        })
    return rows


def load_vessels() -> dict[str, str]:
    vessels = json.loads(VESSEL_PATH.read_text())
    names = {v["id"]: v.get("name") or v["id"] for v in vessels}
    missing = []
    for vid, token in NAME_TOKEN.items():
        name = names.get(vid)
        if not name or token not in name.casefold():
            missing.append(f"{vid} {name!r} missing {token!r}")
    if missing:
        raise SystemExit("vessel map does not match data/vessels.json:\n" + "\n".join(missing))
    return names


def load_r2r(names: dict[str, str]) -> dict[str, dict[str, dict]]:
    """vessel id -> norm cruise id -> record with catalog and track dates."""
    by = defaultdict(dict)

    def slot(vid: str, cid: str) -> dict:
        key = norm_cruise_id(cid)
        rec = by[vid].get(key)
        if rec is None:
            rec = {
                "cruise_id": cid,
                "norm": key,
                "dep": None,
                "arr": None,
                "track_dep": None,
                "track_arr": None,
                "catalog": False,
            }
            by[vid][key] = rec
        return rec

    for path in sorted(R2R_CRUISE_DIR.glob("MV-*.json")):
        doc = json.loads(path.read_text())
        vid = doc.get("id") or path.stem
        if vid not in names:
            continue
        cols = doc.get("columns") or []
        try:
            i_id, i_dep, i_arr = cols.index("id"), cols.index("dep"), cols.index("arr")
        except ValueError:
            continue
        for row in doc.get("cruises") or doc.get("rows") or []:
            if not isinstance(row, list) or len(row) <= max(i_id, i_dep, i_arr):
                continue
            cid = str(row[i_id] or "").strip()
            if not cid or not ID_RE.fullmatch(cid):
                continue
            rec = slot(vid, cid)
            rec["catalog"] = True
            rec["cruise_id"] = cid
            rec["dep"] = parse_ymd(str(row[i_dep] or ""))
            rec["arr"] = parse_ymd(str(row[i_arr] or ""))

    index = json.loads(TRACK_INDEX.read_text())
    for vid, meta in (index.get("tracks") or {}).items():
        if meta.get("source") == "ncei":
            continue
        path = ROOT / meta["file"]
        if not path.exists():
            continue
        text = path.read_text()
        start = text.find('{"type":"FeatureCollection"')
        end = text.rfind("}")
        if start < 0 or end < start:
            continue
        doc = json.loads(text[start:end + 1])
        for feat in doc.get("features") or []:
            props = feat.get("properties") or {}
            cid = str(props.get("cruise_id") or "").strip()
            if not cid:
                continue
            m = DATE_SPAN_RE.match(str(props.get("dates") or ""))
            rec = slot(vid, cid)
            if m:
                rec["track_dep"] = parse_ymd(m.group(1))
                rec["track_arr"] = parse_ymd(m.group(2))
            if rec["dep"] is None:
                rec["dep"] = rec["track_dep"]
                rec["arr"] = rec["track_arr"]
    return by


def load_adcp_ties() -> list[dict]:
    doc = json.loads(ADCP_PATH.read_text())
    out = []
    for key, rec in (doc.get("cruises") or {}).items():
        if not isinstance(rec, dict):
            continue
        sacs = [s for s in (rec.get("sac_ids") or []) if SAC_RE.fullmatch(str(s))]
        cid = r2r_cruise_id_from_url(str(rec.get("r2r_url") or ""))
        if not sacs or not cid:
            continue
        urls = rec.get("jasadcp_url") or []
        out.append({
            "adcp_key": key,
            "sac_ids": sacs,
            "r2r_cruise_id": cid,
            "jasadcp_url": urls[0] if urls else PAGE_URL.format(sac=sacs[0]),
        })
    return out


def choose_sac(group: list[dict], bodies: dict[str, str]) -> tuple[dict | None, list[list[list[float]]]]:
    """Lowest SAC id with a usable simplified track."""
    for row in sorted(group, key=lambda r: r["sac_id"]):
        text = bodies.get(row["sac_id"])
        if not text:
            continue
        lines = simplify_lines(parse_cru(text))
        if lines:
            return row, lines
    return None, []


def group_rows(rows: list[dict]) -> list[list[dict]]:
    """Cluster duplicate sonars that share ship, dates, and cruise id."""
    buckets = defaultdict(list)
    for row in rows:
        if row["start"] and row["end"]:
            key = (row["vessel_id"], row["start"].isoformat(), row["end"].isoformat())
        else:
            key = (row["vessel_id"], row["sac_id"], row["sac_id"])
        buckets[key].append(row)
    groups = []
    for members in buckets.values():
        ids = {norm_cruise_id(r["cruise"]) for r in members if r["cruise"] and ID_RE.fullmatch(r["cruise"])}
        if len(ids) <= 1:
            groups.append(members)
            continue
        named = defaultdict(list)
        blanks = []
        for row in members:
            key = norm_cruise_id(row["cruise"]) if row["cruise"] and ID_RE.fullmatch(row["cruise"]) else ""
            if key:
                named[key].append(row)
            else:
                blanks.append(row)
        groups.extend(named.values())
        for row in blanks:
            groups.append([row])
    return groups


def covered_by_track(start: date, end: date, cruises: dict[str, dict]) -> tuple[bool, str, int]:
    best_id, best_gap = "", 10 ** 9
    hit = False
    for rec in cruises.values():
        t0, t1 = rec.get("track_dep"), rec.get("track_arr")
        if not t0 or not t1:
            continue
        gap = gap_days(start, end, t0, t1)
        if gap < best_gap:
            best_gap, best_id = gap, rec["cruise_id"]
        if gap <= OVERLAP_DAYS:
            hit = True
            best_id, best_gap = rec["cruise_id"], gap
            break
    return hit, best_id, best_gap if best_id else -1


def explicit_for_group(group: list[dict], adcp_by_sac: dict, r2r_for_ship: dict) -> dict[str, set]:
    """r2r original cruise id -> set of basis strings."""
    found = defaultdict(set)
    sacs = {r["sac_id"] for r in group}
    for sac in sacs:
        for tie in adcp_by_sac.get(sac, []):
            found[tie["r2r_cruise_id"]].add(BASIS_ADCP)
    cruise_ids = []
    for row in group:
        token = row["cruise"]
        if token and ID_RE.fullmatch(token):
            key = norm_cruise_id(token)
            if len(key) >= 4:
                cruise_ids.append(key)
    for key in cruise_ids:
        rec = r2r_for_ship.get(key)
        if rec:
            found[rec["cruise_id"]].add(BASIS_CRUISE)
    return found


def feature_for(group, chosen, lines, names, collision_ids) -> dict:
    cruise = chosen["cruise"] if chosen["cruise"] and ID_RE.fullmatch(chosen["cruise"]) else ""
    display = cruise or ("SAC" + chosen["sac_id"])
    unique = display
    if unique in collision_ids or norm_cruise_id(unique) in {norm_cruise_id(c) for c in collision_ids}:
        unique = f"{display}-SAC{chosen['sac_id']}"
    others = [r for r in group if r["sac_id"] != chosen["sac_id"]]
    props = {
        "cruise_id": unique,
        "inventory_cruise_id": display,
        "year": chosen["start"].year,
        "dates": f"{chosen['start'].isoformat()} to {chosen['end'].isoformat()}",
        "source": SOURCE,
        "sac_id": chosen["sac_id"],
        "url": PAGE_URL.format(sac=chosen["sac_id"]),
        "cru_url": CRU_URL.format(sac=chosen["sac_id"]),
        "retrieved": date.today().isoformat(),
        "license_note": LICENSE_NOTE,
        "vessel_id": chosen["vessel_id"],
        "doi": COLLECTION_DOI,
        "mapping": chosen["mapping"],
    }
    if chosen["mapping"] == "confirmed":
        props["confirmed_by"] = CONFIRMED_BY
        props["confirmed_on"] = CONFIRMED_ON
        props["platform"] = chosen["platform"]
    if chosen["sonar"]:
        props["sonar"] = chosen["sonar"]
    if others:
        props["also_sac_ids"] = [r["sac_id"] for r in sorted(others, key=lambda r: r["sac_id"])]
        sonars = [r["sonar"] for r in sorted(others, key=lambda r: r["sac_id"]) if r["sonar"]]
        if sonars:
            props["also_sonars"] = sonars
    return {
        "type": "Feature",
        "geometry": {"type": "MultiLineString", "coordinates": lines},
        "properties": props,
    }


def write_js(path: Path, comment: str, prefix: str, obj) -> None:
    payload = json.dumps(obj, ensure_ascii=True, separators=(",", ":"))
    path.write_text(f"{comment}\n{prefix}{payload};\n")


def write_json(path: Path, obj) -> None:
    path.write_text(json.dumps(obj, indent=1, ensure_ascii=True) + "\n")


def self_test() -> None:
    assert LICENSE_NOTE.startswith("Some of the data in this dataset")
    assert "CC0 1.0" in LICENSE_NOTE
    straight = douglas([[0, 0], [1, 0], [2, 0]], TOLERANCE_DEG)
    assert straight == [[0, 0], [2, 0]], straight
    bent = douglas([[0, 0], [1, 0.01], [2, 0]], TOLERANCE_DEG)
    assert len(bent) == 3, bent
    flat = douglas([[0, 0], [1, 0.001], [2, 0]], TOLERANCE_DEG)
    assert len(flat) == 2, flat
    lines = parse_cru("170 0 1\n179 0 2\n181 0 3\n182 1 4\n")
    assert len(lines) == 2, lines
    assert lines[0][0][0] == 170 and lines[0][-1][0] == 179
    assert lines[1][0][0] == -179
    wrapped = parse_cru("270 10 1\n271 10 2\n")
    assert wrapped[0][0][0] == -90, wrapped
    assert gap_days(date(2020, 1, 1), date(2020, 1, 10), date(2020, 1, 12), date(2020, 1, 20)) == 2
    assert gap_days(date(2020, 1, 1), date(2020, 1, 10), date(2020, 1, 13), date(2020, 1, 20)) == 3
    assert gap_days(date(2020, 1, 5), date(2020, 1, 15), date(2020, 1, 1), date(2020, 1, 8)) == 0
    cruises = {
        "a": {"cruise_id": "A", "track_dep": date(2020, 1, 12), "track_arr": date(2020, 1, 20), "dep": date(2020, 1, 12), "arr": date(2020, 1, 20)},
        "b": {"cruise_id": "B", "track_dep": None, "track_arr": None, "dep": date(2020, 1, 1), "arr": date(2020, 1, 3)},
    }
    hit, cid, gap = covered_by_track(date(2020, 1, 1), date(2020, 1, 10), cruises)
    assert hit and cid == "A" and gap == 2, (hit, cid, gap)
    hit3, _, _ = covered_by_track(date(2020, 1, 1), date(2020, 1, 9), cruises)
    assert not hit3
    # Catalog dates alone do not skip a track.
    hit_cat, _, _ = covered_by_track(date(2020, 1, 1), date(2020, 1, 3), {"b": cruises["b"]})
    assert not hit_cat
    assert split_inventory_cruise("W9211A:OS75NB note") == ("W9211A", "OS75NB")
    group = [
        {"sac_id": "00002", "cruise": "W9211A", "vessel_id": "MV-0001"},
        {"sac_id": "00001", "cruise": "W9211A", "vessel_id": "MV-0001"},
    ]
    adcp = {"00002": [{"r2r_cruise_id": "W9211A", "sac_ids": ["00002"]}]}
    r2r = {"w9211a": {"cruise_id": "W9211A"}}
    bases = explicit_for_group(group, adcp, r2r)
    assert bases["W9211A"] == {BASIS_ADCP, BASIS_CRUISE}, bases
    # A short token is not a cruise-id tie, and a different id is not either.
    short = explicit_for_group(
        [{"sac_id": "00003", "cruise": "TO", "vessel_id": "MV-0001"}],
        {},
        {"to": {"cruise_id": "TO"}},
    )
    assert short == {}
    near = explicit_for_group(group, {}, {"w9999": {"cruise_id": "W9999"}})
    assert near == {}
    bodies = {"00002": "0 0 1\n1 0 2\n", "00001": "0 0 1\n"}
    chosen, geom = choose_sac(group, bodies)
    assert chosen["sac_id"] == "00002" and geom, chosen
    bodies["00001"] = "0 0 1\n2 1 2\n"
    chosen, _ = choose_sac(group, bodies)
    assert chosen["sac_id"] == "00001"
    assert map_platform("THOMPSON,THOMAS G.", 1995) is None
    assert map_platform("KAIYO (49XK)", 2001) is None
    assert "THOMPSON,THOMAS G." in UNRESOLVED and "KAIYO (49XK)" in UNRESOLVED
    assert "HI'IALAKAI" in NAME_MAP and "KA'IMIMOANA" in NAME_MAP
    assert "KA`IMIKAI-O-KANALO" in NAME_MAP
    vid, mapping = map_platform("MOANA WAVE", 1990)
    assert vid == "MV-0051" and mapping == "confirmed"
    assert map_platform("DISCOVERER", 1994) == ("MV-1181", "confirmed")
    assert map_platform("KA'IMIMOANA", 2000) == ("MV-0734", "confirmed")
    assert map_platform("CHARLES DARWIN", 1991) == ("MV-0729", "confirmed")
    assert CONFIRMED_ON == "2026-12-09" and CONFIRMED_BY == "Doug"
    assert map_platform("RRS DISCOVERY", 2009) == ("MV-0263", "name")
    assert map_platform("RRS DISCOVERY", 2013) == ("MV-1424", "name")
    assert map_platform("SONNE", 1998) == ("MV-1003", "name")
    assert map_platform("SONNE", 2015) == ("MV-1004", "name")
    assert r2r_cruise_id_from_url("https://www.rvdata.us/search/cruise/AT21-04") == "AT21-04"
    assert r2r_cruise_id_from_url("https://service.rvdata.us/data/cruise/HRS2601/fileset/abc") == "HRS2601"
    assert r2r_cruise_id_from_url("https://example.test/cruise/NO") == ""
    simple = simplify_lines(parse_cru("0 0 1\n1 0 2\n2 0 3\n"))
    assert simple == [[[0.0, 0.0], [2.0, 0.0]]], simple
    print("import_jasadcp_tracks self-test ok")


def main() -> None:
    parser = argparse.ArgumentParser(description="Import JASADCP cruise tracks")
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--cache", default="/tmp/jasadcp-cru-cache")
    parser.add_argument("--refresh", action="store_true")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return

    cache = Path(args.cache)
    today = date.today().isoformat()
    print("loading inventory", file=sys.stderr)
    rows = parse_inventory_rows(load_inventory(cache, args.refresh))
    if len(rows) < 2000:
        raise SystemExit(f"inventory parsed only {len(rows)} rows")
    platforms = sorted({r["platform"] for r in rows})
    unknown = [p for p in platforms if p not in NAME_MAP and p not in YEAR_SPLIT and p not in UNRESOLVED and p not in UNMAPPED]
    if unknown:
        raise SystemExit("unclassified platforms: " + ", ".join(unknown))
    names = load_vessels()
    print("loading R2R cruises and track dates", file=sys.stderr)
    r2r = load_r2r(names)
    adcp_ties = load_adcp_ties()
    adcp_by_sac = defaultdict(list)
    for tie in adcp_ties:
        for sac in tie["sac_ids"]:
            adcp_by_sac[sac].append(tie)

    unresolved_rows = []
    unmapped_rows = []
    mapped = []
    for row in rows:
        if row["platform"] in UNRESOLVED:
            unresolved_rows.append(row)
            continue
        if row["platform"] in UNMAPPED:
            unmapped_rows.append(row)
            continue
        year = row["start"].year if row["start"] else 0
        mapped_to = map_platform(row["platform"], year)
        if not mapped_to or not row["start"] or not row["end"]:
            unmapped_rows.append(row)
            continue
        row["vessel_id"], row["mapping"] = mapped_to
        mapped.append(row)

    sacs = [r["sac_id"] for r in rows]
    print(f"downloading {len(sacs)} .cru files", file=sys.stderr)
    limiter = RateLimiter(4)
    status = {}
    sizes = {}
    done = 0
    with ThreadPoolExecutor(max_workers=2) as pool:
        futs = [pool.submit(download_one, sac, cache, limiter, args.refresh) for sac in sacs]
        for fut in as_completed(futs):
            sac, kind, nbytes = fut.result()
            status[sac] = kind
            sizes[sac] = nbytes
            done += 1
            if done % 200 == 0 or done == len(sacs):
                print(f"  {done}/{len(sacs)}", file=sys.stderr)
    bodies = {}
    for sac, kind in status.items():
        if kind == "200":
            bodies[sac] = (cache / "cru" / f"{sac}.cru").read_text(encoding="utf-8", errors="replace")

    groups = group_rows(mapped)
    imported_features = []
    overlap_skipped = []
    bad_geometry = []
    no_file = []
    raw_chosen = 0
    multi_sac = 0
    collision = defaultdict(set)
    for vid, cruises in r2r.items():
        for rec in cruises.values():
            collision[vid].add(rec["cruise_id"])

    tie_bucket = {}

    def add_tie(sac_ids, r2r_id, bases, vessel_id, cruise_label, start, end, imported, platform):
        key = (tuple(sorted(sac_ids)), r2r_id)
        rec = tie_bucket.get(key)
        if rec is None:
            r2r_rec = None
            r2r_vid = ""
            if vessel_id and vessel_id in r2r:
                r2r_rec = r2r[vessel_id].get(norm_cruise_id(r2r_id))
            if r2r_rec is None:
                for vid, cruises in r2r.items():
                    hit = cruises.get(norm_cruise_id(r2r_id))
                    if hit and hit["cruise_id"] == r2r_id or (hit and norm_cruise_id(hit["cruise_id"]) == norm_cruise_id(r2r_id)):
                        r2r_rec = hit
                        r2r_vid = vid
                        break
            else:
                r2r_vid = vessel_id
            display_id = r2r_rec["cruise_id"] if r2r_rec else r2r_id
            rec = {
                "vessel_id": vessel_id or "",
                "r2r_vessel_id": r2r_vid,
                "platform": platform,
                "sac_ids": sorted(sac_ids),
                "jasadcp_cruise_id": cruise_label,
                "jasadcp_url": PAGE_URL.format(sac=sorted(sac_ids)[0]),
                "jasadcp_start": start.isoformat() if start else "",
                "jasadcp_end": end.isoformat() if end else "",
                "r2r_cruise_id": display_id,
                "r2r_url": cruise_page(display_id),
                "r2r_start": r2r_rec["dep"].isoformat() if r2r_rec and r2r_rec.get("dep") else "",
                "r2r_end": r2r_rec["arr"].isoformat() if r2r_rec and r2r_rec.get("arr") else "",
                "basis": sorted(bases),
                "track_imported": bool(imported),
            }
            if vessel_id and r2r_vid and vessel_id != r2r_vid:
                rec["vessel_note"] = "JASADCP ship mapping and the R2R cruise ship differ. The source still ties these ids."
            tie_bucket[key] = rec
        else:
            rec["basis"] = sorted(set(rec["basis"]) | set(bases))
            rec["track_imported"] = rec["track_imported"] or bool(imported)

    for group in groups:
        if len(group) > 1:
            multi_sac += 1
        ship_cruises = r2r.get(group[0]["vessel_id"], {})
        bases = explicit_for_group(group, adcp_by_sac, ship_cruises)
        chosen, lines = choose_sac(group, bodies)
        start, end = group[0]["start"], group[0]["end"]
        # Dates are identical inside a group from group_rows.
        skip, cover_id, cover_gap = covered_by_track(start, end, ship_cruises)
        cruise_label = ""
        for row in sorted(group, key=lambda r: r["sac_id"]):
            if row["cruise"] and ID_RE.fullmatch(row["cruise"]):
                cruise_label = row["cruise"]
                break
        cruise_label = cruise_label or ("SAC" + sorted(group, key=lambda r: r["sac_id"])[0]["sac_id"])
        imported = False
        if not chosen:
            reason = "no .cru file" if all(status.get(r["sac_id"]) in ("404", "empty", None) for r in group) else "bad geometry"
            target = no_file if reason == "no .cru file" else bad_geometry
            target.append({
                "vessel_id": group[0]["vessel_id"],
                "platform": group[0]["platform"],
                "sac_ids": [r["sac_id"] for r in group],
                "cruise_id": cruise_label,
                "start": start.isoformat(),
                "end": end.isoformat(),
                "reason": reason,
            })
        elif skip:
            overlap_skipped.append({
                "vessel_id": group[0]["vessel_id"],
                "platform": group[0]["platform"],
                "mapping": group[0]["mapping"],
                "sac_id": chosen["sac_id"],
                "also_sac_ids": [r["sac_id"] for r in group if r["sac_id"] != chosen["sac_id"]],
                "cruise_id": cruise_label,
                "start": start.isoformat(),
                "end": end.isoformat(),
                "r2r_cruise_id": cover_id,
                "gap_days": cover_gap,
                "reason": "R2R track dates overlap within 2 days",
            })
        else:
            feat = feature_for(group, chosen, lines, names, collision[chosen["vessel_id"]])
            collision[chosen["vessel_id"]].add(feat["properties"]["cruise_id"])
            imported_features.append(feat)
            raw_chosen += sizes.get(chosen["sac_id"], 0)
            imported = True
        for r2r_id, basis in bases.items():
            add_tie(
                [r["sac_id"] for r in group],
                r2r_id,
                basis,
                group[0]["vessel_id"],
                cruise_label,
                start,
                end,
                imported,
                group[0]["platform"],
            )

    # adcp ties whose SAC ids were not in a mapped group (unresolved, unmapped, or absent).
    grouped_sacs = {r["sac_id"] for g in groups for r in g}
    for tie in adcp_ties:
        if any(sac in grouped_sacs for sac in tie["sac_ids"]):
            continue
        inv = next((r for r in rows if r["sac_id"] in tie["sac_ids"]), None)
        add_tie(
            tie["sac_ids"],
            tie["r2r_cruise_id"],
            {BASIS_ADCP},
            (inv or {}).get("vessel_id", ""),
            (inv or {}).get("cruise") or tie["adcp_key"],
            (inv or {}).get("start"),
            (inv or {}).get("end"),
            False,
            (inv or {}).get("platform", ""),
        )

    # Review list: same ship, gap <= 7 days, not an explicit tie to that R2R cruise.
    explicit_pairs = set()
    for rec in tie_bucket.values():
        for sac in rec["sac_ids"]:
            explicit_pairs.add((rec["vessel_id"], sac, norm_cruise_id(rec["r2r_cruise_id"])))
    review = []
    for group in groups:
        vid = group[0]["vessel_id"]
        start, end = group[0]["start"], group[0]["end"]
        sacs = [r["sac_id"] for r in group]
        primary = sorted(group, key=lambda r: r["sac_id"])[0]
        cruise_label = ""
        for row in sorted(group, key=lambda r: r["sac_id"]):
            if row["cruise"] and ID_RE.fullmatch(row["cruise"]):
                cruise_label = row["cruise"]
                break
        cruise_label = cruise_label or ("SAC" + primary["sac_id"])
        for rec in r2r.get(vid, {}).values():
            r0, r1 = rec.get("dep"), rec.get("arr")
            if not r0 or not r1:
                continue
            gap = gap_days(start, end, r0, r1)
            if gap > REVIEW_DAYS:
                continue
            if any((vid, sac, rec["norm"]) in explicit_pairs for sac in sacs):
                continue
            review.append({
                "vessel_id": vid,
                "ship": names.get(vid, vid),
                "platform": group[0]["platform"],
                "mapping": group[0]["mapping"],
                "sac_id": primary["sac_id"],
                "also_sac_ids": [r["sac_id"] for r in group if r["sac_id"] != primary["sac_id"]],
                "jasadcp_cruise_id": cruise_label,
                "jasadcp_start": start.isoformat(),
                "jasadcp_end": end.isoformat(),
                "jasadcp_url": PAGE_URL.format(sac=primary["sac_id"]),
                "r2r_cruise_id": rec["cruise_id"],
                "r2r_start": r0.isoformat(),
                "r2r_end": r1.isoformat(),
                "r2r_url": cruise_page(rec["cruise_id"]),
                "gap_days": gap,
                "reason": "same ship, dates within 7 days, no explicit tie",
            })
    review.sort(key=lambda r: (r["vessel_id"], r["gap_days"], r["sac_id"], r["r2r_cruise_id"]))

    # Write year files. Doug confirmed the four former uncertain mappings on 2026-12-09,
    # so every imported cruise is in the normal year file.
    by_year = defaultdict(list)
    for feat in imported_features:
        by_year[str(feat["properties"]["year"])].append(feat)

    if OUT_DIR.exists():
        for old in OUT_DIR.glob("*.js"):
            old.unlink()
        for old in OUT_DIR.glob("*.json"):
            old.unlink()
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    def collection(year: str, feats: list) -> dict:
        return {
            "type": "FeatureCollection",
            "source": SOURCE,
            "year": int(year),
            "tolerance_deg": TOLERANCE_DEG,
            "generated": today,
            "retrieved": today,
            "license_note": LICENSE_NOTE,
            "features": feats,
        }

    year_index = {}
    for year in sorted(by_year):
        rel = f"data/jasadcp_tracks/y{year}.js"
        feats = sorted(by_year[year], key=lambda f: (f["properties"]["vessel_id"], f["properties"]["sac_id"]))
        write_js(
            ROOT / rel,
            f"/* JASADCP cruise tracks for {year}. Source: UH Sea Level Center shipboard ADCP inventory. Not an R2R track file. */",
            'window.RV_JASADCP_TRACKS = window.RV_JASADCP_TRACKS || {};\nwindow.RV_JASADCP_TRACKS["' + year + '"] = ',
            collection(year, feats),
        )
        ships = sorted({f["properties"]["vessel_id"] for f in feats})
        year_index[year] = {"file": rel, "cruises": len(feats), "ships": ships}

    def ship_block(feats: list) -> dict:
        out = {}
        for feat in feats:
            p = feat["properties"]
            rec = out.setdefault(p["vessel_id"], {
                "name": names.get(p["vessel_id"], p["vessel_id"]),
                "mapping": p["mapping"],
                "cruises": 0,
                "years": [],
            })
            if p["mapping"] == "confirmed":
                rec["confirmed_by"] = CONFIRMED_BY
                rec["confirmed_on"] = CONFIRMED_ON
                rec["platform"] = p.get("platform") or rec.get("platform", "")
            rec["cruises"] += 1
            if p["year"] not in rec["years"]:
                rec["years"].append(p["year"])
        for rec in out.values():
            rec["years"].sort()
        return out

    confirmed = list(imported_features)
    uncertain = []
    confirmations = []
    seen_confirmed = set()
    for feat in imported_features:
        p = feat["properties"]
        if p["mapping"] != "confirmed" or p["vessel_id"] in seen_confirmed:
            continue
        seen_confirmed.add(p["vessel_id"])
        confirmations.append({
            "platform": p.get("platform", ""),
            "vessel_id": p["vessel_id"],
            "ship": names.get(p["vessel_id"], p["vessel_id"]),
            "confirmed_by": CONFIRMED_BY,
            "confirmed_on": CONFIRMED_ON,
        })
    confirmations.sort(key=lambda r: r["vessel_id"])
    ties = sorted(tie_bucket.values(), key=lambda r: (r["r2r_cruise_id"], r["sac_ids"]))
    basis_counts = defaultdict(int)
    for rec in ties:
        basis_counts["+".join(rec["basis"])] += 1

    missing = []
    for row in rows:
        kind = status.get(row["sac_id"], "error")
        if kind in ("404", "empty", "error"):
            missing.append({
                "sac_id": row["sac_id"],
                "platform": row["platform"],
                "cruise": row["cruise"],
                "start": row["start"].isoformat() if row["start"] else "",
                "end": row["end"].isoformat() if row["end"] else "",
                "status": kind,
            })

    def count_platforms(subset):
        c = defaultdict(int)
        for row in subset:
            c[row["platform"]] += 1
        return dict(sorted(c.items()))

    index = {
        "schema": "rv-jasadcp-tracks/1",
        "generated": today,
        "retrieved": today,
        "source": SOURCE,
        "source_page": "https://uhslc.soest.hawaii.edu/sadcp/",
        "inventory": INVENTORY_URL,
        "doi": COLLECTION_DOI,
        "tolerance_deg": TOLERANCE_DEG,
        "license_note": LICENSE_NOTE,
        "license_note_scope": "NCEI says some of the data in this dataset is CC0 1.0. This import does not treat the whole set as CC0.",
        "sonar_choice": "One track per cruise (same ship, start, and end, and the same cruise id). The lowest SAC id with a usable .cru file is drawn. Other SAC ids on that cruise are also_sac_ids.",
        "overlap_rule": "A cruise is not imported when the same ship has an R2R track whose dates overlap within 2 days. Catalog dates without a track do not skip a cruise.",
        "years": year_index,
        "uncertain_years": {},
        "ships": ship_block(confirmed),
        "uncertain_ships": {},
        "confirmations": confirmations,
        "counts": {
            "imported": len(confirmed),
            "uncertain": 0,
            "overlap_skipped": len(overlap_skipped),
        },
    }
    ties_doc = {
        "schema": "rv-jasadcp-r2r-ties/1",
        "as_of": today,
        "script": "tools/import_jasadcp_tracks.py",
        "note": "Explicit ties only. adcp_cruises.json:r2r_url means data/adcp_cruises.json lists the SAC id and an R2R cruise URL. jasadcp_inventory:CRUISE means the inventory CRUISE id matches an R2R cruise id on the same ship. Date proximity is not a basis. track_imported false means the JASADCP track was not drawn (usually the 2 day R2R overlap rule) but the R2R record still links to the JASADCP page.",
        "counts": {"ties": len(ties), "by_basis": dict(sorted(basis_counts.items()))},
        "ties": ties,
    }
    dropped = {
        "schema": "rv-jasadcp-dropped/1",
        "as_of": today,
        "script": "tools/import_jasadcp_tracks.py",
        "note": "Post-2020 NCEI accessions (collection DOI 10.25921/g961-ya97) are out of scope and are not listed here. Thompson and Kaiyo (49XK) are unresolved and were not imported. Missing .cru rows are every SAC id whose navigation file was 404, empty, or not retrieved.",
        "missing_cru": missing,
        "unresolved_platforms": count_platforms(unresolved_rows),
        "unmapped_platforms": count_platforms(unmapped_rows),
        "overlap_skipped": overlap_skipped,
        "no_usable_cru": no_file,
        "bad_geometry": bad_geometry,
    }
    review_doc = {
        "schema": "rv-review-jasadcp-r2r-near/1",
        "as_of": today,
        "script": "tools/import_jasadcp_tracks.py",
        "source": "JASADCP inventory dates compared with R2R cruise dates (catalog, or track dates when the cruise is not in the catalog).",
        "note": "Same ship and dates within 7 days, with no explicit tie. These pairs are not linked on the site. gap_days is 0 when the intervals overlap and otherwise the days between the nearer ends.",
        "counts": {"pairs": len(review)},
        "pairs": review,
    }
    write_json(OUT_DIR / "index.json", index)
    write_js(
        OUT_DIR / "index.js",
        "/* JASADCP cruise track index. Year files are loaded by map.html and vessel.html. */",
        "window.RV_JASADCP_INDEX = ",
        index,
    )
    write_json(OUT_DIR / "ties.json", ties_doc)
    write_js(
        OUT_DIR / "ties.js",
        "/* Explicit JASADCP and R2R cruise ties. Proximity pairs are not in this file. */",
        "window.RV_JASADCP_TIES = ",
        ties_doc,
    )
    write_json(OUT_DIR / "dropped.json", dropped)
    write_json(REVIEW_PATH, review_doc)
    missing_doc = {
        "schema": "rv-review-jasadcp-missing-cru/1",
        "as_of": today,
        "script": "tools/import_jasadcp_tracks.py",
        "note": "These JASADCP cruises have no track. The navigation file was HTTP 404 or empty, so nothing was drawn. Post-2020 NCEI accessions are a separate gap and are not listed here.",
        "counts": {
            "rows": len(missing),
            "404": sum(1 for row in missing if row["status"] == "404"),
            "empty": sum(1 for row in missing if row["status"] == "empty"),
        },
        "rows": missing,
    }
    write_json(ROOT / "data/review/jasadcp_missing_cru.json", missing_doc)

    js_bytes = 0
    gz_bytes = 0
    for path in sorted(OUT_DIR.glob("*.js")):
        data = path.read_bytes()
        js_bytes += len(data)
        gz_bytes += len(gzip.compress(data, mtime=0))
    by_ship_year = defaultdict(lambda: defaultdict(int))
    for feat in imported_features:
        p = feat["properties"]
        by_ship_year[p["vessel_id"]][str(p["year"])] += 1
    summary = {
        "generated": today,
        "sac_rows": len(rows),
        "platforms": len(platforms),
        "missing_cru": len(missing),
        "missing_by_status": dict(sorted(defaultdict(int, {k: sum(1 for m in missing if m["status"] == k) for k in ("404", "empty", "error")}).items())),
        "imported": len(confirmed),
        "uncertain": len(uncertain),
        "overlap_skipped": len(overlap_skipped),
        "no_usable_cru": len(no_file),
        "bad_geometry": len(bad_geometry),
        "duplicate_sonar_groups": multi_sac,
        "unresolved_platforms": count_platforms(unresolved_rows),
        "unmapped_platforms": count_platforms(unmapped_rows),
        "ties": len(ties),
        "ties_by_basis": dict(sorted(basis_counts.items())),
        "ties_track_imported": sum(1 for r in ties if r["track_imported"]),
        "ties_track_not_imported": sum(1 for r in ties if not r["track_imported"]),
        "review_pairs": len(review),
        "bytes": {
            "cru_downloaded": sum(sizes.values()),
            "cru_chosen_for_imported": raw_chosen,
            "committed_js": js_bytes,
            "committed_js_gzip": gz_bytes,
        },
        "by_ship": {
            vid: {
                "name": names.get(vid, vid),
                "mapping": index["ships"].get(vid, {}).get("mapping", ""),
                "cruises": sum(years.values()),
                "years": dict(years),
            }
            for vid, years in sorted(by_ship_year.items())
        },
        "by_year": {
            year: len(feats)
            for year, feats in sorted(by_year.items())
        },
    }
    # Fix missing_by_status properly.
    status_counts = defaultdict(int)
    for item in missing:
        status_counts[item["status"]] += 1
    summary["missing_by_status"] = dict(sorted(status_counts.items()))
    write_json(OUT_DIR / "summary.json", summary)
    print(json.dumps({k: summary[k] for k in (
        "sac_rows", "missing_cru", "missing_by_status", "imported", "uncertain",
        "overlap_skipped", "no_usable_cru", "bad_geometry", "ties", "ties_by_basis",
        "ties_track_imported", "ties_track_not_imported", "review_pairs", "bytes",
        "unresolved_platforms", "unmapped_platforms",
    )}, indent=1))


if __name__ == "__main__":
    main()
