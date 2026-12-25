import fs from 'node:fs';
import net from 'node:net';
import {spawnChrome, stopChrome, makeUserDataDir} from './chrome.mjs';
/* Directory size follows data/vessels.json. platform_aliases are merged platform records
   that RV.vessels() leaves out of the ship list, so the list is shorter than the file. */
export function vesselRecords(root){
 const raw=JSON.parse(fs.readFileSync(root+'data/vessels.json','utf8'));
 const ex=JSON.parse(fs.readFileSync(root+'data/vessel_extra.json','utf8'));
 const alias=ex.platform_aliases&&typeof ex.platform_aliases==='object'?ex.platform_aliases:{};
 const listed=raw.filter(v=>v&&!Object.prototype.hasOwnProperty.call(alias,v.id));
 return {raw:raw.length,listed:listed.length};
}
export const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export function free_port(){
 return new Promise((resolve,reject)=>{
  const s=net.createServer();
  s.unref();
  s.on('error',reject);
  s.listen(0,'127.0.0.1',()=>{
   const p=s.address().port;
   s.close(err=>err?reject(err):resolve(p));
  });
 });
}
/* Poll until expr evaluates without error to a defined, non-null value.
   ctx is a start() handle or an ev() function. On timeout returns {__err:'timeout'}. */
