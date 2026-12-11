// Generated vessel pages must not carry an executable inline script, and no
// public page may use an on* event-handler attribute. application/json and
// application/ld+json script islands are data, not scripts.
import {readFileSync, readdirSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const BASE=process.env.BASE||'';
const SKIP=new Set(['node_modules','tests','archive','.git']);
const DATA_TYPES=new Set(['application/json','application/ld+json']);
const SRC_RE=/\bsrc\s*=/i;
const TYPE_RE=/\btype\s*=\s*["']([^"']+)["']/i;
const ON_RE=/\son[a-z]+\s*=/i;

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const rel=p=>path.relative(root,p).split(path.sep).join('/');

function htmlFiles(dir, out=[]){
  for(const name of readdirSync(dir)){
    if(SKIP.has(name))continue;
    const p=path.join(dir,name);
    const st=statSync(p);
    if(st.isDirectory())htmlFiles(p,out);
    else if(/\.(html|htm)$/i.test(name))out.push(p);
  }
  return out;
}

function executableInline(html){
  const found=[];
  for(const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
    const attrs=m[1]||'';
    if(SRC_RE.test(attrs))continue;
    const type=(attrs.match(TYPE_RE)||[])[1];
    if(type&&DATA_TYPES.has(type.trim().toLowerCase()))continue;
    const body=(m[2]||'').replace(/\s+/g,' ').trim().slice(0,80);
    found.push(body||'(empty)');
  }
  return found;
}

function handlerAttrs(html){
  const stripped=html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi,'');
  const hits=[];
  for(const tag of stripped.match(/<[^>]+>/g)||[]){
    const m=tag.match(ON_RE);
    if(m)hits.push(m[0].trim());
  }
  return hits;
}

function scriptSrc(html){
  const csp=(html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]*)"/i)||[])[1]||'';
  return (csp.match(/(?:^|;)\s*script-src\s+([^;]+)/)||[])[1]||'';
}

const files=htmlFiles(root);
const vessels=files.filter(f=>rel(f).startsWith('vessels/'));
const inlineBad=[];
const cspBad=[];
const onBad=[];
for(const f of vessels){
  const s=readFileSync(f,'utf8');
  const name=rel(f);
  const inline=executableInline(s);
  if(inline.length)inlineBad.push(name+' '+inline[0]);
  const src=scriptSrc(s);
  if(/\bunsafe-inline\b/.test(src))cspBad.push(name);
}
for(const f of files){
  const hits=handlerAttrs(readFileSync(f,'utf8'));
  if(hits.length)onBad.push(rel(f)+' '+hits.join(','));
}

ok('found generated vessel pages',vessels.length>1000,vessels.length);
ok('no generated vessel page has an executable inline script',inlineBad.length===0,inlineBad.slice(0,12));
ok('generated vessel pages drop unsafe-inline from script-src',cspBad.length===0,cspBad.slice(0,12));
ok('no public page has an on* handler attribute',onBad.length===0,onBad);

const boot=readFileSync(path.join(root,'assets/specform-boot.js'),'utf8');
const nosubmit=readFileSync(path.join(root,'assets/form-nosubmit.js'),'utf8');
ok('spec form boot loads specform.js and writes status with textContent',
  boot.includes("s.src='/assets/specform.js'")&&boot.includes('textContent')&&!/innerHTML|insertAdjacentHTML/.test(boot));
ok('filter forms cancel submit with preventDefault',
  nosubmit.includes("addEventListener('submit'")&&nosubmit.includes('preventDefault')&&!/innerHTML|insertAdjacentHTML/.test(nosubmit));

if(BASE){
  const t=await start({base:BASE});
  const {ev,nav,ok:bok,T,done,close}=t;
  const cspNoise=text=>/Content Security Policy|Refused to execute inline|Refused to run the JavaScript URL/i.test(text||'');
  async function quiet(page){
    await nav(page,1200);
    const bad=(T.errors||[]).filter(cspNoise);
    bok(page+' has no inline-script CSP violation',bad.length===0,bad);
  }
  await quiet('vessels/MV-0112.html');
  const bootState=await ev(`(()=>{
    const s=[...document.scripts].find(el=>/specform-boot\\.js$/.test(el.getAttribute('src')||''));
    const btn=document.getElementById('rv-specform-download');
    return {src:s?s.getAttribute('src'):'',btn:!!btn,inline:[...document.scripts].some(el=>!el.src&&el.type!=='application/json'&&el.type!=='application/ld+json')};
  })()`);
  bok('Atlantis page loads the external spec form boot script',
    bootState&&bootState.src==='/assets/specform-boot.js'&&bootState.btn&&bootState.inline===false,bootState);

  const forms=['vessels.html','institutions.html','platforms.html','operators.html','schedule.html','equipment-search.html'];
  for(const page of forms){
    await nav(page,1200);
    const result=await ev(`(()=>{
      const form=document.querySelector('form[data-rv-nosubmit]');
      if(!form)return {ok:false,reason:'missing form'};
      const before=location.href;
      const ev=new Event('submit',{bubbles:true,cancelable:true});
      const proceeded=form.dispatchEvent(ev);
      return {ok:!proceeded&&location.href===before&&!form.hasAttribute('onsubmit'),href:location.href};
    })()`);
    bok(page+' cancels submit and stays on the page',result&&result.ok===true,result);
    const bad=(T.errors||[]).filter(cspNoise);
    bok(page+' reports no inline-script CSP violation',bad.length===0,bad);
  }
  await quiet('about.html');
  for(const c of checks)bok(c.name,c.pass,c.info);
  const code=done('CSP INLINE');
  close();
  process.exit(code?1:0);
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('CSP INLINE SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
