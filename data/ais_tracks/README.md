# Simplified vessel tracks

Source: AIS position data.  Times are UTC.  Coordinates are lon,lat (WGS84), 4 decimals.

## Files

- `manifest.json` - per-vessel date range, point counts, filter counts, known feed gaps, and the mapping tables
  `by_vessel_id` (RV.org id -> file) and `by_imo` (IMO -> RV.org id).
- `tracks/<vessel_id>_IMO<imo>.json` - one GeoJSON FeatureCollection per vessel, for example `tracks/MV-0988_IMO9578945.json`. A vessel is listed only when that file is present. The manifest lists 26 vessels.
- `daily.json` - one frame per UTC day for the preview page `globe-anim.html`. Built by `tools/build_globe_anim.py` from the track files above. The preview loads this file and does not request the per-vessel track files. Do not edit it by hand.

## Feature kinds (`properties.kind`)

| kind | geometry | meaning |
| --- | --- | --- |
| `track` | MultiLineString | one UTC day of movement, simplified; usually one part, two parts when the day crosses the antimeridian. The last point may be the first fix of the next day so consecutive days join. |
| `stay` | Point | two or more fixes within 1 km of each other, possibly spanning several days (in port or on station) |
| `fix` | Point | a single isolated fix |

Every feature has `start` and `end` (UTC, `YYYY-MM-DDTHH:MMZ`, first and last fix it represents) and `n` (fixes represented).
Features are sorted by `start`.

## Processing

1. Timed position reports only. A few weeks in Aug-Oct 2021 report some vessels only as footprint outlines; their centres are used when no point fix exists at the same timestamp.
2. Dropped: null, 0,0 and out-of-range coordinates; fixes first seen more than 3 h after their own timestamp (stale last-known repeats); fixes implying more than 40 kn between neighbouring fixes; duplicate timestamps.
3. Lines break wherever consecutive fixes are more than 12 h apart, and at the antimeridian (edge points are interpolated on +-180).
4. Douglas-Peucker simplification, 1 km tolerance, applied per UTC day.

The data are roughly hourly last-known positions, not a continuous 1-minute record. See `manifest.json` for gaps.
