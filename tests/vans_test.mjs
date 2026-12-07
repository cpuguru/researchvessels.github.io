// Portable laboratory vans: both UNOLS pools, each van's own page, and specs only where that page states them.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';
import {start, AUDIT} from './lib.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const shots=process.env.SHOTS||fileURLToPath(new URL('out/shots/',import.meta.url));
const html=readFileSync(root+'vans.html','utf8');
const app=readFileSync(root+'assets/app.js','utf8');
const sm=readFileSync(root+'sitemap.xml','utf8');
const DASH=/\u2014|\u2013/;
const BASE=process.env.BASE||'http://127.0.0.1:8831/';

const VANS=[
 ['General Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Dry01/Dry01.html','','',''],
 ['General Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Dry02/Dry02.html','','',''],
 ['General Lab #3','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/14ftGeneralPurpose03/14ftGeneralPurpose03.html','14 ft','',''],
 ['GP-1','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/GP-1','','','Estimated tare weight: 8,000 lbs'],
 ['GP-2','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/GP-2','','','Estimated tare weight: 8,200 lbs'],
 ['Wet Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Wet01/Wet01.html','','',''],
 ['Isotope Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Isotope01/Isotope01.html','','',''],
 ['Isotope Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Isotope02/Isotope02.html','','',''],
 ['Isotope Lab #3','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Isotope03/Isotope03.html','','',''],
 ['Isotope Lab #4','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/10ftIsotope04/10ftIsotope04.html','10 ft','',''],
 ['R-3','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/R-3','','','Measured tare weight: 8,000 lbs'],
 ['R-4','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/R-4','','','Estimated tare weight: 8,500 lbs'],
 ['R-5','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/R-5','','','Estimated tare weight: 8,900 lbs'],
 ['Cold Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Cold01/Cold01.html','','',''],
 ['Cold Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/Cold02/Cold02.html','','',''],
 ['C-1','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/C-1','','','Estimated tare weight: 10,600 lbs'],
 ['C-2','West Coast Van Pool','https://marineops.oregonstate.edu/van-pool/C-2','','','Estimated tare weight: 10,700 lbs'],
 ['Clean Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/clean01/Clean01.html','','',''],
 ['Clean Lab #2','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/clean02/Clean02.html','','',''],
 ['AUV Lab #1','East Coast Van Pool','https://marops.ceoe.udel.edu/UECVP/AUV01/AUV01.html','','','']
];

