#!/usr/bin/env python3
"""Hostile owner, operator, agency and vessel-name values for the Fleet dashboards year filter.
Run after the other inject_*.py scripts: python3 tests/tools/inject_fleet.py /tmp/rv_xss_clone
"""
import json
import sys
from pathlib import Path

DEST = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_fleet_xss")
P = '<img src=x onerror="window.__pwn=61"></script><script>window.__pwn=62</script>'
Q = '"><img src=x onerror="window.__pwn=63">'
AG = 'NSF<img src=x onerror="window.__pwn=64">'


def read_js(name, var):
    t = (DEST / "data" / name).read_text(encoding="utf-8")
    i = t.index("window." + var + "=") + len("window." + var + "=")
    return json.loads(t[i:].rstrip().rstrip(";"))


def write_js(obj, name, var):
    body = (json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    (DEST / "data" / name).write_text("/* injected fleet */\nwindow." + var + "=" + body + ";\n", encoding="utf-8")


vessels = read_js("vessels.js", "RV_VESSELS")
vessels.append({
    "id": "MV-FLEET-EVIL",
    "name": "Fleet Evil " + P,
    "country": "Test",
    "status": "active",
    "type": "Vessel",
    "owner": "Evil Owner " + P,
    "operator": "Evil Operator " + Q,
    "len": 50,
    "built": "2000",
    "autonomy": "crewed",
    "vehicle_class": "ship",
})
write_js(vessels, "vessels.js", "RV_VESSELS")

cruises = read_js("cruises.js", "RV_CRUISES")
# fields: start, end, from, to, area, detail, discipline, agency, project
cruises["cruises"]["MV-FLEET-EVIL"] = [
    ["2003-06-01", "2003-06-10", "Port " + P, "Port B", P, P, P, AG, P],
]
write_js(cruises, "cruises.js", "RV_CRUISES")

fleets = read_js("fleet_memberships.js", "RV_FLEETS")
fleets.setdefault("memberships", []).append({
    "id": "evil",
    "label": "Evil Fleet " + P,
    "description": "Evil note " + P,
})
vmap = fleets.setdefault("vessels", {})
vmap["MV-FLEET-EVIL"] = ["evil"]
write_js(fleets, "fleet_memberships.js", "RV_FLEETS")
print("fleet injections written")
