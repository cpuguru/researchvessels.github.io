// How to use this site: page exists, About menu placement, no em or en dashes.
// With BASE, the Map section must not overlap Schedules (the map canvas height is div#map only).
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const html=readFileSync(root+'guide.html','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const css=readFileSync(root+'assets/style.css','utf8');
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

ok('guide.html exists and titles How to use this site',/<title>How to use this site · ResearchVessels\.org<\/title>/.test(html)&&/<h1 class="mb-2">How to use this site<\/h1>/.test(html));
ok('intro states the one-place premise and links About for history',
  html.includes('This site is one place that brings together research vessel information from scattered sources around the world, continuing the OCEANIC approach used for the WOCE Data and Information Unit and for GOSIC.')
  &&/<a href="about\.html">About<\/a>/.test(html));
ok('page has no em dash or en dash',!DASH.test(html));
ok('page does not write data with innerHTML',!/innerHTML/.test(html));
ok('page does not use the For Dummies phrase',!/For Dummies/.test(html));
ok('external links that set target=_blank also set rel=noopener',(()=>{
  const tags=html.match(/<a\b[^>]*>/g)||[];
  const bad=tags.filter(t=>/target="_blank"/.test(t)&&!/\brel="noopener"/.test(t));
  return bad.length===0;
})());
ok('Start here sits immediately after Home in the top nav',
  /\['index\.html','Home'\],\s*\['guide\.html','Start here'\]/.test(app)
  &&/\['about\.html','About'\],\['resources\.html','Resources'\]/.test(app)
  &&!/\['guide\.html','How to use this site'\]/.test(app));
ok('Home stays first in the top nav',/const TOP=\[\s*\['index\.html','Home'\]/.test(app));
ok('sitemap lists guide.html',sm.includes('https://researchvessels.org/guide.html'));
ok('page has on-this-page landmarks for each top-level section',
  ['#ships','#map','#schedules','#scientists','#technicians','#operators','#about','#glossary'].every(id=>html.includes('href="'+id+'"'))&&
  /<nav aria-label="On this page"/.test(html));
ok('intro uses the Stage E first-visit wording and the yellow-bar explanation',
  html.includes('New here? This page shows you how to find a ship, follow its past cruises, and reach the data it collected. You do not need an account.')
  &&html.includes('The yellow bar means the site is still being checked. The ship list, older cruise schedules and cruise tracks come from real historical records. Details such as length, speed and equipment are still being confirmed with operators, and some fields are marked where sources disagree.')
  &&!html.includes('A short tour of ResearchVessels.org for first-time visitors.')
  &&!html.includes('The yellow bar at the top is a beta note:'));
ok('guide.html ids are unique',(()=>{
  const ids=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);
  return ids.length===new Set(ids).size;
})());
ok('h1 is unique and sections use h2 then h3',
  (html.match(/<h1\b/g)||[]).length===1&&
  /<h2 id="ships-h"/.test(html)&&
  /<h3 id="g-vessels-h"/.test(html));
ok('operators section uses Operator portal, not Operator profiles',
  html.includes('>Operator portal<')&&!html.includes('Operator profiles'));
ok('guide copy matches the Stage C correction paths',
  html.includes("To correct a ship's record, email ships@oceandata.org or use the fillable PDF on the operators page. You do not need an account.")
  &&html.includes('You can preview your changes, download a PDF, or print. Then email them to us. The page does not send anything for you.')
  &&html.includes("Mainly for: anyone who needs to correct a ship's record.")
  &&html.includes("For a small fix, email ships@oceandata.org. For several changes, use the PDF form, or edit the ship's details on the operator page and email the result. <strong>Online submission is not open yet.</strong>")
  &&!html.includes('Online submission forms and accounts are coming')
  &&!html.includes('Submit for review on that form is disabled in this prototype')
  &&!html.includes('Mainly for: operators sending a correction now, without waiting for accounts.')
  &&!html.includes('The working path is the vessel editor on the operator portal.'));
ok('schedules section describes kind tabs, ?kind= deep links, Host ship, and overlapping vans',
  /Tabs split the table by kind: Ships, Vans, Equipment, Aircraft, and Platforms/.test(html)
  &&html.includes('Only kinds that have entries appear')
  &&html.includes('Ships is the default')
  &&html.includes('?kind=ship')
  &&html.includes('?kind=van')
  &&html.includes('Host ship')
  &&html.includes('Not listed')
  &&/Overlapping van rows are expected/.test(html)
  &&html.includes('Each tab remembers its own Year, Search, and sort')
  &&html.includes('Use Search to find a ship, van, title, or port')
  &&html.includes('Optional Type of entry and Status filters')
  &&html.includes('fills Search with the ship name')
  &&html.includes('Clearing Search drops the ship or van filter')
  &&!html.includes('Free text')
  &&!html.includes('Entry kind')
  &&html.includes('East Coast Van Pool PDFs are named as sources'));
ok('vessels section mentions sourced specifications grouped into cards',
  html.includes('sourced specifications grouped into cards'));
ok('vessels section still documents the ship-page Datasets filter with Archive, Data type, Activity, and Apply',
  html.includes("On a cruise-fleet ship, open Datasets under Where it's been")
  &&html.includes('Archive, Data type, and Activity choices work together on cruise history, records, and tracks')
  &&html.includes('Water column is its own Activity choice')
  &&html.includes('Choose the boxes you want, then Apply')
  &&html.includes('Clear datasets removes them'));
ok('platforms section mentions column-header sort within groups, URL sort, and historical statuses',
  html.includes('Click a column heading to sort')
  &&html.includes('rows sort inside each institution group')
  &&html.includes('Sort is kept in the URL')
  &&html.includes('The registry has 152 records')
  &&html.includes('retired, lost, and dormant')
  &&html.includes('Statuses include Active, Unknown, Probable, Dormant, Unconfirmed, Under Construction, Retired, and Lost')
  &&html.includes('institution affiliations with roles')
  &&html.includes('seafloor drills')
  &&!html.includes('about 145 records'));
ok('vessels section documents cruise summaries and the Chief scientist column',
  html.includes('records for 8,480 cruises (8,279 cruise summaries and 201 limited archive records)')
  &&html.includes('Chief scientist column on Cruise history (R2R)')
  &&html.includes('When R2R has no chief, the cell says not listed')
  &&html.includes('View record opens the cruise record')
  &&html.includes('View cruise summary')
  &&html.includes('Limited archive record'));
ok('guide documents uncrewed map sub-layers, globe view, and the other live site features',
  html.includes('href="#more">More features</a>')
  &&html.includes('Gliders starts checked')
  &&html.includes('Argo floats, Surface drifters, Saildrone (NOAA missions), and Offshore buoys (NDBC)')
  &&html.includes('map.html?layer=uncrewed')
  &&html.includes('Globe view')
  &&html.includes('Spin globe')
  &&html.includes('Drawing an area is off in Globe view')
  &&html.includes('href="data-freshness.html">Data freshness</a>')
  &&html.includes('href="data.html">Data downloads</a>')
  &&html.includes('href="globe-anim.html">Research vessel movements</a>')
  &&html.includes('Take a virtual tour of R/V Hugh R. Sharp')
  &&html.includes('Embed a Core profile on your website')
  &&html.includes('Theme menu with Light, Dark, and Auto'));
ok('UN/LOCODE glossary link uses the current UNECE page',
  html.includes('id="term-un-locode"')
  &&html.includes('https://unlocode.unece.org/')
  &&!html.includes('https://unstats.un.org/unsd/classifications/Family/Detail/1042'));
ok('lab vans section mentions named laboratory containers from other programs',
  html.includes('named laboratory containers from other programs'));
ok('resources section mentions uncrewed vehicle programmes and catalogs with AUVSI',
  html.includes('Uncrewed platforms: vehicle programmes and catalogs')
  &&html.includes('AUVSI'));
ok('technicians section has an OceanBytes card with same-tab sister-site links',
  html.includes('id="technicians"')
  &&html.includes('OceanBytes shipboard technology articles')
  &&/<h3 id="g-ob-h" class="h5 card-title"><a href="https:\/\/oceanbytes\.org\/">OceanBytes<\/a><\/h3>/.test(html)
  &&html.includes('serial communications, fiber optics, Wi-Fi at sea, and internet at sea')
  &&html.includes('href="https://oceanbytes.org/equipment-index/"')
  &&!/oceanbytes\.org[^"]*"[^>]*target="_blank"/.test(html)
  &&!/href="https:\/\/oceanbytes\.org\/[^"]*"[^>]*>[^<]*<span class="visually-hidden/.test(html));
const mapSec=html.slice(html.indexOf('id="map"'),html.indexOf('id="schedules"'));
ok('map section describes the Ship map, fleet filter, layers, playback, and deep links',
  mapSec.includes('The menu item and the page are both called <a href="map.html">Ship map</a>.')
  &&mapSec.includes('>Ship map<')
  &&mapSec.includes('The older map is titled Ship map (previous version).')
  &&mapSec.includes('2026 is the default')
  &&mapSec.includes('All years remains an option')
  &&mapSec.includes('Enter Lat/Lon opens the same form')
  &&mapSec.includes('Closing the form leaves the box in place')
  &&mapSec.includes('Clear area drops the box')
  &&mapSec.includes('Several checked groups combine as OR')
  &&mapSec.includes('The area box combines with the fleet by AND')
  &&mapSec.includes('map.html?year=2020&amp;fleet=navy')
  &&mapSec.includes('UNOLS fleet')
  &&mapSec.includes('US Coast Guard')
  &&mapSec.includes('Include retired ships')
  &&mapSec.includes('Vessel position markers are off')
  &&mapSec.includes('Ships with no position, at home port')
  &&mapSec.includes('Back to latest positions')
  &&mapSec.includes('how many ships are reporting')
  &&mapSec.includes('768 px wide or wider')
  &&mapSec.includes('A new area search opens it again')
  &&mapSec.includes('The Ship map opens a details panel for a click, not a popup.')
  &&mapSec.includes('For a ship or a grouped ship list, the X in the panel header closes the panel and clears the selection.')
  &&mapSec.includes('that popup closes with the X')
  &&mapSec.includes('Below the map, a slim full-width Showing row lists the layers that are on, at every screen size.')
  &&mapSec.includes('the 2021-2025 worldwide AIS set')
  &&mapSec.includes('Download list saves a CSV')
  &&mapSec.includes('cruise-tracks-2024.csv')
  &&mapSec.includes('cruise-tracks-2024-dataset-filtered.csv')
  &&mapSec.includes('dashed lighter line')
  &&mapSec.includes('approximate straight connector')
  &&mapSec.includes('not evidence the ship sailed that line')
  &&mapSec.includes('?ship=')
  &&mapSec.includes('?cruise=')
  &&mapSec.includes('?year=2022')
  &&mapSec.includes('?year=all')
  &&mapSec.includes('?bbox=')
  &&mapSec.includes('?box=')
  &&mapSec.includes('?tracks=off')
  &&mapSec.includes("Where it's been")
  &&mapSec.includes('show track')
  &&mapSec.includes('Cruise tracks (R2R / NCEI) are on when the page opens')
  &&mapSec.includes('A ship with a cruise track in the selected year is drawn from that track, so its AIS day lines are not drawn')
  &&mapSec.includes('Ships with no cruise track in that year keep AIS day lines')
  &&mapSec.includes('The AIS layer shows no day lines')
  &&mapSec.includes('map.html?tracks=on')
  &&mapSec.includes('map_classic.html?cruise=TN440')
  &&!mapSec.includes('Ships and cruises in this year')
  &&!mapSec.includes('ships-cruises-2024.csv')
  &&!mapSec.includes('Download list (CSV)')
  &&!mapSec.includes('A badge names the source that is drawn')
  &&!mapSec.includes('Uncrewed deployments and the month window tools stay hidden')
  &&!mapSec.includes('Ships with no R2R track keep AIS')
  &&!mapSec.includes('worldwide AIS positions show when the page opens')
  &&!/turn on Cruise tracks/.test(mapSec)
  &&!/From year \/ To year/.test(mapSec)
  &&!/AIS Vessel menu/.test(mapSec)
  &&!/IOOS gliders and Argo floats/.test(mapSec));
ok('map section documents the Ship map Datasets filter for Archive and Data type',
  mapSec.includes('In Layers, Datasets opens a panel titled Find cruises with public data')
  &&mapSec.includes('The groups on the Ship map are Archive and Data type')
  &&mapSec.includes('Activity is not on this map')
  &&mapSec.includes('Choose any archive and any data type')
  &&mapSec.includes('A cruise must match both groups you use')
  &&mapSec.includes('The data can be in different archives on the same cruise')
  &&mapSec.includes('Several checked boxes in one group combine as OR')
  &&mapSec.includes('Checking or unchecking a box applies immediately and leaves the panel open')
  &&mapSec.includes('There is no Apply button')
  &&mapSec.includes('Clear datasets appears when a filter is on')
  &&mapSec.includes('Close dismisses the panel')
  &&mapSec.includes('Unchecking every box also clears the filters and leaves the panel open')
  &&mapSec.includes('The filters combine with Fleet and an active area box by AND')
  &&mapSec.includes('Download list then saves only the matching cruises')
  &&mapSec.includes('-dataset-filtered')
  &&mapSec.includes('cruise-tracks-2024-dataset-filtered.csv')
  &&mapSec.includes('JASADCP tracks match ADCP and the JASADCP archive')
  &&mapSec.includes('explicit ties.js link')
  &&mapSec.includes('A tied cruise is counted once')
  &&!mapSec.includes('JASADCP tracks are not covered by these filters')
  &&mapSec.includes('AIS lines and ship positions are not filtered')
  &&mapSec.includes('?dsV=1')
  &&mapSec.includes('dsArchive')
  &&mapSec.includes('dsDevice')
  &&mapSec.includes('map.html?year=2018&amp;dsV=1&amp;dsDevice=ctd')
  &&mapSec.includes('A shared dataset link withholds cruise tracks until Datasets is opened')
  &&mapSec.includes('Activity filters are not available on the fleet map')
  &&!mapSec.includes('then Apply')
  &&!mapSec.includes('Activity choices work together'));
ok('map section leads with plain-language steps and keeps the technical reference in a details block',
  mapSec.includes('See where research ships have been, and find the cruises that crossed a place you care about.')
  &&mapSec.includes('The map shows past voyages. It is not live tracking. The menu item and the page are both called <a href="map.html">Ship map</a>. The older map is titled Ship map (previous version).')
  &&html.includes('This guide has its own place in the menu, called Start here.')
  &&html.includes('href="#map">Ship map</a>')
  &&mapSec.includes('<h3 class="h5">Find one ship</h3>')
  &&mapSec.includes('<h3 class="h5">Find cruises in an area</h3>')
  &&mapSec.includes('map.html?year=2024&amp;box=-76,36,-69,42')
  &&mapSec.includes('<h3 class="h5">Show only cruises with public data</h3>')
  &&mapSec.includes('<h3 class="h5">Watch ships move day by day</h3>')
  &&mapSec.includes('9 Aug 2021 to 17 Apr 2025')
  &&mapSec.includes('<h3 class="h5">Keep in mind</h3>')
  &&mapSec.includes('<details class="mt-3"><summary class="fw-semibold">Map reference: exact rules, links and settings</summary>')
  &&mapSec.includes('On a phone that sheet sits under the map so Legend and Layers stay tappable.')
  &&/<h2 id="map-h" class="h3 mb-3"><a href="map.html">Ship map<\/a><\/h2>/.test(html));
ok('glossary lists 52 terms in seven groups and explains the 1,547 / 1,560 vessel counts',
  html.includes('id="glossary"')
  &&['#gl-start','#gl-ids','#gl-data','#gl-orgs','#gl-vehicles','#gl-instruments','#gl-history'].every(id=>html.includes('href="'+id+'"'))
  &&(html.match(/id="term-/g)||[]).length===52
  &&html.includes('id="term-r2r"')&&html.includes('https://www.rvdata.us/about')
  &&html.includes('id="term-unols"')&&html.includes('https://www.unols.org/what-unols')
  &&html.includes('id="term-ais"')&&html.includes('https://www.imo.org/en/OurWork/Safety/Pages/AIS.aspx')
  &&html.includes('id="term-ctd"')&&html.includes('conductivity-temperature-depth-ctd-sensors')
  &&html.includes('id="term-adcp"')&&html.includes('acoustic-doppler-current-profiler-adcp')
  &&html.includes('id="term-doi"')&&html.includes('https://www.doi.org/the-identifier/what-is-a-doi/')
  &&html.includes('id="term-mmsi"')&&html.includes('nine-digit number')&&html.includes('navcen.uscg.gov')
  &&html.includes('id="term-gmso"')&&html.includes('Greenwater Marine Sciences Offshore')&&html.includes('gmsoresearchvessels.com')
  &&!html.includes('Greenwater Foundation')
  &&html.includes('id="term-un-locode"')
  &&html.includes('id="term-bco-dmo"')
  &&html.includes('id="term-usap-dc"')
  &&html.includes('id="term-ukri-and-nerc"')
  &&html.includes('id="term-cc-by-4-0"')
  &&html.includes('id="term-gosic"')&&html.includes('https://www.oceandata.org/gosic.html')
  &&html.includes('id="term-oceanic"')&&html.includes('founded by Ferris Webster')&&html.includes('https://www.oceandata.org/history.html')
  &&!html.includes('Dr. Ferris')
  &&html.includes('id="vessel-counts"')
  &&html.includes('data/vessels.json')
  &&html.includes('1,560')
  &&html.includes('1,547')
  &&html.includes('platform_aliases')
  &&html.includes('platforms.html')
  &&html.includes('all 52 entries checked December 22, 2026')
  &&html.includes('Counts checked December 22, 2026')
  &&html.includes('Sound velocity profiler')
  &&html.includes('https://www.rvdata.us/data_types')
  &&html.includes('Hydrographic Doppler Sonar System')
  &&html.includes('https://scripps.ucsd.edu/ships/revelle/scientific-equipment')
  &&html.includes('https://currents.soest.hawaii.edu/docs/adcp_doc/index.html')
  &&!html.includes('Sound Speed Velocity')
  &&!html.includes('Sound speed sensor. The R2R device type name is SSV.')
  &&!/\bWPI\b/.test(html.slice(html.indexOf('id="glossary"')))
  &&!/\bPTU\b/.test(html)
  &&!/\bUAV\b/.test(html)
  &&!/\bUGV\b/.test(html));
ok('map canvas height is limited to div#map so the guide section is not a fixed-height box',
  /div#map\{position:relative;height:clamp\(260px,48vh,640px\)/.test(css)
  &&/div#map\.rv-map-sm\{height:clamp\(260px,45vh,480px\)\}/.test(css)
  &&/div#map:not\(\.rv-map-sm\)\{height:clamp\(360px,calc\(100vh - 19rem\),640px\)\}/.test(css)
  &&!/(^|[^\w-])#map\{/.test(css)
  &&/<section class="mb-5 rv-anchor" id="map" aria-labelledby="map-h">/.test(html));

const LAYOUT=`(()=>{
  const secs=[...document.querySelectorAll('main#content > section')];
  const box=el=>{const r=el.getBoundingClientRect();return {id:el.id,top:r.top+scrollY,bottom:r.bottom+scrollY,left:r.left,right:r.right,h:r.height,scroll:el.scrollHeight,client:el.clientHeight};};
  const rows=secs.map(box);
  const overlaps=[];
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++){
    const a=rows[i],b=rows[j];
    if(a.top<b.bottom-1&&b.top<a.bottom-1&&a.left<b.right-1&&b.left<a.right-1)overlaps.push(a.id+'/'+b.id);
  }
  const map=document.getElementById('map');
  const cs=map?getComputedStyle(map):null;
  return {n:rows.length,overlaps,scroll:map&&map.scrollHeight,client:map&&map.clientHeight,height:cs&&cs.height,position:cs&&cs.position,overflow:cs&&cs.overflowY};
})()`;
const VISIBLE=`(()=>{
  const secs=[...document.querySelectorAll('main#content > section')];
  const vis=secs.map(el=>{const r=el.getBoundingClientRect();return {id:el.id,top:r.top,bottom:r.bottom,left:r.left,right:r.right};}).filter(r=>r.bottom>1&&r.top<innerHeight-1);
  const bad=[];
  for(let i=0;i<vis.length;i++)for(let j=i+1;j<vis.length;j++){
    const a=vis[i],b=vis[j];
    if(a.top<b.bottom-1&&b.top<a.bottom-1&&a.left<b.right-1&&b.left<a.right-1)bad.push(a.id+'/'+b.id);
  }
  return bad;
})()`;

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||''});
  for(const c of checks) t.ok(c.name,c.pass,c.info);
  const {ev,nav,viewport}=t;
  for(const [w,h,mobile,label] of [[375,844,true,'375x844'],[390,844,true,'390x844'],[1280,900,false,'1280x900']]){
    await viewport(w,h,mobile);
    await nav('guide.html',800);
    const lay=await ev(LAYOUT);
    const fit=lay&&Math.abs(lay.scroll-lay.client)<=2&&lay.overflow==='visible'&&lay.position==='static';
    t.ok('guide Map section grows with its text at '+label,!!fit&&lay.overlaps.length===0&&lay.n>=8,lay);
    const overflowX=await ev('Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth)');
    t.ok('guide.html has no horizontal overflow at '+label,overflowX===0,overflowX);
    const max=await ev('Math.max(0,document.documentElement.scrollHeight-innerHeight)');
    const seen=[];
    if(typeof max==='number'){
      for(let y=0;y<=max+1;y+=700){
        await ev('scrollTo(0,'+Math.min(y,max)+')');
        const hit=await ev(VISIBLE);
        if(hit&&hit.length)seen.push({y:Math.min(y,max),hit});
      }
    }
    t.ok('guide sections do not overlap while scrolling at '+label,seen.length===0&&typeof max==='number',seen.length?seen:max);
  }
  const code=t.done('guide_test');
  t.close();
  process.exit(code?1:0);
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('guide_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
