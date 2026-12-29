// Compiled cruise and van schedules: importers, year shards, schedule.html, change detection.
import {execFileSync, spawnSync} from 'node:child_process';
import {readdirSync, readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8831/';
const SHOTS=process.env.SHOTS||fileURLToPath(new URL('out/shots/',import.meta.url));
const DASH=/\u2014|\u2013/;
const PHONE=/(?:\+?1[\s.-]*)?(?:\(?\d{3}\)?[\s.-]*)\d{3}[\s.-]*\d{4}/;

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport,sleep,waitEv,send,T}=t;

function runPy(args){
  try{return {code:0,out:execFileSync('python3',args,{encoding:'utf8',cwd:root})};}
  catch(e){return {code:e.status==null?1:e.status,out:(e.stdout||'')+(e.stderr||'')};}
}

const lib=runPy([root+'tools/schedules_lib.py']);
ok('schedules_lib self-test passes',lib.code===0&&/self-test ok/.test(lib.out)&&/SELF-TEST OK/.test(lib.out)
  &&/ok diff added/.test(lib.out)&&/ok future not deleted/.test(lib.out)&&/ok cheap match/.test(lib.out)
  &&/ok mfp nested in-port dates/.test(lib.out)
  &&/ok assigned FlexLocation wins over requested ships/.test(lib.out)
  &&/ok untitled in-port science day is skipped/.test(lib.out)
  &&/ok qualified unmatched token rewrites to the matched vessel id/.test(lib.out),lib.out.slice(-800));
ok('MFP check reports stored id rewrites as changes',
    /ok check reports stored Rachel Carson id rewrites even when the rematched diff is empty/.test(
    runPy([root+'tools/import_schedule_mfp.py','--self-test']).out
  ));
ok('MFP stored untitled in-port science day is removed without cancellation',
    /ok stored future untitled in-port science day is removed and not revived as cancelled/.test(
    runPy([root+'tools/import_schedule_mfp.py','--self-test']).out
  ));
ok('international MFP reconciles a refreshed voyage and still retains a missing planned row',
    /ok status or text change keeps the stored voyage id/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok truly missing planned row is still retained/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok ambiguous voyage match stays unreconciled/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok end date shift with overlap keeps the stored voyage id/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok start date shift with overlap keeps the stored voyage id/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok both dates shifted with overlap keeps the stored voyage id/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok ambiguous overlapping candidates stay unreconciled/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok same title on a different vessel is not matched/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok null asset.id rows are not crossed across unmatched names/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok untitled companion follows a reconciled titled voyage/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    )&&/ok untitled row of a replaced cruise stays unreconciled/.test(
      runPy([root+'tools/import_schedule_mfp_intl.py','--self-test']).out
    ));

for(const script of ['import_schedule_r2r.py','import_schedule_datacite.py','import_schedule_mfp.py','import_schedule_wcvp.py','import_schedule_ecvp.py','import_schedule_mfp_intl.py','import_schedule_bsh_ifremer.py','check_schedules.py','build_schedules.py']){
  const r=runPy([root+'tools/'+script,'--self-test']);
  ok(script+' --self-test passes',r.code===0&&/SELF-TEST OK/.test(r.out),r.out.slice(-400));
}

