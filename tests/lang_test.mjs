// Site language is English: html lang, og:locale, JSON-LD inLanguage, and no non-Latin UI outside an allowlist of quoted source strings.
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const SKIP=new Set(['node_modules','tests','archive','.git']);
const NON_LATIN=/[\u0370-\u03FF\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u1100-\u11FF\u1400-\u167F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF\uF900-\uFAFF]/g;
const ALLOW=[
 'アイソバンコンテナ',
 'ラジオゾンデ放球コンテナ',
 'コンテナ類',
 '2025年1月改訂'
];
const LANG_EN=/<html\b[^>]*\slang="en"/i;
const OG_EN=/<meta\s+property="og:locale"\s+content="en"\s*\/?>/i;
const HREFLANG=/hreflang\s*=\s*["']([^"']+)["']/gi;
const IN_LANG=/"inLanguage"\s*:\s*"([^"]+)"/g;

function walk(dir, pred, out=[]){
 for(const name of readdirSync(dir)){
  if(SKIP.has(name))continue;
  const p=path.join(dir,name);
  const st=statSync(p);
  if(st.isDirectory())walk(p,pred,out);
  else if(pred(name,p))out.push(p);
 }
 return out;
}
const rel=p=>path.relative(root,p).split(path.sep).join('/');
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

const htmlFiles=walk(root,(name)=>/\.(html|htm)$/i.test(name));
const langMiss=[],ogMiss=[],hreflangBad=[],inLangBad=[];
const langVals=new Set();
for(const f of htmlFiles){
 const s=readFileSync(f,'utf8');
 const name=rel(f);
 const tag=(s.match(/<html\b[^>]*>/i)||[])[0]||'';
 const lm=tag.match(/\blang\s*=\s*["']([^"']+)["']/i);
 if(lm)langVals.add(lm[1]);
 if(!LANG_EN.test(s))langMiss.push(name+(lm?' lang='+lm[1]:' missing lang'));
 if(!OG_EN.test(s))ogMiss.push(name);
 let m;
 while((m=HREFLANG.exec(s))){
  if(m[1]!=='en'&&m[1]!=='x-default')hreflangBad.push(name+' '+m[1]);
 }
 HREFLANG.lastIndex=0;
 while((m=IN_LANG.exec(s))){
  if(m[1]!=='en')inLangBad.push(name+' '+m[1]);
 }
 IN_LANG.lastIndex=0;
}
ok('found public HTML pages',htmlFiles.length>0,htmlFiles.length);
ok('every HTML file has html lang="en"',langMiss.length===0,langMiss.slice(0,20));
ok('html lang values are only en',[...langVals].join(',')==='en',[...langVals]);
ok('every HTML file has og:locale content="en"',ogMiss.length===0,ogMiss.slice(0,20));
ok('hreflang, when present, is en or x-default',hreflangBad.length===0,hreflangBad);
ok('JSON-LD inLanguage, when present, is en',inLangBad.length===0,inLangBad.slice(0,20));

const gen=readFileSync(root+'tools/build_vessel_pages.py','utf8');
ok('vessel page generator emits lang="en", og:locale en, and inLanguage en',
  gen.includes('<html lang="en">')
  && gen.includes('property="og:locale" content="en"')
  && gen.includes('vehicle["inLanguage"] = "en"')
  && gen.includes('"inLanguage": "en"'),
  null);

const i18nDir=path.join(root,'assets/i18n');
const i18n=readdirSync(i18nDir);
ok('i18n ships only strings.en.js',i18n.length===1&&i18n[0]==='strings.en.js',i18n);
const strings=readFileSync(path.join(i18nDir,'strings.en.js'),'utf8');
ok('i18n comment states English is the site language',strings.includes('English is the site language'));

const vocab=JSON.parse(readFileSync(root+'data/equipment_vocab.json','utf8'));
const langLabels=(vocab.languages||[]).map(row=>Array.isArray(row)?row[1]:row);
const langBad=langLabels.filter(l=>typeof l!=='string'||!/^[A-Za-z]+(?: [A-Za-z]+)?$/.test(l)||NON_LATIN.test(l));
ok('equipment vocab language menu uses English names',langBad.length===0,langBad);
ok('language menu still includes English, Japanese, and Inuktitut as English labels',
  langLabels.includes('English')&&langLabels.includes('Japanese')&&langLabels.includes('Inuktitut')&&!langLabels.includes('日本語'));

function stripAllow(text){
 let t=text;
 for(const a of ALLOW)t=t.split(a).join('');
 return t;
}

const uiFiles=walk(root,(name,p)=>{
 const r=rel(p);
 if(r.startsWith('vessels/'))return false;
 if(r.startsWith('data/')&&!/^data\/(equipment_vocab|vans)\.(json|js)$/.test(r))return false;
 if(/\.(html|htm|js|py)$/i.test(name))return r.startsWith('assets/')||r.startsWith('tools/')||r.startsWith('data/')||!r.includes('/');
 if(name==='equipment_vocab.json'||name==='vans.json')return true;
 return false;
});
uiFiles.push(path.join(root,'globe-anim.html'),path.join(root,'video/index.html'),path.join(root,'assets/i18n/strings.en.js'));
const seen=new Set();
const hits=[];
for(const f of uiFiles){
 if(seen.has(f))continue;
 seen.add(f);
 const r=rel(f);
 if(r.startsWith('vessels/'))continue;
 let s;
 try{s=readFileSync(f,'utf8')}catch{continue}
 const body=stripAllow(s);
 const m=body.match(NON_LATIN);
 if(m)hits.push(r+' '+[...new Set(m)].join(''));
}
ok('non-Latin-script UI strings are only quoted source names on the allowlist',hits.length===0,hits);

const vans=readFileSync(root+'vans.html','utf8');
ok('Mirai guide quoted Japanese names remain as source text',ALLOW.every(a=>vans.includes(a)));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('LANG SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
