import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Issue 140 Phase 1B rest of Europe: MV-1443 to MV-1485 based on main / continuing from Phase 1A.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/';
const SHOTS=process.env.SHOTS||__OUT+'shots/europe_phase1b/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels;
const PHASE=J('data/review/europe_phase1b.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=PHASE.new_ids;
// AIS vendor-name screening happens in the private pre-merge review.
const banned=/vesselconnect/i;
await viewport(1280,900,false);

ok('Phase 1B review: ids MV-1443 to MV-1485, based on main after #145, EurOcean publishes no stated licence, Russia excluded',
  PHASE.as_of==='2026-12-08'&&PHASE.new_ids.length===43&&PHASE.new_id_first==='MV-1443'&&PHASE.new_id_last==='MV-1485'
  &&/based on main/i.test(PHASE.stacked_on)&&/PR #145/.test(PHASE.stacked_on)&&!/stacked on PR/i.test(PHASE.stacked_on)
  &&/EurOcean publishes no stated licence/.test(PHASE.eurocean_licence)
  &&PHASE.counts.added===43&&!NEW.some(id=>B[id]&&B[id].country==='Russia')
  &&!NEW.includes('MV-1486'));

ok('vessel file includes the 43 new ids and they do not collide with #142 or Phase 1A',
  VES.length===vesselRecords(__ROOT).raw&&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length
  &&NEW.every(id=>{const n=Number(id.split('-')[1]);return n>=1443&&n<=1485})
  &&B['MV-1442']&&B['MV-1425']&&!B['MV-1249'],VES.length);

ok('country overlay counts: DK 7 Listed / 2 Retired; NO 4 / 6; SE 4 / 2; NL 1 / 2; IT 3 / 1',
  PHASE.counts.by_country.Denmark.Listed===7&&PHASE.counts.by_country.Denmark.Retired===2
  &&PHASE.counts.by_country.Norway.Listed===4&&PHASE.counts.by_country.Norway.Retired===6
  &&PHASE.counts.by_country.Sweden.Listed===4&&PHASE.counts.by_country.Sweden.Retired===2
  &&PHASE.counts.by_country.Netherlands.Listed===1&&PHASE.counts.by_country.Netherlands.Retired===2
  &&PHASE.counts.by_country.Italy.Listed===3&&PHASE.counts.by_country.Italy.Retired===1
  &&NEW.every(i=>['Listed','Retired'].includes(ST[i].status))
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>B[i].legacy_status==='active'&&B[i].status==='Listed')
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired'));

ok('Dana 1937 MV-1443: IMO 5085897, ICES 26D3, different hull from Dana MV-0244',
  B['MV-1443'].imo==='5085897'&&B['MV-1443'].ices==='26D3'&&B['MV-1443'].country==='Denmark'
  &&B['MV-0244'].imo==='7912680'&&(EX['MV-1443'].relations||[]).some(r=>r.id==='MV-0244')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1443'].relations)));
ok('Aranda 1953 MV-1453: IMO 6604121, ICES 34A2, different hull from Aranda MV-0082',
  B['MV-1453'].imo==='6604121'&&B['MV-1453'].ices==='34A2'&&B['MV-0082'].imo==='8802076'
  &&(EX['MV-1453'].relations||[]).some(r=>r.id==='MV-0082'));
ok('Havfisken II MV-1446: ICES 26HF, 17.24 m, Listed; Havfisken MV-1447 ICES 26HI',
  B['MV-1446'].ices==='26HF'&&B['MV-1446'].len===17.24&&ST['MV-1446'].status==='Listed'
  &&B['MV-1447'].ices==='26HI'&&(EX['MV-1446'].relations||[]).some(r=>r.id==='MV-1447'));
ok('H.U. Sverdrup 1960 MV-1471: ICES 58S1 Retired, different hull from H.U. Sverdrup II MV-0386',
  B['MV-1471'].ices==='58S1'&&ST['MV-1471'].status==='Retired'
  &&B['MV-0386'].ices==='58S2'&&(EX['MV-1471'].relations||[]).some(r=>r.id==='MV-0386'));
ok('Surat Arastirma 1 MV-1485: Turkey, ICES 89YA, 28.4 m',
  B['MV-1485'].country==='Turkey'&&B['MV-1485'].ices==='89YA'&&B['MV-1485'].len===28.4);
ok('existing fills: Antonija LAAN, KBV 005 77K5, Steaua 7301, Umberto 48UD, Lamas 89LM, Harry Borthen 585Z',
  B['MV-0069'].ices==='LAAN'&&B['MV-0514'].ices==='77K5'&&B['MV-1012'].ices==='7301'
  &&B['MV-1094'].ices==='48UD'&&B['MV-0555'].ices==='89LM'&&B['MV-0395'].ices==='585Z'
  &&(B['MV-0395'].ices_former||[]).includes('58HN'));

const bad=[];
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
  if(!B[id].src)bad.push(id+' no src');
  if(banned.test(B[id].src||''))bad.push(id+' banned src');
  if(banned.test(B[id].url||''))bad.push(id+' banned url');
  for(const r of x.relations||[]){
    if(!B[r.id])bad.push(id+' relation to missing '+r.id);
    if(/same hull/i.test(JSON.stringify(r)))bad.push(id+' Same hull on a different-hull link');
  }
  if(!ST[id]||!ST[id].status_source||!ST[id].status_date||!URL_OK(ST[id].status_url)||(ST[id].status_basis||'').length<=40)bad.push(id+' status overlay');
  if(ST[id].status==='Listed'&&ST[id].status_date!=='2026-12-08')bad.push(id+' listed check date');
}
ok('every identifier, spec and source of the new profiles carries an https source URL; relations resolve; no VesselConnect',bad.length===0,bad);

const LISTED_1A=['MV-1425','MV-1426','MV-1427','MV-1428','MV-1434','MV-1435','MV-1436','MV-1437','MV-1438','MV-1439','MV-1440'];
const LISTED_1B=NEW.filter(i=>ST[i].status==='Listed');
ok('operator schedule links: 1 of 37 listed (Haliotis Ifremer HTML table); 1A backfill; no NERC or EurOcean as schedule',
  PHASE.schedule_links.with_schedule===1&&PHASE.schedule_links.phase_1a_backfill===1&&PHASE.schedule_links.phase_1b===0
  &&PHASE.schedule_links.records[0].id==='MV-1434'&&PHASE.schedule_links.records[0].format==='HTML table'
  &&ST['MV-1434'].schedule&&ST['MV-1434'].schedule.url==='https://calendrier.flotteoceanographique.fr/'
  &&ST['MV-1434'].schedule.kind==='operator'
  &&[...LISTED_1A,...LISTED_1B].filter(i=>ST[i].schedule).join()==='MV-1434'
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>!ST[i].schedule)
  &&!/nerc\.ac\.uk|eurocean\.org/.test(JSON.stringify(ST['MV-1434'].schedule)));

