/* Stage 5 NOAA NDBC offshore buoys and moorings on the Ship map.
   Usage: node tests/uncrewed_stage5_test.mjs
          BASE=http://127.0.0.1:<port>/ node tests/uncrewed_stage5_test.mjs
*/
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {start,sleep} from './lib.mjs';

const HERE=path.dirname(fileURLToPath(import.meta.url));
const ROOT=path.join(HERE,'..');
const fails=[];
const ok=(name,pass,info)=>{
  if(!pass)fails.push(info==null?name:name+' '+JSON.stringify(info));
  console.log((pass?'PASS ':'FAIL ')+name+(info!=null&&!pass?' '+JSON.stringify(info):''));
};

const snap=JSON.parse(fs.readFileSync(path.join(ROOT,'data/uncrewed_deployments.json'),'utf8'));
const jsSnap=fs.readFileSync(path.join(ROOT,'data/uncrewed_deployments.js'),'utf8');
const jsObj=JSON.parse(jsSnap.slice(jsSnap.indexOf('window.RV_DEPLOYMENTS=')+22).replace(/;\s*$/,''));
const buoys=snap.buoys&&Array.isArray(snap.buoys.items)?snap.buoys.items:[];
ok('snapshot has a buoys block with items',buoys.length>=50,{n:buoys.length});
ok('snapshot JS twin matches JSON buoy counts',jsObj.buoys&&Array.isArray(jsObj.buoys.items)&&jsObj.buoys.items.length===buoys.length);
ok('snapshot buoys have valid coordinates, offshore types, and unique IDs',(()=>{
  const ids=new Set();
  for(const row of buoys){
    if(!row||typeof row!=='object'||typeof row.lat!=='number'||typeof row.lon!=='number')return false;
    if(Math.abs(row.lat)>90||Math.abs(row.lon)>180)return false;
    if(!row.id||ids.has(String(row.id).toLowerCase()))return false;
    if(!['buoy','tao','dart'].includes(String(row.type||'')))return false;
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(row.time||'')))return false;
    if(String(row.time)>String(snap.generated))return false;
    ids.add(String(row.id).toLowerCase());
  }
  return ids.size===buoys.length;
})());
ok('snapshot NDBC attribution, station list, observations, and license are present',snap.sources&&snap.sources.buoys&&snap.sources.buoys.attribution==='Station positions and latest observations: NOAA National Data Buoy Center (NDBC).'&&/ndbc\.noaa\.gov/.test(snap.sources.buoys.url||'')&&/activestations\.xml/.test(snap.sources.buoys.dataset||'')&&/latest_obs\.txt/.test(snap.sources.buoys.observations||'')&&snap.sources.buoys.license==='NOAA, public information'&&/buoy, tao, and dart/.test(snap.sources.buoys.note||'')&&/Coastal fixed/.test(snap.sources.buoys.note||''));

