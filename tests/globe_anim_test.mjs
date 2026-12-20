import {fileURLToPath as __f2p} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {start, sleep, AUDIT} from './lib.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8871/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const axePath=path.join(path.dirname(__f2p(import.meta.url)),'node_modules','axe-core','axe.min.js');
if(!fs.existsSync(axePath)){console.error('axe-core is missing. Run: npm install --prefix tests');process.exit(1)}
const axeSrc=fs.readFileSync(axePath,'utf8');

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
const dash=/\u2013|\u2014/;

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,send,viewport}=t;

const py=spawnSync('python3',['tools/build_globe_anim.py','--self-test'],{cwd:__ROOT,encoding:'utf8'});
ok('daily position builder self-test passes',py.status===0,{status:py.status,out:(py.stdout||'').slice(-500),err:(py.stderr||'').slice(-400)});

const dailyPath=path.join(__ROOT,'data/ais_tracks/daily.json');
const dailyRaw=fs.readFileSync(dailyPath);
const daily=JSON.parse(dailyRaw.toString('utf8'));
const gzipBytes=zlib.gzipSync(dailyRaw).length;
console.log('DAILY_BYTES '+dailyRaw.length+' GZIP '+gzipBytes+' FRAMES '+daily.frames+' RANGE '+daily.t0+' '+daily.t1+' STILL '+daily.still);
ok('daily file is one frame per day for 26 vessels, 9 Aug 2021 to 17 Apr 2025',
  daily.schema===1&&daily.source==='AIS position data'&&daily.t0==='2021-08-09'&&daily.t1==='2025-04-17'&&daily.days===1348&&daily.frames===1348&&daily.scale===10000&&daily.hold_min===720
  &&Array.isArray(daily.v)&&daily.v.length===26&&daily.v.some(v=>v.id==='MV-0013'&&v.name==='S.A. Agulhas')&&daily.v.some(v=>v.id==='MV-0398'),
  {frames:daily.frames,vessels:daily.v.length});
ok('daily file stays under 2 MB raw and 900 KB gzip',dailyRaw.length<2000000&&gzipBytes<900000,{bytes:dailyRaw.length,gzip:gzipBytes});

const pageFiles=['globe-anim.html','assets/globe-anim.js','tools/build_globe_anim.py','data/ais_tracks/daily.json','data/ais_tracks/README.md'];
const named=[];
const dashed=[];
for(const rel of pageFiles){
 const text=fs.readFileSync(path.join(__ROOT,rel),'utf8');
 if(namesProvider(text))named.push(rel);
 if(dash.test(text))dashed.push(rel);
}
ok('preview files name only AIS position data',named.length===0&&!namesProvider(fs.readFileSync(path.join(__ROOT,'globe-anim.html'),'utf8')),named);
ok('preview files do not use em or en dashes',dashed.length===0,dashed);
const js=fs.readFileSync(path.join(__ROOT,'assets/globe-anim.js'),'utf8');
const html=fs.readFileSync(path.join(__ROOT,'globe-anim.html'),'utf8');
ok('player does not build HTML from data and only fetches the daily file',
  !/innerHTML/.test(js)&&/data\/ais_tracks\/daily\.json/.test(js)&&!/ais_tracks\/tracks/.test(js)&&html.includes('name="robots" content="noindex"'));
const indexHtml=fs.readFileSync(path.join(__ROOT,'index.html'),'utf8');
ok('the home page uses the shared globe and links to the full-page view',
  indexHtml.includes('id="home-anim"')&&indexHtml.includes('assets/globe-anim.js')
  &&indexHtml.includes('href="globe-anim.html"')&&indexHtml.includes('Open full-page globe')
  &&!indexHtml.includes('globe_tracks.js')&&!indexHtml.includes('assets/globe.js')
  &&!indexHtml.includes('unpkg.com/maplibre-gl'));
ok('the full-page globe is not in the nav script or the sitemap',
  !fs.readFileSync(path.join(__ROOT,'assets/app.js'),'utf8').includes('globe-anim')
  &&!fs.readFileSync(path.join(__ROOT,'sitemap.xml'),'utf8').includes('globe-anim'));

await viewport(1280,900,false);
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
await nav('globe-anim.html',1200);

async function waitReady(){
 let info=null;
 for(let i=0;i<40;i++){
  info=await ev(`(()=>{const b=document.getElementById('anim-play');const st=document.getElementById('anim-status');return {dis:!!(b&&b.disabled),st:st&&st.textContent,date:document.getElementById('anim-date')&&document.getElementById('anim-date').textContent,pressed:b&&b.getAttribute('aria-pressed'),label:b&&b.textContent,model:!!(window.__rvAnim&&window.__rvAnim.model)}})()`);
  if(info&&info.model&&info.dis===false)break;
  await sleep(400);
 }
 return info;
}
const ready=await waitReady();
ok('page loads the daily positions and enables the controls',ready&&ready.model&&ready.dis===false&&ready.st==='Daily positions loaded.',ready);

