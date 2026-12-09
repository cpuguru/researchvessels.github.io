// Cruise tracks (R2R / NCEI) are a primary layer: on by default, years from the track files, AIS day lines omitted when a ship already has an R2R track.
import fs from 'node:fs';
import {fileURLToPath as __f2p} from 'node:url';
import {start, sleep} from './lib.mjs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8871/';
const DASH=/\u2013|\u2014/;
const mapHtml=fs.readFileSync(__ROOT+'map.html','utf8');
const guide=fs.readFileSync(__ROOT+'guide.html','utf8');

function trackYears(){
  const years=new Set();
  const dir=__ROOT+'data/';
  let bytes=0, files=0, cruises=0;
  for(const name of fs.readdirSync(dir)){
    if(!/^tracks_MV-\d{4}\.js$/.test(name))continue;
    files++;
    const text=fs.readFileSync(dir+name,'utf8');
    bytes+=Buffer.byteLength(text);
    const ys=text.match(/"year"\s*:\s*(\d{4})/g)||[];
    ys.forEach(hit=>{const m=/"year"\s*:\s*(\d{4})/.exec(hit);if(m)years.add(m[1])});
    cruises+=(text.match(/"cruise_id"/g)||[]).length;
  }
  return {years:[...years].sort(),bytes,files,cruises};
}
function jasadcpYears(){
  const years=new Set();
  const dir=__ROOT+'data/jasadcp_tracks/';
  if(!fs.existsSync(dir))return [];
  for(const name of fs.readdirSync(dir)){
    if(!/^(?:uncertain_)?y\d{4}\.js$/.test(name))continue;
    const text=fs.readFileSync(dir+name,'utf8');
    const ys=text.match(/"year"\s*:\s*(\d{4})/g)||[];
    ys.forEach(hit=>{const m=/"year"\s*:\s*(\d{4})/.exec(hit);if(m)years.add(m[1])});
  }
  return [...years].sort();
}
const data=trackYears();
const jasYears=jasadcpYears();
const minY=data.years[0], maxY=data.years[data.years.length-1];
const covered=new Set(data.years.concat(jasYears));
const missing=[];
for(let y=+minY;y<=+maxY;y++)if(!covered.has(String(y)))missing.push(String(y));

