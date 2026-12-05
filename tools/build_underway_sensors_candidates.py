#!/usr/bin/env python3
"""Build Stage A underway-sensor candidate rows for UNOLS and NOAA OMAO ships.

Reads public data already in this repo (ADCP/UHDAS table, R2R underway
inventories, equipment capabilities) and a short list of operator and NOAA
pages checked on 2026-12-05. Writes:

    data/review/underway_sensors_candidates.json
    data/review/underway_sensors_report.md

Does not edit vessel pages, equipment search, or any live data file.

    python3 tools/build_underway_sensors_candidates.py
    python3 tools/build_underway_sensors_candidates.py --self-test
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
AS_OF = "2026-12-05"
SCHEMA = "rv-underway-sensors-candidates/2026-12"
UH_URL = "https://currents.soest.hawaii.edu/uhdas_fromships_static.html"
UH_AS_OF = "2026-12-03"
R2R_AS_OF = "2026-12-01"
MFP_URL = "https://mfp.us/framework/public/equipmentinventory"
MFP_AS_OF = "2026-11-30"
SCS_HOME = "https://scsshore.noaa.gov/"
ISO = re.compile(r"^\d{4}-\d{2}-\d{2}$")
ID_RE = re.compile(r"^MV-\d{4}$")
DASH = re.compile("[\u2013\u2014]")
HTTPS = re.compile(r"^https://")

CATEGORIES = [
    "hull_adcp",
    "meteorological_package",
    "underway_seawater",
    "echosounder",
    "gravimeter",
    "magnetometer",
    "gnss_attitude",
    "data_acquisition",
]

R2R_MAP = {
    "adcp": ("hull_adcp", "ADCP"),
    "hdss": ("hull_adcp", "HDSS"),
    "metstation": ("meteorological_package", "met station"),
    "anemometer": ("meteorological_package", "anemometer"),
    "barometer": ("meteorological_package", "barometer"),
    "hygrometer": ("meteorological_package", "hygrometer"),
    "radiometer": ("meteorological_package", "radiometer"),
    "raingauge": ("meteorological_package", "rain gauge"),
    "waveradar": ("meteorological_package", "wave radar"),
    "tsg": ("underway_seawater", "TSG"),
    "fluorometer": ("underway_seawater", "fluorometer"),
    "oxygen": ("underway_seawater", "oxygen"),
    "oxygensensor": ("underway_seawater", "oxygen"),
    "transmissometer": ("underway_seawater", "transmissometer"),
    "flowmeter": ("underway_seawater", "flowmeter"),
    "pco2": ("underway_seawater", "pCO2"),
    "ph": ("underway_seawater", "pH"),
    "nitratesensor": ("underway_seawater", "nitrate"),
    "ssv": ("underway_seawater", "sound velocity"),
    "sensor:temperature": ("underway_seawater", "temperature"),
    "multibeam": ("echosounder", "multibeam"),
    "singlebeam": ("echosounder", "singlebeam"),
    "splitbeam": ("echosounder", "splitbeam"),
    "subbottom": ("echosounder", "subbottom"),
    "gravimeter": ("gravimeter", "gravimeter"),
    "magnetometer": ("magnetometer", "magnetometer"),
    "gnss": ("gnss_attitude", "GNSS"),
    "gyrocompass": ("gnss_attitude", "gyrocompass"),
    "ins": ("gnss_attitude", "INS"),
    "timeserver": ("gnss_attitude", "time server"),
    "acqsys": ("data_acquisition", "acquisition system"),
}

NOAA_IDS = [
    "MV-0138", "MV-0310", "MV-0316", "MV-0369", "MV-0403", "MV-0673", "MV-0751",
    "MV-0760", "MV-0763", "MV-0764", "MV-0803", "MV-0876", "MV-0882", "MV-0894",
    "MV-1064",
]

OMAO = {
    "MV-0138": "https://www.omao.noaa.gov/marine-operations/ships/bell-m-shimada",
    "MV-0310": "https://www.omao.noaa.gov/marine-operations/ships/fairweather",
    "MV-0316": "https://www.omao.noaa.gov/marine-operations/ships/ferdinand-r-hassler",
    "MV-0369": "https://www.omao.noaa.gov/marine-operations/ships/gordon-gunter",
    "MV-0403": "https://www.omao.noaa.gov/marine-operations/ships/henry-b-bigelow",
    "MV-0673": "https://www.omao.noaa.gov/marine-operations/ships/nancy-foster",
    "MV-0751": "https://www.omao.noaa.gov/marine-operations/ships/okeanos-explorer",
    "MV-0760": "https://www.omao.noaa.gov/marine-operations/ships/oregon-ii",
    "MV-0763": "https://www.omao.noaa.gov/marine-operations/ships/oscar-dyson",
    "MV-0764": "https://www.omao.noaa.gov/marine-operations/ships/oscar-elton-sette",
    "MV-0803": "https://www.omao.noaa.gov/marine-operations/ships/pisces",
    "MV-0876": "https://www.omao.noaa.gov/marine-operations/ships/rainier",
    "MV-0882": "https://www.omao.noaa.gov/marine-operations/ships/reuben-lasker",
    "MV-0894": "https://www.omao.noaa.gov/marine-operations/ships/ronald-h-brown",
    "MV-1064": "https://www.omao.noaa.gov/marine-operations/ships/thomas-jefferson",
}

OPERATOR_PAGE = {
    "MV-0110": "https://bios.asu.edu/ship-ops",
    "MV-0112": "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/",
    "MV-0152": "https://scse.d.umn.edu/large-lakes-observatory/vessels-facilities/blue-heron",
    "MV-0309": "https://www.earth.miami.edu/about-us/administration/marine-operations/f-g-walton-smith-vessel/index.html",
    "MV-0423": "https://www.udel.edu/academics/colleges/ceoe/research/marine-operations/",
    "MV-0524": "https://www.soest.hawaii.edu/UHMC/KiloMoana.php",
    "MV-0600": "https://mac.unols.org/ship/marcus-g-langseth/",
    "MV-0690": "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/",
    "MV-0789": "https://www.rvdata.us/search/vessel/Pelican",
    "MV-0890": "https://scripps.ucsd.edu/ships/sproul/specifications",
    "MV-0893": "https://scripps.ucsd.edu/ships/revelle",
    "MV-0913": "https://scripps.ucsd.edu/ships/sally-ride",
    "MV-0923": "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/",
    "MV-0988": "https://mac.unols.org/ship/sikuliaq/",
    "MV-1063": "https://mac.unols.org/ship/thomas-g-thompson/",
}

# Heading devices from the UH static table (same fetch as data/adcp.json).
UH_HEADING = {
    "MV-0110": [("Ashtech", "ADU800")],
    "MV-0112": [("iXblue", "Phins")],
    "MV-0152": [("Applanix", "POS MV")],
    "MV-0309": [("Applanix", "POS MV")],
    "MV-0423": [("Applanix", "POS MV")],
    "MV-0524": [("Applanix", "POS MV")],
    "MV-0600": [("Kongsberg", "Seapath"), ("Applanix", "POS MV")],
    "MV-0690": [("Kongsberg", "Seapath")],
    "MV-0789": [("Trimble", "BX982")],
    "MV-0890": [("Ashtech", "ADU5")],
    "MV-0893": [("Kongsberg", "Seapath"), ("Ashtech", "ADU5"), ("iXblue", "Phins3")],
    "MV-0913": [("Kongsberg", "Seapath"), ("Trimble", "BX982"), ("iXblue", "Hydrins")],
    "MV-0923": [("Hemisphere", "Vector VS330")],
    "MV-0988": [("Kongsberg", "Seapath")],
    "MV-1063": [("Applanix", "POS MV V4"), ("Applanix", "POS MV V5")],
    "MV-0138": [("Applanix", "POS MV")],
    "MV-0316": [("Applanix", "POS MV")],
    "MV-0369": [("Applanix", "POS MV")],
    "MV-0403": [("Applanix", "POS MV")],
    "MV-0673": [("Applanix", "POS MV")],
    "MV-0751": [("Applanix", "POS MV")],
    "MV-0763": [("Applanix", "POS MV")],
    "MV-0764": [("Trimble", "ABX-Two")],
    "MV-0803": [("Applanix", "POS MV")],
    "MV-0882": [("Applanix", "POS MV")],
    "MV-0894": [("Applanix", "POS MV")],
    "MV-1064": [("Applanix", "POS MV")],
}

# Operator, NOAA, MAC, and MFP rows checked 2026-12-05. Models are copied
# from the cited page. No guessed models.
EXTRA = [
    # WHOI Atlantis specifications
    ("MV-0112", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor 75 kHz", "WHOI science acoustics list.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "hull_adcp", "ADCP", "Teledyne RDI", "Workhorse Mariner 300 kHz", "WHOI science acoustics list.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "echosounder", "multibeam", "Kongsberg", "EM124", "WHOI science acoustics list.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "echosounder", "subbottom", "Knudsen", "3260", "WHOI lists a Knudsen 3260 sub-bottom profiler plus 3.5 kHz and 12 kHz transducer arrays.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "echosounder", "splitbeam", "Kongsberg", "EK80", "WHOI lists an EK80 mid-water echo sounder.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "underway_seawater", "TSG", "Sea-Bird", "TSG", "WHOI names a SeaBird TSG without a model number on this page.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "medium"),
    ("MV-0112", "meteorological_package", "met station", "Vaisala", "WXT520", "WHOI meteorological sensors.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "gnss_attitude", "INS", "Kongsberg", "Seapath 380", "GNSS-aided inertial navigation.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/", "WHOI Atlantis specifications", AS_OF, "high"),
    ("MV-0112", "echosounder", "multibeam", "Kongsberg", "EM124", "MAC sonar field after the 2020-21 EM122 to EM124 upgrade.", "current", "https://mac.unols.org/ship/atlantis/", "UNOLS Multibeam Advisory Committee: Atlantis", AS_OF, "high"),
    # WHOI Armstrong specifications
    ("MV-0690", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor 38 kHz", "WHOI current profilers.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor 150 kHz", "WHOI current profilers.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "hull_adcp", "ADCP", "Teledyne RDI", "Workhorse Mariner 300 kHz", "WHOI current profilers.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "echosounder", "multibeam", "Kongsberg", "EM124", "WHOI and MAC.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "echosounder", "multibeam", "Kongsberg", "EM712", "WHOI and MAC.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "echosounder", "subbottom", "Kongsberg", "SBP29", "WHOI science acoustics list.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "echosounder", "splitbeam", "Kongsberg", "EK80", "WHOI lists an EK80 mid-water echo sounder.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "underway_seawater", "TSG", "Sea-Bird", "TSG", "WHOI names a SeaBird TSG without a model number on this page.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "medium"),
    ("MV-0690", "meteorological_package", "met station", "Vaisala", "WXT520", "WHOI meteorological sensors.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "gnss_attitude", "INS", "Kongsberg", "Seapath 380", "WHOI navigation.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "gnss_attitude", "INS", "Applanix", "POS/MV", "WHOI lists POS/MV precision GPS.", "current", "https://www.whoi.edu/what-we-do/explore/ships/ships-neil-armstrong/ships-neil-armstrong-specifications/", "WHOI Neil Armstrong specifications", AS_OF, "high"),
    ("MV-0690", "echosounder", "multibeam", "Kongsberg", "EM124", "MAC sonar field.", "current", "https://mac.unols.org/ship/neil-armstrong/", "UNOLS Multibeam Advisory Committee: Neil Armstrong", AS_OF, "high"),
    ("MV-0690", "echosounder", "multibeam", "Kongsberg", "EM712", "MAC sonar field.", "current", "https://mac.unols.org/ship/neil-armstrong/", "UNOLS Multibeam Advisory Committee: Neil Armstrong", AS_OF, "high"),
    # UH Kilo Moana
    ("MV-0524", "echosounder", "multibeam", "Kongsberg", "EM122", "UH marine center: Simrad EM122 12 kHz.", "current", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "high"),
    ("MV-0524", "echosounder", "multibeam", "Kongsberg", "EM710", "UH marine center: Simrad EM710 70-100 kHz.", "current", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "high"),
    ("MV-0524", "echosounder", "subbottom", "Knudsen", "320B/R", "UH lists a 4 kHz sub-bottom profiler with a Knudsen 320B/R deck box.", "current", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "high"),
    ("MV-0524", "gravimeter", "gravimeter", "Bell", "BGM-3", "UH lists a Bell BGM-3 marine gravimeter in a locked space.", "current", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "high"),
    ("MV-0524", "magnetometer", "magnetometer", "Geometrics", "G-882", "UH names a Geometrics G-882 cesium magnetometer. The page does not say whether it is hull-mounted or towed.", "unknown", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "medium"),
    ("MV-0524", "gnss_attitude", "INS", "Applanix", "POS/MV Oceanmaster v5", "UH navigation list.", "current", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "high"),
    ("MV-0524", "underway_seawater", "TSG", "unknown", "unknown", "UH says the chemistry lab houses the thermosalinograph, fluorometer, and pCO2 system without models on this paragraph.", "current", "https://www.soest.hawaii.edu/UHMC/KiloMoana.php", "University of Hawaii: Kilo Moana", AS_OF, "low"),
    ("MV-0524", "echosounder", "multibeam", "Kongsberg", "EM122", "MAC sonar field, QAT through January 2026.", "current", "https://mac.unols.org/ship/kilo-moana/", "UNOLS Multibeam Advisory Committee: Kilo Moana", AS_OF, "high"),
    ("MV-0524", "echosounder", "multibeam", "Kongsberg", "EM710", "MAC sonar field.", "current", "https://mac.unols.org/ship/kilo-moana/", "UNOLS Multibeam Advisory Committee: Kilo Moana", AS_OF, "high"),
    # Scripps Revelle / Ride / MAC
    ("MV-0893", "hull_adcp", "ADCP", "unknown", "unknown", "Scripps says several acoustic Doppler current profilers sit on the under-hull gondola. This page does not name models.", "current", "https://scripps.ucsd.edu/ships/revelle", "Scripps: Roger Revelle", AS_OF, "low"),
    ("MV-0893", "echosounder", "multibeam", "unknown", "unknown", "Scripps names deep- and shallow-water multibeam mapping systems on the gondola without models.", "current", "https://scripps.ucsd.edu/ships/revelle", "Scripps: Roger Revelle", AS_OF, "low"),
    ("MV-0893", "echosounder", "subbottom", "unknown", "unknown", "Scripps names a sub-bottom profiler on the gondola without a model.", "current", "https://scripps.ucsd.edu/ships/revelle", "Scripps: Roger Revelle", AS_OF, "low"),
    ("MV-0893", "echosounder", "multibeam", "Kongsberg", "EM124", "MAC sonar field, QAT April 2025.", "current", "https://mac.unols.org/ship/roger-revelle/", "UNOLS Multibeam Advisory Committee: Roger Revelle", AS_OF, "high"),
    ("MV-0893", "echosounder", "multibeam", "Kongsberg", "EM712", "MAC sonar field. MAC also notes a Seapath 380-R3 installed in 2024.", "current", "https://mac.unols.org/ship/roger-revelle/", "UNOLS Multibeam Advisory Committee: Roger Revelle", AS_OF, "high"),
    ("MV-0893", "gnss_attitude", "INS", "Kongsberg", "Seapath 380-R3", "MAC 2025 QAT notes a Seapath 380 and MGC-R3 received in 2024.", "current", "https://mac.unols.org/ship/roger-revelle/", "UNOLS Multibeam Advisory Committee: Roger Revelle", AS_OF, "high"),
    ("MV-0913", "echosounder", "multibeam", "Kongsberg", "EM124", "MAC sonar field, QAT January 2025.", "current", "https://mac.unols.org/ship/sally-ride/", "UNOLS Multibeam Advisory Committee: Sally Ride", AS_OF, "high"),
    ("MV-0913", "echosounder", "multibeam", "Kongsberg", "EM712", "MAC sonar field.", "current", "https://mac.unols.org/ship/sally-ride/", "UNOLS Multibeam Advisory Committee: Sally Ride", AS_OF, "high"),
    # Walton Smith
    ("MV-0309", "underway_seawater", "TSG", "Sea-Bird", "SBE 45 MicroTSG", "Miami lists a Sea-Bird SBE 45 in the bow flow-through system.", "current", "https://www.earth.miami.edu/about-us/administration/marine-operations/f-g-walton-smith-vessel/index.html", "University of Miami: F.G. Walton Smith", AS_OF, "high"),
    ("MV-0309", "underway_seawater", "temperature", "Sea-Bird", "SBE 38", "Miami lists a Sea-Bird digital oceanographic thermometer in the flow-through system.", "current", "https://www.earth.miami.edu/about-us/administration/marine-operations/f-g-walton-smith-vessel/index.html", "University of Miami: F.G. Walton Smith", AS_OF, "high"),
    ("MV-0309", "meteorological_package", "met station", "unknown", "unknown", "Miami names a meteorological suite (wind, air temperature) and lists R.M. Young, Eppley, and Biospherical as manufacturers without pairing each sensor to a model.", "current", "https://www.earth.miami.edu/about-us/administration/marine-operations/f-g-walton-smith-vessel/index.html", "University of Miami: F.G. Walton Smith", AS_OF, "low"),
    ("MV-0309", "hull_adcp", "ADCP", "unknown", "unknown", "Miami says transducer wells contain ADCP and depth-sounder transducers. This paragraph does not name ADCP models.", "current", "https://www.earth.miami.edu/about-us/administration/marine-operations/f-g-walton-smith-vessel/index.html", "University of Miami: F.G. Walton Smith", AS_OF, "low"),
    # Savannah operator page and cruise-planning manual
    ("MV-0923", "hull_adcp", "ADCP", "Teledyne RDI", "300 kHz", "Skidaway science systems list: T-RDI 300 kHz and 1200 kHz ADCPs.", "current", "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/", "Skidaway: R/V Savannah", AS_OF, "medium"),
    ("MV-0923", "hull_adcp", "ADCP", "Teledyne RDI", "1200 kHz", "Skidaway science systems list.", "current", "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/", "Skidaway: R/V Savannah", AS_OF, "medium"),
    ("MV-0923", "underway_seawater", "TSG", "Sea-Bird", "SBE 21", "Skidaway science systems list.", "current", "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/", "Skidaway: R/V Savannah", AS_OF, "high"),
    ("MV-0923", "data_acquisition", "acquisition system", "NOAA", "SCS", "Skidaway names the NOAA SCS data acquisition system.", "current", "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/", "Skidaway: R/V Savannah", AS_OF, "high"),
    ("MV-0923", "meteorological_package", "met station", "unknown", "unknown", "Skidaway lists a full meteorological package with dual wind monitors without naming the package model.", "current", "https://www.skio.uga.edu/marine-ops-2/rv-savannah-2/", "Skidaway: R/V Savannah", AS_OF, "low"),
    ("MV-0923", "echosounder", "subbottom", "Knudsen", "3260", "Savannah cruise-planning manual: Knudsen 3260 chirp echosounder.", "current", "https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf", "R/V Savannah Cruise Planning Manual v4.0", AS_OF, "high"),
    ("MV-0923", "data_acquisition", "acquisition system", "NOAA", "SCS 4.6", "Cruise-planning manual names NOAA SCS Version 4.6. The operator page does not print a version.", "current", "https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf", "R/V Savannah Cruise Planning Manual v4.0", AS_OF, "medium"),
    ("MV-0923", "hull_adcp", "ADCP", "Teledyne RDI", "Workhorse 300 or 600 kHz", "Cruise-planning manual says a 300 or 600 kHz workhorse ADCP is mounted in the ship's well. That wording disagrees with the operator page 1200 kHz line and with the UH WH1200 pair.", "unknown", "https://www.skio.uga.edu/wp-content/uploads/2026/04/RV-Savannah-CruisePlanningManual_v4.0_FINAL.pdf", "R/V Savannah Cruise Planning Manual v4.0", AS_OF, "low"),
    # Langseth MAC + UNOLS 2025 workshop PDF
    ("MV-0600", "echosounder", "multibeam", "Kongsberg", "EM122", "MAC sonar field; 2023 QAT. UNOLS 2025 workshop PDF also names Kongsberg EM 122.", "current", "https://mac.unols.org/ship/marcus-g-langseth/", "UNOLS Multibeam Advisory Committee: Marcus G. Langseth", AS_OF, "high"),
    ("MV-0600", "hull_adcp", "ADCP", "Teledyne RDI", "75 kHz", "UNOLS 2025 LDEO workshop PDF: ADCP Teledyne 75.", "current", "https://www.unols.org/sites/default/files/2026-01/2025_msroc_early_career_workshop_-_ldeo_office_of_marine_operations_-_rv_marcus_g._langseth_1.pdf", "LDEO Office of Marine Operations Langseth briefing (Dec 2025)", AS_OF, "medium"),
    ("MV-0600", "echosounder", "subbottom", "Knudsen", "3260", "UNOLS 2025 briefing: Knudsen 3260 B/R sub-bottom profiler 2.0-6.0 kHz.", "current", "https://www.unols.org/sites/default/files/2026-01/2025_msroc_early_career_workshop_-_ldeo_office_of_marine_operations_-_rv_marcus_g._langseth_1.pdf", "LDEO Office of Marine Operations Langseth briefing (Dec 2025)", AS_OF, "high"),
    ("MV-0600", "gnss_attitude", "INS", "Kongsberg", "Seapath 330", "MAC 2023 QAT updated Seapath 330, POS MV V5, and EM122 configurations.", "current", "https://mac.unols.org/reports/2023-r-v-langseth-em122-qat-report/", "MAC 2023 Langseth EM122 QAT report", AS_OF, "high"),
    ("MV-0600", "gnss_attitude", "INS", "Applanix", "POS MV V5", "MAC 2023 QAT.", "current", "https://mac.unols.org/reports/2023-r-v-langseth-em122-qat-report/", "MAC 2023 Langseth EM122 QAT report", AS_OF, "high"),
    # Sikuliaq / Thompson MAC
    ("MV-0988", "echosounder", "multibeam", "Kongsberg", "EM304 MKII", "MAC sonar field, QAT February 2025.", "current", "https://mac.unols.org/ship/sikuliaq/", "UNOLS Multibeam Advisory Committee: Sikuliaq", AS_OF, "high"),
    ("MV-0988", "echosounder", "multibeam", "Kongsberg", "EM710", "MAC sonar field.", "current", "https://mac.unols.org/ship/sikuliaq/", "UNOLS Multibeam Advisory Committee: Sikuliaq", AS_OF, "high"),
    ("MV-1063", "echosounder", "multibeam", "Kongsberg", "EM302", "MAC sonar-system field still lists EM302.", "current", "https://mac.unols.org/ship/thomas-g-thompson/", "UNOLS Multibeam Advisory Committee: Thomas G. Thompson", AS_OF, "medium"),
    ("MV-1063", "echosounder", "multibeam", "Kongsberg", "EM124", "MAC 2025 SAT report (TN447, 1-8 December 2025) describes a new EM124 after a Singapore shipyard upgrade.", "current", "https://mac.unols.org/ship/thomas-g-thompson/", "UNOLS Multibeam Advisory Committee: Thomas G. Thompson EM124 SAT 2025", AS_OF, "high"),
    # MFP public inventory rows that disagree with or add to UH/R2R
    ("MV-0110", "hull_adcp", "ADCP", "unknown", "Sentinel V100", "MFP lists a Sentinel V100 in addition to the UH OS75.", "unknown", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0152", "hull_adcp", "ADCP", "Teledyne RDI", "Sentinel V RT SV500", "MFP lists OSII 150F and a Sentinel V RT SV500.", "unknown", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0152", "data_acquisition", "acquisition system", "NOAA", "SCS", "MFP lists NOAA SCS on Blue Heron as well as UHDAS.", "current", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0152", "echosounder", "multibeam", "Teledyne Reson", "SeaBat 7101", "MFP lists SeaBat 7101. R2R lists SeaBat 8101.", "unknown", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0309", "hull_adcp", "ADCP", "Teledyne RDI", "WM-1200", "MFP lists WM-1200 in addition to the UH WH600 and OS75 pair.", "unknown", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0423", "hull_adcp", "ADCP", "Teledyne RDI", "WM-600", "MFP lists a 600 kHz unit next to Mariner 300.", "unknown", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0923", "hull_adcp", "ADCP", "Teledyne RDI", "WH600", "MFP lists WH300 and WH600. UH lists WH1200 with secondary WH300.", "unknown", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    ("MV-0923", "data_acquisition", "acquisition system", "NOAA", "SCS 4.9.1.4369", "MFP lists NOAA SCS 4.9.1.4369.", "current", MFP_URL, "U.S. Academic Research Fleet public equipment inventory", MFP_AS_OF, "medium"),
    # NOAA OMAO pages (system present, model often unnamed)
    ("MV-0138", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam echo sounder (MBES) for fish and seafloor mapping. Depth class not stated.", "current", OMAO["MV-0138"], "NOAA OMAO: Bell M. Shimada", "2026-11-30", "low"),
    ("MV-0310", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam echo sounders for depth measurement. Depth class not stated.", "current", OMAO["MV-0310"], "NOAA OMAO: Fairweather", "2026-11-30", "low"),
    ("MV-0316", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam echo sounders for depth measurement. Depth class not stated.", "current", OMAO["MV-0316"], "NOAA OMAO: Ferdinand R. Hassler", "2026-11-30", "low"),
    ("MV-0403", "echosounder", "multibeam", "unknown", "unknown", "OMAO: MBES for fish, plankton, and the sea floor.", "current", OMAO["MV-0403"], "NOAA OMAO: Henry B. Bigelow", "2026-11-30", "low"),
    ("MV-0403", "echosounder", "singlebeam", "unknown", "unknown", "OMAO: vertical beam echo sounder (VBES).", "current", OMAO["MV-0403"], "NOAA OMAO: Henry B. Bigelow", "2026-11-30", "low"),
    ("MV-0673", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam echo sounder. Depth class not stated.", "current", OMAO["MV-0673"], "NOAA OMAO: Nancy Foster", "2026-11-30", "low"),
    ("MV-0673", "echosounder", "singlebeam", "unknown", "unknown", "OMAO: single beam echo sounder.", "current", OMAO["MV-0673"], "NOAA OMAO: Nancy Foster", "2026-11-30", "low"),
    ("MV-0673", "underway_seawater", "TSG", "unknown", "unknown", "OMAO names a thermosalinograph without a model.", "current", OMAO["MV-0673"], "NOAA OMAO: Nancy Foster", "2026-11-30", "low"),
    ("MV-0751", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam sonar for seafloor mapping. Model is on the 2024 mapping readiness report, not this page.", "current", OMAO["MV-0751"], "NOAA OMAO: Okeanos Explorer", "2026-11-30", "low"),
    ("MV-0751", "echosounder", "singlebeam", "unknown", "unknown", "OMAO: single beam sonar.", "current", OMAO["MV-0751"], "NOAA OMAO: Okeanos Explorer", "2026-11-30", "low"),
    ("MV-0763", "echosounder", "splitbeam", "unknown", "unknown", "OMAO: acoustic echosounders to detect fish and invertebrates. The page does not name EK60 or EK80.", "current", OMAO["MV-0763"], "NOAA OMAO: Oscar Dyson", "2026-11-30", "low"),
    ("MV-0803", "echosounder", "multibeam", "unknown", "unknown", "OMAO: MBES for the water column and the sea floor.", "current", OMAO["MV-0803"], "NOAA OMAO: Pisces", "2026-11-30", "low"),
    ("MV-0876", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam echo sounders. Five launches use shallow-water multibeam. Hull versus launch install is not separated on this page.", "current", OMAO["MV-0876"], "NOAA OMAO: Rainier", "2026-11-30", "low"),
    ("MV-0882", "meteorological_package", "met station", "unknown", "unknown", "OMAO: meteorological data collection systems. No models.", "current", OMAO["MV-0882"], "NOAA OMAO: Reuben Lasker", "2026-11-30", "low"),
    ("MV-0882", "echosounder", "splitbeam", "unknown", "unknown", "OMAO: multi-frequency scientific sonars. The page does not name EK60 or EK80.", "current", OMAO["MV-0882"], "NOAA OMAO: Reuben Lasker", "2026-11-30", "low"),
    ("MV-0894", "echosounder", "multibeam", "unknown", "unknown", "OMAO names a multibeam echo sounder without a model.", "current", OMAO["MV-0894"], "NOAA OMAO: Ronald H. Brown", "2026-11-30", "low"),
    ("MV-0894", "echosounder", "subbottom", "unknown", "unknown", "OMAO names a sub-bottom profiler without a model.", "current", OMAO["MV-0894"], "NOAA OMAO: Ronald H. Brown", "2026-11-30", "low"),
    ("MV-0894", "hull_adcp", "ADCP", "unknown", "unknown", "OMAO names an acoustic Doppler current profiler. Mount not stated on this page.", "current", OMAO["MV-0894"], "NOAA OMAO: Ronald H. Brown", "2026-11-30", "low"),
    ("MV-1064", "echosounder", "multibeam", "unknown", "unknown", "OMAO: multibeam echo sounders for depth measurement.", "current", OMAO["MV-1064"], "NOAA OMAO: Thomas Jefferson", "2026-11-30", "low"),
    # NOAA characteristics sheets (dated; keep as sourced, flag age in notes)
    ("MV-0138", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor 75 kHz", "OMAO characteristics sheet. Software line prints UMDAS (read as UHDAS). Sheet date is not printed as a year on the extracted lines.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "medium"),
    ("MV-0138", "underway_seawater", "TSG", "Sea-Bird", "SBE 21", "Characteristics sheet: thermosalinograph SBE21 and SBE45.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "medium"),
    ("MV-0138", "underway_seawater", "TSG", "Sea-Bird", "SBE 45", "Characteristics sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "medium"),
    ("MV-0138", "underway_seawater", "fluorometer", "Turner", "10AU", "Characteristics sheet: in-line fluorometer Turner 10AU.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "medium"),
    ("MV-0138", "echosounder", "splitbeam", "Simrad", "EK60", "Characteristics sheet: EK60 18, 38, 70, 120, 200 kHz.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "medium"),
    ("MV-0138", "echosounder", "multibeam", "Simrad", "ME70", "Characteristics sheet lists ME70 and notes CASREP.", "unknown", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "low"),
    ("MV-0138", "gnss_attitude", "INS", "Applanix", "POS MV V4", "Characteristics sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "medium"),
    ("MV-0138", "data_acquisition", "acquisition system", "NOAA", "SCS", "Characteristics sheet: data collected by the ship's Scientific Computer System (SCS).", "current", "https://www.omao.noaa.gov/sites/default/files/documents/bell-shimada-specifications.pdf", "NOAA Ship Bell M. Shimada characteristics sheet", AS_OF, "high"),
    ("MV-0403", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor 75 kHz", "OMAO characteristics sheet 2 July 2018. This 75 kHz line disagrees with the UH table OS150.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "medium"),
    ("MV-0403", "underway_seawater", "TSG", "Sea-Bird", "SBE 45", "2018 sheet: SBE45 Micro TSG and SBE 38. SCS table also lists SBE21 and SBE45.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "medium"),
    ("MV-0403", "underway_seawater", "TSG", "Sea-Bird", "SBE 21", "2018 sheet SCS table.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "medium"),
    ("MV-0403", "underway_seawater", "fluorometer", "Turner", "10AU", "2018 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "medium"),
    ("MV-0403", "echosounder", "splitbeam", "Simrad", "EK60", "2018 sheet: EK60 18, 38, 120, 200 kHz.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "medium"),
    ("MV-0403", "echosounder", "multibeam", "Simrad", "ME70", "2018 sheet lists ME70 and notes CASREP.", "unknown", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "low"),
    ("MV-0403", "gnss_attitude", "INS", "Applanix", "POS MV V5", "2018 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "medium"),
    ("MV-0403", "data_acquisition", "acquisition system", "NOAA", "SCS", "2018 sheet: data collected by SCS.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/HB%20SpecSheet%2002JUL2018.pdf", "NOAA Ship Henry B. Bigelow characteristics sheet (2 Jul 2018)", AS_OF, "high"),
    ("MV-0764", "underway_seawater", "TSG", "Sea-Bird", "SBE 45", "OMAO sheet 25 Feb 2014: SBE 45 and SBE 21 in the scientific seawater system.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf", "NOAA Ship Oscar Elton Sette characteristics sheet (25 Feb 2014)", AS_OF, "medium"),
    ("MV-0764", "underway_seawater", "TSG", "Sea-Bird", "SBE 21", "2014 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf", "NOAA Ship Oscar Elton Sette characteristics sheet (25 Feb 2014)", AS_OF, "medium"),
    ("MV-0764", "data_acquisition", "acquisition system", "NOAA", "SCS 4.7.0", "2014 sheet: SCS 4.7.0, two servers.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Oscar%20Elton%20Sette%20-%20Final%2025FEB2014.pdf", "NOAA Ship Oscar Elton Sette characteristics sheet (25 Feb 2014)", AS_OF, "medium"),
    ("MV-0876", "echosounder", "multibeam", "Kongsberg", "EM710", "Rainier characteristics sheet: 1 Kongsberg EM-710. The same sheet lists Reson 7125 and 8125 on survey launches.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf", "NOAA Ship Rainier characteristics sheet", AS_OF, "medium"),
    ("MV-0876", "echosounder", "multibeam", "Reson", "SeaBat 7125", "Sheet lists four Reson 7125 dual-frequency systems on launches, not as a hull install.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf", "NOAA Ship Rainier characteristics sheet", AS_OF, "medium"),
    ("MV-0876", "gnss_attitude", "INS", "Applanix", "POS MV", "Sheet: Applanix POS MV on the launch mapping systems.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf", "NOAA Ship Rainier characteristics sheet", AS_OF, "medium"),
    ("MV-0876", "data_acquisition", "acquisition system", "NOAA", "SCS", "Sheet: data collected by the ship's SCS.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Rainier%20-%20Final.pdf", "NOAA Ship Rainier characteristics sheet", AS_OF, "high"),
    ("MV-0894", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor 75 kHz", "Brown characteristics sheet 16 Apr 2015: 75 kHz Ocean Surveyor with UHDAS.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "medium"),
    ("MV-0894", "underway_seawater", "TSG", "Sea-Bird", "SBE 21", "2015 sheet: SBE21 at intake, SBE45 in hydro lab.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "medium"),
    ("MV-0894", "underway_seawater", "TSG", "Sea-Bird", "SBE 45", "2015 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "medium"),
    ("MV-0894", "underway_seawater", "fluorometer", "Turner", "unknown", "2015 sheet: inline Turner fluorometer, data in SCS. Model number not printed on the extracted lines.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "low"),
    ("MV-0894", "echosounder", "multibeam", "Kongsberg", "EM122", "2015 sheet: Kongsberg EM122 with SIS. This sheet is eleven years old.", "historical", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "low"),
    ("MV-0894", "gnss_attitude", "INS", "Applanix", "POS MV V5", "2015 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "medium"),
    ("MV-0894", "data_acquisition", "acquisition system", "NOAA", "SCS 4.9.0", "2015 sheet: NOAA SCS v.4.9.0.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/RB_Specifications_4-16-2015.pdf", "NOAA Ship Ronald H. Brown characteristics sheet (16 Apr 2015)", AS_OF, "medium"),
    ("MV-0751", "echosounder", "multibeam", "Kongsberg", "EM302", "Okeanos characteristics sheet 14 Jan 2014: Kongsberg EM-302. Superseded by the 2024 mapping readiness report EM 304 MKII.", "historical", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Okeanos%20Explorer%20-%20Final%2014Jan2014.pdf", "NOAA Ship Okeanos Explorer characteristics sheet (14 Jan 2014)", AS_OF, "low"),
    ("MV-0751", "underway_seawater", "TSG", "Sea-Bird", "SBE 45", "2014 sheet: SBE-45 FastCat Micro.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Okeanos%20Explorer%20-%20Final%2014Jan2014.pdf", "NOAA Ship Okeanos Explorer characteristics sheet (14 Jan 2014)", AS_OF, "medium"),
    ("MV-0751", "gnss_attitude", "INS", "Applanix", "POS/MV 320", "2014 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Okeanos%20Explorer%20-%20Final%2014Jan2014.pdf", "NOAA Ship Okeanos Explorer characteristics sheet (14 Jan 2014)", AS_OF, "medium"),
    ("MV-0751", "data_acquisition", "acquisition system", "NOAA", "SCS v4", "2014 sheet.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Okeanos%20Explorer%20-%20Final%2014Jan2014.pdf", "NOAA Ship Okeanos Explorer characteristics sheet (14 Jan 2014)", AS_OF, "medium"),
    ("MV-0751", "echosounder", "subbottom", "Knudsen", "CHIRP", "2014 sheet names a Knudsen CHIRP sub-bottom profiler without 3260 on that line.", "historical", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Okeanos%20Explorer%20-%20Final%2014Jan2014.pdf", "NOAA Ship Okeanos Explorer characteristics sheet (14 Jan 2014)", AS_OF, "low"),
    ("MV-0310", "data_acquisition", "acquisition system", "NOAA", "SCS", "Fairweather characteristics sheet lists SCS in the standard configuration. It does not name an ADCP.", "current", "https://www.omao.noaa.gov/sites/default/files/documents/NOAA%20Ship%20Fairweather%20-%20Final%206Dec2013.pdf", "NOAA Ship Fairweather characteristics sheet (6 Dec 2013)", AS_OF, "medium"),
    # Okeanos 2024 NOAA library report (current mapping suite)
    ("MV-0751", "echosounder", "multibeam", "Kongsberg", "EM 304 MKII", "2024 mapping systems readiness report. 26 kHz, installed TX 2021 / RX 2018 / transceiver 2020.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "echosounder", "splitbeam", "Simrad", "EK60 ES18", "2024 report Table 2.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "echosounder", "splitbeam", "Simrad", "EK80 ES38-7", "2024 report.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "echosounder", "splitbeam", "Simrad", "EK80 ES70-7C", "2024 report.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "echosounder", "splitbeam", "Simrad", "EK60 ES120-7C", "2024 report.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "echosounder", "splitbeam", "Simrad", "EK60 ES200-7C", "2024 report.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "echosounder", "subbottom", "Knudsen", "3260", "2024 report: 3.5 kHz Knudsen 3260, installed 2008.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "hull_adcp", "ADCP", "Teledyne RDI", "Workhorse Mariner WH300", "2024 report. UHDAS monitors health and collects data.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "hull_adcp", "ADCP", "Teledyne RDI", "Ocean Surveyor OS38", "2024 report. OS38 replaced in 2021.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "data_acquisition", "acquisition system", "University of Hawaii", "UHDAS", "2024 report: UHDAS is used to monitor ADCP health and collect ocean current data.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "gnss_attitude", "INS", "Applanix", "POS MV 320 V5", "2024 report.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "gnss_attitude", "INS", "Kongsberg", "Seapath 380-R3", "2024 report: demonstrational unit installed before the 2022 season as a backup to POS MV.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "underway_seawater", "TSG", "Sea-Bird", "SBE 45", "2024 report: scientific seawater system SBE 45 TSG and SBE 38. Outputs saved in SCS.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "underway_seawater", "temperature", "Sea-Bird", "SBE 38", "2024 report.", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
    ("MV-0751", "data_acquisition", "acquisition system", "NOAA", "SCS", "2024 report: TSG and SBE 38 outputs are saved in the Scientific Computer System (SCS).", "current", "https://repository.library.noaa.gov/view/noaa/65609/noaa_65609_DS1.pdf", "NOAA Ship Okeanos Explorer Mapping Systems Readiness Report 2024", AS_OF, "high"),
]


def dash_ok(s: str) -> bool:
    return not DASH.search(s or "")


def load_fleet():
    fm = json.loads((ROOT / "data" / "fleet_memberships.json").read_text(encoding="utf-8"))
    unols = sorted(k for k, v in fm["vessels"].items() if "unols" in v)
    vessels = {v["id"]: v for v in json.loads((ROOT / "data" / "vessels.json").read_text(encoding="utf-8"))}
    fleet = []
    for vid in unols:
        fleet.append({"vessel_id": vid, "name": vessels[vid]["name"], "fleet": "UNOLS"})
    for vid in NOAA_IDS:
        fleet.append({"vessel_id": vid, "name": vessels[vid]["name"], "fleet": "NOAA OMAO"})
    return fleet, vessels, set(unols + NOAA_IDS)


def recency_status(recency: str | None) -> str:
    if recency == "recent":
        return "current"
    if recency == "legacy":
        return "historical"
    return "unknown"


def recency_conf(recency: str | None) -> str:
    if recency == "recent":
        return "medium"
    if recency == "legacy":
        return "medium"
    return "low"


def uh_model_text(item) -> str:
    if isinstance(item, str):
        return item
    if isinstance(item, dict):
        return str(item.get("model") or "")
    return ""


def row(vessel_id, category, component, make, model, notes, status, source_url, source_name, as_of, confidence, **extra):
    rec = {
        "vessel_id": vessel_id,
        "system_category": category,
        "component": component,
        "make": make or "unknown",
        "model": model or "unknown",
        "notes": notes or "",
        "status": status,
        "source_url": source_url,
        "source_name": source_name,
        "as_of": as_of,
        "confidence": confidence,
    }
    rec.update(extra)
    return rec


def from_r2r(ids: set[str]) -> list[dict]:
    out = []
    rdir = ROOT / "data" / "equipment" / "r2r"
    for vid in sorted(ids):
        path = rdir / f"{vid}.json"
        if not path.exists():
            continue
        doc = json.loads(path.read_text(encoding="utf-8"))
        url = doc.get("r2r_url") or "https://www.rvdata.us/"
        for it in doc.get("items") or []:
            dt = (it.get("device_type") or "").lower()
            mapped = R2R_MAP.get(dt)
            if not mapped:
                continue
            cat, comp = mapped
            make = (it.get("make") or "").strip() or "unknown"
            model = (it.get("model") or "").strip() or "unknown"
            recency = it.get("recency")
            loc = it.get("location")
            last = it.get("last_seen")
            notes = "R2R underway inventory."
            if loc:
                notes += " Location: " + str(loc) + "."
            if last is not None:
                notes += " Device-type last_seen year " + str(last) + " (year is for the type, not this make/model)."
            if recency == "unverified":
                notes += " Recency unverified: no cruise fileset of this type."
            if cat == "magnetometer":
                notes += " Permanence of install is not stated."
            out.append(row(
                vid, cat, comp, make, model, notes,
                recency_status(recency), url, "R2R vessel underway inventory",
                R2R_AS_OF, recency_conf(recency),
                r2r_device_type=dt, r2r_recency=recency,
            ))
    return out


def from_adcp(ids: set[str]) -> list[dict]:
    adcp = json.loads((ROOT / "data" / "adcp.json").read_text(encoding="utf-8"))["vessels"]
    out = []
    for vid in sorted(ids):
        rec = adcp.get(vid)
        if not rec:
            continue
        if rec.get("uhdas") == "yes":
            models = rec.get("adcp_models") or []
            for item in models:
                model = uh_model_text(item)
                if not model:
                    continue
                secondary = isinstance(item, dict) and item.get("secondary") is True
                notes = "University of Hawaii current installation table."
                if secondary:
                    notes += " UH lists this code in parentheses (secondary or intermittent unit)."
                if rec.get("notes"):
                    notes += " " + rec["notes"]
                out.append(row(
                    vid, "hull_adcp", "ADCP", "Teledyne RDI", model, notes,
                    "historical" if rec.get("historical") else "current",
                    UH_URL, "University of Hawaii UHDAS installation table",
                    UH_AS_OF, "high", uhdas="yes",
                ))
            notes = "UH table: UHDAS installed."
            if rec.get("notes"):
                notes += " " + rec["notes"]
            out.append(row(
                vid, "data_acquisition", "acquisition system", "University of Hawaii", "UHDAS",
                notes, "current", UH_URL, "University of Hawaii UHDAS installation table",
                UH_AS_OF, "high", uhdas="yes",
            ))
        else:
            notes = rec.get("notes") or "Not on the public UHDAS list."
            out.append(row(
                vid, "hull_adcp", "ADCP", "unknown", "unknown", notes,
                "unknown", UH_URL, "University of Hawaii UHDAS installation table",
                UH_AS_OF, "low", uhdas="no",
            ))
        for make, model in UH_HEADING.get(vid, []):
            out.append(row(
                vid, "gnss_attitude", "heading", make, model,
                "Accurate heading device listed next to this ship on the UH UHDAS table.",
                "current", UH_URL, "University of Hawaii UHDAS installation table",
                UH_AS_OF, "high",
            ))
    return out


def from_extra() -> list[dict]:
    out = []
    for vid, cat, comp, make, model, notes, status, url, name, as_of, conf in EXTRA:
        out.append(row(vid, cat, comp, make, model, notes, status, url, name, as_of, conf))
    return out


def from_noaa_scs(ids: set[str]) -> list[dict]:
    """SCSShore is NOAA's public SCS product. Spec sheets already name SCS on several ships."""
    out = []
    named = {r[0] for r in EXTRA if r[1] == "data_acquisition" and "SCS" in (r[4] or "")}
    for vid in NOAA_IDS:
        if vid not in ids or vid in named:
            continue
        out.append(row(
            vid, "data_acquisition", "acquisition system", "NOAA", "SCS",
            "This ship has a public SCSShore ship-statistics page. SCSShore is NOAA's Scientific Computer System shore product. The OMAO page links Additional Specs: SCSShore. Model version is not printed there.",
            "current", OMAO[vid], "NOAA OMAO ship page (SCSShore link)",
            AS_OF, "medium",
        ))
        out.append(row(
            vid, "data_acquisition", "acquisition system", "NOAA", "SCS",
            "SCSShore home page describes SCS as the NOAA shipboard data acquisition and display system.",
            "current", SCS_HOME, "NOAA Scientific Computer System (SCSShore)",
            AS_OF, "medium",
        ))
    return out


