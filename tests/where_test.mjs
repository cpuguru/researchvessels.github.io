import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// "Where were ships?" (map_classic.html): Sailwx removed; cruise tracks on unless ?tracks=off; hostile track data; screenshots.
import fs from 'node:fs';
import { start, sleep, AUDIT } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8871/',XBASE=process.env.XBASE||'http://127.0.0.1:8873/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok,T,viewport,send}=t;
const clean=()=>T.errors.filter(e=>!/Failed to load resource|net::|ERR_|Failed to fetch[\s\S]*maplibre-gl/.test(e));
const ST=`({on:document.getElementById('trk-on').checked,n:+document.getElementById('trk-panel').dataset.tracks,st:document.getElementById('trk-status').innerText,
 none:document.getElementById('trk-none').innerText,state:document.getElementById('trk-none').getAttribute('data-state'),rec:document.getElementById('trk-recent').hidden?'':document.getElementById('trk-recent').innerText,
 y0:document.getElementById('y0').value,y1:document.getElementById('y1').value,yd:document.getElementById('y0').disabled,res:document.getElementById('results').innerText,
 dep:document.getElementById('dep-on').checked,depSt:document.getElementById('dep-status').innerText,u:location.search,
 sail:/sailwx|weather report|VOS|AIS-like|ship-days|historical positions/i.test(document.querySelector('main').innerText),kind:!!document.getElementById('kind'),
 pos:[...document.querySelectorAll('script[src]')].some(s=>/positions\\.js/.test(s.src))||performance.getEntriesByType('resource').some(r=>/positions\\.js/.test(r.name)),
 layers:window.__rvMapLayers||null})`;
const FOLD=`(()=>{
  const m=document.getElementById('map'),about=document.getElementById('trk-about'),tools=document.querySelector('.rv-map-tools');
  const resEl=document.getElementById('results');
  const r=m&&m.getBoundingClientRect();
  const rr=resEl&&resEl.getBoundingClientRect();
  const canvas=m&&m.querySelector('canvas');
  const order=about?m.compareDocumentPosition(about):0;
  const toolsAfter=tools?m.compareDocumentPosition(tools):0;
  const resAfter=resEl?m.compareDocumentPosition(resEl):0;
  return {
    top:r&&r.top, bottom:r&&r.bottom, height:r&&r.height, width:r&&r.width,
    vh:innerHeight, vw:innerWidth, y:scrollY,
    before:!!(about&&(order&Node.DOCUMENT_POSITION_FOLLOWING)),
    toolsAfter:!!(tools&&(toolsAfter&Node.DOCUMENT_POSITION_FOLLOWING)),
    resAfter:!!(resEl&&(resAfter&Node.DOCUMENT_POSITION_FOLLOWING)),
    resInTools:!!(tools&&resEl&&tools.contains(resEl)),
    resTop:rr&&rr.top, resW:rr&&rr.width,
    canvas:!!canvas, cw:canvas&&canvas.clientWidth, ch:canvas&&canvas.clientHeight,
    draw:!!document.getElementById('draw'), tm0:!!document.getElementById('tm0'),
    drawShown:!!(document.getElementById('draw')&&document.getElementById('draw').offsetParent),
    drawInTools:!!(tools&&document.getElementById('draw')&&tools.contains(document.getElementById('draw'))),
    drawHiddenWrap:!!(document.querySelector('[data-hidden-for-poc]')&&document.getElementById('draw')&&document.querySelector('[data-hidden-for-poc]').contains(document.getElementById('draw'))),
    year:document.getElementById('cm-year')&&document.getElementById('cm-year').value,
    res:!!resEl
  };
})()`;
await viewport(1280,800,false);
// Wait until every ship in the track index is in the recent-cruise list. A fixed sleep is not
// enough: the first map_classic.html load races MapLibre and can drop one of the large track files.
const allRec=s=>/Hugh R\. Sharp/.test(s.rec)&&/Atlantis/.test(s.rec)&&/Okeanos Explorer/.test(s.rec);
async function waitTracks(sess,path,ms=180000){
  const t0=Date.now();let s=null,reloaded=false;
  while(Date.now()-t0<ms){
    s=await sess.ev(ST);
    if(allRec(s))return s;
    if(!reloaded&&/imported cruise tracks drawn|could not be loaded/.test(s.st)){
      reloaded=true;await sess.nav(path,1500);continue}
    await sleep(400);
  }
  return s;
}
const YST=`(()=>{
  const tw=window.__rvTimeWindow;
  const y=document.getElementById('cm-year');
  const tot=document.getElementById('cm-win-totals');
  const list=window.__wwFeatures||[];
  const share=window.__rvMapShare?window.__rvMapShare():null;
  const q=share&&new URL(share.href).searchParams;
  const map=window.__rvMap;
  const vids=[...new Set(list.map(f=>f.properties&&f.properties.vid).filter(Boolean))].sort();
  const open=document.querySelector('#cm-win details.cm-win-ship[open]');
  return {
    year:y&&y.value,
    tw:tw&&tw.year,
    tot:tot&&tot.innerText,
    n:list.length,
    ships:tw&&Array.isArray(tw.rows)?tw.rows.length:0,
    bbox:share&&share.bbox,
    csv:tw&&tw.year?'ships-cruises-'+tw.year+'.csv':'ships-cruises-all-years.csv',
    st:document.getElementById('aisg-status')&&document.getElementById('aisg-status').innerText,
    ship:document.getElementById('cm-ship')&&document.getElementById('cm-ship').value,
    cruise:document.getElementById('cm-cruise')&&document.getElementById('cm-cruise').value,
    qYear:q&&q.get('year'),
    qShip:q&&q.get('ship'),
    qCruise:q&&q.get('cruise'),
    vids,
    cm:list.filter(f=>f.properties&&f.properties.cm===1).length,
    open:open&&open.getAttribute('data-vid'),
    drawn:open&&open.getAttribute('data-drawn'),
    nTrk:+(document.getElementById('trk-panel')&&document.getElementById('trk-panel').dataset.tracks||0),
    visHi:map&&map.getLayer&&map.getLayer('aisg-hi')&&map.getLayoutProperty('aisg-hi','visibility'),
    op:map&&map.getLayer&&map.getLayer('aisg')&&map.getPaintProperty('aisg','line-opacity'),
    presets:[...document.querySelectorAll('#results [data-bbox]')].map(b=>b.getAttribute('data-bbox'))
  };
})()`;
async function waitYearList(sess,ms=60000){
  const t0=Date.now();let s=null;
  while(Date.now()-t0<ms){
    s=await sess.ev(YST);
    if(s&&s.n>50&&s.ships>0&&/\d+ ship/.test(s.tot||''))return s;
    await sleep(400);
  }
  return s;
}
const DASH=/\u2013|\u2014/;
const mapHtml=fs.readFileSync(__ROOT+'map_classic.html','utf8');
const tracksHtml=fs.readFileSync(__ROOT+'tracks.html','utf8');
ok('map_classic.html has no PostGIS / ST_Intersects mockup text',!/PostGIS|ST_Intersects/.test(mapHtml));
ok('map_classic.html has a Copy link button and no innerHTML writes',/id="copy-link"/.test(mapHtml)&&/Copy link/.test(mapHtml)&&!/\.innerHTML\s*=/.test(mapHtml));
ok('map_classic.html Copy link and results wording have no em or en dash',
  !DASH.test((mapHtml.match(/id="copy-link"[^>]*>[^<]+/)||[''])[0])
  &&!DASH.test((mapHtml.match(/Results list ships[\s\S]{0,500}/)||[''])[0]));
ok('map_classic.html map container appears before the long explanatory text',
  mapHtml.indexOf('id="map"')>=0
  &&mapHtml.indexOf('id="map"')<mapHtml.indexOf('id="trk-about"')
  &&mapHtml.indexOf('id="map"')<mapHtml.indexOf('About this data')
  &&mapHtml.indexOf('id="trk-about"')>mapHtml.indexOf('id="map-about"'));
ok('map_classic.html This area / Results panel follows the map container, not the side tools',
  mapHtml.indexOf('id="map"')>=0
  &&mapHtml.indexOf('id="results"')>mapHtml.indexOf('id="map"')
  &&mapHtml.indexOf('id="results"')<mapHtml.indexOf('class="rv-map-tools"')
  &&mapHtml.indexOf('textContent=\'This area\'')>=0);
