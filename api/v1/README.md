# Static data API v1

Read-only JSON and GeoJSON files on https://researchvessels.org/. GitHub Pages serves them as static files. There is no server, no query string filter, and no API key.

Catalog: [`/api/v1/index.json`](index.json). License: CC BY 4.0. Credit: **Data compiled by Doug White / researchvessels.org**. See [DATA_LICENSE.md](../../DATA_LICENSE.md) and [about.html#license](../../about.html#license).

Regenerate from the repo root:

```
python3 tools/build_api_v1.py
python3 tools/build_api_v1.py --check
```

`--check` rebuilds in memory and exits non-zero when a committed file would change. This is not a CI build step.

## Live files

| Path | What it is |
| --- | --- |
| `/api/v1/index.json` | Endpoints, version `1`, generated timestamp, license |
| `/api/v1/vessels.json` | Public vessel registry. Same records and fields as `data/vessels.json` (a bare JSON array). `status` is the reviewed ship status. `legacy_status` is the previous public value. `status_date` and `status_source` come from the overlay |
| `/api/v1/vessel_status.json` | Reviewed ship status overlay. Same document as `data/vessel_status.json` |
| `/api/v1/platforms.json` | Public platform registry. Same document as `data/platforms.json` |
| `/api/v1/cruise_lines.geojson` | Simplified matched cruise lines. Same FeatureCollection as `data/cruise_lines.json` |
| `/api/v1/tracks/index.json` | Catalog of public track layers |
| `/api/v1/tracks/MV-….geojson` | Imported cruise navigation already on the site, written as GeoJSON |

Vessel fields are whatever `data/vessels.json` already publishes. The catalog lists the union of those keys. As of 2026-12-11, `status` is the reviewed label and `legacy_status` is the previous public value (`active`, `out of service`, `under construction`, or null). `status_date` may be a full date, a year, or null. This API does not add owner/operator history, Core profile overlays, or other files. The status overlay is published on its own as `/api/v1/vessel_status.json`.

## Tracks

`tracks/index.json` has two layers:

1. **the 2021-2025 worldwide AIS set.** Simplified GeoJSON already published under `data/ais_tracks/tracks/`. The catalog points at those files. They are not copied into `/api/v1/tracks/` (about 3.9 MB together).
2. **Imported cruise navigation** for the ships in `data/track_index.json` (R2R and NCEI/NOAA Ocean Exploration). The site loads these as JS twins (`data/tracks_MV-….js`). The generator writes the same FeatureCollection as GeoJSON under `/api/v1/tracks/`.

U.S. waters AIS display files under `data/ais/` stay on the map. They are not part of this API (about 151 MB). Globe animation frames (`data/ais_tracks/daily.json`) are not listed here.

## Not included

- Raw AIS positions, Sailwx daily positions (`data/positions.json`), and any private or review-only files
- Query filters (`?operator=`, `?from=`, `?bbox=`), per-vessel history, iCal, bbox search, and `POST /api/v1/changes`
- OpenAPI, yearly DOI snapshots, and a private operator key

Those planned items still need a server or Worker. They are not live.

## Still planned

The operator portal lists the planned query and write API. Until that exists, operators can download these static files or email [ships@oceandata.org](mailto:ships@oceandata.org).