def assign_ids(rows: list[dict]) -> list[dict]:
    seen = set()
    out = []
    n = 0
    for r in rows:
        key = (
            r["vessel_id"], r["system_category"], r.get("component"),
            r["make"], r["model"], r["source_url"], r["status"],
        )
        if key in seen:
            continue
        seen.add(key)
        n += 1
        rec = dict(r)
        rec["id"] = f"uw-{n:04d}"
        out.append(rec)
    return out


def norm_token(s: str) -> str:
    s = (s or "").lower()
    s = s.replace("&", " and ")
    s = re.sub(r"[^a-z0-9]+", "", s)
    repl = {
        "workhorsemariner": "wh",
        "workhorse": "wh",
        "oceansurveyor": "os",
        "osii": "os",
        "wm": "wh",
        "em304mkii": "em304",
        "em304mk2": "em304",
        "seabat": "seabat",
        "sbe45microtsg": "sbe45",
        "sbe45micro": "sbe45",
        "posmv": "posmv",
        "posmv320v5": "posmv320",
        "posmv320v4": "posmv320",
    }
    for a, b in repl.items():
        if s.startswith(a):
            s = b + s[len(a):]
    return s


def adcp_key(model: str) -> str:
    t = norm_token(model)
    for code in ("os150", "os75", "os38", "wh1200", "wh600", "wh300", "nb300", "vm150", "vm300"):
        if code in t:
            return code
    m = re.search(r"(os|wh|nb|vm)(\d{2,4})", t)
    return m.group(0) if m else t


