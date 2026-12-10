#!/usr/bin/env python3
"""Polite fetcher for the BSH hub and Ifremer pages. Stdlib only.

Imported by tools/import_schedule_bsh_ifremer.py. Writes raw pages only into a
directory passed to fetch_to. Not called during the site build. No LLM."""
import hashlib, json, re, sys, time, urllib.request, urllib.error, urllib.parse, urllib.robotparser
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
RAW = ROOT / "raw"
UA = "researchvessels-schedule-import/0.1 (ships@oceandata.org)"
PAUSE = 3.0
manifest = []

BSH_BASE = "https://www2.bsh.de/aktdat/dod/fahrtplanung/"
BSH_PAGES = ["Alkor", "Heincke", "Polarstern", "Merian", "Herwig", "Clupea", "Solea", "Littorina",
             "Wega", "Deneb", "Atair", "Komet", "Capella", "Sonne", "Meteor", "Poseidon", "Uthoern"]
BSH_ALT = {"Merian": ["MariaSMerian", "Maria_S_Merian", "MSM", "Merian1"],
           "Herwig": ["WalterHerwig", "Walther_Herwig"]}
IF_INDEX = "https://www.flotteoceanographique.fr/en/What-we-do/Schedules/Bilans-et-calendriers"
IF_CURRENT = "https://www.flotteoceanographique.fr/La-Flotte-en-action/Calendriers/Calendrier-en-cours"
IF_STATION = "https://www.flotteoceanographique.fr/La-Flotte-en-action/Calendriers/Calendriers-des-navires-de-station"
IF_YEARS = range(2018, 2026)
IF_LIVE = "https://calendrier.flotteoceanographique.fr/"

robots = {}
def robots_ok(url):
    p = urllib.parse.urlparse(url)
    host = p.scheme + "://" + p.netloc
    if host not in robots:
        rp = urllib.robotparser.RobotFileParser()
        rurl = host + "/robots.txt"
        rec = {"url": rurl}
        try:
            req = urllib.request.Request(rurl, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=60) as r:
                body = r.read()
            rec.update(status=r.status, sha256=hashlib.sha256(body).hexdigest(),
                       fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
            (RAW / ("robots_" + p.netloc + ".txt")).write_bytes(body)
            rp.parse(body.decode("utf-8", "replace").splitlines())
        except urllib.error.HTTPError as e:
            rec.update(status=e.code)
            rp.parse([] if e.code in (404, 410) else ["User-agent: *", "Disallow: /"])
        except Exception as e:
            rec.update(status=None, error=str(e))
            rp.parse([])
        robots[host] = rp
        manifest.append({"kind": "robots", **rec})
        time.sleep(PAUSE)
    return robots[host].can_fetch(UA, url)

def fetch(url, fname, kind):
    rec = {"kind": kind, "url": url, "file": fname}
    if not robots_ok(url):
        rec.update(status="robots_disallow", note="robots.txt disallows this path for our user agent; not requested")
        manifest.append(rec); return None
    for attempt in (1, 2):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml,*/*"})
            with urllib.request.urlopen(req, timeout=120) as r:
                body = r.read()
                rec.update(status=r.status, final_url=r.geturl(), content_type=r.headers.get("content-type"),
                           etag=r.headers.get("etag"), last_modified=r.headers.get("last-modified"))
            rec.update(bytes=len(body), sha256=hashlib.sha256(body).hexdigest(),
                       fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
            (RAW / fname).write_bytes(body)
            manifest.append(rec); time.sleep(PAUSE); return body
        except urllib.error.HTTPError as e:
            rec.update(status=e.code, error=str(e), fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
            break
        except Exception as e:
            rec.update(status=None, error=repr(e), fetched_at=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
            if attempt == 1:
                time.sleep(10); continue
    manifest.append(rec); time.sleep(PAUSE); return None

def live_only():
    """Add the live Ifremer calendar (iframe target of the Calendrier en cours page) to the manifest."""
    global manifest
    mp = ROOT / "manifest.json"
    manifest = json.load(mp.open(encoding="utf-8")) if mp.exists() else []
    fetch(IF_LIVE, "ifremer_live_calendar.html", "ifremer-live")
    json.dump(manifest, mp.open("w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(manifest[-1])

def legal_only():
    """Add the Ifremer legal notice page (linked in the footer) to the manifest."""
    global manifest
    mp = ROOT / "manifest.json"
    manifest = json.load(mp.open(encoding="utf-8")) if mp.exists() else []
    fetch("https://www.flotteoceanographique.fr/en/Mentions-legales", "ifremer_legal_en.html", "ifremer-legal")
    json.dump(manifest, mp.open("w", encoding="utf-8"), indent=1, ensure_ascii=False)
    print(manifest[-1])

def main():
    for name in BSH_PAGES:
        body = fetch(BSH_BASE + name + ".htm", "bsh_" + name + ".htm", "bsh")
        if body is None and name in BSH_ALT and manifest[-1].get("status") == 404:
            for alt in BSH_ALT[name]:
                if fetch(BSH_BASE + alt + ".htm", "bsh_" + name + ".htm", "bsh") is not None:
                    break
    idx = fetch(IF_INDEX, "ifremer_index_en.html", "ifremer-index")
    links = {}
    if idx:
        text = idx.decode("utf-8", "replace")
        for m in re.finditer(r'href="(/en/content/download/\d+/file/[^"]+\.html)"[^>]*>([^<]*)', text):
            href, label = m.group(1), m.group(2).strip()
            ym = re.search(r"(20\d\d)", urllib.parse.unquote(href)) or re.search(r"(20\d\d)", label)
            if ym and int(ym.group(1)) in IF_YEARS:
                links[ym.group(1)] = (urllib.parse.urljoin("https://www.flotteoceanographique.fr", href), label)
    json.dump(links, (ROOT / "ifremer_html_links.json").open("w", encoding="utf-8"), indent=1, ensure_ascii=False)
    for year in sorted(links):
        fetch(links[year][0], "ifremer_%s_bilan.html" % year, "ifremer-bilan")
    fetch(IF_CURRENT, "ifremer_current_calendar.html", "ifremer-current")
    fetch(IF_LIVE, "ifremer_live_calendar.html", "ifremer-live")
    fetch(IF_STATION, "ifremer_station_calendars.html", "ifremer-station")
    json.dump(manifest, (ROOT / "manifest.json").open("w", encoding="utf-8"), indent=1, ensure_ascii=False)
    for m in manifest:
        print(m.get("status"), m.get("bytes"), m.get("url"))

def fetch_to(dest):
    """Download the BSH and Ifremer pages into dest. Network, only when called."""
    global ROOT, RAW, manifest
    ROOT = Path(dest)
    RAW = ROOT / "raw"
    RAW.mkdir(parents=True, exist_ok=True)
    manifest = []
    main()
    return manifest

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "live":
        live_only()
    elif len(sys.argv) > 1 and sys.argv[1] == "legal":
        legal_only()
    else:
        raise SystemExit("Use tools/import_schedule_bsh_ifremer.py --fetch DIR")
