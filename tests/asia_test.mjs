import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Issue 140 Asia (China last): MV-1557 to MV-1566 based on main after #164.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8854/';
const SHOTS=process.env.SHOTS||__OUT+'shots/asia/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const URL_OK=u=>typeof u==='string'&&/^https:\/\/[^\s<>"]+$/.test(u);
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels;
const PHASE=J('data/review/asia.json');
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=PHASE.new_ids;
// AIS vendor-name screening happens in the private pre-merge review.
const banned=/vesselconnect/i;
await viewport(1280,900,false);

ok('Asia review: ids MV-1557 to MV-1566, based on main after #164, China last, not stacked',
  PHASE.as_of==='2026-12-09'&&PHASE.new_ids.length===10&&PHASE.new_id_first==='MV-1557'&&PHASE.new_id_last==='MV-1566'
  &&/based on main/i.test(PHASE.stacked_on)&&/5acec841/.test(PHASE.stacked_on)&&!/stacked on PR/i.test(PHASE.stacked_on)
  &&PHASE.counts.added===10&&PHASE.counts.listed===4&&PHASE.counts.retired===6
  &&PHASE.counts.by_country.Israel.Listed===2&&PHASE.counts.by_country.Japan.Listed===2
  &&PHASE.counts.by_country.Japan.Retired===5&&PHASE.counts.by_country.China.Retired===1
  &&NEW[9]==='MV-1566'&&B['MV-1566'].country==='China'
  &&!NEW.some(id=>Number(id.split('-')[1])>=1204&&Number(id.split('-')[1])<=1423)
  &&/no stated licence/i.test(PHASE.sources.map(s=>s.licence).join(' ')));

ok('vessel file includes the 10 new ids and they do not collide with #142, Europe, Canada/AU/NZ, Latin America/Africa, or Russia',
  VES.length===vesselRecords(__ROOT).raw&&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length
  &&NEW.every(id=>{const n=Number(id.split('-')[1]);return n>=1557&&n<=1566})
  &&B['MV-1556']&&B['MV-1529']&&B['MV-1515']&&B['MV-1486']&&!B['MV-1249']&&!NEW.includes('MV-1567'),VES.length);

ok('Listed vs Retired overlays match directory status on the new ids',
  NEW.every(i=>['Listed','Retired'].includes(ST[i].status))
  &&NEW.filter(i=>ST[i].status==='Listed').every(i=>B[i].legacy_status==='active'&&B[i].status==='Listed')
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>B[i].legacy_status==='out of service'&&B[i].status==='Retired')
  &&NEW.filter(i=>ST[i].status==='Listed').length===4
  &&NEW.filter(i=>ST[i].status==='Retired').length===6);

ok('Shikmona MV-1557: ICES 47SK, 27.13 m, Israel, Listed, no native-name translation',
  B['MV-1557'].name==='Shikmona'&&B['MV-1557'].ices==='47SK'&&B['MV-1557'].cs==='4XIY'
  &&B['MV-1557'].mmsi==='428000117'&&B['MV-1557'].len===27.13&&B['MV-1557'].country==='Israel'
  &&ST['MV-1557'].status==='Listed'&&B['MV-1557'].built==='1963'
  &&!(EX['MV-1557'].specs||[]).some(s=>s.label==='Native name_en'));
ok('Bat Galim MV-1558: ICES 47VF, 40 m, Israel, Listed, MMSI 428067000',
  B['MV-1558'].name==='Bat Galim'&&B['MV-1558'].ices==='47VF'&&B['MV-1558'].cs==='4XFZ'
  &&B['MV-1558'].mmsi==='428067000'&&B['MV-1558'].len===40&&B['MV-1558'].built==='1989'
  &&ST['MV-1558'].status==='Listed'&&B['MV-1558'].country==='Israel');
ok('Kaiyo Maru (1967) MV-1559 is a different hull from Kaiyo Maru 1991 and 2023',
  B['MV-1559'].imo==='6723135'&&B['MV-1559'].ices==='493M'&&B['MV-1559'].cs==='JNVF'
  &&ST['MV-1559'].status==='Retired'&&B['MV-0503'].imo==='8920012'&&B['MV-1184'].imo==='9928671'
  &&(EX['MV-1559'].relations||[]).some(r=>r.id==='MV-0503')
  &&(EX['MV-0503'].relations||[]).some(r=>r.id==='MV-1559')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1559'].relations))
  &&!/same hull/i.test(JSON.stringify(EX['MV-0503'].relations)));