const mapSrc=fs.readFileSync(path.join(ROOT,'assets/map_prototype.js'),'utf8');
const mapPage=fs.readFileSync(path.join(ROOT,'map.html'),'utf8');
const readme=fs.readFileSync(path.join(ROOT,'README.md'),'utf8');
ok('map script has no innerHTML or insertAdjacentHTML',!mapSrc.includes('innerHTML')&&!mapSrc.includes('insertAdjacentHTML'));
ok('Ship map CSP stays same-origin and does not allow NDBC fetches',/connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/gibs\.earthdata\.nasa\.gov https:\/\/unpkg\.com https:\/\/cloudflareinsights\.com/.test(mapPage)&&!/ndbc\.noaa\.gov/.test(mapPage));
ok('Offshore buoys sub-switch is present, default off, and disabled',/id="ly-bu"/.test(mapPage)&&!/id="ly-bu" checked/.test(mapPage)&&/id="ly-bu" disabled/.test(mapPage)&&/Offshore buoys \(NDBC\)/.test(mapPage));
ok('Offshore buoys sit after Saildrone missions',mapPage.indexOf('id="ly-sd"')<mapPage.indexOf('id="ly-bu"'));
ok('Cruise tracks still sit above Uncrewed platforms',mapPage.indexOf('id="ly-tracks"')<mapPage.indexOf('id="ly-plat"'));
ok('map script uses a distinct buoy icon',/ic-b/.test(mapSrc)&&/kind==='b'/.test(mapSrc));
ok('README mentions NDBC offshore buoys and keeps the Ship map snapshot wording',/Offshore buoys \(NDBC\) start unchecked/.test(readme)&&/does not fetch IOOS or Argo ERDDAP from the browser/.test(readme)&&/activestations\.xml/.test(readme)&&/latest_obs\.txt/.test(readme));
ok('changed copy has no em or en dash',!/[\u2013\u2014]/.test(readme.split('## Uncrewed vehicles')[1].split('## ')[0]+mapSrc.slice(mapSrc.indexOf('function snapshotStale'),mapSrc.indexOf('function platOn'))));

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||path.join(HERE,'out','shots','uncrewed_stage5')+'/'});
  try{
  const {ev,nav,viewport,send}=t;
  const P='window.RV_MAP_PROTOTYPE';
  const waitFor=async(expr,ms=25000)=>{const t0=Date.now();while(Date.now()-t0<ms){const v=await ev(expr);if(v&&!v.__err)return v;await sleep(250)}return null};
  const idle=()=>ev(`new Promise(r=>{const m=${P}.S.map;setTimeout(r,6000);if(m&&m.loaded()&&!m.isMoving())setTimeout(r,400);else if(m)m.once('idle',()=>setTimeout(r,200));else r()})`);
  const mouse=async(type,x,y,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:type==='mouseMoved'?0:1,...extra});
  const pointFor=lonlat=>ev(`(()=>{const m=${P}.S.map,q=m.project([${lonlat[0]},${lonlat[1]}]),r=m.getCanvas().getBoundingClientRect();return {x:r.left+q.x,y:r.top+q.y}})()`);
  const clickMap=async(lonlat)=>{
    const p=await pointFor(lonlat);
    await mouse('mousePressed',p.x,p.y);await mouse('mouseReleased',p.x,p.y);await sleep(500);
    return p;
  };
  const findIcon=async(kind,preferJ)=>ev(`(()=>{const m=${P}.S.map;const canvas=m.getCanvas();const r=canvas.getBoundingClientRect();const want=${JSON.stringify(kind)};const prefer=${preferJ==null?'null':Number(preferJ)};const uncovered=p=>{const el=document.elementFromPoint(r.left+p.x,r.top+p.y);return !!(el&&(el===canvas||canvas.contains(el)))};const fs=m.queryRenderedFeatures({layers:['plat-pt']}).filter(f=>f.properties.k===want);const ordered=prefer==null?fs:[...fs.filter(f=>f.properties.j===prefer),...fs.filter(f=>f.properties.j!==prefer)];for(const f of ordered){const p=m.project(f.geometry.coordinates);const top=(m.queryRenderedFeatures([p.x,p.y],{layers:['plat-pt']})||[])[0];if(!top||top.properties.k!==want)continue;if(!uncovered(p))continue;const rec=${P}.S.platRecs[f.properties.j];if(rec)return {j:f.properties.j,c:f.geometry.coordinates,name:rec.name,k:rec.k,time:rec.time,day:rec.day,id:rec.id,type:rec.type,stationName:rec.stationName,owner:rec.owner}}return null})()`);
  const zoomToIcon=async kind=>{
    const recs=await ev(`${P}.S.platRecs.filter(x=>x.k===${JSON.stringify(kind)})`);
    if(!recs||!recs.length)return null;
    for(const sample of recs){
      for(const z of [1.4,2.5,3.5,4.5,5.5,6.5,7.5,8.5]){
        await ev(`void ${P}.S.map.jumpTo({center:[${sample.lon},${sample.lat}],zoom:${z}})`);
        await idle();
        const hit=await findIcon(kind);
        if(hit)return hit;
      }
    }
    return findIcon(kind);
  };
  const tapIcon=async(hit,useTouch)=>{
    await ev(`void ${P}.S.map.jumpTo({center:[${hit.c[0]},${hit.c[1]}],zoom:Math.max(${P}.S.map.getZoom(),5.5)})`);
    await idle();
    const fresh=await findIcon(hit.k,hit.j)||hit;
    if(useTouch){
      const p=await pointFor(fresh.c);
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await sleep(600);
    }
    let panel=await panelState();
    if(!panel||panel.hidden||panel.kind!=='plat'||panel.title!==fresh.name){
      const again=await findIcon(hit.k,fresh.j)||fresh;
      await clickMap(again.c);
      panel=await panelState();
      return {hit:again,panel};
    }
    return {hit:fresh,panel};
  };
  const panelState=()=>ev(`(()=>{const p=document.getElementById('mp-panel');const body=document.getElementById('mp-panel-body');const links=[...body.querySelectorAll('a')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel'),text:a.textContent}));return {hidden:p.hidden,title:document.getElementById('mp-panel-title').textContent,text:body.textContent,html:body.innerHTML,links,kind:${P}.S.panelKind,scripts:body.querySelectorAll('script,img,iframe').length}})()`);
  const csvState=()=>ev(`(async()=>{try{let captured=null;const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}if(!captured)return {err:'no blob'};const text=await captured.text();return {rows:text.split('\\n').filter(Boolean).length-1,recs:(${P}.S.trkRecs||[]).length,box:${P}.S.box,hits:${P}.S.boxHits}}catch(e){return {err:String(e&&e.message||e)}}})()`);

  await viewport(1280,800,false);
  await nav('map.html',2500);
  await waitFor(`${P}&&${P}.S&&${P}.S.map`);
  await idle();
  ok('desktop: Uncrewed platforms and Offshore buoys start off',await ev(`document.getElementById('ly-plat').checked===false&&document.getElementById('ly-bu').checked===false&&document.getElementById('ly-bu').disabled===true&&${P}.S.plat===false&&${P}.S.bu===false`));
  const before=await csvState();
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&document.getElementById('mp-plat-credit')&&!document.getElementById('mp-plat-credit').hidden`);
  await sleep(600);
  const afterPlat=await ev(`({bu:document.getElementById('ly-bu').checked,disabled:document.getElementById('ly-bu').disabled,features:${P}.S.platFC.features.length,onlyG:${P}.S.platFC.features.every(f=>f.properties.k==='g'),status:document.getElementById('mp-layer-status').textContent,credit:document.getElementById('mp-plat-credit').textContent,icon:${P}.S.map.hasImage('ic-b')})`);
  ok('desktop: turning Uncrewed platforms on leaves Offshore buoys off',afterPlat&&afterPlat.bu===false&&afterPlat.disabled===false&&afterPlat.onlyG===true,afterPlat);
  ok('desktop: status line includes the offshore buoy snapshot count',afterPlat&&/[0-9,]+ offshore buoys/.test(afterPlat.status),afterPlat&&afterPlat.status);
  await ev(`document.getElementById('ly-bu').click()`);
  await sleep(800);
  const credit=await ev(`({text:document.getElementById('mp-plat-credit').textContent,hidden:document.getElementById('mp-plat-credit').hidden,status:document.getElementById('mp-layer-status').textContent,bu:document.getElementById('ly-bu').checked,n:${P}.S.platFC.features.filter(f=>f.properties.k==='b').length,icon:${P}.S.map.hasImage('ic-b'),img:${P}.S.map.getLayoutProperty('plat-pt','icon-image')})`);
  ok('desktop: enabling Offshore buoys renders the snapshot count with the distinct icon',credit&&credit.bu===true&&credit.n===buoys.length&&credit.icon===true,credit);
  ok('desktop: NDBC credit is visible',credit&&!credit.hidden&&credit.text.indexOf('Station positions and latest observations: NOAA National Data Buoy Center (NDBC).')>=0&&/Last reported positions, independent of cruise year\./.test(credit.text)&&/snapshot of \d{1,2} [A-Z][a-z]{2} \d{4}/.test(credit.text),credit);
  const staleWant=await ev(`${P}.snapshotStale(${P}.S.platGenerated)`);
  ok('desktop: staleness notice matches the 14-day rule',await ev(`(/This snapshot is more than 14 days old\\./.test(document.getElementById('mp-plat-credit').textContent))===${staleWant}`),{staleWant,text:credit&&credit.text});

  const buoy=await zoomToIcon('b');
  ok('desktop: found a rendered offshore buoy icon',!!buoy,buoy);
  if(buoy){
    const tapped=await tapIcon(buoy,false);
    const panel=tapped.panel;
    ok('desktop: clicking an offshore buoy opens #mp-panel with expected fields',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Station type/.test(panel.text)&&panel.text.indexOf(tapped.hit.type)>=0&&/Station ID/.test(panel.text)&&panel.text.indexOf(tapped.hit.id)>=0&&/Latest observation time/.test(panel.text)&&/UTC/.test(panel.text)&&/Not a navigation aid\./.test(panel.text)&&(tapped.hit.stationName?/Station name/.test(panel.text):true)&&(tapped.hit.owner?/Owner/.test(panel.text):true),panel);
    ok('desktop: buoy panel source link is the NDBC station page and uses text nodes',panel&&panel.links.length>=1&&panel.links.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')&&/^https:\/\//.test(a.href||''))&&panel.links.some(a=>/ndbc\.noaa\.gov\/station_page\.php\?station=/.test(a.href||''))&&panel.scripts===0&&!/<script/i.test(panel.html||''),panel);
  }
  const after=await csvState();
  ok('offshore buoys do not change cruise counts, area box hits, or CSV rows',before&&after&&!before.err&&!after.err&&before.rows===after.rows&&before.recs===after.recs&&JSON.stringify(before.box)===JSON.stringify(after.box)&&JSON.stringify(before.hits)===JSON.stringify(after.hits),{before,after});

  await ev(`(()=>{${P}.S.platGenerated='2026-11-01T00:00:00Z';${P}.paintPlatCredit()})()`);
  ok('stale snapshot notice appears when generated time is more than 14 days old',await ev(`/This snapshot is more than 14 days old\\./.test(document.getElementById('mp-plat-credit').textContent)`));
  await ev(`(()=>{${P}.S.platGenerated=new Date().toISOString();${P}.paintPlatCredit()})()`);
  ok('fresh snapshot notice stays hidden',await ev(`!/This snapshot is more than 14 days old\\./.test(document.getElementById('mp-plat-credit').textContent)`));

  await viewport(390,844,true);
  await nav('map.html',2500);
  await waitFor(`${P}&&${P}.S&&${P}.S.map`);
  await idle();
  ok('mobile: Layers stays collapsed until tapped',await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'`));
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(300);
  ok('mobile: Offshore buoys start off and disabled',await ev(`document.getElementById('ly-bu').checked===false&&document.getElementById('ly-bu').disabled===true`));
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&!document.getElementById('mp-plat-credit').hidden`);
  await ev(`document.getElementById('ly-bu').click()`);
  await sleep(600);
  const mCredit=await ev(`document.getElementById('mp-plat-credit').textContent`);
  ok('mobile: turning Offshore buoys on shows NDBC credit, snapshot date, and independent of cruise year',mCredit.indexOf('Station positions and latest observations: NOAA National Data Buoy Center (NDBC).')>=0&&/Last reported positions, independent of cruise year\./.test(mCredit)&&/snapshot of /.test(mCredit),mCredit);
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(200);
  const mBuoy=await zoomToIcon('b');
  ok('mobile: found a rendered offshore buoy icon',!!mBuoy,mBuoy);
  if(mBuoy){
    const tapped=await tapIcon(mBuoy,true);
    const panel=tapped.panel;
    ok('mobile: tapping an offshore buoy opens #mp-panel',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Station type/.test(panel.text)&&/Not a navigation aid\./.test(panel.text),panel);
    ok('mobile: tapping an offshore buoy hides the hover tooltip',await ev(`document.getElementById('mp-tip').hidden===true`));
  }

  await viewport(1280,800,false);
  await nav('map_classic.html',2500);
  const classic=await waitFor(`document.getElementById('map')&&document.getElementById('dep-on')`);
  ok('map_classic.html still loads cleanly',!!classic&&await ev(`!!document.getElementById('dep-gl')&&!!document.getElementById('dep-ar')&&!document.querySelector('script[src*="map_prototype"]')&&!document.getElementById('ly-bu')`));
  }finally{
    t.close();
  }
}

if(fails.length){
  console.log('UNCREWED STAGE 5 SUMMARY: failed '+fails.length);
  for(const f of fails)console.log(' - '+f);
  process.exit(1);
}
console.log('UNCREWED STAGE 5 SUMMARY: all passed');
