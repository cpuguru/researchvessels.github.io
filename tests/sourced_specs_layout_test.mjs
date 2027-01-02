// Sourced specifications layout: grouping, provenance, no data lost.
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {start} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const __OUT=process.env.RV_OUT||fileURLToPath(new URL('out/',import.meta.url));
const BASE=process.env.BASE||'http://127.0.0.1:8877/';
const SHOTS=process.env.SHOTS||__OUT+'shots/sourced_specs/';
const DASH=/\u2014|\u2013/;
const BEFORE_DT=3292;
// 3352 before 2026-12-11. Four per-value source links on MV-1419 cited only the dead C17 BHFM concept page. Those hrefs are gone. The values stay.
// 3348 before 2026-12-15. Sixteen new timeline source links sit in this span: Belgica 5, Falkor (too) 3, Investigator 5, Nuyina 3.
// 3364 before 2026-12-22. Six sourced rows left the Sharp and Daiber pages after the Stage A overlay corrections.
// 3173 values and 3358 source links before 2027-01-01. Nine sourced extra rows on MV-1567 to MV-1572.
// 3182 values and 3367 source links before the 2027-01-01 duplicate merges. Nine sourced extra rows moved onto the canonical pages.
// 3191 values and 3376 source links before the second 2027-01-01 duplicate merges.
// 3204 values and 3389 source links before Sogen Maru MV-1573.
// 3225 values and 3410 source links before historic Coriolis MV-1574.
// 3230 values and 3415 source links before the 12 GLODAP and CARINA ships.
// 3279 values and 3464 source links before the 3 Line P ships and the MV-1132 probable note.
const BEFORE_SRC=3477;

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});

let fieldsSelf='';
try{fieldsSelf=execFileSync('python3',[root+'tools/vessel_spec_fields.py','--self-test'],{encoding:'utf8'})}
catch(e){fieldsSelf=(e.stdout||'')+(e.stderr||'');console.log(fieldsSelf);process.exit(1)}
ok('catalog grouping self-test passes',/vessel_spec_fields SUMMARY: (\d+)\/\1 passed$/.test(fieldsSelf.trim().split('\n').pop()),fieldsSelf.trim().split('\n').pop());

let pagesSelf='';
try{pagesSelf=execFileSync('python3',[root+'tools/build_vessel_pages.py','--self-test'],{encoding:'utf8'})}
catch(e){pagesSelf=(e.stdout||'')+(e.stderr||'');console.log(pagesSelf);process.exit(1)}
ok('vessel page grouping self-test passes',/SELF-TEST OK/.test(pagesSelf),pagesSelf.trim().split('\n').slice(-3));

