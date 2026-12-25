import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {start, sleep} from './lib.mjs';
import {spawnChrome, stopChrome} from './chrome.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const axePath=path.join(path.dirname(__f2p(import.meta.url)),'node_modules','axe-core','axe.min.js');

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;
const clean=()=>t.T.errors.filter(e=>!/Failed to load resource|net::|ERR_|Failed to fetch|maplibre|WebGL|GL_|gpu/i.test(e));

/* Static checks. No network. */
const idx=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/ais/index.json'),'utf8'));
const re=/^data\/ais\/(20[0-9]{2})\/([0-9]{9})\.json$/;
let files=0,bad=[],bytes=0,vessels=new Set();
for(const [y,rows] of Object.entries(idx.years)){
  if(!Array.isArray(rows))bad.push('year '+y);
  for(const r of rows){
    files++;
    vessels.add(r.vessel_id);
    if(!re.test(r.file)||!r.file.endsWith('/'+r.mmsi+'.json')||!r.file.includes('/'+y+'/'))bad.push(r.file);
    const abs=path.join(__ROOT,r.file);
    if(!fs.existsSync(abs))bad.push('missing '+r.file);
    else bytes+=fs.statSync(abs).size;
  }
}
ok('AIS index lists 2015-2025, 223 vessels, and only data/ais/<year>/<mmsi>.json paths that exist',
  Object.keys(idx.years).join(',')==='2015,2016,2017,2018,2019,2020,2021,2022,2023,2024,2025'&&vessels.size===223&&files===1575&&bad.length===0&&bytes>100e6&&bytes<200e6,
  {files,vessels:vessels.size,bad:bad.slice(0,5),mb:Math.round(bytes/1e6)});
ok('index carries CC BY 4.0 and an attribution string',idx.license==='CC BY 4.0'&&/Marine Cadastre/.test(idx.attribution||''),idx.attribution);
const app=fs.readFileSync(path.join(__ROOT,'assets/app.js'),'utf8');
ok('loader regex is the strict data/ais path and cruise tracks still use trackIndex',
  app.includes('const AIS_FILE=/^data\\/ais\\/(20[0-9]{2})\\/([0-9]{9})\\.json$/')&&/const trackIndex=/.test(app)&&!/innerHTML/.test(app.slice(app.indexOf('AIS display tracks'),app.indexOf('Expedition list'))));
const about=fs.readFileSync(path.join(__ROOT,'about.html'),'utf8');
const lic=fs.readFileSync(path.join(__ROOT,'DATA_LICENSE.md'),'utf8');
const credit='AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office for Coastal Management, MarineCadastre.gov';
ok('about page and DATA_LICENSE credit Marine Cadastre',lic.includes(credit)&&about.includes('AIS data: U.S. Bureau of Ocean Energy Management and NOAA Office for Coastal Management,')&&about.includes('>MarineCadastre.gov</a>'));
ok('no .js wrapper was added for AIS tracks',fs.readdirSync(path.join(__ROOT,'data/ais')).every(n=>n==='index.json'||n==='all_years.json'||/^\d{4}$/.test(n)));
const overview=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/ais/all_years.json'),'utf8'));
const overviewYears=new Set((overview.features||[]).map(f=>String(f.properties&&f.properties.year)));
const overviewBytes=fs.statSync(path.join(__ROOT,'data/ais/all_years.json')).size;
ok('all-years overview is one simplified file covering 2015-2025',
  overview.type==='FeatureCollection'&&overview.features.length>1000&&overview.features.length<6000
  &&['2015','2016','2017','2018','2019','2020','2021','2022','2023','2024','2025'].every(y=>overviewYears.has(y))
  &&overviewBytes>1e6&&overviewBytes<12e6&&/Douglas-Peucker/.test(overview.about||'')&&/0\.05 degrees/.test(overview.about||'')
  &&app.includes("const AIS_ALL_FILE='data/ais/all_years.json'")&&/function aisAllYearsFeatures/.test(app),
  {features:overview.features.length,bytes:overviewBytes,years:[...overviewYears]});
