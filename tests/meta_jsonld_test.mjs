// Open Graph / Twitter cards on top-level pages and Dataset JSON-LD on data downloads and About.
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const SITE='https://researchvessels.org';
const OG_IMAGE=SITE+'/assets/hero-sharp.jpg';
const OG_KEYS=['og:title','og:description','og:url','og:type','og:image','og:site_name'];
const TW_KEYS=['twitter:card','twitter:title','twitter:description','twitter:image'];
const SKIP_TOP=new Set([
  '404.html','about_ships.html','faq.html','globe-anim.html','non_research_ships.html',
  'ship_details.html','ship_info.html','thank-you.html','tracks.html','vessel_form.html'
]);
const DATASETS=['vessel-registry','platforms','schedules','cruise-lines','tracks'];
const trackIndex=JSON.parse(readFileSync(path.join(root,'data/track_index.json'),'utf8'));
const trackFiles=['/data/track_index.json'].concat(
  Object.keys(trackIndex.tracks||{}).sort().map(id=>'/'+(trackIndex.tracks[id].file||'')),
  ['/data/expeditions_MV-0751.js']
);
const FILES={
  'vessel-registry':['/data/vessels.json'],
  platforms:['/data/platforms.json'],
  schedules:['/data/schedules.json'],
  'cruise-lines':['/data/cruise_lines.json'],
  tracks:trackFiles
};

function htmlFiles(dir, out=[]){
  for(const name of readdirSync(dir)){
    if(name==='vessels'||name==='tests'||name==='node_modules'||name==='.git'||name==='archive')continue;
    const p=path.join(dir,name);
    const st=statSync(p);
    if(st.isDirectory())continue;
    if(name.endsWith('.html'))out.push(name);
  }
  return out;
}

function prop(html, key){
  const m=html.match(new RegExp('<meta property="'+key+'" content="([^"]*)"'));
  if(m)return m[1];
  const n=html.match(new RegExp('<meta name="'+key+'" content="([^"]*)"'));
  return n?n[1]:null;
}

function jsonLdBlocks(html){
  const out=[];
  const re=/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g;
  let m;
  while((m=re.exec(html)))out.push(m[1]);
  return out;
}

function datasetsFrom(html){
  const nodes=[];
  for(const raw of jsonLdBlocks(html)){
    let obj;
    try{obj=JSON.parse(raw)}catch(e){return {error:String(e),nodes:[]}}
    if(obj&&obj['@graph'])nodes.push(...obj['@graph']);
    else if(obj)nodes.push(obj);
  }
  return {error:null,nodes:nodes.filter(n=>n&&n['@type']==='Dataset')};
}

const top=htmlFiles(root).filter(n=>!SKIP_TOP.has(n));
ok('top-level content pages found',top.includes('index.html')&&top.includes('data.html')&&top.includes('about.html'),top.length);

const missingOg=[];
const badCanon=[];
const dashPages=[];
for(const name of top){
  const html=readFileSync(path.join(root,name),'utf8');
  if(DASH.test(html.split('<body')[0]||html))dashPages.push(name);
  const robots=(html.match(/<meta name="robots" content="([^"]*)"/)||[])[1];
  if(robots&&/noindex/.test(robots))continue;
  const canon=(html.match(/<link rel="canonical" href="([^"]*)"/)||[])[1]||'';
  /* platform.html and institution.html set rel=canonical in script for a valid record id, the same way vessel.html rewrites its link. A static tag would collapse every ?id= URL onto one page. */
  if(name==='platform.html'||name==='institution.html'){
    if(canon)badCanon.push(name+' still has a static canonical: '+canon);
    if(!/querySelector\('link\[rel="canonical"\]'\)/.test(html)||!/can\.setAttribute\('href',href\)/.test(html))badCanon.push(name+' missing dynamic canonical');
  }else if(name!=='vessel.html'&&(!canon.startsWith(SITE+'/')&&canon!==SITE+'/'))badCanon.push(name+':'+canon);
  if(name==='vessel.html'&&prop(html,'og:url')!==SITE+'/vessel.html')badCanon.push('vessel og:url '+prop(html,'og:url'));
  const miss=OG_KEYS.filter(k=>!prop(html,k)).concat(TW_KEYS.filter(k=>!prop(html,k)));
  if(prop(html,'og:image')!==OG_IMAGE)miss.push('og:image-value');
  if(prop(html,'og:site_name')!=='ResearchVessels.org')miss.push('og:site_name-value');
  if(prop(html,'og:type')!=='website')miss.push('og:type-value');
  if(prop(html,'twitter:card')!=='summary_large_image')miss.push('twitter:card-value');
  const url=prop(html,'og:url');
  if(url&&!url.startsWith(SITE+'/')&&url!==SITE+'/')miss.push('og:url-host');
  if(miss.length)missingOg.push(name+':'+miss.join(','));
}
ok('canonical URLs use https://researchvessels.org/',badCanon.length===0,badCanon);
ok('every indexable top-level page has Open Graph and Twitter tags',missingOg.length===0,missingOg);
ok('top-level heads have no em or en dash',dashPages.length===0,dashPages);

