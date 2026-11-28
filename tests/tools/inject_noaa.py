#!/usr/bin/env python3
"""Hostile values for the 2026-11-28 NOAA fleet fields (hull, name_variants, Under Construction notes) in the XSS clone.
Run after inject_xss_phase2.py: python3 tools/inject_noaa.py /tmp/rv_xss/site"""
import json
import sys
from pathlib import Path

DEST = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_review_xss")
P = '<img src=x onerror="window.__pwn=41"></script><script>window.__pwn=42</script>'
Q = '"><img src=x onerror="window.__pwn=43">'


def read_js(name, var):
    t = (DEST / "data" / name).read_text(encoding="utf-8")
    i = t.index("window." + var + "=") + len("window." + var + "=")
    return json.loads(t[i:].rstrip().rstrip(";"))


def write_js(obj, name, var):
    body = (json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    (DEST / "data" / name).write_text("/* injected noaa */\nwindow." + var + "=" + body + ";\n", encoding="utf-8")


V = read_js("vessels.js", "RV_VESSELS")
for v in V:
    if v["id"] == "MV-0894":
        v.update({"hull": "R104" + P, "name_variants": ["Ron Brown", P, Q, None]})
    if v["id"] == "MV-0262":
        v.update({"hull": Q, "name_variants": "not-a-list" + P, "status": "under construction"})
write_js(V, "vessels.js", "RV_VESSELS")
st = read_js("vessel_status.js", "RV_VSTATUS")
st["vessels"]["MV-0262"].update({"status": "Under Construction", "status_basis": "Basis " + P, "status_source": Q})
write_js(st, "vessel_status.js", "RV_VSTATUS")
ex = read_js("vessel_extra.js", "RV_EXTRA")
x = ex["vessels"]["MV-0262"]
x["status_note"] = {"text": "Note " + P, "sources": [{"title": P, "url": "javascript:window.__pwn=44"}]}
x["relations"].append({"rel": "predecessor", "id": "MV-0751" + Q, "name": P, "text": P, "note": Q})
x["identifiers"][0]["note"] = P
write_js(ex, "vessel_extra.js", "RV_EXTRA")
print("noaa injections written to", DEST)