def mb_key(model: str) -> str:
    t = (model or "").lower().replace(" ", "")
    m = re.search(r"em(\d{3,4})", t)
    if m:
        return "em" + m.group(1)
    m = re.search(r"seabat(\d{4})", t)
    if m:
        return "seabat" + m.group(1)
    return norm_token(model)


def find_conflicts(rows: list[dict], names: dict) -> list[dict]:
    by = defaultdict(list)
    for r in rows:
        if r.get("fill") == "unknown_absent":
            continue
        by[(r["vessel_id"], r["system_category"])].append(r)
    conflicts = []

    def add(vid, cat, reason, subset):
        conflicts.append({
            "vessel_id": vid,
            "vessel": names.get(vid, vid),
            "system_category": cat,
            "reason": reason,
            "candidate_ids": [r["id"] for r in subset],
            "values": [
                {
                    "id": r["id"],
                    "make": r["make"],
                    "model": r["model"],
                    "status": r["status"],
                    "source_url": r["source_url"],
                    "as_of": r["as_of"],
                }
                for r in subset
            ],
        })

    for (vid, cat), recs in sorted(by.items()):
        if cat == "hull_adcp":
            uh = [r for r in recs if r["source_url"] == UH_URL and r["make"] != "unknown" and r["component"] == "ADCP"]
            other = [r for r in recs if r["source_url"] != UH_URL and r["component"] == "ADCP" and r["model"] != "unknown" and r["status"] != "historical"]
            uh_keys = {adcp_key(r["model"]) for r in uh}
            extra = [r for r in other if adcp_key(r["model"]) not in uh_keys and adcp_key(r["model"])]
            if uh_keys and extra:
                add(vid, cat, "UH UHDAS table current models differ from another public inventory that still lists additional ADCP models as current.", uh + extra)
            pdf75 = [r for r in recs if vid == "MV-0403" and "75" in (r["model"] or "") and "Bigelow" in (r.get("source_name") or "")]
            uh150 = [r for r in recs if vid == "MV-0403" and adcp_key(r["model"]) == "os150"]
            if pdf75 and uh150:
                add(vid, cat, "Henry B. Bigelow: 2018 OMAO sheet lists Ocean Surveyor 75 kHz; UH table lists OS150.", pdf75 + uh150)
            sav = [r for r in recs if vid == "MV-0923" and r["component"] == "ADCP" and r["model"] != "unknown"]
            if vid == "MV-0923" and len({adcp_key(r["model"]) for r in sav if adcp_key(r["model"])}) > 2:
                add(vid, cat, "Savannah ADCP frequencies disagree across UH (WH1200 with secondary WH300), the operator page (300 and 1200 kHz), MFP (WH300 and WH600), and the cruise-planning manual (300 or 600 kHz in the well).", sav)
        if cat == "echosounder":
            mb = [r for r in recs if r.get("component") == "multibeam" and r["model"] != "unknown" and r["status"] != "historical"]
            keys = defaultdict(list)
            for r in mb:
                keys[mb_key(r["model"])].append(r)
            if vid == "MV-1063" and "em302" in keys and "em124" in keys:
                add(vid, cat, "Thomas G. Thompson: MAC sonar field still lists EM302 while the December 2025 SAT report describes a new EM124.", keys["em302"] + keys["em124"])
            if vid == "MV-0152" and "seabat7101" in keys and "seabat8101" in keys:
                add(vid, cat, "Blue Heron: MFP lists SeaBat 7101 and R2R lists SeaBat 8101.", keys["seabat7101"] + keys["seabat8101"])
            mac = [r for r in mb if "mac.unols.org" in r["source_url"] or "whoi.edu" in r["source_url"]]
            r2r = [r for r in mb if "rvdata.us" in r["source_url"]]
            mac_keys = {mb_key(r["model"]) for r in mac}
            extra_mb = [r for r in r2r if mac_keys and mb_key(r["model"]) not in mac_keys]
            if extra_mb and mac:
                add(vid, cat, "Operator or MAC current multibeam list does not include every R2R multibeam model still flagged recent. R2R recency is by device type, not by model.", mac + extra_mb)
        if cat == "data_acquisition":
            if vid == "MV-0923":
                vers = [r for r in recs if r["make"] == "NOAA" and "SCS" in (r["model"] or "")]
                models = {r["model"] for r in vers}
                if len(models) > 1:
                    add(vid, cat, "Savannah NOAA SCS version strings disagree (operator page has no version, manual 4.6, MFP 4.9.1.4369).", vers)
            if vid == "MV-0152":
                scs = [r for r in recs if "SCS" in (r["model"] or "")]
                uh = [r for r in recs if r["model"] == "UHDAS"]
                if scs and uh:
                    add(vid, cat, "Blue Heron: MFP lists NOAA SCS and UHDAS. Confirm whether SCS is current, historical, or a dual-logger setup.", scs + uh)
    merged = {}
    for c in conflicts:
        key = (c["vessel_id"], c["system_category"])
        if key not in merged:
            merged[key] = c
            continue
        keep = merged[key]
        if c["reason"] not in keep["reason"]:
            keep["reason"] = keep["reason"] + " " + c["reason"]
        seen = set(keep["candidate_ids"])
        for i, val in zip(c["candidate_ids"], c["values"]):
            if i not in seen:
                keep["candidate_ids"].append(i)
                keep["values"].append(val)
                seen.add(i)
    return list(merged.values())