const pyRaw=fs.readFileSync(root+'tools/vessel_spec_fields.py','utf8');
const buildRaw=fs.readFileSync(root+'tools/build_vessel_pages.py','utf8');
const viewRaw=fs.readFileSync(root+'assets/vessel_specs_view.js','utf8');
const cssRaw=fs.readFileSync(root+'assets/style.css','utf8');
ok('new grouping code has no em or en dash',![pyRaw,buildRaw,viewRaw].some(t=>DASH.test(t)));
ok('view still uses text nodes and safeUrl',/RV\.h\(/.test(viewRaw)&&/safeUrl/.test(viewRaw)&&!/innerHTML/.test(viewRaw));
ok('view groups into Bootstrap cards',/data-spec-group/.test(viewRaw)&&/card-header py-2 bg-body-tertiary/.test(viewRaw));
ok('generator groups into Bootstrap cards',/data-spec-group/.test(buildRaw)&&/sourced_specs_html/.test(buildRaw));
ok('source list is rendered',/sourced-specs-sources/.test(buildRaw)&&/sourced-specs-sources/.test(viewRaw));
ok('sourced spec CSS uses theme tokens',/rv-sourced-specs/.test(cssRaw)&&!/#([0-9a-fA-F]{3,8})/.test((cssRaw.split('Sourced spec values')[1]||'').split('@media print')[0]));

function specChunk(html){
  if(!html.includes('rv-sourced-specs'))return '';
  let chunk=html.split('rv-sourced-specs').slice(1).join('rv-sourced-specs');
  if(chunk.includes('id="eq-underway"'))chunk=chunk.split('id="eq-underway"')[0];
  return chunk;
}
function dtCount(html){return (specChunk(html).match(/<dt\b/g)||[]).length}
function srcCount(html){return (specChunk(html).match(/>source<\/a>/g)||[]).length}

const dir=path.join(root,'vessels');
let totalDt=0,totalSrc=0,pages=0,missingGroup=0,missingSrcList=0;
const files=fs.readdirSync(dir).filter(n=>/^MV-\d+\.html$/.test(n));
for(const name of files){
  const html=fs.readFileSync(path.join(dir,name),'utf8');
  const chunk=specChunk(html);
  if(!chunk)continue;
  pages++;
  totalDt+=dtCount(html);
  totalSrc+=srcCount(html);
  if(!/data-spec-group=/.test(chunk))missingGroup++;
  // MV-1419 still renders the spec values. Its only per-value source URL was the dead concept, so the in-section source list is omitted. The page source line keeps the plain text label.
  if(!/sourced-specs-sources/.test(chunk)&&name!=='MV-1419.html')missingSrcList++;
}
ok('pages with sourced specs still have grouped cards',pages>0&&missingGroup===0,{pages,missingGroup});
ok('pages with sourced specs include a source list',pages>0&&missingSrcList===0,{pages,missingSrcList});
ok('rendered spec value count matches the quality-pass dump',totalDt===BEFORE_DT,{totalDt,BEFORE_DT,pages});
ok('per-value source links match the quality-pass dump',totalSrc===BEFORE_SRC,{totalSrc,BEFORE_SRC});

const atlantis=fs.readFileSync(path.join(dir,'MV-0112.html'),'utf8');
const atl=specChunk(atlantis);
ok('Atlantis groups Dimensions, Laboratories, and Science support',
  /data-spec-group="dimensions"/.test(atl)&&/data-spec-group="labs"/.test(atl)&&/data-spec-group="science_support"/.test(atl)
  &&/ROV support/.test(atl)&&/Sources differ; operator confirmation requested/.test(atl));
ok('Atlantis hides empty Helideck and Winches groups',!/data-spec-group="helideck"/.test(atl)&&!/data-spec-group="winches"/.test(atl));
ok('Atlantis conflict figures stay visible',atl.includes('Laboratories: 3,517 sq. ft.')&&/Other published figures/.test(atl));
ok('Atlantis source URLs still present',
  atl.includes('whoi.edu/what-we-do/explore/ships/ships-atlantis/ships-atlantis-specifications')
  &&atl.includes('unols.org/sites/default/files/VesselSpecs_18Aug15.pdf')
  &&/rel="noopener"/.test(atl)&&/target="_blank"/.test(atl));
ok('Atlantis headings are nested h2 then h3',
  /id="sourced-specs-h"/.test(atlantis)&&/<h3 class="h6 mb-0" id="spec-g-dimensions">Dimensions<\/h3>/.test(atl));

const packardHtml=fs.readFileSync(path.join(dir,'MV-0246.html'),'utf8');
const packard=specChunk(packardHtml);
ok('Packard page drops the misread 10-day scientists figure',
  !packard&&!/id="sourced-specs"/.test(packardHtml));

const mantaHtml=fs.readFileSync(path.join(dir,'MV-0597.html'),'utf8');
const manta=specChunk(mantaHtml);
ok('sparse Manta page keeps moon pool',
  /Moon pool/.test(manta)&&/data-spec-group="science_support"/.test(manta)&&dtCount(mantaHtml)===1);

const mirai=specChunk(fs.readFileSync(path.join(dir,'MV-0201.html'),'utf8'));
ok('international Mirai extra specs are grouped, not one dump',
  /data-spec-group="dimensions"/.test(mirai)&&/data-spec-group="tonnage"/.test(mirai)
  &&/data-spec-group="identity"/.test(mirai)&&/210\.0 m/.test(mirai)&&/Yokosuka/.test(mirai));

const sharpHtml=fs.readFileSync(path.join(dir,'MV-0423.html'),'utf8');
const sharp=specChunk(sharpHtml);
ok('Hugh R. Sharp static page keeps UNOLS ITC tonnage and drops Daiber bleed',
  /Gross tonnage<\/dt><dd[^>]*>496 \(Footnote 1: ITC is International Tonnage Convention\.\)/.test(sharpHtml)
  &&/Bay Marine of Barrington, Rhode Island/.test(sharp)
  &&/Delivery January 2006/.test(sharp)
  &&!/speed: 18 knots/.test(sharp)
  &&!/Fuel Capacity: 400 gallons/.test(sharp)
  &&!/Delivered in June 2014/.test(sharp)
  &&!/It has a m/.test(sharp));

const daiberHtml=fs.readFileSync(path.join(dir,'MV-1177.html'),'utf8');
const daiber=specChunk(daiberHtml);
ok('Joanne Daiber static page keeps Newton Boats and drops Sharp bleed',
  /Newton Boats/.test(daiber)
  &&/Manufacturer: Newton Boats/.test(daiber)
  &&/Cruising speed: 18 knots/.test(daiber)
  &&/Fuel Capacity: 400 gallons/.test(daiber)
  &&!/endurance of approximately 14 days/.test(daiber)
  &&!/commissioned into service in May 2006/.test(daiber)
  &&!/Dakota Creek Industries/.test(daiber)
  &&!/depth_rating/.test(daiber)
  &&!/>Speed<\/dt>/.test(daiber));

const navHome=atlantis.split('id="mainNav"')[1]||'';
ok('Home stays first in the nav',/<li class="nav-item"><a class="nav-link" href="\/index.html">Home<\/a><\/li>/.test(navHome));

if(!process.env.BASE){
  const fails=checks.filter(c=>!c.pass);
  console.log(JSON.stringify(fails,null,1));
  console.log('sourced_specs_layout_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
  process.exit(fails.length?1:0);
}

const t=await start({base:BASE,shots:SHOTS});
const {ev,nav,shot,ok:bok,viewport,sleep}=t;
checks.forEach(c=>bok(c.name,c.pass,c.info));

await viewport(1280,800,false);
await nav('vessels/MV-0112.html',2000);
await ev(`RVTheme.set('light')`);
await ev(`document.getElementById('sourced-specs')&&document.getElementById('sourced-specs').scrollIntoView({block:'start'})`);
await sleep(250);
const light=await ev(`(()=>{
  const host=document.querySelector('.rv-sourced-specs');
  const cards=[...document.querySelectorAll('[data-spec-group]')].map(el=>el.getAttribute('data-spec-group'));
  const src=host&&[...host.querySelectorAll('a')].find(a=>/source/i.test(a.textContent||''));
  const dt=host&&host.querySelector('dt');
  const dd=host&&host.querySelector('dd');
  const parse=c=>{const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);return m?[+m[1],+m[2],+m[3]]:null};
  const lum=rgb=>{const p=rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2]};
  const ratio=(a,b)=>{const L1=lum(a),L2=lum(b);return (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05)};
  const sample=el=>{if(!el)return null;const cs=getComputedStyle(el);const fg=parse(cs.color);const body=parse(getComputedStyle(document.body).backgroundColor);const bg=parse(cs.backgroundColor);const use=bg&&bg[0]+bg[1]+bg[2]>0?bg:body;return {r:fg&&use?ratio(fg,use):null,text:(el.innerText||'').slice(0,40)};};
  return {
    theme:document.documentElement.getAttribute('data-bs-theme'),
    cards,
    rov:/ROV support/.test((host&&host.innerText)||''),
    confirm:/Sources differ/.test((host&&host.innerText)||''),
    sources:!!document.getElementById('sourced-specs-sources'),
    dt:sample(dt),
    dd:sample(dd),
    src:sample(src),
    h2:document.getElementById('sourced-specs-h')&&document.getElementById('sourced-specs-h').tagName
  };
})()`);
bok('Atlantis grouped specs render in light mode',light&&light.theme==='light'&&light.cards.includes('dimensions')&&light.cards.includes('labs')&&light.rov&&light.sources&&light.h2==='H2',light);
bok('Atlantis spec contrast meets WCAG AA in light mode',light&&light.dt&&light.dt.r>=4.5&&light.dd&&light.dd.r>=4.5&&light.src&&light.src.r>=4.5,light);
await shot('layout_atlantis_1280_light.png',false);

await ev(`RVTheme.set('dark')`);
await sleep(200);
const dark=await ev(`(()=>{
  const host=document.querySelector('.rv-sourced-specs');
  const src=host&&[...host.querySelectorAll('a')].find(a=>/source/i.test(a.textContent||''));
  const parse=c=>{const m=String(c).match(/rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)/);return m?[+m[1],+m[2],+m[3]]:null};
  const lum=rgb=>{const p=rgb.map(v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)});return 0.2126*p[0]+0.7152*p[1]+0.0722*p[2]};
  const ratio=(a,b)=>{const L1=lum(a),L2=lum(b);return (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05)};
  const sample=el=>{if(!el)return null;const cs=getComputedStyle(el);const fg=parse(cs.color);const body=parse(getComputedStyle(document.body).backgroundColor);const bg=parse(cs.backgroundColor);const use=bg&&bg[0]+bg[1]+bg[2]>0?bg:body;return {r:fg&&use?ratio(fg,use):null};};
  return {theme:document.documentElement.getAttribute('data-bs-theme'),dt:sample(host&&host.querySelector('dt')),dd:sample(host&&host.querySelector('dd')),src:sample(src),confirm:/Sources differ/.test((host&&host.innerText)||'')};
})()`);
bok('Atlantis grouped specs stay readable in dark mode',dark&&dark.theme==='dark'&&dark.confirm&&dark.dt&&dark.dt.r>=4.5&&dark.dd&&dark.dd.r>=4.5&&dark.src&&dark.src.r>=4.5,dark);
await shot('layout_atlantis_1280_dark.png',false);

await viewport(375,800,true);
await nav('vessels/MV-0112.html',2000);
await ev(`RVTheme.set('light')`);
await ev(`document.getElementById('sourced-specs')&&document.getElementById('sourced-specs').scrollIntoView({block:'start'})`);
await sleep(250);
const mobile=await ev(`(()=>{
  const host=document.querySelector('.rv-sourced-specs');
  const card=host&&host.querySelector('.card');
  const w=card&&card.getBoundingClientRect().width;
  return {w,cards:document.querySelectorAll('[data-spec-group]').length,h2:!!document.getElementById('sourced-specs-h')};
})()`);
bok('Atlantis spec cards fit a 375 px viewport',mobile&&mobile.h2&&mobile.cards>=4&&mobile.w>200&&mobile.w<=375,mobile);
await shot('layout_atlantis_375_light.png',false);

await nav('vessels/MV-0201.html',1500);
await ev(`document.getElementById('sourced-specs')&&document.getElementById('sourced-specs').scrollIntoView({block:'start'})`);
await sleep(200);
const miraiLive=await ev(`({groups:[...document.querySelectorAll('[data-spec-group]')].map(el=>el.getAttribute('data-spec-group')),len:/210\\.0 m/.test(document.body.innerText)})`);
bok('Mirai live page shows grouped extra specs',miraiLive&&miraiLive.groups.includes('dimensions')&&miraiLive.groups.includes('identity')&&miraiLive.len,miraiLive);

await nav('vessels/MV-0246.html',1500);
const packLive=await ev(`({groups:[...document.querySelectorAll('[data-spec-group]')].map(el=>el.getAttribute('data-spec-group')),n:document.querySelectorAll('.rv-sourced-specs dt').length,host:!!document.getElementById('sourced-specs')})`);
bok('Packard live page has no sourced specs section',packLive&&packLive.groups.length===0&&packLive.n===0&&!packLive.host,packLive);

await nav('vessels/MV-0597.html',1500);
const mantaLive=await ev(`({groups:[...document.querySelectorAll('[data-spec-group]')].map(el=>el.getAttribute('data-spec-group')),n:document.querySelectorAll('.rv-sourced-specs dt').length})`);
bok('Manta live page keeps the single grouped value',mantaLive&&mantaLive.groups.includes('science_support')&&mantaLive.n===1,mantaLive);

await nav('vessel.html?id=MV-0112',2500);
const interactive=await ev(`(()=>{
  const host=document.getElementById('vx-sourced-specs');
  const cards=[...document.querySelectorAll('#vx-sourced-specs [data-spec-group]')].map(el=>el.getAttribute('data-spec-group'));
  const inj=document.querySelectorAll('#vx-sourced-specs img[src="x"], #vx-sourced-specs script').length;
  return {cards,rov:/ROV support/.test((host&&host.innerText)||''),h2:!!document.getElementById('sourced-specs-h'),inj};
})()`);
bok('interactive Atlantis page uses the same grouped cards',interactive&&interactive.cards.includes('dimensions')&&interactive.cards.includes('science_support')&&interactive.rov&&interactive.h2&&interactive.inj===0,interactive);

await nav('vessel.html?id=MV-0423',2500);
const sharpGt=await ev(`(()=>{
  const dts=[...document.querySelectorAll('#specs-dl dt')];
  const i=dts.findIndex(d=>d.textContent==='Gross tonnage');
  const dd=i>=0?dts[i].nextElementSibling:null;
  const src=dd&&dd.querySelector('a.rv-spec-src');
  return {text:dd?dd.textContent:'',href:src?src.getAttribute('href'):'',target:src?src.getAttribute('target'):'',rel:src?src.getAttribute('rel'):'',html:dd?dd.innerHTML:''};
})()`);
bok('interactive Hugh R. Sharp gross tonnage matches the static ITC figure',
  sharpGt&&/496/.test(sharpGt.text)&&/ITC is International Tonnage Convention/.test(sharpGt.text)
  &&/as of 2015-08-18/.test(sharpGt.text)
  &&sharpGt.href==='https://www.unols.org/sites/default/files/VesselSpecs_18Aug15.pdf'
  &&sharpGt.target==='_blank'&&/noopener/.test(sharpGt.rel||'')
  &&!/^256$/.test(String(sharpGt.text||'').trim()),
  sharpGt);

const code=t.done('sourced_specs_layout_test');
t.close();
process.exit(code?1:0);
