import {fileURLToPath as __f2p} from 'node:url';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {start, sleep} from './lib.mjs';
import {spawnChrome, stopChrome} from './chrome.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';

const FILE=/^data\/ais_tracks\/tracks\/(MV-[0-9]{4})_IMO([0-9]{7})\.json$/;
const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
/* SHA-256 of lowercase words that must not appear. The words themselves are not stored. */
const NAME_HASHES=new Set([
 '8aa27f40201f446bbbc28266c61fc3ada12522422ef34f51ce733bd65960cf54',
 'bccba6a7c818a6d0c31a71542312dc7816cbf799d5e185b4ce9a96ec833ce6f7',
 '4e541aceede37c32519ea5177dd6f3c562a2408073f6038ffda9be09e121aac4',
 '9e08b457f4d95a6ac558cf1a3fae6d4ad46fcd8a2f10ce13c32fda042cd5845a',
 '45a4148ff1628ee7d2ca96d451ea70a86f8e3706d561266e7c14748685f942e9',
 '9bc0dd34691d17fa9ee26006712eb3acffa645cca675b0a67754fa3cd5fc722e',
 '0bb52a44f3f30f7ef78363829103e2e9d7f93f9e4e3ecb1a9814937dba1d013b',
 '93c6715134f201b699f443cf8c3a485143b1ee7aec20d6945c538a7ccb05eda7',
 '8420d30b644564f4d7bff4a9d5ce2fa7c10cd07b1e0149b75c5b55fce1181b25']);
function namesProvider(text){
 const words=String(text).toLowerCase().match(/[a-z]+/g)||[];
 for(const w of words){if(NAME_HASHES.has(createHash('sha256').update(w).digest('hex')))return true}
 return false;
}

const man=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/ais_tracks/manifest.json'),'utf8'));
const vessels=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/vessels.json'),'utf8'));
const byId=Object.fromEntries(vessels.map(v=>[v.id,v]));
const trackDir=path.join(__ROOT,'data/ais_tracks/tracks');
const files=fs.readdirSync(trackDir).filter(n=>n.endsWith('.json')).sort();
const ids=Object.keys(man.by_vessel_id||{}).sort();
const listed=(man.vessels||[]).map(v=>v.vessel_id).sort();
let bad=[],maxLatHealy=0,healyHi=0,checked=0;
for(const id of ids){
  const rel=man.by_vessel_id[id];
  const m=/^tracks\/(MV-[0-9]{4})_IMO([0-9]{7})\.json$/.exec(rel||'');
  const file=m?path.join(__ROOT,'data/ais_tracks',rel):'';
  if(!m||m[1]!==id||!fs.existsSync(file)){bad.push('file '+id+' '+rel);continue}
  if(man.by_imo[m[2]]!==id)bad.push('imo '+id);
  const ship=byId[id];
  if(!ship)bad.push('missing vessel '+id);
  else if(String(ship.imo||'')!==m[2])bad.push('imo mismatch '+id+' '+ship.imo);
  const fc=JSON.parse(fs.readFileSync(file,'utf8'));
  if(fc.vessel_id!==id||String(fc.imo)!==m[2])bad.push('header '+id);
  if(fc.source!=='AIS position data')bad.push('source '+id+' '+fc.source);
  if(!Array.isArray(fc.features)||!fc.features.length)bad.push('empty '+id);
  for(const f of fc.features||[]){
    checked++;
    const pr=f.properties||{},g=f.geometry||{};
    if(!['track','stay','fix'].includes(pr.kind)||!ISO.test(pr.start)||!ISO.test(pr.end))bad.push('props '+id);
    const coords=g.type==='Point'?[g.coordinates]:g.type==='MultiLineString'?(g.coordinates||[]).flat():['bad'];
    if(pr.kind==='track'&&g.type!=='MultiLineString')bad.push('geom '+id);
    if((pr.kind==='stay'||pr.kind==='fix')&&g.type!=='Point')bad.push('geom '+id);
    for(const p of coords){
      if(!Array.isArray(p)||Math.abs(p[0])>180||Math.abs(p[1])>90)bad.push('coord '+id);
      if(id==='MV-0398'&&p[1]>maxLatHealy)maxLatHealy=p[1];
      if(id==='MV-0398'&&p[1]>85)healyHi++;
    }
    if(bad.length>12)break;
  }
  if(bad.length>12)break;
}
const agulhas=path.join(trackDir,'MV-0013_IMO7628136.json');
const agShip=byId['MV-0013'];
const otherAg=byId['MV-0903'];
const readme=fs.readFileSync(path.join(__ROOT,'data/ais_tracks/README.md'),'utf8');
const app=fs.readFileSync(path.join(__ROOT,'assets/app.js'),'utf8');
const page=fs.readFileSync(path.join(__ROOT,'vessel.html'),'utf8');
const lic=fs.readFileSync(path.join(__ROOT,'DATA_LICENSE.md'),'utf8');
const slice=app.slice(app.indexOf('AIS position tracks, 2021'),app.indexOf('Expedition list'));
const idx=JSON.parse(fs.readFileSync(path.join(__ROOT,'data/ais/index.json'),'utf8'));
const coastal=[];
for(const [y,rows] of Object.entries(idx.years)){
  for(const r of rows){
    if(r.vessel_id==='MV-0988'||(r.vessel_ids||[]).includes('MV-0988'))coastal.push({...r,year:y});
  }
}
const siku=byId['MV-0988'];

