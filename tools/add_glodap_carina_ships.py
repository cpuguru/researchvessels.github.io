#!/usr/bin/env python3
"""Add the 12 verified GLODAP and CARINA ships as MV-1575 through MV-1586.

Arctic Ivik and Madornina stay held. Shoyo Maru III is not added.
MV-0101 build year is not changed. Unverified fields stay blank.
Tonnage is labeled gross or displacement.

    python3 tools/add_glodap_carina_ships.py
    python3 tools/add_glodap_carina_ships.py --check

Standard library only.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DASHES = ("\u2013", "\u2014")
FIRST_ID = 1575
LAST_ID = 1586
HOLD_NAMES = ("Arctic Ivik", "Madornina", "Shoyo Maru III")

C17 = "https://vocab.nerc.ac.uk/collection/C17/current/"
JODC_HAKUREI = "https://www.jodc.go.jp/JGOFS_DMO/testpage/Ships/Hakurei.htm"
JODC_HOKKO = "https://www.jodc.go.jp/project/gcmaps/odate/odate-coll/ships/8LRY.html"
MIRC = "http://www.mirc.jha.jp/knowledge/survey/shipcode/ShipCodeList.html"
GLODAP = "https://www.ncei.noaa.gov/access/ocean-carbon-acidification-data-system/oceans/GLODAPv2/cruise_table.html"
DFO_LARSEN = "https://inter-j02.dfo-mpo.gc.ca/fdat/navires/report/70"
NAVSOURCE_THOMPSON = "https://navsource.org/archives/09/57/5709.htm"
THETA_PDF = "https://skipshistorie.net/sandefjord/sfj002thordahl/tekster/sfj00219530200000-theta.pdf"
DANFS_POGY = "https://www.history.navy.mil/research/histories/ship-histories/danfs/p/pogy-ii.html"
SMA_YMER = "https://www.sjofartsverket.se/globalassets/om-oss/det-har-ar-sjofartsverket/sjofartsverkets-fartygsflotta/ymer_2026.pdf"
MIR_SIEDLECKI = "https://mir.gdynia.pl/wp-content/uploads/2017/08/siedlecki.pdf"
SHIPPHOTOS_STENA = "https://www.shipphotos.co.uk/ship/?ship=columbialand"
HAFRO = "https://www.hafogvatn.is/en/about/research-vessels"


def vessel(**kwargs):
    row = {
        "type": "Vessel",
        "autonomy": "crewed",
        "autonomy_basis": "Default for vessel-directory ships (type Vessel).",
        "vehicle_class": "ship",
        "status_date": "2027-01-02",
    }
    row.update(kwargs)
    return row


SHIPS = [
    {
        "vessel": vessel(
            id="MV-1575",
            name="Hakurei Maru",
            country="Japan",
            legacy_status="out of service",
            status="Retired",
            status_source="Geological Survey of Japan, March 2000 retirement note",
            operator="Metal Mining Agency of Japan",
            len=86.95,
            built="1974",
            gt="1821.6",
            url=JODC_HAKUREI,
            ices="49HG",
            cs="JBHT",
            imo="7353999",
            name_variants=["HAKUREI MARU", "Hakurei-Maru", "Teknik Perdana", "S Perdana"],
            src="JODC Hakurei-Maru particulars; MIRC ship code list; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "Geological Survey of Japan records that Hakurei Maru retired at the end of March 2000. Later names are Teknik Perdana and S Perdana. Distinct from Hakurei Maru No. 2 MV-1373.",
            "status_date": "2027-01-02",
            "status_source": "Geological Survey of Japan, March 2000 retirement note",
            "status_url": "https://www.gsj.jp/data/chishitsunews/00_05_03.pdf",
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "7353999", "source_url": "https://www.shipspotting.com/photos/963841"},
                {"label": "Call sign", "value": "JBHT", "source_url": MIRC},
                {"label": "ICES platform code", "value": "49HG", "source_url": C17 + "49HG/", "note": "NERC C17 49HG is deprecated. The code is still the GLODAP and NODC ship code."},
            ],
            "specs": [
                {"label": "Delivered", "value": "March 1974", "source_url": JODC_HAKUREI, "note": "JODC: delivered March 1974 by Mitsubishi Heavy Industries, Shimonoseki."},
                {"label": "Builder", "value": "Mitsubishi Heavy Industries, Shimonoseki", "source_url": JODC_HAKUREI},
                {"label": "Length", "value": "86.95 m", "source_url": JODC_HAKUREI},
                {"label": "Gross tonnage", "value": "1821.6 gross", "source_url": JODC_HAKUREI},
            ],
            "former_names": ["Teknik Perdana", "S Perdana"],
            "relations": [
                {"rel": "related", "id": "MV-1373", "text": "Different hull from HAKUREI MARU NO.2 MV-1373 (IMO 7804780, ICES 49NW, built 1980).", "note": "Different hulls. Do not merge."}
            ],
            "status_note": {
                "text": "This is the 1974 Hakurei Maru, IMO 7353999, call sign JBHT, ICES 49HG. It is a different hull from Hakurei Maru No. 2 MV-1373.",
                "sources": [
                    {"title": "JODC Hakurei-Maru particulars", "url": JODC_HAKUREI},
                    {"title": "MIRC ship code list", "url": MIRC},
                    {"title": "GLODAP cruise table", "url": GLODAP},
                ],
            },
            "sources": [
                {"title": "JODC Hakurei-Maru particulars", "url": JODC_HAKUREI},
                {"title": "MIRC ship code list", "url": MIRC},
                {"title": "NERC C17 49HG", "url": C17 + "49HG/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1576",
            name="Hokko Maru II",
            country="Japan",
            legacy_status="out of service",
            status="Retired",
            status_source="Journal of the JIME, 2005, third Hokko Maru completed 31 August 2004",
            operator="Hokkaido National Fisheries Research Institute",
            len=49.73,
            built="1976",
            gt="466.49",
            url=JODC_HOKKO,
            ices="49H5",
            cs="8LRY",
            imo="7527617",
            name_variants=["HOKKO MARU", "Hokko Maru", "Northern Sun"],
            src="JODC Hokko Maru particulars; NERC C17 49H5; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "The second Hokko Maru served the Hokkaido National Fisheries Research Institute from 1976. The third Hokko Maru was completed on 31 August 2004. The 1976 hull later became the yacht Northern Sun. Distinct from MV-0414.",
            "status_date": "2027-01-02",
            "status_source": "Journal of the JIME, 2005, third Hokko Maru completed 31 August 2004",
            "status_url": "https://doi.org/10.5988/jime.40.65",
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "7527617", "source_url": C17 + "49H5/"},
                {"label": "Call sign", "value": "8LRY", "source_url": JODC_HOKKO},
                {"label": "ICES platform code", "value": "49H5", "source_url": C17 + "49H5/"},
            ],
            "specs": [
                {"label": "Built", "value": "1976", "source_url": JODC_HOKKO, "note": "JODC: delivered 30 June 1976 by Narasaki Shipyard."},
                {"label": "Builder", "value": "Narasaki", "source_url": JODC_HOKKO},
                {"label": "Length", "value": "49.73 m", "source_url": JODC_HOKKO},
                {"label": "Gross tonnage", "value": "466.49 gross", "source_url": JODC_HOKKO},
            ],
            "former_names": ["Northern Sun"],
            "relations": [
                {"rel": "related", "id": "MV-0414", "text": "Different hull from Hokko Maru MV-0414 (IMO 9291511, ICES 49I1, built 2004). MV-0414 lists 8LRY as a former call sign.", "note": "Do not match cruises on 8LRY alone. Limit by service dates."}
            ],
            "status_note": {
                "text": "This is the 1976 Hokko Maru, IMO 7527617, call sign 8LRY, ICES 49H5. The 2004 Hokko Maru is MV-0414. Call sign 8LRY alone does not identify a cruise.",
                "sources": [
                    {"title": "JODC Hokko Maru particulars", "url": JODC_HOKKO},
                    {"title": "NERC C17 49H5", "url": C17 + "49H5/"},
                ],
            },
            "sources": [
                {"title": "JODC Hokko Maru particulars", "url": JODC_HOKKO},
                {"title": "NERC C17 49H5", "url": C17 + "49H5/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1577",
            name="Henry Larsen",
            country="Canada",
            legacy_status="active",
            status="Listed",
            status_source="Fisheries and Oceans Canada fleet page",
            operator="Canadian Coast Guard",
            len=99.8,
            built="1986",
            gt="6166.5",
            url=DFO_LARSEN,
            ices="18HS",
            cs="CGHL",
            imo="8409329",
            name_variants=["HENRY LARSEN", "CCGS Henry Larsen"],
            src="Transport Canada built year 1986; Fisheries and Oceans Canada fleet page; NERC C17 18HS",
        ),
        "status": {
            "legacy_status": "active",
            "status": "Listed",
            "status_basis": "Fisheries and Oceans Canada lists CCGS Henry Larsen as operational. Transport Canada lists built 1986. Commissioned 1988. Length 99.8 m. Wikidata 70 m is not used.",
            "status_date": "2027-01-02",
            "status_source": "Fisheries and Oceans Canada fleet page",
            "status_url": DFO_LARSEN,
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "8409329", "source_url": C17 + "18HS/"},
                {"label": "Call sign", "value": "CGHL", "source_url": C17 + "18HS/"},
                {"label": "ICES platform code", "value": "18HS", "source_url": C17 + "18HS/"},
            ],
            "specs": [
                {"label": "Built", "value": "1986", "source_url": "https://gangwayais.com/ais/ship/316013000-henry-larsen/", "note": "Transport Canada Canadian Register of Large Vessels lists built 1986. Commissioned 1988."},
                {"label": "Commissioned", "value": "1988", "source_url": C17 + "18HS/"},
                {"label": "Builder", "value": "Versatile Pacific", "source_url": DFO_LARSEN},
                {"label": "Length", "value": "99.8 m", "source_url": DFO_LARSEN},
                {"label": "Gross tonnage", "value": "6166.5 gross", "source_url": DFO_LARSEN},
            ],
            "status_note": {
                "text": "Built 1986 per Transport Canada and commissioned in 1988. Length is 99.8 m. The Wikidata 70 m length is not used.",
                "sources": [
                    {"title": "Fisheries and Oceans Canada, Henry Larsen", "url": DFO_LARSEN},
                    {"title": "NERC C17 18HS", "url": C17 + "18HS/"},
                ],
            },
            "sources": [
                {"title": "Fisheries and Oceans Canada, Henry Larsen", "url": DFO_LARSEN},
                {"title": "NERC C17 18HS", "url": C17 + "18HS/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1578",
            name="Thomas G. Thompson (AGOR-9)",
            country="United States",
            legacy_status="out of service",
            status="Retired",
            status_source="NavSource, sunk 14 November 2004",
            operator="University of Washington",
            len=63.7,
            built="1965",
            hull="AGOR-9",
            url=NAVSOURCE_THOMPSON,
            ices="31TT",
            cs="KGWT",
            name_variants=["THOMAS G. THOMPSON", "Thomas G. Thompson", "Pacific Escort II"],
            src="NERC C17 31TT; NavSource AGOR-9; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "The 1965 Thomas G. Thompson, AGOR-9, later Pacific Escort II, was sunk on 14 November 2004. Distinct from MV-1063, the 1991 hull. IMO stays blank.",
            "status_date": "2027-01-02",
            "status_source": "NavSource, sunk 14 November 2004",
            "status_url": NAVSOURCE_THOMPSON,
        },
        "extra": {
            "identifiers": [
                {"label": "Call sign", "value": "KGWT", "source_url": C17 + "31TT/"},
                {"label": "ICES platform code", "value": "31TT", "source_url": C17 + "31TT/", "note": "NERC C17 31TT is Thomas G. Thompson, 1965-1991, call sign KGWT."},
                {"label": "Hull number", "value": "AGOR-9", "source_url": NAVSOURCE_THOMPSON},
            ],
            "specs": [
                {"label": "Built", "value": "1965", "source_url": NAVSOURCE_THOMPSON, "note": "Marinette Marine. University of Washington service from 1965."},
                {"label": "Builder", "value": "Marinette Marine", "source_url": NAVSOURCE_THOMPSON},
                {"label": "Length", "value": "63.7 m (209 ft)", "source_url": NAVSOURCE_THOMPSON},
                {"label": "Displacement", "value": "1370 tons full-load displacement", "source_url": NAVSOURCE_THOMPSON},
                {"label": "Sunk", "value": "14 November 2004", "source_url": NAVSOURCE_THOMPSON},
            ],
            "former_names": ["Pacific Escort II"],
            "relations": [
                {"rel": "related", "id": "MV-1063", "text": "Different hull from Thomas G. Thompson MV-1063 (IMO 8814419, ICES 3250, built 1991).", "note": "GLODAP 325019850504 and the two 1985 Thompson cruises belong to this 1965 record."}
            ],
            "status_note": {
                "text": "This is the 1965 Thomas G. Thompson, AGOR-9, call sign KGWT, ICES 31TT. IMO is blank. It is a different hull from MV-1063.",
                "sources": [
                    {"title": "NERC C17 31TT", "url": C17 + "31TT/"},
                    {"title": "NavSource AGOR-9", "url": NAVSOURCE_THOMPSON},
                ],
            },
            "sources": [
                {"title": "NERC C17 31TT", "url": C17 + "31TT/"},
                {"title": "NavSource AGOR-9", "url": NAVSOURCE_THOMPSON},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1579",
            name="Theta",
            country="Canada",
            legacy_status="out of service",
            status="Retired",
            status_source="NERC C17 18TH",
            built="1953",
            url=C17 + "18TH/",
            ices="18TH",
            imo="5358830",
            name_variants=["THETA"],
            src="NERC C17 18TH; skipshistorie Theta note; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "NERC C17 18TH records that Theta sank on 9 April 1981. Built 1953 by James Lamont, Port Glasgow. Tonnage stays blank.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 18TH",
            "status_url": C17 + "18TH/",
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "5358830", "source_url": THETA_PDF},
                {"label": "ICES platform code", "value": "18TH", "source_url": C17 + "18TH/"},
            ],
            "specs": [
                {"label": "Built", "value": "1953", "source_url": C17 + "18TH/"},
                {"label": "Builder", "value": "James Lamont, Port Glasgow", "source_url": THETA_PDF},
                {"label": "Sank", "value": "9 April 1981", "source_url": C17 + "18TH/"},
            ],
            "status_note": {
                "text": "Theta, IMO 5358830, ICES 18TH, built 1953 by James Lamont, Port Glasgow. Sank 9 April 1981. Tonnage is blank.",
                "sources": [
                    {"title": "NERC C17 18TH", "url": C17 + "18TH/"},
                    {"title": "Skipshistorie Theta note", "url": THETA_PDF},
                ],
            },
            "sources": [
                {"title": "NERC C17 18TH", "url": C17 + "18TH/"},
                {"title": "Skipshistorie Theta note", "url": THETA_PDF},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1580",
            name="USS Pogy (SSN-647)",
            country="United States",
            legacy_status="out of service",
            status="Retired",
            status_source="DANFS Pogy II",
            operator="US Navy",
            hull="SSN-647",
            url=DANFS_POGY,
            ices="33PY",
            cs="NERO",
            name_variants=["POGY", "Pogy", "USS Pogy"],
            src="NERC C17 33PY; DANFS Pogy II; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "USS Pogy (SSN-647) was commissioned in 1971, decommissioned in 1999, and recycled in 2000. New York Shipbuilding started the hull; Ingalls completed it.",
            "status_date": "2027-01-02",
            "status_source": "DANFS Pogy II",
            "status_url": DANFS_POGY,
        },
        "extra": {
            "identifiers": [
                {"label": "Call sign", "value": "NERO", "source_url": C17 + "33PY/"},
                {"label": "ICES platform code", "value": "33PY", "source_url": C17 + "33PY/"},
                {"label": "Hull number", "value": "SSN-647", "source_url": DANFS_POGY},
            ],
            "specs": [
                {"label": "Commissioned", "value": "1971", "source_url": DANFS_POGY},
                {"label": "Decommissioned", "value": "1999", "source_url": DANFS_POGY},
                {"label": "Recycled", "value": "2000", "source_url": "https://usspogy647.com/main/index.html"},
                {"label": "Builder", "value": "New York Shipbuilding, completed by Ingalls", "source_url": DANFS_POGY},
            ],
            "status_note": {
                "text": "USS Pogy (SSN-647), call sign NERO, ICES 33PY. Commissioned 1971, decommissioned 1999, recycled 2000.",
                "sources": [
                    {"title": "DANFS Pogy II", "url": DANFS_POGY},
                    {"title": "NERC C17 33PY", "url": C17 + "33PY/"},
                ],
            },
            "sources": [
                {"title": "DANFS Pogy II", "url": DANFS_POGY},
                {"title": "NERC C17 33PY", "url": C17 + "33PY/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1581",
            name="Keifu Maru (first)",
            country="Japan",
            legacy_status="out of service",
            status="Retired",
            status_source="NERC C17 49FA",
            operator="Japan Meteorological Agency",
            len=81.6,
            built="1969",
            url=C17 + "49FA/",
            ices="49FA",
            cs="JBOA",
            name_variants=["KEIFU MARU", "Keifu Maru", "Kaze Maru"],
            src="NERC C17 49FA; MIRC ship code list; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "The first Keifu Maru was built in 1969 and became Kaze Maru in 2000. Distinct from MV-0517. The May 2000 cruise belongs to this ship. Tonnage stays blank.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 49FA",
            "status_url": C17 + "49FA/",
        },
        "extra": {
            "identifiers": [
                {"label": "Call sign", "value": "JBOA", "source_url": C17 + "49FA/"},
                {"label": "ICES platform code", "value": "49FA", "source_url": C17 + "49FA/"},
            ],
            "specs": [
                {"label": "Built", "value": "1969", "source_url": C17 + "49FA/", "note": "Ishikawajima-Harima, Tokyo."},
                {"label": "Builder", "value": "Ishikawajima-Harima, Tokyo", "source_url": "http://oceania.pbworks.com/w/page/25832019/Ishikawajima"},
                {"label": "Length", "value": "about 81.6 m", "source_url": C17 + "49FA/", "note": "NERC C17 lists 81.7 m. The verified length used here is about 81.6 m."},
                {"label": "Renamed", "value": "Kaze Maru in 2000", "source_url": C17 + "49FA/"},
            ],
            "former_names": ["Kaze Maru"],
            "relations": [
                {"rel": "related", "id": "MV-0517", "text": "Different hull from Keifu Maru MV-0517 (IMO 9237838, ICES 49UF, built 2000).", "note": "The May 2000 cruise 49FA20000509 belongs to this first ship."}
            ],
            "status_note": {
                "text": "This is the first Keifu Maru, call sign JBOA, ICES 49FA, built 1969. It became Kaze Maru in 2000. It is a different hull from MV-0517. Tonnage is blank. NERC C17 49FA lists MMSI 431560000, which belongs to the later ship and is not stored here.",
                "sources": [
                    {"title": "NERC C17 49FA", "url": C17 + "49FA/"},
                    {"title": "MIRC ship code list", "url": MIRC},
                ],
            },
            "sources": [
                {"title": "NERC C17 49FA", "url": C17 + "49FA/"},
                {"title": "MIRC ship code list", "url": MIRC},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1582",
            name="Stena Arctica",
            country="Sweden",
            legacy_status="out of service",
            status="Retired",
            status_source="ShipPhotos Columbialand note, Alang 2011",
            len=185.83,
            built="1978",
            gt="21892",
            url=C17 + "77OP/",
            ices="77OP",
            cs="SFHC",
            imo="7519282",
            name_variants=["STENA ARCTICA", "Columbialand", "Seatrain London", "Med Salvador"],
            src="NERC C17 77OP; ShipPhotos Columbialand; GLODAP and CARINA tables",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "Stena Arctica, IMO 7519282, was built in 1978 and scrapped at Alang in 2011. ICES code is 77OP. Deprecated code 58A1 is not stored as the current code.",
            "status_date": "2027-01-02",
            "status_source": "ShipPhotos Columbialand note, Alang 2011",
            "status_url": SHIPPHOTOS_STENA,
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "7519282", "source_url": C17 + "77OP/"},
                {"label": "Call sign", "value": "SFHC", "source_url": GLODAP, "note": "Call sign SFHC is the verified identifier for this hull."},
                {"label": "ICES platform code", "value": "77OP", "source_url": C17 + "77OP/", "note": "Use 77OP. Deprecated code 58A1 is not the current ICES code."},
                {"label": "Former ICES platform code", "value": "58A1", "source_url": C17 + "58A1/", "note": "NERC C17 58A1 is deprecated. CCHDO expocode 58A119890214 still uses that prefix."},
            ],
            "specs": [
                {"label": "Built", "value": "1978", "source_url": C17 + "77OP/", "note": "Eriksbergs, Gothenburg."},
                {"label": "Builder", "value": "Eriksbergs, Gothenburg", "source_url": SHIPPHOTOS_STENA},
                {"label": "Length", "value": "185.83 m", "source_url": SHIPPHOTOS_STENA},
                {"label": "Gross tonnage", "value": "21892 gross as built", "source_url": SHIPPHOTOS_STENA},
                {"label": "Scrapped", "value": "Alang, 2011", "source_url": SHIPPHOTOS_STENA},
            ],
            "former_names": ["Columbialand", "Seatrain London", "Med Salvador"],
            "status_note": {
                "text": "Stena Arctica, IMO 7519282, call sign SFHC, ICES 77OP. Built 1978. Scrapped at Alang in 2011. CCHDO cruise 58A119890214 uses the deprecated prefix 58A1.",
                "sources": [
                    {"title": "NERC C17 77OP", "url": C17 + "77OP/"},
                    {"title": "ShipPhotos Columbialand", "url": SHIPPHOTOS_STENA},
                ],
            },
            "sources": [
                {"title": "NERC C17 77OP", "url": C17 + "77OP/"},
                {"title": "NERC C17 58A1", "url": C17 + "58A1/"},
                {"title": "ShipPhotos Columbialand", "url": SHIPPHOTOS_STENA},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1583",
            name="Profesor Siedlecki",
            country="Poland",
            legacy_status="out of service",
            status="Retired",
            status_source="National Marine Fisheries Research Institute note",
            operator="Sea Fisheries Institute, Gdynia",
            len=89.34,
            built="1972",
            gt="2798",
            url=MIR_SIEDLECKI,
            ices="67SL",
            cs="SQAC",
            imo="7043518",
            name_variants=["PROFESSOR SIEDLECKI", "Professor Siedlecki", "P.Siedlecki"],
            src="MIR Gdynia Siedlecki note; NERC C17 67SL; GLODAP and CARINA tables",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "Profesor Siedlecki, IMO 7043518, was built in 1972 and reported scrapped in 1992.",
            "status_date": "2027-01-02",
            "status_source": "National Marine Fisheries Research Institute note",
            "status_url": "https://mir.gdynia.pl/45-years-since-the-commissioning-of-rv-profesor-siedlecki/?lang=en",
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "7043518", "source_url": MIR_SIEDLECKI},
                {"label": "Call sign", "value": "SQAC", "source_url": MIR_SIEDLECKI},
                {"label": "ICES platform code", "value": "67SL", "source_url": C17 + "67SL/", "note": "NERC C17 67SL is deprecated. The code is still the GLODAP and CCHDO ship code."},
            ],
            "specs": [
                {"label": "Built", "value": "1972", "source_url": MIR_SIEDLECKI, "note": "Gdansk Shipyard. Entered service 1 August 1972."},
                {"label": "Builder", "value": "Gdansk Shipyard", "source_url": MIR_SIEDLECKI},
                {"label": "Length", "value": "89.34 m", "source_url": MIR_SIEDLECKI},
                {"label": "Gross tonnage", "value": "2798 GRT", "source_url": MIR_SIEDLECKI},
                {"label": "Scrapped", "value": "reported 1992", "source_url": "https://mir.gdynia.pl/45-years-since-the-commissioning-of-rv-profesor-siedlecki/?lang=en"},
            ],
            "status_note": {
                "text": "Profesor Siedlecki, IMO 7043518, call sign SQAC, ICES 67SL. Built 1972. Reported scrapped 1992.",
                "sources": [
                    {"title": "MIR Gdynia Siedlecki note", "url": MIR_SIEDLECKI},
                    {"title": "NERC C17 67SL", "url": C17 + "67SL/"},
                ],
            },
            "sources": [
                {"title": "MIR Gdynia Siedlecki note", "url": MIR_SIEDLECKI},
                {"title": "NERC C17 67SL", "url": C17 + "67SL/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1584",
            name="Ymer",
            country="Sweden",
            legacy_status="active",
            status="Listed",
            status_source="Swedish Maritime Administration icebreaker Ymer, 2026",
            operator="Swedish Maritime Administration",
            len=104.70,
            built="1977",
            gt="7470",
            url=SMA_YMER,
            ices="77YM",
            cs="SDIA",
            imo="7505346",
            name_variants=["YMER"],
            src="Swedish Maritime Administration icebreaker Ymer, 2026; NERC C17 77YM",
        ),
        "status": {
            "legacy_status": "active",
            "status": "Listed",
            "status_basis": "Swedish Maritime Administration icebreaker Ymer remains in service. The 2026 fleet note describes a life extension. Not marked retired.",
            "status_date": "2027-01-02",
            "status_source": "Swedish Maritime Administration icebreaker Ymer, 2026",
            "status_url": SMA_YMER,
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "7505346", "source_url": C17 + "77YM/"},
                {"label": "Call sign", "value": "SDIA", "source_url": C17 + "77YM/"},
                {"label": "ICES platform code", "value": "77YM", "source_url": C17 + "77YM/"},
            ],
            "specs": [
                {"label": "Built", "value": "1977", "source_url": SMA_YMER, "note": "Wartsila, Helsinki."},
                {"label": "Builder", "value": "Wartsila, Helsinki", "source_url": SMA_YMER},
                {"label": "Length", "value": "104.70 m", "source_url": SMA_YMER},
                {"label": "Gross tonnage", "value": "7470 gross", "source_url": GLODAP, "note": "Verified gross tonnage 7470. Other published figures are not used."},
            ],
            "status_note": {
                "text": "Ymer, IMO 7505346, call sign SDIA, ICES 77YM, remains in service. Not marked retired.",
                "sources": [
                    {"title": "Swedish Maritime Administration, icebreaker Ymer 2026", "url": SMA_YMER},
                    {"title": "NERC C17 77YM", "url": C17 + "77YM/"},
                ],
            },
            "sources": [
                {"title": "Swedish Maritime Administration, icebreaker Ymer 2026", "url": SMA_YMER},
                {"title": "NERC C17 77YM", "url": C17 + "77YM/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1585",
            name="Al Amir Moulay Abdallah",
            country="Morocco",
            legacy_status="active",
            status="Unconfirmed",
            status_source="NERC C17 56J8",
            len=38.5,
            built="2001",
            gt="293",
            url=C17 + "56J8/",
            ices="56J8",
            cs="CNA3524",
            imo="9242510",
            name_variants=["AL AMIR MOULAY ABDALLAH", "Al Amir Moulay Abdellah"],
            src="NERC C17 56J8; GLODAP cruise table",
        ),
        "status": {
            "legacy_status": "active",
            "status": "Unconfirmed",
            "status_basis": "NERC C17 56J8 lists Al Amir Moulay Abdallah, built 2001. Yard stays blank.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 56J8",
            "status_url": C17 + "56J8/",
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "9242510", "source_url": C17 + "56J8/"},
                {"label": "Call sign", "value": "CNA3524", "source_url": C17 + "56J8/"},
                {"label": "ICES platform code", "value": "56J8", "source_url": C17 + "56J8/"},
            ],
            "specs": [
                {"label": "Built", "value": "2001", "source_url": C17 + "56J8/"},
                {"label": "Length", "value": "38.5 m", "source_url": C17 + "56J8/"},
                {"label": "Gross tonnage", "value": "293 gross", "source_url": GLODAP, "note": "Verified gross tonnage 293. Yard stays blank."},
            ],
            "status_note": {
                "text": "Al Amir Moulay Abdallah, IMO 9242510, call sign CNA3524, ICES 56J8, built 2001. Yard is blank.",
                "sources": [
                    {"title": "NERC C17 56J8", "url": C17 + "56J8/"},
                    {"title": "GLODAP cruise table", "url": GLODAP},
                ],
            },
            "sources": [
                {"title": "NERC C17 56J8", "url": C17 + "56J8/"},
                {"title": "GLODAP cruise table", "url": GLODAP},
            ],
        },
    },
    {
        "vessel": vessel(
            id="MV-1586",
            name="Arni Fridriksson (first)",
            country="Iceland",
            legacy_status="out of service",
            status="Retired",
            status_source="NERC C17 46AN",
            built="1967",
            url=C17 + "46AN/",
            ices="46AN",
            cs="TFJA",
            imo="6710358",
            name_variants=["ARNI FRIDRIKSSON", "Arni Fridriksson", "A.Fridriksson", "Mars Chaser"],
            src="NERC C17 46AN; Marine and Freshwater Research Institute; CARINA grouped crosswalk",
        ),
        "status": {
            "legacy_status": "out of service",
            "status": "Retired",
            "status_basis": "The first Arni Fridriksson, IMO 6710358, was built in 1967. Icelandic service ended in 2001. Renamed Mars Chaser in 2001, same IMO. Distinct from MV-0101 and from Quest MV-0866.",
            "status_date": "2027-01-02",
            "status_source": "NERC C17 46AN",
            "status_url": C17 + "46AN/",
        },
        "extra": {
            "identifiers": [
                {"label": "IMO number", "value": "6710358", "source_url": C17 + "46AN/"},
                {"label": "Call sign", "value": "TFJA", "source_url": C17 + "46AN/"},
                {"label": "ICES platform code", "value": "46AN", "source_url": C17 + "46AN/", "note": "Use 46AN. Code 46FR spans two ships and is not stored as this record's code."},
            ],
            "specs": [
                {"label": "Built", "value": "1967", "source_url": C17 + "46AN/"},
                {"label": "Icelandic service ended", "value": "2001", "source_url": C17 + "46AN/"},
                {"label": "Renamed", "value": "Mars Chaser, 2001, same IMO", "source_url": "https://www.shipspotting.com/photos/382722"},
            ],
            "former_names": ["Mars Chaser"],
            "relations": [
                {"rel": "related", "id": "MV-0101", "text": "Different hull from Arni Fridriksson MV-0101 (IMO 9192404, ICES 46AS). The MV-0101 build year is unchanged.", "note": "Do not merge. Do not change the MV-0101 build year."},
                {"rel": "related", "id": "MV-0866", "text": "Kept separate from Quest MV-0866.", "note": "Do not merge with Quest MV-0866."},
            ],
            "status_note": {
                "text": "This is the first Arni Fridriksson, IMO 6710358, call sign TFJA, ICES 46AN, built 1967. Alias Mars Chaser, renamed 2001, same IMO. Code 46FR is not used. Distinct from MV-0101 and from Quest MV-0866.",
                "sources": [
                    {"title": "NERC C17 46AN", "url": C17 + "46AN/"},
                    {"title": "Marine and Freshwater Research Institute", "url": HAFRO},
                ],
            },
            "sources": [
                {"title": "NERC C17 46AN", "url": C17 + "46AN/"},
                {"title": "NERC C17 46FR", "url": C17 + "46FR/"},
                {"title": "Marine and Freshwater Research Institute", "url": HAFRO},
            ],
        },
    },
]

# Related-hull notes stay on the new records. Existing timeline ships keep
# predecessor and successor relations unchanged.
OTHER_RELATIONS = {}


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def dump_pretty(doc) -> str:
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


def dump_compact(doc) -> str:
    return json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def dash_free(text: str, where: str) -> None:
    for ch in DASHES:
        if ch in text:
            raise SystemExit("refusing to write a dash character in " + where)


def extra_js(doc: dict) -> str:
    return (
        "/* Generated from data/vessel_extra.json (curated). */\n"
        "window.RV_EXTRA="
        + json.dumps(doc, ensure_ascii=False, separators=(",", ":"))
        + "\n"
    )


def status_js(doc: dict) -> str:
    header = (
        "/* Generated from data/vessel_status.json so pages work when opened from disk (file://).\n"
        "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org. */\n"
    )
    return header + "window.RV_VSTATUS=" + json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"


def vessels_js(payload: str) -> str:
    header = (
        "/* Generated from data/vessels.json so pages work when opened from disk (file://).\n"
        "   License: CC BY 4.0. Attribution: Data compiled by Doug White / researchvessels.org.\n"
        "   vessels.json is a bare array (no top-level license key) so existing page scripts keep working. */\n"
    )
    return header + "window.RV_VESSELS=" + payload


def apply(vessels, extra, status) -> None:
    ids = [row.get("id") for row in vessels]
    if "MV-1574" not in ids:
        raise SystemExit("MV-1574 Coriolis is missing; recheck the next free id")
    wanted = [ship["vessel"]["id"] for ship in SHIPS]
    if wanted != [f"MV-{n}" for n in range(FIRST_ID, LAST_ID + 1)]:
        raise SystemExit("ship id block is not MV-1575 through MV-1586")
    for ship in SHIPS:
        vid = ship["vessel"]["id"]
        if vid in ids:
            current = next(row for row in vessels if row.get("id") == vid)
            for key, value in ship["vessel"].items():
                current[key] = value
        else:
            taken = [
                item for item in ids
                if isinstance(item, str) and item.startswith("MV-") and item[3:].isdigit() and int(item.split("-")[1]) >= FIRST_ID
            ]
            unexpected = [item for item in taken if item not in wanted]
            if unexpected:
                raise SystemExit("an unexpected id at or after MV-1575 is already present")
            vessels.append(dict(ship["vessel"]))
            ids.append(vid)
        extra.setdefault("vessels", {})[vid] = json.loads(json.dumps(ship["extra"]))
        status.setdefault("vessels", {})[vid] = dict(ship["status"])
    vessels.sort(key=lambda row: row.get("id") or "")
    extra_vessels = extra.setdefault("vessels", {})
    for other_id, relation in OTHER_RELATIONS.items():
        other = extra_vessels.setdefault(other_id, {})
        relations = [row for row in (other.get("relations") or []) if row.get("id") != relation["id"]]
        relations.append(dict(relation))
        other["relations"] = relations
    for other_id, new_id in (
        ("MV-1373", "MV-1575"),
        ("MV-0414", "MV-1576"),
        ("MV-1063", "MV-1578"),
        ("MV-0517", "MV-1581"),
        ("MV-0101", "MV-1586"),
        ("MV-0866", "MV-1586"),
    ):
        other = extra_vessels.get(other_id) or {}
        relations = [row for row in (other.get("relations") or []) if row.get("id") != new_id]
        if relations:
            other["relations"] = relations
        elif "relations" in other:
            other.pop("relations", None)
    names = [row.get("name") for row in vessels]
    for ship in SHIPS:
        if names.count(ship["vessel"]["name"]) != 1:
            raise SystemExit(ship["vessel"]["name"] + " name is not unique")
    for held in HOLD_NAMES:
        if any(held.lower() in str(name).lower() for name in names):
            raise SystemExit("held ship was added: " + held)
    arni = next(row for row in vessels if row.get("id") == "MV-0101")
    if arni.get("built") != "2003":
        raise SystemExit("MV-0101 build year changed")
    if any(row.get("ices") == "46FR" for row in vessels):
        raise SystemExit("ICES 46FR was stored")
    if any(row.get("ices") == "58A1" for row in vessels):
        raise SystemExit("deprecated ICES 58A1 was stored as a current code")
    thompson = next(row for row in vessels if row.get("id") == "MV-1578")
    if thompson.get("imo"):
        raise SystemExit("MV-1578 IMO must stay blank")
    if thompson.get("gt"):
        raise SystemExit("MV-1578 must not store displacement in the gross tonnage field")


def planned() -> dict:
    vessels = load(ROOT / "data" / "vessels.json")
    extra = load(ROOT / "data" / "vessel_extra.json")
    status = load(ROOT / "data" / "vessel_status.json")
    apply(vessels, extra, status)
    vessels_text = dump_compact(vessels)
    extra_text = dump_pretty(extra)
    status_text = dump_pretty(status)
    files = {
        ROOT / "data" / "vessels.json": vessels_text,
        ROOT / "data" / "vessels.js": vessels_js(vessels_text),
        ROOT / "data" / "vessel_extra.json": extra_text,
        ROOT / "data" / "vessel_extra.js": extra_js(extra),
        ROOT / "data" / "vessel_status.json": status_text,
        ROOT / "data" / "vessel_status.js": status_js(status),
    }
    dash_free(json.dumps(SHIPS, ensure_ascii=False), "GLODAP CARINA ship records")
    dash_free(json.dumps(OTHER_RELATIONS, ensure_ascii=False), "related hull notes")
    return files


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description="Add 12 verified GLODAP and CARINA ships")
    parser.add_argument("--check", action="store_true")
    args = parser.parse_args(argv)
    files = planned()
    stale = [str(path.relative_to(ROOT)) for path, text in files.items() if path.read_text(encoding="utf-8") != text]
    if args.check:
        if stale:
            print("CHECK FAILED: " + ", ".join(stale))
            return 1
        print("CHECK OK")
        return 0
    for path, text in files.items():
        path.write_text(text, encoding="utf-8")
    print("wrote", FIRST_ID, "through", LAST_ID)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
