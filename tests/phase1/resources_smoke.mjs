import {fileURLToPath as __f2p} from 'node:url';const __ROOT=process.env.SITE||__f2p(new URL('../../',import.meta.url));const __OUT=process.env.RV_OUT||__f2p(new URL('../out/',import.meta.url));
import fs from 'node:fs';
import { free_port } from '../lib.mjs';
import {spawnChrome, stopChrome, makeUserDataDir} from '../chrome.mjs';
const resHtml=fs.readFileSync(__ROOT+'resources.html','utf8');
const resUi=fs.readFileSync(__ROOT+'assets/resources.js','utf8');
const DASH=/\u2013|\u2014/;
const BASE=process.env.BASE||'http://127.0.0.1:8805/';
const SHOTS=process.env.SHOTS||__OUT+'shots/phase1/';
const port=await free_port();
const userDataDir=makeUserDataDir('cdp-phase1res');
const chrome=spawnChrome(['--headless=new','--no-sandbox','--disable-gpu','--remote-debugging-port='+port,'--user-data-dir='+userDataDir,'about:blank'],{stdio:'ignore',userDataDir});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let ws=null;
let fails=[];
try{
for(let i=0;i<50;i++){try{await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();break}catch{await sleep(200)}}
const page=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page');
ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
let id=0;const pend=new Map();let errors=[],net=[];
ws.onmessage=ev=>{const m=JSON.parse(ev.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
 if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description?.split('\n')[0]||m.params.exceptionDetails.text);
 else if(m.method==='Runtime.consoleAPICalled'&&(m.params.type==='error'||m.params.type==='warning'))errors.push('console.'+m.params.type+': '+m.params.args.map(a=>a.value??a.description).join(' '));
 else if(m.method==='Network.responseReceived'){const r=m.params.response;if(r.status>=400)net.push(r.status+' '+r.url)}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);ws.send(JSON.stringify({id:i,method,params}))});
const ev=async e=>{const r=(await send('Runtime.evaluate',{expression:e,returnByValue:true})).result;if(r.exceptionDetails)return {__err:r.exceptionDetails.exception?.description};return r.result.value};
await send('Runtime.enable');await send('Page.enable');await send('Network.enable');
await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
const checks=[];const ok=(n,p,info)=>checks.push({name:n,pass:!!p,info:info??null});
ok('resources filter placeholder mentions URLs',
  /id="res-filter"[^>]*placeholder="Name, country, topic, or URL"/.test(resHtml));
ok('resources page has an aria-live empty state and summary region',
  /id="res-checked"[^>]*aria-live="polite"/.test(resHtml)
  &&/id="res-filter-empty"[^>]*aria-live="polite"/.test(resHtml)
  &&/id="res-filter-clear"/.test(resHtml));
