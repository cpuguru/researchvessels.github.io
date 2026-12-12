// One pinned MapLibre GL JS version on every page that loads it, plus a
// headless smoke of each map: canvas, layers, popup click, no console errors.
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath as __f2p} from 'node:url';
import {start, sleep} from './lib.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8831/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const PIN='5.24.1';
const PIN_CSS='https://unpkg.com/maplibre-gl@'+PIN+'/dist/maplibre-gl.css';
const PIN_JS='https://unpkg.com/maplibre-gl@'+PIN+'/dist/maplibre-gl.js';
const PIN_CSS_SRI='sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK';
const PIN_JS_SRI='sha384-nXMl9YiLoSG5KBPTFgvxVuIqQQcqIvo0bFrvoEaGJC6r7IibIzF1S36Zbf/sKBtL';
const ML_RE=/https:\/\/unpkg\.com\/maplibre-gl@([0-9.]+)\/dist\/maplibre-gl\.(css|js)/g;
const SKIP=new Set(['.git','node_modules','archive','data','tests','video']);

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,viewport,send}=t;
const clean=()=>t.T.errors.filter(e=>!/Failed to load resource|net::|ERR_|Failed to fetch|maplibre|WebGL|GL_|gpu|tile|AbortError|aborted a request/i.test(e));
const pages=[];

function walk(dir,out){
 for(const name of fs.readdirSync(dir)){
  if(SKIP.has(name))continue;
  const p=path.join(dir,name);
  const st=fs.statSync(p);
  if(st.isDirectory())walk(p,out);
  else if(/\.(html|js|css|py|mjs)$/i.test(name))out.push(p);
 }
}
const files=[];
walk(__ROOT,files);
const rel=p=>path.relative(__ROOT,p).split(path.sep).join('/');
const hits=[];
const htmlSri=[];
for(const f of files){
 const s=fs.readFileSync(f,'utf8');
 const name=rel(f);
 let m;ML_RE.lastIndex=0;
 while((m=ML_RE.exec(s)))hits.push({file:name,ver:m[1],kind:m[2],url:m[0]});
 if(/\.(html)$/i.test(name)){
  const tags=s.match(/<(?:script|link)\b[^>]*>/gi)||[];
  for(const tag of tags){
   if(!/unpkg\.com\/maplibre-gl@/.test(tag))continue;
   const ver=(/maplibre-gl@([0-9.]+)/.exec(tag)||[])[1]||'';
   const sri=(/\bintegrity="(sha384-[^"]+)"/.exec(tag)||[])[1]||'';
   const cross=/\bcrossorigin="anonymous"/.test(tag);
   htmlSri.push({file:name,ver,sri,cross,css:/maplibre-gl\.css/.test(tag),js:/maplibre-gl\.js/.test(tag),tag:tag.slice(0,120)});
  }
 }
}
const vers=[...new Set(hits.map(h=>h.ver))].sort();
ok('every MapLibre URL is unpkg '+PIN,hits.length>0&&hits.every(h=>h.ver===PIN)&&vers.join()===PIN,{n:hits.length,vers,hits});
ok('HTML MapLibre tags use the pinned integrity hashes and crossorigin=anonymous',
  htmlSri.length>0&&htmlSri.every(x=>{
   const want=x.css?PIN_CSS_SRI:PIN_JS_SRI;
   return x.ver===PIN&&x.sri===want&&x.cross;
  }),htmlSri);
const ga=fs.readFileSync(path.join(__ROOT,'assets/globe-anim.js'),'utf8');
ok('home globe injector pins the same unpkg build and hashes',
  ga.includes("const ML_CSS='"+PIN_CSS+"'")&&ga.includes("const ML_JS='"+PIN_JS+"'")
  &&ga.includes("const ML_CSS_SRI='"+PIN_CSS_SRI+"'")&&ga.includes("const ML_JS_SRI='"+PIN_JS_SRI+"'"));
