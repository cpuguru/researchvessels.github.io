import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Issue 140 Russia: MV-1529 to MV-1556 based on main after #163.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8853/';
const SHOTS=process.env.SHOTS||__OUT+'shots/russia/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels;
const PHASE=J('data/review/russia.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=PHASE.new_ids;
// AIS vendor-name screening happens in the private pre-merge review.
const banned=/vesselconnect/i;
await viewport(1280,900,false);

ok('Russia review: ids MV-1529 to MV-1556, based on main after #163, not stacked',
  PHASE.as_of==='2026-12-09'&&PHASE.new_ids.length===28&&PHASE.new_id_first==='MV-1529'&&PHASE.new_id_last==='MV-1556'
  &&/based on main/i.test(PHASE.stacked_on)&&/91750e50/.test(PHASE.stacked_on)&&!/stacked on PR/i.test(PHASE.stacked_on)
  &&PHASE.counts.added===28&&PHASE.counts.listed===4&&PHASE.counts.retired===24
  &&PHASE.counts.by_country.Russia.Listed===3&&PHASE.counts.by_country.USSR.Listed===1&&PHASE.counts.by_country.USSR.Retired===24
  &&!NEW.some(id=>Number(id.split('-')[1])>=1204&&Number(id.split('-')[1])<=1423)
  &&/no stated licence/i.test(PHASE.sources.map(s=>s.licence).join(' ')));

ok('vessel file includes the 28 new ids and they do not collide with #142, Europe, Canada/AU/NZ, or Latin America/Africa',
  VES.length===vesselRecords(__ROOT).raw&&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length
  &&NEW.every(id=>{const n=Number(id.split('-')[1]);return n>=1529&&n<=1556})
  &&B['MV-1528']&&B['MV-1515']&&B['MV-1486']&&!B['MV-1249']&&!NEW.includes('MV-1557'),VES.length);

ok('Listed vs Retired overlays match directory status on the new ids',
  NEW.every(i=>['Listed','Retired'].includes(ST[i].status))
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>B[i].legacy_status==='active'&&B[i].status==='Listed')
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired')
  &&NEW.filter(i=>ST[i].status==='Listed').length===4
  &&NEW.filter(i=>ST[i].status==='Retired').length===24);

ok('Aysberg-2 MV-1529: ICES RUAA, 21 m, Russia, Listed, native English Iceberg-2',
  B['MV-1529'].ices==='RUAA'&&B['MV-1529'].len===21&&B['MV-1529'].country==='Russia'
  &&ST['MV-1529'].status==='Listed'&&B['MV-1529'].built==='1981'
  &&(EX['MV-1529'].specs||[]).some(s=>s.label==='Native name_en'&&s.value==='Iceberg-2'
    &&s.translation&&s.translation.method==='machine'&&s.translation.lang==='ru'&&s.translation.reviewed===false));
