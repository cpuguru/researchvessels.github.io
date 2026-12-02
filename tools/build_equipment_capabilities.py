#!/usr/bin/env python3
"""Build data/equipment_categories.json and data/equipment_capabilities.json.

Reads equipment already in this repo (data/equipment.json, data/vessel_extra.json,
data/r2r.js, data/platforms.json) and a local copy of the public Marine Facilities
Planning inventory (pass --mfp; fetched from
https://mfp.us/framework/public/read_publicequipmentinventory?subdomain=mfp).

NOAA OMAO ship pages and a few operator paragraphs checked on 2026-11-30 are
entered below as short quotations, not guessed. The private NSF Ship Condition
Form database is not used.

Does not edit data/equipment.json. Writes the JSON files and the file://
wrappers data/equipment_categories.js and data/equipment_capabilities.js.
"""
from __future__ import annotations

import argparse
import json
import re
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ACCESSED = "2026-11-30"
MFP_URL = "https://mfp.us/framework/public/equipmentinventory"
MFP_API = "https://mfp.us/framework/public/read_publicequipmentinventory?subdomain=mfp"

DEEP = ("em120", "em122", "em124", "em300", "em302", "em304")
SHALLOW = ("em710", "em712", "em2040", "em3002", "em1002", "em2000", "seabat", "reson 7")


def norm(s: str) -> str:
    s = (s or "").lower().replace("&", " and ")
    s = s.replace("r/v", " ").replace("rv ", " ")
    s = re.sub(r"[^a-z0-9]+", " ", s)
    return " ".join(s.split())


def depth_note(blob: str) -> str:
    b = blob.lower().replace(" ", "")
    deep = any(m in b for m in DEEP)
    shallow = any(m in blob.lower() for m in SHALLOW)
    # EM3002 contains em300 as a prefix if spaces are stripped. Check tokens.
    tokens = set(re.findall(r"em\s*\d{3,4}", blob.lower()))
    tokens = {t.replace(" ", "") for t in tokens}
    deep = bool(tokens & {"em120", "em122", "em124", "em300", "em302", "em304"}) or "deep-water" in blob.lower() or "deep water" in blob.lower()
    shallow = bool(tokens & {"em710", "em712", "em2040", "em3002", "em1002", "em2000"}) or any(x in blob.lower() for x in ("seabat", "shallow-water", "shallow water"))
    if deep and shallow:
        return "deep and shallow systems"
    if deep:
        return "deep water"
    if shallow:
        return "shallow water"
    return ""


def clip(s: str, n: int = 280) -> str:
    s = s or ""
    s = s.replace("\u2014", ", ").replace("\u2013", "-")
    s = s.replace("\u201c", '"').replace("\u201d", '"').replace("\u2018", "'").replace("\u2019", "'")
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= n else s[: n - 3].rstrip() + "..."