ok('map year help says Next after the newest year selects All years',
  /id="map-year-help"[^>]*>Arrows step one year\. Next after the newest year selects All years\.<\/span>/.test(mapHtml)
  &&/aria-describedby="map-year-help"/.test(mapHtml)
  &&!DASH.test((mapHtml.match(/id="map-year-help"[^>]*>[^<]+/)||[''])[0]));
ok('map_classic.html keeps About this data wording, collapse controls, and map.resize',
  /id="map-about-btn"/.test(mapHtml)&&/aria-controls="map-about"/.test(mapHtml)
  &&/Year defaults to 2024\. All years remains an option\. The year list is built from the years present in the imported cruise tracks\. Cruise tracks \(R2R \/ NCEI\) are on when the page opens\. Active uncrewed deployments are on when the page opens\. The uncrewed controls and the month window tools stay hidden while the proof of concept is refined\./.test(mapHtml)
  &&/Cruise tracks, not positions\./.test(mapHtml)
  &&/map\.resize\(\)/.test(mapHtml)
  &&!DASH.test((mapHtml.match(/About this data[\s\S]{0,200}/)||[''])[0]));
ok('map_classic.html has labelled time sliders, play/pause, speed, and the honest cruise-timing note',
  /id="tm0"/.test(mapHtml)&&/id="tm1"/.test(mapHtml)&&/id="time-play"/.test(mapHtml)&&/id="time-speed"/.test(mapHtml)
  &&/for="tm0"/.test(mapHtml)&&/for="tm1"/.test(mapHtml)&&/for="time-speed"/.test(mapHtml)
  &&/Play this cruise/.test(mapHtml)
  &&/Playback follows track order; timing is not to scale\./.test(mapHtml)
  &&!DASH.test((mapHtml.match(/id="time-help"[\s\S]{0,800}/)||[''])[0])
  &&!DASH.test((mapHtml.match(/Playback follows track order[\s\S]{0,80}/)||[''])[0]));
ok('tracks.html is a legacy stub that redirects to map.html with cruise tracks on',
  /name="rv-legacy-stub"/.test(tracksHtml)&&/content="noindex"/.test(tracksHtml)
  &&/meta http-equiv="refresh" content="0;url=\/map.html\?tracks=on"/.test(tracksHtml)
  &&/data-target="\/map.html\?tracks=on"/.test(tracksHtml)
  &&/href="\/map.html\?tracks=on"/.test(tracksHtml)
  &&/legacy-redirect\.js/.test(tracksHtml)
  &&!/PostGIS|ST_Intersects|Sailwx|SailWX|sailwx/.test(tracksHtml)
  &&!DASH.test(tracksHtml));
// default state
let feedReq=[];T.handlers.push(m=>{if(m.method==='Network.requestWillBeSent'&&/gliders\.ioos\.us|erddap/.test(m.params.request.url))feedReq.push(m.params.request.url)});
await nav('map_classic.html',2000);
let s=await ev(ST);
ok('map_classic.html: cruise tracks are on by default',s.on===true&&!/^Off/.test(s.st),s.st);
ok('map_classic.html: no Sailwx UI, text, position-type filter or positions.js load',!s.sail&&!s.kind&&!s.pos,{sail:s.sail,kind:s.kind,pos:s.pos});
ok('map_classic.html: Results text does not claim a PostGIS backend',!/PostGIS|ST_Intersects/.test(s.res)&&!(await ev(`/PostGIS|ST_Intersects/.test(document.querySelector('main').innerText)`)));
ok('map_classic.html: Copy link button is present',await ev(`(()=>{const b=document.getElementById('copy-link');return !!b&&b.tagName==='BUTTON'&&b.type==='button'&&b.textContent==='Copy link'})()`));
const yearDraw=await ev(`(()=>{
  const y=document.getElementById('cm-year');
  const draw=document.getElementById('draw');
  const clear=document.getElementById('clear');
  const copy=document.getElementById('copy-link');
  const hid=document.querySelector('[data-hidden-for-poc]');
  const tools=document.querySelector('.rv-map-tools');
  const all=y&&[...y.options].find(o=>o.value==='');
  return {
    year:y&&y.value,
    all:!!(all&&all.textContent==='All years'),
    draw:draw&&draw.textContent,
    drawShown:!!(draw&&draw.offsetParent),
    clearShown:!!(clear&&clear.offsetParent),
    copyShown:!!(copy&&copy.offsetParent),
    inTools:!!(tools&&draw&&tools.contains(draw)&&clear&&tools.contains(clear)&&copy&&tools.contains(copy)),
    inHid:!!(hid&&draw&&hid.contains(draw)),
    timeShown:!!(document.getElementById('time-panel')&&document.getElementById('time-panel').offsetParent),
    want:window.__rvMapParse&&window.__rvMapParse.twWantYear(null)
  };
})()`);
ok('Year defaults to 2024 with All years listed, and Draw/Clear/Copy are visible in the right-hand column',
  yearDraw&&yearDraw.year==='2024'&&yearDraw.all&&yearDraw.draw==='Draw an area'
  &&yearDraw.drawShown&&yearDraw.clearShown&&yearDraw.copyShown
  &&yearDraw.inTools&&yearDraw.inHid===false&&yearDraw.timeShown===false
  &&yearDraw.want==='2024',
  yearDraw);
ok('map_classic.html: time slider and playback controls are labelled and keyboard-ready',
  await ev(`(()=>{
    const a=document.getElementById('tm0'),b=document.getElementById('tm1'),p=document.getElementById('time-play'),s=document.getElementById('time-speed');
    const la=document.querySelector('label[for="tm0"]'),lb=document.querySelector('label[for="tm1"]'),ls=document.querySelector('label[for="time-speed"]');
    return !!(a&&b&&p&&s&&la&&lb&&ls)
      &&a.type==='range'&&b.type==='range'&&p.tagName==='BUTTON'&&s.tagName==='SELECT'
      &&p.getAttribute('aria-pressed')==='false'&&p.textContent==='Play'
      &&document.getElementById('time-label')&&document.getElementById('time-help')
      &&document.getElementById('cruise-play').hidden===true;
  })()`));
ok('map_classic.html: clear "No track data yet" note for the other vessels',s.state==='no-track-data'&&/No track data yet for the other [\d,]+ vessels/.test(s.none),s.none);
ok('map_classic.html: uncrewed layer is on by default and requests the glider feed',s.dep===true&&!/^Off/.test(s.depSt)&&feedReq.length>0,{dep:s.dep,depSt:s.depSt,feedReq:feedReq.length});
await nav('map_classic.html?uncrewed=off',2000);s=await ev(ST);
const offFeed=await ev(`[...performance.getEntriesByType('resource')].some(r=>/gliders\\.ioos\\.us/.test(r.name))`);
ok('?uncrewed=off turns the uncrewed layer off and does not call the live glider feed',s.dep===false&&/^Off/.test(s.depSt)&&offFeed===false,{dep:s.dep,depSt:s.depSt,offFeed});
await nav('map_classic.html',2000);s=await ev(ST);
ok('map_classic.html: no JS errors; links audit clean',clean().length===0&&(await ev(AUDIT)).bad.length===0,clean());
let fold1280=await ev(FOLD);
for(let i=0;i<20&&!(fold1280&&fold1280.canvas);i++){await sleep(200);fold1280=await ev(FOLD)}
ok('map_classic.html at 1280x800: map is fully in the first viewport, before About this data',
  fold1280&&fold1280.top>=0&&fold1280.bottom<=fold1280.vh&&fold1280.y===0
  &&fold1280.before&&fold1280.toolsAfter&&fold1280.canvas
  &&fold1280.draw&&fold1280.tm0&&fold1280.res
  &&fold1280.drawShown&&fold1280.drawInTools&&fold1280.drawHiddenWrap===false
  &&fold1280.year==='2024'
  &&fold1280.cw>100&&Math.abs(fold1280.cw-fold1280.width)<4,
  fold1280);