const indexRaw=readFileSync(root+'data/schedules.json','utf8');
const index=JSON.parse(indexRaw);
const jsRaw=readFileSync(root+'data/schedules.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'schedules.js'});
ok('schedules.js twin matches schedules.json',JSON.stringify(sandbox.window.RV_SCHEDULES)===JSON.stringify(index));
ok('schema is rv-schedules/0.1-draft',index.schema==='rv-schedules/0.1-draft');
ok('index stores preview_as_of for next/recent',/^\d{4}-\d{2}-\d{2}$/.test(index.preview_as_of||''));
ok('index years include by_asset_type counts so the year menu does not load shards',
  index.years.length>0&&index.years.every(y=>y.year&&y.by_asset_type&&typeof y.by_asset_type==='object'));
ok('compilation is CC BY 4.0 and R2R ingest is not called CC0',index.license==='CC BY 4.0'&&/do not treat that ingest as CC0/i.test(index.note)&&!/CC0/.test(JSON.stringify(index.sources)));
ok('placeholders documented and empty',index.placeholders.ais_link&&index.placeholders.visibility&&index.placeholders.booking
  &&index.asset_types.join()==='ship,platform,van,equipment,aircraft'
  &&(index.counts.by_asset_type.equipment||0)===0&&(index.counts.by_asset_type.aircraft||0)===0);
ok('index and schema have no em or en dash',!DASH.test(indexRaw)&&!DASH.test(readFileSync(root+'data/schema/Schedules_2026-12.md','utf8')));

const years=index.years.map(y=>y.year);
ok('year shards exist as json and js twins',years.length>0&&years.every(y=>{
  const j=root+'data/schedules/'+y+'.json';
  const s=root+'data/schedules/'+y+'.js';
  if(!existsSync(j)||!existsSync(s))return false;
  const doc=JSON.parse(readFileSync(j,'utf8'));
  const box={window:{}};
  vm.runInNewContext(readFileSync(s,'utf8'),box,{filename:y+'.js'});
  return doc.year===y&&doc.schema===index.schema&&JSON.stringify(box.window['RV_SCHEDULES_Y'+y])===JSON.stringify(doc)&&!DASH.test(JSON.stringify(doc.entries).slice(0,50000));
}),years.slice(0,8));

const r2r=JSON.parse(readFileSync(root+'data/sources/schedules/r2r_entries.json','utf8'));
const mfp=JSON.parse(readFileSync(root+'data/sources/schedules/mfp_entries.json','utf8'));
const wcvp=JSON.parse(readFileSync(root+'data/sources/schedules/wcvp_entries.json','utf8'));
const ecvp=JSON.parse(readFileSync(root+'data/sources/schedules/ecvp_entries.json','utf8'));
ok('R2R staging has cruise ids and no name-only match notes as guesses',r2r.entries.length>1000&&r2r.entries.every(e=>e.id&&e.id.startsWith('r2r:'))&&(r2r.license_note||'').includes('license not stated'));
const datacite=JSON.parse(readFileSync(root+'data/sources/schedules/datacite_entries.json','utf8'));
const dcIds=new Set(datacite.entries.map(e=>e.r2r_cruise_id));
const dcDois=new Set(datacite.entries.map(e=>(e.source&&e.source.url)||''));
ok('DataCite backfill has the 53 cruises and the R2R license note',
  datacite.entries.length===53&&datacite.license_note==='license not stated by R2R; source credited'
  &&datacite.label==='R2R DataCite record'&&datacite.entries.every(e=>e.id&&e.id.startsWith('datacite:10.7284/')
    &&e.source&&e.source.url==='https://doi.org/'+e.id.slice('datacite:'.length)&&e.source.type==='datacite'
    &&e.license_note===datacite.license_note&&e.r2r_cruise_id&&!e.ports&&!e.chief_scientist&&!e.funding&&!e.institution_id&&!e.pi));
const dupReason=Object.fromEntries((datacite.skipped||[]).filter(row=>row.cruise_id).map(row=>[row.cruise_id,row.reason]));
ok('DataCite keeps PE25-28, excludes PE26-00, and omits Sikuliaq P periods',
  !dcIds.has('PE26-00')&&dcIds.has('PE25-28')&&![...dcIds].some(id=>/^SKQ\d+P$/.test(id))
  &&dupReason['PE26-00']==='duplicate of PE25-28 (10.7284/910928): same ship, dates, ports and project leader'
  &&(datacite.skipped||[]).filter(row=>row.cruise_id&&/^SKQ\d+P$/.test(row.cruise_id)).length===9);
ok('DataCite skips six likely duplicates and keeps different-date legs',
  dupReason['TN-427']==='likely duplicate of TN427'
  &&dupReason['AR100_Pioneer']==='likely duplicate of AR100'
  &&dupReason['HRS1702']==='likely duplicate of HRS1702KB'
  &&dupReason['TN411B']==='likely duplicate of TN411'
  &&dupReason['KM2122']==='likely duplicate of KM2201'
  &&dupReason['WS19274']==='likely duplicate of WS19277'
  &&!dcIds.has('TN-427')&&!dcIds.has('AR100_Pioneer')&&dcIds.has('TN391B')&&dcIds.has('EN697'));
ok('DataCite empty titles stay empty and reviewed aliases link Rachel Carson and Townsend Cromwell',
  datacite.entries.filter(e=>e.r2r_cruise_id==='AT50-16Transit'||e.r2r_cruise_id==='PS2600').every(e=>!e.title)
  &&datacite.entries.some(e=>e.r2r_cruise_id==='A118-14'&&e.asset&&e.asset.id==='MV-0113')
  &&datacite.entries.filter(e=>e.asset&&e.asset.name_as_published==='NOAAS Townsend Cromwell').every(e=>e.asset.id==='MV-1083')
  &&datacite.entries.filter(e=>e.r2r_cruise_id==='RC0057A'||e.r2r_cruise_id==='RC0057B'||e.r2r_cruise_id==='RC0067A'||e.r2r_cruise_id==='RC0067B').every(e=>e.asset&&e.asset.id==='MV-0874')
  &&!dcDois.has('https://doi.org/10.7284/910992')&&dcDois.has('https://doi.org/10.7284/910928'));
const scheduleJs=readFileSync(root+'assets/schedule.js','utf8');
ok('schedule page labels a DataCite row and keeps the original empty-title fallback',
  !/function shownTitle/.test(scheduleJs)
  &&/entry\.title\|\|KIND_LABEL\[entry\.entry_kind\]/.test(scheduleJs)
  &&/R2R DataCite record/.test(scheduleJs)
  &&/target:'_blank'/.test(scheduleJs)
  &&/rel:'noopener'/.test(scheduleJs));
ok('static vessel cards show DataCite titles and leave untitled rows as cruise',
  readFileSync(root+'vessels/MV-0113.html','utf8').includes('14 compiled entries')
  &&readFileSync(root+'vessels/MV-0113.html','utf8').includes('Gene Flow and Species Diversity in Deep-Sea Hydothermal Vent Communities')
  &&!readFileSync(root+'vessels/MV-0215.html','utf8').includes('CB1083'));
const fkt=r2r.entries.filter(e=>e.asset&&e.asset.name_as_published==='Falkor (too)');
ok('Falkor (too) R2R rows are on MV-0312',fkt.length===38&&fkt.every(e=>e.asset.id==='MV-0312'&&/^r2r:FKt/.test(e.id)));
const fk=r2r.entries.filter(e=>e.asset&&e.asset.id==='MV-0311');
ok('original Falkor R2R rows stay on MV-0311',fk.length===103&&fk.every(e=>e.asset.name_as_published==='Falkor'));
ok('compiled Falkor (too) schedule is MV-0312',index.ships['MV-0312']&&index.ships['MV-0312'].n===38);
ok('compiled original Falkor schedule is 101 rows',index.ships['MV-0311']&&index.ships['MV-0311'].n===101);
ok('MFP unmatched names keep asset.id null', (mfp.unmatched||[]).length>=1&&mfp.entries.filter(e=>!(e.asset&&e.asset.id)).every(e=>e.asset&&e.asset.name_as_published));
const atlMfp=mfp.entries.filter(e=>e.asset&&e.asset.name_as_published==='RV Atlantis');
ok('UNOLS Atlantis MFP rows stay on MV-0112',atlMfp.length>=1&&atlMfp.every(e=>e.asset.id==='MV-0112'));
const aeMfp=mfp.entries.filter(e=>e.asset&&/atlantic explorer/i.test(e.asset.name_as_published||''));
ok('UNOLS Atlantic Explorer MFP rows stay on MV-0110',aeMfp.length>=1&&aeMfp.every(e=>e.asset.id==='MV-0110'));
const usAliases=JSON.parse(readFileSync(root+'data/sources/schedules/mfp_us_aliases.json','utf8'));
ok('US MFP aliases are confirmed Atlantis, Atlantic Explorer, and UW Rachel Carson mappings',
  usAliases.ships.some(s=>s.id==='MV-0112'&&/9105798/.test(s.note||'')&&/WHOI/.test(s.note||''))
  &&usAliases.ships.some(s=>s.id==='MV-0110'&&/8120014/.test(s.note||'')&&/Bermuda Biological/.test(s.note||''))
  &&usAliases.ships.some(s=>s.id==='MV-0874'&&/9261463/.test(s.note||'')&&/University of Washington/.test(s.note||'')&&/MBARI/.test(s.note||'')&&/MV-0873/.test(s.note||'')&&/Checked 2026-12-25/.test(s.note||''))
  &&!usAliases.ships.some(s=>s.id==='MV-0873')
  &&!/pending/i.test(JSON.stringify(usAliases)));
const y2027=JSON.parse(readFileSync(root+'data/schedules/2027.json','utf8'));
const outreach=mfp.entries.find(e=>e.id==='mfp:unols:7788');
const cancelledTransit=mfp.entries.find(e=>e.id==='mfp:unols:7500');
const compiledCancelledTransit=y2027.entries.find(e=>e.id==='mfp:unols:7500');
ok('cancelled Thompson transit stays separate from the Outreach replacement',
  outreach&&outreach.status==='planned'&&!outreach.status_basis
  &&cancelledTransit&&cancelledTransit.status==='cancelled'&&cancelledTransit.status_basis
  &&compiledCancelledTransit&&compiledCancelledTransit.status==='cancelled'&&compiledCancelledTransit.status_basis);
ok('non-cruise MFP ids include the vessel so a date is not reused across ships',
  mfp.entries.filter(e=>e.entry_kind&&e.entry_kind!=='cruise'&&/^mfp:[^:]+:\d{4}-\d{2}-\d{2}$/.test(e.id)).length===0
  &&mfp.entries.some(e=>/^mfp:unols:\d{4}-\d{2}-\d{2}:MV-[0-9]+:/.test(e.id)));
const y2026=JSON.parse(readFileSync(root+'data/schedules/2026.json','utf8'));
ok('withdrawn Sally Ride Calibrations is not published as a cancelled MFP row',
  !y2026.entries.some(e=>e.id==='mfp:unols:6358'));
const staging4720=mfp.entries.find(e=>e.id==='mfp:unols:4720');
ok('MFP 4720 Endeavour EXTEND is staged on UW Rachel Carson',
  staging4720&&staging4720.asset&&staging4720.asset.id==='MV-0874'
  &&staging4720.asset.name_as_published==='RV Rachel Carson'
  &&!y2026.entries.some(e=>e.id==='mfp:unols:4720'&&e.asset&&e.asset.id==='MV-1043'));
ok('2027 UW Rachel Carson rows match MV-0874 and keep the rematched ids',
  y2027.entries.filter(e=>e.asset&&/rachel carson/i.test(e.asset.name_as_published||'')).every(e=>e.asset.id==='MV-0874')
  &&y2027.entries.filter(e=>e.asset&&e.asset.id==='MV-0874').length>=7
  &&!y2027.entries.some(e=>/rachel-carson/.test(e.id||''))
  &&!y2027.entries.some(e=>e.status==='cancelled'&&(/rachel-carson/.test(e.id||'')||(e.asset&&e.asset.id==='MV-0874'&&/rachel-carson/.test(e.id||''))))
  &&!mfp.entries.some(e=>/rachel-carson/.test(e.id||'')));
ok('untitled Savannah in-port science day on 2026-11-13 is excluded',
  !mfp.entries.some(e=>e.asset&&e.asset.id==='MV-0923'&&String(e.start||'').startsWith('2026-11-13'))
  &&!y2026.entries.some(e=>e.asset&&e.asset.id==='MV-0923'&&String(e.start||'').startsWith('2026-11-13')&&e.entry_kind==='cruise'&&!e.title));
const iconic=mfp.entries.find(e=>e.id==='mfp:unols:4261');
const aeShipyard=y2026.entries.find(e=>e.id==='mfp:unols:2026-07-20:MV-0110:shipyard');
ok('Atlantic Explorer ICONIC cruise keeps St. George raw without a Charleston port id',
  iconic&&iconic.entry_kind==='cruise'
  &&iconic.asset&&iconic.asset.id==='MV-0110'
  &&/St\.?\s*George/i.test(iconic.ports&&iconic.ports.depart&&iconic.ports.depart.raw||'')
  &&iconic.ports.depart.id==null
  &&/St\.?\s*George/i.test(iconic.ports.arrive&&iconic.ports.arrive.raw||'')
  &&iconic.ports.arrive.id==null
  &&!y2026.entries.some(e=>e.asset&&e.asset.id==='MV-0110'&&e.entry_kind==='cruise'
    &&((e.ports&&e.ports.depart&&e.ports.depart.id==='8500')||(e.ports&&e.ports.arrive&&e.ports.arrive.id==='8500'))));
ok('Atlantic Explorer Charleston shipyard stays its own row',
  aeShipyard&&aeShipyard.entry_kind==='shipyard'
  &&aeShipyard.ports&&aeShipyard.ports.depart&&aeShipyard.ports.depart.id==='8500');
ok('WCVP has van entries and no phone numbers',wcvp.entries.length>0&&wcvp.entries.every(e=>e.asset&&e.asset.type==='van')&&!PHONE.test(JSON.stringify(wcvp.entries)));
ok('ECVP invents no entries and records a TODO',(ecvp.entries||[]).length===0&&/Gantt/.test(ecvp.todo||'')&&Array.isArray(ecvp.pdfs));

const review=JSON.parse(readFileSync(root+'data/review/schedule_unmatched.json','utf8'));
ok('unmatched review lists names without guessing',review.unmatched.length>=1&&review.unmatched.every(u=>u.name_as_published&&u.reason)&&readFileSync(root+'data/review/README.md','utf8').includes('schedule_unmatched.json'));

const state=JSON.parse(readFileSync(root+'data/sources/schedule_state.json','utf8'));
ok('state file stores sha256 per source',state.schema==='rv-schedule-state/1'&&state.sources.r2r_cruise_index.sha256&&state.sources.wcvp.sha256&&state.sources.ecvp.pdfs[0].pdf_moddate);

const html=readFileSync(root+'schedule.html','utf8');
const js=readFileSync(root+'assets/schedule.js','utf8');
ok('schedule page uses Bootstrap 5.3 CDN and RV.h, not innerHTML with data',/bootstrap@5\.3\./.test(html)&&/assets\/schedule\.js/.test(html)&&/const h=window\.RV&&RV\.h/.test(js)&&!/innerHTML\s*=/.test(js)&&!DASH.test(html)&&!DASH.test(js));
ok('results table headings are real buttons with data-sort and aria-sort',
  /KIND_UI=/.test(js)&&/type:'button'/.test(js)
  &&/'data-sort':key/.test(js)&&/'aria-sort':aria/.test(js)&&/cmpEmptyLast/.test(js));
ok('style.css marks the active sort direction on th[aria-sort]',
  /th\[aria-sort="ascending"\]/.test(readFileSync(root+'assets/style.css','utf8'))
  &&/th\[aria-sort="descending"\]/.test(readFileSync(root+'assets/style.css','utf8')));
ok('year default uses the browser calendar year, not a hard-coded year or UTC-only year',
  /new Date\(\)\.getFullYear\(\)/.test(js)&&!/getUTCFullYear/.test(js)&&!/year.*2026|2026.*default/.test(js));
ok('ship id filter does not require the free-text blob to match',/if\(state\.q&&!state\.ship\)/.test(js));
ok('empty asset types are hidden from tabs',/visibleTypes\(\)\{return TYPE_ORDER\.filter\(t=>\(byType\(\)\[t\]\|\|0\)>0\)/.test(js)
  &&/nav nav-tabs/.test(html)&&/id="sched-tabs"/.test(html)&&/data-kind/.test(js));
ok('index has a vans map so van deep links do not load shards for years',
  index.vans&&index.vans['r-5']&&Array.isArray(index.vans['r-5'].years)&&index.vans['r-5'].name
  &&index.counts.vans===Object.keys(index.vans).length);
ok('sitemap lists schedule.html',readFileSync(root+'sitemap.xml','utf8').includes('https://researchvessels.org/schedule.html'));
ok('nav lists Schedules after Ship map and Cruise schedules under For scientists',/\[.map\.html.,.Ship map.\],\s*\[.schedule\.html.,.Schedules.\]/.test(readFileSync(root+'assets/app.js','utf8'))&&/ship-time\.html','Get ship time'\],\['schedule\.html','Cruise schedules'/.test(readFileSync(root+'assets/app.js','utf8'))&&!/vans\.html','Lab vans'\],\['schedule\.html'/.test(readFileSync(root+'assets/app.js','utf8')));
ok('DATA_LICENSE does not call the R2R schedule ingest CC0',/Do not treat this ingest as CC0/.test(readFileSync(root+'DATA_LICENSE.md','utf8')));
ok('vans.html links to the van tab and does not say calendar',/schedule\.html\?kind=van/.test(readFileSync(root+'vans.html','utf8'))&&!/calendar/i.test(readFileSync(root+'vans.html','utf8')));
ok('vessel.html renders a Schedule section with RV.h and kind=ship',/id="rv-schedule"/.test(readFileSync(root+'vessel.html','utf8'))&&/renderSchedule/.test(readFileSync(root+'vessel.html','utf8'))
  &&/schedule\.html\?kind=ship&ship=/.test(readFileSync(root+'vessel.html','utf8')));
ok('international shards stay out of the initial HTML and the checkbox defaults on',
  existsSync(root+'data/schedules/intl/index.json')&&existsSync(root+'data/review/schedules_intl_translations.md')
  &&/id="sched-intl"[^>]*checked/.test(html)&&/data\/schedules\/intl\//.test(js)&&!/src="data\/schedules\/intl/.test(html)
  &&/RV_SCHEDULES_INTL/.test(js)&&/p\.has\('intl'\)\?p\.get\('intl'\)==='1':true/.test(js)
  &&/else p\.set\('intl','0'\)/.test(js));
ok('generated vessel pages link to the Ships tab',
  /schedule\.html\?kind=ship&ship=/.test(readFileSync(root+'tools/build_vessel_pages.py','utf8'))
  &&/schedule\.html\?kind=ship&amp;ship=MV-0423/.test(readFileSync(root+'vessels/MV-0423.html','utf8')));
ok('wrapper is stdlib and mentions Windows',/subprocess/.test(readFileSync(root+'tools/check_schedules.py','utf8'))&&/Windows/.test(readFileSync(root+'tools/check_schedules.py','utf8'))&&!/import requests/.test(readFileSync(root+'tools/check_schedules.py','utf8')));

function loadJsonDir(rel){
  const dir=root+rel;
  const out=[];
  for(const name of readdirSync(dir)){
    if(!/^[0-9]{4}\.json$/.test(name))continue;
    const doc=JSON.parse(readFileSync(dir+name,'utf8'));
    for(const e of doc.entries||[])out.push(e);
  }
  return out;
}
function day10(v){return String(v||'').slice(0,10);}
function rangesOverlap(a,b){
  const a0=day10(a.start),a1=day10(a.end)||a0,b0=day10(b.start),b1=day10(b.end)||b0;
  if(!a0||!b0)return false;
  return a0<=b1&&b0<=a1;
}
const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const vesselIds=new Set(vessels.filter(v=>v&&v.id).map(v=>v.id));
const intlRows=loadJsonDir('data/schedules/intl/');
const usRows=loadJsonDir('data/schedules/');
const bshRows=intlRows.filter(e=>String(e.id||'').startsWith('bsh:')||String(e.id||'').startsWith('ifremer:'));
const mfpRows=intlRows.filter(e=>!String(e.id||'').startsWith('bsh:')&&!String(e.id||'').startsWith('ifremer:'));
function voyageDupGroups(rows, dateOnly){
  const groups=new Map();
  for(const e of rows){
    const asset=e.asset||{};
    if(!asset.id)continue;
    const start=dateOnly?String(e.start||'').slice(0,10):String(e.start||'');
    const end=dateOnly?String(e.end||'').slice(0,10):String(e.end||'');
    const key=[asset.id, start, end, e.title||'', e.entry_kind||''].join('|');
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(e.id);
  }
  return [...groups.values()].filter(ids=>ids.length>1);
}
const stagingMfp=JSON.parse(readFileSync(root+'data/sources/schedules/mfp_intl_entries.json','utf8'));
ok('international MFP staging and published rows have no duplicate voyages',
  voyageDupGroups(stagingMfp.entries||[]).length===0&&voyageDupGroups(mfpRows).length===0
  &&voyageDupGroups(stagingMfp.entries||[], true).length===0&&voyageDupGroups(mfpRows, true).length===0,
  {staging:voyageDupGroups(stagingMfp.entries||[], true).slice(0,3),published:voyageDupGroups(mfpRows, true).slice(0,3)});
const bySourceYear={};
for(const e of bshRows){
  const src=String(e.id).startsWith('bsh:')?'bsh':'ifremer';
  const year=day10(e.start).slice(0,4);
  const key=src+' '+year;
  bySourceYear[key]=(bySourceYear[key]||0)+1;
}
const wantCounts={
  'ifremer 2018':274,'ifremer 2019':280,'ifremer 2020':202,'ifremer 2021':309,'ifremer 2022':333,
  'ifremer 2023':312,'ifremer 2024':274,'ifremer 2025':260,'ifremer 2026':273,'bsh 2026':25,'bsh 2027':140
};
const intlIdxEarly=JSON.parse(readFileSync(root+'data/schedules/intl/index.json','utf8'));
const srcById=Object.fromEntries((intlIdxEarly.sources||[]).map(s=>[s.id,s]));
const badVessel=bshRows.filter(e=>!vesselIds.has((e.asset||{}).id));
const dupIds=bshRows.map(e=>e.id).filter((id,i,arr)=>arr.indexOf(id)!==i);
const byAsset=new Map();
for(const e of mfpRows.concat(usRows)){
  const id=(e.asset||{}).id;
  if(!id)continue;
  if(!byAsset.has(id))byAsset.set(id,[]);
  byAsset.get(id).push(e);
}
const overlapHits=[];
for(const e of bshRows){
  const id=(e.asset||{}).id;
  for(const other of byAsset.get(id)||[]){
    if(rangesOverlap(e,other))overlapHits.push(e.id+' '+other.id);
  }
}
function leafReviewed(tr){
  if(!tr||typeof tr!=='object')return true;
  if(tr.method)return tr.reviewed!==false;
  return Object.values(tr).some(leaf=>leaf&&leaf.reviewed===false)?false:true;
}
const unmarked=bshRows.filter(e=>{
  const hasEn=e.title_en||e.notes_en||e.purpose_en;
  if(!hasEn)return false;
  return leafReviewed(e.translation);
});
const hidden=bshRows.filter(e=>e.display===false||e.hidden_reason);
const yards=bshRows.filter(e=>e.entry_kind==='shipyard');
const bothNotes=bshRows.filter(e=>e.notes&&e.notes.includes('Theme:')&&e.notes.includes('Work:'));
ok('BSH and Ifremer row counts match the signed-off draft',
  bshRows.length===2682
  &&Object.keys(wantCounts).every(k=>bySourceYear[k]===wantCounts[k])
  &&Object.keys(bySourceYear).length===Object.keys(wantCounts).length
  &&bshRows.filter(e=>e.id.startsWith('bsh:')).length===165
  &&bshRows.filter(e=>e.id.startsWith('ifremer:')).length===2517
  &&bshRows.filter(e=>e.confidence==='spot-checked').length===20
  &&bshRows.filter(e=>e.confidence==='manual').length===0
  &&yards.length===115&&yards.every(e=>e.id.startsWith('ifremer:')),
  {n:bshRows.length,bySourceYear,spotChecked:bshRows.filter(e=>e.confidence==='spot-checked').length,yards:yards.length});
ok('BSH and Ifremer sources carry credit and a link',
  srcById.bsh&&srcById.bsh.credit&&srcById.bsh.url==='https://www2.bsh.de/aktdat/dod/fahrtplanung/'
  &&Array.isArray(srcById.bsh.scheduler_ids)&&srcById.bsh.scheduler_ids.includes('de.bsh')
  &&srcById.ifremer&&srcById.ifremer.credit&&srcById.ifremer.url==='https://www.flotteoceanographique.fr/La-Flotte-en-action/Calendriers'
  &&srcById.ifremer.scheduler_ids&&srcById.ifremer.scheduler_ids.includes('fr.ifremer')
  &&/Source page/.test(js)&&/src\.credit/.test(js)&&/target:'_blank'/.test(js)&&/rel:'noopener'/.test(js));
const mfpTranslated=mfpRows.filter(e=>e.translation&&e.translation.method==='machine'&&e.translation.reviewed===false&&e.translation.lang&&e.translation.lang!=='en');
const mfpEnglishOnly=mfpRows.filter(e=>!e.translation&&(e.title_en||e.purpose_en||e.kind_label_en||e.notes_en||e.project_en));
ok('machine English on BSH and Ifremer rows is marked unreviewed',
  unmarked.length===0&&bshRows.some(e=>e.notes_en)&&bshRows.some(e=>e.title_en)
  &&/unreviewed/.test(js)&&/englishLine/.test(js)&&/machineUnreviewed/.test(js)&&bothNotes.length>500, {unmarked:unmarked.length,bothNotes:bothNotes.length});
ok('MFP machine English is tagged and original English is not',
  mfpTranslated.length===250
  &&mfpRows.filter(e=>e.title_en&&e.title_en!==e.title).length===180
  &&mfpRows.filter(e=>e.purpose_en&&e.purpose_en!==e.area_text).length===212
  &&mfpRows.filter(e=>e.kind_label_en&&e.kind_label_en!==e.kind_label).length===19
  &&mfpRows.filter(e=>e.title_en&&e.title_en===e.title).length===0
  &&mfpEnglishOnly.length===0
  &&!/startsWith\('bsh:'\)/.test(js),
  {rows:mfpTranslated.length,plain:mfpEnglishOnly.length});
ok('shipyard rows stay visible and every BSH or Ifremer vessel id is in the directory',
  hidden.length===0&&badVessel.length===0&&dupIds.length===0&&overlapHits.length===0
  &&readFileSync(root+'map_classic.html','utf8').includes("row.entry_kind==='shipyard'")
  &&readFileSync(root+'data/review/schedules_bsh_ifremer_refresh.json','utf8').includes('not cancelled'),
  {hidden:hidden.length,badVessel:badVessel.slice(0,5),dupIds:dupIds.slice(0,5),overlaps:overlapHits.slice(0,5)});

const wf=existsSync(root+'.github/workflows')?readdirSync(root+'.github/workflows'):[];
ok('no CI or scheduled workflow for schedule import',wf.every(f=>!/schedule/i.test(f)));

const chk=runPy([root+'tools/build_schedules.py','--check']);
ok('build_schedules --check is no change after write',chk.code===0&&/no change/.test(chk.out),chk.out.slice(-200));

const offline=process.env.RV_SCHED_OFFLINE;
if(offline){
  const wrap=spawnSync('python3',[root+'tools/check_schedules.py','--offline',offline],{encoding:'utf8',cwd:root});
  ok('check_schedules --offline exits 0 when state matches',wrap.status===0,/no change/.test(wrap.stdout||''),(wrap.stdout||'').slice(-300));
}

await viewport(1280,900,false);
await nav('schedule.html',500);
const nowYear=String(new Date().getFullYear());
const intlIndex=JSON.parse(readFileSync(root+'data/schedules/intl/index.json','utf8'));
const usShipYear=(index.years.find(y=>y.year===nowYear)||{}).by_asset_type||{};
const intlShipYear=(intlIndex.years.find(y=>y.year===nowYear)||{}).by_asset_type||{};
const expectIntlShipRows=(usShipYear.ship||0)+(intlShipYear.ship||0);
const usShipN=index.counts.by_asset_type.ship;
const usShipTab=new RegExp(String(usShipN)+'|'+Number(usShipN).toLocaleString('en-US'));
const live=await waitEv(`(()=>{
  const tabs=[...document.querySelectorAll('#sched-tabs button[data-kind]')].map(b=>({
    kind:b.getAttribute('data-kind'),
    label:b.textContent.trim(),
    selected:b.getAttribute('aria-selected')==='true',
    active:b.classList.contains('active')
  }));
  const year=document.getElementById('sched-year');
  const rows=document.querySelectorAll('#sched-list tbody tr').length;
  const dataRows=document.querySelectorAll('#sched-list tbody tr[data-start]').length;
  const sources=document.getElementById('sched-source-list')?.textContent||'';
  const listText=document.getElementById('sched-list')?.innerText||'';
  const u=new URL(location.href);
  const checked=!!document.getElementById('sched-intl')?.checked;
  if(!checked||u.searchParams.get('intl')!=='1'||!listText.includes('English:')||dataRows<${expectIntlShipRows})throw new Error('intl default checked='+checked+' intl='+u.searchParams.get('intl')+' english='+listText.includes('English:')+' rows='+dataRows+' need='+${expectIntlShipRows});
  return {
    h1:document.querySelector('h1')?.textContent,
    tabs,
    kinds:tabs.map(t=>t.kind),
    yearN:year?year.options.length:0,
    yearVal:year?year.value:'',
    rows,
    dataRows,
    sources,
    kind:u.searchParams.get('kind'),
    intl:u.searchParams.get('intl'),
    checked,
    count:document.getElementById('sched-count')?.textContent||'',
    english:listText.includes('English:'),
    original:listText.includes('Vedlikehold')||listText.includes('Mannskapsbytte'),
    scripts:[...document.scripts].some(s=>s.src.includes('data/schedules/intl/')),
    nav:!!document.querySelector('#mainNav a.nav-link[href="schedule.html"][aria-current="page"]'),
    cruise:!!document.querySelector('#navScientistsMenu a[href="schedule.html"][aria-current="page"]')
  };
})()`);
if(live&&live.__err)throw new Error('schedule first load timed out '+JSON.stringify(live));
function expectYear(ys){
  if(ys.includes(nowYear))return nowYear;
  const up=ys.filter(y=>y>nowYear).sort()[0];
  if(up)return up;
  const past=ys.filter(y=>y<nowYear).sort();
  return past.length?past[past.length-1]:'';
}
const shipYears=years.filter(y=>{
  const rec=index.years.find(r=>r.year===y);
  return rec&&rec.by_asset_type&&rec.by_asset_type.ship;
});
const intlCount=expectIntlShipRows.toLocaleString()+' of '+expectIntlShipRows.toLocaleString()+' entries in '+nowYear;
ok('schedule page loads Ships by default, shows international cruises, and credits sources',
  live&&live.h1==='Schedules'&&live.kinds.join()==='ship,van'&&live.tabs[0].selected&&live.tabs[0].active
  &&live.tabs.every(t=>t.kind==='ship'||t.kind==='van')&&live.kind==='ship'
  &&live.yearN===shipYears.length&&live.yearVal===nowYear&&live.dataRows===expectIntlShipRows
  &&live.checked&&live.intl==='1'&&live.english&&live.original&&live.scripts
  &&live.count===intlCount
  &&/R2R|r2r|credited/i.test(live.sources)&&live.sources.includes('R2R DataCite record')&&/csiro|aims/.test(live.sources)&&live.nav&&live.cruise
  &&live.tabs.some(t=>t.kind==='ship'&&usShipTab.test(t.label.replace(/\s/g,'')))
  &&live.tabs.some(t=>t.kind==='van'&&/\b73\b/.test(t.label)),live);
await shot('schedules_desktop.png',false);

await nav('schedule.html?year=2023&q=AT50-16Transit',500);
const emptyTitle=await waitEv(`(()=>{
  const row=document.querySelector('#sched-list tr[data-id="datacite:10.7284/910558"]');
  if(!row)throw new Error('missing AT50-16Transit');
  const link=row.querySelector('a[href^="https://doi.org/"]');
  const assetLink=[...row.querySelectorAll('a')].find(a=>(a.getAttribute('href')||'').includes('MV-0112'));
  return {
    title:row.getAttribute('data-title')||'',
    text:row.innerText||'',
    href:link&&link.getAttribute('href'),
    label:link&&link.textContent,
    target:link&&link.getAttribute('target'),
    rel:link&&link.getAttribute('rel'),
    asset:assetLink&&assetLink.getAttribute('href')
  };
})()`,{timeout:20000});
ok('an empty DataCite title stays Cruise and the DOI opens in a new tab',
  emptyTitle&&emptyTitle.title==='Cruise'&&!emptyTitle.title.includes('AT50-16Transit')
  &&emptyTitle.href==='https://doi.org/10.7284/910558'&&String(emptyTitle.label||'').startsWith('R2R DataCite record')
  &&emptyTitle.target==='_blank'&&emptyTitle.rel==='noopener'
  &&emptyTitle.asset&&emptyTitle.asset.includes('MV-0112.html'),emptyTitle);

await nav('schedule.html?year=2021&q=RC0057A',500);
const unmatchedCruise=await waitEv(`(()=>{
  const row=document.querySelector('#sched-list tr[data-id="datacite:10.7284/909463"]');
  if(!row)throw new Error('missing RC0057A');
  const asset=row.querySelectorAll('td')[1];
  const ship=asset&&asset.querySelector('a');
  const link=row.querySelector('a[href^="https://doi.org/"]');
  return {
    name:asset?asset.textContent:'',
    ship:ship&&ship.getAttribute('href'),
    href:link&&link.getAttribute('href'),
    target:link&&link.getAttribute('target'),
    rel:link&&link.getAttribute('rel')
  };
})()`,{timeout:20000});
ok('RC0057A links to the UW Rachel Carson and still links its DOI',
  unmatchedCruise&&unmatchedCruise.name.includes('Rachel Carson')
  &&String(unmatchedCruise.ship||'').includes('MV-0874')
  &&unmatchedCruise.href==='https://doi.org/10.7284/909463'
  &&unmatchedCruise.target==='_blank'&&unmatchedCruise.rel==='noopener',unmatchedCruise);

await nav('schedule.html?year=2025&q=LISTEN',500);
const listen=await waitEv(`(()=>{
  const rows=[...document.querySelectorAll('#sched-list tr[data-id^="datacite:"]')];
  if(!rows.length)throw new Error('listen rows '+rows.length);
  return rows.map(row=>({
    id:row.getAttribute('data-id'),
    title:row.getAttribute('data-title')||'',
    href:(row.querySelector('a[href^="https://doi.org/"]')||{}).href||''
  }));
})()`,{timeout:20000});
const listenIds=new Set((listen||[]).map(row=>row.id));
ok('PE25-28 stays on the schedule page and PE26-00 is excluded',
  listenIds.has('datacite:10.7284/910928')&&!listenIds.has('datacite:10.7284/910992'),listen);

await nav('vessels/MV-0113.html',1500);
const atlantis2=await waitEv(`(()=>{
  const sec=document.getElementById('schedule');
  const text=sec?sec.textContent:'';
  if(!text.includes('compiled entries'))throw new Error('schedule section missing');
  return {n:/(\\d+) compiled entries/.exec(text), title:text.includes('Gene Flow and Species Diversity in Deep-Sea Hydothermal Vent Communities')};
})()`);
ok('Atlantis II vessel page lists the DataCite cruises',
  atlantis2&&atlantis2.title&&atlantis2.n&&Number(atlantis2.n[1])>=14,atlantis2);

await nav('vessel.html?id=MV-0215',2000);
const clifford=await waitEv(`(()=>{
  const sec=document.getElementById('rv-schedule');
  const text=sec?sec.textContent:'';
  if(!text.includes('compiled entries'))throw new Error('schedule section missing');
  return {text:!text.includes('CB1083')&&text.includes('cruise')&&!text.includes('undefined')};
})()`);
ok('a vessel page keeps cruise as the untitled row label',clifford&&clifford.text,clifford);
await nav('schedule.html',500);
const backToSchedules=await waitEv(`(()=>{
  const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;
  if(n<${expectIntlShipRows})throw new Error('rows '+n);
  return n;
})()`,{timeout:20000});
ok('schedule page returns to the default year before the sort checks',backToSchedules===expectIntlShipRows,backToSchedules);

const SORT_STATE=`(()=>{
  const headers=[...document.querySelectorAll('#sched-list th[scope="col"]')].map(th=>{
    const b=th.querySelector('[data-sort]');
    return {k:b&&b.getAttribute('data-sort'),label:(b?b.textContent:th.textContent).trim(),aria:th.getAttribute('aria-sort'),tag:b&&b.tagName,type:b&&b.getAttribute('type')};
  });
  const rows=[...document.querySelectorAll('#sched-list tbody tr[data-start]')].map(tr=>({
    start:tr.getAttribute('data-start')||'',
    end:tr.getAttribute('data-end')||'',
    asset:tr.getAttribute('data-asset')||'',
    title:tr.getAttribute('data-title')||'',
    source:tr.getAttribute('data-source')||''
  }));
  return {headers,rows,n:rows.length,url:location.search,year:document.getElementById('sched-year')?.value};
})()`;
const SORT_COLS=[['dates','Dates','start'],['asset','Asset','asset'],['title','Title / ports','title'],['source','Source','source']];
function empty(v){return v==null||String(v).trim()===''}
function ariaOf(s){const o={};for(const h of (s.headers||[]))o[h.k]=h.aria;return o}
function datesOrdered(rows,dir){
  const sign=dir==='desc'?-1:1;
  for(let i=1;i<rows.length;i++){
    const a=rows[i-1],b=rows[i];
    const ea=empty(a.start),eb=empty(b.start);
    if(ea||eb){if(ea&&!eb)return {ok:false,why:'empty start not last',i,a,b};continue}
    const cs=String(a.start).localeCompare(String(b.start));
    if(cs*sign>0)return {ok:false,why:'start',i,a,b};
    if(cs)continue;
    const eea=empty(a.end),eeb=empty(b.end);
    if(eea||eeb){if(eea&&!eeb)return {ok:false,why:'empty end not last',i,a,b};continue}
    const ce=String(a.end).localeCompare(String(b.end));
    if(ce*sign>0)return {ok:false,why:'end',i,a,b};
    if(ce)continue;
    if(String(a.asset).localeCompare(String(b.asset),'en',{sensitivity:'base',numeric:true})>0)return {ok:false,why:'asset tie',i,a,b};
  }
  return {ok:true,n:rows.length};
}
function textOrdered(vals,dir){
  const sign=dir==='desc'?-1:1;
  let i=0;while(i<vals.length&&!empty(vals[i]))i++;
  const filled=vals.slice(0,i),rest=vals.slice(i);
  if(!rest.every(empty))return {ok:false,why:'empty not last',at:i,sample:vals.slice(Math.max(0,i-2),i+3)};
  for(let j=1;j<filled.length;j++){
    if(String(filled[j-1]).localeCompare(String(filled[j]),'en',{sensitivity:'base',numeric:true})*sign>0)
      return {ok:false,why:'out of order',j,a:filled[j-1],b:filled[j]};
  }
  return {ok:true,n:filled.length,first:filled[0],last:filled.at(-1)};
}
async function sortState(){return ev(SORT_STATE)}
async function clickSort(k,aria){
  const want=aria||'ascending';
  await ev(`document.querySelector('#sched-list button[data-sort=${JSON.stringify(k)}]').click()`);
  await waitEv(`(()=>{
    const th=[...document.querySelectorAll('#sched-list th[scope="col"]')].find(t=>{
      const b=t.querySelector('[data-sort]');
      return b&&b.getAttribute('data-sort')===${JSON.stringify(k)};
    });
    if(!th||th.getAttribute('aria-sort')!==${JSON.stringify(want)})throw new Error('sort');
    const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;
    if(!n)throw new Error('rows');
    return n;
  })()`);
  return sortState();
}
async function key(k){
  const map={Enter:{code:'Enter',key:'Enter',windowsVirtualKeyCode:13,text:'\r'},' ':{code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32}};
  const m=map[k];
  const base={key:m.key,code:m.code,windowsVirtualKeyCode:m.windowsVirtualKeyCode,nativeVirtualKeyCode:m.windowsVirtualKeyCode};
  await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...base});
  if(m.text)await send('Input.dispatchKeyEvent',{type:'char',...base,text:m.text,unmodifiedText:m.text});
  await send('Input.dispatchKeyEvent',{type:'keyUp',...base});
}

