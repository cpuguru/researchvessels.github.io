// How to use this site: page exists, About menu placement, no em or en dashes.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const html=readFileSync(root+'guide.html','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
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
ok('about menu lists How to use this site immediately after About',
  /\['about\.html','About'\],\['guide\.html','How to use this site'\]/.test(app));
ok('Home stays first in the top nav',/const TOP=\[\s*\['index\.html','Home'\]/.test(app));
ok('sitemap lists guide.html',sm.includes('https://researchvessels.org/guide.html'));
ok('page has on-this-page landmarks for each top-level section',
  ['#ships','#map','#schedules','#scientists','#technicians','#operators','#about'].every(id=>html.includes('href="'+id+'"'))&&
  /<nav aria-label="On this page"/.test(html));
ok('h1 is unique and sections use h2 then h3',
  (html.match(/<h1\b/g)||[]).length===1&&
  /<h2 id="ships-h"/.test(html)&&
  /<h3 id="g-vessels-h"/.test(html));
ok('operators section uses Operator portal, not Operator profiles',
  html.includes('>Operator portal<')&&!html.includes('Operator profiles'));
ok('schedules section describes kind tabs, ?kind= deep links, Host ship, and overlapping vans',
  /Tabs split the table by kind: Ships, Vans, Equipment, Aircraft, and Platforms/.test(html)
  &&html.includes('Only kinds that have entries appear')
  &&html.includes('Ships is the default')
  &&html.includes('?kind=ship')
  &&html.includes('?kind=van')
  &&html.includes('Host ship')
  &&html.includes('Not listed')
  &&/Overlapping van rows are expected/.test(html)
  &&html.includes('Each tab remembers its own Year, Free text, and sort')
  &&html.includes('East Coast Van Pool PDFs are named as sources'));
ok('vessels section mentions sourced specifications grouped into cards',
  html.includes('sourced specifications grouped into cards'));
ok('platforms section mentions column-header sort within groups, URL sort, and historical statuses',
  html.includes('Click a column heading to sort')
  &&html.includes('rows sort inside each institution group')
  &&html.includes('Sort is kept in the URL')
  &&html.includes('about 145 records')
  &&html.includes('retired, lost, and dormant')
  &&html.includes('Statuses include Active, Unknown, Probable, Dormant, Unconfirmed, Under Construction, Retired, and Lost')
  &&html.includes('institution affiliations with roles')
  &&html.includes('seafloor drills'));
ok('lab vans section mentions named laboratory containers from other programs',
  html.includes('named laboratory containers from other programs'));
ok('resources section mentions uncrewed vehicle programmes and catalogs with AUVSI',
  html.includes('Uncrewed platforms: vehicle programmes and catalogs')
  &&html.includes('AUVSI'));
const mapSec=html.slice(html.indexOf('id="map"'),html.indexOf('id="schedules"'));
ok('map section describes the visible Year, draw tools, ships list, and deep links, not the hidden track toggles',
  mapSec.includes('2024 is the default')
  &&mapSec.includes('All years remains an option')
  &&mapSec.includes('Draw an area, Clear area, and Copy link')
  &&mapSec.includes('Ships and cruises in this year')
  &&mapSec.includes('the 2021-2025 worldwide AIS set')
  &&mapSec.includes('Download list (CSV)')
  &&mapSec.includes('?ship=')
  &&mapSec.includes('?cruise=')
  &&mapSec.includes('?year=2022')
  &&mapSec.includes("Where it's been")
  &&mapSec.includes('Show track')
  &&mapSec.includes('Cruise tracks (R2R / NCEI) are on when the page opens')
  &&mapSec.includes('A ship with an R2R track in the selected year is drawn from that track, so its AIS day lines are not drawn')
  &&mapSec.includes('Ships with no R2R track keep AIS')
  &&mapSec.includes('The AIS layer shows no day lines')
  &&mapSec.includes('A badge names the source that is drawn')
  &&mapSec.includes('Uncrewed deployments and the month window tools stay hidden while the proof of concept is refined')
  &&mapSec.includes('map.html?tracks=on')
  &&!/turn on Cruise tracks/.test(mapSec)
  &&!/From year \/ To year/.test(mapSec)
  &&!/AIS Vessel menu/.test(mapSec)
  &&!/IOOS gliders and Argo floats/.test(mapSec));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('guide_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
