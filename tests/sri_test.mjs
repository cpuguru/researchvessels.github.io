// Subresource Integrity on pinned CDN scripts and styles.
// Dev-only. Not linked from the site.
import {createHash} from 'node:crypto';
import {readdirSync, readFileSync, statSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const BASE=process.env.BASE||'';
const SKIP=new Set(['node_modules','tests','archive','.git']);
const CDN=/(?:cdn\.jsdelivr\.net|unpkg\.com)/;
const TAG_RE=/<(?:script|link)\b[^>]*>/gi;
const URL_RE=/https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com)\/[^"'\s>]+/g;
const PINNED=/@(?:\d+\.)+\d+/;
const SRI_RE=/integrity="(sha384-[A-Za-z0-9+/=]+)"/;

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
function assetJsFiles(dir, out=[]){
 for(const name of readdirSync(dir)){
  const p=path.join(dir,name);
  const st=statSync(p);
  if(st.isDirectory())continue;
  if(/\.js$/i.test(name))out.push(p);
 }
 return out;
}
const rel=p=>path.relative(root,p).split(path.sep).join('/');
const sha384=buf=>'sha384-'+createHash('sha384').update(buf).digest('base64');
function isSriNoise(text){
 return /integrity|Failed to find a valid digest|Subresource Integrity|ERR_INTEGRITY/i.test(text||'');
}

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const files=htmlFiles(root);
const miss=[];
const unpinned=[];
const expected=new Map();
for(const f of files){
 const s=readFileSync(f,'utf8');
 const name=rel(f);
 const tags=s.match(TAG_RE)||[];
 for(const tag of tags){
  if(!CDN.test(tag))continue;
  const url=(tag.match(URL_RE)||[])[0];
  if(!url){miss.push(name+' '+tag.slice(0,80));continue}
  if(!PINNED.test(url))unpinned.push(name+' '+url);
  const sri=(tag.match(SRI_RE)||[])[1];
  if(!sri||!/\bcrossorigin="anonymous"/.test(tag))miss.push(name+' '+tag.slice(0,100));
  if(sri){
   const prev=expected.get(url);
   if(prev&&prev!==sri)miss.push(name+' hash mismatch for '+url);
   expected.set(url,sri);
  }
 }
}
ok('found public HTML pages',files.length>0,files.length);
ok('every jsDelivr and unpkg script or stylesheet tag has integrity and crossorigin',miss.length===0,miss);
ok('CDN script and stylesheet URLs pin an exact version',unpinned.length===0,unpinned);

const jsMiss=[];
for(const f of assetJsFiles(path.join(root,'assets'))){
 const s=readFileSync(f,'utf8');
 const name=rel(f);
 const urls=[...s.matchAll(/const\s+([A-Z0-9_]+)='(https:\/\/(?:cdn\.jsdelivr\.net|unpkg\.com)\/[^']+)'/g)];
 if(!urls.length)continue;
 for(const m of urls){
  const key=m[1], url=m[2];
  if(!/\.(js|css)$/.test(url))continue;
  if(!PINNED.test(url))jsMiss.push(name+' unpinned '+url);
  const base=key.endsWith('_URL')?key.slice(0,-4):key;
  const sriRe=new RegExp('const\\s+'+base+'_SRI=\'(sha384-[A-Za-z0-9+/=]+)\'');
  const sri=(s.match(sriRe)||[])[1];
  if(!sri)jsMiss.push(name+' missing '+key+'_SRI for '+url);
  else{
   const prev=expected.get(url);
   if(prev&&prev!==sri)jsMiss.push(name+' hash mismatch for '+url);
   expected.set(url,sri);
  }
 }
}
ok('assets that inject a CDN file also pin sha384 integrity',jsMiss.length===0,jsMiss);
ok('at least Bootstrap and MapLibre are in the pinned set',
  [...expected.keys()].some(u=>u.includes('bootstrap@5.3.9'))
  &&[...expected.keys()].some(u=>u.includes('maplibre-gl@5.24.1'))
  &&![...expected.keys()].some(u=>u.includes('maplibre-gl@4.7.1'))
  &&[...expected.keys()].some(u=>u.includes('pdf-lib@1.17.1')),
  [...expected.keys()]);

const fetched=[];
for(const [url,want] of expected){
 try{
  const r=await fetch(url,{redirect:'follow',headers:{'user-agent':'researchvessels-sri-test'}});
  if(!r.ok){fetched.push(url+' status '+r.status);continue}
  const buf=Buffer.from(await r.arrayBuffer());
  const got=sha384(buf);
  if(got!==want)fetched.push(url+' wanted '+want+' got '+got);
 }catch(err){
  fetched.push(url+' '+((err&&err.message)||err));
 }
}
ok('live sha384 of each pinned CDN file matches the tag or injector',fetched.length===0,fetched);

if(BASE){
 const pages=[];
 const vesselSeen=new Set();
 for(const f of files){
  const name=rel(f);
  if(name.startsWith('vessels/')){
   const s=readFileSync(f,'utf8');
   const kind=s.includes('bootstrap@')?'full':'stub';
   if(vesselSeen.has(kind))continue;
   vesselSeen.add(kind);
  }
  pages.push(name);
 }
 const t=await start({base:BASE.endsWith('/')?BASE:BASE+'/'});
 const {nav,ok:bok,T,close}=t;
 const chromeFail=[];
 try{
  for(const p of pages){
   const wait=/^(map|map_classic|map_prototype|vessel|index|globe-anim|operators)\.html/.test(p)?2200:900;
   await nav(p,wait);
   const hits=[...T.errors,...T.net].filter(isSriNoise);
   if(hits.length)chromeFail.push(p+': '+hits.join(' | '));
  }
 }catch(err){
  chromeFail.push(String(err&&err.message||err));
 }finally{
  close();
 }
 bok('headless Chrome reports no integrity errors on unique public pages',chromeFail.length===0,chromeFail);
 checks.push(...t.R.checks);
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('SRI SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