ok('new review, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'data/review/europe_phase1b.json','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/europe_phase1b_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 43 new ids',
  NEW.every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&/\/vessels\/MV-1443\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))
  &&/\/vessels\/MV-1485\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8')));

ok('Greenland and Russia were not added in this batch',
  PHASE.held.some(h=>/Greenland/.test(h.name||h.reason||''))
  &&NEW.every(id=>B[id].country!=='Russia'&&B[id].country!=='Greenland'));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId();return {n:RV.vessels().length,hf:!!B['MV-1446'],listed:RV.isInService(B['MV-1446']),retired:RV.isInService(B['MV-1443'])}})()`);
ok('vessel list includes Havfisken II and the in-service filter keeps Listed Havfisken II and drops Retired Dana 1937',
  s.hf&&s.listed===true&&s.retired===false,s);

for(const q of [['Havfisken II','MV-1446'],['5085897','MV-1443'],['Aranda (1953)','MV-1453'],['26HF','MV-1446'],['58S1','MV-1471'],['Surat Arastirma','MV-1485']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1446.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Havfisken II page: Listed, ICES 26HF, Home first, external links noopener',
  s.st==='Listed'&&/26HF/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Havfisken II page has no operator schedule link',!/data-schedule/.test(fs.readFileSync(__ROOT+'vessels/MV-1446.html','utf8')));
ok('Havfisken II page has no script errors',clean().length===0,clean());
await shot('havfisken-ii-1280.png');

await nav('vessels/MV-1443.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Dana 1937 page: Retired, IMO 5085897, different-hull link to Dana MV-0244, not Same hull',
  s.st==='Retired'&&/5085897/.test(s.txt)&&(s.rel||[]).some(h=>/MV-0244/.test(h))&&!/Same hull/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1485.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Surat Arastirma 1 page at 375 px: Listed, 28.4 m, Turkey',s.st==='Listed'&&/28\.4/.test(s.txt)&&/Turkey/.test(s.txt),s);
await shot('surat-375.png');

await viewport(1280,900,false);
await nav('vessels/MV-1434.html',4000);
s=await ev(`(()=>{const a=document.querySelector('[data-schedule]');return {st:document.querySelector('[data-status]')?.getAttribute('data-status'),kind:a?.getAttribute('data-schedule'),href:a?.getAttribute('href'),txt:document.querySelector('main')?.innerText}})()`);
ok('Haliotis page has operator schedule link to the Ifremer FOF calendar',
  s.st==='Listed'&&s.kind==='operator'&&s.href==='https://calendrier.flotteoceanographique.fr/'&&/see operator page/.test(s.txt||''),s);

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('europe_phase1b_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