const t0={checks:[]};
const ok0=(name,pass,info)=>t0.checks.push({name,pass:!!pass,info:info??null});
ok0('manifest lists 26 vessels and each track file exists, including S.A. Agulhas MV-0013',
  ids.length===26&&files.length===26&&listed.join()===ids.join()&&man.totals.vessels===26&&ids.includes('MV-0013')&&man.by_imo['7628136']==='MV-0013'&&fs.existsSync(agulhas)&&bad.length===0
  &&agShip&&agShip.name==='S.A. Agulhas'&&agShip.imo==='7628136'&&agShip.mmsi==='601048000'&&agShip.cs==='ZSAF'&&agShip.legacy_status==='out of service'&&agShip.status==='Retired'&&agShip.len===111.95&&agShip.gt==='6122'&&agShip.built==='1977'&&agShip.wikipedia==='https://en.wikipedia.org/wiki/S._A._Agulhas'&&agShip.wikidata==='Q2204545'&&!agShip.wiki
  &&otherAg&&otherAg.name==='SA Agulhus'&&!otherAg.imo,
  {ids:ids.length,files:files.length,bad:bad.slice(0,6),checked});
ok0('Healy file reaches the North Pole area, so the page has to clip it',maxLatHealy>89&&healyHi>10,{maxLatHealy,healyHi});
ok0('loader regex is the strict data/ais_tracks path and the new block does not build HTML from data',
  app.includes('const AISG_FILE=/^data\\/ais_tracks\\/tracks\\/(MV-[0-9]{4})_IMO([0-9]{7})\\.json$/')&&/function aisgLoad/.test(slice)&&/function aisgLoadAll/.test(slice)&&/attempt<3/.test(slice)&&!/innerHTML/.test(slice)&&/credentials:'same-origin'/.test(slice));
ok0('published notes name only AIS position data',
  /AIS position data/.test(readme)&&!namesProvider(readme)&&!namesProvider(slice)&&!namesProvider(lic)&&lic.includes('AIS position tracks, 2021 to 2025')&&lic.includes('Owned by ResearchVessels.org'));
ok0('Sikuliaq MMSI is 338417000 and the old coastal files stay loadable by vessel id',
  siku&&siku.mmsi==='338417000'&&siku.mmsi_former==='303364000'&&siku.imo==='9578945'
  &&coastal.length>=2&&coastal.every(r=>String(r.mmsi)==='303364000'&&r.file==='data/ais/'+r.year+'/303364000.json'&&fs.existsSync(path.join(__ROOT,r.file)))
  &&fs.readFileSync(path.join(__ROOT,'data/vessels.js'),'utf8').includes('"mmsi":"338417000","mmsi_former":"303364000"'),
  {mmsi:siku&&siku.mmsi,coastal:coastal.map(r=>r.file)});

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,viewport}=t;
t0.checks.forEach(c=>ok(c.name,c.pass,c.info));
const clean=()=>t.T.errors.filter(e=>!/Failed to load resource|net::|ERR_|Failed to fetch|maplibre|WebGL|GL_|gpu/i.test(e));

await viewport(1280,900,false);
await nav('index.html',800);