const controls=await ev(`(()=>{const play=document.getElementById('anim-play');const speed=document.getElementById('anim-speed');const day=document.getElementById('anim-day');const lab=id=>document.querySelector('label[for="'+id+'"]');return {play:play&&play.textContent,pressed:play&&play.getAttribute('aria-pressed'),controls:play&&play.getAttribute('aria-controls'),speedLab:lab('anim-speed')&&lab('anim-speed').textContent,speed:speed&&speed.value,opts:speed?[...speed.options].map(o=>o.textContent):[],dayLab:lab('anim-day')&&lab('anim-day').textContent,dayType:day&&day.type,date:document.getElementById('anim-date')&&document.getElementById('anim-date').textContent,caption:document.getElementById('anim-caption')&&document.getElementById('anim-caption').textContent,help:document.getElementById('anim-help')&&document.getElementById('anim-help').textContent,legend:document.getElementById('anim-legend')&&document.getElementById('anim-legend').getAttribute('aria-labelledby'),region:document.getElementById('anim-globe')&&document.getElementById('anim-globe').getAttribute('aria-label')}})()`);
ok('playback controls exist and are labelled',
  controls&&(controls.play==='Play'||controls.play==='Pause')&&(controls.pressed==='true'||controls.pressed==='false')&&controls.controls==='anim-globe'
  &&controls.speedLab==='Speed'&&controls.speed==='4'&&controls.opts.includes('4 days per second')&&controls.opts.includes('1 day per second')
  &&controls.dayLab==='Date'&&controls.dayType==='range'&&/\d{4}/.test(controls.date||'')
  &&/AIS position data/.test(controls.caption||'')&&/Not a live feed/.test(controls.caption||'')&&/1348 daily frames/.test(controls.caption||'')&&/previous 30 days/.test(controls.caption||'')
  &&/Arrow keys/.test(controls.help||'')&&controls.legend==='anim-ships-h'&&/Ship names/.test(controls.region||''),
  controls);

