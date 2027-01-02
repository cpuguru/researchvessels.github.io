import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Six historical ships missing from WOCE cruise matching: MV-1567 to MV-1572.
import fs from 'node:fs';
import { start, AUDIT, waitEv, vesselRecords } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8854/';
const SHOTS=process.env.SHOTS||__OUT+'shots/woce_missing/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|tile|maplibre/i.test(e));
const J=f=>JSON.parse(fs.readFileSync(__ROOT+f,'utf8'));
const DASH=/\u2014|\u2013/;
const VES=J('data/vessels.json'),EX=J('data/vessel_extra.json').vessels,ST=J('data/vessel_status.json').vessels;
const B=Object.fromEntries(VES.map(v=>[v.id,v]));
const NEW=['MV-1567','MV-1568','MV-1569','MV-1570','MV-1571','MV-1572'];
await viewport(1280,900,false);

ok('six new ids MV-1567 to MV-1572 are present and unique',
  VES.length===vesselRecords(__ROOT).raw&&VES.length===1566
  &&NEW.every(i=>B[i])&&new Set(VES.map(v=>v.id)).size===VES.length
  &&B['MV-1566'],VES.length);

ok('Sogen Maru MV-1573 is a retired separate hull from Hakuho Maru MV-0391',
  B['MV-1573']&&B['MV-1573'].name==='Sogen Maru'&&(B['MV-1573'].former_names||[]).includes('Hakuho Maru')
  &&B['MV-1573'].cs==='JNQK'&&B['MV-1573'].ices==='49GD'&&B['MV-1573'].wod==='4700'
  &&B['MV-1573'].built==='1967'&&B['MV-1573'].status==='Retired'&&B['MV-1573'].country==='Japan'
  &&B['MV-0391'].imo==='8714700'&&B['MV-0391'].ices==='49HH'&&B['MV-0391'].cs==='JDSS'
  &&ST['MV-1573']&&ST['MV-1573'].status==='Retired'
  &&(EX['MV-1573'].relations||[]).some(r=>r.id==='MV-0391'&&r.rel==='successor')
  &&(EX['MV-0391'].relations||[]).some(r=>r.id==='MV-1573'&&r.rel==='predecessor')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1573'].relations))
  &&JSON.stringify(EX['MV-1573'].name_history).includes('Hakuho Maru')
  &&JSON.stringify(EX['MV-1573'].name_history).includes('Sogen Maru')
  &&fs.existsSync(__ROOT+'vessels/MV-1573.html')
  &&/49GD/.test(fs.readFileSync(__ROOT+'vessels/MV-1573.html','utf8'))
  &&/JNQK/.test(fs.readFileSync(__ROOT+'vessels/MV-1573.html','utf8')));

ok('Listed vs Retired overlays match directory status on the new ids',
  NEW.every(i=>ST[i]&&ST[i].status===B[i].status&&ST[i].status_date==='2027-01-01'&&ST[i].status_source===B[i].status_source)
  &&ST['MV-1570'].status==='Listed'&&B['MV-1570'].status==='Listed'&&B['MV-1570'].legacy_status==='active'
  &&NEW.filter(i=>i!=='MV-1570').every(i=>ST[i].status==='Retired'&&B[i].legacy_status==='out of service'&&B[i].status==='Retired'));