const platformsHtml=readFileSync(path.join(root,'platforms.html'),'utf8');
const institutionsHtml=readFileSync(path.join(root,'institutions.html'),'utf8');
const institutionHtml=readFileSync(path.join(root,'institution.html'),'utf8');
const publicTitles=[
  [(platformsHtml.match(/<title>([^<]*)<\/title>/)||[])[1],prop(platformsHtml,'og:title'),prop(platformsHtml,'twitter:title')],
  [(institutionsHtml.match(/<title>([^<]*)<\/title>/)||[])[1],prop(institutionsHtml,'og:title'),prop(institutionsHtml,'twitter:title')],
  [(institutionHtml.match(/<title>([^<]*)<\/title>/)||[])[1],prop(institutionHtml,'og:title'),prop(institutionHtml,'twitter:title')]
];
ok('platform and institution titles do not say (draft)',publicTitles.every(row=>row.every(t=>t&&!/\(draft\)/i.test(t))),publicTitles);
ok('platforms meta description does not advertise draft',
  [prop(platformsHtml,'description'),prop(platformsHtml,'og:description'),prop(platformsHtml,'twitter:description')]
    .every(t=>t&&!/draft/i.test(t))
  &&/Unknown values are left blank/.test(prop(platformsHtml,'description')||''));

const dataHtml=readFileSync(path.join(root,'data.html'),'utf8');
const aboutHtml=readFileSync(path.join(root,'about.html'),'utf8');
const dataLd=datasetsFrom(dataHtml);
const aboutLd=datasetsFrom(aboutHtml);
ok('data.html JSON-LD parses',!dataLd.error,dataLd.error);
ok('about.html JSON-LD parses',!aboutLd.error,aboutLd.error);

function byId(nodes){
  const m=new Map();
  for(const n of nodes){
    const id=String(n['@id']||'');
    m.set(id.replace(SITE+'/#',''),n);
  }
  return m;
}
const dataMap=byId(dataLd.nodes);
const aboutMap=byId(aboutLd.nodes);
ok('data.html describes the five public datasets',DATASETS.every(id=>dataMap.has(id)),[...dataMap.keys()]);
ok('about.html describes the same five datasets',DATASETS.every(id=>aboutMap.has(id)),[...aboutMap.keys()]);

