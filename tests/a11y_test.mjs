import {fileURLToPath as __f2p} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {start, sleep, AUDIT} from './lib.mjs';
const __ROOT=process.env.SITE||__f2p(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||__f2p(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8831/';
const SHOTS=process.env.SHOTS||__OUT+'shots/';
const axePath=path.join(path.dirname(__f2p(import.meta.url)),'node_modules','axe-core','axe.min.js');
if(!fs.existsSync(axePath)){console.error('axe-core is missing. Run: npm install --prefix tests');process.exit(1)}
const axeSrc=fs.readFileSync(axePath,'utf8');

function htmlFiles(dir){
 const out=[];
 for(const name of fs.readdirSync(dir)){
  const p=path.join(dir,name);
  const st=fs.statSync(p);
  if(st.isDirectory()){if(name==='node_modules'||name==='tests'||name==='archive'||name==='.git')continue;out.push(...htmlFiles(p))}
  else if(/\.(html|htm)$/i.test(name))out.push(p);
 }
 return out;
}
const files=htmlFiles(__ROOT);
const rel=p=>path.relative(__ROOT,p).split(path.sep).join('/');

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,ok,send,viewport}=t;

/* Static security and document checks. These do not depend on the network. */
let sriMiss=[],httpAsset=[],headMiss=[];
for(const f of files){
 const s=fs.readFileSync(f,'utf8');
 const name=rel(f);
 if(!/<html[^>]*\slang="en"/i.test(s))headMiss.push(name+' lang');
 if(!/<title>[^<]+<\/title>/i.test(s))headMiss.push(name+' title');
 if(!/name="referrer"\s+content="strict-origin-when-cross-origin"/.test(s))headMiss.push(name+' referrer');
 if(!/http-equiv="Content-Security-Policy"/.test(s))headMiss.push(name+' csp');
 if(/user-scalable\s*=\s*no|maximum-scale\s*=\s*1\b/i.test(s))headMiss.push(name+' zoom locked');
 if(/<(?:script|link|img)\b[^>]+\b(?:src|href)="http:\/\//i.test(s))httpAsset.push(name);
 const tags=s.match(/<(?:script|link)\b[^>]*>/gi)||[];
 for(const tag of tags){
  if(!/https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com)\//.test(tag))continue;
  if(!/\bintegrity="sha384-[^"]+"/.test(tag)||!/\bcrossorigin="anonymous"/.test(tag))sriMiss.push(name+' '+tag.slice(0,80));
 }
}
ok('every HTML file has lang, a title, a referrer policy, and a CSP meta tag, and zoom is not locked',headMiss.length===0,headMiss);
ok('pinned CDN scripts and styles have integrity and crossorigin',sriMiss.length===0,sriMiss);
ok('no http script, style, or image URLs (mixed content)',httpAsset.length===0,httpAsset);
const app=fs.readFileSync(path.join(__ROOT,'assets/app.js'),'utf8');
ok('shared header has a skip link and the contact address is ships@oceandata.org',/href="#content">Skip to content/.test(app)&&/mailto:ships@oceandata.org/.test(app),null);
const css=fs.readFileSync(path.join(__ROOT,'assets/style.css'),'utf8');
ok('stylesheet defines a darker kicker color, outline-secondary text, and prefers-reduced-motion',/--rv-kicker:#0c7a68/.test(css)&&/--bs-btn-color:#5c636a/.test(css)&&/prefers-reduced-motion:\s*reduce/.test(css),null);
const legacy=fs.readFileSync(path.join(__ROOT,'assets/legacy-redirect.js'),'utf8');
ok('legacy redirects only allow same-site root-relative targets',/function safeTarget/.test(legacy)&&/location\.replace\(target\)/.test(legacy)&&!/location\.replace\([^)]*param\(/.test(legacy),null);

const PAGES=[
 ['index.html',2200],
 ['vessels.html',1800],
 ['vessel.html?id=MV-0423',2800],
 ['map.html',2200],
 ['fleet.html',1800],
 ['operators.html',1600],
 ['resources.html',1600],
 ['about.html',1200],
 ['guide.html',1200],
 ['data-freshness.html',1200],
 ['platforms.html',1800],
 ['platform.html?id=whoi-alvin',2000],
 ['institutions.html',1600],
 ['institution.html?id=ud',1600],
 ['uncrewed.html',1800],
 ['equipment-search.html',1400],
 ['manuals.html',1400],
 ['data-standards.html',1400],
 ['ship-time.html',1400],
 ['vans.html',1400],
 ['schedule.html',1800],
 ['vehicle_condition_form.html',1800],
 ['404.html',600],
];
const AXE=`axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']},resultTypes:['violations']}).then(res=>({n:res.violations.reduce((a,v)=>a+v.nodes.length,0),rules:res.violations.map(v=>({id:v.id,impact:v.impact,n:v.nodes.length,sample:(v.nodes[0]&&v.nodes[0].target||[]).join(' ')}))}))`;
let axeNodes=0;const axeDetail=[];
for(const [p,wait] of PAGES){
 await nav(p,wait);
 const ready=await ev('typeof axe==="function"||typeof axe==="object"');
 if(!ready||ready.__err)await t.send('Runtime.evaluate',{expression:axeSrc,returnByValue:true});
 const r=await t.send('Runtime.evaluate',{expression:AXE,awaitPromise:true,returnByValue:true});
 const val=r.result&&r.result.result&&r.result.result.value;
 const n=val&&typeof val.n==='number'?val.n:-1;
 axeNodes+=Math.max(0,n);
 if(n!==0)axeDetail.push({p,n,rules:val&&val.rules,err:val?null:(r.result&&r.result.exceptionDetails&&r.result.exceptionDetails.text)});
}
ok('axe-core reports no WCAG 2.2 AA violations on the main pages',axeNodes===0,{nodes:axeNodes,detail:axeDetail});
console.log('AXE_NODES '+axeNodes);

await nav('fleet.html',1500);
const fleet=await ev(`(()=>{const g=document.getElementById('bars');const b=g&&g.querySelector('.rv-fbar');const th=[...document.querySelectorAll('table thead th')];const cap=document.querySelector('table caption');return {role:g&&g.getAttribute('role'),label:g&&g.getAttribute('aria-label'),n:g?g.querySelectorAll('.rv-fbar').length:0,fill:!!(b&&b.querySelector('.rv-fbar-fill')),w:b?Math.round(b.getBoundingClientRect().width):0,h:b?Math.round(b.getBoundingClientRect().height):0,scopes:th.map(x=>x.getAttribute('scope')),cap:cap&&cap.textContent};})()`);
ok('fleet chart is a labelled group of year buttons with a 24px target, and the ship table has column headers and a caption',fleet&&fleet.role==='group'&&/Enter or Space/.test(fleet.label||'')&&fleet.n===25&&fleet.fill&&fleet.w>=24&&fleet.h>=24&&fleet.scopes.every(s=>s==='col')&&/Ships for (the organization|all organizations)/.test(fleet.cap||''),fleet);

await nav('vessel.html?id=MV-0423',2500);
const vessel=await ev(`(()=>{const m=document.getElementById('map');const th=[...document.querySelectorAll('#crows')].length? [...document.querySelectorAll('table caption, table thead th')].length:0;const caps=[...document.querySelectorAll('caption')].map(c=>c.textContent);const scopes=[...document.querySelectorAll('table thead th')].map(x=>x.getAttribute('scope'));return {role:m&&m.getAttribute('role'),described:m&&m.getAttribute('aria-describedby'),text:document.getElementById('map-text')&&document.getElementById('map-text').textContent,caps,badScope:scopes.filter(s=>s!=='col')};})()`);
ok('vessel map is a labelled region with a text alternative, and cruise tables use column headers',vessel&&vessel.role==='region'&&vessel.described==='map-text'&&/text version of this map/.test(vessel.text||'')&&vessel.caps.some(c=>/Legacy cruise schedule/.test(c))&&vessel.badScope.length===0,vessel);
const can=await ev(`document.querySelector('link[rel="canonical"]')&&document.querySelector('link[rel="canonical"]').getAttribute('href')`);
ok('interactive vessel page sets a canonical to the matching static record',can==='https://researchvessels.org/vessels/MV-0423.html',can);

await nav('map_classic.html',2200);
let map=await ev(`(()=>{const m=document.getElementById('map');return {role:m&&m.getAttribute('role'),label:m&&m.getAttribute('aria-label'),list:!!document.getElementById('trk-recent'),path:location.pathname};})()`);
for(let i=0;i<20&&!(map&&map.role==='region'&&map.list);i++){await sleep(200);map=await ev(`(()=>{const m=document.getElementById('map');return {role:m&&m.getAttribute('role'),label:m&&m.getAttribute('aria-label'),list:!!document.getElementById('trk-recent'),path:location.pathname};})()`)}
ok('where-were-ships map is a labelled region and keeps a text list of cruises',map&&map.role==='region'&&/lists below the map/.test(map.label||'')&&map.list===true,map);

await nav('about.html',800);
const links=await ev(AUDIT);
ok('about page external links use target=_blank and rel=noopener, and owned domains stay in this tab',links&&links.ext>0&&links.ext===links.extOk&&links.intBad===0,links);
const mail=await ev(`document.querySelector('footer a[href="mailto:ships@oceandata.org"]')&&document.querySelector('a.visually-hidden-focusable[href="#content"]')&&document.querySelector('main#content')&&document.documentElement.lang`);
ok('about page has the skip link, a main landmark, lang, and ships@oceandata.org',mail==='en',mail);
const ft=await ev(`(()=>{
  const f=document.querySelector('footer');
  if(!f)return {none:true};
  const as=[...f.querySelectorAll('a')].map(a=>({t:a.textContent.trim(),h:a.getAttribute('href'),tg:a.getAttribute('target')||'',rel:a.getAttribute('rel')||''}));
  const nav=f.querySelector('nav');
  const extBad=as.filter(a=>/^https?:/.test(a.h||'')&&(a.tg!=='_blank'||!/\\bnoopener\\b/.test(a.rel)));
  const want=[['About','about.html'],['License','about.html#license'],['Cite this','about.html#license'],['Contact','mailto:ships@oceandata.org']];
  const paypal=as.filter(a=>a.h==='https://paypal.me/theCPUGuru');
  return {as,label:nav&&nav.getAttribute('aria-label'),mail:[...f.querySelectorAll('a[href="mailto:ships@oceandata.org"]')].length,extBad:extBad.length,want:want.every(([t,h])=>as.some(a=>a.t===t&&a.h===h)),more:['manuals.html','data-standards.html','ship-time.html','schedule.html'].every(h=>as.some(a=>a.h===h)),paypal,beer:/buy me a beer/i.test(f.textContent||'')};
})()`);
ok('shared footer has About, License, Cite this, contact, and the existing resource links',ft&&!ft.none&&ft.want&&ft.more&&ft.mail>=1&&ft.extBad===0&&ft.label,ft);
ok('shared footer has a quiet PayPal support link that opens in a new tab',ft&&ft.paypal&&ft.paypal.length===1&&/^support it on PayPal/.test(ft.paypal[0].t)&&ft.paypal[0].tg==='_blank'&&/\bnoopener\b/.test(ft.paypal[0].rel)&&!ft.beer,ft&&ft.paypal);

await nav('vehicle_condition_form.html',1500);
const ac=await ev(`({insp:document.getElementById('f-inspector')&&document.getElementById('f-inspector').getAttribute('autocomplete'),so:document.getElementById('f-so_name')&&document.getElementById('f-so_name').getAttribute('autocomplete')})`);
ok('condition form name fields expose autocomplete=name',ac&&ac.insp==='name'&&ac.so==='name',ac);

await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
await nav('index.html',800);
const motion=await ev(`getComputedStyle(document.querySelector('.card-lift')).transitionProperty`);
ok('prefers-reduced-motion turns off card hover motion',motion==='none',motion);
await send('Emulation.setEmulatedMedia',{features:[]});

const NARROW=['index.html','vessels.html','fleet.html','map.html','about.html','operators.html','resources.html','platforms.html','vans.html','ship-time.html'];
const wide=[];
await viewport(320,800,true);
for(const p of NARROW){
 await nav(p,1200);
 const d=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
 if(!(typeof d==='number'&&d<=1))wide.push(p+':'+(d&&d.__err?d.__err:d));
}
ok('main pages reflow at 320px without a horizontal page scrollbar',wide.length===0,wide);

const fails=t.done('a11y');
t.close();
process.exit(fails?1:0);
