/* Stage 4 NOAA PMEL Saildrone missions on the Ship map.
   Usage: node tests/uncrewed_stage4_test.mjs
          BASE=http://127.0.0.1:<port>/ node tests/uncrewed_stage4_test.mjs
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
const saildrones=snap.saildrones&&Array.isArray(snap.saildrones.items)?snap.saildrones.items:[];
ok('snapshot has a saildrones block with an items list',!!(snap.saildrones&&Array.isArray(snap.saildrones.items)),{n:saildrones.length});
ok('snapshot JS twin matches JSON saildrone counts',jsObj.saildrones&&Array.isArray(jsObj.saildrones.items)&&jsObj.saildrones.items.length===saildrones.length);
ok('snapshot saildrones have valid coordinates and unique IDs',(()=>{
  const ids=new Set();
  for(const row of saildrones){
    if(!row||typeof row!=='object'||typeof row.lat!=='number'||typeof row.lon!=='number')return false;
    if(Math.abs(row.lat)>90||Math.abs(row.lon)>180)return false;
    if(!row.id||ids.has(String(row.id)))return false;
    ids.add(String(row.id));
  }
  return ids.size===saildrones.length;
})());
ok('snapshot PMEL attribution, catalog, license, and NOAA-funded note are present',snap.sources&&snap.sources.saildrones&&snap.sources.saildrones.attribution==='Saildrone positions: NOAA Pacific Marine Environmental Laboratory (PMEL) ERDDAP, NOAA-funded missions.'&&/data\.pmel\.noaa\.gov/.test(snap.sources.saildrones.url||'')&&/allDatasets/.test(snap.sources.saildrones.dataset||'')&&snap.sources.saildrones.license==='NOAA, CC0 1.0 public domain dedication'&&/NOAA-funded/.test(snap.sources.saildrones.note||'')&&/PMEL ERDDAP/.test(snap.sources.saildrones.note||''));
ok('snapshot saildrone window is 3 days',snap.saildrones&&snap.saildrones.window_days===3);

const mapSrc=fs.readFileSync(path.join(ROOT,'assets/map_prototype.js'),'utf8');
const mapPage=fs.readFileSync(path.join(ROOT,'map.html'),'utf8');
const readme=fs.readFileSync(path.join(ROOT,'README.md'),'utf8');
ok('map script has no innerHTML or insertAdjacentHTML',!mapSrc.includes('innerHTML')&&!mapSrc.includes('insertAdjacentHTML'));
ok('Ship map CSP stays same-origin and does not allow PMEL fetches',/connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/gibs\.earthdata\.nasa\.gov https:\/\/unpkg\.com https:\/\/cloudflareinsights\.com/.test(mapPage)&&!/pmel\.noaa\.gov/.test(mapPage)&&!/data\.pmel/.test(mapPage));
ok('Saildrone sub-switch is present, default off, and disabled',/id="ly-sd"/.test(mapPage)&&!/id="ly-sd" checked/.test(mapPage)&&/id="ly-sd" disabled/.test(mapPage)&&/Saildrone \(NOAA missions\)/.test(mapPage));
ok('Saildrone sits after Surface drifters',mapPage.indexOf('id="ly-dr"')<mapPage.indexOf('id="ly-sd"'));
ok('Cruise tracks still sit above Uncrewed platforms',mapPage.indexOf('id="ly-tracks"')<mapPage.indexOf('id="ly-plat"'));
ok('map script uses a distinct saildrone icon',/ic-sd/.test(mapSrc)&&/kind==='sd'/.test(mapSrc));
ok('README mentions Saildrone missions and keeps the Ship map snapshot wording',/Saildrone missions start unchecked/.test(readme)&&/does not fetch IOOS or Argo ERDDAP from the browser/.test(readme)&&/last 3 days/.test(readme));
ok('changed copy has no em or en dash',!/[\u2013\u2014]/.test(readme.split('## Uncrewed vehicles')[1].split('## ')[0]+mapSrc.slice(mapSrc.indexOf('function snapshotStale'),mapSrc.indexOf('function platOn'))));

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||path.join(HERE,'out','shots','uncrewed_stage4')+'/'});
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
  const findIcon=async kind=>ev(`(()=>{const m=${P}.S.map;const fs=m.queryRenderedFeatures({layers:['plat-pt']}).filter(f=>f.properties.k===${JSON.stringify(kind)});for(const f of fs){const p=m.project(f.geometry.coordinates);const top=(m.queryRenderedFeatures([p.x,p.y],{layers:['plat-pt']})||[])[0];if(!top||top.properties.k!==${JSON.stringify(kind)})continue;const rec=${P}.S.platRecs[f.properties.j];if(rec)return {j:f.properties.j,c:f.geometry.coordinates,name:rec.name,k:rec.k,time:rec.time,day:rec.day,id:rec.id,inst:rec.inst}}return null})()`);
  const zoomToIcon=async kind=>{
    const recs=await ev(`${P}.S.platRecs.filter(x=>x.k===${JSON.stringify(kind)})`);
    if(!recs||!recs.length)return null;
    /* Nearby TPOS missions can stay clustered through zoom 6.5 on a phone-sized map. */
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
    const fresh=await findIcon(hit.k)||hit;
    if(useTouch){
      const p=await pointFor(fresh.c);
      await send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:p.x,y:p.y}]});
      await send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      await sleep(600);
    }
    let panel=await panelState();
    if(!panel||panel.hidden||panel.kind!=='plat'||panel.title!==fresh.name){
      const again=await findIcon(hit.k)||fresh;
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
  ok('desktop: Uncrewed platforms and Saildrone missions start off',await ev(`document.getElementById('ly-plat').checked===false&&document.getElementById('ly-sd').checked===false&&document.getElementById('ly-sd').disabled===true&&${P}.S.plat===false&&${P}.S.sd===false`));
  const before=await csvState();
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&document.getElementById('mp-plat-credit')&&!document.getElementById('mp-plat-credit').hidden`);
  await sleep(600);
  const afterPlat=await ev(`({sd:document.getElementById('ly-sd').checked,disabled:document.getElementById('ly-sd').disabled,features:${P}.S.platFC.features.length,onlyG:${P}.S.platFC.features.every(f=>f.properties.k==='g'),status:document.getElementById('mp-layer-status').textContent,credit:document.getElementById('mp-plat-credit').textContent,icon:${P}.S.map.hasImage('ic-sd')})`);
  ok('desktop: turning Uncrewed platforms on leaves Saildrone missions off',afterPlat&&afterPlat.sd===false&&afterPlat.disabled===false&&afterPlat.onlyG===true,afterPlat);
  ok('desktop: status line includes the Saildrone snapshot count',afterPlat&&/[0-9,]+ Saildrones/.test(afterPlat.status),afterPlat&&afterPlat.status);
  await ev(`document.getElementById('ly-sd').click()`);
  await sleep(800);
  const credit=await ev(`({text:document.getElementById('mp-plat-credit').textContent,hidden:document.getElementById('mp-plat-credit').hidden,status:document.getElementById('mp-layer-status').textContent,sd:document.getElementById('ly-sd').checked,n:${P}.S.platFC.features.filter(f=>f.properties.k==='sd').length,icon:${P}.S.map.hasImage('ic-sd'),img:${P}.S.map.getLayoutProperty('plat-pt','icon-image')})`);
  ok('desktop: enabling Saildrone missions renders the snapshot count with the distinct icon',credit&&credit.sd===true&&credit.n===saildrones.length&&credit.icon===true,credit);
  ok('desktop: PMEL Saildrone credit is visible',credit&&!credit.hidden&&credit.text.indexOf('Saildrone positions: NOAA Pacific Marine Environmental Laboratory (PMEL) ERDDAP, NOAA-funded missions.')>=0&&/Last reported positions, independent of cruise year\./.test(credit.text)&&/snapshot of \d{1,2} [A-Z][a-z]{2} \d{4}/.test(credit.text),credit);
  const staleWant=await ev(`${P}.snapshotStale(${P}.S.platGenerated)`);
  ok('desktop: staleness notice matches the 14-day rule',await ev(`(/This snapshot is more than 14 days old\\./.test(document.getElementById('mp-plat-credit').textContent))===${staleWant}`),{staleWant,text:credit&&credit.text});

  if(saildrones.length){
    const drone=await zoomToIcon('sd');
    ok('desktop: found a rendered Saildrone icon',!!drone,drone);
    if(drone){
      const tapped=await tapIcon(drone,false);
      const panel=tapped.panel;
      ok('desktop: clicking a Saildrone opens #mp-panel with expected fields',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Saildrone \(NOAA mission\)/.test(panel.text)&&/Mission or drone ID/.test(panel.text)&&/Last report time/.test(panel.text)&&/UTC/.test(panel.text)&&/Not a navigation aid\./.test(panel.text)&&(tapped.hit.inst?/Operator or institution/.test(panel.text):true),panel);
      ok('desktop: Saildrone panel source link is the PMEL dataset and uses text nodes',panel&&panel.links.length>=1&&panel.links.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')&&/^https:\/\//.test(a.href||''))&&panel.links.some(a=>/data\.pmel\.noaa\.gov\/pmel\/erddap\/tabledap\//.test(a.href||''))&&panel.scripts===0&&!/<script/i.test(panel.html||''),panel);
    }
  }else{
    ok('desktop: zero Saildrone missions still leaves the credit and count visible',credit&&credit.n===0,credit);
  }
  const after=await csvState();
  ok('Saildrone missions do not change cruise counts, area box hits, or CSV rows',before&&after&&!before.err&&!after.err&&before.rows===after.rows&&before.recs===after.recs&&JSON.stringify(before.box)===JSON.stringify(after.box)&&JSON.stringify(before.hits)===JSON.stringify(after.hits),{before,after});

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
  ok('mobile: Saildrone missions start off and disabled',await ev(`document.getElementById('ly-sd').checked===false&&document.getElementById('ly-sd').disabled===true`));
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&!document.getElementById('mp-plat-credit').hidden`);
  await ev(`document.getElementById('ly-sd').click()`);
  await sleep(600);
  const mCredit=await ev(`document.getElementById('mp-plat-credit').textContent`);
  ok('mobile: turning Saildrone missions on shows PMEL credit, snapshot date, and independent of cruise year',mCredit.indexOf('Saildrone positions: NOAA Pacific Marine Environmental Laboratory (PMEL) ERDDAP, NOAA-funded missions.')>=0&&/Last reported positions, independent of cruise year\./.test(mCredit)&&/snapshot of /.test(mCredit),mCredit);
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(200);
  if(saildrones.length){
    const mDrone=await zoomToIcon('sd');
    ok('mobile: found a rendered Saildrone icon',!!mDrone,mDrone);
    if(mDrone){
      const tapped=await tapIcon(mDrone,true);
      const panel=tapped.panel;
      ok('mobile: tapping a Saildrone opens #mp-panel',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Saildrone \(NOAA mission\)/.test(panel.text)&&/Not a navigation aid\./.test(panel.text),panel);
    }
  }

  await viewport(1280,800,false);
  await nav('map_classic.html',2500);
  const classic=await waitFor(`document.getElementById('map')&&document.getElementById('dep-on')`);
  ok('map_classic.html still loads cleanly',!!classic&&await ev(`!!document.getElementById('dep-gl')&&!!document.getElementById('dep-ar')&&!document.querySelector('script[src*="map_prototype"]')`));
  }finally{
    t.close();
  }
}

if(fails.length){
  console.log('UNCREWED STAGE 4 SUMMARY: failed '+fails.length);
  for(const f of fails)console.log(' - '+f);
  process.exit(1);
}
console.log('UNCREWED STAGE 4 SUMMARY: all passed');
