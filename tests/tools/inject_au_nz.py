#!/usr/bin/env python3
"""Hostile values for the 2026-11-28 Australia / New Zealand fields (new vessel MV-1182, ICES codes, owners, aliases,
institutions aad/aims/esnz/csiro-mnf, status notes, links, resources) in the XSS clone.
Run after inject_xss_phase2.py: python3 tools/inject_au_nz.py /tmp/rv_xss/site"""
import json
import sys
from pathlib import Path

DEST = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_review_xss")
P = '<img src=x onerror="window.__pwn=51"></script><script>window.__pwn=52</script>'
Q = '"><img src=x onerror="window.__pwn=53">'
JS = "javascript:window.__pwn=54"


def read_js(name, var):
    t = (DEST / "data" / name).read_text(encoding="utf-8")
    i = t.index("window." + var + "=") + len("window." + var + "=")
    return json.loads(t[i:].rstrip().rstrip(";"))


def write_js(obj, name, var):
    body = (json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    (DEST / "data" / name).write_text("/* injected au_nz */\nwindow." + var + "=" + body + ";\n", encoding="utf-8")


V = read_js("vessels.js", "RV_VESSELS")
for v in V:
    if v["id"] == "MV-1182":      # Nuyina
        v.update({"name_variants": ["RSV Nuyina", P, Q, None, 7], "ices": P, "owner": Q, "operator": P, "homeport": Q + P, "built": P, "len": P, "url": JS,
                  "src": P, "imo": Q, "cs": P})
    if v["id"] == "MV-0437":      # Investigator: operator and ICES
        v.update({"operator": "CSIRO Marine National Facility" + P, "ices": Q, "berths": P})
    if v["id"] == "MV-0999":      # Solander
        v.update({"homeport": P, "owner": Q, "ices": ["09CX", P]})
    if v["id"] == "MV-0491":      # Kaharoa (retired)
        v.update({"status": "out of service" + P, "ices": P})
    if v["id"] == "MV-0334":
        v["name"] = "Franklin (sold to " + P + ")"
write_js(V, "vessels.js", "RV_VESSELS")

st = read_js("vessel_status.js", "RV_VSTATUS")
st["vessels"]["MV-1182"].update({"status_basis": "Basis " + P, "status_source": Q, "status_url": JS, "status_date": P, "schedule": {"kind": "operator", "label": P, "url": JS}})
st["vessels"]["MV-0491"].update({"status": "Retired", "status_basis": Q + P, "status_source": P, "status_url": "data:text/html," + P})
st["vessels"]["MV-0457"].update({"status_basis": P, "status_url": "vbscript:x"})
write_js(st, "vessel_status.js", "RV_VSTATUS")

ex = read_js("vessel_extra.js", "RV_EXTRA")
x = ex["vessels"]["MV-1182"]
x["identifiers"][0].update({"value": P, "note": Q, "source_url": JS})
x["identifiers"].append({"label": P, "value": Q, "source_url": "javascript:window.__pwn=55", "note": None})
x["specs"][0].update({"value": P, "source_url": JS, "note": Q})
x["equipment"][0].update({"group": P, "items": [P, Q, None, 3, {"a": 1}], "source_url": JS})
x["equipment"].append({"group": Q, "items": "not-a-list" + P, "source_url": "data:text/html," + P})
x["timeline"][0].update({"date": P, "event": Q, "source_url": JS})
x["relations"].append({"rel": "successor", "id": "MV-0118" + Q, "name": P, "text": P, "note": Q})
x["relations"].append({"rel": P, "id": "MV-0437", "text": Q, "note": P})
x["sources"].append({"title": P, "url": JS})
x["sources"].append({"title": Q, "url": "vbscript:x"})
for vid in ("MV-0491", "MV-0457", "MV-0118", "MV-1005"):
    ex["vessels"][vid]["status_note"] = {"text": "Note " + P, "sources": [{"title": P, "url": JS}, {"title": Q, "url": "https://evil.example/" + Q}]}
ex["vessels"]["MV-0437"]["identifiers"][0].update({"value": P, "note": Q})
ex["vessels"]["MV-0437"]["equipment"][0]["items"].append(P)
ex["vessels"]["MV-0999"]["specs"][0].update({"value": Q, "source_url": JS})
write_js(ex, "vessel_extra.js", "RV_EXTRA")

lk = read_js("vessel_links.js", "RV_LINKS")
lk["links"]["MV-1182"]["institution_url"] = JS
lk["links"]["MV-0999"]["institution_url"] = "https://evil.example/" + Q
write_js(lk, "vessel_links.js", "RV_LINKS")

ins = read_js("institutions.js", "RV_INSTITUTIONS")
for i in ins["institutions"]:
    if i["institution_id"] == "esnz":
        i.update({"name": "Earth Sciences New Zealand " + P, "short_name": Q, "aliases": ["NIWA", P, Q, None], "note": P, "url": JS, "ror_id": Q, "contact_url": JS,
                  "vessel_operator_match": ["NIWA Vessel Management Ltd", P], "source_ids": ["esnz-niwa-merger", P]})
    if i["institution_id"] == "aad":
        i.update({"note": Q, "url": "javascript:window.__pwn=56", "ror_id": P, "aliases": [P], "type": P, "country": Q})
    if i["institution_id"] == "aims":
        i.update({"name": P, "url": "data:text/html," + P, "vessel_ids": ["MV-0999", "MV-0176", P, Q]})
    if i["institution_id"] == "csiro-mnf":
        i.update({"aliases": ["CSIRO Marine and Atmospheric Research", P], "parent_id": "csiro" + Q, "note": P})
    if i["institution_id"] == "csiro":
        i["aliases"] = ["CSIRO Marine and Atmospheric Research", P, Q]
write_js(ins, "institutions.js", "RV_INSTITUTIONS")

pl = read_js("platforms.js", "RV_PLATFORMS")
pl["sources"]["aad-nuyina"].update({"title": P, "url": JS, "publisher": Q})
pl["sources"]["aims-vessels"].update({"title": Q, "url": "vbscript:x"})
write_js(pl, "platforms.js", "RV_PLATFORMS")

rs = read_js("resources.js", "RV_RESOURCES")
for g in rs["other_sites"]:
    for it in g["items"]:
        if it["url"].startswith("https://www.aims.gov.au/"):
            it.update({"title": P, "desc": Q, "url": JS, "region": P, "check": {"result": P, "status": Q, "date": P}})
        if it["url"].startswith("https://www.antarctica.gov.au/"):
            it.update({"title": Q, "desc": P})
for g in rs["research_links"]:
    for it in g["items"]:
        if it["url"].startswith("https://data.aad.gov.au/") or it["url"] == "https://portal.aodn.org.au/":
            it.update({"title": P, "desc": Q, "url": "vbscript:x"})
write_js(rs, "resources.js", "RV_RESOURCES")
(DEST / "data/resources.json").write_text(json.dumps(rs, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

po = read_js("ports.js", "RV_WPI")
po["home"]["MV-1182"] = P
po["home"]["MV-0999"] = Q
write_js(po, "ports.js", "RV_WPI")
print("au_nz injections written to", DEST)
