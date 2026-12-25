# Platform registry: uncrewed catalog Stage 2 (2026-12-24)

Schema 0.5-draft. Applied by `tools/apply_platform_stage_5.py`.

Stage 2 triages the 61 uncrewed platform records whose status was Unknown on main (ab60d02d). The seven crewed HOV records with status Unknown (whoi-alvin, ifremer-nautile, jamstec-shinkai6500, whoi-deepsea-challenger, ndsc-jiaolong, idsse-shenhaiyongshi, idsse-fendouzhe) and otn-wave-gliders (a Stage 1 record that tools/apply_platform_stage_4.py rewrites) are outside this triage and unchanged.

## Triage rules

- A status changes from Unknown only when a dated primary source was checked on 2026-12-24: an operator fleet or deployment page, a 2024 to 2026 deployment or cruise log or report, an official press release or news post, or a data centre deployment catalogue.
- Active follows the registry label: used or published within about 12 months of the check (2026-12-24), shown by dated 2025-12 to 2026-12 operational evidence.
- Dormant follows the registry label: the data trail stopped and no use was found for several years, with no retirement statement.
- Retired and Lost need a retirement, replacement or loss statement. None was found in this pass.
- Probable is not used as a Stage 2 target. Records whose latest dated use is in 2024 or 2025, more than about 12 months ago, stay Unknown.
- Wikipedia and undated product brochures are not used as status evidence.
- whoi-deep-venture and whoi-dsl120a are never modified and stay Unknown.

## Fields written

For each changed record: status, status_date (date of the evidence), status_basis (the dated evidence), source_ids (new sources appended), provenance.last_verified set to 2026-12-24. New sources are added to the top-level sources dict. The platforms note gains one sentence for uncrewed Stage 2.

## Counts

| Transition | Records |
| --- | --- |
| Unknown before (61 in scope) | 61 |
| Unknown to Active | 17 |
| Unknown to Dormant | 1 |
| Unknown to Retired | 0 |
| Unknown to Lost | 0 |
| Kept Unknown | 43 |
| Unknown after (61 in scope) | 43 |

All platforms: Unknown 69 before, 51 after.

## Changed records

| platform_id | new status | status_date | evidence | source |
| --- | --- | --- | --- | --- |
| whoi-jason | Active | 2026-08-18 | OOI Regional Cabled Array, VISIONS 26: Jason completed 19 dives (J2-1775 to J2-1793) | https://interactiveoceans.washington.edu/08/2026/saying-goodbye-once-again/ |
| whoi-spray | Active | 2026-12-24 | IOOS Glider DAC: WHOI Spray sp211-20261104T1712 runs 2026-11-04 to 2026-12-24 | https://gliders.ioos.us/erddap/info/sp211-20261104T1712/index.html |
| whoi-remus-600 | Active | 2026-05-06 | OOI Expedition: Pioneer cruise launched the REMUS 600 AUV; operated on each Pioneer turn cruise | https://www2.whoi.edu/site/ooi-expedition/emus-600-auvs-deployed-to-deliver-high-resolution-ocean-observations/ |
| ifremer-ariane | Active | 2026-09-09 | Ifremer: REDECOR-2026 (30 July to 25 August 2026) included H-ROV Ariane dives | https://www.ifremer.fr/fr/ressources/bord-de-la-campagne-redecor26 |
| ifremer-ulyx | Active | 2026-09-12 | MOMARSAT 2026 report: AUV UlyX made 12 night dives, first dive 26/08/26 | https://archimer.ifremer.fr/doc/01104/121529/138551.pdf |
| noc-autosub5 | Active | 2026-10-21 | BODC: AASI Autosub Science Trials, Autosub5 deployed from RRS James Cook JC297, September/October 2026 | https://platforms.bodc.ac.uk/deployment-catalogue/ |
| noc-gliders | Active | 2026-12-09 | BODC: Ellett Array 17b Seaglider deployed 2026-12-09 and active; MOGli 19 Slocum deployed 2026-11-19 | https://platforms.bodc.ac.uk/deployment-catalogue/ |
| bas-marine-robotics | Active | 2026-08-11 | POLOMINTS news reposted from BAS: BAS glider fleet patrolling Ryder Bay; BODC POLOMINTS 2026 | https://polomints.ac.uk/the-rise-of-the-robots-how-autonomous-vehicles-are-transforming-polar-science/ |
| geomar-phoca | Active | 2026-08-16 | MSM145 short cruise report (28 July to 16 August 2026): ROV dives, ROV PHOCA team aboard | https://www.fiskeridir.no/english/marine-scientific-research/cruises-2026/_/attachment/download/990f06b1-84ba-471f-93d3-ad4c66030944:000282dd3b3a034af7dff7dc90aa8e45f1290352/ShortCruiseReport_MSM-145.pdf |
| marum-squid | Active | 2026-09-23 | MARUM Ship's log MSM146: 12 successful ROV dives with the MARUM SQUID | https://www.marum.de/en/Ship-s-log-MSM146.html |
| anfog-slocum | Active | 2026-12-14 | AODN real-time glider deployments: Slocum Yamba-20261126 in progress to 2026-12-14 | https://portal.aodn.org.au/search?uuid=a681fdba-c6d9-44ab-90b9-113b0ed03536 |
| anfog-seaglider | Dormant | 2018-03-10 | AODN delayed-mode: last Seaglider deployment ended 2018-03-10; IMOS March 2026 fleet list has only Slocums | https://portal.aodn.org.au/search?uuid=c317b0fe-02e8-4ff9-96c9-563fd58e82ac |
| noaa-deep-discoverer | Active | 2026-08 | NOAA Ocean Exploration: Deep Discoverer deployed on the first dive of the 2026 Cook Islands ROV Exploration (EX2605) | https://oceanexplorer.noaa.gov/multimedia/deep-discoverer-deployed/ |
| noaa-seirios | Active | 2026-05 | NOAA Ocean Exploration: Seirios launched on the first dive of the 2026 ROV Shakedown (EX2603) | https://oceanexplorer.noaa.gov/multimedia/launching-rov-seirios/ |
| mbari-doc-ricketts | Active | 2026-12-10 | MBARI log (published 2026-12-13): ROV Doc Ricketts launched on December 10 | https://www.mbari.org/news/roll-with-the-weather-a-successful-expedition-in-rough-seas/ |
| mbari-minirov | Active | 2026-11-06 | MBARI log (published 2026-11-06): four MiniROV dives around Kolumbo and Santorini | https://www.mbari.org/news/diving-into-the-deep-to-explore-a-submarine-volcano/ |
| mbari-lrauv | Active | 2026-10-15 | MBARI news (2026-11-19): six LRAUVs deployed from September 21 to October 15 | https://www.mbari.org/news/innovative-mbari-technology-offers-a-bold-new-vision-for-monitoring-ocean-health/ |
| cssf-ropos | Active | 2026-09-28 | CSSF-ROPOS: Adelie 2026 Expedition, September 4 to 28, 2026, ROPOS operations; schedule marks it completed | https://www.ropos.com/index.php/news-and-media/66-endurance-energy-s-adelie-2026-expedition |