const t=await start({base:BASE,shots:process.env.SHOTS||''});
const {ev,nav,ok,send}=t;
await send('Page.addScriptToEvaluateOnNewDocument',{source:`performance.setResourceTimingBufferSize(8000);window.__trkReqs=[];try{new PerformanceObserver(list=>{for(const e of list.getEntries()){if(/\\/data\\/tracks_MV-/.test(e.name))window.__trkReqs.push({name:e.name,bytes:e.decodedBodySize||e.encodedBodySize||0})}}).observe({type:'resource',buffered:true})}catch(e){}`});
ok('track files are not script tags in map.html (they stay lazy)',
  !/<script[^>]+src="data\/tracks_MV-/.test(mapHtml)
  &&!/for\s*\(\s*let y=1985/.test(mapHtml)
  &&/TRK_YEARS/.test(mapHtml)
  &&/wantTracks=true/.test(mapHtml)
  &&/id="trk-on"[^>]*\bchecked\b/.test(mapHtml),
  {files:data.files,cruises:data.cruises,bytes:data.bytes,minY,maxY,missing});
ok('new map and guide copy has no em or en dash and states the de-dup rule',
  !DASH.test((mapHtml.match(/id="cm-win-help"[^>]*>([^<]+)/)||['',''])[1])
  &&!DASH.test((mapHtml.match(/id="map-about">([\s\S]*?)<\/div>/)||['',''])[1])
  &&mapHtml.includes('A badge names the source that is drawn')
  &&mapHtml.includes('No AIS day lines are drawn')
  &&guide.includes('A badge names the source that is drawn')
  &&guide.includes('Ships with no R2R track keep AIS'));

const SNAP=`(()=>{
  const y=document.getElementById('cm-year');
  const opts=y?[...y.options].map(o=>o.value):[];
  const reqs=window.__trkReqs||performance.getEntriesByType('resource').filter(r=>/\\/data\\/tracks_MV-/.test(r.name)).map(r=>({name:r.name,bytes:r.decodedBodySize||0}));
  const bytes=reqs.reduce((s,r)=>s+(r.bytes||0),0);
  const feats=window.__wwFeatures||[];
  const ais=new Set(feats.map(f=>f&&f.properties&&f.properties.vid).filter(Boolean));
  const badges=[...document.querySelectorAll('#cm-win [data-drawn]')].map(el=>el.getAttribute('data-drawn'));
  const drawn=document.getElementById('trk-panel');
  return {
    on:!!(document.getElementById('trk-on')&&document.getElementById('trk-on').checked),
    year:y&&y.value,
    opts,
    n:drawn?+drawn.dataset.tracks:0,
    loaded:/imported cruise tracks drawn|could not be loaded/.test((document.getElementById('trk-status')||{}).innerText||''),
    st:(document.getElementById('trk-status')||{}).innerText||'',
    wwst:(document.getElementById('aisg-status')||{}).innerText||'',
    ww:feats.length,
    ais:[...ais],
    badges,
    reqs:reqs.length,
    uniq:[...new Set(reqs.map(r=>String(r.name||'').split('?')[0]))].length,
    bytes,
    wwOn:!!(document.getElementById('aisg-on')&&document.getElementById('aisg-on').checked)
  };
})()`;
async function waitSnap(pred,ms=180000){
  const t0=Date.now();let s=null;
  while(Date.now()-t0<ms){
    s=await ev(SNAP);
    if(s&&!s.__err&&pred(s))return s;
    await sleep(400);
  }
  return s;
}
function r2rYearSet(year){
  return ev(`(()=>{
    const ids=RV.trackIds();
    const hit=[];
    ids.forEach(id=>{
      const fc=RV.tracksFor(id);
      if(!fc)return;
      if(fc.features.some(f=>String(f.properties.year)===${JSON.stringify(year)}))hit.push(id);
    });
    return hit;
  })()`);
}

await nav('map.html',2500);
const open=await waitSnap(s=>s.on&&s.loaded&&s.year==='2024'&&s.opts.includes(minY)&&s.opts.includes(maxY)&&s.ww>0&&s.badges.length>0&&s.uniq===data.files);
const overlap=open&&open.ais?await r2rYearSet('2024'):[];
const both=open&&overlap?[...new Set(overlap)].filter(id=>open.ais.includes(id)):[];
const aisOnly=open&&open.ais?open.ais.filter(id=>!new Set(overlap||[]).has(id)):[];
ok('default open turns cruise tracks on, keeps year 2024, and builds the year list from track files',
  open&&open.on&&open.year==='2024'&&open.opts[0]===''&&open.opts.includes('2024')
  &&data.years.every(y=>open.opts.includes(y))
  &&jasYears.every(y=>open.opts.includes(y))
  &&missing.every(y=>!open.opts.includes(y))
  &&open.n>0&&open.wwOn&&open.uniq===data.files&&open.bytes>0,
  {year:open&&open.year,n:open&&open.n,reqs:open&&open.reqs,bytes:open&&open.bytes,opts:(open&&open.opts||[]).length,missing,files:data.files,trackBytes:data.bytes});
ok('2024 AIS day lines are omitted for ships that have an R2R track, and ships without one keep AIS',
  open&&both.length===0&&aisOnly.length>0
  &&open.badges.includes('r2r')&&open.badges.includes('ais')
  &&/AIS day lines are not shown/.test(open.wwst||'')
  &&/about hourly/.test(open.wwst||''),
  {both,aisOnly:aisOnly.length,badges:[...new Set(open&&open.badges||[])],ww:open&&open.ww,wwst:(open&&open.wwst||'').slice(0,240)});

await nav('map.html?tracks=off',4000);
const off=await waitSnap(s=>s.on===false&&/^Off/.test(s.st)&&s.uniq===0,20000);
ok('?tracks=off wins and does not load track files',
  off&&off.on===false&&off.n===0&&/^Off/.test(off.st)&&off.uniq===0&&off.bytes===0&&off.wwOn,
  {on:off&&off.on,reqs:off&&off.reqs,st:(off&&off.st||'').slice(0,80),ww:off&&off.ww});

await nav('map.html?year=2010',2500);
const y2010=await waitSnap(s=>s.year==='2010'&&s.loaded&&s.n>0&&s.ww===0&&/No AIS day lines are drawn/.test(s.wwst||'')&&s.badges.length>0&&s.badges.every(b=>b==='r2r'),180000);
ok('2010 draws R2R tracks only and the AIS layer says it shows nothing',
  y2010&&y2010.year==='2010'&&y2010.on&&y2010.n>0&&y2010.ww===0
  &&/outside worldwide AIS coverage/.test(y2010.wwst||'')
  &&/No AIS day lines are drawn/.test(y2010.wwst||'')
  &&y2010.badges.length>0&&y2010.badges.every(b=>b==='r2r')
  &&jasYears.includes('1986')&&y2010.opts.includes('1986')
  &&missing.every(y=>!y2010.opts.includes(y)),
  {year:y2010&&y2010.year,n:y2010&&y2010.n,ww:y2010&&y2010.ww,badges:[...new Set(y2010&&y2010.badges||[])],wwst:(y2010&&y2010.wwst||'').slice(0,220)});

const code=t.done('R2R PRIMARY');
t.close();
process.exit(code?1:0);
