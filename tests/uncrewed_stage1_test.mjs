/* Stage 1 uncrewed platform guards, Ship map credit, staleness, and details panel.
   Usage: node tests/uncrewed_stage1_test.mjs
          BASE=http://127.0.0.1:<port>/ node tests/uncrewed_stage1_test.mjs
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
ok('refresh script self-test covers future Argo rows and delayed glider dedup',py.status===0&&/self-test: OK/.test(py.stdout||''),{status:py.status,out:(py.stdout||'')+(py.stderr||'')});

const snap=JSON.parse(fs.readFileSync(path.join(ROOT,'data/uncrewed_deployments.json'),'utf8'));
const jsSnap=fs.readFileSync(path.join(ROOT,'data/uncrewed_deployments.js'),'utf8');
const generated=Date.parse(snap.generated);
ok('snapshot generated timestamp parses',Number.isFinite(generated),snap.generated);
ok('snapshot JS twin matches JSON counts',jsSnap.includes('window.RV_DEPLOYMENTS=')&&JSON.parse(jsSnap.slice(jsSnap.indexOf('window.RV_DEPLOYMENTS=')+22).replace(/;\s*$/,'')).argo.items.length===snap.argo.items.length);
const glIds=new Set((snap.gliders.items||[]).map(g=>g.id));
const delayedDup=(snap.gliders.items||[]).filter(g=>String(g.id||'').endsWith('-delayed')&&glIds.has(String(g.id).slice(0,-8)));
ok('snapshot has no delayed glider beside its real-time deployment',delayedDup.length===0,delayedDup.map(g=>g.id));
ok('snapshot gliders have valid coordinates',(snap.gliders.items||[]).every(g=>typeof g.lat==='number'&&typeof g.lon==='number'&&Math.abs(g.lat)<=90&&Math.abs(g.lon)<=180));
ok('snapshot Argo rows have valid coordinates and a date on or before the generation day',(snap.argo.items||[]).every(a=>Array.isArray(a)&&typeof a[1]==='number'&&typeof a[2]==='number'&&Math.abs(a[1])<=90&&Math.abs(a[2])<=180&&/^\d{4}-\d{2}-\d{2}$/.test(String(a[3]))&&String(a[3])<=String(snap.generated).slice(0,10)));

const mapSrc=fs.readFileSync(path.join(ROOT,'assets/map_prototype.js'),'utf8');
const mapPage=fs.readFileSync(path.join(ROOT,'map.html'),'utf8');
const readme=fs.readFileSync(path.join(ROOT,'README.md'),'utf8');
ok('map script has no innerHTML or insertAdjacentHTML',!mapSrc.includes('innerHTML')&&!mapSrc.includes('insertAdjacentHTML'));
ok('Ship map CSP connect-src stays same-origin for snapshot data',/connect-src 'self' https:\/\/tiles\.openfreemap\.org https:\/\/gibs\.earthdata\.nasa\.gov https:\/\/unpkg\.com https:\/\/cloudflareinsights\.com/.test(mapPage)&&!/gliders\.ioos\.us/.test(mapPage));
ok('Uncrewed platforms starts off, Gliders checked, Argo unchecked',/id="ly-plat"/.test(mapPage)&&!/id="ly-plat" checked/.test(mapPage)&&/id="ly-gl" checked/.test(mapPage)&&/id="ly-ar" disabled/.test(mapPage)&&!/id="ly-ar" checked/.test(mapPage));
ok('README distinguishes Ship map snapshot from map_classic live glider fetch',/map\.html` is the Ship map/.test(readme)&&/does not fetch IOOS or Argo ERDDAP from the browser/.test(readme)&&/map_classic\.html` is the previous map/.test(readme)&&/live IOOS Glider DAC fetch/.test(readme));
ok('changed copy has no em or en dash',!/[\u2013\u2014]/.test(readme.split('## Uncrewed vehicles')[1].split('## ')[0]+mapSrc.slice(mapSrc.indexOf('function snapshotStale'),mapSrc.indexOf('function platData'))));

function slice(start,end){
  const a=mapSrc.indexOf(start);
  const b=mapSrc.indexOf(end,a+start.length);
  if(a<0||b<0)throw new Error('Could not read '+start);
  return mapSrc.slice(a,b);
}
const staleSrc=slice('const PLAT_STALE_MS','function fmtPlatUtc');
const snapshotStale=new Function(staleSrc+'\nreturn snapshotStale;')();
const now=Date.parse('2026-12-19T12:00:00Z');
ok('fresh snapshot is not stale',snapshotStale('2026-12-19T11:00:00Z',now)===false);
ok('snapshot exactly 14 days old is not more than 14 days old',snapshotStale('2026-12-05T12:00:00Z',now)===false);
ok('snapshot more than 14 days old is stale',snapshotStale('2026-12-05T11:59:59Z',now)===true);
ok('invalid generated timestamp is not treated as a stale snapshot',snapshotStale('not-a-date',now)===false);

if(process.env.BASE){
  const t=await start({base:process.env.BASE,shots:process.env.SHOTS||path.join(HERE,'out','shots','uncrewed_stage1')+'/'});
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
  const findIcon=async kind=>ev(`(()=>{const m=${P}.S.map;const fs=m.queryRenderedFeatures({layers:['plat-pt']}).filter(f=>f.properties.k===${JSON.stringify(kind)});for(const f of fs){const p=m.project(f.geometry.coordinates);const top=(m.queryRenderedFeatures([p.x,p.y],{layers:['plat-pt']})||[])[0];if(!top||top.properties.k!==${JSON.stringify(kind)})continue;const rec=${P}.S.platRecs[f.properties.j];if(rec)return {j:f.properties.j,c:f.geometry.coordinates,name:rec.name,k:rec.k,inst:rec.inst,time:rec.time,day:rec.day,id:rec.id}}return null})()`);
  const zoomToIcon=async kind=>{
    for(const z of [1.4,2.5,3.5,4.5,5.5,6.5]){
      const recs=await ev(`${P}.S.platRecs.filter(x=>x.k===${JSON.stringify(kind)})`);
      if(!recs||!recs.length)return null;
      const sample=recs[Math.min(3,recs.length-1)];
      await ev(`void ${P}.S.map.jumpTo({center:[${sample.lon},${sample.lat}],zoom:${z}})`);
      await idle();
      const hit=await findIcon(kind);
      if(hit)return hit;
    }
    return findIcon(kind);
  };
  const panelState=()=>ev(`(()=>{const p=document.getElementById('mp-panel');const body=document.getElementById('mp-panel-body');const links=[...body.querySelectorAll('a')].map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target'),rel:a.getAttribute('rel'),text:a.textContent}));return {hidden:p.hidden,title:document.getElementById('mp-panel-title').textContent,text:body.textContent,html:body.innerHTML,links,kind:${P}.S.panelKind,scripts:body.querySelectorAll('script,img,iframe').length}})()`);

  await viewport(1280,800,false);
  await nav('map.html',2500);
  await waitFor(`${P}&&${P}.S&&${P}.S.map`);
  await idle();
  ok('desktop: Uncrewed platforms starts off',await ev(`document.getElementById('ly-plat').checked===false&&${P}.S.plat===false&&document.getElementById('mp-plat-credit').hidden===true`));
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&document.getElementById('mp-plat-credit')&&!document.getElementById('mp-plat-credit').hidden`);
  await sleep(600);
  const credit=await ev(`({text:document.getElementById('mp-plat-credit').textContent,hidden:document.getElementById('mp-plat-credit').hidden,links:[...document.querySelectorAll('#mp-plat-credit a')].map(a=>({href:a.href,target:a.target,rel:a.rel})),status:document.getElementById('mp-layer-status').textContent,gl:document.getElementById('ly-gl').checked,ar:document.getElementById('ly-ar').checked,tracks:document.getElementById('ly-tracks').checked})`);
  ok('desktop: turning Uncrewed platforms on shows credit, snapshot date, and independent of cruise year',credit&&!credit.hidden&&/IOOS Glider DAC/.test(credit.text)&&/Argo \(Ifremer \/ Coriolis GDAC\)/.test(credit.text)&&/Last reported positions, independent of cruise year\./.test(credit.text)&&/snapshot of \d{1,2} [A-Z][a-z]{2} \d{4}/.test(credit.text)&&credit.gl===true&&credit.ar===false&&credit.tracks===false,credit);
  ok('desktop: credit links open in a new tab with noopener',credit&&credit.links.length>=1&&credit.links.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')),credit&&credit.links);
  const staleWant=await ev(`${P}.snapshotStale(${P}.S.platGenerated)`);
  ok('desktop: staleness notice matches the 14-day rule',await ev(`(/This snapshot is more than 14 days old\\./.test(document.getElementById('mp-plat-credit').textContent))===${staleWant}`),{staleWant,text:credit&&credit.text});

  const boxBefore=await ev(`({box:${P}.S.box,hits:${P}.S.boxHits,csv:typeof ${P}.exportCandidates})`);
  const glider=await zoomToIcon('g');
  ok('desktop: found a rendered glider icon',!!glider,glider);
  if(glider){
    const tapped=await tapIcon(glider,false);
    const panel=tapped.panel;
    ok('desktop: clicking a glider opens #mp-panel with expected fields',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Glider/.test(panel.text)&&/Last report time/.test(panel.text)&&/UTC/.test(panel.text)&&/Not a navigation aid\./.test(panel.text)&&(tapped.hit.inst?/Operator or institution/.test(panel.text):true),panel);
    ok('desktop: glider panel source link is safe and uses text nodes',panel&&panel.links.length>=1&&panel.links.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')&&/^https:\/\//.test(a.href||''))&&panel.scripts===0&&!/<script/i.test(panel.html||''),panel);
  }
  await ev(`void ${P}.closePanel()`);
  await ev(`if(document.getElementById('ly-gl').checked)document.getElementById('ly-gl').click()`);
  await ev(`document.getElementById('ly-ar').click()`);
  await sleep(800);
  const argo=await zoomToIcon('a');
  ok('desktop: found a rendered Argo icon',!!argo,argo);
  if(argo){
    const tapped=await tapIcon(argo,false);
    const panel=tapped.panel;
    ok('desktop: clicking an Argo float opens #mp-panel with expected fields',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Argo float/.test(panel.text)&&/Last report time/.test(panel.text)&&/UTC/.test(panel.text)&&/Not a navigation aid\./.test(panel.text),panel);
    ok('desktop: Argo panel source link is safe',panel&&panel.links.length>=1&&panel.links.every(a=>a.target==='_blank'&&/noopener/.test(a.rel||'')&&/^https:\/\//.test(a.href||'')),panel);
  }
  const boxAfter=await ev(`({box:${P}.S.box,hits:${P}.S.boxHits})`);
  ok('platform icons do not create an area box or change box hits',JSON.stringify(boxBefore.box)===JSON.stringify(boxAfter.box)&&JSON.stringify(boxBefore.hits)===JSON.stringify(boxAfter.hits),{boxBefore,boxAfter});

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
  await ev(`document.getElementById('ly-plat').click()`);
  await waitFor(`${P}.S.platFC&&!document.getElementById('mp-plat-credit').hidden`);
  await sleep(500);
  const mCredit=await ev(`document.getElementById('mp-plat-credit').textContent`);
  ok('mobile: turning Uncrewed platforms on shows credit, snapshot date, and independent of cruise year',/IOOS Glider DAC/.test(mCredit)&&/Last reported positions, independent of cruise year\./.test(mCredit)&&/snapshot of /.test(mCredit),mCredit);
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(200);
  const mGlider=await zoomToIcon('g');
  ok('mobile: found a rendered glider icon',!!mGlider,mGlider);
  if(mGlider){
    const tapped=await tapIcon(mGlider,true);
    const panel=tapped.panel;
    ok('mobile: tapping a glider opens #mp-panel',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Glider/.test(panel.text)&&/Not a navigation aid\./.test(panel.text),panel);
  }
  await ev(`void ${P}.closePanel()`);
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(200);
  await ev(`if(document.getElementById('ly-gl').checked)document.getElementById('ly-gl').click()`);
  await ev(`if(!document.getElementById('ly-ar').checked)document.getElementById('ly-ar').click()`);
  await sleep(600);
  await ev(`document.getElementById('mp-layers-toggle').click()`);
  await sleep(200);
  const mArgo=await zoomToIcon('a');
  ok('mobile: found a rendered Argo icon',!!mArgo,mArgo);
  if(mArgo){
    const tapped=await tapIcon(mArgo,true);
    const panel=tapped.panel;
    ok('mobile: tapping an Argo float opens #mp-panel',panel&&!panel.hidden&&panel.kind==='plat'&&panel.title===tapped.hit.name&&/Argo float/.test(panel.text)&&/Not a navigation aid\./.test(panel.text),panel);
  }
  }finally{
    t.close();
  }
}

if(fails.length){
  console.log('UNCREWED STAGE 1 SUMMARY: failed '+fails.length);
  for(const f of fails)console.log(' - '+f);
  process.exit(1);
}
console.log('UNCREWED STAGE 1 SUMMARY: all passed');