ok('Marion Dufresne (1972) MV-1567 keeps ICES 35M1 and is a different hull from MV-0605',
  B['MV-1567'].name==='Marion Dufresne (1972)'&&B['MV-1567'].imo==='7208388'&&B['MV-1567'].cs==='FNGB'
  &&B['MV-1567'].ices==='35M1'&&B['MV-1567'].wod==='4210'&&B['MV-1567'].ices!=='35MF'
  &&B['MV-0605'].imo==='9050814'&&B['MV-0605'].ices==='35MV'
  &&(EX['MV-1567'].relations||[]).some(r=>r.id==='MV-0605')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1567'].relations)));

ok('Shoyo (1972) MV-1568 stays separate from MV-0982 and has no builder spec',
  B['MV-1568'].name==='Shoyo (1972)'&&B['MV-1568'].imo==='7338614'&&B['MV-1568'].cs==='JCOD'
  &&B['MV-1568'].ices==='492S'&&B['MV-1568'].wod==='5166'&&B['MV-1568'].hull==='HL01'
  &&B['MV-0982'].imo==='9203019'&&B['MV-0982'].ices==='49U7'
  &&!(EX['MV-1568'].specs||[]).some(s=>/builder/i.test(s.label||''))
  &&(EX['MV-1568'].relations||[]).some(r=>r.id==='MV-0982')
  &&!/same hull/i.test(JSON.stringify(EX['MV-1568'].relations)));

ok('Le Noroit MV-1569 records the July 1996 transfer to the Faroe Islands',
  B['MV-1569'].name==='Le Noroit'&&B['MV-1569'].ices==='35LL'&&B['MV-1569'].cs==='FITA'
  &&(EX['MV-1569'].specs||[]).some(s=>/Faroe Islands/.test(s.value||'')&&/1996/.test(s.value||'')
    &&s.source_url==='https://irso.info/wp-content/uploads/IRSO-1996-Meeting-Minutes-FINAL.pdf#page=3'));

ok('Louis S. St-Laurent MV-1570 stays Listed with a clean Coast Guard fleet URL',
  B['MV-1570'].name==='Louis S. St-Laurent'&&B['MV-1570'].status==='Listed'
  &&B['MV-1570'].url==='https://www.canada.ca/en/canadian-coast-guard/services/fleet/fleet-database.html'
  &&ST['MV-1570'].status_url==='https://www.canada.ca/en/canadian-coast-guard/services/fleet/fleet-database.html'
  &&!/\?heavy=/.test(JSON.stringify(B['MV-1570'])+JSON.stringify(ST['MV-1570'])+JSON.stringify(EX['MV-1570'])));

ok('Endeavour MV-1571 keeps ICES 18EN and records the 2012 Ballinger Yard breakup',
  B['MV-1571'].name==='Endeavour'&&B['MV-1571'].ices==='18EN'&&B['MV-1571'].imo==='6422511'
  &&(EX['MV-1571'].specs||[]).some(s=>/Ballinger Yard/.test(s.value||'')&&/2012/.test(s.value||'')
    &&s.source_url==='https://www.forposterityssake.ca/Navy/CNAV_ENDEAVOUR.htm')
  &&!/unverified/i.test(JSON.stringify(EX['MV-1571'])+JSON.stringify(ST['MV-1571'])));

ok('Monowai MV-1572 keeps ICES 61AA and the 1974 rename years',
  B['MV-1572'].name==='Monowai'&&B['MV-1572'].ices==='61AA'&&(B['MV-1572'].former_names||[]).includes('Moana Roa')
  &&JSON.stringify(EX['MV-1572'].name_history)==JSON.stringify([{name:'Moana Roa',years:'1960-1974'},{name:'Monowai',years:'1974-1998'}]));

ok('new vessel, extra, status and test files have no em or en dash',
  !DASH.test(fs.readFileSync(__ROOT+'tests/woce_missing_vessels_test.mjs','utf8'))
  &&NEW.every(id=>!DASH.test(JSON.stringify(B[id])+JSON.stringify(EX[id])+JSON.stringify(ST[id]))));

ok('generated vessel pages exist for the 6 new ids',
  NEW.every(id=>fs.existsSync(__ROOT+'vessels/'+id+'.html'))
  &&NEW.every(id=>new RegExp('/vessels/'+id+'\\.html</loc>').test(fs.readFileSync(__ROOT+'sitemap.xml','utf8'))));

await nav('vessels.html?status=all',3000);
let s=await waitEv(t,`(()=>{const B=RV.byId();return {n:RV.vessels().length,listed:RV.isInService(B['MV-1570']),retired:RV.isInService(B['MV-1567'])}})()`);
ok('vessel list keeps Listed Louis S. St-Laurent and drops Retired Marion Dufresne 1972 from in service',
  s.listed===true&&s.retired===false,s);

for(const q of [['Marion Dufresne (1972)','MV-1567'],['Shoyo (1972)','MV-1568'],['Le Noroit','MV-1569'],['Louis S. St-Laurent','MV-1570'],['18EN','MV-1571'],['Moana Roa','MV-1572'],['7208388','MV-1567'],['Sogen Maru','MV-1573'],['49GD','MV-1573'],['JNQK','MV-1573']]){
  await nav('vessels.html?q='+encodeURIComponent(q[0])+'&status=all',2500);
  const ids=await ev(`[...document.querySelectorAll('#rows a[href*="/vessels/MV-"]')].map(a=>((a.getAttribute('href')||'').match(/MV-\\d+/)||[])[0])`);
  ok('search "'+q[0]+'" finds '+q[1],(ids||[]).includes(q[1]),ids);
}

await nav('vessels/MV-1567.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText,a:${AUDIT},home:document.querySelector('.navbar-nav a, nav .nav-link')?.textContent}})()`);
ok('Marion Dufresne 1972 page: Retired, ICES 35M1, Home first, external links noopener',
  s.st==='Retired'&&/35M1/.test(s.txt)&&/^Home/i.test(s.home||'')&&s.a.ext>0&&s.a.ext===s.a.extOk&&s.a.intBad===0,{st:s.st,home:s.home,a:s.a});
ok('Marion Dufresne 1972 page has no script errors',clean().length===0,clean());
await shot('marion-dufresne-1972-1280.png');

await nav('vessels/MV-1570.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Louis S. St-Laurent page: Listed, Canada, IMO 6705937',
  s.st==='Listed'&&/Canada/.test(s.txt)&&/6705937/.test(s.txt),s);

await nav('vessels/MV-1571.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Endeavour page: Retired, ICES 18EN, Ballinger Yard 2012',
  s.st==='Retired'&&/18EN/.test(s.txt)&&/Ballinger Yard/.test(s.txt)&&/2012/.test(s.txt),s);

await viewport(375,800,true);
await nav('vessels/MV-1572.html',4000);
s=await ev(`(()=>{const m=document.querySelector('main');return {st:m.querySelector('[data-status]')?.getAttribute('data-status'),txt:m.innerText}})()`);
ok('Monowai page at 375 px: Retired, New Zealand, Moana Roa, 1974',
  s.st==='Retired'&&/New Zealand/.test(s.txt)&&/Moana Roa/.test(s.txt)&&/1974/.test(s.txt),s);
await shot('monowai-375.png');

const fails=t.R.checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('woce_missing_vessels_test SUMMARY: '+(t.R.checks.length-fails.length)+'/'+t.R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
t.close();
process.exit(fails.length?1:0);