function vansParity(root, html){
 const checks=[];
 const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
 const DASH=/\u2014|\u2013/;
 const TYPES=new Set(['general_lab','wet_lab','isotope_lab','cold_lab','clean_lab','workshop','hazmat_storage','storage','core_logging','curation','geochemistry','microbiology_cold']);
 const ACCESS=new Set(['shared_pool','ship_facility','expedition_facility','schedule_only','contact_for_list','shoreside_lab']);
 const SLUG={
  'general|General Lab #1':'general-lab-1','general|General Lab #2':'general-lab-2','general|General Lab #3':'general-lab-3','general|GP-1':'gp-1','general|GP-2':'gp-2',
  'wet|Wet Lab #1':'wet-lab-1',
  'isotope|Isotope Lab #1':'isotope-lab-1','isotope|Isotope Lab #2':'isotope-lab-2','isotope|Isotope Lab #3':'isotope-lab-3','isotope|Isotope Lab #4':'isotope-lab-4','isotope|R-3':'r-3','isotope|R-4':'r-4','isotope|R-5':'r-5',
  'cold|Cold Lab #1':'cold-lab-1','cold|Cold Lab #2':'cold-lab-2','cold|C-1':'c-1','cold|C-2':'c-2',
  'clean|Clean Lab #1':'clean-lab-1','clean|Clean Lab #2':'clean-lab-2',
  'auv|AUV Lab #1':'auv-lab-1',
  'other-csiro|Hazardous materials container':'csiro-hazardous-materials','other-csiro|Radiation laboratory (RADVAN)':'csiro-radvan','other-csiro|Trace Metal Clean TM1':'csiro-tm1','other-csiro|Trace Metal Clean TM2':'csiro-tm2','other-csiro|Trace metal CTD container':'csiro-trace-metal-ctd','other-csiro|Coring container':'csiro-coring',
  'other-noc|Clean chemistry laboratory containers':'noc-clean-chemistry','other-noc|Radionuclide laboratory containers':'noc-radionuclide','other-noc|Refrigerated containers':'noc-refrigerated',
  'other-ifremer|Banc MSCL':'ifremer-banc-mscl','other-ifremer|Conteneur Isotope':'ifremer-conteneur-isotope',
  'other-eso|Laboratory Container 1':'eso-laboratory-container-1','other-eso|Laboratory Container 2':'eso-laboratory-container-2','other-eso|Laboratory Container 3':'eso-laboratory-container-3',
  'other-usap|Rad Van #2':'usap-rad-van-2','other-usap|Rad Van #4':'usap-rad-van-4','other-usap|Trace Metal Clean van #7':'usap-tmc-van-7',
  'other-jamstec|Container with cold room':'kaimei-container-with-cold-room','other-jamstec|Freezer container':'kaimei-freezer-container','other-jamstec|Refrigerated container':'kaimei-refrigerated-container','other-jamstec|Refrigerated container for experiments':'kaimei-refrigerated-container-for-experiments','other-jamstec|GPS meteorological sonde balloon container':'kaimei-gps-meteorological-sonde-balloon-container','other-jamstec|ISOvan container':'kaimei-isovan-container','other-jamstec|Physical property (MSCL) container':'kaimei-physical-property-mscl-container','other-jamstec|Physical property container':'kaimei-physical-property-container','other-jamstec|Core splitting container':'kaimei-core-splitting-container','other-jamstec|Chemical analysis container':'kaimei-chemical-analysis-container',
  'other-jamstec|Clean Laboratory Container':'shinsei-maru-clean-laboratory-container','other-jamstec|GPS Meteorological Sonde Balloon Launch Equipment Container':'shinsei-maru-gps-meteorological-sonde-balloon-launch-equipment-container','other-jamstec|Radio Isotope Container Laboratory (RI Lab)':'shinsei-maru-radio-isotope-container-laboratory-ri-lab',
  'other-jamstec|Container Laboratory':'yokosuka-container-laboratory',
  'other-jamstec|Isovan container':'mirai-isovan-container','other-jamstec|Radiosonde launch container':'mirai-radiosonde-launch-container',
  'other-amundsen|Electronic Container':'amundsen-electronic-container','other-amundsen|Mooring Container':'amundsen-mooring-container','other-amundsen|Portable Aft Wet Lab (PAWL)':'amundsen-pawl','other-amundsen|RadVan':'amundsen-radvan','other-amundsen|PILMS':'amundsen-pilms','other-amundsen|MetOcean Container':'amundsen-metocean-container',
  'other-nuyina|General laboratory':'nuyina-general-laboratory','other-nuyina|Temperature controlled laboratory':'nuyina-temperature-controlled-laboratory','other-nuyina|Analytical laboratory for the use of hydrogen':'nuyina-analytical-laboratory-for-the-use-of-hydrogen','other-nuyina|Aquaria':'nuyina-aquaria','other-nuyina|Aquaria mechanical equipment':'nuyina-aquaria-mechanical-equipment',
  'other-bas|Radionuclide lab container':'bas-radionuclide-lab-container','other-bas|Clean chemistry lab container':'bas-clean-chemistry-lab-container','other-bas|Experimental aquarium lab container':'bas-experimental-aquarium-lab-container','other-bas|Multi-sensor core logging lab container':'bas-multi-sensor-core-logging-lab-container',
  'other-finmari|Laboratory container':'finmari-laboratory-container','other-finmari|Sampling container':'finmari-sampling-container',
  'other-kiost|Clean Room Container':'kiost-isabu-clean-room-container',
  'other-merian|Isotopen Container (14C-Container)':'merian-isotopen-container',
  'other-meopar|Containerized chemistry laboratory':'meopar-containerized-chemistry-laboratory','other-meopar|Containerized biological laboratory':'meopar-containerized-biological-laboratory'
 };
 const jsonPath=root+'data/vans.json';
 const jsPath=root+'data/vans.js';
 const schemaPath=root+'data/schema/Vans_2026-12.md';
 const raw=readFileSync(jsonPath,'utf8');
 const jsRaw=readFileSync(jsPath,'utf8');
 const schema=readFileSync(schemaPath,'utf8');
 const data=JSON.parse(raw);
 const sandbox={window:{}};
 vm.runInNewContext(jsRaw,sandbox,{filename:'vans.js'});
 const fromJs=sandbox.window.RV_VANS;
 const textOnly=s=>s.replace(/<[^>]+>/g,'').replace(/\s+/g,' ').trim();
 const plain=textOnly(html);
 function dims(cell){
  if(!cell) return {length_ft:null,width_ft:null,height_ft:null,height_text:null,dimensions_text:null};
  let m;
  if((m=cell.match(/^(\d+(?:\.\d+)?) ft$/))) return {length_ft:Number(m[1]),width_ft:null,height_ft:null,height_text:null,dimensions_text:cell};
  if((m=cell.match(/^(\d+(?:\.\d+)?) ft; width (\d+(?:\.\d+)?) ft$/))) return {length_ft:Number(m[1]),width_ft:Number(m[2]),height_ft:null,height_text:null,dimensions_text:cell};
  if((m=cell.match(/^(\d+) ft by (\d+) ft by (\d+) ft (\d+) in$/))) return {length_ft:Number(m[1]),width_ft:Number(m[2]),height_ft:null,height_text:m[3]+' ft '+m[4]+' in',dimensions_text:cell};
  return null;
 }
 function wgt(cell){
  if(!cell) return {tare_weight_lb:null,weight_basis:null,weight_text:null};
  const m=cell.match(/^(Estimated|Measured) tare weight: ([0-9,]+) lbs$/);
  if(!m) return null;
  return {tare_weight_lb:Number(m[2].replace(/,/g,'')),weight_basis:m[1]==='Estimated'?'estimated':'measured',weight_text:cell};
 }
 function anchors(chunk){
  return [...chunk.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(m=>({text:textOnly(m[2]), href:(m[1].match(/href="([^"]+)"/)||[])[1]||''}));
 }
 function chunk(from,to){
  let i=html.indexOf(from);
  const h=html.lastIndexOf('<h', i);
  if(h>=0 && h<i && html.indexOf('>', h)>i) i=h;
  const j=html.indexOf(to, i+from.length);
  return html.slice(i,j);
 }
 const MARKS=[
  ['intro','<h1','<nav'],['general','id="general"','id="wet"'],['wet','id="wet"','id="isotope"'],['isotope','id="isotope"','id="cold"'],
  ['cold','id="cold"','id="clean"'],['clean','id="clean"','id="auv"'],['auv','id="auv"','id="other"'],['other','id="other"','id="other-csiro"'],
  ['other-csiro','id="other-csiro"','id="other-noc"'],['other-noc','id="other-noc"','id="other-ifremer"'],['other-ifremer','id="other-ifremer"','id="other-eso"'],
  ['other-eso','id="other-eso"','id="other-usap"'],['other-usap','id="other-usap"','id="other-jamstec"'],
  ['other-jamstec','id="other-jamstec"','id="other-amundsen"'],['other-amundsen','id="other-amundsen"','id="other-nuyina"'],
  ['other-nuyina','id="other-nuyina"','id="other-bas"'],['other-bas','id="other-bas"','id="other-finmari"'],
  ['other-finmari','id="other-finmari"','id="other-kiost"'],['other-kiost','id="other-kiost"','id="other-merian"'],
  ['other-merian','id="other-merian"','id="other-nioz"'],['other-nioz','id="other-nioz"','id="other-meopar"'],
  ['other-meopar','id="other-meopar"','id="other-link"'],['other-link','id="other-link"','id="other-noaa"'],
  ['other-noaa','id="other-noaa"','id="scheduling"'],['scheduling','id="scheduling"','</main>']
 ];
 const sections=MARKS.map(([id,from,to])=>{
  const c=chunk(from,to);
  const title=textOnly((c.match(/<h[123][^>]*>([\s\S]*?)<\/h[123]>/)||[])[1]||'');
  const paragraphs=[...c.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/g)].map(m=>textOnly(m[1]));
  return {id, title, paragraphs, links:anchors(c)};
 });
 function tableRows(caption){
  const i=html.indexOf('<caption>'+caption+'</caption>');
  const body=html.slice(i).split('<tbody>')[1].split('</tbody>')[0];
  return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map(r=>{
   const th=r[1].match(/<th scope="row">(?:<a href="([^"]+)"[^>]*>)?([\s\S]*?)<\/th>/);
   const tds=[...r[1].matchAll(/<td(?: data-spec="([^"]+)")?>([\s\S]*?)<\/td>/g)].map(m=>({spec:m[1]||null,text:textOnly(m[2])}));
   return {href:th[1]||null, name:textOnly(th[2].replace(/<\/a>/,'')), tds};
  });
 }
 const CAPTIONS=[
  ['General purpose vans','general','pool'],['Wet lab vans','wet','pool'],['Isotope vans','isotope','pool'],['Cold and refrigerated vans','cold','pool'],
  ['Clean lab vans','clean','pool'],['AUV lab vans','auv','pool'],
  ['CSIRO Marine National Facility containers named on the Investigator page','other-csiro','type'],
  ['Container laboratories named in the 2023/24 roadmap','other-noc','class'],
  ['Ifremer / Genavir containers','other-ifremer','type'],
  ['ESO laboratory containers at MARUM','other-eso','type'],
  ['USAP portable laboratory van sheets updated 2024-04-22','other-usap','type'],
  ['Kaimei containers named in the Oct. 2026 user guide','other-jamstec','type'],
  ['Shinsei Maru portable containers named in the Oct. 2026 user guide','other-jamstec','type'],
  ['Yokosuka Container Laboratory named in the October 2026 user handbook','other-jamstec','type'],
  ['Mirai containers named in the January 2025 Japanese user guide','other-jamstec','type'],
  ['CCGS Amundsen scientific containers named in the Jan. 2024 ship plans','other-amundsen','type'],
  ['RSV Nuyina science modules named on the containerised science page','other-nuyina','type'],
  ['RRS Sir David Attenborough lab container types named on the labs and workshops page','other-bas','type'],
  ['FINMARI marine containers named in the 26 November 2024 gear gallery','other-finmari','type'],
  ['R/V Isabu clean room container named on the KIOST vessel page','other-kiost','type'],
  ['RV Maria S. Merian isotope container named in the June 2026 handbook','other-merian','type'],
  ['MEOPAR MORI laboratory units named in the 27 July 2023 news report','other-meopar','type']
 ];
 ok('vans.json and vans.js hold identical data', JSON.stringify(fromJs)===JSON.stringify(data));
 ok('vans json, js, and schema have no em or en dash', !DASH.test(raw)&&!DASH.test(jsRaw)&&!DASH.test(schema));
 ok('vans.js assigns window.RV_VANS and is not loaded by vans.html', jsRaw.startsWith('/* Extracted from vans.html. Twin of data/vans.json. Do not edit. */\nwindow.RV_VANS=')&&!html.includes('data/vans'));
 ok('schema id and extract date', data.schema==='rv-vans/2026-12'&&data.extracted==='2026-12-03'&&data.license==='CC BY 4.0'&&data.page==='vans.html'&&schema.includes('rv-vans/2026-12'));
 ok('section prose and links match the page', JSON.stringify(data.sections)===JSON.stringify(sections), data.sections&&sections.filter((s,i)=>JSON.stringify(s)!==JSON.stringify(data.sections[i])).map(s=>s.id));
 const sched=sections.find(s=>s.id==='scheduling').links;
 ok('scheduling links match the page', data.scheduling.length===2&&data.scheduling[0].label===sched[0].text&&data.scheduling[0].url===sched[0].href&&data.scheduling[1].label===sched[1].text&&data.scheduling[1].url===sched[1].href);
 const seen=[];
 const mismatches=[];
 for(const [caption,section,mode] of CAPTIONS){
  const rows=tableRows(caption);
  for(const row of rows){
   const key=section+'|'+row.name;
   const id=SLUG[key];
   const rec=(mode==='class'?data.classes:data.vans).find(v=>v.id===id);
   seen.push(id);
   if(!rec){mismatches.push('missing '+key); continue}
   if(rec.section!==section||rec.name!==row.name) mismatches.push('identity '+key);
   if(mode!=='class' && rec.source_url!==row.href) mismatches.push('url '+key);
   if(mode==='pool'){
    if(rec.pool!==row.tds[0].text||rec.displayed_type!==null) mismatches.push('pool '+key);
    if(rec.scheduling_url!==(rec.pool==='East Coast Van Pool'?sched[0].href:sched[1].href)) mismatches.push('sched '+key);
   }else if(rec.displayed_type!==row.tds[0].text) mismatches.push('label '+key+' ['+rec.displayed_type+'] vs ['+row.tds[0].text+']');
   if(mode!=='class'){
    const d=dims(row.tds[1].text), w=wgt(row.tds[3].text);
    if(!d||!w) mismatches.push('unparsed spec '+key+' '+row.tds[1].text+' / '+row.tds[3].text);
    else if(rec.length_ft!==d.length_ft||rec.width_ft!==d.width_ft||rec.height_ft!==d.height_ft||rec.height_text!==d.height_text||rec.dimensions_text!==d.dimensions_text) mismatches.push('length '+key);
    else if(rec.tare_weight_lb!==w.tare_weight_lb||rec.weight_basis!==w.weight_basis||rec.weight_text!==w.weight_text) mismatches.push('weight '+key);
    else if((rec.power_text||'')!==row.tds[2].text) mismatches.push('power '+key);
   }else if(rec.count!==Number(row.tds[1].text)||rec.type_local!==row.name) mismatches.push('class '+key);
  }
 }
 ok('every table row matches a record and every displayed length, power, weight, pool, and type cell', mismatches.length===0&&seen.length===Object.keys(SLUG).length&&data.vans.length===71&&data.classes.length===3, mismatches);
 ok('slugs are the stable ids', data.vans.concat(data.classes).every(v=>v.id===SLUG[v.section+'|'+v.name])&&new Set(seen).size===seen.length);
 const linkSec=sections.find(s=>s.id==='other-link');
 const noaaSec=sections.find(s=>s.id==='other-noaa');
 ok('related-pages records match every related-pages paragraph', data.references.length===linkSec.paragraphs.length&&data.references.length===10&&data.references.every((r,i)=>r.kind==='reference'&&r.notes_public===linkSec.paragraphs[i])&&data.references[0].source_url===linkSec.links[0].href&&data.references[0].source_date==='2026-09-08'&&data.references[1].source_url===linkSec.links[1].href&&data.references[1].contact_email==='infrastructures@marine.ie');
 const noaa=data.notes.find(n=>n.id==='noaa');
 const nioz=data.notes.find(n=>n.id==='nioz');
 const niozSec=sections.find(s=>s.id==='other-nioz');
 ok('NOAA note keeps the paragraph and its four links', data.notes.length===2&&noaa&&noaa.kind==='note'&&noaa.notes_public===noaaSec.paragraphs[0]&&JSON.stringify(noaa.links)===JSON.stringify(noaaSec.links)&&/no shared van pool/.test(noaa.notes_public)&&/shoreside clean lab/.test(noaa.notes_public));
 ok('NIOZ note states the request route and that no counts or specs are published', nioz&&nioz.kind==='note'&&nioz.access_model==='contact_for_list'&&nioz.notes_public===niozSec.paragraphs[0]&&JSON.stringify(nioz.links)===JSON.stringify(niozSec.links)&&/coordinatorNMF@nioz.nl/.test(nioz.notes_public)&&/No container names, counts, sizes, or specs are published/.test(nioz.notes_public));
 ok('NOC refrigerated row stays unlabeled and untyped', data.classes.find(c=>c.id==='noc-refrigerated').displayed_type===''&&data.classes.find(c=>c.id==='noc-refrigerated').type===null&&data.classes.every(c=>c.length_ft===null&&c.power_text===null&&c.tare_weight_lb===null));
 const records=data.vans.concat(data.classes,data.references,data.notes);
 const typeBad=records.filter(r=>r.type!=null&&!TYPES.has(r.type)).map(r=>r.id+':'+r.type);
 const accessBad=records.filter(r=>r.access_model!=null&&!ACCESS.has(r.access_model)).map(r=>r.id);
 const basisBad=records.filter(r=>r.weight_basis!=null&&r.weight_basis!=='measured'&&r.weight_basis!=='estimated').map(r=>r.id);
 ok('type, access model, and weight basis stay on the controlled lists', typeBad.length===0&&accessBad.length===0&&basisBad.length===0, typeBad.concat(accessBad,basisBad));
 const copyBad=[];
 for(const r of records){
  for(const k of ['name','operator','pool','type_local','dimensions_text','weight_text','power_text','height_text','owner','manufacturer','condition','ventilation','hvac_text','compatible_ships','notes_public','source_date_text']){
   if(typeof r[k]==='string'&&r[k]&&!plain.includes(r[k])) copyBad.push(r.id+' '+k);
  }
  if(typeof r.displayed_type==='string'&&r.displayed_type&&!plain.includes(r.displayed_type)) copyBad.push(r.id+' displayed_type');
  for(const c of r.certifications||[]) if(!plain.includes(c)) copyBad.push(r.id+' cert '+c);
  if(r.source_url&&!html.includes(r.source_url)) copyBad.push(r.id+' source');
  if(r.scheduling_url&&!html.includes(r.scheduling_url)) copyBad.push(r.id+' scheduling');
 }
 ok('copied text and URLs are on the page', copyBad.length===0, copyBad);
 const hrefs=[...html.matchAll(/<a\b[^>]*href="([^"]+)"/g)].map(m=>m[1]).filter(h=>/^https?:|^mailto:/.test(h));
 const packed=JSON.stringify(data);
 const missing=hrefs.filter(h=>!packed.includes(h));
 const urls=[];
 (function walk(o){ if(typeof o==='string'){ if(/^https?:|^mailto:/.test(o)) urls.push(o);} else if(o&&typeof o==='object') for(const v of Object.values(o)) walk(v); })(data);
 const extra=urls.filter(u=>!html.includes(u));
 ok('every page link is in the data and every data URL is on the page', missing.length===0&&extra.length===0, {missing, extra});
 ok('USAP sheets keep the 2024-04-22 date and a blank weight', data.vans.filter(v=>v.program==='usap').every(v=>v.source_date==='2024-04-22'&&v.weight_text===null&&v.tare_weight_lb===null&&v.owner==='National Science Foundation'));
 ok('measured weight is only R-3', data.vans.filter(v=>v.weight_basis==='measured').map(v=>v.id).join()==='r-3');
 return checks;
}

const parity=vansParity(root, html);
const parityFail=parity.filter(c=>!c.pass);
if(parityFail.length){
  console.log(JSON.stringify(parityFail,null,1));
  console.log('vans parity FAILED: '+parityFail.map(c=>c.name).join(' | '));
  process.exit(1);
}

const t=await start({base:BASE,shots});
const {ev,nav,shot,ok,viewport}=t;
for(const c of parity) ok(c.name, c.pass, c.info);

ok('page has no em or en dash',!DASH.test(html));
ok('sitemap lists vans.html',sm.includes('https://researchvessels.org/vans.html'));
ok('explore menu links vans.html as Lab vans',/vans\.html','Lab vans'/.test(app));
ok('page uses Bootstrap 5.3 from the jsDelivr CDN with integrity',/bootstrap@5\.3\.\d+\/dist\/css\/bootstrap\.min\.css/.test(html)&&/integrity="sha384-/.test(html)&&/crossorigin="anonymous"/.test(html));
ok('beacon tag sits immediately before the closing body tag',html.includes(`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token": "b7f10efd09864c59bd0b72598efd9e74"}'></script></body>`));
ok('intro names both pools and the Academic Research Fleet',/East Coast Van Pool/.test(html)&&/West Coast Van Pool/.test(html)&&/U\.S\. Academic Research Fleet/.test(html));
ok('scheduling note points at both pools and does not show availability',/id="scheduling"/.test(html)&&/does not show availability/.test(html)&&/href="https:\/\/marops\.ceoe\.udel\.edu\/UECVP" target="_blank" rel="noopener"/.test(html)&&/href="https:\/\/marineops\.oregonstate\.edu\/west-coast-van-pool" target="_blank" rel="noopener"/.test(html));
ok('page does not link a schedule calendar, a fee page, or a request form',!/Schedule CY|qualtrics|services-fees|calendar/i.test(html));

const unolsHtml=html.split('id="other"')[0];
const rows=[...unolsHtml.matchAll(/<tr>\s*<th scope="row"><a href="([^"]+)" target="_blank" rel="noopener">([^<]+)<\/a><\/th>\s*<td>([^<]+)<\/td>\s*<td data-spec="length">([^<]*)<\/td>\s*<td data-spec="power">([^<]*)<\/td>\s*<td data-spec="weight">([^<]*)<\/td>/g)].map(m=>[m[2],m[3],m[1],m[4],m[5],m[6]]);
ok('exactly twenty van rows',rows.length===VANS.length,rows.length);
const got=rows.map(r=>r.join('|')).sort();
const want=VANS.map(r=>r.join('|')).sort();
ok('each van name, pool, page, and spec matches the pool pages',JSON.stringify(got)===JSON.stringify(want),got.filter((g,i)=>g!==want[i]));
ok('power is blank on every van',rows.every(r=>r[4]==='')&&VANS.every(r=>r[4]===''));
ok('length is stated only for General Lab #3 and Isotope Lab #4',rows.filter(r=>r[3]).map(r=>r[0]+':'+r[3]).sort().join(',')==='General Lab #3:14 ft,Isotope Lab #4:10 ft');
ok('weight is stated only for the seven West Coast vans',rows.filter(r=>r[5]).length===7&&rows.filter(r=>r[5]).every(r=>r[1]==='West Coast Van Pool'));

const other=html.split('id="other"')[1]||'';
ok('international section names CSIRO 12 container spaces and the named containers',/space on RV Investigator for 12 containers/.test(other)&&/Hazardous materials container/.test(other)&&/Radiation laboratory \(RADVAN\)/.test(other)&&/Trace Metal Clean TM1/.test(other)&&/Trace Metal Clean TM2/.test(other)&&/Trace metal CTD container/.test(other)&&/Coring container/.test(other)&&/20 ft by 8 ft by 9 ft 6 in/.test(other)&&/415 V and 240 V outlets/.test(other));
const noc=other.split('id="other-noc"')[1].split('id="other-ifremer"')[0];
ok('NOC section gives roadmap counts only',/3 clean chemistry laboratory containers/.test(noc)&&/2 radionuclide laboratory containers/.test(noc)&&/2 refrigerated containers/.test(noc)&&/COMMS1415-TECHNOLOGY-ROADMAP-2023\.pdf/.test(noc)&&!/James Cook|freshwater|air conditioning|sink/.test(noc));
ok('Ifremer section links the Conteneurs page and the isotope detail page',/Equipements-mobiles\/Conteneurs"/.test(other)&&/Conteneur-Isotope"/.test(other)&&/core logging/.test(other)&&/Genavir/.test(other));
ok('ESO section lists three MARUM containers and does not state an outside-user rule',/Laboratory Container 1/.test(other)&&/Laboratory Container 2/.test(other)&&/Laboratory Container 3/.test(other)&&/220 V, 50-60 Hz, Eurosocket/.test(other)&&/does not state who outside an expedition/.test(other)&&!/bgs\.ac\.uk|ECORD member/.test(other));
ok('USAP sheets are dated 2024-04-22 and Rad Van #4 is Hammelman, 2003, refurbished 2018',/2024-04-22/.test(other)&&/Rad Van #2/.test(other)&&/Rad Van #4 was built by Hammelman Communications, purchased in 2003, and refurbished in 2018/.test(other)&&/Trace Metal Clean van #7/.test(other)&&/18\.33 ft; width 6\.81 ft/.test(other)&&/20 ft; width 8 ft/.test(other)&&!/Sonic|1997/.test(other));
const usapWeights=[...other.matchAll(/<th scope="row"><a href="https:\/\/www\.usap\.gov\/[^"]+"[^>]*>[^<]+<\/a><\/th>\s*<td>[^<]*<\/td><td data-spec="length">[^<]*<\/td><td data-spec="power">[^<]*<\/td><td data-spec="weight">([^<]*)<\/td>/g)].map(m=>m[1]);
ok('USAP weight cells are blank',usapWeights.length===3&&usapWeights.every(w=>w===''),usapWeights);
ok('Germany and Ireland are links without container counts',/grossgeraeteplanung\.pdf/.test(other)&&/not a laboratory container catalogue, so no container counts or specs/.test(other)&&/national-equipment-pool/.test(other)&&/does not mention laboratory containers/.test(other)&&/infrastructures@marine\.ie/.test(other));
ok('NOAA note says there is no shared pool and Brown can carry nine 20 ft vans',/NOAA has no shared van pool/.test(other)&&/up to nine 20 ft vans/.test(other)&&/web\.archive\.org\/web\/20040808194803/.test(other)&&/shoreside clean lab/.test(other)&&!/CalNex|PEIRCE/.test(html));
ok('excluded inventories are not listed',!/Pelagia|thermo-stable|office\/seismic|naqbase|Falkor|Dana|Belgica|Laura Bassi|OceanX|Agulhas/.test(html));
ok('JAMSTEC names Kaimei, Shinsei Maru, Yokosuka, and Mirai with stated access limits',/id="other-jamstec"/.test(other)&&/19 20 ft containers/.test(other)&&/Internal, JAMSTEC staff/.test(other)&&/Shared use by researchers from Japanese institutions/.test(other)&&/Mirai user guide<\/a> is in Japanese/.test(other)&&/アイソバンコンテナ/.test(other)&&/Hakuho Maru user guide/.test(other)&&!/Chikyu/.test(other.split('id="other-jamstec"')[1].split('id="other-amundsen"')[0]));
ok('Amundsen lists six plans-PDF containers and quotes the CCG count separately',/id="other-amundsen"/.test(other)&&/9\.92 m2/.test(other)&&/Portable Aft Wet Lab \(PAWL\)/.test(other)&&/carries 5 scientific container labs/.test(other)&&/accessed 6 Dec 2026/.test(other));
ok('Nuyina page date 4 April 2022 and six 20-foot modules',/page dated 4 April 2022/.test(other)&&/six bespoke 20-foot shipping containers/.test(other)&&/24 serviced positions/.test(other)&&/does not say whether the modules are available to outside users/.test(other));
ok('BAS quotes both container-count statements as printed',/has 29 container positions and can accommodate up to 17 containers at once/.test(other)&&/space for at least 10 scientific containers - standard 20ft ISO containers/.test(other));
ok('FINMARI prints metric specs and does not claim outside borrowing',/6,1x2,4x2,9 m, weight 5 ton/.test(other)&&/These sources do not say whether outside users can borrow/.test(other));
ok('KIOST Isabu clean room keeps 20ft or High cube wording',/Clean Room Container : standard 20ft or High cube 20ft container/.test(other)&&/id="other-kiost"/.test(other));
ok('Merian isotope container is 20 ft with the 2021 officer rule',/Isotopen Container \(14C-Container\)/.test(other)&&/Since early 2021 two trained radiation safety officers/.test(other)&&/Stand: Juni 2026/.test(other));
ok('NIOZ states the pool and request route with no published inventory',/id="other-nioz"/.test(other)&&/coordinatorNMF@nioz.nl/.test(other)&&/No container names, counts, sizes, or specs are published/.test(other)&&/up to 17 container laboratories/.test(other));
ok('MEOPAR MORI is marked as a July 2023 news report with no current access route',/id="other-meopar"/.test(other)&&/27 July 2023/.test(other)&&/No current access route was found/.test(other)&&/three MORI units \(containerized laboratories and meeting rooms\)/.test(other));
ok('related pages list Celtic Explorer, Oden, Kronprins Haakon, Tangaroa, CSIC, IOW, AWI, and GEOMAR ROV containers',/7 x 20ft containerized labs/.test(other)&&/About 16 \(20" containers\), 10 m2 each/.test(other)&&/3 container laboratories/.test(other)&&/three six metre container laboratories/.test(other)&&/contenedores laboratorio/.test(other)&&/still returned 404 on recheck/.test(other)&&/Elisabeth Mann Borgese/.test(other)&&/200 special containers/.test(other)&&/ROV support containers, not laboratory vans/.test(other));

await viewport(1280,900,false);
await nav('vans.html',2000);
const live=await ev(`(()=>{
  const rows=[...document.querySelectorAll('#general tbody tr, #wet tbody tr, #isotope tbody tr, #cold tbody tr, #clean tbody tr, #auv tbody tr')].map(tr=>({
    name:tr.querySelector('th a')?.textContent||'',
    href:tr.querySelector('th a')?.href||'',
    pool:tr.querySelector('td')?.textContent||'',
    length:tr.querySelector('[data-spec=length]')?.textContent||'',
    power:tr.querySelector('[data-spec=power]')?.textContent||'',
    weight:tr.querySelector('[data-spec=weight]')?.textContent||''
  }));
  const sched=[...document.querySelectorAll('#scheduling a')].map(a=>({t:a.textContent.trim(),href:a.getAttribute('href'),target:a.target,rel:a.getAttribute('rel')}));
  const nav=document.querySelector('#navShipsMenu a[href="vans.html"]');
  return {h1:document.querySelector('h1')?.textContent,rows:rows.length,powerBlank:rows.every(r=>r.power===''),sched,active:!!(nav&&nav.classList.contains('active')&&nav.getAttribute('aria-current')==='page'),avail:document.body.innerText.includes('does not show availability')};
})()`);
ok('rendered page lists twenty vans, blank power, an active Lab vans item, and the scheduling note',live&&live.rows===20&&live.powerBlank&&live.active&&live.avail&&live.h1==='Portable laboratory vans',live);
await shot('vans_desktop.png');
const au=await ev(AUDIT);
ok('external van and pool links use target=_blank and rel=noopener',au&&au.ext>0&&au.ext===au.extOk&&au.intBad===0&&au.bad.length===0,au);
await viewport(375,800,true);
await nav('vans.html',1500);
const wide=await ev(`document.documentElement.scrollWidth-document.documentElement.clientWidth`);
ok('vans.html reflows at 375px without a horizontal page scrollbar',typeof wide==='number'&&wide<=1,wide);
await viewport(1280,900,false);

const code=t.done('vans_test');
t.close();
process.exit(code?1:0);