const distFails=[];
const licenseFails=[];
const aisFails=[];
for(const id of DATASETS){
  const n=dataMap.get(id);
  if(!n)continue;
  if(n.license!=='https://creativecommons.org/licenses/by/4.0/')licenseFails.push(id+':'+n.license);
  if(!n.creator||n.creator.name!=='Doug White')licenseFails.push(id+':creator');
  if(!String(n.url||'').startsWith(SITE+'/'))licenseFails.push(id+':url');
  let dist=n.distribution;
  if(!Array.isArray(dist))dist=dist?[dist]:[];
  const urls=dist.map(d=>d.contentUrl||'');
  const expected=FILES[id].map(p=>SITE+p);
  for(const u of expected){
    if(!urls.includes(u))distFails.push(id+' missing '+u);
  }
  for(const u of urls){
    if(!u.startsWith(SITE+'/data/'))distFails.push(id+' bad host '+u);
    const rel=u.slice(SITE.length+1);
    if(!statSync(path.join(root,rel)).isFile())distFails.push(id+' missing file '+rel);
    if(/\/data\/ais\//.test(u)||/positions\.json/.test(u))aisFails.push(u);
  }
  const blob=JSON.stringify(n).toLowerCase();
  // AIS vendor-name screening happens in the private pre-merge review.
  if(/\bvesselconnect\b/.test(blob))aisFails.push(id+' forbidden name');
  if(id==='cruise-lines'&&!String(n.description).includes('the 2021-2025 worldwide AIS set'))aisFails.push('cruise-lines wording');
}
ok('license, creator, and dataset urls match the site',licenseFails.length===0,licenseFails);
ok('distribution entries point at real files under data/',distFails.length===0,distFails);
ok('JSON-LD omits raw AIS files and vendor names',aisFails.length===0,aisFails);
ok('data.html links the download files',FILES.tracks.every(p=>dataHtml.includes(p.slice(1)))&&dataHtml.includes('data/vessels.json'));
ok('about.html points at Data downloads',dataHtml.includes('data.html')||aboutHtml.includes('href="data.html"'));

const sharpTour=readFileSync(path.join(root,'panotour/rvhrsharp/index.html'),'utf8');
const sharpHead=sharpTour.split('<body')[0]||sharpTour;
const SHARP_TITLE='R/V Hugh R. Sharp | OceanBytes panoramic tour';
const SHARP_DESC='Panoramic tour of R/V Hugh R. Sharp.';
const SHARP_URL=SITE+'/panotour/rvhrsharp/';
const sharpMiss=[];
if((sharpHead.match(/<link rel="canonical" href="([^"]*)"/)||[])[1]!==SHARP_URL)sharpMiss.push('canonical');
if(prop(sharpHead,'description')!==SHARP_DESC)sharpMiss.push('description');
if(/Photographs by|Doug White|Lisa Tossey|3DVista/.test(prop(sharpHead,'description')||''))sharpMiss.push('photo-credit');
if(prop(sharpHead,'og:title')!==SHARP_TITLE)sharpMiss.push('og:title');
if(prop(sharpHead,'og:description')!==SHARP_DESC)sharpMiss.push('og:description');
if(prop(sharpHead,'og:url')!==SHARP_URL)sharpMiss.push('og:url');
if(prop(sharpHead,'og:image')!==OG_IMAGE)sharpMiss.push('og:image');
if(prop(sharpHead,'og:site_name')!=='ResearchVessels.org')sharpMiss.push('og:site_name');
if(prop(sharpHead,'og:type')!=='website')sharpMiss.push('og:type');
if(prop(sharpHead,'twitter:card')!=='summary_large_image')sharpMiss.push('twitter:card');
if(prop(sharpHead,'twitter:title')!==SHARP_TITLE)sharpMiss.push('twitter:title');
if(prop(sharpHead,'twitter:description')!==SHARP_DESC)sharpMiss.push('twitter:description');
if(prop(sharpHead,'twitter:image')!==OG_IMAGE)sharpMiss.push('twitter:image');
if(DASH.test(sharpHead))sharpMiss.push('dash');
ok('Sharp panotour head matches the Endeavour metadata pattern',sharpMiss.length===0,sharpMiss);

const endeavourTour=readFileSync(path.join(root,'panotour/endeavour/index.html'),'utf8');
ok('Endeavour panotour keeps its canonical URL',
  (endeavourTour.match(/<link rel="canonical" href="([^"]*)"/)||[])[1]===SITE+'/panotour/endeavour/');

const sitemap=readFileSync(path.join(root,'sitemap.xml'),'utf8');
ok('sitemap lists both panotour URLs',
  sitemap.includes(SITE+'/panotour/endeavour/</loc>')
  && sitemap.includes(SITE+'/panotour/rvhrsharp/</loc>'));

const vesselSample=readFileSync(path.join(root,'vessels/MV-0112.html'),'utf8');
ok('generated vessel pages include og:image, og:site_name, and twitter:card',
  prop(vesselSample,'og:image')===OG_IMAGE
  &&prop(vesselSample,'og:site_name')==='ResearchVessels.org'
  &&prop(vesselSample,'twitter:card')==='summary_large_image'
  &&(vesselSample.match(/<link rel="canonical" href="([^"]*)"/)||[])[1]===SITE+'/vessels/MV-0112.html');

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('meta_jsonld_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
