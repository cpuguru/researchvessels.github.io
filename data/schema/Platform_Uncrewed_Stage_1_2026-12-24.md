# Platform registry: uncrewed catalog Stage 1 (2026-12-24)

Schema 0.5-draft. Applied by `tools/apply_platform_stage_4.py`.

Stage 1 adds US gaps and Canadian fleets approved for this stage. Granularity is one fleet record per operator and platform type, matching `noc-gliders` and `anfog-slocum`. All new records use collection "International".

## Platform records

| platform_id | name | class | status | quantity |
| --- | --- | --- | --- | --- |
| scripps-spray | Scripps Spray gliders | glider | Active | null |
| uw-apl-seagliders | APL-UW Seagliders | glider | Active | null |
| ooi-gliders | OOI gliders | glider | Active | null |
| ooi-moorings | OOI moored arrays | mooring | Active | null |
| cproof-gliders | C-PROOF gliders (Slocum and SeaExplorer) | glider | Active | 13 |
| otn-slocum-gliders | OTN Slocum gliders | glider | Active | 11 |
| otn-wave-gliders | OTN Wave Gliders | USV | Unknown | 3 |

Quantity is stored only when the operator states a fleet size or lists the fleet units. IOOS Glider DAC unit counts are used only as activity evidence, not as fleet size.

`scripps-spray` is distinct from `whoi-spray`, which is the WHOI Spray record. The Scripps Spray 1000 m figure is stored as operating depth, not as a depth rating.

`ooi-moorings` follows the IMOS mooring convention: the record describes the moored arrays, not individual instruments. No mooring count is stored.

`otn-wave-gliders` is Unknown because no dated Wave Glider mission was found. The OTN gliders page describes the Wave Gliders in the present tense.

## Institutions

Added: `uw-apl`, `ooi`, `c-proof`, `dfo`, `otn`. Reused: `scripps`, `nsf`.

DFO is a funder of C-PROOF, not stored as the operator. The DFO project page says DFO provided Partnership Fund support to the University of Victoria for C-PROOF.

## Status evidence

- Scripps Spray, APL-UW Seagliders, OOI gliders and C-PROOF gliders: IOOS Glider DAC catalog, checked 2026-12-24.
- OOI moored arrays: OOI news of 23 October 2026, three Endurance moorings redeployed and data flowing.
- OTN Slocum gliders: OTN spring 2026 and autumn 2026 newsletters.
- OTN Wave Gliders: no dated use found, so Unknown.

No record uses status Listed. No personal contact emails or phone numbers are stored.