export async function waitEv(ctx,expr,opts={}){
 const ev=typeof ctx==='function'?ctx:ctx.ev;
 const timeout=opts.timeout??15000, interval=opts.interval??250;
 const t0=Date.now();
 let last=null;
 while(Date.now()-t0<timeout){
  const r=await ev(expr);
  if(r!==undefined&&r!==null&&!(r&&typeof r==='object'&&r.__err))return r;
  last=r;
  await sleep(interval);
 }
 return {__err:'timeout',last};
}
export async function start({port,base,shots,ud}={}){
 if(port==null||port==='')port=await free_port();
 const userDataDir=ud||makeUserDataDir('cdp-p2-'+port);
 const chrome=spawnChrome(['--headless=new','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-webgl','--remote-debugging-port='+port,'--user-data-dir='+userDataDir,'about:blank'],{stdio:'ignore',userDataDir});
 let ws=null;
 try{
 for(let i=0;i<50;i++){try{await (await fetch(`http://127.0.0.1:${port}/json/version`)).json();break}catch{await sleep(200)}}
 const page=(await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t=>t.type==='page');
 if(!page||!page.webSocketDebuggerUrl)throw new Error('headless Chrome did not publish a page target');
 ws=new WebSocket(page.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);
 let id=0;const pend=new Map();const T={errors:[],net:[],dialogs:[],handlers:[],reqUrls:new Map()};
 /* Cloudflare Web Analytics sends a page view to cloudflareinsights.com. From 127.0.0.1:<port> that call is rejected by CORS (the beacon allows http://127.0.0.1 without a port). Ignore that transport noise so page tests still see real failures.
    MapLibre also console.errors AbortError when navigation cancels in-flight tiles; that is the previous page, not the page under test. */
 const analyticsNoise=text=>/cloudflareinsights\.com/.test(text)&&/CORS policy|ERR_FAILED|Failed to load resource/.test(text);
 const navAbortNoise=text=>/AbortError|The user aborted a request|NS_BINDING_ABORTED/i.test(String(text||''));
 const ignoreNoise=text=>analyticsNoise(text)||navAbortNoise(text);
 ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pend.has(m.id)){pend.get(m.id)(m);pend.delete(m.id);return}
  for(const h of T.handlers)h(m);
  if(m.method==='Runtime.exceptionThrown'){const text=m.params.exceptionDetails.exception?.description?.split('\n')[0]||m.params.exceptionDetails.text;if(!ignoreNoise(text))T.errors.push(text)}
  else if(m.method==='Runtime.consoleAPICalled'&&(m.params.type==='error'||m.params.type==='warning')){const text='console.'+m.params.type+': '+m.params.args.map(a=>a.value??a.description).join(' ');if(!ignoreNoise(text))T.errors.push(text)}
  else if(m.method==='Log.entryAdded'&&m.params.entry.level==='error'&&!/frame-ancestors/.test(m.params.entry.text)){const text='log: '+m.params.entry.text+' '+(m.params.entry.url||'');if(!ignoreNoise(text))T.errors.push(text)}
  else if(m.method==='Network.requestWillBeSent')T.reqUrls.set(m.params.requestId,m.params.request.url);
  else if(m.method==='Network.responseReceived'){const r=m.params.response;if(r.status>=400&&!/cloudflareinsights\.com/.test(r.url))T.net.push(r.status+' '+r.url)}
  else if(m.method==='Network.loadingFailed'&&!m.params.canceled){const url=T.reqUrls.get(m.params.requestId)||'';if(!/cloudflareinsights\.com/.test(url))T.net.push('FAILED '+m.params.errorText+' '+(m.params.type||''))}
  else if(m.method==='Page.javascriptDialogOpening'){T.dialogs.push(m.params.message);send('Page.handleJavaScriptDialog',{accept:true})}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend.set(i,r);try{ws.send(JSON.stringify({id:i,method,params}))}catch(err){pend.delete(i);r({error:{message:String(err)}})}});
 await send('Runtime.enable');await send('Page.enable');await send('Network.enable');await send('Log.enable');
 /* CDP can reply with error and no result when the page is flooded (phase2_xss click grid). Retry, then return {__err} instead of throwing. */
 const ev=async e=>{
  let last=null;
  for(let attempt=0;attempt<4;attempt++){
   const msg=await send('Runtime.evaluate',{expression:e,returnByValue:true,awaitPromise:true});
   last=msg;
   const r=msg&&msg.result;
   if(msg&&msg.error||!r){await sleep(40*(attempt+1));continue}
   if(r.exceptionDetails)return {__err:r.exceptionDetails.exception?.description||r.exceptionDetails.text};
   return r.result?r.result.value:undefined;
  }
  return {__err:(last&&last.error&&last.error.message)||'cdp evaluate failed'};
 };
 const nav=async(p,wait=1500)=>{T.errors=[];T.net=[];T.dialogs=[];await send('Page.navigate',{url:base+p});await sleep(wait)};
 const shot=async(name,full=true)=>{if(!shots)return;fs.mkdirSync(shots,{recursive:true});const r=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:full});fs.writeFileSync(shots+name,Buffer.from(r.result.data,'base64'))};
 const viewport=async(w,h,mobile)=>send('Emulation.setDeviceMetricsOverride',{width:w,height:h,deviceScaleFactor:1,mobile:!!mobile});
 const R={checks:[]};const ok=(name,pass,info)=>{R.checks.push({name,pass:!!pass,info:info??null})};
 const done=(label)=>{const fails=R.checks.filter(c=>!c.pass);console.log(JSON.stringify(R.checks.filter(c=>!c.pass),null,1));console.log(label+' SUMMARY: '+(R.checks.length-fails.length)+'/'+R.checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));return fails.length};
 const close=()=>{try{if(ws)ws.close()}catch{}stopChrome(chrome)};
 return {send,ev,nav,shot,viewport,ok,R,T,done,close,sleep,waitEv:(e,o)=>waitEv({ev},e,o),port,chromePid:chrome.pid,userDataDir};
 }catch(err){
  try{if(ws)ws.close()}catch{}
  stopChrome(chrome);
  throw err;
 }
}
export const AUDIT=`(()=>{const DOM=['researchvessels.org','oceandata.org','macrofirm.org','oceanbytes.org'];const isInt=h=>h===location.hostname||DOM.some(d=>h===d||h.endsWith('.'+d));const o={ext:0,extOk:0,int:0,intBad:0,bad:[]};
for(const a of document.querySelectorAll('a[href]')){let u;try{u=new URL(a.getAttribute('href'),location.href)}catch{continue}if(u.protocol!=='http:'&&u.protocol!=='https:')continue;const rel=(a.getAttribute('rel')||'').split(/\\s+/);
 if(!isInt(u.hostname)){o.ext++;if(a.target==='_blank'&&rel.includes('noopener')&&!rel.includes('noreferrer'))o.extOk++;else o.bad.push('EXT '+a.href)}
 else{o.int++;if(a.target){const opted=a.hasAttribute('data-rv-new-tab')&&a.target==='_blank'&&rel.includes('noopener')&&!rel.includes('noreferrer');if(!opted){o.intBad++;o.bad.push('INT '+a.href)}}}}
return o})()`;