const hostile=await ev(`(()=>{
  const parsed=RV.aisgParseManifest({by_vessel_id:{'MV-0988':'tracks/MV-0988_IMO9578945.json','MV-0423':'../etc/passwd','MV-0112':'tracks/MV-0988_IMO9578945.json','MV-0013':'tracks/MV-0013_IMO7628136.json','not-an-id':'tracks/MV-0398_IMO9083380.json'},by_imo:{'9578945':'MV-0988','7628136':'MV-0398'}});
  const ids=Object.keys(parsed.vessels);
  const ent={vessel_id:'MV-0398',imo:'9083380',file:'data/ais_tracks/tracks/MV-0398_IMO9083380.json'};
  const fc={type:'FeatureCollection',features:[
    {type:'Feature',properties:{kind:'track',start:'2022-01-02T00:00Z',end:'2022-01-02T03:00Z',n:4,name:'<img src=x onerror="window.__pwn=1">'},geometry:{type:'MultiLineString',coordinates:[[[-170,80],[-169,84],[-168,89.9],[-150,70],[-149,71]],[[179,10],[-179,12]]]}},
    {type:'Feature',properties:{kind:'stay',start:'2022-01-03T00:00Z',end:'2022-01-04T00:00Z',n:2},geometry:{type:'Point',coordinates:[-170,89.95]}},
    {type:'Feature',properties:{kind:'fix',start:'2022-01-05T00:00Z',end:'2022-01-05T00:00Z',n:1},geometry:{type:'Point',coordinates:[-149,60.1]}},
    {type:'Feature',properties:{kind:'track',start:'<b>',end:'2022-01-01T00:00Z',n:1},geometry:{type:'LineString',coordinates:[[0,0],[1,1]]}}
  ]};
  const c=RV.aisgClean(fc,ent);
  const d=document.createElement('div');
  d.textContent=JSON.stringify(c);
  const lats=[];
  c.features.forEach(f=>{const g=f.geometry;if(g.type==='Point')lats.push(g.coordinates[1]);else g.coordinates.forEach(line=>line.forEach(p=>lats.push(p[1])))});
  return {ids,path:RV.aisgPath('MV-0988','9578945'),badPath:RV.aisgPath('../etc','9578945'),feats:c.features.map(f=>({k:f.properties.kind,y:f.properties.year,parts:f.geometry.type==='Point'?1:f.geometry.coordinates.length,n:f.geometry.type==='Point'?1:f.geometry.coordinates.map(l=>l.length)})),maxLat:Math.max(...lats,-1),html:d.innerHTML.includes('<img'),pwn:window.__pwn||null,name:c.features.some(f=>f.properties.name)};
})()`);
const rejected=await ev(`RV.aisgLoad('../MV-0988').then(()=>'loaded',e=>e&&e.message?e.message:'rejected')`);
const missing=await ev(`RV.aisgLoad('MV-0001').then(v=>v===null?'null':typeof v)`);
ok('hostile geometry is clipped and rebuilt, and a caller cannot pass a path',
  hostile&&hostile.ids.join()==='MV-0988'&&hostile.path==='data/ais_tracks/tracks/MV-0988_IMO9578945.json'&&hostile.badPath===''
  &&hostile.feats.length===2&&hostile.feats[0].k==='track'&&hostile.feats[0].parts===2&&hostile.feats[0].n.join()==='2,2'&&hostile.feats[1].k==='fix'
  &&hostile.maxLat<=85&&hostile.html===false&&!hostile.pwn&&hostile.name===false&&rejected==='bad ais vessel'&&missing==='null',
  {hostile,rejected,missing});

async function waitSpan(){
  let info=null;
  for(let i=0;i<40;i++){
    info=await ev(`(()=>{const host=document.getElementById('ais-span');const map=window.__aisgMap;const src=!!(map&&map.getSource&&map.getSource('aisg'));const fc=window.__aisgFC;let max=-90,lines=0,pts=0;if(fc)fc.features.forEach(f=>{const g=f.geometry;if(g.type==='Point'){pts++;if(g.coordinates[1]>max)max=g.coordinates[1]}else{lines++;g.coordinates.forEach(line=>line.forEach(p=>{if(p[1]>max)max=p[1]}))}});return {hid:!!(host&&host.hidden),h:document.querySelector('#ais-span h2')&&document.querySelector('#ais-span h2').textContent,src,lines,pts,max,st:document.getElementById('ais-span-status')&&document.getElementById('ais-span-status').textContent,note:document.getElementById('ais-span-text')&&document.getElementById('ais-span-text').textContent,attr:document.getElementById('ais-span-attr')&&document.getElementById('ais-span-attr').innerText,years:document.getElementById('ais-span-year')&&[...document.getElementById('ais-span-year').options].map(o=>o.value),drawn:map&&map.getLayer('aisg')?map.queryRenderedFeatures({layers:['aisg']}).length:0}})()`);
    if(info&&!info.hid&&info.src&&info.lines>0&&info.drawn>0)break;
    await sleep(400);
  }
  return info;
}