CATEGORIES = {
    "schema": "rv-equipment-categories/1",
    "updated": "2026-12-02",
    "note": (
        "Grouped categories for the equipment search. A vessel carries a category "
        "only when a cited public source names that capability. Model and depth "
        "class are stored on the vessel item, not guessed. ADCP rows from R2R or "
        "the public inventory are vessel ADCPs; the detail says hull-mounted only "
        "when the source says so. Fisheries echosounder is limited to EK60 or EK80 "
        "when the model is named, and is marked unverified when a source describes "
        "a fish-survey echosounder without naming the model. A CTD without a stated "
        "rosette or carousel is not listed as a CTD rosette. Generic winches are "
        "not assigned to CTD, trawl, or traction. Optional r2r_device_type is the "
        "Rolling Deck to Repository device type name when the match is exact or close. "
        "It is omitted when the match is partial or none, and it is omitted for the "
        "CTD rosette and for the CTD, trawl, and traction winch classes. Optional "
        "r2r_device_type_uri is set only when a vocabulary URI is known. A bare R2R "
        "inventory row does not fill either field. The underway inventory does not assign "
        "XBT or Wave Radar. A named row in the stored R2R instrument list is mapped the "
        "same way as the other device types. XBT, an expendable bathythermograph launcher "
        "or system, maps to Expendable Probe. Wave Radar maps to Wave Radar."
    ),
    "groups": [
        {
            "key": "acoustics",
            "label": "Acoustics",
            "categories": [
                {"key": "multibeam", "label": "Multibeam echosounder", "description": "Deep or shallow systems are named in the detail when the source gives a model. A multibeam with no depth class is still listed.", "r2r_device_type": "Multibeam Sonar"},
                {"key": "singlebeam", "label": "Single-beam echosounder", "description": "A single-beam or vertical-beam echosounder used for depth or water-column profiling.", "r2r_device_type": "Singlebeam Sonar"},
                {"key": "subbottom", "label": "Sub-bottom profiler", "description": "Chirp, parametric, or boomer sub-bottom profiler.", "r2r_device_type": "Sub-bottom profiler"},
                {"key": "adcp", "label": "ADCP", "description": "Acoustic Doppler current profiler carried on the ship. The detail says hull-mounted or vessel-mounted only when the source says so.", "r2r_device_type": "ADCP"},
                {"key": "fisheries_ek", "label": "Fisheries echosounder (EK60/EK80)", "description": "Simrad EK60 or EK80, or a fish-survey echosounder whose model the source does not name (those rows are unverified).", "r2r_device_type": "Splitbeam Sonar"},
                {"key": "usbl", "label": "USBL positioning", "description": "Ultra-short baseline acoustic positioning, including named systems such as Sonardyne Ranger and Kongsberg HiPAP.", "r2r_device_type": "Ultra Short Baseline Positioning System"},
            ],
        },
        {
            "key": "handling",
            "label": "Overboard handling",
            "categories": [
                {"key": "a_frame", "label": "A-frame (stern or side)", "description": "Stern or side A-frame, U-frame, or T-frame. The detail names the position when the source does."},
                {"key": "cranes", "label": "Cranes", "description": "Cranes or a named derrick. A-frames are listed separately."},
                {"key": "ctd_winch", "label": "CTD/hydro winch", "description": "A winch the source describes as a CTD winch or a hydrographic winch."},
                {"key": "trawl_winch", "label": "Trawl winch", "description": "A winch the source names as a trawl winch. Trawling as an activity is not enough."},
                {"key": "traction_winch", "label": "Traction winch", "description": "A winch the source names as a traction winch."},
                {"key": "coring", "label": "Coring capability", "description": "Gravity, piston, box, Kasten, vibro, or multi corers the source places on the ship."},
                {"key": "moon_pool", "label": "Moon pool", "description": "A moon pool named by the source. A wet well is not listed as a moon pool."},
            ],
        },
        {
            "key": "sampling",
            "label": "Sampling and science",
            "categories": [
                {"key": "ctd_rosette", "label": "CTD rosette", "description": "A CTD with a rosette, carousel, or bottle frame. A CTD alone is not listed."},
                {"key": "xbt", "label": "XBT", "description": "An expendable bathythermograph launcher or system the source places on the ship.", "r2r_device_type": "Expendable Probe"},
                {"key": "underway_seawater", "label": "Underway flow-through seawater system", "description": "Thermosalinograph or a flow-through seawater system.", "r2r_device_type": "TSG"},
                {"key": "met_package", "label": "Meteorological package", "description": "A met station, meteorological package, or meteorological sensors. A weather radar alone is not listed.", "r2r_device_type": "Met Station"},
                {"key": "wave_radar", "label": "Wave Radar", "description": "An X-band wave monitoring radar, such as WaMoS, the source places on the ship. A weather radar alone is not listed.", "r2r_device_type": "Wave Radar"},
                {"key": "gravimeter", "label": "Gravimeter", "description": "A marine gravimeter.", "r2r_device_type": "Gravimeter"},
                {"key": "magnetometer", "label": "Magnetometer", "description": "A marine magnetometer.", "r2r_device_type": "Magnetometer"},
                {"key": "seismic", "label": "Seismic support", "description": "Airguns, seismic streamers, or a seismic survey system the source assigns to the ship."},
            ],
        },
        {
            "key": "vehicles",
            "label": "Vehicles",
            "categories": [
                {"key": "rov", "label": "ROV support", "description": "The ship is described as supporting or operating a remotely operated vehicle, including a hybrid ROV."},
                {"key": "auv", "label": "AUV support", "description": "The ship is described as supporting or operating an autonomous underwater vehicle."},
                {"key": "hov", "label": "HOV/submersible support", "description": "The ship is described as supporting a human-occupied vehicle or submersible."},
            ],
        },
        {
            "key": "ship",
            "label": "Ship capabilities",
            "categories": [
                {"key": "dp", "label": "Dynamic positioning", "description": "A dynamic positioning system. The word dynamics in a science description is not used."},
                {"key": "ice_class", "label": "Ice-strengthened/ice class", "description": "Ice class, icebreaking, or ice-strengthened hull, as the source words it."},
                {"key": "labs", "label": "Labs (wet or dry)", "description": "Wet lab, dry lab, other named laboratories, a laboratory container, or a fume hood on the ship."},
                {"key": "science_berths", "label": "Science berths", "description": "Science berths or a stated science party. Total accommodation is not used."},
                {"key": "endurance", "label": "Endurance", "description": "A stated endurance or days at sea. Range alone is not listed."},
            ],
        },
    ],
}

CAT_KEYS = {c["key"] for g in CATEGORIES["groups"] for c in g["categories"]}