let s=await sortState();
ok('heading cells are buttons inside th with data-sort',
  s&&!s.__err&&s.n>1&&s.headers.length===4&&s.headers.every(h=>h.tag==='BUTTON'&&h.type==='button')
  &&s.headers.every((h,i)=>h.k===SORT_COLS[i][0]&&h.label===SORT_COLS[i][1]),{n:s.n,headers:s.headers,err:s.__err});
const a0=ariaOf(s);
const defDates=datesOrdered(s.rows,'asc');
ok('default sort is Dates ascending; other columns aria-sort=none; default omitted from the URL',
  a0.dates==='ascending'&&SORT_COLS.slice(1).every(c=>a0[c[0]]==='none')&&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url)&&defDates.ok,
  {aria:a0,url:s.url,defDates,sample:s.rows.slice(0,3)});

s=await clickSort('dates','descending');
const aDates=ariaOf(s);
const descDates=datesOrdered(s.rows,'desc');
ok('click Dates toggles to descending and sets aria-sort',
  aDates.dates==='descending'&&SORT_COLS.slice(1).every(c=>aDates[c[0]]==='none')&&descDates.ok
  &&new URLSearchParams(s.url).get('dir')==='desc'&&!/[?&]sort=/.test(s.url),
  {aria:aDates,url:s.url,descDates});

