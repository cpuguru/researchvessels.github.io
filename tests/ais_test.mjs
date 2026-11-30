import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {start, sleep} from './lib.mjs';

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
ok('no .js wrapper was added for AIS tracks',fs.readdirSync(path.join(__ROOT,'data/ais')).every(n=>n==='index.json'||/^\d{4}$/.test(n)));

const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].html||'')+(v.nodes[0]&&v.nodes[0].target||[]).join(' ')}))}))`;
async function runAxe(page,wait){
  await nav(page,wait);
  if(!fs.existsSync(axePath))return {n:-1,rules:[{id:'axe-missing'}]};
  const ready=await ev('typeof axe==="function"||typeof axe==="object"');
  if(!ready||ready.__err)await t.send('Runtime.evaluate',{expression:fs.readFileSync(axePath,'utf8'),returnByValue:true});
  const r=await t.send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
  return (r.result&&r.result.result&&r.result.result.value)||{n:-1,err:r.result&&r.result.exceptionDetails&&r.result.exceptionDetails.text};
}

await viewport(1280,900,false);
await nav('map.html',2500);
let before=await ev(`performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/data/ais/'))`);
let st=await ev(`({on:document.getElementById('ais-on').checked,year:document.getElementById('ais-year').value,n:document.getElementById('ais-year').options.length,label:document.querySelector('label[for="ais-year"]').textContent,ship:!!document.querySelector('label[for="ais-ship"]'),attr:document.getElementById('ais-attr').innerText,file:document.getElementById('ais-file').hidden,trk:document.getElementById('trk-on').checked})`);
ok('map does not download AIS until the layer is turned on',Array.isArray(before)&&before.length===0&&st&&!st.on&&st.year==='2025'&&st.n===11&&st.trk,{before,st});
ok('year control is labelled and the Marine Cadastre credit is next to the layer',st&&st.label==='Year'&&st.ship&&/MarineCadastre\.gov/.test(st.attr)&&/U\.S\. waters only/.test(st.attr)&&/thinned for display/.test(st.attr),st&&st.attr);

await ev(`document.getElementById('ais-on').click()`);
let loaded=null;
for(let i=0;i<40;i++){
  loaded=await ev(`({on:document.getElementById('ais-on').checked,y:document.getElementById('ais-panel').dataset.year,v:+document.getElementById('ais-panel').dataset.vessels,st:document.getElementById('ais-status').innerText,busy:document.getElementById('ais-panel').getAttribute('aria-busy')})`);
  if(loaded&&loaded.v>100&&/2025:/.test(loaded.st||''))break;
  await sleep(500);
}
const aisReqs=await ev(`performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/data/ais/'))`);
const only2025=aisReqs.filter(n=>/\/data\/ais\/(?!index\.json|2025\/)/.test(n));
let drawn=0;
for(let i=0;i<10;i++){drawn=await ev(`window.__rvMap&&window.__rvMap.getSource('ais')?window.__rvMap.querySourceFeatures('ais').length:0`);if(drawn>0)break;await sleep(300)}
ok('turning AIS on loads 2025 only (index plus that year) and draws the lines',loaded&&loaded.on&&loaded.y==='2025'&&loaded.v>=140&&/display points/.test(loaded.st)&&drawn>0&&aisReqs.some(n=>n.includes('/data/ais/index.json'))&&aisReqs.some(n=>n.includes('/data/ais/2025/'))&&only2025.length===0,{loaded,drawn,reqs:aisReqs.length,other:only2025.slice(0,3),err:clean().slice(0,3)});
await ev(`document.getElementById('map').scrollIntoView({block:'center'})`);
await sleep(600);
await shot('ais_map_2025.png',false);

