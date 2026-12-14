import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Issue 140 Canada, Australia and New Zealand: MV-1486 to MV-1514 based on main after #154.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8851/';
const SHOTS=process.env.SHOTS||__OUT+'shots/canada_au_nz/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels;
const PHASE=J('data/review/canada_au_nz.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=PHASE.new_ids;
// AIS vendor-name screening happens in the private pre-merge review.
const banned=/vesselconnect/i;
await viewport(1280,900,false);

ok('Canada/AU/NZ review: ids MV-1486 to MV-1514, based on main after #142, not stacked',
  PHASE.as_of==='2026-12-08'&&PHASE.new_ids.length===29&&PHASE.new_id_first==='MV-1486'&&PHASE.new_id_last==='MV-1514'
  &&/based on main/i.test(PHASE.stacked_on)&&/f8e6a026/.test(PHASE.stacked_on)&&!/stacked on PR/i.test(PHASE.stacked_on)
  &&PHASE.counts.added===29&&PHASE.counts.listed===12&&PHASE.counts.retired===17
  &&!NEW.some(id=>Number(id.split('-')[1])>=1204&&Number(id.split('-')[1])<=1423));

ok('vessel file includes the 29 new ids and they do not collide with #142 or Europe 1B',
  VES.length===vesselRecords(__ROOT).raw&&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length
  &&NEW.every(id=>{const n=Number(id.split('-')[1]);return n>=1486&&n<=1514})
  &&B['MV-1485']&&B['MV-1442']&&!B['MV-1249']&&!NEW.includes('MV-1515'),VES.length);

ok('country overlay counts: Canada 10 Listed / 11 Retired; Australia 1 / 2; New Zealand 1 / 4',
  PHASE.counts.by_country.Canada.Listed===10&&PHASE.counts.by_country.Canada.Retired===11
  &&PHASE.counts.by_country.Australia.Listed===1&&PHASE.counts.by_country.Australia.Retired===2
  &&PHASE.counts.by_country['New Zealand'].Listed===1&&PHASE.counts.by_country['New Zealand'].Retired===4
  &&NEW.every(i=>['Listed','Retired'].includes(ST[i].status))
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>B[i].legacy_status==='active'&&B[i].status==='Listed')
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired'));

ok('Otter Bay MV-1486: ICES 18D3, 13.4 m, Listed, CCG',
  B['MV-1486'].ices==='18D3'&&B['MV-1486'].len===13.4&&B['MV-1486'].country==='Canada'
  &&ST['MV-1486'].status==='Listed'&&B['MV-1486'].cs==='CG3262');
ok('Hudson MV-1502: IMO 5405279, ICES 18HU, Retired, successor Naalak Nappaaluk',
  B['MV-1502'].imo==='5405279'&&B['MV-1502'].ices==='18HU'&&ST['MV-1502'].status==='Retired'
  &&(EX['MV-1502'].relations||[]).some(r=>r.id==='MV-0667'&&r.rel==='successor')
  &&(EX['MV-0667'].relations||[]).some(r=>r.id==='MV-1502'&&r.rel==='predecessor')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1502'].relations)));
ok('Calanus (1948) MV-1499 is a different hull from US and UK Calanus',
  B['MV-1499'].ices==='18DM'&&ST['MV-1499'].status==='Retired'
  &&(EX['MV-1499'].relations||[]).some(r=>r.id==='MV-0169')
  &&(EX['MV-1499'].relations||[]).some(r=>r.id==='MV-0170')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1499'].relations)));
ok('Linnaeus MV-1507: Australia, ICES 09B1, 17 m, CSIRO, Listed',
  B['MV-1507'].country==='Australia'&&B['MV-1507'].ices==='09B1'&&B['MV-1507'].len===17
  &&B['MV-1507'].operator==='CSIRO'&&ST['MV-1507'].status==='Listed');
ok('Tangaroa (1960) MV-1512: IMO 5142645, ICES 61TN, different hull from Tangaroa MV-1048',
  B['MV-1512'].imo==='5142645'&&B['MV-1512'].ices==='61TN'&&ST['MV-1512'].status==='Retired'
  &&B['MV-1048'].imo==='9011571'&&B['MV-1048'].ices==='61TG'
  &&(EX['MV-1512'].relations||[]).some(r=>r.id==='MV-1048')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1512'].relations)));
ok('existing fills: Needler 7907104/18NE, Teleost 8714346/18TL Listed, Franklin Same hull 8301797, Polar Prince 5329566',
  B['MV-0042'].imo==='7907104'&&B['MV-0042'].ices==='18NE'&&ST['MV-0042'].status==='Retired'
  &&B['MV-1054'].imo==='8714346'&&B['MV-1054'].ices==='18TL'&&ST['MV-1054'].status==='Listed'
  &&B['MV-0334'].imo==='8301797'&&B['MV-0334'].ices==='09FA'
  &&/same hull/i.test(JSON.stringify(EX['MV-0334'].relations))
  &&/same hull/i.test(JSON.stringify(EX['MV-0708'].relations))
  &&B['MV-0816'].imo==='5329566'&&B['MV-0816'].ices==='18QO'&&B['MV-0816'].built==='1986'
  &&(B['MV-0816'].ices_former||[]).includes('18HG')
  &&(B['MV-0335'].ices_former||[]).includes('18FH')&&(B['MV-0610'].ices_former||[]).includes('18M3')
  &&(B['MV-1497'].ices_former||[]).includes('18DQ')&&(B['MV-1497'].ices_former||[]).includes('18DU'));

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
  if(ST[id].status==='Listed'&&ST[id].status_date!=='2026-12-08')bad.push(id+' listed check date');
}
ok('every identifier, spec and source of the new profiles carries an https source URL; relations resolve; no VesselConnect',bad.length===0,bad);

ok('operator schedule links: 2 existing backfill (Investigator CSIRO HTML, Nuyina AAD HTML table); 0 of 12 new Listed',
  PHASE.schedule_links.with_schedule===2&&PHASE.schedule_links.phase_new===0&&PHASE.schedule_links.phase_backfill===2
  &&ST['MV-0437'].schedule&&ST['MV-0437'].schedule.url==='https://www.csiro.au/en/about/facilities-collections/MNF/Voyages-schedules/Voyage-schedules'
  &&ST['MV-0437'].schedule.kind==='operator'
  &&ST['MV-1182'].schedule&&ST['MV-1182'].schedule.url==='https://www.antarctica.gov.au/antarctic-operations/travel-and-logistics/shipping-and-air-schedules/2627/'
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>!ST[i].schedule)
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>!ST[i].schedule)
  &&!/nerc\.ac\.uk/.test(JSON.stringify(ST['MV-0437'].schedule)+JSON.stringify(ST['MV-1182'].schedule)));

ok('#142 CCG OFSV IMOs were not duplicated on MV-1486 to MV-1514',
  NEW.every(id=>!['9781839','9781841','9781853','9656163','9656151','9656149'].includes(B[id].imo))
  &&B['MV-1224']&&B['MV-1224'].imo==='9781839'
  &&[...PHASE.held,...PHASE.skips].some(h=>/Sir John Franklin/.test(h.name||''))
  &&PHASE.held.some(h=>/Manawanui/.test(h.name||''))
  &&PHASE.held.some(h=>/HMAS Cook/.test(h.name||'')));

ok('new review, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'data/review/canada_au_nz.json','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/canada_au_nz_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 29 new ids',
  NEW.every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&/\/vessels\/MV-1486\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))
  &&/\/vessels\/MV-1514\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8')));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId();return {n:RV.vessels().length,ob:!!B['MV-1486'],listed:RV.isInService(B['MV-1486']),retired:RV.isInService(B['MV-1502'])}})()`);