class Store:
    def __init__(self):
        self.vessels = {}

    def add(self, vid, cat, detail, url, accessed, verification="compiled", title=""):
        if cat not in CAT_KEYS or not vid or not url or not str(url).startswith("http"):
            return
        rec = self.vessels.setdefault(vid, {"items": {}, "sources": {}})
        rec["sources"][url] = {"url": url, "title": title or url, "accessed": accessed}
        slot = rec["items"].setdefault(cat, {"details": [], "verification": "unverified", "source_url": url, "accessed": accessed})
        d = clip(detail)
        if d and d not in slot["details"]:
            slot["details"].append(d)
        if verification == "compiled":
            slot["verification"] = "compiled"
            slot["source_url"] = url
            slot["accessed"] = accessed
        elif slot["verification"] != "compiled":
            slot["source_url"] = url
            slot["accessed"] = accessed

    def note(self, vid, text):
        if vid in self.vessels and text:
            self.vessels[vid]["note"] = text


def classify_phrase(text: str):
    """Return (category, verification) hits for one short source string. Conservative."""
    t = text or ""
    low = t.lower()
    hits = []

    def add(cat, ver="compiled"):
        hits.append((cat, ver))

    if re.search(r"\b(ek\s?60|ek\s?80)\b", low):
        add("fisheries_ek")
    elif re.search(r"fish stock assessment|acoustic echosounders to detect fish|multi-frequency scientific sonars", low):
        add("fisheries_ek", "unverified")

    if re.search(r"\bmultibeam\b|\bmbess?\b|\bem\s*\d{3,4}\b|\bseabat\b", low) and not re.search(r"\b(ek\s?60|ek\s?80)\b", low):
        add("multibeam")
    if re.search(r"\bsingle[- ]beam\b|\bvertical beam echo sounder\b|\bea\s?400\b|\bea\s?640\b", low):
        add("singlebeam")
    if re.search(r"sub-?bottom|\btopas\b|\bsbp\s?29\b|\bgeopulse\b", low):
        add("subbottom")
    if re.search(r"\badcp\b|acoustic doppler current profiler", low):
        add("adcp")
    if re.search(r"\busbl\b|\bhipap\b|\bgaps\b|ranger\s*(2|ii)\b", low):
        add("usbl")
    if re.search(r"\ba-?frame\b|\bu-frame\b|\bt-frame\b", low):
        add("a_frame")
    if re.search(r"\bcranes?\b|\bderrick\b", low):
        add("cranes")
    if re.search(r"ctd winch|hydrographic winch|hydro winch|heave-compensated ctd", low):
        add("ctd_winch")
    if re.search(r"trawl winch", low):
        add("trawl_winch")
    if re.search(r"traction winch", low):
        add("traction_winch")
    if re.search(r"\bcor(er|ing)\b|piston core|box-core|box core", low):
        add("coring")
    if re.search(r"moon\s*pool", low):
        add("moon_pool")
    if re.search(r"\brosette\b|\bcarousel\b|ctd-rosette|niskin", low) and "cospolich" not in low:
        add("ctd_rosette")
    if re.search(r"thermosalinograph|\btsg\b|flow-through seawater|underway seawater|flow-through saltwater", low):
        add("underway_seawater")
    if re.search(r"met station|meteorological package|meteorological sensor|meteorological data|automatic weather station", low):
        add("met_package")
    if re.search(r"gravimeter|gravity meter|\bbgm-?\s?3\b", low):
        add("gravimeter")
    if re.search(r"magnetometer|\bseasp y\b|\bseaspy\b", low):
        add("magnetometer")
    if re.search(r"\bxbts?\b|expendable bathythermograph", low):
        add("xbt")
    if re.search(r"\bwamos\b|\bwave radar\b", low):
        add("wave_radar")
    if re.search(r"\bseismic\b|\bairgun\b|seismic streamer", low):
        add("seismic")
    if re.search(r"\brov\b|remotely operated vehicle", low):
        add("rov")
    if re.search(r"\bauv\b|autonomous underwater vehicle", low):
        add("auv")
    if re.search(r"\bhov\b|human occupied|submersible|\balvin\b", low):
        add("hov")
    if re.search(r"dynamic positioning|\bdp\s?[12]\b|\bkpos\b", low):
        add("dp")
    if re.search(r"ice class|icebreaking|ice-strength|ice strengthened", low):
        add("ice_class")
    # "WET Labs" is a sensor manufacturer, not a wet laboratory.
    lab_text = re.sub(r"\bwet\s*labs\b", " ", low)
    lab_text = re.sub(r"\bwetlabs\b", " ", lab_text)
    if re.search(r"\blabs?\b|\blaborator", lab_text) or re.search(r"fume hood|labvan|laboratory container", low):
        add("labs")
    if re.search(r"science berth", low):
        add("science_berths")
    # de-dupe preserving order
    seen = set()
    out = []
    for cat, ver in hits:
        if cat in seen:
            continue
        seen.add(cat)
        out.append((cat, ver))
    return out


