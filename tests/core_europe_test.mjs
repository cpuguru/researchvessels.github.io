import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Core Europe Phase 1A (issue 140): 18 ships MV-1425 to MV-1442, Atair IV fill, sourced fields, different-hull links, EurOcean attribution.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/';
const SHOTS=process.env.SHOTS||__OUT+'shots/core_europe/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels,LK=J('data/vessel_links.json').links;
const PHASE=J('data/review/core_europe_phase1a.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=PHASE.new_ids;
const LISTED=['MV-1425','MV-1426','MV-1427','MV-1428','MV-1434','MV-1435','MV-1436','MV-1437','MV-1438','MV-1439','MV-1440'];
const RETIRED=['MV-1429','MV-1430','MV-1431','MV-1432','MV-1433','MV-1441','MV-1442'];
await viewport(1280,900,false);

ok('Phase 1A review: 18 ids MV-1425 to MV-1442, EurOcean publishes no stated licence, MV-1249 skipped as alias of MV-0060',
  PHASE.as_of==='2026-12-08'&&PHASE.new_ids.length===18&&PHASE.new_id_first==='MV-1425'&&PHASE.new_id_last==='MV-1442'
  &&/EurOcean publishes no stated licence/.test(PHASE.eurocean_licence)
  &&PHASE.skips_pr142_pr143_or_same_hull.some(s=>s.id==='MV-1249'&&s.imo==='9524645'&&/alias of MV-0060/.test(s.reason))
  &&VES.filter(v=>v.imo==='9524645').map(v=>v.id).join()==='MV-0060'&&!B['MV-1249']
  &&PHASE.counts.added===18&&PHASE.counts.listed===11&&PHASE.counts.retired===7);

ok('vessel file matches data/vessels.json ('+vesselRecords(__ROOT).raw+' records) and the 18 new ids are present and unique',
  VES.length===vesselRecords(__ROOT).raw&&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length,VES.length);

ok('country overlay counts: DE 4 Listed / 5 Retired; FR 1 Listed; UK 5 Listed; ES 1 Listed; IE 1 Retired; BE 1 Retired',
  PHASE.counts.by_country.Germany.Listed===4&&PHASE.counts.by_country.Germany.Retired===5
  &&PHASE.counts.by_country.France.Listed===1&&PHASE.counts.by_country['United Kingdom'].Listed===5
  &&PHASE.counts.by_country.Spain.Listed===1&&PHASE.counts.by_country.Ireland.Retired===1
  &&PHASE.counts.by_country.Belgium.Retired===1
  &&LISTED.every(i=>ST[i].status==='Listed')&&RETIRED.every(i=>ST[i].status==='Retired')
  &&LISTED.every(i=>B[i].legacy_status==='active'&&B[i].status==='Listed')&&RETIRED.every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired'));

ok('Buise MV-1425: ICES 06BS, call sign DLKF, 24.3 m, NLWKN, Germany',
  B['MV-1425'].name==='Buise'&&B['MV-1425'].ices==='06BS'&&B['MV-1425'].cs==='DLKF'&&B['MV-1425'].len===24.3
  &&B['MV-1425'].country==='Germany'&&/NLWKN/.test(B['MV-1425'].owner));
ok('Burchana MV-1426: IMO 9186247, no ICES (06BU deprecated), 32 m, Wikidata Q83643364',
  B['MV-1426'].imo==='9186247'&&!B['MV-1426'].ices&&B['MV-1426'].len===32&&B['MV-1426'].wikidata==='Q83643364');
ok('Mya II MV-1427: ICES 06M6, call sign DBLC, MMSI 211609560, 21.7 m',
  B['MV-1427'].ices==='06M6'&&B['MV-1427'].cs==='DBLC'&&B['MV-1427'].mmsi==='211609560'&&B['MV-1427'].len===21.7);
ok('Sudfall MV-1428: directory name Sudfall with umlaut, ICES 06SF, 19 m, Kiel University',
  B['MV-1428'].name==='Südfall'&&(B['MV-1428'].name_variants||[]).includes('Sudfall')&&B['MV-1428'].ices==='06SF'&&B['MV-1428'].len===19);
ok('Haliotis MV-1434: Ifremer/Genavir, ICES 35HL, 10.16 m, call sign FGF5958, MMSI 227735650',
  B['MV-1434'].ices==='35HL'&&B['MV-1434'].cs==='FGF5958'&&B['MV-1434'].mmsi==='227735650'&&B['MV-1434'].len===10.16
  &&/Ifremer/.test(B['MV-1434'].owner)&&/Genavir/.test(B['MV-1434'].operator));
ok('UK coastal: Actinia 74JD, Marisa 74MQ, MBA Sepia 74M3, Temora 74T2, Sir John Murray 74IQ (2004, not NERC John Murray)',
  B['MV-1435'].ices==='74JD'&&B['MV-1436'].ices==='74MQ'&&B['MV-1437'].ices==='74M3'&&B['MV-1438'].ices==='74T2'
  &&B['MV-1439'].ices==='74IQ'&&B['MV-1439'].built==='2004'&&B['MV-1439'].name==='Sir John Murray');
ok('Las Palmas MV-1440: ICES 29LP, length 41.2 m from NERC (EurOcean 37.20 m is noted, not stored as len)',
  B['MV-1440'].ices==='29LP'&&B['MV-1440'].len===41.2&&B['MV-1440'].country==='Spain'
  &&/37\.20/.test(JSON.stringify(EX['MV-1440'])));
ok('historic hulls: Alkor 1966 06A5, Atair 1962 06A8, Komet 1969 IMO 6908709 06K2, Gauss 1949 06G1, Meteor 1915 06ME, Lough Beltra 45LB, Belgica 1884 11BG',
  B['MV-1429'].ices==='06A5'&&B['MV-1430'].ices==='06A8'&&B['MV-1431'].imo==='6908709'&&B['MV-1431'].ices==='06K2'
  &&B['MV-1432'].ices==='06G1'&&B['MV-1433'].ices==='06ME'&&B['MV-1441'].ices==='45LB'&&B['MV-1442'].ices==='11BG');
ok('Moses Appaqaq MV-0191 predecessor id is Lough Beltra MV-1441',
  (EX['MV-0191'].relations||[]).some(r=>r.rel==='predecessor'&&r.id==='MV-1441'));

const bad=[];
// AIS vendor-name screening happens in the private pre-merge review.
const banned=/vesselconnect/i;
ok('Atair (IV) MV-0108 fill: IMO 9835496, ICES 067I, Wikidata Q61913956, BSH operator page, no VesselConnect',
  B['MV-0108'].imo==='9835496'&&B['MV-0108'].ices==='067I'&&B['MV-0108'].wikidata==='Q61913956'
  &&/bsh\.de/.test(B['MV-0108'].url||'')&&!banned.test(B['MV-0108'].src||'')&&!banned.test(B['MV-0108'].url||''));
for(const id of NEW){
  const x=EX[id]||{};
  for(const k of ['identifiers','specs','timeline','equipment'])for(const r of x[k]||[]){
    if(!URL_OK(r.source_url))bad.push(id+' '+k+' '+(r.label||r.event||r.group));
    if(banned.test(JSON.stringify(r)))bad.push(id+' banned '+k);
  }
  for(const r of x.sources||[]){
    if(!URL_OK(r.url)||!r.title)bad.push(id+' source '+r.title);
    if(banned.test(JSON.stringify(r)))bad.push(id+' banned source');
  }
  if(x.status_note){
    if(!x.status_note.text||!(x.status_note.sources||[]).length||!x.status_note.sources.every(s=>URL_OK(s.url)))bad.push(id+' status_note');
  }
  if(!B[id].src)bad.push(id+' no src');
  if(banned.test(B[id].src||''))bad.push(id+' banned src');
  for(const r of x.relations||[]){
    if(!B[r.id])bad.push(id+' relation to missing '+r.id);
    if(/same hull/i.test(JSON.stringify(r)))bad.push(id+' Same hull on a different-hull link');
  }
  if(!ST[id]||!ST[id].status_source||!ST[id].status_date||!URL_OK(ST[id].status_url)||(ST[id].status_basis||'').length<=40)bad.push(id+' status overlay');
  if(ST[id].status==='Listed'&&ST[id].status_date!=='2026-12-08')bad.push(id+' listed check date');
}
ok('every identifier, spec, timeline event and source of the new profiles carries an https source URL; relations resolve; no VesselConnect; no Same hull on these links',bad.length===0,bad);

const euroceanIds=NEW.filter(id=>(EX[id].sources||[]).some(s=>/eurocean\.org/.test(s.url)));
ok('every EurOcean-sourced extra block credits EurOcean and notes no stated licence',
  euroceanIds.length>=8&&euroceanIds.every(id=>(EX[id].sources||[]).some(s=>/eurocean/i.test(s.title)&&/no stated licence/.test(s.title))));

ok('new review, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'data/review/core_europe_phase1a.json','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/core_europe_test.mjs','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/imo_collision_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 18 new ids and Atair IV',
  [...NEW,'MV-0108'].every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&/\/vessels\/MV-1425\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8')));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId(),V=RV.vessels();return {n:V.length,buise:!!B['MV-1425'],listed:RV.isInService(B['MV-1425']),retired:RV.isInService(B['MV-1441'])}})()`);
ok('vessel list includes Buise and the in-service filter keeps Listed Buise and drops Retired Lough Beltra ('+s.n+')',
  s.n===vesselRecords(__ROOT).listed&&s.buise&&s.listed===true&&s.retired===false,s);

for(const q of [['Buise','MV-1425'],['9186247','MV-1426'],['Sudfall','MV-1428'],['Suedfall','MV-1428'],['Haliotis','MV-1434'],['Lough Beltra','MV-1441'],['Belgica (1884)','MV-1442'],['06BS','MV-1425'],['74IQ','MV-1439']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1425.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');const nav0=document.querySelector('.navbar-nav a, .navbar a, nav a');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},h1:document.querySelector('h1')?.textContent,home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Buise page: Listed, ICES 06BS, NLWKN, EurOcean, Home first, external links noopener',
  s.st==='Listed'&&/06BS/.test(s.txt)&&/NLWKN/.test(s.txt)&&/EurOcean/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Buise page has no script errors',clean().length===0,clean());
await shot('buise-1280.png');

await nav('vessels/MV-1429.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Alkor 1966 page: Retired, different-hull link to the 1990 Alkor MV-0046, not Same hull',
  s.st==='Retired'&&(s.rel||[]).some(h=>/MV-0046/.test(h))&&!/Same hull/.test(s.txt),s);

await nav('vessels/MV-1441.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Lough Beltra page: Retired, link to Moses Appaqaq MV-0191',
  s.st==='Retired'&&(s.rel||[]).some(h=>/MV-0191/.test(h)),s);

await nav('vessels/MV-0108.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {txt:m.innerText,st:m.querySelector('[data-status]')?.getAttribute('data-status')}})()`);
ok('Atair IV page shows IMO 9835496 and ICES 067I',/9835496/.test(s.txt)&&/067I/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1434.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,h1:document.querySelector('h1')?.textContent}})()`);
ok('Haliotis page at 375 px: Listed, 10.16 m, Ifremer',s.st==='Listed'&&/10\.16/.test(s.txt)&&/Ifremer/.test(s.txt),s);
await shot('haliotis-375.png');

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('core_europe_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
