/* Map Stage 6: Voice of the Ocean Foundation (VOTO) gliders from Sweden on the Ship map.
   VOTO gliders share the Gliders checkbox and the glider icon. Their details panel links to the
   VOTO ERDDAP dataset, and the credit names the Voice of the Ocean Foundation (CC BY 4.0).
   Usage: node tests/uncrewed_stage6_test.mjs
          BASE=http://127.0.0.1:<port>/ node tests/uncrewed_stage6_test.mjs
*/
import {spawnSync} from 'node:child_process';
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

const py=spawnSync('python3',['tools/refresh_uncrewed_deployments.py','--self-test'],{cwd:ROOT,encoding:'utf8'});
ok('refresh script self-test covers VOTO collection, last valid position, and IOOS duplicate checks',py.status===0&&/self-test: OK/.test(py.stdout||''),{status:py.status,out:(py.stdout||'')+(py.stderr||'')});
const fresh=spawnSync('python3',['tools/check_uncrewed_freshness.py','--self-test'],{cwd:ROOT,encoding:'utf8'});
ok('freshness check self-test covers the voto_gliders block',fresh.status===0&&/self-test: OK/.test(fresh.stdout||''),{status:fresh.status,out:(fresh.stdout||'')+(fresh.stderr||'')});

const snap=JSON.parse(fs.readFileSync(path.join(ROOT,'data/uncrewed_deployments.json'),'utf8'));
const jsSnap=fs.readFileSync(path.join(ROOT,'data/uncrewed_deployments.js'),'utf8');
const jsObj=JSON.parse(jsSnap.slice(jsSnap.indexOf('window.RV_DEPLOYMENTS=')+22).replace(/;\s*$/,''));
const votoBlock=snap.voto_gliders;
const voto=votoBlock&&Array.isArray(votoBlock.items)?votoBlock.items:[];
const ioos=snap.gliders&&Array.isArray(snap.gliders.items)?snap.gliders.items:[];
const VOTO_ID=/^(?:SEA|SHW)\d+_M\d+_R$/;
const NEW_TAB=' (opens in a new tab)';
const linkText=(text,label)=>text===label||text===label+NEW_TAB;
const votoCredit=/Voice of the Ocean Foundation(?: \(opens in a new tab\))? \(VOTO, Sweden\), CC BY 4\.0/;
ok('snapshot has a voto_gliders block with an items list (0 is valid)',!!votoBlock&&Array.isArray(votoBlock.items),votoBlock&&Object.keys(votoBlock));
ok('snapshot JS twin matches JSON VOTO counts',jsObj.voto_gliders&&Array.isArray(jsObj.voto_gliders.items)&&jsObj.voto_gliders.items.length===voto.length);
ok('snapshot VOTO block carries CC BY 4.0 license and the Voice of the Ocean acknowledgement',!!votoBlock&&votoBlock.license==='Creative Commons Attribution 4.0 (CC BY 4.0)'&&/Voice of the Ocean Foundation/.test(votoBlock.source||'')&&/made freely available by Voice of the Ocean Foundation \(https:\/\/voiceoftheocean\.org\)/.test(votoBlock.acknowledgement||'')&&/erddap\.observations\.voiceoftheocean\.org/.test(votoBlock.url||'')&&votoBlock.window_days===3,votoBlock&&{license:votoBlock.license,source:votoBlock.source});
ok('snapshot sources list VOTO attribution, license, and acknowledgement',snap.sources&&snap.sources.voto_gliders&&/Voice of the Ocean Foundation/.test(snap.sources.voto_gliders.attribution||'')&&snap.sources.voto_gliders.license==='Creative Commons Attribution 4.0 (CC BY 4.0)'&&/made freely available by Voice of the Ocean/.test(snap.sources.voto_gliders.acknowledgement||'')&&/allDatasets\.json/.test(snap.sources.voto_gliders.dataset||''),snap.sources&&snap.sources.voto_gliders);
ok('snapshot VOTO gliders have real-time trajectory IDs, valid coordinates, and times on or before generation',(()=>{
  const ids=new Set();
  for(const row of voto){
    if(!row||typeof row!=='object'||typeof row.lat!=='number'||typeof row.lon!=='number')return false;
    if(Math.abs(row.lat)>90||Math.abs(row.lon)>180)return false;
    if(!VOTO_ID.test(String(row.id||''))||ids.has(row.id))return false;
    if(row.institution!=='Voice of the Ocean Foundation')return false;
    if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(String(row.time||'')))return false;
    if(String(row.time)>String(snap.generated))return false;
    ids.add(row.id);
  }
  return ids.size===voto.length;
})(),voto.map(v=>v.id));
ok('snapshot VOTO gliders are not repeated in the IOOS gliders list',(()=>{
  const ioosText=ioos.map(g=>String(g.id||'')+' '+String(g.title||'')).join(' ').toUpperCase();
  return voto.every(v=>{
    const serial=String(v.id).split('_')[0];
    const m=/(\d{8})T\d{4}/.exec(String(v.title||''));
    return !(m&&ioosText.includes(serial+'-'+m[1]));
  });
})());
ok('snapshot IOOS gliders block stays separate from VOTO',ioos.every(g=>!VOTO_ID.test(String(g.id||''))));