ok('vessel list includes Otter Bay and the in-service filter keeps Listed Otter Bay and drops Retired Hudson',
  s.ob&&s.listed===true&&s.retired===false,s);

for(const q of [['Otter Bay','MV-1486'],['5405279','MV-1502'],['Linnaeus','MV-1507'],['Polaris II','MV-1510'],['Tangaroa (1960)','MV-1512'],['18D3','MV-1486'],['Sigma-T','MV-1488']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1486.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Otter Bay page: Listed, ICES 18D3, Home first, external links noopener',
  s.st==='Listed'&&/18D3/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Otter Bay page has no operator schedule link',!/data-schedule/.test(fs.readFileSync(__ROOT+'vessels/MV-1486.html','utf8')));
ok('Otter Bay page has no script errors',clean().length===0,clean());
await shot('otter-bay-1280.png');

await nav('vessels/MV-1502.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Hudson page: Retired, IMO 5405279, different-hull link to Naalak Nappaaluk, not Same hull',
  s.st==='Retired'&&/5405279/.test(s.txt)&&(s.rel||[]).some(h=>/MV-0667/.test(h))&&!/Same hull/.test(s.txt),s);

await nav('vessels/MV-0334.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Franklin page: Retired, IMO 8301797, Same hull link to Northern Franklin',
  s.st==='Retired'&&/8301797/.test(s.txt)&&(s.rel||[]).some(h=>/MV-0708/.test(h))&&/Same hull/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1507.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Linnaeus page at 375 px: Listed, 17 m, Australia',s.st==='Listed'&&/17/.test(s.txt)&&/Australia/.test(s.txt),s);
await shot('linnaeus-375.png');

await viewport(1280,900,false);
await nav('vessels/MV-0437.html',4000);
s=await ev(`(()=>{const a=document.querySelector('[data-schedule]');return {st:document.querySelector('[data-status]')?.getAttribute('data-status'),kind:a?.getAttribute('data-schedule'),href:a?.getAttribute('href'),txt:document.querySelector('main')?.innerText}})()`);
ok('Investigator page has operator schedule link to the CSIRO MNF voyage schedules',
  s.st==='Listed'&&s.kind==='operator'&&s.href==='https://www.csiro.au/en/about/facilities-collections/MNF/Voyages-schedules/Voyage-schedules'&&/see operator page/.test(s.txt||''),s);

await nav('vessels/MV-1182.html',4000);
s=await ev(`(()=>{const a=document.querySelector('[data-schedule]');return {st:document.querySelector('[data-status]')?.getAttribute('data-status'),kind:a?.getAttribute('data-schedule'),href:a?.getAttribute('href'),txt:document.querySelector('main')?.innerText}})()`);
ok('Nuyina page has operator schedule link to the AAD 2026-27 shipping schedule',
  s.st==='Active'&&s.kind==='operator'&&s.href==='https://www.antarctica.gov.au/antarctic-operations/travel-and-logistics/shipping-and-air-schedules/2627/'&&/see operator page/.test(s.txt||''),s);

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('canada_au_nz_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