ok('map_classic.html at 1280x800: This area / Results sits below the map at map-column width',
  fold1280&&fold1280.resAfter&&fold1280.resInTools===false
  &&fold1280.resTop>=fold1280.bottom-1
  &&Math.abs(fold1280.resW-fold1280.width)<8,
  fold1280);
await viewport(1280,900,false);
const parsed=await ev(`(()=>{const P=window.__rvMapParse;if(!P)return {missing:true};return {
  bbox:P.parseBbox('-76,36,-72,40'),
  badBbox:P.parseBbox('<img src=x onerror=window.__pwn=1>'),
  junkBbox:P.parseBbox('1,2,3'),
  clampBbox:P.parseBbox('-200,-100,200,100'),
  inverted:P.parseBbox('10,10,0,0'),
  layers:P.parseLayers('tracks,evil,ais,nope,uncrewed'),
  none:P.parseLayers('bogus,javascript:alert(1)'),
  v:P.knownVessel('MV-0423'),
  badV:P.knownVessel('MV-9999'),
  xssV:P.knownVessel('MV-0423<img>'),
  lat:P.parseLat('999'),
  lon:P.parseLon('200'),
  z:P.parseZoom('-3'),
  y:P.parseYear('abc'),
  y2:P.parseYear('2024'),
  y3:P.parseYear('3000'),
  m:P.parseMonth('2024-06'),
  mBad:P.parseMonth('2024-13'),
  mXss:P.parseMonth('<img>'),
  mZero:P.parseMonth('2024-00'),
  spd:P.parseSpeed('99',P.TIME_SPEEDS,2),
  spd2:P.parseSpeed('4',P.TIME_SPEEDS,2),
  pi:P.parsePointIndex('-3'),
  pi2:P.parsePointIndex('12'),
  pc:P.parseCruiseKey('MV-0423:HRS2510'),
  pcBad:P.parseCruiseKey('MV-9999:HRS2510'),
  pcXss:P.parseCruiseKey('MV-0423:<img>'),
  filter:window.__rvTime&&window.__rvTime.featureOverlaps({dates:'2024-06-20 to 2024-10-17',year:2024},P.parseMonth('2024-07'),P.parseMonth('2024-07')),
  miss:window.__rvTime&&window.__rvTime.featureOverlaps({dates:'2024-06-20 to 2024-10-17',year:2024},P.parseMonth('2024-01'),P.parseMonth('2024-01')),
  ncei:window.__rvTime&&window.__rvTime.spanMonths('2008-09-08 to 2008-09-22 · Mapping Operations Shakedown',2008),
  yearOnly:window.__rvTime&&window.__rvTime.spanMonths('',2024)
}})()`);
ok('URL param sanitization clamps numbers, drops unknown layers, and checks vessel ids',
  parsed&&parsed.bbox&&parsed.bbox.join(',')==='-76,36,-72,40'
  &&parsed.badBbox===null&&parsed.junkBbox===null&&parsed.inverted===null
  &&parsed.clampBbox&&parsed.clampBbox.join(',')==='-180,-90,180,90'
  &&parsed.layers&&parsed.layers.join(',')==='tracks,ais,uncrewed'
  &&parsed.none&&parsed.none.length===0
  &&parsed.v==='MV-0423'&&parsed.badV===''&&parsed.xssV===''
  &&parsed.lat===85&&parsed.lon===179&&parsed.z===0.5
  &&parsed.y===null&&parsed.y2===2024&&parsed.y3===null,
  parsed);
ok('time params: month parse, speed allowlist, cruise key check, and month overlap',
  parsed&&parsed.m===2024*12+5&&parsed.mBad===null&&parsed.mXss===null&&parsed.mZero===null
  &&parsed.spd===2&&parsed.spd2===4&&parsed.pi===null&&parsed.pi2===12
  &&parsed.pc&&parsed.pc.vid==='MV-0423'&&parsed.pc.cid==='HRS2510'
  &&parsed.pcBad===null&&parsed.pcXss===null
  &&parsed.filter===true&&parsed.miss===false
  &&parsed.ncei&&parsed.ncei[0]===2008*12+8&&parsed.ncei[1]===2008*12+8
  &&parsed.yearOnly&&parsed.yearOnly[0]===2024*12&&parsed.yearOnly[1]===2024*12+11,
  parsed);
