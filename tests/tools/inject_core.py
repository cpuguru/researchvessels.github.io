#!/usr/bin/env python3
"""Hostile Core profile values on MV-0423 for the XSS clone.
Run after the other inject_*.py scripts: python3 tests/tools/inject_core.py /tmp/rv_xss_clone
Does not add a vessel, so fleet counts stay the same.
"""
import json
import sys
from pathlib import Path

DEST = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_core_xss")
P = '<img src=x onerror="window.__pwn=71"></script><script>window.__pwn=72</script>'


def read_js(name, var):
    t = (DEST / "data" / name).read_text(encoding="utf-8")
    i = t.index("window." + var + "=") + len("window." + var + "=")
    return json.loads(t[i:].rstrip().rstrip(";"))


def write_js(obj, name, var):
    body = (json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    (DEST / "data" / name).write_text("/* injected core */\nwindow." + var + "=" + body + ";\n", encoding="utf-8")


vessels = read_js("vessels.js", "RV_VESSELS")
hit = False
for v in vessels:
    if v.get("id") != "MV-0423":
        continue
    v["core"] = {
        "builder": "Yard " + P,
        "beam_m": {"value": "SECRETBEAM-1", "publish": False},
        "dp_class": "DP-1",
        "inspection_date": "PRIVDATE-998877",
        "last_overhaul": "PRIVDOCK-1",
        "last_drydock": "PRIVDRY-1",
        "contact_email": "hidden-person@example.com",
        "labs": [{
            "description": "Wet lab " + P,
            "use": "chemistry",
            "area_m2": 12,
            "air_conditioned": "yes",
            "serial": "SN-SHOULD-NOT-SHOW",
            "condition_rating": "4",
        }],
    }
    hit = True
    break
if not hit:
    raise SystemExit("MV-0423 not in vessels.js")
write_js(vessels, "vessels.js", "RV_VESSELS")

specs_path = DEST / "data" / "vessel_specs.js"
if specs_path.exists():
    specs = read_js("vessel_specs.js", "RV_VESSEL_SPECS")
    rec = (specs.get("vessels") or {}).get("MV-0423")
    if not rec:
        raise SystemExit("MV-0423 not in vessel_specs.js")
    fields = rec.setdefault("fields", {})
    fields["class_notation"] = {
        "value": "ABS " + P,
        "unit": None,
        "published": {"text": "ABS " + P, "number": None, "unit": None},
        "source_url": "https://example.org/hostile-class",
        "as_of": "2026-12-04",
    }
    fields["supports_hov"] = {
        "value": False,
        "unit": None,
        "published": {"text": "no HOV " + P, "number": None, "unit": None},
        "source_url": "https://example.org/hostile-hov",
        "as_of": "2026-12-04",
    }
    write_js(specs, "vessel_specs.js", "RV_VESSEL_SPECS")
print("core profile injection written")
