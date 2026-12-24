// ICES SHIPC 2026-12-08 fills and class 31 additions. No browser.
import {execFileSync} from 'node:child_process';
import {readFileSync, existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const read=rel=>readFileSync(root+rel,'utf8');

let self='';
try{self=execFileSync('python3',[root+'tools/apply_ices_shipc.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('apply self-test passes',/SELF-TEST OK/.test(self));

const vessels=JSON.parse(read('data/vessels.json'));
const jsRaw=read('data/vessels.js');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'vessels.js'});
const fromJs=sandbox.window.RV_VESSELS;
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
const extra=JSON.parse(read('data/vessel_extra.json'));
const extraV=extra.vessels||{};
const status=JSON.parse(read('data/vessel_status.json')).vessels||{};
const applied=JSON.parse(read('data/review/ices_shipc_applied.json'));
const sources=JSON.parse(read('data/id_sources.json'));
const newShips=vessels.filter(v=>v.id>='MV-1204'&&v.id<='MV-1423');
const icesN=vessels.filter(v=>v.ices).length;
const formerN=vessels.filter(v=>v.ices_former).length;

ok('vessels.js matches vessels.json',JSON.stringify(fromJs)===JSON.stringify(vessels));
ok('directory includes MV-1204 through MV-1423 except alias MV-1249',
  vessels.length>=1479&&newShips.length===219&&newShips[0].id==='MV-1204'&&newShips[newShips.length-1].id==='MV-1423'
  &&!by['MV-1249']&&new Set(vessels.map(v=>v.id)).size===vessels.length
  &&newShips.every(v=>v.id!=='MV-1249'));
ok('ICES and ices_former counts after the SHIPC pass are at least the #142 totals',icesN>=698&&formerN>=62,{icesN,formerN});
ok('MV-1249 is an alias of MV-0060 and is not a live directory, map, or api/v1 ship',
  extra.aliases&&extra.aliases['MV-1249']==='MV-0060'
  &&typeof extra.alias_notes['MV-1249']==='string'&&extra.alias_notes['MV-1249'].includes('alias')
  &&!by['MV-1249']&&!extraV['MV-1249']&&!status['MV-1249']
  &&by['MV-0060']&&by['MV-0060'].imo==='9524645'&&by['MV-0060'].ices==='29AJ'&&by['MV-0060'].cs==='EASE'
  &&vessels.filter(v=>String(v.imo)==='9524645').map(v=>v.id).join()==='MV-0060'
  &&existsSync(root+'vessels/MV-1249.html')
  &&/merged into MV-0060/.test(read('vessels/MV-1249.html'))
  &&/\/vessels\/MV-0060\.html/.test(read('vessels/MV-1249.html'))
  &&/<meta name="robots" content="noindex">/.test(read('vessels/MV-1249.html')));
ok('id_sources.json after snapshot stays the 2026-12-04 crosswalk',
  sources.as_of==='2026-12-04'&&sources.counts.after.ices===393);

ok('step 1 filled 17 empty ICES codes including Aade 06AE and Ferrel 33WW',
  applied.counts.ices_fills===17&&by['MV-0003'].ices==='06AE'&&by['MV-0318'].ices==='33WW'
  &&by['MV-0247'].ices==='31JD'&&by['MV-0335'].ices==='18FC'&&by['MV-0610'].ices==='18MH');
ok('step 1 filled 9 IMOs and 3 call signs, Ferrel former call sign WTEZ',
  applied.counts.imo_fills===9&&applied.counts.cs_fills===3&&applied.counts.cs_former_fills===1
  &&by['MV-0338'].imo==='8717025'&&by['MV-0338'].cs==='JHOK'
  &&by['MV-0318'].cs==='WDD2305'&&by['MV-0318'].cs_former==='WTEZ'
  &&by['MV-0318'].ices_former&&by['MV-0318'].ices_former.includes('318L'));
ok('named collisions still held after the issue 141 review were not overwritten',
  by['MV-0772'].ices===undefined&&by['MV-0772'].ices_former===undefined&&by['MV-0708'].ices===undefined
  &&by['MV-0247'].ices==='31JD'&&!(by['MV-0247'].ices_former||[]).includes('32I1')
  &&by['MV-0046'].ices==='06A6'&&by['MV-0622'].ices==='06M3'
  &&by['MV-0121'].ices==='082G'&&by['MV-1003'].ices==='06BE'
  &&by['MV-0051'].ices==='32MW'
  &&by['MV-0655'].ices==='KEMT'&&by['MV-0680'].ices==='SV16'
  &&by['MV-0772'].cs==='CWBH');
ok('issue 141 review: Lee 314J with former 572N, Clupea (Germany) 06JR with former 06JS, Discoverer 39DD and IMO 9928293',
  by['MV-0563'].ices==='314J'&&(by['MV-0563'].ices_former||[]).join()==='572N'
  &&by['MV-0563'].imo==='8428466'&&by['MV-0563'].cs==='NDXA'
  &&by['MV-0218'].ices==='06JR'&&(by['MV-0218'].ices_former||[]).join()==='06JS'&&by['MV-0218'].cs==='DBFN'
  &&by['MV-0262'].ices==='39DD'&&by['MV-0262'].imo==='9928293'&&by['MV-0262'].status==='Under Construction'
  &&vessels.filter(v=>String(v.imo)==='9928293').map(v=>v.id).join()==='MV-0262');
ok('issue 141 review: former codes 14AI, 58B4, 58PD and 18PK, 31M7 on the matching hull only',
  (by['MV-0051'].ices_former||[]).join()==='14AI'
  &&by['MV-0390'].ices==='58AA'&&(by['MV-0390'].ices_former||[]).join()==='58B4'
  &&by['MV-0814'].ices==='58DI'&&(by['MV-0814'].ices_former||[]).join()==='58PD,18PK'
  &&by['MV-0651'].ices==='33MI'&&(by['MV-0651'].ices_former||[]).join()==='31M7');
ok('issue 141 review: wrong legacy European fills 3175 and 74EX removed from the Philippines ships',
  by['MV-0880'].ices===undefined&&by['MV-0880'].ices_former===undefined&&by['MV-0880'].country==='Philippines'
  &&by['MV-0305'].ices===undefined&&by['MV-0305'].ices_former===undefined&&by['MV-0305'].country==='Philippines'
  &&!vessels.some(v=>v.ices==='3175'||(v.ices_former||[]).includes('3175'))
  &&!vessels.some(v=>v.ices==='74EX'||(v.ices_former||[]).includes('74EX'))
  &&by['MV-0594']&&by['MV-0594'].ices===undefined);
ok('issue 141 review: held list records a disposition for every held group',
  ['## Disposition of every held group (issue 141 review)','Applied in this PR','Removed from #159 fills','Parked','platforms.json']
    .every(t=>read('data/review/ices_shipc_held.md').includes(t)));
ok('R2R blank IMOs and Onnuri were not filled from SHIPC',
  ['MV-0207','MV-0264','MV-0341','MV-0466','MV-0698','MV-1133','MV-1156'].every(id=>by[id].imo===undefined)
  &&by['MV-0754'].imo==='9011583'&&by['MV-0890'].imo==='8128747');

ok('new ships are class 31 sourced records with a valid IMO and 4-character ICES',
  newShips.every(v=>v.src==='ICES SHIPC'&&/^\d{7}$/.test(v.imo)&&/^[0-9A-Z]{4}$/.test(v.ices)
    &&v.type==='Vessel'&&v.vehicle_class==='ship')
  &&applied.counts.new_ships===220&&applied.counts.shipc_class31_imo_rows===239
  &&applied.counts.unique_imos===220
  &&applied.counts.new_listed===147&&applied.counts.new_historic===73);
ok('historic new ships are directory out of service and overlay Retired; no-end-date ships are Listed not Active',
  newShips.every(v=>{
    const st=status[v.id];
    if(!st)return false;
    if(st.status==='Retired')return v.legacy_status==='out of service'&&v.status==='Retired'&&/Historic vessels are kept/.test(st.status_basis||'');
    if(st.status==='Listed')return v.legacy_status==='active'&&v.status==='Listed'&&/not marked Active from ICES listing alone/.test(st.status_basis||'');
    return false;
  })&&newShips.every(v=>status[v.id].status!=='Active')
  &&newShips.filter(v=>status[v.id].status==='Retired').length===73
  &&newShips.filter(v=>status[v.id].status==='Listed').length===146);
ok('new and filled records carry ICES sources on extra identifiers',
  extraV['MV-0003']&&extraV['MV-0003'].identifiers.some(x=>x.label==='ICES platform code'&&x.value==='06AE'&&/C17\/current\/06AE\//.test(x.source_url))
  &&extraV['MV-0318']&&extraV['MV-0318'].identifiers.some(x=>x.label==='Former ICES platform code'&&x.value==='318L')
  &&extraV['MV-1204']&&extraV['MV-1204'].sources.some(s=>/ICES SHIPC/.test(s.title))
  &&extraV['MV-1423']&&extraV['MV-1423'].specs.some(s=>s.label==='Decommissioned'));
ok('static pages exist for the new id range and ices_former is rendered on static pages',
  existsSync(root+'vessels/MV-1204.html')&&existsSync(root+'vessels/MV-1423.html')
  &&/Former ICES platform code/.test(read('tools/build_vessel_pages.py')));
ok('new text has no em or en dash',
  !DASH.test(read('tools/apply_ices_shipc.py'))
  &&!DASH.test(read('data/review/ices_shipc_applied.json'))
  &&!DASH.test(read('data/review/ices_shipc_held.md'))
  &&!DASH.test(read('data/sources/ices_shipc/README.md'))
  &&!DASH.test(extra.alias_notes['MV-1249']||'')
  &&newShips.every(v=>!DASH.test(JSON.stringify(v))&&!DASH.test(JSON.stringify(extraV[v.id]||{}))&&!DASH.test(JSON.stringify(status[v.id]||{}))));

const BASE=process.env.BASE;
if(BASE){
  const {start}=await import('./lib.mjs');
  const t=await start({base:BASE});
  const {ev,nav,ok:okb,close}=t;
  const specs=async()=>ev(`(()=>{const dts=[...document.querySelectorAll('#specs-dl dt')];const row=l=>{const i=dts.findIndex(d=>d.textContent===l);if(i<0)return null;const dd=dts[i].nextElementSibling;const a=dd.querySelector('a');return {text:dd.textContent,href:a?a.getAttribute('href'):'',target:a?a.getAttribute('target'):'',rel:a?a.getAttribute('rel'):''}};const status=[...document.querySelectorAll('[data-status]')].map(el=>el.getAttribute('data-status'));return {labels:dts.map(d=>d.textContent),ices:row('ICES platform code'),former:row('Former ICES platform code'),cs:row('Call sign'),imo:row('IMO'),status}})()`);
  await nav('vessel.html?id=MV-0318',2000);
  let ferrel=null;
  for(let i=0;i<20;i++){ferrel=await specs();if(ferrel&&ferrel.ices)break;await new Promise(r=>setTimeout(r,250))}
  okb('Ferrel interactive page shows 33WW, former 318L, and call sign WDD2305',
    ferrel&&ferrel.ices&&ferrel.ices.href.endsWith('/33WW/')&&ferrel.ices.target==='_blank'&&/noopener/.test(ferrel.ices.rel||'')
    &&ferrel.former&&ferrel.former.href.endsWith('/318L/')&&String(ferrel.cs&&ferrel.cs.text||'').includes('WDD2305'),ferrel);
  await nav('vessel.html?id=MV-1204',1800);
  let ems=null;
  for(let i=0;i<20;i++){ems=await specs();if(ems&&ems.ices)break;await new Promise(r=>setTimeout(r,250))}
  okb('EMS interactive page is Listed with ICES 06EM and is not Active',
    ems&&ems.ices&&ems.ices.href.endsWith('/06EM/')&&(ems.status||[]).includes('Listed')&&!(ems.status||[]).includes('Active'),ems);
  await nav('vessel.html?id=MV-1423',1800);
  let sea=null;
  for(let i=0;i<20;i++){sea=await specs();if(sea&&sea.ices)break;await new Promise(r=>setTimeout(r,250))}
  okb('Sea Searcher interactive page is Retired with ICES PASS',
    sea&&sea.ices&&sea.ices.href.endsWith('/PASS/')&&(sea.status||[]).includes('Retired'),sea);
  await nav('vessels/MV-1204.html',1200);
  let staticEms=null;
  for(let i=0;i<10;i++){
    staticEms=await ev(`(()=>{const dts=[...document.querySelectorAll('dt')];const val=l=>{const i=dts.findIndex(d=>d.textContent===l);return i<0?'':dts[i].nextElementSibling.textContent};const ices=dts.findIndex(d=>d.textContent==='ICES platform code');const a=ices<0?null:dts[ices].nextElementSibling.querySelector('a');return {status:val('Status'),ices:val('ICES platform code'),href:a?a.getAttribute('href'):'',target:a?a.getAttribute('target'):'',rel:a?a.getAttribute('rel'):''}})()`);
    if(staticEms&&staticEms.ices)break;
    await new Promise(r=>setTimeout(r,200));
  }
  okb('EMS static page lists ICES 06EM in a new tab and stays Listed',
    staticEms&&String(staticEms.ices).includes('06EM')&&/Listed/.test(staticEms.status||'')
    &&staticEms.target==='_blank'&&/noopener/.test(staticEms.rel||''),staticEms);
  await nav('vessel.html?id=MV-1249',1800);
  let aliasLive=null;
  for(let i=0;i<20;i++){
    aliasLive=await ev(`(()=>{const h=document.querySelector('h1');const dts=[...document.querySelectorAll('#specs-dl dt')];const row=l=>{const i=dts.findIndex(d=>d.textContent===l);if(i<0)return '';const dd=dts[i].nextElementSibling;return dd?dd.textContent:''};return {h1:h?h.textContent:'',imo:row('IMO'),ices:row('ICES platform code'),href:location.href}})()`);
    if(aliasLive&&aliasLive.imo)break;
    await new Promise(r=>setTimeout(r,250));
  }
  okb('MV-1249 interactive page resolves to MV-0060 Angeles Alvarino',
    aliasLive&&/9524645/.test(String(aliasLive.imo||''))&&/29AJ/.test(String(aliasLive.ices||''))
    &&/Alvar/.test(String(aliasLive.h1||'')),aliasLive);
  await nav('vessels/MV-1249.html',1800);
  let aliasStub=null;
  for(let i=0;i<15;i++){
    aliasStub=await ev(`(()=>{const can=document.querySelector('link[rel="canonical"]');const h=document.querySelector('h1');return {href:location.href,canonical:can?can.getAttribute('href'):'',title:document.title,h1:h?h.textContent:''}})()`);
    if(aliasStub&&(/MV-0060/.test(aliasStub.href||'')||/MV-0060/.test(aliasStub.canonical||'')))break;
    await new Promise(r=>setTimeout(r,200));
  }
  okb('MV-1249 static stub redirects to the MV-0060 vessel page',
    aliasStub&&(/MV-0060/.test(aliasStub.href||'')||/MV-0060/.test(aliasStub.canonical||''))
    &&/Alvar/.test(String(aliasStub.h1||aliasStub.title||'')),aliasStub);
  checks.push(...t.R.checks);
  close();
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('ices_shipc_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
