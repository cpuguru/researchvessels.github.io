import {fileURLToPath as __f2p} from 'node:url';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {start, AUDIT} from './lib.mjs';

const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8872/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const axePath=path.join(path.dirname(__f2p(import.meta.url)),'node_modules','axe-core','axe.min.js');
if(!fs.existsSync(axePath)){console.error('axe-core is missing. Run: npm install --prefix tests');process.exit(1)}
const axeSrc=fs.readFileSync(axePath,'utf8');

/* SHA-256 of lowercase words that must not appear. The words themselves are not stored.
   Same list as globe_anim_test.mjs. globe-anim.html is the other unlisted noindex page. */
const NAME_HASHES=new Set([
 '8aa27f40201f446bbbc28266c61fc3ada12522422ef34f51ce733bd65960cf54',
 'bccba6a7c818a6d0c31a71542312dc7816cbf799d5e185b4ce9a96ec833ce6f7',
 '4e541aceede37c32519ea5177dd6f3c562a2408073f6038ffda9be09e121aac4',
 '9e08b457f4d95a6ac558cf1a3fae6d4ad46fcd8a2f10ce13c32fda042cd5845a',
 '45a4148ff1628ee7d2ca96d451ea70a86f8e3706d561266e7c14748685f942e9',
 '9bc0dd34691d17fa9ee26006712eb3acffa645cca675b0a67754fa3cd5fc722e',
 '0bb52a44f3f30f7ef78363829103e2e9d7f93f9e4e3ecb1a9814937dba1d013b',
 '93c6715134f201b699f443cf8c3a485143b1ee7aec20d6945c538a7ccb05eda7',
 '8420d30b644564f4d7bff4a9d5ce2fa7c10cd07b1e0149b75c5b55fce1181b25']);
function namesProvider(text){
 const words=String(text).toLowerCase().match(/[a-z]+/g)||[];
 for(const w of words){if(NAME_HASHES.has(createHash('sha256').update(w).digest('hex')))return true}
 return false;
}
const dash=/\u2013|\u2014/;
const MP4='video/globetracks_2021-08-09_2024-11-18_1080p.mp4';
const PAGE='video/index.html';
const CAP='Daily positions of 24 research vessels from August 9, 2021 to November 18, 2024 (UTC). Trails show the previous 30 days, and markers point along the ship\'s heading. AIS position data. Background: NASA Blue Marble with topography and bathymetry.';

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,send,viewport}=t;

const mp4=fs.readFileSync(path.join(__ROOT,MP4));
const sha=createHash('sha256').update(mp4).digest('hex');
ok('the MP4 is the assembled file, unchanged',mp4.length===66057089&&sha==='6cf730eeb0e3559905d8a51a27e3b98ac68251533f6fa47800070fd21d4b356a',{bytes:mp4.length,sha});
const poster=fs.readFileSync(path.join(__ROOT,'video/globetracks_poster.jpg'));
ok('the poster is a JPEG under 300 KB',poster.length>0&&poster.length<300*1024&&poster[0]===0xff&&poster[1]===0xd8,{bytes:poster.length});

const html=fs.readFileSync(path.join(__ROOT,PAGE),'utf8');
ok('the page is noindex, has the title, the caption, and an HTML5 video',
  /name="robots" content="noindex"/.test(html)
  &&/<title>Research vessel movements, 2021 to 2024<\/title>/.test(html)
  &&html.includes(CAP)
  &&/<video\b[^>]*\bcontrols\b[^>]*\bpreload="metadata"[^>]*\bplaysinline\b/.test(html)
  &&html.includes('globetracks_2021-08-09_2024-11-18_1080p.mp4')
  &&html.includes('>Download the MP4</a>'));
ok('the page source has no em dash, en dash, innerHTML, or a blocked name',
  !dash.test(html)&&!/innerHTML/.test(html)&&!namesProvider(html));
ok('the video page CSP allows data: images so the Bootstrap menu icon can load',
  /img-src 'self' data:;/.test(html)&&!/img-src 'self';/.test(html));
const linked=[];
for(const rel of ['sitemap.xml','assets/app.js','index.html','robots.txt']){
 const text=fs.readFileSync(path.join(__ROOT,rel),'utf8');
 if(/globetracks|\/video\/|video\/index/.test(text))linked.push(rel);
}
ok('the video page is not in the sitemap, the shared nav or footer, the home page, or robots.txt',linked.length===0,linked);