ok('Oshoro Maru (1983) MV-1560 is a different hull from Oshoro Maru MV-0766',
  B['MV-1560'].imo==='8401365'&&B['MV-1560'].ices==='49OS'&&B['MV-1560'].cs==='JDVA'
  &&ST['MV-1560'].status==='Retired'&&B['MV-0766'].imo==='9699983'&&B['MV-0766'].ices==='49OX'
  &&(EX['MV-1560'].relations||[]).some(r=>r.id==='MV-0766')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1560'].relations)));
ok('Ryofu Maru (1966) MV-1561 is a different hull from the 1995 and 2024 Ryofu Maru rows',
  B['MV-1561'].imo==='6619530'&&B['MV-1561'].ices==='49RY'&&B['MV-1561'].wod==='4956'
  &&ST['MV-1561'].status==='Retired'&&B['MV-0901'].imo==='9100322'&&B['MV-0902'].imo==='9978793'
  &&(EX['MV-1561'].relations||[]).some(r=>r.id==='MV-0901')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1561'].relations)));
ok('Ushio Maru (1992) MV-1562 is a different hull from Ushio maru MV-1102',
  B['MV-1562'].imo==='9054157'&&B['MV-1562'].ices==='49UJ'&&B['MV-1562'].len===34.25
  &&ST['MV-1562'].status==='Listed'&&B['MV-1102'].imo==='9924871'&&B['MV-1102'].ices==='495F'
  &&(EX['MV-1562'].relations||[]).some(r=>r.id==='MV-1102')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1562'].relations)));
ok('Miyazaki Maru (2003) MV-1563 is a different hull from Miyazaki Maru MV-0640',
  B['MV-1563'].imo==='9293090'&&B['MV-1563'].ices==='49OZ'&&B['MV-1563'].len===44
  &&ST['MV-1563'].status==='Listed'&&B['MV-0640'].len===36&&!B['MV-0640'].ices&&!B['MV-0640'].imo
  &&(EX['MV-1563'].relations||[]).some(r=>r.id==='MV-0640')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1563'].relations)));
ok('Shinkai Maru (1997) MV-1564 is a different hull from Shinkai Maru MV-0975 and Kuroshio MV-0541',
  B['MV-1564'].imo==='9157454'&&B['MV-1564'].ices==='49S0'&&B['MV-1564'].len===57
  &&ST['MV-1564'].status==='Retired'&&B['MV-0975'].len===100.6&&B['MV-0541'].imo==='9860570'
  &&(EX['MV-1564'].relations||[]).some(r=>r.id==='MV-0975')
  &&(EX['MV-1564'].relations||[]).some(r=>r.id==='MV-0541')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1564'].relations)));
ok('Shirase (1982) MV-1565 is a different hull from Shirase MV-0978',
  B['MV-1565'].ices==='49ZS'&&B['MV-1565'].cs==='JSVY'&&B['MV-1565'].len===134
  &&ST['MV-1565'].status==='Retired'&&B['MV-0978'].ices==='49ZQ'&&B['MV-0978'].len===138
  &&(EX['MV-1565'].relations||[]).some(r=>r.id==='MV-0978')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1565'].relations)));
ok('Xiang Yang Hong 01 (1969) MV-1566 is China last and a different hull from XIANG YANG HONG 01 MV-1303',
  B['MV-1566'].name==='Xiang Yang Hong 01 (1969)'&&B['MV-1566'].ices==='76XA'&&B['MV-1566'].wod==='6151'
  &&B['MV-1566'].country==='China'&&ST['MV-1566'].status==='Retired'
  &&B['MV-1303'].imo==='9779692'&&B['MV-1303'].ices==='76WM'
  &&(EX['MV-1566'].relations||[]).some(r=>r.id==='MV-1303')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1566'].relations))
  &&!(EX['MV-1566'].specs||[]).some(s=>s.label==='Native name_en'));

ok('existing fills: Gaveshani 41GA/6400496, Baruna Jaya I 42BJ, Baruna Jaya IV 42BR, Sam Rothberg 47LE',
  B['MV-0350'].ices==='41GA'&&B['MV-0350'].imo==='6400496'&&B['MV-0350'].cs==='ATNN'&&B['MV-0350'].wod==='4396'
  &&B['MV-0350'].built==='1975'&&B['MV-0350'].len===68.3&&(B['MV-0350'].former_names||[]).includes('Hopper Barge No.2')
  &&ST['MV-0350'].status==='Retired'
  &&B['MV-0126'].ices==='42BJ'&&B['MV-0126'].imo==='8420036'&&B['MV-0126'].cs==='YEAS'
  &&B['MV-0126'].mmsi==='525015310'&&B['MV-0126'].len===60.4&&ST['MV-0126'].status==='Listed'
  &&B['MV-0129'].ices==='42BR'&&B['MV-0129'].imo==='9065998'&&B['MV-0129'].cs==='PLIQ'
  &&B['MV-0129'].len===60&&ST['MV-0129'].status==='Listed'
  &&B['MV-0914'].ices==='47LE'&&B['MV-0914'].len===15&&ST['MV-0914'].status==='Listed');

ok('Kotaka Maru 49QX is not filled onto FRA Kotaka Maru MV-1187',
  !B['MV-1187'].ices&&!B['MV-1187'].imo
  &&/49QX/.test(JSON.stringify(EX['MV-1187']))
  &&/not matched/.test(JSON.stringify(EX['MV-1187']))
  &&!NEW.some(id=>B[id].ices==='49QX'));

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
  &&NEW.filter(i=>ST[i].status==='Retired').every(i=>!ST[i].schedule)
  &&!ST['MV-0914'].schedule);

ok('held collisions stay out of the new id range',
  PHASE.held.some(h=>/Kotaka Maru 49QX/.test(h.name||''))
  &&PHASE.held.some(h=>/Kuroshio 495X/.test(h.name||''))
  &&PHASE.held.some(h=>/76X6/.test(h.name||''))
  &&PHASE.held.some(h=>/Shi Yan No\. 3/.test(h.name||''))
  &&PHASE.held.some(h=>/Xiang Yang Hong No\. 10/.test(h.name||''))
  &&PHASE.held.some(h=>/XueLong/.test(h.name||''))
  &&!NEW.some(id=>B[id].imo==='9882762')
  &&B['MV-0541'].imo==='9860570'&&!B['MV-0541'].ices
  &&!B['MV-0970']&&J('data/vessel_extra.json').aliases['MV-0970']==='MV-1302'&&B['MV-1302'].imo==='8427046');

ok('new review, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'data/review/asia.json','utf8'))
  &&!DASH.test(fs.readFileSync(__ROOT+'tests/asia_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 10 new ids',
  NEW.every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&/\/vessels\/MV-1557\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))
  &&/\/vessels\/MV-1566\.html<\/loc>/.test(fs.readFileSync(__ROOT+'sitemap.xml','utf8')));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId();return {n:RV.vessels().length,ob:!!B['MV-1557'],listed:RV.isInService(B['MV-1557']),retired:RV.isInService(B['MV-1566'])}})()`);
ok('vessel list includes Shikmona and the in-service filter keeps Listed Shikmona and drops Retired Xiang Yang Hong 01 1969',
  s.ob&&s.listed===true&&s.retired===false,s);

for(const q of [['Shikmona','MV-1557'],['Bat Galim','MV-1558'],['6723135','MV-1559'],['Xiang Yang Hong 01 (1969)','MV-1566'],['Gaveshani','MV-0350'],['47SK','MV-1557'],['Shirase (1982)','MV-1565']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1557.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Shikmona page: Listed, ICES 47SK, Home first, external links noopener',
  s.st==='Listed'&&/47SK/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Shikmona page has no operator schedule link',!/data-schedule/.test(fs.readFileSync(__ROOT+'vessels/MV-1557.html','utf8')));
ok('Shikmona page has no script errors',clean().length===0,clean());
await shot('shikmona-1280.png');

await nav('vessels/MV-1559.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,rel:[...m.querySelectorAll('a[href*="/vessels/MV-"]')].map(a=>a.getAttribute('href'))}})()`);
ok('Kaiyo Maru 1967 page: Retired, successor link to 1991 hull, not Same hull',
  s.st==='Retired'&&(s.rel||[]).some(h=>/MV-0503/.test(h))&&!/Same hull/.test(s.txt),s);

await nav('vessels/MV-0350.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Gaveshani page: Retired, ICES 41GA, IMO 6400496, built 1975 kept',
  s.st==='Retired'&&/41GA/.test(s.txt)&&/6400496/.test(s.txt)&&/1975/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1566.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Xiang Yang Hong 01 1969 page at 375 px: Retired, China, WOD 6151',s.st==='Retired'&&/China/.test(s.txt)&&/6151/.test(s.txt),s);
await shot('xyh01-1969-375.png');

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('asia_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