ok('resources filter matches hrefs and writes the empty state with textContent',
  /a\[href\]/.test(resUi)&&/getAttribute\('href'\)/.test(resUi)
  &&/searchable /.test(resUi)&&/active and /.test(resUi)&&/archived/.test(resUi)
  &&/textContent/.test(resUi)&&!/innerHTML|insertAdjacentHTML/.test(resUi)
  &&!DASH.test(resHtml.match(/placeholder="[^"]+"/)?.[0]||'')
  &&!DASH.test((resUi.match(/searchable[\s\S]{0,220}/)||[''])[0]));
errors=[];net=[];
await send('Page.navigate',{url:BASE+'resources.html'});await sleep(3000);
const r=await ev(`({h1:document.querySelector('h1')?.textContent,groups:[...document.querySelectorAll('h2,h3,.res-group,section h2')].map(e=>e.textContent.trim()),
  ervo:[...document.querySelectorAll('a[href]')].filter(a=>(a.getAttribute('href')||'').includes('ervo-group')).map(a=>({href:a.getAttribute('href'),text:a.textContent.trim(),target:a.target,rel:a.rel})),
  uncrewed:[...document.querySelectorAll('h2,h3,legend,button,.accordion-button')].map(e=>e.textContent.trim()).filter(t=>/uncrewed/i.test(t)),
  bodyHas:['Uncrewed platforms: vehicle programmes and catalogs','Uncrewed platforms: gliders, data and community','Uncrewed platforms: ROVs, imagery, open-source tools and sensor data','Uncrewed platforms: operations, permissions and rules'].map(s=>document.body.innerText.includes(s)),
  checked:document.getElementById('res-checked')?.textContent,draft:document.body.innerText,
  active:[...document.querySelectorAll('#res-research .rv-res-item, #res-other .rv-res-item')].length,
  archived:[...document.querySelectorAll('#res-tech .rv-res-item')].length,
  downloads:[...document.querySelectorAll('#res-downloads .rv-res-item')].length})`);
ok('resources.html loads, no console/network errors',errors.length===0&&net.length===0,{errors,net});
ok('four uncrewed groups are shown',r.bodyHas&&r.bodyHas.every(Boolean),{uncrewed:r.uncrewed,bodyHas:r.bodyHas,groups:r.groups});
ok('ERVO link is https://www.ervo-group.eu/np4/home',r.ervo.some(a=>a.href==='https://www.ervo-group.eu/np4/home'&&a.target==='_blank'&&/noopener/.test(a.rel)&&!/noreferrer/.test(a.rel)),r.ervo);
ok('summary names searchable listings as active and archived counts',
  r&&r.active===153&&r.archived===14
  &&r.checked===(r.active+r.archived)+' searchable listings: '+r.active+' active and '+r.archived+' archived. Each link was checked live; the check date is shown under each link (main review 2026-11-19).',
  r&&{checked:r.checked,active:r.active,archived:r.archived});
const filterTo=async q=>ev(`(()=>{
  const inp=document.getElementById('res-filter');
  inp.value=${JSON.stringify(q)};
  inp.dispatchEvent(new Event('input',{bubbles:true}));
  const vis=sel=>[...document.querySelectorAll(sel)].filter(el=>!el.hidden&&!el.closest('[hidden]'));
  return {
    q:inp.value,
    checked:document.getElementById('res-checked')?.textContent||'',
    emptyHidden:document.getElementById('res-filter-empty')?.hidden,
    emptyText:document.getElementById('res-filter-empty')?.textContent||'',
    clearHidden:document.getElementById('res-filter-clear')?.hidden,
    visible:vis('.rv-res-group .rv-res-item').map(li=>({href:li.querySelector('a')?.getAttribute('href')||'',text:(li.textContent||'').trim().slice(0,80)})),
    researchHidden:document.getElementById('research-links')?.hidden,
    otherHidden:document.getElementById('other-sites')?.hidden,
    downloadsVisible:vis('#res-downloads .rv-res-item').length,
    downloadsTotal:document.querySelectorAll('#res-downloads .rv-res-item').length
  };
})()`);
const urlHit=await filterTo('old.iopan.pl');
ok('filter matches a listing by URL host old.iopan.pl',
  urlHit&&urlHit.visible&&urlHit.visible.length===1&&/old\.iopan\.pl/.test(urlHit.visible[0].href)
  &&/1 matching listing: 1 active and 0 archived/.test(urlHit.checked)
  &&urlHit.emptyHidden===true&&urlHit.downloadsVisible===urlHit.downloadsTotal&&urlHit.downloadsTotal>0,
  urlHit);
const none=await filterTo('zzzxxyyzz-no-match');
ok('zero-results filter shows an accessible empty state and leaves downloads visible',
  none&&none.visible&&none.visible.length===0
  &&none.emptyHidden===false
  &&/No listings match this filter/.test(none.emptyText)
  &&/Clear the filter/.test(none.emptyText)
  &&/0 matching listings: 0 active and 0 archived/.test(none.checked)
  &&none.clearHidden===false
  &&none.researchHidden===true&&none.otherHidden===true
  &&none.downloadsVisible===none.downloadsTotal&&none.downloadsTotal>0,
  none);
const cleared=await ev(`(()=>{
  document.getElementById('res-filter-clear')?.click();
  return {
    q:document.getElementById('res-filter')?.value||'',
    checked:document.getElementById('res-checked')?.textContent||'',
    emptyHidden:document.getElementById('res-filter-empty')?.hidden,
    researchHidden:document.getElementById('research-links')?.hidden,
    otherHidden:document.getElementById('other-sites')?.hidden,
    visible:[...document.querySelectorAll('.rv-res-group .rv-res-item')].filter(li=>!li.hidden&&!li.closest('[hidden]')).length
  };
})()`);
ok('clearing the filter restores every searchable listing',
  cleared&&cleared.q===''&&cleared.visible===167&&cleared.emptyHidden===true
  &&cleared.researchHidden===false&&cleared.otherHidden===false
  &&/^167 searchable listings: 153 active and 14 archived\./.test(cleared.checked),
  cleared);
const lr=await fetch(BASE+'data/link_retry.json');
const body=await lr.json();ok('data/link_retry.json is reachable (200 JSON)',lr.ok&&(lr.headers.get('content-type')||'').includes('json')&&(body.links||body.entries),{status:lr.status,keys:Object.keys(body)});
const shot=async(name)=>{const s=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});fs.writeFileSync(SHOTS+name,Buffer.from(s.result.data,'base64'))};
await shot('merged_resources_desktop.png');
console.log(JSON.stringify({checks},null,1));
fails=checks.filter(c=>!c.pass);
console.log('RESOURCES SMOKE: '+(checks.length-fails.length)+'/'+checks.length+(fails.length?' FAILED: '+fails.map(f=>f.name).join(' | '):' passed'));
ws.close();
}finally{
 try{if(ws)ws.close()}catch{}
 stopChrome(chrome);
}
process.exit(fails.length?1:0);
