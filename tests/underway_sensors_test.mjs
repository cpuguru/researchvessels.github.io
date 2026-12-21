// Stage A review file plus Stage B production inventory and vessel-page display.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import {fileURLToPath} from 'node:url';
import { start } from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const HTTPS=/^https:\/\//;
const ID=/^MV-\d{4}$/;
const CATS=new Set([
  'hull_adcp','meteorological_package','underway_seawater','echosounder',
  'gravimeter','magnetometer','gnss_attitude','data_acquisition'
]);
const STATUS=new Set(['current','historical','unknown']);
const CONF=new Set(['high','medium','low']);

let self='';
try{self=execFileSync('python3',[root+'tools/build_underway_sensors_candidates.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('candidate generator self-test passes',/build_underway_sensors_candidates SUMMARY: (\d+)\/\1 passed$/.test(self.trim().split('\n').pop()),self.trim().split('\n').pop());

let prodSelf='';
try{prodSelf=execFileSync('python3',[root+'tools/build_underway_sensors.py','--self-test'],{encoding:'utf8'})}
catch(e){prodSelf=(e.stdout||'')+(e.stderr||'');console.log(prodSelf);process.exit(1)}
ok('production promoter self-test passes',/build_underway_sensors SUMMARY: (\d+)\/\1 passed$/.test(prodSelf.trim().split('\n').pop()),prodSelf.trim().split('\n').pop());

const candRaw=fs.readFileSync(root+'data/review/underway_sensors_candidates.json','utf8');
const reportRaw=fs.readFileSync(root+'data/review/underway_sensors_report.md','utf8');
const prodRaw=fs.readFileSync(root+'data/underway_sensors.json','utf8');
const prodJs=fs.readFileSync(root+'data/underway_sensors.js','utf8');
const eqJs=fs.readFileSync(root+'assets/equipment.js','utf8');
const vesselHtml=fs.readFileSync(root+'vessel.html','utf8');
const searchHtml=fs.readFileSync(root+'equipment-search.html','utf8');
const doc=JSON.parse(candRaw);
const prod=JSON.parse(prodRaw);
const vessels=JSON.parse(fs.readFileSync(root+'data/vessels.json','utf8'));
const ids=new Set(vessels.map(v=>v&&v.id));
const fm=JSON.parse(fs.readFileSync(root+'data/fleet_memberships.json','utf8'));
const unols=Object.keys(fm.vessels||{}).filter(k=>(fm.vessels[k]||[]).includes('unols'));
const noaa=['MV-0138','MV-0310','MV-0316','MV-0369','MV-0403','MV-0673','MV-0751','MV-0760','MV-0763','MV-0764','MV-0803','MV-0876','MV-0882','MV-0894','MV-1064'];
const scope=new Set([...unols,...noaa]);

ok('schema id',doc.schema==='rv-underway-sensors-candidates/2026-12');
ok('scope is 15 UNOLS plus 15 NOAA',unols.length===15&&noaa.length===15&&(doc.scope.vessel_ids||[]).length===30);
const uwSlice=(eqJs.split('const UW_ORDER=')[1]||'').split('function renderPublic')[0];
ok('files have no em or en dash',![candRaw,reportRaw,prodRaw,prodJs,uwSlice].some(t=>DASH.test(t)));
// AIS vendor-name screening happens in the private pre-merge review.
ok('candidates are a non-empty array',Array.isArray(doc.candidates)&&doc.candidates.length>0);
ok('conflicts is an array',Array.isArray(doc.conflicts));
ok('counts match',doc.counts&&doc.counts.candidates===doc.candidates.length&&doc.counts.conflicts===doc.conflicts.length);

let sourced=true, badId=false, outside=false, catsOk=true, statusOk=true;
const seen=new Set();
for(const r of doc.candidates||[]){
  if(!r||!ID.test(r.vessel_id)||!ids.has(r.vessel_id))badId=true;
  if(r.vessel_id&&!scope.has(r.vessel_id))outside=true;
  if(!HTTPS.test(r.source_url||'')||!ISO.test(r.as_of||''))sourced=false;
  if(!CATS.has(r.system_category))catsOk=false;
  if(!STATUS.has(r.status)||!CONF.has(r.confidence))statusOk=false;
  if(typeof r.make!=='string'||typeof r.model!=='string'||!String(r.make).trim()||!String(r.model).trim())sourced=false;
  if(r.id)seen.add(r.id);
}
ok('every row has https source_url and ISO as_of',sourced);
ok('every vessel_id exists in data/vessels.json',!badId);
ok('no vessel_id outside the UNOLS plus NOAA scope',!outside);
ok('system_category values are the eight Stage A labels',catsOk);
ok('status and confidence vocabularies',statusOk);
ok('candidate ids are unique',seen.size===(doc.candidates||[]).filter(r=>r&&r.id).length);
ok('Atlantis hull ADCP is present',(doc.candidates||[]).some(r=>r.vessel_id==='MV-0112'&&r.system_category==='hull_adcp'));
ok('Fairweather ADCP model stays unknown',(doc.candidates||[]).some(r=>r.vessel_id==='MV-0310'&&r.system_category==='hull_adcp'&&r.model==='unknown'));
ok('report names Stage A and the coverage table',/Stage A/.test(reportRaw)&&/Coverage table/.test(reportRaw));
ok('report external links use new-tab noopener',/<a href="https:\/\//.test(reportRaw)&&/target="_blank"/.test(reportRaw)&&/rel="noopener"/.test(reportRaw));
ok('coverage has 30 ships',Array.isArray(doc.coverage)&&doc.coverage.length===30);

ok('production schema',prod.schema==='rv-underway-sensors/1');
ok('production unknown policy is hidden',prod.unknown_policy==='hidden');
ok('production JS twin is loaded on vessel.html',/data\/underway_sensors\.js/.test(vesselHtml)&&/window\.RV_UNDERWAY=/.test(prodJs));
ok('no data-acquisition chip on Equipment search',!/data_acquisition/.test(searchHtml));
ok('production has 30 ships',Object.keys(prod.vessels||{}).length===30);

let prodBad=false, magShown=false;
for(const [vid,rec] of Object.entries(prod.vessels||{})){
  if(!scope.has(vid)||!ids.has(vid))prodBad=true;
  for(const it of rec.items||[]){
    if(!HTTPS.test(it.source_url||'')||!ISO.test(it.as_of||''))prodBad=true;
    if(it.display&&it.system_category==='magnetometer')magShown=true;
  }
}
ok('production rows are sourced and in scope',!prodBad);
ok('magnetometers stay off the public page',!magShown);

const atlItems=(prod.vessels['MV-0112'].items||[]);
ok('Atlantis EM124 is current display',atlItems.some(i=>i.system_category==='echosounder'&&i.display&&i.status==='current'&&/EM124/.test(i.model)));
ok('Atlantis EM122 is historical',atlItems.some(i=>i.system_category==='echosounder'&&i.status==='historical'&&/EM122/.test(i.model)));
const sav=(prod.vessels['MV-0923'].items||[]);
ok('Savannah current SCS has no version',sav.some(i=>i.system_category==='data_acquisition'&&i.display&&i.status==='current'&&i.make==='NOAA'&&i.model==='SCS'));
ok('Savannah UHDAS stays current beside SCS',sav.some(i=>i.system_category==='data_acquisition'&&i.display&&i.status==='current'&&/UHDAS/.test(i.model)));
ok('Atlantis Calliope current beside UHDAS',atlItems.some(i=>i.system_category==='data_acquisition'&&i.display&&i.status==='current'&&/Calliope/.test(i.model))&&atlItems.some(i=>i.system_category==='data_acquisition'&&i.display&&i.status==='current'&&/UHDAS/.test(i.model)));
ok('Atlantic Explorer METOC current beside UHDAS',(prod.vessels['MV-0110'].items||[]).some(i=>i.system_category==='data_acquisition'&&i.display&&i.status==='current'&&/METOC/.test(i.model)));
ok('Savannah 600 kHz note stored',/600 kHz/.test((prod.vessels['MV-0923'].category_notes||{}).hull_adcp||''));
const th=(prod.vessels['MV-1063'].items||[]);
ok('Thompson EM124 current, EM302 historical',th.some(i=>i.display&&i.status==='current'&&/EM124/.test(i.model))&&th.some(i=>i.status==='historical'&&/EM302/.test(i.model)));

const atlPage=fs.readFileSync(root+'vessels/MV-0112.html','utf8');
const savPage=fs.readFileSync(root+'vessels/MV-0923.html','utf8');
const thPage=fs.readFileSync(root+'vessels/MV-1063.html','utf8');
const rainPage=fs.readFileSync(root+'vessels/MV-0876.html','utf8');
ok('static Atlantis has Underway systems and eq-adcp',/id="eq-underway"/.test(atlPage)&&/id="eq-adcp"/.test(atlPage)&&/EM124/.test(atlPage));
ok('static Atlantis keeps EM122 in historical details',/Historical \/ other listings/.test(atlPage)&&/EM122/.test(atlPage));
ok('static Savannah shows NOAA SCS and the 600 kHz note',/NOAA SCS/.test(savPage)&&/600 kHz/.test(savPage));
ok('static Atlantis lists Calliope as current data acquisition',/data-uw-item-cat="data_acquisition" data-uw-status="current"[^>]*>[\s\S]{0,160}Calliope/.test(atlPage));
ok('static Thompson notes EM124 current and EM302 historical',/EM124/.test(thPage)&&/EM302/.test(thPage)&&/December 2025 SAT/.test(thPage));
ok('static Rainier does not list Reson 7125 as a hull sensor',!/SeaBat 7125/.test(rainPage)&&!/>Reson SeaBat 7125</.test(rainPage));
ok('static pages have no em dash',!DASH.test(atlPage+savPage+thPage));
ok('static source links are new-tab noopener',/target="_blank" rel="noopener"/.test(atlPage));

const BASE=process.env.BASE||'';
if(!BASE){
  const fails=checks.filter(c=>!c.pass);
  console.log(JSON.stringify(fails,null,1));
  console.log('underway_sensors_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
  process.exit(fails.length?1:0);
}

const __OUT=process.env.RV_OUT||fileURLToPath(new URL('out/',import.meta.url));
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok:bok,viewport}=t;
const wrap=(name,pass,info)=>{bok(name,pass,info);ok(name,pass,info)};

const read=`()=>{
  const box=document.getElementById('eq-underway');
  const adcp=document.getElementById('eq-adcp');
  const clean=s=>String(s||'').replace(/ \\(opens in a new tab\\)/g,'');
  const cats=[...document.querySelectorAll('#eq-underway [data-uw-cat]')].map(el=>el.getAttribute('data-uw-cat'));
  const current=[...document.querySelectorAll('#eq-underway [data-uw-item][data-uw-status="current"]')].map(el=>({
    cat:el.getAttribute('data-uw-item-cat'),
    text:clean(el.textContent),
    id:el.getAttribute('data-uw-id')
  }));
  const links=[...document.querySelectorAll('#eq-underway a')].map(a=>({
    href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel')
  }));
  return {
    present:!!box,
    heading:clean((document.getElementById('eq-underway-h')||{}).textContent||''),
    adcp:!!adcp,
    adcpModels:clean((adcp&&adcp.querySelector('[data-adcp="models"]')||{}).textContent||''),
    text:clean((box&&box.textContent)||''),
    cats,
    current,
    hist:!!document.querySelector('#eq-underway [data-uw="historical"]'),
    mag:cats.includes('magnetometer'),
    dash:(box&&box.textContent||'').includes('\\u2014')||(box&&box.textContent||'').includes('\\u2013'),
    imgs:box?box.querySelectorAll('img,script').length:0,
    links
  };
}`;

await viewport(1280,900,false);
await nav('vessel.html?id=MV-0112',2500);
let s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.present)throw new Error('underway not ready');return x})()`);
wrap('Atlantis interactive Underway systems folds ADCP and lists EM124',
  s&&s.present&&s.heading==='Underway systems'&&s.adcp&&s.adcpModels==='Hull ADCP: WH300, OS75'
  &&s.current.some(i=>i.cat==='echosounder'&&/Kongsberg EM124/.test(i.text))
  &&!s.current.some(i=>i.cat==='echosounder'&&/Kongsberg EM122/.test(i.text))
  &&s.current.some(i=>i.cat==='data_acquisition'&&/Calliope/.test(i.text))
  &&s.hist&&s.mag===false&&s.dash===false&&s.imgs===0
  &&s.links.filter(L=>/^https?:/i.test(L.href||'')).every(L=>L.target==='_blank'&&/noopener/.test(L.rel||'')&&!/noreferrer/.test(L.rel||'')),
  s);

await nav('vessel.html?id=MV-0923',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.present)throw new Error('savannah not ready');return x})()`);
wrap('Savannah shows NOAA SCS without a version and notes 600 kHz',
  s&&s.present&&s.adcpModels==='Hull ADCP: WH1200, (WH300)'
  &&s.current.some(i=>i.cat==='data_acquisition'&&/NOAA SCS/.test(i.text)&&!/4\\.6|4\\.9/.test(i.text))
  &&/600 kHz/.test(s.text)&&s.dash===false,
  s);

