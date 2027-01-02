import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Issue 140 Latin America and Africa: MV-1515 to MV-1528 based on main after #157.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8852/';
const SHOTS=process.env.SHOTS||__OUT+'shots/latin_america_africa/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels;
const PHASE=J('data/review/latin_america_africa.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=PHASE.new_ids;
// AIS vendor-name screening happens in the private pre-merge review.
const banned=/vesselconnect/i;
await viewport(1280,900,false);

ok('Latin America/Africa review: ids MV-1515 to MV-1528, based on main after #157, not stacked',
  PHASE.as_of==='2026-12-09'&&PHASE.new_ids.length===14&&PHASE.new_id_first==='MV-1515'&&PHASE.new_id_last==='MV-1528'
  &&/based on main/i.test(PHASE.stacked_on)&&/22f949d0/.test(PHASE.stacked_on)&&!/stacked on PR/i.test(PHASE.stacked_on)
  &&PHASE.counts.added===14&&PHASE.counts.listed===7&&PHASE.counts.retired===7
  &&!NEW.some(id=>Number(id.split('-')[1])>=1204&&Number(id.split('-')[1])<=1423)
  &&/no stated licence/i.test(PHASE.sources.map(s=>s.licence).join(' ')));

ok('vessel file includes the 14 new ids and they do not collide with #142, Europe, or Canada/AU/NZ',
  VES.length===vesselRecords(__ROOT).raw&&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length
  &&NEW.every(id=>{const n=Number(id.split('-')[1]);return n>=1515&&n<=1528})
  &&B['MV-1514']&&B['MV-1486']&&!B['MV-1249']&&!NEW.includes('MV-1529'),VES.length);

ok('Listed vs Retired overlays match directory status on the new ids',
  NEW.every(i=>['Listed','Retired'].includes(ST[i].status))
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>B[i].legacy_status==='active'&&B[i].status==='Listed')
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired')
  &&NEW.filter(i=>ST[i].status==='Listed').length===7
  &&NEW.filter(i=>ST[i].status==='Retired').length===7);

ok('Islandia MV-1515: ICES CVIS, 22.5 m, Cape Verde, Listed, INDP',
  B['MV-1515'].ices==='CVIS'&&B['MV-1515'].len===22.5&&B['MV-1515'].country==='Cape Verde'
  &&ST['MV-1515'].status==='Listed'&&B['MV-1515'].cs==='D4DJ');
ok('La Coryphène MV-1516 keeps the accented native name and a machine English field',
  B['MV-1516'].name==='La Coryphène'&&B['MV-1516'].country==="Côte d'Ivoire"
  &&B['MV-1516'].ices==='ICCO'&&ST['MV-1516'].status==='Listed'
  &&(EX['MV-1516'].specs||[]).some(s=>s.label==='Native name'&&s.value==='La Coryphène')
  &&(EX['MV-1516'].specs||[]).some(s=>s.label==='Native name_en'&&s.value==='La Coryphene'
    &&s.translation&&s.translation.method==='machine'&&s.translation.lang==='fr'&&s.translation.reviewed===false));
ok('Sultana MV-1517: Puerto Rico, ICES PRST, WOD 11118, 12.8 m, Listed',
  B['MV-1517'].country==='Puerto Rico'&&B['MV-1517'].ices==='PRST'&&B['MV-1517'].wod==='11118'
  &&B['MV-1517'].len===12.8&&ST['MV-1517'].status==='Listed');
