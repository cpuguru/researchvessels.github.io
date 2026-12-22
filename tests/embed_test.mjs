import {readFileSync} from 'node:fs';
import {fileURLToPath as __f2p} from 'node:url';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
// Core profile iframe embed: demo vessel, real registry id, unknown id, and the operator instructions.
import { start } from './lib.mjs';
const BASE=process.env.BASE||'http://127.0.0.1:8861/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,viewport}=t;
const DASH=/\u2014|\u2013/;
const SNIP='<!-- ResearchVessels.org Core profile embed. Replace DEMO-KAHUNA with a vessel id. -->\n<iframe src="https://researchvessels.org/embed.html?id=DEMO-KAHUNA"\n  title="Core profile: Big Kahuna (fictitious)"\n  width="100%" height="900" style="border:0" loading="lazy"></iframe>';

await viewport(1280,900,false);
await nav('embed.html?id=DEMO-KAHUNA',500);
const demo=await t.waitEv(`(()=>{
  const notice=document.getElementById('embed-notice');
  const root=document.getElementById('embed-root');
  if(!notice||!root)return null;
  const text=root.innerText||'';
  const credit=document.getElementById('embed-credit');
  const a=credit?credit.querySelector('a'):null;
  const csp=(document.querySelector('meta[http-equiv="Content-Security-Policy"]')||{}).content||'';
  return {
    text,
    notice:notice.textContent||'',
    len:/45\\.11/.test(text),
    specs:!!document.getElementById('embed-specs')&&/Key specifications/.test(text)&&/45\\.11 m/.test(text),
    band:!!document.querySelector('.rv-embed-band'),
    listed:/Not listed/.test(text),
    person:/Casey Example/.test(text)&&/marine-ops@example.org/.test(text),
    spy:/SeaSPY2/.test(text),
    credit:credit?credit.textContent:'',
    href:a?a.getAttribute('href'):'',
    target:a?a.getAttribute('target'):'',
    rel:a?a.getAttribute('rel'):'',
    guru:/CPU Guru/i.test(document.documentElement.innerText||''),
    dash:/\\u2014|\\u2013/.test(document.documentElement.innerText||''),
    csp,
    framed:/frame-ancestors\\s+'none'|X-Frame-Options/i.test(csp),
    nav:!!document.querySelector('nav.navbar')
  };
})()`,{timeout:20000});
ok('DEMO-KAHUNA embed shows the fictitious notice, length 45.11, and SeaSPY2',
  demo&&/fictitious/i.test(demo.notice||'')&&/Fictitious demonstration vessel/.test(demo.notice||'')
  &&demo.len&&demo.specs&&demo.band&&demo.listed&&demo.person&&demo.spy&&demo.nav===false,demo&&{notice:demo.notice,len:demo.len,spy:demo.spy,nav:demo.nav,specs:demo.specs,listed:demo.listed,person:demo.person});
ok('embed credit line is the ResearchVessels.org link and names no company',
  demo&&demo.credit==='A feature of ResearchVessels.org'
  &&demo.href==='https://researchvessels.org'&&demo.target==='_blank'&&/(^|\\s)noopener(\\s|$)/.test(demo.rel||'')&&!/noreferrer/.test(demo.rel||'')
  &&demo.guru===false,demo&&{credit:demo.credit,href:demo.href,target:demo.target,rel:demo.rel,guru:demo.guru});
ok('embed page allows framing and its visible text has no em dash or en dash',
  demo&&demo.framed===false&&demo.dash===false&&!/frame-ancestors\\s+'none'/.test(demo.csp||''),demo&&{csp:demo.csp,dash:demo.dash});

await viewport(375,800,true);
await nav('embed.html?id=DEMO-KAHUNA',500);
const narrow=await t.waitEv(`(()=>{
  const notice=document.getElementById('embed-notice');
  if(!notice)return null;
  return {sw:document.documentElement.scrollWidth,cw:document.documentElement.clientWidth,spy:/SeaSPY2/.test(document.body.innerText||'')};
})()`,{timeout:20000});
ok('embed layout at 375 px has no horizontal overflow',narrow&&narrow.spy&&narrow.sw<=narrow.cw+1,narrow);
await viewport(1280,900,false);

await nav('embed.html?id=MV-0423',500);
const real=await t.waitEv(`(()=>{
  const root=document.getElementById('embed-root');
  if(!root||document.getElementById('embed-missing'))return null;
  const text=root.innerText||'';
  if(!/Hugh R\\. Sharp/.test(text))return null;
  return {sharp:/Hugh R\\. Sharp/.test(text),imo:/9388443/.test(text),speed:/12\\.1/.test(text),draft:/2\\.7/.test(text),kahuna:/Big Kahuna|45\\.11/.test(text),banner:!!document.getElementById('embed-notice'),credit:(document.getElementById('embed-credit')||{}).textContent||''};
})()`,{timeout:20000});
ok('a real registry id renders the public prefill (Hugh R. Sharp)',
  real&&real.sharp&&real.imo&&real.speed&&real.draft&&real.kahuna===false&&real.banner===false&&real.credit==='A feature of ResearchVessels.org',real);

