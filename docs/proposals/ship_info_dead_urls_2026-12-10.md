# Legacy ship_info dead URLs, 2026-12-10

Proposal only, except for the parked-domain strip already applied in this pull request. `tools/null_ship_info_dead_urls.py` prints option (a) and does not write `ship_info.json` or `ship_info.xml` unless `--apply` is passed. This pull request does not pass `--apply`.

The public downloads are `ship_info.json` and `ship_info.xml` (950 ships). `ship_info.html` is a noindex redirect. Nothing on the site renders `url_ship`, `url_schedule`, or `url_operator`. `data/sources/legacy_shipsdb/ship_info.json` is a checksummed export and was not edited.

The input list is `data/review/linkcheck_2026-12-10.tsv`. It is the section L rows from the 2026-12-10 check (530 unique URLs, including the two starlineinc.com URLs). Those two are omitted from the TSV because `--strip-parked` already removed them. The TSV therefore has 528 URLs.

## What was already removed (parked domains)

`--strip-parked` removes the href. It does not copy the URL onto `url_status`. The plain ship name stays. Email addresses on `rf-bremen.de` stay, because that host is not `rf-bremen.com`.

14 `url_*` fields were removed, and the same 14 element lines were removed from `ship_info.xml`:

| shipID | Name | Field | Removed URL |
| --- | --- | --- | --- |
| 253 | Alkor | url_operator | http://www.rf-bremen.com/ |
| 262 | Sonne | url_ship | http://www.rf-bremen.com/html/fs_sonne.html |
| 262 | Sonne | url_schedule | http://www.rf-bremen.com/html2/sonne_cruisetab.html |
| 262 | Sonne | url_operator | http://www.rf-bremen.com/ |
| 263 | Valdivia | url_ship | http://www.rf-bremen.com/fsvaldivia.htm |
| 508 | Polar Prince | url_ship | http://www.starlineinc.com/prince.html |
| 508 | Polar Prince | url_operator | http://www.starlineinc.com/index.html |
| 595 | Heincke | url_schedule | http://www.rf-bremen.com/ |
| 595 | Heincke | url_operator | http://www.rf-bremen.com/ |
| 601 | Schall | url_ship | http://www.rf-bremen.com/html/fs_schall.html |
| 601 | Schall | url_schedule | http://www.rf-bremen.com/html/fs_schall.html# |
| 601 | Schall | url_operator | http://www.rf-bremen.com/ |
| 795 | Anticosti | url_operator | http://www.starlineinc.com/index.html |
| 842 | Northern Whale | url_operator | http://www.starlineinc.com/index.html |

`http://www.rf-bremen.com/html/fs_schall.html#`, Anticosti, and Northern Whale were not in the short item-2 list. A repo search found them on the same parked hosts, so they were stripped too.

`data/r2r.js` had `http://www.globec.org/` as `project_url` on Atlantis cruises AT7-21 and AT7-22. Both cells are now an empty string. The cruise names still start with `GLOBEC:`. No other `rf-bremen.com`, `starlineinc.com`, or `globec.org` URL remains in the repo outside this proposal and the script's own examples.

## Option (a): clear the dead field and keep the URL

For each `url_ship`, `url_schedule`, or `url_operator` whose value is on the L list, remove that key and store:

```json
"url_status": {
  "url_ship": {
    "dead_url": "http://example.test/old",
    "checked": "2026-12-10",
    "result": "dns"
  }
}
```

`dead_url` is the value that was stored, including a fragment when the file had one. No page renders `url_status`. There is no existing `dead_url` or `url_status` field on ship_info. `data/link_retry.json` is a separate retry list and is not this shape.

`ship_info.xsd` is a strict sequence and does not declare `url_status`. `--apply` would drop the matching XML elements and add `url_status` only to the JSON. The XML download would then omit those URLs with no provenance element, and the JSON would no longer match the XSD if the XSD were applied to it. Applying option (a) needs a schema decision. This pull request does not change the XSD.