def fill_unknown(rows: list[dict], fleet: list[dict]) -> list[dict]:
    have = {(r["vessel_id"], r["system_category"]) for r in rows}
    extra = []
    for ship in fleet:
        vid = ship["vessel_id"]
        page = OMAO.get(vid) or OPERATOR_PAGE.get(vid)
        name = "NOAA OMAO ship page" if vid in OMAO else "Operator or MAC page checked for this inventory"
        for cat in CATEGORIES:
            if (vid, cat) in have:
                continue
            extra.append(row(
                vid, cat, cat, "unknown", "unknown",
                "No public source checked for this inventory named this system on this ship.",
                "unknown", page, name, AS_OF, "low", fill="unknown_absent",
            ))
            have.add((vid, cat))
    return extra


def _row_names_system(r: dict) -> bool:
    if r.get("fill") == "unknown_absent":
        return False
    if r.get("make") not in (None, "", "unknown") or r.get("model") not in (None, "", "unknown"):
        return True
    notes = r.get("notes") or ""
    if r.get("status") == "unknown" and "Not on the public UHDAS" in notes:
        return False
    return r.get("status") in ("current", "historical")


def coverage_table(rows: list[dict], conflicts: list[dict], fleet: list[dict]) -> list[dict]:
    conflict_keys = {(c["vessel_id"], c["system_category"]) for c in conflicts}
    by = defaultdict(list)
    for r in rows:
        by[(r["vessel_id"], r["system_category"])].append(r)
    out = []
    for ship in fleet:
        vid = ship["vessel_id"]
        cell = {"vessel_id": vid, "vessel": ship["name"], "fleet": ship["fleet"], "cells": {}}
        for cat in CATEGORIES:
            recs = by.get((vid, cat), [])
            if (vid, cat) in conflict_keys:
                cell["cells"][cat] = "conflict"
            elif any(_row_names_system(r) for r in recs):
                cell["cells"][cat] = "sourced"
            else:
                cell["cells"][cat] = "unknown"
        out.append(cell)
    return out