await nav('embed.html?id=NOT-A-VESSEL',500);
const missing=await t.waitEv(`(()=>{
  const n=document.getElementById('embed-missing');
  if(!n)return null;
  return {msg:n.textContent,id:(document.getElementById('embed-missing-id')||{}).textContent||''};
})()`,{timeout:20000});
ok('an unknown id shows a short message',
  missing&&missing.msg==='No public Core profile was found for that vessel id.'&&missing.id==='NOT-A-VESSEL',missing);

const xssRaw='<img src=x onerror=alert(1)>';
await nav('embed.html?id='+encodeURIComponent(xssRaw),500);
const xss=await t.waitEv(`(()=>{
  const n=document.getElementById('embed-missing');
  const id=document.getElementById('embed-missing-id');
  if(!n||!id)return null;
  return {
    msg:n.textContent,
    id:id.textContent,
    kids:id.children.length,
    imgs:document.querySelectorAll('img').length,
    badImg:document.querySelectorAll('img[src="x"]').length,
    html:id.innerHTML
  };
})()`,{timeout:20000});
ok('an XSS id param is shown as text and is not executed',
  xss&&xss.msg==='No public Core profile was found for that vessel id.'
  &&xss.id===xssRaw&&xss.kids===0&&xss.imgs===0&&xss.badImg===0
  &&xss.html.includes('&lt;img')&&!xss.html.includes('<img')
  &&(t.T.dialogs||[]).length===0,xss);

await nav('embed-demo.html',800);
const host=await ev(`(()=>{
  const frame=document.querySelector('iframe');
  const h1=(document.querySelector('h1')||{}).textContent||'';
  const intro=(document.querySelector('main p')||{}).textContent||'';
  const top=document.body&&document.body.firstElementChild;
  const back=top&&top.matches('p')?top.querySelector('a'):null;
  return {
    h1,intro,
    src:frame?frame.getAttribute('src'):'',
    title:frame?frame.getAttribute('title'):'',
    guru:/CPU Guru/i.test(document.documentElement.innerText||''),
    dash:/\\u2014|\\u2013/.test(document.documentElement.innerText||''),
    backText:back?back.textContent:'',
    backHref:back?back.getAttribute('href'):'',
    backTarget:back?(back.getAttribute('target')||''):'missing'
  };
})()`);
ok('the demo page shows the Big Kahuna embed in an iframe',
  host&&host.h1==='Embed example: Big Kahuna Core profile'
  &&host.intro==='This page shows how an embedded Core profile looks on another website. Big Kahuna is a fictitious demonstration vessel, and all of its values are demo data.'
  &&host.src==='embed.html?id=DEMO-KAHUNA'
  &&host.title==='Core profile: Big Kahuna (fictitious)'
  &&host.guru===false&&host.dash===false,host);
ok('embed-demo links back to the ResearchVessels.org home page in the same tab',
  host&&host.backText==='Back to ResearchVessels.org home'&&host.backHref==='/'&&host.backTarget==='',host&&{backText:host.backText,backHref:host.backHref,backTarget:host.backTarget});
const framed=await t.waitEv(`(()=>{
  const frame=document.querySelector('iframe.rv-embed-frame');
  const doc=frame&&frame.contentDocument;
  const notice=doc&&doc.getElementById('embed-notice');
  if(!frame||!notice||!doc.getElementById('embed-specs'))return null;
  const docH=doc.documentElement.scrollHeight;
  const frameH=Math.round(frame.getBoundingClientRect().height);
  const hostW=document.documentElement.scrollWidth-document.documentElement.clientWidth;
  return {frameH,docH,hostW,sw:doc.documentElement.scrollWidth,cw:doc.documentElement.clientWidth};
})()`,{timeout:20000});
ok('embed-demo sizes the iframe to the report and does not clip it',
  framed&&framed.frameH+8>=framed.docH&&framed.frameH>=1200&&framed.hostW<=1&&framed.sw<=framed.cw+1,framed);