A stored URL that only adds a `#fragment` to a checked path is treated as that checked URL. Example: the list has `http://www.tokyo-u-fish.ac.jp/English/facilities/ew11.html` and the file has the same path with `#umitaka`, `#shinyo`, `#seiyo`, and `#hiyodori`. That match is an assumption: the 2026-12-10 list did not include the fragment, and the fragment was not re-fetched on its own. The dry run reports `fragment_fields`.

Two list URLs are not in any `url_*` field. They appear only as text in `Notes` (`link:` plus the URL):

- http://artedi.fish.washington.edu/okhotskia/ikip/Proposal/ships.html
- http://www.cosl.com.cn/Bus_Seg/Geo_Ser/index.shtml

Option (a) does not rewrite `Notes`.

Dry run on 2026-12-11, after the parked strip:

- fields that would be cleared: 684
- distinct stored URLs: 530
- of those fields, matched only because of a fragment: 12
- by field: url_ship 379, url_operator 223, url_schedule 82
- by check status: HTTP 404: 356 fields, dns: 328 fields
- list URLs not in a url_* field: 2 (the Notes rows above)

Per-host field counts are at the end of this file. They are option (a) counts. They are not live-check counts.

```bash
python3 tools/null_ship_info_dead_urls.py
python3 tools/null_ship_info_dead_urls.py --self-test
```

## Option (b): point the field at a live equivalent

Automatic method used here: the Wayback availability API, `https://archive.org/wayback/available?url=URL`. A snapshot counts only when `archived_snapshots.closest` is available and its capture status is `200`. The snapshot URL is the API's `url` (`http://web.archive.org/web/<timestamp>/<original>`).

Queried hosts, and only these: moc.noaa.gov, marine.gov.uk, jamstec.go.jp, w3.jamstec.go.jp, msc.navy.mil. The other legacy hosts were not sent to the API, so option (b) for those hosts is "not queried", not zero. Operator homepages were not matched automatically. There is no stored crosswalk from a dead ship_info URL to a current operator page that was checked in this pass.

One replay GET was done on 2026-12-11 for one snapshot on each queried host (https form of the API URL). All five returned HTTP 200. The other snapshot URLs were not GET-checked one by one. Treat "has snapshot" as the API capture status, plus that spot check. Details are in `data/review/wayback_dead_domains_2026-12-10.json`.

Field counts for option (b) on the queried hosts (a field is one `url_*` value, so a repeated URL counts more than once):

| Host | Fields | With a status-200 snapshot | Without a snapshot |
| --- | --- | --- | --- |
| moc.noaa.gov | 37 | 35 | 2 |
| marine.gov.uk | 32 | 32 | 0 |
| jamstec.go.jp | 18 | 18 | 0 |
| w3.jamstec.go.jp | 4 | 3 | 1 |
| msc.navy.mil | 19 | 19 | 0 |
| Total | 110 | 107 | 3 |

Unique URLs: 89 with a snapshot, 3 without. The check summary said 17 jamstec.go.jp links. That is the 17 `www.jamstec.go.jp` URLs, all of which have a snapshot. The failure list also has 4 `w3.jamstec.go.jp` URLs (3 with a snapshot).

No snapshot, so option (b) cannot fill these from the availability API:

- http://www.moc.noaa.gov/fa/index.html
- http://www.moc.noaa.gov/od/
- http://w3.jamstec.go.jp/jamstec-e/gyomu/results_kairei.html

`http://www.jamstec.go.jp/jamstec-e/index-e.html` is still in ship_info (2 fields). It is not in the failure list. A live check returned HTTP 200. It was not queried as a dead URL and option (a) would not clear it.

