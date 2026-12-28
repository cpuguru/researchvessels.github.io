# Platform registry: uncrewed catalog Stage 4 (2026-12-27)

Schema 0.5-draft. Applied by `tools/apply_platform_stage_6.py`. Sources were checked on 2026-12-28.

Stage 4 adds European and UK uncrewed fleet records that were missing from the registry. Granularity is one fleet record per operator and platform type, matching `noc-gliders` and `anfog-slocum`. All new records use collection "International".

Existing records were not duplicated. Ifremer AUVs, NOC gliders and AUVs, SAMS gliders and AUVs, GEOMAR AUVs and ROVs, and IMR gliders were already present.

## Platform records

| platform_id | name | class | status | quantity |
| --- | --- | --- | --- | --- |
| voto-gliders | VOTO SeaExplorer gliders | glider | Active | 19 |
| voto-sailbuoys | VOTO Sailbuoys | USV | Unknown | 4 |
| socib-gliders | SOCIB gliders | glider | Active | null |
| plocan-gliders | PLOCAN gliders | glider | Active | 8 |
| ogs-gliders | OGS gliders | glider | Active | 7 |
| geomar-gliders | GEOMAR gliders | glider | Active | null |
| cnrs-ping-gliders | CNRS PING gliders | glider | Unknown | null |
| imr-sounder-usvs | IMR Sounder USVs | USV | Active | 2 |
| awi-paul-3000 | AWI PAUL | AUV | Active | 1 |

Quantity is stored only when the operator states a fleet size or lists the fleet units.

`voto-gliders` stores 19 because the VOTO Observations fleet list and stats page name 19 gliders. The Fleet and Tech page says 18. The listed count is stored, and the note records the other figure.

`socib-gliders` quantity is null. The 2024 annual report says 7 gliders were active in 2024. A 21 May 2026 SOCIB brochure says four gliders were added, without a new total.

`geomar-gliders` quantity is null. The MSM142 cruise report names four GEOMAR gliders used on that cruise. That is not a stated current fleet size.

`cnrs-ping-gliders` quantity is null because IR ILICO says the park holds about ten gliders.

`imr-sounder-usvs` is distinct from `imr-frigg` (a Slocum glider) and `imr-kayak-drone`. IMR cruise reports name USV Frida and USV Frigg. The 2023 IMR drones page names the two purchased USVs Sounder.

`awi-paul-3000` is the AWI vehicle PAUL. The AWI page also mentions a smaller AUV named SARI, which is not added here.

## Institutions

Added: `voto`, `socib`, `plocan`, `ogs`, `cnrs`, `ping`, `awi`. Reused: `geomar`, `imr`.

`ping` is nested under `cnrs`. CNRS is stored as owner of the national glider park. PING is stored as operator. No ROR lookup was done for this stage.

## Status evidence

- VOTO gliders: Observations missions page, checked 2026-12-28. SEA069 M73 started 2026-12-22. SEA079 M52 started 2026-12-15. SHW003 M16 started 2026-12-06.
- VOTO Sailbuoys: latest listed missions started 2025-09-05 (SB2121) and 2025-07-04 (SB2017). That is outside the about 12 month Active window, so Unknown.
- SOCIB gliders: THREDDS catalog for sdeep01, deployments dated 2026-02-18, 2026-06-03 and 2026-10-06.
- PLOCAN gliders: mission list, ATLAS2026_1 with P402 from 2026-10-06 to 2026-10-27. Vehicle list on 2026-12-28 shows P402 as On mission.
- OGS gliders: mission history, Diana DEEP-IMPACT from 7 to 11 September 2026. Diana and Venere Convex 26 missions from 1 to 23 March 2026.
- GEOMAR gliders: MSM142 weekly reports and cruise report. Four GEOMAR gliders deployed 3 April 2026 and recovered 15 and 16 April 2026.
- CNRS PING gliders: latest dated PING use found is BIOLUMOPS, 13 to 27 March 2025, so Unknown. The 17 June 2026 CNRS Mission 6 deployment of 10 SeaExplorer gliders names ALSEAMAR as industrial contractor and does not name PING, so it is not used as PING activity.
- IMR Sounder USVs: Toktrapport 2026-4, USV Frida survey from 15 to 22 December 2025, published 28 January 2026. Cruise report 2026-66 lists USV cruises in December 2025.
- AWI PAUL: PANGAEA PS155 events, Polar Autonomous Underwater Laboratory deployments on 2026-07-20, 2026-07-23, 2026-07-29 and 2026-07-30.

## Not added

- Ifremer gliders: no separate Ifremer glider fleet page was used. French national gliders are recorded under PING.
- PLOCAN USVs: last listed Wave Glider mission ended in 2022, and the vehicle list marks that unit out of service.
- NTNU: no official 2026 dated fleet use was confirmed on an NTNU page.
- AWI Seaglider: no dated recent use was found.
- NOC and SAMS: already catalogued.

No record uses status Listed. No personal contact emails or phone numbers are stored.
