# R2R equipment import

`tools/import_r2r_equipment.py` reads the public R2R APIs and writes the underway inventory into the existing equipment item shape.

```
python3 tools/import_r2r_equipment.py
python3 tools/import_r2r_equipment.py --self-test
```

The script does not edit `data/vessels.json`. Re-run it after that file gains R2R ids or historical ships. A ship is included only when its R2R id (a `r2r_id` or `r2r` string on the directory record), IMO, or ICES code matches exactly one directory vessel, and the other identifier does not contradict that record.

## Files

| File | Role |
| --- | --- |
| `data/equipment/r2r/MV-####.json` | One vessel. The `items` array uses `rv-equipment/1` |
| `data/equipment/r2r/index.json` | Counts, source URL, and vessels that were not joined |
| `data/equipment/r2r/index.js` | `window.RV_EQ_R2R`, loaded by the vessel page and the operator portal |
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
