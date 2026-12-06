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
const {ev,nav,shot,ok,viewport,sleep}=t;

function runPy(args){
  try{return {code:0,out:execFileSync('python3',args,{encoding:'utf8',cwd:root})};}
  catch(e){return {code:e.status==null?1:e.status,out:(e.stdout||'')+(e.stderr||'')};}
}

const lib=runPy([root+'tools/schedules_lib.py']);
ok('schedules_lib self-test passes',lib.code===0&&/self-test ok/.test(lib.out)&&/SELF-TEST OK/.test(lib.out)
  &&/ok diff added/.test(lib.out)&&/ok future not deleted/.test(lib.out)&&/ok cheap match/.test(lib.out)
  &&/ok mfp nested in-port dates/.test(lib.out),lib.out.slice(-800));

for(const script of ['import_schedule_r2r.py','import_schedule_mfp.py','import_schedule_wcvp.py','import_schedule_ecvp.py','check_schedules.py','build_schedules.py']){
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
ok('MFP unmatched names keep asset.id null', (mfp.unmatched||[]).length>=1&&mfp.entries.filter(e=>!(e.asset&&e.asset.id)).every(e=>e.asset&&e.asset.name_as_published));
ok('WCVP has van entries and no phone numbers',wcvp.entries.length>0&&wcvp.entries.every(e=>e.asset&&e.asset.type==='van')&&!PHONE.test(JSON.stringify(wcvp.entries)));
ok('ECVP invents no entries and records a TODO',(ecvp.entries||[]).length===0&&/Gantt/.test(ecvp.todo||'')&&Array.isArray(ecvp.pdfs));

const review=JSON.parse(readFileSync(root+'data/review/schedule_unmatched.json','utf8'));
ok('unmatched review lists names without guessing',review.unmatched.length>=1&&review.unmatched.every(u=>u.name_as_published&&u.reason)&&readFileSync(root+'data/review/README.md','utf8').includes('schedule_unmatched.json'));

const state=JSON.parse(readFileSync(root+'data/sources/schedule_state.json','utf8'));
ok('state file stores sha256 per source',state.schema==='rv-schedule-state/1'&&state.sources.r2r_cruise_index.sha256&&state.sources.wcvp.sha256&&state.sources.ecvp.pdfs[0].pdf_moddate);

const html=readFileSync(root+'schedule.html','utf8');
const js=readFileSync(root+'assets/schedule.js','utf8');
ok('schedule page uses Bootstrap 5.3 CDN and RV.h, not innerHTML with data',/bootstrap@5\.3\./.test(html)&&/assets\/schedule\.js/.test(html)&&/const h=window\.RV&&RV\.h/.test(js)&&!/innerHTML\s*=/.test(js)&&!DASH.test(html)&&!DASH.test(js));
ok('year default uses the browser calendar year, not a hard-coded year or UTC-only year',
  /new Date\(\)\.getFullYear\(\)/.test(js)&&!/getUTCFullYear/.test(js)&&!/year.*2026|2026.*default/.test(js));
ok('ship id filter does not require the free-text blob to match',/if\(state\.q&&!state\.ship\)/.test(js));
ok('empty asset types are hidden from filters',/visibleTypes\(\)\{return[\s\S]*filter\(t=>\(byType\(\)\[t\]\|\|0\)>0\)/.test(js));
ok('sitemap lists schedule.html',readFileSync(root+'sitemap.xml','utf8').includes('https://researchvessels.org/schedule.html'));
ok('nav lists Schedules after Map/Tracks and Cruise schedules under For scientists',/\[.map\.html.,.Map\/Tracks.\],\s*\[.schedule\.html.,.Schedules.\]/.test(readFileSync(root+'assets/app.js','utf8'))&&/ship-time\.html','Get ship time'\],\['schedule\.html','Cruise schedules'/.test(readFileSync(root+'assets/app.js','utf8'))&&!/vans\.html','Lab vans'\],\['schedule\.html'/.test(readFileSync(root+'assets/app.js','utf8')));
ok('DATA_LICENSE does not call the R2R schedule ingest CC0',/Do not treat this ingest as CC0/.test(readFileSync(root+'DATA_LICENSE.md','utf8')));
ok('vans.html links to the van filter and does not say calendar',/schedule\.html\?asset=van/.test(readFileSync(root+'vans.html','utf8'))&&!/calendar/i.test(readFileSync(root+'vans.html','utf8')));
ok('vessel.html renders a Schedule section with RV.h',/id="rv-schedule"/.test(readFileSync(root+'vessel.html','utf8'))&&/renderSchedule/.test(readFileSync(root+'vessel.html','utf8')));
ok('wrapper is stdlib and mentions Windows',/subprocess/.test(readFileSync(root+'tools/check_schedules.py','utf8'))&&/Windows/.test(readFileSync(root+'tools/check_schedules.py','utf8'))&&!/import requests/.test(readFileSync(root+'tools/check_schedules.py','utf8')));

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
await nav('schedule.html',2500);
const live=await ev(`(()=>{
  const types=[...document.querySelectorAll('#sched-types .form-check-label')].map(l=>l.textContent.trim());
  const year=document.getElementById('sched-year');
  const rows=document.querySelectorAll('#sched-list tbody tr').length;
  const sources=document.getElementById('sched-source-list')?.textContent||'';
  return {
    h1:document.querySelector('h1')?.textContent,
    types,
    yearN:year?year.options.length:0,
    yearVal:year?year.value:'',
    rows,
    sources,
    hiddenEq:types.includes('Equipment')||types.includes('Aircraft'),
    nav:!!document.querySelector('#mainNav a.nav-link[href="schedule.html"][aria-current="page"]'),
    cruise:!!document.querySelector('#navScientistsMenu a[href="schedule.html"][aria-current="page"]')
  };
})()`);
const nowYear=String(new Date().getFullYear());
ok('schedule page loads a year, hides empty types, and credits sources',
  live&&live.h1==='Schedules'&&live.yearN===years.length&&live.yearVal===nowYear&&live.rows>0&&/R2R|r2r|credited/i.test(live.sources)&&live.hiddenEq===false&&live.nav&&live.cruise,live);
await shot('schedules_desktop.png',false);

await nav('schedule.html?asset=van',2500);
const vans=await ev(`(()=>{
  const rows=[...document.querySelectorAll('#sched-list tbody tr')].map(tr=>tr.innerText).filter(t=>!/January|February|March|April|May|June|July|August|September|October|November|December|Date not stated/.test(t.split('\\n')[0]||''));
  const checked=[...document.querySelectorAll('#sched-types input:checked')].map(i=>i.value);
  const year=document.getElementById('sched-year');
  return {checked,n:rows.length,sample:rows.slice(0,3),yearOpts:[...year?year.options:[]].map(o=>o.value),yearVal:year?year.value:''};
})()`);
ok('?asset=van filters to van entries',vans&&vans.checked.join()==='van',vans);
const vanYears=years.filter(y=>{
  const rec=index.years.find(r=>r.year===y);
  return rec&&rec.by_asset_type&&rec.by_asset_type.van;
});
ok('?asset=van year menu lists only years with van entries',vans&&vans.yearOpts&&vans.yearOpts.join()===vanYears.join()&&vans.yearVal===(vanYears.includes(nowYear)?nowYear:vanYears.filter(y=>y>nowYear).sort()[0]||vanYears.filter(y=>y<nowYear).sort().pop()),vans);

await nav('schedule.html?ship=MV-0112',3000);
const ship=await ev(`(()=>{
  const banner=document.getElementById('sched-ship');
  const link=[...document.querySelectorAll('#sched-list a, #sched-ship a')].some(a=>/MV-0112/.test(a.getAttribute('href')||''));
  return {hidden:banner?banner.hidden:true,text:banner?banner.textContent:'',link};
})()`);
ok('?ship=MV-0112 shows the Atlantis banner',ship&&ship.hidden===false&&/Atlantis/.test(ship.text),ship);

function expectYear(ys){
  if(ys.includes(nowYear))return nowYear;
  const up=ys.filter(y=>y>nowYear).sort()[0];
  if(up)return up;
  const past=ys.filter(y=>y<nowYear).sort();
  return past.length?past[past.length-1]:'';
}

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
    otherShip:shipHrefs.some(h=>!/MV-0423/.test(h))
  };
})()`);
const sharpYears=index.ships['MV-0423'].years;
ok('?ship=MV-0423 prefills Hugh R. Sharp, keeps the ship id filter, and defaults the year from the index',
  sharp&&sharp.q==='Hugh R. Sharp'&&sharp.ship==='MV-0423'&&!sharp.qParam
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

await viewport(375,800,true);
await nav('schedule.html',2000);
const wide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('schedule.html reflows at 375px without a horizontal page scrollbar',typeof wide==='number'&&wide<=1,wide);

const code=t.done('schedules_test');
t.close();
process.exit(code?1:0);
