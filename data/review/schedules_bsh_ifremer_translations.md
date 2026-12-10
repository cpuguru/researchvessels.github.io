# BSH and Ifremer translations

Machine translations taken from the signed-off draft. `reviewed` is false. The original text is stored unchanged beside the English field. Vessel names, personal names, and institution names are not translated. This file is not produced by a language model at build time.

Ifremer notes keep the short theme and the long description, as `Theme:` and `Work:` on separate lines.

## Counts

| Field | Rows |
| --- | --- |
| title_en | 93 |
| notes_en | 725 |
| purpose_en | 0 |

## Titles

| Original | English |
| --- | --- |
| Artenbildung Ostseekabeljau D/DK | Species formation Baltic cod D/DK |
| AT RMV 2025 - Intégration Treuils | AT RMV 2025 - Integration of Winches |
| Attente à ordres | Awaiting orders |
| Attente à quai CdLM 2023 | Awaiting berth CdLM 2023 |
| Ausbildung BioGeoTrain | Training BioGeoTrain |
| Avarie Alis | Alis breakdown |
| Biologisches Effektmonitoring, Nord- und Ostsee | Biological effect monitoring, North and Baltic Seas |
| Bluehouse / Tierbeschaffung | Bluehouse / Animal procurement |
| Bodenfisch-Survey, Grönland (EU) | Bottom fish survey, Greenland (EU) |
| cale sèche ALIS | dry dock ALIS |
| CALIB acoustique MD 2025 (à confirmer) | CALIB acoustic MD 2025 (to be confirmed) |
| Chemische Ozeanographie | Chemical Oceanography |
| Demersal Young Fish Survey [Nordsee] | Demersal Young Fish Survey [North Sea] |
| ElbeXtreme Nordsee | ElbeXtreme North Sea |
| Erprobungs- und Trainingsfahrt Fischerei - und Surveytechnik zwischen Nord- und Ostsee Fahrtleitung: Dr. A. Hermann / Dr. Paul Kotterba | Testing and training voyage for fisheries and survey technology between North and Baltic Sea, led by Dr. A. Hermann / Dr. Paul Kotterba |
| Escale Antéa 22 | Port call Antéa 22 |
| ESS PP-gravi -BUC-mesures de bruit - treuil mobile - grue | ESS PP-gravi -BUC-measurements of noise - mobile winch - crane |
| ESSAIS Divers (SMF-calibration-caisson etc) | Various tests (SMF-calibration-tank etc) |
| Essais Mer ANT 22 | Sea trials ANT 22 |
| essais techniques calibration 2026-ATA | technical calibration tests 2026-ATA |
| Essais Techniques POST AT | Technical trials POST AT |
| ESSTECH essais mer | ESSTECH sea trials |
| Fangtechnik [Nordsee] | Fangtechnik [North Sea] |
| Fangtechnik und SQUID, Nordsee | Fangtechnik and SQUID, North Sea |
| Fangtechnik, Nord- oder Ostsee | Fangtechnik, North or Baltic Sea |
| Fangtechnik, Nordsee | Fangtechnik, North Sea |
| Forschungstaucher Ausbildung D / DK | Research diver training D / DK |
| GASEEZ, Deutsche Bucht | GASEEZ, German Bight |
| Gerätetest Fishlift | Device test Fishlift |
| Gerätetest weiterer Fahrtleiter: Dr. Felix Mittermeyer-Schmittmann | Device test further cruise leader: Dr. Felix Mittermeyer-Schmittmann |
| Heringslarvensurvey, IHLS, Nordsee (EU) | Herring larvae survey, IHLS, North Sea (EU) |
| IMIS-Übung, Nordsee | IMIS training, North Sea |
| Logistik / Probefahrt | Logistics / Trial run |
| Marine Geodäsie, Wracksuche | Marine Geodesy, Wreck Search |
| Marine Sedimente | Marine Sediments |
| Meeresphysik und Klima | Marine Physics and Climate |
| Meeresphysik und Klima / Meereschemisches Labor ¿ Schifffahrt und Umwelt | Marine Physics and Climate / Marine Chemical Laboratory - Shipping and Environment |
| Mise au sec Thalia | Thalia dry dock |
| Mobile und Stationäre Meßungen | Mobile and stationary measurements |
| Mobile und stationäre Meßungen | Mobile and stationary measurements |
| Mobile und Stationäre Meßungen - O22 Untersuchungen | Mobile and stationary measurements - O22 investigations |
| MuPeds, Ostsee | MuPeds, Baltic Sea |
| Nautisch technische Forschung | Marine technical research |
| Nautisch technischer Forschung | Marine technical research |
| Nautisch-technische Forschung | Marine technical research |
| Ordnung des Meeres | Order of the Sea |
| Retard Transit | Delayed transit |
| RHLS +Zusatz [Ostsee] | RHLS +Additional [Baltic Sea] |
| RHLS2 +Zusatz - Ostsee | RHLS2 +Additional - Baltic Sea |
| Rotbarsch, Irmingersee | Redfish, Irminger Sea |
| Rügen-Herings Akustik-Survey Q1 + Zusatz [Ostsee] | Rügen-Herings acoustic survey Q1 + additional [Baltic Sea] |
| Rügen-Herings Akustik-Survey Q1 + Zusatz [Ostsee] ; RHLS | Rügen-Herring Acoustic Survey Q1 + Additional [Baltic Sea]; RHLS |
| Rügen-Herings-Akustik + Zusatz | Rügen-Herring Acoustic + Additional |
| Schnittfahrt / Nothilfe Uthörn | Cross-section cruise / Emergency assistance Uthörn |
| Sprottenakustik, Ostsee | Sprat acoustics, Baltic Sea |
| Transit-valorisé - Ecole de PI | Transit-valorized - School of PI |
| Windpark - Ostsee | Wind farm - Baltic Sea |
| zweite Fahrtleitung: Dr. Helmke Hepach | Second cruise leader: Dr. Helmke Hepach |