s=await clickSort('asset','ascending');
const aAsset=ariaOf(s);
const assetAsc=textOrdered(s.rows.map(r=>r.asset),'asc');
ok('click Asset sorts ascending, sets aria-sort, and puts sort=asset in the URL',
  aAsset.asset==='ascending'&&SORT_COLS.every(c=>c[0]==='asset'||aAsset[c[0]]==='none')&&assetAsc.ok
  &&new URLSearchParams(s.url).get('sort')==='asset'&&!/[?&]dir=/.test(s.url),
  {aria:aAsset,url:s.url,assetAsc,sample:s.rows.slice(0,4).map(r=>r.asset)});
s=await clickSort('asset','descending');
const aAssetD=ariaOf(s);
const assetDesc=textOrdered(s.rows.map(r=>r.asset),'desc');
ok('click Asset again reverses to descending',
  aAssetD.asset==='descending'&&assetDesc.ok&&new URLSearchParams(s.url).get('dir')==='desc'
  &&new URLSearchParams(s.url).get('sort')==='asset',
  {aria:aAssetD,url:s.url,assetDesc});

s=await clickSort('title','ascending');
ok('click Title / ports sorts ascending',
  ariaOf(s).title==='ascending'&&textOrdered(s.rows.map(r=>r.title),'asc').ok&&new URLSearchParams(s.url).get('sort')==='title',
  {aria:ariaOf(s),url:s.url,ord:textOrdered(s.rows.map(r=>r.title),'asc')});