const plat=fs.readFileSync(path.join(__ROOT,'platform.html'),'utf8');
ok('platform.html does not load MapLibre (no map on that page)',!/maplibre-gl/.test(plat));
const gen=fs.readFileSync(path.join(__ROOT,'tools/build_vessel_pages.py'),'utf8');
ok('vessel page generator does not emit MapLibre tags',!/maplibre/i.test(gen));
const staticV=fs.readFileSync(path.join(__ROOT,'vessels/MV-0423.html'),'utf8');
ok('static vessel record pages do not load MapLibre',!/maplibre-gl/.test(staticV));

function clickExpr(mapExpr,layers,rootSel){
 const layersJs=JSON.stringify(layers);
 const root=rootSel?`document.querySelector(${JSON.stringify(rootSel)})||document`:'document';
 return `(()=>{const map=${mapExpr};if(!map||!map.queryRenderedFeatures)return {none:true,why:'no-map'};
  ${root}.querySelectorAll('.maplibregl-popup').forEach(el=>el.remove());
  const layers=${layersJs};
  const have=layers.filter(l=>map.getLayer&&map.getLayer(l));
  if(!have.length)return {none:true,why:'no-layer',layers};
  const feats=map.queryRenderedFeatures({layers:have});
  const f=feats.find(x=>x.geometry);
  if(!f)return {none:true,why:'no-feat',n:feats.length,have};
  let c=f.geometry.coordinates;
  while(Array.isArray(c)&&Array.isArray(c[0]))c=c[0];
  const px=map.project(c);
  const canvas=map.getCanvas();
  const r=canvas.getBoundingClientRect();
  canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+px.x,clientY:r.top+px.y}));
  const el=${root}.querySelector('.maplibregl-popup-content');
  return {n:feats.length,have,text:el?el.innerText:null,html:el?!!(el.querySelector('img,script,[onerror]')):null,ver:window.maplibregl&&maplibregl.version}})()`;
}

async function waitFor(fn,ms=25000,step=400){
 const t0=Date.now();
 let last=null;
 while(Date.now()-t0<ms){
  last=await fn();
  if(last&&last.ok)return last;
  await sleep(step);
 }
 return last;
}

function pageResult(id,pass,info){
 pages.push({id,pass:!!pass,info:info||null});
 ok(id,pass,info);
 console.log('PAGE '+id+' pass='+(pass?'yes':'no')+' '+JSON.stringify(info));
}

await viewport(1280,900,false);
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});

