#!/usr/bin/env python3
"""Promote the Stage A review inventory to production data/underway_sensors.json.

Applies the owner's Stage B decisions: UH / operator / MAC models are current;
R2R and MFP extra or predecessor models are historical. Unknown categories stay
in the review file and are omitted from display. This file is loaded by the site.

    python3 tools/build_underway_sensors.py
    python3 tools/build_underway_sensors.py --self-test
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path
from urllib.parse import urlsplit

TOOLS = Path(__file__).resolve().parent
if str(TOOLS) not in sys.path:
    sys.path.insert(0, str(TOOLS))
import build_underway_sensors_candidates as CAND  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]
CANDIDATES = ROOT / "data" / "review" / "underway_sensors_candidates.json"
OUT_JSON = ROOT / "data" / "underway_sensors.json"
OUT_JS = ROOT / "data" / "underway_sensors.js"
SCHEMA = "rv-underway-sensors/1"
AS_OF = "2026-12-05"
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ID_RE = re.compile(r"^MV-\d{4}$")
DASH = re.compile("[\u2013\u2014]")
HTTPS = re.compile(r"^https://")

CATEGORIES = [
    "hull_adcp",
    "meteorological_package",
    "underway_seawater",
    "echosounder",
    "gravimeter",
    "magnetometer",
    "gnss_attitude",
    "data_acquisition",
]

LABELS = {
    "hull_adcp": "Hull ADCP",
    "meteorological_package": "Meteorological package",
    "underway_seawater": "Thermosalinograph and flow-through seawater",
    "echosounder": "Echosounders and sub-bottom",
    "gravimeter": "Gravimeter",
    "magnetometer": "Magnetometer",
    "gnss_attitude": "GNSS, heading, and attitude",
    "data_acquisition": "Underway data acquisition",
}

# Extra notes the owner asked to print on the public page.
CATEGORY_NOTES = {
    ("MV-0923", "hull_adcp"): (
        "A 600 kHz unit has also been listed (MFP, cruise planning manual)."
    ),
    ("MV-0923", "data_acquisition"): (
        "Sources disagree on the NOAA SCS version (manual 4.6, MFP 4.9.1.4369). "
        "Version strings stay in notes only."
    ),
    ("MV-1063", "echosounder"): (
        "Current deep-water multibeam is Kongsberg EM124 (December 2025 SAT report). "
        "The MAC sonar field still listed EM302 at the time of this inventory."
    ),
}

PREFERRED = {"uh", "mac", "operator"}
EXTRA_KIND = {"r2r", "mfp"}


def dash_ok(text: str) -> bool:
    return not DASH.search(text or "")


def host_of(url: str) -> str:
    try:
        return (urlsplit(url).hostname or "").lower()
    except ValueError:
        return ""


def source_kind(url: str) -> str:
    host = host_of(url)
    if host.endswith("currents.soest.hawaii.edu"):
        return "uh"
    if host.endswith("mac.unols.org"):
        return "mac"
    if host.endswith("mfp.us"):
        return "mfp"
    if host.endswith("rvdata.us"):
        return "r2r"
    if host.endswith("omao.noaa.gov") or host.endswith("scsshore.noaa.gov"):
        return "operator"
    if host.endswith("repository.library.noaa.gov"):
        return "operator"
    if any(
        host.endswith(h)
        for h in (
            "whoi.edu",
            "skio.uga.edu",
            "earth.miami.edu",
            "soest.hawaii.edu",
            "scripps.ucsd.edu",
            "unols.org",
            "bios.asu.edu",
            "udel.edu",
            "umn.edu",
            "uaf.edu",
            "udel.edu",
        )
    ):
        return "operator"
    return "other"


def dated_noaa_sheet(row: dict) -> bool:
    blob = " ".join([str(row.get("source_name") or ""), str(row.get("source_url") or "")])
    return bool(re.search(r"\b(2013|2014|2015|2016|2017|2018)\b", blob))


def named(row: dict) -> bool:
    make = str(row.get("make") or "")
    model = str(row.get("model") or "")
    return make not in ("", "unknown") or model not in ("", "unknown")


def model_key(row: dict) -> str:
    cat = row.get("system_category")
    model = str(row.get("model") or "")
    if cat == "hull_adcp":
        key = CAND.adcp_key(model)
        if key in {
            "os150", "os75", "os38", "wh1200", "wh600", "wh300",
            "nb300", "vm150", "vm300",
        }:
            return key
        t = CAND.norm_token(model)
        for hz, code in (
            ("1200", "wh1200"),
            ("600", "wh600"),
            ("300", "wh300"),
            ("150", "os150"),
            ("75", "os75"),
            ("38", "os38"),
        ):
            if hz in t:
                return code
        return key or t
    if cat == "echosounder":
        return CAND.mb_key(model) or CAND.norm_token(model)
    if cat == "data_acquisition":
        t = CAND.norm_token(make_model(row))
        if "uhdas" in t:
            return "uhdas"
        if t == "scs" or t.startswith("noaascs") or t.endswith("scs"):
            return "scs"
        return t
    return CAND.norm_token(make_model(row))


def make_model(row: dict) -> str:
    make = str(row.get("make") or "").strip()
    model = str(row.get("model") or "").strip()
    if make in ("", "unknown") and model in ("", "unknown"):
        return "unknown"
    if make in ("", "unknown"):
        return model
    if model in ("", "unknown"):
        return make
    return make + " " + model


def permanently_installed(row: dict) -> bool:
    text = " ".join(
        [
            str(row.get("notes") or ""),
            str(row.get("source_name") or ""),
        ]
    )
    return bool(
        re.search(
            r"permanently installed|hull-mounted magnetometer|installed magnetometer",
            text,
            re.I,
        )
    )


def launch_sonar(row: dict) -> bool:
    if row.get("vessel_id") != "MV-0876":
        return False
    model = str(row.get("model") or "")
    return bool(re.search(r"7125|8125", model))


def scs_versioned(row: dict) -> bool:
    if row.get("system_category") != "data_acquisition":
        return False
    model = str(row.get("model") or "")
    return row.get("make") == "NOAA" and model.startswith("SCS") and model != "SCS"


def savannah_600(row: dict) -> bool:
    if row.get("vessel_id") != "MV-0923" or row.get("system_category") != "hull_adcp":
        return False
    return "600" in str(row.get("model") or "")


def thompson_em302(row: dict) -> bool:
    if row.get("vessel_id") != "MV-1063" or row.get("system_category") != "echosounder":
        return False
    return model_key(row) == "em302"


def kind_rank(kind: str) -> int:
    return {"uh": 0, "mac": 1, "operator": 2, "other": 3, "r2r": 4, "mfp": 5}.get(kind, 9)


def apply_decisions(candidates: list[dict]) -> list[dict]:
    out = []
    for raw in candidates:
        row = dict(raw)
        kind = source_kind(str(row.get("source_url") or ""))
        row["source_kind"] = kind
        row["display"] = True
        if row.get("fill") == "unknown_absent":
            row["display"] = False
        if row.get("system_category") == "magnetometer" and not permanently_installed(row):
            row["display"] = False
            row["permanence"] = "unconfirmed"
        if launch_sonar(row):
            row["display"] = False
            row["mount"] = "launch"
        if savannah_600(row):
            row["display"] = False
            row["status"] = "historical"
        if scs_versioned(row) and row.get("vessel_id") == "MV-0923":
            row["display"] = False
            notes = str(row.get("notes") or "")
            ver = str(row.get("model") or "")
            extra = "Version listed as " + ver + "."
            row["notes"] = (notes + " " + extra).strip()
            row["model"] = "SCS"
        out.append(row)

    by = defaultdict(list)
    for row in out:
        by[(row["vessel_id"], row["system_category"])].append(row)

    for (_vid, _cat), recs in by.items():
        preferred_keys = set()
        for row in recs:
            if not row.get("display"):
                continue
            if row["source_kind"] not in PREFERRED:
                continue
            if dated_noaa_sheet(row):
                continue
            if thompson_em302(row):
                continue
            if named(row):
                preferred_keys.add(model_key(row))

        for row in recs:
            if not row.get("display") and row.get("status") == "historical":
                continue
            key = model_key(row) if named(row) else ""
            extra = row["source_kind"] in EXTRA_KIND
            dated = dated_noaa_sheet(row)
            if thompson_em302(row):
                row["status"] = "historical"
                continue
            if extra and preferred_keys and key and key in preferred_keys:
                # Same family as a preferred current model: keep in data, do not
                # repeat it on the current line.
                row["display"] = False
                if row.get("status") == "current":
                    row["status"] = "historical"
                continue
            if _cat == "data_acquisition":
                # Assumption 7: WHOI Calliope, BIOS METOC, Miami VIDS and similar
                # R2R acqsys rows coexist with UHDAS. Only unnamed R2R rows are
                # treated as extra historical.
                if extra and not named(row):
                    row["status"] = "historical"
                    row["display"] = False
                continue
            if (extra or dated) and preferred_keys and key and key not in preferred_keys:
                row["status"] = "historical"

        # One visible current row per model key: preferred source wins.
        current = [
            r
            for r in recs
            if r.get("display") and r.get("status") == "current" and named(r)
        ]
        best = {}
        for row in current:
            key = model_key(row)
            prev = best.get(key)
            if prev is None or kind_rank(row["source_kind"]) < kind_rank(prev["source_kind"]):
                best[key] = row
        for row in current:
            if best.get(model_key(row)) is not row:
                row["display"] = False
        if any(r.get("display") and r.get("status") == "current" and named(r) for r in recs):
            for row in recs:
                if row.get("status") == "current" and not named(row):
                    row["display"] = False

    return out


def public_item(row: dict) -> dict:
    item = {
        "id": row.get("id"),
        "system_category": row["system_category"],
        "component": row.get("component") or row["system_category"],
        "make": row.get("make") or "unknown",
        "model": row.get("model") or "unknown",
        "notes": row.get("notes") or "",
        "status": row.get("status") or "unknown",
        "source_url": row["source_url"],
        "source_name": row.get("source_name") or "source",
        "as_of": row["as_of"],
        "confidence": row.get("confidence") or "medium",
        "display": bool(row.get("display")),
        "source_kind": row.get("source_kind") or "other",
    }
    if row.get("permanence"):
        item["permanence"] = row["permanence"]
    if row.get("mount"):
        item["mount"] = row["mount"]
    return item


def build() -> dict:
    cand = json.loads(CANDIDATES.read_text(encoding="utf-8"))
    fleet = cand["vessels"]
    rows = apply_decisions(cand["candidates"])
    vessels = {}
    for ship in fleet:
        vid = ship["vessel_id"]
        items = [public_item(r) for r in rows if r["vessel_id"] == vid]
        notes = {}
        for cat in CATEGORIES:
            key = (vid, cat)
            if key in CATEGORY_NOTES:
                notes[cat] = CATEGORY_NOTES[key]
        shown = [
            i
            for i in items
            if i["display"] and i["status"] in ("current", "historical")
            and not (i["status"] == "historical" and not named(i) and i["make"] == "unknown")
        ]
        vessels[vid] = {
            "vessel_id": vid,
            "vessel": ship["name"],
            "fleet": ship["fleet"],
            "items": items,
            "category_notes": notes,
            "has_public_items": any(
                i["display"] and i["status"] == "current" and named(i)
                for i in items
            ) or any(i["display"] and i["status"] == "current" for i in items),
        }
        # Keep a lighter public payload: items still include hidden rows for
        # provenance tests, but the renderer uses display.
        _ = shown
    doc = {
        "schema": SCHEMA,
        "as_of": AS_OF,
        "license": "CC BY 4.0",
        "attribution": (
            "Compiled for ResearchVessels.org from public operator, UNOLS MAC, "
            "NOAA OMAO, R2R, and University of Hawaii pages. Stage B decisions "
            "applied 2026-12-05."
        ),
        "note": (
            "Production underway sensor inventory for the current UNOLS Academic "
            "Research Fleet and the 15 NOAA OMAO ships already in site data. "
            "UH UHDAS, operator, and MAC models are current. R2R and MFP extra "
            "or predecessor models are historical. Unknown categories are omitted "
            "from the vessel page. Magnetometers are shown only when a source "
            "says permanently installed. Rainier Reson 7125 and 8125 are launch "
            "systems and are not shown as hull sensors. Review provenance remains "
            "in data/review/underway_sensors_candidates.json."
        ),
        "unknown_policy": "hidden",
        "review": "data/review/underway_sensors_candidates.json",
        "system_categories": CATEGORIES,
        "labels": LABELS,
        "vessels": vessels,
        "counts": {
            "vessels": len(vessels),
            "items": sum(len(v["items"]) for v in vessels.values()),
            "display_current": sum(
                1
                for v in vessels.values()
                for i in v["items"]
                if i["display"] and i["status"] == "current"
            ),
            "display_historical": sum(
                1
                for v in vessels.values()
                for i in v["items"]
                if i["display"] and i["status"] == "historical"
            ),
        },
    }
    blob = json.dumps(doc)
    if DASH.search(blob):
        raise SystemExit("production file has em or en dash")
    if re.search(r"\bSpire\b", blob, re.I):
        raise SystemExit("forbidden vendor")
    if re.search(r"vesselconnect", blob, re.I):
        raise SystemExit("forbidden product name")
    for vid, rec in vessels.items():
        if not ID_RE.match(vid):
            raise SystemExit("bad vessel id " + vid)
        for item in rec["items"]:
            if not HTTPS.match(item["source_url"]) or not ISO.match(item["as_of"]):
                raise SystemExit("unsourced " + str(item.get("id")))
    return doc


def write_js(doc: dict) -> None:
    body = json.dumps(doc, ensure_ascii=True, separators=(",", ":"))
    header = (
        "/* Twin of data/underway_sensors.json. Do not edit. "
        "Underway systems for UNOLS and NOAA OMAO vessel pages. */\n"
        "window.RV_UNDERWAY="
    )
    OUT_JS.write_text(header + body + ";\n", encoding="utf-8")


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))

    doc = build()
    v = doc["vessels"]
    def items(vid, cat, status=None, display=None):
        out = [i for i in v[vid]["items"] if i["system_category"] == cat]
        if status is not None:
            out = [i for i in out if i["status"] == status]
        if display is not None:
            out = [i for i in out if i["display"] is display]
        return out

    ok("schema", doc["schema"] == SCHEMA)
    ok("30 ships", len(v) == 30)
    ok("unknown policy hidden", doc["unknown_policy"] == "hidden")
    atl_mb = items("MV-0112", "echosounder", "current", True)
    atl_keys = {i["model"] for i in atl_mb}
    ok("Atlantis EM124 current", any("EM124" in i["model"] for i in atl_mb))
    ok("Atlantis EM122 not current display", not any("EM122" in i["model"] for i in atl_mb))
    hist_mb = items("MV-0112", "echosounder", "historical")
    ok("Atlantis EM122 historical", any("EM122" in i["model"] for i in hist_mb))
    sav_da = items("MV-0923", "data_acquisition", "current", True)
    ok("Savannah SCS no version", any(i["make"] == "NOAA" and i["model"] == "SCS" for i in sav_da))
    ok("Savannah UHDAS stays current beside SCS", any("UHDAS" in (i["model"] or "") for i in sav_da))
    atl_da = items("MV-0112", "data_acquisition", "current", True)
    ok("Atlantis Calliope current beside UHDAS", any("Calliope" in (i["model"] or "") for i in atl_da) and any("UHDAS" in (i["model"] or "") for i in atl_da))
    ae_da = items("MV-0110", "data_acquisition", "current", True)
    ok("Atlantic Explorer METOC current beside UHDAS", any("METOC" in (i["model"] or "") for i in ae_da) and any("UHDAS" in (i["model"] or "") for i in ae_da))
    ok("Savannah no versioned SCS on current display", not any(
        i["display"] and i["status"] == "current" and "4." in i["model"]
        for i in v["MV-0923"]["items"]
        if i["system_category"] == "data_acquisition"
    ))
    sav_adcp = items("MV-0923", "hull_adcp", "current", True)
    models = " ".join(i["model"] for i in sav_adcp)
    ok("Savannah WH1200 and WH300 current", "WH1200" in models and "WH300" in models)
    ok("Savannah operator kHz lines not duplicated", not any(
        i["display"] and i["status"] == "current" and "kHz" in i["model"]
        for i in sav_adcp
    ))
    ok("Savannah 600 kHz not current display", not any(
        i["display"] and i["status"] == "current" and "600" in i["model"]
        for i in v["MV-0923"]["items"]
        if i["system_category"] == "hull_adcp"
    ))
    ok("Savannah 600 kHz note", "600 kHz" in v["MV-0923"]["category_notes"].get("hull_adcp", ""))
    th_cur = items("MV-1063", "echosounder", "current", True)
    th_hist = items("MV-1063", "echosounder", "historical")
    ok("Thompson EM124 current", any("EM124" in i["model"] for i in th_cur))
    ok("Thompson EM302 historical", any("EM302" in i["model"] for i in th_hist))
    ok("Thompson EM302 not current display", not any(
        i["display"] and i["status"] == "current" and "EM302" in i["model"]
        for i in v["MV-1063"]["items"]
        if i["system_category"] == "echosounder"
    ))
    ok("no magnetometer display without permanence", not any(
        i["display"] and i["system_category"] == "magnetometer"
        for rec in v.values()
        for i in rec["items"]
    ))
    ok("Rainier 7125 not displayed", not any(
        i["display"] and "7125" in (i["model"] or "")
        for i in v["MV-0876"]["items"]
    ))
    ok("no dash", dash_ok(json.dumps(doc)))
    fails = [c for c in checks if not c[1]]
    print(
        "build_underway_sensors SUMMARY: "
        f"{len(checks) - len(fails)}/{len(checks)} passed"
        + ("; FAILED: " + " | ".join(f[0] for f in fails) if fails else "")
    )
    return 1 if fails else 0


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--self-test", action="store_true")
    args = p.parse_args(argv)
    if args.self_test:
        return self_test()
    doc = build()
    OUT_JSON.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    write_js(doc)
    print(
        f"wrote {OUT_JSON} vessels={doc['counts']['vessels']} "
        f"current={doc['counts']['display_current']} "
        f"historical={doc['counts']['display_historical']}"
    )
    print(f"wrote {OUT_JS}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