const data=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,m=window.__rvAnim.model;const noon=A.utcMinute(m.t0,'2025-04-01T12:00Z');const before=A.utcMinute(m.t0,'2025-03-18T12:00Z');const gap=A.utcMinute(m.t0,'2024-06-01T12:00Z');const moving=A.utcMinute(m.t0,'2025-04-10T12:00Z');const p=A.positionAt(m,'MV-0751',noon);const tr=A.trailParts(m,'MV-0751',moving);let maxO=0;tr.forEach(part=>{if(part.o>maxO)maxO=part.o});let max=-90;m.byId['MV-0398'].segs.forEach(s=>s.pts.forEach(pt=>{if(pt[1]>max)max=pt[1]}));const stillMin=m.still*1440+720;return {days:m.days,t0:m.t0,t1:m.t1,n:m.vessels.length,p,tr:tr.length,maxO,max,before:A.positionAt(m,'MV-0751',before),gap:A.positionAt(m,'MV-0988',gap),still:m.still,stillShips:A.countAt(m,stillMin),label0:A.dateLabel(m.t0,0),labelLast:A.dateLabel(m.t0,m.days-1),month:A.monthLabel(m.t0,100),hd:A.headingAt(m,'MV-0751',moving)}})()`);
ok('positions follow the daily file, including a stay, a gap, and polar latitude',
  data&&data.days===1348&&data.t0==='2021-08-09'&&data.t1==='2025-04-17'&&data.n===26
  &&data.p&&Math.abs(data.p[0]+157.9659)<0.01&&Math.abs(data.p[1]-21.3663)<0.01
  &&data.before==null&&data.gap==null&&data.max>85&&data.tr>=1&&data.maxO>=0.7&&data.stillShips>=18
  &&data.label0==='9 Aug 2021'&&data.labelLast==='17 Apr 2025'&&data.month==='November 2021'&&typeof data.hd==='number',
  data);

const hostile=await ev(`(()=>{const A=window.RV_GLOBE_ANIM;const raw={schema:1,source:'SHOULD_NOT_SHOW',t0:'2021-08-09',t1:'2021-08-11',days:3,frames:3,scale:10000,hold_min:720,still:1,v:[
 {id:'MV-0988',imo:'9578945',name:'<img src=x onerror="window.__pwn=1">',c:'#ff1744',s:[[1,0,120,-1570000,210000,-1560000,220000],[1,0,10,2000000,0,1,1],[2,1000,3000,-1400000,200000]]},
 {id:'../etc',imo:'0000000',name:'nope',c:'#fff',s:[[2,0,10,0,0]]}
]};const m=A.parse(raw);const mid=A.positionAt(m,'MV-0988',60);const hold=A.positionAt(m,'MV-0988',150);const late=A.positionAt(m,'MV-0988',840);const stay=A.positionAt(m,'MV-0988',2000);const node=A.popupNode(m,'MV-0988','1 Aug 2021');document.body.append(node);const a=node.querySelector('a');return {ids:m.vessels.map(v=>v.id),segs:m.byId['MV-0988'].segs.length,mid,hold,late,stay,html:node.innerHTML.includes('<img'),text:node.textContent,href:a&&a.getAttribute('href'),pwn:window.__pwn||null}})()`);
ok('a hostile name stays text, a bad path is dropped, and a track is interpolated',
  hostile&&hostile.ids.join()==='MV-0988'&&hostile.segs===2&&hostile.mid&&Math.abs(hostile.mid[0]+156.5)<0.001&&Math.abs(hostile.mid[1]-21.5)<0.001
  &&hostile.hold&&Math.abs(hostile.hold[0]+156)<0.001&&Math.abs(hostile.hold[1]-22)<0.001&&hostile.late==null
  &&hostile.stay&&hostile.stay[0]===-140&&hostile.stay[1]===20&&hostile.html===false&&!hostile.pwn&&hostile.href==='/vessels/MV-0988.html'&&/1 Aug 2021/.test(hostile.text||'')&&/AIS position data/.test(hostile.text||'')&&!/SHOULD_NOT_SHOW/.test(hostile.text||''),
  hostile);
await ev(`document.body.querySelectorAll('.rv-globe-pop').forEach(n=>n.remove())`);

const trailFix=await ev(`(()=>{const A=window.RV_GLOBE_ANIM;const dense=[];for(let i=0;i<60;i++)dense.push(i*200,0);const raw={schema:1,source:'AIS position data',t0:'2021-08-09',t1:'2021-09-08',days:31,frames:31,scale:10000,hold_min:720,still:1,v:[
 {id:'MV-0988',imo:'9578945',name:'Sikuliaq',c:'#ff1744',s:[[1,0,120,-1570000,210000,-1560000,220000]]},
 {id:'MV-0751',imo:'8835114',name:'Okeanos Explorer',c:'#3cb44b',s:[[1,0,1440,0,0,100000,0],[1,38880,41760,500000,0,600000,0]]},
 {id:'MV-0398',imo:'9083386',name:'Healy',c:'#000000',s:[[2,0,12000,100000,200000]]},
 {id:'MV-0423',imo:'9227766',name:'Atlantis',c:'#4363d8',s:[[1,0,180,1790000,100000,1794000,100000],[1,240,420,-1794000,100000,-1790000,104000]]},
 {id:'MV-0013',imo:'7628116',name:'S.A. Agulhas',c:'#0072b2',s:[[1,0,360,0,0,20000,0],[1,370,730,0,800000,0,802000]]},
 {id:'MV-0554',imo:'1234567',name:'Dense',c:'#56b4e9',s:[[1,0,28800].concat(dense)]}
]};const m=A.parse(raw);const h=A.headingAt(m,'MV-0988',120);const gap=A.trailParts(m,'MV-0751',40000);const stay=A.trailParts(m,'MV-0398',5000);const date=A.trailParts(m,'MV-0423',420);const jump=A.trailParts(m,'MV-0013',730);const old=A.trailParts(m,'MV-0554',28800);let oldN=0;old.forEach(part=>{oldN+=part.pts.length});const mixed=lines=>lines.some(part=>part.pts.some(p=>p[0]<20)&&part.pts.some(p=>p[0]>40));const crosses=lines=>lines.some(part=>part.pts.some(p=>p[0]>170)&&part.pts.some(p=>p[0]<-170));const leaps=lines=>lines.some(part=>part.pts.some(p=>p[1]<5)&&part.pts.some(p=>p[1]>40));const os=gap.map(part=>part.o);const t0=performance.now();let pts=0;const live=window.__rvAnim.model;const minute=400*1440+720;for(const v of live.vessels){const parts=A.trailParts(live,v.id,minute);for(const part of parts)pts+=part.pts.length}const ms=performance.now()-t0;return {h,gap:gap.length,stay:stay.length,date:date.length,jump:jump.length,mixed:mixed(gap),crosses:crosses(date),leaps:leaps(jump),minO:Math.min.apply(null,os),maxO:Math.max.apply(null,os),icon:A.SHIP_ICON_SRC,days:A.TRAIL_DAYS,gapMin:A.TRAIL_GAP,oldN,pts,ms}})()`);
ok('a 30 day trail fades, splits on a long gap, the dateline, and a fast jump, and heading follows the course',
  trailFix&&trailFix.days===30&&trailFix.gapMin===2880&&trailFix.icon===''&&trailFix.h>40&&trailFix.h<46
  &&trailFix.gap>=2&&trailFix.mixed===false&&trailFix.minO<=0.6&&trailFix.maxO>=0.9
  &&trailFix.stay===0&&trailFix.date>=2&&trailFix.crosses===false&&trailFix.jump>=2&&trailFix.leaps===false
  &&trailFix.oldN>4&&trailFix.oldN<40&&trailFix.pts<8000&&trailFix.ms<80,
  trailFix);

const links=await ev(`(()=>{const as=[...document.querySelectorAll('#anim-legend a')];return {n:as.length,agulhas:as.filter(a=>a.getAttribute('href')==='/vessels/MV-0013.html').map(a=>a.textContent),bad:as.filter(a=>!/^\\/vessels\\/MV-\\d{4}\\.html$/.test(a.getAttribute('href')||'')).map(a=>a.getAttribute('href')),nav:[...document.querySelectorAll('#mainNav a, footer a')].some(a=>(a.getAttribute('href')||'').includes('globe-anim'))}})()`);
ok('the legend links each ship to its vessel page and the nav does not link here',
  links&&links.n===26&&links.agulhas.join()==='S.A. Agulhas'&&links.bad.length===0&&links.nav===false,links);

const reqs=await ev(`performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/data/ais'))`);
ok('the page requests the daily file and not the per-vessel tracks or the other AIS files',
  Array.isArray(reqs)&&reqs.filter(n=>n.includes('/data/ais_tracks/daily.json')).length===1&&reqs.every(n=>!n.includes('/data/ais_tracks/tracks/'))&&reqs.every(n=>!n.includes('/data/ais/')),
  reqs);

let view=null;
for(let i=0;i<50;i++){
 view=await ev(`(()=>{const a=window.__rvAnim;const fb=document.getElementById('anim-fallback');const b=document.getElementById('anim-play');return {src:!!(a&&a.map&&a.map.getSource&&a.map.getSource('anim-ships')),fb:!!(fb&&!fb.hidden),pressed:b&&b.getAttribute('aria-pressed'),label:b&&b.textContent,date:document.getElementById('anim-date').textContent}})()`);
 if(view&&(view.src||view.fb)&&(view.pressed==='true'||view.fb))break;
 await sleep(500);
}
ok('the globe starts or a text fallback is shown',view&&(view.src||view.fb),view);
ok('playback starts on its own when motion is allowed and the globe is up',!!view&&!(view.src&&!view.fb&&view.pressed!=='true'),view);

