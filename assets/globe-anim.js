/* Daily AIS globe, shared by index.html and globe-anim.html.
   Data file: data/ais_tracks/daily.json (tools/build_globe_anim.py). This script
   requests that file only. It does not request the per-vessel track files and
   it does not use any other AIS source.
   Needs MapLibre GL JS 5.x (globe projection). The full-page view loads that
   library in the page. The home page injects the same build when the globe
   is near the viewport, and shows a still image until the map is ready.
   Security: the JSON is untrusted. It is rebuilt into plain records (validated
   ids, integers, and coordinates). Popups and the legend use RV.h, so names
   are text nodes and the vessel link goes through safeUrl. Map clicks resolve
   to that record by numeric feature id. The credit string is the constant
   "AIS position data" and is never taken from the file. */
(function(){
  'use strict';
  const FILE='data/ais_tracks/daily.json';
  const SOURCE='AIS position data';
  const LOAD_MS=30000;
  const SCALE=10000;
  const HOLD_MIN=720;
  /* Trailing track length, and the gap that starts a new piece. */
  const TRAIL_DAYS=30;
  const TRAIL_MIN=TRAIL_DAYS*1440;
  const TRAIL_GAP=2*1440;
  const TRAIL_KMH=100;
  /* Empty draws the built-in silhouette (bow points up). Set this to a same-origin
     file such as 'assets/ship-icon.svg' to use that image instead. */
  const SHIP_ICON_SRC='';
  /* Over the US Southwest, south and west of the Great Lakes and the Gulf. */
  const MONTH_AT=[-104,36];
  const ML_CSS='https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.css';
  const ML_JS='https://unpkg.com/maplibre-gl@5.24.1/dist/maplibre-gl.js';
  const ML_CSS_SRI='sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK';
  const ML_JS_SRI='sha384-nXMl9YiLoSG5KBPTFgvxVuIqQQcqIvo0bFrvoEaGJC6r7IibIzF1S36Zbf/sKBtL';
  const VID=/^MV-\d{4}$/;
  const IMO=/^\d{7}$/;
  const HEX=/^#[0-9a-fA-F]{6}$/;
  const DAY=/^\d{4}-\d{2}-\d{2}$/;
  const ISO=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z$/;
  const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const MONTH_LONG=['January','February','March','April','May','June','July','August','September','October','November','December'];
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
  function monthLabel(t0,day){
    const base=parseDay(t0);
    if(base==null||!Number.isInteger(day))return '';
    const dt=new Date(base+day*86400000);
    return MONTH_LONG[dt.getUTCMonth()]+' '+dt.getUTCFullYear();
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
  /* Clockwise degrees from north. Null when the two points are the same place. */
  function bearingDeg(a,b){
    let dlon=b[0]-a[0];
    if(dlon>180)dlon-=360;else if(dlon<-180)dlon+=360;
    const mid=(a[1]+b[1])*Math.PI/360;
    const east=dlon*Math.cos(mid);
    const north=b[1]-a[1];
    if(east*east+north*north<1e-12)return null;
    let deg=Math.atan2(east,north)*180/Math.PI;
    if(deg<0)deg+=360;
    return deg;
  }
  /* Heading of recent motion. Null when the ship has not moved, so the caller can keep the last heading. */
  function headingAt(model,id,minute){
    const segs=model&&model.byId&&own(model.byId,id)?model.byId[id].segs:null;
    const cur=positionAtSegs(segs,minute);
    if(!cur)return null;
    const backs=[60,180,360,720,1440,2880,TRAIL_MIN];
    for(const back of backs){
      const q=positionAtSegs(segs,minute-back);
      if(!q||kmAdj(q,cur)<2)continue;
      const b=bearingDeg(q,cur);
      if(b!=null)return b;
    }
    return null;
  }
  function segPointsIn(seg,t0,t1){
    const a=Math.max(seg.t0,t0),b=Math.min(seg.t1,t1);
    if(!(b>=a))return [];
    const pts=seg.pts;
    if(pts.length<2||seg.t1<=seg.t0)return [{p:pts[0].slice(),t:a}];
    const acc=[0];
    for(let i=1;i<pts.length;i++)acc[i]=acc[i-1]+degDist(pts[i-1],pts[i]);
    const total=acc[pts.length-1];
    const out=[];
    const add=t=>{
      const p=along(seg,t);
      if(!p)return;
      const last=out[out.length-1];
      if(last&&last.p[0]===p[0]&&last.p[1]===p[1]){last.t=t;return}
      out.push({p,t});
    };
    add(a);
    if(total>0){
      for(let i=0;i<pts.length;i++){
        const t=seg.t0+(seg.t1-seg.t0)*(acc[i]/total);
        if(t>a&&t<b)add(t);
      }
    }
    add(b);
    return out;
  }
  /* Older than 2 days, drop points that sit close to the last one kept.
     The last 2 days stay at full track detail. */
  function thinPiece(pts,minute){
    if(pts.length<3)return pts;
    const keep=[pts[0]];
    for(let i=1;i<pts.length-1;i++){
      const age=minute-pts[i].t;
      const minKm=age>7*1440?40:age>2*1440?12:0;
      if(minKm===0||kmAdj(keep[keep.length-1].p,pts[i].p)>=minKm)keep.push(pts[i]);
    }
    keep.push(pts[pts.length-1]);
    return keep;
  }
  /* Previous 30 days, split at the dateline, at gaps longer than about 2 days, and at jumps faster than about 100 km/h.
     Each piece is faded in 7 age bands (older is more transparent). */
  function trailParts(model,id,minute){
    const segs=model&&model.byId&&own(model.byId,id)?model.byId[id].segs:null;
    if(!segs||!segs.length||typeof minute!=='number'||!isFinite(minute))return [];
    const win=minute-TRAIL_MIN;
    let i=locate(segs,win);
    if(i<0)i=0;
    const pieces=[];
    let part=[],prev=null;
    const tooFast=(a,b)=>{
      const hours=(b.t-a.t)/60;
      const km=kmAdj(a.p,b.p);
      if(hours<=0)return km>1;
      return km/hours>TRAIL_KMH;
    };
    const canJoin=(a,b)=>b.t-a.t<=TRAIL_GAP&&Math.abs(b.p[0]-a.p[0])<=180&&!tooFast(a,b);
    const take=pt=>{
      if(prev&&prev.p[0]===pt.p[0]&&prev.p[1]===pt.p[1]){prev.t=pt.t;return}
      if(prev&&!canJoin(prev,pt)){
        if(part.length>=2)pieces.push(part);
        part=[pt];
      }else part.push(pt);
      prev=part[part.length-1];
    };
    for(;i<segs.length;i++){
      const s=segs[i];
      if(s.t0>minute)break;
      if(s.t1<win)continue;
      for(const pt of segPointsIn(s,win,minute))take(pt);
    }
    const cur=positionAtSegs(segs,minute);
    if(cur)take({p:cur.slice(),t:minute});
    if(part.length>=2)pieces.push(part);
    const out=[];
    const bands=7,span=TRAIL_MIN/bands;
    for(const pts of pieces){
      let moved=false;
      for(let k=1;k<pts.length;k++)if(kmAdj(pts[0].p,pts[k].p)>2){moved=true;break}
      if(!moved)continue;
      const slim=thinPiece(pts,minute);
      for(let b=0;b<bands;b++){
        const tLo=minute-TRAIL_MIN+b*span;
        const tHi=b===bands-1?minute+0.001:minute-TRAIL_MIN+(b+1)*span;
        const sl=[];
        for(let k=0;k<slim.length;k++){
          const pt=slim[k];
          if(pt.t<tLo)continue;
          if(pt.t>tHi){
            if(sl.length)sl.push(pt.p);
            break;
          }
          if(!sl.length&&k>0)sl.push(slim[k-1].p);
          sl.push(pt.p);
        }
        const line=[];
        for(const p of sl){
          const last=line[line.length-1];
          if(last&&last[0]===p[0]&&last[1]===p[1])continue;
          line.push(p);
        }
        if(line.length<2)continue;
        out.push({pts:line,o:0.22+(b/(bands-1))*0.70});
      }
    }
    return out;
  }
  function shipIconId(color){return 'ship-'+String(color||'').replace('#','').toLowerCase()}
  /* Top-down hull, bow toward the top of the bitmap, so icon-rotate 0 points north. */
  function placeholderShip(color){
    const s=64,c=document.createElement('canvas');
    c.width=s;c.height=s;
    const g=c.getContext('2d');
    g.clearRect(0,0,s,s);
    g.translate(s/2,s/2);
    g.beginPath();
    g.moveTo(0,-26);
    g.lineTo(12,-8);
    g.lineTo(12,14);
    g.lineTo(16,22);
    g.lineTo(-16,22);
    g.lineTo(-12,14);
    g.lineTo(-12,-8);
    g.closePath();
    g.fillStyle=HEX.test(color)?color:'#ffd400';
    g.fill();
    g.lineWidth=5;
    g.strokeStyle='#ffffff';
    g.lineJoin='round';
    g.stroke();
    return c;
  }
  function tintShip(img,color){
    const s=64,c=document.createElement('canvas');
    c.width=s;c.height=s;
    const g=c.getContext('2d');
    g.drawImage(img,0,0,s,s);
    g.globalCompositeOperation='source-in';
    g.fillStyle=HEX.test(color)?color:'#ffd400';
    g.fillRect(0,0,s,s);
    return c;
  }
  let shipBitmap=null;
  function drawShipIcon(color){return shipBitmap?tintShip(shipBitmap,color):placeholderShip(color)}
  function prepareShipIcon(){
    if(!SHIP_ICON_SRC)return Promise.resolve();
    return fetch(SHIP_ICON_SRC,{credentials:'same-origin'}).then(r=>{
      if(!r.ok)throw new Error('ship icon');
      return r.blob();
    }).then(blob=>createImageBitmap(blob)).then(bmp=>{shipBitmap=bmp}).catch(()=>{shipBitmap=null});
  }
  function addShipIcons(map,vessels){
    if(!map||!map.addImage)return;
    const seen=Object.create(null);
    for(const v of vessels){
      const id=shipIconId(v.color);
      if(seen[id])continue;
      seen[id]=1;
      try{
        if(map.hasImage&&map.hasImage(id)){
          if(shipBitmap&&map.removeImage)map.removeImage(id);
          else continue;
        }
        const canvas=drawShipIcon(v.color);
        const img=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height);
        map.addImage(id,img,{pixelRatio:2});
      }catch(e){/* a bad bitmap must not stop the globe */}
    }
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
  function ensureMapLibre(){
    if(window.maplibregl&&maplibregl.Map)return Promise.resolve();
    if(ensureMapLibre.p)return ensureMapLibre.p;
    ensureMapLibre.p=new Promise((resolve,reject)=>{
      if(!document.querySelector('link[data-rv-maplibre]')){
        const l=document.createElement('link');
        l.rel='stylesheet';
        l.href=ML_CSS;
        l.integrity=ML_CSS_SRI;
        l.crossOrigin='anonymous';
        l.setAttribute('data-rv-maplibre','');
        document.head.appendChild(l);
      }
      const s=document.createElement('script');
      s.src=ML_JS;
      s.integrity=ML_JS_SRI;
      s.crossOrigin='anonymous';
      s.async=false;
      const t=setTimeout(()=>reject(new Error('maplibre')),LOAD_MS);
      s.onload=()=>{clearTimeout(t);window.maplibregl&&maplibregl.Map?resolve():reject(new Error('maplibre'))};
      s.onerror=()=>{clearTimeout(t);reject(new Error('maplibre'))};
      document.head.appendChild(s);
    });
    return ensureMapLibre.p;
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

  function mount(root,opts){
    opts=opts||{};
    const globeEl=root.querySelector('#anim-globe');
    const statusEl=root.querySelector('#anim-status');
    const dateEl=root.querySelector('#anim-date');
    const captionEl=root.querySelector('#anim-caption');
    const legendEl=root.querySelector('#anim-legend');
    const btn=root.querySelector('#anim-play');
    const speedEl=root.querySelector('#anim-speed');
    const rates=[1,2,4,8,16,32];
    const want=Number(opts.speed);
    if(speedEl&&rates.indexOf(want)>=0)speedEl.value=String(want);
    const slider=root.querySelector('#anim-day');
    const fallback=root.querySelector('#anim-fallback');
    const setStatus=t=>{if(statusEl)statusEl.textContent=t};
    const mq=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):null;
    const reduce=()=>!!(mq&&mq.matches);
    let model=null,map=null,mapReady=false,mapFailed=false,playing=false,userSet=false,autoStarted=false,onScreen=true;
    let dayFloat=0,shownDay=-1,dateText='',raf=0,lastTs=0,monthEl=null;
    const headings=Object.create(null);
    const api={model:null,map:null,reduce,isPlaying:()=>playing,getDay:()=>dayFloat};

    function canPlay(){
      return !!(model&&!mapFailed);
    }
    function setBtn(){
      if(!btn)return;
      btn.disabled=!canPlay();
      btn.setAttribute('aria-pressed',playing?'true':'false');
      btn.textContent=playing?'Pause':'Play';
    }
    function setPlaybackEnabled(on){
      if(speedEl)speedEl.disabled=!on;
      if(slider)slider.disabled=!on;
      setBtn();
    }
    function pause(){
      playing=false;userSet=true;setBtn();
      if(raf){cancelAnimationFrame(raf);raf=0}
      lastTs=0;
    }
    function play(){
      if(!canPlay())return;
      playing=true;userSet=true;autoStarted=true;setBtn();
      lastTs=0;
      if(!raf)raf=requestAnimationFrame(tick);
    }
    function rate(){
      const n=Number(speedEl&&speedEl.value);
      if(rates.indexOf(n)>=0)return n;
      return rates.indexOf(want)>=0?want:4;
    }
    function updateDate(day,fromSlider){
      shownDay=day;
      dateText=dateLabel(model.t0,day);
      if(dateEl)dateEl.textContent=dateText;
      if(monthEl)monthEl.textContent=monthLabel(model.t0,day);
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
      playing=false;
      if(raf){cancelAnimationFrame(raf);raf=0}
      lastTs=0;
      if(fallback){
        fallback.hidden=false;
        const m=fallback.querySelector('[data-anim-msg]');
        if(m&&msg)m.textContent=msg;
      }
      if(globeEl)globeEl.setAttribute('aria-hidden','true');
      setPlaybackEnabled(false);
      if(model)setStatus('Daily positions loaded. The interactive globe cannot be shown.');
    }
    function draw(at){
      if(!mapReady||!map||!model||!map.getSource)return;
      const minute=at*1440;
      const ships={type:'FeatureCollection',features:[]};
      const trails={type:'FeatureCollection',features:[]};
      model.vessels.forEach((v,i)=>{
        const p=positionAtSegs(v.segs,minute);
        if(!p)return;
        let h=headingAt(model,v.id,minute);
        if(h==null)h=headings[v.id];
        if(h==null)h=0;
        headings[v.id]=h;
        ships.features.push({type:'Feature',id:i,geometry:{type:'Point',coordinates:p},properties:{c:v.color,i:i,n:v.name,h:h,icon:shipIconId(v.color)}});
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
      if(document.hidden||!onScreen)return;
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
      if(captionEl)captionEl.textContent=model.vessels.length+' research vessels. '+model.days+' daily frames, '+dateLabel(model.t0,0)+' to '+dateLabel(model.t0,model.days-1)+'. Each icon is that day\'s position, pointed along the recent course. The trail is the previous '+TRAIL_DAYS+' days. '+SOURCE+'. Not a live feed.';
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
        const det=legendEl.closest('details');
        const sum=det&&det.querySelector('summary');
        if(sum)sum.textContent='Ships shown ('+items.length+')';
        if(det)det.hidden=false;
        const block=document.getElementById('anim-ships-block');
        if(block)block.hidden=false;
      }
      setPlaybackEnabled(canPlay());
      dayFloat=reduce()?Math.min(model.days-0.001,model.still+0.5):0;
      updateDate(Math.floor(dayFloat),false);
      if(mapReady&&map)addShipIcons(map,model.vessels);
      draw(dayFloat);
      if(mapFailed)setStatus('Daily positions loaded. The interactive globe cannot be shown.');
      else setStatus(reduce()?'Daily positions loaded. Playback is paused.':'Daily positions loaded.');
      maybeAutoplay();
    }

    if(btn)btn.addEventListener('click',()=>{if(!canPlay())return;playing?pause():play()});
    if(slider)slider.addEventListener('input',()=>{
      if(!canPlay())return;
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
      mapFailed=false;
      if(fallback)fallback.hidden=true;
      if(globeEl)globeEl.removeAttribute('aria-hidden');
      setPlaybackEnabled(canPlay());
      if(model)setStatus(reduce()?'Daily positions loaded. Playback is paused.':'Daily positions loaded.');
      try{if(map.setSky)map.setSky({'sky-color':'#06182b','horizon-color':'#2a5b8c','atmosphere-blend':['interpolate',['linear'],['zoom'],0,1,5,1,7,0]})}catch(e){}
      map.addSource('anim-trails',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      map.addSource('anim-ships',{type:'geojson',data:{type:'FeatureCollection',features:[]}});
      if(model)addShipIcons(map,model.vessels);
      map.addLayer({id:'anim-trails',type:'line',source:'anim-trails',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':['get','c'],'line-width':['interpolate',['linear'],['zoom'],0,2,5,3.2],'line-opacity':['get','o']}});
      map.addLayer({id:'anim-ships',type:'symbol',source:'anim-ships',layout:{
        'icon-image':['get','icon'],
        'icon-size':['interpolate',['linear'],['zoom'],0,0.55,3,0.75,6,1],
        'icon-rotate':['get','h'],
        'icon-rotation-alignment':'map',
        'icon-pitch-alignment':'viewport',
        'icon-allow-overlap':true,
        'icon-ignore-placement':true,
        'text-field':['get','n'],
        'text-font':['Noto Sans Regular'],
        'text-size':['interpolate',['linear'],['zoom'],0,11,4,13],
        'text-variable-anchor':['left','right','top','bottom'],
        'text-radial-offset':0.85,
        'text-justify':'auto',
        'text-allow-overlap':false,
        'text-optional':true,
        'text-padding':1,
        'text-max-width':12
      },paint:{'text-color':'#14202c','text-halo-color':'#ffffff','text-halo-width':1.6}});
      map.addLayer({id:'anim-hit',type:'circle',source:'anim-ships',paint:{'circle-radius':16,'circle-color':'#000','circle-opacity':0}});
      monthEl=document.createElement('div');
      monthEl.className='rv-anim-month';
      monthEl.setAttribute('aria-hidden','true');
      monthEl.textContent=model?monthLabel(model.t0,Math.max(0,shownDay)):'' ;
      new maplibregl.Marker({element:monthEl,anchor:'center'}).setLngLat(MONTH_AT).addTo(map);
      const idFrom=e=>{const f=e&&e.features&&e.features[0];const raw=f&&f.properties?f.properties.i:undefined;const i=typeof raw==='number'?raw:typeof raw==='string'&&/^\d+$/.test(raw)?+raw:NaN;return Number.isInteger(i)&&model&&i>=0&&i<model.vessels.length?model.vessels[i].id:null};
      const hover=new maplibregl.Popup({closeButton:false,closeOnClick:false,maxWidth:'260px',className:'rv-globe-hover'});
      const showHover=e=>{const id=idFrom(e);if(!id)return;map.getCanvas().style.cursor='pointer';
        const node=popupNode(model,id,dateText);if(node)hover.setLngLat(e.lngLat).setDOMContent(node).addTo(map)};
      const openClick=e=>{const id=idFrom(e);if(!id)return;pause();if(hover.remove)hover.remove();
        const node=popupNode(model,id,dateText);if(!node)return;
        new maplibregl.Popup({maxWidth:'260px'}).setLngLat(e.lngLat).setDOMContent(node).addTo(map)};
      map.on('mousemove','anim-hit',showHover);
      map.on('mousemove','anim-ships',showHover);
      map.on('mouseleave','anim-hit',()=>{map.getCanvas().style.cursor='';if(hover.remove)hover.remove()});
      map.on('mouseleave','anim-ships',()=>{map.getCanvas().style.cursor='';if(hover.remove)hover.remove()});
      map.on('click','anim-hit',openClick);
      map.on('click','anim-ships',openClick);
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
      if(window.RV&&RV.bindMap)RV.bindMap(map);
      api.map=map;
      let styled=false;
      const failT=setTimeout(()=>{if(!styled)showFallback('The globe map style did not load.')},20000);
      let globeTries=0;
      const ensureGlobe=()=>{
        try{
          const p=map.getProjection&&map.getProjection();
          const t=p&&(p.type||p);
          if(t==='globe')return;
          if(map.setProjection)map.setProjection({type:'globe'});
        }catch(e){}
        if(globeTries++<8&&map.once)map.once('idle',ensureGlobe);
      };
      const onStyle=()=>{
        if(styled)return;styled=true;clearTimeout(failT);
        try{ensureGlobe();if(map.jumpTo)map.jumpTo({center:[lon,lat],zoom:fitZoom(globeEl)})}catch(e){}
        try{addBathymetry(map)}catch(e){}
        prepareShipIcon().then(()=>{if(!mapReady)setupLayers();else if(model){addShipIcons(map,model.vessels);draw(dayFloat)}});
      };
      map.on('style.load',onStyle);
      map.on('load',onStyle);
    }

    function loadFailed(){
      setStatus('AIS position data could not be loaded. Reload the page to try again.');
      if(dateEl&&dateEl.textContent==='Loading')dateEl.textContent='Daily positions did not load.';
      const m=fallback&&fallback.querySelector('[data-anim-msg]');
      if(m)m.textContent='Daily positions could not be loaded.';
      setBtn();
    }
    async function load(){
      if(!window.RV||!RV.aisFetchOk()){
        setStatus('Open this page from a web server to load AIS position data.');
        if(dateEl&&dateEl.textContent==='Loading')dateEl.textContent='Daily positions did not load.';
        setBtn();
        return;
      }
      setStatus('Loading AIS position data.');
      const ctrl=new AbortController();
      const failT=setTimeout(()=>ctrl.abort(),LOAD_MS);
      let last;
      try{
        for(let attempt=0;attempt<3;attempt++){
          try{
            const res=await fetch(FILE,{credentials:'same-origin',signal:ctrl.signal});
            if(res.ok){last=await res.json();break}
            last=new Error('HTTP '+res.status);
            if(res.status===404)break;
          }catch(err){
            last=err;
            if(err&&err.name==='AbortError')break;
          }
          if(attempt<2)await new Promise(r=>setTimeout(r,250*(attempt+1)));
        }
      }finally{clearTimeout(failT)}
      const parsed=parse(last&&last.schema?last:null);
      if(!parsed){loadFailed();return}
      applyModel(parsed);
    }

    function watchScreen(el){
      if(!el||!('IntersectionObserver' in window))return;
      new IntersectionObserver(es=>{
        onScreen=es.some(e=>e.isIntersecting);
        if(!onScreen){if(raf){cancelAnimationFrame(raf);raf=0}lastTs=0}
        else if(playing&&!document.hidden&&!raf){lastTs=0;raf=requestAnimationFrame(tick)}
      }).observe(el);
    }
    function begin(){
      if(begin.done)return;
      begin.done=true;
      /* Daily positions do not need the map library. Keep this call inside
         begin() so a lazy home globe still waits until it is near the viewport. */
      load();
      if(window.maplibregl&&maplibregl.Map)startMap();
      else ensureMapLibre().then(()=>startMap()).catch(()=>showFallback('The globe library could not load (offline or blocked).'));
    }
    setBtn();
    if(opts.lazy){
      const target=globeEl||root;
      if(!('IntersectionObserver' in window))begin();
      else{
        const io=new IntersectionObserver(es=>{
          onScreen=es.some(e=>e.isIntersecting);
          if(onScreen)begin();
          if(!onScreen){if(raf){cancelAnimationFrame(raf);raf=0}lastTs=0}
          else if(playing&&!document.hidden&&!raf){lastTs=0;raf=requestAnimationFrame(tick)}
        },{rootMargin:'240px 0px'});
        io.observe(target);
      }
    }else{
      watchScreen(globeEl||root);
      begin();
    }
    return api;
  }

  window.RV_GLOBE_ANIM={SOURCE,FILE,SCALE,HOLD_MIN,TRAIL_MIN,TRAIL_DAYS,TRAIL_GAP,SHIP_ICON_SRC,MONTH_AT,parse,utcMinute,dateLabel,monthLabel,positionAt,countAt,headingAt,trailParts,popupNode,mount,ensureMapLibre};
  document.addEventListener('DOMContentLoaded',()=>{
    if(!window.RV)return;
    const full=document.getElementById('anim-root');
    if(full)window.__rvAnim=mount(full);
    const home=document.getElementById('home-anim');
    if(home)window.__rvAnim=mount(home,{lazy:true,speed:1});
  });
})();