await nav('vessel.html?id=MV-0988',1800);
const sikuPage=await waitSpan();
let sikuId=null;
for(let i=0;i<30;i++){
  sikuId=await ev(`(()=>{const dts=[...document.querySelectorAll('#specs-dl dt')];const i=dts.findIndex(d=>d.textContent==='MMSI');const coastal=document.getElementById('ais-tracks');return {mmsi:i>=0?dts[i].nextElementSibling.textContent:null,coastHid:!!(coastal&&coastal.hidden),coastH:document.querySelector('#ais-tracks h2')&&document.querySelector('#ais-tracks h2').textContent,coastYears:document.getElementById('ais-vessel-year')&&document.getElementById('ais-vessel-year').options.length,menu:[...document.querySelectorAll('#rv-pagemenu a')].map(a=>a.textContent)}})()`);
  if(sikuId&&sikuId.coastHid===false&&sikuId.coastYears===2)break;
  await sleep(300);
}
ok('Sikuliaq page shows the 2021 to 2025 map and keeps the U.S. waters year map',
  sikuPage&&sikuPage.h==='AIS tracks, 2021 to 2025'&&sikuPage.lines>100&&sikuPage.pts>0&&sikuPage.max<=85&&/AIS position data/.test(sikuPage.attr||'')&&/about hourly/.test(sikuPage.note||'')&&sikuPage.years.includes('2021')&&sikuPage.years.includes('')
  &&sikuId&&sikuId.mmsi==='338417000'&&sikuId.coastHid===false&&sikuId.coastH==='AIS tracks'&&sikuId.coastYears===2&&sikuId.menu.includes('AIS')&&!sikuId.menu.includes('2021-2025'),
  {sikuPage,sikuId,err:clean().slice(0,4)});
await ev(`document.getElementById('ais-span').scrollIntoView({block:'start'})`);
await sleep(700);
await shot('ais_span_sikuliaq.png',false);

const pop=await ev(`(()=>{const map=window.__aisgMap;const feats=map.queryRenderedFeatures({layers:['aisg-hit','aisg-pt','aisg-fix']});const f=feats.find(x=>x.geometry);if(!f)return {none:true,n:feats.length};const c=f.geometry.type==='Point'?f.geometry.coordinates:f.geometry.coordinates[0];const px=map.project(c);const canvas=map.getCanvas();const r=canvas.getBoundingClientRect();canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+px.x,clientY:r.top+px.y}));const el=document.querySelector('#ais-span-map .maplibregl-popup-content');return {text:el?el.innerText:null,html:el?el.innerHTML.includes('<img')||el.innerHTML.includes('<script'):null,imgs:document.querySelectorAll('#ais-span-map .maplibregl-popup img, #ais-span-map .maplibregl-popup script').length}})()`);
ok('a track popup shows UTC dates as text',pop&&/UTC/.test(pop.text||'')&&/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z/.test(pop.text||'')&&pop.imgs===0&&pop.html===false,pop);