## Judgment calls for review

- whoi-remus-600: class-level record. The evidence is an OOI Pioneer Array REMUS 600 launch posted 2026-05-06 on a WHOI OOI site.
- noc-gliders: Active from 2026 Slocum and Seaglider deployments in the BODC catalogue. No dated 2026 Wave Glider use was found, and the catalogue does not name the operating team on each campaign.
- bas-marine-robotics: Active from BAS glider operations in 2026. The Autosub and wave glider parts of the record were not separately dated.
- anfog-seaglider: Dormant, not Retired, because no source says the Seagliders were retired.
- mbari-lrauv: the article gives September 21 to October 15 without a year; 2026 is read from the 2026-11-19 publication date.

## Kept Unknown (43)

Older dated use, more than about 12 months before 2026-12-24, or partial evidence:

- geomar-kiel6000: last completed deployment M214 ended 13 December 2025; SO322 (17 October to 9 December 2026) lists KIEL 6000 aboard, which is carriage, not a dive log.
- marum-seal: MARUM 2025 list, M214 (25.10. to 13.12.25), AUV Seal + ROV; no 2026 listing.
- whoi-towcam: NBP25-01 cruise report (11 February to 16 April 2025), 17 MISO TowCam deployments by a WHOI team.
- noc-hybis: NOC JC278 (30/5/25 to 23/6/25), HyBIS benthic imaging survey.
- ifremer-victor6000: CHEREEF 2025 (19 to 31 August 2025), five Victor dives; Ifremer modernization slides dated 15 October 2026 show a technical stop from 20 October 2025 and trials planned in 2027.
- niwa-dtis: TAN2502 Ross Sea voyage, January to February 2025, DTIS used.
- whoi-slocum: IOOS Glider DAC WHOI Slocum we15 deployments end 2025-01-31.
- geomar-abyss: PANGAEA, seven ABYSS missions in February 2024 on M198.
- geomar-anton-luise: GEOMAR M215 blog (9 January 2026) names AUVs Kalle and Anton; Luise is not named, so the two-vehicle record is partial.
- marum-mebo200: MARUM 2025 list, SO311 (24.03. to 29.04.25), MEBO200.
- marum-mebo70: MARUM deployment statistics, last scientific deployment MSM127, March/April 2024.
- jamstec-km-rov, jamstec-hyper-dolphin, jamstec-kaiko: the JAMSTEC dive catalogue (godac.jamstec.go.jp) could not be reached from the research machine on 2026-12-24, so catalog dive dates were not verified. JAMSTEC press releases from December 2025 to December 2026 did not give a dated dive for these vehicles.

No dated 2024 to 2026 use found:

- whoi-ndsf-waveglider, whoi-remus-100, whoi-remus-6000, whoi-mesobot, whoi-nui, whoi-deep-see, whoi-stingray-isiis, whoi-seasoar, ifremer-asterx-idefx, noc-isis, sams-seagliders, sams-freya, sams-remus, jamstec-jinbei, jamstec-deep-tow, navy-mk18-mod2, mbari-ventana, mbari-mapping-auv, mbari-i2map, mbari-gulper, mbari-mola-auv, mbari-benthic-rover, imr-aglantha, niot-rosub6000, rutgers-remus, rutgers-wasteshark, rutgers-yuco.

Protected, unchanged: whoi-deep-venture, whoi-dsl120a.