if(view&&view.pressed==='true'){
 const d0=view.date;
 await sleep(1400);
 const d1=await ev(`document.getElementById('anim-date').textContent`);
 ok('playback advances the date',d1&&d1!==d0,{d0,d1});
 await ev(`document.getElementById('anim-play').focus()`);
 await key(' ');
 await sleep(300);
 const paused=await ev(`(()=>{const b=document.getElementById('anim-play');return {pressed:b.getAttribute('aria-pressed'),label:b.textContent,date:document.getElementById('anim-date').textContent}})()`);
 await sleep(800);
 const held=await ev(`document.getElementById('anim-date').textContent`);
 ok('Space pauses playback and the date stays put',paused&&paused.pressed==='false'&&paused.label==='Play'&&held===paused.date,paused);
}else{
 ok('playback stays paused when the globe cannot start',view&&view.pressed==='false'&&view.label==='Play',view);
}

const scrub=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,m=window.__rvAnim.model;const s=document.getElementById('anim-day');s.value='100';s.dispatchEvent(new Event('input',{bubbles:true}));const b=document.getElementById('anim-play');const month=document.querySelector('.rv-anim-month');return {date:document.getElementById('anim-date').textContent,expect:A.dateLabel(m.t0,100),pressed:b.getAttribute('aria-pressed'),text:b.textContent,now:s.getAttribute('aria-valuenow'),vt:s.getAttribute('aria-valuetext'),month:month&&month.textContent,hidden:month&&month.getAttribute('aria-hidden'),marker:!!(month&&month.closest('.maplibregl-marker'))}})()`);
ok('the date slider scrubs to that day and pauses',
  scrub&&scrub.date==='17 Nov 2021'&&scrub.expect==='17 Nov 2021'&&scrub.pressed==='false'&&scrub.text==='Play'&&scrub.now==='100'&&scrub.vt==='17 Nov 2021',
  scrub);
ok('the month box shows the month and year on the globe and is hidden from assistive tech',
  !view||!view.src||(scrub&&scrub.month==='November 2021'&&scrub.hidden==='true'&&scrub.marker===true),
  scrub);

if(view&&view.src){
 const frame=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,m=window.__rvAnim.model,map=window.__rvAnim.map;let best=-1,day=400;for(let d=40;d<m.days-7;d+=5){const minute=d*1440+720;let score=0;for(const v of m.vessels){const parts=A.trailParts(m,v.id,minute);if(!parts.length)continue;score+=20;for(const part of parts)score+=part.pts.length}if(score>best){best=score;day=d}}const s=document.getElementById('anim-day');s.value=String(day);s.dispatchEvent(new Event('input',{bubbles:true}));map.jumpTo({center:[-100,32],zoom:1.8});const month=document.querySelector('.rv-anim-month');return {day,best,month:month&&month.textContent,expect:A.monthLabel(m.t0,day)}})()`);
 await sleep(900);
 let drawn=null;
 for(let i=0;i<8;i++){
  drawn=await ev(`(()=>{const map=window.__rvAnim.map;const feats=map.querySourceFeatures('anim-ships');const names=feats.filter(f=>f.properties&&f.properties.n);const heads=names.map(f=>Number(f.properties.h)).filter(h=>isFinite(h));let icons=0;try{icons=(map.listImages?map.listImages():[]).filter(id=>String(id).indexOf('ship-')===0).length}catch(e){}return {rot:map.getLayoutProperty('anim-ships','icon-rotation-alignment'),pitch:map.getLayoutProperty('anim-ships','icon-pitch-alignment'),overlap:map.getLayoutProperty('anim-ships','text-allow-overlap'),optional:map.getLayoutProperty('anim-ships','text-optional'),field:JSON.stringify(map.getLayoutProperty('anim-ships','text-field')),width:JSON.stringify(map.getPaintProperty('anim-trails','line-width')),names:names.length,moved:heads.filter(h=>h>1).length,lines:map.queryRenderedFeatures({layers:['anim-trails']}).length,ships:map.queryRenderedFeatures({layers:['anim-ships']}).length,icons}})()`);
  if(drawn&&drawn.lines>0&&drawn.ships>0)break;
  await sleep(400);
 }
 ok('trails, name labels, and rotated ship icons are on the globe',
  drawn&&drawn.rot==='map'&&drawn.pitch==='viewport'&&drawn.overlap===false&&drawn.optional===true
  &&/\bn\b/.test(drawn.field||'')&&/\b2\b/.test(drawn.width||'')&&drawn.names>=5&&drawn.moved>=1&&drawn.lines>0&&drawn.ships>0&&drawn.icons>=5
  &&frame&&frame.month===frame.expect,
  {frame,drawn});
 const monthClear=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,map=window.__rvAnim.map;const el=document.querySelector('.rv-anim-month');const canvas=map.getCanvas();const cr=canvas.getBoundingClientRect();const r=el.getBoundingClientRect();const L=r.left-cr.left,T=r.top-cr.top,R=r.right-cr.left,B=r.bottom-cr.top;const zones=[{name:'lakes',lat0:41,lat1:49,lon0:-93,lon1:-76},{name:'gulf',lat0:18,lat1:31,lon0:-98,lon1:-81}];const hit=[];for(const z of zones){let found=false;for(let lat=z.lat0;lat<=z.lat1&&!found;lat+=0.5){for(let lon=z.lon0;lon<=z.lon1;lon+=0.5){const p=map.project([lon,lat]);if(p.x>=L&&p.x<=R&&p.y>=T&&p.y<=B){hit.push(z.name);found=true;break}}}}const c=map.project(A.MONTH_AT);return {at:A.MONTH_AT,hit,inside:c.x>=L&&c.x<=R&&c.y>=T&&c.y<=B,w:Math.round(r.width),h:Math.round(r.height),zoom:+map.getZoom().toFixed(2)}})()`);
 ok('the month box sits over the US Southwest and stays clear of the Great Lakes and the Gulf',
  monthClear&&monthClear.at[0]===-104&&monthClear.at[1]===36&&monthClear.inside===true&&monthClear.hit.length===0,
  monthClear);
 await ev(`document.getElementById('anim-globe').scrollIntoView({block:'center'})`);
 await sleep(300);
 await shot('globe_anim_trails.png',false);
 const clicked=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,m=window.__rvAnim.model,map=window.__rvAnim.map;const minute=A.utcMinute(m.t0,'2025-04-01T12:00Z');const day=Math.floor(minute/1440);const s=document.getElementById('anim-day');s.value=String(day);s.dispatchEvent(new Event('input',{bubbles:true}));const p=A.positionAt(m,'MV-0751',minute);window.__okeanos=p;map.jumpTo({center:p,zoom:4});return {day,p}})()`);
 await sleep(900);
 let pop=null;
 for(let i=0;i<8;i++){
  pop=await ev(`(()=>{const map=window.__rvAnim.map;const want=window.__okeanos;const feats=map.queryRenderedFeatures({layers:['anim-ships','anim-hit']});const f=feats.find(x=>x.geometry&&x.geometry.type==='Point'&&Math.abs(x.geometry.coordinates[0]-want[0])<0.05&&Math.abs(x.geometry.coordinates[1]-want[1])<0.05);if(!f)return {n:feats.length};const px=map.project(f.geometry.coordinates);const canvas=map.getCanvas();const r=canvas.getBoundingClientRect();canvas.dispatchEvent(new MouseEvent('click',{bubbles:true,clientX:r.left+px.x,clientY:r.top+px.y}));const el=document.querySelector('.maplibregl-popup-content');const a=el&&el.querySelector('a');return {n:feats.length,text:el?el.textContent:null,href:a&&a.getAttribute('href'),html:el?el.innerHTML.includes('<img'):null}})()`);
  if(pop&&pop.href)break;
  await sleep(400);
 }
 ok('clicking a ship shows its name and a link to the vessel page',
  pop&&pop.href==='/vessels/MV-0751.html'&&/Okeanos Explorer/.test(pop.text||'')&&/AIS position data/.test(pop.text||'')&&pop.html===false,
  {clicked,pop});
 await ev(`document.getElementById('anim-globe').scrollIntoView({block:'center'})`);
 await sleep(400);
 await shot('globe_anim.png',false);
}else{
 ok('ship names remain available in the list when the globe is hidden',links&&links.n===26,view);
}