await shot('map_default_1280.png',false);
// map canvas actually has the track layer with features
const lay=await ev(`(()=>{const m=document.querySelector('#map');return !!m.querySelector('canvas')})()`);
ok('map canvas present',lay);
// off switch via URL, and toggling writes the URL
await nav('map_classic.html?tracks=off',5000);s=await ev(ST);
ok('?tracks=off starts with tracks off; status says Off; nothing drawn; years disabled',!s.on&&s.n===0&&/^Off/.test(s.st)&&s.yd,s);
await ev(`(()=>{const c=document.getElementById('trk-on');c.click()})()`);
s=await waitTracks(t,'map_classic.html?tracks=on');
ok('turning tracks on draws them and writes tracks=on',s.on&&s.n>0&&/tracks=on/.test(s.u)&&!/tracks=off/.test(s.u),{u:s.u,n:s.n,st:s.st});
ok('map_classic.html: most recent imported cruise per tracked ship listed, labelled as not live',/Hugh R\. Sharp/.test(s.rec)&&/Atlantis/.test(s.rec)&&/Okeanos Explorer/.test(s.rec)&&/not a live position/.test(s.rec),s.rec);
const pop=await ev(`(()=>{
  const fc=RV.tracksFor('MV-0423');const sample=fc&&fc.features[0];if(!sample||!window.__rvTrackPopup)return {missing:true};
  const p=sample.properties;
  const box=window.__rvTrackPopup({vid:'MV-0423',cid:p.cruise_id,year:p.year,dates:p.dates,route:p.route,type:p.type,cs:p.chief_scientist,doi:p.doi,src:'r2r',label:'R2R cruise navigation (CC0)'});
  const ncei=window.__rvTrackPopup({vid:'MV-0751',cid:'EX0801',year:2008,dates:'2008-09-08 to 2008-09-22',route:'Seattle, Washington to Seattle, Washington',src:'ncei',url:'https://www.ngdc.noaa.gov/ships/okeanos_explorer/EX0801_mb.html',label:'NCEI / NOAA Ocean Exploration ship navigation (public domain)'});
  const hostile=window.__rvTrackPopup({vid:'MV-0423',cid:'HRS9999<img src=x onerror=window.__pwn=1>',dates:'<b>x</b>',url:'javascript:alert(1)',src:'r2r'});
  const empty=window.__rvTrackPopup({vid:'MV-0423',src:'ncei'});
  const links=el=>[...el.querySelectorAll('a')].map(a=>({h:a.getAttribute('href'),t:a.textContent,rel:a.getAttribute('rel')||'',target:a.getAttribute('target')||''}));
  return {
    text:box.innerText, html:box.innerHTML, links:links(box), img:!!box.querySelector('img'),
    nceiText:ncei.innerText, nceiLinks:links(ncei),
    hText:hostile.innerText, hLinks:links(hostile), hImg:!!hostile.querySelector('img,b,script'), pwn:window.__pwn||null,
    emptyText:empty.innerText, emptyLinks:links(empty)
  };
})()`);
ok('cruise-track popup shows stored fields only, with vessel and R2R links',
  pop&&/Hugh R\. Sharp/.test(pop.text||'')&&/Cruise HRS/.test(pop.text||'')&&/Route:/.test(pop.text||'')&&/Source: R2R/.test(pop.text||'')
  &&pop.links.some(l=>l.h==='/vessels/MV-0423.html'&&!l.target)
  &&pop.links.some(l=>/^https:\/\/www\.rvdata\.us\/search\/cruise\/[A-Za-z0-9_-]+$/.test(l.h)&&l.target==='_blank'&&l.rel==='noopener'&&/^R2R cruise page/.test(l.t))
  &&pop.links.some(l=>/^https:\/\/doi\.org\/10\.\d{4,9}\//.test(l.h)&&l.target==='_blank'&&l.rel==='noopener'&&l.t==='DOI')
  &&!pop.img,{text:(pop&&pop.text||'').slice(0,240),links:pop&&pop.links});
ok('cruise-track popup has Play this cruise and the honest timing note',
  pop&&/Play this cruise/.test(pop.text||'')&&/Playback follows track order; timing is not to scale/.test(pop.text||'')
  &&!DASH.test(pop.text||'')
  &&(await ev(`(()=>{const fc=RV.tracksFor('MV-0423');const sample=fc&&fc.features[0];const box=window.__rvTrackPopup({vid:'MV-0423',cid:sample.properties.cruise_id,year:sample.properties.year,dates:sample.properties.dates,src:'r2r'});const btn=box.querySelector('[data-play-cruise]');return btn&&btn.tagName==='BUTTON'&&btn.getAttribute('type')==='button'&&btn.getAttribute('data-play-cruise')==='MV-0423'&&btn.getAttribute('data-play-cid')===String(sample.properties.cruise_id)&&box.querySelector('[data-play-note]')&&!box.querySelector('img,script,[onerror]')})()`)),
  {text:(pop&&pop.text||'').slice(0,400)});
ok('NCEI track popup uses the stored NCEI url and does not invent an R2R link',
  pop&&/Okeanos Explorer/.test(pop.nceiText||'')&&/Source: NCEI/.test(pop.nceiText||'')
  &&pop.nceiLinks.some(l=>l.h==='https://www.ngdc.noaa.gov/ships/okeanos_explorer/EX0801_mb.html'&&l.target==='_blank'&&l.rel==='noopener'&&/^NCEI page/.test(l.t))
  &&!pop.nceiLinks.some(l=>/rvdata\.us/.test(l.h))
  &&!/NCEI page/.test(pop.emptyText||'')&&pop.emptyLinks.every(l=>!/ncei|ngdc|rvdata/.test(l.h||'')),
  {nceiText:pop&&pop.nceiText,nceiLinks:pop&&pop.nceiLinks,empty:pop&&pop.emptyText});
ok('hostile cruise properties stay text in the popup, with no javascript: link',
  pop&&/HRS9999<img src=x/.test(pop.hText||'')&&/<b>x<\/b>/.test(pop.hText||'')&&!pop.hImg&&!pop.pwn
  &&pop.hLinks.every(l=>!/^\s*(javascript|data|vbscript):/i.test(l.h||''))
  &&!pop.hLinks.some(l=>/HRS9999/.test(l.h||'')),
  {hText:pop&&pop.hText,hLinks:pop&&pop.hLinks,pwn:pop&&pop.pwn});
const copied=await ev(`(async()=>{
  const btn=document.getElementById('copy-link');
  let called='';
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(s){called=s;return Promise.resolve()}}});
  btn.click();
  await Promise.resolve();
  await Promise.resolve();
  let u=null;try{u=new URL(called)}catch(err){return {called,label:btn.textContent}}
  return {label:btn.textContent, tracks:u.searchParams.get('tracks'), layers:u.searchParams.get('layers'), path:u.pathname, called};
})()`);
ok('Copy link writes a URL with the current layer state',
  copied&&copied.label==='Copied'&&copied.tracks==='on'&&/tracks/.test(copied.layers||'')&&String(copied.path||'').endsWith('map_classic.html'),
  copied);
const recLinks=await ev(`[...document.querySelectorAll('#trk-recent a')].map(a=>a.textContent+'|'+a.getAttribute('href')+'|'+(a.target||'')+'|'+(a.rel||''))`);
const jasIdx=JSON.parse(fs.readFileSync(__ROOT+'data/jasadcp_tracks/index.json','utf8'));
const jasShipIds=new Set([...Object.keys(jasIdx.ships||{}),...Object.keys(jasIdx.uncertain_ships||{})]);
const trackedIds=new Set(Object.keys(JSON.parse(fs.readFileSync(__ROOT+'data/track_index.json','utf8')).tracks||{}));
const recentShips=trackedIds.size+[...jasShipIds].filter(id=>!trackedIds.has(id)).length;
const vesselLinks=recLinks.filter(l=>/^\|\/vessels\/MV-\d{4}\.html\|\|$/.test(l.slice(l.indexOf('|'))));
const r2rLinks=recLinks.filter(l=>/^R2R cruise page(?: \(opens in new tab\))?\|https:\/\/www\.rvdata\.us\/search\/cruise\/[A-Za-z0-9_-]+\|_blank\|noopener$/.test(l));
const jasLinks=recLinks.filter(l=>/^JASADCP cruise page(?: \(opens in new tab\))?\|https:\/\/uhslc\.soest\.hawaii\.edu\/sadcp\/DATABASE\/\d+\.html\|_blank\|noopener$/.test(l));
ok('recent-cruise links: vessel pages same tab, R2R and JASADCP cruise pages new tab noopener',vesselLinks.length===recentShips&&r2rLinks.length>=1&&jasLinks.length>=1, {ships:recentShips,vessels:vesselLinks.length,r2r:r2rLinks.length,jas:jasLinks.length});
ok('map_classic.html: year filter enabled from track years',!s.yd&&/^\d{4}$/.test(s.y0)&&/^\d{4}$/.test(s.y1)&&+s.y0<=+s.y1,s);
await ev(`document.getElementById('trk-on').click()`);await sleep(800);s=await ev(ST);
ok('turning tracks off writes ?tracks=off',!s.on&&s.n===0&&/tracks=off/.test(s.u),s.u);
await nav('map_classic.html?layer=tracks',2000);s=await waitTracks(t,'map_classic.html?layer=tracks');
ok('old ?layer=tracks links still show tracks',s.on&&s.n>0,s.st);
// area + years
await nav('map_classic.html?tracks=on&bbox=-76,36,-72,40&year=all',2000);s=await waitTracks(t,'map_classic.html?tracks=on&bbox=-76,36,-72,40&year=all');
const ncei=await ev(`[...document.querySelectorAll('#trk-results a')].filter(a=>/ncei\\.noaa\\.gov/.test(a.href)).map(a=>a.getAttribute('href'))`);
ok('Mid-Atlantic box lists ships whose tracks cross it, with year ranges and NCEI search links',/Imported cruise tracks crossing this area/.test(s.res)&&/Hugh R\. Sharp · \d+ cruises \(\d{4}(?:-\d{4})?\)/.test(s.res)&&ncei.length>=1&&ncei.every(h=>/^https:\/\/www\.ncei\.noaa\.gov\/access\/search\/data-search\/all\?text=/.test(h)),{res:s.res.slice(0,400),ncei:ncei.slice(0,2)});
await shot('map_midatlantic_1280.png',false);
await ev(`document.querySelector('[data-bbox="-98,18,-80,31"]').click()`);await sleep(2500);s=await ev(ST);
ok('Gulf of Mexico preset (replaces German Bight) lists all three tracked ships',/Hugh R\. Sharp · \d+ cruises/.test(s.res)&&/Atlantis · \d+ cruises/.test(s.res)&&/Okeanos Explorer · \d+ cruises/.test(s.res)&&!(await ev(`!!document.querySelector('[data-bbox="5,53.5,9,56"]')`)),s.res.slice(0,400));
await shot('map_gulf_of_mexico_1280.png',false);
await nav('map_classic.html?tracks=on&bbox=-160,18,-154,23&y0=2024&y1=2025&year=all',2000);s=await waitTracks(t,'map_classic.html?tracks=on&bbox=-160,18,-154,23&y0=2024&y1=2025&year=all');
const exp=await ev(`(()=>{let n=0;for(const id of RV.trackIds()){const fc=RV.tracksFor(id);if(fc)n+=fc.features.filter(f=>f.properties.year>=2024&&f.properties.year<=2025).length}return n})()`);
ok('?y0=2024&y1=2025 filters drawn tracks to those years ('+s.n+' = '+exp+')',s.y0==='2024'&&s.y1==='2025'&&s.n===exp&&/2024 to 2025/.test(s.res),{n:s.n,exp,res:s.res.slice(0,200)});
await nav('map_classic.html?tracks=on&bbox=-160,18,-154,23&y0=2024&y1=2024&t0=2024-01&t1=2024-01&ais=off&aisg=off',2000);
s=await waitTracks(t,'map_classic.html?tracks=on&bbox=-160,18,-154,23&y0=2024&y1=2024&t0=2024-01&t1=2024-01&ais=off&aisg=off');
const jan=await ev(`(()=>{
  const T=window.__rvTime,P=window.__rvMapParse,m=P.parseMonth('2024-01');
  let n=0,all=0;
  for(const id of RV.trackIds()){
    const fc=RV.tracksFor(id);if(!fc)continue;
    all+=fc.features.filter(f=>f.properties.year===2024||f.properties.year==='2024').length;
    n+=T.filterCruises(fc.features,m,m,2024,2024).length;
  }
  const pan=document.getElementById('time-panel');
  return {n,all,drawn:+document.getElementById('trk-panel').dataset.tracks,t0:pan.getAttribute('data-t0'),t1:pan.getAttribute('data-t1'),label:document.getElementById('time-label').innerText,y0:document.getElementById('y0').value,y1:document.getElementById('y1').value};
})()`);
ok('time slider January 2024 is inside From/To 2024 and draws only overlapping cruises',
  jan&&jan.y0==='2024'&&jan.y1==='2024'&&jan.t0==='2024-01'&&jan.t1==='2024-01'
  &&jan.drawn===jan.n&&jan.n<jan.all&&jan.n>=0
  &&/January 2024/.test(jan.label||'')&&!DASH.test(jan.label||''),
  jan);
await ev(`(()=>{const a=document.getElementById('y0'),b=document.getElementById('y1');
  for(const s of [a,b]){if(![...s.options].some(o=>o.value==='2001')){const o=document.createElement('option');o.value='2001';o.textContent='2001';s.append(o)}}
  a.value='2001';b.value='2001';a.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(600);s=await ev(ST);
ok('an empty year range says no tracks cross and that other ships have no data yet',/None of the imported tracks cross this box/.test(s.res)&&/no track data yet/i.test(s.res),s.res.slice(0,300));
await nav('map_classic.html?tracks=off&bbox=-76,36,-72,40',5000);s=await ev(ST);
ok('area search with tracks off explains that tracks are off',/Cruise tracks are off/.test(s.res),s.res.slice(0,200));
await nav('map_classic.html?layer=uncrewed',8000);s=await ev(ST);
ok('?layer=uncrewed still turns on the uncrewed layer (cruise tracks stay on unless tracks=off)',s.dep&&s.on===true&&!/^Off/.test(s.depSt),{dep:s.dep,on:s.on,depSt:s.depSt.slice(0,120)});
// shareable URL round-trip: bbox, years, layers, vessel, and camera
await nav('map_classic.html?tracks=on&bbox=-76,36,-72,40&y0=2024&y1=2025&layers=tracks&ais=off&aisg=off&vessel=MV-0423&lon=-74&lat=38&z=5&year=all',2000);
s=await waitTracks(t,'map_classic.html?tracks=on&bbox=-76,36,-72,40&y0=2024&y1=2025&layers=tracks&ais=off&aisg=off&vessel=MV-0423&lon=-74&lat=38&z=5&year=all');
const round=await ev(`(()=>{
  const m=window.__rvMap,c=m&&m.getCenter&&m.getCenter();
  const share=window.__rvMapShare?window.__rvMapShare():null;
  return {
    on:document.getElementById('trk-on').checked,
    ais:document.getElementById('ais-on').checked,
    aisg:document.getElementById('aisg-on').checked,
    dep:document.getElementById('dep-on').checked,
    y0:document.getElementById('y0').value,
    y1:document.getElementById('y1').value,
    res:document.getElementById('results').innerText.slice(0,240),
    z:m&&m.getZoom&&m.getZoom(),
    lon:c&&c.lng,lat:c&&c.lat,
    want:share&&share.want,
    layers:share&&share.layers
  };
})()`);
ok('shareable URL restores tracks, bbox, years, AIS off, worldwide AIS off, vessel, and camera',
  round&&round.on&&round.ais===false&&round.aisg===false&&round.dep===false
  &&round.y0==='2024'&&round.y1==='2025'
  &&/This area/.test(round.res||'')
  &&round.want==='MV-0423'
  &&round.layers&&round.layers.indexOf('tracks')>=0&&round.layers.indexOf('ais')<0
  &&typeof round.z==='number'&&Math.abs(round.z-5)<0.6
  &&typeof round.lon==='number'&&Math.abs(round.lon-(-74))<1
  &&typeof round.lat==='number'&&Math.abs(round.lat-38)<1,
  round);
await nav('map_classic.html?tracks=on&y0=2024&y1=2024&t0=2024-03&t1=2024-06&tspd=4&ais=off&aisg=off',2000);
s=await waitTracks(t,'map_classic.html?tracks=on&y0=2024&y1=2024&t0=2024-03&t1=2024-06&tspd=4&ais=off&aisg=off');
const timeUrl=await ev(`(()=>{
  const pan=document.getElementById('time-panel');
  const share=window.__rvMapShare?window.__rvMapShare():null;
  const q=share&&new URL(share.href).searchParams;
  return {
    t0:pan.getAttribute('data-t0'),t1:pan.getAttribute('data-t1'),
    speed:document.getElementById('time-speed').value,
    play:document.getElementById('time-play').getAttribute('aria-pressed'),
    label:document.getElementById('time-label').innerText,
    qt0:q&&q.get('t0'),qt1:q&&q.get('t1'),qspd:q&&q.get('tspd'),qplay:q&&q.get('tplay')
  };
})()`);
ok('shareable URL restores the time window and non-default speed',
  timeUrl&&timeUrl.t0==='2024-03'&&timeUrl.t1==='2024-06'&&timeUrl.speed==='4'
  &&timeUrl.play==='false'&&timeUrl.qt0==='2024-03'&&timeUrl.qt1==='2024-06'&&timeUrl.qspd==='4'&&!timeUrl.qplay
  &&/March 2024 to June 2024/.test(timeUrl.label||''),
  timeUrl);
const cruisePlay=await ev(`(()=>{
  const fc=RV.tracksFor('MV-0423');
  const f=(fc&&fc.features||[]).find(x=>x.properties&&x.properties.year===2024)||(fc&&fc.features[0]);
  if(!f||!window.__rvTime)return {missing:true};
  const ok=window.__rvTime.startCruise('MV-0423',f.properties.cruise_id,0,false);
  const pan=document.getElementById('time-panel');
  const box=document.getElementById('cruise-play');
  const share=window.__rvMapShare?window.__rvMapShare():null;
  const q=share&&new URL(share.href).searchParams;
  const P=window.__rvTime.PLAY;
  return {
    ok,cid:f.properties.cruise_id,
    hidden:box.hidden,
    note:document.getElementById('cruise-play-note').innerText,
    status:document.getElementById('cruise-play-status').innerText,
    dc:pan.getAttribute('data-cruise'),
    pc:q&&q.get('pc'),pi:q&&q.get('pi'),cplay:q&&q.get('cplay'),
    n:P.n,i:P.i,playing:!!P.playing,vid:P.vid,
    tog:document.getElementById('cruise-play-toggle').textContent,
    stop:document.getElementById('cruise-play-stop').textContent
  };
})()`);
ok('Play this cruise shows the honest timing note and shareable pc param, without autoplay',
  cruisePlay&&cruisePlay.ok&&cruisePlay.hidden===false
  &&/Playback follows track order; timing is not to scale/.test(cruisePlay.note||'')
  &&!DASH.test(cruisePlay.note||'')
  &&cruisePlay.pc==='MV-0423:'+cruisePlay.cid
  &&cruisePlay.vid==='MV-0423'&&cruisePlay.n>=2&&cruisePlay.i===0&&cruisePlay.playing===false
  &&!cruisePlay.cplay
  &&/Play cruise/.test(cruisePlay.tog||'')&&/Stop cruise/.test(cruisePlay.stop||''),
  cruisePlay);
await nav('map_classic.html?t0=nope&t1=2024-13&tplay=evil&tspd=99&pc=MV-9999:HRS1&pi=-3&cplay=1&cspd=7',2500);
const hostileTime=await ev(`(()=>{
  const P=window.__rvMapParse,T=window.__rvTime,pan=document.getElementById('time-panel');
  const q=new URL(location.href).searchParams;
  return {
    t0:pan.getAttribute('data-t0'),t1:pan.getAttribute('data-t1'),
    playing:pan.getAttribute('data-playing'),cruise:pan.getAttribute('data-cruise'),
    speed:document.getElementById('time-speed').value,
    hidden:document.getElementById('cruise-play').hidden,
    m:P.parseMonth(q.get('t0')),m1:P.parseMonth(q.get('t1')),
    spd:P.parseSpeed(q.get('tspd'),P.TIME_SPEEDS,2),
    pc:P.parseCruiseKey(q.get('pc')),
    pi:P.parsePointIndex(q.get('pi')),
    full:T&&T.TIME&&T.TIME.full
  };
})()`);
ok('hostile time and playback params are ignored or clamped',
  hostileTime&&hostileTime.spd===2
  &&hostileTime.pc===null&&hostileTime.pi===null
  &&hostileTime.playing==='0'&&!hostileTime.cruise&&hostileTime.hidden===true
  &&hostileTime.speed==='2'&&hostileTime.full===false
  &&hostileTime.t0==='2024-01'&&hostileTime.t1==='2024-12',
  hostileTime);
await nav('map_classic.html?layers=bogus,evil&vessel=MV-9999&bbox=nope&y0=abc&lat=999&lon=200&z=-4&ais=%3Cimg%3E',2500);
const hostileUrl=await ev(`(()=>{
  const m=window.__rvMap,c=m&&m.getCenter&&m.getCenter();
  const P=window.__rvMapParse;
  const q=new URL(location.href).searchParams;
  return {
    on:document.getElementById('trk-on').checked,
    ais:document.getElementById('ais-on').checked,
    aisg:document.getElementById('aisg-on').checked,
    dep:document.getElementById('dep-on').checked,
    ship:(document.getElementById('cm-ship')||{}).value||'',
    noAisShip:!document.getElementById('ais-ship'),
    want:window.__rvMapShare&&window.__rvMapShare().want,
    res:/This area/.test(document.getElementById('results').innerText),
    lat:c&&c.lat,lon:c&&c.lng,z:m&&m.getZoom&&m.getZoom(),
    v:P&&P.knownVessel(q.get('vessel')),
    pLat:P&&P.parseLat('999'),
    pLon:P&&P.parseLon('200'),
    pZ:P&&P.parseZoom('-4')
  };
})()`);
ok('hostile or unknown URL params are ignored or clamped, and do not select a vessel or draw an area',
  hostileUrl&&hostileUrl.on===false&&hostileUrl.ais===false&&hostileUrl.aisg===false&&hostileUrl.dep===false
  &&!hostileUrl.ship&&hostileUrl.noAisShip&&!hostileUrl.want&&hostileUrl.res===false&&hostileUrl.v===''
  &&hostileUrl.pLat===85&&hostileUrl.pLon===179&&hostileUrl.pZ===0.5
  &&typeof hostileUrl.lat==='number'&&isFinite(hostileUrl.lat)&&Math.abs(hostileUrl.lat)<=85
  &&typeof hostileUrl.lon==='number'&&isFinite(hostileUrl.lon)&&Math.abs(hostileUrl.lon)<=180
  &&typeof hostileUrl.z==='number'&&hostileUrl.z>=0.5&&hostileUrl.z<=22,
  hostileUrl);
await nav('tracks.html',2000);
let redir=null;
for(let i=0;i<20;i++){
  redir=await ev(`({path:location.pathname,search:location.search,on:document.getElementById('trk-on')&&document.getElementById('trk-on').checked})`);
  if(redir&&String(redir.path||'').endsWith('map.html')&&/tracks=on/.test(redir.search||''))break;
  await sleep(200);
}
ok('tracks.html lands on map.html with cruise tracks requested',redir&&String(redir.path||'').endsWith('map.html')&&/tracks=on/.test(redir.search||''),redir);
// tracks.html now lands on the default map with tracks on. The previous map still turns cruise tracks on too.
await nav('map_classic.html?tracks=on',2000);
s=await waitTracks(t,'map_classic.html?tracks=on');
ok('map_classic.html?tracks=on turns cruise tracks on',s&&s.on&&s.n>0,s&&{on:s.on,n:s.n,st:s.st});
// vessel pages keep their Sailwx positions (not part of this change)
await nav('vessel.html?id=MV-0423',5000);
ok('vessel pages still load positions.js (Sailwx stays there)',await ev(`[...document.querySelectorAll('script[src]')].some(s=>/positions\\.js/.test(s.src))`));
await nav('map_classic.html',2000);
let ydef=await waitYearList(t);
ok('default Year is 2024, CSV is ships-cruises-2024.csv, and worldwide tracks are in 2024',
  ydef&&ydef.year==='2024'&&ydef.tw==='2024'&&ydef.csv==='ships-cruises-2024.csv'&&ydef.n>50&&ydef.ships>0&&/2024/.test(ydef.st||''),
  ydef);
await ev(`(()=>{
  const rows=(window.__rvTimeWindow&&window.__rvTimeWindow.rows)||[];
  const matched=r=>r.cruises&&r.cruises.some(c=>c.level==='A'||c.level==='strict A'||c.level==='B');
  const hit=rows.find(r=>r.drawn==='ais'&&matched(r))||rows.find(r=>r.drawn==='ais'&&r.cruises&&r.cruises.length);
  const d=hit&&document.querySelector('#cm-win details.cm-win-ship[data-vid="'+hit.vid+'"]');
  if(d)d.open=true;
  return hit?hit.vid:'';
})()`);
let shipOnly=null;
for(let i=0;i<40;i++){
  shipOnly=await ev(YST);
  if(shipOnly&&shipOnly.ship&&shipOnly.vids&&shipOnly.vids.length===1&&shipOnly.vids[0]===shipOnly.ship&&shipOnly.open===shipOnly.ship&&shipOnly.qShip===shipOnly.ship&&!shipOnly.cruise)break;
  await sleep(300);
}
ok('selecting a ship hides other ships and keeps Year 2024',
  shipOnly&&shipOnly.year==='2024'&&shipOnly.vids&&shipOnly.vids.length===1&&shipOnly.vids[0]===shipOnly.ship
  &&shipOnly.open===shipOnly.ship&&shipOnly.qShip===shipOnly.ship&&!shipOnly.cruise&&shipOnly.cm===0
  &&shipOnly.visHi==='none',
  shipOnly);
await ev(`(()=>{
  const det=document.querySelector('#cm-win details.cm-win-ship[open]');
  if(!det)return '';
  const rows=((window.__rvTimeWindow&&window.__rvTimeWindow.rows)||[]).find(r=>r.vid===det.getAttribute('data-vid'));
  const c=rows&&(rows.cruises.find(x=>x.level==='A'||x.level==='strict A'||x.level==='B')||rows.cruises[0]);
  if(!c)return '';
  const b=[...det.querySelectorAll('button[aria-label^="Select cruise "]')].find(x=>x.textContent===c.id);
  if(b)b.click();
  return c.id;
})()`);
let shipCruise=null;
for(let i=0;i<40;i++){
  shipCruise=await ev(YST);
  if(shipCruise&&shipCruise.cruise&&shipCruise.vids&&shipCruise.vids.length===1&&shipCruise.cm>0&&shipCruise.visHi==='visible')break;
  await sleep(300);
}
ok('selecting a cruise highlights its day lines, fades the rest of that ship, and keeps other ships hidden',
  shipCruise&&shipCruise.ship===shipOnly.ship&&shipCruise.cruise&&shipCruise.qCruise===shipCruise.cruise
  &&shipCruise.vids&&shipCruise.vids.length===1&&shipCruise.vids[0]===shipCruise.ship
  &&shipCruise.cm>0&&shipCruise.visHi==='visible'&&shipCruise.op===0.25,
  shipCruise);
await ev(`(()=>{const s=document.getElementById('cm-cruise');s.value='';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let shipBack=null;
for(let i=0;i<30;i++){
  shipBack=await ev(YST);
  if(shipBack&&shipBack.ship===shipOnly.ship&&!shipBack.cruise&&shipBack.cm===0&&shipBack.vids&&shipBack.vids.length===1&&shipBack.visHi==='none')break;
  await sleep(300);
}
ok('clearing the cruise returns to the ship-only view',
  shipBack&&shipBack.ship===shipOnly.ship&&!shipBack.cruise&&shipBack.cm===0&&shipBack.vids.length===1&&shipBack.visHi==='none'&&shipBack.op!==0.25,
  shipBack);
await ev(`document.getElementById('cm-clear').click()`);
let shipCleared=null;
for(let i=0;i<30;i++){
  shipCleared=await ev(YST);
  if(shipCleared&&!shipCleared.ship&&!shipCleared.cruise&&shipCleared.vids&&shipCleared.vids.length>1)break;
  await sleep(300);
}
ok('clearing the ship restores all ships in the year',
  shipCleared&&!shipCleared.ship&&!shipCleared.cruise&&shipCleared.vids.length>1&&shipCleared.year==='2024',
  shipCleared);
await ev(`(()=>{const b=document.createElement('button');b.setAttribute('data-bbox','-80,30,-60,50');document.body.append(b);b.click();b.remove()})()`);
let drawn=null;
for(let i=0;i<40;i++){
  drawn=await ev(YST);
  if(drawn&&drawn.bbox&&drawn.bbox.join&&drawn.bbox.join(',')==='-80,30,-60,50'&&drawn.n>0&&drawn.n<ydef.n&&drawn.ships>0&&drawn.ships<=ydef.ships)break;
  await sleep(300);
}
ok('a drawn box filters tracks and the ships list while Year stays 2024',
  drawn&&drawn.year==='2024'&&drawn.bbox&&drawn.bbox.join(',')==='-80,30,-60,50'
  &&drawn.n>0&&drawn.n<ydef.n&&drawn.ships>0&&/ in this area/.test(drawn.st||'')
  &&drawn.presets.includes('-76,36,-72,40'),
  {drawn,base:ydef&&{n:ydef.n,ships:ydef.ships}});
await ev(`(()=>{const s=document.getElementById('cm-year');s.value='2022';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
let y2022=null;
for(let i=0;i<40;i++){
  y2022=await ev(YST);
  if(y2022&&y2022.year==='2022'&&y2022.tw==='2022'&&y2022.bbox&&y2022.bbox.join(',')==='-80,30,-60,50'&&y2022.n>0)break;
  await sleep(400);
}
ok('draw then Year 2022 keeps the box and still shows tracks',
  y2022&&y2022.year==='2022'&&y2022.tw==='2022'&&y2022.csv==='ships-cruises-2022.csv'
  &&y2022.bbox&&y2022.bbox.join(',')==='-80,30,-60,50'&&y2022.n>0&&/2022/.test(y2022.st||''),
  y2022);
await ev(`document.getElementById('clear').click()`);
let cleared=null;
for(let i=0;i<30;i++){
  cleared=await ev(YST);
  if(cleared&&cleared.year==='2022'&&!cleared.bbox&&cleared.n>y2022.n)break;
  await sleep(300);
}
ok('Clear drops the region filter, keeps Year 2022, and restores presets',
  cleared&&cleared.year==='2022'&&!cleared.bbox&&cleared.n>y2022.n
  &&cleared.presets.includes('-76,36,-72,40')&&cleared.presets.includes('-98,18,-80,31'),
  cleared);
await ev(`document.querySelector('[data-bbox="-76,36,-72,40"]').click()`);
let preset=null;
for(let i=0;i<30;i++){
  preset=await ev(YST);
  if(preset&&preset.bbox&&preset.bbox.join(',')==='-76,36,-72,40'&&preset.year==='2022'&&preset.n>0)break;
  await sleep(300);
}
ok('a preset after Clear sets that bbox with the current year',
  preset&&preset.year==='2022'&&preset.bbox&&preset.bbox.join(',')==='-76,36,-72,40'&&preset.n>0,
  preset);
await ev(`(()=>{const b=document.createElement('button');b.setAttribute('data-bbox','-80,30,-60,50');document.body.append(b);b.click();b.remove()})()`);
let replaced=null;
for(let i=0;i<30;i++){
  replaced=await ev(YST);
  if(replaced&&replaced.bbox&&replaced.bbox.join(',')==='-80,30,-60,50')break;
  await sleep(300);
}
ok('a drawn box replaces the preset bbox',
  replaced&&replaced.year==='2022'&&replaced.bbox&&replaced.bbox.join(',')==='-80,30,-60,50',
  replaced);
await nav('map_classic.html?year=2022',2000);
let yUrl=await waitYearList(t);
ok('?year=2022 overrides the 2024 default',
  yUrl&&yUrl.year==='2022'&&yUrl.tw==='2022'&&yUrl.csv==='ships-cruises-2022.csv'&&yUrl.n>50,
  yUrl);
await ev(`(()=>{const b=document.createElement('button');b.setAttribute('data-bbox','-80,30,-60,50');document.body.append(b);b.click();b.remove()})()`);
let yearThenDraw=null;
for(let i=0;i<40;i++){
  yearThenDraw=await ev(YST);
  if(yearThenDraw&&yearThenDraw.year==='2022'&&yearThenDraw.bbox&&yearThenDraw.bbox.join(',')==='-80,30,-60,50'&&yearThenDraw.n>0&&yearThenDraw.n<yUrl.n)break;
  await sleep(400);
}
ok('Year then draw still filters tracks to that year and box',
  yearThenDraw&&yearThenDraw.year==='2022'&&yearThenDraw.bbox&&yearThenDraw.bbox.join(',')==='-80,30,-60,50'&&yearThenDraw.n>0,
  yearThenDraw);
await nav('map_classic.html?year=all',2000);
let yAll=await waitYearList(t);
ok('?year=all selects All years and names the CSV ships-cruises-all-years.csv',
  yAll&&yAll.year===''&&yAll.tw===''&&yAll.csv==='ships-cruises-all-years.csv'&&yAll.n>50,
  yAll);
await nav('map_classic.html?cruise=HLY2202',2000);
let cruiseY=null;
for(let i=0;i<120;i++){
  cruiseY=await ev(YST);
  if(cruiseY&&cruiseY.cruise==='HLY2202'&&cruiseY.year==='2022'&&cruiseY.drawn==='r2r'&&cruiseY.nTrk>0&&Array.isArray(cruiseY.vids)&&!cruiseY.vids.includes('MV-0398'))break;
  await sleep(400);
}
ok('?cruise=HLY2202 switches Year to 2022 and draws that ship from R2R, not AIS day lines',
  cruiseY&&cruiseY.cruise==='HLY2202'&&cruiseY.year==='2022'&&cruiseY.ship==='MV-0398'&&cruiseY.qShip==='MV-0398'&&cruiseY.qCruise==='HLY2202'
  &&cruiseY.drawn==='r2r'&&cruiseY.nTrk>0&&Array.isArray(cruiseY.vids)&&!cruiseY.vids.includes('MV-0398'),
  cruiseY);
await nav('map_classic.html?ship=MV-0423',2000);
let shipUrl=null;
for(let i=0;i<60;i++){
  shipUrl=await ev(YST);
  if(shipUrl&&shipUrl.ship==='MV-0423'&&shipUrl.drawn==='r2r'&&shipUrl.nTrk>0&&Array.isArray(shipUrl.vids)&&!shipUrl.vids.includes('MV-0423')&&shipUrl.open==='MV-0423')break;
  await sleep(400);
}
ok('?ship=MV-0423 selects that ship, draws its R2R tracks, and does not draw its AIS day lines',
  shipUrl&&shipUrl.ship==='MV-0423'&&shipUrl.year==='2024'&&!shipUrl.cruise
  &&shipUrl.drawn==='r2r'&&shipUrl.nTrk>0
  &&Array.isArray(shipUrl.vids)&&!shipUrl.vids.includes('MV-0423')
  &&shipUrl.open==='MV-0423'&&shipUrl.qShip==='MV-0423',
  shipUrl);
await nav('map_classic.html?cruise=TN440',2000);
let cruise24=null;
for(let i=0;i<120;i++){
  cruise24=await ev(YST);
  if(cruise24&&cruise24.cruise==='TN440'&&cruise24.year==='2024'&&cruise24.drawn==='r2r'&&cruise24.nTrk>0&&Array.isArray(cruise24.vids)&&!cruise24.vids.includes('MV-1063'))break;
  await sleep(400);
}
ok('?cruise=TN440 stays on the 2024 R2R track and is not also drawn as AIS day lines',
  cruise24&&cruise24.cruise==='TN440'&&cruise24.year==='2024'&&cruise24.ship==='MV-1063'
  &&cruise24.drawn==='r2r'&&cruise24.nTrk>0&&Array.isArray(cruise24.vids)&&!cruise24.vids.includes('MV-1063'),
  cruise24);
await nav('map_classic.html',2000);
async function waitMapYear(pred,ms=180000){
  const t0=Date.now();let s=null;
  while(Date.now()-t0<ms){
    s=await ev(`(()=>{
      const y=document.getElementById('cm-year');
      const bar=document.getElementById('map-year');
      const panel=document.getElementById('trk-panel');
      const vals=y?[...y.options].map(o=>o.value).filter(v=>/^\\d{4}$/.test(v)).sort():[];
      return {
        year:y&&y.value,
        label:(document.getElementById('map-year-value')||{}).textContent||'',
        note:(document.getElementById('map-year-note')||{}).textContent||'',
        prev:!!(document.getElementById('map-year-prev')&&document.getElementById('map-year-prev').disabled),
        next:!!(document.getElementById('map-year-next')&&document.getElementById('map-year-next').disabled),
        busy:bar?bar.getAttribute('aria-busy'):null,
        loading:panel?panel.getAttribute('data-track-loading'):null,
        trackYear:panel?panel.getAttribute('data-track-year'):null,
        ais:document.getElementById('ais-year')?document.getElementById('ais-year').value:null,
        first:vals[0]||'',
        last:vals[vals.length-1]||'',
        n:vals.length,
        help:(document.getElementById('map-year-help')||{}).textContent||''
      };
    })()`);
    if(s&&!s.__err&&pred(s))return s;
    await sleep(250);
  }
  return s;
}
const yearReady=await waitMapYear(s=>s.year==='2024'&&s.first==='1985'&&s.last==='2026'&&s.loading==='0'&&!s.busy&&s.help==='Arrows step one year. Next after the newest year selects All years.');
ok('year stepper starts on 2024 with the track years loaded',
  yearReady&&yearReady.year==='2024'&&yearReady.label==='2024'&&yearReady.last==='2026'&&yearReady.prev===false&&yearReady.next===false&&yearReady.ais==='',
  yearReady);
await ev(`(()=>{const y=document.getElementById('cm-year');y.value='1985';y.dispatchEvent(new Event('change',{bubbles:true}))})()`);
const oldest=await waitMapYear(s=>s.year==='1985'&&s.loading==='0'&&!s.busy&&s.label==='1985');
ok('Previous stays disabled on the oldest year and Next stays available',
  oldest&&oldest.prev===true&&oldest.next===false&&oldest.label==='1985',
  oldest);
await ev(`(()=>{const y=document.getElementById('cm-year');y.value='2026';y.dispatchEvent(new Event('change',{bubbles:true}))})()`);
const newest=await waitMapYear(s=>s.year==='2026'&&s.loading==='0'&&!s.busy&&s.label==='2026'&&s.next===false);
const toAll=newest&&await ev(`(()=>{
  const ais=document.getElementById('ais-year').value;
  document.getElementById('map-year-next').click();
  const bar=document.getElementById('map-year');
  return {
    year:document.getElementById('cm-year').value,
    label:document.getElementById('map-year-value').textContent,
    note:document.getElementById('map-year-note').textContent,
    next:document.getElementById('map-year-next').disabled,
    prev:document.getElementById('map-year-prev').disabled,
    busy:bar.getAttribute('aria-busy'),
    aisBefore:ais,
    ais:document.getElementById('ais-year').value
  };
})()`);
ok('Next from the newest year selects All years',
  toAll&&toAll.year===''&&toAll.label==='All years'&&toAll.prev===false,
  {newest,toAll});
ok('Next is disabled on All years',
  toAll&&toAll.next===true,
  toAll);
ok('All years loading note says Loading all years and keeps aria-busy',
  toAll&&toAll.note==='Loading all years'&&toAll.busy==='true'&&toAll.ais===toAll.aisBefore,
  toAll);
const allReady=await waitMapYear(s=>s.year===''&&s.label==='All years'&&s.loading==='0'&&!s.busy&&s.next===true&&s.note!=='Loading all years');
const backYear=allReady&&await ev(`(()=>{
  document.getElementById('map-year-prev').click();
  return {
    year:document.getElementById('cm-year').value,
    label:document.getElementById('map-year-value').textContent,
    next:document.getElementById('map-year-next').disabled,
    prev:document.getElementById('map-year-prev').disabled,
    note:document.getElementById('map-year-note').textContent
  };
})()`);
ok('Previous from All years returns to the newest year',
  backYear&&backYear.year==='2026'&&backYear.label==='2026'&&backYear.next===false&&backYear.prev===false,
  {allReady,backYear});
// 375px
await viewport(375,812,true);
await nav('map_classic.html',2000);
let fold375=await ev(FOLD);
for(let i=0;i<20&&!(fold375&&fold375.canvas);i++){await sleep(200);fold375=await ev(FOLD)}
ok('map_classic.html at 375 width: map top is in the first viewport, before About this data',
  fold375&&fold375.top>=0&&fold375.top<fold375.vh&&fold375.y===0
  &&fold375.before&&fold375.toolsAfter&&fold375.canvas
  &&fold375.draw&&fold375.tm0&&fold375.res
  &&fold375.drawShown&&fold375.drawInTools&&fold375.drawHiddenWrap===false
  &&fold375.year==='2024'
  &&fold375.cw>100&&Math.abs(fold375.cw-fold375.width)<4,
  fold375);
ok('map_classic.html at 375 width: This area / Results sits below the map, not in the tools column',
  fold375&&fold375.resAfter&&fold375.resInTools===false
  &&fold375.resTop>=fold375.bottom-1
  &&Math.abs(fold375.resW-fold375.width)<8,
  fold375);
for(const [p,n] of [['map_classic.html?bbox=-98,18,-80,31','map_gulf_of_mexico'],['map_classic.html','map_default'],['map_classic.html?bbox=-76,36,-72,40','map_midatlantic'],['map_classic.html?tracks=off','map_tracks_off']]){await nav(p,7000);
 const o=await ev(`({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth})`);ok('375px '+p+': no horizontal overflow',o.sw<=o.cw+1,o);await shot(n+'_375.png',true);}
await viewport(1280,900,false);await nav('map_classic.html?tracks=off',5000);await shot('map_tracks_off_1280.png',false);
// hostile track data on the XSS clone
const x=await start({base:XBASE});
for(const p of ['map_classic.html?tracks=on','map_classic.html?tracks=on&bbox=-76,36,-72,40','map_classic.html?tracks=on&bbox=-76,36,-72,40&y0=2099&y1=2099']){
 await x.nav(p,2000);
 if(p==='map_classic.html?tracks=on')await waitTracks(x,p);
 const r=await x.ev(`({pwn:window.__pwn||null,inj:document.querySelectorAll('main img[src="x"], main script, main [onerror], main b').length,
  bad:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).filter(h=>/^\\s*(javascript|data|vbscript):/i.test(h||'')),
  rec:document.getElementById('trk-recent').innerText,res:document.getElementById('results').innerText.slice(0,300)})`);
 const unc=x.T.errors.filter(e=>!/Failed to load resource|net::|ERR_|Failed to fetch[\s\S]*maplibre-gl/.test(e));
 ok('hostile track properties on '+p+': shown as text, nothing executed, no bad links',!r.pwn&&r.inj===0&&r.bad.length===0&&unc.length===0&&x.T.dialogs.length===0,{r,unc:unc.slice(0,2)});
 if(p==='map_classic.html?tracks=on')ok('hostile cruise ID/dates appear literally in the recent-cruise list and get no R2R link',/HRS9999<img src=x/.test(r.rec)&&!(await x.ev(`[...document.querySelectorAll('#trk-recent a')].some(a=>/HRS9999/.test(a.href))`)),r.rec.slice(0,300));
}
x.close();
const code=t.done('WHERE');
fs.writeFileSync(process.env.OUT||__OUT+'where_test_out.json',JSON.stringify(t.R,null,1));
t.close();process.exit(code?1:0);