vocab.nerc.ac.uk is not a ship_info option (b) host. The 13 concept URLs are handled on the vessel pages (see the pull request). The availability API found no closest snapshot for the https or the http form of any of the 13. The collection index still returns HTTP 200, and other concept ids such as 48IT still resolve, so the server is up and these ids do not.

## Counts side by side

| Set | Option (a) | Option (b) |
| --- | --- | --- |
| Five queried hosts, 110 fields | Would clear all 110 and keep each stored URL on url_status | 107 fields have an API snapshot. 3 do not. Not written. |
| Other L hosts | Would clear the rest of the 684 fields. Per-host counts below. | Not queried. |
| Parked domains | Already cleared, with no url_status copy. 14 fields. | Not applicable. The domains are parked or repurposed, so an archive URL was not substituted. |
| Notes-only URLs | Not cleared. 2 URLs. | Not queried. |

## Assumptions

- The review files live in `data/review/` and this proposal lives in `docs/proposals/`, which is the existing layout. A new `docs/reviews/` directory was not added.
- Fragment matching, described above, is an assumption.
- Option (b) does not try to guess an operator's current site.
- Replay GETs covered five snapshot URLs, not all 89.
- `ship_info.xsd` was left unchanged because `--apply` was not run.

## Option (a) field counts by host

Dry run output. The number is fields, not unique URLs. Hostnames are shown without a leading www.