s=await clickSort('source','ascending');
ok('click Source sorts ascending',
  ariaOf(s).source==='ascending'&&textOrdered(s.rows.map(r=>r.source),'asc').ok&&new URLSearchParams(s.url).get('sort')==='source',
  {aria:ariaOf(s),url:s.url,ord:textOrdered(s.rows.map(r=>r.source),'asc')});
await shot('schedules_sort_source.png',false);

await ev(`document.querySelector('#sched-list button[data-sort="asset"]').focus()`);
await sleep(80);
await key('Enter');
await waitEv(`(()=>{const a=document.querySelector('#sched-list th[aria-sort="ascending"] [data-sort]');if(!a||a.getAttribute('data-sort')!=='asset')throw new Error('not asset');return true})()`);
s=await sortState();
ok('keyboard Enter on Asset sorts by Asset ascending',
  ariaOf(s).asset==='ascending'&&textOrdered(s.rows.map(r=>r.asset),'asc').ok&&new URLSearchParams(s.url).get('sort')==='asset',
  {aria:ariaOf(s),url:s.url});
await ev(`document.querySelector('#sched-list button[data-sort="asset"]').focus()`);
await sleep(80);
await key(' ');
await waitEv(`(()=>{const a=document.querySelector('#sched-list th[aria-sort="descending"] [data-sort]');if(!a||a.getAttribute('data-sort')!=='asset')throw new Error('not desc');return true})()`);
s=await sortState();
ok('keyboard Space on Asset toggles to descending',
  ariaOf(s).asset==='descending'&&textOrdered(s.rows.map(r=>r.asset),'desc').ok&&new URLSearchParams(s.url).get('dir')==='desc',
  {aria:ariaOf(s),url:s.url});

