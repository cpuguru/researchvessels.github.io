#!/usr/bin/env python3
"""Hostile values for the 2026-11-28 mooring fields (class, part_of, the seven mooring records, their sources, deployments,
endpoints, affiliations, support vessels, and the new institution bom) in the XSS clone.
Run after inject_au_nz.py: python3 tools/inject_moorings.py /tmp/rv_xss/site"""
import json
import sys
from pathlib import Path

DEST = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/rv_review_xss")
P = '<img src=x onerror="window.__pwn=61"></script><script>window.__pwn=62</script>'
Q = '"><img src=x onerror="window.__pwn=63">'
JS = "javascript:window.__pwn=64"
DT = "data:text/html," + P


def read_js(name, var):
    t = (DEST / "data" / name).read_text(encoding="utf-8")
    i = t.index("window." + var + "=") + len("window." + var + "=")
    return json.loads(t[i:].rstrip().rstrip(";"))


def write_js(obj, name, var):
    body = (json.dumps(obj, ensure_ascii=False, separators=(",", ":"))
            .replace("</", "<\\/").replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"))
    (DEST / "data" / name).write_text("/* injected moorings */\nwindow." + var + "=" + body + ";\n", encoding="utf-8")


pl = read_js("platforms.js", "RV_PLATFORMS")
B = {p["platform_id"]: p for p in pl["platforms"]}
ids = ["imos-sots", "imos-sots-sofs", "imos-sots-saz47", "imos-eac-array", "imos-itf-array", "imos-mertz-polynya-array", "imos-totten-polynya-array"]
for n, pid in enumerate(ids):
    p = B[pid]
    p.update({"name": "Mooring " + P, "display_name": Q + P if n % 2 == 0 else "Display " + Q,
              "aliases": [P, Q, None, 5], "model_note": P, "quantity_note": Q, "ownership_note": P, "owner_org": Q,
              "operator_org": P, "operating_unit": Q, "home_site": P + Q, "status_basis": Q + P, "status_date": P, "collection": Q,
              "applications": [P, Q, None], "notes": [P, Q, None, 7], "autonomy_basis": Q, "countries": ["AU", P, Q],
              "external_ids": {"imos_platform_code": P, "x" + Q: Q}, "legacy_ids": [P],
              "contacts": [{"name": P, "role": Q, "as_of": P, "source_id": "imos-sots-page" + Q}],
              "sensors": [{"kind": P, "name": Q, "maker": P, "model": Q, "serial_number": P, "calibration_date": Q, "notes": P, "source_id": P}],
              "other_specs": [{"label": P, "value": Q, "unit": P, "basis": Q, "source_id": P, "comment": Q}],
              "specs": [{"label": Q, "value": P, "unit": Q, "basis": P, "source_id": Q, "comment": P, "canon": P}],
              "deployments": [{"deployment_id": P, "start": Q, "end": P, "project": Q, "summary": P, "region": Q, "funder": P, "days": P, "distance_km": Q, "pi": P,
                               "launch_vessel": {"name": P, "vessel_id": "MV-0437" + Q, "note": Q}, "data": [{"label": P, "url": JS, "type": Q}, {"label": Q, "url": DT}],
                               "source_id": P, "note": Q}],
              "data_endpoints": [{"type": P, "label": Q, "url": JS, "licence": P, "source_id": Q}, {"type": Q, "label": P, "url": DT, "licence": Q},
                                 {"type": "x", "label": "ok", "url": "vbscript:x"}],
              "access": {"national_facility": P, "contracted_service": Q, "program": P, "access_how": {"text": Q, "url": JS}, "source_id": P, "verified": P, "date": Q, "note": P},
              "provenance": {"record_status": P, "last_verified": Q, "verified_by": P, "confidence": Q, "gaps": [P, Q]},
              "affiliations": [{"institution_id": "bom", "role": P, "source_id": Q, "note": P}, {"institution_id": "csiro", "role": "operator", "source_id": P, "note": Q},
                               {"institution_id": "imos" + Q, "role": "host", "source_id": None, "note": P}],
              "support_vessels": [{"vessel_id": "MV-0437", "name": P, "role": Q, "source_id": P, "date": Q, "evidence_period": P, "evidence": Q, "verified": True, "note": P},
                                  {"vessel_id": "MV-0437" + Q, "name": Q, "role": "usual ship", "source_id": None, "date": None, "evidence": P, "verified": False, "note": Q}],
              "photos": [{"url": JS, "label": P, "credit": Q, "licence": P, "source_id": Q}]})
# relationships: hostile and self-referencing part_of values must stay inert; real children keep their parent so Components still renders
B["imos-eac-array"]["part_of"] = P
B["imos-itf-array"]["part_of"] = "../" + Q
B["imos-totten-polynya-array"]["part_of"] = "imos-totten-polynya-array"
B["imos-mertz-polynya-array"]["part_of"] = JS
B["imos-sots"]["part_of"] = "imos-sots"
for sid in ("imos-sots-page", "imos-dwa-page", "aodn-sofs-platform", "aodn-saz", "scidata-eac-2024", "agu-itf-abstract", "csiro-in2026-v03", "ror-bom", "datagov-totten3"):
    s = pl["sources"][sid]
    s.update({"title": P, "url": JS if sid != "ror-bom" else DT, "publisher": Q, "source_type": P, "published": Q, "accessed": P, "note": P})
pl["sources"]["imos-sots-news-2026"].update({"title": Q, "url": "vbscript:x"})
write_js(pl, "platforms.js", "RV_PLATFORMS")

ins = read_js("institutions.js", "RV_INSTITUTIONS")
for i in ins["institutions"]:
    if i["institution_id"] == "bom":
        i.update({"name": "Bureau " + P, "short_name": Q, "aliases": [P, Q, None], "note": P, "url": JS, "ror_id": Q, "contact_url": JS, "type": P, "country": Q,
                  "vessel_operator_match": [P], "source_ids": ["imos-sots-page", P, Q], "vessel_ids": [P, Q]})
write_js(ins, "institutions.js", "RV_INSTITUTIONS")
print("moorings injections written to", DEST)