def detail_for(cat, text):
    extra = ""
    if cat == "multibeam":
        d = depth_note(text)
        if d:
            extra = " (" + d + ")"
    if cat == "adcp" and re.search(r"hull|vessel-mounted|under-hull|gondola", text, re.I):
        extra = " (hull or vessel mount stated)"
    return clip(text + extra)


def mfp_hits(row):
    name = row.get("Name") or ""
    model = row.get("ModelNumber") or ""
    typ = (row.get("Type") or "").strip()
    maker = row.get("Manufacturer") or ""
    blob = " ".join(x for x in (typ, name, model, maker) if x)
    low = blob.lower()
    hits = []

    def add(cat, ver="compiled"):
        hits.append(cat)

    ek = bool(re.search(r"\bek\s?60\b|\bek\s?80\b", low))
    if ek:
        add("fisheries_ek")
    if re.search(r"\bmultibeam\b|\bem\s*\d{3,4}\b|\bseabat\b", low) and not ek:
        add("multibeam")
    if re.search(r"\bsinglebeam\b|\bsingle-beam\b", name.lower()) and typ.lower().startswith("echo"):
        add("singlebeam")
    if typ.lower().startswith("sub bottom"):
        if re.search(r"3260|geopulse|chirp|sub-?bottom", low) and not ek:
            add("subbottom")
        elif re.search(r"\bsinglebeam\b", name.lower()) and re.search(r"3260|knudsen", low):
            add("subbottom")
    if re.search(r"\badcp\b", name.lower()) or typ.strip().upper() == "ADCP":
        add("adcp")
    if re.search(r"\busbl\b|\bhipap\b|ranger\s*(ii|2)\b", low):
        add("usbl")
    if typ.lower().startswith("rosette") or re.search(r"\brosette\b|\bcarousel\b", name.lower()):
        if "cospolich" not in low and re.search(r"rosette|carousel|sbe|sea-bird|bottle", low):
            add("ctd_rosette")
    if re.search(r"\btsg\b|thermosalinograph", name.lower()) and not re.search(r"sbe-?\s?43\b", low):
        add("underway_seawater")
    if re.search(r"metstation|met station", name.lower()):
        add("met_package")
    if re.search(r"gravimeter", low):
        add("gravimeter")
    if re.search(r"magnetometer", low):
        add("magnetometer")
    if re.search(r"\bxbts?\b|expendable bathythermograph", low):
        add("xbt")
    if re.search(r"\bwamos\b|\bwave radar\b", low):
        add("wave_radar")
    if typ.lower() == "source" and re.search(r"airgun|gunlink|seismic", low):
        add("seismic")
    if re.search(r"\bdas, seismic\b|streamer system", low):
        add("seismic")
    if re.search(r"\bcorer\b", name.lower()) or typ.lower() in {
        "gravity corer", "piston corer", "box corer", "multicorer", "kasten corer", "vibro corer"
    }:
        if "sediment grab" not in typ.lower():
            add("coring")
    if re.search(r"ctd winch", low):
        add("ctd_winch")
    if re.search(r"trawl winch", low):
        add("trawl_winch")
    if re.search(r"traction winch", low):
        add("traction_winch")
    if re.search(r"fume hood|laboratory container|labvan", low):
        add("labs")
    # unique
    out = []
    for c in hits:
        if c not in out:
            out.append(c)
    label = ", ".join(x for x in (maker, name, model) if x)
    return out, clip(label or blob)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--mfp", type=Path, default=None, help="Public MFP inventory JSON")
    args = ap.parse_args()
    vessels = json.loads((ROOT / "data/vessels.json").read_text())
    by_name = defaultdict(list)
    by_id = {}
    for v in vessels:
        by_id[v["id"]] = v
        by_name[norm(v.get("name") or "")].append(v["id"])

    def resolve(name):
        ids = by_name.get(norm(name), [])
        return ids[0] if len(ids) == 1 else None

    store = Store()

    # --- compiled equipment records (the previous search covered these four ships) ---
    eq = json.loads((ROOT / "data/equipment.json").read_text())
    before = defaultdict(set)
    for vid, rec in eq["vessels"].items():
        for it in rec.get("items") or []:
            if it.get("status") == "removed":
                continue
            blob = " ".join(str(it.get(k) or "") for k in ("name", "make", "model", "specs"))
            url = ((it.get("prov") or {}).get("source_url")) or ""
            accessed = ((it.get("prov") or {}).get("at")) or "2026-11-19"
            for cat, ver in classify_phrase(blob):
                before[cat].add(vid)
                store.add(vid, cat, detail_for(cat, blob), url, accessed, ver, "Compiled equipment record")

    # --- vessel_extra groups, specs, launch and recovery ---
    extra = json.loads((ROOT / "data/vessel_extra.json").read_text())
    for vid, rec in (extra.get("vessels") or {}).items():
        if vid not in by_id:
            continue
        for g in rec.get("equipment") or []:
            url = g.get("source_url") or ""
            for item in g.get("items") or []:
                for cat, ver in classify_phrase(str(item)):
                    store.add(vid, cat, detail_for(cat, str(item)), url, "2026-11-28", ver, "Vessel profile equipment list")
        for spec in rec.get("specs") or []:
            label = spec.get("label") or ""
            val = spec.get("value") or ""
            url = spec.get("source_url") or ""
            low = label.lower()
            if not val or re.search(r"not confirmed|not stated|unknown", val, re.I):
                continue
            if low.startswith("endurance"):
                store.add(vid, "endurance", clip(label + ": " + val), url, "2026-11-28", "compiled", "Vessel profile specification")
            elif low == "science berths":
                store.add(vid, "science_berths", clip(val), url, "2026-11-28", "compiled", "Vessel profile specification")
            elif low == "dynamic positioning":
                store.add(vid, "dp", clip(val), url, "2026-11-28", "compiled", "Vessel profile specification")
            elif low in ("ice class", "icebreaking"):
                store.add(vid, "ice_class", clip(label + ": " + val), url, "2026-11-28", "compiled", "Vessel profile specification")
        lr = rec.get("launch_recovery") or {}
        srcs = {s.get("id"): s for s in (lr.get("sources") or []) if isinstance(s, dict)}
        for key, cat in (("a_frame_swl", "a_frame"), ("lars", "a_frame"), ("crane_swl", "cranes")):
            fld = lr.get(key)
            if not isinstance(fld, dict):
                continue
            text = str(fld.get("text") or fld.get("value") or "")
            if cat == "a_frame" and key == "lars" and not re.search(r"a-?frame|u-frame|t-frame", text, re.I):
                continue
            if not text:
                continue
            sid = fld.get("source_id")
            src = srcs.get(sid) or {}
            url = src.get("url") or ""
            ver = "compiled" if fld.get("verified") else "unverified"
            store.add(vid, cat, detail_for(cat, text), url, str(src.get("checked") or "2026-11-28")[:10], ver, src.get("title") or "Launch and recovery note")

    # --- platform support ships ---
    plats = json.loads((ROOT / "data/platforms.json").read_text())
    sources = plats.get("sources") or {}
    class_cat = {"ROV": "rov", "HROV": "rov", "AUV": "auv", "HOV": "hov"}
    for p in plats.get("platforms") or []:
        cat = class_cat.get(p.get("platform_class"))
        if not cat:
            continue
        for e in p.get("support_vessels") or []:
            vid = e.get("vessel_id")
            if not vid or vid not in by_id:
                continue
            sid = e.get("source_id")
            src = sources.get(sid) or {}
            url = src.get("url") or ""
            ver = "compiled" if e.get("verified") else "unverified"
            detail = clip((p.get("name") or cat) + ": " + (e.get("evidence") or e.get("role") or ""))
            store.add(vid, cat, detail, url, str(e.get("date") or src.get("accessed") or "2026-11-26")[:10], ver, src.get("title") or "Platform registry")

    # --- R2R instrument rows already stored for three ships ---
    raw = (ROOT / "data/r2r.js").read_text()
    r2r = json.loads(raw[raw.index("{") : raw.rindex("}") + 1])
    r2r_fetched = str(r2r.get("fetched") or "2026-11-18")[:10]
    for vid, rec in (r2r.get("vessels") or {}).items():
        if vid not in by_id:
            continue
        url = "https://www.rvdata.us/search/vessel/" + str(rec.get("r2r_id") or "").replace(" ", "%20")
        fields = rec.get("eqf") or []
        for row in rec.get("eq") or []:
            obj = dict(zip(fields, row))
            typ = str(obj.get("type") or "")
            model = str(obj.get("model") or "")
            make = str(obj.get("make") or "")
            blob = " ".join((typ, make, model))
            mapped = []
            tl = typ.lower()
            if tl == "multibeam" and not re.search(r"ek\s?80|ek\s?60", model, re.I):
                mapped.append("multibeam")
            if tl == "singlebeam":
                mapped.append("singlebeam")
            if tl in ("splitbeam", "multibeam") and re.search(r"ek\s?80|ek\s?60", model, re.I):
                mapped.append("fisheries_ek")
            if tl == "subbottom":
                mapped.append("subbottom")
            if tl == "adcp":
                mapped.append("adcp")
            if tl == "usbl":
                mapped.append("usbl")
            if tl == "tsg":
                mapped.append("underway_seawater")
            if tl == "metstation":
                mapped.append("met_package")
            if tl == "gravimeter":
                mapped.append("gravimeter")
            if tl == "magnetometer":
                mapped.append("magnetometer")
            if tl == "expendableprobe":
                mapped.append("xbt")
            if tl == "waveradar":
                mapped.append("wave_radar")
            for cat in mapped:
                store.add(vid, cat, detail_for(cat, blob), url, r2r_fetched, "compiled", "Rolling Deck to Repository vessel instrument list")

    # --- public MFP inventory, ship base location only ---
    if args.mfp and args.mfp.exists():
        mfp = json.loads(args.mfp.read_text())
        rows = mfp["Data"] if isinstance(mfp, dict) else mfp
        missed = set()
        for row in rows:
            loc = str(row.get("BaseLocation") or "")
            if not loc.startswith("Ship"):
                continue
            ship = loc.split("->")[-1].strip()
            vid = resolve(ship)
            if not vid:
                missed.add(ship)
                continue
            cats, label = mfp_hits(row)
            ver = "unverified" if row.get("PooledEquipment") else "compiled"
            for cat in cats:
                store.add(vid, cat, detail_for(cat, label), MFP_URL, ACCESSED, ver, "U.S. ARF public equipment inventory (Marine Facilities Planning)")
        if missed:
            print("MFP names not matched:", sorted(missed))
        # Sikuliaq caveat
        sik = resolve("Sikuliaq")
        if sik:
            store.note(sik, "Every Sikuliaq row in the public MFP inventory is flagged pooled. They are included because the base location is the ship, and each of those items is marked unverified.")

    # --- NOAA OMAO pages and operator paragraphs read on 2026-11-30 ---
    # Each tuple is (category, detail, verification). Wording is taken from the page.
    pages = {
        "MV-0138": ("https://www.omao.noaa.gov/marine-operations/ships/bell-m-shimada", [
            ("multibeam", "Multibeam echo sounder (MBES) for fish and for seafloor mapping. Depth class not stated.", "compiled"),
            ("labs", "Wet lab for sorting, weighing, and measuring fish.", "compiled"),
            ("endurance", "Endurance: 40 days.", "compiled"),
        ]),
        "MV-0310": ("https://www.omao.noaa.gov/marine-operations/ships/fairweather", [
            ("multibeam", "Multibeam echo sounders for depth measurement. Depth class not stated.", "compiled"),
            ("endurance", "Endurance: 30 days.", "compiled"),
        ]),
        "MV-0316": ("https://www.omao.noaa.gov/marine-operations/ships/ferdinand-r-hassler", [
            ("multibeam", "Multibeam echo sounders for depth measurement. Depth class not stated.", "compiled"),
            ("a_frame", "Stern A-frame.", "compiled"),
            ("cranes", "Knuckle boom crane.", "compiled"),
            ("labs", "Dry lab configured for hydrographic data acquisition.", "compiled"),
            ("endurance", "Endurance: 14 days.", "compiled"),
        ]),
        "MV-0369": ("https://www.omao.noaa.gov/marine-operations/ships/gordon-gunter", [
            ("labs", "Four laboratories: wet lab, dry lab, hydro-chem lab, and computer lab.", "compiled"),
            ("endurance", "Endurance: 30 days.", "compiled"),
        ]),
        "MV-0403": ("https://www.omao.noaa.gov/marine-operations/ships/henry-b-bigelow", [
            ("multibeam", "Multibeam echo sounder (MBES) for fish, plankton, and the sea floor. Depth class not stated.", "compiled"),
            ("singlebeam", "Vertical beam echo sounder (VBES).", "compiled"),
            ("labs", "Wet lab.", "compiled"),
            ("endurance", "Endurance: 40 days.", "compiled"),
        ]),
        "MV-0673": ("https://www.omao.noaa.gov/marine-operations/ships/nancy-foster", [
            ("multibeam", "Multibeam echo sounder. Depth class not stated.", "compiled"),
            ("singlebeam", "Single beam echo sounder.", "compiled"),
            ("fisheries_ek", "Echo sounder system for fish stock assessment. The page does not name EK60 or EK80.", "unverified"),
            ("underway_seawater", "Thermosalinograph.", "compiled"),
            ("dp", "Dynamic positioning, described for AUV and ROV deployment.", "compiled"),
            ("auv", "Dynamic positioning for deployment of autonomous underwater vehicles.", "compiled"),
            ("rov", "Dynamic positioning for deployment of remotely operated vehicles.", "compiled"),
            ("labs", "Wet and dry laboratories.", "compiled"),
            ("endurance", "Endurance: 14 days.", "compiled"),
        ]),
        "MV-0751": ("https://www.omao.noaa.gov/marine-operations/ships/okeanos-explorer", [
            ("multibeam", "Multibeam sonar for seafloor mapping. Depth class not stated on this page.", "compiled"),
            ("singlebeam", "Single beam sonar.", "compiled"),
            ("rov", "A remotely operated vehicle uses the maps for further exploration.", "compiled"),
            ("endurance", "Endurance: 40 days.", "compiled"),
        ]),
        "MV-0760": ("https://www.omao.noaa.gov/marine-operations/ships/oregon-ii", [
            ("endurance", "Endurance: 33 days. The page describes trawls and longlines but does not name a trawl winch.", "compiled"),
        ]),
        "MV-0763": ("https://www.omao.noaa.gov/marine-operations/ships/oscar-dyson", [
            ("fisheries_ek", "Acoustic echosounders to detect fish and invertebrates. The page does not name EK60 or EK80.", "unverified"),
            ("endurance", "Endurance: 40 days.", "compiled"),
        ]),
        "MV-0764": ("https://www.omao.noaa.gov/marine-operations/ships/oscar-elton-sette", [
            ("a_frame", "One A-frame, plus two J-frames.", "compiled"),
            ("trawl_winch", "Deep-sea trawl winches, and two deep-ocean winches.", "compiled"),
            ("labs", "Wet, dry, hydro-chemistry, and computer laboratories.", "compiled"),
            ("endurance", "Endurance: 60 days.", "compiled"),
        ]),
        "MV-0803": ("https://www.omao.noaa.gov/marine-operations/ships/pisces", [
            ("multibeam", "Multibeam echo sounder (MBES) for the water column and the sea floor. Depth class not stated.", "compiled"),
            ("cranes", "Two extendible boom cranes, each lifting 8,000 pounds.", "compiled"),
            ("labs", "Fish laboratory.", "compiled"),
            ("endurance", "Endurance: 40 days.", "compiled"),
        ]),
        "MV-0876": ("https://www.omao.noaa.gov/marine-operations/ships/rainier", [
            ("multibeam", "Multibeam echo sounders. Five launches use shallow-water multibeam echo sounders.", "compiled"),
            ("endurance", "Endurance: 22 days.", "compiled"),
        ]),
        "MV-0882": ("https://www.omao.noaa.gov/marine-operations/ships/reuben-lasker", [
            ("fisheries_ek", "Multi-frequency scientific sonars that can distinguish fish types and estimate biomass. The page does not name EK60 or EK80.", "unverified"),
            ("dp", "Dynamic positioning system to hold a track or a fixed position.", "compiled"),
            ("met_package", "Meteorological data collection systems.", "compiled"),
            ("labs", "Wet and dry labs.", "compiled"),
            ("endurance", "Endurance: 40 days.", "compiled"),
        ]),
        "MV-0894": ("https://www.omao.noaa.gov/marine-operations/ships/ronald-h-brown", [
            ("multibeam", "Multibeam echo sounder. Depth class not stated on this page.", "compiled"),
            ("subbottom", "Sub-bottom profiler.", "compiled"),
            ("adcp", "Acoustic Doppler current profiler. Mount not stated on this page.", "compiled"),
            ("dp", "Dynamic positioning system, hold within a 300-foot radius.", "compiled"),
            ("labs", "Five primary laboratories and deck space for up to nine laboratory vans.", "compiled"),
            ("endurance", "Endurance: 60 days.", "compiled"),
        ]),
        "MV-1064": ("https://www.omao.noaa.gov/marine-operations/ships/thomas-jefferson", [
            ("multibeam", "Multibeam echo sounders for depth measurement. Depth class not stated.", "compiled"),
            ("endurance", "Endurance: 45 days.", "compiled"),
        ]),
        "MV-0112": ("https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/", [
            ("hov", "Specifically outfitted for launching and servicing the Alvin human occupied submersible.", "compiled"),
            ("labs", "Six science labs and storage spaces.", "compiled"),
            ("cranes", "Three cranes. The same paragraph says three winches without naming the winch type.", "compiled"),
        ]),
        "MV-0893": ("https://scripps.ucsd.edu/ships/revelle", [
            ("multibeam", "Deep- and shallow-water multibeam mapping systems on an under-hull acoustics gondola.", "compiled"),
            ("subbottom", "Sub-bottom profiler on the under-hull gondola.", "compiled"),
            ("adcp", "Several acoustic Doppler current profilers on the under-hull gondola (hull mount stated).", "compiled"),
        ]),
        "MV-0789": ("https://lumcon.edu/rv-pelican/", [
            ("labs", "Wet and dry lab use, and four laboratories.", "compiled"),
            ("ctd_rosette", "Hydrographic casts with CTD-rosette systems.", "compiled"),
            ("coring", "Large box-core sampling and piston cores.", "compiled"),
            ("seismic", "Shallow seismic surveys.", "compiled"),
            ("rov", "ROV operations.", "compiled"),
            ("science_berths", "Capable of taking 14 scientists to sea.", "compiled"),
            ("endurance", "Periods up to three weeks.", "compiled"),
        ]),
    }
    for vid, (url, items) in pages.items():
        if vid not in by_id:
            print("missing vessel", vid)
            continue
        for cat, detail, ver in items:
            store.add(vid, cat, detail, url, ACCESSED, ver, "Operator or NOAA ship page")

    out_vessels = {}
    for vid in sorted(store.vessels, key=lambda i: (by_id.get(i, {}).get("name") or i)):
        rec = store.vessels[vid]
        items = []
        for cat in sorted(rec["items"], key=lambda c: c):
            slot = rec["items"][cat]
            items.append({
                "category": cat,
                "detail": clip("; ".join(slot["details"]), 500),
                "verification": slot["verification"],
                "source_url": slot["source_url"],
                "accessed": slot["accessed"],
            })
        entry = {
            "vessel_id": vid,
            "sources": sorted(rec["sources"].values(), key=lambda s: s["url"]),
            "items": items,
        }
        if rec.get("note"):
            entry["note"] = rec["note"]
        out_vessels[vid] = entry

    caps = {
        "schema": "rv-equipment-capabilities/1",
        "updated": ACCESSED,
        "license": "CC BY 4.0",
        "attribution": "Data compiled by Doug White / researchvessels.org",
        "note": (
            "Category keys from data/equipment_categories.json, one row per category per vessel. "
            "Built from the four compiled equipment records, vessel profile equipment and specs, "
            "R2R instrument lists already in data/r2r.js, platform support-ship links, the public "
            "Marine Facilities Planning equipment inventory (ship base location only), and NOAA OMAO "
            "plus operator pages read on " + ACCESSED + ". verification is compiled when the source "
            "names the capability, and unverified when the model or the mount is not named or a pooled "
            "flag makes the assignment uncertain. The private NSF Ship Condition Form database is not a source. "
            "Personal contact details are not stored."
        ),
        "sources": [
            {"id": "equipment", "title": "Compiled on-board equipment records (four ships)", "url": "https://www.rvdata.us/", "accessed": "2026-11-19"},
            {"id": "mfp", "title": "U.S. Academic Research Fleet public equipment inventory", "url": MFP_URL, "api": MFP_API, "accessed": ACCESSED},
            {"id": "r2r", "title": "Rolling Deck to Repository vessel instrument lists", "url": "https://www.rvdata.us/", "accessed": r2r_fetched},
            {"id": "noaa", "title": "NOAA OMAO ship pages", "url": "https://www.omao.noaa.gov/marine-operations/ship-finder", "accessed": ACCESSED},
            {"id": "platforms", "title": "Platform registry support-ship lists", "url": "https://researchvessels.org/platforms.html", "accessed": "2026-11-26"},
        ],
        "vessels": out_vessels,
    }

    (ROOT / "data/equipment_categories.json").write_text(json.dumps(CATEGORIES, indent=1, ensure_ascii=False) + "\n")
    (ROOT / "data/equipment_capabilities.json").write_text(json.dumps(caps, indent=1, ensure_ascii=False) + "\n")
    (ROOT / "data/equipment_categories.js").write_text(
        "/* Generated from data/equipment_categories.json. Do not edit. */\nwindow.RV_EQ_CATS="
        + json.dumps(CATEGORIES, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )
    (ROOT / "data/equipment_capabilities.js").write_text(
        "/* Generated from data/equipment_capabilities.json. Do not edit. */\nwindow.RV_EQ_CAPS="
        + json.dumps(caps, ensure_ascii=False, separators=(",", ":"))
        + ";\n"
    )

    # summary
    from collections import Counter
    cat_n = Counter()
    cat_u = Counter()
    src_n = Counter()
    for vid, rec in out_vessels.items():
        for it in rec["items"]:
            cat_n[it["category"]] += 1
            if it["verification"] != "compiled":
                cat_u[it["category"]] += 1
            host = re.sub(r"^https?://([^/]+).*", r"\1", it["source_url"])
            src_n[host] += 1
    print("vessels", len(out_vessels), "items", sum(cat_n.values()))
    print("BEFORE vessels", len(eq["vessels"]), "categories", {k: len(v) for k, v in sorted(before.items())})
    print("AFTER per category (unverified in parens)")
    for g in CATEGORIES["groups"]:
        for c in g["categories"]:
            k = c["key"]
            print(f"  {k:20} {cat_n[k]:3}  unverified {cat_u[k]}")
    print("source hosts (item rows)")
    for h, n in src_n.most_common():
        print(f"  {n:4} {h}")


if __name__ == "__main__":
    main()