ok('Deneb MV-1530: IMO 8928715, ICES RUAD, SSC RAS, Listed, different hull from German Deneb',
  B['MV-1530'].imo==='8928715'&&B['MV-1530'].ices==='RUAD'&&B['MV-1530'].cs==='UESI'
  &&B['MV-1530'].country==='Russia'&&B['MV-1530'].len===31.85&&ST['MV-1530'].status==='Listed'
  &&B['MV-1530'].operator==='Southern Scientific Center of the Russian Academy of Sciences'
  &&B['MV-0258'].imo==='9079470'&&B['MV-0258'].ices==='06JX'
  &&(EX['MV-1530'].relations||[]).some(r=>r.id==='MV-0258')
  &&(EX['MV-0258'].relations||[]).some(r=>r.id==='MV-1530')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1530'].relations)));
ok('Sever MV-1531 keeps the published native spelling CEBEP and a machine English field',
  B['MV-1531'].name==='Sever'&&B['MV-1531'].ices==='RUSV'&&ST['MV-1531'].status==='Listed'
  &&(EX['MV-1531'].specs||[]).some(s=>s.label==='Native name'&&s.value==='CEBEP')
  &&(EX['MV-1531'].specs||[]).some(s=>s.label==='Native name_en'&&s.value==='Sever'
    &&s.translation&&s.translation.method==='machine'&&s.translation.reviewed===false));
ok('Grad MV-1532 is Listed USSR with uncertain decommission date',
  B['MV-1532'].ices==='90JB'&&B['MV-1532'].country==='USSR'&&B['MV-1532'].len===26
  &&B['MV-1532'].cs==='UFHJ'&&ST['MV-1532'].status==='Listed');
ok('Mezen (1912) MV-1543 is a different hull from Mezen MV-1344',
  B['MV-1543'].ices==='90MP'&&B['MV-1543'].country==='USSR'&&ST['MV-1543'].status==='Retired'
  &&B['MV-1344'].ices==='RUMZ'&&B['MV-1344'].imo==='7384584'
  &&(EX['MV-1543'].relations||[]).some(r=>r.id==='MV-1344')
  &&(EX['MV-1344'].relations||[]).some(r=>r.id==='MV-1543')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1543'].relations)));
ok('Professor Vize (1936) MV-1547 is a different hull from PROFESSOR VIZE MV-1415',
  B['MV-1547'].ices==='90RX'&&ST['MV-1547'].status==='Retired'&&B['MV-1547'].wod==='10385'
  &&B['MV-1415'].ices==='90VZ'&&B['MV-1415'].imo==='6707674'
  &&(EX['MV-1547'].relations||[]).some(r=>r.id==='MV-1415')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1547'].relations)));
ok('Atlantida (1968) MV-1554 is a different hull from Atlantida MV-0111',
  B['MV-1554'].imo==='7031371'&&B['MV-1554'].ices==='90LX'&&B['MV-1554'].cs==='UMRZ'
  &&ST['MV-1554'].status==='Retired'&&B['MV-0111'].imo==='8607000'&&B['MV-0111'].ices==='RUJB'
  &&(EX['MV-1554'].relations||[]).some(r=>r.id==='MV-0111')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1554'].relations)));
ok('Zarya MV-1552 keeps the Cyrillic native name and a machine English field',
  B['MV-1552'].ices==='90ZQ'&&B['MV-1552'].wod==='10014'&&ST['MV-1552'].status==='Retired'
  &&(EX['MV-1552'].specs||[]).some(s=>s.label==='Native name'&&s.value==='Заря')
  &&(EX['MV-1552'].specs||[]).some(s=>s.label==='Native name_en'&&s.value==='Zarya'
    &&s.translation&&s.translation.method==='machine'&&s.translation.lang==='ru'));
ok('Akademik Shokalskiy (1940) MV-1553 is a different hull from the 1982 FERHRI ship',
  B['MV-1553'].ices==='90TJ'&&B['MV-1553'].wod==='10309'&&B['MV-1553'].len===32
  &&ST['MV-1553'].status==='Retired'&&B['MV-0030'].imo==='8010336'
  &&(EX['MV-1553'].relations||[]).some(r=>r.id==='MV-0030')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1553'].relations)));

ok('existing fills: Karpinsky RUAK/8227238, Ocher RUP4/8326204, Ahill 90NI, Baltijas 90JM, Keldysh 90BP',
  B['MV-0017'].ices==='RUAK'&&B['MV-0017'].imo==='8227238'&&(B['MV-0017'].ices_former||[]).includes('90WG')
  &&B['MV-0017'].len===122.2&&B['MV-0017'].mmsi==='273457410'&&ST['MV-0017'].status==='Listed'
  &&B['MV-0742'].ices==='RUP4'&&B['MV-0742'].imo==='8326204'&&B['MV-0742'].cs==='UGNQ'
  &&B['MV-0742'].name==='Ocher'&&(B['MV-0742'].name_variants||[]).includes('Persey 4')
  &&ST['MV-0742'].status==='Listed'
  &&B['MV-0014'].ices==='90NI'&&ST['MV-0014'].status==='Listed'
  &&(B['MV-1422'].ices_former||[]).includes('90JM')&&B['MV-1422'].cs==='LYHU'
  &&(B['MV-0025'].ices_former||[]).includes('90BP')
  &&(B['MV-1407'].ices_former||[]).includes('RUMH')
  &&B['MV-0018'].imo==='7826312'&&B['MV-0018'].cs==='UYEV'&&(B['MV-0018'].ices_former||[]).includes('90BN')
  &&B['MV-0111'].wod==='6728'&&B['MV-0030'].wod==='6335'
  &&B['MV-1347'].mmsi==='273455310'&&B['MV-1345'].mmsi==='273416400'&&B['MV-1345'].len===68
  &&B['MV-1342'].mmsi==='273210600'&&B['MV-1344'].mmsi==='273459920'&&B['MV-1344'].len===76
  &&(B['MV-0579'].ices_former||[]).includes('90ML')&&B['MV-0579'].cs==='UQIH'&&B['MV-0579'].country==='Ukraine');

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
    if(/same hull/i.test(JSON.stringify(r)))bad.push(id+' same hull on different-hull relation');
  }
  if(!ST[id]||!ST[id].status_source||!ST[id].status_date||!URL_OK(ST[id].status_url)||(ST[id].status_basis||'').length<=40)bad.push(id+' status overlay');
  if(ST[id].status_date!=='2026-12-09')bad.push(id+' listed check date');
}
ok('every identifier, spec and source of the new profiles carries an https source URL; relations resolve; no VesselConnect',bad.length===0,bad);

ok('operator schedule links: 0 of 4 new Listed; no backfill this phase',
  PHASE.schedule_links.with_schedule===0&&PHASE.schedule_links.phase_new===0&&PHASE.schedule_links.phase_backfill===0
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>!ST[i].schedule)
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>!ST[i].schedule));

ok('held collisions stay out of the new id range',
  PHASE.held.some(h=>/Khromov/.test(h.name||''))
  &&PHASE.held.some(h=>/Shokalsky/.test(h.name||''))
  &&PHASE.held.some(h=>/Shtockman/.test(h.name||'')||/Shtokman/.test(h.name||''))
  &&PHASE.held.some(h=>/Mendeleev/.test(h.name||''))
  &&PHASE.held.some(h=>/90AV/.test(h.name||''))
  &&PHASE.held.some(h=>/Ashamba/.test(h.name||''))
  &&!NEW.some(id=>B[id].imo==='8010350'||B[id].imo==='8726325')
  &&B['MV-0844'].imo==='8010350'&&!B['MV-0844'].ices
  &&B['MV-0844'].len===71.06&&B['MV-0844'].gt==='1759'
  &&!B['MV-0265']&&B['MV-1407']&&B['MV-1407'].imo==='6806896');

ok('new review, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'data/review/russia.json','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/russia_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 28 new ids',
  NEW.every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&/\/vessels\/MV-1529\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))
  &&/\/vessels\/MV-1556\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8')));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId();return {n:RV.vessels().length,ob:!!B['MV-1529'],listed:RV.isInService(B['MV-1529']),retired:RV.isInService(B['MV-1548'])}})()`);
