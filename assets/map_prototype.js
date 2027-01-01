/* Ship map (map.html). Not a separate nav item: Map/Tracks points here.
   Data: data/map_prototype.json (tools/build_map_prototype.py). On open, the selected year
   (2026) also loads data/tracks/years/YYYY.js (R2R, NCEI, JASADCP), data/cruise_lines.json
   and simplified AIS day lines from data/ais_tracks/. Daily playback uses data/ais_tracks/daily.json
   and follows the selected year. All years uses the whole daily file. A year with no days in that
   file does not play. Playback icons point along the course made good. Latest position icons do not rotate.
   Uncrewed platforms load when that layer is on, including from ?layer=uncrewed.
   Gliders start checked. Argo floats, surface drifters, Saildrone missions, and NDBC offshore buoys start unchecked.
   Share links this page can apply: ?layer=tracks, ?layer=uncrewed, ?tracks=on, ?tracks=off,
   ?uncrewed=on, ?uncrewed=off, ?year=YYYY, ?year=all, ?ship=MV-####, ?vessel=MV-####, ?day=YYYY-MM-DD,
   ?box=west,south,east,north, and ?fleet=id or ?fleet=id,id. Fleet ids come from data/fleet_memberships.js.
   Vessel positions start off. ?positions=on and ?layer=positions turn them on. ?positions=off leaves
   them off and wins over ?layer=positions. Ships with no position, drawn at the home port, also
   start off. ?home=on and ?layer=home turn that marker on, and turn vessel positions on unless
   ?positions=off is set. ?home=off leaves those markers off. The page does not add a positions
   or home key. If that key is absent and its checkbox is already checked when the page starts,
   that choice stays on. Play, stepping a day, Go, choosing a date, or opening a shared day
   turns vessel positions on so that day is visible. The Layers switch and the Showing
   summary follow. Back to latest positions leaves the switch as it stands.
   An unknown fleet id is ignored. ?bbox= still opens the previous map.
   Changing the year or the area writes ?year= and ?box= together and keeps the fleet selection.
   Typed coordinates keep their own precision, up to 6 decimal places. Back and Forward restore that year,
   that box, that fleet, and whether the area panel was open. While a day is showing, the address bar
   includes ?day=YYYY-MM-DD. Back to latest positions removes it. Back and Forward restore that year,
   that box, that fleet, and that day.
   A shared day waits until the year in the link is in effect. All years, and an explicit year,
   are not clamped to the default year while the year index is still loading.
   The open panel is stored on the history entry. It is not read from the panel heading. A grouped
   ship list is not stored, so Back closes the panel unless that list is still the one on screen.
   No query keys other than year, box, fleet, ship, and day are added. Other query keys already in the URL stay.
   An area box counts cruises whose simplified tracks cross it, for one year or for All years.
   A segment longer than 5 degrees still counts. The map draws that connector dashed and lighter.
   The cruise row and the CSV note call it an approximate straight connector, not a sailed path.
   A bad coordinate or an explicit gap splits the line for both drawing and search.
   All years reads the chunked tracks already in memory. A cruise stored in two year files counts
   once (vessel, source, and the full cruise id). The map dims All years tracks that miss the box.
   Download list writes one row per cruise in the box, with links. The CSV starts with the
   column header and ends with a note column. The status sentence stays on the page. The file
   name still ends in -incomplete when a requested source failed.
   Drawn, typed, and shared boxes use one bounds normalizer. A drag keeps its left-to-right span,
   then each end is wrapped into signed longitude. West greater than East crosses the date line.
   The coordinate form accepts longitude from -180 through 360. A value above 180 is wrapped
   into the signed range before that normalizer. 180 stays the date line. 360 is the prime meridian,
   the same place as 0. A shared ?box= link still uses -180 to 180.
   The camera fits that span, using East plus 360 when the box crosses, and only the drawn latitude
   is clipped to the flat map. Saved bounds, including 90 degrees, stay as entered.
   When a saved edge passes 85 degrees north or south, the area panel says the flat map clips it.
   The panel prints each edge with the same places as the form and the URL.
   The coordinate form stays closed until a drawn box is finished or Enter Lat/Lon is clicked.
   Closing the form does not clear the box. A shared ?box= link opens the results panel and leaves the form closed.
   ?year=all stays on this map and draws every file in data/tracks/years/. A link that needs the previous map
   (US waters year, a cruise id, a ?bbox= box, a camera, a month window, or #cm-year / #cm-ship) is sent to
   /map_classic.html with the same query and hash.
   MapLibre GL JS 5.x: built-in GeoJSON clustering, globe projection. No build step, no other libraries.
   Security: every file is treated as untrusted. Records are rebuilt with validated ids, numbers and dates.
   DOM text is set with RV.h (text nodes) or textContent only; links go through RV.safeUrl inside RV.h.
   Map events resolve back to the sanitized record by numeric index, so nothing from rendered feature
   properties reaches the DOM. */
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const RVh=(t,a,...k)=>window.RV.h(t,a,...k);
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const VID=/^MV-\d{4}$/, DAY=/^\d{4}-\d{2}-\d{2}$/;
  const num=x=>typeof x==='number'&&isFinite(x);
  const okLL=(lon,lat)=>num(lon)&&num(lat)&&Math.abs(lon)<=180&&Math.abs(lat)<=90;
  const plain=(s,n)=>String(s==null?'':s).replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n||200);
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const fmtDay=d=>DAY.test(d)?(+d.slice(8,10))+' '+MONTHS[+d.slice(5,7)-1]+' '+d.slice(0,4):'';
  /* NASA GIBS Blue Marble shaded relief with bathymetry. Public WMTS, no key.
     GoogleMapsCompatible_Level8 is the real matrix: zoom 0 through 8 return tiles, zoom 9 is HTTP 400.
     Source maxzoom 8 makes MapLibre reuse those tiles when the user zooms further (they scale up, they do not 404). */
  const NASA_TILES='https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg';
  const NASA_MAX_Z=8;
  const NASA_ATTR='Imagery: NASA Blue Marble / GIBS';
  const LABEL_ATTR='<a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> <a href="https://www.openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OSM</a>';
  const STYLE_KEY='blue-marble';
  const GLYPHS='https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';
  const PLACE_NAME=['coalesce',['get','name_en'],['get','name:en'],['get','name']];
  /* Daylight imagery in both themes, so labels stay dark ink with a white halo. A light-on-dark label disappears on ice and desert. */
  const LABEL={ink:'#0f1e2e',halo:'#ffffff'};
  const FONT=['Noto Sans Regular'];
  const NARROW='(max-width:767.98px), (max-width:991.98px) and (max-height:500px)';
  function basemapStyle(){
    const place=(id,filter,minzoom,maxzoom,size)=>({
      id,type:'symbol',source:'openmaptiles','source-layer':'place',minzoom,maxzoom,filter,
      layout:{'text-field':PLACE_NAME,'text-font':FONT,'text-size':size,'text-max-width':8,'text-padding':2},
      paint:{'text-color':LABEL.ink,'text-halo-color':LABEL.halo,'text-halo-width':1.6,'text-halo-blur':0.4}
    });
    const water=(id,geom)=>({
      id,type:'symbol',source:'openmaptiles','source-layer':'water_name',minzoom:1,
      filter:['all',['match',['geometry-type'],geom,true,false],['match',['get','class'],['ocean','sea'],true,false]],
      layout:{'text-field':PLACE_NAME,'text-font':FONT,'text-size':['interpolate',['linear'],['zoom'],1,11,6,16],'text-letter-spacing':0.08,'text-max-width':8,'symbol-placement':geom[0]==='Point'?'point':'line','symbol-spacing':350},
      paint:{'text-color':'#f4f8ff','text-halo-color':'#0b2544','text-halo-width':1.5}
    });
    return {
      version:8,
      name:'ResearchVessels Blue Marble',
      glyphs:GLYPHS,
      sources:{
        'blue-marble':{type:'raster',tiles:[NASA_TILES],tileSize:256,minzoom:0,maxzoom:NASA_MAX_Z,attribution:NASA_ATTR},
        openmaptiles:{type:'vector',url:'https://tiles.openfreemap.org/planet',attribution:LABEL_ATTR}
      },
      layers:[
        {id:'bm-background',type:'background',paint:{'background-color':'#071a33'}},
        {id:'bm-imagery',type:'raster',source:'blue-marble',paint:{'raster-resampling':'linear','raster-fade-duration':0}},
        {id:'bm-border-country-case',type:'line',source:'openmaptiles','source-layer':'boundary',
          filter:['all',['==',['get','admin_level'],2],['!=',['get','maritime'],1],['!=',['get','disputed'],1]],
          layout:{'line-cap':'round','line-join':'round'},
          paint:{'line-color':'#ffffff','line-width':['interpolate',['linear'],['zoom'],1,1.2,6,2.4,12,4],'line-opacity':0.85}},
        {id:'bm-border-country',type:'line',source:'openmaptiles','source-layer':'boundary',
          filter:['all',['==',['get','admin_level'],2],['!=',['get','maritime'],1],['!=',['get','disputed'],1]],
          layout:{'line-cap':'round','line-join':'round'},
          paint:{'line-color':'#1f2937','line-width':['interpolate',['linear'],['zoom'],1,0.6,6,1.1,12,1.8]}},
        {id:'bm-border-disputed',type:'line',source:'openmaptiles','source-layer':'boundary',
          filter:['all',['!=',['get','maritime'],1],['==',['get','disputed'],1]],
          paint:{'line-color':'#1f2937','line-dasharray':[1.2,1.6],'line-width':['interpolate',['linear'],['zoom'],2,0.7,8,1.3]}},
        {id:'bm-border-sub',type:'line',source:'openmaptiles','source-layer':'boundary',minzoom:4,
          filter:['all',['==',['typeof',['get','admin_level']],'number'],['>=',['get','admin_level'],3],['<=',['get','admin_level'],4],['!=',['get','maritime'],1],['!=',['get','disputed'],1]],
          paint:{'line-color':'#334155','line-dasharray':[1.5,1.2],'line-width':['interpolate',['linear'],['zoom'],4,0.5,8,1.1]}},
        water('bm-water-name-point',['Point','MultiPoint']),
        water('bm-water-name-line',['LineString','MultiLineString']),
        place('bm-label-country',['==',['get','class'],'country'],1,6,['interpolate',['linear'],['zoom'],1,10,5,15]),
        place('bm-label-state',['==',['get','class'],'state'],4,8,['interpolate',['linear'],['zoom'],4,10,8,14]),
        place('bm-label-city',['==',['get','class'],'city'],3,22,['interpolate',['linear'],['zoom'],3,11,8,15]),
        place('bm-label-town',['==',['get','class'],'town'],6,22,12)
      ]
    };
  }
  const REC={
    r:{label:'Recent position',fill:'#1a9850',stroke:'#ffffff'},
    s:{label:'Older position',fill:'#f2b01e',stroke:'#3b2f00'},
    n:{label:'No position, shown at home port',fill:'#ffffff',stroke:'#d73027'}
  };
  const SRC={w:'Worldwide AIS position data, 2021 to 2025 (simplified)',u:'US waters AIS (Marine Cadastre, BOEM/NOAA), simplified',h:'Historic daily weather report positions, 2008 to 2014'};
  /* Open map.html with no ?year= on this year. A year list that does not include it uses the newest year instead. */
  const DEFAULT_YEAR='2026';
  function preferredYear(years){
    const list=years||[];
    if(list.indexOf(DEFAULT_YEAR)>=0)return DEFAULT_YEAR;
    return list.length?list[list.length-1]:DEFAULT_YEAR;
  }
  const reduceMotion=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- state ---------- */
  const S={rows:[],byId:Object.create(null),meta:null,map:null,styleReady:false,
    showShips:false,showHome:false,showRetired:false,depth:false,tracks:true,ais:true,plat:false,gl:true,ar:false,dr:false,sd:false,bu:false,
    globe:false,spin:false,selected:-1,area:null,drawing:false,
    box:null,boxHits:null,boxLive:false,boxBad:false,boxPendingFit:false,boxAnnounce:false,panelKind:'',
    boxResult:null,boxScan:null,boxJob:0,boxSort:'newest',boxShown:25,boxHold:null,
    year:DEFAULT_YEAR,years:[],yearFiles:Object.create(null),yearBusy:false,yearFail:false,yearGen:0,
    sources:{index:srcBlank('index'),year:srcBlank('year'),lines:srcBlank('lines'),ais:srcBlank('ais')},
    aisMeta:null,aisReq:0,yearVids:[],coverSet:null,boxRev:0,
    allYears:false,urlAll:false,yearDone:0,yearTotal:0,allChunkFCs:[],
    trkFC:null,trkRecs:[],cruiseAll:null,cruiseRecs:[],tracksFC:null,tracksRecs:[],
    aisAll:null,aisFC:null,platRecs:[],platFC:null,platGenerated:'',
    daily:null,dailyP:null,day:-1,playing:false,speed:7,lastFrame:0,acc:0,navGen:0,
    fleet:[],fleetCatalog:null,
    lastFocus:null,activeOpt:-1,matches:[]};

  /* ---------- marker icons (shape plus color, so color is never the only cue) ---------- */
  function drawSym(ctx,kind,s){
    const c=s/2;ctx.lineJoin='round';
    if(kind==='r'){ctx.beginPath();ctx.arc(c,c,s*0.34,0,Math.PI*2);ctx.fillStyle=REC.r.fill;ctx.fill();ctx.lineWidth=s*0.1;ctx.strokeStyle=REC.r.stroke;ctx.stroke()}
    else if(kind==='s'){ctx.beginPath();ctx.moveTo(c,s*0.12);ctx.lineTo(s*0.88,s*0.84);ctx.lineTo(s*0.12,s*0.84);ctx.closePath();ctx.fillStyle=REC.s.fill;ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle=REC.s.stroke;ctx.stroke()}
    else if(kind==='n'){ctx.beginPath();ctx.moveTo(c,s*0.1);ctx.lineTo(s*0.9,c);ctx.lineTo(c,s*0.9);ctx.lineTo(s*0.1,c);ctx.closePath();ctx.fillStyle=REC.n.fill;ctx.fill();ctx.lineWidth=s*0.14;ctx.strokeStyle=REC.n.stroke;ctx.stroke()}
    else if(kind==='c'){ctx.beginPath();ctx.arc(c,c,s*0.42,0,Math.PI*2);ctx.fillStyle='#0b5fa5';ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle='#ffffff';ctx.stroke()}
    else if(kind==='d'){ctx.beginPath();ctx.moveTo(c,s*0.08);ctx.lineTo(s*0.82,s*0.9);ctx.lineTo(c,s*0.7);ctx.lineTo(s*0.18,s*0.9);ctx.closePath();ctx.fillStyle='#5b2a86';ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle='#ffffff';ctx.stroke()}
    /* Bow toward the top, same purple and size as the plain day icon, so icon-rotate 0 points north. */
    else if(kind==='dh'){ctx.beginPath();ctx.moveTo(c,s*0.06);ctx.lineTo(s*0.80,s*0.46);ctx.lineTo(s*0.64,s*0.90);ctx.lineTo(s*0.36,s*0.90);ctx.lineTo(s*0.20,s*0.46);ctx.closePath();ctx.fillStyle='#5b2a86';ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle='#ffffff';ctx.stroke()}
    else if(kind==='g'){ctx.fillStyle='#6a3d9a';ctx.strokeStyle='#ffffff';ctx.lineWidth=s*0.1;ctx.fillRect(s*0.2,s*0.2,s*0.6,s*0.6);ctx.strokeRect(s*0.2,s*0.2,s*0.6,s*0.6)}
    else if(kind==='a'){ctx.beginPath();ctx.arc(c,c,s*0.22,0,Math.PI*2);ctx.fillStyle='#0e7c86';ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle='#ffffff';ctx.stroke()}
    /* Surface drifter: plus sign, distinct from the square glider, round Argo float, and daily AIS chevron. */
    else if(kind==='dr'){ctx.fillStyle='#c45c26';ctx.strokeStyle='#ffffff';ctx.lineWidth=s*0.08;ctx.fillRect(s*0.38,s*0.12,s*0.24,s*0.76);ctx.fillRect(s*0.12,s*0.38,s*0.76,s*0.24);ctx.strokeRect(s*0.38,s*0.12,s*0.24,s*0.76);ctx.strokeRect(s*0.12,s*0.38,s*0.76,s*0.24)}
    /* Saildrone: hexagon, distinct from the square glider, round Argo float, and plus-sign drifter. */
    else if(kind==='sd'){ctx.beginPath();for(let i=0;i<6;i++){const a=Math.PI/6+i*Math.PI/3,x=c+Math.cos(a)*s*0.38,y=c+Math.sin(a)*s*0.38;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.closePath();ctx.fillStyle='#1f6b3a';ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle='#ffffff';ctx.stroke()}
    /* NDBC offshore buoy: pentagon, distinct from the hexagon Saildrone and the other uncrewed icons. */
    else if(kind==='b'){ctx.beginPath();for(let i=0;i<5;i++){const a=-Math.PI/2+i*2*Math.PI/5,x=c+Math.cos(a)*s*0.38,y=c+Math.sin(a)*s*0.38;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y)}ctx.closePath();ctx.fillStyle='#0a6e8a';ctx.fill();ctx.lineWidth=s*0.08;ctx.strokeStyle='#ffffff';ctx.stroke()}
  }
  function iconData(kind,px){
    const cv=document.createElement('canvas');cv.width=cv.height=px;
    const ctx=cv.getContext('2d');drawSym(ctx,kind,px);
    return ctx.getImageData(0,0,px,px);
  }
  function legendSym(kind){
    const cv=document.createElement('canvas');const px=36;cv.width=cv.height=px;cv.className='mp-sym-cv';
    drawSym(cv.getContext('2d'),kind,px);return cv;
  }

  /* ---------- data ---------- */
  function cleanRows(raw){
    if(!raw||typeof raw!=='object'||!Array.isArray(raw.v))return null;
    const m=raw.meta&&typeof raw.meta==='object'?raw.meta:{};
    const levels=Array.isArray(m.status_levels)?m.status_levels.map(x=>plain(x,40)):['Active','Listed','Probable','Dormant','Unconfirmed','Under Construction','Retired'];
    const rows=[];
    for(const r of raw.v.slice(0,5000)){
      if(!r||typeof r!=='object'||!VID.test(String(r.id))||own(S.byId,r.id))continue;
      const o={i:rows.length,id:String(r.id),n:plain(r.n,120)||String(r.id),status:levels[Number.isInteger(r.s)?r.s:4]||'Unconfirmed',
        imo:/^\d{7}$/.test(String(r.imo||''))?String(r.imo):'',mmsi:/^\d{9}$/.test(String(r.mmsi||''))?String(r.mmsi):'',
        cs:plain(r.cs,20),c:plain(r.c,60),op:plain(r.op,160),hp:plain(r.hp,120),
        alt:Array.isArray(r.alt)?r.alt.slice(0,12).map(x=>plain(x,120)).filter(Boolean):[],
        r:r.r==='r'||r.r==='s'?r.r:'n',p:null,h:null,sc:null,r2r:null,pc:[],l:Array.isArray(r.l)?r.l.filter(x=>['t','a','s'].includes(x)):[],
        af:/^data\/ais_tracks\/tracks\/MV-\d{4}_IMO\d{7}\.json$/.test(String(r.af||''))?String(r.af):'',
        r2u:/^https:\/\/www\.rvdata\.us\/[A-Za-z0-9/_.%-]{1,200}$/.test(String(r.r2u||''))?String(r.r2u):''};
      if(Array.isArray(r.p)&&okLL(r.p[0],r.p[1])&&DAY.test(String(r.p[2]))&&own(SRC,r.p[3]))o.p={lon:r.p[0],lat:r.p[1],day:String(r.p[2]),src:r.p[3]};
      else o.r='n';
      if(Array.isArray(r.h)&&okLL(r.h[0],r.h[1]))o.h={lon:r.h[0],lat:r.h[1],name:plain(r.h[2],120)};
      if(r.sc&&typeof r.sc==='object'){
        const e=x=>Array.isArray(x)?{t:plain(x[0],200),a:DAY.test(String(x[1]))?String(x[1]):'',b:DAY.test(String(x[2]))?String(x[2]):'',st:plain(x[3],20),k:plain(x[4],40)}:null;
        o.sc={n:Number.isInteger(r.sc.n)?r.sc.n:0,next:(r.sc.next||[]).map(e).filter(Boolean),recent:(r.sc.recent||[]).map(e).filter(Boolean)};
      }
      if(r.r2r&&typeof r.r2r==='object'&&Array.isArray(r.r2r.last)){
        o.r2r={n:Number.isInteger(r.r2r.n)?r.r2r.n:0,last:r.r2r.last.slice(0,3).filter(Array.isArray).map(x=>({id:plain(x[0],30),t:plain(x[1],200),a:DAY.test(String(x[2]))?String(x[2]):'',b:DAY.test(String(x[3]))?String(x[3]):'',dp:plain(x[4],80),ap:plain(x[5],80)}))};
      }
      if(Array.isArray(r.pc))o.pc=r.pc.slice(0,6).filter(Array.isArray).map(x=>({name:plain(x[0],80),day:DAY.test(String(x[1]))?String(x[1]):''})).filter(x=>x.name);
      o.key=[o.n,...o.alt].map(x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')).join('|');
      rows.push(o);S.byId[o.id]=o;
    }
    const counts=m.counts&&typeof m.counts==='object'?m.counts:{};
    return {rows,meta:{latest:DAY.test(String(m.latest_position_date))?String(m.latest_position_date):'',recentDays:Number.isInteger(m.recent_days)?m.recent_days:7,counts}};
  }
  const FLEET_ID=/^[a-z][a-z0-9_-]{0,40}$/;
  function fleetCatalog(){
    if(S.fleetCatalog)return S.fleetCatalog;
    const F=window.RV_FLEETS;
    const list=F&&Array.isArray(F.memberships)?F.memberships:[];
    const vessels=F&&F.vessels&&typeof F.vessels==='object'&&!Array.isArray(F.vessels)?F.vessels:{};
    const out=[],members={};
    for(const m of list){
      if(!m||typeof m.id!=='string'||!FLEET_ID.test(m.id)||out.some(x=>x.id===m.id))continue;
      const label=typeof m.label==='string'&&m.label.trim()?m.label.trim().slice(0,80):m.id;
      const ids=new Set();
      for(const vid of Object.keys(vessels)){
        if(!Object.prototype.hasOwnProperty.call(vessels,vid)||!VID.test(vid))continue;
        const tags=vessels[vid];
        if(Array.isArray(tags)&&tags.indexOf(m.id)>=0)ids.add(vid);
      }
      members[m.id]=ids;
      out.push({id:m.id,label:label});
    }
    S.fleetCatalog={out:out,members:members};
    return S.fleetCatalog;
  }
  function fleetActive(){return !!(S.fleet&&S.fleet.length)}
  function inFleet(vid){
    if(!fleetActive())return true;
    const id=String(vid||'');
    const members=fleetCatalog().members;
    for(const gid of S.fleet){
      const set=members[gid];
      if(set&&set.has(id))return true;
    }
    return false;
  }
  function readFleet(q){
    const cat=fleetCatalog();
    const known={};
    for(const m of cat.out)known[m.id]=1;
    const picked={};
    String(q&&q.get?q.get('fleet')||'':'').split(',').forEach(part=>{
      const id=part.trim().toLowerCase();
      if(known[id])picked[id]=1;
    });
    return cat.out.map(m=>m.id).filter(id=>picked[id]);
  }
  function readFleetChecks(){
    const cat=fleetCatalog();
    const picked={};
    document.querySelectorAll('#mp-fleet-list input[data-fleet]').forEach(el=>{
      if(el.checked)picked[el.getAttribute('data-fleet')]=1;
    });
    return cat.out.map(m=>m.id).filter(id=>picked[id]);
  }
  function syncFleetChecks(){
    const on={};
    for(const id of S.fleet||[])on[id]=1;
    document.querySelectorAll('#mp-fleet-list input[data-fleet]').forEach(el=>{
      el.checked=!!on[el.getAttribute('data-fleet')];
    });
  }
  function buildFleet(){
    const host=$('mp-fleet-list');
    if(!host||host.childElementCount)return;
    const cat=fleetCatalog();
    for(const m of cat.out){
      const cid='ly-fleet-'+m.id;
      const box=RVh('input',{class:'form-check-input',type:'checkbox',id:cid,'data-fleet':m.id});
      box.addEventListener('change',onFleetToggle);
      host.append(RVh('div',{class:'form-check mb-0'},box,RVh('label',{class:'form-check-label',for:cid},m.label)));
    }
  }
  /* Fleet size for the chip and the panel. Members of the checked groups, once each.
     Retired members count only while Include retired ships is on. The positions switch
     and the day being played do not change this count. */
  function fleetShipCount(){
    const seen={};
    let n=0;
    const members=fleetCatalog().members;
    for(const id of S.fleet||[]){
      const set=members[id];
      if(!set)continue;
      for(const vid of set){
        if(seen[vid])continue;
        seen[vid]=1;
        const o=S.byId[vid];
        if(o&&o.status==='Retired'&&!S.showRetired)continue;
        n++;
      }
    }
    return n;
  }
  function fleetChipText(){
    if(!fleetActive())return '';
    const cat=fleetCatalog();
    const labels=S.fleet.map(id=>{const m=cat.out.find(x=>x.id===id);return m?m.label:id});
    const n=fleetShipCount();
    return 'Fleet: '+labels.join(', ')+' ('+n.toLocaleString('en-US')+(n===1?' ship':' ships')+')';
  }
  function paintFleetCount(){
    const el=$('mp-fleet-count');
    if(!el)return;
    if(!fleetActive()){el.hidden=true;el.textContent='';return}
    const n=fleetShipCount();
    el.hidden=false;
    el.textContent=n.toLocaleString('en-US')+(n===1?' ship in this fleet':' ships in this fleet');
  }
  function trackVid(f){
    const p=f&&f.properties||{};
    if(VID.test(String(p.v||'')))return String(p.v);
    const k=p.k;
    const kn=typeof k==='number'?k:Number(k);
    const rec=S.trkRecs&&S.trkRecs[kn];
    return rec&&VID.test(String(rec.v||''))?String(rec.v):'';
  }
  function fleetFeatures(features){
    const list=Array.isArray(features)?features:[];
    return list.filter(f=>{
      const k=f&&f.properties&&f.properties.k;
      const kn=typeof k==='number'?k:Number(k);
      const rec=S.trkRecs&&S.trkRecs[kn];
      if(rec)return recMatch(rec);
      const vid=trackVid(f);
      return recMatch({v:vid,id:'',src:f&&f.properties&&f.properties.src});
    });
  }
  /* Discovery counts and the CSV use the same membership test as the drawn tracks.
     Retired members stay included. The cached year records are not rewritten. */
  function fleetRecs(recs){
    const list=Array.isArray(recs)?recs:[];
    return list.filter(rec=>recMatch(rec));
  }
  function fleetCruiseCount(){
    if(S.allYears)return fleetRecs(S.trkRecs).length;
    return fleetFeatures(S.trkFC&&S.trkFC.features).length;
  }
  function shownYearFC(){
    if(S.allYears)return emptyFC();
    if(S.box){
      const hits=(S.boxLive&&Array.isArray(S.boxHits))?S.boxHits:[];
      return {type:'FeatureCollection',features:hits};
    }
    return {type:'FeatureCollection',features:fleetFeatures(S.trkFC&&S.trkFC.features)};
  }
  function fleetVesselList(){
    const out=[],seen={};
    const members=fleetCatalog().members;
    for(const id of S.fleet||[]){
      const set=members[id];
      if(!set)continue;
      for(const vid of set){if(!seen[vid]){seen[vid]=1;out.push(vid)}}
    }
    return out;
  }
  function matchKeyList(){
    if(tracksWithheld()||DS.yearHold||DS.yearBad)return [];
    const keys=[];
    const recs=S.trkRecs||[];
    for(let i=0;i<recs.length;i++){
      if(recMatch(recs[i]))keys.push(recs[i].k);
    }
    return keys;
  }
  function combinedTrackFilter(){
    if(tracksWithheld()||DS.yearHold||DS.yearBad)return ['==',['get','k'],-1];
    if(datasetActive()||DS.trackShip){
      const keys=matchKeyList();
      if(!keys.length)return ['==',['get','k'],-1];
      return ['in',['get','k'],['literal',keys]];
    }
    if(fleetActive())return ['in',['get','v'],['literal',fleetVesselList()]];
    return null;
  }
  function applyChunkFleet(){
    const map=S.map;
    if(!map||typeof map.getStyle!=='function'||!map.getStyle())return;
    const filter=combinedTrackFilter();
    const applied=filter||null;
    for(const id of chunkLayerIds()){
      try{map.setFilter(id,applied)}catch(err){}
    }
    ['trk','trk-case','trk-join'].forEach(id=>{
      if(!map.getLayer(id))return;
      try{map.setFilter(id,applied)}catch(err){}
    });
  }
  function applyFleetToViews(){
    refreshShips();
    if(S.day>=0)renderDay();
    if(S.cruiseAll)S.tracksFC=filterCruise(S.allYears?'all':S.year);
    publishAisView(S.yearGen);
    applyChunkFleet();
  }
  function onFleetToggle(){
    S.fleet=readFleetChecks();
    applyFleetToViews();
    if(S.box){cancelBoxScan();S.boxHits=null;S.boxLive=false;kickBoxScan()}
    publishTracks();
    commitQuery({history:'replace'});
  }
  function shipFC(){
    const f=[];
    for(const o of S.rows){
      if(!inFleet(o.id))continue;
      if(o.status==='Retired'&&!S.showRetired)continue;
      let at=o.p;
      if(!at){if(!S.showHome||!o.h)continue;at=o.h}
      f.push({type:'Feature',id:o.i,geometry:{type:'Point',coordinates:[at.lon,at.lat]},properties:{i:o.i,r:o.r,n:o.n}});
    }
    return {type:'FeatureCollection',features:f};
  }
  const onMap=o=>!!(o&&inFleet(o.id)&&(o.p||o.h&&S.showHome)&&(o.status!=='Retired'||S.showRetired));
  const where=o=>o.p?{lon:o.p.lon,lat:o.p.lat}:o.h?{lon:o.h.lon,lat:o.h.lat}:null;

  /* ---------- map layers (re-added after every style load, e.g. a theme switch) ---------- */
  function addIcons(map){
    for(const k of ['r','s','n','d','dh','g','a','dr','sd','b'])if(!map.hasImage('ic-'+k))map.addImage('ic-'+k,iconData(k,44),{pixelRatio:2});
  }
  function firstSymbol(map){const L=map.getStyle().layers||[];const x=L.find(l=>l.type==='symbol');return x?x.id:undefined}
  function addLayers(){
    const map=S.map;if(!map)return;
    addIcons(map);
    const halo=LABEL.halo,ink=LABEL.ink;
    const casePaint=(width)=>({'line-color':'#ffffff','line-width':width,'line-opacity':0.92});
    /* GEBCO_2026 relief: local z0 to z4 tiles already in assets/gebco (same files the home globe uses).
       Drawn under country borders so the optional depth overlay does not hide labels. */
    if(!map.getSource('gebco')){
      const base=new URL('assets/gebco/',location.href).href;
      const before=map.getLayer('bm-border-country-case')?'bm-border-country-case':firstSymbol(map);
      map.addSource('gebco',{type:'raster',tiles:[base+'{z}/{x}/{y}.jpg'],tileSize:256,minzoom:0,maxzoom:4,attribution:'Bathymetry: GEBCO_2026 Grid, GEBCO Compilation Group (2026)'});
      map.addLayer({id:'gebco',type:'raster',source:'gebco',layout:{visibility:S.depth?'visible':'none'},paint:{'raster-saturation':-0.35,'raster-contrast':-0.2,'raster-brightness-min':0.22,'raster-fade-duration':0}},before);
    }
    if(!map.getSource('aisg')){
      map.addSource('aisg',{type:'geojson',data:S.aisFC||{type:'FeatureCollection',features:[]}});
      const vis=S.ais?'visible':'none';
      map.addLayer({id:'aisg-case',type:'line',source:'aisg',layout:{visibility:vis,'line-join':'round','line-cap':'round'},paint:casePaint(4)});
      map.addLayer({id:'aisg',type:'line',source:'aisg',layout:{visibility:vis,'line-join':'round','line-cap':'round'},paint:{'line-color':'#1d4ed8','line-width':1.8,'line-opacity':0.95}});
    }
    if(!map.getSource('trk')){
      const shown=drawSplitFC(shownYearFC());
      map.addSource('trk',{type:'geojson',data:shown.solid});
      map.addSource('trk-join',{type:'geojson',data:shown.join});
      const vis=S.tracks?'visible':'none';
      const filt=combinedTrackFilter();
      const trkCase={id:'trk-case',type:'line',source:'trk',layout:{visibility:vis,'line-join':'round','line-cap':'round'},paint:casePaint(3.8)};
      const trkLine={id:'trk',type:'line',source:'trk',layout:{visibility:vis,'line-join':'round','line-cap':'round'},paint:{'line-color':'#7b2cbf','line-width':1.6,'line-opacity':0.95}};
      const trkJoin={id:'trk-join',type:'line',source:'trk-join',layout:{visibility:vis,'line-join':'round','line-cap':'butt'},paint:joinPaint()};
      if(filt){trkCase.filter=filt;trkLine.filter=filt;trkJoin.filter=filt}
      map.addLayer(trkCase);
      map.addLayer(trkLine);
      map.addLayer(trkJoin);
    }
    if(!map.getSource('tracks')){
      map.addSource('tracks',{type:'geojson',data:S.tracksFC||{type:'FeatureCollection',features:[]}});
      const vis=S.tracks?'visible':'none';
      map.addLayer({id:'tracks-case',type:'line',source:'tracks',layout:{visibility:vis,'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-opacity':0.92,'line-width':['interpolate',['linear'],['zoom'],1,3.2,8,4.8]}});
      map.addLayer({id:'tracks',type:'line',source:'tracks',layout:{visibility:vis,'line-cap':'round'},paint:{'line-color':['match',['get','lv'],'A','#0f9d8a','#0b5fa5'],'line-width':['interpolate',['linear'],['zoom'],1,1.4,8,2.6],'line-opacity':0.95}});
    }
    if(!map.getSource('area')){
      map.addSource('area',{type:'geojson',data:areaFC()});
      map.addLayer({id:'area',type:'line',source:'area',paint:{'line-color':'#b01f68','line-width':2,'line-dasharray':[2,1]}});
    }
    if(!map.getSource('plat')){
      map.addSource('plat',{type:'geojson',data:S.platFC||{type:'FeatureCollection',features:[]},cluster:true,clusterRadius:40,clusterMaxZoom:6});
      const vis=S.plat?'visible':'none';
      map.addLayer({id:'plat-cl',type:'circle',source:'plat',filter:['has','point_count'],layout:{visibility:vis},paint:{'circle-color':'#0e7c86','circle-opacity':0.75,'circle-radius':['step',['get','point_count'],11,50,15,300,20],'circle-stroke-color':'#ffffff','circle-stroke-width':1.5}});
      map.addLayer({id:'plat-cl-n',type:'symbol',source:'plat',filter:['has','point_count'],layout:{visibility:vis,'text-field':['get','point_count_abbreviated'],'text-font':FONT,'text-size':11,'text-allow-overlap':true},paint:{'text-color':'#ffffff'}});
      map.addLayer({id:'plat-pt',type:'symbol',source:'plat',filter:['!',['has','point_count']],layout:{visibility:vis,'icon-image':['match',['get','k'],'g','ic-g','a','ic-a','d','ic-dr','sd','ic-sd','b','ic-b','ic-b'],'icon-allow-overlap':true}});
    }
    if(!map.getSource('ships')){
      map.addSource('ships',{type:'geojson',data:shipFC(),cluster:true,clusterRadius:42,clusterMaxZoom:11,
        clusterProperties:{r:['+',['case',['==',['get','r'],'r'],1,0]],s:['+',['case',['==',['get','r'],'s'],1,0]],n:['+',['case',['==',['get','r'],'n'],1,0]]}});
      const vis=S.showShips&&S.day<0?'visible':'none';
      map.addLayer({id:'cl',type:'circle',source:'ships',filter:['has','point_count'],layout:{visibility:vis},paint:{'circle-color':'#0b5fa5','circle-radius':['step',['get','point_count'],14,10,18,50,23,200,28],'circle-stroke-color':'#ffffff','circle-stroke-width':3}});
      map.addLayer({id:'cl-n',type:'symbol',source:'ships',filter:['has','point_count'],layout:{visibility:vis,'text-field':['get','point_count_abbreviated'],'text-font':FONT,'text-size':12,'text-allow-overlap':true},paint:{'text-color':'#ffffff'}});
      map.addLayer({id:'pt-sel',type:'circle',source:'ships',filter:['==',['get','i'],S.selected],layout:{visibility:vis},paint:{'circle-radius':16,'circle-color':'rgba(0,0,0,0)','circle-stroke-color':'#b01f68','circle-stroke-width':3}});
      map.addLayer({id:'pt',type:'symbol',source:'ships',filter:['!',['has','point_count']],layout:{visibility:vis,'icon-image':['match',['get','r'],'r','ic-r','s','ic-s','ic-n'],'icon-allow-overlap':true,'icon-ignore-placement':true,
        'text-field':['step',['zoom'],'',6,['get','n']],'text-font':FONT,'text-size':11,'text-offset':[0,1.2],'text-anchor':'top','text-optional':true},paint:{'text-color':ink,'text-halo-color':halo,'text-halo-width':2,'text-halo-blur':0.3}});
    }
    if(!map.getSource('day')){
      map.addSource('day',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      map.addSource('trail',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      const vis=S.day>=0?'visible':'none';
      map.addLayer({id:'day-trail-case',type:'line',source:'trail',layout:{visibility:vis,'line-cap':'round','line-join':'round'},paint:{'line-color':'#ffffff','line-width':4.4,'line-opacity':0.9}});
      map.addLayer({id:'day-trail',type:'line',source:'trail',layout:{visibility:vis,'line-cap':'round'},paint:{'line-color':['get','c'],'line-width':2.2,'line-opacity':0.95}});
      map.addLayer({id:'day-pt',type:'symbol',source:'day',layout:{visibility:vis,
        'icon-image':['case',['has','h'],'ic-dh','ic-d'],
        'icon-rotate':['case',['has','h'],['get','h'],0],
        'icon-rotation-alignment':'map',
        'icon-pitch-alignment':'viewport',
        'icon-allow-overlap':true,
        'text-field':['get','n'],'text-font':FONT,'text-size':11,'text-offset':[0,1.2],'text-anchor':'top','text-optional':true,
        'text-rotation-alignment':'viewport','text-pitch-alignment':'viewport'},paint:{'text-color':ink,'text-halo-color':halo,'text-halo-width':2,'text-halo-blur':0.3}});
    }
    restoreChunks();
    applyChunkFleet();
    applyChunkDim();
    if(S.globe)setProj();
    if(S.day>=0)renderDay();
  }
  function areaFC(){
    const a=S.area;if(!a)return {type:'FeatureCollection',features:[]};
    const ring=(w,e)=>[[w,a.s],[e,a.s],[e,a.n],[w,a.n],[w,a.s]];
    const feat=(w,e)=>({type:'Feature',properties:{},geometry:{type:'Polygon',coordinates:[ring(w,e)]}});
    if(a.w<=a.e)return {type:'FeatureCollection',features:[feat(a.w,a.e)]};
    return {type:'FeatureCollection',features:[feat(a.w,180),feat(-180,a.e)]};
  }
  const setVis=(ids,on)=>{if(!S.map)return;for(const id of ids)if(S.map.getLayer(id))S.map.setLayoutProperty(id,'visibility',on?'visible':'none')};
  const SHIP_LAYERS=['cl','cl-n','pt','pt-sel'];
  function refreshShips(){const src=S.map&&S.map.getSource('ships');if(src)src.setData(shipFC());updateLegendCounts();updateActive()}
  function updateLegendCounts(){
    const c={r:0,s:0,n:0};for(const o of S.rows)if(onMap(o))c[o.r]++;
    document.querySelectorAll('#mp-legend [data-count]').forEach(el=>{const k=el.getAttribute('data-count');el.textContent='('+(c[k]||0).toLocaleString('en-US')+')'});
  }
  /* Position markers, and the home-port markers for ships with no position, follow their own switches. */
  function syncShipsUi(){
    const on=!!S.showShips;
    const homeOn=!!(on&&S.showHome);
    const box=$('ly-ships');
    if(box)box.checked=on;
    const home=$('ly-home'),ret=$('ly-retired');
    if(home){home.checked=!!S.showHome;home.disabled=!on}
    if(ret)ret.disabled=!on;
    const note=$('mp-legend-ships');
    if(note)note.hidden=on;
    const homeNote=$('mp-legend-home');
    if(homeNote)homeNote.hidden=homeOn;
    document.querySelectorAll('#mp-legend [data-ship-legend]').forEach(el=>{
      const key=el.getAttribute('data-key');
      el.hidden=!on||(key==='n'&&!S.showHome);
    });
    setVis(S.day>=0?['day-pt','day-trail','day-trail-case']:SHIP_LAYERS,on);
    updateActive();
  }
  function aisFeatureCount(){return S.aisFC&&Array.isArray(S.aisFC.features)?S.aisFC.features.length:0}
  function aisYearCovered(){return !!(S.allYears||!yearOutsideAis(S.year))}
  function latestCoveredAisYear(){
    const years=S.years||[];
    for(let i=years.length-1;i>=0;i--)if(years[i]>='2021'&&years[i]<='2025')return years[i];
    return '2025';
  }
  function aisChipText(){
    if(!S.ais)return '';
    const a=S.sources.ais||{};
    const n=aisFeatureCount();
    if(a.state==='failed')return 'AIS failed to load';
    if(a.state==='partial')return n?'AIS tracks':'AIS failed to load';
    if(!S.allYears&&(yearOutsideAis(S.year)||a.state==='outsideCoverage'))return 'AIS on, outside coverage';
    if(a.state==='loading'||a.state==='idle')return 'AIS loading';
    if(a.state==='ready'&&n)return 'AIS tracks';
    if(a.state==='ready')return 'AIS on, none drawn';
    return 'AIS on';
  }
  function freshnessAisLink(){
    return RVh('a',{href:'data-freshness.html#ais_tracks'},'Coverage dates');
  }
  function jumpCoveredAisYear(){
    const year=latestCoveredAisYear();
    if(!year||S.year===year&&!S.allYears)return Promise.resolve();
    return Promise.resolve(goYear(year,{history:'push'})).then(()=>{
      const box=$('ly-ais');
      if(box&&box.offsetParent){box.focus();return}
      const prev=$('map-year-prev');
      if(prev)prev.focus();
    });
  }
  function bindAisYearJump(btn){
    if(!btn||btn.dataset.bound==='1')return btn;
    btn.dataset.bound='1';
    btn.addEventListener('click',()=>{jumpCoveredAisYear()});
    return btn;
  }
  function syncAisYearJump(btn){
    if(!btn)return;
    const year=latestCoveredAisYear();
    const show=!!(S.ais&&!S.allYears&&yearOutsideAis(S.year));
    btn.hidden=!show;
    btn.textContent='Show AIS day lines for '+year;
    btn.setAttribute('aria-label','Show worldwide AIS day lines for '+year);
    bindAisYearJump(btn);
  }
  function paintLegendTracks(){
    const yearEl=$('mp-legend-year');
    if(yearEl)yearEl.textContent=S.allYears?'All years':('Year '+(S.year||''));
    const tracksOn=!!S.tracks;
    const matched=!!(tracksOn&&S.tracksFC&&S.tracksFC.features&&S.tracksFC.features.length);
    const aisOn=!!(S.ais&&aisYearCovered()&&aisFeatureCount()>0);
    document.querySelectorAll('#mp-legend [data-track-legend]').forEach(el=>{
      const key=el.getAttribute('data-track-legend');
      if(key==='solid'||key==='join')el.hidden=!tracksOn;
      else if(key==='matched')el.hidden=!matched;
      else if(key==='ais')el.hidden=!aisOn;
    });
    const head=$('mp-legend-tracks-h');
    if(head){
      head.hidden=!(tracksOn||aisOn);
      head.textContent=S.allYears?'Tracks drawn for all years':('Tracks drawn for '+(S.year||'this year'));
    }
    const note=$('mp-legend-ais');
    if(note){
      note.replaceChildren();
      if(!S.allYears&&yearOutsideAis(S.year)){
        note.append(document.createTextNode((S.year||'This year')+' is outside AIS coverage. No AIS day lines are drawn. '));
      }else{
        note.append(document.createTextNode('AIS dates: 9 Aug 2021 to 17 Apr 2025. '));
      }
      note.append(freshnessAisLink());
    }
    const jumpWrap=$('mp-legend-ais-jump');
    const jumpBtn=$('mp-ais-year-jump');
    syncAisYearJump(jumpBtn);
    if(jumpWrap)jumpWrap.hidden=!(jumpBtn&&!jumpBtn.hidden);
  }
  function updateActive(){
    const parts=['Basemap'];
    if(S.showShips){
      parts.push(S.day>=0&&S.daily?'Positions on '+dayLabel(S.day):'Vessel positions');
      if(S.showHome&&S.day<0)parts.push('Home ports');
    }
    const aisChip=aisChipText();
    if(aisChip)parts.push(aisChip);
    if(S.depth)parts.push('Ocean depth');
    if(S.tracks)parts.push('Cruise tracks');
    if(S.plat){const t=[S.gl?'gliders':'',S.ar?'Argo floats':'',S.dr?'surface drifters':'',S.sd?'Saildrone missions':'',S.bu?'offshore buoys':''].filter(Boolean);const label=t.length<=1?t.join(''):t.slice(0,-1).join(', ')+' and '+t[t.length-1];parts.push('Uncrewed platforms'+(label?' ('+label+')':''))}
    if(S.area)parts.push('Area box');
    const fleetLabel=fleetChipText();
    if(fleetLabel)parts.push(fleetLabel);
    paintFleetCount();
    const host=$('mp-active-list');host.replaceChildren();
    parts.forEach(p=>host.append(RVh('span',{class:'badge rounded-pill mp-chip'},p)));
    paintLegendTracks();
  }

  /* ---------- tooltip (hover reveals names; no click needed) ---------- */
  const tip=()=>$('mp-tip');
  function showTip(point,lines){
    const t=tip();t.replaceChildren();
    lines.forEach((l,k)=>t.append(RVh(k?'div':'strong',{class:k?'small':''},l)));
    t.hidden=false;
    const W=$('mp-wrap').clientWidth,x=Math.min(point.x+14,W-t.offsetWidth-6);
    t.style.left=Math.max(4,x)+'px';t.style.top=Math.max(4,point.y-t.offsetHeight-10)+'px';
  }
  function hideTip(){tip().hidden=true}
  function recLine(o){
    if(o.p)return (o.r==='r'?'Recent position':'Older position')+', '+fmtDay(o.p.day);
    return 'No published position. Marker is at the home port'+(o.h&&o.h.name?' ('+o.h.name+')':'')+'.';
  }

  /* ---------- details panel (stays on the map) ---------- */
  function section(title,...kids){return RVh('section',{class:'mb-3'},RVh('h3',{class:'h6 mb-1'},title),...kids)}
  const dl=pairs=>RVh('dl',{class:'row small mb-0'},pairs.filter(p=>p[1]).map(([k,v])=>[RVh('dt',{class:'col-5 fw-normal text-body-secondary'},k),RVh('dd',{class:'col-7 mb-1'},v)]));
  const na=t=>RVh('p',{class:'small text-body-secondary mb-0 fst-italic'},t);
  function setMin(btn,open,name){
    if(!btn)return;
    btn.setAttribute('aria-expanded',open?'true':'false');
    btn.setAttribute('aria-label',(open?'Minimize ':'Expand ')+name);
  }
  /* A refresh of the area results keeps a minimized sheet minimized.
     Choosing a ship, a grouped list, or a new box expands it. */
  /* Ship and grouped-list details dismiss with the X. Area results stay on the caret. */
  function syncPanelClose(){
    const x=$('mp-panel-x');
    if(!x)return;
    x.hidden=!(S.panelKind==='ship'||S.panelKind==='list'||S.panelKind==='cruise'||S.panelKind==='plat');
  }
  function panelChrome(shown,expanded){
    const p=$('mp-panel');
    const stage=$('mp-stage')||$('mp-wrap');
    if(p)p.classList.toggle('mp-min-open',!!expanded);
    setMin($('mp-panel-min'),!!expanded,'details panel');
    syncPanelClose();
    if(!stage)return;
    stage.classList.toggle('mp-panel-open',!!shown);
    stage.classList.toggle('mp-panel-collapsed',!!shown&&!expanded);
  }
  function openPanel(title,body,keepFocus){
    hideTip();
    const p=$('mp-panel');
    const stay=!!S.panelMin&&S.panelKind==='box'&&!p.hidden;
    if(p.hidden&&!keepFocus)S.lastFocus=document.activeElement;
    $('mp-panel-title').textContent=title;
    $('mp-panel-body').replaceChildren(...body);
    p.hidden=false;
    if(stay){panelChrome(true,false);return}
    S.panelMin=false;
    panelChrome(true,true);
    if(!keepFocus)$('mp-panel-title').focus({preventScroll:true});
  }
  function applyPanelBody(open){
    const p=$('mp-panel');
    if(!p||p.hidden)return;
    S.panelMin=!open;
    panelChrome(true,!!open);
  }
  function hidePanel(){
    const p=$('mp-panel');if(!p||p.hidden)return;
    S.panelMin=false;
    p.hidden=true;
    panelChrome(false,false);
    select(-1);
    const f=S.lastFocus;S.lastFocus=null;
    if(f&&document.contains(f)&&typeof f.focus==='function')f.focus();
  }
  function closePanel(opt){
    const p=$('mp-panel');if(!p||p.hidden)return;
    S.panelKind='';
    hidePanel();
    if(opt&&opt.history==='skip')return;
    commitQuery({history:'replace',ship:null});
  }
  function select(i){
    S.selected=i;
    if(S.map&&S.map.getLayer('pt-sel'))S.map.setFilter('pt-sel',['==',['get','i'],i]);
  }
  function openShip(i,opt){
    const o=S.rows[i];if(!o)return;
    select(i);
    S.panelMin=false;
    S.panelKind='ship';
    if(!(opt&&opt.history==='skip'))commitQuery({history:'replace',ship:o.id});
    const body=[];
    const head=RVh('div',{class:'d-flex flex-wrap gap-2 align-items-center mb-2'},
      RVh('span',{class:'small text-body-secondary'},'Registry status:'),window.RV.statusBadge(o.status));
    body.push(head);
    if(o.op||o.c)body.push(RVh('p',{class:'small mb-2'},[o.op,o.c].filter(Boolean).join(', ')));
    /* Position */
    const recBox=RVh('div',{class:'d-flex align-items-center gap-2 mb-1'},legendSym(o.p?o.r:'n'),RVh('span',{class:'fw-semibold'},o.p?(o.r==='r'?'Recent position':'Older position'):'No published position'));
    const pos=[recBox];
    if(o.p){
      pos.push(dl([['Last position',fmtDay(o.p.day)],['Where',o.p.lat.toFixed(2)+', '+o.p.lon.toFixed(2)],['Source',SRC[o.p.src]]]));
    }else if(o.h){
      pos.push(na('No position in the published data. The marker sits at the home port'+(o.h.name?' ('+o.h.name+')':'')+'.'));
    }else{
      pos.push(na('No position and no home port coordinates, so this ship is not on the map.'));
    }
    if(o.status==='Retired'&&!S.showRetired&&(o.p||o.h))pos.push(na('Retired ships are hidden on the map. Turn on "Include retired ships" to see it.'));
    pos.push(RVh('p',{class:'small mb-0 mt-1'},RVh('span',{class:'fw-semibold'},'Live AIS status: '),'not available yet. Positions on this map come from archive sets that end on '+fmtDay(S.meta.latest)+'.'));
    body.push(section('Position',...pos));
    body.push(section('Identifiers',(o.imo||o.mmsi||o.cs)?dl([['IMO',o.imo],['MMSI',o.mmsi],['Call sign',o.cs],['Home port',o.hp]]):na('No IMO, MMSI or call sign on record.')));
    /* Cruises */
    const cr=[];
    if(o.sc){
      const line=(lbl,e)=>{const when=[e.a?fmtDay(e.a)+(e.b&&e.b!==e.a?' to '+fmtDay(e.b):''):'date not published',e.st].filter(Boolean).join(', ');const title=e.t||e.k||'entry';return RVh('li',null,RVh('span',{class:'text-body-secondary'},lbl+': '),title+' ('+when+')')};
      const items=[...o.sc.next.map(e=>line('Next',e)),...o.sc.recent.slice(0,1).map(e=>line('Latest',e))];
      if(items.length)cr.push(RVh('ul',{class:'small ps-3 mb-1'},items));
      cr.push(RVh('p',{class:'small mb-1'},RVh('a',{href:'schedule.html?ship='+encodeURIComponent(o.id)},'All '+o.sc.n.toLocaleString('en-US')+' schedule entries')));
    }
    if(o.r2r&&o.r2r.last.length){
      cr.push(RVh('p',{class:'small mb-1 fw-semibold'},'Latest R2R cruises ('+o.r2r.n.toLocaleString('en-US')+' in all)'));
      cr.push(RVh('ul',{class:'small ps-3 mb-0'},o.r2r.last.map(c=>RVh('li',null,c.id+': '+(c.t||'cruise')+' ('+fmtDay(c.a)+(c.b&&c.b!==c.a?' to '+fmtDay(c.b):'')+')'+(c.dp||c.ap?', '+[c.dp,c.ap].filter(Boolean).join(' to '):'')))));
    }
    if(!cr.length)cr.push(na('No cruise schedule or R2R cruise data yet.'));
    body.push(section('Cruises',...cr));
    /* Port calls */
    const pc=[RVh('p',{class:'small mb-1'},RVh('span',{class:'fw-semibold'},'Port calls from AIS: '),'not available yet.')];
    if(o.pc.length){
      pc.push(RVh('p',{class:'small mb-1 text-body-secondary'},'Ports from recent R2R cruises (departure and arrival):'));
      pc.push(RVh('ul',{class:'small ps-3 mb-0'},o.pc.map(x=>RVh('li',null,x.name+(x.day?' ('+fmtDay(x.day)+')':'')))));
    }
    body.push(section('Port calls',...pc));
    /* Data and links */
    const links=[RVh('li',null,RVh('a',{href:'vessels/'+encodeURIComponent(o.id)+'.html'},'Full vessel page'))];
    if(o.l.includes('t'))links.push(RVh('li',null,RVh('a',{href:'api/v1/tracks/'+encodeURIComponent(o.id)+'.geojson'},'Cruise tracks (GeoJSON)')));
    if(o.af)links.push(RVh('li',null,RVh('a',{href:o.af},'Simplified AIS track, 2021 to 2025 (GeoJSON)')));
    if(o.r2u)links.push(RVh('li',null,RVh('a',{href:o.r2u},'R2R vessel page')));
    if(o.l.includes('t'))links.push(RVh('li',null,RVh('a',{href:'map.html?ship='+encodeURIComponent(o.id)},'Cruise tracks on the current map page')));
    body.push(section('Data and links',RVh('ul',{class:'small ps-3 mb-0'},links)));
    openPanel(o.n,body,opt&&opt.keepFocus);
    if(opt&&opt.fly&&S.map&&onMap(o)){const w=where(o);S.map.flyTo({center:[w.lon,w.lat],zoom:Math.max(S.map.getZoom(),6),duration:reduceMotion?0:900})}
  }
  /* Cruise track click. The ship panel stays available from Ship details.
     AIS day lines do not call this. */
  /* Temporary: Cape Hatteras tracks are published as MV-0178. Cruise summaries stay on MV-0177 until the duplicate vessel record is merged. */
  const CRUISE_SUMMARY_VESSEL_ALIAS = { 'MV-0178': 'MV-0177' };
  function cruiseSummaryVessel(id){
    return CRUISE_SUMMARY_VESSEL_ALIAS[id] || id;
  }
  function appendCruiseSummary(rec){
    const CR=window.RV_CRUISE_RECORDS;
    if(!CR||typeof CR.summaryHref!=='function'||typeof CR.isPilot!=='function')return;
    if(!rec||!rec.v||!rec.id)return;
    const cid=String(rec.id);
    const vid=cruiseSummaryVessel(String(rec.v));
    if(!CR.isPilot(vid))return;
    const title='Cruise '+cid;
    Promise.resolve(CR.summaryHref(vid,cid)).then(function(href){
      if(!href||S.panelKind!=='cruise')return;
      const heading=$('mp-panel-title');
      const body=$('mp-panel-body');
      if(!heading||!body||heading.textContent!==title)return;
      if(body.querySelector('[data-cruise-summary]'))return;
      const p=RVh('p',{class:'small mb-2'},RVh('a',{href:href,'data-cruise-summary':'1'},'View cruise summary'));
      const shipBtn=body.querySelector('[data-ship-details]');
      if(shipBtn)shipBtn.before(p);
      else body.append(p);
    }).catch(function(){});
  }
  function openCruise(rec,opt){
    if(!rec)return;
    opt=opt||{};
    const o=rec.v&&S.byId?S.byId[rec.v]:null;
    S.panelMin=false;
    S.panelKind='cruise';
    const body=[];
    const idText=rec.id||'Cruise track';
    body.push(RVh('p',{class:'mb-2'},RVh('span',{class:'fw-semibold','data-cruise-id':'1'},idText)));
    const shipName=vesselName(rec)||(o&&o.n)||'';
    if(shipName)body.push(RVh('p',{class:'small mb-2'},RVh('span',{class:'text-body-secondary'},'Ship: '),RVh('span',{'data-cruise-ship':'1'},shipName)));
    let dates=rec.dates||'';
    if(!dates&&rec.a)dates=fmtDay(rec.a)+(rec.b&&rec.b!==rec.a?' to '+fmtDay(rec.b):'');
    if(dates)body.push(RVh('p',{class:'small mb-2'},RVh('span',{class:'text-body-secondary'},'Dates: '),RVh('span',{'data-cruise-dates':'1'},dates)));
    if(rec.matchLine){
      const lv=rec.lv==='A'||rec.lv==='B'?rec.lv:'';
      if(lv)body.push(RVh('p',{class:'small mb-2','data-match-source':'1'},RVh('span',{class:'text-body-secondary'},'Source: '),'Schedule match from position reports, level '+lv));
    }else{
      const srcLabel=rec.src?(TRK_SRC[rec.src]||sourceShort(rec.src)):'';
      if(srcLabel)body.push(RVh('p',{class:'small mb-2'},RVh('span',{class:'text-body-secondary'},'Source: '),srcLabel));
    }
    const approxText=(opt.approx||rec.note===APPROX_NOTE)?APPROX_NOTE:'';
    if(approxText)body.push(RVh('p',{class:'small text-body-secondary','data-approx':'1'},approxText));
    const links=linkItems(rec);
    if(links.length){
      const ul=RVh('ul',{class:'small ps-3 mb-2','data-cruise-links':'1'});
      links.forEach(L=>ul.append(RVh('li',null,RVh('a',{href:L.href},L.label))));
      body.push(RVh('h3',{class:'h6 mb-1'},'Cruise data'),ul);
    }
    if(rec.matchLine&&S.matchCaveat)body.push(RVh('p',{class:'small text-body-secondary','data-match-caveat':'1'},S.matchCaveat));
    if(datasetActive()&&DS.api&&DS.index&&rec&&rec.v&&rec.id){
      const mask=DS.api.lookupMask(DS.index,rec.v,rec.id,HATTERAS);
      const labels=mask==null?[]:DS.api.labelsForMask(mask);
      if(labels.length){
        body.push(RVh('h3',{class:'h6 mb-1'},'This cruise has'));
        const ul=RVh('ul',{class:'small ps-3 mb-2','data-cruise-datasets':'1'});
        labels.forEach(label=>ul.append(RVh('li',null,label)));
        body.push(ul);
      }
    }
    if(links.some(L=>L.label==='CCHDO hydrographic data')){
      const credit=cchdoCredit([rec.id]);
      if(credit)body.push(credit);
    }
    if(o){
      const b=RVh('button',{type:'button',class:'btn btn-outline-secondary btn-sm','data-ship-details':'1'},'Ship details');
      b.addEventListener('click',()=>openShip(o.i));
      body.push(b);
    }
    openPanel(rec.id?('Cruise '+rec.id):'Cruise track',body,!!opt.keepFocus);
    appendCruiseSummary(rec);
  }
  /* A dashed connector is a copy. The shared year record stays without a note. */
  function openTrackClick(rec,layerId){
    if(!rec)return;
    const joined=String(layerId||'').indexOf('join')>=0;
    openCruise(joined?Object.assign({},rec,{note:APPROX_NOTE}):rec);
  }
  /* Matched position line. The flag and any index URL live on the copy. */
  function matchedCopy(rec){
    if(!rec)return rec;
    const copy=Object.assign({},rec,{matchLine:true});
    const hit=S.cruiseById&&S.cruiseById[copy.id];
    if(hit&&hit.r2r_url)copy.r2r_url=hit.r2r_url;
    if(hit&&hit.doi)copy.doi=hit.doi;
    return copy;
  }
  function listPanel(title,rows,note){
    const sorted=rows.slice().sort((a,b)=>({r:0,s:1,n:2}[a.r]-{r:0,s:1,n:2}[b.r])||a.n.localeCompare(b.n));
    const body=[];
    if(note)body.push(RVh('p',{class:'small text-body-secondary'},note));
    if(!sorted.length)body.push(na('No ships here with the current layer settings.'));
    const ul=RVh('ul',{class:'list-unstyled mb-0 mp-list'});
    for(const o of sorted.slice(0,300)){
      const b=RVh('button',{type:'button',class:'btn btn-link btn-sm p-0 text-start'},o.n);
      b.addEventListener('click',()=>openShip(o.i,{fly:true}));
      ul.append(RVh('li',{class:'d-flex align-items-center gap-2 mb-1'},legendSym(o.r),b,RVh('span',{class:'small text-body-secondary'},o.p?fmtDay(o.p.day):'home port')));
    }
    body.push(ul);
    if(sorted.length>300)body.push(na('Showing the first 300.'));
    S.panelMin=false;
    S.panelKind='list';
    openPanel(title,body);
  }

  /* ---------- search ---------- */
  const norm=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  function search(q){
    const id=String(q||'').trim().toUpperCase();
    if(/^MV-[0-9]{4}$/.test(id)){
      return Object.prototype.hasOwnProperty.call(S.byId,id) ? [S.byId[id]] : [];
    }
    const t=norm(q).replace(/^(imo|mmsi)\s*:?\s*/,'');
    if(t.length<2)return [];
    const digits=/^\d+$/.test(t);
    const out=[];
    for(const o of S.rows){
      let sc=0;
      if(digits){
        if(o.imo===t||o.mmsi===t)sc=100;else if(o.imo.startsWith(t)||o.mmsi.startsWith(t))sc=60;
      }else{
        const n=norm(o.n);
        if(n===t)sc=100;else if(n.startsWith(t))sc=80;else if(n.split(/[\s.'"-]+/).some(w=>w.startsWith(t)))sc=70;else if(o.key.includes(t))sc=50;
        if(!sc&&o.cs&&norm(o.cs)===t)sc=90;
      }
      if(sc)out.push([sc+(onMap(o)?5:0)+(o.r==='r'?2:0),o]);
    }
    out.sort((a,b)=>b[0]-a[0]||a[1].n.localeCompare(b[1].n));
    return out.slice(0,10).map(x=>x[1]);
  }
  function renderResults(){
    const ul=$('mp-results'),q=$('mp-q');
    ul.replaceChildren();
    if(!S.matches.length){
      if(norm(q.value).length>=2&&!S.picked){ul.append(RVh('li',{class:'list-group-item small text-body-secondary',role:'option','aria-disabled':'true',id:'mp-opt-none'},'No ship matches that name, vessel ID, call sign, IMO or MMSI.'));ul.hidden=false;q.setAttribute('aria-expanded','true')}
      else{ul.hidden=true;q.setAttribute('aria-expanded','false')}
      q.removeAttribute('aria-activedescendant');return;
    }
    S.matches.forEach((o,k)=>{
      const meta=[o.id,o.imo?'IMO '+o.imo:'',o.mmsi?'MMSI '+o.mmsi:'',o.c,onMap(o)?(o.p?(o.r==='r'?'recent':'older')+' position':'at home port'):'not on map'].filter(Boolean).join(' · ');
      const li=RVh('li',{class:'list-group-item list-group-item-action d-flex align-items-center gap-2'+(k===S.activeOpt?' active':''),role:'option',id:'mp-opt-'+k,'aria-selected':k===S.activeOpt?'true':'false'},legendSym(o.r),RVh('span',null,RVh('span',{class:'d-block'},o.n),RVh('span',{class:'d-block small mp-opt-meta'},meta)));
      li.addEventListener('mousedown',ev=>{ev.preventDefault();pick(k)});
      ul.append(li);
    });
    ul.hidden=false;q.setAttribute('aria-expanded','true');
    if(S.activeOpt>=0)q.setAttribute('aria-activedescendant','mp-opt-'+S.activeOpt);else q.removeAttribute('aria-activedescendant');
  }
  function pick(k){
    const o=S.matches[k];if(!o)return;
    $('mp-q').value=o.n;S.matches=[];S.activeOpt=-1;S.picked=true;renderResults();
    openShip(o.i,{fly:true});
  }
  function bindSearch(){
    const q=$('mp-q');let tm=0;
    q.disabled=false;
    q.addEventListener('input',()=>{S.picked=false;clearTimeout(tm);tm=setTimeout(()=>{S.matches=search(q.value);S.activeOpt=S.matches.length?0:-1;renderResults()},60)});
    q.addEventListener('keydown',ev=>{
      if(ev.key==='ArrowDown'||ev.key==='ArrowUp'){if(!S.matches.length)return;ev.preventDefault();const d=ev.key==='ArrowDown'?1:-1;S.activeOpt=(S.activeOpt+d+S.matches.length)%S.matches.length;renderResults()}
      else if(ev.key==='Enter'){ev.preventDefault();if(S.activeOpt>=0)pick(S.activeOpt)}
      else if(ev.key==='Escape'){S.matches=[];renderResults()}
    });
    q.addEventListener('blur',()=>setTimeout(()=>{S.matches=[];renderResults()},150));
    $('mp-search-form').addEventListener('submit',ev=>ev.preventDefault());
  }

  /* ---------- daily playback (data/ais_tracks/daily.json, same file as the home page globe) ---------- */
  function parseDaily(raw){
    if(!raw||typeof raw!=='object'||raw.schema!==1||raw.scale!==10000)return null;
    const t0=String(raw.t0||''),t1=String(raw.t1||'');
    if(!DAY.test(t0)||!DAY.test(t1))return null;
    const base=Date.UTC(+t0.slice(0,4),+t0.slice(5,7)-1,+t0.slice(8,10));
    const days=Math.round((Date.UTC(+t1.slice(0,4),+t1.slice(5,7)-1,+t1.slice(8,10))-base)/86400000)+1;
    if(!(days>0&&days<10000))return null;
    const hold=Number.isInteger(raw.hold_min)?raw.hold_min:720;
    const vs=[];
    for(const row of (Array.isArray(raw.v)?raw.v.slice(0,100):[])){
      if(!row||!VID.test(String(row.id)))continue;
      const segs=[];
      for(const s of (Array.isArray(row.s)?row.s:[])){
        if(!Array.isArray(s)||s.length<5||(s.length-3)%2)continue;
        const k=s[0],a=s[1],b=s[2];if(![1,2,3].includes(k)||!Number.isInteger(a)||!Number.isInteger(b)||b<=a)continue;
        const pts=[];let bad=false;
        for(let j=3;j<s.length;j+=2){const lon=s[j]/1e4,lat=s[j+1]/1e4;if(!okLL(lon,lat)){bad=true;break}pts.push([lon,lat])}
        if(!bad&&pts.length)segs.push({k,a,b,pts});
      }
      segs.sort((x,y)=>x.a-y.a);
      if(segs.length)vs.push({id:String(row.id),name:plain(row.name,120),c:/^#[0-9a-fA-F]{6}$/.test(String(row.c))?String(row.c):'#5b2a86',segs});
    }
    return vs.length?{t0,base,days,hold,vs}:null;
  }
  const dayIso=d=>S.daily?new Date(S.daily.base+d*86400000).toISOString().slice(0,10):'';
  const dayLabel=d=>S.daily?fmtDay(dayIso(d)):'';
  function dayIndex(iso){
    if(!S.daily||!DAY.test(iso))return NaN;
    return Math.round((Date.UTC(+iso.slice(0,4),+iso.slice(5,7)-1,+iso.slice(8,10))-S.daily.base)/86400000);
  }
  /* urlAll is set at boot, before the index returns and goAllYears sets allYears.
     Until that index arrives, keep the whole file. After a later year change, years is
     already filled and allYears is false, so a single year uses its own window. */
  function pendingAllYears(){return !!(S.urlAll&&!S.allYears&&!(S.years&&S.years.length))}
  function shareYear(){
    if(S.allYears||pendingAllYears())return 'all';
    return /^\d{4}$/.test(String(S.year||''))?String(S.year):'';
  }
  /* One selected year, clipped to the daily file. All years keeps the whole file. */
  function playWindow(){
    const D=S.daily;if(!D)return null;
    const last=D.days-1,file1=dayIso(last);
    const yNow=shareYear();
    const full={lo:0,hi:last,empty:false,year:yNow||String(S.year||''),days:D.days,t0:D.t0,t1:file1};
    if(yNow==='all'||!/^\d{4}$/.test(String(S.year||'')))return full;
    const y=String(S.year),start=y+'-01-01',end=y+'-12-31';
    if(end<D.t0||start>file1)return {lo:0,hi:-1,empty:true,year:y,days:D.days,t0:D.t0,t1:file1};
    const loIso=start>D.t0?start:D.t0,hiIso=end<file1?end:file1;
    return {lo:dayIndex(loIso),hi:dayIndex(hiIso),empty:false,year:y,days:D.days,t0:D.t0,t1:file1};
  }
  function showNoDaily(){
    const el=$('pb-label');if(!el)return;
    const D=S.daily,y=/^\d{4}$/.test(String(S.year||''))?String(S.year):'this year';
    if(!D){el.textContent='No daily positions for '+y+'.';return}
    el.textContent='No daily positions for '+y+'. Daily positions cover '+fmtDay(D.t0)+' to '+fmtDay(dayIso(D.days-1))+'.';
  }
  function applyPlayControls(){
    const rng=$('pb-day'),di=$('pb-date');if(!rng||!di||!S.daily)return;
    const w=playWindow();
    if(!w||w.empty){
      rng.min='0';rng.max='0';rng.value='0';rng.setAttribute('aria-valuetext','No daily positions');
      di.min='';di.max='';di.value='';return;
    }
    rng.min=String(w.lo);rng.max=String(w.hi);
    const shown=S.day>=w.lo&&S.day<=w.hi?S.day:w.hi;
    rng.value=String(shown);
    di.min=dayIso(w.lo);di.max=dayIso(w.hi);
    di.value=S.day>=w.lo&&S.day<=w.hi?dayIso(S.day):dayIso(w.hi);
    rng.setAttribute('aria-valuetext',dayLabel(shown));
  }
  function loadDaily(){
    if(!S.dailyP)S.dailyP=fetch('data/ais_tracks/daily.json',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(raw=>{
      const d=parseDaily(raw);if(!d)throw new Error('bad daily file');S.daily=d;
      applyPlayControls();
      const w=playWindow();if(w&&w.empty&&S.day<0)showNoDaily();
      return d;
    }).catch(err=>{S.dailyP=null;$('pb-label').textContent='Daily positions could not load.';throw err});
    return S.dailyP;
  }
  function posAt(v,m){
    let last=null;
    for(const s of v.segs){
      if(s.a>m)break;
      if(m<=s.b){
        if(s.pts.length===1)return s.pts[0];
        const f=(m-s.a)/(s.b-s.a),x=f*(s.pts.length-1),j=Math.min(Math.floor(x),s.pts.length-2),g=x-j;
        const p=s.pts[j],q=s.pts[j+1];return [p[0]+(q[0]-p[0])*g,p[1]+(q[1]-p[1])*g];
      }
      last=s;
    }
    return last&&m-last.b<=S.daily.hold?last.pts[last.pts.length-1]:null;
  }
  /* About 2 km. A shorter span keeps the plain icon instead of a guessed direction. */
  const COURSE_MIN_DEG=0.02;
  function lonDelta(a,b){
    let d=b-a;
    if(d>180)d-=360;else if(d<-180)d+=360;
    return d;
  }
  /* Clockwise degrees from north. Null when the two points are the same place. */
  function bearingDeg(a,b){
    if(!a||!b||!okLL(a[0],a[1])||!okLL(b[0],b[1]))return null;
    const dlon=lonDelta(a[0],b[0]);
    const mid=(a[1]+b[1])*Math.PI/360;
    const east=dlon*Math.cos(mid),north=b[1]-a[1];
    if(east*east+north*north<1e-12)return null;
    let deg=Math.atan2(east,north)*180/Math.PI;
    if(deg<0)deg+=360;
    return deg;
  }
  function sepDeg(a,b){
    if(!a||!b)return 0;
    const dlon=lonDelta(a[0],b[0]);
    const mid=(a[1]+b[1])*Math.PI/360;
    const east=dlon*Math.cos(mid),north=b[1]-a[1];
    return Math.sqrt(east*east+north*north);
  }
  /* Course made good at minute m, from the interpolated position and a nearby point on the same span.
     Null when the ship is holding, the span is a single point, or the span is shorter than COURSE_MIN_DEG. */
  function courseAt(segs,m,hold){
    if(!Array.isArray(segs)||typeof m!=='number'||!isFinite(m))return null;
    const gap=Number.isFinite(hold)?hold:720;
    let last=null;
    for(const s of segs){
      if(!s||!Array.isArray(s.pts)||!s.pts.length||typeof s.a!=='number'||typeof s.b!=='number')continue;
      if(s.a>m)break;
      if(m<=s.b){
        if(s.pts.length<2||!(s.b>s.a))return null;
        const n=s.pts.length;
        const f=Math.min(1,Math.max(0,(m-s.a)/(s.b-s.a)));
        const x=f*(n-1);
        let j=Math.floor(x);
        if(j>=n-1)j=n-2;
        const g=x-j,A=s.pts[j],B=s.pts[j+1];
        if(!A||!B||sepDeg(A,B)<COURSE_MIN_DEG)return null;
        const dlon=lonDelta(A[0],B[0]);
        const p=[A[0]+dlon*g,A[1]+(B[1]-A[1])*g];
        if(p[0]>180)p[0]-=360;else if(p[0]<-180)p[0]+=360;
        const from=g<0.999?p:A,to=g<0.999?B:p;
        const leg=sepDeg(from,to)<COURSE_MIN_DEG?bearingDeg(A,B):bearingDeg(from,to);
        return leg;
      }
      last=s;
    }
    if(last&&m-last.b<=gap)return null;
    return null;
  }
  function renderDay(){
    const D=S.daily;if(!D||S.day<0||!S.map||!S.map.getSource('day'))return;
    const m=S.day*1440+720,from=m-3*1440,pts=[],trails=[];
    let eligible=0;
    for(const v of D.vs){
      if(!inFleet(v.id))continue;
      eligible++;
      const p=posAt(v,m);
      const o=S.byId[v.id];
      if(p){
        const props={i:o?o.i:-1,n:o?o.n:v.name,c:v.c};
        const h=courseAt(v.segs,m,D.hold);
        if(typeof h==='number'&&isFinite(h)){let hr=Math.round(h*10)/10;if(hr>=360)hr=0;props.h=hr}
        pts.push({type:'Feature',properties:props,geometry:{type:'Point',coordinates:p}});
      }
      const line=[];
      for(const s of v.segs){if(s.b<from)continue;if(s.a>m)break;for(const q of s.pts)line.push(q)}
      if(p)line.push(p);
      const parts=[];let cur=[];
      for(const q of line){if(cur.length&&Math.abs(q[0]-cur[cur.length-1][0])>180){if(cur.length>1)parts.push(cur);cur=[]}cur.push(q)}
      if(cur.length>1)parts.push(cur);
      if(parts.length)trails.push({type:'Feature',properties:{c:v.c},geometry:{type:'MultiLineString',coordinates:parts}});
    }
    S.dayFC={type:'FeatureCollection',features:pts};
    S.map.getSource('day').setData(S.dayFC);
    S.map.getSource('trail').setData({type:'FeatureCollection',features:trails});
    $('pb-label').textContent=dayLabel(S.day)+': '+pts.length+' of '+eligible+' ships reporting';
    $('pb-day').setAttribute('aria-valuetext',dayLabel(S.day));
    $('pb-date').value=dayIso(S.day);
    updateActive();
  }
  /* An explicit day action turns vessel positions on. A playback frame does not. */
  function revealPlaybackPositions(){
    if(S.showShips)return;
    S.showShips=true;
    syncShipsUi();
  }
  function applyDayNow(d){
    const w=playWindow();
    if(!w||w.empty){showNoDaily();return false}
    d=Math.round(Number(d));
    if(!Number.isFinite(d))return false;
    d=Math.max(w.lo,Math.min(w.hi,d));
    const entering=S.day<0;
    S.day=d;
    applyPlayControls();
    if(entering){setVis(SHIP_LAYERS,false);setVis(['day-pt','day-trail','day-trail-case'],S.showShips);$('pb-exit').disabled=false;hideTip()}
    renderDay();
    return true;
  }
  async function setDay(d,opt){
    /* history skip is a restore or a playback frame. A real day action bumps so an older restore cannot land later. */
    const held=opt&&typeof opt.nav==='number';
    if(!held&&!(opt&&opt.history==='skip'))bumpNav();
    const gen=held?opt.nav:S.navGen;
    await loadDaily();
    if(gen!==S.navGen)return;
    const w=playWindow();
    if(!w||w.empty){
      if(S.day>=0||S.playing)exitPlayback({history:'skip'});
      showNoDaily();
      if(!(opt&&opt.history==='skip'))commitQuery({history:'replace',day:'clear'});
      return;
    }
    revealPlaybackPositions();
    if(!applyDayNow(d))return;
    if(!(opt&&opt.history==='skip')&&!S.playing)commitQuery({history:'replace',day:'write'});
  }
  /* Reclamp the open day when the year changes. Runs before that change writes the address bar. */
  function syncPlayYear(opt){
    if(!S.daily)return;
    applyPlayControls();
    if(opt&&opt.restore){
      if(S.day<0){
        const w=playWindow(),lab=$('pb-label');
        if(w&&w.empty)showNoDaily();
        else if(lab&&lab.textContent.indexOf('No daily positions')===0)lab.textContent='Latest positions';
      }
      return;
    }
    const w=playWindow();
    if(!w||w.empty){
      const had=S.day>=0;
      stopPlay({history:'skip'});
      if(had){
        S.day=-1;setVis(['day-pt','day-trail','day-trail-case'],false);setVis(SHIP_LAYERS,S.showShips);
        $('pb-exit').disabled=true;updateActive();
      }
      showNoDaily();
      return;
    }
    if(S.day<0){
      const lab=$('pb-label');
      if(lab&&lab.textContent.indexOf('No daily positions')===0)lab.textContent='Latest positions';
      return;
    }
    let d=S.day;
    if(d<w.lo)d=w.lo;
    else if(d>w.hi){d=w.hi;stopPlay({history:'skip'})}
    applyDayNow(d);
  }
  function exitPlayback(opt){
    stopPlay({history:'skip'});
    S.day=-1;setVis(['day-pt','day-trail','day-trail-case'],false);setVis(SHIP_LAYERS,S.showShips);
    $('pb-label').textContent='Latest positions';$('pb-exit').disabled=true;
    applyPlayControls();updateActive();
    if(!(opt&&opt.history==='skip'))commitQuery({history:'replace',day:'clear'});
  }
  function frame(ts){
    if(!S.playing)return;
    if(!S.lastFrame)S.lastFrame=ts;
    S.acc+=(ts-S.lastFrame)/1000*S.speed;S.lastFrame=ts;
    if(S.acc>=1){
      const step=Math.floor(S.acc);S.acc-=step;
      const w=playWindow();
      if(!w||w.empty){exitPlayback();showNoDaily();return}
      if(S.day+step>=w.hi){applyDayNow(w.hi);stopPlay();return}
      applyDayNow(S.day+step);
    }
    if(S.playing)requestAnimationFrame(frame);
  }
  async function startPlay(){
    const gen=S.navGen;
    await loadDaily();
    if(gen!==S.navGen)return;
    const w=playWindow();
    if(!w||w.empty){showNoDaily();return}
    if(S.day<w.lo||S.day>=w.hi)await setDay(w.lo,{nav:gen});
    else revealPlaybackPositions();
    if(gen!==S.navGen)return;
    S.playing=true;S.lastFrame=0;S.acc=0;
    const b=$('pb-play');b.textContent='Pause';b.setAttribute('aria-pressed','true');
    requestAnimationFrame(frame);
  }
  function stopPlay(opt){
    const was=S.playing;S.playing=false;
    const b=$('pb-play');if(b){b.textContent='Play';b.setAttribute('aria-pressed','false')}
    if(was&&S.day>=0&&!(opt&&opt.history==='skip'))commitQuery({history:'replace',day:'write'});
  }
  function bindPlayback(){
    ['pb-play','pb-day','pb-speed','pb-date','pb-go'].forEach(id=>$(id).disabled=false);
    $('pb-play').addEventListener('click',()=>{bumpNav();S.playing?stopPlay():startPlay().catch(()=>{})});
    const rng=$('pb-day');
    const ensure=()=>{loadDaily().catch(()=>{})};
    rng.addEventListener('focus',ensure);rng.addEventListener('pointerdown',ensure);
    rng.addEventListener('input',()=>{stopPlay({history:'skip'});setDay(+rng.value).catch(()=>{})});
    rng.addEventListener('keydown',ev=>{
      const k=ev.key;if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown'].includes(k))return;
      ev.preventDefault();
      bumpNav();
      const gen=S.navGen;
      loadDaily().then(()=>{
        if(gen!==S.navGen)return;
        const w=playWindow();
        if(!w||w.empty){
          if(S.playing||S.day>=0)exitPlayback();
          showNoDaily();
          return;
        }
        stopPlay({history:'skip'});
        const cur=S.day<0?w.hi:S.day;
        const big=ev.shiftKey?30:1;
        let d=cur;
        if(k==='ArrowLeft'||k==='ArrowDown')d=cur-big;else if(k==='ArrowRight'||k==='ArrowUp')d=cur+big;
        else if(k==='PageDown')d=cur-30;else if(k==='PageUp')d=cur+30;else if(k==='Home')d=w.lo;else if(k==='End')d=w.hi;
        return setDay(d,{nav:gen});
      }).catch(()=>{});
    });
    $('pb-speed').addEventListener('change',ev=>{const v=+ev.target.value;S.speed=[1,3,7,30].includes(v)?v:7});
    /* Reject a bad date before pausing. Pausing writes the day that is showing, so a rejection must not pause first. */
    const jump=()=>{
      const v=$('pb-date').value;
      bumpNav();
      const gen=S.navGen;
      loadDaily().then(()=>{
        if(gen!==S.navGen)return;
        if(!DAY.test(v))return;
        const w=playWindow();
        if(!w||w.empty){
          if(S.playing||S.day>=0)exitPlayback();
          showNoDaily();
          return;
        }
        const d=dayIndex(v);
        if(!Number.isFinite(d)||d<w.lo||d>w.hi){
          $('pb-label').textContent='Pick a date from '+fmtDay(dayIso(w.lo))+' to '+fmtDay(dayIso(w.hi))+'.';
          return;
        }
        stopPlay({history:'skip'});
        return setDay(d,{nav:gen});
      }).catch(()=>{})};
    $('pb-go').addEventListener('click',jump);
    $('pb-date').addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();jump()}});
    $('pb-exit').addEventListener('click',()=>{bumpNav();exitPlayback()});
  }

  /* ---------- cruise tracks and AIS day lines for one year ---------- */
  const YEAR_FILE=/^data\/tracks\/years\/\d{4}\.js$/;
  const TRK_SRC={r2r:'R2R cruise navigation',ncei:'NCEI / NOAA Ocean Exploration',jasadcp:'JASADCP shipboard ADCP track'};
  const AIS_LO='2021-08-09',AIS_HI='2025-04-17';
  const emptyFC=()=>({type:'FeatureCollection',features:[]});
  const yearCache=Object.create(null);
  function parseAssigned(text){
    const s=String(text||'');let i=s.indexOf('{');
    while(i>=0){
      let body=s.slice(i).trim();if(body.endsWith(';'))body=body.slice(0,-1).trim();
      try{return JSON.parse(body)}catch(e){}
      i=s.indexOf('{',i+1);
    }
    return null;
  }
  function overlapsYear(a,b,year){
    if(!DAY.test(a)||!/^\d{4}$/.test(year))return false;
    const end=DAY.test(b)?b:a;
    return a<=year+'-12-31'&&end>=year+'-01-01';
  }
  /* Valid runs only. A bad coordinate or an explicit gap (null, or any value that is not a
     lon/lat) ends the run, so the next fix is not joined across it. Separate lines stay separate.
     A renderer chunk keeps the last vertex so the following segment is not dropped. A longitude
     jump over 180 stays in the run: search unwraps that short crossing, and drawing splits it. */
  function cleanParts(g){
    if(!g||typeof g!=='object')return [];
    const raw=g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[];
    const parts=[];
    const flush=cur=>{if(cur.length>1)parts.push(cur);return []};
    for(const line of (Array.isArray(raw)?raw:[])){
      if(!Array.isArray(line))continue;
      let cur=[];
      for(const q of line){
        if(!Array.isArray(q)||!okLL(q[0],q[1])){cur=flush(cur);continue}
        cur.push([q[0],q[1]]);
        if(cur.length>=8000){
          const keep=cur[cur.length-1];
          cur=flush(cur);
          cur=[keep];
        }
        if(parts.length>=400)return parts;
      }
      cur=flush(cur);
      if(parts.length>=400)return parts;
    }
    return parts;
  }
  const ALL_LABEL='All years';
  /* A shared year the Ship map does not list stays on screen. Step to the nearest
     listed year, or to All years when the held year is already past the newest one. */
  function heldYearTarget(dir){
    const years=S.years||[];
    if(!years.length)return '';
    const raw=String(S.year||'');
    if(!/^\d{4}$/.test(raw))return years[years.length-1];
    const n=+raw;
    if(dir<0){
      for(let i=years.length-1;i>=0;i--)if(+years[i]<n)return years[i];
      return '';
    }
    for(let i=0;i<years.length;i++)if(+years[i]>n)return years[i];
    return '';
  }
  function yearIsHeld(){
    return !S.allYears&&!!(S.years&&S.years.length)&&S.years.indexOf(S.year)<0;
  }
  function syncYear(){
    const years=S.years,all=!!S.allYears,i=all?-1:years.indexOf(S.year);
    const held=yearIsHeld();
    const val=$('map-year-value'),note=$('map-year-note'),prev=$('map-year-prev'),next=$('map-year-next'),bar=$('map-year');
    const hand=!!(!all&&years.length&&(held?!heldYearTarget(1):i===years.length-1));
    if(val)val.textContent=all?ALL_LABEL:(S.year||'');
    if(prev)prev.disabled=!years.length||(!all&&(held?!heldYearTarget(-1):i<=0));
    if(next){
      next.disabled=all||!years.length||(!held&&i<0);
      const label=hand?ALL_LABEL:'Next year';
      next.setAttribute('aria-label',label);
      if(hand)next.setAttribute('title',label);else next.removeAttribute('title');
    }
    if(note){
      if(all&&S.yearBusy)note.textContent='Loading '+(S.yearDone||0)+' of '+(S.yearTotal||years.length||0);
      else note.textContent=S.yearBusy?'Loading':(S.yearFail?'Could not load':'');
    }
    if(bar){
      if(S.yearBusy)bar.setAttribute('aria-busy','true');else bar.removeAttribute('aria-busy');
      bar.setAttribute('data-year',all?'all':(S.year||''));
    }
  }
  function put(id,fc){const src=S.map&&S.map.getSource(id);if(src)src.setData(fc||emptyFC())}
  /* Search keeps the full geometry. Paint splits long connectors onto trk-join
     and splits a date-line crossing so it is not drawn through Greenwich. */
  function drawSplitFC(fc){
    const solid=[],join=[];
    const feats=fc&&Array.isArray(fc.features)?fc.features:[];
    for(const f of feats){
      if(!f||!f.geometry)continue;
      const g=f.geometry;
      const coords=g.type==='MultiLineString'?g.coordinates:g.type==='LineString'?[g.coordinates]:[];
      const split=drawSplit(coords);
      const props=f.properties||{};
      if(split.solid.length)solid.push({type:'Feature',id:f.id,properties:props,geometry:{type:'MultiLineString',coordinates:split.solid}});
      if(split.join.length)join.push({type:'Feature',id:f.id,properties:props,geometry:{type:'MultiLineString',coordinates:split.join}});
    }
    return {solid:{type:'FeatureCollection',features:solid},join:{type:'FeatureCollection',features:join}};
  }
  function putCruise(fc){
    const parts=drawSplitFC(fc||emptyFC());
    put('trk',parts.solid);
    put('trk-join',parts.join);
  }
  function tokenColor(name,fallback){
    let v='';
    try{v=getComputedStyle(document.documentElement).getPropertyValue(name).trim()}catch(err){}
    return v||fallback;
  }
  function joinPaint(){
    return {'line-color':tokenColor('--bs-secondary-color','#6c757d'),'line-dasharray':[1.2,1.6],'line-width':['interpolate',['linear'],['zoom'],1,1.1,6,1.6,12,2.2],'line-opacity':0.72};
  }
  function chunkLayerIds(){
    const ids=[],layers=S.map&&S.map.getStyle()?S.map.getStyle().layers:[];
    for(const layer of layers||[])if(String(layer.id||'').indexOf('trk-all-')===0)ids.push(layer.id);
    return ids;
  }
  function applyTracksVis(){setVis(['trk-case','trk','trk-join','tracks-case','tracks'].concat(chunkLayerIds()),S.tracks)}
  function applyAisVis(){setVis(['aisg-case','aisg'],!!(S.ais&&S.aisFC&&S.aisFC.features.length))}
  function srcBlank(key){
    return {key:key,state:'idle',req:0,loaded:0,expected:0,skipped:0,reason:'',missingYears:[],missing:0,failed:0};
  }
  function nfmt(n){return (n||0).toLocaleString('en-US')}
  function yearOutsideAis(year){
    return /^\d{4}$/.test(String(year||''))&&(year<'2021'||year>'2025');
  }
  function forgetYear(year){
    if(year==null||year===''){for(const k of Object.keys(yearCache))delete yearCache[k];return}
    delete yearCache[year];
  }
  function liveGen(my){return my==null||my===S.yearGen}
  function setLayerStatus(t){const st=$('mp-layer-status');if(st)st.textContent=t||''}
  function coveredForAis(){
    const st=S.sources.year.state;
    if(!S.tracks)return [];
    if(st==='loading'||st==='idle')return null;
    if(st==='failed')return [];
    if(S.allYears)return S.coverSet||[];
    return S.yearVids||[];
  }
  function aisLead(){
    const a=S.sources.ais;
    if(a.state==='partial'){
      const n=(a.missing||0)+(a.failed||0);
      return n+' AIS vessel file'+(n===1?' is':'s are')+' unavailable.';
    }
    return 'AIS tracks unavailable.';
  }
  function aisNoteText(){
    if(!S.ais)return '';
    const a=S.sources.ais;
    if(!S.allYears&&yearOutsideAis(S.year)&&a.state!=='failed'&&a.state!=='partial')return 'This year is outside worldwide AIS coverage (9 Aug 2021 to 17 Apr 2025). No AIS day lines are drawn.';
    if(a.state==='loading')return a.expected?('Loading AIS tracks ('+a.loaded+' of '+a.expected+' vessels)...'):'Loading AIS tracks...';
    if(a.state==='outsideCoverage')return 'This year is outside worldwide AIS coverage (9 Aug 2021 to 17 Apr 2025). No AIS day lines are drawn.';
    if(a.state==='failed'&&a.reason==='manifest')return 'AIS tracks unavailable. The file list could not be loaded. Retry.';
    if(a.state==='failed')return 'AIS tracks unavailable. Retry.';
    if(a.state==='partial'){
      const n=(a.missing||0)+(a.failed||0)||0;
      if(a.missing&&!a.failed)return n+' AIS vessel file'+(n===1?'':'s')+' unavailable. Retry.';
      if(a.failed&&!a.missing)return n+' AIS vessel file'+(n===1?'':'s')+' failed to load. Retry.';
      return n+' AIS vessel files unavailable. Retry.';
    }
    if(a.state==='ready'&&a.reason==='empty')return 'No AIS day lines in the loaded files.';
    return '';
  }
  function boxCountNow(){return S.boxResult&&Array.isArray(S.boxResult.rows)?S.boxResult.rows.length:0}
  /* Status line for a live box. The panel, the layer status, and the CSV share this sentence. */
  function boxStatusText(){
    const res=S.boxResult;
    const n=boxCountNow();
    const box=S.box?(' Box '+boxParam(S.box)+'.'):'';
    const yearLoading=S.allYears&&(S.sources.year.state==='loading'||S.sources.year.state==='idle');
    const scanLoading=!res||!!res.counting;
    if(S.allYears&&(yearLoading||scanLoading)){
      const loaded=S.sources.year.loaded||0;
      const total=S.sources.year.expected||S.yearTotal||(S.years||[]).length||0;
      return 'Counting... '+loaded+' of '+total+' years loaded, '+nfmt(n)+' cruise'+(n===1?'':'s')+' so far.'+box;
    }
    const miss=(S.sources.year.missingYears||[]).join(', ');
    if(S.allYears&&(S.sources.year.state==='partial'||S.sources.year.state==='failed')){
      let text='At least '+nfmt(n)+' cruise'+(n===1?'':'s')+'.';
      if(miss)text+=' '+miss+' unavailable.';
      else if(S.sources.year.state==='failed')text+=' Cruise tracks unavailable. Retry.';
      return text+box;
    }
    if(!n){
      const where=S.allYears?'all years':(S.year||'this year');
      return 'No matching tracks in the available records for '+where+'. Other cruises may have visited this area.'+box;
    }
    const m=res&&res.shipSet?res.shipSet.size:0;
    const y0=res&&res.y0||'',y1=res&&res.y1||'';
    let text=nfmt(n)+' cruise'+(n===1?'':'s')+' by '+nfmt(m)+' ship'+(m===1?'':'s')+' crossed this box';
    if(!S.allYears&&S.year)text+=' in '+S.year;
    if(y0&&y1)text+=', dated '+y0+' to '+y1;
    return text+'.'+box;
  }
  function formatDiscovery(){
    const retry=[],links=[],actions=[];
    let incomplete=false;
    const ysrc=S.sources.year,lsrc=S.sources.lines,asrc=S.sources.ais,isrc=S.sources.index;
    const aisNote=aisNoteText();
    const pack=(text,extra)=>({text:text,aisNote:aisNote,incomplete:!!(extra&&extra.incomplete),retry:(extra&&extra.retry)||retry,links:(extra&&extra.links)||links,actions:(extra&&extra.actions)||actions,loading:!!(extra&&extra.loading),force:!!(extra&&extra.force)});
    if(isrc.state==='failed')return pack('Year index unavailable. Retry.',{incomplete:true,retry:['index']});
    if(isrc.state==='loading'&&ysrc.state==='idle')return pack('Loading cruise tracks...',{loading:true});
    if(!S.tracks&&!S.ais)return pack('No discovery source is selected. Turn on Cruise tracks or Worldwide AIS.',{actions:['reset'],force:true});
    if(S.tracks&&(ysrc.state==='loading'||ysrc.state==='idle')){
      if(S.box&&S.allYears&&ysrc.state==='loading')return pack(boxStatusText(),{loading:true,incomplete:true,actions:['export']});
      const label=S.allYears?'all years':(S.year||'');
      return pack('Loading '+label+' cruise tracks...',{loading:true});
    }
    if(S.tracks&&ysrc.state==='failed'&&!S.allYears){
      const bits=[(S.year||'This year')+' tracks unavailable. Retry.'];
      retry.push('year');incomplete=true;
      if(lsrc.state==='ready')bits.push(nfmt(S.tracksFC&&S.tracksFC.features.length)+' simplified cruise lines are still available.');
      else if(lsrc.state==='failed'){bits.push('Matched cruise lines unavailable. Retry.');retry.push('lines')}
      else if(lsrc.state==='loading')bits.push('Loading matched cruise lines...');
      if(S.ais&&(asrc.state==='failed'||asrc.state==='partial')){bits.push(aisLead());retry.push('ais')}
      return pack(bits.join(' '),{incomplete:true,retry:retry,actions:['export']});
    }
    if(S.tracks&&S.allYears&&(ysrc.state==='partial'||ysrc.state==='failed')){
      if(S.box){
        const bits=[boxStatusText()];
        retry.push('year');incomplete=true;
        if(lsrc.state==='ready')bits.push(nfmt(S.tracksFC&&S.tracksFC.features.length)+' simplified cruise lines are still available.');
        else if(lsrc.state==='failed'){bits.push('Matched cruise lines unavailable. Retry.');retry.push('lines')}
        else if(lsrc.state==='loading')bits.push('Loading matched cruise lines...');
        if(S.ais&&(asrc.state==='failed'||asrc.state==='partial')){bits.push(aisLead());retry.push('ais')}
        const acts=['export'];
        if(!boxCountNow())acts.push('wider');
        return pack(bits.join(' '),{incomplete:true,retry:retry,actions:acts});
      }
      if(ysrc.state==='failed'){
        const bits=['Cruise tracks unavailable. Retry.'];
        retry.push('year');
        if(lsrc.state==='ready')bits.push(nfmt(S.tracksFC&&S.tracksFC.features.length)+' simplified cruise lines are still available.');
        else if(lsrc.state==='failed'){bits.push('Matched cruise lines unavailable. Retry.');retry.push('lines')}
        else if(lsrc.state==='loading')bits.push('Loading matched cruise lines...');
        if(S.ais&&(asrc.state==='failed'||asrc.state==='partial')){bits.push(aisLead());retry.push('ais')}
        return pack(bits.join(' '),{incomplete:true,retry:retry,actions:['export']});
      }
      const miss=(ysrc.missingYears||[]).join(', ');
      let text=nfmt(fleetCruiseCount())+' candidates from '+(ysrc.loaded||0)+' of '+(ysrc.expected||0)+' years. '+(miss||'Some years')+' unavailable.';
      retry.push('year');incomplete=true;
      if(lsrc.state==='failed'){text+=' Matched cruise lines unavailable. Retry.';retry.push('lines')}
      else if(lsrc.state==='loading')text+=' Loading matched cruise lines...';
      if(S.ais&&(asrc.state==='failed'||asrc.state==='partial')){text+=' '+aisLead();retry.push('ais')}
      return pack(text,{incomplete:true,retry:retry,actions:['export']});
    }
    const parts=[];
    if(S.tracks&&ysrc.state==='ready'){
      if(S.box){
        const text=boxStatusText();
        const empty=!!(S.boxResult&&S.boxResult.ready&&!S.boxResult.counting&&!boxCountNow());
        parts.push(text);
        if(empty){
          links.push({href:'guide.html#map',label:'Track coverage'});
          actions.push('wider');
        }
      }else if(S.allYears)parts.push(nfmt(fleetCruiseCount())+' cruise tracks for all years (R2R, NCEI, and JASADCP where those years have them).');
      else parts.push(nfmt(fleetCruiseCount())+' cruise tracks for '+S.year+' (R2R, NCEI, and JASADCP where that year has them).');
      const c=S.tracksFC?S.tracksFC.features.length:0;
      if(lsrc.state==='loading')parts.push('Loading matched cruise lines...');
      else if(lsrc.state==='failed'){parts.push('Matched cruise lines unavailable. Retry.');retry.push('lines');incomplete=true}
      else if(lsrc.state==='ready'&&c)parts.push(nfmt(c)+' simplified cruise lines.');
    }else if(!S.tracks&&S.ais)parts.push('Cruise tracks are off.');
    if(S.ais&&asrc.state==='loading')parts.push('Loading AIS tracks...');
    else if(S.ais&&(asrc.state==='failed'||asrc.state==='partial')){parts.push(aisLead());retry.push('ais');incomplete=true}
    else if(S.ais&&asrc.state==='ready'){
      const a=S.aisFC?S.aisFC.features.length:0;
      if(a)parts.push(nfmt(a)+' AIS day lines for ships without a cruise track'+(S.allYears?' in the AIS window.':' in this year.'));
      else if(S.allYears)parts.push('No AIS day lines. Worldwide AIS covers 9 Aug 2021 to 17 Apr 2025.');
      else if(yearOutsideAis(S.year))parts.push('No AIS day lines for this year. Worldwide AIS covers 9 Aug 2021 to 17 Apr 2025.');
    }else if(S.ais&&asrc.state==='outsideCoverage')parts.push('No AIS day lines for this year. Worldwide AIS covers 9 Aug 2021 to 17 Apr 2025.');
    if(ysrc.state==='ready'||ysrc.state==='partial'||ysrc.state==='failed')actions.push('export');
    return pack(parts.join(' '),{incomplete:incomplete,retry:retry,links:links,actions:actions});
  }
  function ensureAisNote(){
    let el=$('ly-ais-note');if(el)return el;
    const box=$('ly-ais');if(!box||!box.parentNode||!box.parentNode.parentNode)return null;
    el=document.createElement('div');
    el.id='ly-ais-note';
    el.className='small text-body-secondary mb-0 ms-4';
    box.parentNode.parentNode.insertBefore(el,box.parentNode.nextSibling);
    return el;
  }
  /* The coverage sentence is long enough to wrap the Layers list. Keep the facts, folded behind one short line. Other notes stay open. */
  function paintAisNote(){
    const el=ensureAisNote();if(!el)return;
    const text=aisNoteText();
    const outside=!!(text&&text.indexOf('outside worldwide AIS coverage')>=0);
    const key=text+'|'+(outside?'1':'0')+'|'+(S.ais?'1':'0')+'|'+(S.year||'')+'|'+(S.allYears?'all':'');
    el.hidden=!text&&!outside;
    if(el.dataset.note===key){
      const jump=el.querySelector('#ly-ais-year-jump');
      if(jump)syncAisYearJump(jump);
      return;
    }
    el.dataset.note=key;
    el.replaceChildren();
    if(!text&&!outside)return;
    if(outside){
      const d=document.createElement('details');
      const s=document.createElement('summary');
      s.textContent='Outside AIS coverage';
      const p=document.createElement('p');
      p.className='mb-0 mt-1';
      p.textContent=text;
      d.append(s,p);
      el.append(d);
      const extra=document.createElement('p');
      extra.className='mb-0 mt-1';
      extra.append(freshnessAisLink());
      el.append(extra);
      const jump=RVh('button',{type:'button',class:'btn btn-outline-secondary btn-sm mt-1',id:'ly-ais-year-jump'},'Show AIS day lines for '+latestCoveredAisYear());
      syncAisYearJump(jump);
      el.append(jump);
      el.hidden=false;
      return;
    }
    el.textContent=text;
  }
  function ensureActions(){
    let host=$('mp-src-actions');if(host)return host;
    const st=$('mp-layer-status');if(!st||!st.parentNode)return null;
    host=document.createElement('div');
    host.id='mp-src-actions';
    host.className='d-flex flex-wrap gap-1 mt-1';
    st.parentNode.insertBefore(host,st.nextSibling);
    return host;
  }
  function retryLabel(key,n){
    if(n===1)return 'Retry';
    if(key==='lines')return 'Retry matched lines';
    if(key==='ais')return 'Retry AIS';
    if(key==='index')return 'Retry year index';
    return 'Retry tracks';
  }
  function fillActions(host,report,withIds){
    host.replaceChildren();
    const keys=[];
    (report.retry||[]).forEach(key=>{if(keys.indexOf(key)<0)keys.push(key)});
    const attr=(id,label)=>withIds?{type:'button',class:'btn btn-outline-secondary btn-sm',id:id}:{type:'button',class:'btn btn-outline-secondary btn-sm'};
    keys.forEach(key=>{
      const b=RVh('button',attr('mp-retry-'+key,retryLabel(key,keys.length)),retryLabel(key,keys.length));
      b.addEventListener('click',()=>{retrySource(key)});
      host.append(b);
    });
    const acts=report.actions||[];
    if(acts.indexOf('export')>=0&&(report.incomplete||!withIds)){
      if(datasetCsvBlocked()){
        const b=RVh('button',attr('mp-src-export'),'Download list');
        b.disabled=true;
        host.append(b);
      }else{
        const b=RVh('button',attr('mp-src-export'),report.incomplete?'Download list (incomplete)':'Download list');
        b.addEventListener('click',()=>{exportCandidates()});
        host.append(b);
      }
    }
    if(acts.indexOf('wider')>=0&&S.box){
      const b=RVh('button',attr('mp-src-wider'),'Search a wider area');
      b.addEventListener('click',()=>{widenBox()});
      host.append(b);
    }
    if(acts.indexOf('reset')>=0){
      const b=RVh('button',attr('mp-src-reset'),'Reset layers');
      b.addEventListener('click',()=>{resetDiscovery()});
      host.append(b);
    }
    (report.links||[]).forEach(L=>{
      const a=RVh('a',withIds?{href:L.href,class:'small align-self-center',id:'mp-cov-link'}:{href:L.href,class:'small align-self-center'},L.label);
      host.append(a);
    });
    if(withIds)host.hidden=!host.childNodes.length;
  }
  function paintActions(report){
    const host=ensureActions();if(!host)return;
    fillActions(host,report,true);
  }
  function paintPanelStatus(report){
    if(S.panelKind!=='box')return;
    const body=$('mp-panel-body');if(!body)return;
    const p=body.querySelector('[data-discovery]');
    if(p)p.textContent=report.text||'';
    const acts=body.querySelector('[data-discovery-actions]');
    if(acts)fillActions(acts,report,false);
  }
  function renderStatus(){
    paintAisNote();
    if(S.drawing)return;
    if((S.depth||S.plat)&&!S.tracks&&!S.box)return;
    const report=formatDiscovery();
    paintActions(report);
    paintPanelStatus(report);
    if(S.box){setBoxMsg(report.text);setLayerStatus(report.text);return}
    setLayerStatus(report.text);
  }
  /* Leading = + - @ tab or CR would be a formula in a spreadsheet. Prefix those cells. */
  function csvCell(s){
    let t=String(s==null?'':s);
    if(/^[=+\-@\t\r]/.test(t))t="'"+t;
    t=t.replace(/"/g,'""');
    return /[",\n\r]/.test(t)?'"'+t+'"':t;
  }
  /* Name only, as stored on the cruise. A value that contains @ or a run of seven digits is dropped. */
  function chiefName(raw){
    const t=plain(raw,80).replace(/[\u2013\u2014]/g,'-');
    if(!t||t.indexOf('@')>=0)return '';
    if(t.replace(/\D/g,'').length>=7)return '';
    return t;
  }
  /* Licence text the cruise file already states. A slice label is used only when it is the
     published label for that source. Anything else, including a missing note, stays blank. */
  function cruiseLicense(src,label,note){
    const written=plain(note,300).replace(/[\u2013\u2014]/g,'-');
    if(written)return written;
    if(src==='r2r'&&label==='R2R cruise navigation (CC0)')return 'CC0';
    if(src==='ncei'&&label==='NCEI / NOAA Ocean Exploration ship navigation (public domain)')return 'public domain';
    return '';
  }
  function candidateRecs(){
    if(tracksWithheld()||DS.yearHold||DS.yearBad)return [];
    if(S.box){
      const rows=S.boxResult&&Array.isArray(S.boxResult.rows)?S.boxResult.rows:[];
      return fleetRecs(rows);
    }
    return fleetRecs(S.trkRecs);
  }
  const CSV_HEADER='cruise_id,vessel_id,source,dates,vessel_name,metadata_url,doi_url,vessel_page_url,also_in_url,chief_scientist,route,type,license,note,cchdo_url';
  function cchdoCsv(rec){
    const hit=linkItems(rec).find(L=>L.label==='CCHDO hydrographic data');
    return hit?hit.href:'';
  }
  function csvLine(rec){
    rec=rec||{};
    return [csvCell(rec.id),csvCell(rec.v),csvCell(rec.src),csvCell(rec.dates),csvCell(vesselName(rec)),csvCell(metaUrl(rec)),csvCell(doiCsv(rec)),csvCell(vesselPageUrl(rec)),csvCell(alsoUrl(rec)),csvCell(rec.chief),csvCell(rec.route),csvCell(rec.ctype),csvCell(rec.license),csvCell(rec.note),csvCell(cchdoCsv(rec))].join(',');
  }
  function exportCandidates(){
    if(datasetCsvBlocked())return;
    const report=formatDiscovery();
    const rows=candidateRecs();
    if((datasetActive()||DS.trackShip)&&(report.incomplete||!rows.length))return;
    const lines=[CSV_HEADER];
    for(const rec of rows)lines.push(csvLine(rec));
    const blob=new Blob([lines.join('\n')],{type:'text/csv'});
    const a=document.createElement('a');
    a.href=URL.createObjectURL(blob);
    const suffix=datasetActive()?'-dataset-filtered':((report.incomplete&&!DS.trackShip)?'-incomplete':'');
    a.download='cruise-tracks-'+(S.allYears?'all':(S.year||'year'))+suffix+'.csv';
    document.body.append(a);a.click();a.remove();
    setTimeout(()=>{URL.revokeObjectURL(a.href)},1000);
  }
  function widenBox(){
    const b=S.box;if(!b)return;
    const g=5,s=Math.max(-90,b.s-g),n=Math.min(90,b.n+g);
    let w=b.w,e=b.e;
    if(b.w<=b.e){
      w=Math.max(-180,b.w-g);e=Math.min(180,b.e+g);
      if(w>e||(e-w)>=360){w=-180;e=180}
    }else if((b.w-b.e)<=2*g){w=-180;e=180}
    else{w=b.w-g;if(w<-180)w+=360;e=b.e+g;if(e>180)e-=360}
    setCruiseBox(canonBox({w:w,e:e,n:n,s:s}),{refit:true,panel:true,userSearch:true});
  }
  function resetDiscovery(){
    bumpNav();
    S.tracks=true;S.ais=true;
    const t=$('ly-tracks'),a=$('ly-ais');
    if(t)t.checked=true;if(a)a.checked=true;
    if(S.depth){S.depth=false;const d=$('ly-depth');if(d)d.checked=false;setVis(['gebco'],false)}
    if(S.plat){S.plat=false;const p=$('ly-plat');if(p)p.checked=false;setVis(['plat-cl','plat-cl-n','plat-pt'],false);const gl=$('ly-gl'),ar=$('ly-ar'),dr=$('ly-dr'),sd=$('ly-sd'),bu=$('ly-bu');if(gl)gl.disabled=true;if(ar)ar.disabled=true;if(dr)dr.disabled=true;if(sd)sd.disabled=true;if(bu)bu.disabled=true;hidePlatCredit()}
    applyTracksVis();
    if(S.day<0)commitQuery({history:'replace',day:'clear'});
    if(S.allYears)return goAllYears({history:'replace'});
    return goYear(S.year,{history:'replace'});
  }
  function syncYearState(){
    const st=S.sources.year.state;
    S.yearBusy=st==='loading';
    S.yearFail=st==='failed';
  }
  function beginViews(){
    S.boxHits=null;S.boxLive=false;
    cancelBoxScan();
    S.trkFC=emptyFC();S.trkRecs=[];S.yearVids=[];
    S.tracksFC=emptyFC();S.aisFC=emptyFC();
    applyChunkFleet();
    putCruise(emptyFC());put('tracks',emptyFC());put('aisg',emptyFC());
  }
  function applyYearPack(pack){
    if(!pack||!pack.valid){failYear(pack&&pack.malformed?'malformed':'missing');return}
    S.sources.year.state='ready';
    S.sources.year.loaded=pack.recs.length;
    S.sources.year.expected=1;
    S.sources.year.skipped=pack.skipped||0;
    S.sources.year.reason=pack.empty?'empty':'';
    S.sources.year.missingYears=[];
    S.trkFC={type:'FeatureCollection',features:pack.fc.features.slice()};
    S.trkRecs=pack.recs.slice();
    S.yearVids=pack.vids.slice();
    S.yearFail=false;
    refreshMatchedLines();
    if(S.box)finishSingleBox();
  }
  function failYear(reason){
    S.sources.year.state='failed';
    S.sources.year.reason=reason||'missing';
    S.sources.year.loaded=0;
    S.sources.year.expected=1;
    S.trkFC=emptyFC();S.trkRecs=[];S.yearVids=[];
    S.yearFail=true;
    if(S.box)finishSingleBox();
  }
  function classifyAis(pack){
    if(!pack||pack.reason==='manifest')return {state:'failed',reason:'manifest',features:[],loaded:0,expected:pack&&pack.total||0,failed:pack&&pack.failed||0,missing:pack&&pack.missing||0};
    const features=Array.isArray(pack.features)?pack.features:[];
    const total=pack.total|0,failed=pack.failed|0,missing=pack.missing|0;
    if(total===0&&failed===0&&missing===0)return {state:'ready',reason:'empty',features:features,loaded:0,expected:0,failed:0,missing:0};
    if((failed+missing)>0&&!features.length)return {state:'failed',reason:missing?'missing':'failed',features:features,loaded:Math.max(0,total-failed-missing),expected:total,failed:failed,missing:missing};
    if(failed>0||missing>0)return {state:'partial',reason:missing?'missing':'failed',features:features,loaded:Math.max(0,total-failed-missing),expected:total,failed:failed,missing:missing};
    return {state:'ready',reason:'',features:features,loaded:total,expected:total,failed:0,missing:0};
  }
  function publishAisView(my){
    if(!liveGen(my))return;
    if(!S.ais){S.sources.ais.state='off';S.aisFC=emptyFC();return}
    if(!S.allYears&&yearOutsideAis(S.year)){S.sources.ais.state='outsideCoverage';S.aisFC=emptyFC();return}
    const meta=S.aisMeta;
    if(!meta||(meta.state!=='ready'&&meta.state!=='partial')){
      if(meta&&meta.state==='failed'){
        S.sources.ais.state='failed';
        S.sources.ais.reason=meta.reason||'manifest';
        S.sources.ais.loaded=meta.loaded||0;
        S.sources.ais.expected=meta.expected||0;
        S.sources.ais.failed=meta.failed||0;
        S.sources.ais.missing=meta.missing||0;
      }
      S.aisFC=emptyFC();
      return;
    }
    const covered=coveredForAis();
    if(covered==null){S.aisFC=emptyFC();return}
    S.sources.ais.state=meta.state;
    S.sources.ais.loaded=meta.loaded||0;
    S.sources.ais.expected=meta.expected||0;
    S.sources.ais.failed=meta.failed||0;
    S.sources.ais.missing=meta.missing||0;
    S.sources.ais.skipped=meta.missing||0;
    S.sources.ais.reason=meta.reason||'';
    S.aisAll=meta.features||[];
    S.aisFC=S.allYears?filterAisAll(covered):filterAis(S.year,covered);
  }
  function afterOptional(my){
    if(!liveGen(my))return;
    publishAisView(my);
    publishTracks();
    if(S.panelKind==='box')paintPanelStatus(formatDiscovery());
  }
  function trackStatus(){renderStatus()}
  function publishTracks(){
    if(tracksWithheld()||DS.yearHold||DS.yearBad){
      putCruise(emptyFC());put('tracks',emptyFC());put('aisg',S.aisFC||emptyFC());
      applyChunkFleet();applyTracksVis();applyAisVis();
      renderStatus();updateActive();paintDatasetUi();
      return;
    }
    let trk;
    if(S.allYears)trk=emptyFC();
    else if(S.box)trk=(S.boxLive&&Array.isArray(S.boxHits))?{type:'FeatureCollection',features:fleetFeatures(S.boxHits)}:emptyFC();
    else trk={type:'FeatureCollection',features:fleetFeatures(S.trkFC&&S.trkFC.features)};
    putCruise(trk);put('tracks',S.tracksFC||emptyFC());put('aisg',S.aisFC||emptyFC());
    applyChunkFleet();
    applyTracksVis();applyAisVis();
    renderStatus();
    updateActive();
    paintDatasetUi();
  }
  async function loadIndex(){
    const r=await fetch('data/tracks/year_index.js',{credentials:'same-origin'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const obj=parseAssigned(await r.text());
    if(!obj||typeof obj!=='object'||!obj.years||typeof obj.years!=='object')throw new Error('bad year index');
    const years=Object.keys(obj.years).filter(y=>/^\d{4}$/.test(y)&&YEAR_FILE.test(String(obj.years[y]&&obj.years[y].file||'')));
    years.sort((a,b)=>+a-+b);
    S.yearFiles=Object.create(null);
    for(const y of years){const file=String(obj.years[y].file);if(file===('data/tracks/years/'+y+'.js'))S.yearFiles[y]=file}
    return years.filter(y=>S.yearFiles[y]);
  }
  function buildYear(obj){
    if(!obj||typeof obj!=='object'||!obj.vessels||typeof obj.vessels!=='object'||Array.isArray(obj.vessels)){
      return {valid:false,ok:false,malformed:true,empty:true,fc:emptyFC(),recs:[],vids:[],skipped:0};
    }
    const recs=[],feats=[],vids=[];
    let skipped=0;
    const vessels=obj.vessels;
    for(const id of Object.keys(vessels)){
      if(!VID.test(id)){skipped++;continue}
      const slices=Array.isArray(vessels[id])?vessels[id]:[vessels[id]];
      let any=false;
      for(const slice of slices){
        if(!slice||typeof slice!=='object'||!Array.isArray(slice.features)){skipped++;continue}
        const src=own(TRK_SRC,slice.source)?slice.source:'r2r';
        const label=typeof slice.label==='string'?slice.label:'';
        for(const f of slice.features){
          if(feats.length>=5000)break;
          const pr=(f&&f.properties)||{},parts=cleanParts(f&&f.geometry);
          if(!parts.length){skipped++;continue}
          /* A slash is part of some published cruise ids. It stays text. The R2R link
             still requires letters, digits, underscore, or hyphen, so a slash is not a new URL. */
          const cid=/^[A-Za-z0-9_./-]{1,40}$/.test(String(pr.cruise_id||''))?String(pr.cruise_id):'';
          const rawUrl=window.RV&&RV.safeUrl?RV.safeUrl(String(pr.url||'')):'';
          const sac=/^\d{4,8}$/.test(String(pr.sac_id||''))?String(pr.sac_id):'';
          const note=pr.license!=null&&String(pr.license)!==''?pr.license:pr.license_note;
          const alsoSac=(Array.isArray(pr.also_sac_ids)?pr.also_sac_ids:[]).map(String).filter(s=>/^\d{4,8}$/.test(s));
          const rec={k:recs.length,id:cid,v:id,src,dates:plain(pr.dates,80).replace(/[\u2013\u2014]/g,'-'),url:/^https:\/\//i.test(rawUrl)?rawUrl:'',doi:plain(pr.doi,120).replace(/[\u2013\u2014]/g,'-'),sac:sac,alsoSac:alsoSac,chief:chiefName(pr.chief_scientist),route:plain(pr.route,120).replace(/[\u2013\u2014]/g,'-'),ctype:plain(pr.type,40).replace(/[\u2013\u2014]/g,'-'),license:cruiseLicense(src,label,note)};
          recs.push(rec);any=true;
          feats.push({type:'Feature',id:rec.k,properties:{k:rec.k,src,v:id},geometry:{type:'MultiLineString',coordinates:parts}});
        }
      }
      if(any)vids.push(id);
    }
    return {valid:true,ok:true,empty:feats.length===0,fc:{type:'FeatureCollection',features:feats},recs:recs,vids:vids,skipped:skipped};
  }
  async function loadYear(year){
    const hit=yearCache[year];
    if(hit&&hit.valid)return hit;
    delete yearCache[year];
    const file=S.yearFiles[year];
    if(!YEAR_FILE.test(String(file||''))||file!=='data/tracks/years/'+year+'.js')return {valid:false,ok:false,malformed:true,empty:true,fc:emptyFC(),recs:[],vids:[],skipped:0};
    const r=await fetch(file,{credentials:'same-origin'});
    if(!r.ok)throw new Error('HTTP '+r.status);
    const built=buildYear(parseAssigned(await r.text()));
    if(built.valid)yearCache[year]=built;
    return built;
  }
  function matchCaveatFrom(note){
    const text=String(note||'');
    if(text.indexOf('probably on this cruise')<0||text.indexOf('not proof')<0||text.indexOf('data were collected')<0)return '';
    return 'A match means the ship was probably on this cruise, not proof that data were collected.';
  }
  function loadCruiseIndex(){
    if(S.cruiseIndexP)return S.cruiseIndexP;
    S.cruiseById=S.cruiseById||{};
    S.cruiseIndexP=fetch('data/cruise_index.json',{credentials:'same-origin'}).then(r=>{
      if(!r.ok)throw new Error('HTTP '+r.status);
      return r.json();
    }).then(doc=>{
      const by={};
      const rows=doc&&Array.isArray(doc.cruises)?doc.cruises:[];
      for(const row of rows){
        if(!row||typeof row!=='object')continue;
        const id=plain(row.id,40);
        if(!id)continue;
        const url=typeof row.r2r_url==='string'?row.r2r_url:'';
        const doi=typeof row.doi==='string'?row.doi:'';
        if(url||doi)by[id]={r2r_url:url,doi:doi};
      }
      S.cruiseById=by;
      const note=doc&&doc.meta&&typeof doc.meta.method_note==='string'?doc.meta.method_note:'';
      S.matchCaveat=matchCaveatFrom(note);
      return by;
    }).catch(()=>{S.cruiseIndexP=null;S.cruiseById={};S.matchCaveat='';return {}});
    return S.cruiseIndexP;
  }
  function ensureCruiseLines(){
    loadCruiseIndex();
    if(!S.cruiseP)S.cruiseP=fetch('data/cruise_lines.json',{credentials:'same-origin'}).then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(raw=>{
      if(!raw||typeof raw!=='object'||!Array.isArray(raw.features)){const err=new Error('bad cruise lines');S.cruiseP=null;throw err}
      const feats=[],recs=[];
      for(const f of raw.features.slice(0,5000)){
        const g=f&&f.geometry,p=(f&&f.properties)||{};if(!g)continue;
        const lines=g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[];
        const parts=(Array.isArray(lines)?lines:[]).map(l=>Array.isArray(l)?l.filter(q=>Array.isArray(q)&&okLL(q[0],q[1])).map(q=>[q[0],q[1]]):[]).filter(l=>l.length>1);
        if(!parts.length)continue;
        const rec={k:recs.length,id:plain(p.id,30),v:VID.test(String(p.vessel_id))?String(p.vessel_id):'',lv:p.level==='A'?'A':'B',a:DAY.test(String(p.start))?String(p.start):'',b:DAY.test(String(p.end))?String(p.end):''};
        recs.push(rec);
        feats.push({type:'Feature',id:rec.k,properties:{k:rec.k,lv:rec.lv},geometry:{type:'MultiLineString',coordinates:parts}});
      }
      S.cruiseAll=feats;S.cruiseRecs=recs;return {features:feats,empty:!feats.length};
    }).catch(err=>{S.cruiseP=null;S.cruiseAll=null;S.cruiseRecs=[];throw err});
    return S.cruiseP;
  }
  function filterCruise(year){
    const feats=S.cruiseAll||[],recs=S.cruiseRecs||[];
    const keep=f=>{
      const rec=recs[f.properties.k];
      if(!rec||!inFleet(rec.v))return false;
      if((datasetActive()||DS.trackShip||DS.blocked)&&S.box)return false;
      if(datasetActive()||DS.trackShip){
        const hit=(S.trkRecs||[]).find(row=>row&&row.v===rec.v&&row.id===rec.id);
        if(hit&&!recMatch(hit))return false;
        if(!hit&&(datasetActive()||DS.trackShip))return false;
      }
      if(year==='all')return true;
      return overlapsYear(rec.a,rec.b,year);
    };
    const features=feats.filter(keep);
    S.tracksRecs=recs.slice();
    return {type:'FeatureCollection',features:features};
  }
  /* Cached matched lines can be filtered while the year records are still empty.
     A dataset filter or Only this ship then drops every line. Rebuild them once
     those records are in. Tracks that are off stay empty. */
  function refreshMatchedLines(){
    if(!S.tracks||!S.cruiseAll)return;
    S.tracksFC=filterCruise(S.allYears?'all':S.year);
  }
  /* While an area box is active, a dataset filter, Only this ship, or a blocked
     link empties the matched lines. Rebuild and publish them when the box ends. */
  function restoreMatchedLines(){
    refreshMatchedLines();
    put('tracks',(!S.tracks||tracksWithheld())?emptyFC():(S.tracksFC||emptyFC()));
  }
  function ensureAis(force){
    if(force){S.aisP=null}
    if(!force&&S.aisMeta&&(S.aisMeta.state==='ready'||S.aisMeta.state==='partial')&&S.aisP)return Promise.resolve(S.aisMeta);
    if(!S.aisP){
      const req=++S.aisReq;
      const run=(window.RV&&typeof RV.aisgLoadAll==='function')?RV.aisgLoadAll({onProgress:(done,total,failed,missing)=>{
        if(req!==S.aisReq)return;
        if(S.sources.ais.state!=='loading')return;
        S.sources.ais.loaded=done||0;
        S.sources.ais.expected=total||0;
        S.sources.ais.failed=failed||0;
        S.sources.ais.missing=missing||0;
        paintAisNote();
      }}):Promise.resolve(null);
      S.aisP=Promise.resolve(run).then(pack=>{
        if(req!==S.aisReq)return null;
        const meta=classifyAis(pack);
        if(meta.state==='failed')S.aisP=null;
        S.aisMeta=meta;
        S.aisAll=meta.features||[];
        return meta;
      }).catch(err=>{
        if(req!==S.aisReq)throw err;
        S.aisP=null;
        S.aisMeta={state:'failed',reason:'manifest',features:[],loaded:0,expected:0,failed:0,missing:0};
        S.aisAll=[];
        throw err;
      });
    }
    return S.aisP;
  }

  function filterAis(year,covered){
    const features=[],skip=new Set(covered||[]);
    if(year<'2021'||year>'2025')return emptyFC();
    for(const f of (S.aisAll||[])){
      if(!f||f.type!=='Feature')continue;
      const p=f.properties||{},vid=String(p.vid||'');
      if(p.kind!=='track'||!VID.test(vid)||skip.has(vid)||!inFleet(vid))continue;
      const a=String(p.start||'').slice(0,10),b=String(p.end||'').slice(0,10);
      if(!overlapsYear(a,b,year)||b<AIS_LO||a>AIS_HI)continue;
      const g=f.geometry;if(!g||g.type!=='MultiLineString')continue;
      features.push({type:'Feature',properties:{v:vid,a,b},geometry:g});
      if(features.length>=20000)break;
    }
    return {type:'FeatureCollection',features};
  }
  function datesOverlapAis(dates){
    const m=String(dates||'').match(/\d{4}-\d{2}-\d{2}/g);
    if(!m||!m.length)return false;
    const a=m[0],b=m[m.length-1],lo=a<b?a:b,hi=a<b?b:a;
    return lo<=AIS_HI&&hi>=AIS_LO;
  }
  function filterAisAll(covered){
    const features=[],skip=new Set(covered||[]);
    for(const f of (S.aisAll||[])){
      if(!f||f.type!=='Feature')continue;
      const p=f.properties||{},vid=String(p.vid||'');
      if(p.kind!=='track'||!VID.test(vid)||skip.has(vid)||!inFleet(vid))continue;
      const a=String(p.start||'').slice(0,10),b=String(p.end||'').slice(0,10);
      if(!DAY.test(a))continue;
      const end=DAY.test(b)?b:a;
      if(end<AIS_LO||a>AIS_HI)continue;
      const g=f.geometry;if(!g||g.type!=='MultiLineString')continue;
      features.push({type:'Feature',properties:{v:vid,a,b},geometry:g});
      if(features.length>=20000)break;
    }
    return {type:'FeatureCollection',features};
  }
  function clearChunks(){
    S.allChunkFCs=[];
    const map=S.map;if(!map||!map.getStyle())return;
    const ids=(map.getStyle().layers||[]).map(l=>l.id);
    for(const id of ids){if(id.indexOf('trk-all-')===0&&map.getLayer(id))map.removeLayer(id)}
    const srcs=Object.keys(map.getStyle().sources||{});
    for(const id of srcs){if(id.indexOf('trk-all-')===0&&map.getSource(id))map.removeSource(id)}
  }
  function addChunkLayers(i,fc){
    const map=S.map;if(!map||!map.getStyle()||!fc)return;
    const id='trk-all-'+i;
    const shown=drawSplitFC(fc);
    if(!map.getSource(id))map.addSource(id,{type:'geojson',data:shown.solid});
    else map.getSource(id).setData(shown.solid);
    const vis=S.tracks?'visible':'none';
    const before=map.getLayer('tracks-case')? 'tracks-case':undefined;
    const filt=combinedTrackFilter();
    const caseLayer={id:id+'-case',type:'line',source:id,layout:{visibility:vis,'line-join':'round','line-cap':'round'},paint:{'line-color':'#ffffff','line-width':3.8,'line-opacity':0.92}};
    const lineLayer={id:id,type:'line',source:id,layout:{visibility:vis,'line-join':'round','line-cap':'round'},paint:{'line-color':'#7b2cbf','line-width':1.6,'line-opacity':0.95}};
    if(filt){caseLayer.filter=filt;lineLayer.filter=filt}
    if(!map.getLayer(id+'-case'))map.addLayer(caseLayer,before);
    if(!map.getLayer(id))map.addLayer(lineLayer,before);
    const jid=id+'-join';
    if(!map.getSource(jid))map.addSource(jid,{type:'geojson',data:shown.join});
    else map.getSource(jid).setData(shown.join);
    const joinLayer={id:jid,type:'line',source:jid,layout:{visibility:vis,'line-join':'round','line-cap':'butt'},paint:joinPaint()};
    if(filt)joinLayer.filter=filt;
    if(!map.getLayer(jid))map.addLayer(joinLayer,before);
    bindTrkLayer(id);
    bindTrkLayer(jid);
    applyChunkFleet();
  }
  function restoreChunks(){(S.allChunkFCs||[]).forEach((fc,i)=>addChunkLayers(i,fc))}
  function finishNav(opt){
    opt=opt||{};
    if(S.box){
      applyCruiseBox({refit:!!S.boxPendingFit,panel:S.panelKind==='box'||!!S.boxAnnounce});
      S.boxPendingFit=false;S.boxAnnounce=false;
    }else if(S.boxBad){
      setBoxMsg('Could not read that box. Use west, south, east, north in decimal degrees.');
      S.boxBad=false;
      S.boxHits=null;S.boxLive=false;
      putCruise({type:'FeatureCollection',features:(tracksWithheld()?[]:fleetFeatures(S.trkFC&&S.trkFC.features))});
      restoreMatchedLines();
    }else{
      S.boxHits=null;S.boxLive=false;
      putCruise({type:'FeatureCollection',features:(tracksWithheld()?[]:fleetFeatures(S.trkFC&&S.trkFC.features))});
      restoreMatchedLines();
      if(S.tracks)trackStatus();
    }
    if(!opt.restore)return;
    if(S.panelKind==='ship'){
      const share=readShare(new URLSearchParams(location.search));
      const o=mappedShip(share.ship);
      if(o)openShip(o.i,{history:'skip',keepFocus:true});
      return;
    }
    /* History records that a grouped ship list was open, not which ships were in it.
       Leave the panel only when that list is still what is on screen. A later panel,
       such as the area results, is stale once this entry is restored. */
    if(S.panelKind==='list'){
      const panel=$('mp-panel');
      const body=$('mp-panel-body');
      const showingList=!!(panel&&!panel.hidden&&body&&body.querySelector('.mp-list'));
      if(!showingList){hidePanel();S.panelKind=''}
      return;
    }
    if(S.panelKind!=='box'&&$('mp-panel')&&!$('mp-panel').hidden)hidePanel();
  }
  /* Matched lines and AIS complete on their own req counter. A year file retry bumps yearGen and must not drop a request that is still the latest one. Turning the layer off, or a newer kick, bumps req so a late response cannot publish. */
  function kickLines(my){
    void my;
    if(!S.tracks){
      S.sources.lines.req++;
      S.sources.lines.state='off';
      S.tracksFC=emptyFC();
      return Promise.resolve();
    }
    const req=++S.sources.lines.req;
    const apply=()=>{
      S.sources.lines.state='ready';
      S.sources.lines.loaded=(S.cruiseAll||[]).length;
      S.sources.lines.expected=(S.cruiseAll||[]).length;
      S.sources.lines.reason=(S.cruiseAll||[]).length?'':'empty';
      S.tracksFC=filterCruise(S.allYears?'all':S.year);
    };
    if(S.cruiseAll&&S.cruiseP){apply();publishTracks();return Promise.resolve()}
    S.sources.lines.state='loading';
    return ensureCruiseLines().then(()=>{
      if(req!==S.sources.lines.req)return;
      apply();
      publishTracks();
    }).catch(()=>{
      if(req!==S.sources.lines.req)return;
      S.sources.lines.state='failed';
      S.sources.lines.reason='missing';
      S.tracksFC=emptyFC();
      S.tracksRecs=[];
      publishTracks();
    });
  }
  function kickAis(my,force){
    if(!S.ais){
      S.sources.ais.req++;
      S.sources.ais.state='off';
      S.aisFC=emptyFC();
      paintAisNote();
      return Promise.resolve();
    }
    if(!S.allYears&&yearOutsideAis(S.year)){
      S.sources.ais.req++;
      S.sources.ais.state='outsideCoverage';
      S.aisFC=emptyFC();
      paintAisNote();
      updateActive();
      return Promise.resolve();
    }
    const req=++S.sources.ais.req;
    if(!force&&S.aisMeta&&(S.aisMeta.state==='ready'||S.aisMeta.state==='partial')){
      publishAisView(my);
      return Promise.resolve(S.aisMeta);
    }
    S.sources.ais.state='loading';
    S.sources.ais.loaded=0;
    S.sources.ais.expected=0;
    paintAisNote();
    return ensureAis(!!force).then(meta=>{
      if(req!==S.sources.ais.req)return;
      if(meta)S.aisMeta=meta;
      if(!S.ais){S.sources.ais.state='off';S.aisFC=emptyFC();return}
      publishAisView(null);
      publishTracks();
    }).catch(()=>{
      if(req!==S.sources.ais.req)return;
      if(!S.aisMeta||S.aisMeta.state!=='failed')S.aisMeta={state:'failed',reason:'manifest',features:[],loaded:0,expected:0,failed:0,missing:0};
      S.sources.ais.state='failed';
      S.sources.ais.reason=S.aisMeta.reason||'manifest';
      S.aisFC=emptyFC();
      publishTracks();
    });
  }
  function absorbYear(y,pack,recs,chunk){
    const feats=pack.fc.features;
    for(let j=0;j<feats.length;j++){
      const srcR=pack.recs[j]||{};
      const rec={k:recs.length,id:srcR.id||'',v:srcR.v||'',src:srcR.src||'r2r',dates:srcR.dates||'',url:srcR.url||'',doi:srcR.doi||'',sac:srcR.sac||'',alsoSac:Array.isArray(srcR.alsoSac)?srcR.alsoSac.slice():[],chief:srcR.chief||'',route:srcR.route||'',ctype:srcR.ctype||'',license:srcR.license||''};
      recs.push(rec);
      const dated=/\d{4}-\d{2}-\d{2}/.test(rec.dates);
      if(!S.coverSet)S.coverSet=new Set();
      if(datesOverlapAis(rec.dates)||(!dated&&y>='2021'&&y<='2025'))S.coverSet.add(rec.v);
      chunk.push({type:'Feature',id:rec.k,properties:{k:rec.k,src:rec.src,v:rec.v},geometry:feats[j].geometry});
    }
  }
  function flushChunk(features){
    if(!features.length)return;
    const fc={type:'FeatureCollection',features:features};
    S.allChunkFCs.push(fc);
    addChunkLayers(S.allChunkFCs.length-1,fc);
  }
  function settleAllYears(loaded,missing,years){
    S.sources.year.loaded=loaded;
    S.sources.year.expected=years.length;
    S.sources.year.missingYears=missing.slice();
    S.sources.year.state=!loaded&&missing.length===years.length?'failed':(missing.length?'partial':'ready');
    S.yearFail=S.sources.year.state==='failed';
    S.yearBusy=false;
    syncYear();
  }
  /* Play leaves the address bar on the day it started from. Save that shown day on the
     current entry before a push, or Back returns to the stale day. */
  function rememberPlaybackEntry(){
    if(S.day<0||!S.daily)return;
    commitQuery({history:'replace',day:'write'});
  }
  /* Bumped on Back or Forward, a year or All years push, reset, and any user day action.
     A deferred day restore applies only while this value is unchanged. */
  function bumpNav(){S.navGen=(S.navGen|0)+1}
  /* The year file is drawn as soon as it resolves. Matched lines and AIS settle on their own. */
  function goYear(year,opt){
    if(S.years.length&&S.years.indexOf(year)<0)return Promise.resolve();
    const hist=(opt&&opt.history)||'push';
    const restore=!!(opt&&opt.restore);
    if(hist==='push'){rememberPlaybackEntry();bumpNav()}
    const my=++S.yearGen;
    S.allYears=false;
    clearChunks();
    S.year=year;
    S.sources.year=srcBlank('year');
    S.sources.year.state='loading';
    S.sources.year.req++;
    S.sources.year.expected=1;
    S.boxRev=(S.boxRev||0);
    syncYearState();
    beginViews();
    if(S.ais&&yearOutsideAis(year)){S.sources.ais.state='outsideCoverage';S.aisFC=emptyFC()}
    else if(S.ais)S.sources.ais.state='loading';
    syncYear();
    updateActive();
    const hadDay=S.day>=0;
    syncPlayYear(opt);
    if(hist!=='skip')commitQuery({history:hist,replaceYear:true,day:S.day>=0?'write':(hadDay||hist==='push'?'clear':undefined)});
    if(DS.yearHold||DS.yearBad){DS.yearHold=false;DS.yearBad=false;applyLinkState()}
    renderStatus();
    paintDatasetUi();
    if(S.panelKind==='box'&&S.box)showBoxPanel(true);
    const yearReq=S.sources.year.req;
    const yearP=loadYear(year).then(pack=>{
      if(!liveGen(my)||yearReq!==S.sources.year.req)return;
      applyYearPack(pack);
    }).catch(()=>{
      if(!liveGen(my)||yearReq!==S.sources.year.req)return;
      failYear('missing');
    });
    const linesP=kickLines(my);
    const aisP=kickAis(my,false);
    return yearP.then(()=>{
      if(!liveGen(my)||yearReq!==S.sources.year.req)return;
      syncYearState();
      syncYear();
      publishAisView(my);
      publishTracks();
      finishNav({restore:restore});
      const refresh=()=>afterOptional(my);
      linesP.then(refresh,refresh);
      aisP.then(refresh,refresh);
    });
  }
  function goAllYears(opt){
    const years=S.years;if(!years.length)return Promise.resolve();
    const hist=(opt&&opt.history)||'push';
    const restore=!!(opt&&opt.restore);
    if(hist==='push'){rememberPlaybackEntry();bumpNav()}
    const my=++S.yearGen;
    S.allYears=true;
    S.sources.year=srcBlank('year');
    S.sources.year.state='loading';
    S.sources.year.req++;
    S.sources.year.expected=years.length;
    S.yearDone=0;S.yearTotal=years.length;
    S.coverSet=new Set();
    if(S.box){S.boxLive=false;S.boxHits=null}
    clearChunks();
    beginViews();
    if(S.box)kickBoxScan();
    syncYearState();
    syncYear();
    updateActive();
    const hadDay=S.day>=0;
    syncPlayYear(opt);
    if(hist!=='skip')commitQuery({history:hist,replaceYear:true,day:S.day>=0?'write':(hadDay||hist==='push'?'clear':undefined)});
    if(DS.yearHold||DS.yearBad){DS.yearHold=false;DS.yearBad=false;applyLinkState()}
    renderStatus();
    paintDatasetUi();
    if(S.panelKind==='box')showBoxPanel(true);
    const linesP=kickLines(my);
    const aisP=kickAis(my,false);
    const yearReq=S.sources.year.req;
    const sleep0=()=>new Promise(r=>setTimeout(r,0));
    return (async()=>{
      const pending=[];
      let started=0;
      const pump=()=>{
        while(pending.length<2&&started<years.length){
          const i=started++;
          const y=years[i];
          pending.push(loadYear(y).then(pack=>({i:i,y:y,pack:pack}),()=>({i:i,y:y,pack:null})));
        }
      };
      pump();
      const got=new Map();
      const recs=[];
      let chunk=[];
      const missing=[];
      let loaded=0;
      let next=0;
      while(next<years.length){
        if(!liveGen(my)||yearReq!==S.sources.year.req)return;
        if(!got.has(next)){
          const item=await pending.shift();
          if(!item)break;
          got.set(item.i,item);
          pump();
          continue;
        }
        const item=got.get(next);
        got.delete(next);
        const pack=item.pack;
        if(!pack||!pack.valid)missing.push(item.y);
        else{loaded++;absorbYear(item.y,pack,recs,chunk)}
        next++;
        S.yearDone=next;
        S.trkRecs=recs;
        S.sources.year.loaded=loaded;
        S.sources.year.missingYears=missing.slice();
        syncYear();
        if(chunk.length&&(chunk.length>=1200||next===years.length)){
          flushChunk(chunk);
          chunk=[];
          publishTracks();
          await sleep0();
        }
      }
      if(!liveGen(my)||yearReq!==S.sources.year.req)return;
      if(chunk.length)flushChunk(chunk);
      S.trkRecs=recs;
      settleAllYears(loaded,missing,years);
      refreshMatchedLines();
      if(S.box)kickBoxScan();
      publishAisView(my);
      publishTracks();
      finishNav({restore:restore});
      const refresh=()=>afterOptional(my);
      linesP.then(refresh,refresh);
      aisP.then(refresh,refresh);
    })();
  }
  function retryFailedYears(){
    const years=(S.sources.year.missingYears||[]).slice();
    if(!S.allYears||!years.length)return goAllYears({history:'skip'});
    const my=++S.yearGen;
    const req=++S.sources.year.req;
    S.sources.year.state='loading';
    syncYearState();
    syncYear();
    paintDatasetUi();
    /* Tracks off clears matched lines. Turning them back on reaches this retry, so start lines when none are in flight. A lines request that is already running keeps its own req. */
    const linesSt=S.sources.lines.state;
    const linesP=(S.tracks&&(linesSt==='off'||linesSt==='idle'))?kickLines(my):null;
    if(linesP){
      const refresh=()=>{if(!liveGen(my)||req!==S.sources.year.req)return;publishAisView(my);publishTracks()};
      linesP.then(refresh,refresh);
    }
    renderStatus();
    if(S.box)kickBoxScan();
    return (async()=>{
      const still=[];
      const recs=S.trkRecs||[];
      if(!S.coverSet)S.coverSet=new Set();
      for(const y of years){
        if(!liveGen(my)||req!==S.sources.year.req)return;
        forgetYear(y);
        let pack=null;
        try{pack=await loadYear(y)}catch(e){pack=null}
        if(!liveGen(my)||req!==S.sources.year.req)return;
        if(!pack||!pack.valid){still.push(y);continue}
        const chunk=[];
        absorbYear(y,pack,recs,chunk);
        flushChunk(chunk);
      }
      if(!liveGen(my)||req!==S.sources.year.req)return;
      S.trkRecs=recs;
      const loaded=S.yearTotal-still.length;
      settleAllYears(loaded,still,S.years);
      refreshMatchedLines();
      if(S.box)kickBoxScan();
      publishAisView(my);
      publishTracks();
    })();
  }
  function retryIndex(){
    const my=++S.yearGen;
    const req=++S.sources.index.req;
    S.sources.index.state='loading';
    renderStatus();
    return loadIndex().then(years=>{
      if(!liveGen(my)||req!==S.sources.index.req)return;
      S.years=years;
      S.sources.index.state='ready';
      S.sources.index.loaded=years.length;
      S.sources.index.expected=years.length;
      S.sources.index.reason=years.length?'':'empty';
      const bare=!S.trkRecs||!S.trkRecs.length||S.sources.year.state==='idle'||S.sources.year.state==='failed';
      if(bare&&years.length)return openIndexedYear(years);
      syncYearState();
      syncYear();
      renderStatus();
    }).catch(()=>{
      if(!liveGen(my)||req!==S.sources.index.req)return;
      S.sources.index.state='failed';
      S.sources.index.reason='missing';
      S.yearBusy=false;
      syncYear();
      renderStatus();
    });
  }
  function retrySource(key){
    if(key==='index')return retryIndex();
    if(key==='year'){
      if(S.allYears)return retryFailedYears();
      forgetYear(S.year);
      return goYear(S.year,{history:'skip'});
    }
    if(key==='lines'){
      S.cruiseP=null;S.cruiseAll=null;S.cruiseRecs=[];
      const my=S.yearGen;
      return kickLines(my).then(()=>afterOptional(my),()=>afterOptional(my));
    }
    if(key==='ais'){
      S.aisP=null;S.aisMeta=null;S.aisAll=null;
      if(window.RV&&typeof RV.aisgForget==='function')RV.aisgForget();
      const my=S.yearGen;
      return kickAis(my,true).then(()=>afterOptional(my),()=>afterOptional(my));
    }
    return Promise.resolve();
  }
  function stepYear(dir){
    const years=S.years;if(!years.length)return;
    if(S.allYears){if(dir<0)goYear(years[years.length-1],{history:'push'});return}
    const i=years.indexOf(S.year);
    if(i<0){
      const held=heldYearTarget(dir);
      if(held){goYear(held,{history:'push'});return}
      if(dir>0)goAllYears({history:'push'});
      return;
    }
    if(dir>0&&i===years.length-1){goAllYears({history:'push'});return}
    const n=i+dir;if(n<0||n>=years.length)return;
    if(years[n]!==S.year)goYear(years[n],{history:'push'});
  }
  function bindYear(){
    const prev=$('map-year-prev'),next=$('map-year-next'),bar=$('map-year');
    if(prev)prev.addEventListener('click',()=>stepYear(-1));
    if(next)next.addEventListener('click',()=>stepYear(1));
    if(bar)bar.addEventListener('keydown',ev=>{
      if(ev.key==='ArrowLeft'){ev.preventDefault();stepYear(-1)}
      else if(ev.key==='ArrowRight'){ev.preventDefault();stepYear(1)}
    });
    syncYear();
  }
  /* Shared ?day= waits for this. It resolves once the URL year, or All years, is the year in effect. */
  let yearBootResolve=null,dropSharedDay=false;
  const yearBootP=new Promise(resolve=>{yearBootResolve=resolve});
  function settleYearBoot(){
    if(!yearBootResolve)return;
    const resolve=yearBootResolve;yearBootResolve=null;resolve();
  }
  /* Same choice as the first index load. A shared year the Ship map does not have opens the classic map, with the query and hash kept. Never substitute 2026. */
  function holdUnavailableYear(){
    syncYear();
    settleYearBoot();
    hideRestrictedTracks();
    paintDatasetUi();
    maybeConsumeOpen();
    return Promise.resolve();
  }
  function openIndexedYear(years){
    applyLinkState();
    const info=readDatasetLink(location.href);
    const stay=DS.stay||stayMarked();
    const restricted=info.hasDs||info.hasShip||info.activity||stay||DS.blocked||DS.shipUnknown;
    if(S.urlAll||S.allYears){
      if(DS.yearBad){return holdUnavailableYear()}
      syncYear();const pending=goAllYears({history:'replace'});settleYearBoot();maybeConsumeOpen();return pending;
    }
    if(info.yearKind==='bad'||info.yearKind==='repeat'){
      const route=applyLinkState();
      if(route.redirect){location.replace(classicRedirectTarget());return}
      if(restricted||DS.yearBad||DS.yearHold)return holdUnavailableYear();
    }
    if(S.urlYear){
      if(years.indexOf(S.urlYear)<0){
        dropSharedDay=true;settleYearBoot();
        const route=applyLinkState();
        maybeConsumeOpen();
        if(route.redirect){location.replace(classicRedirectTarget());return}
        DS.yearHold=true;hideRestrictedTracks();paintDatasetUi();syncYear();return;
      }
      S.year=S.urlYear;
    }else if(info.yearKind==='classic'||info.yearKind==='bad'||info.yearKind==='repeat'){
      const route=applyLinkState();
      if(route.redirect){location.replace(classicRedirectTarget());return}
      if(restricted||DS.yearHold||DS.yearBad){
        if(info.yearKind==='classic'&&(stay||DS.blocked))DS.yearHold=true;
        return holdUnavailableYear();
      }
      S.year=preferredYear(years);
    }else S.year=preferredYear(years);
    maybeConsumeOpen();
    syncYear();
    const pending=goYear(S.year,{history:'replace'});
    settleYearBoot();
    return pending;
  }
  function bootTracks(){
    const my=++S.yearGen;
    const req=++S.sources.index.req;
    S.sources.index.state='loading';
    renderStatus();
    loadIndex().then(years=>{
      if(!liveGen(my)||req!==S.sources.index.req)return;
      S.years=years;
      S.sources.index.state='ready';
      S.sources.index.loaded=years.length;
      S.sources.index.expected=years.length;
      S.sources.index.reason=years.length?'':'empty';
      if(!years.length){
        S.sources.year.state='ready';
        S.sources.year.reason='empty';
        S.sources.year.expected=0;
        S.yearBusy=false;
        syncYear();
        renderStatus();
        settleYearBoot();
        maybeConsumeOpen();
        return;
      }
      openIndexedYear(years);
    }).catch(()=>{
      if(!liveGen(my)||req!==S.sources.index.req)return;
      S.sources.index.state='failed';
      DS.pendingOpen=false;
      DS.openGen++;
      S.sources.index.reason='missing';
      S.yearBusy=false;
      S.yearFail=true;
      syncYear();
      renderStatus();
      settleYearBoot();
    });
  }

  const GLIDER_ID=/^[A-Za-z0-9_.-]{1,80}$/;
  const ARGO_WMO=/^[0-9A-Za-z]{4,12}$/;
  const DRIFTER_ID=/^[0-9A-Za-z._-]{1,16}$/;
  const DRIFTER_TYPE={0:'Pressure and wave',1:'Pressure',2:'Wave',3:'Neither pressure nor wave'};
  const DRIFTER_PAGE='https://cwcgom.aoml.noaa.gov/erddap/tabledap/DRIFTERS_LAST_10_DAYS_LOCATIONS_TYPE.html';
  const SAILDRONE_ID=/^[A-Za-z0-9_.-]{1,80}$/;
  const SAILDRONE_PAGE='https://data.pmel.noaa.gov/pmel/erddap/tabledap/';
  const SAILDRONE_CREDIT='Saildrone positions: NOAA Pacific Marine Environmental Laboratory (PMEL) ERDDAP, NOAA-funded missions.';
  const BUOY_ID=/^[A-Za-z0-9]{3,12}$/;
  const BUOY_PAGE='https://www.ndbc.noaa.gov/station_page.php?station=';
  const BUOY_CREDIT='Station positions and latest observations: NOAA National Data Buoy Center (NDBC).';
  const BUOY_TYPES={buoy:true,tao:true,dart:true};
  /* Map Stage 6: VOTO Sweden gliders share the Gliders checkbox and icon, but link to the VOTO ERDDAP. */
  const VOTO_ID=/^(?:SEA|SHW)\d+_M\d+_R$/;
  const VOTO_PAGE='https://erddap.observations.voiceoftheocean.org/erddap/tabledap/';
  const PLAT_STALE_MS=14*24*60*60*1000;
  function snapshotStale(generated,nowMs){
    const t=Date.parse(String(generated||''));
    if(!isFinite(t))return false;
    const now=typeof nowMs==='number'&&isFinite(nowMs)?nowMs:Date.now();
    return (now-t)>PLAT_STALE_MS;
  }
  function fmtPlatUtc(value){
    const s=String(value||'');
    if(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(s))return fmtDay(s.slice(0,10))+' '+s.slice(11,16)+' UTC';
    if(DAY.test(s.slice(0,10)))return fmtDay(s.slice(0,10))+' UTC';
    return '';
  }
  function platHref(rec){
    if(!rec)return '';
    if(rec.k==='g'&&rec.src==='voto')return VOTO_ID.test(rec.id||'')?VOTO_PAGE+encodeURIComponent(rec.id)+'.html':'';
    if(rec.k==='g'&&GLIDER_ID.test(rec.id||''))return 'https://gliders.ioos.us/erddap/tabledap/'+encodeURIComponent(rec.id)+'.html';
    if(rec.k==='a'&&ARGO_WMO.test(rec.id||''))return 'https://fleetmonitoring.euro-argo.eu/float/'+encodeURIComponent(rec.id);
    if(rec.k==='d'&&DRIFTER_ID.test(rec.id||''))return DRIFTER_PAGE;
    if(rec.k==='sd'&&SAILDRONE_ID.test(rec.id||''))return SAILDRONE_PAGE+encodeURIComponent(rec.id)+'.html';
    if(rec.k==='b'&&BUOY_ID.test(rec.id||''))return BUOY_PAGE+encodeURIComponent(rec.id);
    return '';
  }
  function platLink(href,label){
    const a=document.createElement('a');
    const safe=window.RV&&window.RV.safeUrl?window.RV.safeUrl(href):'';
    if(!safe)return null;
    a.setAttribute('href',safe);
    a.setAttribute('target','_blank');
    a.setAttribute('rel','noopener');
    a.textContent=label;
    return a;
  }
  function hidePlatCredit(){
    const host=$('mp-plat-credit');
    if(!host)return;
    host.replaceChildren();
    host.hidden=true;
  }
  function paintPlatCredit(){
    const host=$('mp-plat-credit');
    if(!host)return;
    if(!S.plat){hidePlatCredit();return}
    host.replaceChildren();
    const src=document.createElement('p');
    src.className='mb-1';
    src.append(document.createTextNode('Sources: '));
    const gl=platLink('https://gliders.ioos.us/','IOOS Glider DAC');
    if(gl)src.append(gl);else src.append(document.createTextNode('IOOS Glider DAC'));
    src.append(document.createTextNode(' and Argo (Ifremer / Coriolis GDAC).'));
    host.append(src);
    if(S.gl&&S.platRecs.some(x=>x.k==='g'&&x.src==='voto')){
      const voto=document.createElement('p');
      voto.className='mb-1';
      voto.append(document.createTextNode('Glider positions from the '));
      const vl=platLink('https://voiceoftheocean.org/','Voice of the Ocean Foundation');
      if(vl)voto.append(vl);else voto.append(document.createTextNode('Voice of the Ocean Foundation'));
      voto.append(document.createTextNode(' (VOTO, Sweden), CC BY 4.0: this study used data collected and made freely available by Voice of the Ocean Foundation (https://voiceoftheocean.org).'));
      host.append(voto);
    }
    if(S.dr){
      const aoml=document.createElement('p');
      aoml.className='mb-1';
      aoml.append(document.createTextNode('Drifter positions: NOAA Atlantic Oceanographic and Meteorological Laboratory (AOML), Physical Oceanography Division, '));
      const gdp=platLink(DRIFTER_PAGE,'Global Drifter Program');
      if(gdp)aoml.append(gdp);else aoml.append(document.createTextNode('Global Drifter Program'));
      aoml.append(document.createTextNode('.'));
      host.append(aoml);
    }
    if(S.sd){
      const pmel=document.createElement('p');
      pmel.className='mb-1';
      pmel.textContent=SAILDRONE_CREDIT;
      host.append(pmel);
    }
    if(S.bu){
      const ndbc=document.createElement('p');
      ndbc.className='mb-1';
      ndbc.textContent=BUOY_CREDIT;
      host.append(ndbc);
    }
    const note=document.createElement('p');
    note.className='mb-1';
    note.textContent='Last reported positions, independent of cruise year.';
    host.append(note);
    const day=fmtDay(plain(S.platGenerated,10));
    if(day){
      const snap=document.createElement('p');
      snap.className='mb-1';
      snap.textContent='snapshot of '+day;
      host.append(snap);
    }
    if(snapshotStale(S.platGenerated)){
      const stale=document.createElement('p');
      stale.className='mb-0 mp-plat-stale';
      stale.textContent='This snapshot is more than 14 days old.';
      host.append(stale);
    }
    host.hidden=false;
  }
  function platField(label,value){
    const wrap=document.createElement('div');
    wrap.className='mb-2';
    const k=document.createElement('div');
    k.className='small text-body-secondary';
    k.textContent=label;
    const v=document.createElement('div');
    if(value instanceof Node)v.append(value);
    else v.textContent=value==null?'':String(value);
    wrap.append(k,v);
    return wrap;
  }
  function openPlat(rec){
    if(!rec)return;
    select(-1);
    S.panelMin=false;
    S.panelKind='plat';
    const body=[];
    const kind=rec.k==='g'?'Glider':rec.k==='a'?'Argo float':rec.k==='sd'?'Saildrone (NOAA mission)':rec.k==='b'?'Offshore buoy (NDBC)':'Surface drifter';
    body.push(platField('Platform type',kind));
    if(rec.k==='b')body.push(platField('Station type',rec.type||''));
    if(rec.k==='d')body.push(platField('Drifter ID',rec.id||''));
    if(rec.k==='sd')body.push(platField('Mission or drone ID',rec.id||''));
    if(rec.k==='b')body.push(platField('Station ID',rec.id||''));
    if(rec.k==='b'&&rec.stationName)body.push(platField('Station name',rec.stationName));
    if(rec.k==='b'&&rec.owner)body.push(platField('Owner',rec.owner));
    if(rec.k==='d'&&rec.sensor)body.push(platField('Sensor type',rec.sensor));
    if(rec.inst)body.push(platField('Operator or institution',rec.inst));
    const when=fmtPlatUtc(rec.time||rec.day);
    if(when)body.push(platField(rec.k==='b'?'Latest observation time':'Last report time',when));
    const href=platHref(rec);
    const linkLabel=rec.k==='g'&&rec.src==='voto'?'Open the VOTO ERDDAP dataset':rec.k==='g'?'Open in the Glider DAC':rec.k==='a'?'Open in Euro-Argo fleet monitoring':rec.k==='sd'?'Open the PMEL ERDDAP dataset':rec.k==='b'?'Open the NDBC station page':'Open the AOML drifter table';
    const link=href?platLink(href,linkLabel):null;
    if(link)body.push(platField('Source',link));
    const nav=document.createElement('p');
    nav.className='small mb-0';
    nav.textContent='Not a navigation aid.';
    body.push(nav);
    openPanel(rec.name||kind,body);
  }
  async function ensurePlat(){
    if(S.platFC){paintPlatCredit();return}
    $('mp-layer-status').textContent='Loading uncrewed platforms...';
    const r=await fetch('data/uncrewed_deployments.json',{credentials:'same-origin'});if(!r.ok)throw new Error('HTTP '+r.status);
    const raw=await r.json();S.platRecs=[];
    S.platGenerated=plain(raw&&raw.generated,30);
    const gl=raw&&raw.gliders&&Array.isArray(raw.gliders.items)?raw.gliders.items.slice(0,2000):[];
    for(const g of gl){
      if(!(g&&okLL(g.lon,g.lat)))continue;
      const id=plain(g.id,80);
      S.platRecs.push({k:'g',id:id,name:plain(g.title||g.id,80),inst:plain(g.institution,160),day:plain(g.time,10)||'',time:plain(g.time,30)||'',lon:g.lon,lat:g.lat});
    }
    const vg=raw&&raw.voto_gliders&&Array.isArray(raw.voto_gliders.items)?raw.voto_gliders.items.slice(0,200):[];
    for(const g of vg){
      if(!(g&&okLL(g.lon,g.lat)))continue;
      const id=plain(g.id,80);
      if(!VOTO_ID.test(id))continue;
      S.platRecs.push({k:'g',src:'voto',id:id,name:plain(g.title||g.id,80),inst:plain(g.institution,160),day:plain(g.time,10)||'',time:plain(g.time,30)||'',lon:g.lon,lat:g.lat});
    }
    const ar=raw&&raw.argo&&Array.isArray(raw.argo.items)?raw.argo.items.slice(0,10000):[];
    for(const a of ar){
      if(!(Array.isArray(a)&&okLL(a[2],a[1])))continue;
      const id=plain(a[0],12);
      const day=DAY.test(String(a[3]))?String(a[3]):(String(a[3]||'').slice(0,10));
      S.platRecs.push({k:'a',id:id,name:'Argo float '+id,inst:'',day:DAY.test(day)?day:'',time:plain(a[3],30)||'',lon:a[2],lat:a[1]});
    }
    const dr=raw&&raw.drifters&&Array.isArray(raw.drifters.items)?raw.drifters.items.slice(0,5000):[];
    for(const d of dr){
      const row=Array.isArray(d)?d:null;
      if(!row||!okLL(row[2],row[1]))continue;
      const id=plain(row[0],16);
      if(!DRIFTER_ID.test(id))continue;
      const stamp=plain(row[3],30);
      const day=DAY.test(stamp.slice(0,10))?stamp.slice(0,10):'';
      const code=Number.isInteger(row[4])?row[4]:null;
      const sensor=code!=null&&Object.prototype.hasOwnProperty.call(DRIFTER_TYPE,code)?DRIFTER_TYPE[code]+' ('+code+')':'';
      S.platRecs.push({k:'d',id:id,name:'Surface drifter '+id,inst:'',day:day,time:stamp,sensor:sensor,lon:row[2],lat:row[1]});
    }
    const sd=raw&&raw.saildrones&&Array.isArray(raw.saildrones.items)?raw.saildrones.items.slice(0,200):[];
    for(const s of sd){
      if(!(s&&okLL(s.lon,s.lat)))continue;
      const id=plain(s.id,80);
      if(!SAILDRONE_ID.test(id))continue;
      S.platRecs.push({k:'sd',id:id,name:plain(s.title||s.id,80),inst:plain(s.institution,160),day:plain(s.time,10)||'',time:plain(s.time,30)||'',lon:s.lon,lat:s.lat});
    }
    const bu=raw&&raw.buoys&&Array.isArray(raw.buoys.items)?raw.buoys.items.slice(0,2000):[];
    for(const b of bu){
      if(!(b&&okLL(b.lon,b.lat)))continue;
      const id=plain(b.id,12);
      if(!BUOY_ID.test(id))continue;
      const stype=plain(b.type,12).toLowerCase();
      if(!BUOY_TYPES[stype])continue;
      const stationName=plain(b.name,120);
      S.platRecs.push({k:'b',id:id,type:stype,name:stationName||('NDBC station '+id),stationName:stationName,owner:plain(b.owner,160),inst:'',day:plain(b.time,10)||'',time:plain(b.time,30)||'',lon:b.lon,lat:b.lat});
    }
    platData();
    const n=k=>S.platRecs.filter(x=>x.k===k).length.toLocaleString('en-US');
    $('mp-layer-status').textContent=n('g')+' gliders, '+n('a')+' Argo floats, '+n('d')+' surface drifters, '+n('sd')+' Saildrones, and '+n('b')+' offshore buoys (snapshot of '+fmtDay(plain(raw.generated,10))+'). The 152 registry platforms have no coordinates yet.';
    paintPlatCredit();
  }
  function platOn(rec){
    if(!rec)return false;
    if(rec.k==='g')return !!S.gl;
    if(rec.k==='a')return !!S.ar;
    if(rec.k==='d')return !!S.dr;
    if(rec.k==='sd')return !!S.sd;
    if(rec.k==='b')return !!S.bu;
    return false;
  }
  function platData(){
    S.platFC={type:'FeatureCollection',features:S.platRecs.filter(platOn).map(x=>({type:'Feature',properties:{j:S.platRecs.indexOf(x),k:x.k},geometry:{type:'Point',coordinates:[x.lon,x.lat]}}))};
    const src=S.map&&S.map.getSource('plat');if(src)src.setData(S.platFC);
  }
  /* Cruise tracks hide AIS for ships that already have an annual track. Turning tracks off has to rebuild that view, or those ships disappear until reload. */
  function hideCruiseTracks(){
    S.tracks=false;
    const el=$('ly-tracks');
    if(el)el.checked=false;
    S.sources.lines.req++;
    S.sources.lines.state='off';
    S.tracksFC=emptyFC();
    publishAisView(null);
    publishTracks();
  }
  function oneAtATime(id){
    /* "Added one at a time": turning on one optional layer turns the other optional layers off. */
    const map={depth:'ly-depth',tracks:'ly-tracks',plat:'ly-plat'};
    for(const k of Object.keys(map)){
      if(k===id||!S[k])continue;
      if(k==='tracks')hideCruiseTracks();
      else{S[k]=false;$(map[k]).checked=false;applyOptional(k)}
    }
  }
  function applyOptional(k){
    if(k==='depth')setVis(['gebco'],S.depth);
    if(k==='tracks')applyTracksVis();
    if(k==='plat'){setVis(['plat-cl','plat-cl-n','plat-pt'],S.plat);$('ly-gl').disabled=$('ly-ar').disabled=$('ly-dr').disabled=$('ly-sd').disabled=$('ly-bu').disabled=!S.plat;if(S.plat)paintPlatCredit();else hidePlatCredit()}
    if(k==='depth'&&S.depth){paintAisNote();updateActive();return}
    if(k==='plat'&&S.plat&&!S.tracks){paintAisNote();updateActive();return}
    renderStatus();
    updateActive();
  }
  function bindLayers(){
    $('ly-tracks').checked=!!S.tracks;$('ly-ais').checked=!!S.ais;$('ly-plat').checked=!!S.plat;
    $('ly-gl').checked=!!S.gl;$('ly-ar').checked=!!S.ar;$('ly-dr').checked=!!S.dr;$('ly-sd').checked=!!S.sd;$('ly-bu').checked=!!S.bu;
    $('ly-gl').disabled=$('ly-ar').disabled=$('ly-dr').disabled=$('ly-sd').disabled=$('ly-bu').disabled=!S.plat;
    $('ly-ships').addEventListener('change',ev=>{S.showShips=ev.target.checked;syncShipsUi()});
    $('ly-home').addEventListener('change',ev=>{S.showHome=ev.target.checked;refreshShips();syncShipsUi()});
    $('ly-retired').addEventListener('change',ev=>{S.showRetired=ev.target.checked;refreshShips()});
    $('ly-ais').addEventListener('change',ev=>{
      S.ais=ev.target.checked;
      const my=S.yearGen;
      if(S.ais)kickAis(my,false).then(()=>{publishAisView(my);publishTracks()},()=>publishTracks());
      else{S.sources.ais.req++;S.sources.ais.state='off';S.aisFC=emptyFC();publishTracks()}
      applyAisVis();
      updateActive();
    });
    $('ly-depth').addEventListener('change',ev=>{S.depth=ev.target.checked;if(S.depth){oneAtATime('depth');$('mp-layer-status').textContent='Ocean depth shading: GEBCO_2026 Grid, GEBCO Compilation Group (2026). Not for navigation.'}applyOptional('depth')});
    $('ly-tracks').addEventListener('change',ev=>{
      S.tracks=ev.target.checked;
      if(S.tracks){
        oneAtATime('tracks');
        /* An index request still in flight owns yearGen. Starting a year here would drop that response and replace a shared All years URL. */
        if(S.sources.index.state!=='loading'){
          const st=S.sources.year.state;
          if(st==='idle'||st==='failed'){
            /* Failed All years retries the year files. That retry starts matched lines when they are off. */
            if(S.allYears)retryFailedYears();
            else goYear(S.year,{history:'replace'});
          }else{
            publishAisView(S.yearGen);
            kickLines(S.yearGen).then(()=>{publishAisView(S.yearGen);publishTracks()});
          }
        }
      }else hideCruiseTracks();
      applyOptional('tracks');
    });
    $('ly-plat').addEventListener('change',ev=>{S.plat=ev.target.checked;if(S.plat){oneAtATime('plat');ensurePlat().catch(()=>{$('mp-layer-status').textContent='Uncrewed platforms could not load.';hidePlatCredit()})}else hidePlatCredit();applyOptional('plat')});
    $('ly-gl').addEventListener('change',ev=>{S.gl=ev.target.checked;platData();paintPlatCredit();updateActive()});
    $('ly-ar').addEventListener('change',ev=>{S.ar=ev.target.checked;platData();updateActive()});
    $('ly-dr').addEventListener('change',ev=>{S.dr=ev.target.checked;platData();paintPlatCredit();updateActive()});
    $('ly-sd').addEventListener('change',ev=>{S.sd=ev.target.checked;platData();paintPlatCredit();updateActive()});
    $('ly-bu').addEventListener('change',ev=>{S.bu=ev.target.checked;platData();paintPlatCredit();updateActive()});
    $('mp-layers-toggle').addEventListener('click',()=>applyLayers($('mp-layers-toggle').getAttribute('aria-expanded')!=='true',true));
    $('mp-layers-min').addEventListener('click',()=>applyLayers($('mp-layers-min').getAttribute('aria-expanded')!=='true',false));
    $('mp-legend-toggle').addEventListener('click',()=>applyLegend($('mp-legend-toggle').getAttribute('aria-expanded')!=='true',true));
    $('mp-legend-min').addEventListener('click',()=>applyLegendBody($('mp-legend-min').getAttribute('aria-expanded')!=='true'));
    const toolsBtn=$('mp-tools-toggle');
    if(toolsBtn)toolsBtn.addEventListener('click',()=>applyTools(toolsBtn.getAttribute('aria-expanded')!=='true'));
  }

  /* ---------- area box: typed N/S/E/W, or the draw tool. One year uses that file. All years scans the chunks. ---------- */
  const SEG_MAX=5;
  const APPROX_NOTE='Approximate straight connector between distant fixes. Not evidence the ship sailed that line.';
  let stopDraw=()=>{};
  function yearIsAll(){
    if(S.allYears)return true;
    const y=String(S.year==null?'':S.year).trim();
    if(/^(all|\*|any)$/i.test(y))return true;
    if(/^\d{4}$/.test(y))return false;
    const label=($('map-year-value')&&$('map-year-value').textContent||'').trim();
    return /^all years$/i.test(label);
  }
  function setBoxMsg(t){
    const msg=$('mp-box-msg');if(msg)msg.textContent=t||'';
    const st=$('mp-layer-status');if(st)st.textContent=t||'';
  }
  /* Drawn boxes have no typed precision. Round those to 6 places and drop trailing zeros.
     A typed value keeps the places the reader entered, and never more than 6. */
  function fmtLoose(n){
    return Number(n).toFixed(6).replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'');
  }
  /* The panel uses the same text as the form and the URL, so 41.525 is not cut to one place. */
  function boxEdge(box,key){
    const t=box&&box.text;
    if(t&&t[key]!=null&&String(t[key])!=='')return String(t[key]);
    return fmtLoose(box[key]);
  }
  /* The camera clips near the poles. The saved box does not. */
  function polarClipNote(box){
    if(!box||!num(box.n)||!num(box.s))return '';
    if(box.n>85||box.s<-85)return 'The flat map cannot show latitudes past about 85 degrees, so the box edge is clipped on the map.';
    return '';
  }
  function degText(n,places){
    const p=Math.max(0,Math.min(6,places|0));
    return Number(n).toFixed(p);
  }
  /* Signed longitude in (-180, 180]. The date line itself is +180, not -180. */
  function wrapLon(lon){
    if(!num(lon))return NaN;
    let x=lon%360;
    if(x>180)x-=360;
    else if(x<=-180)x+=360;
    return x;
  }
  function round6(n){return Number((Math.round(n*1e6)/1e6).toFixed(6))}
  /* Eastward distance in [0, 360) from lon to the next meridian at 180. */
  function distTo180(lon){
    const w=wrapLon(lon);
    let d=180-w;
    if(d<0)d+=360;
    if(d>=360)d=0;
    return d;
  }
  /* One canonical box for the outline, the form, the URL, the results, and the CSV.
     west and east may be an unwrapped left-to-right drag (east can sit past 180)
     or signed degrees. A negative span is a signed crossing (West already greater than East).
     A span of 360 or more is the whole world. Zero width is rejected.
     Rounding to the 6-place URL grid must not drop that width or flip a crossing. */
  function normalizeBounds(west,south,east,north){
    if(!num(west)||!num(south)||!num(east)||!num(north))return null;
    if(south<-90||south>90||north<-90||north>90)return null;
    if(!(north>south))return null;
    let span=east-west;
    if(span<0){
      /* East -180 is the date line, the same meridian as +180, and stays in range. */
      if(!(west<=180&&west>-180&&east<=180&&east>=-180))return null;
      span=east+360-west;
    }
    if(!(span>1e-9))return null;
    const step=1e-6;
    let s=round6(south),n=round6(north);
    if(!(n>s)){
      n=round6(s+step);
      if(!(n>s)||n>90)return null;
    }
    if(span>=360-1e-7)return {w:-180,s:s,e:180,n:n};
    const cross=distTo180(west)<span-1e-12;
    let rL=round6(west),rR=round6(west+span);
    if(!(rR>rL))rR=round6(rL+step);
    if(rR-rL>=360)rR=round6(rL+360-step);
    let rspan=rR-rL;
    let rcross=distTo180(rL)<rspan-1e-12;
    if(rcross!==cross){
      const line=rL+distTo180(rL);
      if(cross){
        if(!(rR>line+1e-12))rR=round6(line+step);
        if(!(rL<line-1e-12))rL=round6(line-step);
      }else{
        rR=round6(line);
        if(!(rR>rL))rL=round6(rR-step);
      }
      rspan=rR-rL;
      rcross=distTo180(rL)<rspan-1e-12;
    }
    if(!(rspan>0)||rspan>=360||rcross!==cross)return null;
    const w=round6(wrapLon(rL)),e=round6(wrapLon(rR));
    const got=e>=w?e-w:e+360-w;
    if(!(got>1e-12)||(w>e)!==cross)return null;
    return {w:w,s:s,e:e,n:n};
  }
  function canonBox(box){
    if(!box)return box;
    const norm=normalizeBounds(box.w,box.s,box.e,box.n);
    if(!norm)return box;
    const t=box.text;
    const near=(a,b)=>Math.abs(a-b)<5e-7;
    if(t&&t.w!=null&&t.s!=null&&t.e!=null&&t.n!=null){
      const text={
        w:near(norm.w,box.w)?String(t.w):fmtLoose(norm.w),
        s:near(norm.s,box.s)?String(t.s):fmtLoose(norm.s),
        e:near(norm.e,box.e)?String(t.e):fmtLoose(norm.e),
        n:near(norm.n,box.n)?String(t.n):fmtLoose(norm.n)
      };
      return {w:norm.w,s:norm.s,e:norm.e,n:norm.n,text:text};
    }
    const text={w:fmtLoose(norm.w),s:fmtLoose(norm.s),e:fmtLoose(norm.e),n:fmtLoose(norm.n)};
    return {w:Number(text.w),s:Number(text.s),e:Number(text.e),n:Number(text.n),text:text};
  }
  function boxParam(box){
    const t=box&&box.text;
    const one=(k,n)=>t&&t[k]!=null?String(t[k]):fmtLoose(n);
    return [one('w',box.w),one('s',box.s),one('e',box.e),one('n',box.n)].join(',');
  }
  function commitQuery(opt){
    opt=opt||{};
    if(opt.history==='skip')return;
    try{
      const searchBody=rebuildSearch(opt);
      const search=searchBody?'?'+searchBody:'';
      const url=location.pathname+search+location.hash;
      const state=historyState(opt);
      const cur=location.pathname+location.search+location.hash;
      const prev=history.state&&history.state.rvMap;
      const same=url===cur&&!!(prev&&prev.panel===state.rvMap.panel&&!!prev.stay===!!state.rvMap.stay);
      if(opt.history==='push'){if(!same)history.pushState(state,'',url);}
      else history.replaceState(state,'',url);
    }catch(err){}
  }
  function datasetHistoryKey(){
    return [DS.blocked?1:0,DS.kind||'',DS.trackShip||'',DS.shipInvalid?1:0,DS.shipUnknown?1:0,DS.yearHold?1:0,DS.yearBad?1:0,(DS.archive||[]).join(','),(DS.device||[]).join(','),DS.index?1:0].join('|');
  }
  function onPopState(){
    bumpNav();
    DS.pendingOpen=false;
    DS.openGen++;
    DS.stay=stayMarked();
    const prevDs=datasetHistoryKey();
    const route=applyLinkState({fromHistory:true});
    rewriteAliasedShipUrl();
    const dsChanged=datasetHistoryKey()!==prevDs;
    if(route.redirect){location.replace(classicRedirectTarget());return}
    const q=new URLSearchParams(location.search);
    const share=readShare(q);
    const nextFleet=readFleet(q);
    const fleetChanged=nextFleet.join(',')!==(S.fleet||[]).join(',');
    S.fleet=nextFleet;
    syncFleetChecks();
    if(fleetChanged){
      applyFleetToViews();
      if(S.box){cancelBoxScan();S.boxHits=null;S.boxLive=false}
    }
    const hasBox=q.has('box');
    const next=hasBox?parseBoxParam(q.get('box')):null;
    const prevText=S.box?boxParam(S.box):'';
    const nextText=next?boxParam(next):'';
    const boxChanged=prevText!==nextText;
    S.boxBad=!!(hasBox&&!next);
    S.box=next;
    S.boxRev=(S.boxRev||0)+1;
    S.boxPendingFit=!!(next&&nextText!==prevText);
    S.boxAnnounce=false;
    if(!next){
      S.area=null;S.boxHits=null;S.boxLive=false;
      cancelBoxScan();
      applyChunkDim();
      fillBoxFields(null);
      syncWorldCopies();
      if(S.map&&S.map.getSource('area'))S.map.getSource('area').setData(areaFC());
    }else fillBoxFields(next);
    const st=history.state&&history.state.rvMap;
    const kind=st&&typeof st.panel==='string'?st.panel:(next?'box':'');
    S.panelKind=kind==='box'||kind==='ship'||kind==='list'?kind:'';
    if(share.allYears){
      if(!S.allYears)goAllYears({history:'skip',restore:true});
      else {finishNav({restore:true});if(fleetChanged)publishTracks();if(dsChanged)applyDatasetViews();if(boxChanged){refreshMatchedLines();publishTracks()}}
      restoreSharedDay(q);
      return;
    }
    let year=share.year;
    const heldInfo=readDatasetLink(location.href);
    const heldYear=heldInfo.yearKind==='num'&&year&&S.years.indexOf(year)<0;
    const heldBad=heldInfo.yearKind==='bad'||heldInfo.yearKind==='repeat'||heldInfo.yearKind==='classic';
    if(heldYear||heldBad){
      S.allYears=false;
      if(heldYear)S.year=year;
      if(heldYear)DS.yearHold=true;
      hideRestrictedTracks();
      paintDatasetUi();
      syncYear();
      finishNav({restore:true});
      restoreSharedDay(q);
      return;
    }
    if(!year)year=preferredYear(S.years);
    if(S.allYears||String(year)!==String(S.year))goYear(year,{history:'skip',restore:true});
    else {finishNav({restore:true});if(fleetChanged)publishTracks();if(dsChanged)applyDatasetViews();if(boxChanged){refreshMatchedLines();publishTracks()}}
    restoreSharedDay(q);
  }
  function restoreSharedDay(q){
    const gen=S.navGen;
    const dq=q.get('day');
    if(dq&&DAY.test(dq)){
      loadDaily().then(()=>{
        if(gen!==S.navGen)return;
        return setDay(dayIndex(dq),{history:'skip',nav:gen});
      }).catch(()=>{});
      return;
    }
    if(S.day>=0)exitPlayback({history:'skip'});
  }
  function fillBoxFields(box){
    const set=(id,v)=>{const el=$(id);if(el)el.value=v};
    if(!box){set('mp-box-n','');set('mp-box-s','');set('mp-box-e','');set('mp-box-w','');return}
    const t=box.text||{};
    set('mp-box-n',t.n!=null?String(t.n):fmtLoose(box.n));
    set('mp-box-s',t.s!=null?String(t.s):fmtLoose(box.s));
    set('mp-box-e',t.e!=null?String(t.e):fmtLoose(box.e));
    set('mp-box-w',t.w!=null?String(t.w):fmtLoose(box.w));
  }
  function parseCoord(raw,kind){
    let s=String(raw==null?'':raw).trim().replace(/\s+/g,'');
    if(!s)return {ok:false,empty:true};
    let sign=1;
    const hemi=s.match(/([NnSsEeWw])$/);
    if(hemi){
      const h=hemi[1].toUpperCase();
      if((kind==='lat'&&(h==='E'||h==='W'))||(kind==='lon'&&(h==='N'||h==='S')))return {ok:false};
      if(h==='S'||h==='W')sign=-1;
      s=s.slice(0,-1);
    }
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s))return {ok:false};
    let n=Number(s);
    if(!Number.isFinite(n))return {ok:false};
    if(hemi){if(n<0)return {ok:false};n=sign*n}
    const lo=kind==='lat'?-90:-180;
    const hi=kind==='lat'?90:360;
    if(n<lo||n>hi)return {ok:false};
    const m=s.match(/\.(\d+)/);
    const places=Math.min(6,m?m[1].length:0);
    /* 0 to 360 longitude: 186 is the same meridian as -174. 360 is 0. 180 is left alone. */
    if(kind==='lon'&&n>180)n=wrapLon(n);
    const text=degText(n,places);
    return {ok:true,n:Number(text),text};
  }
  function partDeg(raw,lim){
    const s=String(raw==null?'':raw).trim();
    if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(s))return null;
    const n=Number(s);
    if(!Number.isFinite(n)||n<-lim||n>lim)return null;
    const m=s.match(/\.(\d+)/);
    const places=Math.min(6,m?m[1].length:0);
    const text=degText(n,places);
    return {n:Number(text),text};
  }
  function boxFromParts(w,s,e,n){
    if(!(n.n>s.n))return {ok:false,msg:'North must be greater than South.'};
    const norm=normalizeBounds(w.n,s.n,e.n,n.n);
    if(!norm)return {ok:false,msg:'That box needs a height and a width.'};
    const near=(a,b)=>Math.abs(a-b)<5e-7;
    const text={
      w:near(norm.w,w.n)?w.text:fmtLoose(norm.w),
      s:near(norm.s,s.n)?s.text:fmtLoose(norm.s),
      e:near(norm.e,e.n)?e.text:fmtLoose(norm.e),
      n:near(norm.n,n.n)?n.text:fmtLoose(norm.n)
    };
    return {ok:true,box:{w:norm.w,s:norm.s,e:norm.e,n:norm.n,text:text}};
  }
  function parseBoxFields(){
    const n=parseCoord($('mp-box-n')&&$('mp-box-n').value,'lat');
    const s=parseCoord($('mp-box-s')&&$('mp-box-s').value,'lat');
    const e=parseCoord($('mp-box-e')&&$('mp-box-e').value,'lon');
    const w=parseCoord($('mp-box-w')&&$('mp-box-w').value,'lon');
    if(n.empty||s.empty||e.empty||w.empty)return {ok:false,msg:'Enter a north, south, east, and west.'};
    if(!n.ok||!s.ok||!e.ok||!w.ok)return {ok:false,msg:'Enter latitudes from -90 to 90 and longitudes from -180 to 360.'};
    return boxFromParts(w,s,e,n);
  }
  function parseBoxParam(raw){
    if(raw==null)return null;
    const parts=String(raw).split(',').map(x=>x.trim());
    if(parts.length!==4)return null;
    const w=partDeg(parts[0],180),s=partDeg(parts[1],90),e=partDeg(parts[2],180),n=partDeg(parts[3],90);
    if(!w||!s||!e||!n)return null;
    const built=boxFromParts(w,s,e,n);
    return built.ok?built.box:null;
  }
  function segLenDeg(a,b){
    let dlon=Math.abs(b[0]-a[0]);
    if(dlon>180)dlon=360-dlon;
    return Math.hypot(dlon,Math.abs(b[1]-a[1]));
  }
  function segHitsAabb(x1,y1,x2,y2,xmin,ymin,xmax,ymax){
    const LEFT=1,RIGHT=2,BOTTOM=4,TOP=8;
    const code=(x,y)=>{let c=0;if(x<xmin)c|=LEFT;else if(x>xmax)c|=RIGHT;if(y<ymin)c|=BOTTOM;else if(y>ymax)c|=TOP;return c};
    let c1=code(x1,y1),c2=code(x2,y2);
    for(let i=0;i<12;i++){
      if(!(c1|c2))return true;
      if(c1&c2)return false;
      const c=c1||c2;
      let x=x1,y=y1;
      if(c&TOP){if(y2===y1)return false;x=x1+(x2-x1)*(ymax-y1)/(y2-y1);y=ymax}
      else if(c&BOTTOM){if(y2===y1)return false;x=x1+(x2-x1)*(ymin-y1)/(y2-y1);y=ymin}
      else if(c&RIGHT){if(x2===x1)return false;y=y1+(y2-y1)*(xmax-x1)/(x2-x1);x=xmax}
      else{if(x2===x1)return false;y=y1+(y2-y1)*(xmin-x1)/(x2-x1);x=xmin}
      if(c===c1){x1=x;y1=y;c1=code(x1,y1)}
      else{x2=x;y2=y;c2=code(x2,y2)}
    }
    return false;
  }
  function pointInBox(lon,lat,box){
    if(lat<box.s||lat>box.n)return false;
    if(box.w<=box.e)return lon>=box.w&&lon<=box.e;
    return lon>=box.w||lon<=box.e;
  }
  function unwrapShort(lon1,lon2){
    let x2=lon2;
    if(x2-lon1>180)x2-=360;
    else if(lon1-x2>180)x2+=360;
    return [lon1,x2];
  }
  /* Move both ends by the same amount. Shifting only the end that sits past the
     date line turns a short segment into a long jump, so a date-line box misses it.
     Length does not reject the segment. A long connector is still a crossing. */
  function segCrossesBox(a,b,box){
    if(!a||!b||!box)return false;
    const y1=a[1],y2=b[1];
    let dx=b[0]-a[0];
    if(dx>180)dx-=360;
    else if(dx<-180)dx+=360;
    const x1=a[0],x2=a[0]+dx;
    const xmin=box.w,xmax=box.w<=box.e?box.e:box.e+360;
    if(segHitsAabb(x1,y1,x2,y2,xmin,box.s,xmax,box.n))return true;
    if(segHitsAabb(x1+360,y1,x2+360,y2,xmin,box.s,xmax,box.n))return true;
    if(segHitsAabb(x1-360,y1,x2-360,y2,xmin,box.s,xmax,box.n))return true;
    return false;
  }
  /* vertex: a fix lies in the box. segment: a short connector crosses.
     sparse: the only crossing is a connector longer than SEG_MAX.
     A bad coordinate or a gap ends the run, so neighbors are not joined. */
  function trackLead(geom,box){
    if(!geom||!box)return '';
    const lines=geom.type==='MultiLineString'?geom.coordinates:geom.type==='LineString'?[geom.coordinates]:[];
    let rank=0;
    for(const line of (Array.isArray(lines)?lines:[])){
      if(!Array.isArray(line))continue;
      let prev=null;
      for(const q of line){
        if(!Array.isArray(q)||q.length<2||!okLL(q[0],q[1])){prev=null;continue}
        const p=[q[0],q[1]];
        if(pointInBox(p[0],p[1],box))return 'vertex';
        if(prev&&segCrossesBox(prev,p,box))rank=Math.max(rank,segLenDeg(prev,p)>SEG_MAX?1:2);
        prev=p;
      }
    }
    return rank===2?'segment':rank===1?'sparse':'';
  }
  function trackCrossesBox(geom,box){
    return trackLead(geom,box)!=='';
  }
  /* Strict crossing of +180 or -180. The short way is split where it meets the
     date line. Null means there is no strict crossing: the short way only
     touches +180 or -180, or both ends share a meridian. Callers draw that as
     one piece, not a line through Greenwich. */
  function cut180(a,b){
    const x1=a[0],y1=a[1],y2=b[1];
    let dx=b[0]-x1;
    if(dx>180)dx-=360;
    else if(dx<-180)dx+=360;
    if(!(Math.abs(dx)>1e-7))return null;
    const x2=x1+dx;
    const lo=Math.min(x1,x2),hi=Math.max(x1,x2);
    let bound=null;
    if(hi>180&&lo<=180)bound=180;
    else if(lo<-180&&hi>=-180)bound=-180;
    if(bound==null)return null;
    const t=(bound-x1)/dx;
    if(!(t>=-1e-9&&t<=1+1e-9))return null;
    const y=y1+(y2-y1)*Math.max(0,Math.min(1,t));
    if(!isFinite(y))return null;
    return {edge:[bound,y],other:[bound>0?-180:180,y]};
  }
  /* Short way with both ends on one side. A touch keeps the date-line end on
     the side we started from. A same-meridian pair stays on that edge. */
  function oneSide(a,b){
    const x1=a[0];
    let dx=b[0]-x1;
    if(dx>180)dx-=360;
    else if(dx<-180)dx+=360;
    return [[x1,a[1]],[x1+dx,b[1]]];
  }
  function screenPieces(a,b){
    if(!(Math.abs(b[0]-a[0])>180))return [[a,b]];
    const cut=cut180(a,b);
    if(!cut)return [oneSide(a,b)];
    const out=[];
    const first=[a];
    if(cut.edge[0]!==a[0]||cut.edge[1]!==a[1])first.push(cut.edge);
    if(first.length>1)out.push(first);
    if(cut.other[0]!==b[0]||cut.other[1]!==b[1])out.push([cut.other,b]);
    return out;
  }
  /* Solid runs are the short connectors. Long connectors go to join, including
     when the short way across 180 is itself longer than SEG_MAX. No piece spans
     more than 180 degrees of longitude, so the paint does not cross Greenwich. */
  function drawSplit(parts){
    const solid=[],join=[];
    for(const line of (Array.isArray(parts)?parts:[])){
      if(!Array.isArray(line)||line.length<2)continue;
      let cur=[];
      const flush=()=>{if(cur.length>1)solid.push(cur);cur=[]};
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i];
        if(!Array.isArray(a)||!Array.isArray(b))continue;
        if(!cur.length)cur.push(a);
        else{
          const last=cur[cur.length-1];
          if(last[0]!==a[0]||last[1]!==a[1])cur.push(a);
        }
        const jump=Math.abs(b[0]-a[0])>180;
        const long=segLenDeg(a,b)>SEG_MAX;
        if(!long&&!jump){cur.push(b);continue}
        if(long){
          flush();
          for(const seg of screenPieces(a,b))if(seg.length>1)join.push(seg);
          cur=[b];
          continue;
        }
        const pieces=screenPieces(a,b);
        const lead=pieces[0];
        const startsHere=!!(lead&&lead.length>1&&lead[0][0]===a[0]&&lead[0][1]===a[1]);
        if(startsHere){for(let k=1;k<lead.length;k++)cur.push(lead[k])}
        const end=cur[cur.length-1];
        if(!(end&&end[0]===b[0]&&end[1]===b[1])){
          flush();
          for(let p=startsHere?1:0;p<pieces.length;p++)if(pieces[p].length>1)solid.push(pieces[p]);
          cur=[b];
        }
      }
      flush();
    }
    return {solid:solid,join:join};
  }
  function matchedR2R(rec){
    const href=window.RV&&RV.safeUrl?RV.safeUrl(String(rec&&rec.r2r_url||'')):'';
    if(!/^https:\/\//i.test(href)||href.toLowerCase().indexOf('vesselconnect')>=0)return '';
    let u;
    try{u=new URL(href)}catch(err){return ''}
    const host=u.hostname.toLowerCase().replace(/\.$/,'');
    if(host!=='rvdata.us'&&host!=='www.rvdata.us')return '';
    const path=u.pathname.replace(/\/+$/,'');
    if(!/^\/search\/cruise\/[^/]+$/.test(path))return '';
    let id='';
    try{id=decodeURIComponent(path.split('/').pop()||'')}catch(err){return ''}
    if(!id||id!==String(rec.id||''))return '';
    return u.origin+path;
  }
  function cruiseLinks(rec){
    const out=[];
    if(!rec||typeof rec!=='object')return out;
    if(rec.src==='r2r'&&/^[A-Za-z0-9_-]{1,40}$/.test(String(rec.id||''))){
      const via=window.RV&&RV.r2rCruiseHref?RV.r2rCruiseHref(rec.id):'';
      const href=via||(window.RV&&RV.safeUrl?RV.safeUrl('https://www.rvdata.us/search/cruise/'+encodeURIComponent(rec.id)):'');
      if(href)out.push({href,label:'R2R cruise page'});
    }else if(rec.matchLine){
      const href=matchedR2R(rec);
      if(href)out.push({href,label:'R2R cruise page'});
    }else if(rec.src==='ncei'||rec.src==='jasadcp'){
      const href=window.RV&&RV.safeUrl?RV.safeUrl(String(rec.url||'')):'';
      if(/^https:\/\//i.test(href))out.push({href,label:rec.src==='ncei'?'NCEI page':'JASADCP cruise page'});
    }
    const doi=window.RV&&RV.doiHref?RV.doiHref(rec.doi):'';
    const doiOk=doi&&window.RV&&RV.safeUrl?RV.safeUrl(doi):'';
    if(doiOk)out.push({href:doiOk,label:'DOI'});
    return out;
  }
  const DATASET_DOI='10.25921/g961-ya97';
  const BOX_SLICE=1000;
  /* Flat mercator cannot show the poles. Saved bounds keep +/-90. Only the camera uses this clip. */
  const MERCATOR_LAT=85.0511287798;
  function cruiseKey(rec){
    const id=String(rec&&rec.id||'').trim();
    if(!id)return 'blank:'+String(rec&&rec.k);
    return String(rec.v||'')+'|'+String(rec.src||'')+'|'+id;
  }
  function fleetKey(){return (S.fleet||[]).join(',')}
  function freshBoxResult(){
    return {rev:S.boxRev,gen:S.yearGen,fleet:fleetKey(),ds:DS.selRev,ship:DS.trackShip||'',release:DS_RELEASE,counting:true,ready:false,rows:[],allRows:[],allSeen:new Set(),hitIds:new Set(),seen:new Set(),shipSet:new Set(),src:{r2r:0,ncei:0,jasadcp:0},y0:'',y1:''};
  }
  function addBoxSpatial(res,feature){
    if(!feature||!res)return;
    const k=feature.properties&&feature.properties.k;
    const kn=typeof k==='number'?k:Number(k);
    const rec=S.trkRecs&&S.trkRecs[kn];
    if(!rec)return;
    if(!res.allRows)res.allRows=[];
    if(!res.allSeen)res.allSeen=new Set();
    const key=cruiseKey(rec);
    if(res.allSeen.has(key))return;
    res.allSeen.add(key);
    res.allRows.push(rec);
  }
  function addBoxHit(res,feature){
    if(!feature||!res)return;
    const k=feature.properties&&feature.properties.k;
    const kn=typeof k==='number'?k:Number(k);
    const rec=S.trkRecs&&S.trkRecs[kn];
    if(!rec||!recMatch(rec))return;
    if(Number.isFinite(kn))res.hitIds.add(kn);
    const lead=S.box?trackLead(feature.geometry,S.box):'';
    const key=cruiseKey(rec);
    if(res.seen.has(key)){
      if(lead&&lead!=='sparse'){
        for(const row of res.rows){if(cruiseKey(row)===key)row.note=''}
      }
      return;
    }
    res.seen.add(key);
    const row=Object.assign({},rec);
    row.note=lead==='sparse'?APPROX_NOTE:'';
    res.rows.push(row);
    if(VID.test(rec.v))res.shipSet.add(rec.v);
    const bucket=rec.src==='ncei'?'ncei':rec.src==='jasadcp'?'jasadcp':'r2r';
    res.src[bucket]=(res.src[bucket]||0)+1;
    const years=String(rec.dates||'').match(/\d{4}/g)||[];
    for(const y of years){
      if(!res.y0||y<res.y0)res.y0=y;
      if(!res.y1||y>res.y1)res.y1=y;
    }
  }
  function cancelBoxScan(){
    S.boxJob=(S.boxJob||0)+1;
    S.boxScan=null;
    S.boxResult=null;
  }
  function chunkCount(){
    let n=0;
    for(const fc of S.allChunkFCs||[])n+=(fc&&fc.features&&fc.features.length)||0;
    return n;
  }
  function featureAt(index){
    let left=index;
    for(const fc of S.allChunkFCs||[]){
      const feats=fc&&fc.features||[];
      if(left<feats.length)return feats[left];
      left-=feats.length;
    }
    return null;
  }
  function boxScanLive(scan){
    return !!(scan&&scan.job===S.boxJob&&scan.rev===S.boxRev&&scan.gen===S.yearGen&&scan.ds===DS.selRev&&S.box&&S.allYears);
  }
  function httpsOnly(raw){
    const href=window.RV&&RV.safeUrl?RV.safeUrl(String(raw||'')):'';
    if(!/^https:\/\//i.test(href))return '';
    if(String(href).indexOf(DATASET_DOI)>=0)return '';
    return href;
  }
  function tieLinks(rec){
    const api=window.RV_JASADCP;
    if(!api||!rec)return [];
    let nodes=[];
    try{
      if(rec.src==='jasadcp'&&rec.sac&&typeof api.alsoR2R==='function')nodes=api.alsoR2R([rec.sac])||[];
      else if(rec.src==='r2r'&&rec.id&&typeof api.alsoJasadcp==='function')nodes=api.alsoJasadcp(rec.id)||[];
    }catch(err){nodes=[]}
    const out=[];
    for(const node of nodes){
      if(!node||typeof node.getAttribute!=='function')continue;
      const href=httpsOnly(node.getAttribute('href')||'');
      const label=node.textContent||'';
      if(href&&label)out.push({href:href,label:label});
    }
    return out;
  }
  /* Same rule as the vessel page: a CCHDO cruise page only when the R2R id
     or the DOI matches one stored overlay row. */
  function cchdoItem(rec){
    const api=window.RV_CCHDO;
    if(!api||!rec||typeof api.record!=='function'||typeof api.cruiseHref!=='function')return null;
    let row=null;
    try{row=api.record(rec.id)}catch(err){row=null}
    if(!row&&rec.doi&&window.RV_CCHDO_LINKS&&Array.isArray(RV_CCHDO_LINKS.links)){
      const want=String(rec.doi).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,'').trim();
      if(want){
        const hits=RV_CCHDO_LINKS.links.filter(item=>item&&String(item.doi||'')===want);
        if(hits.length===1)row=hits[0];
      }
    }
    if(!row)return null;
    let href='';
    try{href=api.cruiseHref(row)||''}catch(err){href=''}
    if(!href)return null;
    return {href:href,label:'CCHDO hydrographic data'};
  }
  function cchdoCredit(ids){
    const api=window.RV_CCHDO;
    if(!api||typeof api.creditNode!=='function'||typeof api.fillCredit!=='function')return null;
    const node=api.creditNode();
    if(!node)return null;
    const text=api.fillCredit(node,ids)||'';
    return text?node:null;
  }
  function linkItems(rec){
    const out=[],seen=new Set();
    const push=L=>{
      if(!L||seen.has(L.href))return;
      if(L.label==='DOI'&&(!rec||(rec.src!=='r2r'&&!rec.matchLine)))return;
      const href=httpsOnly(L.href);
      if(!href)return;
      seen.add(href);
      out.push({href:href,label:L.label||'Link'});
    };
    cruiseLinks(rec).forEach(push);
    tieLinks(rec).forEach(push);
    const cchdo=cchdoItem(rec);
    if(cchdo)push(cchdo);
    return out;
  }
  function vesselName(rec){
    const o=rec&&S.byId&&S.byId[rec.v];
    return o&&o.n?String(o.n):'';
  }
  function metaUrl(rec){
    const want=!rec?'':rec.src==='ncei'?'NCEI page':rec.src==='jasadcp'?'JASADCP cruise page':'R2R cruise page';
    const hit=linkItems(rec).find(L=>L.label===want);
    return hit?hit.href:'';
  }
  function doiCsv(rec){
    if(!rec||rec.src!=='r2r')return '';
    const hit=linkItems(rec).find(L=>L.label==='DOI');
    return hit?hit.href:'';
  }
  function alsoUrl(rec){
    const hit=linkItems(rec).find(L=>/^also in /i.test(L.label||''));
    return hit?hit.href:'';
  }
  function vesselPageUrl(rec){
    if(!rec||!VID.test(rec.v||''))return '';
    return httpsOnly('https://researchvessels.org/vessels/'+rec.v+'.html');
  }
  function sourceShort(src){
    if(src==='jasadcp')return 'JASADCP';
    if(src==='ncei')return 'NCEI';
    return 'R2R';
  }
  function dateEnds(dates){
    const m=String(dates||'').match(/\d{4}-\d{2}-\d{2}/g)||[];
    return {a:m[0]||'',b:m.length?m[m.length-1]:''};
  }
  function sortedBoxRows(rows){
    const list=(rows||[]).slice();
    const newest=(a,b)=>{
      const da=dateEnds(a.dates),db=dateEnds(b.dates);
      if(da.b!==db.b)return da.b<db.b?1:-1;
      if(da.a!==db.a)return da.a<db.a?1:-1;
      return String(b.id||'').localeCompare(String(a.id||''),'en');
    };
    const mode=S.boxSort||'newest';
    list.sort((a,b)=>{
      if(mode==='oldest'){
        const da=dateEnds(a.dates),db=dateEnds(b.dates);
        if(da.a!==db.a)return da.a<db.a?-1:1;
        return newest(a,b);
      }
      if(mode==='ship'){
        const c=(vesselName(a)||a.v||'').localeCompare(vesselName(b)||b.v||'','en');
        if(c)return c;
        return newest(a,b);
      }
      if(mode==='source'){
        const c=sourceShort(a.src).localeCompare(sourceShort(b.src),'en');
        if(c)return c;
        return newest(a,b);
      }
      return newest(a,b);
    });
    return list;
  }
  function boxHits(){
    const feats=fleetFeatures(S.trkFC&&Array.isArray(S.trkFC.features)?S.trkFC.features:[]);
    if(!S.box)return feats;
    return feats.filter(f=>f&&trackCrossesBox(f.geometry,S.box));
  }
  function boxSpatialFeatures(){
    const feats=S.trkFC&&Array.isArray(S.trkFC.features)?S.trkFC.features:[];
    if(!S.box)return feats;
    return feats.filter(f=>f&&trackCrossesBox(f.geometry,S.box));
  }
  function boxScopeRecs(){
    if(!S.box)return S.trkRecs||[];
    if(S.boxResult&&Array.isArray(S.boxResult.allRows))return S.boxResult.allRows;
    return [];
  }
  function shipsInBox(box){
    const inside=(lon,lat)=>pointInBox(lon,lat,box);
    return S.rows.filter(o=>onMap(o)&&((w)=>w&&inside(w.lon,w.lat))(where(o)));
  }
  function boxPanelOpen(){
    /* Set by showBoxPanel. The heading is not a source of truth. */
    return S.panelKind==='box'&&!!($('mp-panel')&&!$('mp-panel').hidden);
  }
  function boxStatus(){renderStatus()}
  function finishSingleBox(){
    const hits=boxHits();
    S.boxHits=hits;
    /* The year file has not arrived yet. An empty ready result would stick:
       the year generation and the box revision do not change when it does. */
    const yearSt=S.sources.year&&S.sources.year.state;
    const yearLoading=yearSt==='loading'||yearSt==='idle';
    S.boxLive=!yearLoading;
    const fleetNow=fleetKey();
    const same=!yearLoading&&S.boxResult&&S.boxResult.rev===S.boxRev&&S.boxResult.gen===S.yearGen&&S.boxResult.fleet===fleetNow&&S.boxResult.ds===DS.selRev&&S.boxResult.ship===(DS.trackShip||'')&&S.boxResult.ready&&!S.boxResult.counting;
    if(!same){
      const res=freshBoxResult();
      for(const f of boxSpatialFeatures())addBoxSpatial(res,f);
      for(const f of hits)addBoxHit(res,f);
      res.counting=yearLoading;
      res.ready=!yearLoading;
      S.boxResult=res;
      if(!yearLoading){S.boxShown=25;S.boxSort='newest'}
    }
    putCruise({type:'FeatureCollection',features:hits});
    if(S.panelKind==='box'||boxPanelOpen())showBoxPanel(true);
    paintDatasetUi();
  }
  function publishBoxView(scan){
    if(!boxScanLive(scan))return;
    const total=chunkCount();
    const yearSt=S.sources.year.state;
    const yearLoading=yearSt==='loading'||yearSt==='idle';
    const caught=scan.cursor>=total;
    const counting=yearLoading||!caught;
    const changed=scan.result.counting!==counting||scan.result.ready!==(caught&&!yearLoading)||scan.publishedCursor!==scan.cursor;
    scan.result.counting=counting;
    scan.result.ready=caught&&!yearLoading;
    S.boxResult=scan.result;
    S.boxLive=!!scan.result.ready;
    if(caught)applyChunkDim();
    if(!changed)return;
    scan.publishedCursor=scan.cursor;
    if(S.panelKind==='box'||boxPanelOpen())showBoxPanel(true);
    renderStatus();
    paintDatasetUi();
  }
  function runBoxScan(scan){
    if(!scan||scan.running)return;
    scan.running=true;
    const step=()=>{
      if(!boxScanLive(scan)){scan.running=false;return}
      const hold=S.boxHold;
      if(hold&&typeof hold.then==='function'){
        scan.paused=true;
        hold.then(()=>{scan.paused=false;if(boxScanLive(scan))step()},()=>{scan.paused=false;if(boxScanLive(scan))step()});
        return;
      }
      const total=chunkCount();
      const end=Math.min(total,scan.cursor+BOX_SLICE);
      for(let i=scan.cursor;i<end;i++){
        const feature=featureAt(i);
        if(feature&&S.box&&trackCrossesBox(feature.geometry,S.box)){
          addBoxSpatial(scan.result,feature);
          const k=feature.properties&&feature.properties.k;
          const kn=typeof k==='number'?k:Number(k);
          const rec=S.trkRecs&&S.trkRecs[kn];
          if(rec&&recMatch(rec))addBoxHit(scan.result,feature);
        }
      }
      const advanced=end>scan.cursor;
      scan.cursor=end;
      if(advanced)publishBoxView(scan);
      if(!boxScanLive(scan)){scan.running=false;return}
      if(scan.cursor<chunkCount()){setTimeout(step,0);return}
      const st=S.sources.year.state;
      const waiting=st==='loading'||st==='idle';
      if(waiting!==scan.result.counting||scan.publishedCursor!==scan.cursor)publishBoxView(scan);
      if(waiting){setTimeout(step,50);return}
      publishBoxView(scan);
      scan.running=false;
      if(boxScanLive(scan)&&scan.cursor<chunkCount())runBoxScan(scan);
    };
    step();
  }
  function kickBoxScan(){
    if(!S.box)return;
    if(!S.allYears){finishSingleBox();return}
    if(S.boxScan&&boxScanLive(S.boxScan)&&S.boxScan.running)return;
    if(!(S.boxScan&&boxScanLive(S.boxScan))){
      S.boxJob=(S.boxJob||0)+1;
      S.boxScan={job:S.boxJob,rev:S.boxRev,gen:S.yearGen,ds:DS.selRev,cursor:0,running:false,paused:false,publishedCursor:-1,result:freshBoxResult()};
      S.boxShown=25;
      S.boxSort='newest';
    }
    runBoxScan(S.boxScan);
  }
  function applyChunkDim(){
    const map=S.map;
    if(!map||typeof map.getStyle!=='function'||!map.getStyle())return;
    let dim=false,ids=null;
    if(S.box&&S.allYears&&S.boxResult){
      const scan=S.boxScan;
      const caught=scan&&boxScanLive(scan)?scan.cursor>=chunkCount():!!S.boxResult.ready;
      if(caught){dim=true;ids=[...S.boxResult.hitIds]}
    }
    for(const id of chunkLayerIds()){
      const casing=/-case$/.test(id);
      const join=id.indexOf('join')>=0;
      const full=join?0.72:(casing?0.92:0.95);
      const low=join?0.18:(casing?0.16:0.2);
      let value=full;
      if(dim)value=ids&&ids.length?['case',['in',['to-number',['get','k']],['literal',ids]],full,low]:low;
      try{map.setPaintProperty(id,'line-opacity',value)}catch(err){}
    }
  }
  function showBoxPanel(keepFocus){
    const box=S.box;if(!box)return;
    /* panelKind is still the previous view here. A minimized area sheet stays minimized
       across count updates. A ship sheet or a hidden sheet opens expanded. */
    const refresh=S.panelKind==='box'&&!!S.panelMin;
    S.panelKind='box';
    if(!refresh)S.panelMin=false;
    const ae=keepFocus?document.activeElement:null;
    let again='';
    if(ae&&ae.closest){
      const sortEl=ae.closest('[data-sort]');
      const sort=sortEl&&sortEl.getAttribute('data-sort');
      if(sort)again='[data-sort="'+sort+'"]';
      else if(ae.closest('[data-box-more]'))again='[data-box-more]';
      else if(ae.closest('[data-box-all]'))again='[data-box-all]';
    }
    const res=S.boxResult;
    const rows=res&&Array.isArray(res.rows)?res.rows:[];
    const n=rows.length;
    const counting=!!(res&&res.counting);
    const nShips=shipsInBox(box).length;
    const body=[];
    const clr=RVh('button',{type:'button',class:'btn btn-outline-secondary btn-sm mb-2'},'Clear area');
    clr.addEventListener('click',()=>clearCruiseBox());
    body.push(clr);
    body.push(RVh('p',{class:'small text-body-secondary','data-box-bounds':'1'},boxEdge(box,'s')+' to '+boxEdge(box,'n')+' latitude, '+boxEdge(box,'w')+' to '+boxEdge(box,'e')+' longitude'+(box.w>box.e?' (crosses the date line)':'')+'.'));
    const clip=polarClipNote(box);
    if(clip)body.push(RVh('p',{class:'small text-body-secondary','data-polar-note':'1'},clip));
    const report=formatDiscovery();
    body.push(RVh('p',{class:'small mb-2','data-discovery':'1'},report.text||''));
    const acts=document.createElement('div');
    acts.className='d-flex flex-wrap gap-1 mb-2';
    acts.setAttribute('data-discovery-actions','1');
    fillActions(acts,report,false);
    if(acts.childNodes.length)body.push(acts);
    const src=res&&res.src?res.src:{r2r:0,jasadcp:0,ncei:0};
    body.push(RVh('p',{class:'small mb-1','data-box-sources':'1'},'R2R '+(src.r2r||0).toLocaleString('en-US')+', JASADCP '+(src.jasadcp||0).toLocaleString('en-US')+', NCEI '+(src.ncei||0).toLocaleString('en-US')+'.'));
    body.push(RVh('p',{class:'small mp-box-ships'},nShips.toLocaleString('en-US')+' ship'+(nShips===1?' has':'s have')+' '+(S.showHome?'a latest position or home port':'a latest position')+' in this box.'));
    body.push(RVh('p',{class:'small text-body-secondary'},'Counts use simplified tracks. A dashed line is an approximate straight connector between distant fixes, not a sailed path. Dates are for the whole cruise, not the time inside the box.'));
    const sortHost=RVh('div',{class:'mp-cruise-sort mb-2'});
    const sortTable=RVh('table');
    sortTable.append(RVh('caption',{class:'visually-hidden'},'Sort cruises'));
    const sortRow=RVh('tr');
    [['newest','Newest first'],['oldest','Oldest first'],['ship','Ship'],['source','Source']].forEach(([key,label])=>{
      const on=(S.boxSort||'newest')===key;
      const dir=key==='newest'?'descending':'ascending';
      const th=RVh('th',{scope:'col','data-sort':key,'aria-sort':on?dir:'none'});
      const b=RVh('button',{type:'button',class:'btn btn-outline-secondary btn-sm'},label);
      th.addEventListener('click',()=>{S.boxSort=key;S.boxShown=25;showBoxPanel(true)});
      th.append(b);
      sortRow.append(th);
    });
    sortTable.append(RVh('thead',null,sortRow));
    sortHost.append(sortTable);
    body.push(sortHost);
    const sorted=sortedBoxRows(rows);
    const limit=Math.max(25,S.boxShown||25);
    const page=sorted.slice(0,limit);
    const table=RVh('table',{class:'mp-cruise-table'});
    table.append(RVh('thead',null,RVh('tr',null,
      RVh('th',{scope:'col'},'Cruise'),
      RVh('th',{scope:'col'},'Ship'),
      RVh('th',{scope:'col'},'Dates'),
      RVh('th',{scope:'col'},'Source')
    )));
    const tb=RVh('tbody');
    /* The stored dates string is the range plus a cruise title. Each ISO date stays on one
       line. The range can wrap at the space around "to", and the title wraps after it. */
    const dateNodes=(dates)=>{
      const text=String(dates||'');
      const m=text.match(/^(\d{4}-\d{2}-\d{2})(?: to (\d{4}-\d{2}-\d{2}))?/);
      if(!m)return text;
      const nodes=[RVh('span',{class:'mp-cruise-when'},m[1])];
      if(m[2])nodes.push(' to ',RVh('span',{class:'mp-cruise-when'},m[2]));
      const rest=text.slice(m[0].length).replace(/^\s+/,'').replace(/^[·•]\s*/,'');
      if(rest)nodes.push(RVh('span',{class:'mp-cruise-note'},rest));
      return nodes;
    };
    for(const rec of page){
      const shipName=vesselName(rec)||rec.v||'';
      const ship=VID.test(rec.v||'')?RVh('a',{href:'vessels/'+encodeURIComponent(rec.v)+'.html'},shipName||rec.v):RVh('span',null,shipName||'');
      const links=RVh('span',{class:'mp-cruise-links'});
      linkItems(rec).forEach((L,i)=>{
        if(i)links.append(' ');
        links.append(RVh('a',{href:L.href},L.label));
      });
      const cell=(k,node)=>RVh('td',null,RVh('span',{class:'mp-cruise-k'},k),node);
      const idText=rec.id||'Cruise track';
      const idNode=RVh('span',{class:'mp-cruise-id'},idText);
      const cruiseKids=[idNode];
      if(rec.note)cruiseKids.push(RVh('span',{class:'d-block small text-body-secondary','data-approx':'1'},rec.note));
      if(links.childNodes.length)cruiseKids.push(links);
      const cruise=cruiseKids.length===1?idNode:RVh('span',null,...cruiseKids);
      const rowAttrs={'data-cruise':rec.id||'','data-vessel':rec.v||'','data-src':rec.src||''};
      if(rec.note)rowAttrs['data-approx']='1';
      tb.append(RVh('tr',rowAttrs,
        cell('Cruise',cruise),
        cell('Ship',RVh('span',{class:'mp-cruise-ship'},ship)),
        cell('Dates',dateNodes(rec.dates||'')),
        cell('Source',sourceShort(rec.src))
      ));
    }
    table.append(tb);
    body.push(RVh('div',{class:'mp-cruise-scroll'},table));
    const cchdoIds=[];
    for(const rec of page){
      if(linkItems(rec).some(L=>L.label==='CCHDO hydrographic data')&&rec.id)cchdoIds.push(rec.id);
    }
    const cchdoLine=cchdoCredit(cchdoIds);
    if(cchdoLine)body.push(cchdoLine);
    body.push(RVh('p',{class:'small text-body-secondary mb-1','data-box-page':'1'},'Showing '+page.length.toLocaleString('en-US')+' of '+n.toLocaleString('en-US')+'.'));
    if(page.length<n){
      const more=RVh('div',{class:'d-flex flex-wrap gap-1'});
      const step=RVh('button',{type:'button',class:'btn btn-outline-secondary btn-sm','data-box-more':'1'},'Show 25 more');
      step.addEventListener('click',()=>{S.boxShown=(S.boxShown||25)+25;showBoxPanel(true)});
      const all=RVh('button',{type:'button',class:'btn btn-outline-secondary btn-sm','data-box-all':'1'},'Show all');
      all.addEventListener('click',()=>{S.boxShown=1000000;showBoxPanel(true)});
      more.append(step,all);
      body.push(more);
    }
    const title=counting&&!n?'Cruises in this area':(n.toLocaleString('en-US')+' cruise'+(n===1?'':'s')+' in this area');
    openPanel(title,body,!!keepFocus);
    if(again){
      const el=document.querySelector('#mp-panel-body '+again);
      /* data-sort is on the header. The button inside it is what can take focus. */
      const focus=el&&el.matches('[data-sort]')?(el.querySelector('button')||el):el;
      if(focus)focus.focus({preventScroll:true});
    }
  }
  function paintBox(){
    S.area=S.box;
    if(S.map&&S.map.getSource('area'))S.map.getSource('area').setData(areaFC());
    updateActive();
  }
  function applyCruiseBox(opt){
    opt=opt||{};
    if(!S.box)return;
    paintBox();
    fillBoxFields(S.box);
    kickBoxScan();
    boxStatus();
    if(opt.panel||S.boxAnnounce||boxPanelOpen())showBoxPanel(!!opt.keepFocus);
    if(opt.refit)fitCruiseBox(S.box);
    S.boxAnnounce=false;
    /* Entering a box hides matched lines while a dataset filter or Only this ship is active. */
    refreshMatchedLines();
    publishTracks();
  }
  function boxPad(){
    const panelEl=$('mp-panel');
    const panel=!!(panelEl&&!panelEl.hidden&&panelEl.classList.contains('mp-min-open'));
    const narrow=window.matchMedia(NARROW).matches;
    if(narrow){
      const h=S.map?S.map.getContainer().clientHeight:0;
      return {top:36,bottom:panel?Math.round(h*0.66):36,left:12,right:12};
    }
    const panelW=panel&&panelEl?Math.ceil(panelEl.getBoundingClientRect().width):0;
    return {top:48,bottom:40,left:40,right:panel?panelW+40:48};
  }
  /* Copies stay on for a date-line box and for a span the padded view cannot hold
     inside one world. A fresh map leaves copies as the page created them. */
  function boxNeedsCopies(box){
    if(!box||S.globe||!S.map)return false;
    if(box.w>box.e)return true;
    const canvas=S.map.getCanvas?S.map.getCanvas():null;
    const width=canvas?canvas.clientWidth:0;
    if(!(width>0))return false;
    const pad=boxPad();
    const avail=Math.max(32,width-(pad.left||0)-(pad.right||0));
    return ((box.e-box.w)/360)*width>avail-1;
  }
  function keepUnwrappedCenter(center,zoom){
    const lat=Math.max(-MERCATOR_LAT,Math.min(MERCATOR_LAT,center.lat));
    const z=Math.max(S.map.getMinZoom(),Math.min(S.map.getMaxZoom(),zoom));
    return {center:new maplibregl.LngLat(center.lng,lat),zoom:z};
  }
  function syncWorldCopies(){
    if(!S.map||typeof S.map.setRenderWorldCopies!=='function')return;
    const wrap=boxNeedsCopies(S.box);
    try{
      if(!wrap&&typeof S.map.setTransformConstrain==='function')S.map.setTransformConstrain(null);
      if(S.map.getRenderWorldCopies()!==wrap)S.map.setRenderWorldCopies(wrap);
    }catch(err){}
  }
  function fitCruiseBox(box){
    if(!S.map||!box)return;
    const clip=lat=>Math.max(-MERCATOR_LAT,Math.min(MERCATOR_LAT,lat));
    let south=clip(box.s),north=clip(box.n);
    if(!(north>south)){
      if(box.n<0){south=-MERCATOR_LAT;north=Math.min(-1,-MERCATOR_LAT+0.05)}
      else{north=MERCATOR_LAT;south=Math.max(1,MERCATOR_LAT-0.05)}
    }
    const west=box.w;
    const east=box.w>box.e?box.e+360:box.e;
    syncWorldCopies();
    try{
      if(boxNeedsCopies(box)&&typeof S.map.setTransformConstrain==='function')S.map.setTransformConstrain(keepUnwrappedCenter);
      const cam=S.map.cameraForBounds([[west,south],[east,north]],{padding:boxPad(),maxZoom:8});
      if(cam)S.map.jumpTo(cam);
    }catch(err){}
  }
  function setCruiseBox(box,opt){
    if(!box)return;
    const hist=(opt&&opt.history)||'push';
    if(hist==='push')rememberPlaybackEntry();
    S.boxRev=(S.boxRev||0)+1;
    S.box=canonBox(box);S.boxBad=false;
    const open=!(opt&&opt.panel===false);
    /* userSearch marks a draw, a coordinate submit, or Widen. Those expand
       the sheet. A count update and any other setCruiseBox leave a minimized
       sheet folded. */
    if(open&&opt&&opt.userSearch)S.panelMin=false;
    if(open)S.panelKind='box';
    applyCruiseBox({refit:!(opt&&opt.refit===false),panel:open});
    if(hist!=='skip')commitQuery({history:hist});
  }
  function clearCruiseBox(opt){
    const hist=(opt&&opt.history)||'push';
    if(hist==='push')rememberPlaybackEntry();
    const closeBox=S.panelKind==='box';
    S.box=null;S.area=null;S.boxHits=null;S.boxLive=false;S.boxAnnounce=false;S.boxPendingFit=false;
    cancelBoxScan();
    syncWorldCopies();
    applyChunkDim();
    if(S.map&&S.map.getSource('area'))S.map.getSource('area').setData(areaFC());
    fillBoxFields(null);
    putCruise({type:'FeatureCollection',features:(tracksWithheld()?[]:fleetFeatures(S.trkFC&&S.trkFC.features))});
    restoreMatchedLines();
    if(closeBox){hidePanel();S.panelKind=''}
    if(hist!=='skip')commitQuery({history:hist,ship:closeBox?null:undefined});
    /* Clearing the box brings back the matched lines the box had hidden. */
    refreshMatchedLines();
    publishTracks();
    const msg=$('mp-box-msg');if(msg)msg.textContent='';
  }
  function syncDrawBtn(){const btn=$('mp-draw');if(btn)btn.disabled=!!S.globe}
  /* The coordinate form is closed until Enter Lat/Lon or a finished draw opens it.
     Closing it leaves the active box alone. Clear area still clears the box. */
  function applyBoxBody(open){
    const form=$('mp-box-form');
    if(!form||form.hidden)return;
    form.classList.toggle('mp-min-open',!!open);
    setMin($('mp-box-min'),!!open,'area panel');
  }
  function setBoxForm(open,opt){
    opt=opt||{};
    const form=$('mp-box-form'),btn=$('mp-latlon');
    if(!form||!btn)return;
    const was=!form.hidden;
    form.hidden=!open;
    btn.setAttribute('aria-expanded',open?'true':'false');
    if(open){
      form.classList.add('mp-min-open');
      setMin($('mp-box-min'),true,'area panel');
      if(opt.focus){const first=$('mp-box-n');if(first)first.focus({preventScroll:true})}
      return;
    }
    if(was&&opt.focus!==false)btn.focus({preventScroll:true});
  }
  function bindBoxForm(){
    const form=$('mp-box-form');if(!form)return;
    fillBoxFields(S.box);
    form.hidden=true;
    const btn=$('mp-latlon');
    if(btn){
      btn.setAttribute('aria-expanded','false');
      btn.addEventListener('click',()=>setBoxForm(!!form.hidden,{focus:true}));
    }
    const min=$('mp-box-min');
    if(min)min.addEventListener('click',()=>applyBoxBody(min.getAttribute('aria-expanded')!=='true'));
    form.addEventListener('submit',ev=>{
      ev.preventDefault();
      const parsed=parseBoxFields();
      if(!parsed.ok){setBoxMsg(parsed.msg);return}
      setCruiseBox(parsed.box,{refit:true,panel:true,userSearch:true});
    });
    const clr=$('mp-box-clear');if(clr)clr.addEventListener('click',()=>clearCruiseBox());
  }

  /* ---------- globe, spin, reset ---------- */
  function setProj(){try{S.map.setProjection({type:S.globe?'globe':'mercator'})}catch(e){}}
  function setGlobe(on){
    S.globe=on;$('mp-globe').setAttribute('aria-pressed',String(on));$('mp-globe').textContent=on?'Flat map':'Globe view';setProj();
    if(!on)setSpin(false);
    if(on&&S.drawing)stopDraw();
    syncDrawBtn();
    syncWorldCopies();
    const draw=$('mp-draw');
    if(draw)draw.title=on?'Drawing is off in Globe view. Switch to the flat map to draw a box.':'';
  }
  function spinFrame(ts){
    if(!S.spin)return;
    if(S.spinLast){const dt=Math.min(100,ts-S.spinLast);const c=S.map.getCenter();S.map.jumpTo({center:[((c.lng+dt*0.006+540)%360)-180,c.lat]})}
    S.spinLast=ts;requestAnimationFrame(spinFrame);
  }
  function setSpin(on){
    S.spin=on;S.spinLast=0;$('mp-spin').setAttribute('aria-pressed',String(on));$('mp-spin').textContent=on?'Stop spinning':'Spin globe';
    if(on){if(!S.globe)setGlobe(true);if(S.map.getZoom()>3)S.map.jumpTo({zoom:1.6});requestAnimationFrame(spinFrame)}
  }

  /* ---------- draw an area ---------- */
  /* The flat map is created with one world, so a view pushed against 180 stops at the
     edge and the next world is off the canvas. Turn copies on as drawing starts. If
     only that seam is pinned to the edge, slide it inward so the copy is on screen.
     Cancel restores the box rule and the single-world camera. */
  function revealPinnedSeam(){
    const map=S.map;
    const canvas=map.getCanvas?map.getCanvas():null;
    if(!canvas)return false;
    const cw=canvas.clientWidth,ch=canvas.clientHeight;
    if(!(cw>40)||!(ch>40))return false;
    const c=map.getCenter();
    const east=map.project([180,c.lat]),west=map.project([-180,c.lat]);
    /* On the edge, not merely off the screen. A view of the Atlantic has 180 far to the right. */
    const eastPinned=east.x>=cw-3&&east.x<=cw+3&&west.x<-20;
    const westPinned=west.x>=-3&&west.x<=3&&east.x>cw+20;
    if(!eastPinned&&!westPinned)return false;
    const world=512*Math.pow(2,map.getZoom());
    const want=Math.min(cw*0.35,Math.max(72,16/360*world+24));
    const mid=map.project([c.lng,c.lat]);
    const dx=eastPinned?east.x-(cw-want):want-west.x;
    if(!(dx>8))return false;
    const dest=map.unproject([mid.x+(eastPinned?dx:-dx),mid.y]);
    if(!dest||!Number.isFinite(dest.lng))return false;
    map.jumpTo({center:[dest.lng,c.lat],zoom:map.getZoom()});
    return true;
  }
  function enableDrawCopies(){
    if(!S.map||S.globe||typeof S.map.setRenderWorldCopies!=='function')return false;
    try{
      const on=!!S.map.getRenderWorldCopies();
      if(!on)S.map.setRenderWorldCopies(true);
      if(on)return false;
      return revealPinnedSeam();
    }catch(err){return false}
  }
  function bindDraw(){
    const btn=$('mp-draw'),box=$('mp-box'),wrap=$('mp-map-host')||$('map');
    let on=false,start=null,seamShift=false;
    const endDrawCopies=()=>{
      syncWorldCopies();
      if(seamShift&&S.map&&!S.map.getRenderWorldCopies()){
        try{S.map.jumpTo({center:S.map.getCenter(),zoom:S.map.getZoom()})}catch(err){}
      }
      seamShift=false;
    };
    const set=v=>{
      on=v;S.drawing=v;btn.setAttribute('aria-pressed',String(v));btn.textContent=v?'Cancel drawing':'Draw an area';wrap.classList.toggle('mp-drawing',v);
      if(v){S.map.dragPan.disable();S.map.boxZoom.disable();setBoxMsg('Drag a box on the map. Press Escape to cancel.');seamShift=!!enableDrawCopies()}
      else{S.map.dragPan.enable();S.map.boxZoom.enable();box.hidden=true;start=null}
    };
    stopDraw=()=>{if(on)set(false);endDrawCopies();if(S.box)boxStatus();else setBoxMsg('')};
    btn.addEventListener('click',()=>{
      if(S.globe||btn.disabled){setBoxMsg('Drawing is off in Globe view. Switch to the flat map to draw a box.');return}
      set(!on);
      if(!on)endDrawCopies();
      if(!on&&S.box)boxStatus();
    });
    const rel=ev=>{const r=S.map.getCanvasContainer().getBoundingClientRect();return {x:ev.clientX-r.left,y:ev.clientY-r.top}};
    const cc=S.map.getCanvasContainer();
    /* A finished drag also emits a click. Swallow that click so a track under the cursor does not replace the cruise list. */
    let eatClick=false;
    cc.addEventListener('click',ev=>{if(!eatClick)return;eatClick=false;ev.preventDefault();ev.stopPropagation()},true);
    cc.addEventListener('pointerdown',ev=>{if(!on)return;ev.preventDefault();start=rel(ev);try{cc.setPointerCapture(ev.pointerId)}catch(e){}Object.assign(box.style,{left:start.x+'px',top:start.y+'px',width:'0px',height:'0px'});box.hidden=false});
    cc.addEventListener('pointermove',ev=>{if(!on||!start)return;const p=rel(ev);Object.assign(box.style,{left:Math.min(p.x,start.x)+'px',top:Math.min(p.y,start.y)+'px',width:Math.abs(p.x-start.x)+'px',height:Math.abs(p.y-start.y)+'px'})});
    cc.addEventListener('pointerup',ev=>{
      if(!on||!start)return;const p=rel(ev),a=start;set(false);
      if(Math.abs(p.x-a.x)<6||Math.abs(p.y-a.y)<6){endDrawCopies();setBoxMsg('That box was too small. Try again.');return}
      const c1=S.map.unproject([Math.min(a.x,p.x),Math.min(a.y,p.y)]),c2=S.map.unproject([Math.max(a.x,p.x),Math.max(a.y,p.y)]);
      const south=Math.max(-90,Math.min(90,c2.lat)),north=Math.max(-90,Math.min(90,c1.lat));
      /* A pixel aimed at longitude 180 can unproject a few millionths past it.
         Snap that dust onto the meridian so the end stays +180 instead of a tiny crossing. */
      const snapMeridian=lng=>{
        if(!num(lng))return lng;
        const n=Math.round(lng/180)*180;
        if(n!==0&&Math.abs(lng-n)<1e-4)return n;
        return lng;
      };
      const norm=normalizeBounds(snapMeridian(c1.lng),south,snapMeridian(c2.lng),north);
      if(!norm){endDrawCopies();setBoxMsg('That box was too small. Try again.');return}
      eatClick=true;
      seamShift=false;
      setCruiseBox(norm,{refit:true,panel:true,userSearch:true});
      setBoxForm(true,{focus:true});
    });
    document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&on)stopDraw()});
  }

  /* ---------- map events ---------- */
  function bindTrkLayer(id){
    const map=S.map;if(!map)return;
    if(!map.__trkBound)map.__trkBound=Object.create(null);
    if(map.__trkBound[id])return;
    map.__trkBound[id]=1;
    map.on('mousemove',id,e=>{
      const f=e.features&&e.features[0];const t=f&&S.trkRecs[f.properties.k];if(!t||!recMatch(t))return;const o=S.byId[t.v];
      map.getCanvas().style.cursor='pointer';
      const lines=[(t.id?('Cruise '+t.id):'Cruise track')+(o?', '+o.n:''),TRK_SRC[t.src]||'Cruise track',t.dates||''];
      if(id.indexOf('join')>=0)lines.push(APPROX_NOTE);
      showTip(e.point,lines.filter(Boolean));
    });
    map.on('mouseleave',id,()=>{map.getCanvas().style.cursor='';hideTip()});
    map.on('click',id,e=>{
      if(featuresAt(e,['pt','day-pt']).length)return;
      const f=e.features&&e.features[0];
      const t=f&&S.trkRecs[f.properties.k];
      if(t&&recMatch(t))openTrackClick(t,id);
    });
  }
  function featuresAt(e,layers){
    if(!S.map||!e||!e.point)return [];
    const present=layers.filter(name=>S.map.getLayer(name));
    if(!present.length)return [];
    try{return S.map.queryRenderedFeatures(e.point,{layers:present})||[]}
    catch(err){return []}
  }
  function bindMapEvents(){
    const map=S.map;
    const ptr=on=>{map.getCanvas().style.cursor=on?'pointer':''};
    map.on('mousemove','pt',e=>{const f=e.features&&e.features[0];const o=f&&S.rows[f.properties.i];if(!o)return;ptr(true);showTip(e.point,[o.n,recLine(o)])});
    map.on('mousemove','cl',e=>{const f=e.features&&e.features[0];if(!f)return;const p=f.properties;ptr(true);
      showTip(e.point,[p.point_count+' ships',[p.r?p.r+' recent':'',p.s?p.s+' older':'',p.n?p.n+' with no position':''].filter(Boolean).join(', '),'Click to zoom in'])});
    map.on('mousemove','day-pt',e=>{const f=e.features&&e.features[0];if(!f)return;const o=S.rows[f.properties.i];ptr(true);showTip(e.point,[o?o.n:'Ship',dayLabel(S.day)])});
    map.on('mousemove','tracks',e=>{const f=e.features&&e.features[0];const t=f&&S.tracksRecs[f.properties.k];if(!t)return;const o=S.byId[t.v];ptr(true);
      showTip(e.point,['Cruise '+t.id+(o?', '+o.n:''),fmtDay(t.a)+(t.b&&t.b!==t.a?' to '+fmtDay(t.b):'')+', match level '+t.lv])});
    bindTrkLayer('trk');
    bindTrkLayer('trk-join');
    map.on('mousemove','aisg',e=>{const f=e.features&&e.features[0];const p=f&&f.properties;if(!p)return;const o=S.byId[p.v];ptr(true);
      showTip(e.point,[o?o.n:'Research ship','AIS position data',fmtDay(p.a)+(p.b&&p.b!==p.a?' to '+fmtDay(p.b):'')])});
    map.on('mousemove','plat-pt',e=>{const f=e.features&&e.features[0];const x=f&&S.platRecs[f.properties.j];if(!x)return;ptr(true);showTip(e.point,[x.name,(x.k==='g'?'Glider':x.k==='a'?'Argo float':x.k==='sd'?'Saildrone (NOAA mission)':x.k==='b'?'Offshore buoy (NDBC)':'Surface drifter')+(x.day?', last report '+fmtDay(x.day.slice(0,10)):'')])});
    map.on('mousemove','plat-cl',e=>{const f=e.features&&e.features[0];if(!f)return;ptr(true);showTip(e.point,[f.properties.point_count+' uncrewed platforms','Click to zoom in'])});
    for(const id of ['pt','cl','day-pt','tracks','aisg','plat-pt','plat-cl'])map.on('mouseleave',id,()=>{ptr(false);hideTip()});
    map.on('click','pt',e=>{const f=e.features&&e.features[0];if(f)openShip(f.properties.i)});
    map.on('click','day-pt',e=>{const f=e.features&&e.features[0];if(f&&f.properties.i>=0)openShip(f.properties.i)});
    map.on('click','tracks',e=>{
      if(featuresAt(e,['pt','day-pt','trk','trk-join']).length)return;
      const f=e.features&&e.features[0];
      const t=f&&S.tracksRecs[f.properties.k];
      if(t&&t.id){
        const open=()=>openCruise(matchedCopy(t));
        const pending=S.cruiseIndexP;
        if(pending&&typeof pending.then==='function')pending.then(open,open);
        else open();
      }
      else{const o=t&&S.byId[t.v];if(o)openShip(o.i)}
    });
    map.on('click','aisg',e=>{
      if(featuresAt(e,['pt','day-pt','trk','trk-join','tracks']).length)return;
      const f=e.features&&e.features[0];
      const o=f&&S.byId[f.properties.v];
      if(o)openShip(o.i);
    });
    map.on('click','cl',async e=>{
      const f=e.features&&e.features[0];if(!f)return;
      const src=map.getSource('ships'),cid=f.properties.cluster_id;
      try{
        const z=await src.getClusterExpansionZoom(cid);
        if(z>11.5||map.getZoom()>=11){
          const leaves=await src.getClusterLeaves(cid,500,0);
          listPanel(f.properties.point_count+' ships at this spot',leaves.map(l=>S.rows[l.properties.i]).filter(Boolean),'These ships share a position or home port, so they stay grouped at every zoom.');
        }else map.easeTo({center:f.geometry.coordinates,zoom:z+0.2,duration:reduceMotion?0:500});
      }catch(err){}
    });
    map.on('click','plat-pt',e=>{
      if(featuresAt(e,['pt','day-pt']).length)return;
      const f=e.features&&e.features[0];
      const x=f&&S.platRecs[f.properties.j];
      if(x)openPlat(x);
    });
    map.on('click','plat-cl',async e=>{const f=e.features&&e.features[0];if(!f)return;try{const z=await map.getSource('plat').getClusterExpansionZoom(f.properties.cluster_id);map.easeTo({center:f.geometry.coordinates,zoom:z,duration:reduceMotion?0:500})}catch(err){}});
    const stopSpin=()=>{if(S.spin)setSpin(false)};
    map.on('mousedown',stopSpin);map.on('touchstart',stopSpin);map.on('wheel',stopSpin);
  }


  /* ---------- fleet dataset filters (Archive and Data type) ---------- */
  const FLEET_DATASET_ON=true;
  const DS_RELEASE='e62b51c0ea58dbb8';
  const DS_AS_OF='2026-12-17';
  const DS_VERSION=1;
  const DS_N=8480;
  const DS_FILE='data/cruise_summaries/'+DS_RELEASE+'/fleet_dataset_facets.v1.json';
  const DS_ARCH_ORDER=['r2r','bco-dmo','cchdo','mgds','usap-dc','ncei','jasadcp','other'];
  const DS_DEV_ORDER=['multibeam','ctd','adcp','thermosalinograph','fluorometer','gravity','magnetics','met-nav','subbottom','xbt','expendable-probe','singlebeam','splitbeam','oxygen','carbonate','optics','water-temperature','sound-speed','nitrate','hdss','flow','wave-radar','support-device','unmapped'];
  const DS_ARCH_OK={r2r:1,'bco-dmo':1,cchdo:1,mgds:1,'usap-dc':1,ncei:1,jasadcp:1,other:1};
  const DS_DEV_OK={multibeam:1,ctd:1,adcp:1,thermosalinograph:1,fluorometer:1,gravity:1,magnetics:1,'met-nav':1,subbottom:1,xbt:1,'expendable-probe':1,singlebeam:1,splitbeam:1,oxygen:1,carbonate:1,optics:1,'water-temperature':1,'sound-speed':1,nitrate:1,hdss:1,flow:1,'wave-radar':1,'support-device':1,unmapped:1};
  const DS_ARCH_LABEL={r2r:'R2R','bco-dmo':'BCO-DMO',cchdo:'CCHDO',mgds:'MGDS','usap-dc':'USAP-DC',ncei:'NOAA NCEI',jasadcp:'JASADCP',other:'Other verified archive'};
  const JASADCP_NOTE='JASADCP tracks match ADCP and the JASADCP archive. Other archive or data type choices keep a JASADCP track only when an explicit ties.js link names an R2R cruise that matches. A tied cruise is counted once.';
  const JAS_TIE_BASIS={'adcp_cruises.json:r2r_url':1,'jasadcp_inventory:CRUISE':1,'crosslink_review:2026-12-10':1};
  const JAS_PAGE_RE=/^https:\/\/uhslc\.soest\.hawaii\.edu\/sadcp\/DATABASE\/(\d{4,8})\.html$/;
  const JAS_R2R_RE=/^https:\/\/www\.rvdata\.us\/search\/cruise\/[A-Za-z0-9%_.+-]{1,160}$/;
  let jasTieDoc=null,jasTieBySac=null;
  const DS_DEV_LABEL={multibeam:'Multibeam sonar',ctd:'CTD',adcp:'ADCP',thermosalinograph:'Thermosalinograph',fluorometer:'Fluorometer',gravity:'Gravity',magnetics:'Magnetics','met-nav':'Weather and navigation',subbottom:'Subbottom profiler',xbt:'XBT','expendable-probe':'Expendable probes',singlebeam:'Singlebeam sonar',splitbeam:'Splitbeam sonar',oxygen:'Oxygen sensor',carbonate:'pH or pCO2 sensors',optics:'Radiometer or transmissometer','water-temperature':'Water temperature probe','sound-speed':'Sound speed (SSV)',nitrate:'Nitrate sensor',hdss:'HDSS',flow:'Flowmeter','wave-radar':'Wave radar','support-device':'Winch or time server',unmapped:'Unclassified R2R device'};
  const HATTERAS_IDS=['CH0109','CH0110','CH0111','CH0112','CH0209','CH0210','CH0211','CH0212','CH0309','CH0310','CH0311','CH0312','CH0409','CH0410','CH0411','CH0412','CH0509','CH0510','CH0511','CH0512','CH0610','CH0611','CH0612','CH0709','CH0710','CH0711','CH0712','CH0809','CH0811','CH0812','CH0909','CH0910','CH0911','CH0912','CH1009','CH1010','CH1011','CH1110','CH1111','CH1210','CH1211'];
  const HATTERAS=new Set(HATTERAS_IDS);
  const DS={
    archive:[],device:[],trackShip:'',shipUnknown:false,shipInvalid:false,
    blocked:false,kind:'',pendingOpen:false,openGen:0,chooser:false,draft:null,
    api:null,index:null,loadP:null,failed:false,loading:false,selRev:0,
    yearHold:false,yearBad:false,stay:false,raw:'',appliedFromLink:false,geomHits:null
  };
  function fleetSwitchOn(){return FLEET_DATASET_ON===true}
  function decodeFormPart(s){
    s=String(s==null?'':s);
    const ascii=s.replace(/[^\x00-\x7f]/gu,ch=>encodeURIComponent(ch.length===1&&/[\ud800-\udfff]/.test(ch)?'\ufffd':ch));
    let lossy='';
    try{lossy=new URLSearchParams('k='+ascii).get('k')||''}catch(err){lossy=''}
    let ok=true;
    try{decodeURIComponent(ascii)}catch(err){ok=false}
    return {ok:ok,value:lossy};
  }
  function rawQueryTokens(href){
    let search='',hash='';
    try{
      const url=new URL(href,location.href);
      search=url.search?url.search.slice(1):'';
      hash=url.hash||'';
    }catch(err){return {tokens:[],hash:'',search:''}}
    const tokens=[];
    if(search){
      search.split('&').forEach(raw=>{
        if(raw==='')return;
        const eq=raw.indexOf('=');
        const rawName=eq===-1?raw:raw.slice(0,eq);
        const rawValue=eq===-1?'':raw.slice(eq+1);
        const name=decodeFormPart(rawName);
        const value=decodeFormPart(rawValue);
        tokens.push({raw:raw,rawName:rawName,rawValue:rawValue,name:name.value,value:value.value,nameOk:name.ok,valueOk:value.ok});
      });
    }
    return {tokens:tokens,hash:hash,search:search};
  }
  function isDsName(name){return /^ds/i.test(String(name||''))}
  function datasetToken(tok){
    if(!tok)return false;
    return isDsName(tok.name)||/^ds/i.test(String(tok.rawName||''));
  }
  function tokenGroups(tokens){
    const g=Object.create(null);
    tokens.forEach(tok=>{
      const key=String(tok.name||'');
      if(!Array.isArray(g[key]))g[key]=[];
      g[key].push(tok);
    });
    return g;
  }
  function parseCodeList(raw,allowed,order){
    if(typeof raw!=='string'||raw===''||raw.length>512)return null;
    if(/\s/.test(raw))return null;
    const parts=raw.split(',');
    const seen=new Set();
    const out=[];
    for(let i=0;i<parts.length;i++){
      const code=parts[i];
      if(!code||!allowed[code])return null;
      if(seen.has(code))continue;
      seen.add(code);
      out.push(code);
    }
    if(!out.length)return null;
    out.sort((a,b)=>order.indexOf(a)-order.indexOf(b));
    return out;
  }
  function readDatasetLink(href){
    const split=rawQueryTokens(href||location.href);
    const g=tokenGroups(split.tokens);
    const dsKeys=split.tokens.filter(tok=>isDsName(tok.name)||!tok.nameOk&&/^ds/i.test(tok.rawName));
    const activity=split.tokens.some(tok=>/^dsactivity$/i.test(String(tok.name||''))||(!tok.nameOk&&/activity/i.test(tok.rawName)&&/^ds/i.test(decodeFormPart(tok.rawName).value||tok.rawName)));
    const activityLoose=split.tokens.some(tok=>{
      const n=String(tok.name||'');
      return /^dsactivity$/i.test(n);
    });
    const shipToks=g.trackShip||[];
    const yearToks=g.year||[];
    let archive=[],device=[],dsBad=false,dsPresent=dsKeys.length>0;
    const otherDs=dsKeys.filter(tok=>!/^ds(V|Archive|Device|Activity)$/i.test(String(tok.name||'')));
    if(otherDs.length)dsBad=true;
    const vToks=split.tokens.filter(tok=>String(tok.name)==='dsV'||/^dsv$/i.test(String(tok.name||''))&&String(tok.name)!=='dsV');
    const aToks=g.dsArchive||[];
    const dToks=g.dsDevice||[];
    const vExact=g.dsV||[];
    if(vExact.length>1||aToks.length>1||dToks.length>1)dsBad=true;
    if(vExact.length===1&&vExact[0].value!=='1')dsBad=true;
    if((aToks.length||dToks.length)&&(!vExact.length||vExact[0].value!=='1'))dsBad=true;
    if(vExact.length&&!aToks.length&&!dToks.length&&!activityLoose)dsBad=true;
    if(aToks.length===1){
      const parsed=parseCodeList(aToks[0].value,DS_ARCH_OK,DS_ARCH_ORDER);
      if(!parsed)dsBad=true;else archive=parsed;
    }
    if(dToks.length===1){
      const parsed=parseCodeList(dToks[0].value,DS_DEV_OK,DS_DEV_ORDER);
      if(!parsed)dsBad=true;else device=parsed;
    }
    split.tokens.forEach(tok=>{
      if(!tok.nameOk||!tok.valueOk){
        if(isDsName(tok.name)||/^ds/i.test(tok.rawName))dsBad=true;
      }
      if(isDsName(tok.name)&&tok.name!=='dsV'&&tok.name!=='dsArchive'&&tok.name!=='dsDevice'&&tok.name!=='dsActivity')dsBad=true;
      if(/^ds/i.test(tok.name)&&tok.name!==tok.name.replace(/^ds/i,'ds') ){}
      if(/^dsv$/i.test(tok.name)&&tok.name!=='dsV')dsBad=true;
      if(/^dsarchive$/i.test(tok.name)&&tok.name!=='dsArchive')dsBad=true;
      if(/^dsdevice$/i.test(tok.name)&&tok.name!=='dsDevice')dsBad=true;
    });
    let yearKind='none',yearVal='';
    if(yearToks.length>1)yearKind='repeat';
    else if(yearToks.length===1){
      const y=String(yearToks[0].value||'');
      if(y==='')yearKind='empty';
      else if(/^all$/i.test(y.trim())){yearKind='all';yearVal='all'}
      else if(/^\d{4}$/.test(y.trim())&&+y.trim()>=1900&&+y.trim()<=2200){yearKind='num';yearVal=y.trim()}
      else if(/^(\*|any)$/i.test(y.trim())){yearKind='classic';yearVal=y.trim()}
      else yearKind='bad';
    }
    let shipKind='none',shipVal='';
    if(shipToks.length>1)shipKind='invalid';
    else if(shipToks.length===1){
      const raw=String(shipToks[0].value||'');
      if(!VID.test(raw))shipKind='invalid';
      else{shipKind='maybe';shipVal=raw}
    }
    return {
      tokens:split.tokens,hash:split.hash,search:split.search,
      activity:activityLoose,dsPresent:dsPresent,dsBad:dsBad&&!activityLoose,
      archive:archive,device:device,shipKind:shipKind,shipVal:shipVal,
      yearKind:yearKind,yearVal:yearVal,hasDs:dsPresent,hasShip:shipToks.length>0
    };
  }
  function stayMarked(){
    const st=history.state&&history.state.rvMap;
    return !!(st&&st.stay);
  }
  function classicNeededNow(info){
    const q=new URLSearchParams(location.search);
    if(needsClassic(q))return true;
    if(info.yearKind==='num'&&S.years&&S.years.length&&S.years.indexOf(info.yearVal)<0)return true;
    return false;
  }
  function yearUnknown(info){
    return info.yearKind==='num'&&!(S.years&&S.years.length);
  }
  function shipListReady(){return !!(S.byId&&Object.keys(S.byId).length)}
  /* Merged ids resolve through RV.resolveAlias and data/vessel_extra.js, the same table vessel pages use. */
  function canonicalShipId(id){
    const raw=id==null?'':String(id);
    if(!raw)return '';
    if(window.RV&&typeof RV.resolveAlias==='function'){
      const next=RV.resolveAlias(raw);
      if(typeof next==='string'&&next)return next;
    }
    return raw;
  }
  function mappedShip(id){
    const canon=canonicalShipId(id);
    return canon&&S.byId&&S.byId[canon]?S.byId[canon]:null;
  }
  function resolveShip(info){
    if(info.shipKind==='none')return {kind:'none'};
    if(info.shipKind==='invalid')return {kind:'invalid'};
    if(!shipListReady())return {kind:'unknown'};
    const id=canonicalShipId(info.shipVal);
    if(id&&S.byId[id])return {kind:'valid',id:id};
    return {kind:'invalid'};
  }
  function rewriteAliasedShipUrl(){
    if(!shipListReady())return;
    const q=new URLSearchParams(location.search);
    const shipRaw=q.get('ship'),vesselRaw=q.get('vessel'),trackRaw=q.get('trackShip');
    const raw=shipRaw!=null&&VID.test(String(shipRaw).trim())?String(shipRaw).trim():(vesselRaw!=null&&VID.test(String(vesselRaw).trim())?String(vesselRaw).trim():'');
    if(raw){
      const canon=canonicalShipId(raw);
      if(canon&&canon!==raw&&S.byId[canon])commitQuery({history:'replace',ship:canon});
    }
    if(trackRaw!=null&&VID.test(String(trackRaw).trim())){
      const track=String(trackRaw).trim();
      const canon=canonicalShipId(track);
      if(canon&&canon!==track&&S.byId[canon])commitQuery({history:'replace',trackShip:canon});
    }
  }
  function classicRedirectTarget(){
    const q=new URLSearchParams(location.search);
    let changed=false;
    ['ship','vessel','ais_vessel','trackShip'].forEach(key=>{
      if(!q.has(key))return;
      const raw=String(q.get(key)||'').trim();
      const canon=canonicalShipId(raw);
      if(canon&&canon!==raw){q.set(key,canon);changed=true}
    });
    if(!changed)return '/map_classic.html'+location.search+location.hash;
    const search=q.toString();
    return '/map_classic.html'+(search?'?'+search:'')+location.hash;
  }
  function datasetActive(){return !!(DS.archive.length||DS.device.length)}
  function restrictionOn(){return datasetActive()||!!DS.trackShip||DS.shipInvalid||DS.blocked}
  function tracksWithheld(){return !!(DS.blocked||DS.shipUnknown||DS.yearHold||DS.yearBad||(datasetActive()&&!DS.index))}
  function selectionActive(sel){
    const archive=sel?sel.archive:DS.archive;
    const device=sel?sel.device:DS.device;
    return !!((archive&&archive.length)||(device&&device.length));
  }
  /* A rejected dataset link stays blocked on the map until a checkbox change or Clear.
     The open chooser can still count the current selection against the loaded year records. */
  function draftLinkBlocked(){
    return !!(DS.blocked&&!(DS.chooser&&DS.kind==='bad-ds'));
  }
  function hasJasTieData(){
    const doc=window.RV_JASADCP_TIES;
    return !!(doc&&typeof doc==='object'&&Array.isArray(doc.ties));
  }
  function jasTiesReady(){return hasJasTieData()}
  function scopeHasJasadcp(){
    const recs=boxScopeRecs();
    for(let i=0;i<recs.length;i++){
      if(String(recs[i]&&recs[i].src||'')==='jasadcp')return true;
    }
    return false;
  }
  function filterNeedsTies(sel){
    const archive=sel?(sel.archive||[]):DS.archive;
    const device=sel?(sel.device||[]):DS.device;
    for(let i=0;i<archive.length;i++)if(archive[i]!=='jasadcp')return true;
    for(let j=0;j<device.length;j++)if(device[j]!=='adcp')return true;
    return false;
  }
  function jasTiesIncomplete(){
    if(hasJasTieData()||!scopeHasJasadcp())return false;
    if(DS.chooser&&DS.draft&&filterNeedsTies(DS.draft))return true;
    return datasetActive()&&filterNeedsTies();
  }
  function retryJasTies(){
    if(hasJasTieData()){applyDatasetViews();return}
    const s=document.createElement('script');
    s.src='data/jasadcp_tracks/ties.js';
    s.onload=()=>{jasTieDoc=null;jasTieBySac=null;applyDatasetViews()};
    s.onerror=()=>{paintDatasetUi()};
    document.body.append(s);
  }
  function jasTieIndex(){
    const doc=window.RV_JASADCP_TIES;
    if(jasTieBySac&&jasTieDoc===doc)return jasTieBySac;
    jasTieDoc=doc;
    jasTieBySac=Object.create(null);
    const ties=doc&&Array.isArray(doc.ties)?doc.ties:[];
    ties.forEach(tie=>{
      if(!tie||typeof tie!=='object')return;
      const basis=Array.isArray(tie.basis)?tie.basis.filter(b=>JAS_TIE_BASIS[b]):[];
      if(!basis.length)return;
      const sacs=(Array.isArray(tie.sac_ids)?tie.sac_ids:[]).map(String).filter(s=>/^\d{4,8}$/.test(s));
      if(!sacs.length)return;
      const page=String(tie.jasadcp_url||'');
      const pageHit=JAS_PAGE_RE.exec(page);
      if(!pageHit||sacs.indexOf(pageHit[1])<0)return;
      const r2rUrl=String(tie.r2r_url||'');
      const cid=String(tie.r2r_cruise_id||'');
      if(!JAS_R2R_RE.test(r2rUrl)&&!/^[A-Za-z0-9][A-Za-z0-9_.+-]{0,80}$/.test(cid))return;
      if(!cid)return;
      const vid=String(tie.r2r_vessel_id||tie.vessel_id||'');
      if(!/^MV-\d{4}$/.test(vid))return;
      const clean={vid:vid,cid:cid};
      sacs.forEach(sac=>{
        if(!jasTieBySac[sac])jasTieBySac[sac]=[];
        jasTieBySac[sac].push(clean);
      });
    });
    return jasTieBySac;
  }
  function jasTiesForRec(rec){
    const index=jasTieIndex();
    const sacs=[];
    if(rec&&/^\d{4,8}$/.test(String(rec.sac||'')))sacs.push(String(rec.sac));
    (Array.isArray(rec&&rec.alsoSac)?rec.alsoSac:[]).forEach(s=>{
      const sac=String(s||'');
      if(/^\d{4,8}$/.test(sac)&&sacs.indexOf(sac)<0)sacs.push(sac);
    });
    const out=[],seen=Object.create(null);
    sacs.forEach(sac=>{
      (index[sac]||[]).forEach(tie=>{
        const key=tie.vid+'|'+tie.cid;
        if(seen[key])return;
        seen[key]=1;
        out.push(tie);
      });
    });
    return out;
  }
  function datasetCruiseKey(rec){
    if(!rec)return '';
    if(String(rec.src||'')==='jasadcp'){
      const ties=jasTiesForRec(rec);
      if(ties.length)return String(ties[0].vid)+'|'+String(ties[0].cid);
      return 'jasadcp|'+String(rec.v||'')+'|'+String(rec.sac||rec.id||'');
    }
    return String(rec.v||'')+'|'+String(rec.id||'');
  }
  function jasadcpGroupMatch(rec,codes,kind){
    if(!codes||!codes.length)return true;
    if(kind==='archive'&&codes.indexOf('jasadcp')>=0)return true;
    if(kind==='device'&&codes.indexOf('adcp')>=0)return true;
    const facet=kind==='archive'?codes.filter(c=>c!=='jasadcp'):codes.filter(c=>c!=='adcp');
    if(!facet.length)return true;
    if(!DS.api||!DS.index)return false;
    const ties=jasTiesForRec(rec);
    for(let i=0;i<ties.length;i++){
      const mask=DS.api.lookupMask(DS.index,ties[i].vid,ties[i].cid,HATTERAS);
      if(mask==null||mask===0)continue;
      if(kind==='archive'&&DS.api.cruiseMatchesMask(mask,facet,[]))return true;
      if(kind==='device'&&DS.api.cruiseMatchesMask(mask,[],facet))return true;
    }
    return false;
  }
  function jasadcpMatches(rec,archive,device){
    return jasadcpGroupMatch(rec,archive,'archive')&&jasadcpGroupMatch(rec,device,'device');
  }
  function recMatch(rec,sel){
    if(!rec)return false;
    if(sel){
      if(draftLinkBlocked()||DS.shipUnknown||DS.yearHold||DS.yearBad)return false;
    }else if(tracksWithheld())return false;
    if(!inFleet(rec.v))return false;
    if(DS.trackShip&&String(rec.v)!==DS.trackShip)return false;
    const archive=sel?(sel.archive||[]):DS.archive;
    const device=sel?(sel.device||[]):DS.device;
    if(!archive.length&&!device.length)return true;
    if(String(rec.src||'')==='jasadcp')return jasadcpMatches(rec,archive,device);
    if(!DS.api||!DS.index)return false;
    const mask=DS.api.lookupMask(DS.index,rec.v,rec.id,HATTERAS);
    if(mask==null)return false;
    return DS.api.cruiseMatchesMask(mask,archive,device);
  }
  function recScope(rec){
    if(!rec)return false;
    if(draftLinkBlocked()||DS.shipUnknown||DS.yearHold||DS.yearBad)return false;
    if(!inFleet(rec.v))return false;
    if(DS.trackShip&&String(rec.v)!==DS.trackShip)return false;
    return true;
  }
  function classicAddress(dropDs,dropShip){
    const info=rawQueryTokens(location.href);
    const kept=info.tokens.filter(tok=>{
      if(dropDs&&(isDsName(tok.name)||/^ds/i.test(tok.rawName)))return false;
      if(dropShip&&String(tok.name)==='trackShip')return false;
      return true;
    }).map(tok=>tok.raw);
    return 'map_classic.html'+(kept.length?'?'+kept.join('&'):'')+(info.hash||'');
  }
  function ownedName(name){
    return name==='year'||name==='box'||name==='fleet'||name==='ship'||name==='day'||name==='trackShip'||name==='dsV'||name==='dsArchive'||name==dsDeviceName();
  }
  function dsDeviceName(){return 'dsDevice'}
  function rebuildSearch(opt){
    opt=opt||{};
    const cur=rawQueryTokens(location.href);
    const dropDs=!!opt.clearDs;
    const dropShip=!!opt.clearShip;
    const writeDs=!!opt.writeDs;
    const writeShip=opt.trackShip!==undefined;
    const keepBlocked=DS.blocked&&!dropDs&&!writeDs;
    const out=[];
    const seen=Object.create(null);
    const yearHold=DS.yearHold||DS.yearBad||DS.blocked||DS.shipUnknown;
    cur.tokens.forEach(tok=>{
      const name=String(tok.name||'');
      if((dropDs||writeDs)&&datasetToken(tok))return;
      if(dropShip&&name==='trackShip')return;
      if(keepBlocked&&(datasetToken(tok)||name==='trackShip')){out.push(tok.raw);seen[name]=1;return}
      if(name==='year'){
        if(yearHold&&!opt.replaceYear){if(!seen.year){cur.tokens.filter(t=>t.name==='year').forEach(t=>out.push(t.raw));seen.year=1}return}
        if(seen.year)return;
        seen.year=1;
        const y=shareYear();
        if(y)out.push('year='+y);
        return;
      }
      if(name==='box'){
        if(seen.box)return;
        seen.box=1;
        if(S.box)out.push('box='+boxParam(S.box));
        return;
      }
      if(name==='fleet'){
        if(seen.fleet)return;
        seen.fleet=1;
        if(fleetActive())out.push('fleet='+S.fleet.join(','));
        return;
      }
      if(name==='ship'){
        if(seen.ship)return;
        seen.ship=1;
        if(opt.ship===null)return;
        if(typeof opt.ship==='string'&&opt.ship){out.push('ship='+encodeURIComponent(opt.ship));return}
        out.push(tok.raw);
        return;
      }
      if(name==='vessel'&&typeof opt.ship==='string'&&opt.ship)return;
      if(name==='day'){
        if(seen.day)return;
        seen.day=1;
        if(opt.day==='clear')return;
        if(opt.day==='write'&&S.day>=0&&S.daily){out.push('day='+dayIso(S.day));return}
        out.push(tok.raw);
        return;
      }
      if(writeShip&&name==='trackShip')return;
      out.push(tok.raw);
    });
    if(!yearHold||opt.replaceYear){
      if(!seen.year){
        const y=shareYear();
        if(y)out.push('year='+y);
      }
    }
    if(!seen.box&&S.box)out.push('box='+boxParam(S.box));
    if(!seen.fleet&&fleetActive())out.push('fleet='+S.fleet.join(','));
    if(!seen.ship&&typeof opt.ship==='string'&&opt.ship)out.push('ship='+encodeURIComponent(opt.ship));
    if(!seen.day&&opt.day==='write'&&S.day>=0&&S.daily)out.push('day='+dayIso(S.day));
    if(writeDs&&(DS.archive.length||DS.device.length)){
      out.push('dsV=1');
      if(DS.archive.length)out.push('dsArchive='+DS.archive.join(','));
      if(DS.device.length)out.push('dsDevice='+DS.device.join(','));
    }
    if(writeShip&&DS.trackShip)out.push('trackShip='+DS.trackShip);
    return out.join('&');
  }
  function historyState(extra){
    const prev=history.state&&history.state.rvMap||{};
    const stay=!!(extra&&extra.stay)||!!prev.stay||!!DS.stay;
    if(stay)DS.stay=true;
    return {rvMap:{panel:S.panelKind||'',stay:stay}};
  }
  function paintDatasetUi(){
    const launch=$('mp-datasets');
    if(launch)launch.hidden=!fleetSwitchOn();
    const panel=$('mp-dataset-panel');
    if(panel)panel.hidden=!DS.chooser;
    const stage=$('mp-stage');
    if(stage)stage.classList.toggle('mp-ds-chooser',!!DS.chooser);
    const chips=$('mp-dataset-chips');
    const status=$('mp-dataset-status');
    if(chips){
      chips.replaceChildren();
      if(datasetActive()&&!DS.blocked){
        DS.archive.forEach(code=>{
          const b=RVh('button',{type:'button',class:'btn btn-sm btn-outline-secondary mp-ds-chip','data-ds-chip':'archive:'+code},(DS_ARCH_LABEL[code]||code));
          b.addEventListener('click',()=>removeDatasetCode('archive',code));
          chips.append(b);
        });
        DS.device.forEach(code=>{
          const b=RVh('button',{type:'button',class:'btn btn-sm btn-outline-secondary mp-ds-chip','data-ds-chip':'device:'+code},(DS_DEV_LABEL[code]||code));
          b.addEventListener('click',()=>removeDatasetCode('device',code));
          chips.append(b);
        });
        const clr=RVh('button',{type:'button',class:'btn btn-sm btn-outline-secondary',id:'mp-ds-clear-chip'},'Clear datasets');
        clr.addEventListener('click',()=>clearDatasets({history:'push',stay:true}));
        chips.append(clr);
      }
      if(DS.trackShip&&!DS.blocked){
        const ship=S.byId[DS.trackShip];
        const name=ship&&ship.n?ship.n:DS.trackShip;
        chips.append(RVh('span',{class:'badge rounded-pill mp-chip'},name));
        const all=RVh('button',{type:'button',class:'btn btn-sm btn-outline-secondary',id:'mp-show-all-ships'},'Show all ships');
        all.addEventListener('click',()=>showAllShips({history:'push',stay:true}));
        chips.append(all);
      }
    }
    if(status){
      status.replaceChildren();
      const addText=t=>status.append(RVh('p',{class:'mb-1'},t));
      const addBtn=(id,label,fn)=>{
        const b=RVh('button',{type:'button',class:'btn btn-sm btn-outline-secondary me-1 mb-1',id:id},label);
        b.addEventListener('click',fn);
        status.append(b);
      };
      if(DS.kind==='activity'){
        addText('Dataset filters unavailable.');
        addText('This link includes an activity filter. Activity filters are not available on the fleet map.');
        addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
      }else if(DS.kind==='ship-invalid'){
        addText('The ship restriction in this link could not be read, so no cruise tracks are shown.');
        const info=readDatasetLink(location.href);
        const old=classicNeededNow(info);
        if(old&&!info.hasDs)addText('This link also uses an older map address.');
        if(old&&info.hasDs){
          status.replaceChildren();
          addText('This link uses an older map address. The classic map cannot apply its dataset filters or limit tracks to one ship. Opening the classic map removes both restrictions and shows all ships.');
          addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
          addBtn('mp-open-classic-all','Open classic map with all ships',()=>{location.href=classicAddress(true,true)});
        }else{
          addBtn('mp-show-all-ships','Show all ships',()=>showAllShips({history:'push',stay:true}));
          if(info.hasDs)addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
          if(old&&!info.hasDs)addBtn('mp-open-classic-all','Open classic map with all ships',()=>{location.href=classicAddress(true,true)});
        }
      }else if(DS.kind==='old-both'){
        addText('This link uses an older map address. The classic map cannot apply its dataset filters or limit tracks to one ship. Opening the classic map removes both restrictions and shows all ships.');
        addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
        addBtn('mp-open-classic-all','Open classic map with all ships',()=>{location.href=classicAddress(true,true)});
      }else if(DS.kind==='old-ds'){
        addText('This link uses an older map address. The classic map cannot apply its dataset filters.');
        addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
        addBtn('mp-open-classic-ds','Open classic map without dataset filters',()=>{location.href=classicAddress(true,false)});
      }else if(DS.kind==='old-ship'){
        const ship=S.byId[DS.trackShip];
        if(ship&&ship.n)addText(ship.n);
        addText("This link uses an older map address and shows only one ship's tracks. The classic map cannot limit tracks to one ship.");
        addBtn('mp-show-all-ships','Show all ships',()=>showAllShips({history:'push',stay:true}));
        addBtn('mp-open-classic-all','Open classic map with all ships',()=>{location.href=classicAddress(false,true)});
      }else if(DS.kind==='bad-ds'){
        addText('Check the dataset filters in this link');
        if(fleetSwitchOn()&&!DS.shipInvalid)addBtn('mp-ds-edit','Edit',()=>openDatasets());
        addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
      }else if(DS.kind==='need-open'){
        addBtn('mp-ds-open-link','Open datasets to apply this link',()=>openDatasets());
        addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
      }else if(DS.kind==='switch-off'){
        addText('Dataset filters unavailable.');
        if(DS.trackShip||DS.shipInvalid)addBtn('mp-show-all-ships','Show all ships',()=>showAllShips({history:'push',stay:true}));
        if(readDatasetLink(location.href).hasDs)addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
      }else if(DS.kind==='ship-only-off'){
        const ship=S.byId[DS.trackShip];
        if(ship&&ship.n)addText(ship.n);
        addBtn('mp-show-all-ships','Show all ships',()=>showAllShips({history:'push',stay:true}));
      }else if(DS.loading){
        addText('Loading dataset filters');
      }else if(DS.failed){
        addText('Dataset filters unavailable.');
        addBtn('mp-ds-retry','Retry',()=>{DS.failed=false;DS.loadP=null;openDatasets({retry:true})});
        addBtn('mp-ds-clear','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
      }
      if(DS.yearHold||DS.yearBad)addText('The year in this link is not available on the Ship map. Choose a year to see cruise tracks.');
      if(datasetActive()&&DS.index&&!DS.blocked){
        const stats=scopeStats();
        const pending=datasetScopePending();
        if(pending&&pending.kind!=='partial'){
          if(pending.kind!=='hold')addText(pending.text);
          if(pending.kind==='ties')addBtn('mp-jas-ties-retry','Retry',()=>retryJasTies());
        }else if(!stats.tracks){
          if(pending)addText(pending.text);
          else{
            addText('No cruise tracks match these filters.');
            addBtn('mp-ds-clear-empty','Clear datasets',()=>clearDatasets({history:'push',stay:true}));
          }
        }else{
          let line=stats.cruises.toLocaleString('en-US')+(stats.cruises===1?' cruise matches':' cruises match');
          if(stats.tracks!==stats.cruises)line+=', '+stats.tracks.toLocaleString('en-US')+' track records';
          addText(line);
          if(pending)addText(pending.text);
        }
        if(stats.uncovered)addText('Some tracks have no verified dataset index entry. '+stats.uncovered.toLocaleString('en-US'));
        addText(JASADCP_NOTE);
        addText('A match means the cruise has public data of this kind. It does not show where along the track an instrument was used.');
        if(S.ais||S.showShips)addText('AIS lines and ship positions are not filtered.');
        if(!S.tracks){
          addText('Cruise tracks are hidden');
        }
      }else if(DS.trackShip&&!DS.blocked&&!datasetActive()){
        if(!S.tracks)addText('Cruise tracks are hidden');
      }
      if(DS.chooser&&DS.loading){}
    }
    if(DS.chooser&&DS.api&&panel){
      const active=document.activeElement;
      const focusId=active&&panel.contains(active)?active.id:'';
      const more=panel.querySelector('details');
      const moreOpen=!!(more&&more.open);
      const body=panel.querySelector('.mp-dataset-body');
      const scroll=body?body.scrollTop:panel.scrollTop;
      const layers=$('mp-layers');
      const layersScroll=layers?layers.scrollTop:0;
      DS.api.renderChooser(panel,{draft:DS.draft||{archive:DS.archive.slice(),device:DS.device.slice()},counts:facetCounts(),previewText:previewText(),clearable:datasetActive()||!!DS.blocked}, {
        onChange:()=>applySelection(),
        onClose:()=>closeChooser(true),
        onClear:()=>clearDatasets({history:'push',stay:true})
      });
      if(moreOpen){const next=panel.querySelector('details');if(next)next.open=true}
      fitDatasetPanel();
      const nextBody=panel.querySelector('.mp-dataset-body');
      if(nextBody)nextBody.scrollTop=scroll;
      else panel.scrollTop=scroll;
      if(layers)layers.scrollTop=layersScroll;
      if(focusId){const again=document.getElementById(focusId);if(again)again.focus()}
    }else fitDatasetPanel();
    fitFrame();
  }
  function fitDatasetPanel(){
    const panel=$('mp-dataset-panel');
    if(!panel)return;
    if(panel.hidden||!DS.chooser){
      panel.style.maxHeight='';
      panel.style.left='';
      panel.style.bottom='';
      panel.style.width='';
      return;
    }
    const layers=$('mp-layers');
    const corner=$('mp-corner');
    const wrap=$('mp-wrap');
    const anchor=layers&&layers.getClientRects().length?layers:(corner||wrap);
    if(!anchor)return;
    const ar=anchor.getBoundingClientRect();
    const width=Math.max(160,Math.min(Math.round(ar.width)||240,window.innerWidth-16));
    const left=Math.max(8,Math.min(Math.round(ar.left),window.innerWidth-width-8));
    const year=$('map-year');
    const yearBox=year&&year.getClientRects().length?year.getBoundingClientRect():null;
    const bar=corner&&corner.querySelector('.mp-corner-bar');
    const barBox=bar&&bar.getClientRects().length?bar.getBoundingClientRect():null;
    const wrapBox=wrap&&wrap.getClientRects().length?wrap.getBoundingClientRect():null;
    let topLimit=Math.max(8,wrapBox?Math.ceil(wrapBox.top)+6:8);
    let bottomLimit=Math.min(window.innerHeight-8,barBox?Math.floor(barBox.top)-6:window.innerHeight-8);
    if(yearBox&&yearBox.left<left+width&&yearBox.right>left&&yearBox.bottom>topLimit&&yearBox.top<bottomLimit){
      if(yearBox.top<=topLimit+24)topLimit=Math.max(topLimit,Math.ceil(yearBox.bottom)+8);
      else bottomLimit=Math.min(bottomLimit,Math.floor(yearBox.top)-6);
    }
    const avail=Math.max(72,bottomLimit-topLimit);
    panel.style.left=left+'px';
    panel.style.width=width+'px';
    panel.style.bottom=Math.max(8,window.innerHeight-bottomLimit)+'px';
    panel.style.maxHeight=Math.min(avail,352)+'px';
  }
  function revealDatasetPanel(){
    fitDatasetPanel();
  }
  function scopeStats(sel){
    const recs=boxScopeRecs();
    let tracks=0,uncovered=0,jas=0;
    const cruises=new Set();
    recs.forEach(rec=>{
      if(!inFleet(rec.v))return;
      if(DS.trackShip&&rec.v!==DS.trackShip)return;
      if(String(rec.src||'')==='jasadcp')jas++;
      else if(selectionActive(sel)&&DS.api&&DS.index){
        const mask=DS.api.lookupMask(DS.index,rec.v,rec.id,HATTERAS);
        if(mask==null)uncovered++;
      }
      if(recMatch(rec,sel)){tracks++;cruises.add(datasetCruiseKey(rec))}
    });
    return {tracks:tracks,cruises:cruises.size,uncovered:uncovered,jas:jas};
  }
  function boxScanPending(){
    return !!(S.box&&(!S.boxResult||S.boxResult.counting||!S.boxResult.ready));
  }
  function datasetScopePending(){
    if(DS.yearHold||DS.yearBad)return {kind:'hold',text:'The year in this link is not available on the Ship map. Choose a year to see cruise tracks.'};
    const ysrc=S.sources.year||{};
    const st=ysrc.state||'idle';
    if(st==='loading'||st==='idle'){
      const label=S.allYears?'all years':(S.year||'');
      return {kind:'loading',text:'Loading '+(label?label+' ':'')+'cruise tracks...'};
    }
    if(st==='failed'){
      return {kind:'failed',text:S.allYears?'Cruise tracks unavailable. Retry.':((S.year||'This year')+' tracks unavailable. Retry.')};
    }
    if(boxScanPending())return {kind:'scan',text:'Checking tracks in this area'};
    if(jasTiesIncomplete())return {kind:'ties',text:'JASADCP tie data unavailable.'};
    if(st==='partial'){
      const miss=(ysrc.missingYears||[]).filter(Boolean).join(', ');
      return {kind:'partial',text:(miss||'Some years')+' unavailable.'};
    }
    return null;
  }
  function previewText(){
    if(DS.loading)return 'Loading dataset filters';
    const pending=datasetScopePending();
    if(pending&&pending.kind!=='partial')return pending.text;
    const stats=scopeStats(DS.chooser&&DS.draft?DS.draft:null);
    if(!stats.tracks)return pending?pending.text:'No cruise tracks match these filters.';
    let line=stats.cruises.toLocaleString('en-US')+(stats.cruises===1?' cruise matches':' cruises match');
    if(stats.tracks!==stats.cruises)line+=', '+stats.tracks.toLocaleString('en-US')+' track records';
    if(pending)line+='. '+pending.text;
    return line;
  }
  function facetCounts(){
    const draft=DS.draft||{archive:DS.archive,device:DS.device};
    const archive=Object.create(null),device=Object.create(null);
    DS_ARCH_ORDER.forEach(id=>archive[id]=0);
    DS_DEV_ORDER.forEach(id=>device[id]=0);
    if(!DS.api||!DS.index)return {archive:archive,device:device};
    if(!hasJasTieData()&&scopeHasJasadcp())return null;
    const recs=boxScopeRecs();
    const seenA=Object.create(null),seenD=Object.create(null);
    recs.forEach(rec=>{
      if(!recScope(rec))return;
      const jas=String(rec.src||'')==='jasadcp';
      const mask=jas?null:DS.api.lookupMask(DS.index,rec.v,rec.id,HATTERAS);
      if(!jas&&(mask==null||mask===0))return;
      const key=datasetCruiseKey(rec);
      DS_ARCH_ORDER.forEach(id=>{
        const hit=jas?jasadcpMatches(rec,[id],draft.device):DS.api.cruiseMatchesMask(mask,[id],draft.device);
        if(!hit)return;
        if(!seenA[id])seenA[id]=new Set();
        if(seenA[id].has(key))return;
        seenA[id].add(key);archive[id]++;
      });
      DS_DEV_ORDER.forEach(id=>{
        if(id==='xbt')return;
        const hit=jas?jasadcpMatches(rec,draft.archive,[id]):DS.api.cruiseMatchesMask(mask,draft.archive,[id]);
        if(!hit)return;
        if(!seenD[id])seenD[id]=new Set();
        if(seenD[id].has(key))return;
        seenD[id].add(key);device[id]++;
      });
    });
    return {archive:archive,device:device};
  }
  function hideRestrictedTracks(){
    if(!tracksWithheld()&&!DS.yearHold&&!DS.yearBad)return false;
    putCruise(emptyFC());
    put('tracks',emptyFC());
    applyChunkFleet();
    return true;
  }
  function applyDatasetViews(){
    DS.selRev=(DS.selRev||0)+1;
    applyChunkFleet();
    if(S.cruiseAll)S.tracksFC=filterCruise(S.allYears?'all':S.year);
    if(S.box){cancelBoxScan();S.boxHits=null;S.boxLive=false;kickBoxScan()}
    publishTracks();
    paintDatasetUi();
  }
  function moduleHref(){
    const node=$('mp-ds-asset');
    let ver='';
    try{
      const doc=JSON.parse(node&&node.textContent||'{}');
      const href=doc&&typeof doc.href==='string'?doc.href:'';
      const hit=/^assets\/map_dataset_filters\.js\?v=([0-9a-f]{10})$/.exec(href);
      if(hit)ver=hit[1];
    }catch(err){}
    return './map_dataset_filters.js'+(ver?'?v='+ver:'');
  }
  function loadDatasetApi(){
    if(DS.api)return Promise.resolve(DS.api);
    return import(moduleHref()).then(mod=>{DS.api=mod;return mod});
  }
  function loadFleetIndex(){
    if(DS.index)return Promise.resolve(DS.index);
    if(DS.loadP)return DS.loadP;
    DS.loading=true;DS.failed=false;
    paintDatasetUi();
    const gen=DS.openGen;
    DS.loadP=loadDatasetApi().then(api=>fetch(DS_FILE,{credentials:'same-origin'}).then(res=>api.readFleetResponse(res))).then(parsed=>{
      if(gen!==DS.openGen){DS.index=parsed;DS.loading=false;return parsed}
      DS.index=parsed;DS.loading=false;DS.failed=false;
      return parsed;
    }).catch(err=>{
      DS.loadP=null;DS.loading=false;DS.index=null;
      DS.failed=(gen===DS.openGen);
      paintDatasetUi();
      throw err;
    });
    return DS.loadP;
  }
  function yearReadyForOpen(info){
    if(info.yearKind==='num'&&yearUnknown(info))return false;
    if(info.yearKind==='num'&&S.years&&S.years.length&&S.years.indexOf(info.yearVal)<0)return false;
    if(S.sources.index&&S.sources.index.state==='failed'&&info.yearKind==='num')return false;
    return true;
  }
  function openDatasets(opt){
    opt=opt||{};
    if(!fleetSwitchOn())return;
    if(DS.shipInvalid||DS.shipUnknown)return;
    const info=readDatasetLink(location.href);
    if(info.activity||DS.kind==='activity'||DS.kind==='old-ds'||DS.kind==='old-both'||DS.kind==='old-ship')return;
    if(!yearReadyForOpen(info)){
      DS.pendingOpen=true;
      DS.loading=true;
      paintDatasetUi();
      return;
    }
    DS.pendingOpen=false;
    const gen=++DS.openGen;
    const launch=$('mp-datasets');
    if(launch)launch.setAttribute('aria-expanded','true');
    DS.chooser=true;
    DS.draft={archive:DS.archive.slice(),device:DS.device.slice()};
    loadFleetIndex().then(()=>{
      if(gen!==DS.openGen)return;
      if(info.hasDs&&!info.dsBad&&!DS.appliedFromLink){
        DS.archive=info.archive.slice();
        DS.device=info.device.slice();
        DS.appliedFromLink=true;
        DS.blocked=false;DS.kind='';
        applyDatasetViews();
      }else{
        paintDatasetUi();
        applyDatasetViews();
      }
      const panel=$('mp-dataset-panel');
      if(panel){panel.hidden=false;revealDatasetPanel();const first=panel.querySelector('input,button');if(first)first.focus();revealDatasetPanel()}
    }).catch(()=>{
      if(gen!==DS.openGen)return;
      paintDatasetUi();
    });
  }
  function closeChooser(focusLaunch){
    DS.openGen++;
    DS.chooser=false;DS.draft=null;
    const panel=$('mp-dataset-panel');
    if(panel)panel.hidden=true;
    const launch=$('mp-datasets');
    if(launch)launch.setAttribute('aria-expanded','false');
    paintDatasetUi();
    if(focusLaunch&&launch&&!launch.hidden)launch.focus();
  }
  function applySelection(){
    const panel=$('mp-dataset-panel');
    const draft=DS.api&&panel?DS.api.readDraft(panel):(DS.draft||{archive:[],device:[]});
    const same=draft.archive.join(',')===DS.archive.join(',')&&draft.device.join(',')===DS.device.join(',');
    const wasBlocked=DS.blocked;
    DS.archive=draft.archive.slice();
    DS.device=draft.device.slice();
    DS.draft={archive:DS.archive.slice(),device:DS.device.slice()};
    DS.blocked=false;DS.kind='';
    applyDatasetViews();
    if(!same||wasBlocked)commitQuery({history:'replace',writeDs:true});
  }
  function removeDatasetCode(group,code){
    if(group==='archive')DS.archive=DS.archive.filter(x=>x!==code);
    else DS.device=DS.device.filter(x=>x!==code);
    applyDatasetViews();
    commitQuery({history:'push',writeDs:true});
  }
  function afterRestrictionChange(){
    DS.appliedFromLink=false;
    DS.pendingOpen=false;
    DS.openGen++;
    applyLinkState({fromHistory:false});
    applyDatasetViews();
    syncYear();
  }
  function clearDatasets(opt){
    opt=opt||{};
    DS.archive=[];DS.device=[];
    DS.chooser=false;DS.draft=null;
    DS.failed=false;
    if(opt.stay)DS.stay=true;
    commitQuery({history:opt.history||'push',clearDs:true,stay:!!opt.stay});
    afterRestrictionChange();
  }
  function showAllShips(opt){
    opt=opt||{};
    DS.trackShip='';DS.shipInvalid=false;DS.shipUnknown=false;
    if(opt.stay)DS.stay=true;
    commitQuery({history:opt.history||'push',clearShip:true,stay:!!opt.stay});
    afterRestrictionChange();
  }
  function applyLinkState(opt){
    opt=opt||{};
    const info=readDatasetLink(location.href);
    DS.raw=info.search;
    DS.stay=stayMarked()||DS.stay;
    const ship=resolveShip(info);
    DS.shipUnknown=ship.kind==='unknown';
    DS.shipInvalid=ship.kind==='invalid';
    DS.trackShip=ship.kind==='valid'?ship.id:'';
    const old=classicNeededNow(info);
    const restricted=info.hasDs||info.hasShip||info.activity;
    const yearRejected=info.yearKind==='bad'||info.yearKind==='repeat';
    if(yearRejected&&(restricted||DS.yearBad||DS.stay||stayMarked()))DS.yearBad=true;
    else if(!yearRejected)DS.yearBad=false;
    DS.yearHold=false;
    if(info.activity){
      DS.blocked=true;DS.kind='activity';DS.archive=[];DS.device=[];
      DS.trackShip=ship.kind==='valid'?ship.id:DS.trackShip;
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(DS.shipUnknown){
      DS.blocked=true;DS.kind='';
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(DS.shipInvalid){
      DS.blocked=true;DS.kind='ship-invalid';
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(info.hasDs&&old){
      DS.blocked=true;DS.kind=info.hasShip?'old-both':'old-ds';
      DS.archive=[];DS.device=[];
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(ship.kind==='valid'&&!info.hasDs&&old){
      DS.blocked=true;DS.kind='old-ship';
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(old&&!restricted&&!DS.stay&&!stayMarked()){
      return {redirect:true};
    }
    if(old&&!restricted&&(DS.stay||stayMarked())){
      DS.blocked=false;DS.kind='';
      if(info.yearKind==='classic'||(info.yearKind==='num'&&S.years&&S.years.length&&S.years.indexOf(info.yearVal)<0))DS.yearHold=true;
      paintDatasetUi();
      if(DS.yearHold)hideRestrictedTracks();
      return {redirect:false};
    }
    if(!fleetSwitchOn()&&(info.hasDs||info.hasShip)){
      DS.blocked=true;
      DS.kind=info.hasDs?'switch-off':(old?'old-ship':'ship-only-off');
      if(info.hasDs)DS.kind=old&&info.hasShip?'old-both':(old?'old-ds':'switch-off');
      if(!info.hasDs&&ship.kind==='valid'&&old)DS.kind='old-ship';
      if(!info.hasDs&&ship.kind==='valid'&&!old)DS.kind='ship-only-off';
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(info.dsBad){
      DS.blocked=true;DS.kind='bad-ds';DS.archive=[];DS.device=[];
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(info.hasDs&&fleetSwitchOn()&&!DS.index){
      DS.blocked=true;DS.kind='need-open';
      DS.archive=info.archive.slice();DS.device=info.device.slice();
      paintDatasetUi();hideRestrictedTracks();
      return {redirect:false};
    }
    if(info.hasDs&&fleetSwitchOn()&&DS.index){
      DS.blocked=false;DS.kind='';
      DS.archive=info.archive.slice();DS.device=info.device.slice();
    }else if(!info.hasDs){
      DS.archive=[];DS.device=[];DS.blocked=false;DS.kind='';
    }
    if(DS.yearBad){DS.blocked=true;hideRestrictedTracks()}
    paintDatasetUi();
    return {redirect:false};
  }
  function maybeConsumeOpen(){
    if(!DS.pendingOpen)return;
    const info=readDatasetLink(location.href);
    if(!yearReadyForOpen(info)){
      if(info.yearKind==='num'&&S.years&&S.years.length&&S.years.indexOf(info.yearVal)<0){
        DS.pendingOpen=false;DS.loading=false;DS.openGen++;
        applyLinkState();
      }
      return;
    }
    DS.pendingOpen=false;
    openDatasets();
  }
  function bindDatasets(){
    const launch=$('mp-datasets');
    if(launch){
      launch.hidden=!fleetSwitchOn();
      launch.addEventListener('click',()=>{
        if(DS.chooser)closeChooser(true);
        else{
          if(window.matchMedia(NARROW).matches)applyLayers(true,false);
          openDatasets();
        }
      });
    }
    const panel=$('mp-dataset-panel');
    if(panel&&!panel.dataset.wheelBound){
      panel.dataset.wheelBound='1';
      panel.addEventListener('wheel',ev=>{ev.stopPropagation()},{passive:true});
    }
    paintDatasetUi();
  }
  function datasetCsvBlocked(){
    if(!(datasetActive()||DS.trackShip||DS.shipInvalid||DS.blocked))return false;
    if(tracksWithheld()||DS.failed||DS.loading||jasTiesIncomplete())return true;
    const rows=candidateRecs();
    if(!rows.length)return true;
    const ysrc=S.sources.year;
    if(ysrc&&(ysrc.state==='partial'||ysrc.state==='failed'||ysrc.state==='loading'))return true;
    return false;
  }


  /* ---------- share links ---------- */
  const FLAG_ON=new Set(['on','1','yes','true','show']);
  const FLAG_OFF=new Set(['off','0','no','false','hide']);
  const CLASSIC_KEYS=new Set(['ais','ais_vessel','aisg','bbox','y0','y1','t0','t1','tplay','tspd','layers','pc','cruise','cplay','cspd','pi','lon','lat','z']);
  function flag(raw){
    const s=String(raw==null?'':raw).trim().toLowerCase();
    if(FLAG_ON.has(s))return 1;
    if(FLAG_OFF.has(s))return 0;
    return null;
  }
  function needsClassic(q){
    for(const k of q.keys()){if(CLASSIC_KEYS.has(String(k).toLowerCase()))return true}
    const y=q.get('year');
    if(y!=null&&/^(\*|any)$/i.test(String(y).trim()))return true;
    const h=String(location.hash||'');
    return h==='#cm-year'||h==='#cm-ship';
  }
  function readShare(q){
    let tracks=null,plat=null,ships=null,home=null;
    const layer=String(q.get('layer')||'').trim().toLowerCase();
    const tr=flag(q.get('tracks'));
    if(tr===0)tracks=false;
    else if(tr===1||layer==='tracks')tracks=true;
    const un=flag(q.get('uncrewed'));
    if(layer==='uncrewed'||un===1)plat=true;
    if(un===0)plat=false;
    const ps=flag(q.get('positions'));
    if(ps===0)ships=false;
    else if(ps===1||layer==='positions')ships=true;
    const hm=flag(q.get('home'));
    if(hm===0)home=false;
    else if(hm===1||layer==='home')home=true;
    const yearRaw=q.get('year');
    let year='',allYears=false;
    if(yearRaw!=null&&/^all$/i.test(String(yearRaw).trim()))allYears=true;
    else if(yearRaw!=null&&/^\d{4}$/.test(String(yearRaw).trim())){
      const n=+String(yearRaw).trim();
      if(n>=1900&&n<=2200)year=String(yearRaw).trim();
    }
    const shipRaw=q.get('ship'),vesselRaw=q.get('vessel');
    let ship='';
    if(shipRaw!=null&&VID.test(String(shipRaw).trim()))ship=canonicalShipId(String(shipRaw).trim());
    else if(vesselRaw!=null&&VID.test(String(vesselRaw).trim()))ship=canonicalShipId(String(vesselRaw).trim());
    return {tracks,plat,ships,home,year,ship,allYears};
  }
  /* ---------- frame, disclosures, boot ---------- */
  /* Layers stays on the map on a wide screen and starts with the list open.
     The phone breakpoint (NARROW) starts with the panel hidden. The Layers
     button opens and closes it there. The caret is hidden at that width,
     because a second control would only put the header back on the map.
     Wide screens keep the caret, which folds the list and leaves the header.
     The legend starts shut. Opening the legend minimizes Layers. Opening
     Layers shuts the legend.
     mp-min-open shows a panel body. On a phone, CSS hides Layers until that
     class is set. mp-shut hides the legend entirely. */
  function applyLayers(open,moveFocus){
    const root=$('mp-layers');
    const btn=$('mp-layers-toggle');
    const min=$('mp-layers-min');
    if(!root||!btn)return;
    open=!!open;
    const narrow=window.matchMedia(NARROW).matches;
    root.classList.add('mp-min-live');
    root.classList.remove('mp-shut');
    root.classList.toggle('mp-min-open',open);
    btn.setAttribute('aria-expanded',open?'true':'false');
    if(!btn.getAttribute('aria-controls'))btn.setAttribute('aria-controls','mp-layers-body');
    setMin(min,open,'layers panel');
    if(open)applyLegend(false,false);
    if(open)revealDatasetPanel();
    if(!moveFocus)return;
    /* On a phone the caret is not shown, so the Layers button keeps focus. */
    if(narrow){btn.focus();return}
    const el=open?(min||btn):btn;
    if(el)el.focus();
  }
  function applyLegend(open,moveFocus){
    const root=$('mp-legend'),btn=$('mp-legend-toggle'),min=$('mp-legend-min');
    if(!root||!btn)return;
    open=!!open;
    btn.setAttribute('aria-expanded',open?'true':'false');
    root.classList.toggle('mp-shut',!open);
    root.classList.toggle('mp-min-open',open);
    setMin(min,open,'legend panel');
    if(open)applyLayers(false,false);
    if(!moveFocus)return;
    const el=open?min:btn;
    if(el)el.focus();
  }
  /* The legend button shows or hides the pop-out. The caret only folds the body. */
  function applyLegendBody(open){
    const root=$('mp-legend'),btn=$('mp-legend-toggle'),min=$('mp-legend-min');
    if(!root||!min||root.classList.contains('mp-shut'))return;
    root.classList.toggle('mp-min-open',!!open);
    if(btn)btn.setAttribute('aria-expanded','true');
    setMin(min,!!open,'legend panel');
    if(open)applyLayers(false,false);
  }
  /* Map tools stay a vertical stack on a wide screen. On a phone they start behind one button. */
  function applyTools(open){
    const root=$('mp-tools'),btn=$('mp-tools-toggle');
    if(!root||!btn)return;
    const narrow=window.matchMedia(NARROW).matches;
    const show=narrow?!!open:true;
    btn.setAttribute('aria-expanded',show?'true':'false');
    root.classList.toggle('mp-open',narrow&&!!open);
  }
  /* Wide screens start with the Layers list open. Phone widths start with the
     panel hidden. That default is applied once, from boot. A later resize,
     including a phone rotating past 768px, keeps whatever the user left in place.
     Closed still means the header on a wide screen and a hidden panel on a phone. */
  let layersDefaultApplied=false;
  function syncDisclosures(){
    const narrow=window.matchMedia(NARROW).matches;
    if(!layersDefaultApplied){
      applyLayers(!narrow,false);
      layersDefaultApplied=true;
    }
    applyLegend(false,false);
    applyTools(false);
  }
  /* On a laptop, size the title, map, and Daily positions block to the visible viewport so the playback bar
     is on screen and the map canvas fills that frame. On a phone the banner is tall, so the map keeps a
     usable height and Daily positions sits directly under it (scroll to reach it; there is no empty band).
     The ship list below stays on the page. */
  function fitFrame(){
    const frame=$('mp-viewport');
    if(!frame)return;
    if(window.matchMedia(NARROW).matches){
      if(frame.style.height)frame.style.height='';
    }else{
      const docTop=frame.getBoundingClientRect().top+window.scrollY;
      let h=Math.max(420,Math.round(window.innerHeight-docTop));
      const stage=$('mp-stage');
      if(stage&&stage.classList.contains('mp-ds-chooser')){
        const active=$('mp-active');
        const play=$('mp-play');
        const stageTop=stage.getBoundingClientRect().top-frame.getBoundingClientRect().top;
        const need=Math.ceil(stageTop+(active?active.offsetHeight:0)+(play?play.offsetHeight:0)+352);
        h=Math.max(h,need);
      }
      frame.style.height=h+'px';
    }
    if(S.map){try{S.map.resize()}catch(err){}}
    const stage=$('mp-stage');
    if(stage&&stage.classList.contains('mp-ds-chooser'))fitDatasetPanel();
  }
  function syncMapChrome(){syncDisclosures();fitFrame()}
  async function boot(){
    DS.stay=stayMarked();
    const route0=applyLinkState();
    if(route0.redirect){location.replace(classicRedirectTarget());return}
    const q0=new URLSearchParams(location.search);
    S.fleet=readFleet(q0);
    const share=readShare(q0);
    if(share.tracks!=null)S.tracks=share.tracks;
    if(share.plat!=null)S.plat=share.plat;
    if(share.ships!=null)S.showShips=share.ships;
    else{const shipsBox=$('ly-ships');if(shipsBox)S.showShips=!!shipsBox.checked}
    if(share.home!=null)S.showHome=share.home;
    else{const homeBox=$('ly-home');if(homeBox)S.showHome=!!homeBox.checked}
    if(share.home===true&&share.ships==null)S.showShips=true;
    syncShipsUi();
    if(share.allYears)S.urlAll=true;
    else if(share.year){S.year=share.year;S.urlYear=share.year}
    S.shareShip=share.ship;
    if(q0.has('box')){
      const boxed=parseBoxParam(q0.get('box'));
      if(boxed){S.box=boxed;S.boxPendingFit=true;S.boxAnnounce=true;S.panelKind='box'}
      else S.boxBad=true;
    }
    bindBoxForm();
    syncMapChrome();
    const mq=window.matchMedia(NARROW);
    const onMq=()=>syncMapChrome();
    if(mq.addEventListener)mq.addEventListener('change',onMq);else if(mq.addListener)mq.addListener(onMq);
    window.addEventListener('resize',fitFrame);
    window.addEventListener('popstate',onPopState);
    if(window.ResizeObserver){
      const ro=new ResizeObserver(()=>fitFrame());
      const nav=document.querySelector('nav.navbar');
      const note=document.querySelector('body > .alert');
      if(nav)ro.observe(nav);
      if(note)ro.observe(note);
    }
    if(!window.RV||!window.maplibregl){$('mp-summary').textContent='The map library did not load. The ship list below still works.';return}
    buildFleet();
    syncFleetChecks();
    document.querySelectorAll('#mp-legend [data-sym]').forEach(el=>el.replaceChildren(legendSym(el.getAttribute('data-sym'))));
    bindAisYearJump($('mp-ais-year-jump'));
    paintLegendTracks();
    let raw;
    try{const r=await fetch('data/map_prototype.json',{credentials:'same-origin'});if(!r.ok)throw new Error('HTTP '+r.status);raw=await r.json()}
    catch(err){$('mp-summary').textContent='Ship positions could not load (data/map_prototype.json). The ship list below still works.';return}
    const c=cleanRows(raw);if(!c){$('mp-summary').textContent='Ship positions file was not usable.';return}
    S.rows=c.rows;S.meta=c.meta;
    applyLinkState();
    rewriteAliasedShipUrl();
    const q=new URLSearchParams(location.search);
    fitFrame();
    const map=window.RV.bindMap(new maplibregl.Map({container:'map',style:basemapStyle(),center:[-40,25],zoom:window.innerWidth<600?0.6:1.4,renderWorldCopies:false,attributionControl:{compact:false}}));
    S.map=map;
    map.addControl(new maplibregl.NavigationControl({showCompass:true}),'bottom-right');
    map.on('style.load',()=>{
      const my=S.yearGen;
      addLayers();updateLegendCounts();syncShipsUi();fitFrame();
      if(my!==S.yearGen)return;
      const yst=S.sources.year.state;
      if(S.box&&yst!=='loading'&&yst!=='idle')applyCruiseBox({refit:false,panel:false});
      if(S.plat)ensurePlat().catch(()=>{$('mp-layer-status').textContent='Uncrewed platforms could not load.'});
      if(!S.tracksBoot){S.tracksBoot=true;bootTracks()}
    });
    /* A style layer that asks for a sprite we did not add gets a blank image, so the console stays quiet.
       Our own icons are always added before use. */
    map.on('styleimagemissing',e=>{const id=String(e.id||'');if(!id||/^ic-/.test(id))return;try{if(map.hasImage(id))map.updateImage(id,{width:1,height:1,data:new Uint8Array(4)});else map.addImage(id,{width:1,height:1,data:new Uint8Array(4)})}catch(err){}});
    bindMapEvents();bindSearch();bindLayers();bindPlayback();bindDraw();bindYear();bindDatasets();
    $('mp-globe').addEventListener('click',()=>setGlobe(!S.globe));
    $('mp-spin').addEventListener('click',()=>setSpin(!S.spin));
    $('mp-reset').addEventListener('click',()=>{setSpin(false);map.flyTo({center:[-40,25],zoom:window.innerWidth<600?0.6:1.4,duration:reduceMotion?0:600})});
    $('mp-panel-min').addEventListener('click',()=>applyPanelBody($('mp-panel-min').getAttribute('aria-expanded')!=='true'));
    $('mp-panel-x').addEventListener('click',()=>closePanel());
    document.addEventListener('keydown',ev=>{
      if(ev.key!=='Escape'||document.activeElement===$('mp-q'))return;
      if(DS.chooser){ev.preventDefault();closeChooser(true);return}
      const form=$('mp-box-form');
      if(form&&!form.hidden&&form.contains(document.activeElement)){setBoxForm(false);return}
      const legendOpen=$('mp-legend-toggle').getAttribute('aria-expanded')==='true';
      const layersOpen=$('mp-layers-toggle').getAttribute('aria-expanded')==='true';
      if(legendOpen&&$('mp-legend').contains(document.activeElement)){applyLegend(false,true);return}
      if(layersOpen&&$('mp-layers').contains(document.activeElement)){applyLayers(false,true);return}
      if(!$('mp-panel').hidden){closePanel();return}
      if(form&&!form.hidden){setBoxForm(false);return}
      if(legendOpen){applyLegend(false,true);return}
      /* Layers is standing chrome on a wide screen, so Escape folds it only
         while focus is already inside that panel (handled above). */
    });
    /* Both themes use the same Blue Marble style. Theme still restyles the page chrome. */
    document.addEventListener('rv-theme',()=>{const want=STYLE_KEY;if(S.styleUrl!==want){S.styleUrl=want;map.setStyle(basemapStyle(),{diff:false})}});
    S.styleUrl=STYLE_KEY;
    map.once('idle',()=>{loadDaily().catch(()=>{})});
    const sid=canonicalShipId(S.shareShip);
    if(sid&&S.byId[sid])map.once('load',()=>openShip(S.byId[sid].i,{fly:true,keepFocus:true}));
    const dq=q.get('day');
    /* Daily may return before the year index. Do not clamp that day until All years or the explicit year is in effect. */
    if(dq&&DAY.test(dq)){
      const gen=S.navGen;
      map.once('load',()=>{
        const dailyP=loadDaily();
        const wait=(S.urlAll||S.urlYear)?yearBootP:Promise.resolve();
        Promise.all([dailyP,wait]).then(()=>{
          if(gen!==S.navGen||dropSharedDay)return;
          return setDay(dayIndex(dq),{nav:gen});
        }).catch(()=>{});
      });
    }
    window.RV_MAP_PROTOTYPE={S,DS,search,openShip,openCruise,openTrackClick,matchedCopy,linkItems,setDay,exitPlayback,setGlobe,setSpin,closePanel,stepYear,goYear,goAllYears,fitFrame,syncMapChrome,basemapStyle,applyCruiseBox,setCruiseBox,clearCruiseBox,cleanParts,segCrossesBox,trackLead,trackCrossesBox,drawSplit,cut180,cruiseLinks,yearIsAll,parseBoxParam,parseCoord,retrySource,formatDiscovery,forgetYear,widenBox,resetDiscovery,exportCandidates,bearingDeg,courseAt,playWindow,dayIso,dayIndex,normalizeBounds,csvCell,csvLine,chiefName,showBoxPanel,cruiseKey,boxStatusText,fitCruiseBox,polarClipNote,boxEdge,inFleet,readFleet,candidateRecs,fleetCruiseCount,snapshotStale,fmtPlatUtc,openPlat,paintPlatCredit,hidePlatCredit,readDatasetLink,applyLinkState,recMatch,clearDatasets,showAllShips,openDatasets,fleetSwitchOn,classicAddress,HATTERAS_IDS,failYear,paintDatasetUi,previewText,jasTiesForRec,jasadcpMatches,datasetCruiseKey,jasTiesReady,hasJasTieData};/* test hook */
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot);else boot();
})();