await nav('operators.html',500);
const ops=await t.waitEv(`(()=>{
  const h=document.getElementById('embed-h');
  const code=document.getElementById('embed-snippet');
  if(!h||!code||!code.textContent)return null;
  const sec=document.getElementById('embed-instructions');
  return {
    h:h.textContent,
    code:code.textContent,
    label:(document.getElementById('embed-snippet-label')||{}).textContent||'',
    btn:(document.getElementById('embed-copy')||{}).textContent||'',
    type:(document.getElementById('embed-copy')||{}).getAttribute('type'),
    sec:sec?sec.innerText:'',
    embedLinks:sec?[...sec.querySelectorAll('a[href]')].filter(a=>/embed(?:-demo)?\\.html/.test(a.getAttribute('href')||'')).map(a=>({
      href:a.getAttribute('href'),
      target:a.getAttribute('target'),
      rel:a.getAttribute('rel')||'',
      opt:a.hasAttribute('data-rv-new-tab')
    })):[],
    guru:/CPU Guru/i.test(sec?sec.innerText:'')
  };
})()`,{timeout:20000});
const newTab=a=>a&&a.target==='_blank'&&/(^|\\s)noopener(\\s|$)/.test(a.rel)&&!/noreferrer/.test(a.rel)&&a.opt===true;
ok('operators.html has the embed heading, label, and iframe snippet',
  ops&&ops.h==='Embed a Core profile on your website'
  &&ops.label==='Iframe code (Big Kahuna example)'
  &&ops.code===SNIP
  &&ops.btn==='Copy'&&ops.type==='button'
  &&/Finding the id:/.test(ops.sec)&&/MV-0423/.test(ops.sec)
  &&/Embeds are open to anyone/.test(ops.sec)
  &&!/Gating:/.test(ops.sec)
  &&!/Cloudflare Worker/.test(ops.sec)
  &&ops.embedLinks&&ops.embedLinks.some(a=>a.href==='embed-demo.html')
  &&ops.embedLinks.every(newTab)
  &&ops.guru===false&&!DASH.test(ops.sec),ops&&{h:ops.h,label:ops.label,btn:ops.btn,code:ops.code,embedLinks:ops.embedLinks});

const copied=await ev(`(async()=>{
  const btn=document.getElementById('embed-copy');
  let called='';
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(s){called=s;return Promise.resolve()}}});
  btn.click();
  await Promise.resolve();
  await Promise.resolve();
  const label=btn.textContent;
  let fallback=false;
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText(){return Promise.reject(new Error('denied'))}}});
  const old=document.execCommand.bind(document);
  document.execCommand=function(cmd){if(cmd==='copy'){fallback=true;return true}return old(cmd)};
  btn.textContent='Copy';
  btn.click();
  await Promise.resolve();
  await Promise.resolve();
  const label2=btn.textContent;
  return {called,label,fallback,label2};
})()`);
ok('the Copy button writes the snippet with navigator.clipboard, then falls back if that fails',
  copied&&copied.called===SNIP&&copied.label==='Copied'&&copied.fallback===true&&copied.label2==='Copied',copied);

const files=['embed.html','embed-demo.html','docs/EMBED.md','assets/core_profile.js'];
const bad=[];
files.forEach(rel=>{
  const text=readFileSync(__ROOT+rel,'utf8');
  if(DASH.test(text))bad.push(rel+' dash');
  if(rel!=='assets/core_profile.js'&&/CPU Guru|cpu-guru\.com/i.test(text))bad.push(rel+' company');
});
if(DASH.test(readFileSync(__ROOT+'tests/embed_test.mjs','utf8')))bad.push('embed test dash');
const opsHtml=readFileSync(__ROOT+'operators.html','utf8');
const block=opsHtml.split('id="embed-instructions"')[1]||'';
if(DASH.test(block))bad.push('operators embed dash');
if(/CPU Guru|cpu-guru\\.com/i.test(block))bad.push('operators embed company');
const embedAnchors=[...block.matchAll(/<a\b[^>]*>/g)].map(m=>m[0]).filter(t=>/href="[^"]*embed(?:-demo)?\.html/.test(t));
if(!embedAnchors.some(t=>/href="embed-demo\.html"/.test(t)))bad.push('operators embed example missing');
embedAnchors.forEach(t=>{
  if(!/\btarget="_blank"/.test(t))bad.push('operators embed target '+t);
  if(!/\brel="noopener"/.test(t))bad.push('operators embed rel '+t);
  if(/noreferrer/.test(t))bad.push('operators embed noreferrer '+t);
  if(!/\bdata-rv-new-tab(?:="true")?/.test(t))bad.push('operators embed opt-in '+t);
});
const embedHtml=readFileSync(__ROOT+'embed.html','utf8');
if(/frame-ancestors\\s+'none'|X-Frame-Options/i.test(embedHtml))bad.push('embed framing blocked');
if(/\\.innerHTML\\s*=/.test(embedHtml))bad.push('embed assigns innerHTML');
ok('new embed files have no em dash, en dash, or CPU Guru mention, and embed.html allows framing',bad.length===0,bad);
ok('embed pages do not log console errors',(t.T.errors||[]).length===0,t.T.errors);

const fails=t.done('embed');
t.close();
process.exit(fails?1:0);