ok('Sirius MV-1523 is a different hull from Brazilian Sirius MV-0991',
  B['MV-1523'].ices==='28SI'&&B['MV-1523'].country==='Ecuador'&&ST['MV-1523'].status==='Listed'
  &&B['MV-0991'].ices==='14SI'&&B['MV-0991'].country==='Brazil'
  &&(EX['MV-1523'].relations||[]).some(r=>r.id==='MV-0991')
  &&(EX['MV-0991'].relations||[]).some(r=>r.id==='MV-1523')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1523'].relations)));
ok('Aldebaran MV-1524: Uruguay, IMO 8819483, ICES 92AU, different hull from Mexican Aldebaran',
  B['MV-1524'].imo==='8819483'&&B['MV-1524'].ices==='92AU'&&B['MV-1524'].cs==='CXQR'
  &&B['MV-1524'].country==='Uruguay'&&ST['MV-1524'].status==='Listed'
  &&(EX['MV-1524'].relations||[]).some(r=>r.id==='MV-0039')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1524'].relations)));
ok('Salammbo MV-1527: Tunisia navy, ICES 88SA, 63.3 m, Listed',
  B['MV-1527'].ices==='88SA'&&B['MV-1527'].country==='Tunisia'&&B['MV-1527'].len===63.3
  &&ST['MV-1527'].status==='Listed'&&B['MV-1527'].operator==='Tunisian Navy');
ok('Ambariaka MV-1518 and Ombango MV-1526 are Retired historic hulls',
  ST['MV-1518'].status==='Retired'&&B['MV-1518'].country==='Madagascar'&&B['MV-1518'].ices==='55AM'
  &&ST['MV-1526'].status==='Retired'&&B['MV-1526'].country==='Congo'&&B['MV-1526'].ices==='RCOM'
  &&B['MV-1526'].cs==='TKFL');

ok('existing fills: El Austral 08AH/L2EF, Providencia 8003802/22PL, Holmberg 08EH, Vidal 20VD, Sea Surveyor 7813901',
  B['MV-0288'].ices==='08AH'&&B['MV-0288'].cs==='L2EF'&&B['MV-0288'].mmsi==='701006249'
  &&B['MV-0288'].name==='El Austral'&&B['MV-0288'].built==='1931'&&B['MV-0288'].len===44.3&&!B['MV-0288'].gt
  &&(B['MV-0288'].name_variants||[]).includes('Dr. Bernardo Houssay')
  &&ST['MV-0288'].status==='Listed'
  &&B['MV-0087'].imo==='8003802'&&B['MV-0087'].ices==='22PL'&&B['MV-0087'].cs==='HKLO'&&B['MV-0087'].wod==='11807'
  &&B['MV-0277'].ices==='08EH'&&B['MV-0277'].cs==='LRAQ'
  &&B['MV-1112'].ices==='20VD'&&B['MV-1112'].cs==='CCVG'&&B['MV-1112'].built==='1965'
  &&(B['MV-1112'].former_names||[]).includes('Thomas Washington')
  &&B['MV-0937'].imo==='7813901'&&B['MV-0937'].ices==='BHSS'&&B['MV-0937'].cs==='C6QL6'
  &&B['MV-0051'].ices==='32MW'&&!(B['MV-0051'].ices_former||[]).includes('14AI'));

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
  }
  if(!ST[id]||!ST[id].status_source||!ST[id].status_date||!URL_OK(ST[id].status_url)||(ST[id].status_basis||'').length<=40)bad.push(id+' status overlay');
  if(ST[id].status_date!=='2026-12-09')bad.push(id+' listed check date');
}
ok('every identifier, spec and source of the new profiles carries an https source URL; relations resolve; no VesselConnect',bad.length===0,bad);

ok('operator schedule links: 0 of 7 new Listed; no backfill this phase',
  PHASE.schedule_links.with_schedule===0&&PHASE.schedule_links.phase_new===0&&PHASE.schedule_links.phase_backfill===0
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>!ST[i].schedule)
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>!ST[i].schedule));

ok('held collisions stay out of the new id range',
  PHASE.held.some(h=>/MAR ARGENTINO/.test(h.name||''))
  &&PHASE.held.some(h=>/572N/.test(h.name||'')||/ANTARES/.test(h.name||''))
  &&PHASE.held.some(h=>/91AE/.test(h.name||'')||/Africana I/.test(h.name||''))
  &&!NEW.some(id=>B[id].imo==='9883833'||B[id].imo==='8428466')
  &&B['MV-0563']&&!B['MV-0563'].ices
  &&B['MV-0598'].imo==='9624847');

ok('new review, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'data/review/latin_america_africa.json','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/latin_america_africa_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 14 new ids',
  NEW.every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&/\/vessels\/MV-1515\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))
  &&/\/vessels\/MV-1528\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8')));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId();return {n:RV.vessels().length,ob:!!B['MV-1515'],listed:RV.isInService(B['MV-1515']),retired:RV.isInService(B['MV-1518'])}})()`);
ok('vessel list includes Islandia and the in-service filter keeps Listed Islandia and drops Retired Ambariaka',
  s.ob&&s.listed===true&&s.retired===false,s);

for(const q of [['Islandia','MV-1515'],['La Coryphène','MV-1516'],['8819483','MV-1524'],['Salammbo','MV-1527'],['Ombango','MV-1526'],['CVIS','MV-1515'],['Alejandro de Humboldt','MV-1528']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1515.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Islandia page: Listed, ICES CVIS, Home first, external links noopener',
  s.st==='Listed'&&/CVIS/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Islandia page has no operator schedule link',!/data-schedule/.test(fs.readFileSync(__ROOT+'vessels/MV-1515.html','utf8')));
ok('Islandia page has no script errors',clean().length===0,clean());
await shot('islandia-1280.png');

await nav('vessels/MV-1523.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Ecuador Sirius page: Listed, different-hull link to Brazilian Sirius, not Same hull',
  s.st==='Listed'&&(s.rel||[]).some(h=>/MV-0991/.test(h))&&!/Same hull/.test(s.txt),s);

await nav('vessels/MV-0288.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('El Austral page: Listed, ICES 08AH, different-hull link to current Atlantis, not Same hull',
  s.st==='Listed'&&/08AH/.test(s.txt)&&(s.rel||[]).some(h=>/MV-0112/.test(h))&&!/Same hull/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1516.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('La Coryphène page at 375 px: Listed, Côte d\'Ivoire, accented name',s.st==='Listed'&&/Côte d'Ivoire/.test(s.txt)&&/Coryphène/.test(s.txt),s);
await shot('coryphene-375.png');

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('latin_america_africa_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