def validate(doc: dict, vessel_ids: set[str]) -> list[str]:
    problems = []
    blob = json.dumps(doc)
    if DASH.search(blob):
        problems.append("em or en dash present")
    if re.search(r"\bSpire\b", blob, re.I):
        problems.append("vendor name not allowed")
    if re.search(r"vesselconnect", blob, re.I):
        problems.append("VesselConnect mentioned")
    rows = doc.get("candidates") or []
    if not rows:
        problems.append("no candidates")
    seen = set()
    for r in rows:
        for k in ("vessel_id", "system_category", "make", "model", "notes", "status", "source_url", "as_of", "confidence"):
            if k not in r:
                problems.append("missing " + k)
                break
        if r["vessel_id"] not in vessel_ids:
            problems.append("unknown vessel " + r["vessel_id"])
        if r["vessel_id"] in seen:
            pass
        if not ID_RE.match(r["vessel_id"] or ""):
            problems.append("bad id " + str(r.get("vessel_id")))
        if not HTTPS.match(r.get("source_url") or ""):
            problems.append("source_url not https " + str(r.get("id")))
        if not ISO.match(r.get("as_of") or ""):
            problems.append("as_of not ISO " + str(r.get("id")))
        if r["system_category"] not in CATEGORIES:
            problems.append("bad category " + str(r.get("system_category")))
        if r["status"] not in ("current", "historical", "unknown"):
            problems.append("bad status " + str(r.get("status")))
        if r["confidence"] not in ("high", "medium", "low"):
            problems.append("bad confidence " + str(r.get("confidence")))
        if not dash_ok(json.dumps(r)):
            problems.append("dash in row " + str(r.get("id")))
        seen.add(r["id"])
    for c in doc.get("conflicts") or []:
        if c["vessel_id"] not in vessel_ids:
            problems.append("conflict vessel " + c["vessel_id"])
        if not dash_ok(json.dumps(c)):
            problems.append("dash in conflict")
    return problems