/* map.html: the default ship map pins the same MapLibre build. */
await nav('map.html',800);
const mapPinNow=await ev(`(()=>{const tag=document.querySelector('script[src*="maplibre-gl"]');return {ver:window.maplibregl&&maplibregl.version,src:tag&&tag.getAttribute('src'),sri:tag&&tag.getAttribute('integrity')}})()`);
const mapPin=!!(mapPinNow&&/maplibre-gl@5\.24\.1\//.test(mapPinNow.src||'')&&mapPinNow.sri===PIN_JS_SRI);
pageResult('map.html pinned to '+PIN,mapPin,{ver:mapPinNow&&mapPinNow.ver,src:mapPinNow&&mapPinNow.src,sri:mapPinNow&&mapPinNow.sri});

/* map_classic.html: previous fleet map, worldwide AIS on by default. */
await nav('map_classic.html',1800);
const mapReady=await waitFor(async()=>{
 const s=await ev(`(()=>{const map=window.__rvMap;const tag=document.querySelector('script[src*="maplibre-gl"]');
  let layers=[];try{layers=(map&&map.getStyle&&map.getStyle()&&map.getStyle().layers||[]).map(l=>l.id)}catch(e){}
  const vis=id=>map&&map.getLayer(id)&&map.getLayoutProperty(id,'visibility');
  let drawn=0;try{if(map&&map.getLayer('aisg'))drawn=map.queryRenderedFeatures({layers:['aisg','aisg-hit','aisg-pt']}).length}catch(e){}
  return {ver:window.maplibregl&&maplibregl.version,src:tag&&tag.getAttribute('src'),sri:tag&&tag.getAttribute('integrity'),
   loaded:!!(map&&map.loaded&&map.loaded()),canvas:!!(map&&map.getCanvas&&map.getCanvas()),
   cw:map&&map.getCanvas()&&map.getCanvas().clientWidth,layers,drawn,aisg:vis('aisg'),ok:!!(map&&map.loaded&&map.loaded()&&map.getCanvas()&&map.getCanvas().clientWidth>100&&drawn>0)}})()`);
 return s&&!s.__err?s:null;
},35000);
let mapPop=null;
if(mapReady&&mapReady.ok){
 for(let i=0;i<8;i++){
  mapPop=await ev(clickExpr('window.__rvMap',['aisg-hit','aisg-pt','aisg-fix','cruise-lines-hit']));
  if(mapPop&&mapPop.text)break;
  await sleep(400);
 }
}
const mapErr=clean();
const mapFn=!!(mapReady&&mapReady.ok&&mapPop&&mapPop.text&&mapPop.html===false&&mapErr.length===0);
pageResult('map_classic.html layers, popup, no console errors',mapFn,
  {ver:mapReady&&mapReady.ver,src:mapReady&&mapReady.src,loaded:mapReady&&mapReady.loaded,layers:mapReady&&mapReady.layers,drawn:mapReady&&mapReady.drawn,popup:mapPop&&mapPop.text&&String(mapPop.text).slice(0,160),err:mapErr.slice(0,6)});

/* Interactive vessel page: cruise-track map plus worldwide AIS map. */
await nav('vessel.html?id=MV-0423',2000);
const vesReady=await waitFor(async()=>{
 const s=await ev(`(()=>{const map=window.__vesselMap;const tag=document.querySelector('script[src*="maplibre-gl"]');
  let layers=[];try{layers=(map&&map.getStyle&&map.getStyle()&&map.getStyle().layers||[]).map(l=>l.id)}catch(e){}
  const pin=document.querySelector('.rv-home-pin');
  let drawn=0;try{const ls=['r2rports','tracks','tracks-hit'].filter(l=>map&&map.getLayer&&map.getLayer(l));if(ls.length)drawn=map.queryRenderedFeatures({layers:ls}).length}catch(e){}
  return {ver:window.maplibregl&&maplibregl.version,src:tag&&tag.getAttribute('src'),sri:tag&&tag.getAttribute('integrity'),
   loaded:!!(map&&map.loaded&&map.loaded()),canvas:!!(map&&map.getCanvas&&map.getCanvas()),
   cw:map&&map.getCanvas()&&map.getCanvas().clientWidth,layers,drawn,pin:!!pin,
   ok:!!(map&&map.loaded&&map.loaded()&&map.getCanvas()&&map.getCanvas().clientWidth>100)}})()`);
 return s&&!s.__err?s:null;
},25000);
let vesPop=null;
if(vesReady&&vesReady.ok){
 vesPop=await ev(`(()=>{const pin=document.querySelector('.rv-home-pin');if(pin){pin.click();const el=document.querySelector('.maplibregl-popup-content');if(el&&el.innerText)return {via:'pin',text:el.innerText,html:!!el.querySelector('img,script,[onerror]')}}return {via:'none'}})()`);
 if(!vesPop||!vesPop.text){
  for(let i=0;i<8;i++){
   vesPop=await ev(clickExpr('window.__vesselMap',['r2rports','tracks-hit','tracks']));
   if(vesPop&&vesPop.text)break;
   await sleep(400);
  }
 }
}
const vesErr=clean();
const vesFn=!!(vesReady&&vesReady.ok&&vesPop&&vesPop.text&&vesPop.html===false&&vesErr.length===0);
const vesPin=!!(vesReady&&/maplibre-gl@5\.24\.1\//.test(vesReady.src||'')&&vesReady.sri===PIN_JS_SRI);
pageResult('vessel.html?id=MV-0423 layers, popup, no console errors',vesFn,
  {ver:vesReady&&vesReady.ver,src:vesReady&&vesReady.src,loaded:vesReady&&vesReady.loaded,layers:vesReady&&vesReady.layers,drawn:vesReady&&vesReady.drawn,popup:vesPop&&vesPop.text&&String(vesPop.text).slice(0,160),err:vesErr.slice(0,6)});
pageResult('vessel.html?id=MV-0423 pinned to '+PIN,vesPin,{ver:vesReady&&vesReady.ver,src:vesReady&&vesReady.src,sri:vesReady&&vesReady.sri});

await nav('vessel.html?id=MV-0988',2000);
const sikuReady=await waitFor(async()=>{
 const s=await ev(`(()=>{const map=window.__aisgMap;let drawn=0;try{if(map&&map.getLayer('aisg'))drawn=map.queryRenderedFeatures({layers:['aisg','aisg-hit','aisg-pt','aisg-fix']}).length}catch(e){}
  return {ver:window.maplibregl&&maplibregl.version,loaded:!!(map&&map.loaded&&map.loaded()),canvas:!!(map&&map.getCanvas&&map.getCanvas()),
   cw:map&&map.getCanvas()&&map.getCanvas().clientWidth,drawn,h:document.querySelector('#ais-span h2')&&document.querySelector('#ais-span h2').textContent,
   ok:!!(map&&map.loaded&&map.loaded()&&drawn>0)}})()`);
 return s&&!s.__err?s:null;
},30000);
await ev(`document.getElementById('ais-span')&&document.getElementById('ais-span').scrollIntoView({block:'center'})`);
await sleep(600);
let sikuPop=null;
if(sikuReady&&sikuReady.ok){
 for(let i=0;i<8;i++){
  sikuPop=await ev(clickExpr('window.__aisgMap',['aisg-hit','aisg-pt','aisg-fix'],'#ais-span-map'));
  if(sikuPop&&sikuPop.text)break;
  await sleep(400);
 }
}
const sikuErr=clean();
const sikuFn=!!(sikuReady&&sikuReady.ok&&sikuPop&&sikuPop.text&&sikuPop.html===false&&sikuErr.length===0);
pageResult('vessel.html?id=MV-0988 AIS 2021-2025 map layers, popup, no console errors',sikuFn,
  {ver:sikuReady&&sikuReady.ver,loaded:sikuReady&&sikuReady.loaded,drawn:sikuReady&&sikuReady.drawn,popup:sikuPop&&sikuPop.text&&String(sikuPop.text).slice(0,160),err:sikuErr.slice(0,6)});
const sikuSrc=await ev(`document.querySelector('script[src*="maplibre-gl"]')&&document.querySelector('script[src*="maplibre-gl"]').getAttribute('src')`);
pageResult('vessel.html?id=MV-0988 MapLibre '+PIN,/maplibre-gl@5\.24\.1\//.test(sikuSrc||''),{src:sikuSrc,ver:sikuReady&&sikuReady.ver});

/* Full-page globe already on 5.x. */
await nav('globe-anim.html',1500);
const globeReady=await waitFor(async()=>{
 const s=await ev(`(()=>{const a=window.__rvAnim;const map=a&&a.map;const tag=document.querySelector('script[src*="maplibre-gl"]');
  let ships=0,lines=0,proj=null;
  try{if(map&&map.getLayer('anim-ships'))ships=map.queryRenderedFeatures({layers:['anim-ships']}).length}catch(e){}
  try{if(map&&map.getLayer('anim-trails'))lines=map.queryRenderedFeatures({layers:['anim-trails']}).length}catch(e){}
  try{proj=map&&map.getProjection&&map.getProjection()}catch(e){}
  const projType=proj&&(proj.type||proj);
  return {ver:window.maplibregl&&maplibregl.version,src:tag&&tag.getAttribute('src'),sri:tag&&tag.getAttribute('integrity'),
   model:!!(a&&a.model),srcReady:!!(map&&map.getSource&&map.getSource('anim-ships')),ships,lines,proj:projType,
   canvas:!!(map&&map.getCanvas&&map.getCanvas()),ok:!!(a&&a.model&&map&&map.getSource&&map.getSource('anim-ships')&&map.getCanvas()&&projType==='globe')}})()`);
 return s&&!s.__err?s:null;
},25000);
let globePop=null;
if(globeReady&&globeReady.ok){
 await ev(`(()=>{const A=window.RV_GLOBE_ANIM,m=window.__rvAnim.model,map=window.__rvAnim.map;const minute=A.utcMinute(m.t0,'2025-04-01T12:00Z');const day=Math.floor(minute/1440);const s=document.getElementById('anim-day');s.value=String(day);s.dispatchEvent(new Event('input',{bubbles:true}));const p=A.positionAt(m,'MV-0751',minute);window.__okeanos=p;map.jumpTo({center:p,zoom:4});return {day,p}})()`);
 await waitFor(async()=>{
  const s=await ev(`(()=>{const map=window.__rvAnim&&window.__rvAnim.map;const want=window.__okeanos;if(!map||!want)return {ok:false};
   let n=0,hit=false,loaded=false;
   try{loaded=!!(map.loaded&&map.loaded())}catch(e){}
   try{
    const feats=map.queryRenderedFeatures({layers:['anim-ships','anim-hit']});
    n=feats.length;
    hit=feats.some(x=>x.geometry&&x.geometry.type==='Point'&&Math.abs(x.geometry.coordinates[0]-want[0])<0.05&&Math.abs(x.geometry.coordinates[1]-want[1])<0.05);
   }catch(e){}
   return {ok:loaded&&hit,n,hit,loaded}})()`);
  return s&&!s.__err?s:null;
 },8000,250);
 for(let i=0;i<8;i++){
  globePop=await ev(`(()=>{const map=window.__rvAnim.map;const want=window.__okeanos;document.querySelectorAll('.maplibregl-popup').forEach(el=>el.remove());
   const feats=map.queryRenderedFeatures({layers:['anim-ships','anim-hit']});
   const f=feats.find(x=>x.geometry&&x.geometry.type==='Point'&&Math.abs(x.geometry.coordinates[0]-want[0])<0.05&&Math.abs(x.geometry.coordinates[1]-want[1])<0.05);
   if(!f)return {n:feats.length};
   const px=map.project(f.geometry.coordinates);const canvas=map.getCanvas();const r=canvas.getBoundingClientRect();
   canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+px.x,clientY:r.top+px.y}));
   const el=document.querySelector('.maplibregl-popup-content');const a=el&&el.querySelector('a');
   return {n:feats.length,text:el?el.textContent:null,href:a&&a.getAttribute('href'),html:el?el.innerHTML.includes('<img'):null}})()`);
  if(globePop&&globePop.href)break;
  await sleep(400);
 }
}
const globeErr=clean();
const globeFn=!!(globeReady&&globeReady.ok&&globeReady.proj==='globe'&&globePop&&globePop.href==='/vessels/MV-0751.html'&&globePop.html===false&&globeErr.length===0);
const globePin=!!(globeReady&&/maplibre-gl@5\.24\.1\//.test(globeReady.src||'')&&globeReady.sri===PIN_JS_SRI);
pageResult('globe-anim.html layers, popup, globe projection, no console errors',globeFn,
  {ver:globeReady&&globeReady.ver,src:globeReady&&globeReady.src,proj:globeReady&&globeReady.proj,ships:globeReady&&globeReady.ships,lines:globeReady&&globeReady.lines,popup:globePop&&globePop.text&&String(globePop.text).slice(0,160),href:globePop&&globePop.href,err:globeErr.slice(0,6)});
pageResult('globe-anim.html pinned to '+PIN,globePin,{ver:globeReady&&globeReady.ver,src:globeReady&&globeReady.src,sri:globeReady&&globeReady.sri});

/* Home globe lazy-loads the same 5.24.1 build. */
await nav('index.html',1200);
await ev(`(()=>{const n=document.getElementById('home-anim')||document.getElementById('anim-globe');if(n)n.scrollIntoView({block:'center'});return !!n})()`);
const homeReady=await waitFor(async()=>{
 const s=await ev(`(()=>{const a=window.__rvAnim;const map=a&&a.map;const tag=document.querySelector('script[src*="maplibre-gl"]');
  let ships=0,proj=null;
  try{if(map&&map.getLayer('anim-ships'))ships=map.queryRenderedFeatures({layers:['anim-ships']}).length}catch(e){}
  try{proj=map&&map.getProjection&&map.getProjection()}catch(e){}
  const projType=proj&&(proj.type||proj);
  return {ver:window.maplibregl&&maplibregl.version,src:tag&&tag.getAttribute('src'),sri:tag&&tag.getAttribute('integrity'),cross:tag&&tag.crossOrigin,
   srcReady:!!(map&&map.getSource&&map.getSource('anim-ships')),ships,proj:projType,
   canvas:!!(map&&map.getCanvas&&map.getCanvas()),ok:!!(map&&map.getSource&&map.getSource('anim-ships')&&map.getCanvas()&&projType==='globe')}})()`);
 return s&&!s.__err?s:null;
},25000);
const homeErr=clean();
const homeFn=!!(homeReady&&homeReady.ok&&homeReady.proj==='globe'&&homeErr.length===0);
const homePin=!!(homeReady&&/maplibre-gl@5\.24\.1\//.test(homeReady.src||'')&&homeReady.sri===PIN_JS_SRI&&homeReady.cross==='anonymous');
pageResult('index.html home globe layers, globe projection, no console errors',homeFn,
  {ver:homeReady&&homeReady.ver,src:homeReady&&homeReady.src,sri:homeReady&&homeReady.sri,proj:homeReady&&homeReady.proj,ships:homeReady&&homeReady.ships,err:homeErr.slice(0,6)});
pageResult('index.html home globe pinned to '+PIN,homePin,{ver:homeReady&&homeReady.ver,src:homeReady&&homeReady.src,sri:homeReady&&homeReady.sri});

await nav('platform.html?id=whoi-alvin',1200);
const platPage=await ev(`(()=>{const tag=document.querySelector('script[src*="maplibre-gl"],link[href*="maplibre-gl"]');
  return {ml:typeof window.maplibregl,tag:!!tag,canvas:document.querySelectorAll('canvas.maplibregl-canvas').length,h1:document.querySelector('h1')&&document.querySelector('h1').textContent}})()`);
pageResult('platform.html?id=whoi-alvin (no map)',
  platPage&&platPage.ml==='undefined'&&platPage.tag===false&&platPage.canvas===0&&/Alvin/.test(platPage.h1||''),
  platPage);

await nav('vessels/MV-0423.html',800);
const rec=await ev(`(()=>{const tag=document.querySelector('script[src*="maplibre-gl"],link[href*="maplibre-gl"]');
  return {ml:typeof window.maplibregl,tag:!!tag,canvas:document.querySelectorAll('canvas.maplibregl-canvas').length,h1:document.querySelector('h1')&&document.querySelector('h1').textContent}})()`);
pageResult('vessels/MV-0423.html (no map)',
  rec&&rec.ml==='undefined'&&rec.tag===false&&rec.canvas===0&&/Hugh R\. Sharp/.test(rec.h1||''),
  rec);

fs.mkdirSync(__OUT,{recursive:true});
fs.writeFileSync(path.join(__OUT,'maplibre_pin_pages.json'),JSON.stringify({pin:PIN,vers,hits,htmlSri,pages},null,2));
console.log('PAGE_TABLE '+JSON.stringify(pages.map(p=>({id:p.id,pass:p.pass}))));

const n=t.done('maplibre_pin_test');
t.close();
process.exit(n?1:0);