await nav('vessel.html?id=MV-1063',1800);
const th=await waitSpan();
await ev(`(()=>{const s=document.getElementById('ais-span-year');s.value='2023';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
await sleep(400);
const thYear=await ev(`({st:document.getElementById('ais-span-status').textContent,y:document.getElementById('ais-span-year').value,drawn:window.__aisgMap.queryRenderedFeatures({layers:['aisg']}).length})`);
const featCount=s=>{const m=/([\d,]+) track/.exec(s||'');return m?Number(m[1].replace(/,/g,'')):0};
const thAll=featCount(th&&th.st);
const thOne=featCount(thYear&&thYear.st);
ok('Thompson page colors a year at a time and still draws the track',
  th&&th.h==='AIS tracks, 2021 to 2025'&&th.lines>100&&th.drawn>0&&th.years.includes('2021')&&th.years.includes('2025')&&thYear&&thYear.y==='2023'&&/^2023:/.test(thYear.st||'')&&thYear.drawn>0&&thOne>0&&thOne<thAll,
  {th,thYear,thAll,thOne});
await ev(`document.getElementById('ais-span').scrollIntoView({block:'start'})`);
await sleep(600);
await shot('ais_span_thompson.png',false);

await nav('vessel.html?id=MV-0398',1800);
const healy=await waitSpan();
ok('Healy page draws the track with latitudes held to 85 degrees',
  healy&&healy.lines>50&&healy.drawn>0&&healy.max<=85&&healy.max>60,/AIS position data/.test(healy&&healy.attr||'')&&!/89\\.9/.test(JSON.stringify(healy&&healy.max)),
  {healy,err:clean().slice(0,4)});
await ev(`document.getElementById('ais-span').scrollIntoView({block:'start'})`);
await sleep(700);
await shot('ais_span_healy.png',false);

await nav('vessel.html?id=MV-0112',2200);
let both=null;
for(let i=0;i<40;i++){
  both=await ev(`(()=>{const map=window.__vesselMap;const span=document.getElementById('ais-span');const tracks=!!(map&&map.getSource&&map.getSource('tracks'));const label=document.querySelector('label[for="r2rtracks"]');return {tracks,label:label&&label.textContent,hid:!!(span&&span.hidden),h:document.querySelector('#ais-span h2')&&document.querySelector('#ais-span h2').textContent,n:tracks?map.querySourceFeatures('tracks').length:0,spanSrc:!!(window.__aisgMap&&window.__aisgMap.getSource('aisg'))}})()`);
  if(both&&both.tracks&&both.n>0&&both.spanSrc&&both.hid===false)break;
  await sleep(400);
}
ok('Atlantis keeps its cruise tracks and adds the 2021 to 2025 AIS map',
  both&&both.tracks&&both.n>0&&/Cruise tracks/.test(both.label||'')&&both.hid===false&&both.h==='AIS tracks, 2021 to 2025'&&both.spanSrc,
  both);

await nav('index.html',1800);
for(let i=0;i<25;i++){
  const ready=await ev(`typeof RV!=='undefined'&&typeof RV.aisgLoad==='function'`);
  if(ready===true)break;
  await sleep(200);
}
const retry=await ev(`(async()=>{let n=0;const orig=window.fetch;window.fetch=function(url,opt){const u=String(url);if(u.indexOf('MV-0988_IMO9578945')>=0){n++;if(n===1)return Promise.resolve({ok:false,status:503,json:async()=>({})})}return orig.call(this,url,opt)};try{const fc=await RV.aisgLoad('MV-0988');let max=-90;fc.features.forEach(f=>{const g=f.geometry;const pts=g.type==='Point'?[g.coordinates]:g.coordinates.flat();pts.forEach(p=>{if(p[1]>max)max=p[1]})});return {n,feats:fc.features.length,max,vid:fc.features[0].properties.vid}}finally{window.fetch=orig}})()`);
ok('a failed track fetch is retried, then clipped and tagged with the vessel id',retry&&retry.n>=2&&retry.feats>10&&retry.max<=85&&retry.vid==='MV-0988',retry);

await nav('map_classic.html',1500);
let mapIdle=null;
for(let i=0;i<50;i++){
  mapIdle=await ev(`(()=>{const reqs=performance.getEntriesByType('resource').map(r=>r.name);const years=[...document.getElementById('ais-year').options].map(o=>o.value);return {on:document.getElementById('aisg-on').checked,label:document.getElementById('aisg-h').textContent,years,first:years[0],firstLabel:document.getElementById('ais-year').options[0]&&document.getElementById('ais-year').options[0].textContent,reqs:reqs.filter(n=>n.indexOf('/data/ais_tracks/')>=0).length,overview:reqs.some(n=>n.includes('/data/ais/all_years.json')),attr:document.getElementById('aisg-attr').textContent,coast:document.getElementById('ais-on').checked,trk:document.getElementById('trk-on').checked,st:document.getElementById('aisg-status').textContent}})()`);
  if(mapIdle&&mapIdle.on&&mapIdle.coast&&mapIdle.reqs>0&&/2024:/.test(mapIdle.st||'')&&mapIdle.overview===false)break;
  await sleep(400);
}
ok('the fleet map loads Worldwide AIS on open without fetching all_years.json, with All years first on the hidden US waters year picker',mapIdle&&mapIdle.on===true&&mapIdle.coast===true&&mapIdle.trk===true&&mapIdle.reqs>0&&mapIdle.overview===false&&mapIdle.label==='Worldwide AIS, 2021 to 2025'&&mapIdle.first===''&&mapIdle.firstLabel==='All years'&&['2021','2022','2023','2024','2025'].every(y=>mapIdle.years.includes(y))&&mapIdle.attr==='Source: AIS position data.'&&/2024:/.test(mapIdle.st||''),mapIdle);

await ev(`(()=>{const w=document.querySelector('[data-hidden-for-poc]');if(w)w.classList.remove('d-none');const s=document.getElementById('ais-year');s.value='2022';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let coast=null;
for(let i=0;i<80;i++){
  coast=await ev(`({on:document.getElementById('ais-on').checked,y:document.getElementById('ais-panel').dataset.year,v:+document.getElementById('ais-panel').dataset.vessels,st:document.getElementById('ais-status').textContent})`);
  if(coast&&coast.on&&coast.y==='2022'&&coast.v>20&&/2022:/.test(coast.st||''))break;
  await sleep(500);
}
let world=null;
for(let i=0;i<80;i++){
  world=await ev(`(()=>{const map=window.__rvMap;const list=window.__wwFeatures||[];let max=-90,lines=0,pts=0;list.forEach(f=>{const g=f.geometry;if(g.type==='Point'){pts++;if(g.coordinates[1]>max)max=g.coordinates[1]}else{lines++;g.coordinates.forEach(line=>line.forEach(p=>{if(p[1]>max)max=p[1]}))}});const drawn=map&&map.getLayer('aisg')?map.queryRenderedFeatures({layers:['aisg']}).length:0;const coastDrawn=map&&map.getLayer('ais')?map.queryRenderedFeatures({layers:['ais']}).length:0;const ids=[...document.querySelectorAll('#cm-win details.cm-win-ship')].map(d=>d.getAttribute('data-vid'));const uniq=new Set(ids);return {on:document.getElementById('aisg-on').checked,lines,pts,max,drawn,coastDrawn,st:document.getElementById('aisg-status').textContent,dropdown:!!document.getElementById('ais-ship'),ships:ids.length,once:ids.length===uniq.size,healy:uniq.has('MV-0398'),siku:uniq.has('MV-0988'),sharp:uniq.has('MV-0423'),agulhas:uniq.has('MV-0013'),year:document.getElementById('cm-year')&&document.getElementById('cm-year').value,vis:map&&map.getLayer('aisg')&&map.getLayoutProperty('aisg','visibility'),coastVis:map&&map.getLayer('ais')&&map.getLayoutProperty('ais','visibility')}})()`);
  if(world&&world.on&&world.lines>100&&world.drawn>0&&world.healy&&world.siku&&world.sharp&&world.coastVis==='visible'&&world.year==='2024')break;
  await sleep(500);
}
ok('2022 shows U.S. waters and worldwide AIS together, and the 2024 ship list names manifest ships that have 2024 data',
  coast&&coast.y==='2022'&&coast.v>20&&world&&world.dropdown===false&&world.once&&world.lines>100&&world.pts>0&&world.max<=85&&world.drawn>0&&world.vis==='visible'&&world.coastVis==='visible'&&world.year==='2024'&&world.healy&&world.siku&&world.sharp&&world.agulhas===false&&/2024:/.test(world.st||'')&&/about hourly/.test(world.st||''),
  {coast,world,err:clean().slice(0,4)});
await ev(`document.getElementById('ais-on').click()`);
let aisOff=null;
for(let i=0;i<20;i++){
  aisOff=await ev(`(()=>{const map=window.__rvMap;return {on:document.getElementById('ais-on').checked,vis:map&&map.getLayer('ais')&&map.getLayoutProperty('ais','visibility')}})()`);
  if(aisOff&&aisOff.on===false&&aisOff.vis==='none')break;
  await sleep(200);
}
ok('turning off U.S. waters AIS hides that layer before the worldwide popup click',aisOff&&aisOff.on===false&&aisOff.vis==='none',aisOff);
const mapPop=await ev(`(()=>{
  const map=window.__rvMap;const P=window.__rvMapParse;
  document.querySelectorAll('.maplibregl-popup').forEach(el=>el.remove());
  const order=(P&&P.LINE_CLICK_ORDER)||['cruise-lines-hit','cruise-lines','aisg-hit','aisg-pt'];
  const layers=order.filter(l=>map.getLayer(l)&&map.getLayoutProperty(l,'visibility')!=='none');
  const coord=g=>{
    if(!g)return null;
    if(g.type==='Point')return g.coordinates;
    if(g.type==='LineString')return g.coordinates&&g.coordinates[0];
    if(g.type==='MultiLineString')return g.coordinates&&g.coordinates[0]&&g.coordinates[0][0];
    return Array.isArray(g.coordinates)&&typeof g.coordinates[0]==='number'?g.coordinates:null;
  };
  const feats=map.queryRenderedFeatures({layers:['aisg-hit','aisg-pt']});
  let hit=null;
  for(const f of feats){
    const c=coord(f.geometry);if(!c||typeof c[0]!=='number')continue;
    const px=map.project(c);
    const at=map.queryRenderedFeatures(px,{layers});
    const pick=P&&P.pickLineClick?P.pickLineClick(at,order):(at&&at[0]);
    const id=pick&&pick.layer&&pick.layer.id;
    if(id==='aisg-hit'||id==='aisg-pt'){hit=px;break}
  }
  if(!hit)return {none:true,n:feats.length};
  map.fire('click',{point:hit,lngLat:map.unproject(hit)});
  const el=document.querySelector('.maplibregl-popup-content');
  return {text:el?el.innerText:null,imgs:document.querySelectorAll('.maplibregl-popup img, .maplibregl-popup script').length};
})()`);
ok('a worldwide track popup names the ship and the UTC dates as text',mapPop&&/\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z/.test(mapPop.text||'')&&/AIS position data/.test(mapPop.text||'')&&mapPop.imgs===0&&mapPop.text.length>12,mapPop);
await ev(`document.getElementById('ais-on').click()`);
await sleep(800);
await ev(`(()=>{document.querySelectorAll('.maplibregl-popup').forEach(el=>el.remove())})()`);
await viewport(1440,1700,false);
await ev(`document.getElementById('ais-panel').scrollIntoView({block:'start'})`);
await sleep(900);
await shot('ais_map_both_2022.png',false);

await ev(`(()=>{const s=document.getElementById('cm-year');s.value='2022';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let joined=null;
for(let i=0;i<80;i++){
  joined=await ev(`(()=>{
    const rows=[...document.querySelectorAll('#cm-win details.cm-win-ship')];
    const ids=rows.map(d=>d.getAttribute('data-vid'));
    const uniq=new Set(ids);
    const one=id=>ids.filter(x=>x===id).length;
    const healy=document.querySelector('#cm-win details.cm-win-ship[data-vid="MV-0398"]');
    const sharp=document.querySelector('#cm-win details.cm-win-ship[data-vid="MV-0423"]');
    return {
      year:document.getElementById('cm-year')&&document.getElementById('cm-year').value,
      n:ids.length, once:ids.length===uniq.size&&ids.length>0,
      healy:uniq.has('MV-0398'), siku:uniq.has('MV-0988'), sharp:uniq.has('MV-0423'),
      healyOnce:one('MV-0398'), sharpOnce:one('MV-0423'),
      healyUs:healy&&healy.getAttribute('data-us'),
      sharpUs:sharp&&sharp.getAttribute('data-us'),
      sharpDrawn:sharp&&sharp.getAttribute('data-drawn'),
      us:document.querySelectorAll('#cm-win details.cm-win-ship[data-us="1"]').length,
      st:document.getElementById('aisg-status')&&document.getElementById('aisg-status').textContent
    };
  })()`);
  if(joined&&joined.year==='2022'&&joined.n>26&&joined.once&&joined.us>20&&joined.healy&&joined.siku&&joined.sharp&&joined.healyUs==='1'&&joined.sharpUs==='1'&&/2022:/.test(joined.st||''))break;
  await sleep(500);
}
ok('the same year lists each ship once, including US waters ships and ships that also have an R2R or worldwide track',
  joined&&joined.year==='2022'&&joined.n>26&&joined.once&&joined.us>20
  &&joined.healyOnce===1&&joined.sharpOnce===1&&joined.healyUs==='1'&&joined.sharpUs==='1'
  &&joined.siku&&/2022:/.test(joined.st||''),
  joined);

await ev(`(()=>{const s=document.getElementById('cm-year');s.value='2025';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let y2025=null;
for(let i=0;i<80;i++){
  y2025=await ev(`(()=>{
    const ids=[...document.querySelectorAll('#cm-win details.cm-win-ship')].map(d=>d.getAttribute('data-vid'));
    const row=document.querySelector('#cm-win details.cm-win-ship[data-vid="MV-0013"]');
    return {
      year:document.getElementById('cm-year')&&document.getElementById('cm-year').value,
      n:ids.filter(id=>id==='MV-0013').length,
      drawn:row&&row.getAttribute('data-drawn'),
      name:row&&row.querySelector('summary')&&row.querySelector('summary').textContent,
      st:document.getElementById('aisg-status')&&document.getElementById('aisg-status').textContent
    };
  })()`);
  if(y2025&&y2025.year==='2025'&&y2025.n===1&&/2025:/.test(y2025.st||''))break;
  await sleep(500);
}
ok('2025 lists S.A. Agulhas once from AIS, a ship with no row in 2024',
  y2025&&y2025.year==='2025'&&y2025.n===1&&y2025.drawn==='ais'&&/Agulhas/.test(y2025.name||'')&&/2025:/.test(y2025.st||''),
  y2025);

await nav('vessel.html?id=MV-0013',1800);
const agSpan=await waitSpan();
let agPage=null;
for(let i=0;i<30;i++){
  agPage=await ev(`(()=>{const dts=[...document.querySelectorAll('#specs-dl dt')];const val=l=>{const i=dts.findIndex(d=>d.textContent===l);return i>=0?dts[i].nextElementSibling.textContent:null};const wiki=document.querySelector('a[href="https://en.wikipedia.org/wiki/S._A._Agulhas"]');const pill=document.querySelector('[data-status]');const more=document.getElementById('vx-more');return {h1:document.querySelector('h1')&&document.querySelector('h1').textContent,imo:val('IMO'),mmsi:val('MMSI'),cs:val('Call sign'),len:val('Length'),gt:val('Gross tonnage'),built:val('Year built'),status:pill&&pill.getAttribute('data-status'),basis:document.querySelector('#specs')&&document.querySelector('#specs').innerText,wiki:wiki?{target:wiki.getAttribute('target'),rel:wiki.getAttribute('rel')}:null,hist:more?more.innerText:''}})()`);
  if(agPage&&agPage.imo==='7628136'&&agPage.hist&&agPage.hist.includes('Alang'))break;
  await sleep(300);
}
ok('S.A. Agulhas page shows the 2025 track, Retired status, and history',
  agSpan&&agSpan.h==='AIS tracks, 2021 to 2025'&&agSpan.lines>0&&agSpan.drawn>0&&agSpan.years.includes('2025')&&agSpan.max<=85
  &&agPage&&agPage.h1==='S.A. Agulhas'&&agPage.imo==='7628136'&&agPage.mmsi==='601048000'&&agPage.cs==='ZSAF'&&agPage.len==='111.95 m'&&agPage.gt==='6122'&&agPage.built==='1977'&&agPage.status==='Retired'
  &&/broken up/.test(agPage.basis||'')&&/J\*S Maritime Partners/.test(agPage.hist||'')&&/Mitsubishi Heavy Industries/.test(agPage.hist||'')&&/2026-04-16/.test(agPage.hist||'')
  &&agPage.wiki&&agPage.wiki.target==='_blank'&&/noopener/.test(agPage.wiki.rel||''),
  {agSpan,agPage});
await ev(`document.getElementById('ais-span').scrollIntoView({block:'start'})`);
await sleep(600);
await shot('ais_span_agulhas.png',false);

await nav('vessel.html?id=MV-0001',1500);
const none=await ev(`(()=>{const el=document.getElementById('ais-span');const reqs=performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.indexOf('/data/ais_tracks/tracks/')>=0);return {hid:!!(el&&el.hidden),txt:el?el.textContent.trim():null,reqs}})()`);
ok('a vessel that is not in the manifest keeps the section hidden and does not fetch a track file',none&&none.hid&&!none.txt&&none.reqs.length===0,none);

/* Capture dump-dom exit, timeout and stderr so a blocked local-file navigation is distinct from a loaded DOM with the wrong controls. */
function dumpLocalDom(fileUrl,budgetMs){
  return new Promise(resolve=>{
    const ud=path.join('/tmp','cdp-ais-tracks-file-'+process.pid+'-'+Date.now());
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
const fileDump=await dumpLocalDom('file://'+path.join(__ROOT,'vessel.html')+'?id=MV-0988',8000);
const fileHtml=fileDump.html;
const fileHidden=/id="ais-span"[^>]*hidden/.test(fileHtml);
ok('file:// vessel page leaves the 2021 to 2025 section hidden',fileDump.loaded&&!fileDump.blocked&&fileHidden,{
  timedOut:fileDump.timedOut,exitCode:fileDump.exitCode,signal:fileDump.signal,blocked:fileDump.blocked,loaded:fileDump.loaded,htmlLength:fileHtml.length,
  stderr:String(fileDump.stderr||'').slice(-1200),
  reason:fileDump.blocked||!fileDump.loaded?(fileDump.timedOut?'file:// navigation timed out or was blocked':'file:// navigation did not load the page DOM'):(fileHidden?null:'loaded DOM did not leave the 2021 to 2025 section hidden'),
  snippet:fileDump.blocked||!fileDump.loaded?String(fileDump.stderr||fileHtml).slice(0,500):fileHtml.slice(Math.max(0,fileHtml.indexOf('ais-span')),fileHtml.indexOf('ais-span')+180)
});

const fails=t.done('AIS tracks 2021-2025');
fs.mkdirSync(__OUT,{recursive:true});
fs.writeFileSync(path.join(__OUT,'ais_tracks_test_out.json'),JSON.stringify(t.R,null,1));
t.close();
process.exit(fails?1:0);