def ext_link(url: str, label: str) -> str:
    return f'<a href="{url}" target="_blank" rel="noopener">{label}</a>'


def write_report(doc: dict, fleet: list[dict]) -> str:
    cov = doc["coverage"]
    conflicts = doc["conflicts"]
    ships = {s["vessel_id"]: s for s in fleet}
    counts = {cat: {"sourced": 0, "conflict": 0, "unknown": 0} for cat in CATEGORIES}
    for rowc in cov:
        for cat, val in rowc["cells"].items():
            counts[cat][val] += 1
    n_conflict = len(conflicts)
    lines = []
    a = lines.append
    a("# Underway sensors Stage A (data and report only)")
    a("")
    a("Audience: shipboard marine technicians. This file is for owner review. Nothing here is wired into vessel pages or Equipment search.")
    a("")
    a("Scope: the 15 ships in `data/fleet_memberships.json` (current U.S. Academic Research Fleet / UNOLS scheduling) and the 15 current NOAA OMAO ships already used in `tests/noaa_test.mjs`. Existing `vessel_id` values only. No new vessel records.")
    a("")
    a("## What the repo already holds")
    a("")
    a("- `data/adcp.json` / `data/adcp.js`: hull ADCP models and UHDAS yes/no from the University of Hawaii current installation table, as of 2026-12-03. Already shown on vessel pages. R2R disagreements stay in notes there.")
    a("- `data/equipment/r2r/MV-*.json` plus `search.json`: R2R public underway inventory imported 2026-12-01 (CC0). All 15 UNOLS ships have files. Among NOAA ships, only Okeanos Explorer (1 GNSS row) and Ronald H. Brown (2 historical GNSS rows) have files.")
    a("- `data/equipment_capabilities.json`: category flags from MFP, R2R, NOAA OMAO pages, and operator paragraphs (2026-11-30). Used here as a lead, not as a second copy of every model.")
    a("- `data/equipment/archive_links.json`: where R2R, NCEI, or SAMOS publicly take underway filesets. Not models.")
    a("- `data/sources/specs_curated.json` and `data/vessel_specs.json`: dimensions and ship characteristics, including NOAA characteristics-sheet URLs and SCSShore statistics URLs. Those sheets are reused here when they name sensors.")
    a("- `data/manuals.json`: manufacturer manual links by equipment category, not ship installs.")
    a("- `tools/import_r2r_equipment.py` and `tools/build_equipment_capabilities.py`: the patterns this inventory follows (https `source_url`, ISO `as_of`, recency, no serials).")
    a("")
    a("Pages checked on 2026-12-05 that added models beyond those files: WHOI Atlantis and Neil Armstrong specification pages, UH Kilo Moana, Miami Walton Smith, Skidaway Savannah, UNOLS MAC ship pages, the LDEO Langseth December 2025 briefing PDF, NOAA OMAO characteristics sheets, SCSShore, and the NOAA library 2024 Okeanos Explorer mapping readiness report.")
    a("")
    a("Not used: distribution-restricted documents.")
    a("")
    a("## Schema")
    a("")
    a("One candidate row is one sourced statement: `vessel_id`, `system_category`, `make`, `model`, `notes`, `status` (current / historical / unknown), `source_url`, `as_of`, `confidence` (high / medium / low). Extra review fields: `id`, `component`, `source_name`. `component` is the instrument class inside a category (for example TSG versus fluorometer inside `underway_seawater`).")
    a("")
    a("Categories: `hull_adcp`, `meteorological_package`, `underway_seawater`, `echosounder` (multibeam, other echosounders, and sub-bottom), `gravimeter`, `magnetometer`, `gnss_attitude`, `data_acquisition`.")
    a("")
    a("Where two public sources disagree, both rows stay in `candidates` and a group is listed in `conflicts`. Unknown models are stored as `unknown`. Models are never guessed.")
    a("")
    a("## Coverage table")
    a("")
    a("sourced = at least one public source names the system. conflict = sources disagree on make or model for that category. unknown = no checked public source named the system.")
    a("")
    head = "| Ship | Fleet | " + " | ".join(CATEGORIES) + " |"
    sep = "|---|---|" + "---|" * len(CATEGORIES)
    a(head)
    a(sep)
    for rowc in cov:
        cells = " | ".join(rowc["cells"][c] for c in CATEGORIES)
        a(f"| {rowc['vessel']} (`{rowc['vessel_id']}`) | {rowc['fleet']} | {cells} |")
    a("")
    a("### Counts by category")
    a("")
    a("| Category | sourced | conflict | unknown |")
    a("|---|---:|---:|---:|")
    for cat in CATEGORIES:
        c = counts[cat]
        a(f"| {cat} | {c['sourced']} | {c['conflict']} | {c['unknown']} |")
    a("")
    a(f"Conflict groups needing a decision: **{n_conflict}**.")
    a("")
    a("## Sources used per ship")
    a("")
    by_ship = defaultdict(set)
    for r in doc["candidates"]:
        if r.get("fill") == "unknown_absent":
            continue
        by_ship[r["vessel_id"]].add((r["source_name"], r["source_url"]))
    for ship in fleet:
        vid = ship["vessel_id"]
        a(f"### {ship['name']} (`{vid}`)")
        a("")
        srcs = sorted(by_ship.get(vid, []), key=lambda x: x[0])
        if not srcs:
            a("No sourced rows.")
            a("")
            continue
        for name, url in srcs:
            a(f"- {ext_link(url, name)}")
        a("")
    a("## Conflicts needing the owner's decision")
    a("")
    if not conflicts:
        a("None.")
        a("")
    for i, c in enumerate(conflicts, 1):
        a(f"### {i}. {c['vessel']} (`{c['vessel_id']}`) / {c['system_category']}")
        a("")
        a(c["reason"])
        a("")
        for v in c["values"]:
            a(f"- `{v['id']}` {v['make']} {v['model']} ({v['status']}, as of {v['as_of']}) {ext_link(v['source_url'], 'source')}")
        a("")
    a("## Assumptions to confirm")
    a("")
    a("1. Current fleet membership is `data/fleet_memberships.json` (15 UNOLS-scheduled Academic Research Fleet ships) plus the 15 NOAA OMAO ships in the 2026-11-28 NOAA cleanup. Healy, Taani, Rachel Carson (UW), Point Sur, and retired UNOLS hulls are out of this stage.")
    a("2. R2R `last_seen` / `recency` is the year of the device type, not of that make and model. A historical transducer can stay `recent` if any ADCP fileset exists in 2023 or later. That is why many R2R extra models are in the conflict list rather than treated as current.")
    a("3. UH table codes WH300 / OS75 are treated as the same family as R2R WM-300 / OS-75. NB300 versus VM-300 is not merged.")
    a("4. Magnetometers in R2R (SeaSPY, G-882) are listed with permanence unconfirmed. Stage B should show them only if the owner wants towed or portable units, or if a source says permanently installed.")
    a("5. NOAA SCS is recorded when a characteristics sheet names SCS, or when the OMAO page links SCSShore. Version strings are copied when printed and are not assumed current.")
    a("6. OpenRVDAS is documented at " + ext_link("https://openrvdas.org/", "openrvdas.org") + " but that site does not name these ships. It is not assigned to Scripps or any other operator in this file.")
    a("7. WHOI Calliope / Athena / dsLogCsv, BIOS METOC, Miami VIDS, and similar R2R `acqsys` rows are kept as data-acquisition candidates. They can coexist with UHDAS.")
    a("8. Rainier Reson 7125 rows are launch systems on the characteristics sheet. Confirm before showing them as hull sensors.")
    a("9. Dated NOAA sheets (2013-2018) are kept as sourced evidence with medium or low confidence. They are not treated as 2026 installs.")
    a("10. LDEO operator pages returned 404 on 2026-12-05. Langseth sensors come from MAC, R2R, and the December 2025 UNOLS workshop PDF.")
    a("11. The LUMCON Pelican operator page returned HTTP 403 on 2026-12-05. Pelican sensors in this file are UH, R2R, and earlier capability notes only.")
    a("")
    a("## Proposed Stage B display")
    a("")
    a("Keep this review file out of the live pages until the owner accepts rows. Then:")
    a("")
    a("1. **Vessel page: Underway systems.** A new section below the existing Equipment block (or as the first Equipment card), using Bootstrap 5.3 body tokens so Light/Dark follow `data-bs-theme`: `bg-body`, `text-body`, `text-body-secondary`, `border`, `table`, `table-striped`. No custom colors. Heading: Underway systems. One subsection per category that has a current accepted row. Each instrument is a definition list or a compact table: system, make, model, notes, as-of, source link with `target=\"_blank\"` `rel=\"noopener\"`. Unknown stays the word Unknown. Do not print a hyphen in place of a missing model.")
    a("2. **Historical.** A short Historical line, the same pattern as the hull ADCP historical note, only when `status` is historical.")
    a("3. **Conflicts.** Until the owner picks a value, Stage B should not guess. Either hide the category or show both sourced lines under a Needs review note on an internal preview, not on the public page.")
    a("4. **Hull ADCP.** Stage B can keep the existing `#eq-adcp` UH-first block and add the other underway categories beside it, or fold ADCP into the new section. Do not fork two ADCP truths.")
    a("5. **Equipment search.** Optional filter chips that reuse existing category keys (`adcp`, `met_package`, `underway_seawater`, `multibeam`, `gravimeter`, `magnetometer`) plus a new `data_acquisition` key if the owner wants SCS/UHDAS/OpenRVDAS as a filter. AND across categories, same as today. Do not infer a CTD rosette from a TSG.")
    a("6. **Theme.** Use Bootstrap CSS variables (`--bs-body-color`, `--bs-border-color`, `--bs-tertiary-bg`) rather than hex. The existing theme tests already require sourced-spec contrast on Atlantis; the new section should pass the same Light/Dark check.")
    a("")
    a("Stage A does not implement any of that.")
    a("")
    text = "\n".join(lines) + "\n"
    if DASH.search(text):
        raise SystemExit("report has em or en dash")
    return text