const ext=await ev(AUDIT);
ok('external credits use target=_blank and rel=noopener',ext&&ext.ext>0&&ext.ext===ext.extOk&&ext.intBad===0,ext);

await ev(`document.getElementById('anim-play').focus()`);
const readyAxe=await ev('typeof axe==="function"||typeof axe==="object"');
if(!readyAxe||readyAxe.__err)await send('Runtime.evaluate',{expression:axeSrc,returnByValue:true});
const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].html||'').slice(0,180),target:(v.nodes[0]&&v.nodes[0].target||[]).join(' ')}))}))`;
const axeRes=await send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
const axeVal=axeRes.result&&axeRes.result.result&&axeRes.result.result.value;
ok('axe-core reports no WCAG 2.2 AA violations on the preview page',axeVal&&axeVal.n===0,axeVal&&axeVal.n?axeVal.rules:axeVal);

await viewport(320,800,true);
await nav('globe-anim.html',1500);
await sleep(600);
const wide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('the preview reflows at 320px without a horizontal page scrollbar',typeof wide==='number'&&wide<=1,wide);
await shot('globe_anim_320.png',false);

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
await viewport(1280,900,false);
await nav('globe-anim.html',1000);
let still=null;
for(let i=0;i<40;i++){
 still=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,a=window.__rvAnim;const b=document.getElementById('anim-play');if(!a||!a.model||b.disabled)return null;return {pressed:b.getAttribute('aria-pressed'),label:b.textContent,date:document.getElementById('anim-date').textContent,expect:A.dateLabel(a.model.t0,a.model.still),reduce:a.reduce()}})()`);
 if(still)break;
 await sleep(400);
}
const stillDate=still&&still.date;
await sleep(1200);
const stillLater=await ev(`document.getElementById('anim-date').textContent`);
ok('prefers-reduced-motion shows a static frame and does not autoplay',
  still&&still.reduce===true&&still.pressed==='false'&&still.label==='Play'&&still.date===still.expect&&stillLater===stillDate,
  {still,stillLater});

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
const parked=await send('Page.addScriptToEvaluateOnNewDocument',{source:"document.addEventListener('DOMContentLoaded',function(){var n=document.getElementById('home-anim');if(n)n.style.cssText='position:absolute;top:400vh;left:0;width:100%';});"});
await nav('index.html',1600);
const early=await ev(`(()=>{const urls=performance.getEntriesByType('resource').map(e=>e.name);const fb=document.getElementById('anim-fallback');const link=document.querySelector('#home-anim a[href="globe-anim.html"]');const speed=document.getElementById('anim-speed');return {daily:urls.some(u=>u.indexOf('daily.json')>=0),ml:urls.some(u=>u.indexOf('maplibre')>=0),tracks:urls.some(u=>u.indexOf('globe_tracks')>=0),poster:!!(fb&&!fb.hidden&&fb.querySelector('img')),link:link&&link.textContent,target:link&&link.getAttribute('target'),model:!!(window.__rvAnim&&window.__rvAnim.model),speed:speed&&speed.value}})()`);
ok('a home globe below the fold keeps the poster and does not fetch MapLibre or the daily file',
  early&&early.daily===false&&early.ml===false&&early.tracks===false&&early.poster===true&&early.model===false&&early.link==='Open full-page globe'&&!early.target&&early.speed==='1',
  early);