const refreshSrc=fs.readFileSync(path.join(ROOT,'tools/refresh_uncrewed_deployments.py'),'utf8');
ok('refresh script asks VOTO for the latest row with valid coordinates',refreshSrc.includes('latitude!=NaN&longitude!=NaN&orderByMax(%22time%22)')&&/def voto_position_query/.test(refreshSrc));
ok('refresh script reads the VOTO ERDDAP catalog',refreshSrc.includes('https://erddap.observations.voiceoftheocean.org/erddap/tabledap/'));

const mapSrc=fs.readFileSync(path.join(ROOT,'assets/map_prototype.js'),'utf8');
const mapPage=fs.readFileSync(path.join(ROOT,'map.html'),'utf8');
const readme=fs.readFileSync(path.join(ROOT,'README.md'),'utf8');
ok('map script has no innerHTML or insertAdjacentHTML',!mapSrc.includes('innerHTML')&&!mapSrc.includes('insertAdjacentHTML'));
ok('Ship map CSP stays same-origin and does not allow VOTO fetches',/connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/gibs\.earthdata\.nasa\.gov https:\/\/unpkg\.com https:\/\/cloudflareinsights\.com/.test(mapPage)&&!/voiceoftheocean\.org/.test(mapPage));
ok('no separate VOTO checkbox was added',!/id="ly-vo"/.test(mapPage)&&!/id="ly-voto"/.test(mapPage));
ok('map script routes VOTO gliders to the VOTO ERDDAP dataset before the IOOS Glider DAC link',mapSrc.indexOf("rec.k==='g'&&rec.src==='voto'")>=0&&mapSrc.indexOf("rec.k==='g'&&rec.src==='voto'")<mapSrc.indexOf("rec.k==='g'&&GLIDER_ID.test")&&/Open the VOTO ERDDAP dataset/.test(mapSrc));
ok('map script draws VOTO gliders with the glider kind',/S\.platRecs\.push\(\{k:'g',src:'voto'/.test(mapSrc));
ok('README mentions VOTO gliders under Gliders and keeps the Ship map snapshot wording',/voto_gliders/.test(readme)&&/Voice of the Ocean Foundation \(VOTO, Sweden\), CC BY 4\.0/.test(readme)&&/does not fetch IOOS or Argo ERDDAP from the browser/.test(readme));
ok('changed copy has no em or en dash',!/[\u2013\u2014]/.test(readme.split('## Uncrewed vehicles')[1].split('## ')[0]+mapSrc.slice(mapSrc.indexOf('function snapshotStale'),mapSrc.indexOf('function platOn'))+refreshSrc));

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||path.join(HERE,'out','shots','uncrewed_stage6')+'/'});
  try{
  const {ev,nav,viewport,send}=t;
  const P='window.RV_MAP_PROTOTYPE';
  const waitFor=async(expr,ms=25000)=>{const t0=Date.now();while(Date.now()-t0<ms){const v=await ev(expr);if(v&&!v.__err)return v;await sleep(250)}return null};
  const idle=()=>ev(`new Promise(r=>{const m=${P}.S.map;setTimeout(r,6000);if(m&&m.loaded()&&!m.isMoving())setTimeout(r,400);else if(m)m.once('idle',()=>setTimeout(r,200));else r()})`);
  const mouse=async(type,x,y,extra={})=>send('Input.dispatchMouseEvent',{type,x,y,button:'left',clickCount:type==='mouseMoved'?0:1,...extra});
  const pointFor=lonlat=>ev(`(()=>{const m=${P}.S.map,q=m.project([${lonlat[0]},${lonlat[1]}]),r=m.getCanvas().getBoundingClientRect();return {x:r.left+q.x,y:r.top+q.y}})()`);
  const clickMap=async lonlat=>{const p=await pointFor(lonlat);await mouse('mousePressed',p.x,p.y);await mouse('mouseReleased',p.x,p.y);await sleep(600)};
  const panelState=()=>ev(`(()=>{const p=document.getElementById('mp-panel');const body=document.getElementById('mp-panel-body');const links=[...body.querySelectorAll('a')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel'),text:a.textContent}));return {hidden:p.hidden,title:document.getElementById('mp-panel-title').textContent,text:body.textContent,links,kind:${P}.S.panelKind,scripts:body.querySelectorAll('script,img,iframe').length}})()`);
  const closePanel=async()=>{await ev(`(()=>{const b=document.querySelector('#mp-panel .btn-close, #mp-panel [aria-label="Close"]');if(b)b.click()})()`);await sleep(300)};
  const openRec=pred=>ev(`(()=>{const i=${P}.S.platRecs.findIndex(${pred});if(i<0)return null;${P}.openPlat(${P}.S.platRecs[i]);return ${P}.S.platRecs[i]})()`);
  const findIcon=want=>ev(`(()=>{const m=${P}.S.map;const canvas=m.getCanvas();const r=canvas.getBoundingClientRect();const want=${JSON.stringify(want)};const uncovered=p=>{const el=document.elementFromPoint(r.left+p.x,r.top+p.y);return !!(el&&(el===canvas||canvas.contains(el)))};const fs=m.queryRenderedFeatures({layers:['plat-pt']}).filter(f=>f.properties.k==='g');for(const f of fs){const rec=${P}.S.platRecs[f.properties.j];if(!rec)continue;const src=rec.src==='voto'?'voto':'ioos';if(src!==want)continue;const p=m.project(f.geometry.coordinates);const top=(m.queryRenderedFeatures([p.x,p.y],{layers:['plat-pt']})||[])[0];if(!top||top.properties.j!==f.properties.j)continue;if(!uncovered(p))continue;return {j:f.properties.j,c:f.geometry.coordinates,name:rec.name,id:rec.id,src}}return null})()`);
  const zoomTo=async(want,recs)=>{
    for(const sample of recs){
      for(const z of [2.5,3.5,4.5,5.5,6.5,7.5,8.5]){
        await ev(`void ${P}.S.map.jumpTo({center:[${sample.lon},${sample.lat}],zoom:${z}})`);
        await idle();
        const hit=await findIcon(want);
        if(hit)return hit;
      }
    }
    return null;
  };
  const clickHit=async hit=>{
    await clickMap(hit.c);
    let panel=await panelState();
    if(!panel||panel.hidden||panel.kind!=='plat'){
      const again=await findIcon(hit.src)||hit;
      await clickMap(again.c);
      panel=await panelState();
    }
    return panel;
  };
  const creditState=()=>ev(`({credit:document.getElementById('mp-plat-credit').textContent,links:[...document.getElementById('mp-plat-credit').querySelectorAll('a')].map(a=>a.getAttribute('href')),gl:${P}.S.gl,gfeatures:${P}.S.platFC.features.filter(f=>f.properties.k==='g').length})`);

  await viewport(1280,800,false);
  await nav('map.html',2500);
  await waitFor(`${P}&&${P}.S&&${P}.S.map`);
  await idle();
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&document.getElementById('mp-plat-credit')&&!document.getElementById('mp-plat-credit').hidden`);
  await sleep(600);
  const state=await ev(`({glChecked:document.getElementById('ly-gl').checked,voto:${P}.S.platRecs.filter(x=>x.k==='g'&&x.src==='voto').length,ioos:${P}.S.platRecs.filter(x=>x.k==='g'&&x.src!=='voto').length,features:${P}.S.platFC.features.length,onlyG:${P}.S.platFC.features.every(f=>f.properties.k==='g'),votoFeatures:${P}.S.platFC.features.filter(f=>${P}.S.platRecs[f.properties.j].src==='voto').length,status:document.getElementById('mp-layer-status').textContent,credit:document.getElementById('mp-plat-credit').textContent,creditLinks:[...document.getElementById('mp-plat-credit').querySelectorAll('a')].map(a=>a.getAttribute('href'))})`);
  ok('desktop: Gliders starts checked and draws IOOS plus VOTO gliders with the glider kind',state&&state.glChecked===true&&state.onlyG===true&&state.ioos===ioos.length&&state.voto===voto.length&&state.features===ioos.length+voto.length&&state.votoFeatures===voto.length,state);
  const wantCount=(ioos.length+voto.length).toLocaleString('en-US')+' gliders';
  ok('desktop: status line glider count includes VOTO gliders',state&&state.status.indexOf(wantCount)>=0,{wantCount,status:state&&state.status});
  ok('desktop: Gliders credit names IOOS, Argo, and the Voice of the Ocean Foundation CC BY 4.0 acknowledgement',state&&/IOOS Glider DAC/.test(state.credit)&&/Argo \(Ifremer \/ Coriolis GDAC\)/.test(state.credit)&&(voto.length===0||(votoCredit.test(state.credit)&&/made freely available by Voice of the Ocean Foundation/.test(state.credit)&&state.creditLinks.includes('https://voiceoftheocean.org/'))),state&&{credit:state.credit,links:state.creditLinks});

  if(voto.length){
    const vrec=await openRec(`x=>x.k==='g'&&x.src==='voto'`);
    const vpanel=await panelState();
    ok('desktop: VOTO glider details panel links to its VOTO ERDDAP dataset',vrec&&vpanel&&!vpanel.hidden&&vpanel.kind==='plat'&&/Glider/.test(vpanel.text)&&vpanel.links.some(a=>a.href==='https://erddap.observations.voiceoftheocean.org/erddap/tabledap/'+encodeURIComponent(vrec.id)+'.html'&&linkText(a.text,'Open the VOTO ERDDAP dataset')&&a.target==='_blank'&&/noopener/.test(a.rel||''))&&!vpanel.links.some(a=>/gliders\.ioos\.us/.test(a.href||''))&&/Not a navigation aid\./.test(vpanel.text)&&vpanel.scripts===0,{vrec,vpanel});
    await closePanel();
  }
  const irec=await openRec(`x=>x.k==='g'&&x.src!=='voto'`);
  const ipanel=await panelState();
  ok('desktop: IOOS glider details panel still links to the Glider DAC',irec&&ipanel&&!ipanel.hidden&&ipanel.links.some(a=>a.href==='https://gliders.ioos.us/erddap/tabledap/'+encodeURIComponent(irec.id)+'.html'&&linkText(a.text,'Open in the Glider DAC'))&&!ipanel.links.some(a=>/voiceoftheocean/.test(a.href||'')),{irec,ipanel});
  await closePanel();

  if(voto.length){
    const vrecs=await ev(`${P}.S.platRecs.filter(x=>x.k==='g'&&x.src==='voto')`);
    const vhit=await zoomTo('voto',vrecs||[]);
    ok('desktop: found a rendered VOTO glider icon',!!vhit,vhit);
    if(vhit){
      const panel=await clickHit(vhit);
      ok('desktop: clicking a VOTO glider icon opens the panel with the VOTO ERDDAP link',panel&&!panel.hidden&&panel.kind==='plat'&&panel.links.some(a=>/^https:\/\/erddap\.observations\.voiceoftheocean\.org\/erddap\/tabledap\/(?:SEA|SHW)\d+_M\d+_R\.html$/.test(a.href||'')),panel);
      await closePanel();
    }
  }
  const irecs=await ev(`${P}.S.platRecs.filter(x=>x.k==='g'&&x.src!=='voto')`);
  const ihit=await zoomTo('ioos',irecs||[]);
  ok('desktop: found a rendered IOOS glider icon',!!ihit,ihit);
  if(ihit){
    const panel=await clickHit(ihit);
    ok('desktop: clicking an IOOS glider icon opens the panel with the Glider DAC link',panel&&!panel.hidden&&panel.kind==='plat'&&panel.links.some(a=>/^https:\/\/gliders\.ioos\.us\/erddap\/tabledap\//.test(a.href||'')),panel);
    await closePanel();
  }

  await ev(`document.getElementById('ly-gl').click()`);
  await sleep(500);
  const off=await creditState();
  ok('desktop: unchecking Gliders hides IOOS and VOTO gliders and the VOTO credit',off&&off.gl===false&&off.gfeatures===0&&!/Voice of the Ocean/.test(off.credit),off);
  await ev(`document.getElementById('ly-gl').click()`);
  await sleep(500);
  const on=await creditState();
  ok('desktop: rechecking Gliders restores IOOS and VOTO gliders and the VOTO credit',on&&on.gfeatures===ioos.length+voto.length&&(voto.length===0||votoCredit.test(on.credit)),on);

  await viewport(390,844,true);
  await nav('map.html',2500);
  await waitFor(`${P}&&${P}.S&&${P}.S.map`);
  await idle();
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(300);
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&!document.getElementById('mp-plat-credit').hidden`);
  await sleep(600);
  const mState=await ev(`({voto:${P}.S.platRecs.filter(x=>x.k==='g'&&x.src==='voto').length,credit:document.getElementById('mp-plat-credit').textContent})`);
  ok('mobile: VOTO gliders load and the credit names the Voice of the Ocean Foundation',mState&&mState.voto===voto.length&&(voto.length===0||votoCredit.test(mState.credit)),mState);
  if(voto.length){
    const vrec=await openRec(`x=>x.k==='g'&&x.src==='voto'`);
    const vpanel=await panelState();
    ok('mobile: VOTO glider details panel links to its VOTO ERDDAP dataset',vrec&&vpanel&&!vpanel.hidden&&vpanel.links.some(a=>a.href==='https://erddap.observations.voiceoftheocean.org/erddap/tabledap/'+encodeURIComponent(vrec.id)+'.html'),{vrec,vpanel});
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
  console.log('UNCREWED STAGE 6 SUMMARY: failed '+fails.length);
  for(const f of fails)console.log(' - '+f);
  process.exit(1);
}
console.log('UNCREWED STAGE 6 SUMMARY: all passed');
