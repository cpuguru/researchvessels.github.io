/* Preview globe: one frame per UTC day for the simplified AIS tracks.
   Data file: data/ais_tracks/daily.json (tools/build_globe_anim.py). This script
   requests that file only. It does not request the per-vessel track files and
   it does not use any other AIS source.
   Needs MapLibre GL JS 5.x (globe projection), same build as the home page.
   The home globe script is not loaded here.
   Security: the JSON is untrusted. It is rebuilt into plain records (validated
   ids, integers, and coordinates). Popups and the legend use RV.h, so names
   are text nodes and the vessel link goes through safeUrl. Map clicks resolve
   to that record by numeric feature id. The credit string is the constant
   "AIS position data" and is never taken from the file. */
(function(){
  'use strict';
  const FILE='data/ais_tracks/daily.json';
  const SOURCE='AIS position data';
  const SCALE=10000;
  const HOLD_MIN=720;
  const TRAIL_MIN=360;
  const TRAIL_STEP=20;
  const VID=/^MV-\d{4}$/;
  const IMO=/^\d{7}$/;
  const HEX=/^#[0-9a-fA-F]{6}$/;
  const DAY=/^\d{4}-\d{2}-\d{2}$/;
  const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const own=(o,k)=>o!=null&&Object.prototype.hasOwnProperty.call(o,k);
  const plain=s=>String(s==null?'':s).replace(/[\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim();

  function parseDay(s){
    if(!DAY.test(s))return null;
    const y=+s.slice(0,4),m=+s.slice(5,7),d=+s.slice(8,10);
    const t=Date.UTC(y,m-1,d),dt=new Date(t);
    if(dt.getUTCFullYear()!==y||dt.getUTCMonth()!==m-1||dt.getUTCDate()!==d)return null;
    return t;
  }
  function daySpan(t0,t1){
    const a=parseDay(t0),b=parseDay(t1);
    if(a==null||b==null||b<a)return null;
    return Math.round((b-a)/86400000)+1;
  }
  function dateLabel(t0,day){
    const base=parseDay(t0);
    if(base==null||!Number.isInteger(day))return '';
    const dt=new Date(base+day*86400000);
    return dt.getUTCDate()+' '+MONTHS[dt.getUTCMonth()]+' '+dt.getUTCFullYear();
  }
  function utcMinute(t0,iso){
    if(!ISO.test(iso))return null;
    const base=parseDay(t0);
    if(base==null)return null;
    const y=+iso.slice(0,4),m=+iso.slice(5,7),d=+iso.slice(8,10),hh=+iso.slice(11,13),mm=+iso.slice(14,16);
    if(hh>23||mm>59)return null;
    return Math.round((Date.UTC(y,m-1,d,hh,mm)-base)/60000);
  }

  /* Untrusted daily file. Returns null when the header cannot be used. */
  function parse(raw){
    if(!raw||typeof raw!=='object')return null;
    if(raw.schema!==1||raw.scale!==SCALE||raw.hold_min!==HOLD_MIN)return null;
    const t0=String(raw.t0||''),t1=String(raw.t1||'');
    const days=daySpan(t0,t1);
    if(days==null||raw.days!==days||raw.frames!==days||days<1||days>10000)return null;
    const list=Array.isArray(raw.v)?raw.v.slice(0,100):[];
    const vessels=[],byId=Object.create(null);
    const maxMin=days*1440+1440;
    for(const row of list){
      if(!row||typeof row!=='object')continue;
      const id=String(row.id||'');
      const imo=String(row.imo||'');
      if(!VID.test(id)||!IMO.test(imo)||own(byId,id))continue;
      const name=plain(row.name).slice(0,120)||id;
      const color=HEX.test(String(row.c||''))?String(row.c).toLowerCase():'#ffd400';
      const segs=[];
      const src=Array.isArray(row.s)?row.s:[];
      for(const seg of src){
        if(segs.length>=20000)break;
        if(!Array.isArray(seg)||seg.length<5||((seg.length-3)%2)!==0)continue;
        const k=seg[0],a=seg[1],b=seg[2];
        if((k!==1&&k!==2&&k!==3)||!Number.isInteger(a)||!Number.isInteger(b)||a<0||b<=a||b>maxMin)continue;
        const pts=[];
        let bad=false;
        for(let i=3;i<seg.length;i+=2){
          if(pts.length>=64){bad=true;break}
          const lon=seg[i],lat=seg[i+1];
          if(!Number.isInteger(lon)||!Number.isInteger(lat)||Math.abs(lon)>180*SCALE||Math.abs(lat)>90*SCALE){bad=true;break}
          const p=[lon/SCALE,lat/SCALE];
          if(pts.length&&pts[pts.length-1][0]===p[0]&&pts[pts.length-1][1]===p[1])continue;
          if(pts.length&&Math.abs(p[0]-pts[pts.length-1][0])>180){bad=true;break}
          pts.push(p);
        }
        if(bad||!pts.length)continue;
        if(k===1&&pts.length<2)continue;
        segs.push({k,t0:a,t1:b,pts});
      }
      segs.sort((x,y)=>x.t0-y.t0||x.t1-y.t1);
      if(!segs.length)continue;
      const rec={id,imo,name,color,segs};
      vessels.push(rec);
      byId[id]=rec;
    }
    if(!vessels.length)return null;
    let still=Number.isInteger(raw.still)?raw.still:0;
    if(still<0||still>=days)still=0;
    return {t0,t1,days,still,vessels,byId};
  }

  function degDist(a,b){
    const mid=(a[1]+b[1])*Math.PI/360;
    const dx=(b[0]-a[0])*Math.cos(mid);
    const dy=b[1]-a[1];
    return Math.hypot(dx,dy);
  }
  function kmAdj(a,b){
    let dlon=b[0]-a[0];
    if(dlon>180)dlon-=360;else if(dlon<-180)dlon+=360;
    const mid=(a[1]+b[1])*Math.PI/360;
    const dx=dlon*Math.cos(mid)*111.32;
    const dy=(b[1]-a[1])*110.57;
    return Math.hypot(dx,dy);
  }
  function along(seg,minute){
    const pts=seg.pts;
    if(!pts.length)return null;
    if(pts.length===1||seg.t1<=seg.t0)return pts[0];
    let u=(minute-seg.t0)/(seg.t1-seg.t0);
    if(u<=0)return pts[0];
    if(u>=1)return pts[pts.length-1];
    const acc=new Array(pts.length);
    acc[0]=0;
    for(let i=1;i<pts.length;i++)acc[i]=acc[i-1]+degDist(pts[i-1],pts[i]);
    const total=acc[pts.length-1];
    if(!(total>0))return pts[0];
    const target=total*u;
    for(let i=1;i<pts.length;i++){
      if(acc[i]>=target-1e-12){
        const span=acc[i]-acc[i-1];
        const f=span>0?(target-acc[i-1])/span:0;
        return [pts[i-1][0]+(pts[i][0]-pts[i-1][0])*f,pts[i-1][1]+(pts[i][1]-pts[i-1][1])*f];
      }
    }
    return pts[pts.length-1];
  }
  function locate(segs,minute){
    let lo=0,hi=segs.length-1,idx=-1;
    while(lo<=hi){
      const mid=(lo+hi)>>1;
      if(segs[mid].t0<=minute){idx=mid;lo=mid+1}else hi=mid-1;
    }
    return idx;
  }
  /* Latest feature that contains this minute, else the end of the previous
     feature for up to 12 hours when the gap is at least that long. */
  function positionAtSegs(segs,minute){
    if(!segs||!segs.length||typeof minute!=='number'||!isFinite(minute))return null;
    const idx=locate(segs,minute);
    if(idx<0)return null;
    const s=segs[idx];
    if(minute<=s.t1)return along(s,minute);
    const next=segs[idx+1];
    let limit=s.t1+HOLD_MIN;
    if(next)limit=Math.min(limit,next.t0);
    if(minute<limit)return s.pts[s.pts.length-1];
    return null;
  }
  function positionAt(model,id,minute){
    if(!model||!model.byId||!own(model.byId,id))return null;
    return positionAtSegs(model.byId[id].segs,minute);
  }
  function countAt(model,minute){
    if(!model)return 0;
    let n=0;
    for(const v of model.vessels)if(positionAt(model,v.id,minute))n++;
    return n;
  }
  function trailParts(model,id,minute){
    const segs=model&&model.byId&&own(model.byId,id)?model.byId[id].segs:null;
    const cur=positionAtSegs(segs,minute);
    if(!cur)return [];
    const samples=[cur];
    const maxKm=100*(TRAIL_STEP/60);
    for(let age=TRAIL_STEP;age<=TRAIL_MIN;age+=TRAIL_STEP){
      const q=positionAtSegs(segs,minute-age);
      if(!q)break;
      if(kmAdj(samples[samples.length-1],q)>maxKm)break;
      samples.push(q);
    }
    let far=false;
    for(let i=1;i<samples.length;i++)if(kmAdj(samples[0],samples[i])>2){far=true;break}
    if(!far)return [];
    samples.reverse();
    const pieces=[];
    let part=[samples[0]];
    for(let i=1;i<samples.length;i++){
      const b=samples[i];
      if(Math.abs(b[0]-part[part.length-1][0])>180){
        if(part.length>=2)pieces.push(part);
        part=[b];
      }else part.push(b);
    }
    if(part.length>=2)pieces.push(part);
    const out=[];
    for(const pts of pieces){
      if(pts.length<4){out.push({pts,o:0.75});continue}
      const c1=Math.max(1,Math.floor(pts.length/3));
      const c2=Math.max(c1+1,Math.floor(2*pts.length/3));
      const cuts=[[0,c1],[c1,c2],[c2,pts.length-1]];
      const opac=[0.18,0.42,0.8];
      for(let i=0;i<3;i++){
        const sl=pts.slice(cuts[i][0],cuts[i][1]+1);
        if(sl.length>=2)out.push({pts:sl,o:opac[i]});
      }
    }
    return out;
  }

  function popupNode(model,id,when){
    if(!window.RV||!model||!own(model.byId,id))return null;
    const v=model.byId[id];
    const h=RV.h;
    return h('div',{class:'rv-globe-pop'},
      h('a',{href:RV.vesselHref(v.id)},v.name),
      when?h('br'):null,
      when?h('span',{},when):null,
      h('br'),
      h('span',{class:'text-body-secondary'},SOURCE));
  }

  function webglOK(){
    try{if(!window.WebGLRenderingContext)return false;const c=document.createElement('canvas');return !!(c.getContext('webgl2')||c.getContext('webgl'))}catch(e){return false}
  }
  function fitZoom(el){
    const w=el.clientWidth||600,hgt=el.clientHeight||480,d=0.8*Math.min(w,hgt);
    return Math.max(0,Math.log2(d/163));
  }

  /* Local z0-4 GEBCO shaded relief, same approach as the home globe. */
  const GEBCO_TILES='gebcolocal://{z}/{x}/{y}.jpg';
  const GEBCO_ATTR='Bathymetry: <a href="https://www.gebco.net/" target="_blank" rel="noopener">GEBCO_2026 Grid, GEBCO Compilation Group (2026)</a>';
  const GEBCO_PATH=/^gebcolocal:\/\/(\d+)\/(\d+)\/(\d+)\.jpg(?:[?#].*)?$/;
  const GEBCO_ORIGIN=20037508.342789244;
  const isJpeg=buf=>{const u=new Uint8Array(buf||[]);return u.length>1000&&u[0]===0xff&&u[1]===0xd8};
  const bboxEnc=(z,x,y)=>{const n=1<<z,s=2*GEBCO_ORIGIN/n,minx=-GEBCO_ORIGIN+x*s,maxx=-GEBCO_ORIGIN+(x+1)*s,maxy=GEBCO_ORIGIN-y*s,miny=GEBCO_ORIGIN-(y+1)*s;
    const f=v=>Math.abs(v)<1e-8?'0':String(v);return [minx,miny,maxx,maxy].map(f).join('%2C')};
  function registerGebcoProtocol(){
    if(!window.maplibregl||!maplibregl.addProtocol||registerGebcoProtocol.done)return;
    maplibregl.addProtocol('gebcolocal',(params,abort)=>{
      const m=GEBCO_PATH.exec(params&&params.url||'');
      if(!m)return Promise.reject(new Error('Bad GEBCO tile URL'));
      const z=+m[1],x=+m[2],y=+m[3],sig=abort&&abort.signal;
      const load=url=>fetch(url,{signal:sig}).then(r=>{if(!r.ok)throw new Error('tile '+r.status);return r.arrayBuffer()});
      const local='assets/gebco/'+z+'/'+x+'/'+y+'.jpg';
      const wms='https://wms.gebco.net/mapserv?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=GEBCO_LATEST&STYLES=&CRS=EPSG:3857&BBOX='+bboxEnc(z,x,y)+'&WIDTH=256&HEIGHT=256&FORMAT=image/jpeg&RV=20261119';
      const hosted=location.protocol==='http:'||location.protocol==='https:';
      return (hosted?load(local):Promise.reject()).catch(()=>load(wms)).then(data=>{if(!isJpeg(data))throw new Error('GEBCO tile was not a JPEG');return {data}});
    });
    registerGebcoProtocol.done=true;
  }
  function addBathymetry(map){
    if(!map.addSource||map.getSource&&map.getSource('gebco'))return;
    registerGebcoProtocol();
    map.addSource('gebco',{type:'raster',tiles:[GEBCO_TILES],tileSize:256,minzoom:0,maxzoom:4,attribution:GEBCO_ATTR});
    const before=map.getLayer&&map.getLayer('water')?'water':undefined;
    map.addLayer({id:'gebco',type:'raster',source:'gebco',paint:{'raster-saturation':-0.35,'raster-contrast':-0.2,'raster-brightness-min':0.22,'raster-fade-duration':0}},before);
    if(map.getLayer('water')&&map.setPaintProperty){map.setPaintProperty('water','fill-color','#ffffff');map.setPaintProperty('water','fill-opacity',0.18)}
  }

  const sortName=n=>n.replace(/^(?:NOAA Ship|R\/V|RV|EV|SSV|USCGC|NOAAS)\s+/i,'');

  function mount(root){
    const globeEl=root.querySelector('#anim-globe');
    const statusEl=root.querySelector('#anim-status');
    const dateEl=root.querySelector('#anim-date');
    const captionEl=root.querySelector('#anim-caption');
    const legendEl=root.querySelector('#anim-legend');
    const btn=root.querySelector('#anim-play');
    const speedEl=root.querySelector('#anim-speed');
    const slider=root.querySelector('#anim-day');
    const fallback=root.querySelector('#anim-fallback');
    const setStatus=t=>{if(statusEl)statusEl.textContent=t};
    const mq=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
    const reduce=()=>!!(mq&&mq.matches);
    let model=null,map=null,mapReady=false,mapFailed=false,playing=false,userSet=false,autoStarted=false;
    let dayFloat=0,shownDay=-1,dateText='',raf=0,lastTs=0;
    const api={model:null,map:null,reduce,isPlaying:()=>playing,getDay:()=>dayFloat};

    function setBtn(){
      if(!btn)return;
      btn.disabled=!model;
      btn.setAttribute('aria-pressed',playing?'true':'false');
      btn.textContent=playing?'Pause':'Play';
    }
    function pause(){
      playing=false;userSet=true;setBtn();
      if(raf){cancelAnimationFrame(raf);raf=0}
      lastTs=0;
    }
    function play(){
      if(!model)return;
      playing=true;userSet=true;autoStarted=true;setBtn();
      lastTs=0;
      if(!raf)raf=requestAnimationFrame(tick);
    }
    function rate(){
      const n=Number(speedEl&&speedEl.value);
      return n===1||n===2||n===4||n===8||n===16||n===32?n:8;
    }
    function updateDate(day,fromSlider){
      shownDay=day;
      dateText=dateLabel(model.t0,day);
      if(dateEl)dateEl.textContent=dateText;
      if(slider){
        if(!fromSlider&&document.activeElement!==slider)slider.value=String(day);
        slider.min='0';
        slider.max=String(model.days-1);
        slider.setAttribute('aria-valuemin','0');
        slider.setAttribute('aria-valuemax',String(model.days-1));
        slider.setAttribute('aria-valuenow',String(day));
        slider.setAttribute('aria-valuetext',dateText);
      }
    }
    function showFallback(msg){
      mapFailed=true;
      if(fallback){
        fallback.hidden=false;
        const m=fallback.querySelector('[data-anim-msg]');
        if(m&&msg)m.textContent=msg;
      }
      if(globeEl)globeEl.setAttribute('aria-hidden','true');
    }
    function draw(at){
      if(!mapReady||!map||!model||!map.getSource)return;
      const minute=at*1440;
      const ships={type:'FeatureCollection',features:[]};
      const trails={type:'FeatureCollection',features:[]};
      model.vessels.forEach((v,i)=>{
        const p=positionAtSegs(v.segs,minute);
        if(!p)return;
        ships.features.push({type:'Feature',id:i,geometry:{type:'Point',coordinates:p},properties:{c:v.color,i:i}});
        for(const part of trailParts(model,v.id,minute)){
          trails.features.push({type:'Feature',geometry:{type:'LineString',coordinates:part.pts},properties:{c:v.color,o:part.o}});
        }
      });
      const ss=map.getSource('anim-ships'),ts=map.getSource('anim-trails');
      if(ss&&ss.setData)ss.setData(ships);
      if(ts&&ts.setData)ts.setData(trails);
    }
    function tick(ts){
      raf=0;
      if(!playing||!model)return;
      if(document.hidden)return;
      if(!lastTs)lastTs=ts;
      let dt=(ts-lastTs)/1000;
      lastTs=ts;
      if(dt>0.1)dt=0.1;
      if(dt<0)dt=0;
      dayFloat+=dt*rate();
      if(dayFloat>=model.days)dayFloat%=model.days;
      const day=Math.floor(dayFloat);
      if(day!==shownDay)updateDate(day,false);
      draw(dayFloat);
      raf=requestAnimationFrame(tick);
    }
    function maybeAutoplay(){
      if(autoStarted||userSet||reduce()||!mapReady||!model||mapFailed)return;
      autoStarted=true;playing=true;setBtn();lastTs=0;
      if(!raf)raf=requestAnimationFrame(tick);
    }
    function applyModel(next){
      model=next;api.model=model;
      const hours=Math.round(TRAIL_MIN/60);
      if(captionEl)captionEl.textContent=model.vessels.length+' research vessels. '+model.days+' daily frames, '+dateLabel(model.t0,0)+' to '+dateLabel(model.t0,model.days-1)+'. Each dot is the position for that day. The trail shows where the ship moved over the previous '+hours+' hours. '+SOURCE+'. Not a live feed.';
      if(legendEl){
        legendEl.textContent='';
        const items=model.vessels.slice().sort((a,b)=>sortName(a.name).localeCompare(sortName(b.name)));
        const ul=RV.h('ul',{class:'rv-anim-legend'});
        for(const v of items){
          const sw=RV.h('span',{class:'rv-anim-swatch','aria-hidden':'true'});
          if(HEX.test(v.color))sw.style.background=v.color;
          ul.append(RV.h('li',{},sw,RV.h('a',{href:RV.vesselHref(v.id)},v.name)));
        }
        legendEl.append(ul);
      }
      if(btn)btn.disabled=false;
      if(speedEl)speedEl.disabled=false;
      if(slider)slider.disabled=false;
      dayFloat=reduce()?Math.min(model.days-0.001,model.still+0.5):0;
      updateDate(Math.floor(dayFloat),false);
      draw(dayFloat);
      setStatus(reduce()?'Daily positions loaded. Playback is paused.':'Daily positions loaded.');
      setBtn();
      maybeAutoplay();
    }

    if(btn)btn.addEventListener('click',()=>{if(!model)return;playing?pause():play()});
    if(slider)slider.addEventListener('input',()=>{
      if(!model)return;
      pause();
      let day=Math.round(Number(slider.value));
      if(!Number.isFinite(day))day=0;
      if(day<0)day=0;
      if(day>model.days-1)day=model.days-1;
      dayFloat=Math.min(model.days-0.001,day+0.5);
      updateDate(day,true);
      draw(dayFloat);
    });
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden){if(raf){cancelAnimationFrame(raf);raf=0}lastTs=0}
      else if(playing&&!raf){lastTs=0;raf=requestAnimationFrame(tick)}
    });
    if(mq&&mq.addEventListener)mq.addEventListener('change',()=>{if(reduce())pause()});

    function setupLayers(){
      if(mapReady)return;
      mapReady=true;
      try{if(map.setSky)map.setSky({'sky-color':'#06182b','horizon-color':'#2a5b8c','atmosphere-blend':['interpolate',['linear'],['zoom'],0,1,5,1,7,0]})}catch(e){}
      map.addSource('anim-trails',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      map.addSource('anim-ships',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      map.addLayer({id:'anim-trails',type:'line',source:'anim-trails',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','c'],'line-width':['interpolate',['linear'],['zoom'],0,1.4,5,3],'line-opacity':['get','o']}});
      map.addLayer({id:'anim-ships',type:'circle',source:'anim-ships',paint:{'circle-radius':['interpolate',['linear'],['zoom'],0,3.5,5,7],'circle-color':['get','c'],'circle-stroke-color':'#ffffff','circle-stroke-width':1.5,'circle-opacity':1}});
      map.addLayer({id:'anim-hit',type:'circle',source:'anim-ships',paint:{'circle-radius':16,'circle-color':'#000','circle-opacity':0}});
      const idFrom=e=>{const f=e&&e.features&&e.features[0];const raw=f&&f.properties?f.properties.i:undefined;const i=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw)?+raw:NaN;return Number.isInteger(i)&&model&&i>=0&&i<model.vessels.length?model.vessels[i].id:null};
      const hover=new maplibregl.Popup({closeButton:false,closeOnClick:false,maxWidth:'260px',className:'rv-globe-hover'});
      map.on('mousemove','anim-hit',e=>{const id=idFrom(e);if(!id)return;map.getCanvas().style.cursor='pointer';
        const node=popupNode(model,id,dateText);if(node)hover.setLngLat(e.lngLat).setDOMContent(node).addTo(map)});
      map.on('mouseleave','anim-hit',()=>{map.getCanvas().style.cursor='';if(hover.remove)hover.remove()});
      map.on('click','anim-hit',e=>{const id=idFrom(e);if(!id)return;pause();if(hover.remove)hover.remove();
        const node=popupNode(model,id,dateText);if(!node)return;
        new maplibregl.Popup({maxWidth:'260px'}).setLngLat(e.lngLat).setDOMContent(node).addTo(map)});
      if(model)draw(dayFloat);
      maybeAutoplay();
    }

    function startMap(){
      if(!globeEl){showFallback('The globe is not on this page.');return}
      if(!window.maplibregl||!maplibregl.Map){showFallback('The globe library could not load (offline or blocked).');return}
      if(!webglOK()){showFallback('Your browser has WebGL turned off or unsupported, so the interactive globe cannot be shown.');return}
      const lat=38,lon=-95;
      try{
        map=new maplibregl.Map({container:globeEl,style:'https://tiles.openfreemap.org/styles/positron',center:[lon,lat],zoom:fitZoom(globeEl),
          minZoom:0,maxZoom:8,attributionControl:{compact:true},cooperativeGestures:true,dragRotate:true,pitchWithRotate:false});
      }catch(e){showFallback('The interactive globe could not start in this browser.');return}
      api.map=map;
      let styled=false;
      const failT=setTimeout(()=>{if(!styled)showFallback('The globe map style did not load.')},20000);
      const onStyle=()=>{
        if(styled)return;styled=true;clearTimeout(failT);
        try{if(map.setProjection)map.setProjection({type:'globe'});if(map.jumpTo)map.jumpTo({center:[lon,lat],zoom:fitZoom(globeEl)})}catch(e){}
        try{addBathymetry(map)}catch(e){}
        setupLayers();
      };
      map.on('style.load',onStyle);
      map.on('load',onStyle);
      map.on('error',()=>{});
    }

    async function load(){
      if(!window.RV||!RV.aisFetchOk()){
        setStatus('Open this page from a web server to load AIS position data.');
        setBtn();
        return;
      }
      setStatus('Loading AIS position data.');
      let last;
      for(let attempt=0;attempt<3;attempt++){
        try{
          const res=await fetch(FILE,{credentials:'same-origin'});
          if(res.ok){last=await res.json();break}
          last=new Error('HTTP '+res.status);
          if(res.status===404)break;
        }catch(err){last=err}
        if(attempt<2)await new Promise(r=>setTimeout(r,250*(attempt+1)));
      }
      const parsed=parse(last&&last.schema?last:null);
      if(!parsed){setStatus('AIS position data could not be loaded. Reload the page to try again.');setBtn();return}
      applyModel(parsed);
    }

    setBtn();
    startMap();
    load();
    return api;
  }

  window.RV_GLOBE_ANIM={SOURCE,FILE,SCALE,HOLD_MIN,TRAIL_MIN,parse,utcMinute,dateLabel,positionAt,countAt,trailParts,popupNode,mount};
  document.addEventListener('DOMContentLoaded',()=>{
    const root=document.getElementById('anim-root');
    if(root&&window.RV)window.__rvAnim=mount(root);
  });
})();