await ev(`(()=>{const n=document.getElementById('home-anim');n.style.cssText='';n.scrollIntoView({block:'center'});return true})()`);
let home=null;
for(let i=0;i<40;i++){
 home=await ev(`(()=>{const a=window.__rvAnim;const b=document.getElementById('anim-play');const fb=document.getElementById('anim-fallback');const urls=performance.getEntriesByType('resource').map(e=>e.name);const tag=document.querySelector('script[src*="maplibre-gl"]');const speed=document.getElementById('anim-speed');return {src:!!(a&&a.map&&a.map.getSource&&a.map.getSource('anim-ships')),pressed:b&&b.getAttribute('aria-pressed'),poster:!!(fb&&!fb.hidden),daily:urls.some(u=>u.indexOf('daily.json')>=0),tracks:urls.some(u=>u.indexOf('globe_tracks')>=0),sri:tag&&tag.getAttribute('integrity'),cross:tag&&tag.crossOrigin,cap:document.getElementById('anim-caption')&&document.getElementById('anim-caption').textContent,speed:speed&&speed.value}})()`);
 if(home&&home.src)break;
 await sleep(500);
}
ok('the visible home globe loads AIS positions through the shared player and can play',
  home&&home.src&&home.daily===true&&home.tracks===false&&home.poster===false&&home.pressed==='true'&&home.speed==='1'&&/previous 30 days/.test(home.cap||'')&&/sha384-/.test(home.sri||'')&&home.cross==='anonymous',
  home);