await viewport(1280,900,false);
await nav('video/',1500);
const view=await ev(`(()=>{
  const v=document.querySelector('video');
  const src=v&&((v.querySelector('source')&&v.querySelector('source').getAttribute('src'))||v.getAttribute('src'));
  const cs=v?getComputedStyle(v):null;
  const a=[...document.querySelectorAll('a')].find(x=>/\\.mp4$/.test(x.getAttribute('href')||''));
  const chrome=[...document.querySelectorAll('#mainNav a, footer a')].map(x=>x.getAttribute('href')||'');
  return {
    title:document.title,
    robots:document.querySelector('meta[name=robots]')&&document.querySelector('meta[name=robots]').content,
    controls:!!(v&&v.hasAttribute('controls')),
    preload:v&&v.getAttribute('preload'),
    playsinline:!!(v&&v.hasAttribute('playsinline')),
    width:cs&&cs.width,
    max:cs&&cs.maxWidth,
    src, poster:v&&v.getAttribute('poster'),
    cap:document.querySelector('figcaption')&&document.querySelector('figcaption').textContent,
    dl:a&&a.textContent,
    href:a&&a.getAttribute('href'),
    target:a&&a.getAttribute('target'),
    ready:v&&v.readyState,
    dur:v&&v.duration,
    err:v&&v.error&&v.error.code,
    chrome:chrome.filter(h=>/video|globetracks/.test(h)),
    sw:document.documentElement.scrollWidth,
    cw:document.documentElement.clientWidth
  };
})()`);
ok('the player is the MP4 at full width up to 1920px, with the caption and a same-tab download link',
  view&&view.title==='Research vessel movements, 2021 to 2024'&&view.robots==='noindex'
  &&view.controls&&view.preload==='metadata'&&view.playsinline
  &&view.max==='1920px'&&view.src==='globetracks_2021-08-09_2024-11-18_1080p.mp4'
  &&view.poster==='globetracks_poster.jpg'&&view.cap===CAP
  &&view.dl==='Download the MP4'&&view.href==='globetracks_2021-08-09_2024-11-18_1080p.mp4'&&!view.target
  &&view.ready>=1&&view.dur>200&&view.dur<204&&!view.err
  &&view.chrome.length===0&&view.sw<=view.cw+1,
  view);
const ext=await ev(AUDIT);
ok('external links, if any, use target=_blank and rel=noopener',ext&&ext.bad.length===0&&ext.intBad===0,ext);

const readyAxe=await ev('typeof axe==="function"||typeof axe==="object"');
if(!readyAxe||readyAxe.__err)await send('Runtime.evaluate',{expression:axeSrc,returnByValue:true});
const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].html||'').slice(0,180),target:(v.nodes[0]&&v.nodes[0].target||[]).join(' ')}))}))`;
const axeRes=await send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
const axeVal=axeRes.result&&axeRes.result.result&&axeRes.result.result.value;
ok('axe-core reports no WCAG 2.2 AA violations on the video page',axeVal&&axeVal.n===0,axeVal&&axeVal.n?axeVal.rules:axeVal);

await viewport(375,800,true);
await nav('video/',1500);
const menu=await ev(`(async()=>{
  const btn=document.querySelector('.navbar-toggler');
  const icon=document.querySelector('.navbar-toggler-icon');
  if(!btn||!icon)return {missing:true};
  const cs=getComputedStyle(icon);
  const bg=cs.backgroundImage||'';
  const m=bg.match(/url\\("([^"]+)"\\)/);
  const dataUrl=!!(m&&m[1].startsWith('data:image/svg+xml'));
  let loaded=false, nw=0, nh=0;
  if(dataUrl){
    loaded=await new Promise(resolve=>{
      const img=new Image();
      img.onload=()=>{nw=img.naturalWidth;nh=img.naturalHeight;resolve(true)};
      img.onerror=()=>resolve(false);
      img.src=m[1];
    });
  }
  const r=icon.getBoundingClientRect();
  return {
    btnDisplay:getComputedStyle(btn).display,
    bg, dataUrl, loaded, nw, nh,
    w:r.width, h:r.height,
    csp:(document.querySelector('meta[http-equiv="Content-Security-Policy"]')||{}).content||''
  };
})()`);
const imgSrcErrors=(t.T.errors||[]).filter(e=>/img-src/i.test(String(e)));
ok('at 375px the hamburger icon loads from a data: SVG and the page reports no img-src CSP errors',
  menu&&!menu.missing&&menu.btnDisplay!=='none'&&menu.dataUrl&&menu.loaded
  &&menu.w>=16&&menu.h>=16&&/img-src 'self' data:/.test(menu.csp)
  &&imgSrcErrors.length===0,
  {menu,imgSrcErrors,errors:t.T.errors});
await t.shot('video_375_hamburger.png',false);

await viewport(320,800,true);
await nav('video/',1200);
const wide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('the video page reflows at 320px without a horizontal page scrollbar',typeof wide==='number'&&wide<=1,wide);

const fails=t.done('video_page');
t.close();
process.exit(fails?1:0);
