// Static /api/v1 JSON and GeoJSON: matches data/, validates, no raw positions. No browser.
import {readFileSync, existsSync, readdirSync, statSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const DASH=/\u2013|\u2014/;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
/* SHA-256 of lowercase words that must not appear. The words themselves are not stored. */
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

function walkCoords(geom, visit){
 if(!geom||typeof geom!=='object')return;
 if(geom.type==='Point'){visit(geom.coordinates);return}
 if(geom.type==='LineString'){(geom.coordinates||[]).forEach(visit);return}
 if(geom.type==='MultiLineString'){(geom.coordinates||[]).forEach(line=>(line||[]).forEach(visit));return}
}

function geojsonProblems(doc){
 if(!doc||doc.type!=='FeatureCollection'||!Array.isArray(doc.features))return ['not a FeatureCollection'];
 const bad=[];
 for(const f of doc.features){
  if(!f||f.type!=='Feature'){bad.push('not a Feature');break}
  const g=f.geometry;
  if(!g||!['Point','LineString','MultiLineString'].includes(g.type)){bad.push('geometry '+(g&&g.type));break}
  walkCoords(g,p=>{
   if(!Array.isArray(p)||p.length<2||!Number.isFinite(p[0])||!Number.isFinite(p[1]))bad.push('coord');
   else if(Math.abs(p[0])>180||Math.abs(p[1])>90)bad.push('range');
  });
  if(bad.length>8)break;
 }
 return bad;
}

function read(rel){return readFileSync(path.join(root,rel))}
function readText(rel){return read(rel).toString('utf8')}

let selfOut='', selfCode=0, checkOut='', checkCode=0;
try{selfOut=execFileSync('python3',[root+'tools/build_api_v1.py','--self-test'],{encoding:'utf8'})}
catch(err){selfCode=err.status||1;selfOut=String(err.stdout||'')+String(err.stderr||err)}
try{checkOut=execFileSync('python3',[root+'tools/build_api_v1.py','--check'],{encoding:'utf8'})}
catch(err){checkCode=err.status||1;checkOut=String(err.stdout||'')+String(err.stderr||err)}

ok('generator --self-test passes',selfCode===0&&/SELF-TEST OK/.test(selfOut),selfOut.slice(-300));
ok('generator --check passes',checkCode===0&&/build_api_v1: no change/.test(checkOut),checkOut.slice(-300));

const vesselsSrc=read('data/vessels.json');
const platformsSrc=read('data/platforms.json');
const cruiseSrc=read('data/cruise_lines.json');
const vesselsApi=read('api/v1/vessels.json');
const platformsApi=read('api/v1/platforms.json');
const cruiseApi=read('api/v1/cruise_lines.geojson');
ok('api/v1/vessels.json is the same bytes as data/vessels.json',Buffer.compare(vesselsSrc,vesselsApi)===0,{src:vesselsSrc.length,api:vesselsApi.length});
ok('api/v1/platforms.json is the same bytes as data/platforms.json',Buffer.compare(platformsSrc,platformsApi)===0,{src:platformsSrc.length,api:platformsApi.length});
ok('api/v1/cruise_lines.geojson is the same bytes as data/cruise_lines.json',Buffer.compare(cruiseSrc,cruiseApi)===0,{src:cruiseSrc.length,api:cruiseApi.length});

const vessels=JSON.parse(vesselsApi.toString('utf8'));
const platforms=JSON.parse(platformsApi.toString('utf8'));
const cruise=JSON.parse(cruiseApi.toString('utf8'));
const index=JSON.parse(readText('api/v1/index.json'));
const tracks=JSON.parse(readText('api/v1/tracks/index.json'));
ok('vessels.json is a public registry array',Array.isArray(vessels)&&vessels.length>0&&vessels.every(v=>v&&typeof v.id==='string'));
ok('platforms.json keeps the public platforms list',Array.isArray(platforms.platforms)&&platforms.platforms.length===152&&platforms.license==='CC BY 4.0');
ok('cruise_lines.geojson is a FeatureCollection whose features match data/',cruise.type==='FeatureCollection'&&Array.isArray(cruise.features)&&cruise.features.length===928);
ok('index.json has version, generated timestamp, and the site license',
  index.schema==='rv-api/1'&&index.version==='1'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(index.generated)
  &&index.license==='CC BY 4.0'&&index.attribution==='Data compiled by Doug White / researchvessels.org'
  &&index.license_url==='https://creativecommons.org/licenses/by/4.0/'
  &&Array.isArray(index.endpoints)&&index.endpoints.map(e=>e.id).join()==='index,vessels,vessel_status,platforms,cruise_lines,tracks');

const vesselFields=new Set();
vessels.forEach(v=>Object.keys(v||{}).forEach(k=>vesselFields.add(k)));
const listed=new Set(index.endpoints.find(e=>e.id==='vessels').fields||[]);
ok('index.json documents the vessel fields present in data/vessels.json',
  [...vesselFields].every(k=>listed.has(k))&&[...listed].every(k=>vesselFields.has(k))
  &&index.endpoints.find(e=>e.id==='vessels').count===vessels.length);

ok('cruise_lines.geojson validates as GeoJSON',geojsonProblems(cruise).length===0,geojsonProblems(cruise).slice(0,6));

const aisLayer=tracks.layers.find(l=>l.id==='worldwide_ais_2021_2025');
const cruiseLayer=tracks.layers.find(l=>l.id==='cruise_navigation');
const man=JSON.parse(readText('data/ais_tracks/manifest.json'));
const aisIds=Object.keys(man.by_vessel_id||{}).sort();
ok('tracks catalog names the 2021-2025 worldwide AIS set and points at data/ais_tracks/',
  aisLayer&&aisLayer.title==='the 2021-2025 worldwide AIS set'&&aisLayer.copied===false
  &&aisLayer.count===aisIds.length&&aisIds.length===26
  &&aisLayer.tracks.every(t=>t.copied===false&&t.href===man.by_vessel_id[t.vessel_id].replace(/^tracks\//,'/data/ais_tracks/tracks/')&&existsSync(path.join(root,t.href.slice(1)))),
  {count:aisLayer&&aisLayer.count,sample:aisLayer&&aisLayer.tracks[0]});
ok('AIS track files are not duplicated under api/v1/tracks/',
  aisLayer.tracks.every(t=>!existsSync(path.join(root,'api/v1/tracks',path.basename(t.href)))));

const trackIndex=JSON.parse(readText('data/track_index.json'));
const cruiseIds=Object.keys(trackIndex.tracks||{}).sort();
ok('imported cruise tracks are GeoJSON copies of the public JS twins',
  cruiseLayer&&cruiseLayer.copied===true&&cruiseLayer.count===cruiseIds.length&&cruiseIds.length===40
  &&cruiseIds.every(id=>{
    const href=path.join(root,'api/v1/tracks',id+'.geojson');
    const js=readText(trackIndex.tracks[id].file);
    const sandbox={window:{}};
    vm.runInNewContext(js,sandbox,{filename:trackIndex.tracks[id].file});
    const fromJs=sandbox.window.RV_TRACKS[id];
    const fromApi=JSON.parse(readText('api/v1/tracks/'+id+'.geojson'));
    const problems=geojsonProblems(fromApi);
    return existsSync(href)&&problems.length===0&&JSON.stringify(fromApi)===JSON.stringify(fromJs)
      &&cruiseLayer.tracks.some(t=>t.vessel_id===id&&t.href==='/api/v1/tracks/'+id+'.geojson');
  }),
  {ids:cruiseIds,layer:cruiseLayer&&cruiseLayer.tracks});

const ops=readText('operators.html');
const apiStart=ops.indexOf('Your data, back to you');
const apiEnd=ops.indexOf('id="embed-instructions"');
const apiSec=apiStart>=0&&apiEnd>apiStart?ops.slice(apiStart,apiEnd):'';
const laterStart=ops.indexOf('Ideas for later (not available now)');
const laterSec=laterStart>=0?ops.slice(laterStart):'';
ok('operators.html describes live static files and still-planned query endpoints',
  /<h3 class="h5 card-title">Public data API<\/h3>/.test(apiSec)
  &&apiSec.includes('Live now (static files)')
  &&apiSec.includes('GET /api/v1/index.json')
  &&apiSec.includes('GET /api/v1/vessels.json')
&&apiSec.includes('GET /api/v1/vessel_status.json')
  &&apiSec.includes('GET /api/v1/platforms.json')
  &&apiSec.includes('GET /api/v1/cruise_lines.geojson')
  &&apiSec.includes('GET /api/v1/tracks/index.json')
  &&apiSec.includes('the 2021-2025 worldwide AIS set')
  &&apiSec.includes('href="api/v1/index.json"')
  &&apiSec.includes('href="api/v1/README.md"')
  &&laterSec.includes('Still planned (not static files)')
  &&laterSec.includes('GET /api/v1/vessels?operator=')
  &&laterSec.includes('POST /api/v1/changes')
  &&laterSec.includes('None of that is live')
  &&!apiSec.includes('Still planned (not static files)')
  &&!/Proposed API \(read is public/.test(ops));
ok('operators API section external license link uses target=_blank rel=noopener',(()=>{
  const tags=apiSec.match(/<a\b[^>]*>/g)||[];
  const ext=tags.filter(t=>/https:\/\//.test(t));
  return ext.length>0&&ext.every(t=>/target="_blank"/.test(t)&&/\brel="noopener"/.test(t)&&!/noreferrer/.test(t));
})());
ok('operators API section does not write data with innerHTML',!/innerHTML/.test(apiSec)&&!/innerHTML/.test(laterSec));

const authored=[
 'tools/build_api_v1.py',
 'api/v1/README.md',
 'api/v1/index.json',
 'api/v1/tracks/index.json',
 'tests/api_v1_test.mjs'
];
const dashHits=authored.filter(rel=>DASH.test(readText(rel)));
if(DASH.test(apiSec)||DASH.test(laterSec))dashHits.push('operators.html API section');
ok('new API copy has no em dash or en dash',dashHits.length===0,dashHits);

const vendorHits=authored.filter(rel=>namesProvider(readText(rel)));
if(namesProvider(apiSec)||namesProvider(laterSec))vendorHits.push('operators.html API section');
ok('new API copy does not name a blocked vendor',vendorHits.length===0,vendorHits);
ok('catalog copy uses the 2021-2025 worldwide AIS set',
  readText('api/v1/index.json').includes('the 2021-2025 worldwide AIS set')
  &&readText('api/v1/README.md').includes('the 2021-2025 worldwide AIS set')
  &&readText('api/v1/tracks/index.json').includes('the 2021-2025 worldwide AIS set'));

function collectHrefs(obj,out=[]){
 if(Array.isArray(obj))obj.forEach(v=>collectHrefs(v,out));
 else if(obj&&typeof obj==='object'){
  for(const [k,v] of Object.entries(obj)){
   if(['href','source','source_dir','manifest'].includes(k)&&typeof v==='string')out.push(v);
   else collectHrefs(v,out);
  }
 }
 return out;
}
const hrefs=[...collectHrefs(index),...collectHrefs(tracks)];
ok('API catalog hrefs do not include raw positions or U.S. waters year files',
  hrefs.every(h=>!/positions\.json/.test(h)&&!/^\/data\/ais\//.test(h)&&h!=='/data/ais')
  &&hrefs.some(h=>h.startsWith('/data/ais_tracks/')),
  hrefs.filter(h=>/ais|positions/.test(h)).slice(0,8));

function listApiFiles(dir, out=[]){
 for(const name of readdirSync(dir)){
  const p=path.join(dir,name);
  if(statSync(p).isDirectory())listApiFiles(p,out);
  else out.push(p);
 }
 return out;
}
const apiFiles=existsSync(path.join(root,'api/v1'))?listApiFiles(path.join(root,'api/v1')):[];
ok('api/v1 has no positions file and no AIS year-file copies',
  apiFiles.every(p=>!/positions/i.test(p)&&!/data\/ais\//.test(p))
  &&!apiFiles.some(p=>/IMO\d{7}\.json$/.test(p)));

const headers=readText('_headers');
ok('_headers allows cross-origin GET for /api/v1 on Cloudflare Pages',
  /\/api\/v1\/\*/.test(headers)&&/Access-Control-Allow-Origin: \*/.test(headers));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('api_v1_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