await ev(`(()=>{const s=document.getElementById('ais-year');s.value='2015';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let y2015=null;
for(let i=0;i<40;i++){
  y2015=await ev(`({y:document.getElementById('ais-panel').dataset.year,v:+document.getElementById('ais-panel').dataset.vessels,st:document.getElementById('ais-status').innerText})`);
  if(y2015&&y2015.y==='2015'&&y2015.v>100&&/2015:/.test(y2015.st||''))break;
  await sleep(500);
}
const req2015=await ev(`performance.getEntriesByType('resource').some(r=>r.name.includes('/data/ais/2015/'))`);
ok('year picker loads 2015',y2015&&y2015.y==='2015'&&y2015.v>=120&&req2015===true,{y2015,req2015});
await ev(`document.getElementById('map').scrollIntoView({block:'center'})`);
await sleep(400);
await shot('ais_map_2015.png',false);

const filtered=await ev(`(()=>{const s=document.getElementById('ais-ship');const o=[...s.options].find(x=>x.value==='MV-0423');if(!o)return {missing:true,n:s.options.length};s.value='MV-0423';s.dispatchEvent(new Event('change',{bubbles:true}));const src=window.__ais;return {name:o.textContent,open:(document.getElementById('ais-open').innerText||''),href:document.querySelector('#ais-open a')&&document.querySelector('#ais-open a').getAttribute('href')}})()`);
ok('vessel filter offers Hugh R. Sharp and links to the vessel page',filtered&&/Sharp/.test(filtered.name||'')&&/Sharp/.test(filtered.open||'')&&filtered.href==='vessel.html?id=MV-0423',filtered);

const hostile=await ev(`(()=>{const row={file:'data/ais/2025/367063060.json',year:2025,mmsi:'367063060',vessel_id:'MV-0423',vessel_ids:['MV-0423'],name:'<img src=x onerror="window.__pwn=1">',first_utc:'2025-01-01T00:00:00Z',last_utc:'2025-12-31T00:00:00Z'};const fc={type:'FeatureCollection',features:[{type:'Feature',geometry:{type:'LineString',coordinates:[[-70,40],[-200,10],[NaN,1],[-70.1,40.2],['-70',41]]},properties:{cruise_id:'<img>',year:2025,dates:'<b>nope</b>',type:'ais'}},{type:'Feature',geometry:{type:'LineString',coordinates:[[-75,38],[-74,39]]},properties:{cruise_id:'AIS-2025',year:2025,dates:'2025-01-01 to 2025-12-31',type:'ais'}},{type:'Feature',geometry:{type:'MultiPoint',coordinates:[[-76,36],[999,0]]},properties:{cruise_id:'AIS-2025-isolated',type:'ais_isolated_fixes'}}]};const c=RV.aisClean(fc,row);const d=document.createElement('div');d.textContent=c.line.properties.name;return {pts:c.line.geometry.coordinates[0].length,isol:c.points.geometry.coordinates.length,dates:c.line.properties.dates,html:d.innerHTML,img:!!d.querySelector('img')}})()`);
const rejected=await ev(`RV.aisLoadRow({file:'data/ais/../../../etc/passwd',year:2025,mmsi:'367063060',vessel_id:'MV-0423',vessel_ids:['MV-0423'],name:'x'}).then(()=>'loaded',e=>'rejected')`);
ok('hostile geometry and names are cleaned, and a caller cannot fetch an arbitrary path',hostile&&hostile.pts===2&&hostile.isol===1&&hostile.dates==='2025-01-01 to 2025-12-31'&&hostile.html.includes('&lt;img')&&!hostile.img&&rejected==='rejected',{hostile,rejected});

const axeMap=await runAxe('map.html?ais=2025',1500);
/* wait until the year is actually drawn, then axe again on the live layer */
for(let i=0;i<40;i++){
  const v=await ev(`+document.getElementById('ais-panel').dataset.vessels`);
  if(v>100)break;
  await sleep(500);
}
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
await nav('map.html',2000);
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

/* file:// : controls hidden, cruise-track switch still present. */
const fileHtml=await new Promise(resolve=>{
  const chrome=spawn('google-chrome',['--headless=new','--no-sandbox','--allow-file-access-from-files','--virtual-time-budget=6000','--dump-dom','file://'+path.join(__ROOT,'map.html')],{stdio:['ignore','pipe','pipe']});
  let out='';chrome.stdout.on('data',d=>out+=d);chrome.on('close',()=>resolve(out));
  setTimeout(()=>{try{chrome.kill()}catch(e){}},20000);
});
ok('file:// map hides the AIS controls and keeps the cruise-track switch',/opened as a local file/.test(fileHtml)&&/id="trk-on"/.test(fileHtml)&&/id="ais-controls"[^>]*hidden/.test(fileHtml),fileHtml.slice(fileHtml.indexOf('ais-panel'),fileHtml.indexOf('ais-panel')+500));

const fails=t.done('AIS');
fs.writeFileSync(path.join(__OUT,'ais_test_out.json'),JSON.stringify(t.R,null,1));
t.close();
process.exit(fails?1:0);