def build():
    fleet, vessels, ids = load_fleet()
    names = {s["vessel_id"]: s["name"] for s in fleet}
    rows = from_r2r(ids) + from_adcp(ids) + from_extra() + from_noaa_scs(ids)
    rows = assign_ids(rows)
    rows.extend(assign_ids(fill_unknown(rows, fleet)))
    # re-id sequentially after fill
    for i, r in enumerate(rows, 1):
        r["id"] = f"uw-{i:04d}"
    conflicts = find_conflicts(rows, names)
    coverage = coverage_table(rows, conflicts, fleet)
    doc = {
        "schema": SCHEMA,
        "as_of": AS_OF,
        "license": "CC BY 4.0",
        "attribution": "Compiled for ResearchVessels.org owner review from public operator, UNOLS, NOAA, R2R, and University of Hawaii pages.",
        "note": "Stage A underway sensor inventory for the current UNOLS Academic Research Fleet and NOAA OMAO ships already in site data. One candidate row is one sourced statement. Conflicts keep both sides. Unknown models are stored as unknown. This file is not loaded by the site.",
        "system_categories": CATEGORIES,
        "scope": {
            "unols_source": "data/fleet_memberships.json",
            "noaa_source": "tests/noaa_test.mjs FLEET (15 current OMAO ships)",
            "vessel_ids": [s["vessel_id"] for s in fleet],
        },
        "vessels": fleet,
        "candidates": rows,
        "conflicts": conflicts,
        "coverage": coverage,
        "counts": {
            "vessels": len(fleet),
            "candidates": len(rows),
            "conflicts": len(conflicts),
        },
    }
    problems = validate(doc, set(vessels))
    if problems:
        raise SystemExit("validate: " + "; ".join(problems[:20]))
    report = write_report(doc, fleet)
    return doc, report