const yearSwap=await ev(`(()=>{
  const y=document.getElementById('sched-year');
  const cur=y.value;
  const next=[...y.options].map(o=>o.value).find(v=>v!==cur);
  y.value=next;
  y.dispatchEvent(new Event('change',{bubbles:true}));
  return {cur,next};
})()`);
await waitEv(`(()=>{
  const y=document.getElementById('sched-year');
  const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;
  if(!${JSON.stringify(yearSwap.next)}||y.value!==${JSON.stringify(yearSwap.next)}||!n)throw new Error('year');
  return n;
})()`,{timeout:8000});
s=await sortState();
ok('changing year keeps the current sort and dir',
  yearSwap&&yearSwap.next&&s.year===yearSwap.next&&ariaOf(s).asset==='descending'
  &&new URLSearchParams(s.url).get('sort')==='asset'&&new URLSearchParams(s.url).get('dir')==='desc'
  &&textOrdered(s.rows.map(r=>r.asset),'desc').ok,
  {yearSwap,aria:ariaOf(s),url:s.url,year:s.year,n:s.n});

const tabKeep=await ev(`(()=>{
  const van=document.querySelector('#sched-tabs button[data-kind="van"]');
  if(!van)return {ok:false};
  van.click();
  return {ok:true};
})()`);
await waitEv(`(()=>{
  const u=new URL(location.href);
  if(u.searchParams.get('kind')!=='van')throw new Error('kind');
  const tab=document.querySelector('#sched-tabs button[data-kind="van"]');
  if(!tab||tab.getAttribute('aria-selected')!=='true')throw new Error('tab');
  const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;
  if(!n)throw new Error('rows');
  return n;
})()`,{timeout:8000});
s=await sortState();
ok('switching to Vans uses that tab sort and writes kind=van',
  tabKeep&&tabKeep.ok&&ariaOf(s).dates==='ascending'&&new URLSearchParams(s.url).get('kind')==='van'
  &&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url),
  {aria:ariaOf(s),url:s.url,n:s.n,headers:s.headers});
const backShips=await ev(`(()=>{
  document.querySelector('#sched-tabs button[data-kind="ship"]').click();
  return true;
})()`);
await waitEv(`(()=>{
  const u=new URL(location.href);
  if(u.searchParams.get('kind')!=='ship')throw new Error('kind');
  if(u.searchParams.get('sort')!=='asset')throw new Error('sort');
  if(u.searchParams.get('dir')!=='desc')throw new Error('dir');
  const th=document.querySelector('#sched-list th[aria-sort="descending"] [data-sort="asset"]');
  if(!th)throw new Error('aria');
  const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;
  if(!n)throw new Error('rows');
  return n;
})()`,{timeout:8000});
s=await sortState();
const intlKept=await ev(`({checked:!!document.getElementById('sched-intl')?.checked,intl:new URL(location.href).searchParams.get('intl')})`);
ok('switching back to Ships restores that tab sort and year and keeps international cruises on',
  backShips&&ariaOf(s).asset==='descending'&&s.year===yearSwap.next
  &&new URLSearchParams(s.url).get('sort')==='asset'&&new URLSearchParams(s.url).get('dir')==='desc'
  &&new URLSearchParams(s.url).get('kind')==='ship'
  &&intlKept&&intlKept.checked&&intlKept.intl==='1',
  {aria:ariaOf(s),url:s.url,year:s.year,n:s.n,intlKept});

await nav('schedule.html?sort=title&dir=desc',2500);
await waitEv(`(()=>{const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('no rows');return n})()`);
s=await sortState();
ok('?sort=title&dir=desc opens Title descending',
  ariaOf(s).title==='descending'&&textOrdered(s.rows.map(r=>r.title),'desc').ok
  &&new URLSearchParams(s.url).get('sort')==='title'&&new URLSearchParams(s.url).get('dir')==='desc',
  {aria:ariaOf(s),url:s.url});

await nav('schedule.html?sort=nope&dir=up',2500);
await waitEv(`(()=>{const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('no rows');return n})()`);
s=await sortState();
ok('unknown sort and dir values are ignored; default Dates ascending, params dropped',
  ariaOf(s).dates==='ascending'&&!/[?&]sort=/.test(s.url)&&!/[?&]dir=/.test(s.url)&&datesOrdered(s.rows,'asc').ok,
  {aria:ariaOf(s),url:s.url});

await nav('schedule.html?sort=%3Cscript%3Ealert(1)%3C/script%3E&dir=%3Cimg%3E',2500);
await waitEv(`(()=>{const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('no rows');return n})()`);
s=await sortState();
const inj=await ev(`({inj:document.querySelectorAll('main script:not([src]), main [onerror], #sched-list b').length})`);
ok('hostile sort/dir URL params are inert',
  T.errors.length===0&&inj&&inj.inj===0&&ariaOf(s).dates==='ascending'&&!/[?&]sort=/.test(s.url),
  {aria:ariaOf(s),url:s.url,inj,errors:T.errors.slice(0,3)});

function tabSnap(){
  return `(()=>{
    const tab=[...document.querySelectorAll('#sched-tabs button[data-kind]')].map(b=>({
      kind:b.getAttribute('data-kind'),
      selected:b.getAttribute('aria-selected')==='true',
      label:b.textContent.trim()
    }));
    const year=document.getElementById('sched-year');
    const headers=[...document.querySelectorAll('#sched-list th[scope="col"]')].map(th=>{
      const b=th.querySelector('[data-sort]');
      return {k:b&&b.getAttribute('data-sort'),label:(b?b.textContent:th.textContent).trim(),aria:th.getAttribute('aria-sort')};
    });
    const rows=[...document.querySelectorAll('#sched-list tbody tr[data-start]')].map(tr=>({
      id:tr.getAttribute('data-id')||'',
      start:tr.getAttribute('data-start')||'',
      end:tr.getAttribute('data-end')||'',
      asset:tr.getAttribute('data-asset')||'',
      host:tr.getAttribute('data-host')||'',
      hrefs:[...tr.querySelectorAll('a')].map(a=>a.getAttribute('href')||'')
    }));
    const u=new URL(location.href);
    return {
      tabs:tab,
      selected:(tab.find(t=>t.selected)||{}).kind,
      headers,
      rows,
      n:rows.length,
      yearOpts:[...year?year.options:[]].map(o=>o.value),
      yearVal:year?year.value:'',
      url:u.search,
      kind:u.searchParams.get('kind'),
      ship:u.searchParams.get('ship'),
      q:document.getElementById('sched-q')?.value||'',
      notListed:[...document.querySelectorAll('#sched-list tbody tr[data-start] td')].some(td=>td.textContent==='Not listed')
    };
  })()`;
}
const vanYears=years.filter(y=>{
  const rec=index.years.find(r=>r.year===y);
  return rec&&rec.by_asset_type&&rec.by_asset_type.van;
});
await nav('schedule.html?asset=van',2500);
await waitEv(`(()=>{const t=document.querySelector('#sched-tabs button[data-kind="van"][aria-selected="true"]');if(!t)throw new Error('tab');const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('rows');return n})()`);
let vans=await ev(tabSnap());
ok('?asset=van still opens the Vans tab',vans&&vans.selected==='van'&&vans.kind==='van',vans);
ok('?asset=van year menu lists only years with van entries',vans&&vans.yearOpts&&vans.yearOpts.join()===vanYears.join()&&vans.yearVal===(vanYears.includes(nowYear)?nowYear:vanYears.filter(y=>y>nowYear).sort()[0]||vanYears.filter(y=>y<nowYear).sort().pop()),vans);

await nav('schedule.html?kind=van',2500);
await waitEv(`(()=>{const t=document.querySelector('#sched-tabs button[data-kind="van"][aria-selected="true"]');if(!t)throw new Error('tab');const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('rows');return n})()`);
vans=await ev(tabSnap());
ok('?kind=van selects Vans, van columns, and van years',
  vans&&vans.selected==='van'&&vans.kind==='van'
  &&vans.headers.map(h=>h.k).join()==='asset,host,dates,source'
  &&vans.headers.map(h=>h.label).join()==='Van,Host ship,Dates,Source'
  &&vans.yearOpts.join()===vanYears.join()&&vans.yearVal===expectYear(vanYears)
  &&vans.n>0&&vans.rows.every(r=>r.asset),vans);

