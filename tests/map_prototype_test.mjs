import {start,sleep,AUDIT} from './lib.mjs';
// Default ship map (map.html, built by tools/build_map_prototype.py): hover names, clustering, slide-out panel, search, layers, playback, draw, globe, theme, mobile.
// Also checks that map_prototype.html redirects to /map.html and that map_classic.html loads and is noindex.
// Usage: BASE=http://127.0.0.1:<port>/ node tests/map_prototype_test.mjs
// RV_RELAY_BASEMAP=1 relays tiles.openfreemap.org and gibs.earthdata.nasa.gov through Node's fetch, for hosts where headless Chrome cannot reach them.
import fs from 'node:fs';
import path from 'node:path';import {fileURLToPath} from 'node:url';
const HERE=path.dirname(fileURLToPath(import.meta.url));
const SHOTS=process.env.SHOTS||path.join(HERE,'out','shots','map_prototype')+'/';
const t=await start({base:process.env.BASE||'http://127.0.0.1:8000/',shots:SHOTS});
let fails=1;
try{
const {ev,nav,shot,viewport,ok,T,send}=t;
const P='window.RV_MAP_PROTOTYPE';
const CSV_HEADER='cruise_id,vessel_id,source,dates,vessel_name,metadata_url,doi_url,vessel_page_url,also_in_url,chief_scientist,route,type,license,note,cchdo_url';
function parseCsv(text){
  const rows=[];
  let row=[],cell='',q=false;
  const s=String(text==null?'':text);
  for(let i=0;i<s.length;i++){
    const c=s[i];
    if(q){
      if(c==='"'){
        if(s[i+1]==='"'){cell+='"';i++}
        else q=false;
      }else cell+=c;
    }else if(c==='"')q=true;
    else if(c===','){row.push(cell);cell=''}
    else if(c==='\n'||c==='\r'){
      if(c==='\r'&&s[i+1]==='\n')i++;
      row.push(cell);rows.push(row);row=[];cell='';
    }else cell+=c;
  }
  if(cell.length||row.length){row.push(cell);rows.push(row)}
  return rows.filter(r=>r.some(x=>x!==''));
}
const waitFor=async(expr,ms=20000)=>{const t0=Date.now();while(Date.now()-t0<ms){const v=await ev(expr);if(v&&!v.__err)return v;await sleep(250)}return null};
const idle=()=>ev(`new Promise(r=>{const m=${P}.S.map;setTimeout(r,6000);if(m.loaded()&&!m.isMoving())setTimeout(r,400);else m.once('idle',()=>setTimeout(r,200))})`);
/* Optional (RV_RELAY_BASEMAP=1): some hosts' headless Chrome cannot fetch the basemap hosts (map.html fails the same
   way there; see the network note in this README), so those requests are relayed through Node's fetch. */
const relayStats={n:0,fail:0};
let holdYearIndex=false,holdDaily=false;const heldFetches=[],heldDaily=[];
t.T.handlers.push(async m=>{if(m.method!=='Fetch.requestPaused')return;const id=m.params.requestId,url=m.params.request.url;
 if(holdYearIndex&&url.indexOf('data/tracks/year_index.js')>=0){heldFetches.push(id);return}
 if(holdDaily&&url.indexOf('data/ais_tracks/daily.json')>=0){heldDaily.push(id);return}
 try{const r=await fetch(url);const buf=Buffer.from(await r.arrayBuffer());relayStats.n++;
  await send('Fetch.fulfillRequest',{requestId:id,responseCode:r.status,responseHeaders:[{name:'Content-Type',value:r.headers.get('content-type')||'application/octet-stream'},{name:'Access-Control-Allow-Origin',value:'*'}],body:buf.toString('base64')})}
 catch(e){relayStats.fail++;await send('Fetch.failRequest',{requestId:id,errorReason:'Failed'})}});
/* Headless Chrome here reuses cached OpenFreeMap responses that were stored without CORS headers (cache-control max-age=86400),
   which makes the basemap style fetch fail. Bypass the HTTP cache for the test browser, as a fresh profile would. */
await send('Network.setCacheDisabled',{cacheDisabled:true});
/* Warm-up: on this box the first requests a freshly launched headless Chrome makes (basemap style, first data fetch) can fail
   while the box's request layer attaches to the browser; later loads are fine. Load a small page once, then clear the
   collected errors, so the real checks start on a settled browser. Observed only on a fresh browser, so this is an environment race, not a page bug. */
await nav('404.html',2500);T.errors.length=0;T.net.length=0;
const basemapPatterns=process.env.RV_RELAY_BASEMAP==='1'?[{urlPattern:'https://tiles.openfreemap.org/*'},{urlPattern:'https://gibs.earthdata.nasa.gov/*'}]:[];
if(basemapPatterns.length)await send('Fetch.enable',{patterns:basemapPatterns});
const armIndexHold=async()=>{
  holdYearIndex=true;heldFetches.length=0;
  const extra=[{urlPattern:'*data/tracks/year_index.js*',requestStage:'Request'}];
  if(holdDaily)extra.push({urlPattern:'*data/ais_tracks/daily.json*',requestStage:'Request'});
  await send('Fetch.enable',{patterns:basemapPatterns.concat(extra)});
};
const releaseIndexHold=async()=>{
  holdYearIndex=false;
  const ids=heldFetches.splice(0);
  for(const id of ids){try{await send('Fetch.continueRequest',{requestId:id})}catch(e){}}
  if(holdDaily)await send('Fetch.enable',{patterns:basemapPatterns.concat([{urlPattern:'*data/ais_tracks/daily.json*',requestStage:'Request'}])});
  else if(basemapPatterns.length)await send('Fetch.enable',{patterns:basemapPatterns});
  else await send('Fetch.disable');
};
const armDailyHold=async()=>{
  holdDaily=true;heldDaily.length=0;
  const extra=[{urlPattern:'*data/ais_tracks/daily.json*',requestStage:'Request'}];
  if(holdYearIndex)extra.push({urlPattern:'*data/tracks/year_index.js*',requestStage:'Request'});
  await send('Fetch.enable',{patterns:basemapPatterns.concat(extra)});
};
const releaseDailyHold=async()=>{
  holdDaily=false;
  const ids=heldDaily.splice(0);
  for(const id of ids){try{await send('Fetch.continueRequest',{requestId:id})}catch(e){}}
  if(holdYearIndex)await send('Fetch.enable',{patterns:basemapPatterns.concat([{urlPattern:'*data/tracks/year_index.js*',requestStage:'Request'}])});
  else if(basemapPatterns.length)await send('Fetch.enable',{patterns:basemapPatterns});
  else await send('Fetch.disable');
};
const mouse=async(type,x,y,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:type==='mouseMoved'?0:1,...extra});
const key=async(k,code,mods=0)=>{await send('Input.dispatchKeyEvent',{type:'rawKeyDown',key:k,code,windowsVirtualKeyCode:{ArrowLeft:37,ArrowRight:39,Enter:13,Escape:27,Home:36,End:35,PageUp:33,PageDown:34}[k]||0,modifiers:mods});await send('Input.dispatchKeyEvent',{type:'keyUp',key:k,code,modifiers:mods})};
/* map container offset in page coords */
const mapPx=async(lon,lat)=>ev(`(()=>{const m=${P}.S.map,p=m.project([${lon},${lat}]),r=m.getCanvas().getBoundingClientRect();return {x:r.left+p.x,y:r.top+p.y}})()`);

await viewport(1366,900,false);
await nav('map.html',500);
await waitFor(`${P}&&${P}.S.map&&${P}.S.map.loaded()&&${P}.S.map.getLayer('cl')`);await idle();await sleep(1500);
ok('page loads, map ready',await ev(`!!${P}.S.map.getLayer('pt')`));
ok('desktop load starts with the layers list open',await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'&&document.getElementById('mp-layers-min').getAttribute('aria-label')==='Minimize layers panel'`));
ok('ship search uses the default control size',await ev(`(()=>{const input=document.getElementById('mp-q');const group=input&&input.closest('.input-group');const fs=input?getComputedStyle(input).fontSize:'';const body=getComputedStyle(document.body).fontSize;return !!input&&!!group&&!input.classList.contains('form-control-lg')&&!group.classList.contains('input-group-lg')&&fs===body})()`));
const click=id=>ev(`document.getElementById(${JSON.stringify(id)}).click()`);
const showPositions=async()=>{
  if(await ev(`document.getElementById('ly-ships').checked===true`))return;
  await click('ly-ships');
  await idle();
};
const layerFresh=await ev(`(()=>{
  const ships=document.getElementById('ly-ships');
  const home=document.getElementById('ly-home');
  const note=document.getElementById('mp-legend-ships');
  const homeNote=document.getElementById('mp-legend-home');
  const homeRow=document.querySelector('#mp-legend [data-key="n"]');
  const rows=[...document.querySelectorAll('#mp-legend [data-ship-legend]')];
  const chip=document.getElementById('mp-active-list').textContent||'';
  const g=${P}.S.map.getSource('ships')._data.geojson;
  const homeOnly=(g.features||[]).filter(f=>f.properties&&f.properties.r==='n').length;
  return {ships:!!ships.checked,show:${P}.S.showShips,home:!!home.checked,showHome:${P}.S.showHome,homeDisabled:!!home.disabled,vis:${P}.S.map.getLayoutProperty('pt','visibility'),chip,note:note&&!note.hidden?note.textContent:'',homeNote:homeNote&&!homeNote.hidden?homeNote.textContent:'',rows:rows.length,rowsHidden:rows.every(el=>el.hidden),homeRowHidden:!!(homeRow&&homeRow.hidden),homeOnly};
})()`);
ok('vessel positions and home-port markers start off on a fresh load',!!(layerFresh&&layerFresh.ships===false&&layerFresh.show===false&&layerFresh.home===false&&layerFresh.showHome===false&&layerFresh.homeDisabled&&layerFresh.vis==='none'&&layerFresh.homeOnly===0&&layerFresh.chip.indexOf('Vessel positions')<0&&layerFresh.chip.indexOf('Home ports')<0&&/^Basemap/.test(layerFresh.chip)&&layerFresh.chip.indexOf('Cruise tracks')>=0&&layerFresh.chip.indexOf('AIS tracks')<0&&layerFresh.note==='Vessel positions are off.'&&layerFresh.homeNote==='Ships with no position are not shown at their home port.'&&layerFresh.rows>=4&&layerFresh.rowsHidden&&layerFresh.homeRowHidden),layerFresh);
await showPositions();
const positionsOn=await ev(`(()=>{
  const home=document.getElementById('ly-home');
  const homeNote=document.getElementById('mp-legend-home');
  const homeRow=document.querySelector('#mp-legend [data-key="n"]');
  const g=${P}.S.map.getSource('ships')._data.geojson;
  const homeOnly=(g.features||[]).filter(f=>f.properties&&f.properties.r==='n').length;
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {ships:document.getElementById('ly-ships').checked,vis:${P}.S.map.getLayoutProperty('pt','visibility'),drawn:${P}.S.map.queryRenderedFeatures({layers:['pt','cl']}).length,home:home.checked,homeDisabled:home.disabled,homeOnly,chip,homeNote:homeNote&&!homeNote.hidden?homeNote.textContent:'',homeRowHidden:!!(homeRow&&homeRow.hidden)};
})()`);
ok('turning vessel positions on leaves home-port markers off',!!(positionsOn&&positionsOn.ships&&positionsOn.vis==='visible'&&positionsOn.drawn>0&&positionsOn.home===false&&positionsOn.homeDisabled===false&&positionsOn.homeOnly===0&&/Vessel positions/.test(positionsOn.chip)&&positionsOn.chip.indexOf('Home ports')<0&&positionsOn.homeNote==='Ships with no position are not shown at their home port.'&&positionsOn.homeRowHidden),positionsOn);
await click('ly-home');await idle();
const homeOn=await ev(`(()=>{
  const homeNote=document.getElementById('mp-legend-home');
  const homeRow=document.querySelector('#mp-legend [data-key="n"]');
  const g=${P}.S.map.getSource('ships')._data.geojson;
  const homeOnly=(g.features||[]).filter(f=>f.properties&&f.properties.r==='n').length;
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {home:document.getElementById('ly-home').checked,showHome:${P}.S.showHome,homeOnly,chip,noteHidden:!!(homeNote&&homeNote.hidden),rowShown:!!(homeRow&&!homeRow.hidden)};
})()`);
ok('turning home-port markers on shows ships with no position',!!(homeOn&&homeOn.home&&homeOn.showHome&&homeOn.homeOnly>0&&/Home ports/.test(homeOn.chip)&&homeOn.noteHidden&&homeOn.rowShown),homeOn);
await click('ly-home');await idle();
const drawn=async layer=>{
  await ev(`void ${P}.S.map.jumpTo({center:[0,15],zoom:0.7})`);await idle();
  return waitFor(`(()=>{const m=${P}.S.map,l=${JSON.stringify(layer)};if(!m.getLayer(l)||m.getLayoutProperty(l,'visibility')==='none')return 0;const n=m.queryRenderedFeatures({layers:[l]}).length;return n>0?n:0})()`,30000);
};
await waitFor(`${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length===0&&${P}.S.aisFC&&${P}.S.aisFC.features.length===0&&${P}.S.sources.ais.state==='outsideCoverage'&&${P}.S.sources.lines.state==='ready'`,40000);
const nTrk=await drawn('trk');
ok('2026 cruise track lines are drawn',nTrk>0,{rendered:nTrk,source:await ev(`${P}.S.trkFC.features.length`)});
ok('2026 simplified cruise lines stay empty',await ev(`${P}.S.tracksFC.features.length===0&&${P}.S.sources.lines.state==='ready'`));
ok('2026 AIS day lines stay empty outside coverage',await ev(`${P}.S.aisFC.features.length===0&&${P}.S.sources.ais.state==='outsideCoverage'&&/outside worldwide AIS coverage/.test((document.getElementById('ly-ais-note')||{}).textContent||'')&&!(document.getElementById('ly-ais-note')||{}).hidden`));
const show2026=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  const status=document.getElementById('mp-layer-status').textContent||'';
  const note=document.getElementById('ly-ais-note');
  return {chip,status,note:note?note.textContent:'',ais:${P}.S.ais,checked:document.getElementById('ly-ais').checked,state:${P}.S.sources.ais.state,n:${P}.S.aisFC.features.length,live:document.getElementById('mp-active').getAttribute('aria-live'),yearLive:document.getElementById('map-year-readout').getAttribute('aria-live')};
})()`);
ok('2026 Showing strip does not claim AIS tracks and names outside coverage',!!(show2026&&show2026.ais&&show2026.checked&&show2026.state==='outsideCoverage'&&show2026.n===0&&show2026.chip.indexOf('AIS tracks')<0&&show2026.chip.indexOf('AIS on, outside coverage')>=0&&show2026.chip.indexOf('failed')<0&&/No AIS day lines for this year/.test(show2026.status)&&show2026.status.indexOf('unavailable')<0&&show2026.live==='polite'),show2026);
if(await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')!=='true'`)){await click('mp-legend-toggle');await sleep(200)}
const legend2026=await ev(`(()=>{
  const vis=el=>!!(el&&!el.hidden&&el.getClientRects().length);
  const solid=document.querySelector('#mp-legend [data-track-legend="solid"]');
  const join=document.querySelector('#mp-legend [data-track-legend="join"]');
  const matched=document.querySelector('#mp-legend [data-track-legend="matched"]');
  const ais=document.querySelector('#mp-legend [data-track-legend="ais"]');
  const link=document.querySelector('#mp-legend-ais a[href="data-freshness.html#ais_tracks"]');
  const jump=document.getElementById('mp-ais-year-jump');
  const ships=[...document.querySelectorAll('#mp-legend [data-ship-legend]')];
  return {
    year:(document.getElementById('mp-legend-year')||{}).textContent||'',
    tracksHead:(document.getElementById('mp-legend-tracks-h')||{}).textContent||'',
    solid:vis(solid)&&/Solid recorded cruise line/.test(solid.textContent)&&!!solid.querySelector('.mp-line-solid'),
    join:vis(join)&&/approximate connector/.test(join.textContent)&&!!join.querySelector('.mp-line-join'),
    matchedHidden:!matched||matched.hidden,
    aisHidden:!ais||ais.hidden,
    active:/Registry status \\(Active, Listed, Unconfirmed and so on\\) is separate/.test(document.getElementById('mp-legend').textContent||''),
    link:!!link&&link.getAttribute('href')==='data-freshness.html#ais_tracks',
    jump:!!jump&&!jump.hidden&&jump.getAttribute('aria-label')==='Show worldwide AIS day lines for 2025',
    shipsKept:ships.length>=4,
    shipsOn:ships.filter(el=>el.getAttribute('data-key')!=='n').every(el=>!el.hidden)
  };
})()`);
ok('2026 legend names the year, cruise samples, Active note, and AIS coverage link',!!(legend2026&&legend2026.year==='Year 2026'&&/Tracks drawn for 2026/.test(legend2026.tracksHead)&&legend2026.solid&&legend2026.join&&legend2026.matchedHidden&&legend2026.aisHidden&&legend2026.active&&legend2026.link&&legend2026.jump&&legend2026.shipsKept&&legend2026.shipsOn),legend2026);
await ev(`document.getElementById('mp-ais-year-jump').focus()`);
ok('2026 AIS year jump can take keyboard focus',await ev(`document.activeElement&&document.activeElement.id==='mp-ais-year-jump'&&document.activeElement.getAttribute('aria-label')==='Show worldwide AIS day lines for 2025'`));
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13,text:'\r'});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,nativeVirtualKeyCode:13});
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&${P}.S.ais===true&&document.getElementById('ly-ais').checked===true&&${P}.S.aisFC&&${P}.S.aisFC.features.length>0&&(${P}.S.sources.ais.state==='ready'||${P}.S.sources.ais.state==='partial')`,40000);
const jump2025=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  const ais=document.querySelector('#mp-legend [data-track-legend="ais"]');
  const matched=document.querySelector('#mp-legend [data-track-legend="matched"]');
  return {year:${P}.S.year,ais:${P}.S.ais,checked:document.getElementById('ly-ais').checked,n:${P}.S.aisFC.features.length,chip,yearText:document.getElementById('map-year-value').textContent,legendYear:(document.getElementById('mp-legend-year')||{}).textContent||'',aisShown:!!(ais&&!ais.hidden&&/Worldwide AIS day line/.test(ais.textContent)&&ais.querySelector('.mp-line-ais')),matchedShown:!!(matched&&!matched.hidden&&/Matched cruise line/.test(matched.textContent)),focus:document.activeElement&&document.activeElement.id,jumpHidden:!!(document.getElementById('mp-ais-year-jump')&&document.getElementById('mp-ais-year-jump').hidden)};
})()`);
ok('quick jump from 2026 opens 2025, keeps AIS checked, and draws AIS day lines',!!(jump2025&&jump2025.year==='2025'&&jump2025.ais&&jump2025.checked&&jump2025.n>0&&jump2025.chip.indexOf('AIS tracks')>=0&&jump2025.chip.indexOf('outside coverage')<0&&jump2025.yearText==='2025'&&jump2025.legendYear==='Year 2025'&&jump2025.aisShown&&jump2025.jumpHidden),jump2025);
ok('AIS year jump leaves keyboard focus on a remaining control',!!(jump2025&&(jump2025.focus==='ly-ais'||jump2025.focus==='map-year-prev')),jump2025);
await ev(`${P}.goYear('2026')`);
await waitFor(`${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.sources.ais.state==='outsideCoverage'&&${P}.S.ais===true&&document.getElementById('ly-ais').checked===true`,30000);
ok('returning to 2026 keeps the AIS checkbox on and stays outside coverage',await ev(`${P}.S.ais===true&&document.getElementById('ly-ais').checked===true&&${P}.S.sources.ais.state==='outsideCoverage'&&(document.getElementById('mp-active-list').textContent||'').indexOf('AIS on, outside coverage')>=0&&(document.getElementById('mp-active-list').textContent||'').indexOf('AIS tracks')<0`));
if(await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'`)){await click('mp-legend-toggle');await sleep(150)}
ok('year arrows are visible buttons',await ev(`(()=>{const a=document.getElementById('map-year-prev'),b=document.getElementById('map-year-next');const r=a.getBoundingClientRect();return !!a&&!!b&&a.getAttribute('aria-label')==='Previous year'&&b.getAttribute('aria-label')==='All years'&&b.title==='All years'&&!a.disabled&&!b.disabled&&r.width>=24&&r.height>=24})()`));
await click('map-year-prev');
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,30000);
ok('previous year button steps to 2025 and still draws tracks',(await drawn('trk'))>0,await ev(`${P}.S.year`));
ok('Next on an earlier year still steps one year',await ev(`${P}.S.year==='2025'&&document.getElementById('map-year-value').textContent==='2025'&&document.getElementById('map-year-next').getAttribute('aria-label')==='Next year'&&document.getElementById('map-year-next').title===''&&!document.getElementById('map-year-next').disabled`));
await ev(`document.getElementById('map-year-next').focus()`);
await key('ArrowLeft','ArrowLeft');await sleep(200);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy`,20000);
ok('Left arrow on the year control steps back one year',await ev(`${P}.S.year==='2024'&&document.getElementById('map-year-value').textContent==='2024'`));
await ev(`document.getElementById('map-year-prev').focus()`);
await key('ArrowRight','ArrowRight');await sleep(200);
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy`,20000);
ok('Right arrow on the year control steps forward one year',await ev(`${P}.S.year==='2025'`));
const ends=await ev(`({a:${P}.S.years[0],z:${P}.S.years.slice(-1)[0]})`);
await ev(`${P}.goYear(${JSON.stringify(ends.a)})`);
await waitFor(`${P}.S.year===${JSON.stringify(ends.a)}&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.some(f=>f.properties.src==='jasadcp')`,30000);
ok('first year disables Previous year and includes a JASADCP track',await ev(`document.getElementById('map-year-prev').disabled&&!document.getElementById('map-year-next').disabled&&${P}.S.trkFC.features.some(f=>f.properties.src==='jasadcp')`));
ok('that year draws track lines',(await drawn('trk'))>0);
await ev(`${P}.goYear(${JSON.stringify(ends.z)})`);
await waitFor(`${P}.S.year===${JSON.stringify(ends.z)}&&!${P}.S.yearBusy`,20000);
ok('Next stays enabled at the newest year',await ev(`!document.getElementById('map-year-next').disabled&&!document.getElementById('map-year-prev').disabled&&document.getElementById('map-year-value').textContent===${JSON.stringify(ends.z)}`));
ok('Next at the newest year is labelled All years',await ev(`(()=>{const b=document.getElementById('map-year-next');return b.getAttribute('aria-label')==='All years'&&b.title==='All years'})()`));
await ev(`${P}.goYear('2024')`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy`,20000);
await ev(`void ${P}.S.map.jumpTo({center:[-40,25],zoom:1.4})`);await idle();
const BASEU=process.env.BASE||'http://127.0.0.1:8000/';
const posPack=await (await fetch(new URL('data/map_prototype.json', BASEU))).json();
const posDates=(posPack.v||[]).filter(r=>Array.isArray(r.p)&&/^\d{4}-\d{2}-\d{2}$/.test(String(r.p[2]||''))).map(r=>r.p[2]);
const maxPos=posDates.reduce((a,b)=>a>b?a:b,'');
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const [py,pm,pd]=maxPos.split('-');
const shown=`${+pd} ${MONTHS[+pm-1]} ${py}`;
const posSummary=await ev(`document.getElementById('mp-summary').textContent`);
const posLegend=await ev(`document.getElementById('mp-legend').textContent`);
const posCoverage=await ev(`(()=>{try{const j=JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);const ds=(j['@graph']||[]).find(x=>x['@type']==='Dataset');return ds&&ds.temporalCoverage||''}catch(e){return ''}})()`);
const posRendered=await ev(`(()=>{const m=${P}.S.map;return m.queryRenderedFeatures({layers:['pt','cl']}).length})()`);
ok('position layer has rendered features',posRendered>0,posRendered);
ok('stated newest position date equals the max date in the rebuilt JSON',
  posPack.meta&&posPack.meta.latest_position_date===maxPos
  &&posSummary.includes('Newest position in the data: '+shown+'.')
  &&posLegend.includes(shown)
  &&String(posCoverage).endsWith('/'+maxPos),
  {maxPos,shown,meta:posPack.meta&&posPack.meta.latest_position_date,coverage:posCoverage,summary:posSummary});
const ld=await ev(`(()=>{try{const j=JSON.parse(document.querySelector('script[type="application/ld+json"]').textContent);return j['@graph'].map(x=>x['@type']+':'+(x.numberOfItems||''))}catch(e){return 'ERR '+e}})()`);
ok('JSON-LD parses (WebPage, Dataset, ItemList)',Array.isArray(ld)&&ld.length===3,ld);
ok('nav: Home first',await ev(`document.querySelector('#mainNav .nav-link').textContent.trim()==='Home'`));
ok('nav: Ship map is the current page',await ev(`(()=>{const a=document.querySelector('#mainNav a[href="map.html"]');return !!a&&a.classList.contains('active')&&a.getAttribute('aria-current')==='page'&&a.textContent.trim()==='Ship map'})()`));
ok('theme toggle present',await ev(`!!document.getElementById('rvTheme')`));
ok('no em or en dash in rendered text',await ev(`!/[\\u2013\\u2014]/.test(document.body.innerText)`));
const counts=await ev(`(()=>{const m=${P}.S.map;return {cl:m.queryRenderedFeatures({layers:['cl']}).length,pt:m.queryRenderedFeatures({layers:['pt']}).length,z:m.getZoom()}})()`);
ok('clusters at world zoom',counts.cl>5,counts);
await shot('01_desktop_default.png',false);
/* zoom levels: a cluster seen at zoom 3 must split into smaller groups or single ships when zoomed to its expansion zoom,
   and the rendered pieces must account for all of its ships. Checked for the three largest splittable clusters. */
await ev(`void ${P}.S.map.jumpTo({center:[-40,25],zoom:3})`);await idle();
const big=await ev(`(async()=>{const m=${P}.S.map,src=m.getSource('ships');const fs=m.queryRenderedFeatures({layers:['cl']}).sort((a,b)=>b.properties.point_count-a.properties.point_count);const out=[];const seen=new Set();
 for(const f of fs){const id=f.properties.cluster_id;if(seen.has(id))continue;seen.add(id);const z=await src.getClusterExpansionZoom(id);if(z<=11){out.push({id,n:f.properties.point_count,z,c:f.geometry.coordinates,leaves:(await src.getClusterLeaves(id,10000,0)).map(l=>l.properties.i).sort((a,b)=>a-b)})}if(out.length>=3)break}return out})()`);
const splits=[];
ok('found splittable clusters at zoom 3',Array.isArray(big)&&big.length===3,big);
for(const c of (Array.isArray(big)?big:[])){
 await ev(`void ${P}.S.map.jumpTo({center:[${c.c[0]},${c.c[1]}],zoom:${c.z}+0.01})`);await idle();
 const r=await ev(`(async()=>{const m=${P}.S.map,src=m.getSource('ships');const want=new Set(${JSON.stringify(c.leaves)});let got=0,pieces=0,same=false;
  const fs=m.queryRenderedFeatures({layers:['cl','pt']});const done=new Set();
  for(const f of fs){if(f.properties.cluster_id!=null){const id=f.properties.cluster_id;if(done.has('c'+id))continue;done.add('c'+id);if(id===${c.id})same=true;const lv=await src.getClusterLeaves(id,10000,0);const hit=lv.filter(l=>want.has(l.properties.i)).length;if(hit){pieces++;got+=hit}}
   else{const i=f.properties.i;if(done.has('p'+i))continue;done.add('p'+i);if(want.has(i)){pieces++;got++}}}
  return {pieces,got,same}})()`);
 splits.push({n:c.n,z:c.z,...r});
}
ok('clusters split into smaller groups or ships on zoom in (3 largest clusters)',splits.length===3&&splits.every(x=>!x.same&&x.pieces>=2&&x.got===x.n),splits);
/* hover tooltip on a single ship */
await ev(`void ${P}.S.map.jumpTo({center:[-75.1,38.8],zoom:7})`);await idle();
const hv=await ev(`(()=>{const m=${P}.S.map;const f=m.queryRenderedFeatures({layers:['pt']});if(!f.length)return null;const g=f[0];return {i:g.properties.i,c:g.geometry.coordinates,xy:(q=>{const r=m.getCanvas().getBoundingClientRect();return {x:r.left+q.x,y:r.top+q.y}})(m.project(g.geometry.coordinates))}})()`);
let tipText=null;
if(hv&&hv.xy){const p=(hv&&hv.xy)||{x:-100,y:-100};await mouse('mouseMoved',p.x-20,p.y-20);await mouse('mouseMoved',p.x,p.y);await sleep(300);
 tipText=await ev(`document.getElementById('mp-tip').hidden?null:document.getElementById('mp-tip').textContent`);
 const name=await ev(`${P}.S.rows[${hv.i}].n`);ok('hover shows the ship name without a click',tipText&&tipText.startsWith(name),tipText);
 const shipDay=await ev(`(()=>{const fs=${P}.S.map.queryRenderedFeatures({layers:['pt']});const hit=fs.map(f=>${P}.S.rows[f.properties.i]).find(o=>o&&o.p);return hit?{id:hit.id,day:hit.p.day}:null})()`);
 const fileRow=shipDay&&(posPack.v||[]).find(r=>r.id===shipDay.id);
 ok('a rendered ship position date matches the rebuilt JSON',!!(shipDay&&fileRow&&Array.isArray(fileRow.p)&&fileRow.p[2]===shipDay.day),{shipDay,file:fileRow&&fileRow.p&&fileRow.p[2]});
 await shot('02_hover_tooltip.png',false);
 await mouse('mousePressed',p.x,p.y);await mouse('mouseReleased',p.x,p.y);await sleep(500);
 ok('click opens the slide-out panel',await ev(`!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-title').textContent===${P}.S.rows[${hv.i}].n`));
 ok('panel has focus on open',await ev(`document.activeElement.id==='mp-panel-title'`));
 await key('Escape','Escape');await sleep(200);
 ok('Escape closes panel',await ev(`document.getElementById('mp-panel').hidden`));
}else ok('found a ship to hover',false);
/* cluster hover */
await ev(`void ${P}.S.map.jumpTo({center:[-40,25],zoom:1.4})`);await idle();
const cf=await ev(`(()=>{const m=${P}.S.map;const fs=m.queryRenderedFeatures({layers:['cl']}).sort((a,b)=>b.properties.point_count-a.properties.point_count);const cover=new Set(['trk','trk-join','tracks','aisg']);for(const f of fs){const p=m.project(f.geometry.coordinates);const under=m.queryRenderedFeatures([p.x,p.y]).map(u=>u.layer.id);if(under.some(id=>cover.has(id)))continue;if(under.indexOf('cl')>=0||under.indexOf('cl-n')>=0)return f.geometry.coordinates}return null})()`);
if(cf){const p=await mapPx(cf[0],cf[1]);await mouse('mouseMoved',p.x,p.y);await sleep(300);const tt=await ev(`document.getElementById('mp-tip').textContent`);ok('cluster hover shows a count breakdown',/ships/.test(tt),tt);
 const z0=await ev(`${P}.S.map.getZoom()`);await mouse('mousePressed',p.x,p.y);await mouse('mouseReleased',p.x,p.y);await sleep(900);const z1=await ev(`${P}.S.map.getZoom()`);ok('cluster click zooms in',z1>z0,{z0,z1});await mouse('mouseMoved',5,5)}
else ok('cluster hover shows a count breakdown',false,cf);
/* search */
const doSearch=async q=>{await ev(`(()=>{const i=document.getElementById('mp-q');i.focus();i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input'))})()`);await sleep(300);const first=await ev(`(()=>{const li=document.querySelector('#mp-results [role=option]');return li?li.textContent:null})()`);await key('Enter','Enter');await sleep(1200);return {first,title:await ev(`document.getElementById('mp-panel').hidden?null:document.getElementById('mp-panel-title').textContent`)}};
const s1=await doSearch('Hugh R. Sharp');ok('search by name',s1.title==='Hugh R. Sharp',s1);
ok('result list closes after a pick',await ev(`document.getElementById('mp-results').hidden&&document.getElementById('mp-q').getAttribute('aria-expanded')==='false'`));
ok('schedule entries never show an empty date',!/\(,/.test(await ev(`document.getElementById('mp-panel-body').textContent`)));
const untitledPack=(posPack.v||[]).filter(r=>((r.sc&&r.sc.next)||[]).concat((r.sc&&r.sc.recent)||[]).some(e=>Array.isArray(e)&&!e[0]));
ok('schedule pointers store entry kind when title is empty',untitledPack.length>0&&untitledPack.every(r=>((r.sc.next||[]).concat(r.sc.recent||[])).every(e=>e[0]||e[4])),untitledPack.length);
const aeSearch=await doSearch('Atlantic Explorer');
const aePanel=await ev(`(()=>{const body=document.getElementById('mp-panel-body');return {title:document.getElementById('mp-panel-title').textContent,text:body?body.textContent:'',untitled:/Untitled entry/.test(body?body.textContent:''),standby:/standby/.test(body?body.textContent:'')}})()`);
ok('Atlantic Explorer panel uses entry kind, not Untitled entry',aeSearch.title==='Atlantic Explorer'&&aePanel&&aePanel.standby&&!aePanel.untitled,aePanel);
await shot('map_schedule_kind_popup.png',false);
await ev(`void ${P}.closePanel()`);
await shot('03_search_panel_sharp.png',false);
const s2=await doSearch('9388443');ok('search by IMO',s2.title==='Hugh R. Sharp',s2);
const s3=await doSearch('367063060');ok('search by MMSI',s3.title==='Hugh R. Sharp',s3);
const s4=await doSearch('atlantis');ok('partial name search',!!s4.title,s4);
await ev(`void ${P}.closePanel()`);
const typeOnly=async q=>{
  await ev(`(()=>{const i=document.getElementById('mp-q');i.focus();i.value=${JSON.stringify(q)};i.dispatchEvent(new Event('input'))})()`);
  await sleep(300);
  return ev(`(()=>{
    const q=new URLSearchParams(location.search);
    const opts=[...document.querySelectorAll('#mp-results [role=option]')].map(li=>({id:li.id,text:li.textContent,html:li.innerHTML,meta:(li.querySelector('.mp-opt-meta')||{}).textContent||'',tags:li.querySelectorAll('img,script').length}));
    return {opts,ship:q.get('ship'),year:q.get('year'),box:q.get('box'),selected:${P}.S.selected,panelHidden:document.getElementById('mp-panel').hidden,url:location.search,fleet:[...document.querySelectorAll('#mp-fleet input:checked, [data-fleet] input:checked')].map(el=>el.value||el.id)};
  })()`);
};
const beforeType=await ev(`({ship:new URLSearchParams(location.search).get('ship'),year:${P}.S.year,all:${P}.S.allYears,box:!!${P}.S.box,selected:${P}.S.selected,url:location.search,datasets:document.getElementById('mp-datasets')?document.getElementById('mp-datasets').outerHTML.slice(0,80):''})`);
const typedId=await typeOnly('MV-0423');
ok('typing a vessel ID lists Sharp with the ID in option metadata and does not change the map',
  typedId&&typedId.opts.length===1&&/Hugh R\. Sharp/.test(typedId.opts[0].text)&&/MV-0423/.test(typedId.opts[0].meta||typedId.opts[0].text)
  &&typedId.opts[0].tags===0&&typedId.panelHidden===true&&typedId.selected===beforeType.selected
  &&typedId.year===(new URLSearchParams(beforeType.url).get('year'))
  &&typedId.box===(new URLSearchParams(beforeType.url).get('box'))
  &&typedId.ship===(new URLSearchParams(beforeType.url).get('ship'))
  &&typedId.url===beforeType.url,
  {typedId,beforeType});
await key('Enter','Enter');await sleep(1200);
ok('search by vessel ID MV-0423',await ev(`document.getElementById('mp-panel-title').textContent==='Hugh R. Sharp'`),await ev(`document.getElementById('mp-panel-title').textContent`));
await ev(`void ${P}.closePanel()`);
const typedLower=await typeOnly('mv-0423');
ok('search by lowercase vessel ID',typedLower&&typedLower.opts.length===1&&/Hugh R\. Sharp/.test(typedLower.opts[0].text)&&/MV-0423/.test(typedLower.opts[0].text),typedLower);
await key('ArrowDown','ArrowDown');
ok('arrow keys move through a vessel ID match',await ev(`document.getElementById('mp-q').getAttribute('aria-activedescendant')==='mp-opt-0'`));
await key('Escape','Escape');await sleep(250);
ok('Escape closes vessel ID results without opening the panel',await ev(`document.getElementById('mp-results').hidden&&document.getElementById('mp-panel').hidden`));
const typedPad=await typeOnly('  MV-0423  ');
ok('a padded vessel ID paste still finds Sharp',typedPad&&typedPad.opts.length===1&&/Hugh R\. Sharp/.test(typedPad.opts[0].text),typedPad);
const typedMissing=await typeOnly('MV-9999');
ok('a well-formed missing vessel ID is zero matches',typedMissing&&typedMissing.opts.length===1&&/No ship matches that name, vessel ID, call sign, IMO or MMSI/.test(typedMissing.opts[0].text)&&typedMissing.panelHidden===true,typedMissing);
const typedPartial=await typeOnly('MV-042');
ok('an incomplete vessel ID stays on the existing search path',typedPartial&&!typedPartial.opts.some(o=>/Hugh R\. Sharp/.test(o.text)&&/MV-0423/.test(o.text)),typedPartial);
const typedEmbed=await typeOnly('Sharp MV-0423');
ok('an embedded vessel ID token is not treated as an exact ID lookup',typedEmbed&&typedEmbed.panelHidden===true,typedEmbed);
const typedMarkup=await typeOnly('<b>Sharp</b>');
ok('pasted markup in map search stays text',typedMarkup&&typedMarkup.opts.every(o=>o.tags===0&&!/<b>/i.test(o.html)),typedMarkup);
const sName=await doSearch('Hugh R. Sharp');ok('search by name still finds Sharp',sName.title==='Hugh R. Sharp',sName);
const sCall=await doSearch('WDL9840');ok('search by call sign',sCall.title==='Hugh R. Sharp',sCall);
ok('map search prompt mentions vessel ID and call sign',await ev(`(()=>{const lab=document.querySelector('label[for="mp-q"]');const inp=document.getElementById('mp-q');return !!(lab&&/vessel ID/.test(lab.textContent)&&/call sign/.test(lab.textContent)&&inp&&/vessel ID/.test(inp.placeholder)&&/call sign/.test(inp.placeholder))})()`));
ok('panel shows registry status badge and live-AIS gap',await ev(`!!document.querySelector('#mp-panel-body [data-status]')&&/Live AIS status: not available yet/.test(document.getElementById('mp-panel-body').textContent)&&/Port calls from AIS: not available yet/.test(document.getElementById('mp-panel-body').textContent)`));
const au=await ev(AUDIT);ok('external links target=_blank rel=noopener',au.bad.length===0,au);
await ev(`void ${P}.closePanel()`);
/* layers: one at a time */
const clickId=id=>ev(`document.getElementById('${id}').click()`);
await clickId('ly-depth');await sleep(1500);
ok('depth layer on',await ev(`${P}.S.map.getLayoutProperty('gebco','visibility')==='visible'`));
await shot('04_layer_depth.png',false);
await clickId('ly-tracks');await waitFor(`${P}.S.tracksFC`);await sleep(800);
ok('tracks on turns depth off (one at a time)',await ev(`${P}.S.map.getLayoutProperty('tracks','visibility')==='visible'&&${P}.S.map.getLayoutProperty('gebco','visibility')==='none'&&!document.getElementById('ly-depth').checked`));
ok('active-layer indicator names tracks',await ev(`/Cruise tracks/.test(document.getElementById('mp-active-list').textContent)&&!/Ocean depth/.test(document.getElementById('mp-active-list').textContent)`));
ok('Argo floats start off',await ev(`document.getElementById('ly-ar').checked===false&&${P}.S.ar===false`));
await clickId('ly-plat');await waitFor(`${P}.S.platFC&&${P}.S.platFC.features.length`);await sleep(800);
ok('platform layer on with types',await ev(`${P}.S.map.getLayoutProperty('plat-pt','visibility')==='visible'&&!document.getElementById('ly-gl').disabled`),await ev(`document.getElementById('mp-layer-status').textContent`));
ok('Argo stays off when uncrewed platforms turn on',await ev(`document.getElementById('ly-ar').checked===false&&${P}.S.platFC.features.length>0&&${P}.S.platFC.features.every(f=>f.properties.k==='g')`));
await clickId('ly-ar');await sleep(800);
ok('turning Argo on renders floats',await ev(`document.getElementById('ly-ar').checked===true&&${P}.S.map.getLayoutProperty('plat-pt','visibility')==='visible'&&${P}.S.map.getSource('plat')._data.features.some(f=>f.properties.k==='a')&&${P}.S.map.queryRenderedFeatures({layers:['plat-pt','plat-cl']}).length>0`));
await clickId('ly-ar');await clickId('ly-plat');await sleep(200);
ok('defaults restored',await ev(`/^BasemapVessel positionsAIS tracks$/.test(document.getElementById('mp-active-list').textContent)`),await ev(`document.getElementById('mp-active-list').textContent`));
const nBefore=await ev(`${P}.S.map.getSource('ships')._data.features?.length??null`);
await clickId('ly-retired');await sleep(300);
const nAfter=await ev(`${P}.S.map.getSource('ships')._data.features?.length??null`);
ok('include retired adds ships',nAfter===null||nAfter>nBefore,{nBefore,nAfter});
await clickId('ly-retired');
/* playback */
await waitFor(`${P}.S.daily`);
await ev(`document.getElementById('pb-day').focus()`);
await key('ArrowLeft','ArrowLeft');await sleep(400);
const d1=await ev(`${P}.S.day`),dmax=await ev(`${P}.playWindow().hi`);
ok('Left arrow steps back one day',d1===dmax-1,{d1,dmax});
await key('ArrowLeft','ArrowLeft',8);await sleep(400);
ok('Shift+Left steps back 30 days',await ev(`${P}.S.day`)===dmax-31);
await key('ArrowRight','ArrowRight');await sleep(400);ok('Right arrow steps forward',await ev(`${P}.S.day`)===dmax-30);
await ev(`(()=>{const d=document.getElementById('pb-date');d.value='2024-03-01';})()`);await clickId('pb-go');await sleep(600);
const jl=await ev(`document.getElementById('pb-label').textContent`);ok('jump to date',/^1 Mar 2024/.test(jl)&&await ev(`${P}.S.daily&&${P}.S.day===${P}.dayIndex('2024-03-01')`),jl);
ok('ship layers hidden, day layer shown in playback',await ev(`${P}.S.map.getLayoutProperty('pt','visibility')==='none'&&${P}.S.map.getLayoutProperty('day-pt','visibility')==='visible'`));
await ev(`void ${P}.S.map.jumpTo({center:[-40,25],zoom:1.4})`);await idle();
await shot('05_playback_2023-03-01.png',false);
await ev(`(()=>{const s=document.getElementById('pb-speed');s.value='30';s.dispatchEvent(new Event('change'))})()`);
const a0=await ev(`${P}.S.day`);await clickId('pb-play');await sleep(2000);await clickId('pb-play');const a1=await ev(`${P}.S.day`);
ok('play at 1 month per second advances about 60 days in 2 s',a1-a0>=35&&a1-a0<=75,{a0,a1});
await ev(`(()=>{const s=document.getElementById('pb-speed');s.value='1';s.dispatchEvent(new Event('change'))})()`);
const b0=await ev(`${P}.S.day`);await clickId('pb-play');await sleep(2000);await clickId('pb-play');const b1=await ev(`${P}.S.day`);
ok('play at 1 day per second advances about 2 days',b1-b0>=1&&b1-b0<=3,{b0,b1});
await ev(`(()=>{const d=document.getElementById('pb-date');d.value='2019-01-01';})()`);await clickId('pb-go');await sleep(400);
ok('out-of-range date gives a message',/Pick a date/.test(await ev(`document.getElementById('pb-label').textContent`)));
await ev(`(()=>{const s=document.getElementById('pb-speed');s.value='1';s.dispatchEvent(new Event('change'))})()`);
await clickId('pb-play');await sleep(150);
const heldDay=await ev(`({play:${P}.S.playing,day:new URLSearchParams(location.search).get('day'),shown:${P}.dayIso(${P}.S.day)})`);
await ev(`(()=>{const d=document.getElementById('pb-date');d.value='2019-01-01';})()`);await clickId('pb-go');await sleep(200);
const keptDay=await ev(`({play:${P}.S.playing,day:new URLSearchParams(location.search).get('day'),shown:${P}.dayIso(${P}.S.day),label:document.getElementById('pb-label').textContent,btn:document.getElementById('pb-play').textContent})`);
ok('an out-of-range date during playback leaves play running and the address bar unchanged',!!(heldDay&&keptDay&&heldDay.play&&keptDay.play&&keptDay.day===heldDay.day&&keptDay.btn==='Pause'&&/Pick a date/.test(keptDay.label||'')),{heldDay,keptDay});
await clickId('pb-play');await sleep(200);
ok('pausing playback writes the day that is showing',await ev(`!${P}.S.playing&&document.getElementById('pb-play').textContent==='Play'&&new URLSearchParams(location.search).get('day')===${P}.dayIso(${P}.S.day)`));
await clickId('pb-play');await sleep(100);
await ev(`(()=>{const d=document.getElementById('pb-date');d.value='2024-08-01';})()`);await clickId('pb-go');await sleep(400);
ok('a date jump during playback pauses on that day and updates the address bar',await ev(`!${P}.S.playing&&${P}.dayIso(${P}.S.day)==='2024-08-01'&&new URLSearchParams(location.search).get('day')==='2024-08-01'&&document.getElementById('pb-play').textContent==='Play'`));
await clickId('pb-exit');await sleep(300);
ok('exit playback restores latest positions',await ev(`${P}.S.day===-1&&${P}.S.map.getLayoutProperty('pt','visibility')==='visible'`));
await clickId('ly-ships');await sleep(200);
ok('vessel positions can be turned off again before another day step',await ev(`!${P}.S.showShips&&document.getElementById('ly-ships').checked===false&&${P}.S.map.getLayoutProperty('pt','visibility')==='none'`));
await ev(`document.getElementById('pb-day').focus()`);
await key('ArrowLeft','ArrowLeft');await sleep(400);
const stepOn=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {ships:document.getElementById('ly-ships').checked,show:${P}.S.showShips,day:${P}.S.day,vis:${P}.S.map.getLayoutProperty('day-pt','visibility'),pt:${P}.S.map.getLayoutProperty('pt','visibility'),chip};
})()`);
ok('stepping a day turns vessel positions on',!!(stepOn&&stepOn.ships&&stepOn.show&&stepOn.day>=0&&stepOn.vis==='visible'&&stepOn.pt==='none'&&/Positions on /.test(stepOn.chip)&&stepOn.chip.indexOf('Vessel positions')<0),stepOn);
await clickId('pb-exit');await sleep(300);
const stepExit=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {ships:document.getElementById('ly-ships').checked,show:${P}.S.showShips,day:${P}.S.day,pt:${P}.S.map.getLayoutProperty('pt','visibility'),dayVis:${P}.S.map.getLayoutProperty('day-pt','visibility'),chip};
})()`);
ok('back to latest leaves the positions switch on after a day step turned it on',!!(stepExit&&stepExit.ships&&stepExit.show&&stepExit.day===-1&&stepExit.pt==='visible'&&stepExit.dayVis==='none'&&/Vessel positions/.test(stepExit.chip)),stepExit);
await clickId('ly-ships');await sleep(150);
await ev(`(()=>{const d=document.getElementById('pb-date');d.value='2019-01-01';})()`);await clickId('pb-go');await sleep(300);
ok('a rejected date leaves vessel positions off',await ev(`!${P}.S.showShips&&document.getElementById('ly-ships').checked===false&&${P}.S.day<0&&/Pick a date/.test(document.getElementById('pb-label').textContent||'')`));
await ev(`(()=>{const d=document.getElementById('pb-date');d.value='2024-04-02';})()`);await clickId('pb-go');await sleep(500);
const goOn=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {ships:document.getElementById('ly-ships').checked,show:${P}.S.showShips,day:${P}.dayIso(${P}.S.day),vis:${P}.S.map.getLayoutProperty('day-pt','visibility'),chip};
})()`);
ok('Go turns vessel positions on for the chosen date',!!(goOn&&goOn.ships&&goOn.show&&goOn.day==='2024-04-02'&&goOn.vis==='visible'&&/Positions on /.test(goOn.chip)),goOn);
await clickId('ly-ships');await sleep(200);
await clickId('pb-exit');await sleep(300);
const goExit=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {ships:document.getElementById('ly-ships').checked,show:${P}.S.showShips,day:${P}.S.day,pt:${P}.S.map.getLayoutProperty('pt','visibility'),chip};
})()`);
ok('back to latest leaves vessel positions off when the user turned the switch off',!!(goExit&&goExit.ships===false&&goExit.show===false&&goExit.day===-1&&goExit.pt==='none'&&goExit.chip.indexOf('Vessel positions')<0&&goExit.chip.indexOf('Positions on ')<0),goExit);
await clickId('pb-play');await sleep(500);
const playOn=await ev(`(()=>{
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {ships:document.getElementById('ly-ships').checked,show:${P}.S.showShips,playing:${P}.S.playing,day:${P}.S.day,vis:${P}.S.map.getLayoutProperty('day-pt','visibility'),chip,btn:document.getElementById('pb-play').textContent};
})()`);
ok('Play turns vessel positions on',!!(playOn&&playOn.ships&&playOn.show&&playOn.playing&&playOn.day>=0&&playOn.vis==='visible'&&playOn.btn==='Pause'&&/Positions on /.test(playOn.chip)),playOn);
await clickId('pb-play');await sleep(200);
await clickId('pb-exit');await sleep(300);
ok('back to latest leaves the positions switch on after Play turned it on',await ev(`${P}.S.day===-1&&${P}.S.showShips&&document.getElementById('ly-ships').checked===true&&${P}.S.map.getLayoutProperty('pt','visibility')==='visible'&&/Vessel positions/.test(document.getElementById('mp-active-list').textContent||'')`));
/* Year window and course made good. The page is on 2024, daily positions are loaded, and playback is closed. */
const bn=await ev(`${P}.bearingDeg([0,0],[0,1])`);
ok('bearing north is 0',bn===0,bn);
const be=await ev(`${P}.bearingDeg([0,0],[1,0])`);
ok('bearing east is 90',be===90,be);
const ba=await ev(`${P}.bearingDeg([179,0],[-179,0])`);
ok('bearing across the antimeridian is east',ba===90,ba);
const bs=await ev(`${P}.bearingDeg([4,5],[4,5])`);
ok('bearing of a stationary pair is null',bs==null,bs);
const course=(segs,m,hold)=>ev(`${P}.courseAt(${JSON.stringify(segs)},${m},${hold==null?720:hold})`);
ok('course north follows the span',await course([{a:0,b:1440,pts:[[0,0],[0,10]]}],720)===0);
ok('course east follows the span',await course([{a:0,b:1440,pts:[[0,0],[10,0]]}],720)===90);
const ca=await course([{a:0,b:1440,pts:[[179,0],[-179,0]]}],720);
ok('course across the antimeridian is east',ca===90,ca);
ok('a stationary span gives no rotation',await course([{a:0,b:1440,pts:[[1,1],[1,1]]}],720)==null);
ok('a move under the threshold gives no rotation',await course([{a:0,b:1440,pts:[[0,0],[0,0.01]]}],720)==null);
ok('a single point segment gives no rotation',await course([{a:0,b:1440,pts:[[10,20]]}],720)==null);
ok('holding past the segment gives no rotation',await course([{a:0,b:100,pts:[[0,0],[0,5]]}],400,720)==null);
ok('day icons rotate with the map and latest positions do not',await ev(`(()=>{const m=${P}.S.map;const rot=m.getLayoutProperty('day-pt','icon-rotate');const img=m.getLayoutProperty('day-pt','icon-image');const ptRot=m.getLayoutProperty('pt','icon-rotate');const ptAlign=m.getLayoutProperty('pt','icon-rotation-alignment');return m.getLayoutProperty('day-pt','icon-rotation-alignment')==='map'&&m.getLayoutProperty('day-pt','icon-pitch-alignment')==='viewport'&&m.hasImage('ic-d')&&m.hasImage('ic-dh')&&JSON.stringify(rot).indexOf('h')>=0&&JSON.stringify(img).indexOf('ic-dh')>=0&&JSON.stringify(img).indexOf('ic-d')>=0&&(ptRot==null||ptRot===0)&&ptAlign!=='map'})()`));
const w2024=await ev(`${P}.playWindow()`);
ok('2024 playback runs 1 Jan through 31 Dec',!!(w2024&&!w2024.empty&&w2024.t0&&await ev(`${P}.dayIso(${JSON.stringify(w2024.lo)})`)==='2024-01-01'&&await ev(`${P}.dayIso(${JSON.stringify(w2024.hi)})`)==='2024-12-31'),w2024);
ok('2024 slider and date box stay inside that year',await ev(`(()=>{const w=${P}.playWindow(),r=document.getElementById('pb-day'),d=document.getElementById('pb-date');return r.min===String(w.lo)&&r.max===String(w.hi)&&r.min!=='0'&&d.min===${P}.dayIso(w.lo)&&d.max===${P}.dayIso(w.hi)&&d.min==='2024-01-01'&&d.max==='2024-12-31'})()`));
await ev(`${P}.setDay(${P}.dayIndex('2024-06-15'))`);
await waitFor(`${P}.dayIso(${P}.S.day)==='2024-06-15'`,8000);
const heads=await ev(`(()=>{const fs=(${P}.S.dayFC&&${P}.S.dayFC.features)||[];const hs=fs.map(f=>f.properties&&f.properties.h).filter(h=>typeof h==='number');return {n:fs.length,h:hs.length,min:hs.length?Math.min.apply(null,hs):null,max:hs.length?Math.max.apply(null,hs):null,plain:fs.some(f=>f.properties&&!Object.prototype.hasOwnProperty.call(f.properties,'h'))}})()`);
ok('15 Jun 2024 gives a course to ships that are moving',!!(heads&&heads.n>0&&heads.h>0&&heads.min>=0&&heads.max<=360),heads);
await ev(`document.getElementById('pb-day').focus()`);
await key('Home','Home');await sleep(400);
ok('Home jumps to the first day of 2024',await ev(`${P}.dayIso(${P}.S.day)==='2024-01-01'`));
await key('End','End');await sleep(400);
ok('End jumps to the last day of 2024',await ev(`${P}.dayIso(${P}.S.day)==='2024-12-31'`));
await key('PageDown','PageDown');await sleep(400);
ok('PageDown steps back 30 days inside 2024',await ev(`(()=>{const w=${P}.playWindow();return ${P}.S.day===w.hi-30&&${P}.dayIso(${P}.S.day).slice(0,4)==='2024'})()`));
await key('PageUp','PageUp');await sleep(400);
ok('PageUp steps forward 30 days inside 2024',await ev(`(()=>{const w=${P}.playWindow();return ${P}.S.day===w.hi&&${P}.dayIso(${P}.S.day)==='2024-12-31'})()`));
await ev(`${P}.setDay(${P}.dayIndex('2024-06-15'))`);
await waitFor(`${P}.dayIso(${P}.S.day)==='2024-06-15'`,8000);
await ev(`${P}.goYear('2021',{history:'skip'})`);
await waitFor(`${P}.S.year==='2021'&&!${P}.S.yearBusy&&${P}.dayIso(${P}.S.day)==='2021-12-31'`,30000);
const w2021=await ev(`(()=>{const w=${P}.playWindow(),r=document.getElementById('pb-day'),d=document.getElementById('pb-date');return {w,min:d.min,max:d.max,day:${P}.dayIso(${P}.S.day),rmax:r.max,rmin:r.min}})()`);
ok('2021 playback starts on 9 Aug and the open day clamps to 31 Dec',!!(w2021&&w2021.min==='2021-08-09'&&w2021.max==='2021-12-31'&&w2021.day==='2021-12-31'&&w2021.rmin===String(w2021.w.lo)&&w2021.rmax===String(w2021.w.hi)),w2021);
await ev(`${P}.goYear('2025',{history:'skip'})`);
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&${P}.dayIso(${P}.S.day)==='2025-01-01'`,30000);
const w2025=await ev(`(()=>{const d=document.getElementById('pb-date');return {min:d.min,max:d.max,day:${P}.dayIso(${P}.S.day)}})()`);
ok('2025 playback ends on 17 Apr and an earlier day clamps to 1 Jan',!!(w2025&&w2025.min==='2025-01-01'&&w2025.max==='2025-04-17'&&w2025.day==='2025-01-01'),w2025);
const allW=await ev(`(()=>{${P}.goAllYears({history:'skip'});return ${P}.playWindow()})()`);
ok('All years keeps the full daily file',!!(allW&&allW.empty===false&&allW.lo===0&&allW.t0==='2021-08-09'&&allW.t1==='2025-04-17'&&allW.hi===allW.days-1&&allW.year==='all'),allW);
const none=await ev(`(()=>{${P}.goYear('2026',{history:'skip'});return {year:${P}.S.year,day:${P}.S.day,play:${P}.S.playing,label:document.getElementById('pb-label').textContent}})()`);
ok('2026 shows that the year has no daily positions',!!(none&&none.year==='2026'&&none.day<0&&none.play===false&&/^No daily positions for 2026\. Daily positions cover 9 Aug 2021 to 17 Apr 2025\./.test(none.label||'')),none);
await clickId('pb-play');await sleep(300);
ok('Play does nothing for a year with no daily positions',await ev(`${P}.S.playing===false&&${P}.S.day<0&&document.getElementById('pb-play').textContent==='Play'&&/^No daily positions for 2026\\./.test(document.getElementById('pb-label').textContent||'')`));
await ev(`(()=>{
  ${P}.S.playing=true;
  ${P}.S.day=10;
  const u=new URL(location.href);
  u.searchParams.set('year','2026');
  u.searchParams.set('day','2024-06-15');
  history.replaceState(history.state||{},'',u.pathname+u.search+u.hash);
  const b=document.getElementById('pb-play');
  b.textContent='Pause';b.setAttribute('aria-pressed','true');
  document.getElementById('pb-date').value='2026-01-01';
  return true;
})()`);
await clickId('pb-go');await sleep(300);
ok('a date jump with no daily data stops playback and removes the stale day',await ev(`!${P}.S.playing&&${P}.S.day<0&&document.getElementById('pb-play').textContent==='Play'&&!new URLSearchParams(location.search).has('day')&&new URLSearchParams(location.search).get('year')==='2026'&&/^No daily positions for 2026\\./.test(document.getElementById('pb-label').textContent||'')`));
/* location.replace keeps history.length under Chrome's cap of 50. Later checks expect each box push to raise that length by 1. */
const openReplace=async path=>{await ev(`location.replace(${JSON.stringify(path)})`);await sleep(800)};
await openReplace('map.html?year=2024&day=2023-03-01');
await waitFor(`${P}&&${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-01-01'&&new URLSearchParams(location.search).get('day')==='2024-01-01'&&new URLSearchParams(location.search).get('year')==='2024'`,30000);
ok('a shared day outside the selected year clamps into that year',await ev(`${P}.dayIso(${P}.S.day)==='2024-01-01'&&new URLSearchParams(location.search).get('day')==='2024-01-01'`));
await openReplace('map.html?year=2024&day=2024-06-15');
await waitFor(`${P}&&${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.dayIso(${P}.S.day)==='2024-06-15'&&new URLSearchParams(location.search).get('day')==='2024-06-15'`,40000);
ok('a shared day opens that day inside the selected year',await ev(`${P}.dayIso(${P}.S.day)==='2024-06-15'&&document.getElementById('pb-date').value==='2024-06-15'&&document.getElementById('pb-date').min==='2024-01-01'&&document.getElementById('pb-date').max==='2024-12-31'`));
await ev(`${P}.goYear('2023')`);
await waitFor(`${P}.S.year==='2023'&&${P}.dayIso(${P}.S.day)==='2023-12-31'&&new URLSearchParams(location.search).get('year')==='2023'&&new URLSearchParams(location.search).get('day')==='2023-12-31'`,30000);
ok('changing year during playback clamps the day and the shared link',await ev(`${P}.S.day>=0&&${P}.dayIso(${P}.S.day)==='2023-12-31'&&new URLSearchParams(location.search).get('day')==='2023-12-31'`));
await ev('history.back()');
await waitFor(`${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-06-15'&&new URLSearchParams(location.search).get('year')==='2024'&&new URLSearchParams(location.search).get('day')==='2024-06-15'`,30000);
ok('Back restores the year and the shared day',await ev(`${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-06-15'&&new URLSearchParams(location.search).get('day')==='2024-06-15'`));
/* Daily file returns while the year index is held, so a shared day must not clamp against the default year. */
const dayQuery=()=>ev(`(()=>{const q=new URLSearchParams(location.search);return {year:q.get('year'),day:q.get('day'),page:${P}.S.day,iso:${P}.S.day>=0?${P}.dayIso(${P}.S.day):'',daily:!!${P}.S.daily,index:${P}.S.sources.index.state,all:${P}.S.allYears,urlAll:${P}.S.urlAll,pageYear:${P}.S.year}})()`);
await armIndexHold();
await openReplace('map.html?year=all&day=2022-06-15');
const allEarly=await waitFor(`${P}&&${P}.S.daily&&${P}.S.sources.index.state==='loading'&&${P}.S.urlAll&&!${P}.S.allYears&&${P}.S.day<0&&new URLSearchParams(location.search).get('year')==='all'&&new URLSearchParams(location.search).get('day')==='2022-06-15'`,40000);
ok('a shared all-years day is not clamped to 2026 while daily loads before the index',!!allEarly,allEarly||await dayQuery());
await releaseIndexHold();
await waitFor(`${P}&&${P}.S.allYears&&${P}.dayIso(${P}.S.day)==='2022-06-15'&&new URLSearchParams(location.search).get('year')==='all'&&new URLSearchParams(location.search).get('day')==='2022-06-15'`,40000);
ok('all years keeps 15 Jun 2022 after the index loads',await ev(`${P}.S.allYears&&${P}.dayIso(${P}.S.day)==='2022-06-15'&&new URLSearchParams(location.search).get('year')==='all'&&new URLSearchParams(location.search).get('day')==='2022-06-15'`));
await armIndexHold();
await openReplace('map.html?year=2022&day=2022-06-15');
const yEarly=await waitFor(`${P}&&${P}.S.daily&&${P}.S.sources.index.state==='loading'&&${P}.S.year==='2022'&&!${P}.S.allYears&&${P}.S.day<0&&new URLSearchParams(location.search).get('year')==='2022'&&new URLSearchParams(location.search).get('day')==='2022-06-15'`,40000);
ok('a shared 2022 day is not clamped to 2026 while daily loads before the index',!!yEarly,yEarly||await dayQuery());
await releaseIndexHold();
await waitFor(`${P}&&${P}.S.year==='2022'&&!${P}.S.allYears&&${P}.dayIso(${P}.S.day)==='2022-06-15'&&document.getElementById('pb-date').min==='2022-01-01'&&document.getElementById('pb-date').max==='2022-12-31'&&new URLSearchParams(location.search).get('year')==='2022'&&new URLSearchParams(location.search).get('day')==='2022-06-15'`,40000);
ok('2022 opens 15 Jun 2022 after the index loads',await ev(`${P}.S.year==='2022'&&${P}.dayIso(${P}.S.day)==='2022-06-15'&&new URLSearchParams(location.search).get('day')==='2022-06-15'&&document.getElementById('pb-date').value==='2022-06-15'`));
await openReplace('map.html');
await waitFor(`${P}&&${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&${P}.S.day<0`,40000);
/* draw an area */
await ev(`void ${P}.S.map.jumpTo({center:[-72,38],zoom:4})`);await idle();
await clickId('mp-draw');
const a=await mapPx(-78,42),b=await mapPx(-66,35);
await mouse('mousePressed',a.x,a.y);for(let k=1;k<=5;k++)await mouse('mouseMoved',a.x+(b.x-a.x)*k/5,a.y+(b.y-a.y)*k/5,{buttons:1});await mouse('mouseReleased',b.x,b.y);await sleep(600);
const dt=await ev(`document.getElementById('mp-panel').hidden?null:document.getElementById('mp-panel-title').textContent`);
const db=await ev(`document.getElementById('mp-panel-body').textContent`);
ok('draw a box lists cruises in the area',/cruises? in this area/.test(dt||'')&&!/^0 /.test(dt)&&/latest position in this box/.test(db||'')&&!/home port in this box/.test(db||''),{dt,db});
const drawnForm=await ev(`(()=>{
  const b=${P}.S.box,t=b&&b.text||{};
  const form=document.getElementById('mp-box-form');
  const btn=document.getElementById('mp-latlon');
  const same=!!(b&&document.getElementById('mp-box-n').value===String(t.n)&&document.getElementById('mp-box-s').value===String(t.s)&&document.getElementById('mp-box-e').value===String(t.e)&&document.getElementById('mp-box-w').value===String(t.w));
  return {hidden:!!(form&&form.hidden),expanded:btn&&btn.getAttribute('aria-expanded'),focus:document.activeElement&&document.activeElement.id,same,n:document.getElementById('mp-box-n').value,tn:t.n,s:document.getElementById('mp-box-s').value,ts:t.s,e:document.getElementById('mp-box-e').value,te:t.e,w:document.getElementById('mp-box-w').value,tw:t.w};
})()`);
ok('Draw an area opens the coordinate form prefilled with the drawn box',drawnForm&&drawnForm.hidden===false&&drawnForm.expanded==='true'&&drawnForm.focus==='mp-box-n'&&drawnForm.same,drawnForm);
await shot('06_draw_area.png',false);
await ev(`document.getElementById('mp-box-min').click()`);await sleep(100);
await ev(`document.querySelector('#mp-panel-body button').click()`);await sleep(200);
/* globe and spin */
await ev(`void ${P}.S.map.jumpTo({center:[-40,25],zoom:1.4})`);
await clickId('mp-globe');await sleep(800);ok('globe view',await ev(`${P}.S.map.getProjection().type==='globe'`));
ok('globe view disables drawing',await ev(`document.getElementById('mp-draw').disabled===true&&/Globe view/.test(document.getElementById('mp-draw').title||'')`));
await clickId('mp-spin');const c0=await ev(`${P}.S.map.getCenter().lng`);await sleep(4500);const c1=await ev(`${P}.S.map.getCenter().lng`);
ok('globe spins',Math.abs(c1-c0)>2,{c0,c1});await clickId('mp-spin');await idle();
await shot('07_globe.png',false);
await clickId('mp-globe');
ok('flat map enables drawing',await ev(`document.getElementById('mp-draw').disabled===false&&${P}.S.globe===false`));
/* basemap: NASA Blue Marble with bathymetry in both themes. Native tiles stop at zoom 8. */
const basemapFacts=()=>ev(`(()=>{const m=${P}.S.map,src=m.getStyle().sources['blue-marble'];const ctrl=(document.querySelector('.maplibregl-ctrl-attrib')||{}).textContent||'';return {key:${P}.S.styleUrl,theme:document.documentElement.getAttribute('data-bs-theme'),tiles:src&&src.tiles||[],maxzoom:src&&src.maxzoom,attr:src&&src.attribution,ctrl,imagery:!!m.getLayer('bm-imagery'),ships:!!m.getLayer('pt'),labels:!!m.getLayer('bm-label-country')}})()`);
const marbleOk=f=>!!(f&&f.key==='blue-marble'&&f.imagery&&f.ships&&f.labels&&f.maxzoom===8&&f.attr==='Imagery: NASA Blue Marble / GIBS'&&/BlueMarble_ShadedRelief_Bathymetry/.test(String(f.tiles[0]||''))&&/GoogleMapsCompatible_Level8/.test(String(f.tiles[0]||''))&&/gibs\.earthdata\.nasa\.gov/.test(String(f.tiles[0]||''))&&String(f.ctrl).includes('Imagery: NASA Blue Marble / GIBS'));
await ev(`RVTheme.set('light')`);await sleep(400);
const lightBm=await basemapFacts();
ok('light theme uses NASA Blue Marble bathymetry',marbleOk(lightBm)&&lightBm.theme==='light',lightBm);
await ev(`RVTheme.set('dark')`);await sleep(800);await idle();
const darkBm=await basemapFacts();
ok('dark theme keeps NASA Blue Marble and the ship layers',marbleOk(darkBm)&&darkBm.theme==='dark'&&darkBm.tiles[0]===lightBm.tiles[0],darkBm);
await ev(`void ${P}.S.map.jumpTo({center:[-75.2,38.9],zoom:10})`);await idle();await sleep(600);
const zTiles=await ev(`performance.getEntriesByType('resource').map(e=>e.name).filter(n=>n.includes('BlueMarble_ShadedRelief_Bathymetry'))`);
ok('zoom past native level 8 reuses level 8 tiles',Array.isArray(zTiles)&&zTiles.some(u=>/GoogleMapsCompatible_Level8\/8\//.test(u))&&!zTiles.some(u=>/GoogleMapsCompatible_Level8\/(?:9|1\d)\//.test(u)),Array.isArray(zTiles)?zTiles.slice(0,6):zTiles);
await doSearch('Atlantis');await sleep(800);
await shot('08_dark_panel.png',false);
await ev(`RVTheme.set('light')`);await sleep(400);
await shot('details_open.png',false);
await clickId('mp-panel-min');await sleep(200);
ok('details caret minimizes the ship sheet',await ev(`document.getElementById('mp-panel').hidden===false&&getComputedStyle(document.getElementById('mp-panel-body')).display==='none'&&document.getElementById('mp-panel-min').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-panel-min').getAttribute('aria-label')==='Expand details panel'&&document.getElementById('mp-panel-title').textContent==='Atlantis'`));
await shot('details_min.png',false);
await clickId('mp-panel-min');await sleep(150);
ok('details caret expands the ship sheet',await ev(`document.getElementById('mp-panel').classList.contains('mp-min-open')&&getComputedStyle(document.getElementById('mp-panel-body')).display!=='none'&&document.getElementById('mp-panel-title').textContent==='Atlantis'`));
await ev(`void ${P}.closePanel()`);await sleep(200);
ok('no console errors (desktop)',T.errors.length===0,T.errors);
ok('no failed requests (desktop)',T.net.length===0,T.net);
/* mobile */
await viewport(390,844,true);
await nav('map.html',500);
await waitFor(`${P}&&${P}.S.map&&${P}.S.map.loaded()&&${P}.S.map.getLayer('cl')`);await idle();await sleep(1200);
ok('mobile: layers panel starts hidden',await ev(`(()=>{const btn=document.getElementById('mp-layers-toggle');const panel=document.getElementById('mp-layers');const caret=document.getElementById('mp-layers-min');const map=document.getElementById('map').getBoundingClientRect();const pr=panel.getBoundingClientRect();return getComputedStyle(panel).display==='none'&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'&&getComputedStyle(caret).display==='none'&&btn.getAttribute('aria-expanded')==='false'&&btn.getAttribute('aria-controls')==='mp-layers-body'&&caret.getAttribute('aria-controls')==='mp-layers-body'&&pr.height<2&&pr.width<2&&!(pr.width>2&&pr.top<map.bottom&&pr.bottom>map.top)})()`));
await shot('09_mobile_default.png',false);
await shot('layers_phone_default.png',false);
await clickId('mp-layers-toggle');await sleep(300);
ok('mobile: layers button opens the panel and sets aria-expanded',await ev(`(()=>{const btn=document.getElementById('mp-layers-toggle');const panel=document.getElementById('mp-layers');const body=document.getElementById('mp-layers-body');const caret=document.getElementById('mp-layers-min');const br=btn.getBoundingClientRect();const pr=panel.getBoundingClientRect();return btn.getAttribute('aria-expanded')==='true'&&btn.getAttribute('aria-controls')==='mp-layers-body'&&getComputedStyle(panel).display!=='none'&&getComputedStyle(body).display!=='none'&&getComputedStyle(caret).display==='none'&&panel.classList.contains('mp-min-open')&&document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='false'&&pr.height>40&&pr.bottom<=br.top+2&&document.activeElement.id==='mp-layers-toggle'})()`));
await shot('10_mobile_layers.png',false);
await clickId('mp-layers-toggle');await sleep(200);
ok('mobile: layers button hides the panel',await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-layers-toggle').getAttribute('aria-controls')==='mp-layers-body'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'&&document.activeElement.id==='mp-layers-toggle'`));
await ev(`document.getElementById('mp-layers-toggle').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' '});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
await sleep(200);
ok('mobile: Space on Layers opens the panel and leaves focus on the button',await ev(`document.activeElement.id==='mp-layers-toggle'&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-layers-toggle').getAttribute('aria-controls')==='mp-layers-body'&&getComputedStyle(document.getElementById('mp-layers')).display!=='none'&&getComputedStyle(document.getElementById('mp-layers-min')).display==='none'`));
await ev(`document.getElementById('ly-ships').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await sleep(200);
ok('mobile: Escape closes Layers and returns focus to the button',await ev(`document.activeElement.id==='mp-layers-toggle'&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'`));
await clickId('mp-legend-toggle');await sleep(200);
ok('mobile: legend button still opens the legend',await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-legend-toggle').getAttribute('aria-controls')==='mp-legend-body'&&getComputedStyle(document.getElementById('mp-legend')).display!=='none'&&getComputedStyle(document.getElementById('mp-legend-body')).display!=='none'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'`));
await clickId('mp-legend-toggle');await sleep(150);
ok('mobile: legend button still hides the legend',await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-legend')).display==='none'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'`));
const m1=await doSearch('Hugh R. Sharp');ok('mobile: search opens panel',m1.title==='Hugh R. Sharp',m1);
await shot('11_mobile_panel.png',false);
ok('mobile: panel is a bottom sheet',await ev(`(()=>{const r=document.getElementById('mp-panel').getBoundingClientRect();return r.width>=380&&r.top>200})()`));
ok('no console errors (mobile)',T.errors.length===0,T.errors);
ok('no failed requests (mobile)',T.net.length===0,T.net);
await viewport(390,844,true);
await nav('map.html?box=-98,18,-80,31',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy&&${P}.S.box&&!document.getElementById('mp-panel').hidden`,40000);
await sleep(800);
const panelCornerClear=()=>ev(`(()=>{
  const R=id=>{const n=document.getElementById(id);const r=n.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,h:r.height,w:r.width}};
  const hit=(a,b)=>a&&b&&a.h>2&&b.h>2&&!(a.r<b.l+1||a.l>b.r-1||a.b<b.t+1||a.t>b.b-1);
  const panel=document.getElementById('mp-panel');
  const pr=R('mp-panel'),leg=R('mp-legend-toggle'),ly=R('mp-layers-toggle');
  const center=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}};
  const topId=p=>{const el=document.elementFromPoint(p.x,p.y);const btn=el&&el.closest&&el.closest('button');return btn?btn.id:(el&&el.id)||null};
  return {hidden:panel.hidden,open:panel.classList.contains('mp-min-open'),hitLeg:hit(pr,leg),hitLy:hit(pr,ly),topLeg:topId(center('mp-legend-toggle')),topLy:topId(center('mp-layers-toggle')),panel:pr,leg,ly};
})()`);
const areaPanelExpanded=await panelCornerClear();
ok('mobile: expanded area panel does not overlap Legend or Layers',!!(areaPanelExpanded&&areaPanelExpanded.hidden===false&&areaPanelExpanded.open===true&&areaPanelExpanded.hitLeg===false&&areaPanelExpanded.hitLy===false&&areaPanelExpanded.topLeg==='mp-legend-toggle'&&areaPanelExpanded.topLy==='mp-layers-toggle'),areaPanelExpanded);
await clickId('mp-panel-min');await sleep(250);
const areaPanelMin=await panelCornerClear();
ok('mobile: minimized area panel does not overlap Legend or Layers',!!(areaPanelMin&&areaPanelMin.hidden===false&&areaPanelMin.open===false&&areaPanelMin.hitLeg===false&&areaPanelMin.hitLy===false&&areaPanelMin.topLeg==='mp-legend-toggle'&&areaPanelMin.topLy==='mp-layers-toggle'),areaPanelMin);
/* Wide screens: the frame fills the viewport and Daily positions stays on screen. Layers and the legend
   are closed buttons side by side at the bottom left of the map. Showing is a slim row under the map
   and above Daily positions. Phone: Showing sits just under the map, then the year stepper and map tools.
   The two buttons stay on the map and clear of those controls. */
const layoutBox=async()=>{
  await ev(`window.scrollTo(0,0);${P}.syncMapChrome()`);
  await sleep(300);
  return ev(`(()=>{
    const vh=window.innerHeight;
    const R=id=>{const n=document.getElementById(id);const r=n.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,h:r.height,w:r.width}};
    const hit=(a,b)=>a&&b&&a.h>2&&b.h>2&&!(a.r<b.l+1||a.l>b.r-1||a.b<b.t+1||a.t>b.b-1);
    const map=R('map'),wrap=R('mp-wrap'),play=R('mp-play'),dock=R('mp-dock'),leg=R('mp-legend'),layers=R('mp-layers'),tools=R('mp-tools'),active=R('mp-active'),year=R('map-year');
    const legBtn=R('mp-legend-toggle'),lyBtn=R('mp-layers-toggle'),draw=R('mp-draw'),globe=R('mp-globe');
    const attrN=document.querySelector('.maplibregl-ctrl-attrib');
    const ar=attrN?attrN.getBoundingClientRect():{top:0,bottom:0,left:0,right:0,height:0,width:0};
    const attr={t:ar.top,b:ar.bottom,l:ar.left,r:ar.right,h:ar.height,w:ar.width};
    const zoomN=document.querySelector('.maplibregl-ctrl-group');
    const zr=zoomN?zoomN.getBoundingClientRect():{top:0,bottom:0,left:0,right:0,height:0,width:0};
    const zoom={t:zr.top,b:zr.bottom,l:zr.left,r:zr.right,h:zr.height,w:zr.width};
    const cs=attrN?getComputedStyle(attrN):null;
    const link=attrN&&attrN.querySelector('a');
    const overlap=hit(leg,layers);
    const onMapBox=b=>b.h>8&&b.t>=map.t-2&&b.b<=map.b+2&&b.l>=map.l-2&&b.r<=map.r+2;
    const legendOnMap=onMapBox(legBtn);
    const layersBtnOnMap=onMapBox(lyBtn);
    const sideBySide=lyBtn.l>=legBtn.r-1&&lyBtn.l-legBtn.r<=20&&Math.abs(lyBtn.t-legBtn.t)<=4&&Math.abs(lyBtn.h-legBtn.h)<=3;
    const buttonsClear=[year,attr,tools,play,zoom,draw,globe,active].every(o=>!hit(legBtn,o)&&!hit(lyBtn,o));
    const yearOnMap=year.t>=map.t-2&&year.b<=map.b+2&&year.h>=40;
    const yearBelow=year.t>=map.b-2&&year.h>=40&&!hit(year,map)&&!hit(year,active);
    const layersShown=getComputedStyle(document.getElementById('mp-layers')).display!=='none';
    const layersShort=layers.h>8&&layers.h<=96;
    const layersCovers=layers.h>96&&hit(layers,map);
    const chipWide=active.w>=document.documentElement.clientWidth-2&&active.l<=2;
    const chipBand=chipWide&&active.h>=18&&active.h<=48&&active.t>=wrap.b-3&&active.b<=play.t+3&&Math.abs(active.h-(play.t-wrap.b))<=8&&!hit(active,map)&&!hit(active,play)&&!hit(active,year)&&!hit(active,layers)&&!hit(active,tools);
    const chipUnder=chipWide&&active.t>=wrap.b-3&&dock.t>=active.b-3&&dock.t-active.b<=8&&!hit(active,map)&&!hit(active,year)&&!hit(active,layers);
    return {vh,mapH:Math.round(map.h),wrapH:Math.round(wrap.h),innerGap:Math.round(Math.abs(wrap.h-map.h)),seam:Math.round(play.t-wrap.b),chipBand,chipUnder,dockSeam:Math.round(play.t-dock.b),playTop:Math.round(play.t),playBottom:Math.round(play.b),legendOnMap,layersBtnOnMap,sideBySide,buttonsClear,yearOnMap,yearBelow,legendOpen:document.getElementById('mp-legend-toggle').getAttribute('aria-expanded'),layersOpen:document.getElementById('mp-layers-toggle').getAttribute('aria-expanded'),toolsOpen:document.getElementById('mp-tools-toggle').getAttribute('aria-expanded'),toolsHidden:getComputedStyle(document.getElementById('mp-tools-body')).display==='none',layersHidden:getComputedStyle(document.getElementById('mp-layers-body')).display==='none',layersShown,layersShort,layersClearYear:!hit(layers,year),overlap,onMap:layersCovers||hit(tools,map)||hit(active,map),chipOnAttr:hit(active,attr),yearOnTools:hit(year,tools),attrBg:cs&&cs.backgroundColor,attrFg:cs&&cs.color,bodyBg:getComputedStyle(document.body).backgroundColor,linkC:link?getComputedStyle(link).color:''};
  })()`);
};
const opaque=s=>/^rgb\(/.test(String(s||''));
const attrOk=b=>!!(b&&opaque(b.attrBg)&&b.attrFg&&b.attrFg!==b.attrBg&&b.linkC&&b.linkC!=='rgba(0, 0, 0, 0.75)');
const cornerButtons=b=>!!(b&&b.legendOnMap&&b.layersBtnOnMap&&b.sideBySide&&b.buttonsClear&&b.legendOpen==='false'&&b.overlap===false);
const layoutWide=b=>!!(b&&b.innerGap<=8&&b.chipBand&&b.playTop<b.vh-4&&b.playBottom<=b.vh+2&&b.mapH>=140&&cornerButtons(b)&&b.layersOpen==='true'&&b.layersHidden===false&&b.layersShown===true&&b.layersClearYear&&b.yearOnMap&&b.toolsHidden===false&&attrOk(b));
const layoutFrame=b=>!!(b&&b.innerGap<=8&&b.chipBand&&b.playTop<b.vh-4&&b.playBottom<=b.vh+2&&b.mapH>=140&&cornerButtons(b)&&b.layersShown===true&&b.layersClearYear&&b.yearOnMap&&b.toolsHidden===false&&attrOk(b));
const layoutPhone=b=>!!(b&&b.innerGap<=8&&b.mapH>=260&&b.chipUnder&&b.dockSeam>=-2&&b.dockSeam<=16&&cornerButtons(b)&&b.layersOpen==='false'&&b.layersHidden===true&&b.layersShown===false&&b.yearBelow&&b.toolsOpen==='false'&&b.toolsHidden===true&&b.onMap===false&&b.chipOnAttr===false&&b.yearOnTools===false&&attrOk(b));
await viewport(1366,768,false);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy`,40000);
let lay=await layoutBox();
ok('1366x768: map fills the frame and Daily positions is on screen',layoutWide(lay),lay);
await shot('layers_desktop_open.png',false);
const cornerContrast=()=>ev(`(()=>{
  function lum(c){
    const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if(!m)return null;
    if(m[4]!==undefined&&Number(m[4])<0.999)return null;
    const f=v=>{v=Number(v)/255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)};
    return 0.2126*f(m[1])+0.7152*f(m[2])+0.0722*f(m[3]);
  }
  function ratio(a,b){const L1=lum(a),L2=lum(b);if(L1===null||L2===null)return 0;const hi=Math.max(L1,L2),lo=Math.min(L1,L2);return (hi+0.05)/(lo+0.05)}
  const ids=['mp-legend-toggle','mp-layers-toggle'];
  const rows=ids.map(id=>{const cs=getComputedStyle(document.getElementById(id));const text=ratio(cs.color,cs.backgroundColor);return {id,opacity:cs.opacity,bg:cs.backgroundColor,fg:cs.color,border:cs.borderTopColor,text:Math.round(text*100)/100}});
  const ok=rows.every(r=>r.opacity==='1'&&r.text>=4.5&&lum(r.border)!==null);
  return {ok,rows};
})()`);
const lightBtns=await cornerContrast();
ok('legend and layers buttons are solid with AA contrast in light',!!(lightBtns&&lightBtns.ok),lightBtns);
await ev(`RVTheme.set('dark')`);await sleep(250);
const darkBtns=await cornerContrast();
ok('legend and layers buttons are solid with AA contrast in dark',!!(darkBtns&&darkBtns.ok),darkBtns);
await ev(`RVTheme.set('light')`);await sleep(250);
await ev(`document.getElementById('mp-legend-toggle').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' '});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
await sleep(150);
ok('position age legend opens from the keyboard',await ev(`document.activeElement.id==='mp-legend-min'&&document.getElementById('mp-legend-min').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-legend-min').getAttribute('aria-label')==='Minimize legend panel'&&document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-legend-toggle').getAttribute('aria-controls')==='mp-legend-body'&&getComputedStyle(document.getElementById('mp-legend-body')).display!=='none'&&getComputedStyle(document.getElementById('mp-layers')).display!=='none'&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'&&/\\(\\d/.test(document.getElementById('mp-legend').textContent)&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'`));
await shot('legend_open.png',false);
await clickId('mp-legend-min');await sleep(150);
ok('legend caret minimizes to the header',await ev(`document.activeElement.id==='mp-legend-min'&&document.getElementById('mp-legend-min').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-legend-min').getAttribute('aria-label')==='Expand legend panel'&&document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-legend')).display!=='none'&&getComputedStyle(document.getElementById('mp-legend-body')).display==='none'&&document.getElementById('mp-legend-title').textContent.length>0`));
await shot('legend_min.png',false);
await clickId('mp-legend-min');await sleep(150);
ok('open legend stays clear of the layers button, the year control, and attribution',await ev(`(()=>{const R=id=>document.getElementById(id).getBoundingClientRect();const leg=R('mp-legend'),lyBtn=R('mp-layers-toggle'),year=R('map-year'),map=R('map');const a=document.querySelector('.maplibregl-ctrl-attrib').getBoundingClientRect();const hit=(x,y)=>!(x.right<y.left+1||x.left>y.right-1||x.bottom<y.top+1||x.top>y.bottom-1);return leg.bottom<=lyBtn.top+2&&leg.top>=map.top-2&&leg.bottom<=map.bottom+2&&leg.left>=map.left-2&&leg.right<=map.right+2&&!hit(leg,year)&&!hit(leg,a)&&!hit(leg,lyBtn)})()`));
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await sleep(150);
ok('Escape closes the legend and returns focus',await ev(`document.activeElement.id==='mp-legend-toggle'&&document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-legend-body')).display==='none'`));
ok('cruise track status stays inside the layers panel',await ev(`document.getElementById('mp-layers-body').contains(document.getElementById('mp-layer-status'))`));
await ev(`document.getElementById('mp-layers-toggle').focus()`);
await ev(`document.getElementById('mp-layers-toggle').click()`);
await sleep(150);
ok('layers button expands the panel and sets aria-expanded',await ev(`document.activeElement.id==='mp-layers-min'&&document.getElementById('mp-layers-min').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-layers-min').getAttribute('aria-label')==='Minimize layers panel'&&document.getElementById('mp-layers-min').getAttribute('aria-controls')==='mp-layers-body'&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-layers-toggle').getAttribute('aria-controls')==='mp-layers-body'&&getComputedStyle(document.getElementById('mp-layers')).display!=='none'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'&&document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='false'`));
ok('open layers panel sits above its button and below the year control',await ev(`(()=>{const panel=document.getElementById('mp-layers').getBoundingClientRect();const btn=document.getElementById('mp-layers-toggle').getBoundingClientRect();const map=document.getElementById('map').getBoundingClientRect();const year=document.getElementById('map-year').getBoundingClientRect();const hit=(x,y)=>!(x.right<y.left+1||x.left>y.right-1||x.bottom<y.top+1||x.top>y.bottom-1);return panel.bottom<=btn.top+2&&panel.top>=year.bottom-2&&panel.top>=map.top-1&&panel.left>=map.left-1&&panel.right<=map.right+1&&!hit(panel,year)})()`));
await ev(`document.getElementById('mp-layers-toggle').click()`);
await sleep(150);
ok('layers button collapses the panel to its header',await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-layers-min').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-layers-min').getAttribute('aria-label')==='Expand layers panel'&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'&&getComputedStyle(document.getElementById('mp-layers')).display!=='none'&&document.getElementById('mp-layers').getBoundingClientRect().height>8`));
await ev(`document.getElementById('mp-layers-toggle').click()`);
await sleep(100);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await sleep(150);
ok('Escape minimizes layers and returns focus',await ev(`document.activeElement.id==='mp-layers-toggle'&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'&&getComputedStyle(document.getElementById('mp-layers')).display!=='none'`));
await shot('layers_desktop_min.png',false);
await ev(`document.getElementById('mp-layers-min').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' '});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
await sleep(150);
ok('layers caret expands from the keyboard and keeps focus',await ev(`document.activeElement.id==='mp-layers-min'&&document.getElementById('mp-layers-min').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'&&parseFloat(getComputedStyle(document.getElementById('mp-layers-min').querySelector('.mp-min-caret')).borderTopWidth)>0`));
await ev(`document.getElementById('mp-layers-min').click()`);await sleep(100);
ok('layers caret minimizes and points up',await ev(`document.getElementById('mp-layers-min').getAttribute('aria-expanded')==='false'&&parseFloat(getComputedStyle(document.getElementById('mp-layers-min').querySelector('.mp-min-caret')).borderBottomWidth)>0&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'`));
await viewport(1024,550,false);
lay=await layoutBox();
ok('1024x550: Daily positions is on screen and a minimized layers list stays minimized',layoutFrame(lay)&&lay.layersOpen==='false'&&lay.layersHidden===true,lay);
await viewport(768,700,false);await sleep(200);
lay=await layoutBox();
ok('768px: a minimized layers list stays minimized',!!(lay&&lay.layersOpen==='false'&&lay.layersHidden===true&&lay.layersShown===true&&lay.legendOpen==='false'),lay);
await viewport(767,700,true);await sleep(200);
lay=await layoutBox();
ok('767px: a closed layers panel stays off the map',layoutPhone(lay)&&lay.layersShown===false&&lay.layersOpen==='false',lay);
await viewport(1440,900,false);
lay=await layoutBox();
ok('1440x900: Daily positions is on screen and a minimized layers list stays minimized',layoutFrame(lay)&&lay.layersOpen==='false'&&lay.layersHidden===true,lay);
await viewport(1920,1080,false);
lay=await layoutBox();
ok('1920x1080: map fills the frame and Daily positions is on screen',layoutFrame(lay)&&lay.layersOpen==='false'&&lay.layersHidden===true,lay);
await viewport(390,844,true);
lay=await layoutBox();
ok('390px: controls sit under the map and do not cover it or the attribution',layoutPhone(lay),lay);
await ev(`document.getElementById('mp-tools-toggle').click()`);
await sleep(150);
ok('390px: map tools open below the map',await ev(`(()=>{const map=document.getElementById('map').getBoundingClientRect();const body=document.getElementById('mp-tools-body').getBoundingClientRect();const open=document.getElementById('mp-tools-toggle').getAttribute('aria-expanded')==='true';return open&&body.top>=map.bottom-2&&getComputedStyle(body).display!=='none'})()`));
await ev(`document.getElementById('mp-latlon').click()`);await sleep(150);
const narrowForm=await ev(`(()=>{
  const doc=document.documentElement;
  const btn=document.getElementById('mp-latlon');
  const draw=document.getElementById('mp-draw');
  const form=document.getElementById('mp-box-form');
  const br=btn.getBoundingClientRect(),dr=draw.getBoundingClientRect(),fr=form.getBoundingClientRect();
  return {scroll:doc.scrollWidth<=doc.clientWidth+1,sw:doc.scrollWidth,cw:doc.clientWidth,expanded:btn.getAttribute('aria-expanded'),hidden:form.hidden,together:draw.parentElement===btn.parentElement&&draw.nextElementSibling===btn,inView:br.width>8&&fr.width>8&&br.right<=window.innerWidth+1&&dr.right<=window.innerWidth+1&&fr.right<=window.innerWidth+1&&br.left>=-1&&fr.left>=-1};
})()`);
ok('390 px: Enter Lat/Lon opens the form with no horizontal scroll',narrowForm&&narrowForm.scroll&&narrowForm.hidden===false&&narrowForm.expanded==='true'&&narrowForm.together&&narrowForm.inView,narrowForm);
await ev(`document.getElementById('mp-box-min').click()`);await sleep(100);
await viewport(375,812,true);
lay=await layoutBox();
ok('375px: controls sit under the map and do not cover it or the attribution',layoutPhone(lay),lay);
await viewport(430,932,true);
lay=await layoutBox();
ok('430px: controls sit under the map and do not cover it or the attribution',layoutPhone(lay),lay);
await viewport(390,844,true);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy`,40000);
ok('a phone load starts with the layers panel hidden',await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-layers-toggle').getAttribute('aria-controls')==='mp-layers-body'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'&&getComputedStyle(document.getElementById('mp-layers-min')).display==='none'`));
await viewport(844,390,false);await sleep(250);
await ev(`window.scrollTo(0,0);${P}.fitFrame()`);await sleep(200);
ok('rotating to landscape keeps the minimized layers list',await ev(`window.innerWidth>=768&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'&&getComputedStyle(document.getElementById('mp-layers')).display==='none'&&document.getElementById('mp-layers-min').getAttribute('aria-label')==='Expand layers panel'`));
await shot('layers_phone_rotate.png',false);
await ev(`document.getElementById('mp-layers-min').click()`);await sleep(150);
await viewport(390,844,true);await sleep(250);
ok('rotating back to portrait keeps the expanded layers list',await ev(`window.innerWidth<768&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'&&document.getElementById('mp-layers-min').getAttribute('aria-label')==='Minimize layers panel'`));
const legendFits=()=>ev(`(()=>{
  const card=document.getElementById('mp-legend');
  const body=document.getElementById('mp-legend-body');
  const head=document.getElementById('mp-legend-title');
  const caret=document.getElementById('mp-legend-min');
  const map=document.getElementById('map').getBoundingClientRect();
  const inside=(r,box)=>r.height>2&&r.width>2&&r.top>=box.top-2&&r.bottom<=box.bottom+2&&r.left>=box.left-2&&r.right<=box.right+2;
  const rowIn=r=>{const b=body.getBoundingClientRect();const c=card.getBoundingClientRect();return r.height>1&&r.width>1&&r.top>=b.top-2&&r.bottom<=b.bottom+2&&r.left>=b.left-2&&r.right<=b.right+2&&r.top>=c.top-2&&r.bottom<=c.bottom+2;};
  body.scrollTop=0;
  const cr0=card.getBoundingClientRect();
  const inMap=cr0.height>24&&cr0.top>=map.top-2&&cr0.bottom<=map.bottom+2&&cr0.left>=map.left-2&&cr0.right<=map.right+2;
  const headIn=inside(head.getBoundingClientRect(),cr0)&&inside(head.getBoundingClientRect(),map);
  const caretIn=inside(caret.getBoundingClientRect(),cr0)&&inside(caret.getBoundingClientRect(),map);
  const items=[...body.querySelectorAll('p, li, .mp-sym')].filter(el=>el.getClientRects().length);
  let cut0=0;
  for(const el of items){if(!rowIn(el.getBoundingClientRect()))cut0++}
  let cut=0;const sample=[];
  for(const el of items){
    const before=el.getBoundingClientRect();
    const box=body.getBoundingClientRect();
    let dy=0;
    if(before.bottom>box.bottom+1)dy=before.bottom-box.bottom;
    else if(before.top<box.top-1)dy=before.top-box.top;
    if(dy)body.scrollTop+=dy;
    const r=el.getBoundingClientRect();
    if(!rowIn(r)){cut++;if(sample.length<4)sample.push({t:(el.textContent||'').slice(0,40),top:Math.round(r.top),bot:Math.round(r.bottom)})}
  }
  const cr1=card.getBoundingClientRect();
  const headStill=inside(head.getBoundingClientRect(),cr1)&&inside(caret.getBoundingClientRect(),cr1)&&inside(head.getBoundingClientRect(),map)&&inside(caret.getBoundingClientRect(),map);
  const noScroll=body.scrollHeight<=body.clientHeight+2&&card.scrollHeight<=card.clientHeight+2;
  const wideOk=body.scrollWidth<=body.clientWidth+2&&card.scrollWidth<=card.clientWidth+2;
  body.scrollTop=0;
  return {inMap,cut0,cut,n:items.length,sh:body.scrollHeight,ch:body.clientHeight,noScroll,wideOk,headIn,caretIn,headStill,sample,open:card.classList.contains('mp-min-open')};
})()`);
const legendBase=f=>!!(f&&f.open&&f.inMap&&f.n>=4&&f.wideOk&&f.headIn&&f.caretIn&&f.headStill&&f.cut===0);
const legendShown=f=>legendBase(f)&&f.noScroll&&f.cut0===0;
const legendFitsOrScrolls=f=>legendBase(f);
const showingPlace=()=>ev(`(()=>{
  const R=id=>{const n=document.getElementById(id);const r=n.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,h:r.height,w:r.width}};
  const hit=(a,b)=>a&&b&&a.h>2&&b.h>2&&!(a.r<b.l+1||a.l>b.r-1||a.b<b.t+1||a.t>b.b-1);
  const map=R('map'),year=R('map-year'),play=R('mp-play'),active=R('mp-active'),tools=R('mp-tools');
  const leg=R('mp-legend-toggle'),ly=R('mp-layers-toggle');
  const panel=document.getElementById('mp-panel');
  const pr=panel.getBoundingClientRect();
  const panelBox={t:pr.top,b:pr.bottom,l:pr.left,r:pr.right,h:panel.hidden?0:pr.height,w:pr.width};
  const attrN=document.querySelector('.maplibregl-ctrl-attrib');
  const ar=attrN?attrN.getBoundingClientRect():{top:0,bottom:0,left:0,right:0,height:0,width:0};
  const attr={t:ar.top,b:ar.bottom,l:ar.left,r:ar.right,h:ar.height,w:ar.width};
  const zoomN=document.querySelector('.maplibregl-ctrl-group');
  const zr=zoomN?zoomN.getBoundingClientRect():{top:0,bottom:0,left:0,right:0,height:0,width:0};
  const zoom={t:zr.top,b:zr.bottom,l:zr.left,r:zr.right,h:zr.height,w:zr.width};
  const live=document.getElementById('mp-active').getAttribute('aria-live');
  const text=document.getElementById('mp-active-list').textContent||'';
  const layersN=document.getElementById('mp-layers');
  const lr=layersN.getBoundingClientRect();
  const layersBox={t:lr.top,b:lr.bottom,l:lr.left,r:lr.right,h:lr.height,w:lr.width};
  const legendN=document.getElementById('mp-legend');
  const gr=legendN.getBoundingClientRect();
  const legendBox={t:gr.top,b:gr.bottom,l:gr.left,r:gr.right,h:legendN.classList.contains('mp-shut')?0:gr.height,w:gr.width};
  const below=active.t>=map.b-2&&active.b<=play.t+2&&!hit(active,map)&&active.w>=document.documentElement.clientWidth-2;
  const slim=window.innerWidth>=768?active.h<=48:active.h<=96;
  const clear=!hit(active,year)&&!hit(active,play)&&!hit(active,attr)&&!hit(active,zoom)&&!hit(active,leg)&&!hit(active,ly)&&!hit(active,tools)&&!hit(active,panelBox)&&!hit(active,layersBox)&&!hit(active,legendBox);
  return {below,slim,clear,live,text,active,map,year,play};
})()`);
const setShips=async(on)=>{
  const cur=await ev(`document.getElementById('ly-ships').checked===true`);
  if(cur!==on){await click('ly-ships');await sleep(200)}
};
const openLegend=async()=>{
  if(await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')!=='true'`)){await click('mp-legend-toggle');await sleep(250)}
};
for(const [w,h,mobile,name,mustFit] of [[1440,900,false,'1440x900',true],[1280,800,false,'1280x800',true],[1280,560,false,'1280x560',false],[1024,768,false,'1024x768',false],[768,1024,false,'768x1024',true],[390,844,true,'390x844',true],[390,667,true,'390x667',false]]){
  await viewport(w,h,mobile);await sleep(200);
  await ev(`window.scrollTo(0,0);${P}.fitFrame()`);await sleep(200);
  const place=await showingPlace();
  ok(name+': Showing sits below the map and stays announced',!!(place&&place.below&&place.slim&&place.clear&&place.live==='polite'&&/Basemap/.test(place.text||'')),place);
  if(w===1440&&h===900)await shot('showing_after_desktop.png',false);
  if(w===390&&h===844)await shot('showing_after_phone.png',false);
  const judge=mustFit?legendShown:legendFitsOrScrolls;
  await setShips(false);
  await openLegend();
  let fit=await legendFits();
  ok(name+': legend shows every row with positions off',judge(fit),fit);
  await setShips(true);
  fit=await legendFits();
  ok(name+': legend shows every row with positions on',judge(fit),fit);
  if((w===1440&&h===900)||(w===1280&&h===800)||(w===1280&&h===560)||(w===390&&h===844)||(w===390&&h===667)){
    if(await ev(`document.getElementById('mp-tools-toggle').getAttribute('aria-expanded')==='true'`)){await click('mp-tools-toggle');await sleep(120)}
  }
  if(w===1440&&h===900)await shot('legend_full_desktop.png',false);
  if(w===1280&&h===800)await shot('legend_1280x800.png',false);
  if(w===1280&&h===560)await shot('legend_1280x560.png',false);
  if(w===390&&h===844)await shot('legend_390x844.png',false);
  if(w===390&&h===667)await shot('legend_390x667.png',false);
  await click('mp-legend-min');await sleep(150);
  await click('mp-legend-min');await sleep(200);
  fit=await legendFits();
  ok(name+': legend stays complete after minimize and expand',judge(fit),fit);
  await click('mp-legend-toggle');await sleep(100);
}
const showingRow=()=>ev(`(()=>{
  const a=document.getElementById('mp-active');
  const ar=a.getBoundingClientRect();
  const hit=id=>{const n=document.getElementById(id);if(!n||n.hidden)return false;const b=n.getBoundingClientRect();if(b.width<2||b.height<2)return false;return !(ar.right<b.left+1||ar.left>b.right-1||ar.bottom<b.top+1||ar.top>b.bottom-1)};
  const text=document.getElementById('mp-active-list').textContent||'';
  const full=['Basemap','Vessel positions','Cruise tracks'].every(s=>text.includes(s))&&(/AIS tracks/.test(text)||/AIS on, outside coverage/.test(text)||/AIS failed to load/.test(text)||/AIS loading/.test(text));
  const overflow=a.scrollWidth>a.clientWidth+2||a.scrollHeight>a.clientHeight+2;
  const map=document.getElementById('map').getBoundingClientRect();
  const play=document.getElementById('mp-play').getBoundingClientRect();
  let covered=false;
  for(const x of [ar.left+6,(ar.left+ar.right)/2,ar.right-6]){
    for(const y of [ar.top+3,(ar.top+ar.bottom)/2,ar.bottom-3]){
      const el=document.elementFromPoint(x,y);
      if(!(el&&el.closest('#mp-active')))covered=true;
    }
  }
  const wide=ar.width>=document.documentElement.clientWidth-2;
  const between=ar.top>=map.bottom-2&&ar.bottom<=play.top+2;
  const clear=!hit('mp-panel')&&!hit('mp-layers')&&!hit('mp-legend')&&!hit('pb-play');
  return {full,overflow,wide,between,clear,covered,w:Math.round(ar.width),text};
})()`);
await viewport(768,1024,false);
await nav('map.html?year=2020&ship=MV-0913',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy&&!document.getElementById('mp-panel').hidden`,40000);
await setShips(true);
let row=await showingRow();
ok('768x1024: Showing stays readable with the details sheet open',!!(row&&row.full&&!row.overflow&&row.wide&&row.between&&row.clear&&!row.covered),row);
if(await ev(`document.getElementById('mp-tools-toggle').getAttribute('aria-expanded')==='true'`)){await click('mp-tools-toggle');await sleep(120)}
await shot('showing_768_details.png',false);
await openLegend();
row=await showingRow();
ok('768x1024: Showing stays readable with the legend and details sheet open',!!(row&&row.full&&!row.overflow&&row.wide&&row.between&&row.clear&&!row.covered),row);
await shot('showing_768_legend_details.png',false);
await viewport(1024,768,false);
await nav('map.html?year=2020&ship=MV-0913',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy&&!document.getElementById('mp-panel').hidden`,40000);
await setShips(true);
if(await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')!=='true'`)){await click('mp-layers-toggle');await sleep(200)}
if(await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'`)){await click('mp-legend-toggle');await sleep(150)}
row=await showingRow();
const layersOpen=await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'`);
ok('1024x768: Showing sits below the map with Layers and the details sheet open',!!(layersOpen&&row&&row.full&&!row.overflow&&row.wide&&row.between&&row.clear&&!row.covered),row);
if(await ev(`document.getElementById('mp-tools-toggle').getAttribute('aria-expanded')==='true'`)){await click('mp-tools-toggle');await sleep(120)}
await shot('showing_1024_layers_details.png',false);
const detailsClear=()=>ev(`(()=>{
  const R=el=>{if(!el)return null;const r=el.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,h:r.height,w:r.width}};
  const hit=(a,b)=>a&&b&&a.h>2&&b.h>2&&!(a.r<b.l+1||a.l>b.r-1||a.b<b.t+1||a.t>b.b-1);
  const onScreen=a=>a&&a.w>2&&a.h>2&&a.t>=-1&&a.l>=-1&&a.b<=window.innerHeight+1&&a.r<=window.innerWidth+1;
  const covered=(el)=>{
    const r=el.getBoundingClientRect();
    if(r.width<2||r.height<2)return true;
    const pts=[[r.left+4,r.top+4],[r.right-4,r.top+4],[r.left+4,r.bottom-4],[r.right-4,r.bottom-4],[(r.left+r.right)/2,(r.top+r.bottom)/2]];
    return pts.some(([x,y])=>{
      if(x<0||y<0||x>window.innerWidth||y>window.innerHeight)return true;
      const n=document.elementFromPoint(x,y);
      return !(n&&el.contains(n));
    });
  };
  const year=document.getElementById('map-year');
  const prev=document.getElementById('map-year-prev');
  const next=document.getElementById('map-year-next');
  const read=document.getElementById('map-year-value');
  const tools=document.getElementById('mp-tools');
  const draw=document.getElementById('mp-draw');
  const panel=document.getElementById('mp-panel');
  const legend=document.getElementById('mp-legend');
  const layers=document.getElementById('mp-layers');
  const yr=R(year),pr=R(prev),nr=R(next),rr=R(read),tr=R(tools),pan=R(panel),lg=R(legend),ly=R(layers);
  const legendBox=legend.classList.contains('mp-shut')?{t:0,b:0,l:0,r:0,h:0,w:0}:lg;
  const yearClear=onScreen(yr)&&onScreen(pr)&&onScreen(nr)&&onScreen(rr)&&!hit(yr,pan)&&!hit(pr,pan)&&!hit(nr,pan)&&!hit(rr,pan)&&!hit(yr,legendBox)&&!hit(yr,ly)&&!hit(yr,tr)&&!covered(prev)&&!covered(next)&&!covered(read)&&!prev.disabled&&!next.disabled;
  const toolsClear=onScreen(tr)&&tr.w>8&&!hit(tr,legendBox)&&!hit(tr,ly)&&!hit(tr,pan)&&!hit(tr,yr)&&!covered(draw);
  return {yearClear,toolsClear,yr,pr,nr,tr,pan,lg,ly,draw:draw.textContent};
})()`);
for(const [w,h,mobile,name] of [[1440,900,false,'1440x900'],[1280,800,false,'1280x800'],[1024,768,false,'1024x768'],[768,1024,false,'768x1024'],[390,844,true,'390x844'],[390,667,true,'390x667']]){
  await viewport(w,h,mobile);
  await nav('map.html?year=2020&ship=MV-0913',800);
  await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy&&!document.getElementById('mp-panel').hidden`,40000);
  await openLegend();
  if(mobile&&await ev(`document.getElementById('mp-tools-toggle').getAttribute('aria-expanded')!=='true'`)){await click('mp-tools-toggle');await sleep(150)}
  await ev(`document.getElementById('map-year').scrollIntoView({block:'center',inline:'nearest'})`);
  await sleep(250);
  let clear=await detailsClear();
  ok(name+': year control stays fully usable with details and the legend open',!!(clear&&clear.yearClear),clear);
  await ev(`document.getElementById('mp-draw').scrollIntoView({block:'center',inline:'nearest'})`);
  await sleep(250);
  clear=await detailsClear();
  ok(name+': Map tools stay clear of the legend and Layers with details open',!!(clear&&clear.toolsClear),clear);
  if(w===768&&h===1024)await shot('details_clear_768_legend.png',false);
  if(w===1024&&h===768)await shot('details_clear_1024_legend.png',false);
  if(w===390&&h===667)await shot('details_clear_390x667.png',false);
}
const dateSourceClear=()=>ev(`(()=>{
  const hit=(a,b)=>a&&b&&a.width>1&&b.width>1&&!(a.right<b.left+1||a.left>b.right-1||a.bottom<b.top+1||a.top>b.bottom-1);
  const rows=[...document.querySelectorAll('#mp-panel-body .mp-cruise-table tbody tr')];
  let dates=0,overlap=0,sample=null;
  for(const row of rows){
    const cells=row.querySelectorAll('td');
    const date=cells[2],source=cells[3];
    if(!date||!source)continue;
    const src=source.getBoundingClientRect();
    const whens=[...date.querySelectorAll('.mp-cruise-when')];
    for(const el of whens){
      const r=el.getBoundingClientRect();
      if(r.width<2)continue;
      dates++;
      if(hit(r,src)){overlap++;if(!sample)sample={date:(el.textContent||'').slice(0,24),dl:Math.round(r.left),dr:Math.round(r.right),sl:Math.round(src.left),sr:Math.round(src.right)}}
    }
  }
  const panel=document.getElementById('mp-panel').getBoundingClientRect();
  const stacked=getComputedStyle(document.querySelector('#mp-panel-body .mp-cruise-table td')||document.body).display==='block';
  return {dates,overlap,sample,stacked,rows:rows.length,panelW:Math.round(panel.width)};
})()`);
for(const [w,h,name] of [[768,1024,'768x1024'],[1024,768,'1024x768']]){
  await viewport(w,h,false);
  await nav('map.html?year=2024',800);
  await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy`,40000);
  await ev(`${P}.setCruiseBox({w:-76,s:36,e:-72,n:40},{refit:false,panel:true,userSearch:true,history:'skip'})`);
  await waitFor(`!document.getElementById('mp-panel').hidden&&document.querySelectorAll('#mp-panel-body .mp-cruise-when').length>0`,40000);
  await ev(`document.querySelector('#mp-panel-body .mp-cruise-table').scrollIntoView({block:'center',inline:'nearest'})`);
  await sleep(250);
  const fit=await dateSourceClear();
  ok(name+': area result dates do not overlap Source',!!(fit&&fit.dates>0&&fit.overlap===0),fit);
  if(w===768)await shot('details_area_768.png',false);
  if(w===1024)await shot('details_area_1024.png',false);
}
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy`,40000);
await viewport(1440,900,false);await sleep(150);
await ev(`window.scrollTo(0,0);${P}.fitFrame()`);
const armstrong=await doSearch('Neil Armstrong');
ok('a cruise track ship opens the details panel',armstrong&&/Armstrong/.test(armstrong.title||''),armstrong);
const xOpen=await ev(`(()=>{const x=document.getElementById('mp-panel-x');const min=document.getElementById('mp-panel-min');const panel=document.getElementById('mp-panel');return {hidden:panel.hidden,xHidden:x.hidden,label:x.getAttribute('aria-label'),min:min.getAttribute('aria-label'),ship:new URLSearchParams(location.search).get('ship'),kind:${P}.S.panelKind}})()`);
ok('the details panel shows a close button beside the caret',xOpen&&xOpen.hidden===false&&xOpen.xHidden===false&&xOpen.label==='Close details'&&/details panel/.test(xOpen.min||'')&&!!xOpen.ship&&xOpen.kind==='ship',xOpen);
await shot('details_x_desktop.png',false);
const xPlace=await showingPlace();
ok('Showing stays below the map and clear of the open details sheet',!!(xPlace&&xPlace.clear&&xPlace.below&&xPlace.slim),xPlace);
await click('mp-panel-x');await sleep(200);
ok('the details close button hides the panel and clears the ship',await ev(`document.getElementById('mp-panel').hidden===true&&!new URLSearchParams(location.search).get('ship')&&${P}.S.panelKind===''&&${P}.S.selected===-1&&document.getElementById('mp-panel-x').hidden===true`));
await viewport(390,844,true);await sleep(150);
const ride=await doSearch('Sally Ride');
ok('phone: a ship opens the details panel',ride&&/Sally Ride/.test(ride.title||''),ride);
ok('phone: the details close button is present',await ev(`document.getElementById('mp-panel').hidden===false&&document.getElementById('mp-panel-x').hidden===false&&document.getElementById('mp-panel-x').getAttribute('aria-label')==='Close details'`));
await shot('details_x_phone.png',false);
await click('mp-panel-x');await sleep(150);
ok('phone: the details close button clears the selection',await ev(`document.getElementById('mp-panel').hidden===true&&!new URLSearchParams(location.search).get('ship')`));
await ev(`${P}.setCruiseBox({w:-76,s:36,e:-72,n:40},{refit:false,panel:true,userSearch:true,history:'skip'})`);await sleep(200);
ok('area results keep the caret and do not show the close button',await ev(`document.getElementById('mp-panel').hidden===false&&document.getElementById('mp-panel-x').hidden===true&&document.getElementById('mp-panel-min').getAttribute('aria-controls')==='mp-panel-body'&&/cruises? in this area/.test(document.getElementById('mp-panel-title').textContent||'')`));
await ev(`${P}.closePanel()`);await sleep(100);
/* Share links the new map can apply, and old-map links that must land on map_classic.html. */
await viewport(1366,900,false);
const urlNow=()=>ev(`({path:location.pathname,search:location.search,hash:location.hash})`);
const waitUrl=async(pred,ms=12000)=>{const t0=Date.now();let last=null;while(Date.now()-t0<ms){last=await urlNow();if(last&&pred(last))return last;await sleep(200)}return null};
const layerState=()=>ev(`(()=>{const m=${P}&&${P}.S&&${P}.S.map;const vis=id=>m&&m.getLayer(id)?m.getLayoutProperty(id,'visibility'):'';return {tracks:!!(document.getElementById('ly-tracks')&&document.getElementById('ly-tracks').checked),plat:!!(document.getElementById('ly-plat')&&document.getElementById('ly-plat').checked),trk:vis('trk'),platVis:vis('plat-pt'),year:(document.getElementById('map-year-value')||{}).textContent||'',panel:!document.getElementById('mp-panel').hidden,title:(document.getElementById('mp-panel-title')||{}).textContent||'',trkN:${P}&&${P}.S&&${P}.S.trkFC?${P}.S.trkFC.features.length:0,platN:${P}&&${P}.S&&${P}.S.platFC?${P}.S.platFC.features.length:0}})()`);
await nav('map.html?layer=tracks',800);
await waitFor(`${P}&&${P}.S.tracks&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&!${P}.S.yearBusy`,40000);
let st=await layerState();
ok('?layer=tracks shows cruise tracks',st&&st.tracks&&st.trk==='visible'&&st.trkN>0,st);
await nav('map.html?tracks=on',800);
await waitFor(`${P}&&${P}.S.tracks&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
st=await layerState();
ok('?tracks=on shows cruise tracks',st&&st.tracks&&st.trk==='visible'&&st.trkN>0,st);
await nav('map.html?tracks=off',800);
await waitFor(`${P}&&${P}.S.map&&${P}.S.map.getLayer('trk')&&!${P}.S.yearBusy`,40000);
st=await layerState();
ok('?tracks=off hides cruise tracks',st&&st.tracks===false&&st.trk==='none',st);
await nav('map.html?layer=uncrewed',800);
await waitFor(`${P}&&${P}.S.plat&&${P}.S.platFC&&${P}.S.platFC.features.length>0`,40000);
await ev(`void ${P}.S.map.jumpTo({center:[0,15],zoom:0.7})`);await idle();
const platDrawn=await ev(`${P}.S.map.queryRenderedFeatures({layers:['plat-pt','plat-cl']}).length`);
st=await layerState();
ok('?layer=uncrewed turns on uncrewed platforms and keeps cruise tracks',st&&st.plat&&st.tracks&&st.platVis==='visible'&&st.platN>0&&platDrawn>0,Object.assign({},st,{platDrawn}));
await nav('map.html?layer=uncrewed&uncrewed=off',800);
await waitFor(`${P}&&${P}.S.map&&${P}.S.map.getLayer('plat-pt')`,30000);
st=await layerState();
ok('?uncrewed=off hides uncrewed platforms',st&&st.plat===false&&st.platVis==='none',st);
await nav('map.html?positions=on',800);
await waitFor(`${P}&&${P}.S.map&&${P}.S.map.getLayer('pt')&&document.getElementById('ly-ships').checked`,30000);
const posOn=await ev(`({ships:document.getElementById('ly-ships').checked,home:document.getElementById('ly-home').checked,vis:${P}.S.map.getLayoutProperty('pt','visibility'),showHome:${P}.S.showHome,chip:document.getElementById('mp-active-list').textContent})`);
ok('?positions=on shows vessel positions and leaves home ports off',!!(posOn&&posOn.ships&&posOn.vis==='visible'&&posOn.home===false&&posOn.showHome===false&&/Vessel positions/.test(posOn.chip)&&posOn.chip.indexOf('Home ports')<0),posOn);
await nav('map.html?home=on',800);
await waitFor(`${P}&&${P}.S.map&&${P}.S.showHome&&document.getElementById('ly-home').checked&&document.getElementById('ly-ships').checked`,30000);
await idle();
const homeLink=await ev(`(()=>{const g=${P}.S.map.getSource('ships')._data.geojson;return {ships:document.getElementById('ly-ships').checked,home:document.getElementById('ly-home').checked,showHome:${P}.S.showHome,vis:${P}.S.map.getLayoutProperty('pt','visibility'),homeOnly:(g.features||[]).filter(f=>f.properties&&f.properties.r==='n').length,chip:document.getElementById('mp-active-list').textContent,noteHidden:document.getElementById('mp-legend-home').hidden}})()`);
ok('?home=on shows home-port markers',!!(homeLink&&homeLink.ships&&homeLink.home&&homeLink.showHome&&homeLink.vis==='visible'&&homeLink.homeOnly>0&&/Home ports/.test(homeLink.chip)&&homeLink.noteHidden),homeLink);
await nav('map.html?positions=off&home=on',800);
await waitFor(`${P}&&${P}.S.map&&${P}.S.map.getLayer('pt')`,30000);
const homeHeld=await ev(`({ships:document.getElementById('ly-ships').checked,home:document.getElementById('ly-home').checked,show:${P}.S.showShips,showHome:${P}.S.showHome,vis:${P}.S.map.getLayoutProperty('pt','visibility')})`);
ok('?positions=off keeps the map clear when home ports were requested',!!(homeHeld&&homeHeld.ships===false&&homeHeld.show===false&&homeHeld.home===true&&homeHeld.showHome===true&&homeHeld.vis==='none'),homeHeld);
await nav('map.html?year=2022',800);
await waitFor(`${P}&&${P}.S.year==='2022'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
st=await layerState();
ok('?year=2022 selects that track year',st&&st.year==='2022'&&st.tracks&&st.trkN>0,st);
await nav('map.html?ship=MV-0423',800);
await waitFor(`${P}&&${P}.S.byId['MV-0423']&&!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-title').textContent===${P}.S.byId['MV-0423'].n`,30000);
st=await layerState();
ok('?ship=MV-0423 opens that ship panel',st&&st.panel&&st.title&&st.title===(await ev(`${P}.S.byId['MV-0423'].n`)),st);
await nav('map.html?vessel=MV-0423',800);
await waitFor(`${P}&&!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-title').textContent===${P}.S.byId['MV-0423'].n`,30000);
ok('?vessel=MV-0423 opens that ship panel',await ev(`!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-title').textContent===${P}.S.byId['MV-0423'].n`));
await nav('map.html?ship=MV-0818',800);
await waitFor(`${P}&&${P}.S.byId['MV-0819']&&!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-title').textContent===${P}.S.byId['MV-0819'].n&&/ship=MV-0819/.test(location.search)`,30000);
ok('?ship=MV-0818 opens Polar Star MV-0819 and rewrites the shared URL',await ev(`(()=>{const title=document.getElementById('mp-panel-title').textContent;return {panel:!document.getElementById('mp-panel').hidden,title,want:${P}.S.byId['MV-0819']&&${P}.S.byId['MV-0819'].n,search:location.search,share:${P}.S.shareShip}})()`).then(st=>st&&st.panel&&st.title===st.want&&/ship=MV-0819/.test(st.search)&&!/MV-0818/.test(st.search)&&st.share==='MV-0819'));
await nav('map.html?ship=MV-0869',800);
await waitFor(`${P}&&${P}.S.byId['MV-0235']&&!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-title').textContent===${P}.S.byId['MV-0235'].n&&/ship=MV-0235/.test(location.search)`,30000);
ok('?ship=MV-0869 opens Cosmo MV-0235 and rewrites the shared URL',await ev(`(()=>{const title=document.getElementById('mp-panel-title').textContent;return {panel:!document.getElementById('mp-panel').hidden,title,want:${P}.S.byId['MV-0235']&&${P}.S.byId['MV-0235'].n,search:location.search,share:${P}.S.shareShip}})()`).then(st=>st&&st.panel&&st.title===st.want&&/ship=MV-0235/.test(st.search)&&!/MV-0869/.test(st.search)&&st.share==='MV-0235'));
await nav('tracks.html',500);
let land=await waitUrl(u=>String(u.path||'').endsWith('map.html')&&/tracks=on/.test(u.search||''));
await waitFor(`${P}&&${P}.S.tracks&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
st=await layerState();
ok('tracks.html lands on a map that shows cruise tracks',land&&st&&st.tracks&&st.trk==='visible'&&st.trkN>0,{land,st});
await nav('uncrewed.html',2500);
await waitFor(`!!document.querySelector('a[href="map.html?layer=uncrewed"]')`,10000);
await ev(`document.querySelector('a[href="map.html?layer=uncrewed"]').click()`);
land=await waitUrl(u=>String(u.path||'').endsWith('map.html')&&/layer=uncrewed/.test(u.search||''));
await waitFor(`${P}&&${P}.S.platFC&&${P}.S.platFC.features.length>0`,40000);
st=await layerState();
ok('uncrewed.html map link lands on a map that shows uncrewed platforms',land&&st&&st.plat&&st.platN>0,{land,st});
await nav('map.html?ais=2025&ais_vessel=MV-0423',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/ais=2025/.test(u.search||'')&&/ais_vessel=MV-0423/.test(u.search||''));
ok('?ais= and ?ais_vessel= open the previous map',!!land,land);
await nav('map.html?cruise=TN440',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/cruise=TN440/.test(u.search||''));
ok('?cruise= opens the previous map',!!land,land);
await nav('map.html?bbox=-76,36,-72,40',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/bbox=/.test(u.search||''));
ok('?bbox= opens the previous map',!!land,land);
await nav('map.html?ship=MV-0818&bbox=-180,-85,180,85',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/bbox=/.test(u.search||'')&&/ship=MV-0819/.test(u.search||'')&&!/MV-0818/.test(u.search||''),20000);
await waitFor(`window.__rvMapShare&&window.__rvMapShare().ship==='MV-0819'`,30000);
ok('?ship=MV-0818&bbox= opens the classic map on Polar Star MV-0819',!!land&&await ev(`window.__rvMapShare&&window.__rvMapShare().ship==='MV-0819'&&window.__rvMapParse.knownVessel('MV-0818')==='MV-0819'`),land);
await nav('map.html?ship=MV-0869&bbox=-180,-85,180,85',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/bbox=/.test(u.search||'')&&/ship=MV-0235/.test(u.search||'')&&!/MV-0869/.test(u.search||''),20000);
await waitFor(`window.__rvMapShare&&window.__rvMapShare().ship==='MV-0235'`,30000);
ok('?ship=MV-0869&bbox= opens the classic map on Cosmo MV-0235',!!land&&await ev(`window.__rvMapShare&&window.__rvMapShare().ship==='MV-0235'&&window.__rvMapParse.knownVessel('MV-0869')==='MV-0235'`),land);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.years.length&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
const newestYear=await ev(`${P}.S.years[${P}.S.years.length-1]`);
await ev(`${P}.goYear(${JSON.stringify(newestYear)})`);
await waitFor(`${P}.S.year===${JSON.stringify(newestYear)}&&!${P}.S.allYears&&!${P}.S.yearBusy`,20000);
await click('map-year-next');
let sawAllLoading=false;
{
  const t0=Date.now();
  let ready=null,last=null;
  while(Date.now()-t0<90000){
    const s=await ev(`(()=>{const note=document.getElementById('map-year-note');return {busy:${P}.S.yearBusy,all:${P}.S.allYears,note:note?note.textContent:'',n:(${P}.S.trkRecs||[]).length,layer:!!(${P}.S.map&&${P}.S.map.getLayer('trk-all-0')),path:location.pathname,search:location.search,year:document.getElementById('map-year-value').textContent,nextOff:document.getElementById('map-year-next').disabled,prevOff:document.getElementById('map-year-prev').disabled,argo:document.getElementById('ly-ar').checked,marble:!!(${P}.S.map&&${P}.S.map.getLayer('bm-imagery'))}})()`);
    if(s&&!s.__err)last=s;
    if(s&&/^Loading \d+ of \d+$/.test(s.note||''))sawAllLoading=true;
    if(s&&s.all&&!s.busy&&s.n>2000&&s.layer&&/[?&]year=all(?:&|$)/.test(s.search||'')){ready=s;break}
    await sleep(200);
  }
  ok('Next at the newest year opens All years on the Ship map',ready&&String(ready.path||'').endsWith('map.html')&&ready.year==='All years'&&ready.nextOff&&!ready.prevOff&&ready.marble&&ready.argo===false,ready||last);
  ok('All years shows a loading count while year files arrive',sawAllLoading,ready||last);
  ok('All years draws more cruise tracks than one year',!!(ready&&ready.n>2000),ready||last);
}
await click('map-year-prev');
await waitFor(`${P}.S.year===${JSON.stringify(newestYear)}&&!${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
ok('Previous from All years returns to the newest year',await ev(`${P}.S.year===${JSON.stringify(newestYear)}&&document.getElementById('map-year-value').textContent===${JSON.stringify(newestYear)}&&document.getElementById('map-year-next').getAttribute('aria-label')==='All years'&&!document.getElementById('map-year-next').disabled&&String(location.pathname).endsWith('map.html')&&new URLSearchParams(location.search).get('year')===${JSON.stringify(newestYear)}`));
await nav('map.html?year=all',800);
{
  const t0=Date.now();
  let ready=null;
  while(Date.now()-t0<90000){
    const s=await ev(`(()=>{if(!${P}||!${P}.S)return null;return {busy:${P}.S.yearBusy,all:${P}.S.allYears,n:(${P}.S.trkRecs||[]).length,path:location.pathname,search:location.search,year:document.getElementById('map-year-value')?document.getElementById('map-year-value').textContent:''}})()`);
    if(s&&s.all&&!s.busy&&s.n>2000){ready=s;break}
    await sleep(250);
  }
  ok('?year=all stays on the Ship map and selects All years',ready&&String(ready.path||'').endsWith('map.html')&&ready.search==='?year=all'&&ready.year==='All years',ready);
}
await nav('map.html?year=*',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/year=\*/.test(u.search||''));
ok('?year=* still opens the previous map',!!land,land);
await nav('map.html?year=2099',800);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/year=2099/.test(u.search||''),20000);
ok('a track year the new map does not have opens the previous map',!!land,land);
await nav('map.html#cm-ship',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&u.hash==='#cm-ship');
ok('#cm-ship opens the previous map',!!land,land);
const root=path.join(HERE,'..');
const pageHtml=fs.readFileSync(path.join(root,'map.html'),'utf8');
const stubHtml=fs.readFileSync(path.join(root,'map_prototype.html'),'utf8');
const classicHtml=fs.readFileSync(path.join(root,'map_classic.html'),'utf8');
const sitemap=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
const stubScripts=stubHtml.match(/<script\b[^>]*>/gi)||[];
ok('map.html canonical, og:url, and JSON-LD use /map.html',
  /rel="canonical" href="https:\/\/researchvessels.org\/map.html"/.test(pageHtml)
  &&/property="og:url" content="https:\/\/researchvessels.org\/map.html"/.test(pageHtml)
  &&/"@id": "https:\/\/researchvessels.org\/map.html"/.test(pageHtml)
  &&/"url": "https:\/\/researchvessels.org\/map.html"/.test(pageHtml)
  &&!pageHtml.includes('map_prototype.html'));
ok('map_prototype.html is a noindex stub with a canonical and a visible link to /map.html',
  /name="robots" content="noindex"/.test(stubHtml)
  &&/rel="canonical" href="https:\/\/researchvessels.org\/map.html"/.test(stubHtml)
  &&/http-equiv="refresh" content="0; url=\/map.html"/.test(stubHtml)
  &&/href="\/map.html"/.test(stubHtml)
  &&stubScripts.some(tag=>/\/assets\/map-redirect\.js/.test(tag))
  &&stubScripts.every(tag=>/\bsrc\s*=/i.test(tag)));
ok('map_classic.html is noindex and its canonical is /map.html',
  /name="robots" content="noindex"/.test(classicHtml)
  &&/rel="canonical" href="https:\/\/researchvessels.org\/map.html"/.test(classicHtml));
ok('sitemap lists map.html and omits map_classic.html and map_prototype.html',
  /\/map\.html<\/loc>/.test(sitemap)&&!sitemap.includes('map_classic')&&!sitemap.includes('map_prototype'));
const vesselHtml=fs.readFileSync(path.join(root,'vessel.html'),'utf8');
const guideHtml=fs.readFileSync(path.join(root,'guide.html'),'utf8');
ok('vessel AIS year link points at the previous map',
  vesselHtml.includes('map_classic.html?ais=')&&!vesselHtml.includes('map.html?ais='));
ok('guide cruise example points at the previous map',
  guideHtml.includes('map_classic.html?cruise=TN440')&&guideHtml.includes('map.html?tracks=on'));
/* Area box: one loaded year, cruise tracks only. ?bbox= stays on the previous map (checked above). */
await viewport(1366,900,false);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&${P}.S.aisFC&&${P}.S.aisFC.features.length===0&&${P}.S.sources.ais.state==='outsideCoverage'`,40000);
await showPositions();
const editorState=()=>ev(`(()=>{
  const form=document.getElementById('mp-box-form');
  const btn=document.getElementById('mp-latlon');
  const q=new URLSearchParams(location.search);
  return {hidden:!!(form&&form.hidden),expanded:btn&&btn.getAttribute('aria-expanded'),controls:btn&&btn.getAttribute('aria-controls'),focus:document.activeElement&&document.activeElement.id,box:${P}.S.box,boxQ:q.get('box'),keys:[...q.keys()],panelHidden:document.getElementById('mp-panel').hidden};
})()`);
const closedLoad=await editorState();
ok('the coordinate form is hidden on load',closedLoad&&closedLoad.hidden===true&&closedLoad.expanded==='false'&&closedLoad.controls==='mp-box-form'&&closedLoad.box==null&&closedLoad.keys.every(k=>['year','box','ship','day'].includes(k)),closedLoad);
await clickId('mp-latlon');await sleep(80);
const openedForm=await editorState();
ok('Enter Lat/Lon opens the form, sets aria-expanded, and focuses the first field',openedForm&&openedForm.hidden===false&&openedForm.expanded==='true'&&openedForm.controls==='mp-box-form'&&openedForm.focus==='mp-box-n',openedForm);
await shot('area_form_open.png',false);
const axePath=path.join(HERE,'node_modules','axe-core','axe.min.js');
let axeOpen=null;
if(!fs.existsSync(axePath))axeOpen={missing:true};
else{
  const readyAxe=await ev('typeof axe==="function"||typeof axe==="object"');
  if(!readyAxe||readyAxe.__err)await send('Runtime.evaluate',{expression:fs.readFileSync(axePath,'utf8'),returnByValue:true});
  const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].html||'').slice(0,180),target:(v.nodes[0]&&v.nodes[0].target||[]).join(' ')}))}))`;
  const axeRes=await send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
  axeOpen=axeRes.result&&axeRes.result.result&&axeRes.result.result.value;
  if(!axeOpen)axeOpen={err:axeRes.result&&axeRes.result.exceptionDetails&&axeRes.result.exceptionDetails.text};
}
ok('axe-core reports no WCAG 2.2 AA violations with the coordinate form open',axeOpen&&axeOpen.n===0,axeOpen&&axeOpen.n?axeOpen.rules:axeOpen);
await ev(`${P}.setCruiseBox(${P}.parseBoxParam('-76,36,-72,40'),{refit:false,panel:true,history:'replace'})`);
await sleep(200);
await ev(`document.getElementById('mp-box-n').focus()`);
await key('Escape','Escape');await sleep(120);
const escaped=await editorState();
ok('Escape hides the coordinate form and keeps the box',escaped&&escaped.hidden===true&&escaped.expanded==='false'&&escaped.focus==='mp-latlon'&&escaped.box&&escaped.box.w===-76&&escaped.box.e===-72&&escaped.boxQ==='-76,36,-72,40'&&escaped.panelHidden===false&&escaped.keys.every(k=>['year','box','ship','day'].includes(k)),escaped);
await clickId('mp-latlon');await sleep(80);
await clickId('mp-box-min');await sleep(80);
const closedBtn=await editorState();
const areaMin=await ev(`(()=>{const form=document.getElementById('mp-box-form'),min=document.getElementById('mp-box-min'),fields=document.getElementById('mp-box-fields');return {hidden:form.hidden,expanded:min.getAttribute('aria-expanded'),label:min.getAttribute('aria-label'),controls:min.getAttribute('aria-controls'),fields:getComputedStyle(fields).display,title:document.getElementById('mp-box-h').textContent,focus:document.activeElement.id,lat:document.getElementById('mp-latlon').getAttribute('aria-expanded')}})()`);
ok('the area caret minimizes the coordinate form and keeps the box',closedBtn&&closedBtn.hidden===false&&areaMin&&areaMin.expanded==='false'&&areaMin.label==='Expand area panel'&&areaMin.controls==='mp-box-fields'&&areaMin.fields==='none'&&areaMin.title==='Cruise tracks in a box'&&areaMin.lat==='true'&&closedBtn.box&&closedBtn.box.w===-76&&closedBtn.box.e===-72&&closedBtn.panelHidden===false,areaMin);
await ev(`document.getElementById('mp-box-min').focus()`);
ok('the area caret is a button that can take keyboard focus',await ev(`document.activeElement.id==='mp-box-min'&&document.getElementById('mp-box-min').getAttribute('aria-expanded')==='false'`));
await shot('area_form_min.png',false);
await clickId('mp-box-min');await sleep(80);
ok('the area caret expands the coordinate form',await ev(`document.getElementById('mp-box-form').hidden===false&&document.getElementById('mp-box-min').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-box-min').getAttribute('aria-label')==='Minimize area panel'&&getComputedStyle(document.getElementById('mp-box-fields')).display!=='none'`));
await clickId('mp-latlon');await sleep(80);
await ev(`${P}.clearCruiseBox({history:'replace'})`);
await sleep(150);
const geo=await ev(`(()=>{
  const X=${P},mid={w:-76,s:36,e:-72,n:40},dl={w:170,s:-10,e:-170,n:10};
  const L=c=>({type:'LineString',coordinates:c});
  return {
    inside:X.trackCrossesBox(L([[-74,38],[-73,39]]),mid),
    cross:X.trackCrossesBox(L([[-76.2,38],[-71.8,38]]),mid),
    long:X.trackCrossesBox(L([[-90,38],[-70,38]]),mid),
    lead:X.trackLead(L([[-90,38],[-70,38]]),mid),
    through:X.trackLead(L([[-76.2,38],[-71.8,38]]),mid),
    lon0:X.trackCrossesBox(L([[0,10],[1,10]]),{w:170,s:-10,e:-170,n:20}),
    date:X.trackCrossesBox(L([[179,0],[-179,0]]),dl),
    seam:X.trackCrossesBox(L([[-179.8,-1],[-178.8,1]]),{w:179,s:0,e:-179,n:1}),
    parsed:X.parseBoxParam('170,-10,-170,10'),
    bad:X.parseBoxParam('nope')
  };
})()`);
ok('point or short segment crosses a box, and a long connector is an approximate lead',geo&&geo.inside===true&&geo.cross===true&&geo.long===true&&geo.lead==='sparse'&&geo.through==='segment'&&geo.lon0===false&&geo.date===true&&geo.seam===true&&geo.parsed&&geo.parsed.w===170&&geo.parsed.e===-170&&geo.bad===null,geo);
const atNote='Approximate straight connector between distant fixes. Not evidence the ship sailed that line.';
await ev(`${P}.goYear('2024')`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,30000);
await ev(`${P}.setCruiseBox(${P}.parseBoxParam('-110.2716,-23.69455,-110.2116,-23.63455'),{refit:false,panel:true,history:'skip'})`);
await waitFor(`document.querySelector('#mp-panel-body tr[data-cruise="AT50-32"][data-approx="1"]')`,15000);
const at50=await ev(`(()=>{
  const X=${P};
  const row=document.querySelector('#mp-panel-body tr[data-cruise="AT50-32"]');
  const note=row?row.querySelector('[data-approx]'):null;
  const join=X.S.map.getLayer('trk-join');
  const dash=join?X.S.map.getPaintProperty('trk-join','line-dasharray'):null;
  const color=join?X.S.map.getPaintProperty('trk-join','line-color'):'';
  const solidColor=X.S.map.getPaintProperty('trk','line-color');
  const walk=(feats)=>{
    let long=false,greenwich=false,n=0;
    for(const f of feats||[]){
      n++;
      const lines=f.geometry&&f.geometry.coordinates||[];
      for(const line of lines)for(let i=1;i<line.length;i++){
        const raw=Math.abs(line[i][0]-line[i-1][0]);
        if(raw>180)greenwich=true;
        let d=raw>180?360-raw:raw;
        if(Math.hypot(d,Math.abs(line[i][1]-line[i-1][1]))>5)long=true;
      }
    }
    return {n,long,greenwich};
  };
  const joinFeats=X.S.map.getSource('trk-join')._data.geojson.features;
  const solidFeats=X.S.map.getSource('trk')._data.geojson.features;
  const hit=X.S.boxHits&&X.S.boxHits[0];
  return {
    rows:document.querySelectorAll('#mp-panel-body tr[data-cruise]').length,
    id:row&&row.getAttribute('data-cruise'),
    flag:row&&row.getAttribute('data-approx'),
    note:note?note.textContent:'',
    dash:Array.isArray(dash)?dash.slice():dash,
    color,solidColor,
    join:walk(joinFeats),
    solid:walk(solidFeats),
    lead:hit?X.trackLead(hit.geometry,X.S.box):''
  };
})()`);
const atCsv=await ev(`(async()=>{
  try{
    let captured=null;const orig=URL.createObjectURL.bind(URL);
    URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};
    const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};
    try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}
    if(!captured)return {err:'no blob'};
    return {text:await captured.text()};
  }catch(e){return {err:String(e&&e.message||e)}}
})()`);
const atRows=atCsv&&typeof atCsv.text==='string'?parseCsv(atCsv.text):[];
const atHead=atRows[0]||[];
const atRow=atRows.slice(1).find(r=>r[0]==='AT50-32')||null;
ok('AT50-32 is an approximate connector in the cruise row, the dashed layer, and the CSV note',
  at50&&at50.rows===1&&at50.id==='AT50-32'&&at50.flag==='1'&&at50.note===atNote&&at50.lead==='sparse'
  &&Array.isArray(at50.dash)&&at50.dash.length===2&&at50.color&&at50.color!==at50.solidColor
  &&at50.join&&at50.join.n>0&&at50.join.long===true&&at50.join.greenwich===false
  &&at50.solid&&at50.solid.long===false&&at50.solid.greenwich===false
  &&atHead.join(',')===CSV_HEADER&&atRow&&atRow[1]==='MV-0112'&&atRow[2]==='r2r'&&atRow[13]===atNote
  &&atCsv.text.indexOf('sailed that line')>0,
  {at50,head:atHead.join(','),note:atRow&&atRow[13],err:atCsv&&atCsv.err});
await ev(`${P}.clearCruiseBox({history:'skip'})`);
const boundsUnit=await ev(`(()=>{
  const N=${P}.normalizeBounds;
  const span=b=>b.e>=b.w?b.e-b.w:b.e+360-b.w;
  const one=(w,s,e,n)=>N(w,s,e,n);
  const a=one(176,31,186,36),b=one(-184,31,-174,36),c=one(536,31,546,36);
  const wide=one(-170,-10,170,10);
  const end180=one(174,0,180,1);
  const green=one(-10,0,10,1);
  const typed=one(176,31.392519,-174,35.870246);
  const world=one(0,-90,360,90);
  const zero=one(10,0,10,1);
  const sameMeridian=one(180,0,-180,1);
  const east180=one(170,-10,-180,10);
  let flips=0,zeros=0,checked=0;
  const dist=lon=>{let x=((lon%360)+360)%360;if(x>180)x-=360;let d=180-x;if(d<0)d+=360;if(d>=360)d=0;return d};
  for(let L=-540;L<=540;L+=17.5){
    for(const sp of [1e-7,1e-4,0.01,10,20,340,359.999999]){
      const g=one(L,-5,L+sp,5);
      checked++;
      if(!g){zeros++;continue}
      const got=span(g);
      const cross=dist(L)<sp-1e-12;
      if(!(got>0)||(g.w>g.e)!==cross||Math.abs(got-sp)>0.002){flips++;}
      const again=one(g.w,g.s,g.e,g.n);
      if(!again||again.w!==g.w||again.e!==g.e||again.s!==g.s||again.n!==g.n)flips++;
    }
  }
  return {
    a,b,c,wide,end180,green,typed,world,zero,sameMeridian,east180,flips,zeros,checked,
    same10:!!(a&&b&&c&&a.w===176&&a.e===-174&&b.w===176&&b.e===-174&&c.w===176&&c.e===-174&&a.w>a.e),
    stay340:!!(wide&&wide.w===-170&&wide.e===170&&span(wide)>300),
    exact180:!!(end180&&end180.w===174&&end180.e===180&&end180.w<end180.e),
    greenwich:!!(green&&green.w===-10&&green.e===10&&green.w<green.e),
    typedSame:!!(typed&&typed.w===176&&typed.e===-174),
    full:!!(world&&world.w===-180&&world.e===180),
    rejected:zero===null&&sameMeridian===null,
    kept180:!!(east180&&east180.w===170&&east180.e===180&&east180.s===-10&&east180.n===10&&east180.w<east180.e&&span(east180)===10)
  };
})()`);
ok('drags of 176 to 186, -184 to -174, and 536 to 546 save West 176 East -174',boundsUnit&&boundsUnit.same10,boundsUnit);
ok('-170 to 170 stays a 340 degree span',boundsUnit&&boundsUnit.stay340,boundsUnit&&boundsUnit.wide);
ok('174 to 180 ends exactly at +180',boundsUnit&&boundsUnit.exact180,boundsUnit&&boundsUnit.end180);
ok('a Greenwich box stays west of east',boundsUnit&&boundsUnit.greenwich,boundsUnit&&boundsUnit.green);
ok('rounding to URL precision does not drop the width or flip the crossing',boundsUnit&&boundsUnit.flips===0&&boundsUnit.zeros===0&&boundsUnit.checked>100&&boundsUnit.full&&boundsUnit.rejected&&boundsUnit.typedSame,boundsUnit);
ok('East -180 in a signed box normalizes to +180 and keeps the 10 degree span',boundsUnit&&boundsUnit.kept180,boundsUnit&&boundsUnit.east180);
const urlEast180=await ev(`(()=>{const b=${P}.parseBoxParam('170,-10,-180,10');if(!b)return null;const span=b.e>=b.w?b.e-b.w:b.e+360-b.w;return {w:b.w,s:b.s,e:b.e,n:b.n,span,text:b.text&&b.text.e}})()`);
ok('?box=170,-10,-180,10 is accepted and ends at East 180',urlEast180&&urlEast180.w===170&&urlEast180.s===-10&&urlEast180.e===180&&urlEast180.n===10&&urlEast180.w<urlEast180.e&&urlEast180.span===10&&urlEast180.text==='180',urlEast180);
const hostile=await ev(`(()=>{
  const X=${P};
  const bad=X.cruiseLinks({src:'r2r',id:'javascript:alert(1)',doi:'javascript:alert(1)'});
  const img=X.cruiseLinks({src:'r2r',id:'<img src=x onerror=alert(1)>',doi:'not-a-doi'});
  const doi=X.cruiseLinks({src:'r2r',id:'TN440',doi:'10.7284/910825'});
  const jsurl=X.cruiseLinks({src:'jasadcp',id:'X',url:'javascript:alert(1)'});
  const page=X.cruiseLinks({src:'ncei',id:'X',url:'https://www.ncei.noaa.gov/access/example'});
  return {bad,img,doi,jsurl,page};
})()`);
ok('a bad cruise id or javascript url does not become a link',hostile&&hostile.bad.length===0&&hostile.img.length===0&&hostile.jsurl.length===0&&hostile.doi.some(L=>L.href==='https://doi.org/10.7284/910825'&&L.label==='DOI')&&hostile.doi.some(L=>L.href==='https://www.rvdata.us/search/cruise/TN440'&&L.label==='R2R cruise page')&&hostile.page.some(L=>L.label==='NCEI page'&&L.href.startsWith('https://www.ncei.noaa.gov/')),hostile);
const cam=()=>ev(`(()=>{const m=${P}.S.map,c=m.getCenter();return {lng:c.lng,lat:c.lat,z:m.getZoom(),box:${P}.S.box}})()`);
const setFields=async(n,s,e,w)=>ev(`(()=>{const set=(id,v)=>{document.getElementById(id).value=v};set('mp-box-n',${JSON.stringify(n)});set('mp-box-s',${JSON.stringify(s)});set('mp-box-e',${JSON.stringify(e)});set('mp-box-w',${JSON.stringify(w)});return true})()`);
const submitBox=()=>ev(`document.getElementById('mp-box-form').requestSubmit()`);
const sameCam=(a,b)=>!!(a&&b&&Math.abs(a.lng-b.lng)<0.02&&Math.abs(a.lat-b.lat)<0.02&&Math.abs(a.z-b.z)<0.02&&!b.box);
let before=await cam();
await setFields('10','20','-60','-70');await submitBox();await sleep(200);
let msg=await ev(`document.getElementById('mp-box-msg').textContent`);
ok('North less than South shows an error and does not move the map',msg==='North must be greater than South.'&&sameCam(before,await cam()),{msg,before,after:await cam()});
before=await cam();
await setFields('40','36','361','-76');await submitBox();await sleep(200);
msg=await ev(`document.getElementById('mp-box-msg').textContent`);
ok('a longitude outside -180 to 360 shows an error and does not move the map',/longitudes from -180 to 360/.test(msg||'')&&sameCam(before,await cam()),msg);
const lon360=await ev(`(()=>{
  const C=${P}.parseCoord;
  const one=s=>{const r=C(s,'lon');return r&&r.ok?{n:r.n,text:r.text}:null};
  return {
    d180:one('180'),d360:one('360'),d186:one('186'),d181:one('181'),d359:one('359'),d0:one('0'),
    neg:one('-180'),past:one('360.000001'),past2:one('361'),under:one('-180.000001'),under2:one('-181'),
    url:${P}.parseBoxParam('176,20,186,30'),
    urlSigned:${P}.parseBoxParam('176,20,-174,30')
  };
})()`);
ok('0 to 360 longitude wraps onto the signed range, and 180 and 360 stay on their meridians',
  lon360&&lon360.d180&&lon360.d180.n===180&&lon360.d180.text==='180'
  &&lon360.d360&&lon360.d360.n===0&&lon360.d360.text==='0'
  &&lon360.d186&&lon360.d186.n===-174&&lon360.d186.text==='-174'
  &&lon360.d181&&lon360.d181.n===-179&&lon360.d181.text==='-179'
  &&lon360.d359&&lon360.d359.n===-1&&lon360.d359.text==='-1'
  &&lon360.d0&&lon360.d0.n===0&&lon360.neg&&lon360.neg.n===-180&&lon360.neg.text==='-180'
  &&lon360.past===null&&lon360.past2===null&&lon360.under===null&&lon360.under2===null
  &&lon360.url===null&&lon360.urlSigned&&lon360.urlSigned.w===176&&lon360.urlSigned.e===-174,
  lon360);
before=await cam();
await setFields('40','36','-72','-72');await submitBox();await sleep(200);
msg=await ev(`document.getElementById('mp-box-msg').textContent`);
ok('a zero-area box shows an error and does not move the map',msg==='That box needs a height and a width.'&&sameCam(before,await cam()),msg);
await setFields('10','-10','-180','170');await submitBox();
await waitFor(`${P}.S.box&&${P}.S.box.w===170&&${P}.S.box.e===180`,15000);
const formEast180=await ev(`(()=>{const b=${P}.S.box;return {w:b&&b.w,e:b&&b.e,s:b&&b.s,n:b&&b.n,field:document.getElementById('mp-box-e').value,msg:document.getElementById('mp-box-msg').textContent}})()`);
ok('the coordinate form accepts East -180 and saves that end as 180',formEast180&&formEast180.w===170&&formEast180.e===180&&formEast180.s===-10&&formEast180.n===10&&formEast180.field==='180'&&formEast180.msg!=='That box needs a height and a width.',formEast180);
await setFields('30','20','186','176');await submitBox();
await waitFor(`${P}.S.box&&${P}.S.box.w===176&&${P}.S.box.e===-174`,15000);
const form186=await ev(`(()=>{const b=${P}.S.box;return {w:b&&b.w,e:b&&b.e,s:b&&b.s,n:b&&b.n,east:document.getElementById('mp-box-e').value,west:document.getElementById('mp-box-w').value,box:new URLSearchParams(location.search).get('box')}})()`);
ok('the coordinate form saves West 176 and East 186 as W176/E-174',form186&&form186.w===176&&form186.e===-174&&form186.w>form186.e&&form186.west==='176'&&form186.east==='-174'&&form186.box&&form186.box.indexOf('176,')===0&&form186.box.indexOf(',-174,')>0,form186);
await setFields('10','0','360','350');await submitBox();
await waitFor(`${P}.S.box&&${P}.S.box.e===0&&${P}.S.box.w===-10`,15000);
const form360=await ev(`(()=>{const b=${P}.S.box;return {w:b&&b.w,e:b&&b.e,east:document.getElementById('mp-box-e').value,west:document.getElementById('mp-box-w').value}})()`);
ok('the coordinate form saves East 360 as 0 and West 350 as -10',form360&&form360.w===-10&&form360.e===0&&form360.west==='-10'&&form360.east==='0',form360);
await setFields('41.525','40','-70','-76');await submitBox();
await waitFor(`${P}.S.box&&${P}.S.box.n===41.525&&document.querySelector('[data-box-bounds]')`,15000);
const places=await ev(`(()=>{const b=${P}.S.box;const line=(document.querySelector('[data-box-bounds]')||{}).textContent||'';return {n:b&&b.n,s:b&&b.s,line,field:document.getElementById('mp-box-n').value,box:new URLSearchParams(location.search).get('box')}})()`);
ok('the area panel shows a typed latitude with its decimal places',places&&places.n===41.525&&places.s===40&&places.field==='41.525'&&places.line.indexOf('40 to 41.525 latitude')>=0&&places.line.indexOf('41.5 latitude')<0&&places.box&&places.box.indexOf(',41.525')>=0,places);
const polar=await ev(`(()=>{
  const X=${P};
  const run=box=>{X.setCruiseBox(box,{refit:false,panel:true,history:'skip'});const b=X.S.box;const note=document.querySelector('[data-polar-note]');return {n:b&&b.n,s:b&&b.s,w:b&&b.w,e:b&&b.e,note:note?note.textContent:''}};
  return {
    at:run({w:-10,s:40,e:10,n:85}),
    over:run({w:-10,s:40,e:10,n:86}),
    atS:run({w:-10,s:-85,e:10,n:10}),
    under:run({w:-10,s:-86,e:10,n:10}),
    pole:run({w:-10,s:40,e:10,n:90})
  };
})()`);
const polarText='The flat map cannot show latitudes past about 85 degrees, so the box edge is clipped on the map.';
ok('a box past 85 degrees notes the flat map clip and keeps the saved edge',
  polar&&polar.at&&polar.at.n===85&&polar.at.note===''
  &&polar.over&&polar.over.n===86&&polar.over.note===polarText
  &&polar.atS&&polar.atS.s===-85&&polar.atS.note===''
  &&polar.under&&polar.under.s===-86&&polar.under.note===polarText
  &&polar.pole&&polar.pole.n===90&&polar.pole.s===40&&polar.pole.note===polarText,
  polar);
await ev(`${P}.goYear('2024')`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length>0`,30000);
await setFields('40','36','-72','-76');await submitBox();
await waitFor(`!document.getElementById('mp-panel').hidden&&/cruises? in this area/.test(document.getElementById('mp-panel-title').textContent||'')`,20000);
await idle();
const mid=await ev(`(()=>{
  const X=${P},box=X.S.box,shown=X.S.map.getSource('trk')._data.geojson.features,full=X.S.trkFC.features,c=X.S.map.getCenter();
  const as=[...document.querySelectorAll('#mp-panel-body a')].map(a=>({h:a.getAttribute('href')||'',t:a.getAttribute('target')||'',r:a.getAttribute('rel')||''}));
  const text=(document.getElementById('mp-panel-body').textContent||'')+(document.getElementById('mp-box-form').textContent||'');
  return {
    n:shown.length,full:full.length,
    allHit:shown.every(f=>X.trackCrossesBox(f.geometry,box)),
    someMiss:full.some(f=>!X.trackCrossesBox(f.geometry,box)),
    zoom:X.S.map.getZoom(),
    sees:(()=>{const vb=X.S.map.getBounds();return vb.getWest()<box.e&&vb.getEast()>box.w&&vb.getSouth()<box.n&&vb.getNorth()>box.s})(),
    ships:X.S.map.getSource('ships')._data.geojson.features.length,
    lines:X.S.map.getSource('tracks')._data.geojson.features.length,
    shipVis:X.S.map.getLayoutProperty('pt','visibility'),
    lineVis:X.S.map.getLayoutProperty('tracks','visibility'),
    url:location.search,
    title:document.getElementById('mp-panel-title').textContent,
    vessel:as.filter(a=>a.h.startsWith('vessels/')),
    ext:as.filter(a=>/^https?:/.test(a.h)),
    sch:as.filter(a=>a.h.includes('schedule.html?kind=ship')),
    dash:/[\\u2013\\u2014]/.test(text),
    // AIS vendor-name screening happens in the private pre-merge review.
    vendor:/\\bvesselconnect\\b/i.test(text)
  };
})()`);
ok('North 40 South 36 East -72 West -76 in 2024 lists cruises, hides other tracks, and zooms',
  mid&&mid.n>0&&mid.n<mid.full&&mid.allHit&&mid.someMiss&&mid.zoom>2&&mid.sees&&mid.ships>50&&mid.lines>0&&mid.shipVis==='visible'&&mid.lineVis==='visible'&&/box=-76,36,-72,40/.test(mid.url||'')&&/cruises? in this area/.test(mid.title||'')&&!/^0 /.test(mid.title||''),mid);
ok('result links stay in this tab for vessels, and external cruise links open in a new tab',
  mid&&mid.vessel&&mid.vessel.length>0&&mid.vessel.every(a=>!a.t&&/^vessels\/MV-\d{4}\.html$/.test(a.h))&&mid.ext&&mid.ext.length>0&&mid.ext.every(a=>a.t==='_blank'&&/noopener/.test(a.r||''))&&mid.dash===false&&mid.vendor===false,mid);
const zBefore=mid.zoom;
await ev(`${P}.goYear('2023')`);
await waitFor(`${P}.S.year==='2023'&&!${P}.S.yearBusy&&${P}.S.box&&document.getElementById('mp-box-msg').textContent.includes('2023')`,30000);
await idle();
const yr=await ev(`(()=>{const X=${P},c=X.S.map.getCenter();return {year:X.S.year,box:X.S.box,n:X.S.map.getSource('trk')._data.geojson.features.length,full:X.S.trkFC.features.length,zoom:X.S.map.getZoom(),url:location.search,msg:document.getElementById('mp-box-msg').textContent,title:document.getElementById('mp-panel-title').textContent}})()`);
ok('changing year keeps the box and refreshes the list',yr&&yr.box&&yr.box.w===-76&&yr.box.e===-72&&yr.n>=0&&yr.n<=yr.full&&/box=-76,36,-72,40/.test(yr.url||'')&&/[?&]year=2023(?:&|$)/.test(yr.url||'')&&/2023/.test(yr.msg||'')&&/cruises? in this area/.test(yr.title||'')&&Math.abs(yr.zoom-zBefore)<0.2,yr);
await nav('map.html?box=nope',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy&&/Could not read that box/.test(document.getElementById('mp-box-msg').textContent||'')`,30000);
const badBox=await ev(`({path:location.pathname,search:location.search,box:${P}.S.box,z:${P}.S.map.getZoom(),lng:${P}.S.map.getCenter().lng})`);
ok('a bad ?box= is ignored and stays on this map',badBox&&String(badBox.path||'').endsWith('map.html')&&!/map_classic/.test(badBox.path||'')&&badBox.box==null&&badBox.z<3&&!/box=/.test(badBox.search||''),badBox);
await nav('map.html?box=-98,18,-80,31',800);
await waitFor(`${P}&&${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.box&&!document.getElementById('mp-panel').hidden&&/cruises? in this area/.test(document.getElementById('mp-panel-title').textContent||'')`,40000);
await idle();await sleep(800);
const gulf=await ev(`(()=>{const X=${P},b=X.S.box,c=X.S.map.getCenter();const q=new URLSearchParams(location.search);return {b,n:X.S.map.getSource('trk')._data.geojson.features.length,zoom:X.S.map.getZoom(),inside:b&&c.lng>=b.w&&c.lng<=b.e&&c.lat>=b.s&&c.lat<=b.n,w:document.getElementById('mp-box-w').value,nfield:document.getElementById('mp-box-n').value,panel:!document.getElementById('mp-panel').hidden,formHidden:document.getElementById('mp-box-form').hidden,expanded:document.getElementById('mp-latlon').getAttribute('aria-expanded'),keys:[...q.keys()]}})()`);
ok('a shared ?box= restores the Gulf of Mexico box',gulf&&gulf.b&&gulf.b.w===-98&&gulf.b.e===-80&&gulf.n>0&&gulf.zoom>2&&gulf.inside&&gulf.w==='-98'&&gulf.nfield==='31',gulf);
ok('a shared ?box= shows the results panel with the coordinate form collapsed',gulf&&gulf.panel===true&&gulf.formHidden===true&&gulf.expanded==='false'&&gulf.n>0&&gulf.keys.every(k=>['year','box','ship','day'].includes(k)),gulf);
const gulfFit=await ev(`(()=>{
  const m=${P}.S.map,b=${P}.S.box,cv=m.getCanvas().getBoundingClientRect(),panel=document.getElementById('mp-panel').getBoundingClientRect();
  const see=(lng,lat)=>{const p=m.project([lng,lat]);return p.x>8&&p.x<panel.left-cv.left-8&&p.y>8&&p.y<cv.height-8};
  return {w:b.w,e:b.e,s:b.s,n:b.n,sw:see(b.w,b.s),se:see(b.e,b.s),nw:see(b.w,b.n),ne:see(b.e,b.n)};
})()`);
ok('an ordinary box fits fully on screen beside the open results panel',gulfFit&&gulfFit.w<gulfFit.e&&gulfFit.s===18&&gulfFit.n===31&&gulfFit.sw&&gulfFit.se&&gulfFit.nw&&gulfFit.ne,gulfFit);
await shot('box_gulf_2024_desktop.png',false);
await nav('map.html?box=170,-20,-170,20',800);
await waitFor(`${P}&&!${P}.S.yearBusy&&${P}.S.box&&${P}.S.box.w>${P}.S.box.e`,30000);
await idle();await sleep(600);
const dlbox=await ev(`(()=>{const X=${P},b=X.S.box,m=X.S.map,area=m.getSource('area')._data.geojson.features.length,p=m.project([180,0]),cv=m.getCanvas().getBoundingClientRect(),panel=document.getElementById('mp-panel').getBoundingClientRect();return {b,area,zoom:m.getZoom(),px:p.x,py:p.y,cw:cv.width,ch:cv.height,panelLeft:panel.left-cv.left,copies:m.getRenderWorldCopies()}})()`);
ok('West 170 and East -170 stays a date-line box',dlbox&&dlbox.b&&dlbox.b.w===170&&dlbox.b.e===-170&&dlbox.b.w>dlbox.b.e&&dlbox.area===2&&dlbox.zoom>2&&dlbox.copies===true&&dlbox.px>8&&dlbox.px<dlbox.panelLeft-8&&dlbox.py>8&&dlbox.py<dlbox.ch-8,dlbox);
await shot('box_dateline_desktop.png',false);
const dragLng=async(lon1,lat1,lon2,lat2)=>{
  await ev(`(()=>{const b=document.getElementById('mp-draw');if(b&&b.getAttribute('aria-pressed')!=='true')b.click();return true})()`);
  const a=await mapPx(lon1,lat1),b=await mapPx(lon2,lat2);
  await mouse('mousePressed',a.x,a.y);
  for(let k=1;k<=4;k++)await mouse('mouseMoved',a.x+(b.x-a.x)*k/4,a.y+(b.y-a.y)*k/4,{buttons:1});
  await mouse('mouseReleased',b.x,b.y);
  await idle();
  return ev(`(()=>{const b=${P}.S.box,t=b&&b.text||{};return {w:b&&b.w,e:b&&b.e,s:b&&b.s,n:b&&b.n,fw:document.getElementById('mp-box-w').value,fe:document.getElementById('mp-box-e').value,tw:t&&String(t.w),te:t&&String(t.e),url:location.search,px:[${a.x},${a.y},${b.x},${b.y}]}})()`);
};
await ev(`void ${P}.S.map.jumpTo({center:[180,33],zoom:3})`);await idle();
const dragEW=await dragLng(176,35,186,31);
const dragWE=await dragLng(186,31,176,35);
await ev(`void ${P}.S.map.jumpTo({center:[177,14],zoom:3})`);await idle();
const dragExact=await dragLng(174,12,180,16);
/* The exact-180 box does not cross, so the page turns copies off. Turn them
   back on and keep longitude 540 unwrapped, then drag that repeated copy. */
await ev(`(()=>{
  const m=${P}.S.map;
  const cap=85.0511287798;
  m.setTransformConstrain((center,zoom)=>({center:new maplibregl.LngLat(center.lng,Math.max(-cap,Math.min(cap,center.lat))),zoom:Math.max(m.getMinZoom(),Math.min(m.getMaxZoom(),zoom))}));
  m.setRenderWorldCopies(true);
  m.jumpTo({center:[540,33],zoom:2});
  return m.getCenter().lng;
})()`);await idle();
const dragCopy=await dragLng(536,35,546,31);
await ev(`void ${P}.S.map.jumpTo({center:[0,10],zoom:4})`);await idle();
const dragGreen=await dragLng(-8,12,8,8);
ok('a drag across the seam both ways and in a repeated copy keeps West greater than East',
  dragEW&&dragEW.w>dragEW.e&&dragWE&&dragWE.w>dragWE.e&&dragCopy&&dragCopy.w>dragCopy.e&&dragCopy.w>174&&dragCopy.w<178&&dragCopy.e<-172&&dragCopy.e>-176&&dragEW.fw===dragEW.tw&&dragEW.fe===dragEW.te, {dragEW,dragWE,dragCopy});
ok('a drag that ends on longitude 180 keeps that end, and a Greenwich drag does not cross',
  dragExact&&dragExact.e===180&&dragExact.w<dragExact.e&&dragGreen&&dragGreen.w<dragGreen.e&&dragGreen.w<0&&dragGreen.e>0,{dragExact,dragGreen});
const typedSame=await ev(`(()=>{
  const b=${P}.S.box;
  document.getElementById('mp-box-w').value=${JSON.stringify(dragEW.tw||'')};
  document.getElementById('mp-box-s').value=String(b&&b.text?b.text.s:'');
  document.getElementById('mp-box-e').value=${JSON.stringify(dragEW.te||'')};
  document.getElementById('mp-box-n').value=String(b&&b.text?b.text.n:'');
  document.getElementById('mp-box-form').requestSubmit();
  const n=${P}.S.box;
  return {before:{w:${dragEW.w},e:${dragEW.e}},after:n&&{w:n.w,e:n.e,s:n.s,n:n.n}};
})()`);
ok('typed bounds equal the drawn seam bounds',typedSame&&typedSame.after&&typedSame.after.w===typedSame.before.w&&typedSame.after.e===typedSame.before.e,{typedSame,dragEW});
await nav('map.html?year=2024&box=175.912894,31.392519,-174,35.870246',800);
await waitFor(`${P}&&!${P}.S.yearBusy&&${P}.S.box&&${P}.S.box.w===175.912894&&${P}.S.boxResult&&${P}.S.boxResult.ready`,40000);
await idle();
const seamIds=await ev(`(async()=>{
  const X=${P};
  const text=await (await fetch('data/tracks/years/2024.js')).text();
  const obj=JSON.parse(text.slice(text.lastIndexOf('=')+1).replace(/;\\s*$/,''));
  const box=X.S.box;
  const ids=[];
  const vessels=obj.vessels||{};
  for(const vid of Object.keys(vessels)){
    const slices=Array.isArray(vessels[vid])?vessels[vid]:[vessels[vid]];
    for(const slice of slices){
      for(const f of (slice&&slice.features)||[]){
        if(X.trackCrossesBox(f.geometry,box))ids.push(String((f.properties||{}).cruise_id||''));
      }
    }
  }
  const panel=[...document.querySelectorAll('#mp-panel-body tr[data-cruise]')].map(tr=>tr.getAttribute('data-cruise')||'');
  return {ids:[...new Set(ids)].sort(),panel:panel.slice().sort(),tn:ids.indexOf('TN435')>=0,panelTn:panel.indexOf('TN435')>=0};
})()`);
ok('drawn date-line cruise ids match an independent read of the 2024 file',seamIds&&seamIds.tn&&seamIds.panelTn&&seamIds.panel.join()===seamIds.ids.join(),seamIds);
const seamUrl=await ev(`location.search`);
await ev(`window.__rvReloadMark=1;location.reload()`);
await waitFor(`!window.__rvReloadMark&&${P}&&${P}.S.map&&${P}.S.map.loaded()&&!${P}.S.yearBusy&&${P}.S.box&&${P}.S.box.w===175.912894&&${P}.S.box.e===-174&&${P}.S.boxResult&&${P}.S.boxResult.ready`,40000);
const seamReload=await ev(`(()=>{const b=${P}.S.box;const panel=[...document.querySelectorAll('#mp-panel-body tr[data-cruise]')].map(tr=>tr.getAttribute('data-cruise')||'').sort();return {search:location.search,w:b&&b.w,e:b&&b.e,panel}})()`);
ok('a date-line box and its cruise ids survive reload',seamReload&&seamReload.search===seamUrl&&seamReload.w===175.912894&&seamReload.e===-174&&seamReload.panel.join()===(seamIds&&seamIds.ids.join()),seamReload);
await ev(`history.back()`);
await sleep(400);
await ev(`history.forward()`);
await waitFor(`${P}&&${P}.S.box&&${P}.S.box.w===175.912894&&${P}.S.box.e===-174&&${P}.S.boxResult&&${P}.S.boxResult.ready`,30000);
const seamHist=await ev(`(()=>{const b=${P}.S.box;return {w:b&&b.w,e:b&&b.e,search:location.search}})()`);
ok('Back and Forward restore the date-line box',seamHist&&seamHist.w===175.912894&&seamHist.e===-174&&/box=175\.912894,31\.392519,-174,35\.870246/.test(seamHist.search||''),seamHist);
await nav('map.html?year=2024&box=170,-90,-155,-73',800);
await waitFor(`${P}&&!${P}.S.yearBusy&&${P}.S.box&&${P}.S.box.s===-90&&${P}.S.box.n===-73`,40000);
await idle();await sleep(700);
const rossFit=await ev(`(()=>{
  const X=${P},m=X.S.map,b=X.S.box,cv=m.getCanvas().getBoundingClientRect(),panel=document.getElementById('mp-panel').getBoundingClientRect();
  const see=(lng,lat)=>{const p=m.project([lng,lat]);return {x:p.x,y:p.y,ok:p.x>8&&p.x<panel.left-cv.left-8&&p.y>8&&p.y<cv.height-8}};
  return {saved:b&&{w:b.w,s:b.s,e:b.e,n:b.n},south:see(187,-73),west:see(170,-80),east:see(205,-80),copies:m.getRenderWorldCopies()};
})()`);
ok('the Ross Sea search keeps +/-90 and shows the 73 S edge',rossFit&&rossFit.saved&&rossFit.saved.s===-90&&rossFit.saved.n===-73&&rossFit.saved.w===170&&rossFit.saved.e===-155&&rossFit.south&&rossFit.south.ok&&rossFit.copies===true,rossFit);
await nav('map.html?year=2024&box=-170,-10,170,10',800);
await waitFor(`${P}&&!${P}.S.yearBusy&&${P}.S.box&&${P}.S.box.w===-170&&${P}.S.box.e===170`,40000);
await idle();await sleep(700);
const wideFit=await ev(`(()=>{
  const m=${P}.S.map,b=${P}.S.box,cv=m.getCanvas().getBoundingClientRect(),panel=document.getElementById('mp-panel').getBoundingClientRect();
  const see=(lng,lat)=>{const p=m.project([lng,lat]);return p.x>4&&p.x<panel.left-cv.left-4&&p.y>4&&p.y<cv.height-4};
  return {w:b.w,e:b.e,span:b.e-b.w,west:see(-170,0),east:see(170,0),zoom:m.getZoom()};
})()`);
ok('a 340 degree box stays 340 degrees and both ends are on screen',wideFit&&wideFit.span===340&&wideFit.west&&wideFit.east,wideFit);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.box==null`,40000);
const freshCopies=await ev(`(()=>{const m=${P}.S.map,c=m.getCenter();return {copies:m.getRenderWorldCopies(),globe:${P}.S.globe===true,box:${P}.S.box,lng:c.lng,lat:c.lat,z:m.getZoom()}})()`);
ok('a fresh flat map leaves world copies off',freshCopies&&freshCopies.copies===false&&freshCopies.globe===false&&freshCopies.box==null,freshCopies);
await ev(`document.getElementById('mp-draw').click()`);
await idle();
const drawHome=await ev(`(()=>{const m=${P}.S.map,c=m.getCenter();return {copies:m.getRenderWorldCopies(),lng:c.lng,lat:c.lat,z:m.getZoom(),drawing:${P}.S.drawing}})()`);
ok('starting a draw away from the date line turns copies on without moving the camera',
  drawHome&&drawHome.copies===true&&drawHome.drawing===true&&freshCopies&&Math.abs(drawHome.lng-freshCopies.lng)<0.05&&Math.abs(drawHome.lat-freshCopies.lat)<0.05&&Math.abs(drawHome.z-freshCopies.z)<0.05,drawHome);
await ev(`document.getElementById('mp-draw').click()`);
await idle();
const drawCancel=await ev(`(()=>{const m=${P}.S.map,c=m.getCenter();return {copies:m.getRenderWorldCopies(),lng:c.lng,lat:c.lat,z:m.getZoom(),drawing:${P}.S.drawing}})()`);
ok('canceling that draw restores one world and the same camera',
  drawCancel&&drawCancel.copies===false&&drawCancel.drawing===false&&freshCopies&&Math.abs(drawCancel.lng-freshCopies.lng)<0.05&&Math.abs(drawCancel.lat-freshCopies.lat)<0.05&&Math.abs(drawCancel.z-freshCopies.z)<0.05,drawCancel);
await ev(`(()=>{
  const m=${P}.S.map;
  if(m.getLayer('copy-probe'))m.removeLayer('copy-probe');
  if(m.getSource('copy-probe'))m.removeSource('copy-probe');
  m.addSource('copy-probe',{type:'geojson',data:{type:'FeatureCollection',features:[{type:'Feature',properties:{probe:1},geometry:{type:'Point',coordinates:[186,20]}}]}});
  m.addLayer({id:'copy-probe',type:'circle',source:'copy-probe',paint:{'circle-radius':14,'circle-color':'#ff00aa'}});
  m.jumpTo({center:[180,20],zoom:2});
})()`);
await idle();
const hiddenCopy=await ev(`(()=>{
  const m=${P}.S.map;
  const at=m.project([186,20]);
  const hits=m.queryRenderedFeatures([at.x,at.y],{layers:['copy-probe']}).length;
  const back=m.unproject([at.x,at.y]);
  const cw=m.getCanvas().clientWidth,ch=m.getCanvas().clientHeight;
  return {copies:m.getRenderWorldCopies(),hits,lng:back.lng,onScreen:at.x>8&&at.x<cw-8&&at.y>8&&at.y<ch-8,z:m.getZoom()};
})()`);
ok('before the first date-line drag, longitude 186 is past the canvas and the next world is not painted',
  hiddenCopy&&hiddenCopy.copies===false&&hiddenCopy.hits===0&&hiddenCopy.onScreen===false&&Math.abs(hiddenCopy.lng-186)<1.5&&Math.abs(hiddenCopy.z-2)<0.05,hiddenCopy);
await ev(`document.getElementById('mp-draw').click()`);
await idle();
const shownCopy=await ev(`(()=>{
  const m=${P}.S.map;
  const at=m.project([186,20]);
  const left=m.project([176,20]);
  const hits=m.queryRenderedFeatures([at.x,at.y],{layers:['copy-probe']}).length;
  const u1=m.unproject([left.x,left.y]),u2=m.unproject([at.x,at.y]);
  const cw=m.getCanvas().clientWidth,ch=m.getCanvas().clientHeight;
  const c=m.getCenter();
  return {copies:m.getRenderWorldCopies(),hits,u1:u1.lng,u2:u2.lng,onScreen:at.x>8&&at.x<cw-8&&at.y>8&&at.y<ch-8,drawing:${P}.S.drawing,cx:c.lng,z:m.getZoom()};
})()`);
ok('starting that draw paints the world copy past 180 on the canvas',
  shownCopy&&shownCopy.copies===true&&shownCopy.hits>0&&shownCopy.onScreen===true&&shownCopy.drawing===true&&Math.abs(shownCopy.u1-176)<1.5&&Math.abs(shownCopy.u2-186)<1.5&&Math.abs(shownCopy.z-2)<0.05,shownCopy);
await ev(`(()=>{const m=${P}.S.map;if(m.getLayer('copy-probe'))m.removeLayer('copy-probe');if(m.getSource('copy-probe'))m.removeSource('copy-probe');})()`);
const firstBox=await dragLng(176,22,186,18);
ok('the first drag across 180 still saves a West 176 East -174 box',
  firstBox&&firstBox.w>174&&firstBox.w<178&&firstBox.e<-172&&firstBox.e>-176&&firstBox.w>firstBox.e&&firstBox.fw===firstBox.tw&&firstBox.fe===firstBox.te,firstBox);
await viewport(390,844,true);
await nav('map.html?box=-98,18,-80,31',800);
await waitFor(`${P}&&!${P}.S.yearBusy&&${P}.S.box&&!document.getElementById('mp-panel').hidden`,40000);
await idle();await sleep(500);
await shot('box_gulf_2024_phone.png',false);
await viewport(375,812,true);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy`,30000);
await ev(`document.getElementById('mp-tools-toggle').click()`);await sleep(200);
await ev(`document.getElementById('mp-latlon').click()`);await sleep(100);
const phoneFields=await ev(`(()=>{
  const toolsEl=document.getElementById('mp-tools');
  const bodyEl=document.getElementById('mp-tools-body');
  const nEl=document.getElementById('mp-box-n');
  const tools=toolsEl.getBoundingClientRect();
  const body=bodyEl.getBoundingClientRect();
  const n=nEl.getBoundingClientRect();
  const open=document.getElementById('mp-tools-toggle').getAttribute('aria-expanded')==='true';
  const inside=n.width>8&&n.left>=tools.left-1&&n.right<=tools.right+1&&n.top>=tools.top-1&&n.bottom<=tools.bottom+1&&n.top>=body.top-1;
  return {open,inside,display:getComputedStyle(bodyEl).display,nw:Math.round(n.width),tw:Math.round(tools.width)};
})()`);
ok('at 375 px the box fields sit inside Map tools',phoneFields&&phoneFields.open&&phoneFields.inside&&phoneFields.display!=='none',phoneFields);
await setFields('40','36','-72','-76');await submitBox();
await waitFor(`!document.getElementById('mp-panel').hidden&&/cruises? in this area/.test(document.getElementById('mp-panel-title').textContent||'')`,20000);
ok('at 375 px the result panel opens',await ev(`!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel').classList.contains('mp-min-open')&&document.getElementById('mp-panel-min').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-panel-min').getAttribute('aria-label')==='Minimize details panel'`));
await shot('area_results_open.png',false);
await ev(`document.getElementById('mp-panel-min').click()`);await sleep(200);
ok('at 375 px the result panel minimizes to its header',await ev(`document.getElementById('mp-panel').hidden===false&&!document.getElementById('mp-panel').classList.contains('mp-min-open')&&getComputedStyle(document.getElementById('mp-panel-body')).display==='none'&&document.getElementById('mp-panel-min').getAttribute('aria-expanded')==='false'&&document.getElementById('mp-panel-min').getAttribute('aria-label')==='Expand details panel'&&/cruises? in this area/.test(document.getElementById('mp-panel-title').textContent||'')`));
await shot('area_results_min.png',false);
await setFields('42','30','-70','-80');await submitBox();await sleep(250);
ok('a coordinate submit expands a minimized results sheet',await ev(`document.getElementById('mp-panel').hidden===false&&document.getElementById('mp-panel').classList.contains('mp-min-open')&&document.getElementById('mp-panel-min').getAttribute('aria-expanded')==='true'&&document.getElementById('mp-panel-min').getAttribute('aria-label')==='Minimize details panel'&&${P}.S.box&&${P}.S.box.w===-80&&${P}.S.box.e===-70`));
await ev(`document.getElementById('mp-panel-min').click()`);await sleep(150);
ok('a background refresh keeps a minimized results sheet minimized',await ev(`(()=>{${P}.showBoxPanel(true);const p=document.getElementById('mp-panel');const b=document.getElementById('mp-panel-min');return p.hidden===false&&!p.classList.contains('mp-min-open')&&getComputedStyle(document.getElementById('mp-panel-body')).display==='none'&&b.getAttribute('aria-expanded')==='false'&&b.getAttribute('aria-label')==='Expand details panel'&&${P}.S.box.w===-80})()`));
ok('a box update without userSearch stays minimized',await ev(`(()=>{${P}.setCruiseBox({w:-76,s:36,e:-72,n:40},{refit:false,panel:true,history:'skip'});const p=document.getElementById('mp-panel');const b=document.getElementById('mp-panel-min');return p.hidden===false&&!p.classList.contains('mp-min-open')&&b.getAttribute('aria-expanded')==='false'&&${P}.S.box.w===-76})()`));
await ev(`document.getElementById('mp-panel-min').click()`);await sleep(150);
ok('at 375 px the result panel expands again',await ev(`document.getElementById('mp-panel').classList.contains('mp-min-open')&&getComputedStyle(document.getElementById('mp-panel-body')).display!=='none'`));
await viewport(1440,900,false);await sleep(250);
await ev(`window.scrollTo(0,0);${P}.fitFrame()`);await sleep(200);
await ev(`document.getElementById('mp-panel-min').click()`);await sleep(200);
const deskMin=await ev(`(()=>{
  const head=document.querySelector('#mp-panel .mp-panel-head');
  const title=document.getElementById('mp-panel-title');
  const tools=document.getElementById('mp-tools');
  const year=document.getElementById('map-year');
  const R=el=>{const r=el.getBoundingClientRect();return {t:r.top,b:r.bottom,l:r.left,r:r.right,h:r.height,w:r.width}};
  const hit=(a,b)=>a&&b&&a.h>2&&b.h>2&&!(a.r<b.l+1||a.l>b.r-1||a.b<b.t+1||a.t>b.b-1);
  const hr=head.getBoundingClientRect();
  const pts=[[hr.left+6,hr.top+6],[hr.right-6,hr.top+6],[hr.left+6,hr.bottom-6],[hr.right-6,hr.bottom-6],[(hr.left+hr.right)/2,(hr.top+hr.bottom)/2]];
  const covered=pts.filter(([x,y])=>{const el=document.elementFromPoint(x,y);return !(el&&head.contains(el))});
  return {title:title.textContent,open:document.getElementById('mp-panel').classList.contains('mp-min-open'),hidden:document.getElementById('mp-panel').hidden,hitTools:hit(R(head),R(tools)),hitYear:hit(R(head),R(year)),above:hr.bottom<=tools.getBoundingClientRect().top+1,covered:covered.length,full:title.scrollHeight<=title.clientHeight+2&&title.scrollWidth<=title.clientWidth+2};
})()`);
ok('at 1440 px the minimized results header is clear of the tool buttons',deskMin&&deskMin.hidden===false&&deskMin.open===false&&/cruises? in this area/.test(deskMin.title||'')&&deskMin.hitTools===false&&deskMin.hitYear===false&&deskMin.above===true&&deskMin.covered===0&&deskMin.full===true,deskMin);
await shot('area_results_desktop_min.png',false);
await key('Escape','Escape');await sleep(200);
ok('Escape still dismisses the result panel',await ev(`document.getElementById('mp-panel').hidden===true`));
await nav('map_prototype.html?ship=MV-0423#kept',400);
let landed=null;
for(let i=0;i<30;i++){
  landed=await ev(`({path:location.pathname,search:location.search,hash:location.hash})`);
  if(landed&&String(landed.path||'').endsWith('/map.html')&&/ship=MV-0423/.test(landed.search||'')&&landed.hash==='#kept')break;
  await sleep(200);
}
ok('map_prototype.html redirects to /map.html and keeps the query string and hash',
  landed&&String(landed.path||'').endsWith('/map.html')&&/ship=MV-0423/.test(landed.search||'')&&landed.hash==='#kept',landed);
await nav('map_classic.html',2500);
const classicView=await ev(`({h1:(document.querySelector('h1')||{}).textContent||'',trk:!!document.getElementById('trk-on'),robots:(document.querySelector('meta[name="robots"]')||{}).content||'',canon:(document.querySelector('link[rel="canonical"]')||{}).getAttribute('href')||''})`);
ok('map_classic.html loads the previous map and is noindex',
  classicView&&/Ship map \(previous version\)/.test(classicView.h1)&&classicView.trk===true&&classicView.robots==='noindex'&&classicView.canon==='https://researchvessels.org/map.html',classicView);
/* Shared year and box: pushState for year steps and for applying or clearing a box, popstate restores both, and typed precision survives the URL. */
await viewport(1366,900,false);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
const yearKeys=s=>ev(`(()=>{const q=new URLSearchParams(location.search);return {year:${P}.S.year,param:q.get('year'),keys:[...q.keys()],len:history.length,panel:${P}.S.panelKind,hidden:document.getElementById('mp-panel').hidden,search:location.search}})()`);
const y0=await yearKeys();
ok('the open year is written as ?year=2026',y0&&y0.year==='2026'&&y0.param==='2026'&&y0.keys.every(k=>['year','box','ship','vessel','layer','tracks','uncrewed','day'].includes(k)),y0);
await click('map-year-prev');
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&new URLSearchParams(location.search).get('year')==='2025'`,30000);
const y1=await yearKeys();
ok('Previous year pushes ?year=2025',y1&&y1.year==='2025'&&y1.param==='2025'&&(y1.len===y0.len+1||(y0.len>=50&&y1.len>=y0.len)),y1);
await ev('history.back()');
await waitFor(`${P}.S.year==='2026'&&!${P}.S.yearBusy&&new URLSearchParams(location.search).get('year')==='2026'`,30000);
const yBack=await yearKeys();
ok('Back restores the previous year',yBack&&yBack.year==='2026'&&yBack.param==='2026',yBack);
await ev('history.forward()');
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&new URLSearchParams(location.search).get('year')==='2025'`,30000);
ok('Forward returns to the later year',await ev(`${P}.S.year==='2025'&&new URLSearchParams(location.search).get('year')==='2025'`));
/* Apply the box at the end of the history stack. A push from an earlier entry replaces the forward entry, so history.length would not grow. */
const lenTip=await ev('history.length');
const precise='-110.2716,-23.69455,-110.2116,-23.63455';
await setFields('-23.63455','-23.69455','-110.2116','-110.2716');
await submitBox();
await waitFor(`!document.getElementById('mp-panel').hidden&&${P}.S.panelKind==='box'&&location.search.indexOf(${JSON.stringify(precise)})>=0&&new URLSearchParams(location.search).get('year')==='2025'`,20000);
const prec=await ev(`(()=>{const q=new URLSearchParams(location.search);return {search:location.search,year:q.get('year'),w:document.getElementById('mp-box-w').value,s:document.getElementById('mp-box-s').value,e:document.getElementById('mp-box-e').value,n:document.getElementById('mp-box-n').value,kind:${P}.S.panelKind,len:history.length}})()`);
ok('a typed box keeps 5 and 4 decimal places in the URL and the fields',prec&&prec.year==='2025'&&prec.search.includes('box='+precise)&&!/box=[^&]*-23\.6945(?:&|,|$)/.test(prec.search.replace(precise,''))&&prec.w==='-110.2716'&&prec.s==='-23.69455'&&prec.e==='-110.2116'&&prec.n==='-23.63455'&&prec.kind==='box'&&(prec.len===lenTip+1||(lenTip>=50&&prec.len>=lenTip)),prec);
await ev('history.back()');
await waitFor(`${P}.S.box==null&&document.getElementById('mp-panel').hidden&&new URLSearchParams(location.search).get('year')==='2025'&&!new URLSearchParams(location.search).has('box')`,20000);
ok('Back clears the box and closes the area panel',await ev(`${P}.S.box==null&&${P}.S.panelKind!=='box'&&document.getElementById('mp-panel').hidden===true`));
await ev('history.forward()');
await waitFor(`${P}.S.box&&!document.getElementById('mp-panel').hidden&&${P}.S.panelKind==='box'&&document.getElementById('mp-box-s').value==='-23.69455'`,20000);
ok('Forward restores the box, the fields, and the area panel',await ev(`document.getElementById('mp-box-w').value==='-110.2716'&&document.getElementById('mp-box-s').value==='-23.69455'&&${P}.S.panelKind==='box'&&!document.getElementById('mp-panel').hidden`));
const lenBoxed=await ev('history.length');
await click('mp-box-clear');
await waitFor(`${P}.S.box==null&&!new URLSearchParams(location.search).has('box')&&new URLSearchParams(location.search).get('year')==='2025'`,10000);
const cleared=await yearKeys();
ok('Clear pushes a year link with the box removed',cleared&&cleared.param==='2025'&&!new URLSearchParams(cleared.search).has('box')&&(cleared.len===lenBoxed+1||(lenBoxed>=50&&cleared.len>=lenBoxed))&&cleared.hidden===true,cleared);
await ev('history.back()');
await waitFor(`${P}.S.panelKind==='box'&&!document.getElementById('mp-panel').hidden&&location.search.indexOf(${JSON.stringify(precise)})>=0`,20000);
ok('Back after Clear restores the area panel from history state, not the heading',await ev(`${P}.S.panelKind==='box'&&!document.getElementById('mp-panel').hidden&&document.getElementById('mp-box-s').value==='-23.69455'`));
const ship=await ev(`(()=>{const rows=${P}.S.rows||[];const o=rows.find(r=>r&&r.n)||rows[0];return o?{i:o.i,n:o.n}:null})()`);
ok('a ship record is available for the panel test',!!(ship&&ship.n),ship);
await ev(`${P}.openShip(${ship?ship.i:0},{keepFocus:true})`);
await waitFor(`${P}.S.panelKind==='ship'&&/Registry status/.test(document.getElementById('mp-panel-body').textContent||'')`,10000);
await ev(`document.getElementById('mp-panel-title').textContent='12 cruise tracks in this area'`);
await ev(`${P}.goYear('2024')`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy`,30000);
const spoof=await ev(`({kind:${P}.S.panelKind,body:document.getElementById('mp-panel-body').textContent||'',title:document.getElementById('mp-panel-title').textContent||'',year:new URLSearchParams(location.search).get('year'),box:new URLSearchParams(location.search).get('box')})`);
ok('a spoofed cruise-track heading does not replace the ship panel when the year changes',spoof&&spoof.kind==='ship'&&/Registry status/.test(spoof.body)&&spoof.year==='2024'&&spoof.box===precise,spoof);
await nav('map.html?year=2024&box='+precise,800);
await waitFor(`${P}&&!${P}.S.yearBusy&&${P}.S.box&&!document.getElementById('mp-panel').hidden&&${P}.S.panelKind==='box'&&document.getElementById('mp-box-s').value==='-23.69455'`,40000);
const roundTrip=await ev(`({search:location.search,w:document.getElementById('mp-box-w').value,s:document.getElementById('mp-box-s').value,e:document.getElementById('mp-box-e').value,n:document.getElementById('mp-box-n').value,kind:${P}.S.panelKind,hidden:document.getElementById('mp-panel').hidden})`);
ok('a shared precise box reopens the same year, fields, and area panel',roundTrip&&roundTrip.search.includes('box='+precise)&&roundTrip.search.includes('year=2024')&&roundTrip.w==='-110.2716'&&roundTrip.s==='-23.69455'&&roundTrip.e==='-110.2116'&&roundTrip.n==='-23.63455'&&roundTrip.kind==='box'&&roundTrip.hidden===false,roundTrip);
await nav('map.html?box=-1.1234567,0,2,1',800);
await waitFor(`${P}&&!${P}.S.yearBusy&&location.search.indexOf('box=-1.123457,0,2,1')>=0&&document.getElementById('mp-box-w')&&document.getElementById('mp-box-w').value==='-1.123457'`,40000);
const six=await ev(`({search:location.search,w:document.getElementById('mp-box-w').value,year:new URLSearchParams(location.search).get('year')})`);
ok('a 7th decimal place rounds to 6 in the URL and the field',six&&six.w==='-1.123457'&&six.search.includes('box=-1.123457,0,2,1')&&six.year==='2026',six);
/* Playback advances the shown day without rewriting the address bar until play pauses.
   Changing year must save that shown day on the outgoing entry before the push. */
await nav('map.html?year=2024',800);
await waitFor(`${P}&&${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.daily`,40000);
await ev(`${P}.setDay(${P}.dayIndex('2024-06-15'))`);
await waitFor(`${P}.dayIso(${P}.S.day)==='2024-06-15'&&new URLSearchParams(location.search).get('day')==='2024-06-15'`,15000);
await ev(`(()=>{${P}.S.playing=true;return ${P}.setDay(${P}.dayIndex('2024-07-01'),{history:'skip'})})()`);
await waitFor(`${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('day')==='2024-06-15'&&${P}.S.playing===true`,15000);
await ev(`${P}.goYear('2025')`);
await waitFor(`${P}.S.year==='2025'&&${P}.dayIso(${P}.S.day)==='2025-01-01'&&new URLSearchParams(location.search).get('year')==='2025'&&new URLSearchParams(location.search).get('day')==='2025-01-01'`,30000);
ok('picking 2025 during playback opens 1 Jan 2025',await ev(`${P}.S.year==='2025'&&${P}.dayIso(${P}.S.day)==='2025-01-01'&&new URLSearchParams(location.search).get('day')==='2025-01-01'`));
await ev('history.back()');
await waitFor(`${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('year')==='2024'&&new URLSearchParams(location.search).get('day')==='2024-07-01'`,30000);
ok('Back after picking 2025 restores the July day playback had reached',await ev(`${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('day')==='2024-07-01'`));
await ev(`(()=>{${P}.S.playing=false;return ${P}.setDay(${P}.dayIndex('2024-06-15'))})()`);
await waitFor(`new URLSearchParams(location.search).get('day')==='2024-06-15'&&${P}.dayIso(${P}.S.day)==='2024-06-15'`,15000);
await ev(`(()=>{${P}.S.playing=true;return ${P}.setDay(${P}.dayIndex('2024-07-01'),{history:'skip'})})()`);
await waitFor(`${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('day')==='2024-06-15'`,15000);
await ev(`${P}.goAllYears()`);
await waitFor(`${P}.S.allYears&&${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('year')==='all'&&new URLSearchParams(location.search).get('day')==='2024-07-01'`,30000);
ok('All years during playback keeps 1 Jul 2024',await ev(`${P}.S.allYears&&${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('year')==='all'&&new URLSearchParams(location.search).get('day')==='2024-07-01'`));
await ev('history.back()');
await waitFor(`!${P}.S.allYears&&${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('year')==='2024'&&new URLSearchParams(location.search).get('day')==='2024-07-01'`,30000);
ok('Back after All years restores the July day playback had reached',await ev(`!${P}.S.allYears&&${P}.S.year==='2024'&&${P}.dayIso(${P}.S.day)==='2024-07-01'&&new URLSearchParams(location.search).get('day')==='2024-07-01'`));
/* Daily file is held, so Forward onto a day entry and Back both finish before setDay can run. */
await armDailyHold();
await nav('map.html?year=2024',800);
const dailyHeld=await waitFor(`${P}&&${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.sources.index.state==='ready'&&!${P}.S.daily&&${P}.S.day<0&&!new URLSearchParams(location.search).has('day')`,40000);
ok('latest positions stays up while the daily file is held',!!dailyHeld,dailyHeld||await ev(`${P}?{year:${P}.S.year,busy:${P}.S.yearBusy,index:${P}.S.sources.index.state,daily:!!${P}.S.daily,day:${P}.S.day,search:location.search,held:${heldDaily.length}}:null`));
await ev(`history.pushState({rvMap:{panel:''}},'','map.html?year=2024&day=2024-06-15')`);
await ev('history.back()');
await waitFor(`${P}&&${P}.S.day<0&&!new URLSearchParams(location.search).has('day')&&!${P}.S.daily`,15000);
await ev('history.forward()');
const dayPending=await waitFor(`new URLSearchParams(location.search).get('year')==='2024'&&new URLSearchParams(location.search).get('day')==='2024-06-15'&&${P}&&${P}.S.day<0&&!${P}.S.daily&&!${P}.S.playing`,15000);
ok('Forward to 15 Jun 2024 waits while the daily file is held',!!dayPending,dayPending||await ev(`({search:location.search,day:${P}&&${P}.S.day,daily:${P}&&!!${P}.S.daily})`));
const holdWait=Date.now();
while(heldDaily.length<1&&Date.now()-holdWait<5000)await sleep(100);
ok('the daily request is still paused on that day entry',heldDaily.length>0,heldDaily.length);
await ev('history.back()');
const backLatest=await waitFor(`${P}&&${P}.S.year==='2024'&&${P}.S.day<0&&!${P}.S.daily&&!new URLSearchParams(location.search).has('day')`,15000);
ok('Back before the daily file returns leaves latest positions',!!backLatest,backLatest||await ev(`({search:location.search,day:${P}&&${P}.S.day,year:${P}&&${P}.S.year})`));
await releaseDailyHold();
await waitFor(`${P}&&!!${P}.S.daily`,20000);
await sleep(600);
ok('a stale day restore does not apply after Back',await ev(`${P}.S.day<0&&!${P}.S.playing&&!new URLSearchParams(location.search).has('day')&&new URLSearchParams(location.search).get('year')==='2024'&&document.getElementById('pb-label').textContent==='Latest positions'`));
await ev('history.forward()');
await waitFor(`${P}&&${P}.dayIso(${P}.S.day)==='2024-06-15'&&new URLSearchParams(location.search).get('day')==='2024-06-15'&&new URLSearchParams(location.search).get('year')==='2024'`,20000);
ok('Forward opens 15 Jun 2024 once the daily file has loaded',await ev(`${P}.dayIso(${P}.S.day)==='2024-06-15'&&new URLSearchParams(location.search).get('day')==='2024-06-15'&&document.getElementById('pb-date').value==='2024-06-15'`));
/* Grouped-marker list, then a year step, then an area box. Back lands on the list entry.
   The list cannot be rebuilt, so the area panel must close instead of staying up over an empty box.
   Phone layouts earlier in this file leave a narrow viewport, so this sequence starts from the desktop frame. */
await viewport(1366,900,false);
await nav('map.html',800);
await waitFor(`${P}&&${P}.S.year==='2026'&&!${P}.S.yearBusy&&${P}.S.map&&${P}.S.map.getLayer('cl')&&${P}.S.rows&&${P}.S.rows.length>100`,40000);
await showPositions();
const grouped=await ev(`(async()=>{
  const m=${P}.S.map,src=m.getSource('ships');
  await new Promise(r=>{let done=false;const fin=()=>{if(done)return;done=true;r()};m.once('idle',fin);m.jumpTo({center:[-40,25],zoom:3});setTimeout(fin,1500)});
  const fs=m.queryRenderedFeatures({layers:['cl']});
  const seen=new Set();
  const sticky=[];
  for(const f of fs){
    const id=f.properties.cluster_id;
    if(id==null||seen.has(id))continue;
    seen.add(id);
    let z=0;
    try{z=await src.getClusterExpansionZoom(id)}catch(e){continue}
    if(z>11.5)sticky.push({n:f.properties.point_count,lon:f.geometry.coordinates[0],lat:f.geometry.coordinates[1],z});
    if(sticky.length>=1)break;
  }
  return {clusters:fs.length,sticky};
})()`);
ok('a grouped marker is on the map for the Back test',!!(grouped&&grouped.sticky&&grouped.sticky.length),grouped);
const spot=grouped&&grouped.sticky&&grouped.sticky[0];
let aim=null;
if(spot){
  aim=await ev(`(async()=>{
    const m=${P}.S.map;
    await new Promise(r=>{let done=false;const fin=()=>{if(done)return;done=true;r()};m.once('idle',fin);m.jumpTo({center:[${spot.lon},${spot.lat}],zoom:11});setTimeout(fin,1500)});
    const hits=m.queryRenderedFeatures({layers:['cl']});
    let chosen=null;
    for(const h of hits){
      const pt=m.project(h.geometry.coordinates);
      const under=m.queryRenderedFeatures([pt.x,pt.y]).slice(0,4).map(u=>u.layer.id);
      if(!under.includes('cl'))continue;
      const rect=m.getCanvas().getBoundingClientRect();
      chosen={n:h.properties.point_count,x:rect.left+pt.x,y:rect.top+pt.y,under};
      if(under[0]==='cl'||under[0]==='cl-n')break;
    }
    return {hits:hits.length,zoom:m.getZoom(),chosen};
  })()`);
  if(aim&&aim.chosen){await mouse('mousePressed',aim.chosen.x,aim.chosen.y);await mouse('mouseReleased',aim.chosen.x,aim.chosen.y)}
}
const listed=await waitFor(`!document.getElementById('mp-panel').hidden&&${P}.S.panelKind==='list'&&!!document.querySelector('#mp-panel-body .mp-list')`,8000);
ok('the grouped marker opens the ship list',!!listed,aim||grouped);
if(listed){
  await click('map-year-prev');
  await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&new URLSearchParams(location.search).get('year')==='2025'&&${P}.S.panelKind==='list'&&history.state&&history.state.rvMap&&history.state.rvMap.panel==='list'`,30000);
  const stepped=await ev(`({year:${P}.S.year,kind:${P}.S.panelKind,panel:history.state&&history.state.rvMap&&history.state.rvMap.panel,list:!!document.querySelector('#mp-panel-body .mp-list')})`);
  ok('changing year stores the open ship list on that history entry',stepped&&stepped.year==='2025'&&stepped.kind==='list'&&stepped.panel==='list'&&stepped.list===true,stepped);
  await setFields('40','36','-72','-76');await submitBox();
  await waitFor(`${P}.S.panelKind==='box'&&!document.getElementById('mp-panel').hidden&&location.search.indexOf('box=-76,36,-72,40')>=0`,20000);
  ok('the area box replaces the ship list',await ev(`${P}.S.panelKind==='box'&&!document.getElementById('mp-panel').hidden&&!document.querySelector('#mp-panel-body .mp-list')`));
  await ev('history.back()');
  await waitFor(`${P}.S.box==null&&document.getElementById('mp-panel').hidden&&!new URLSearchParams(location.search).has('box')&&new URLSearchParams(location.search).get('year')==='2025'&&${P}.S.panelKind!=='box'`,20000);
  const listBack=await ev(`({year:${P}.S.year,param:new URLSearchParams(location.search).get('year'),hidden:document.getElementById('mp-panel').hidden,kind:${P}.S.panelKind,box:${P}.S.box,hasBox:new URLSearchParams(location.search).has('box'),list:!!document.querySelector('#mp-panel-body .mp-list')})`);
  ok('Back from an area box closes the stale panel when history only knew a ship list was open',listBack&&listBack.year==='2025'&&listBack.param==='2025'&&listBack.hidden===true&&listBack.kind!=='box'&&listBack.box==null&&listBack.hasBox===false&&listBack.list===false,listBack);
}else{
  ok('changing year stores the open ship list on that history entry',false,aim||grouped);
  ok('the area box replaces the ship list',false,aim||grouped);
  ok('Back from an area box closes the stale panel when history only knew a ship list was open',false,aim||grouped);
}
await nav('map.html?bbox=-71.3,32.8,-55.8,41.9&year=2024',400);
land=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/bbox=/.test(u.search||'')&&/year=2024/.test(u.search||''));
ok('?bbox= still opens the previous map when a year is also set',!!land,land);

/* Failed and stale loads. Each source fails on its own, a retry clears that message, and a slow year cannot overwrite a newer one. */
await viewport(1366,900,false);
await nav('map.html?year=2024',800);
await waitFor(`${P}&&${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length>0&&${P}.S.aisFC&&${P}.S.aisFC.features.length>0`,40000);
await ev(`(()=>{
  if(!window.__rvGateOrig)window.__rvGateOrig=window.fetch.bind(window);
  window.__rvGate=window.__rvGate||{};
  window.__rvRelease=function(key,mode){
    const g=window.__rvGate[key];if(!g)return 0;
    g.mode=mode==='fail'?'fail':'pass';
    const waiters=g.waiters||[];g.waiters=[];
    waiters.forEach(fn=>fn());
    return waiters.length;
  };
  window.fetch=function(input,init){
    const url=typeof input==='string'?input:(input&&input.url)||'';
    const keys=Object.keys(window.__rvGate);
    for(let i=0;i<keys.length;i++){
      const key=keys[i],g=window.__rvGate[key];
      if(!g||url.indexOf(key)<0)continue;
      if(g.mode==='block')return Promise.resolve(new Response('no',{status:g.status||404,headers:{'Content-Type':'text/plain'}}));
      if(g.mode==='bad')return Promise.resolve(new Response('not-json',{status:200,headers:{'Content-Type':'text/plain'}}));
      if(g.mode==='hold')return new Promise((resolve,reject)=>{
        (g.waiters=g.waiters||[]).push(()=>{
          const finish=()=>{g.done=(g.done||0)+1};
          if(g.mode==='fail'){finish();resolve(new Response('no',{status:404,headers:{'Content-Type':'text/plain'}}));return}
          Promise.resolve(window.__rvGateOrig(input,init)).then(res=>{finish();resolve(res)},err=>{finish();reject(err)});
        });
      });
    }
    return window.__rvGateOrig(input,init);
  };
  return true;
})()`);
const gate=(key,mode)=>ev(`window.__rvGate[${JSON.stringify(key)}]={mode:${JSON.stringify(mode)},status:404,waiters:[]}`);
const release=(key,mode)=>ev(`window.__rvRelease(${JSON.stringify(key)},${JSON.stringify(mode)})`);
const disc=()=>ev(`(()=>{
  const X=${P},st=document.getElementById('mp-layer-status'),note=document.getElementById('ly-ais-note'),box=document.getElementById('mp-box-msg');
  const r=X.formatDiscovery();
  return {
    status:st?st.textContent:'',note:note&&!note.hidden?note.textContent:'',box:box?box.textContent:'',
    year:X.S.year,busy:X.S.yearBusy,all:X.S.allYears,
    trk:(X.S.trkFC&&X.S.trkFC.features.length)||0,recs:(X.S.trkRecs||[]).length,
    lines:X.S.sources.lines.state,ais:X.S.sources.ais.state,yearSt:X.S.sources.year.state,index:X.S.sources.index.state,
    missing:(X.S.sources.year.missingYears||[]).slice(),
    text:r.text,incomplete:!!r.incomplete,retry:(r.retry||[]).slice(),
    aisN:(X.S.aisFC&&X.S.aisFC.features.length)||0,lineN:(X.S.tracksFC&&X.S.tracksFC.features.length)||0,
    retryBtn:!!document.getElementById('mp-retry-year')||!!document.getElementById('mp-retry-lines')||!!document.getElementById('mp-retry-ais')||!!document.getElementById('mp-retry-index'),
    yearBtn:!!document.getElementById('mp-retry-year'),
    linesBtn:!!document.getElementById('mp-retry-lines'),
    aisBtn:!!document.getElementById('mp-retry-ais'),
    indexBtn:!!document.getElementById('mp-retry-index'),
    exportBtn:(document.getElementById('mp-src-export')||{}).textContent||''
  };
})()`);
const yHold=await ev(`${P}.S.years.indexOf('2018')>=0?'2018':${P}.S.years[0]`);
const prevCount=await ev(`${P}.S.trkFC.features.length`);
await gate('data/tracks/years/'+yHold+'.js','hold');
await ev(`(${P}.forgetYear(${JSON.stringify(yHold)}), ${P}.goYear(${JSON.stringify(yHold)},{history:'skip'}), true)`);
let loading=null;
{
  const t0=Date.now();
  while(Date.now()-t0<15000){
    loading=await disc();
    if(loading&&loading.status==='Loading '+yHold+' cruise tracks...'&&loading.recs===0&&loading.busy)break;
    await sleep(100);
  }
}
ok('a held year file says it is loading and drops the previous count',!!(loading&&loading.status==='Loading '+yHold+' cruise tracks...'&&loading.recs===0&&loading.status.indexOf(prevCount.toLocaleString('en-US'))<0),loading);
await release('data/tracks/years/'+yHold+'.js','fail');
let yearFail=await waitFor(`!${P}.S.yearBusy&&${P}.S.sources.year.state==='failed'&&document.getElementById('mp-layer-status').textContent.indexOf(${JSON.stringify(yHold+' tracks unavailable')})>=0`,20000);
yearFail=await disc();
ok('a blocked year file names that year and offers Retry',!!(yearFail&&yearFail.status.indexOf(yHold+' tracks unavailable')>=0&&yearFail.status.indexOf('Retry')>=0&&yearFail.trk===0&&yearFail.yearBtn&&yearFail.incomplete&&yearFail.exportBtn==='Download list (incomplete)'),yearFail);
const csvFail=await ev(`(async()=>{try{let captured=null,name='';const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){name=this.download||''};try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}if(!captured)return {err:'no blob'};return {text:await captured.text(),name}}catch(e){return {err:String(e&&e.message||e)}}})()`);
const csvFailText=csvFail&&typeof csvFail.text==='string'?csvFail.text:'';
ok('an incomplete export starts with the column header and keeps the status on the page',csvFailText.split('\n')[0]===CSV_HEADER&&csvFailText.indexOf('Incomplete. ')!==0&&csvFailText.indexOf(yHold+' tracks unavailable')<0&&csvFail&&typeof csvFail.name==='string'&&csvFail.name.indexOf('-incomplete.csv')>=0&&yearFail&&yearFail.status.indexOf(yHold+' tracks unavailable')>=0,{name:csvFail&&csvFail.name,head:(csvFailText.split('\n')[0]||'').slice(0,120)});
await gate('data/tracks/years/'+yHold+'.js','pass');
await click('mp-retry-year');
const yearBack=await waitFor(`!${P}.S.yearBusy&&${P}.S.year===${JSON.stringify(yHold)}&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&document.getElementById('mp-layer-status').textContent.indexOf('unavailable')<0`,30000);
ok('retrying the year file clears the failure',!!yearBack,await disc());
await gate('data/tracks/years/'+yHold+'.js','bad');
await ev(`(${P}.forgetYear(${JSON.stringify(yHold)}), ${P}.goYear(${JSON.stringify(yHold)},{history:'skip'}), true)`);
const malformed=await waitFor(`!${P}.S.yearBusy&&${P}.S.sources.year.state==='failed'&&document.getElementById('mp-layer-status').textContent.indexOf('unavailable')>=0`,20000);
ok('a malformed year file is a failure, not an empty result',!!malformed,await disc());
await gate('data/tracks/years/'+yHold+'.js','pass');
await ev(`(${P}.retrySource('year'), true)`);
await waitFor(`!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,30000);

await ev(`${P}.goYear('2024',{history:'skip'})`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.trkFC.features.length>0`,30000);
const csv2024=await ev(`(async()=>{try{let captured=null;const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}if(!captured)return {err:'no blob'};const text=await captured.text();const lines=text.split('\\n');const want=['AE2428','AE2429','EX2401'];const named={};for(const rec of (${P}.S.trkRecs||[])){if(want.indexOf(rec.id)<0)continue;named[rec.id]={v:rec.v,src:rec.src,chief:rec.chief||'',route:rec.route||'',ctype:rec.ctype||'',license:rec.license||'',inFile:lines.indexOf(${P}.csvLine(rec))>=0}}return {head:lines[0],rows:lines.filter(Boolean).length-1,recs:(${P}.S.trkRecs||[]).length,named,preamble:text.indexOf('Incomplete. ')===0,stated:text.indexOf('no stated licence')>=0}}catch(e){return {err:String(e&&e.message||e)}}})()`);
const row2024=id=>csv2024&&csv2024.named&&csv2024.named[id];
ok('the 2024 CSV starts with the header and one row per loaded cruise',!!(csv2024&&csv2024.head===CSV_HEADER&&csv2024.preamble===false&&csv2024.rows===csv2024.recs&&csv2024.recs>0),csv2024&&{head:csv2024.head,rows:csv2024.rows,recs:csv2024.recs,err:csv2024.err});
ok('chief scientist, route, type, and license come from the cruise record',!!(row2024('AE2428')&&row2024('AE2428').inFile&&row2024('AE2428').v==='MV-0110'&&row2024('AE2428').src==='r2r'&&row2024('AE2428').chief==='Bates, Nicholas'&&row2024('AE2428').route==="St. George's \u2192 St. George's"&&row2024('AE2428').ctype==='op_science'&&row2024('AE2428').license==='CC0'&&row2024('AE2429')&&row2024('AE2429').inFile&&row2024('AE2429').chief===''&&row2024('AE2429').route==="St. George's \u2192 Jacksonville"&&row2024('AE2429').ctype==='transit'&&row2024('AE2429').license==='CC0'&&row2024('AE2429').chief!=='not listed'&&row2024('EX2401')&&row2024('EX2401').inFile&&row2024('EX2401').src==='ncei'&&row2024('EX2401').chief===''&&row2024('EX2401').route==="San Francisco, California to Honolulu, Hawai'i"&&row2024('EX2401').ctype==='Shakedown / trials'&&row2024('EX2401').license==='public domain'&&csv2024.stated===false),csv2024&&csv2024.named);
await gate('data/cruise_lines.json','hold');
await ev(`(()=>{${P}.S.cruiseP=null;${P}.S.cruiseAll=null;${P}.S.cruiseRecs=[];${P}.goYear('2024',{history:'skip'});return true})()`);
const linesHeld=await waitFor(`${P}.S.sources.lines.state==='loading'&&${P}.S.sources.year.state==='ready'&&${P}.S.trkFC.features.length>0&&!${P}.S.yearBusy`,20000);
ok('cruise tracks publish while matched lines are still loading',!!linesHeld,await disc());
await release('data/cruise_lines.json','fail');
const linesFail=await waitFor(`${P}.S.sources.lines.state==='failed'&&document.getElementById('mp-layer-status').textContent.indexOf('Matched cruise lines unavailable')>=0&&${P}.S.trkFC.features.length>0`,20000);
const linesInfo=await disc();
ok('blocked matched lines stay labeled and the cruise tracks remain',!!(linesFail&&linesInfo.trk>0&&linesInfo.status.indexOf('Matched cruise lines unavailable')>=0&&linesInfo.retry.indexOf('lines')>=0&&linesInfo.linesBtn),linesInfo);
await gate('data/cruise_lines.json','pass');
await click('mp-retry-lines');
const linesBack=await waitFor(`${P}.S.sources.lines.state==='ready'&&${P}.S.tracksFC.features.length>0&&document.getElementById('mp-layer-status').textContent.indexOf('unavailable')<0`,30000);
ok('retrying matched lines clears that failure',!!linesBack,await disc());

await gate('data/ais_tracks/manifest.json','hold');
await ev(`(()=>{if(window.RV&&RV.aisgForget)RV.aisgForget();${P}.S.aisP=null;${P}.S.aisMeta=null;${P}.S.aisAll=null;${P}.goYear('2024',{history:'skip'});return true})()`);
const aisHeld=await waitFor(`${P}.S.sources.ais.state==='loading'&&${P}.S.sources.year.state==='ready'&&${P}.S.trkFC.features.length>0`,20000);
ok('cruise tracks publish while AIS is still loading',!!aisHeld,await disc());
await release('data/ais_tracks/manifest.json','fail');
const aisFail=await waitFor(`${P}.S.sources.ais.state==='failed'&&document.getElementById('ly-ais-note')&&!document.getElementById('ly-ais-note').hidden&&document.getElementById('ly-ais-note').textContent.indexOf('file list could not be loaded')>=0&&${P}.S.trkFC.features.length>0`,20000);
const aisInfo=await disc();
ok('a blocked AIS file list is reported beside AIS and the cruise tracks remain',!!(aisFail&&aisInfo.trk>0&&aisInfo.note.indexOf('AIS tracks unavailable')>=0&&aisInfo.note.indexOf('Retry')>=0&&aisInfo.aisBtn),aisInfo);
ok('a failed AIS load is not described as outside coverage',await ev(`(()=>{const chip=document.getElementById('mp-active-list').textContent||'';const status=document.getElementById('mp-layer-status').textContent||'';return ${P}.S.year==='2024'&&${P}.S.sources.ais.state==='failed'&&chip.indexOf('AIS failed to load')>=0&&chip.indexOf('outside coverage')<0&&chip.indexOf('AIS tracks')<0&&status.indexOf('AIS tracks unavailable')>=0&&status.indexOf('outside worldwide AIS coverage')<0})()`));
await gate('data/ais_tracks/manifest.json','pass');
await click('mp-retry-ais');
const aisBack=await waitFor(`${P}.S.sources.ais.state==='ready'&&${P}.S.aisFC.features.length>0&&(!document.getElementById('ly-ais-note')||document.getElementById('ly-ais-note').hidden||document.getElementById('ly-ais-note').textContent.indexOf('unavailable')<0)`,40000);
ok('retrying AIS clears the file-list failure',!!aisBack,await disc());

const vesselFile=await ev(`(async()=>{const r=await fetch('data/ais_tracks/manifest.json');const man=await r.json();const rel=man.by_vessel_id&&Object.values(man.by_vessel_id).find(v=>typeof v==='string'&&v.indexOf('tracks/')===0);return rel?('data/ais_tracks/'+rel):''})()`);
ok('a vessel file path is available to block',typeof vesselFile==='string'&&vesselFile.indexOf('data/ais_tracks/tracks/')===0,vesselFile);
await gate(vesselFile,'block');
await ev(`(()=>{if(window.RV&&RV.aisgForget)RV.aisgForget();${P}.retrySource('ais');return true})()`);
const vesselWait=await waitFor(`${P}.S.sources.ais.state==='partial'&&document.getElementById('ly-ais-note')&&document.getElementById('ly-ais-note').textContent.indexOf('AIS vessel file')>=0&&${P}.S.trkFC.features.length>0`,40000);
const vesselInfo=await disc();
ok('one blocked AIS vessel file is partial and the cruise tracks remain',!!(vesselWait&&vesselInfo.ais==='partial'&&/\d+ AIS vessel file/.test(vesselInfo.note)&&vesselInfo.note.indexOf('unavailable')>=0&&vesselInfo.trk>0),vesselInfo);
await gate(vesselFile,'pass');
await ev(`(${P}.retrySource('ais'), true)`);
const vesselBack=await waitFor(`${P}.S.sources.ais.state==='ready'&&${P}.S.aisFC.features.length>0&&(!document.getElementById('ly-ais-note')||document.getElementById('ly-ais-note').hidden||document.getElementById('ly-ais-note').textContent.indexOf('unavailable')<0)`,40000);
ok('retrying AIS after a vessel file failure clears that note',!!vesselBack,await disc());

await gate('data/tracks/year_index.js','block');
await ev(`(${P}.retrySource('index'), true)`);
const indexFail=await waitFor(`${P}.S.sources.index.state==='failed'&&document.getElementById('mp-layer-status').textContent.indexOf('Year index unavailable')>=0&&${P}.S.trkFC.features.length>0`,20000);
const indexInfo=await disc();
ok('a blocked year index is its own failure and previously loaded tracks stay',!!(indexFail&&indexInfo.status.indexOf('Year index unavailable')>=0&&indexInfo.status.indexOf('Retry')>=0&&indexInfo.trk>0&&indexInfo.indexBtn),indexInfo);
await gate('data/tracks/year_index.js','pass');
await click('mp-retry-index');
const indexBack=await waitFor(`${P}.S.sources.index.state==='ready'&&document.getElementById('mp-layer-status').textContent.indexOf('Year index unavailable')<0&&${P}.S.trkFC.features.length>0`,20000);
ok('retrying the year index clears that failure',!!indexBack,await disc());

const earlyYear=await ev(`${P}.S.years.find(y=>y<'2021')||''`);
await ev(`${P}.goYear(${JSON.stringify(earlyYear)},{history:'skip'})`);
const outside=await waitFor(`!${P}.S.yearBusy&&${P}.S.year===${JSON.stringify(earlyYear)}&&${P}.S.trkFC.features.length>0&&${P}.S.sources.ais.state==='outsideCoverage'`,30000);
const outsideInfo=await disc();
ok('a year outside AIS coverage keeps cruise tracks and says why AIS is absent',!!(outside&&outsideInfo.trk>0&&outsideInfo.note.indexOf('outside worldwide AIS coverage')>=0&&outsideInfo.aisN===0),outsideInfo);

await ev(`${P}.goYear('2024',{history:'skip'})`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.trkFC.features.length>0&&${P}.S.sources.ais.state==='ready'`,40000);
const emptyBox=await ev(`(()=>{
  const X=${P};
  const tries=[{w:10,s:20,e:12,n:22},{w:130,s:-25,e:135,n:-20},{w:70,s:40,e:75,n:45},{w:1,s:1,e:1.2,n:1.2}];
  for(const box of tries){if(!(X.S.trkFC.features||[]).some(f=>X.trackCrossesBox(f.geometry,box)))return box}
  return null;
})()`);
ok('an empty test box is available',!!emptyBox,emptyBox);
if(emptyBox){
  await ev(`${P}.setCruiseBox(${JSON.stringify(emptyBox)},{refit:false,panel:true,history:'skip'})`);
  const emptyInfo=await disc();
  const emptyDom=await ev(`(()=>{const body=document.getElementById('mp-panel-body');const link=body&&body.querySelector('a[href="guide.html#map"]');const wider=[...document.querySelectorAll('button')].some(b=>b.textContent==='Search a wider area');return {status:${JSON.stringify('x')},link:!!link,wider,text:body?body.textContent:''}})()`);
  ok('no matches say other cruises may have visited, and offer coverage and a wider search',!!(emptyInfo&&emptyInfo.status.indexOf('No matching tracks in the available records')>=0&&emptyInfo.status.indexOf('2024')>=0&&emptyInfo.status.indexOf('Other cruises may have visited this area')>=0&&emptyDom.link&&emptyDom.wider),{emptyInfo,emptyDom});
  await ev(`${P}.clearCruiseBox({history:'skip'})`);
}

await click('ly-tracks');
await click('ly-ais');
const noneInfo=await disc();
const resetBtn=await ev(`!!document.getElementById('mp-src-reset')&&document.getElementById('mp-src-reset').textContent==='Reset layers'`);
ok('turning off both discovery sources explains how to turn one on',!!(noneInfo&&noneInfo.status.indexOf('No discovery source is selected')>=0&&noneInfo.status.indexOf('Cruise tracks')>=0&&noneInfo.status.indexOf('Worldwide AIS')>=0&&resetBtn),noneInfo);
await click('mp-src-reset');
const resetBack=await waitFor(`${P}.S.tracks&&${P}.S.ais&&document.getElementById('ly-tracks').checked&&document.getElementById('ly-ais').checked&&${P}.S.trkFC.features.length>0&&document.getElementById('mp-layer-status').textContent.indexOf('No discovery source')<0`,30000);
ok('Reset layers turns cruise tracks and AIS back on',!!resetBack,await disc());

await ev(`${P}.clearCruiseBox({history:'skip'})`);
await gate('data/tracks/years/2024.js','hold');
await ev(`(${P}.forgetYear('2024'), ${P}.goYear('2024',{history:'skip'}), true)`);
await waitFor(`${P}.S.year==='2024'&&${P}.S.sources.year.state==='loading'&&${P}.S.trkRecs.length===0`,15000);
await ev(`${P}.goYear('2023',{history:'skip'})`);
const fast2023=await waitFor(`${P}.S.year==='2023'&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='ready'&&${P}.S.trkFC.features.length>0`,30000);
await ev(`${P}.setCruiseBox({w:-76,s:36,e:-72,n:40},{refit:false,panel:true,history:'skip'})`);
await sleep(300);
const snap=await ev(`(()=>{
  const X=${P};
  const ids=(X.S.trkRecs||[]).map(r=>r.v+'/'+r.id);
  const links=[...document.querySelectorAll('#mp-panel-body a')].map(a=>a.getAttribute('href')||'');
  const drawn=X.S.map.getSource('trk')._data.geojson.features.length;
  return {year:X.S.year,n:ids.length,ids:ids.slice(0,40),links,drawn,status:document.getElementById('mp-layer-status').textContent};
})()`);
await release('data/tracks/years/2024.js','pass');
await waitFor(`window.__rvGate['data/tracks/years/2024.js']&&window.__rvGate['data/tracks/years/2024.js'].done>=1`,20000);
await sleep(300);
const afterStale=await ev(`(()=>{
  const X=${P};
  const ids=(X.S.trkRecs||[]).map(r=>r.v+'/'+r.id);
  const links=[...document.querySelectorAll('#mp-panel-body a')].map(a=>a.getAttribute('href')||'');
  const drawn=X.S.map.getSource('trk')._data.geojson.features.length;
  return {year:X.S.year,n:ids.length,ids:ids.slice(0,40),links,drawn,status:document.getElementById('mp-layer-status').textContent,state:X.S.sources.year.state};
})()`);
ok('a delayed 2024 response does not replace the 2023 tracks or links',!!(fast2023&&snap&&afterStale&&afterStale.year==='2023'&&afterStale.state==='ready'&&afterStale.n===snap.n&&afterStale.n>0&&JSON.stringify(afterStale.ids)===JSON.stringify(snap.ids)&&JSON.stringify(afterStale.links)===JSON.stringify(snap.links)&&afterStale.drawn===snap.drawn&&afterStale.status.indexOf('2024')<0&&afterStale.status.indexOf('2023')>=0),{snap,afterStale});

await ev(`${P}.clearCruiseBox({history:'skip'})`);
const boxYear=await ev(`${P}.S.years.indexOf('2019')>=0?'2019':${P}.S.years[1]`);
await gate('data/tracks/years/'+boxYear+'.js','hold');
await ev(`(${P}.forgetYear(${JSON.stringify(boxYear)}), ${P}.setCruiseBox({w:-76,s:36,e:-72,n:40},{refit:false,panel:false,history:'skip'}), ${P}.goYear(${JSON.stringify(boxYear)},{history:'skip'}), true)`);
await waitFor(`${P}.S.year===${JSON.stringify(boxYear)}&&${P}.S.sources.year.state==='loading'`,15000);
await ev(`${P}.setCruiseBox({w:-10,s:0,e:-5,n:5},{refit:false,panel:false,history:'skip'})`);
await release('data/tracks/years/'+boxYear+'.js','pass');
const recomputed=await waitFor(`!${P}.S.yearBusy&&${P}.S.year===${JSON.stringify(boxYear)}&&${P}.S.sources.year.state==='ready'&&${P}.S.box&&${P}.S.box.w===-10`,30000);
const boxCheck=await ev(`(()=>{
  const X=${P},box=X.S.box,drawn=X.S.map.getSource('trk')._data.geojson.features,full=X.S.trkFC.features;
  const want=full.filter(f=>X.trackCrossesBox(f.geometry,box)).length;
  return {n:drawn.length,want,allHit:drawn.every(f=>X.trackCrossesBox(f.geometry,box)),w:box&&box.w,e:box&&box.e};
})()`);
ok('a box change while a year is loading is the box that gets drawn',!!(recomputed&&boxCheck&&boxCheck.w===-10&&boxCheck.e===-5&&boxCheck.n===boxCheck.want&&boxCheck.allHit),boxCheck);
await ev(`${P}.clearCruiseBox({history:'skip'})`);
await gate('data/tracks/years/2024.js','hold');
await ev(`(${P}.forgetYear('2024'), ${P}.goYear('2024',{history:'skip'}), true)`);
await waitFor(`${P}.S.year==='2024'&&${P}.S.sources.year.state==='loading'&&(${P}.S.trkRecs||[]).length===0`,15000);
await ev(`${P}.setCruiseBox({w:-76,s:36,e:-72,n:40},{refit:false,panel:true,history:'skip'})`);
const pendingBox=await ev(`(()=>{const r=${P}.S.boxResult;return {state:${P}.S.sources.year.state,ready:!!(r&&r.ready),counting:!!(r&&r.counting),rows:r&&r.rows?r.rows.length:-1,hits:(${P}.S.boxHits||[]).length}})()`);
ok('a box drawn while a single year is loading is not saved as a finished empty result',pendingBox&&pendingBox.state==='loading'&&pendingBox.ready===false&&pendingBox.counting===true&&pendingBox.rows===0&&pendingBox.hits===0,pendingBox);
await release('data/tracks/years/2024.js','pass');
const lateBox=await waitFor(`!${P}.S.yearBusy&&${P}.S.year==='2024'&&${P}.S.sources.year.state==='ready'&&${P}.S.box&&${P}.S.box.w===-76&&${P}.S.boxResult&&${P}.S.boxResult.ready&&!${P}.S.boxResult.counting&&(${P}.S.boxHits||[]).length>0`,30000);
await ev(`(()=>{const b=document.querySelector('#mp-panel-body [data-box-all]');if(b)b.click();return true})()`);
await sleep(100);
const lateMatch=await ev(`(async()=>{
  const X=${P};
  const hits=X.S.boxHits||[];
  const rows=X.S.boxResult&&X.S.boxResult.rows?X.S.boxResult.rows:[];
  const keys=new Set(hits.map(f=>{const k=f&&f.properties&&f.properties.k;const rec=X.S.trkRecs&&X.S.trkRecs[k];return rec?X.cruiseKey(rec):''}));
  const rowKeys=rows.map(r=>X.cruiseKey(r));
  const panel=[...document.querySelectorAll('#mp-panel-body tr[data-cruise]')].length;
  const title=(document.getElementById('mp-panel-title')||{}).textContent||'';
  const status=(document.getElementById('mp-layer-status')||{}).textContent||'';
  const drawn=X.S.map.getSource('trk')._data.geojson.features.length;
  let csv='';
  try{
    let captured=null;const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};
    const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};
    try{X.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}
    csv=captured?await captured.text():'';
  }catch(e){csv='THROW '+(e&&e.message||e)}
  const csvRows=csv.split('\\n').slice(1).filter(line=>line.length>0).length;
  return {hits:hits.length,rows:rows.length,keys:keys.size,rowKeys:rowKeys.length,sameKeys:rowKeys.length===keys.size&&rowKeys.every(k=>keys.has(k)),panel,csvRows,drawn,title,status:status.slice(0,180),empty:status.indexOf('No matching tracks')>=0};
})()`);
ok('a box drawn before the year pack arrives lists those tracks in the panel and the CSV',!!(lateBox&&lateMatch&&lateMatch.hits>0&&lateMatch.rows===lateMatch.keys&&lateMatch.sameKeys&&lateMatch.panel===lateMatch.rows&&lateMatch.csvRows===lateMatch.rows&&lateMatch.drawn===lateMatch.hits&&!lateMatch.empty),lateMatch);
await ev(`${P}.clearCruiseBox({history:'skip'})`);

await gate('data/tracks/years/2022.js','block');
await ev(`(${P}.goAllYears({history:'skip'}), true)`);
const partial=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='partial'&&(${P}.S.sources.year.missingYears||[]).indexOf('2022')>=0&&(${P}.S.trkRecs||[]).length>0`,120000);
const partialInfo=await disc();
ok('a blocked year inside All years is named, and the other years still count',!!(partial&&partialInfo.status.indexOf('2022 unavailable')>=0&&/candidates from \d+ of \d+ years/.test(partialInfo.status)&&partialInfo.incomplete&&partialInfo.recs>0&&partialInfo.yearBtn),partialInfo);
const csvPartial=await ev(`(async()=>{try{let captured=null,name='';const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){name=this.download||''};try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}if(!captured)return {err:'no blob'};return {text:await captured.text(),name}}catch(e){return {err:String(e&&e.message||e)}}})()`);
const csvPartialText=csvPartial&&typeof csvPartial.text==='string'?csvPartial.text:'';
ok('an All years export with a missing year starts with the header and names the file incomplete',csvPartialText.split('\n')[0]===CSV_HEADER&&csvPartialText.indexOf('Incomplete. ')!==0&&csvPartialText.indexOf('2022 unavailable')<0&&csvPartial&&typeof csvPartial.name==='string'&&csvPartial.name.indexOf('-incomplete.csv')>=0&&partialInfo&&partialInfo.status.indexOf('2022 unavailable')>=0,{name:csvPartial&&csvPartial.name,head:(csvPartialText.split('\n')[0]||'').slice(0,80)});
await gate('data/tracks/years/2022.js','pass');
await click('mp-retry-year');
const partialBack=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='ready'&&(${P}.S.sources.year.missingYears||[]).indexOf('2022')<0&&document.getElementById('mp-layer-status').textContent.indexOf('unavailable')<0`,40000);
ok('retrying the missing year clears the All years failure',!!partialBack,await disc());

const cruiseKeys=await ev(`(()=>{const K=${P}.cruiseKey;return {a:K({k:1,id:'EN702A',v:'MV-0001',src:'r2r',doi:'10.1/a'}),b:K({k:2,id:'EN702B',v:'MV-0001',src:'r2r',doi:'10.1/a'}),c:K({k:3,id:'EN702A',v:'MV-0001',src:'r2r',doi:'10.25921/g961-ya97'}),d:K({k:4,id:'',v:'MV-0001',src:'r2r'}),e:K({k:5,id:'',v:'MV-0001',src:'r2r'})}})()`);
ok('a cruise id is the vessel, the source, and the full id',cruiseKeys&&cruiseKeys.a!==cruiseKeys.b&&cruiseKeys.a===cruiseKeys.c&&cruiseKeys.d!==cruiseKeys.e&&cruiseKeys.d==='blank:4',cruiseKeys);
const cells=await ev(`(()=>{const C=${P}.csvCell;return {eq:C('=1+1'),plus:C('+1'),minus:C('-1'),at:C('@cmd'),tab:C('\\t1'),comma:C('a,b'),quote:C('say "hi"')}})()`);
ok('CSV cells neutralize formulas and escape quotes and commas',cells&&cells.eq==="'=1+1"&&cells.plus==="'+1"&&cells.minus==="'-1"&&cells.at==="'@cmd"&&cells.tab.charCodeAt(0)===39&&cells.tab.charCodeAt(1)===9&&cells.comma==='"a,b"'&&cells.quote==='"say ""hi"""',cells);
const quotedLine=await ev(`${P}.csvLine({id:'Q1',v:'MV-0001',src:'r2r',dates:'2024-01-01 to 2024-01-02',chief:'Say "hi"\\nNext',route:'A, B',ctype:'',license:'note, "q"'})`);
const quotedRows=typeof quotedLine==='string'?parseCsv(quotedLine):[];
const quoted=quotedRows[0]||[];
ok('new CSV text fields quote commas, quotes, and newlines and leave a blank type empty',quotedRows.length===1&&quoted.length===15&&quoted[0]==='Q1'&&quoted[9]==='Say "hi"\nNext'&&quoted[10]==='A, B'&&quoted[11]===''&&quoted[12]==='note, "q"'&&quoted[13]===''&&quoted[14]===''&&quotedLine.indexOf('"Say ""hi""')>=0&&quotedLine.indexOf('"A, B"')>=0&&quotedLine.indexOf('"note, ""q"""')>=0,quotedLine&&String(quotedLine).slice(0,240));
const chiefGuard=await ev(`(()=>{const N=${P}.chiefName;return {name:N('Bates, Nicholas'),mail:N('Ada a@b.example'),digits:N('Call 5551234567'),blank:N(''),missing:N(null)}})()`);
ok('chief scientist stays the stored name and drops an address or a long digit run',chiefGuard&&chiefGuard.name==='Bates, Nicholas'&&chiefGuard.mail===''&&chiefGuard.digits===''&&chiefGuard.blank===''&&chiefGuard.missing==='',chiefGuard);
await ev(`new Promise(res=>{${P}.S.boxHold=new Promise(r=>{window.__boxRelease=r});res(true)})`);
await ev(`${P}.setCruiseBox({w:-61.84,s:26.6,e:-43.86,n:44.4},{refit:false,panel:true,history:'skip'})`);
await sleep(200);
const counting=await ev(`document.getElementById('mp-layer-status').textContent`);
ok('All years says it is still counting while the scan is held',/Counting\.\.\./.test(counting||'')&&/years loaded/.test(counting||'')&&/so far/.test(counting||''),counting);
await ev(`${P}.setCruiseBox({w:10,s:20,e:12,n:22},{refit:false,panel:true,history:'skip'})`);
await ev(`(()=>{${P}.S.boxHold=null;const r=window.__boxRelease;window.__boxRelease=null;if(r)r();return true})()`);
const staleGone=await waitFor(`${P}.S.box&&${P}.S.box.w===10&&${P}.S.boxResult&&${P}.S.boxResult.ready&&!/Counting/.test(document.getElementById('mp-layer-status').textContent||'')`,30000);
ok('a box change drops the scan that was still running',!!staleGone,await ev(`({w:${P}.S.box&&${P}.S.box.w,text:document.getElementById('mp-layer-status').textContent})`));
await ev(`${P}.clearCruiseBox({history:'skip'})`);
await ev(`${P}.setCruiseBox({w:-61.84,s:26.6,e:-43.86,n:44.4},{refit:false,panel:true,history:'push'})`);
const atlanticReady=await waitFor(`${P}.S.allYears&&${P}.S.box&&${P}.S.box.w===-61.84&&${P}.S.boxResult&&${P}.S.boxResult.ready&&!${P}.S.boxResult.counting`,60000);
const atlantic=await ev(`(async()=>{
  const X=${P};
  const box=X.S.box;
  const years=X.S.years||[];
  const seen=new Set(),ships=new Set(),ids=[];
  const src={r2r:0,ncei:0,jasadcp:0};
  let raw=0,dupes=0,y0='',y1='';
  for(const y of years){
    const text=await (await fetch('data/tracks/years/'+y+'.js')).text();
    const obj=JSON.parse(text.slice(text.lastIndexOf('=')+1).replace(/;\\s*$/,''));
    const vessels=obj.vessels||{};
    for(const vid of Object.keys(vessels)){
      const slices=Array.isArray(vessels[vid])?vessels[vid]:[vessels[vid]];
      for(const slice of slices){
        const source=slice&&slice.source||'r2r';
        for(const f of (slice&&slice.features)||[]){
          if(!X.trackCrossesBox(f&&f.geometry,box))continue;
          raw++;
          const cid=String((f.properties||{}).cruise_id||'');
          const key=cid?(vid+'|'+source+'|'+cid):('blank:'+y+':'+raw);
          if(seen.has(key)){dupes++;continue}
          seen.add(key);
          if(/^MV-\\d{4}$/.test(vid))ships.add(vid);
          const bucket=source==='ncei'?'ncei':source==='jasadcp'?'jasadcp':'r2r';
          src[bucket]++;
          ids.push(cid);
          for(const yy of String((f.properties||{}).dates||'').match(/\\d{4}/g)||[]){if(!y0||yy<y0)y0=yy;if(!y1||yy>y1)y1=yy}
        }
      }
    }
  }
  const rows=(X.S.boxResult&&X.S.boxResult.rows)||[];
  const got=rows.map(r=>r.id||'').slice().sort();
  const body=document.getElementById('mp-panel-body');
  const text=body?body.textContent:'';
  const title=document.getElementById('mp-panel-title').textContent||'';
  const off=/Area filter is off/.test(text);
  return {raw,n:seen.size,dupes,ships:ships.size,src,y0,y1,ids:ids.slice().sort(),got,title,text,off,rows:rows.length};
})()`);
if(atlantic&&atlantic.n)console.log('ATLANTIC_COUNTS '+JSON.stringify({n:atlantic.n,ships:atlantic.ships,src:atlantic.src,y0:atlantic.y0,y1:atlantic.y1,dupes:atlantic.dupes,raw:atlantic.raw,title:atlantic.title,lead:String(atlantic.text||'').slice(0,280)}));
ok('All years Atlantic counts match an independent read of the year files',!!(atlanticReady&&atlantic&&atlantic.rows===atlantic.n&&atlantic.got.join('\\n')===atlantic.ids.join('\\n')&&atlantic.raw>=atlantic.n&&!atlantic.off&&/cruises? in this area/.test(atlantic.title||'')&&/crossed this box/.test(atlantic.text||'')&&/Counts use simplified tracks/.test(atlantic.text||'')&&/latest position in this box/.test(atlantic.text||'')&&!/home port in this box/.test(atlantic.text||'')),atlantic&&{n:atlantic.n,raw:atlantic.raw,dupes:atlantic.dupes,ships:atlantic.ships,src:atlantic.src,y0:atlantic.y0,y1:atlantic.y1,title:atlantic.title});
ok('a cruise stored in two years counts once',!!(atlantic&&atlantic.dupes>0&&atlantic.rows===atlantic.n&&atlantic.rows<atlantic.raw),atlantic&&{dupes:atlantic.dupes,raw:atlantic.raw,n:atlantic.n});
const page1=await ev(`(()=>{const rows=document.querySelectorAll('#mp-panel-body tbody tr').length;const more=document.querySelector('[data-box-more]');const sorts=[...document.querySelectorAll('#mp-panel-body [data-sort]')].map(b=>b.getAttribute('data-sort')+':'+b.getAttribute('aria-sort'));return {rows,more:!!more,sorts,showing:(document.querySelector('[data-box-page]')||{}).textContent||''}})()`);
ok('the cruise table pages 25 rows and marks Newest first',page1&&page1.rows===25&&page1.more&&page1.sorts.indexOf('newest:descending')>=0&&page1.sorts.indexOf('oldest:none')>=0&&/Showing 25 of /.test(page1.showing||''),page1);
await ev(`document.querySelector('[data-box-more]').click()`);await sleep(150);
const page2=await ev(`document.querySelectorAll('#mp-panel-body tbody tr').length`);
ok('Show 25 more adds another page',page2===50,page2);
await ev(`document.querySelector('[data-box-all]').click()`);await sleep(200);
const pageAll=await ev(`document.querySelectorAll('#mp-panel-body tbody tr').length`);
ok('Show all lists every cruise in the box',pageAll===(atlantic&&atlantic.n),pageAll);
await ev(`document.querySelector('[data-sort="ship"]').click()`);await sleep(100);
const sorted=await ev(`(()=>{const names=[...document.querySelectorAll('#mp-panel-body tbody tr')].map(tr=>{const a=tr.querySelector('a[href^="vessels/"]');return a?a.textContent:(tr.children[1]?tr.children[1].textContent:'')});const sorts=[...document.querySelectorAll('#mp-panel-body [data-sort]')].map(b=>b.getAttribute('data-sort')+':'+b.getAttribute('aria-sort'));let up=true;for(let i=1;i<names.length;i++)if(names[i]<names[i-1])up=false;return {up,sorts,n:names.length}})()`);
ok('Ship sort is ascending and exposes aria-sort',sorted&&sorted.up&&sorted.sorts.indexOf('ship:ascending')>=0&&sorted.sorts.indexOf('newest:none')>=0,sorted);
await ev(`document.querySelector('#mp-panel-body [data-sort="oldest"] button').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' '});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
await sleep(120);
const sortFocus=await ev(`(()=>{const ae=document.activeElement;const th=ae&&ae.closest?ae.closest('[data-sort]'):null;return {tag:ae&&ae.tagName,sort:th&&th.getAttribute('data-sort'),aria:th&&th.getAttribute('aria-sort'),text:ae&&ae.textContent}})()`);
ok('keyboard sort keeps focus on the sort button',sortFocus&&sortFocus.tag==='BUTTON'&&sortFocus.sort==='oldest'&&sortFocus.aria==='ascending'&&sortFocus.text==='Oldest first',sortFocus);
const dimOn=await ev(`(()=>{const m=${P}.S.map;return {line:m.getPaintProperty('trk-all-0','line-opacity'),casing:m.getPaintProperty('trk-all-0-case','line-opacity')}})()`);
ok('All years dims tracks that miss the box',dimOn&&Array.isArray(dimOn.line)&&Array.isArray(dimOn.casing),dimOn);
const csvBox=await ev(`(async()=>{try{let captured=null;const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}if(!captured)return 'no blob';return await captured.text()}catch(e){return 'THROW '+(e&&e.message||e)}})()`);
const csvLines=typeof csvBox==='string'?csvBox.split('\n'):[];
const csvParsed=typeof csvBox==='string'?parseCsv(csvBox):[];
const boxStatus=await ev(`document.getElementById('mp-layer-status').textContent||''`);
ok('the boxed CSV starts with the header and the box status stays on the page',csvParsed.length>1&&csvParsed[0].join(',')===CSV_HEADER&&csvBox.indexOf('Incomplete. ')!==0&&csvLines[0]===CSV_HEADER&&/Box -61\.84,26\.6,-43\.86,44\.4/.test(boxStatus||'')&&csvBox.indexOf('10.25921/g961-ya97')<0,{head:csvLines[0],status:String(boxStatus||'').slice(0,180)});
const csvRows=csvParsed.slice(1);
const csvKeys=(csvRows||[]).map(r=>(r[1]||'')+'|'+(r[2]||'')+'|'+(r[0]||'')).sort();
const panelKeys=await ev(`((${P}.S.boxResult&&${P}.S.boxResult.rows)||[]).map(r=>(r.v||'')+'|'+(r.src||'')+'|'+(r.id||'')).sort()`);
ok('the boxed CSV has one row per cruise in the panel',csvRows.length===(atlantic&&atlantic.n)&&Array.isArray(panelKeys)&&panelKeys.join('\n')===csvKeys.join('\n'),{csv:csvRows.length,panel:atlantic&&atlantic.n,panelRows:panelKeys&&panelKeys.length});
await viewport(390,844,true);
await sleep(200);
const narrow=await ev(`(()=>{const panel=document.getElementById('mp-panel'),body=document.getElementById('mp-panel-body');return {pw:panel.scrollWidth,pc:panel.clientWidth,bw:body.scrollWidth,bc:body.clientWidth}})()`);
ok('at 390 px the cruise list does not scroll sideways',narrow&&narrow.pw<=narrow.pc+1&&narrow.bw<=narrow.bc+1,narrow);
await viewport(1366,900,false);
const axePath2=path.join(HERE,'node_modules','axe-core','axe.min.js');
let axePanel=null;
if(fs.existsSync(axePath2)){
  const readyAxe=await ev('typeof axe==="function"||typeof axe==="object"');
  if(!readyAxe||readyAxe.__err)await send('Runtime.evaluate',{expression:fs.readFileSync(axePath2,'utf8'),returnByValue:true});
  const axeRes=await send('Runtime.evaluate',{expression:`axe.run(document.getElementById('mp-panel'),{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].html||'').slice(0,160)}))}))`,awaitPromise:true,returnByValue:true});
  axePanel=axeRes.result&&axeRes.result.result&&axeRes.result.result.value;
  if(!axePanel)axePanel={err:axeRes.result&&axeRes.result.exceptionDetails&&axeRes.result.exceptionDetails.text};
}
ok('axe-core reports no WCAG 2.2 AA violations on the open cruise panel',!fs.existsSync(axePath2)||(axePanel&&axePanel.n===0),axePanel);
const hostileRow=await ev(`(()=>{
  const X=${P};
  const rec={k:999999,id:'<img src=x onerror=alert(1)>',v:'MV-0001',src:'ncei',dates:'<script>alert(1)</script>',url:'javascript:alert(1)',doi:'10.25921/g961-ya97'};
  X.S.boxResult.rows.unshift(rec);
  X.showBoxPanel(true);
  const body=document.getElementById('mp-panel-body');
  const text=body.textContent||'';
  return {img:!!body.querySelector('img'),script:!!body.querySelector('script'),js:[...body.querySelectorAll('a')].some(a=>(a.getAttribute('href')||'').indexOf('javascript:')===0),doi:text.indexOf('10.25921/g961-ya97')>=0,hasImg:text.indexOf('<img')>=0,hasScript:text.indexOf('<script>')>=0};
})()`);
ok('hostile cruise text stays text',hostileRow&&hostileRow.img===false&&hostileRow.script===false&&hostileRow.js===false&&hostileRow.doi===false&&hostileRow.hasImg&&hostileRow.hasScript,hostileRow);
await ev(`(()=>{${P}.S.boxResult.rows.shift();${P}.showBoxPanel(true);return true})()`);
await ev(`${P}.clearCruiseBox({history:'push'})`);
await sleep(200);
const dimOff=await ev(`(()=>{const m=${P}.S.map;return {line:m.getPaintProperty('trk-all-0','line-opacity'),casing:m.getPaintProperty('trk-all-0-case','line-opacity'),box:${P}.S.box}})()`);
ok('Clear area restores All years track opacity',dimOff&&dimOff.box==null&&dimOff.line===0.95&&dimOff.casing===0.92,dimOff);
await ev(`history.back()`);
await waitFor(`${P}.S.box&&${P}.S.box.w===-61.84&&${P}.S.boxResult&&${P}.S.boxResult.ready`,30000);
const dimBack=await ev(`${P}.S.map.getPaintProperty('trk-all-0','line-opacity')`);
ok('Back restores the box and the dimmed tracks',Array.isArray(dimBack),dimBack);
const noBoxCsv=await ev(`(async()=>{${P}.clearCruiseBox({history:'skip'});try{let captured=null;const orig=URL.createObjectURL.bind(URL);URL.createObjectURL=function(blob){captured=blob;return 'blob:rv-test'};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){};try{${P}.exportCandidates()}finally{HTMLAnchorElement.prototype.click=click;URL.createObjectURL=orig}if(!captured)return {err:'no blob'};const text=await captured.text();const rows=text.split('\\n').slice(1).filter(Boolean);const jas=(${P}.S.trkRecs||[]).find(r=>r&&r.src==='jasadcp'&&r.id==='ASCA0415');return {n:rows.length,recs:(${P}.S.trkRecs||[]).length,head:text.split('\\n')[0],first:text.slice(0,24),jas:jas?{chief:jas.chief||'',route:jas.route||'',ctype:jas.ctype||'',license:jas.license||'',inFile:rows.indexOf(${P}.csvLine(jas))>=0,doi:(${P}.csvLine(jas)).indexOf('10.25921/g961-ya97')>=0}:null}}catch(e){return {err:String(e&&e.message||e)}}})()`);
ok('with no box the CSV still exports every loaded cruise',noBoxCsv&&noBoxCsv.n===noBoxCsv.recs&&noBoxCsv.recs>1000&&noBoxCsv.head===CSV_HEADER&&noBoxCsv.first.indexOf('Incomplete')!==0,noBoxCsv&&{n:noBoxCsv.n,recs:noBoxCsv.recs,head:noBoxCsv.head});
ok('a JASADCP row uses the license note and leaves chief scientist, route, and type blank',!!(noBoxCsv&&noBoxCsv.jas&&noBoxCsv.jas.inFile&&noBoxCsv.jas.chief===''&&noBoxCsv.jas.route===''&&noBoxCsv.jas.ctype===''&&noBoxCsv.jas.license.indexOf('Some of the data in this dataset')===0&&noBoxCsv.jas.license.indexOf('CC0 1.0')>=0&&noBoxCsv.jas.license.indexOf('no stated licence')<0&&noBoxCsv.jas.doi===false),noBoxCsv&&noBoxCsv.jas);
const failYear=await ev(`${P}.S.years.indexOf('1990')>=0?'1990':${P}.S.years[0]`);
await gate('data/tracks/years/'+failYear+'.js','block');
await ev(`(${P}.forgetYear(${JSON.stringify(failYear)}), ${P}.S.sources.year.missingYears=[${JSON.stringify(failYear)}], ${P}.setCruiseBox({w:-61.84,s:26.6,e:-43.86,n:44.4},{refit:false,panel:true,history:'skip'}), true)`);
await ev(`${P}.retrySource('year')`);
const atLeast=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='partial'&&/At least /.test(document.getElementById('mp-layer-status').textContent||'')&&!!document.getElementById('mp-retry-year')`,60000);
ok('a failed year says at least this many cruises and offers Retry',!!atLeast,await disc());
await gate('data/tracks/years/'+failYear+'.js','pass');
await ev(`${P}.clearCruiseBox({history:'skip'})`);

await ev(`(()=>{const el=document.getElementById('ly-tracks'); if(el.checked)el.click(); return true})()`);
await ev(`${P}.goYear('2023',{history:'skip'})`);
const linesCleared=await waitFor(`!${P}.S.yearBusy&&${P}.S.year==='2023'&&${P}.S.sources.year.state==='ready'&&${P}.S.sources.lines.state==='off'&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length===0&&!document.getElementById('ly-tracks').checked`,20000);
ok('cruise tracks off, then a year change, leaves matched lines empty',!!linesCleared,await disc());
await click('ly-tracks');
const linesOn=await waitFor(`${P}.S.year==='2023'&&${P}.S.sources.lines.state==='ready'&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length>0&&document.getElementById('ly-tracks').checked`,20000);
const lineYear=await ev(`(()=>{
  const X=${P},feats=(X.S.tracksFC&&X.S.tracksFC.features)||[],year=X.S.year;
  let hit=0;
  for(const f of feats){
    const rec=X.S.tracksRecs[f.properties.k];
    const end=rec&&(rec.b||rec.a);
    if(rec&&rec.a&&rec.a<=year+'-12-31'&&end>=year+'-01-01')hit++;
  }
  return {n:feats.length,hit,year,state:X.S.sources.lines.state};
})()`);
ok('turning cruise tracks back on draws matched lines for the new year',!!(linesOn&&lineYear&&lineYear.year==='2023'&&lineYear.state==='ready'&&lineYear.n>0&&lineYear.hit===lineYear.n),lineYear);

await ev(`(()=>{const a=document.getElementById('ly-ais'),tr=document.getElementById('ly-tracks'); if(a&&!a.checked)a.click(); if(tr&&!tr.checked)tr.click(); return true})()`);
await gate('data/cruise_lines.json','hold');
await gate('data/ais_tracks/manifest.json','hold');
await gate('data/tracks/years/2022.js','block');
await ev(`(()=>{
  const X=${P};
  X.S.cruiseP=null; X.S.cruiseAll=null; X.S.cruiseRecs=[];
  if(window.RV&&RV.aisgForget)RV.aisgForget();
  X.S.aisP=null; X.S.aisMeta=null; X.S.aisAll=null;
  X.forgetYear('2022');
  X.goAllYears({history:'skip'});
  return true;
})()`);
const heldOptional=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='partial'&&(${P}.S.sources.year.missingYears||[]).indexOf('2022')>=0&&${P}.S.sources.lines.state==='loading'&&${P}.S.sources.ais.state==='loading'&&!!document.getElementById('mp-retry-year')`,90000);
ok('All years can be partial while matched lines and AIS are still loading',!!heldOptional,await disc());
const genAtPartial=await ev(`${P}.S.yearGen`);
await click('mp-retry-year');
const retriedWhileHeld=await waitFor(`!${P}.S.yearBusy&&${P}.S.yearGen>${genAtPartial}&&${P}.S.sources.lines.state==='loading'&&${P}.S.sources.ais.state==='loading'`,20000);
ok('Retry runs while matched lines and AIS are still in flight',!!retriedWhileHeld,await disc());
await release('data/cruise_lines.json','pass');
const linesAfterRetry=await waitFor(`${P}.S.sources.lines.state==='ready'&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length>0&&${P}.S.sources.ais.state==='loading'&&document.getElementById('mp-layer-status').textContent.indexOf('Loading matched cruise lines')<0`,30000);
ok('matched lines that resolve after All years Retry are ready and published',!!linesAfterRetry,await disc());
await release('data/ais_tracks/manifest.json','pass');
const aisAfterRetry=await waitFor(`(${P}.S.sources.ais.state==='ready'||${P}.S.sources.ais.state==='partial')&&${P}.S.aisFC&&${P}.S.aisFC.features.length>0&&${P}.S.sources.lines.state==='ready'&&document.getElementById('mp-layer-status').textContent.indexOf('Loading AIS tracks')<0`,50000);
ok('AIS that resolves after All years Retry is ready and published',!!aisAfterRetry,await disc());
await gate('data/tracks/years/2022.js','pass');

await gate('data/tracks/years/','block');
await ev(`(()=>{${P}.forgetYear(); ${P}.goAllYears({history:'replace'}); return true})()`);
const allFailed=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='failed'&&(${P}.S.sources.year.missingYears||[]).length===${P}.S.years.length&&${P}.S.years.length>0&&new URLSearchParams(location.search).get('year')==='all'&&document.getElementById('map-year-value').textContent==='All years'`,60000);
ok('All years stays selected when every year file fails',!!allFailed,await disc());
await ev(`(()=>{const el=document.getElementById('ly-tracks'); if(!el.checked)el.click(); return true})()`);
await click('ly-tracks');
await click('ly-tracks');
const keptAll=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&document.getElementById('ly-tracks').checked&&${P}.S.sources.year.state==='failed'&&new URLSearchParams(location.search).get('year')==='all'&&document.getElementById('map-year-value').textContent==='All years'&&document.getElementById('map-year').getAttribute('data-year')==='all'&&String(location.pathname).endsWith('map.html')`,40000);
ok('turning cruise tracks off and on keeps All years and the all-years URL',!!keptAll,await disc());
await gate('data/tracks/years/','pass');

await gate('data/cruise_lines.json','hold');
await gate('data/tracks/years/','block');
await ev(`(()=>{
  const X=${P};
  X.S.cruiseP=null; X.S.cruiseAll=null; X.S.cruiseRecs=[];
  X.forgetYear();
  X.goAllYears({history:'replace'});
  return true;
})()`);
const failedHeldLines=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='failed'&&${P}.S.sources.lines.state==='loading'&&document.getElementById('ly-tracks').checked&&new URLSearchParams(location.search).get('year')==='all'`,90000);
ok('All years can fail while matched lines are still loading',!!failedHeldLines,await disc());
await ev(`(()=>{const el=document.getElementById('ly-tracks'); if(el.checked)el.click(); return true})()`);
const linesClearedAll=await waitFor(`!${P}.S.tracks&&${P}.S.sources.lines.state==='off'&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length===0&&!document.getElementById('ly-tracks').checked`,15000);
ok('turning cruise tracks off during a failed All years load clears matched lines',!!linesClearedAll,await disc());
await release('data/cruise_lines.json','pass');
await click('ly-tracks');
const linesDuringFail=await waitFor(`${P}.S.allYears&&${P}.S.tracks&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='failed'&&${P}.S.sources.lines.state==='ready'&&${P}.S.tracksFC&&${P}.S.tracksFC.features.length>0&&${P}.S.tracksFC.features.length===${P}.S.cruiseAll.length&&${P}.S.sources.ais.state==='ready'&&${P}.S.aisFC.features.length>0&&document.getElementById('mp-layer-status').textContent.indexOf('Cruise tracks unavailable')>=0&&document.getElementById('mp-layer-status').textContent.indexOf('simplified cruise lines are still available')>=0&&new URLSearchParams(location.search).get('year')==='all'`,90000);
ok('turning cruise tracks back on restores matched lines while every year file is still failed',!!linesDuringFail,await disc());
await gate('data/tracks/years/','pass');
await click('mp-retry-year');
const linesAfterYears=await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='ready'&&(${P}.S.sources.year.missingYears||[]).length===0&&${P}.S.sources.lines.state==='ready'&&${P}.S.tracksFC.features.length>0&&${P}.S.tracksFC.features.length===${P}.S.cruiseAll.length&&document.getElementById('mp-layer-status').textContent.indexOf('unavailable')<0&&document.getElementById('mp-layer-status').textContent.indexOf('simplified cruise lines')>=0&&new URLSearchParams(location.search).get('year')==='all'`,120000);
ok('All years Retry keeps the matched lines restored with cruise tracks',!!linesAfterYears,await disc());

const widened=await ev(`(()=>{
  const X=${P};
  const run=(box)=>{X.setCruiseBox(box,{refit:false,panel:false,history:'skip'});X.widenBox();const b=X.S.box;return {w:b.w,e:b.e,s:b.s,n:b.n,cross:b.w>b.e}};
  return {
    nearly:run({w:2,e:0,s:10,n:20}),
    dateline:run({w:170,e:-170,s:-20,n:20}),
    wide:run({w:-176,e:176,s:-10,n:10})
  };
})()`);
ok('widening a date-line box that is already almost worldwide uses the whole world',!!(widened&&widened.nearly&&widened.nearly.w===-180&&widened.nearly.e===180&&widened.nearly.s===5&&widened.nearly.n===25&&!widened.nearly.cross),widened&&widened.nearly);
ok('widening a normal date-line box keeps the date-line span',!!(widened&&widened.dateline&&widened.dateline.w===165&&widened.dateline.e===-165&&widened.dateline.cross&&widened.dateline.s===-25&&widened.dateline.n===25),widened&&widened.dateline);
ok('widening a normal box that reaches full width uses the whole world',!!(widened&&widened.wide&&widened.wide.w===-180&&widened.wide.e===180&&!widened.wide.cross&&widened.wide.s===-15&&widened.wide.n===15),widened&&widened.wide);

await nav('map.html?tracks=off&year=2024',800);
const aisOff=await waitFor(`!${P}.S.yearBusy&&${P}.S.year==='2024'&&${P}.S.sources.year.state==='ready'&&!${P}.S.tracks&&${P}.S.sources.ais.state==='ready'&&${P}.S.aisFC.features.length>0&&(${P}.S.yearVids||[]).length>0&&!document.getElementById('ly-tracks').checked&&document.getElementById('ly-ais').checked`,40000);
const coveredAis=await ev(`(()=>{
  const X=${P};
  const shown=new Set((X.S.aisFC.features||[]).map(f=>f.properties&&f.properties.v));
  return (X.S.yearVids||[]).filter(v=>shown.has(v));
})()`);
ok('tracks off still draws AIS for ships that have annual tracks',!!(aisOff&&Array.isArray(coveredAis)&&coveredAis.length>0),{n:Array.isArray(coveredAis)?coveredAis.length:coveredAis});
const coveredList=JSON.stringify(Array.isArray(coveredAis)?coveredAis:[]);
await click('ly-tracks');
const aisHidden=await waitFor(`(()=>{const X=${P};if(!X.S.tracks||X.S.yearBusy||X.S.sources.year.state!=='ready'||!X.S.aisFC||!X.S.aisFC.features.length)return false;const shown=new Set(X.S.aisFC.features.map(f=>f.properties&&f.properties.v));return ${coveredList}.every(v=>!shown.has(v))})()`,40000);
ok('turning cruise tracks on hides AIS for ships that already have a track',!!aisHidden);
await click('ly-tracks');
const aisRestored=await waitFor(`(()=>{const X=${P};if(X.S.tracks||!X.S.aisFC)return false;const shown=new Set(X.S.aisFC.features.map(f=>f.properties&&f.properties.v));return ${coveredList}.every(v=>shown.has(v))&&!document.getElementById('ly-tracks').checked})()`,20000);
ok('turning cruise tracks off brings AIS back for those ships',!!aisRestored);
await click('ly-tracks');
await waitFor(`${P}.S.tracks&&!${P}.S.yearBusy`,20000);
await click('ly-depth');
const aisByDepth=await waitFor(`(()=>{const X=${P};if(X.S.tracks||!X.S.depth||!X.S.aisFC)return false;const shown=new Set(X.S.aisFC.features.map(f=>f.properties&&f.properties.v));return ${coveredList}.every(v=>shown.has(v))&&!document.getElementById('ly-tracks').checked})()`,20000);
ok('turning on depth, which turns cruise tracks off, brings AIS back for those ships',!!aisByDepth);

await send('Page.addScriptToEvaluateOnNewDocument',{source:`
window.__rvBootGate={};
try{var raw=sessionStorage.getItem('rvBootGate'); if(raw)window.__rvBootGate=JSON.parse(raw)||{};}catch(e){}
window.__rvBootOrig=window.fetch.bind(window);
window.__rvBootWait=[];
window.__rvBootRelease=function(){
  window.__rvBootGate={};
  try{sessionStorage.removeItem('rvBootGate')}catch(e){}
  var waiters=window.__rvBootWait.splice(0);
  waiters.forEach(function(fn){fn()});
  return waiters.length;
};
window.fetch=function(input,init){
  var url=typeof input==='string'?input:(input&&input.url)||'';
  var gate=window.__rvBootGate||{};
  var keys=Object.keys(gate);
  for(var i=0;i<keys.length;i++){
    var key=keys[i];
    if(!gate[key]||url.indexOf(key)<0)continue;
    if(gate[key]==='block')return Promise.resolve(new Response('no',{status:404,headers:{'Content-Type':'text/plain'}}));
    if(gate[key]==='hold')return new Promise(function(resolve,reject){
      window.__rvBootWait.push(function(){Promise.resolve(window.__rvBootOrig(input,init)).then(resolve,reject)});
    });
  }
  return window.__rvBootOrig(input,init);
};
`});
await ev(`sessionStorage.setItem('rvBootGate', JSON.stringify({'data/tracks/year_index.js':'hold'}))`);
await nav('map.html',800);
const indexHeld=await waitFor(`${P}&&${P}.S.sources.index.state==='loading'&&${P}.S.sources.year.state==='idle'&&document.getElementById('ly-tracks')`,20000);
ok('the default map can hold the year index before cruise tracks are toggled',!!indexHeld);
const genHeld=await ev(`${P}.S.yearGen`);
await ev(`(()=>{const el=document.getElementById('ly-tracks'); if(el.checked)el.click(); return true})()`);
await click('ly-tracks');
const duringHold=await ev(`(()=>{const X=${P};return {index:X.S.sources.index.state,year:X.S.sources.year.state,gen:X.S.yearGen,years:(X.S.years||[]).length,tracks:X.S.tracks,all:X.S.allYears}})()`);
ok('toggling cruise tracks while the index loads does not start a year',!!(duringHold&&duringHold.index==='loading'&&duringHold.year==='idle'&&duringHold.gen===genHeld&&duringHold.years===0&&duringHold.tracks===true&&!duringHold.all),duringHold);
await ev(`window.__rvBootRelease()`);
const indexReady=await waitFor(`${P}.S.sources.index.state==='ready'&&${P}.S.years.length>20&&!${P}.S.yearBusy&&${P}.S.year==='2026'&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&!document.getElementById('map-year-prev').disabled&&!document.getElementById('map-year-next').disabled`,40000);
ok('the index still fills the year list after a tracks toggle',!!indexReady,await ev(`({years:${P}&&${P}.S&&${P}.S.years&&${P}.S.years.length,year:${P}&&${P}.S&&${P}.S.year,prev:document.getElementById('map-year-prev')&&document.getElementById('map-year-prev').disabled})`));

await ev(`sessionStorage.setItem('rvBootGate', JSON.stringify({'data/tracks/year_index.js':'hold'}))`);
await nav('map.html?year=all',800);
const allHeld=await waitFor(`String(location.pathname).endsWith('map.html')&&new URLSearchParams(location.search).get('year')==='all'&&${P}&&${P}.S.sources.index.state==='loading'&&${P}.S.urlAll===true`,20000);
ok('a shared All years URL holds the year index',!!allHeld,await urlNow());
await ev(`(()=>{const el=document.getElementById('ly-tracks'); if(el.checked)el.click(); return true})()`);
await click('ly-tracks');
const allDuring=await ev(`(()=>{const X=${P};return {index:X.S.sources.index.state,year:X.S.year,all:X.S.allYears,url:location.search,tracks:X.S.tracks}})()`);
ok('toggling cruise tracks keeps the All years URL while the index loads',!!(allDuring&&allDuring.index==='loading'&&allDuring.url.indexOf('year=all')>=0&&allDuring.tracks===true&&allDuring.url.indexOf('year=2026')<0),allDuring);
await ev(`window.__rvBootRelease()`);
const allKeptUrl=await waitFor(`${P}.S.sources.index.state==='ready'&&${P}.S.years.length>20&&${P}.S.allYears&&new URLSearchParams(location.search).get('year')==='all'&&document.getElementById('map-year-value').textContent==='All years'&&!document.getElementById('map-year-prev').disabled&&document.getElementById('map-year').getAttribute('data-year')==='all'`,40000);
ok('the index still selects All years after a tracks toggle',!!allKeptUrl,await urlNow());

await ev(`sessionStorage.setItem('rvBootGate', JSON.stringify({'data/tracks/year_index.js':'block'}))`);
await nav('map.html?year=2099&ship=MV-0423#kept',600);
const indexFailed=await waitFor(`String(location.pathname).endsWith('map.html')&&new URLSearchParams(location.search).get('year')==='2099'&&${P}&&${P}.S.sources.index.state==='failed'&&${P}.S.urlYear==='2099'&&!!document.getElementById('mp-retry-index')`,20000);
ok('a shared legacy year stays on the Ship map when the first year index request fails',!!indexFailed,await urlNow());
await ev(`window.__rvBootGate={}; sessionStorage.removeItem('rvBootGate'); true`);
await click('mp-retry-index');
const classicYear=await waitUrl(u=>String(u.path||'').endsWith('map_classic.html')&&/year=2099/.test(u.search||'')&&/ship=MV-0423/.test(u.search||'')&&u.hash==='#kept'&&!/year=2026/.test(u.search||''),20000);
ok('Retry after a failed year index opens the classic map and keeps the query',!!classicYear,classicYear||await urlNow());

/* Fleet picker. Groups come from data/fleet_memberships.js. None checked is every ship.
   Checked groups combine with OR. The choice stays in the URL and the checkboxes across year changes,
   All years, and drawing or clearing an area box. */
await nav('map.html?fleet=navy,NOTAGROUP&year=2024&keep=1',800);
await waitFor(`${P}&&${P}.S.map&&${P}.S.rows&&${P}.S.rows.length>0&&${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&new URLSearchParams(location.search).get('fleet')==='navy'&&!new URLSearchParams(location.search).get('fleet').includes('NOTAGROUP')&&new URLSearchParams(location.search).get('keep')==='1'`,40000);
const fleetUi=await ev(`(()=>{
  const boxes=[...document.querySelectorAll('#mp-fleet-list input[data-fleet]')];
  const labels=boxes.map(b=>{const lab=document.querySelector('label[for="'+b.id+'"]');return {id:b.getAttribute('data-fleet'),label:lab?lab.textContent:'',checked:b.checked,named:!!(lab&&lab.htmlFor===b.id)}});
  const cat=(window.RV_FLEETS&&window.RV_FLEETS.memberships||[]).map(m=>m.id+':'+m.label);
  const layers=document.getElementById('mp-layers');
  const open=layers&&getComputedStyle(layers).display!=='none'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'&&document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true';
  const chip=document.getElementById('mp-active-list').textContent||'';
  return {n:boxes.length,labels,cat,open,chip,countHidden:document.getElementById('mp-fleet-count').hidden};
})()`);
ok('fleet checkboxes come from the membership file and an unknown slug is ignored',fleetUi&&fleetUi.n===6&&fleetUi.labels.map(x=>x.id+':'+x.label).join('|')===fleetUi.cat.join('|')&&fleetUi.labels.every(x=>x.named)&&fleetUi.labels.filter(x=>x.checked).map(x=>x.id).join(',')==='navy',fleetUi);
ok('a fleet chip shows while Layers starts open',!!(fleetUi&&fleetUi.open&&/Fleet: US Navy \(/.test(fleetUi.chip)),{open:fleetUi&&fleetUi.open,chip:fleetUi&&fleetUi.chip});
const fleetMembers=await ev(`(()=>{
  const F=window.RV_FLEETS.vessels,want=['navy'];
  const set={};
  Object.keys(F).forEach(id=>{(F[id]||[]).forEach(t=>{if(want.indexOf(t)>=0)set[id]=1})});
  const srcFeats=id=>{const s=${P}.S.map.getSource(id);const g=s&&s._data&&(s._data.geojson||s._data);return (g&&g.features)||[]};
  const ids=srcFeats('ships').map(f=>${P}.S.rows[f.properties.i].id);
  const bad=ids.filter(id=>!set[id]);
  const trk=srcFeats('trk').map(f=>f.properties.v);
  const join=srcFeats('trk-join').map(f=>f.properties.v);
  const lines=(${P}.S.tracksFC&&${P}.S.tracksFC.features||[]).map(f=>{const rec=${P}.S.tracksRecs[f.properties.k];return rec?rec.v:''});
  const ais=(${P}.S.aisFC&&${P}.S.aisFC.features||[]).map(f=>f.properties.v);
  const stray=[].concat(trk,join,lines,ais).filter(id=>id&&!set[id]);
  return {ships:ids.length,bad,hasAtlantis:ids.indexOf('MV-0112')>=0,hasShimada:ids.indexOf('MV-0138')>=0,stray:stray.slice(0,8),trk:trk.length};
})()`);
ok('navy positions, cruise tracks, cruise lines, and AIS tracks are navy ships',!!(fleetMembers&&fleetMembers.bad.length===0&&fleetMembers.stray.length===0&&fleetMembers.hasAtlantis&&!fleetMembers.hasShimada&&fleetMembers.ships>0),fleetMembers);
await ev(`(()=>{const b=document.getElementById('mp-layers-toggle');if(b.getAttribute('aria-expanded')!=='true')b.click();return true})()`);
await sleep(200);
const baseLabel=await ev(`(()=>{
  function lum(c){
    const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)(?:,\\s*([\\d.]+))?\\)/);
    if(!m)return null;
    if(m[4]!==undefined&&Number(m[4])<0.999)return null;
    const f=v=>{v=Number(v)/255;return v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4)};
    return 0.2126*f(m[1])+0.7152*f(m[2])+0.0722*f(m[3]);
  }
  function ratio(a,b){const L1=lum(a),L2=lum(b);if(L1===null||L2===null)return 0;const hi=Math.max(L1,L2),lo=Math.min(L1,L2);return Math.round(((hi+0.05)/(lo+0.05))*100)/100}
  const lab=document.querySelector('label[for="ly-base"]');
  const box=document.getElementById('ly-base');
  const cs=getComputedStyle(lab);
  let bg=cs.backgroundColor,node=lab;
  while(node&&lum(bg)===null){node=node.parentElement;bg=node?getComputedStyle(node).backgroundColor:bg}
  return {disabled:!!box.disabled,checked:!!box.checked,opacity:cs.opacity,fg:cs.color,bg,text:ratio(cs.color,bg)};
})()`);
ok('the Basemap label stays full contrast while its switch is disabled',!!(baseLabel&&baseLabel.disabled&&baseLabel.checked&&baseLabel.opacity==='1'&&baseLabel.text>=4.5),baseLabel);
const fleetCountOpen=await ev(`(()=>{
  const el=document.getElementById('mp-fleet-count');
  const chip=document.getElementById('mp-active-list').textContent||'';
  const F=window.RV_FLEETS.vessels;
  const ids=Object.keys(F).filter(id=>(F[id]||[]).indexOf('navy')>=0);
  let expect=0;
  ids.forEach(id=>{const o=${P}.S.byId[id];if(o&&o.status==='Retired'&&!${P}.S.showRetired)return;expect++});
  const label=expect.toLocaleString('en-US')+(expect===1?' ship':' ships');
  const text=el?el.textContent:'';
  return {text,chip,expect,ships:${P}.S.showShips,hidden:!!(el&&el.hidden),word:text.indexOf('shown')>=0||chip.indexOf('shown')>=0,label};
})()`);
ok('the Fleet chip and panel count members, not markers',!!(fleetCountOpen&&!fleetCountOpen.hidden&&fleetCountOpen.ships===false&&fleetCountOpen.expect===27&&fleetCountOpen.text===fleetCountOpen.label+' in this fleet'&&fleetCountOpen.chip.indexOf('Fleet: US Navy ('+fleetCountOpen.label+')')>=0&&!fleetCountOpen.word),fleetCountOpen);
await click('ly-ships');await sleep(200);
const fleetCountPositions=await ev(`document.getElementById('mp-fleet-count').textContent`);
ok('turning vessel positions on leaves the fleet size unchanged',fleetCountPositions===fleetCountOpen.text&&await ev(`${P}.S.showShips===true`),{before:fleetCountOpen&&fleetCountOpen.text,after:fleetCountPositions});
await click('ly-ships');await sleep(150);
await ev(`document.getElementById('ly-fleet-noaa').focus()`);
ok('a fleet checkbox can take keyboard focus and has its own label',await ev(`document.activeElement&&document.activeElement.id==='ly-fleet-noaa'&&document.querySelector('label[for="ly-fleet-noaa"]').textContent==='NOAA'`));
await click('mp-layers-min');
await click('ly-fleet-noaa');
await waitFor(`new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked`,10000);
const orMembers=await ev(`(()=>{
  const F=window.RV_FLEETS.vessels,want=['navy','noaa'];
  const set={};
  Object.keys(F).forEach(id=>{(F[id]||[]).forEach(t=>{if(want.indexOf(t)>=0)set[id]=1})});
  const g=${P}.S.map.getSource('ships')._data.geojson;
  const ids=(g.features||[]).map(f=>${P}.S.rows[f.properties.i].id);
  return {bad:ids.filter(id=>!set[id]),hasAtlantis:ids.indexOf('MV-0112')>=0,hasShimada:ids.indexOf('MV-0138')>=0,chip:document.getElementById('mp-active-list').textContent,url:location.search};
})()`);
ok('navy and NOAA together show ships in either group',!!(orMembers&&orMembers.bad.length===0&&orMembers.hasAtlantis&&orMembers.hasShimada&&/Fleet: US Navy, NOAA \(/.test(orMembers.chip)&&/fleet=navy,noaa/.test(orMembers.url)&&/keep=1/.test(orMembers.url)),orMembers);
await waitFor(`${P}.S.daily`);
await ev(`${P}.setDay(${P}.dayIndex('2024-06-15'),{history:'replace'})`);
await sleep(400);
const dayFleet=await ev(`(()=>{
  const F=window.RV_FLEETS.vessels,want=['navy','noaa'];
  const set={};
  Object.keys(F).forEach(id=>{(F[id]||[]).forEach(t=>{if(want.indexOf(t)>=0)set[id]=1})});
  const feats=(${P}.S.dayFC&&${P}.S.dayFC.features)||[];
  const bad=feats.filter(f=>f.properties.i>=0&&!set[${P}.S.rows[f.properties.i].id]);
  const count=document.getElementById('mp-fleet-count').textContent||'';
  const chip=document.getElementById('mp-active-list').textContent||'';
  let expect=0;
  Object.keys(F).forEach(id=>{if(!set[id])return;const o=${P}.S.byId[id];if(o&&o.status==='Retired'&&!${P}.S.showRetired)return;expect++});
  const label=expect.toLocaleString('en-US')+(expect===1?' ship':' ships');
  return {n:feats.length,bad:bad.length,label:document.getElementById('pb-label').textContent,day:new URLSearchParams(location.search).get('day'),fleet:new URLSearchParams(location.search).get('fleet'),count,chip,expect,sizeOk:count===label+' in this fleet'&&chip.indexOf('('+label+')')>=0&&count.indexOf('shown')<0};
})()`);
ok('daily playback positions follow the fleet',!!(dayFleet&&dayFleet.n>0&&dayFleet.bad===0&&/ships reporting/.test(dayFleet.label)&&dayFleet.day==='2024-06-15'&&dayFleet.fleet==='navy,noaa'),dayFleet);
ok('the fleet size stays the member count during playback',!!(dayFleet&&dayFleet.expect>dayFleet.n&&dayFleet.sizeOk),dayFleet);
await ev(`${P}.exitPlayback({history:'replace'})`);
await waitFor(`!new URLSearchParams(location.search).has('day')&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&${P}.S.day<0`,10000);
await click('map-year-next');
await waitFor(`${P}.S.year==='2025'&&!${P}.S.yearBusy&&new URLSearchParams(location.search).get('year')==='2025'&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked&&new URLSearchParams(location.search).get('keep')==='1'`,30000);
ok('the fleet stays checked and in the URL when the year changes',await ev(`${P}.S.year==='2025'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'`));
await ev(`history.back()`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.yearBusy&&new URLSearchParams(location.search).get('year')==='2024'&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked`,30000);
ok('Back restores the year and the same fleet checks',await ev(`${P}.S.year==='2024'&&document.getElementById('ly-fleet-uscg').checked===false&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked`));
await ev(`${P}.setCruiseBox(${P}.parseBoxParam('-162,18,-154,24'),{refit:false,panel:true,history:'replace'})`);
await waitFor(`${P}.S.year==='2024'&&!${P}.S.allYears&&${P}.S.boxResult&&${P}.S.boxResult.ready&&${P}.S.boxResult.fleet==='navy,noaa'&&!document.getElementById('mp-panel').hidden`,20000);
const panelBefore=await ev(`(()=>{
  const title=document.getElementById('mp-panel-title').textContent||'';
  const page=(document.querySelector('#mp-panel-body [data-box-page]')||{}).textContent||'';
  const vessels=[...document.querySelectorAll('#mp-panel-body tr[data-vessel]')].map(tr=>tr.getAttribute('data-vessel'));
  return {title,page,n:${P}.S.boxResult.rows.length,vessels};
})()`);
await click('ly-fleet-noaa');
await waitFor(`${P}.S.year==='2024'&&!${P}.S.allYears&&${P}.S.boxResult&&${P}.S.boxResult.ready&&${P}.S.boxResult.fleet==='navy'&&!document.getElementById('mp-panel').hidden`,10000);
const panelAfter=await ev(`(()=>{
  const F=window.RV_FLEETS.vessels;
  const navy={};
  Object.keys(F).forEach(id=>{if((F[id]||[]).indexOf('navy')>=0)navy[id]=1});
  const title=document.getElementById('mp-panel-title').textContent||'';
  const page=(document.querySelector('#mp-panel-body [data-box-page]')||{}).textContent||'';
  const vessels=[...document.querySelectorAll('#mp-panel-body tr[data-vessel]')].map(tr=>tr.getAttribute('data-vessel'));
  const rows=${P}.S.boxResult.rows||[];
  const n=rows.length;
  const shown=n.toLocaleString('en-US');
  return {title,page,n,vessels,outside:vessels.filter(id=>id&&!navy[id]),rowOutside:rows.filter(r=>!navy[r.v]).length,titleOk:title.indexOf(shown+' cruise')===0,pageOk:page.indexOf('Showing ')===0&&page.indexOf('of '+shown+'.')>0,year:${P}.S.year,all:${P}.S.allYears};
})()`);
ok('a fleet toggle in one year recomputes the open area panel',!!(panelBefore&&panelAfter&&panelBefore.n>0&&panelAfter.year==='2024'&&!panelAfter.all&&panelAfter.n<panelBefore.n&&panelAfter.titleOk&&panelAfter.pageOk&&panelAfter.outside.length===0&&panelAfter.rowOutside===0&&panelAfter.title!==panelBefore.title),{before:panelBefore&&panelBefore.title,after:panelAfter});
const boxCsv=await ev(`(()=>{
  const X=${P};
  const rows=X.S.boxResult.rows||[];
  const exp=X.candidateRecs();
  const F=window.RV_FLEETS.vessels;
  const navy={};
  Object.keys(F).forEach(id=>{if((F[id]||[]).indexOf('navy')>=0)navy[id]=1});
  const text=X.formatDiscovery().text||'';
  const cached=(X.S.trkFC&&X.S.trkFC.features||[]).length;
  const csv=exp.map(r=>X.csvLine(r)).join('\\n');
  return {n:exp.length,rows:rows.length,same:exp.length===rows.length&&exp.every((r,i)=>r.v===rows[i].v&&r.id===rows[i].id),outside:exp.filter(r=>!navy[r.v]).length,cached,lead:text.indexOf(exp.length.toLocaleString('en-US')+' cruise')===0,shimada:csv.indexOf('MV-0138')>=0};
})()`);
ok('a fleet and a box export only the cruises in both',!!(boxCsv&&boxCsv.n>0&&boxCsv.same&&boxCsv.outside===0&&boxCsv.cached>boxCsv.n&&boxCsv.lead&&!boxCsv.shimada),boxCsv);
await ev(`document.getElementById('mp-panel-body').scrollTop=document.getElementById('mp-panel-body').scrollHeight`);
const tableFit=await ev(`(()=>{
  const body=document.getElementById('mp-panel-body');
  const rows=[...body.querySelectorAll('.mp-cruise-table tbody tr')];
  const last=rows[rows.length-1];
  const head=body.querySelector('.mp-cruise-table th');
  const cruise=last&&last.querySelector('td');
  const date=last&&last.querySelectorAll('td')[2];
  const whens=[...body.querySelectorAll('.mp-cruise-when')];
  const lr=last.getBoundingClientRect();
  const br=body.getBoundingClientRect();
  const play=document.getElementById('mp-play').getBoundingClientRect();
  const panel=document.getElementById('mp-panel').getBoundingClientRect();
  const visRight=br.right-(body.offsetWidth-body.clientWidth);
  const whenFit=whens.length>0&&whens.every(el=>{
    const r=el.getBoundingClientRect();
    return r.width>0&&r.left>=br.left-1&&r.right<=visRight+1&&/^\\d{4}-\\d{2}-\\d{2}/.test(el.textContent||'');
  });
  const heads=[...body.querySelectorAll('.mp-cruise-table th')].map(th=>{
    const r=th.getBoundingClientRect();
    return {t:th.textContent,in:r.right<=visRight+1&&r.left>=br.left-1};
  });
  const sourceIn=heads.some(h=>h.t==='Source'&&h.in);
  return {
    rows:rows.length,
    lastAbovePlay:lr.bottom<=play.top+1,
    lastInBody:lr.bottom<=br.bottom+1,
    panelAbovePlay:panel.bottom<=play.top+1,
    noSideScroll:body.scrollWidth<=body.clientWidth+1,
    sourceIn,
    header:head?getComputedStyle(head).whiteSpace:'',
    cruise:cruise?getComputedStyle(cruise.querySelector('.mp-cruise-id')||cruise).overflowWrap:'',
    when:whens[0]?getComputedStyle(whens[0]).whiteSpace:'',
    whenFit,
    wrap:date?getComputedStyle(date).overflowWrap:'',
    headerText:head?head.textContent:''
  };
})()`);
ok('cruise table headers and the last row stay clear of the playback bar',!!(tableFit&&tableFit.rows>0&&tableFit.lastAbovePlay&&tableFit.lastInBody&&tableFit.panelAbovePlay&&tableFit.noSideScroll&&tableFit.sourceIn&&tableFit.header==='nowrap'&&tableFit.cruise==='anywhere'&&tableFit.when==='nowrap'&&tableFit.whenFit&&tableFit.wrap!=='anywhere'&&tableFit.headerText==='Cruise'),tableFit);
await ev(`${P}.clearCruiseBox({history:'replace'})`);
await click('ly-fleet-noaa');
await waitFor(`!${P}.S.box&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&${P}.S.year==='2024'&&!${P}.S.allYears&&document.getElementById('ly-fleet-noaa').checked`,10000);
await ev(`${P}.goAllYears({history:'push'})`);
await waitFor(`${P}.S.allYears&&!${P}.S.yearBusy&&${P}.S.sources.year.state!=='loading'&&new URLSearchParams(location.search).get('year')==='all'&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked&&document.getElementById('map-year-value').textContent==='All years'`,90000);
const chunkFilter=await ev(`(()=>{const m=${P}.S.map,id=(${P}.S.map.getStyle().layers||[]).map(l=>l.id).find(x=>x.indexOf('trk-all-')===0&&x.indexOf('case')<0&&x.indexOf('join')<0);if(!id)return null;const f=m.getFilter(id);return {id,filter:JSON.stringify(f),hasNavy:JSON.stringify(f).indexOf('MV-0112')>=0}})()`);
ok('All years keeps the fleet in the URL, the checkboxes, and the track filter',!!(chunkFilter&&chunkFilter.hasNavy),chunkFilter);
const allFleetCount=await ev(`(()=>{
  const X=${P};
  const text=X.formatDiscovery().text||'';
  const cached=(X.S.trkRecs||[]).length;
  const exp=X.candidateRecs();
  const m=text.match(/^([\\d,]+) cruise tracks/);
  const n=m?Number(m[1].replace(/,/g,'')):0;
  return {n,cached,exp:exp.length,text:text.slice(0,90)};
})()`);
ok('All years discovery count follows the fleet',!!(allFleetCount&&allFleetCount.n>0&&allFleetCount.n===allFleetCount.exp&&allFleetCount.n<allFleetCount.cached),allFleetCount);
await ev(`${P}.setCruiseBox(${P}.parseBoxParam('-76,36,-72,40'),{refit:false,panel:false,history:'push'})`);
await waitFor(`${P}.S.box&&${P}.S.boxResult&&${P}.S.boxResult.ready&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&new URLSearchParams(location.search).has('box')&&document.getElementById('ly-fleet-navy').checked`,60000);
const boxFleet=await ev(`(()=>{
  const F=window.RV_FLEETS.vessels,want=['navy','noaa'];
  const set={};
  Object.keys(F).forEach(id=>{(F[id]||[]).forEach(t=>{if(want.indexOf(t)>=0)set[id]=1})});
  const rows=${P}.S.boxResult.rows||[];
  const bad=rows.filter(r=>!set[r.v]);
  return {n:rows.length,bad:bad.length,fleet:new URLSearchParams(location.search).get('fleet'),box:new URLSearchParams(location.search).has('box'),checked:document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked};
})()`);
ok('an area box keeps the fleet and only lists cruises in that fleet',!!(boxFleet&&boxFleet.bad===0&&boxFleet.fleet==='navy,noaa'&&boxFleet.box&&boxFleet.checked),boxFleet);
await ev(`${P}.showBoxPanel(true)`);
const allYearsPanel=await ev(`(()=>{
  const title=document.getElementById('mp-panel-title').textContent||'';
  const page=(document.querySelector('#mp-panel-body [data-box-page]')||{}).textContent||'';
  const n=(${P}.S.boxResult&&${P}.S.boxResult.rows||[]).length;
  const shown=n.toLocaleString('en-US');
  return {title,page,n,all:${P}.S.allYears,titleOk:title.indexOf(shown+' cruise')===0,pageOk:page.indexOf('Showing ')===0&&page.indexOf('of '+shown+'.')>0};
})()`);
ok('All years still paints the open area panel from the scanned rows',!!(allYearsPanel&&allYearsPanel.all&&allYearsPanel.n>0&&allYearsPanel.titleOk&&allYearsPanel.pageOk),allYearsPanel);
await ev(`${P}.clearCruiseBox({history:'push'})`);
await waitFor(`!new URLSearchParams(location.search).has('box')&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&new URLSearchParams(location.search).get('year')==='all'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked&&!${P}.S.box`,15000);
ok('clearing the area box keeps the fleet in the URL and the checkboxes',await ev(`!${P}.S.box&&new URLSearchParams(location.search).get('fleet')==='navy,noaa'&&document.getElementById('ly-fleet-navy').checked&&document.getElementById('ly-fleet-noaa').checked&&/Fleet: US Navy, NOAA/.test(document.getElementById('mp-active-list').textContent)`));
await showPositions();
const retiredBefore=await ev(`${P}.S.map.getSource('ships')._data.geojson.features.length`);
const fleetSizeOff=await ev(`document.getElementById('mp-fleet-count').textContent`);
await click('ly-retired');
await sleep(300);
const retiredFleet=await ev(`(()=>{
  const F=window.RV_FLEETS.vessels;
  const navy={};Object.keys(F).forEach(id=>{if((F[id]||[]).indexOf('navy')>=0||(F[id]||[]).indexOf('noaa')>=0)navy[id]=1});
  const ids=(${P}.S.map.getSource('ships')._data.geojson.features||[]).map(f=>${P}.S.rows[f.properties.i].id);
  const retired=${P}.S.rows.filter(o=>o.status==='Retired');
  const shownRetired=retired.filter(o=>ids.indexOf(o.id)>=0);
  const outside=shownRetired.filter(o=>!navy[o.id]);
  const missing=retired.filter(o=>navy[o.id]&&o.p&&ids.indexOf(o.id)<0);
  const homeHeld=retired.filter(o=>navy[o.id]&&!o.p&&o.h&&ids.indexOf(o.id)<0);
  return {n:ids.length,before:${retiredBefore},outside:outside.map(o=>o.id),missing:missing.map(o=>o.id),homeHeld:homeHeld.map(o=>o.id),shown:shownRetired.length,home:${P}.S.showHome};
})()`);
ok('retired ships in the fleet appear only while Include retired ships is on',!!(retiredFleet&&!retiredFleet.__err&&retiredFleet.home===false&&retiredFleet.outside.length===0&&retiredFleet.missing.length===0&&retiredFleet.homeHeld.length>0&&retiredFleet.n>=retiredBefore),retiredFleet);
const fleetSizeOn=await ev(`(()=>{const text=document.getElementById('mp-fleet-count').textContent||'';const chip=document.getElementById('mp-active-list').textContent||'';return {text,chip,word:text.indexOf('shown')>=0||chip.indexOf('shown')>=0}})()`);
ok('include retired ships raises the fleet size',!!(fleetSizeOn&&fleetSizeOff&&fleetSizeOn.text!==fleetSizeOff&&/ships in this fleet$/.test(fleetSizeOn.text)&&/Fleet: /.test(fleetSizeOn.chip)&&fleetSizeOn.text.split(' ')[0]&&fleetSizeOn.chip.indexOf('('+fleetSizeOn.text.split(' ')[0]+' ships)')>=0&&!fleetSizeOn.word),{off:fleetSizeOff,on:fleetSizeOn});
await click('ly-home');
await sleep(300);
const retiredHome=await ev(`(()=>{
  const ids=(${P}.S.map.getSource('ships')._data.geojson.features||[]).map(f=>${P}.S.rows[f.properties.i].id);
  const want=${JSON.stringify((retiredFleet&&retiredFleet.homeHeld)||[])};
  return {showHome:${P}.S.showHome,chip:document.getElementById('mp-active-list').textContent,missing:want.filter(id=>ids.indexOf(id)<0),n:want.length};
})()`);
ok('home-port markers show the retired fleet ships that have no position',!!(retiredHome&&retiredHome.showHome&&retiredHome.n>0&&retiredHome.missing.length===0&&/Home ports/.test(retiredHome.chip)),retiredHome);
await click('ly-home');
await click('ly-retired');
await sleep(200);
await click('ly-fleet-navy');
await click('ly-fleet-noaa');
await waitFor(`!new URLSearchParams(location.search).has('fleet')&&!document.getElementById('ly-fleet-navy').checked&&!document.getElementById('ly-fleet-noaa').checked&&new URLSearchParams(location.search).get('year')==='all'`,10000);
const fleetCleared=await ev(`(()=>{const n=${P}.S.map.getSource('ships')._data.geojson.features.length;return {n,chip:document.getElementById('mp-active-list').textContent,fleet:new URLSearchParams(location.search).get('fleet')}})()`);
ok('clearing every fleet box shows all ships and drops the fleet query',!!(fleetCleared&&fleetCleared.n>retiredBefore&&!/Fleet:/.test(fleetCleared.chip)&&!fleetCleared.fleet),fleetCleared);
await nav('map.html?fleet=noaa&year=2024',800);
await waitFor(`${P}&&${P}.S.year==='2024'&&!${P}.S.yearBusy&&${P}.S.sources.year.state==='ready'&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0&&!${P}.S.box&&new URLSearchParams(location.search).get('fleet')==='noaa'`,40000);
const noaaDisc=await ev(`(()=>{
  const X=${P};
  const text=X.formatDiscovery().text||'';
  const drawn=(X.S.map.getSource('trk')._data.geojson.features||[]).length;
  const cached=(X.S.trkFC.features||[]).length;
  const exp=X.candidateRecs();
  const F=window.RV_FLEETS.vessels;
  const noaa={};
  Object.keys(F).forEach(id=>{if((F[id]||[]).indexOf('noaa')>=0)noaa[id]=1});
  const m=text.match(/^([\\d,]+) cruise tracks for 2024/);
  const n=m?Number(m[1].replace(/,/g,'')):0;
  const csv=exp.map(r=>X.csvLine(r)).join('\\n');
  const status=document.getElementById('mp-layer-status').textContent||'';
  return {n,drawn,cached,exp:exp.length,outside:exp.filter(r=>!noaa[r.v]).length,atlantis:csv.indexOf('MV-0112')>=0,statusLead:status.indexOf(n.toLocaleString('en-US')+' cruise tracks for 2024')===0,cacheIntact:cached===(X.S.trkRecs||[]).length};
})()`);
ok('NOAA with no box counts and exports only NOAA cruises',!!(noaaDisc&&noaaDisc.n>0&&noaaDisc.n===noaaDisc.drawn&&noaaDisc.n===noaaDisc.exp&&noaaDisc.n<noaaDisc.cached&&noaaDisc.outside===0&&!noaaDisc.atlantis&&noaaDisc.statusLead&&noaaDisc.cacheIntact),noaaDisc);
await nav('map.html?year=2015',800);
await waitFor(`${P}&&${P}.S.year==='2015'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
await ev(`${P}.setCruiseBox(${P}.parseBoxParam('-154,56,-153,57'),{refit:false,panel:true,history:'replace'})`);
await waitFor(`${P}.S.boxResult&&${P}.S.boxResult.ready&&(${P}.S.boxResult.rows||[]).some(r=>r.id==='RB1503_LEG2-SAC02041')`,20000);
if(!(await ev(`!!document.querySelector('#mp-panel-body .mp-cruise-id')&&[...document.querySelectorAll('#mp-panel-body .mp-cruise-id')].some(el=>el.textContent==='RB1503_LEG2-SAC02041')`))){
  await ev(`document.querySelector('#mp-panel-body [data-box-all]')&&document.querySelector('#mp-panel-body [data-box-all]').click()`);
  await waitFor(`[...document.querySelectorAll('#mp-panel-body .mp-cruise-id')].some(el=>el.textContent==='RB1503_LEG2-SAC02041')`,10000);
}
const cellInside=`(row)=>{
  const tds=[...row.children];
  const bad=[];
  tds.forEach((td,i)=>{
    const box=td.getBoundingClientRect();
    const next=tds[i+1];
    const edge=next?next.getBoundingClientRect().left:box.right;
    [...td.querySelectorAll('a,span')].forEach(el=>{
      if(el.classList.contains('mp-cruise-k')||el.classList.contains('visually-hidden'))return;
      [...el.getClientRects()].forEach(r=>{
        if(r.width>1&&(r.left<box.left-1||r.right>box.right+1||r.right>edge+1))bad.push((el.textContent||'').slice(0,24));
      });
    });
  });
  return bad;
}`;
const longId=await ev(`(()=>{
  const body=document.getElementById('mp-panel-body');
  const span=[...body.querySelectorAll('.mp-cruise-id')].find(el=>el.textContent==='RB1503_LEG2-SAC02041');
  if(!span)return {found:false};
  const row=span.closest('tr');
  const bad=(${cellInside})(row);
  return {found:true,inside:bad.length===0,bad,lines:span.getClientRects().length,wrap:getComputedStyle(span).overflowWrap,side:body.scrollWidth<=body.clientWidth+1,id:span.textContent};
})()`);
await nav('map.html?year=1996',800);
await waitFor(`${P}&&${P}.S.year==='1996'&&!${P}.S.yearBusy&&${P}.S.trkFC&&${P}.S.trkFC.features.length>0`,40000);
await ev(`${P}.setCruiseBox(${P}.parseBoxParam('110,-35,112,-33'),{refit:false,panel:true,history:'replace'})`);
await waitFor(`${P}.S.boxResult&&${P}.S.boxResult.ready&&(${P}.S.boxResult.rows||[]).some(r=>r.v==='MV-0334')`,20000);
if(!(await ev(`[...document.querySelectorAll('#mp-panel-body .mp-cruise-ship')].some(el=>el.textContent==='Franklin (sold to Tiger Marine Systems)')`))){
  await ev(`document.querySelector('#mp-panel-body [data-box-all]')&&document.querySelector('#mp-panel-body [data-box-all]').click()`);
  await waitFor(`[...document.querySelectorAll('#mp-panel-body .mp-cruise-ship')].some(el=>el.textContent==='Franklin (sold to Tiger Marine Systems)')`,10000);
}
const longShip=await ev(`(()=>{
  const body=document.getElementById('mp-panel-body');
  const ship=[...body.querySelectorAll('.mp-cruise-ship')].find(el=>el.textContent==='Franklin (sold to Tiger Marine Systems)');
  if(!ship)return {found:false};
  const row=ship.closest('tr');
  const bad=(${cellInside})(row);
  const shipWrap=getComputedStyle(ship).overflowWrap;
  const link=row.querySelector('.mp-cruise-links a');
  return {found:true,inside:bad.length===0,bad,ship:ship.textContent,shipWrap,linkWrap:link?getComputedStyle(link).overflowWrap:'',side:body.scrollWidth<=body.clientWidth+1};
})()`);
ok('the longest cruise id stays inside its cell',!!(longId&&longId.found&&longId.inside&&longId.wrap==='anywhere'&&longId.side&&longId.id==='RB1503_LEG2-SAC02041'&&longShip&&longShip.found&&longShip.inside&&longShip.side&&longShip.ship==='Franklin (sold to Tiger Marine Systems)'&&longShip.shipWrap!=='anywhere'&&longShip.linkWrap!=='anywhere'),{longId,longShip});

const mapSrc=fs.readFileSync(path.join(HERE,'..','assets','map_prototype.js'),'utf8');
const mapPage=fs.readFileSync(path.join(HERE,'..','map.html'),'utf8');
ok('map script has no innerHTML and the page loads CCHDO links',!mapSrc.includes('innerHTML')&&mapPage.includes('src="data/sources/cchdo_links.js"')&&mapPage.includes('src="assets/cchdo_links.js"')&&!/\u2013|\u2014/.test(mapSrc.slice(mapSrc.indexOf('function openCruise'),mapSrc.indexOf('function listPanel'))));
const plainLink=`a=>{const c=a.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent.trim()+'|'+(a.getAttribute('href')||'')}`;
async function cruisePanel(year,id){
  await ev(`${P}.goYear(${JSON.stringify(year)},{history:'skip'})`);
  await waitFor(`${P}.S.year===${JSON.stringify(year)}&&!${P}.S.yearBusy&&(${P}.S.trkRecs||[]).some(r=>r.id===${JSON.stringify(id)})`,40000);
  return ev(`(()=>{
    const rec=(${P}.S.trkRecs||[]).find(r=>r.id===${JSON.stringify(id)});
    if(!rec)return {missing:true};
    const want=${P}.linkItems(rec).map(L=>L.label+'|'+L.href);
    ${P}.openCruise(rec);
    const root=document.getElementById('mp-panel-body');
    const links=[...root.querySelectorAll('[data-cruise-links] a')].map(${plainLink});
    const ship=root.querySelector('[data-ship-details]');
    const title=document.getElementById('mp-panel-title');
    const x=document.getElementById('mp-panel-x');
    return {
      title:title?title.textContent:'',
      focus:document.activeElement===title,
      id:(root.querySelector('[data-cruise-id]')||{}).textContent||'',
      ship:(root.querySelector('[data-cruise-ship]')||{}).textContent||'',
      dates:(root.querySelector('[data-cruise-dates]')||{}).textContent||'',
      links,want,same:links.join('\\n')===want.join('\\n'),
      button:!!(ship&&ship.tagName==='BUTTON'&&ship.getAttribute('type')==='button'&&ship.textContent==='Ship details'&&ship.tabIndex>=0),
      close:!!(x&&!x.hidden),
      ext:[...root.querySelectorAll('[data-cruise-links] a')].every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener')),
      cite:(()=>{const n=root.querySelector('[data-cchdo-cite]');if(!n)return '';const c=n.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(x=>x.remove());return c.textContent})(),
      citeExt:[...root.querySelectorAll('[data-cchdo-cite] a')].every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener')),
      kind:${P}.S.panelKind
    };
  })()`);
}
const skq=await cruisePanel('2026','SKQ2603T');
ok('SKQ2603T track click shows the same links as linkItems',!!(skq&&!skq.__err&&skq.same&&skq.kind==='cruise'&&skq.title==='Cruise SKQ2603T'&&skq.id==='SKQ2603T'&&skq.ship==='Sikuliaq'&&skq.dates.includes('2026-03-28')&&skq.dates.includes('2026-04-23')&&skq.links.some(s=>s.startsWith('R2R cruise page|https://www.rvdata.us/search/cruise/SKQ2603T'))&&skq.links.some(s=>s.startsWith('DOI|https://doi.org/10.7284/911335'))&&skq.button&&skq.focus&&skq.close&&skq.ext),skq);
const shipFromCruise=await ev(`(()=>{
  const b=document.querySelector('#mp-panel-body [data-ship-details]');
  if(!b)return {missing:true};
  b.click();
  const title=document.getElementById('mp-panel-title');
  return {title:title?title.textContent:'',kind:${P}.S.panelKind,focus:document.activeElement===title,cruiseLinks:document.querySelectorAll('#mp-panel-body [data-cruise-links] a').length};
})()`);
ok('Ship details from a cruise track opens the ship panel',!!(shipFromCruise&&shipFromCruise.title==='Sikuliaq'&&shipFromCruise.kind==='ship'&&shipFromCruise.focus&&shipFromCruise.cruiseLinks===0),shipFromCruise);
const mgl=await cruisePanel('2026','MGL2605');
ok('MGL2605 track click includes the CCHDO cruise page',!!(mgl&&!mgl.__err&&mgl.same&&mgl.links.some(s=>s==='CCHDO hydrographic data|https://cchdo.ucsd.edu/cruise/33H320260511')&&mgl.links.some(s=>s.startsWith('R2R cruise page|'))&&mgl.ext&&mgl.cite==='Hydrographic data: CCHDO (CC0). Checked 2026-12-15.'&&mgl.citeExt),mgl);
ok('a cruise without a CCHDO match shows no CCHDO credit',!!(skq&&skq.cite===''),skq&&skq.cite);
await ev(`(()=>{
  document.querySelectorAll('#mp-fleet-list input[data-fleet]:checked').forEach(el=>{if(el.checked)el.click()});
  const X=${P};
  const rec=(X.S.trkRecs||[]).find(r=>r.id==='MGL2605');
  const feat=rec&&(X.S.trkFC.features||[]).find(f=>f.properties&&f.properties.k===rec.k);
  const lines=feat&&feat.geometry&&feat.geometry.coordinates||[];
  let p=null;
  for(const line of lines){
    for(const pt of line){
      if(pt&&Math.abs(pt[0])<170&&Math.abs(pt[1])<80){p=pt;break}
    }
    if(p)break;
  }
  if(!p)return {err:'no point'};
  const raw=[Math.max(-180,p[0]-1),Math.max(-90,p[1]-1),Math.min(180,p[0]+1),Math.min(90,p[1]+1)].map(n=>n.toFixed(3)).join(',');
  const box=X.parseBoxParam(raw);
  if(!box)return {err:'bad box',raw};
  X.setCruiseBox(box,{refit:false,panel:true,history:'replace'});
  return {raw,cross:X.trackCrossesBox(feat.geometry,box)};
})()`);
await waitFor(`${P}.S.boxResult&&${P}.S.boxResult.ready&&(${P}.S.boxResult.rows||[]).some(r=>r.id==='MGL2605')`,20000);
await ev(`(()=>{${P}.S.boxShown=1000000;${P}.showBoxPanel(true);return true})()`);
await waitFor(`[...document.querySelectorAll('#mp-panel-body .mp-cruise-id')].some(el=>el.textContent==='MGL2605')`,10000);
const boxCchdo=await ev(`(()=>{
  const span=[...document.querySelectorAll('#mp-panel-body .mp-cruise-id')].find(el=>el.textContent==='MGL2605');
  if(!span)return {found:false};
  const row=span.closest('tr');
  const links=[...row.querySelectorAll('.mp-cruise-links a')].map(${plainLink});
  const rec=(${P}.S.boxResult.rows||[]).find(r=>r.id==='MGL2605');
  const want=rec?${P}.linkItems(rec).map(L=>L.label+'|'+L.href):[];
  const line=rec?${P}.csvLine(rec):'';
  const cites=document.querySelectorAll('#mp-panel-body [data-cchdo-cite]');
  const ext=[...row.querySelectorAll('.mp-cruise-links a')].every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener'));
  const citeEl=cites[0];
  let cite='';
  if(citeEl){const c=citeEl.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());cite=c.textContent;}
  const citeExt=!citeEl||[...citeEl.querySelectorAll('a')].every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener'));
  return {found:true,links,same:links.join('\\n')===want.join('\\n'),line,ext,cites:cites.length,cite,citeExt};
})()`);
const mglCsv=boxCchdo&&boxCchdo.line?parseCsv(boxCchdo.line)[0]:[];
ok('the box list and CSV include the MGL2605 CCHDO link',!!(boxCchdo&&boxCchdo.found&&boxCchdo.same&&boxCchdo.links.some(s=>s==='CCHDO hydrographic data|https://cchdo.ucsd.edu/cruise/33H320260511')&&boxCchdo.ext&&boxCchdo.citeExt&&boxCchdo.cites===1&&boxCchdo.cite==='Hydrographic data: CCHDO (CC0). Checked 2026-12-15.'&&mglCsv[mglCsv.length-1]==='https://cchdo.ucsd.edu/cruise/33H320260511'&&mglCsv.length===CSV_HEADER.split(',').length),boxCchdo);
const jas=await cruisePanel('2015','ASCA0415');
ok('a JASADCP track click shows the same links as linkItems',!!(jas&&!jas.__err&&jas.same&&jas.kind==='cruise'&&jas.id==='ASCA0415'&&jas.links.some(s=>s.startsWith('JASADCP cruise page|https://'))&&jas.ext),jas);
const ncei=await cruisePanel('2016','EX1601');
ok('an NCEI track click shows the same links as linkItems',!!(ncei&&!ncei.__err&&ncei.same&&ncei.kind==='cruise'&&ncei.id==='EX1601'&&ncei.links.some(s=>s.startsWith('NCEI page|https://www.ngdc.noaa.gov/'))&&ncei.ext),ncei);
const APPROX='Approximate straight connector between distant fixes. Not evidence the ship sailed that line.';
const connector=await ev(`(()=>{
  const rec=(${P}.S.trkRecs||[])[0];
  if(!rec)return {missing:true};
  const before=rec.note;
  ${P}.openTrackClick(rec,'trk-join');
  const note=(document.querySelector('#mp-panel-body [data-approx]')||{}).textContent||'';
  ${P}.openTrackClick(rec,'trk');
  const solid=(document.querySelector('#mp-panel-body [data-approx]')||{}).textContent||'';
  return {note,solid,untouched:rec.note===before&&!rec.matchLine};
})()`);
ok('a dashed connector click shows the approximate warning and leaves the shared track record unchanged',!!(connector&&connector.note===APPROX&&connector.solid===''&&connector.untouched),connector);
await waitFor(`${P}.S.tracksRecs&&${P}.S.tracksRecs.some(r=>r.id==='AE2403'&&r.lv==='A')&&${P}.S.cruiseById&&${P}.S.cruiseById.AE2403`,40000);
const matched=await ev(`(()=>{
  const rec=(${P}.S.tracksRecs||[]).find(r=>r.id==='AE2403');
  if(!rec)return {missing:true};
  const copy=${P}.matchedCopy(rec);
  ${P}.openCruise(copy);
  const root=document.getElementById('mp-panel-body');
  const plain=a=>{const c=a.cloneNode(true);c.querySelectorAll('.rv-newtab-sr').forEach(n=>n.remove());return c.textContent.trim()+'|'+(a.getAttribute('href')||'')};
  const links=[...root.querySelectorAll('[data-cruise-links] a')].map(plain);
  const anchors=[...root.querySelectorAll('[data-cruise-links] a')];
  return {
    source:(root.querySelector('[data-match-source]')||{}).textContent||'',
    caveat:(root.querySelector('[data-match-caveat]')||{}).textContent||'',
    links,
    ext:anchors.length>0&&anchors.every(a=>a.target==='_blank'&&(a.getAttribute('rel')||'').includes('noopener')),
    shared:!rec.matchLine&&!rec.r2r_url&&!rec.src,
    copyFlag:copy.matchLine===true
  };
})()`);
ok('a matched position line shows its match level, the caveat, and the stored R2R page',!!(matched&&!matched.__err&&matched.source==='Source: Schedule match from position reports, level A'&&matched.caveat==='A match means the ship was probably on this cruise, not proof that data were collected.'&&matched.links.some(s=>s==='R2R cruise page|https://www.rvdata.us/search/cruise/AE2403')&&matched.ext&&matched.shared&&matched.copyFlag&&matched.source.indexOf('AIS')<0),matched);

/* Short landscape phones and 200% text: overflow, tools toggle, and Legend/Layers hit targets. */
const MAP_BOX='map.html?year=2026&box=-140,25,-115,50';
const setRootFont=async pct=>{
  await ev(`document.documentElement.style.fontSize=${JSON.stringify(pct===200?'200%':'')}`);
  await sleep(120);
};
const phoneViewport=(w,h)=>w<=767.98||(w<=991.98&&h<=500);
const settleMap=async()=>{
  await ev(`window.scrollTo({top:0,left:0,behavior:'instant'});${P}.syncMapChrome()`);
  await sleep(220);
};
const bringIntoView=async id=>{
  await ev(`(()=>{
    const el=document.getElementById(${JSON.stringify(id)});
    if(!el)return;
    const r=el.getBoundingClientRect();
    const top=r.top+window.scrollY;
    const y=Math.max(0,Math.round(top-(window.innerHeight-r.height)/2));
    window.scrollTo({top:y,left:0,behavior:'instant'});
  })()`);
  await sleep(80);
};
const overflowFacts=()=>ev(`({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,ok:document.documentElement.scrollWidth<=document.documentElement.clientWidth})`);
const toolsToggleDisplay=()=>ev(`getComputedStyle(document.querySelector('.mp-tools-toggle')).display`);
const panelMinState=()=>ev(`document.getElementById('mp-panel-min').getAttribute('aria-expanded')`);
const setPanelExpanded=async open=>{
  const cur=await ev(`document.getElementById('mp-panel')&&!document.getElementById('mp-panel').hidden&&document.getElementById('mp-panel-min').getAttribute('aria-expanded')==='true'`);
  if(!!cur!==!!open){await click('mp-panel-min');await sleep(160)}
};
const cornerHits=async()=>{
  await bringIntoView('mp-legend-toggle');
  await bringIntoView('mp-layers-toggle');
  return ev(`(()=>{
  const nine=id=>{
    const el=document.getElementById(id);
    if(!el)return {ok:false,misses:[{hit:'missing'}]};
    const r=el.getBoundingClientRect();
    const insetX=Math.min(4,Math.max(1,r.width/4)),insetY=Math.min(4,Math.max(1,r.height/4));
    const xs=[r.left+insetX,(r.left+r.right)/2,r.right-insetX];
    const ys=[r.top+insetY,(r.top+r.bottom)/2,r.bottom-insetY];
    const misses=[];
    for(const x of xs)for(const y of ys){
      const n=document.elementFromPoint(x,y);
      if(!(n&&(n===el||el.contains(n))))misses.push({x:Math.round(x),y:Math.round(y),hit:n?(n.id||String(n.className)||n.tagName):null});
    }
    const inView=r.top>=0&&r.left>=0&&r.bottom<=window.innerHeight&&r.right<=window.innerWidth;
    return {ok:inView&&r.width>8&&r.height>8&&misses.length===0,misses,inView,w:Math.round(r.width),h:Math.round(r.height),t:Math.round(r.top),b:Math.round(r.bottom)};
  };
  return {leg:nine('mp-legend-toggle'),ly:nine('mp-layers-toggle')};
})()`);
};
const tapCenter=async id=>{
  await bringIntoView(id);
  const box=await ev(`(()=>{const r=document.getElementById(${JSON.stringify(id)}).getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  await mouse('mousePressed',box.x,box.y);
  await mouse('mouseReleased',box.x,box.y);
  await sleep(160);
};
const panelBodyOpen=(kind)=>ev(kind==='legend'
  ?`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-legend')).display!=='none'&&getComputedStyle(document.getElementById('mp-legend-body')).display!=='none'`
  :`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'&&getComputedStyle(document.getElementById('mp-layers')).display!=='none'&&getComputedStyle(document.getElementById('mp-layers-body')).display!=='none'`);
const panelBodyShut=(kind)=>ev(kind==='legend'
  ?`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-legend-body')).display==='none'`
  :`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='false'&&getComputedStyle(document.getElementById('mp-layers-body')).display==='none'`);
const closeCornerPanels=async()=>{
  if(await ev(`document.getElementById('mp-legend-toggle').getAttribute('aria-expanded')==='true'`)){await tapCenter('mp-legend-toggle')}
  if(await ev(`document.getElementById('mp-layers-toggle').getAttribute('aria-expanded')==='true'`)){await tapCenter('mp-layers-toggle')}
};
const checkCornerCycle=async(label,kind)=>{
  const before=await panelMinState();
  const toggle=kind==='legend'?'mp-legend-toggle':'mp-layers-toggle';
  await tapCenter(toggle);
  const opened=await panelBodyOpen(kind);
  const mid=await panelMinState();
  await tapCenter(toggle);
  const shut=await panelBodyShut(kind);
  const after=await panelMinState();
  ok(label+': '+kind+' tap opens and closes without changing details aria-expanded',!!(opened&&shut&&mid===before&&after===before),{opened,shut,before,mid,after});
};
await viewport(375,812,true);
await nav(MAP_BOX,800);
await waitFor(`${P}&&${P}.S.map&&!${P}.S.yearBusy&&${P}.S.box&&!document.getElementById('mp-panel').hidden`,40000);
await idle();await sleep(400);
const mobileCases=[];
for(const [w,h] of [[375,812],[390,844],[812,375],[844,390]]){
  for(const pct of [100,200]){
    for(const expanded of [true,false])mobileCases.push([w,h,pct,expanded]);
  }
}
for(const [w,h,pct,expanded] of mobileCases){
  await viewport(w,h,true);
  await setRootFont(pct);
  await setPanelExpanded(expanded);
  await closeCornerPanels();
  await settleMap();
  const tag=w+'x'+h+' '+pct+'% '+(expanded?'panel open':'panel minimized');
  const ov=await overflowFacts();
  ok(tag+': zero horizontal overflow',!!(ov&&ov.ok),ov);
  const tools=await toolsToggleDisplay();
  ok(tag+': map tools toggle is shown',tools==='block',tools);
  const hits=await cornerHits();
  ok(tag+': Legend and Layers pass a 9-point hit test',!!(hits&&hits.leg&&hits.leg.ok&&hits.ly&&hits.ly.ok),hits);
  await checkCornerCycle(tag,'legend');
  await checkCornerCycle(tag,'layers');
}
for(const [w,h,mobile] of [[768,1024,false],[1366,768,false]]){
  await viewport(w,h,mobile);
  await setRootFont(100);
  await setPanelExpanded(true);
  await closeCornerPanels();
  await settleMap();
  const tag=w+'x'+h+' 100%';
  const ov=await overflowFacts();
  ok(tag+': zero horizontal overflow',!!(ov&&ov.ok),ov);
  const tools=await toolsToggleDisplay();
  ok(tag+': map tools toggle stays hidden',tools==='none',tools);
  const hits=await cornerHits();
  ok(tag+': Legend and Layers pass a 9-point hit test',!!(hits&&hits.leg&&hits.leg.ok&&hits.ly&&hits.ly.ok),hits);
  await checkCornerCycle(tag,'legend');
  await checkCornerCycle(tag,'layers');
}
for(const [pw,ph,lw,lh] of [[375,812,812,375],[390,844,844,390]]){
  for(const expanded of [true,false]){
    await viewport(pw,ph,true);
    await setRootFont(100);
    await setPanelExpanded(expanded);
    await closeCornerPanels();
    await settleMap();
    const before=await panelMinState();
    await viewport(lw,lh,true);
    await settleMap();
    const landOv=await overflowFacts();
    const landTools=await toolsToggleDisplay();
    const landHits=await cornerHits();
    const landPanel=await panelMinState();
    ok(pw+'x'+ph+' to '+lw+'x'+lh+' '+(expanded?'open':'minimized')+': landscape keeps overflow, tools, hits, and panel state',
      !!(landOv&&landOv.ok&&landTools==='block'&&landHits&&landHits.leg.ok&&landHits.ly.ok&&landPanel===before),
      {landOv,landTools,landHits,landPanel,before});
    await viewport(pw,ph,true);
    await settleMap();
    const portOv=await overflowFacts();
    const portTools=await toolsToggleDisplay();
    const portHits=await cornerHits();
    const portPanel=await panelMinState();
    ok(lw+'x'+lh+' to '+pw+'x'+ph+' '+(expanded?'open':'minimized')+': portrait keeps overflow, tools, hits, and panel state',
      !!(portOv&&portOv.ok&&portTools==='block'&&portHits&&portHits.leg.ok&&portHits.ly.ok&&portPanel===before),
      {portOv,portTools,portHits,portPanel,before});
  }
}
for(const [w,h,wantPhone] of [[844,500,true],[844,501,false],[991,390,true],[992,390,false]]){
  await viewport(w,h,wantPhone);
  await setRootFont(100);
  await setPanelExpanded(true);
  await closeCornerPanels();
  await settleMap();
  const tag=w+'x'+h;
  const ov=await overflowFacts();
  const tools=await toolsToggleDisplay();
  const hits=await cornerHits();
  ok(tag+': breakpoint keeps overflow clear and the expected tools toggle',
    !!(ov&&ov.ok&&tools===(wantPhone?'block':'none')&&phoneViewport(w,h)===wantPhone&&(!wantPhone||(hits&&hits.leg.ok&&hits.ly.ok))),
    {ov,tools,hits,wantPhone});
}
await viewport(390,844,true);
await setRootFont(200);
await setPanelExpanded(true);
await closeCornerPanels();
await settleMap();
const keyBefore=await panelMinState();
await ev(`document.getElementById('mp-legend-toggle').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' '});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
await sleep(180);
ok('200% text: Space opens the legend from the keyboard',await panelBodyOpen('legend'));
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await sleep(180);
ok('200% text: Escape closes the legend and keeps details aria-expanded',!!(await panelBodyShut('legend')&&await panelMinState()===keyBefore&&await ev(`document.activeElement.id==='mp-legend-toggle'`)));
await ev(`document.getElementById('mp-layers-toggle').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' '});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
await sleep(180);
ok('200% text: Space opens Layers from the keyboard',await panelBodyOpen('layers'));
await ev(`document.getElementById('ly-ships').focus()`);
await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27,nativeVirtualKeyCode:27});
await sleep(180);
ok('200% text: Escape closes Layers and keeps details aria-expanded',!!(await panelBodyShut('layers')&&await panelMinState()===keyBefore&&await ev(`document.activeElement.id==='mp-layers-toggle'`)));
await setRootFont(100);

fails=t.done('map_prototype');
console.log('relay',JSON.stringify(relayStats));console.log(JSON.stringify(t.R.checks.map(c=>(c.pass?'PASS ':'FAIL ')+c.name+(c.info&&!c.pass?' '+JSON.stringify(c.info):''))
,null,0));
}finally{
t.close();
}
process.exit(fails?1:0);