await nav('vessel.html?id=MV-1063',2500);
s=await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.present)throw new Error('thompson not ready');return x})()`);
wrap('Thompson current multibeam is EM124 and EM302 is historical',
  s&&s.present&&s.current.some(i=>i.cat==='echosounder'&&/EM124/.test(i.text))
  &&!s.current.some(i=>i.cat==='echosounder'&&/EM302/.test(i.text))
  &&/EM302/.test(s.text)&&/December 2025 SAT/.test(s.text),
  s);

await nav('vessel.html?id=MV-0437',2200);
s=await ev(`(${read})()`);
wrap('Investigator has no Underway systems section',s&&s.present===false,s);

await nav('vessel.html?id=MV-0112',2200);
await t.waitEv(`(()=>{const r=${read};const x=r();if(!x.present)throw new Error('atlantis xss host');return x})()`);
const xss=await ev(`(()=>{
  window.__pwn=0;
  RV_UNDERWAY.vessels['MV-0112']={
    items:[{id:'uw-xss',system_category:'echosounder',component:'<img src=x onerror="window.__pwn=1">',make:'<b>K</b>',model:'<script>no</script>',notes:'<i>n</i>',status:'current',display:true,source_url:'javascript:alert(1)',source_name:'<b>src</b>',as_of:'2026-12-05',confidence:'low'}],
    category_notes:{echosounder:'<img src=x onerror="window.__pwn=1">'}
  };
  RV_EQ.renderPublic('MV-0112', RV.byId()['MV-0112'], document.getElementById('r2r-eq'), {});
  const box=document.getElementById('eq-underway');
  return {
    pwn:window.__pwn,
    imgs:box?box.querySelectorAll('img,script,b,i').length:0,
    html:box&&(box.innerHTML.includes('<img')||box.innerHTML.includes('<script')||box.innerHTML.includes('<b>')),
    text:box&&box.textContent.includes('<script>no</script>')&&box.textContent.includes('<b>K</b>'),
    link:!!(box&&box.querySelector('a[href^="javascript"]'))
  };
})()`);
wrap('hostile underway strings render as text with no link',
  xss&&xss.pwn===0&&xss.imgs===0&&xss.html===false&&xss.text===true&&xss.link===false,xss);

await t.close();

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('underway_sensors_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