const homeMonth=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,map=window.__rvAnim&&window.__rvAnim.map;const el=document.querySelector('.rv-anim-month');if(!map||!el)return null;const cr=map.getCanvas().getBoundingClientRect();const r=el.getBoundingClientRect();const L=r.left-cr.left,T=r.top-cr.top,R=r.right-cr.left,B=r.bottom-cr.top;const zones=[{name:'lakes',lat0:41,lat1:49,lon0:-93,lon1:-76},{name:'gulf',lat0:18,lat1:31,lon0:-98,lon1:-81}];const hit=[];for(const z of zones){let found=false;for(let lat=z.lat0;lat<=z.lat1&&!found;lat+=0.5){for(let lon=z.lon0;lon<=z.lon1;lon+=0.5){const p=map.project([lon,lat]);if(p.x>=L&&p.x<=R&&p.y>=T&&p.y<=B){hit.push(z.name);found=true;break}}}}return {hit,w:Math.round(r.width),h:Math.round(r.height),zoom:+map.getZoom().toFixed(2),at:A.MONTH_AT}})()`);
ok('the home month box stays clear of the Great Lakes and the Gulf',
  homeMonth&&homeMonth.hit.length===0&&homeMonth.at[0]===-104&&homeMonth.at[1]===36,
  homeMonth);
await ev(`document.getElementById('anim-globe').scrollIntoView({block:'center'})`);
await sleep(400);
await shot('home_globe.png',false);
const homeAxeReady=await ev('typeof axe==="function"||typeof axe==="object"');
if(!homeAxeReady||homeAxeReady.__err)await send('Runtime.evaluate',{expression:axeSrc,returnByValue:true});
const homeAxeRes=await send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
const homeAxe=homeAxeRes.result&&homeAxeRes.result.result&&homeAxeRes.result.result.value;
ok('axe-core reports no WCAG 2.2 AA violations on the home page',homeAxe&&homeAxe.n===0,homeAxe&&homeAxe.n?homeAxe.rules:homeAxe);
await viewport(320,800,true);
const homeWide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('the home page reflows at 320px without a horizontal page scrollbar',typeof homeWide==='number'&&homeWide<=1,homeWide);
await viewport(1280,900,false);
const homeExt=await ev(AUDIT);
ok('home globe credits use target=_blank and rel=noopener, and the full-page link stays in this tab',homeExt&&homeExt.ext>0&&homeExt.ext===homeExt.extOk&&homeExt.intBad===0,homeExt);
if(parked&&parked.result&&parked.result.identifier)await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:parked.result.identifier});
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
await nav('index.html',1200);
let homeStill=null;
for(let i=0;i<40;i++){
 homeStill=await ev(`(()=>{const a=window.__rvAnim;const b=document.getElementById('anim-play');if(!a||!a.model||!b||b.disabled)return null;return {pressed:b.getAttribute('aria-pressed'),label:b.textContent,reduce:a.reduce()}})()`);
 if(homeStill)break;
 await sleep(400);
}
const homeDate=homeStill&&await ev(`document.getElementById('anim-date').textContent`);
await sleep(1000);
const homeLater=await ev(`document.getElementById('anim-date').textContent`);
ok('the home globe stays paused when reduced motion is requested',
  homeStill&&homeStill.reduce===true&&homeStill.pressed==='false'&&homeStill.label==='Play'&&homeLater===homeDate,
  {homeStill,homeDate,homeLater});

await send('Network.setBlockedURLs',{urls:['*unpkg.com*']});
await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
await viewport(1280,900,false);
await nav('globe-anim.html',1200);

async function waitFallback(){
 let info=null;
 for(let i=0;i<50;i++){
  info=await ev(`(()=>{const a=window.__rvAnim;const fb=document.getElementById('anim-fallback');const msg=fb&&fb.querySelector('[data-anim-msg]');const play=document.getElementById('anim-play');const speed=document.getElementById('anim-speed');const day=document.getElementById('anim-day');const names=[...document.querySelectorAll('#anim-legend a')].map(n=>n.textContent);const daily=performance.getEntriesByType('resource').map(r=>r.name).filter(n=>n.includes('/data/ais_tracks/daily.json'));return {model:!!(a&&a.model),map:!!(a&&a.map),fb:!!(fb&&!fb.hidden),msg:msg&&msg.textContent,st:document.getElementById('anim-status')&&document.getElementById('anim-status').textContent,playDis:!!(play&&play.disabled),speedDis:!!(speed&&speed.disabled),dayDis:!!(day&&day.disabled),pressed:play&&play.getAttribute('aria-pressed'),label:play&&play.textContent,n:names.length,agulhas:names.includes('S.A. Agulhas'),daily:daily.length,playing:!!(a&&a.isPlaying&&a.isPlaying())}})()`);
  if(info&&info.model&&info.fb&&info.n===26)break;
  await sleep(400);
 }
 return info;
}
const fallback=await waitFallback();
ok('MapLibre failure still fetches the daily file once and lists the ships',
  fallback&&fallback.model&&fallback.fb&&fallback.map===false&&fallback.daily===1&&fallback.n===26&&fallback.agulhas===true
  &&/globe library could not load/.test(fallback.msg||'')&&/interactive globe cannot be shown/.test(fallback.st||''),
  fallback);
ok('MapLibre failure leaves playback controls disabled and paused',
  fallback&&fallback.playDis===true&&fallback.speedDis===true&&fallback.dayDis===true&&fallback.pressed==='false'&&fallback.label==='Play'&&fallback.playing===false,
  fallback);
await ev(`document.getElementById('anim-play').focus()`);
await key(' ');
await sleep(300);
const fallbackKey=await ev(`(()=>{const a=window.__rvAnim;const play=document.getElementById('anim-play');return {pressed:play&&play.getAttribute('aria-pressed'),label:play&&play.textContent,dis:!!(play&&play.disabled),playing:!!(a&&a.isPlaying&&a.isPlaying()),date:document.getElementById('anim-date')&&document.getElementById('anim-date').textContent}})()`);
await sleep(800);
const fallbackHeld=await ev(`document.getElementById('anim-date').textContent`);
ok('Space does not start playback when MapLibre is unavailable',
  fallbackKey&&fallbackKey.pressed==='false'&&fallbackKey.label==='Play'&&fallbackKey.dis===true&&fallbackKey.playing===false&&fallbackHeld===fallbackKey.date,
  {fallbackKey,fallbackHeld});

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
await nav('globe-anim.html',1000);
let fallbackStill=null;
for(let i=0;i<50;i++){
 fallbackStill=await ev(`(()=>{const A=window.RV_GLOBE_ANIM,a=window.__rvAnim;const play=document.getElementById('anim-play');const names=[...document.querySelectorAll('#anim-legend a')];if(!a||!a.model)return null;return {pressed:play&&play.getAttribute('aria-pressed'),label:play&&play.textContent,dis:!!(play&&play.disabled),date:document.getElementById('anim-date').textContent,expect:A.dateLabel(a.model.t0,a.model.still),reduce:a.reduce(),n:names.length,playing:!!(a.isPlaying&&a.isPlaying())}})()`);
 if(fallbackStill)break;
 await sleep(400);
}
const fallbackStillDate=fallbackStill&&fallbackStill.date;
await sleep(1000);
const fallbackStillLater=await ev(`document.getElementById('anim-date').textContent`);
ok('reduced motion with MapLibre blocked still lists ships and stays paused',
  fallbackStill&&fallbackStill.reduce===true&&fallbackStill.pressed==='false'&&fallbackStill.label==='Play'&&fallbackStill.dis===true
  &&fallbackStill.playing===false&&fallbackStill.n===26&&fallbackStill.date===fallbackStill.expect&&fallbackStillLater===fallbackStillDate,
  {fallbackStill,fallbackStillLater});

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
const parkedFallback=await send('Page.addScriptToEvaluateOnNewDocument',{source:"document.addEventListener('DOMContentLoaded',function(){var n=document.getElementById('home-anim');if(n)n.style.cssText='position:absolute;top:400vh;left:0;width:100%';});"});
await nav('index.html',1600);
const earlyFallback=await ev(`(()=>{const urls=performance.getEntriesByType('resource').map(e=>e.name);return {daily:urls.filter(u=>u.indexOf('daily.json')>=0).length,ml:urls.some(u=>u.indexOf('maplibre')>=0),model:!!(window.__rvAnim&&window.__rvAnim.model)}})()`);
ok('a home globe below the fold still skips the daily file when MapLibre is blocked',
  earlyFallback&&earlyFallback.daily===0&&earlyFallback.ml===false&&earlyFallback.model===false,
  earlyFallback);
await ev(`(()=>{const n=document.getElementById('home-anim');n.style.cssText='';n.scrollIntoView({block:'center'});return true})()`);
let homeFallback=null;
for(let i=0;i<50;i++){
 homeFallback=await ev(`(()=>{const a=window.__rvAnim;const play=document.getElementById('anim-play');const speed=document.getElementById('anim-speed');const day=document.getElementById('anim-day');const fb=document.getElementById('anim-fallback');const msg=fb&&fb.querySelector('[data-anim-msg]');const names=[...document.querySelectorAll('#anim-legend a')].map(n=>n.textContent);const daily=performance.getEntriesByType('resource').map(e=>e.name).filter(u=>u.indexOf('daily.json')>=0);const ships=document.getElementById('anim-ships');return {model:!!(a&&a.model),map:!!(a&&a.map),daily:daily.length,n:names.length,agulhas:names.includes('S.A. Agulhas'),shipsHidden:!!(ships&&ships.hidden),playDis:!!(play&&play.disabled),speedDis:!!(speed&&speed.disabled),dayDis:!!(day&&day.disabled),pressed:play&&play.getAttribute('aria-pressed'),msg:msg&&msg.textContent,st:document.getElementById('anim-status')&&document.getElementById('anim-status').textContent,playing:!!(a&&a.isPlaying&&a.isPlaying())}})()`);
 if(homeFallback&&homeFallback.model&&homeFallback.n===26)break;
 await sleep(400);
}
ok('the visible home globe still loads the daily file once and lists ships when MapLibre is blocked',
  homeFallback&&homeFallback.model&&homeFallback.map===false&&homeFallback.daily===1&&homeFallback.n===26&&homeFallback.agulhas===true
  &&homeFallback.shipsHidden===false&&homeFallback.playDis===true&&homeFallback.speedDis===true&&homeFallback.dayDis===true
  &&homeFallback.pressed==='false'&&homeFallback.playing===false&&/globe library could not load/.test(homeFallback.msg||'')
  &&/interactive globe cannot be shown/.test(homeFallback.st||''),
  homeFallback);
if(parkedFallback&&parkedFallback.result&&parkedFallback.result.identifier)await send('Page.removeScriptToEvaluateOnNewDocument',{identifier:parkedFallback.result.identifier});
await send('Network.setBlockedURLs',{urls:[]});

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'no-preference'}]});
await viewport(1280,900,false);
const heldStyle=[];
let holdStyle=true;
t.T.handlers.push(m=>{
 if(m.method!=='Fetch.requestPaused')return;
 if(holdStyle)heldStyle.push(m.params.requestId);
 else send('Fetch.continueRequest',{requestId:m.params.requestId});
});
await send('Fetch.enable',{patterns:[{urlPattern:'*tiles.openfreemap.org/styles/positron*',requestStage:'Request'}]});
await nav('globe-anim.html',1200);
let timedOut=null;
for(let i=0;i<60;i++){
 timedOut=await ev(`(()=>{const a=window.__rvAnim;const fb=document.getElementById('anim-fallback');const msg=fb&&fb.querySelector('[data-anim-msg]');const play=document.getElementById('anim-play');const speed=document.getElementById('anim-speed');const day=document.getElementById('anim-day');return {model:!!(a&&a.model),src:!!(a&&a.map&&a.map.getSource&&a.map.getSource('anim-ships')),fb:!!(fb&&!fb.hidden),msg:msg&&msg.textContent,playDis:!!(play&&play.disabled),speedDis:!!(speed&&speed.disabled),dayDis:!!(day&&day.disabled),held:true}})()`);
 if(timedOut&&timedOut.fb&&/style did not load/.test(timedOut.msg||''))break;
 await sleep(500);
}
ok('a slow map style shows the fallback and disables playback while the daily list is loaded',
  timedOut&&timedOut.model&&timedOut.fb&&timedOut.src===false&&timedOut.playDis===true&&timedOut.speedDis===true&&timedOut.dayDis===true
  &&/style did not load/.test(timedOut.msg||''),
  timedOut);
holdStyle=false;
for(const id of heldStyle.splice(0))await send('Fetch.continueRequest',{requestId:id});
await send('Fetch.disable');
let recovered=null;
for(let i=0;i<40;i++){
 recovered=await ev(`(()=>{const a=window.__rvAnim;const fb=document.getElementById('anim-fallback');const play=document.getElementById('anim-play');const speed=document.getElementById('anim-speed');const day=document.getElementById('anim-day');return {src:!!(a&&a.map&&a.map.getSource&&a.map.getSource('anim-ships')),fb:!!(fb&&!fb.hidden),playDis:!!(play&&play.disabled),speedDis:!!(speed&&speed.disabled),dayDis:!!(day&&day.disabled),pressed:play&&play.getAttribute('aria-pressed'),st:document.getElementById('anim-status')&&document.getElementById('anim-status').textContent}})()`);
 if(recovered&&recovered.src&&recovered.playDis===false)break;
 await sleep(400);
}
ok('playback returns when a timed-out map style later loads',
  recovered&&recovered.src&&recovered.fb===false&&recovered.playDis===false&&recovered.speedDis===false&&recovered.dayDis===false
  &&recovered.st==='Daily positions loaded.',
  recovered);

const fails=t.done('globe_anim');
t.close();
process.exit(fails?1:0);

async function key(k){
 const map={Enter:{code:'Enter',key:'Enter',windowsVirtualKeyCode:13,text:'\r'},' ':{code:'Space',key:' ',text:' ',windowsVirtualKeyCode:32}};
 const m=map[k];
 const base={key:m.key,code:m.code,windowsVirtualKeyCode:m.windowsVirtualKeyCode,nativeVirtualKeyCode:m.windowsVirtualKeyCode};
 await send('Input.dispatchKeyEvent',{type:'rawKeyDown',...base});
 if(m.text)await send('Input.dispatchKeyEvent',{type:'char',...base,text:m.text,unmodifiedText:m.text});
 await send('Input.dispatchKeyEvent',{type:'keyUp',...base});
}
