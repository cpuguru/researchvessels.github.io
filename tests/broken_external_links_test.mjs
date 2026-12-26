// Spec form alternate source URLs and the 2026-12-26 R2R project_url edits. No browser.
import {readFileSync, readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const fold=s=>String(s||'').replace(/\u2014/g,'-').replace(/\u2013/g,'-').trim();
const isHttp=s=>/^https?:\/\//i.test(s);

const pagesPy=readFileSync(root+'tools/build_vessel_pages.py','utf8');
const specJs=readFileSync(root+'assets/specform.js','utf8');
const overlay=JSON.parse(readFileSync(root+'data/sources/specs_curated.json','utf8'));
const specs=JSON.parse(readFileSync(root+'data/vessel_specs.json','utf8'));
ok('generator and spec form keep full http source URLs',
  /if re\.match\(r"\(\?i\)\^https\?:\/\/", text\):\n        return text/.test(pagesPy)
  &&/if\(\/\^https\?:\\\/\\\/\/i\.test\(t\)\)return pdfText\(t\);/.test(specJs)
  &&!/return text\[:80\]/.test(pagesPy.split('def specform_alt_source',2)[1].split('def specform_alternates',1)[0].split('if re.match',2)[0])
);
ok('changed generator and spec form files have no em or en dash',!DASH.test(pagesPy)&&!DASH.test(specJs));

function altSources(field){
  const raw=field&&field.alternates;
  const items=Array.isArray(raw)?raw:(raw&&typeof raw==='object'?[raw]:[]);
  const out=[];
  for(const item of items){
    if(!item||typeof item!=='object')continue;
    const src=fold(item.source||item.source_url||item.source_name||'');
    if(src)out.push(src);
  }
  return out;
}

const truncated=[],mismatch=[],missing=[],longUrls=[];
let urlCount=0,pageCount=0;
for(const name of readdirSync(root+'vessels').filter(n=>/^MV-\d+\.html$/.test(n)).sort()){
  const html=readFileSync(root+'vessels/'+name,'utf8');
  const m=html.match(/<script type="application\/json" id="rv-specform-prefill">([\s\S]*?)<\/script>/);
  if(!m)continue;
  pageCount++;
  const prefill=JSON.parse(m[1]);
  const vid=prefill.vessel_id;
  const overlayFields=((overlay.vessels||{})[vid]||{}).fields||{};
  const specFields=((specs.vessels||{})[vid]||{}).fields||{};
  for(const [key,conf] of Object.entries(prefill.confirm||{})){
    const full=[...altSources(overlayFields[key]),...altSources(specFields[key])];
    for(const alt of conf.alternates||[]){
      const src=fold(alt&&alt.source);
      if(!isHttp(src))continue;
      urlCount++;
      if(src.length>80)longUrls.push(vid+'.'+key);
      const exact=full.includes(src);
      const prefix=full.find(f=>isHttp(f)&&f.startsWith(src)&&f!==src);
      if(prefix)truncated.push({vid,key,src,full:prefix});
      else if(!exact)mismatch.push({vid,key,src,full});
      if(!exact&&!prefix)missing.push({vid,key,src});
    }
  }
}
ok('every vessel page with a spec form was scanned',pageCount>1000,pageCount);
ok('no alternate source URL in rv-specform-prefill is truncated',truncated.length===0,truncated);
ok('every alternate source URL matches its full source URL',mismatch.length===0&&missing.length===0,{mismatch,missing});
ok('the seven previously truncated alternate source URLs are now longer than 80 characters',
  longUrls.includes('MV-0876.area_of_operations')
  &&longUrls.includes('MV-0112.gross_tonnage_itc')
  &&longUrls.includes('MV-0112.speed_kn')
  &&longUrls.includes('MV-0138.area_of_operations')
  &&longUrls.filter(x=>x.startsWith('MV-0923.')).length>=3,
  longUrls);

const sandbox={window:{},document:{querySelectorAll(){return[]},scripts:[],getElementById(){return null},createElement(){return{addEventListener(){},set src(_){}}}},location:{href:'https://researchvessels.org/',pathname:'/'},URL};
sandbox.window=sandbox;
vm.createContext(sandbox);
vm.runInContext(specJs,sandbox);
const longUrl='https://www.whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications/';
const cmap=sandbox.RV_SPECFORM.confirmationMap({},{
  speed_kn:{needs_operator_confirmation:true,alternates:[{value:11,unit:'kn',source:longUrl}]},
  home_port:{needs_operator_confirmation:true,alternates:[{value:'Woods Hole',source_name:'A'.repeat(90)}]}
},{});
ok('specform.js confirmationMap keeps a full alternate source URL',
  cmap&&cmap.speed_kn&&cmap.speed_kn.alternates&&cmap.speed_kn.alternates[0]
  &&cmap.speed_kn.alternates[0].source===longUrl
  &&longUrl.length>80,
  cmap&&cmap.speed_kn);
ok('specform.js confirmationMap still caps a long non-URL source label',
  cmap&&cmap.home_port&&cmap.home_port.alternates&&cmap.home_port.alternates[0]
  &&cmap.home_port.alternates[0].source==='A'.repeat(80),
  cmap&&cmap.home_port);

const r2rRaw=readFileSync(root+'data/r2r.js','utf8');
const r2rCtx={window:{}};
vm.createContext(r2rCtx);
vm.runInContext(r2rRaw,r2rCtx);
const r2r=r2rCtx.window.RV_R2R;
ok('data/r2r.js parses',r2r&&r2r.vessels&&r2r.vessels['MV-0112']&&r2r.vessels['MV-0894']&&r2r.vessels['MV-0423']);

const expected={
  'RB0905':'https://archive.oceanexplorer.noaa.gov/explorations/09lophelia/',
  'RB1007':'https://archive.oceanexplorer.noaa.gov/explorations/10lophelia/',
  'RB1303':'https://archive.oceanexplorer.noaa.gov/explorations/13midatlantic/',
  'AT20':'https://usclivar.org/',
  'RB0801':'https://usclivar.org/',
  'RB1002':'https://usclivar.org/',
  'RB1102':'https://usclivar.org/',
  'RB1304':'https://usclivar.org/',
  'RB1307':'https://usclivar.org/',
  'RB1503':'https://usclivar.org/',
  'RB1202':'https://web.archive.org/web/20141122192415/http://continentalshelf.gov:80/missions/12missions/12atlanticsurvey.html',
  'RB1204':'https://web.archive.org/web/20130518121105/http://saga.pmel.noaa.gov/Field/WACS/index.html',
  'AT15-66':'https://web.archive.org/web/20250906132455/https://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/',
  'AT18-07':'https://web.archive.org/web/20250906132455/https://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/',
  'AT26-03':'https://web.archive.org/web/20250906132455/https://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/',
  'AT26-18':'https://web.archive.org/web/20250906132455/https://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/',
  'RB1501':'https://web.archive.org/web/20191014010358/http://www.esrl.noaa.gov/psd/calwater/'
};
const habIds=['HRS080621CB','HRS080720CB','HRS090509CB','HRS090621CB','HRS100511CB','HRS100608CB','HRS100622CB','HRS110511CB','HRS110607CB','HRS110620CB','HRS120601CB','HRS120615CB','HRS120627CB','HRS1308','HRS1309','HRS1310','HRS1411','HRS1413','HRS1417','HRS1506','HRS1507','HRS1508','HRS1606'];
const moveIds=['HRS060329EW','HRS060610EW','HRS060714EW','HRS061107EW','HRS070216EW'];
const habUrl='https://web.archive.org/web/20230601150438/https://habcam.whoi.edu/';
for(const id of habIds)expected[id]=habUrl;

function cruiseMap(){
  const out={};
  for(const rec of Object.values(r2r.vessels||{})){
    const f=rec.crf||[];
    const iId=f.indexOf('id'),iName=f.indexOf('name'),iUrl=f.indexOf('project_url');
    for(const row of rec.cr||[]){
      out[row[iId]]={name:row[iName],url:row[iUrl]||''};
    }
  }
  return out;
}
const cruises=cruiseMap();
const bad=[];
for(const [id,url] of Object.entries(expected)){
  if(!cruises[id]||cruises[id].url!==url)bad.push({id,got:cruises[id],want:url});
}
ok('edited R2R project_url values match the 2026-12-26 replacements',bad.length===0,bad);
ok('MOVE cruise names stay and project_url is empty',
  moveIds.every(id=>cruises[id]&&cruises[id].url===''&&/MOVE/.test(cruises[id].name)),
  moveIds.map(id=>cruises[id]));
ok('HabCam cruise names stay',
  habIds.every(id=>cruises[id]&&/HabCam/.test(cruises[id].name)),
  habIds.filter(id=>!cruises[id]||!/HabCam/.test(cruises[id].name)));

const gone=[
  'http://oceanexplorer.noaa.gov/explorations/09lophelia/',
  'http://oceanexplorer.noaa.gov/explorations/10lophelia/',
  'http://oceanexplorer.noaa.gov/explorations/13midatlantic/',
  'http://www.usclivar.org/',
  'http://continentalshelf.gov/missions/12missions/12atlanticsurvey.html',
  'http://habcam.whoi.edu/',
  'http://saga.pmel.noaa.gov/Field/WACS/',
  'http://www.darkenergybiosphere.org/research-activities/major-field-sites/juan-de-fuca/',
  'http://www.esrl.noaa.gov/psd/calwater/',
  'http://www.virusecology.org/MOVE/'
];
ok('the ten original HTTP project_url strings are gone from data/r2r.js',
  gone.every(u=>!r2rRaw.includes('"'+u+'"')),
  gone.filter(u=>r2rRaw.includes('"'+u+'"')));

const review=readFileSync(root+'data/review/r2r_project_urls_2026-12-26.md','utf8');
ok('dated review note records every original URL and has no em or en dash',
  !DASH.test(review)
  &&gone.every(u=>review.includes(u))
  &&review.includes('https://usclivar.org/')
  &&review.includes('Cleared to empty string'),
  review.slice(0,80));
ok('submit.js API base URL was left unchanged',
  readFileSync(root+'assets/submit.js','utf8').includes('https://researchvessels-api.dougwhite.workers.dev'));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('broken_external_links_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