Note pairs are stored on each row as `notes` and `notes_en`. They are not copied here a second time.

## Cross-check

An independent cross-check of the machine English was applied on 2026-12-10.
A row whose verdict was minor or wrong had that field's English replaced, matched by row id.
Pair P0160 was skipped. It is a false positive on the accent in Antea.
Original-language text, ship names, and people's names were not changed.
`reviewed` stays false, so the schedule page still marks the English unreviewed.

| Result | Count |
| --- | --- |
| English fields replaced | 198 |
| of those, title_en | 11 |
| of those, notes_en | 187 |
| verdict wrong | 70 |
| verdict minor | 128 |
| already equal to the suggestion, left as stored | 0 |
| skipped | 1 |
| Gulf of Gascony replaced with Bay of Biscay | 12 |
| l'UE rows already reading EU, no change | 2 |

Two applied note translations came back as one line. The line breaks were put back so Theme and Work are on separate lines again. The corrected wording was kept. The original notes still have Theme and Work on separate lines.

- ifremer:antea:1.800147E7:2021-10-11 (P0108): Theme and Work are on separate lines again.
- ifremer:antea:18001831:2023-09-26 (P0201): the Theme line is back, and Work stays on the next line.

Skipped:

- ifremer:antea:cac1e18316815499e64635d2ad86e0d244:2022-10-02 (P0160): known false positive, name accent

Gulf of Gascony rows (the suggestion was not used when the verdict was ok; the English phrase was still replaced):

- ifremer:antea:1.8001063E7:2020-09-23
- ifremer:cotes-de-la-manche:18001913:2022-06-15
- ifremer:cotes-de-la-manche:1800323253:2024-10-29
- ifremer:cotes-de-la-manche:1800323254:2024-10-28
- ifremer:cotes-de-la-manche:18003232:2024-10-24
- ifremer:thalia:18003233:2024-11-14
- ifremer:thalia:1800412849:2026-10-17
- ifremer:thalia:1800412850:2026-10-13
- ifremer:thalia:1800412851:2026-10-12
- ifremer:thalia:1800412853:2026-10-05
- ifremer:thalia:1800412854:2026-10-03
- ifremer:thalia:1800412855:2026-10-02

l'UE already reads EU on both rows. No English was changed for that phrase.

- ifremer:tethys-2:18003970:2026-03-08 (EU present: yes)
- ifremer:tethys-2:18003970125:2026-03-09 (EU present: yes)