await nav('schedule.html?kind=van&year=2026',3000);
await waitEv(`(()=>{const y=document.getElementById('sched-year');if(!y||y.value!=='2026')throw new Error('year');const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('rows');return n})()`);
const overlap=await ev(tabSnap());
const ovRows=(overlap.rows||[]).filter(r=>r.start&&r.end);
function overlaps(a,b){return a.start<=b.end&&b.start<=a.end}
const ovPair=ovRows.find((a,i)=>ovRows.slice(i+1).some(b=>a.asset!==b.asset&&overlaps(a,b)));
ok('overlapping van entries all display on the Vans tab',
  overlap&&overlap.selected==='van'&&overlap.yearVal==='2026'&&ovRows.length>=2&&!!ovPair
  &&ovRows.some(r=>/gp-?1/i.test(r.asset))
  &&ovRows.some(r=>/gp-?2/i.test(r.asset)),
  {n:ovRows.length,pair:ovPair,sample:ovRows.slice(0,6)});
ok('van host ship links to the vessel page and a ship schedule when listed',
  overlap&&overlap.rows.some(r=>r.host&&r.hrefs.some(h=>/vessels\/MV-/.test(h))&&r.hrefs.some(h=>/kind=ship/.test(h)))
  &&(overlap.notListed||overlap.rows.some(r=>!r.host)),overlap);

await nav('schedule.html?kind=van&sort=asset&dir=desc',2500);
await waitEv(`(()=>{const a=document.querySelector('#sched-list th[aria-sort="descending"] [data-sort="asset"]');if(!a)throw new Error('sort');return true})()`);
s=await sortState();
ok('Vans tab honors ?sort= and ?dir=',
  s&&ariaOf(s).asset==='descending'&&textOrdered(s.rows.map(r=>r.asset),'desc').ok
  &&new URLSearchParams(s.url).get('kind')==='van'&&new URLSearchParams(s.url).get('sort')==='asset',
  {aria:ariaOf(s),url:s.url});

await nav('schedule.html?ship=r-5',3000);
await waitEv(`(()=>{const t=document.querySelector('#sched-tabs button[data-kind="van"][aria-selected="true"]');if(!t)throw new Error('tab');const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('rows');return n})()`);
const vanId=await ev(tabSnap());
ok('?ship=r-5 lands on Vans, prefills the van name, and limits years to that van',
  vanId&&vanId.selected==='van'&&vanId.kind==='van'&&vanId.ship==='r-5'
  &&vanId.q===(index.vans['r-5'].name)&&vanId.yearOpts.join()===index.vans['r-5'].years.join()
  &&vanId.yearVal===expectYear(index.vans['r-5'].years)
  &&vanId.rows.length>0&&vanId.rows.every(r=>r.asset===index.vans['r-5'].name||r.asset==='r-5'),vanId);

await nav('schedule.html?kind=ship',2500);
await waitEv(`(()=>{const t=document.querySelector('#sched-tabs button[data-kind="ship"][aria-selected="true"]');if(!t)throw new Error('tab');const n=document.querySelectorAll('#sched-list tbody tr[data-start]').length;if(!n)throw new Error('rows');return n})()`);
const kindShip=await ev(tabSnap());
ok('?kind=ship selects Ships and ship columns',
  kindShip&&kindShip.selected==='ship'&&kindShip.kind==='ship'
  &&kindShip.headers.map(h=>h.k).join()==='dates,asset,title,source'
  &&kindShip.yearOpts.join()===shipYears.join(),kindShip);

await nav('schedule.html?ship=MV-0112',3000);
const ship=await ev(`(()=>{
  const banner=document.getElementById('sched-ship');
  const link=[...document.querySelectorAll('#sched-list a, #sched-ship a')].some(a=>/MV-0112/.test(a.getAttribute('href')||''));
  return {hidden:banner?banner.hidden:true,text:banner?banner.textContent:'',link};
})()`);
ok('?ship=MV-0112 shows the Atlantis banner',ship&&ship.hidden===false&&/Atlantis/.test(ship.text),ship);

await nav('schedule.html?ship=MV-0423',3000);
const sharp=await ev(`(()=>{
  const q=document.getElementById('sched-q');
  const year=document.getElementById('sched-year');
  const u=new URL(location.href);
  const hrefs=[...document.querySelectorAll('#sched-list a')].map(a=>a.getAttribute('href')||'');
  const shipHrefs=hrefs.filter(h=>/MV-/.test(h));
  return {
    q:q?q.value:'',
    yearVal:year?year.value:'',
    years:[...year?year.options:[]].map(o=>o.value),
    ship:u.searchParams.get('ship'),
    qParam:u.searchParams.get('q'),
    yearParam:u.searchParams.get('year'),
    banner:document.getElementById('sched-ship')?.textContent||'',
    shipHrefs,
    otherShip:shipHrefs.some(h=>!/MV-0423/.test(h)),
    kind:u.searchParams.get('kind'),
    tab:document.querySelector('#sched-tabs button[data-kind="ship"]')?.getAttribute('aria-selected')
  };
})()`);
const sharpYears=index.ships['MV-0423'].years;
ok('?ship=MV-0423 prefills Hugh R. Sharp, keeps the ship id filter, and defaults the year from the index',
  sharp&&sharp.q==='Hugh R. Sharp'&&sharp.ship==='MV-0423'&&!sharp.qParam&&sharp.kind==='ship'&&sharp.tab==='true'
  &&sharp.years.join()===sharpYears.join()&&sharp.yearVal===expectYear(sharpYears)&&sharp.yearParam===sharp.yearVal
  &&sharp.banner.includes('Hugh R. Sharp')&&sharp.shipHrefs.length>0&&sharp.otherShip===false,sharp);

await ev(`(()=>{const q=document.getElementById('sched-q');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));})()`);
await sleep(1500);
const cleared=await ev(`(()=>{
  const u=new URL(location.href);
  const year=document.getElementById('sched-year');
  return {
    q:document.getElementById('sched-q')?.value||'',
    ship:u.searchParams.get('ship'),
    qParam:u.searchParams.get('q'),
    yearN:year?year.options.length:0,
    bannerHidden:!!document.getElementById('sched-ship')?.hidden
  };
})()`);
ok('clearing Free text drops the ship filter and restores the full year list',
  cleared&&cleared.q===''&&!cleared.ship&&!cleared.qParam&&cleared.yearN===years.length&&cleared.bannerHidden,cleared);

await nav('schedule.html?ship=MV-0423&year=2015',3000);
const override=await ev(`(()=>{
  const year=document.getElementById('sched-year');
  const u=new URL(location.href);
  return {yearVal:year?year.value:'',yearParam:u.searchParams.get('year'),ship:u.searchParams.get('ship'),q:document.getElementById('sched-q')?.value};
})()`);
ok('?year= overrides the default for a ship link',override&&override.yearVal==='2015'&&override.yearParam==='2015'&&override.ship==='MV-0423'&&override.q==='Hugh R. Sharp',override);

const noNowId=Object.keys(index.ships).find(id=>{
  const ys=index.ships[id].years||[];
  return ys.length&&!ys.includes(nowYear);
});
ok('index has a ship with no current-year entries',!!noNowId,noNowId);
if(noNowId){
  await nav('schedule.html?ship='+noNowId,3000);
  const missed=await ev(`(()=>{
    const year=document.getElementById('sched-year');
    const u=new URL(location.href);
    return {
      yearVal:year?year.value:'',
      years:[...year?year.options:[]].map(o=>o.value),
      ship:u.searchParams.get('ship'),
      q:document.getElementById('sched-q')?.value
    };
  })()`);
  const ys=index.ships[noNowId].years;
  ok('a ship with no current-year entries defaults to the next upcoming year, else the most recent past year',
    missed&&missed.ship===noNowId&&missed.years.join()===ys.join()&&missed.yearVal===expectYear(ys)&&missed.yearVal!==nowYear,missed);
}

await nav('schedule.html',500);
let intlOn=null;
for(let i=0;i<24;i++){
  intlOn=await ev(`(()=>{
    const text=document.getElementById('sched-list')?.innerText||'';
    const u=new URL(location.href);
    return {
      checked:!!document.getElementById('sched-intl')?.checked,
      intl:u.searchParams.get('intl'),
      rows:document.querySelectorAll('#sched-list tbody tr[data-start]').length,
      ships:(document.querySelector('#sched-tabs button[data-kind="ship"]')?.textContent||'').replace(/\\s+/g,' ').trim(),
      english:text.includes('English:'),
      original:text.includes('Vedlikehold')||text.includes('Mannskapsbytte')||text.includes('Kalibrering')||text.includes('Hylkymatka'),
      scripts:[...document.scripts].some(s=>s.src.includes('data/schedules/intl/'))
    };
  })()`);
  if(intlOn&&intlOn.english&&intlOn.intl==='1'&&intlOn.rows>=expectIntlShipRows)break;
  await sleep(250);
}
ok('international cruises load on first visit and show the original text with English',
  intlOn&&intlOn.checked&&intlOn.intl==='1'&&intlOn.english&&intlOn.original&&intlOn.scripts
  &&intlOn.rows===expectIntlShipRows&&usShipTab.test(intlOn.ships),intlOn);