```
fields	host
37	moc.noaa.gov
32	marine.gov.uk
25	unif.febras.ru
19	msc.navy.mil
18	jamstec.go.jp
16	bsh.de
15	imr.no
14	gardline.com
12	hboi.edu
11	glsc.usgs.gov
11	scs-shipping.com
8	dt.insu.cnrs.fr
8	royal-navy.mod.uk
8	soest.hawaii.edu
8	tokyo-u-fish.ac.jp
7	uncwil.edu
6	ac.wwu.edu
6	awi-bremerhaven.de
6	bfa-fish.de
6	epa.gov
6	hnhs.gr
6	horta.uac.pt
6	ims.metu.edu.tr
6	noordzee.org
6	nurc.uconn.edu
6	server.dmc.maine.edu
6	shipwreck.net
6	usm.edu
5	bio.gc.ca
5	buffalostate.edu
5	dnr.wi.gov
5	extech.msk.su
5	michigan.gov
5	nuytco.com
5	utm.csic.es
4	apl.washington.edu
4	coas.oregonstate.edu
4	environment.gov.za
4	fws.gov
4	hydro.nl
4	hydromet.com
4	marinha.pt
4	nioz.nl
4	rieber-shipping.no
4	saclantc.nato.int
4	sea.edu
4	w3.jamstec.go.jp
4	wwwutmsi.zo.utexas.edu
3	antarctica.ac.uk
3	bbsr.edu
3	bml.ucdavis.edu
3	borris.glerl.noaa.gov
3	dmrinc.us
3	fish.hokudai.ac.jp
3	gvsu.edu
3	ioe.ucla.edu
3	kmec.uhh.hawaii.edu
3	marine.unh.edu
3	marinelab.fsu.edu
3	mbari.org
3	mir.gdynia.pl
3	mumm.ac.be
3	nfesc.navy.mil
3	niot.res.in
3	sio.rssi.ru
3	soc.soton.ac.uk
3	ss.hnf.affrc.go.jp
3	vm.uconn.edu
3	walrus.wr.usgs.gov
3	www-mpl.ucsd.edu
2	aquageo.co.uk
2	auroramagnetica.com
2	bell.mma.edu
2	bidcomarine.com
2	cco.gov.co
2	cdiac.esd.ornl.gov
2	cefas.co.uk
2	cggeinternational.com
2	cnr.it
2	coastal.edu
2	coi.gov.cn
2	conisma.it
2	deltaoceanographics.com
2	dfu.min.dk
2	diablocharters.co.uk
2	disl.org
2	dnr.state.sc.us
2	dod.nic.in
2	ecometria.net
2	env.duke.edu
2	fish-u.ac.jp
2	fish.nagasaki-u.ac.jp
2	geoecomar.ro
2	geotek.lipi.go.id
2	gkss.de
2	hhi.hr
2	hidrografico.pt
2	ibm.ve.cnr.it
2	im.gda.pl
2	inidep.gov.ar
2	iopan.gda.pl
2	ist.me.cnr.it
2	itameriportaali.fi
2	ldeo.columbia.edu
2	mar.mil.br
2	marine.rutgers.edu
2	marine.unc.edu
2	marinescience.neu.edu
2	marlab.ac.uk
2	mnf.csiro.au
2	ncaor.nic.in
2	ncl.ac.uk
2	nerej.hr
2	niwa.co.nz
2	nmao.noaa.gov
2	ocean.udel.edu
2	ogs.trieste.it
2	omao.noaa.gov
2	ori.u-tokyo.ac.jp
2	portal.pohub.com
2	researchvessels.org
2	ropos.com
2	rsmas.miami.edu
2	rvannikamarie.com
2	rvmtmitchell.com
2	sealifeconservation.org
2	sjofartsverket.se
2	skio.peachnet.edu
2	swan.ac.uk
2	thekairoscompany.com
2	uwm.edu
2	wsm.szczecin.pl
2	www2.uwsuper.edu
1	aldebaran.org
1	alguita.com
1	alpha1.msrc.sunysb.edu
1	amundsen.quebec-ocean.ulaval.ca
1	bio.mie-u.ac.jp
1	bio.ntnu.no
1	biology.au.dk
1	bios.edu
1	cayugawatershed.org
1	cayugawoodenboatworks.com
1	cmima.csic.es
1	comex.fr
1	drea.dnd.ca
1	enyo.affrc.go.jp
1	fish.kagoshima-u.ac.jp
1	fish.pref.okinawa.jp
1	fit.edu
1	frontier.iarc.uaf.edu
1	hakodate-jma.go.jp
1	hazegray.org
1	hnf.affrc.go.jp
1	humboldt.edu
1	hydroecology.lv
1	iccs.ch
1	ifm.uni-hamburg.de
1	io-bas.bg
1	irizar.org
1	jhd.go.jp
1	kmfri.co.ke
1	kobe-jma.go.jp
1	liv.ac.uk
1	lumcon.edu
1	maf.mod.gov.my
1	maizuru-jma.go.jp
1	mapya.es
1	marine.ie
1	mstc.uconn.edu
1	mta.gov.tr
1	mvflatholm.co.uk
1	mybfg.net
1	nagasaki-jma.go.jp
1	navsource.org
1	ngu.no
1	nmml01.afsc.noaa.gov
1	noc.soton.ac.uk
1	npiweb.npolar.no
1	ntnu.no
1	ocean.washington.edu
1	odu.edu
1	outerlimit.net
1	pacificworkboat.com
1	polar.se
1	portal.mbss.org
1	publicsite.fsu.edu
1	rvosprey.com
1	scripts.uvm.edu
1	sea-surveyor.com
1	seawardltd.com
1	seawardservices.com
1	semar.gob.mx
1	sfi.gdynia.pl
1	sg.ohio-state.edu
1	shipindia.com
1	shipops.oregonstate.edu
1	sites.state.pa.us
1	smf-europe.fr
1	snf.affrc.go.jp
1	ss.enyo.affrc.go.jp
1	ss.myg.affrc.go.jp
1	ss.nrifs.affrc.go.jp
1	stennermarine.com
1	td.seafdec.org
1	tmbl.gu.se
1	uef.fi
1	umces.edu
1	umf.umu.se
1	vims.edu
1	vliz.be
1	web.odu.edu
1	wmlyc.com
1	www1.kaiho.mlit.go.jp
1	wwwzoo.im.gda.pl
1	ymparisto.fi
1	ysfri.ac.cn
```