const mapHtml=fs.readFileSync(path.join(__ROOT,'map_classic.html'),'utf8');
const hidAis=mapHtml.slice(mapHtml.indexOf('data-hidden-for-poc'),mapHtml.indexOf('id="cm-panel"'));
ok('US-waters AIS fetch is skipped while the hidden-for-poc wrapper has d-none',
  /function aisPanelHidden/.test(mapHtml)
  &&/closest\('\[data-hidden-for-poc\]'\)/.test(mapHtml)
  &&/classList.contains\('d-none'\)/.test(mapHtml)
  &&/if\(aisPanelHidden\(\)\)\{aisDraw\(\);return\}/.test(mapHtml)
  &&hidAis.includes('id="ais-panel"')
  &&hidAis.includes('id="ais-on"'));

const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].html||'')+(v.nodes[0]&&v.nodes[0].target||[]).join(' ')}))}))`;
async function runAxe(page,wait){
  await nav(page,wait);
  if(!fs.existsSync(axePath))return {n:-1,rules:[{id:'axe-missing'}]};
  const ready=await ev('typeof axe==="function"||typeof axe==="object"');
  if(!ready||ready.__err)await t.send('Runtime.evaluate',{expression:fs.readFileSync(axePath,'utf8'),returnByValue:true});
  const r=await t.send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
  return (r.result&&r.result.result&&r.result.result.value)||{n:-1,err:r.result&&r.result.exceptionDetails&&r.result.exceptionDetails.text};
}

const AIS_ST=`(()=>{const y=document.getElementById('ais-year');const reqs=performance.getEntriesByType('resource').map(r=>r.name);const map=window.__rvMap;const wrap=document.querySelector('[data-hidden-for-poc]');const panel=document.getElementById('ais-panel');return {on:document.getElementById('ais-on').checked,ww:document.getElementById('aisg-on').checked,year:y.value,first:y.options[0]&&y.options[0].textContent,n:y.options.length,label:document.querySelector('label[for="ais-year"]').textContent,shipGone:!document.getElementById('ais-ship'),list:!!document.getElementById('cm-win'),attr:document.getElementById('ais-attr').innerText,file:document.getElementById('ais-file').hidden,trk:document.getElementById('trk-on').checked,dy:document.getElementById('ais-panel').dataset.year,v:+document.getElementById('ais-panel').dataset.vessels,status:document.getElementById('ais-status').innerText,wwst:document.getElementById('aisg-status').innerText,overview:reqs.some(n=>n.includes('/data/ais/all_years.json')),yearFiles:reqs.filter(n=>/\\/data\\/ais\\/20\\d\\d\\//.test(n)).length,wwReqs:reqs.filter(n=>n.includes('/data/ais_tracks/tracks/')).length,cl:reqs.some(n=>n.includes('/data/cruise_lines.json')),drawn:map&&map.getLayer('ais')?map.queryRenderedFeatures({layers:['ais']}).length:0,wwDrawn:map&&map.getLayer('aisg')?map.queryRenderedFeatures({layers:['aisg']}).length:0,clDrawn:map&&map.getLayer('cruise-lines')?map.queryRenderedFeatures({layers:['cruise-lines']}).length:0,vis:map&&map.getLayer('ais')&&map.getLayoutProperty('ais','visibility'),wwVis:map&&map.getLayer('aisg')&&map.getLayoutProperty('aisg','visibility'),clVis:map&&map.getLayer('cruise-lines')&&map.getLayoutProperty('cruise-lines','visibility'),cmYear:document.getElementById('cm-year')&&document.getElementById('cm-year').value,hidden:!!(wrap&&wrap.classList.contains('d-none')&&panel&&wrap.contains(panel))}})()`;
async function revealUsWaters(){
  return ev(`(()=>{const w=document.querySelector('[data-hidden-for-poc]');if(w)w.classList.remove('d-none');document.getElementById('ais-year').dispatchEvent(new Event('change',{bubbles:true}));return !(w&&w.classList.contains('d-none'))})()`);
}

await viewport(1280,900,false);
await nav('map_classic.html',2500);
let st=null;
for(let i=0;i<50;i++){
  st=await ev(AIS_ST);
  if(st&&st.ww&&st.wwDrawn>0&&st.cl&&st.clDrawn>0&&/2024:/.test(st.wwst||'')&&st.overview===false)break;
  await sleep(500);
}
ok('default map load does not request all_years.json while the US-waters panel is hidden',
  st&&st.on&&st.ww&&st.trk===true&&st.year===''&&st.first==='All years'&&st.n===12&&st.dy==='all'&&st.v===0&&st.drawn===0&&st.wwDrawn>0&&st.wwVis==='visible'&&st.overview===false&&st.yearFiles===0&&st.wwReqs>0&&st.cl&&st.clDrawn>0&&st.clVis==='visible'&&st.hidden===true&&st.cmYear==='2024'&&/about hourly/.test(st.wwst||''),st);
ok('year control is labelled, the vessel menu is gone, and the Marine Cadastre credit is next to the layer',st&&st.label==='Year'&&st.shipGone&&st.list&&/MarineCadastre\.gov/.test(st.attr)&&/U\.S\. waters only/.test(st.attr)&&/thinned for display/.test(st.attr),st&&st.attr);
await ev(`document.getElementById('map').scrollIntoView({block:'center'})`);
await sleep(600);
await shot('ais_map_all_years.png',false);

const revealed=await revealUsWaters();
for(let i=0;i<50;i++){
  st=await ev(AIS_ST);
  if(st&&st.on&&st.v>=200&&st.drawn>0&&st.overview&&/All years:/.test(st.status||''))break;
  await sleep(500);
}
ok('unhiding the proof-of-concept wrapper loads the US-waters All years file',
  revealed===true&&st&&st.hidden===false&&st.overview&&st.v>=200&&st.drawn>0&&st.vis==='visible'&&/simplified/.test(st.status||''),{revealed,st});

await ev(`(()=>{const s=document.getElementById('ais-year');s.value='2015';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let y2015=null;
for(let i=0;i<40;i++){
  y2015=await ev(`({y:document.getElementById('ais-panel').dataset.year,v:+document.getElementById('ais-panel').dataset.vessels,st:document.getElementById('ais-status').innerText})`);
  if(y2015&&y2015.y==='2015'&&y2015.v>100&&/2015:/.test(y2015.st||''))break;
  await sleep(500);
}
const req2015=await ev(`performance.getEntriesByType('resource').some(r=>r.name.includes('/data/ais/2015/'))`);
const search2015=await ev(`location.search`);
ok('year picker loads 2015 and writes ais=2015',y2015&&y2015.y==='2015'&&y2015.v>=120&&req2015===true&&/ais=2015/.test(search2015||''),{y2015,req2015,search2015});
await ev(`(()=>{const s=document.getElementById('ais-year');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let back=null;
for(let i=0;i<20;i++){
  back=await ev(`({y:document.getElementById('ais-year').value,dy:document.getElementById('ais-panel').dataset.year,v:+document.getElementById('ais-panel').dataset.vessels,st:document.getElementById('ais-status').innerText,q:location.search,other:performance.getEntriesByType('resource').map(r=>r.name).filter(n=>/\\/data\\/ais\\/20(?!15\\/)\\d\\d\\//.test(n)).length})`);
  if(back&&back.y===''&&back.dy==='all'&&back.v>=200&&/All years:/.test(back.st||''))break;
  await sleep(300);
}
ok('All years is restored without fetching the other year files, and ais leaves the URL',back&&back.y===''&&back.dy==='all'&&back.v>=200&&/All years:/.test(back.st||'')&&!/ais=/.test(back.q||'')&&back.other===0,{back});
await ev(`(()=>{const s=document.getElementById('ais-year');s.value='2015';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
await sleep(400);
await ev(`document.getElementById('map').scrollIntoView({block:'center'})`);
await sleep(400);
await shot('ais_map_2015.png',false);

let filtered=null;
for(let i=0;i<40;i++){
  filtered=await ev(`(()=>{
    if(document.getElementById('ais-ship'))return {dropdown:true};
    const d=document.querySelector('#cm-win details.cm-win-ship[data-vid="MV-0423"]');
    if(!d)return {missing:true,n:document.querySelectorAll('#cm-win details.cm-win-ship').length};
    if(!d.open)d.open=true;
    const name=d.querySelector('summary')?d.querySelector('summary').textContent:'';
    const open=(document.getElementById('ais-open')&&document.getElementById('ais-open').innerText)||'';
    const href=document.querySelector('#ais-open a')&&document.querySelector('#ais-open a').getAttribute('href');
    const page=d.querySelector('a[href="/vessels/MV-0423.html"]');
    const ids=[...document.querySelectorAll('#cm-win details.cm-win-ship')].map(el=>el.getAttribute('data-vid'));
    return {name,open,href,page:page&&page.getAttribute('href'),pageText:page&&page.textContent,once:ids.filter(id=>id==='MV-0423').length};
  })()`);
  if(filtered&&filtered.href==='/vessels/MV-0423.html'&&/Sharp/.test(filtered.name||'')&&/Sharp/.test(filtered.open||''))break;
  await sleep(300);
}
ok('ship list offers Hugh R. Sharp once and links to the vessel page',filtered&&!filtered.dropdown&&filtered.once===1&&/Sharp/.test(filtered.name||'')&&/Sharp/.test(filtered.open||'')&&filtered.href==='/vessels/MV-0423.html'&&filtered.page==='/vessels/MV-0423.html'&&/Sharp/.test(filtered.pageText||''),filtered);

const hostile=await ev(`(()=>{const row={file:'data/ais/2025/367063060.json',year:2025,mmsi:'367063060',vessel_id:'MV-0423',vessel_ids:['MV-0423'],name:'<img src=x onerror="window.__pwn=1">',first_utc:'2025-01-01T00:00:00Z',last_utc:'2025-12-31T00:00:00Z'};const fc={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:[[-70,40],[-200,10],[NaN,1],[-70.1,40.2],['-70',41]]},properties:{cruise_id:'<img>',year:2025,dates:'<b>nope</b>',type:'ais'}},{type:'Feature',geometry:{type:'LineString',coordinates:[[-75,38],[-74,39]]},properties:{cruise_id:'AIS-2025',year:2025,dates:'2025-01-01 to 2025-12-31',type:'ais'}},{type:'Feature',geometry:{type:'MultiPoint',coordinates:[[-76,36],[999,0]]},properties:{cruise_id:'AIS-2025-isolated',type:'ais_isolated_fixes'}}]};const c=RV.aisClean(fc,row);const d=document.createElement('div');d.textContent=c.line.properties.name;return {pts:c.line.geometry.coordinates[0].length,isol:c.points.geometry.coordinates.length,dates:c.line.properties.dates,html:d.innerHTML,img:!!d.querySelector('img')}})()`);
const rejected=await ev(`RV.aisLoadRow({file:'data/ais/../../../etc/passwd',year:2025,mmsi:'367063060',vessel_id:'MV-0423',vessel_ids:['MV-0423'],name:'x'}).then(()=>'loaded',e=>'rejected')`);
ok('hostile geometry and names are cleaned, and a caller cannot fetch an arbitrary path',hostile&&hostile.pts===2&&hostile.isol===1&&hostile.dates==='2025-01-01 to 2025-12-31'&&hostile.html.includes('&lt;img')&&!hostile.img&&rejected==='rejected',{hostile,rejected});
const overviewHostile=await ev(`(()=>{const c=RV.aisAllYearsClean({type:'FeatureCollection',features:[{type:'Feature',properties:{vid:'MV-0423',ids:'MV-0423 <img>',name:'<img src=x onerror="window.__pwn=1">',year:'2025',dates:'<b>nope</b>',cid:'AIS-2025',mmsi:'367063060'},geometry:{type:'LineString',coordinates:[[-70,40],[-200,10],[NaN,1],[-70.1,40.2]]}},{type:'Feature',properties:{vid:'../x',year:'2025',cid:'AIS-2025'},geometry:{type:'LineString',coordinates:[[0,0],[1,1]]}}]});const d=document.createElement('div');d.textContent=c.lines[0]?c.lines[0].properties.name:'';return {lines:c.lines.length,pts:c.lines[0]?c.lines[0].geometry.coordinates[0].length:0,name:d.innerHTML,img:!!d.querySelector('img'),pwn:window.__pwn||null,bad:c.lines.some(f=>String(f.properties.vid).indexOf('/')>=0)}})()`);
ok('all-years cleaner drops a bad vessel id and keeps names as text',overviewHostile&&overviewHostile.lines===1&&overviewHostile.pts===2&&overviewHostile.name.includes('&lt;img')&&!overviewHostile.img&&!overviewHostile.pwn&&overviewHostile.bad===false,overviewHostile);

const axeMap=await runAxe('map_classic.html?ais=2025',1500);
await revealUsWaters();
/* wait until that year is actually drawn, then axe again on the live layer */
let q2025=null;
for(let i=0;i<40;i++){
  q2025=await ev(`({y:document.getElementById('ais-panel').dataset.year,sel:document.getElementById('ais-year').value,v:+document.getElementById('ais-panel').dataset.vessels,on:document.getElementById('ais-on').checked,ww:document.getElementById('aisg-on').checked})`);
  if(q2025&&q2025.y==='2025'&&q2025.sel==='2025'&&q2025.v>100)break;
  await sleep(500);
}
ok('?ais=2025 still selects 2025 with both AIS layers on',q2025&&q2025.y==='2025'&&q2025.sel==='2025'&&q2025.v>100&&q2025.on&&q2025.ww,q2025);
const axeMapOn=await (async()=>{
  if(!fs.existsSync(axePath))return {n:-1};
  const ready=await ev('typeof axe==="function"');
  if(!ready)await t.send('Runtime.evaluate',{expression:fs.readFileSync(axePath,'utf8'),returnByValue:true});
  const r=await t.send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
  return (r.result&&r.result.result&&r.result.result.value)||{n:-1};
})();
ok('axe finds no WCAG 2.2 AA violations on the map with AIS on',axeMapOn&&axeMapOn.n===0,axeMapOn);
await shot('ais_map_axe.png',false);

await viewport(375,812,true);
await nav('map_classic.html',2000);
const narrow=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('map with the AIS controls reflows at 375px',typeof narrow==='number'&&narrow<=1,narrow);
await viewport(1280,900,false);

await nav('vessel.html?id=MV-0423',2000);
let ship=null;
for(let i=0;i<30;i++){
  ship=await ev(`({hid:document.getElementById('ais-tracks').hidden,h:document.querySelector('#ais-tracks h2')&&document.querySelector('#ais-tracks h2').textContent,years:document.getElementById('ais-vessel-year')&&document.getElementById('ais-vessel-year').options.length,y:document.getElementById('ais-vessel-year')&&document.getElementById('ais-vessel-year').value,st:document.getElementById('ais-vessel-status')&&document.getElementById('ais-vessel-status').innerText,attr:document.getElementById('ais-vessel-attr')&&document.getElementById('ais-vessel-attr').innerText,map:!!document.getElementById('ais-map')})`);
  if(ship&&!ship.hid&&ship.years===11&&/display points/.test(ship.st||'')&&!/Loading/.test(ship.st||''))break;
  await sleep(400);
}
ok('Hugh R. Sharp page lists AIS years and loads the latest year on its own map',ship&&ship.h==='AIS tracks'&&ship.years===11&&ship.y==='2025'&&/2025/.test(ship.st||'')&&/display points/.test(ship.st||'')&&/MarineCadastre\.gov/.test(ship.attr||''),ship);
await ev(`document.getElementById('ais-tracks').scrollIntoView({block:'start'})`);
await sleep(500);
await shot('ais_vessel_sharp.png',false);
const axeShip=await (async()=>{
  if(!fs.existsSync(axePath))return {n:-1};
  const ready=await ev('typeof axe==="function"');
  if(!ready)await t.send('Runtime.evaluate',{expression:fs.readFileSync(axePath,'utf8'),returnByValue:true});
  const r=await t.send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
  return (r.result&&r.result.result&&r.result.result.value)||{n:-1};
})();
ok('axe finds no WCAG 2.2 AA violations on the Hugh R. Sharp page',axeShip&&axeShip.n===0,axeShip);

await ev(`(()=>{const s=document.getElementById('ais-vessel-year');s.value='2015';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let v2015=null;
for(let i=0;i<20;i++){
  v2015=await ev(`document.getElementById('ais-vessel-status').innerText`);
  if(/2015 \(/.test(v2015||'')&&/display points/.test(v2015||''))break;
  await sleep(300);
}
ok('vessel page year picker loads 2015 for Sharp',/2015 \(/.test(v2015||''),v2015);

await nav('vessel.html?id=MV-0001',2500);
const none=await ev(`(()=>{const el=document.getElementById('ais-tracks');const reqs=performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.indexOf('/data/ais/20')>=0);return {hid:!!(el&&el.hidden),txt:el?el.textContent.length:null,reqs:reqs.length,has:!!el}})()`);
ok('a vessel with no AIS rows keeps the section hidden and does not fetch a track',none&&none.hid&&!none.txt&&none.reqs===0,none);

/* file:// : controls hidden, cruise-track switch still present. Capture dump-dom exit, timeout and stderr so a blocked local-file navigation is distinct from a loaded DOM with the wrong controls. */
function dumpLocalDom(fileUrl,budgetMs){
  return new Promise(resolve=>{
    const ud=path.join('/tmp','cdp-ais-file-'+process.pid+'-'+Date.now());
    fs.mkdirSync(ud,{recursive:true});
    let html='',stderr='',timedOut=false,settled=false,timer=null;
    const chrome=spawnChrome(['--headless=new','--no-sandbox','--allow-file-access-from-files','--user-data-dir='+ud,'--virtual-time-budget='+budgetMs,'--dump-dom',fileUrl],{stdio:['ignore','pipe','pipe'],userDataDir:ud});
    chrome.child.stdout.on('data',d=>{html+=d});
    chrome.child.stderr.on('data',d=>{stderr+=d});
    const finish=(exitCode,signal)=>{
      if(settled)return;settled=true;clearTimeout(timer);
      try{stopChrome(chrome)}finally{
      const text=html+'\n'+stderr;
      const blocked=/ERR_BLOCKED_BY_ADMINISTRATOR|ERR_ACCESS_DENIED|Not allowed to load local resource/i.test(text);
      const loaded=/<html[\s>]/i.test(html);
      resolve({html,stderr,exitCode,signal,timedOut,blocked,loaded});
      }
    };
    chrome.child.on('error',err=>{stderr+=String(err&&err.message||err);finish(null,'spawn-error')});
    chrome.child.on('close',(code,signal)=>finish(code,signal));
    timer=setTimeout(()=>{timedOut=true;try{stopChrome(chrome)}catch(e){}},20000);
  });
}
const fileDump=await dumpLocalDom('file://'+path.join(__ROOT,'map_classic.html'),6000);
const fileHtml=fileDump.html;
const fileControls=/opened as a local file/.test(fileHtml)&&/id="trk-on"/.test(fileHtml)&&/id="ais-controls"[^>]*hidden/.test(fileHtml);
ok('file:// map hides the AIS controls and keeps the cruise-track switch',fileDump.loaded&&!fileDump.blocked&&fileControls,{
  timedOut:fileDump.timedOut,exitCode:fileDump.exitCode,signal:fileDump.signal,blocked:fileDump.blocked,loaded:fileDump.loaded,htmlLength:fileHtml.length,
  stderr:String(fileDump.stderr||'').slice(-1200),
  reason:fileDump.blocked||!fileDump.loaded?(fileDump.timedOut?'file:// navigation timed out or was blocked':'file:// navigation did not load the page DOM'):(fileControls?null:'loaded DOM did not hide AIS controls or keep the cruise-track switch'),
  snippet:fileDump.blocked||!fileDump.loaded?String(fileDump.stderr||fileHtml).slice(0,500):fileHtml.slice(Math.max(0,fileHtml.indexOf('ais-panel')),fileHtml.indexOf('ais-panel')+500)
});

const fails=t.done('AIS');
fs.writeFileSync(path.join(__OUT,'ais_test_out.json'),JSON.stringify(t.R,null,1));
t.close();
process.exit(fails?1:0);