def self_test() -> int:
    checks = []

    def ok(name, pred, info=None):
        checks.append((name, bool(pred), info))

    ok("adcp keys", adcp_key("WM-300") == "wh300" and adcp_key("OS-75") == "os75" and adcp_key("WH300") == "wh300")
    ok("mb keys", mb_key("EM 304 MKII") == "em304" and mb_key("EM124") == "em124")
    ok("no dash in extra", all(dash_ok(json.dumps(x)) for x in EXTRA))
    fleet, vessels, ids = load_fleet()
    ok("30 ships", len(fleet) == 30 and len(ids) == 30)
    ok("ids exist", all(s["vessel_id"] in vessels for s in fleet))
    ok("no invented ids", "MV-1043" not in ids and "MV-0398" not in ids)
    doc, report = build()
    ok("schema", doc["schema"] == SCHEMA)
    ok("report has no dash", dash_ok(report))
    ok("every row sourced", all(HTTPS.match(r["source_url"]) and ISO.match(r["as_of"]) for r in doc["candidates"]))
    ok("atlantis in candidates", any(r["vessel_id"] == "MV-0112" and r["system_category"] == "hull_adcp" for r in doc["candidates"]))
    ok("fairweather unknown adcp stays unknown model", any(
        r["vessel_id"] == "MV-0310" and r["system_category"] == "hull_adcp" and r["model"] == "unknown"
        for r in doc["candidates"]
    ))
    ok("conflicts is a list", isinstance(doc["conflicts"], list) and len(doc["conflicts"]) >= 1)
    ok("forbidden vendor absent", not re.search(r"\bSpire\b", json.dumps(doc) + report, re.I))
    ok("no vesselconnect", not re.search(r"vesselconnect", json.dumps(doc) + report, re.I))
    fails = [c for c in checks if not c[1]]
    print("build_underway_sensors_candidates SUMMARY: "
          f"{len(checks) - len(fails)}/{len(checks)} passed"
          + ("; FAILED: " + " | ".join(f[0] for f in fails) if fails else ""))
    return 1 if fails else 0


def main(argv=None):
    p = argparse.ArgumentParser()
    p.add_argument("--self-test", action="store_true")
    args = p.parse_args(argv)
    if args.self_test:
        return self_test()
    doc, report = build()
    out_json = ROOT / "data" / "review" / "underway_sensors_candidates.json"
    out_md = ROOT / "data" / "review" / "underway_sensors_report.md"
    out_json.write_text(json.dumps(doc, indent=1) + "\n", encoding="utf-8")
    out_md.write_text(report, encoding="utf-8")
    print(f"wrote {out_json} candidates={doc['counts']['candidates']} conflicts={doc['counts']['conflicts']}")
    print(f"wrote {out_md}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
