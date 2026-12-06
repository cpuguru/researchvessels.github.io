import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// "Where were ships?" (map.html): Sailwx removed; cruise tracks off until asked; hostile track data; screenshots.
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
await viewport(1280,900,false);
// Wait until every ship in the track index is in the recent-cruise list. A fixed sleep is not
// enough: the first map.html load races MapLibre and can drop one of the large track files.
const allRec=s=>/Hugh R\. Sharp/.test(s.rec)&&/Atlantis/.test(s.rec)&&/Okeanos Explorer/.test(s.rec);
async function waitTracks(sess,path,ms=30000){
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
const DASH=/\u2013|\u2014/;
const mapHtml=fs.readFileSync(__ROOT+'map.html','utf8');
const tracksHtml=fs.readFileSync(__ROOT+'tracks.html','utf8');
ok('map.html has no PostGIS / ST_Intersects mockup text',!/PostGIS|ST_Intersects/.test(mapHtml));
ok('map.html has a Copy link button and no innerHTML writes',/id="copy-link"/.test(mapHtml)&&/Copy link/.test(mapHtml)&&!/\.innerHTML\s*=/.test(mapHtml));
ok('map.html Copy link and results wording have no em or en dash',
  !DASH.test((mapHtml.match(/id="copy-link"[^>]*>[^<]+/)||[''])[0])
  &&!DASH.test((mapHtml.match(/Results list ships[\s\S]{0,500}/)||[''])[0]));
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
await nav('map.html',2000);
let s=await ev(ST);
ok('map.html: cruise tracks are off by default and nothing is drawn',s.on===false&&s.n===0&&/^Off/.test(s.st)&&s.yd,s.st);
ok('map.html: no Sailwx UI, text, position-type filter or positions.js load',!s.sail&&!s.kind&&!s.pos,{sail:s.sail,kind:s.kind,pos:s.pos});
ok('map.html: Results text does not claim a PostGIS backend',!/PostGIS|ST_Intersects/.test(s.res)&&!(await ev(`/PostGIS|ST_Intersects/.test(document.querySelector('main').innerText)`)));
ok('map.html: Copy link button is present',await ev(`(()=>{const b=document.getElementById('copy-link');return !!b&&b.tagName==='BUTTON'&&b.type==='button'&&b.textContent==='Copy link'})()`));
ok('map.html: clear "No track data yet" note for the other vessels',s.state==='no-track-data'&&/No track data yet for the other [\d,]+ vessels/.test(s.none),s.none);
ok('map.html: uncrewed layer still off by default, no feed request',!s.dep&&/^Off/.test(s.depSt)&&feedReq.length===0,{depSt:s.depSt,feedReq});
ok('map.html: no JS errors; links audit clean',clean().length===0&&(await ev(AUDIT)).bad.length===0,clean());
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
  y3:P.parseYear('3000')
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
await shot('map_default_1280.png',false);
// map canvas actually has the track layer with features
const lay=await ev(`(()=>{const m=document.querySelector('#map');return !!m.querySelector('canvas')})()`);
ok('map canvas present',lay);
// off switch via URL, and toggling writes the URL
await nav('map.html?tracks=off',5000);s=await ev(ST);
ok('?tracks=off starts with tracks off; status says Off; nothing drawn; years disabled',!s.on&&s.n===0&&/^Off/.test(s.st)&&s.yd,s);
await ev(`(()=>{const c=document.getElementById('trk-on');c.click()})()`);
s=await waitTracks(t,'map.html?tracks=on');
ok('turning tracks on draws them and writes tracks=on',s.on&&s.n>0&&/tracks=on/.test(s.u)&&!/tracks=off/.test(s.u),{u:s.u,n:s.n,st:s.st});
ok('map.html: most recent imported cruise per tracked ship listed, labelled as not live',/Hugh R\. Sharp/.test(s.rec)&&/Atlantis/.test(s.rec)&&/Okeanos Explorer/.test(s.rec)&&/not a live position/.test(s.rec),s.rec);
const pop=await ev(`(()=>{
  const fc=RV.tracksFor('MV-0423');const sample=fc&&fc.features[0];if(!sample||!window.__rvTrackPopup)return {missing:true};
  const p=sample.properties;
  const box=window.__rvTrackPopup({vid:'MV-0423',cid:p.cruise_id,year:p.year,dates:p.dates,route:p.route,type:p.type,cs:p.chief_scientist,src:'r2r',label:'R2R cruise navigation (CC0)'});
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
  &&!pop.img,{text:(pop&&pop.text||'').slice(0,240),links:pop&&pop.links});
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
  copied&&copied.label==='Copied'&&copied.tracks==='on'&&/tracks/.test(copied.layers||'')&&String(copied.path||'').endsWith('map.html'),
  copied);
const recLinks=await ev(`[...document.querySelectorAll('#trk-recent a')].map(a=>a.textContent+'|'+a.getAttribute('href')+'|'+(a.target||'')+'|'+(a.rel||''))`);
ok('recent-cruise links: vessel pages same tab, R2R cruise pages new tab noopener',recLinks.filter(l=>/^\|\/vessels\/MV-\d{4}\.html\|\|$/.test(l.slice(l.indexOf('|')))).length===4&&recLinks.filter(l=>/^R2R cruise page(?: \(opens in new tab\))?\|https:\/\/www\.rvdata\.us\/search\/cruise\/[A-Za-z0-9_-]+\|_blank\|noopener$/.test(l)).length===3,recLinks); // 4 tracked ships since 2026-11-28 (Ronald H. Brown added; 3 from R2R). UHDAS badges share the cruise-page URL and are counted by their own label.
ok('map.html: year filter enabled from track years',!s.yd&&/^\d{4}$/.test(s.y0)&&/^\d{4}$/.test(s.y1)&&+s.y0<=+s.y1,s);
await ev(`document.getElementById('trk-on').click()`);await sleep(800);s=await ev(ST);
ok('turning tracks off writes ?tracks=off',!s.on&&s.n===0&&/tracks=off/.test(s.u),s.u);
await nav('map.html?layer=tracks',2000);s=await waitTracks(t,'map.html?layer=tracks');
ok('old ?layer=tracks links still show tracks',s.on&&s.n>0,s.st);
// area + years
await nav('map.html?tracks=on&bbox=-76,36,-72,40',2000);s=await waitTracks(t,'map.html?tracks=on&bbox=-76,36,-72,40');
const ncei=await ev(`[...document.querySelectorAll('#trk-results a')].filter(a=>/ncei\\.noaa\\.gov/.test(a.href)).map(a=>a.getAttribute('href'))`);
ok('Mid-Atlantic box lists ships whose tracks cross it, with year ranges and NCEI search links',/Imported cruise tracks crossing this area/.test(s.res)&&/Hugh R\. Sharp · \d+ cruises \(\d{4}-\d{4}\)/.test(s.res)&&ncei.length>=1&&ncei.every(h=>/^https:\/\/www\.ncei\.noaa\.gov\/access\/search\/data-search\/all\?text=/.test(h)),{res:s.res.slice(0,400),ncei:ncei.slice(0,2)});
await shot('map_midatlantic_1280.png',false);
await ev(`document.querySelector('[data-bbox="-98,18,-80,31"]').click()`);await sleep(2500);s=await ev(ST);
ok('Gulf of Mexico preset (replaces German Bight) lists all three tracked ships',/Hugh R\. Sharp · \d+ cruises/.test(s.res)&&/Atlantis · \d+ cruises/.test(s.res)&&/Okeanos Explorer · \d+ cruises/.test(s.res)&&!(await ev(`!!document.querySelector('[data-bbox="5,53.5,9,56"]')`)),s.res.slice(0,400));
await shot('map_gulf_of_mexico_1280.png',false);
await nav('map.html?tracks=on&bbox=-160,18,-154,23&y0=2024&y1=2025',2000);s=await waitTracks(t,'map.html?tracks=on&bbox=-160,18,-154,23&y0=2024&y1=2025');
const exp=await ev(`(()=>{let n=0;for(const id of RV.trackIds()){const fc=RV.tracksFor(id);if(fc)n+=fc.features.filter(f=>f.properties.year>=2024&&f.properties.year<=2025).length}return n})()`);
ok('?y0=2024&y1=2025 filters drawn tracks to those years ('+s.n+' = '+exp+')',s.y0==='2024'&&s.y1==='2025'&&s.n===exp&&/2024 to 2025/.test(s.res),{n:s.n,exp,res:s.res.slice(0,200)});
await ev(`(()=>{const a=document.getElementById('y0'),b=document.getElementById('y1');a.value='2001';b.value='2001';a.dispatchEvent(new Event('input',{bubbles:true}))})()`);await sleep(600);s=await ev(ST);
ok('an empty year range says no tracks cross and that other ships have no data yet',/None of the imported tracks cross this box/.test(s.res)&&/no track data yet/i.test(s.res),s.res.slice(0,300));
await nav('map.html?tracks=off&bbox=-76,36,-72,40',5000);s=await ev(ST);
ok('area search with tracks off explains that tracks are off',/Cruise tracks are off/.test(s.res),s.res.slice(0,200));
await nav('map.html?layer=uncrewed',8000);s=await ev(ST);
ok('?layer=uncrewed still turns on the uncrewed layer (cruise tracks stay off)',s.dep&&s.on===false&&!/^Off/.test(s.depSt),{dep:s.dep,on:s.on,depSt:s.depSt.slice(0,120)});
// shareable URL round-trip: bbox, years, layers, vessel, and camera
await nav('map.html?tracks=on&bbox=-76,36,-72,40&y0=2024&y1=2025&layers=tracks&ais=off&aisg=off&vessel=MV-0423&lon=-74&lat=38&z=5',2000);
s=await waitTracks(t,'map.html?tracks=on&bbox=-76,36,-72,40&y0=2024&y1=2025&layers=tracks&ais=off&aisg=off&vessel=MV-0423&lon=-74&lat=38&z=5');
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
await nav('map.html?layers=bogus,evil&vessel=MV-9999&bbox=nope&y0=abc&lat=999&lon=200&z=-4&ais=%3Cimg%3E',2500);
const hostileUrl=await ev(`(()=>{
  const m=window.__rvMap,c=m&&m.getCenter&&m.getCenter();
  const P=window.__rvMapParse;
  const q=new URL(location.href).searchParams;
  return {
    on:document.getElementById('trk-on').checked,
    ais:document.getElementById('ais-on').checked,
    aisg:document.getElementById('aisg-on').checked,
    dep:document.getElementById('dep-on').checked,
    ship:document.getElementById('ais-ship').value,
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
  &&!hostileUrl.ship&&hostileUrl.res===false&&hostileUrl.v===''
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
s=await waitTracks(t,'map.html?tracks=on');
ok('tracks.html redirect turns cruise tracks on',s&&s.on&&s.n>0,s&&{on:s.on,n:s.n,st:s.st});
// vessel pages keep their Sailwx positions (not part of this change)
await nav('vessel.html?id=MV-0423',5000);
ok('vessel pages still load positions.js (Sailwx stays there)',await ev(`[...document.querySelectorAll('script[src]')].some(s=>/positions\\.js/.test(s.src))`));
// 375px
await viewport(375,812,true);
for(const [p,n] of [['map.html?bbox=-98,18,-80,31','map_gulf_of_mexico'],['map.html','map_default'],['map.html?bbox=-76,36,-72,40','map_midatlantic'],['map.html?tracks=off','map_tracks_off']]){await nav(p,7000);
 const o=await ev(`({sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth})`);ok('375px '+p+': no horizontal overflow',o.sw<=o.cw+1,o);await shot(n+'_375.png',true);}
await viewport(1280,900,false);await nav('map.html?tracks=off',5000);await shot('map_tracks_off_1280.png',false);
// hostile track data on the XSS clone
const x=await start({base:XBASE});
for(const p of ['map.html?tracks=on','map.html?tracks=on&bbox=-76,36,-72,40','map.html?tracks=on&bbox=-76,36,-72,40&y0=2099&y1=2099']){
 await x.nav(p,2000);
 if(p==='map.html?tracks=on')await waitTracks(x,p);
 const r=await x.ev(`({pwn:window.__pwn||null,inj:document.querySelectorAll('main img[src="x"], main script, main [onerror], main b').length,
  bad:[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')).filter(h=>/^\\s*(javascript|data|vbscript):/i.test(h||'')),
  rec:document.getElementById('trk-recent').innerText,res:document.getElementById('results').innerText.slice(0,300)})`);
 const unc=x.T.errors.filter(e=>!/Failed to load resource|net::|ERR_|Failed to fetch[\s\S]*maplibre-gl/.test(e));
 ok('hostile track properties on '+p+': shown as text, nothing executed, no bad links',!r.pwn&&r.inj===0&&r.bad.length===0&&unc.length===0&&x.T.dialogs.length===0,{r,unc:unc.slice(0,2)});
 if(p==='map.html?tracks=on')ok('hostile cruise ID/dates appear literally in the recent-cruise list and get no R2R link',/HRS9999<img src=x/.test(r.rec)&&!(await x.ev(`[...document.querySelectorAll('#trk-recent a')].some(a=>/HRS9999/.test(a.href))`)),r.rec.slice(0,300));
}
x.close();
const code=t.done('WHERE');
fs.writeFileSync(process.env.OUT||__OUT+'where_test_out.json',JSON.stringify(t.R,null,1));
t.close();process.exit(code?1:0);