ok('vessel list includes Aysberg-2 and the in-service filter keeps Listed Aysberg-2 and drops Retired Georgiy Sedov',
  s.ob&&s.listed===true&&s.retired===false,s);

for(const q of [['Aysberg-2','MV-1529'],['Deneb','MV-1530'],['8928715','MV-1530'],['Georgiy Sedov','MV-1548'],['Zarya','MV-1552'],['RUAA','MV-1529'],['Mezen (1912)','MV-1543']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1529.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Aysberg-2 page: Listed, ICES RUAA, Home first, external links noopener',
  s.st==='Listed'&&/RUAA/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Aysberg-2 page has no operator schedule link',!/data-schedule/.test(fs.readFileSync(__ROOT+'vessels/MV-1529.html','utf8')));
ok('Aysberg-2 page has no script errors',clean().length===0,clean());
await shot('aysberg-1280.png');

await nav('vessels/MV-1543.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Mezen 1912 page: Retired, different-hull link to Mezen 1975, not Same hull',
  s.st==='Retired'&&(s.rel||[]).some(h=>/MV-1344/.test(h))&&!/Same hull/.test(s.txt),s);

await nav('vessels/MV-0017.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Karpinsky page: Listed, ICES RUAK, IMO 8227238',
  s.st==='Listed'&&/RUAK/.test(s.txt)&&/8227238/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1552.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Zarya page at 375 px: Retired, USSR, Cyrillic native name',s.st==='Retired'&&/USSR/.test(s.txt)&&/Заря/.test(s.txt),s);
await shot('zarya-375.png');

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('russia_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