await ev(`document.getElementById('sched-intl').click()`);
let intlOff=null;
for(let i=0;i<24;i++){
  intlOff=await ev(`(()=>{
    const text=document.getElementById('sched-list')?.innerText||'';
    const u=new URL(location.href);
    return {
      checked:!!document.getElementById('sched-intl')?.checked,
      intl:u.searchParams.get('intl'),
      rows:document.querySelectorAll('#sched-list tbody tr[data-start]').length,
      count:document.getElementById('sched-count')?.textContent||'',
      ships:(document.querySelector('#sched-tabs button[data-kind="ship"]')?.textContent||'').replace(/\\s+/g,' ').trim(),
      english:text.includes('English:'),
      crew:text.includes('Mannskapsbytte')
    };
  })()`);
  if(intlOff&&!intlOff.checked&&intlOff.intl==='0'&&!intlOff.english&&!intlOff.crew&&intlOff.rows>0)break;
  await sleep(250);
}
ok('unchecking international cruises drops those rows and records intl=0',
  intlOff&&!intlOff.checked&&intlOff.intl==='0'&&!intlOff.english&&!intlOff.crew&&intlOff.rows>0&&intlOff.rows<expectIntlShipRows&&usShipTab.test(intlOff.ships),intlOff);
await nav('schedule.html?intl=0',500);
let intlParamOff=null;
for(let i=0;i<24;i++){
  intlParamOff=await ev(`(()=>{
    const text=document.getElementById('sched-list')?.innerText||'';
    const u=new URL(location.href);
    return {
      checked:!!document.getElementById('sched-intl')?.checked,
      intl:u.searchParams.get('intl'),
      rows:document.querySelectorAll('#sched-list tbody tr[data-start]').length,
      english:text.includes('English:'),
      empty:text.includes('No entries match these filters.')
    };
  })()`);
  if(intlParamOff&&!intlParamOff.checked&&intlParamOff.intl==='0'&&intlParamOff.rows>0&&!intlParamOff.english)break;
  await sleep(250);
}
ok('intl=0 keeps international cruises off on load',
  intlParamOff&&!intlParamOff.checked&&intlParamOff.intl==='0'&&!intlParamOff.english&&!intlParamOff.empty&&intlParamOff.rows>0&&intlParamOff.rows<expectIntlShipRows,intlParamOff);
await ev(`document.getElementById('sched-intl').click()`);
let intlBack=null;
for(let i=0;i<24;i++){
  intlBack=await ev(`(()=>{
    const text=document.getElementById('sched-list')?.innerText||'';
    return {
      checked:!!document.getElementById('sched-intl')?.checked,
      intl:new URL(location.href).searchParams.get('intl'),
      rows:document.querySelectorAll('#sched-list tbody tr[data-start]').length,
      english:text.includes('English:')
    };
  })()`);
  if(intlBack&&intlBack.checked&&intlBack.intl==='1'&&intlBack.english&&intlBack.rows>=expectIntlShipRows)break;
  await sleep(250);
}
ok('checking the box again reloads international cruises',
  intlBack&&intlBack.checked&&intlBack.intl==='1'&&intlBack.english&&intlBack.rows===expectIntlShipRows,intlBack);

await nav('schedule.html?kind=ship&ship=MV-0344',3000);
const foreign=await ev(`(()=>{
  const text=document.getElementById('sched-list')?.innerText||'';
  const u=new URL(location.href);
  const ext=[...document.querySelectorAll('#sched-list a[target]')].map(a=>({t:a.target,r:a.getAttribute('rel')}));
  return {
    checked:!!document.getElementById('sched-intl')?.checked,
    intl:u.searchParams.get('intl'),
    q:document.getElementById('sched-q')?.value||'',
    english:text.includes('English:'),
    unreviewed:text.includes('(unreviewed)'),
    original:text.includes('Vedlikehold')||text.includes('overvåking')||text.includes('Kalibrering'),
    voyage:text.includes('2026-11-10')&&text.includes('2026-11-11'),
    window:text.includes('Request window:'),
    extOk:ext.length>0&&ext.every(a=>a.t==='_blank'&&a.r==='noopener')
  };
})()`);
ok('a foreign ship turns on international cruises and keeps the published title beside English',
  foreign&&foreign.checked&&foreign.intl==='1'&&foreign.q==='G. O. Sars'&&foreign.english&&foreign.unreviewed&&foreign.original&&foreign.voyage&&foreign.window&&foreign.extOk,foreign);

await nav('vessels/MV-0344.html',2000);
const foreignCard=await ev(`(()=>{
  const sec=document.getElementById('schedule');
  const text=sec?sec.textContent:'';
  const href=sec?sec.querySelector('a')?.getAttribute('href')||'':'';
  return {empty:text.includes('No compiled schedule entries'), count:/46 compiled entries/.test(text), href, voyage:text.includes('2026-11-10')};
})()`);
ok('a static foreign ship card lists its international entries',
  foreignCard&&!foreignCard.empty&&foreignCard.count&&foreignCard.voyage&&foreignCard.href.includes('intl=1'),foreignCard);
ok('G.O. Sars vessel page lists CRIMAC survey once',
  (readFileSync(root+'vessels/MV-0344.html','utf8').match(/CRIMAC survey/g)||[]).length===1);
await nav('vessels/MV-0112.html',2000);
const usCard=await ev(`(()=>{
  const sec=document.getElementById('schedule');
  const text=sec?sec.textContent:'';
  const href=sec?sec.querySelector('a')?.getAttribute('href')||'':'';
  return {empty:text.includes('No compiled schedule entries'), href, rows:/compiled entries/.test(text)};
})()`);
ok('a static US ship card does not point at the international shard',
  usCard&&!usCard.empty&&usCard.rows&&!usCard.href.includes('intl=1'),usCard);

await nav('schedule.html?kind=ship&ship=MV-0112',3000);
const usShip=await ev(`(()=>{
  const text=document.getElementById('sched-list')?.innerText||'';
  const u=new URL(location.href);
  return {
    checked:!!document.getElementById('sched-intl')?.checked,
    intl:u.searchParams.get('intl'),
    rows:document.querySelectorAll('#sched-list tbody tr').length,
    scripts:[...document.scripts].some(s=>s.src.includes('data/schedules/intl/')),
    english:text.includes('English:')
  };
})()`);
ok('a US ship keeps the page default on, and the ship filter still limits the rows',
  usShip&&usShip.checked===true&&usShip.intl==='1'&&usShip.scripts&&!usShip.english&&usShip.rows>0&&usShip.rows<expectIntlShipRows,usShip);

const yardRow=bshRows.find(e=>e.entry_kind==='shipyard'&&e.notes_en&&e.notes&&e.notes.includes('Theme:')&&e.notes.includes('Work:'));
const yardYear=yardRow?day10(yardRow.start).slice(0,4):'';
const yardShip=yardRow&&yardRow.asset?yardRow.asset.id:'';
const yardTitle=yardRow&&yardRow.title?yardRow.title:'';
const yardStart=yardRow?day10(yardRow.start):'';
const cardHit=Object.entries(intlIdxEarly.ships||{}).map(([vid,preview])=>{
  const rows=[...(preview.next||[]),...(preview.recent||[])];
  const row=rows.find(r=>r.title_en_unreviewed&&r.title_en);
  return row?{vid,title:row.title_en}:null;
}).find(Boolean);
const cardHtml=cardHit&&existsSync(root+'vessels/'+cardHit.vid+'.html')?readFileSync(root+'vessels/'+cardHit.vid+'.html','utf8'):'';
ok('a vessel card marks an unreviewed English title',
  !!cardHit&&cardHtml.includes(cardHit.title)&&cardHtml.includes(', unreviewed'),cardHit&&cardHit.vid);
await nav('schedule.html?kind=ship&ship='+encodeURIComponent(yardShip)+'&year='+yardYear+'&intl=1',3000);
const yardPage=await ev(`(()=>{
  const text=document.getElementById('sched-list')?.innerText||'';
  const box=document.getElementById('sched-source-list');
  const links=[...document.querySelectorAll('#sched-source-list a')].map(a=>({href:a.getAttribute('href')||'',t:a.target,r:a.getAttribute('rel')||''}));
  return {
    title:text.includes(${JSON.stringify(yardTitle)}),
    start:text.includes(${JSON.stringify(yardStart)}),
    unreviewed:text.includes('(unreviewed)'),
    theme:text.includes('Theme:'),
    work:text.includes('Work:'),
    english:text.includes('English:'),
    bsh:/BSH/.test(box?box.textContent:''),
    ifremer:/Ifremer/.test(box?box.textContent:''),
    links
  };
})()`);
ok('a shipyard row stays on the schedule with unreviewed English and source links',
  yardPage&&yardPage.title&&yardPage.start&&yardPage.unreviewed&&yardPage.theme&&yardPage.work&&yardPage.english
  &&yardPage.bsh&&yardPage.ifremer
  &&yardPage.links.some(a=>a.href.includes('bsh.de')&&a.t==='_blank'&&/noopener/.test(a.r))
  &&yardPage.links.some(a=>a.href.includes('flotteoceanographique.fr')&&a.t==='_blank'&&/noopener/.test(a.r)),
  {ship:yardShip,year:yardYear,title:yardTitle,page:yardPage});

await viewport(375,800,true);
await nav('schedule.html',2000);
const wide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('schedule.html reflows at 375px without a horizontal page scrollbar',typeof wide==='number'&&wide<=1,wide);

const code=t.done('schedules_test');
t.close();
process.exit(code?1:0);
