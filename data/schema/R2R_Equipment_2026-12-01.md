# R2R equipment import

`tools/import_r2r_equipment.py` reads the public R2R APIs and writes the underway inventory into the existing equipment item shape.

```
python3 tools/import_r2r_equipment.py
python3 tools/import_r2r_equipment.py --self-test
```

The script does not edit `data/vessels.json`. Re-run it after that file gains R2R ids or historical ships. A ship is included only when its R2R id (a `r2r_id` or `r2r` string on the directory record), IMO, or ICES code matches exactly one directory vessel, and the other identifier does not contradict that record.

A re-run on 2026-12-01, after the directory gained corrected identifiers, joined Sikuliaq (IMO and ICES), FLIP (ICES), and Ka`imikai-O-Kanaloa (IMO and ICES). Eltanin, Vema, Robert D. Conrad, Kaimalino, and Na'Ina (MV-1189 through MV-1193) are not in the R2R underway inventory, so they still have no imported items. Taani and Seward Johnson remain unmatched: they are on the underway feed but not in the R2R vessel catalog, so there is no IMO or ICES to join.

## Files

| File | Role |
| --- | --- |
| `data/equipment/r2r/MV-####.json` | One vessel. The `items` array uses `rv-equipment/1` |
| `data/equipment/r2r/index.json` | Counts, source URL, and vessels that were not joined |
| `data/equipment/r2r/index.js` | `window.RV_EQ_R2R`, loaded by the vessel page and the operator portal |
| `data/equipment/r2r/search.json` | Slim search index: device type, make, model, recency. No serials |
| `data/equipment/r2r/search.js` | `window.RV_EQ_R2R_SEARCH`. The search page fetches `search.json` if this script is not on the page |
| `data/equipment.json` | R2R items replaced only on vessels this file already contained. Other items stay |

Serial numbers from `/api/underway` are dropped and are not a schema field.

## Item fields added for R2R rows

| Field | Meaning |
| --- | --- |
| `device_type` | R2R type id (`adcp`, `USBL`, `sensor:temperature`) |
| `location` | Install location when R2R has one, otherwise null |
| `last_seen` | Latest cruise depart year for that device type, from `/api/operator_cruise/` `fileset_types`. Null when no cruise fileset names the type |
| `recency` | `recent` when `last_seen` is 2023 or later, `legacy` when it is earlier, `unverified` when `last_seen` is null |
| `prov.source` | `R2R` |
| `prov.source_url` | The vessel page on rvdata.us |
| `prov.at` and `updated_at` | Date the import ran |

`last_seen` is the year of the device type, not of the make and model. The same flag is copied onto every item of that type. Duplicate type, make and model rows collapse into one item. `quantity` is how many underway rows were collapsed. Locations that differ are joined with a semicolon.

## Equipment search

`equipment-search.html` keeps the capability checkboxes (`data/equipment_capabilities.js`) and still matches free text against `data/equipment.json`. It also fetches `data/equipment/r2r/search.json` once. That file is the only R2R payload the search page loads. A full `MV-####.json` is still fetched only when that ship's page opens.

Free text matches make, model, and device type on the slim rows. Device type checkboxes use AND, the same rule as capabilities: a ship must have every selected type. Capability flags are not inferred from device types. A CTD row does not become a CTD rosette, and a generic winch does not become a CTD, trawl, or traction winch.

```
python3 tools/import_r2r_equipment.py --write-search
```

That rebuilds the slim index from the `MV-####.json` files already on disk and does not call the network or edit `data/vessels.json`. A full import writes the same file.

## Category field `r2r_device_type`

`data/equipment_categories.json` (schema `rv-equipment-categories/1`) and the generated `data/equipment_categories.js` may carry an optional `r2r_device_type` string on a category. The value is the official R2R device type name from `https://service.rvdata.us/api/vocabulary/?type=device-type` (for example `Multibeam Sonar`, `ADCP`, `TSG`, `Ultra Short Baseline Positioning System`). It is set only when the RV.org category is an exact or close match to that type. Partial and none matches omit the property. The CTD rosette row omits it even though R2R `CTD` is the closest type, and the CTD, trawl, and traction winch rows omit it even though R2R `winch` is related: that R2R type is winch telemetry, not a handling-gear class. A bare R2R inventory row does not fill the field and does not create a category.

`r2r_device_type_uri` is the same kind of optional string, used only when a stable vocabulary URI for that term is known. The 2026-12-01 crosswalk has no per-term URI, so the property is absent. The equipment search results and the vessel equipment category list show the name as a small secondary link to `https://www.rvdata.us/about/technical-details/vocabularies/device-type`, or to `r2r_device_type_uri` when that property is present. Category filter labels stay the RV.org names. Pages that do not read the property are unchanged.

XBT is the RV.org category for an expendable bathythermograph launcher or system. Its `r2r_device_type` is `Expendable Probe`. Wave Radar is the RV.org category for an X-band wave monitoring radar such as WaMoS. Its `r2r_device_type` is `Wave Radar`. Neither category has `r2r_device_type_uri`, because the crosswalk has no per-term URI. A bare row in the underway inventory (`data/equipment/r2r`) still does not create a category assignment. XBT is recorded where a cited vessel profile names the launcher or the probes (Investigator and Okeanos Explorer) and where the stored R2R instrument list names an expendable probe (Atlantis, Sippican MK12). Wave Radar has no such profile or instrument-list row, so no vessel carries it.
