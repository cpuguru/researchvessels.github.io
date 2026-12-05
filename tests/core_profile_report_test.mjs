import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const reportSrc=readFileSync(root+'assets/core_profile_report.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(reportSrc,sandbox,{filename:'core_profile_report.js'});
const api=sandbox.window.RV_CORE_REPORT;
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
function walk(v,out){
 if(v==null)return;
 if(typeof v==='string'){out.push(v);return}
 if(Array.isArray(v)){v.forEach(x=>walk(x,out));return}
 if(typeof v==='object')Object.values(v).forEach(x=>walk(x,out));
}

ok('builder is exported',!!api&&typeof api.buildVesselReport==='function'&&api.FOOTER==='A feature of ResearchVessels.org'&&typeof api.mapLiftingGear==='function');

const mapped=api.mapLiftingGear({
 handling:[
  {type:'a_frame',kind:'A-frame',location:'Stern',swl_t:'22',outreach_m:'n/a',note:'-'},
  {kind:'J-frame',location:'Starboard',swl_kg:'2268'},
  {kind:'Hydro boom',location:'Forward',swl_kg:'680'},
  {kind:'overboard davit',location:'Port'}
 ],
 cargo_cranes:[
  {description:'Main deck crane',max_reach_m:'13',swl_t:'11',location:'starboard'},
  {type:'gantry',description:'Gantry',swl_t:'8'}
 ]
});
const aFrame=mapped.find(r=>r.type==='a_frame');
const jFrame=mapped.find(r=>r.type==='j_frame');
const boom=mapped.find(r=>r.location==='Forward');
const davit=mapped.find(r=>r.location==='Port');
const crane=mapped.find(r=>r.type==='crane');
const gantry=mapped.find(r=>r.type==='gantry');
ok('mapLiftingGear uses enum types, converts kg SWL, and leaves unknown type and blank stand-ins as null',
 mapped.length===6
 &&aFrame&&aFrame.location==='Stern'&&aFrame.swl_t===22&&aFrame.outreach_m===null&&aFrame.note===null
 &&jFrame&&jFrame.swl_t===2.268
 &&boom&&boom.type===null&&boom.swl_t===0.68
 &&davit&&davit.type===null
 &&crane&&crane.outreach_m===13&&crane.swl_t===11
 &&gantry&&gantry.swl_t===8
 &&!mapped.some(r=>r.outreach_m==='n/a'||r.note==='-'||r.note===''),
 mapped);

const hostile=api.buildVesselReport({
 id:'MV-0001',
 name:'<img src=x onerror=alert(1)>',
 isDemo:false,
 fields:{
  name:'<img src=x onerror=alert(1)>',
  operator:'</script>',
  len:'10',
  imo:'',
  url:'   ',
  beam:'  '
 },
 cards:{
  labs:[{description:'<img src=x onerror=alert(1)>',use:'',serial:'SN-SECRET',notes:'do not show'}],
  instruments:[{description:'Probe',rating:'SECRET-RATING',manufacturer:'K',serial:'SN-2',condition:'poor'}]
 },
 contacts:[{role:'marine_operations',name:'Hidden Person',email:'hidden-person@example.com',phone:'555-0100'}],
 review:{email:'reviewer@example.com'}
},{date:'2026-12-01'});
const hostileText=JSON.stringify(hostile);
ok('hostile values stay plain text and blanks, serials, and contacts are skipped',
 hostile.filename==='img-src-x-onerror-alert-1-core-profile.pdf'
 &&!/[<>]/.test(hostile.filename)
 &&hostileText.includes('<img src=x onerror=alert(1)>')
 &&hostileText.includes('</script>')
 &&!hostileText.includes('&lt;')
 &&!hostileText.includes('SN-SECRET')
 &&!hostileText.includes('SN-2')
 &&!hostileText.includes('hidden-person@example.com')
 &&!hostileText.includes('Hidden Person')
 &&!hostileText.includes('reviewer@example.com')
 &&!hostileText.includes('poor')
 &&hostileText.includes('SECRET-RATING')
 &&hostile.sections.some(s=>s.rows.some(r=>r.label==='Length overall (m)'&&r.value==='10'))
 &&!hostile.sections.some(s=>s.rows.some(r=>r.label==='IMO number'||r.value==='')),
 hostile);

const demo=api.buildVesselReport({
 id:'DEMO-KAHUNA',
 name:'Big Kahuna (fictitious)',
 isDemo:true,
 fields:{
  name:'Big Kahuna (fictitious)',
  len:'45.11',
  gt:'498',
  speed_cruise_kn:'10.5',
  berths:'14',
  shaft_hp:'1700',
  inspection_date:'2026-03-18',
  url:'https://example.org/big-kahuna',
  ice_class:'None',
  dp_class:'IMO DP Equipment Class 1',
  stern_thruster_type:'none'
 },
 cards:{
  instruments:[
   {description:'Gravimeter (demo)',manufacturer:'Micro-g LaCoste',model:'Air-Sea II',kind:'Gravimeter'},
   {description:'Magnetometer (demo)',manufacturer:'Marine Magnetics',model:'SeaSPY2',kind:'Magnetometer'},
   {description:'USBL positioning (demo)',manufacturer:'Sonardyne',model:'Mini-Ranger 2',kind:'USBL positioning'},
   {description:'Seismic source (demo)',manufacturer:'Applied Acoustics',model:'Dura-Spark 400',kind:'Seismic source'},
   {description:'Seismic streamer (demo)',manufacturer:'Geometrics',model:'GeoEel',kind:'Seismic streamer',rating:'24-channel'},
   {description:'Dynamic positioning system (demo)',manufacturer:'Kongsberg',model:'K-Pos DP-11',kind:'Dynamic positioning',rating:'IMO DP Equipment Class 1'}
  ]
 },
 contacts:[
  {role:'marine_operations',name:'Casey Example',phone:'555-0101',email:'marine-ops@example.org',url:'https://example.org/big-kahuna/marine-ops'}
 ]
},{date:'2026-12-01'});
const demoText=JSON.stringify(demo);
const demoStrings=[];
walk(demo,demoStrings);
ok('demo report names the fictitious ship and keeps the example values',
 demo.isDemo===true
 &&demo.filename==='big-kahuna-fictitious-core-profile.pdf'
 &&demo.title==='Core profile: Big Kahuna (fictitious)'
 &&demo.notice.includes('fictitious')
 &&demo.header.some(line=>/Fictitious example/.test(line))
 &&!demo.header.some(line=>/Registry id/.test(line))
 &&demo.header.includes('Date: 2026-12-01')
 &&demo.sections.some(s=>s.rows.some(r=>r.label==='Length overall (m)'&&r.value==='45.11'))
 &&demo.sections.some(s=>s.rows.some(r=>r.value==='IMO DP Equipment Class 1'))
 &&demo.sections.some(s=>s.rows.some(r=>r.label==='Ice class'&&r.value==='None'))
 &&demo.sections.some(s=>s.rows.some(r=>r.label==='Stern thruster type'&&r.value==='none'))
 &&!demo.sections.some(s=>s.rows.some(r=>r.label==='Stern thruster horsepower'))
 &&demo.cards.some(c=>/Gravimeter/.test(c.title)&&c.rows.some(r=>r.value==='Air-Sea II')&&c.rows.some(r=>r.value==='Micro-g LaCoste'))
 &&demo.cards.some(c=>c.rows.some(r=>r.value==='SeaSPY2'))
 &&demo.cards.some(c=>c.rows.some(r=>r.value==='Mini-Ranger 2'))
 &&demo.cards.some(c=>c.rows.some(r=>r.value==='Dura-Spark 400'))
 &&demo.cards.some(c=>c.rows.some(r=>r.value==='GeoEel'))
 &&demo.cards.some(c=>c.rows.some(r=>r.value==='K-Pos DP-11'))
 &&demo.contacts.length===1
 &&demo.contacts[0].rows.some(r=>r.value==='Casey Example')
 &&demo.contacts[0].rows.some(r=>r.value==='555-0101')
 &&demo.contacts[0].rows.some(r=>r.value==='marine-ops@example.org'),
 demo);
ok('footer is the ResearchVessels.org line and names no company',
 demo.footer==='A feature of ResearchVessels.org'
 &&hostile.footer==='A feature of ResearchVessels.org'
 &&!/CPU Guru|cpu-guru\.com/i.test(demoText+hostileText));
ok('builder output has no em dash or en dash',
 demoStrings.every(s=>!DASH.test(s))&&!DASH.test(hostileText));

const sharp=api.buildVesselReport({
 id:'MV-0423',
 name:'Hugh R. Sharp',
 isDemo:false,
 fields:{name:'Hugh R. Sharp',imo:'9388443',speed_max_kn:'12.1',draft:'2.7'}
},{date:'2026-12-01'});
ok('a real registry id is named in the header and the filename',
 sharp.filename==='hugh-r-sharp-core-profile.pdf'
 &&sharp.isDemo===false
 &&sharp.notice===''
 &&sharp.header.includes('Registry id: MV-0423')
 &&sharp.contacts.length===0
 &&!JSON.stringify(sharp).includes('45.11')
 &&!JSON.stringify(sharp).includes('Big Kahuna'));

const sources=['assets/core_profile_report.js','assets/core_profile_demo.js','assets/core_profile.js','operators.html','assets/style.css'];
const badSrc=[];
sources.forEach(rel=>{
 const text=readFileSync(root+rel,'utf8');
 if(rel!=='assets/core_profile.js'&&rel!=='operators.html'&&rel!=='assets/style.css'){
  if(/CPU Guru|cpu-guru\.com/i.test(text))badSrc.push(rel+' company');
 }
 if(rel==='assets/core_profile_report.js'&&/CPU Guru|cpu-guru\.com/i.test(text))badSrc.push(rel);
 if(DASH.test(text)&&rel!=='assets/core_profile.js')badSrc.push(rel+' dash');
});
const reportFile=readFileSync(root+'assets/core_profile_report.js','utf8');
const demoFile=readFileSync(root+'assets/core_profile_demo.js','utf8');
ok('new report and demo sources have no em dash, en dash, or CPU Guru link',
 !DASH.test(reportFile)&&!DASH.test(demoFile)&&!/CPU Guru|cpu-guru\.com/i.test(reportFile)&&badSrc.length===0,badSrc);

const coreSrc=readFileSync(root+'assets/core_profile.js','utf8');
ok('operator portal draws the PDF through the report renderer',
 coreSrc.includes('RV_CORE_REPORT')&&coreSrc.includes('renderVesselPdf')&&typeof api.renderVesselPdf==='function'
 &&api.DEMO_BANNER==='Fictitious demonstration vessel, all values are demo data'
 &&api.MISSING==='Not listed'&&api.REPORT_TITLE==='Vessel Equipment Report');

ok('demo cover lists the key specifications that exist and a clear banner',
 demo.banner===api.DEMO_BANNER
 &&demo.displayDate==='1 Dec 2026'
 &&demo.vesselId==='DEMO-KAHUNA'
 &&demo.summary.some(item=>item.label==='Length'&&item.value==='45.11 m')
 &&demo.summary.some(item=>item.label==='Gross tonnage'&&item.value==='498')
 &&demo.summary.some(item=>item.label==='Science berths'&&item.value==='14')
 &&demo.summary.some(item=>item.label==='Cruise speed'&&item.value==='10.5 kn')
 &&!demo.summary.some(item=>item.id==='beam')
 &&demo.outline.some(item=>item.title==='Hull, propulsion and dynamic positioning')
 &&demo.personnel&&demo.personnel.heading==='Personnel'
 &&demo.personnel.rows.length===1
 &&demo.personnel.rows[0].includes('Casey Example')
 &&demo.personnel.rows[0].includes('marine-ops@example.org'));

ok('a registry vessel has no demo banner and does not publish contacts',
 sharp.banner===''&&sharp.notice===''&&sharp.personnel==null
 &&sharp.summary.some(item=>item.label==='Draft'&&item.value==='2.7 m')
 &&!sharp.summary.some(item=>item.id==='len')
 &&sharp.outline.some(item=>item.title==='Identity and registry')
 &&sharp.outline.every(item=>item.title!=='Personnel'));

const folded=api.buildVesselReport({
 id:'MV-0304',
 name:'Laura Bassi',
 isDemo:false,
 fields:{
  name:'Laura Bassi',
  operator:'Istituto Nazionale di Oceanografia e di Geofisica Sperimentale \u2013 OGS',
  homeport:'Portoro\u017e, Slovenia',
  draft:'5.9'
 }
},{date:'2026-12-01'});
const foldedText=JSON.stringify(folded);
ok('printed text folds en dashes and letters outside Helvetica',
 folded.operator.includes('OGS')&&folded.operator.includes('-')&&!DASH.test(folded.operator)
 &&folded.summary.some(item=>item.label==='Home port'&&item.value==='Portoroz, Slovenia')
 &&!DASH.test(foldedText)&&folded.banner===''&&folded.vesselId==='MV-0304');

const demoBox={window:{}};
vm.runInNewContext(demoFile,demoBox,{filename:'core_profile_demo.js'});
const pack=demoBox.window.RV_CORE_DEMO;
const full=api.buildVesselReport({
 id:pack.vessel.id,
 name:pack.vessel.name,
 isDemo:true,
 fields:pack.fields,
 cards:pack.cards,
 contacts:pack.contacts
},{date:'2026-12-01'});
const fullText=JSON.stringify(full);
const grav=full.equipment.find(g=>g.heading==='Science instruments and sensors');
const gravRow=grav&&grav.rows.find(r=>r[0]==='Gravimeter (demo)');
ok('full Big Kahuna model keeps every gear group and marks blank cells Not listed',
 full.banner===api.DEMO_BANNER
 &&full.summary.some(item=>item.value==='45.11 m')
 &&full.summary.some(item=>item.label==='Beam'&&item.value==='10.06 m')
 &&full.summary.some(item=>item.label==='Home port'&&item.value==='Cape May, New Jersey')
 &&full.summary.some(item=>item.label==='Built'&&item.value==='2001')
 &&full.summary.some(item=>item.label==='Last refit'&&item.value==='2019')
 &&full.equipment.length===9
 &&full.equipment.find(g=>g.heading==='Lifting gear')
 &&full.equipment.find(g=>g.heading==='Lifting gear').rows.some(r=>r.includes('A-frame'))
 &&full.equipment.find(g=>g.heading==='Lifting gear').rows.some(r=>r.includes('Crane'))
 &&full.personnel&&full.personnel.rows.length===4
 &&full.personnel.rows.some(r=>r.includes('Casey Example'))
 &&full.equipment.find(g=>g.heading==='Laboratories').columns.includes('Air conditioned')
 &&full.equipment.find(g=>g.heading==='Laboratories').rows[0].includes('yes')
 &&grav&&gravRow&&grav.columns.includes('Frequency, range, or depth rating')
 &&gravRow.includes('Air-Sea II')&&gravRow.includes('Not listed')
 &&!/CPU Guru|cpu-guru\.com/i.test(fullText)&&!DASH.test(fullText));

function recordingDoc(){
 const texts=[];
 let pages=1;
 let current=1;
 const doc={
  texts,
  calls:[],
  internal:{pageSize:{getWidth:()=>612,getHeight:()=>792}},
  setFont(){},
  setFontSize(){},
  setTextColor(){},
  setFillColor(){},
  setDrawColor(){},
  setLineWidth(){},
  setLineDashPattern(){},
  setProperties(){},
  rect(){},
  line(){},
  splitTextToSize(t){return [String(t)];},
  getTextWidth(t){return String(t).length*5;},
  text(t){texts.push(String(t));},
  addPage(){pages+=1;current=pages;},
  getNumberOfPages(){return pages;},
  setPage(n){current=n;},
  autoTable(opts){this.calls.push(opts);this.lastAutoTable={finalY:240};}
 };
 return doc;
}
const recorded=recordingDoc();
let recordErr=null;
try{api.renderVesselPdf(recorded,full);}catch(err){recordErr=String(err&&err.message||err);}
const painted=recorded.texts.join('\n');
ok('renderer paints the banner, contents, running title, footer, and page numbers',
 !recordErr
 &&painted.includes('Big Kahuna (fictitious)')
 &&painted.includes(api.DEMO_BANNER)
 &&painted.includes('Key specifications')
 &&painted.includes('Contents')
 &&painted.includes('Vessel Equipment Report')
 &&painted.includes('A feature of ResearchVessels.org')
 &&painted.includes('Page 1 of')
 &&painted.includes('1 Dec 2026')
 &&recorded.calls.length>=full.sections.length
 &&recorded.calls.every(opts=>opts.headStyles&&opts.headStyles.fillColor&&opts.alternateRowStyles&&opts.styles&&opts.styles.overflow==='linebreak')
 &&full.outline[0]&&full.outline[0].page>=2
 &&!DASH.test(painted)&&!/CPU Guru|cpu-guru\.com/i.test(painted),
 {recordErr,pages:full.outline.map(item=>item.title+' p'+item.page)});

let jsPDF=null;
let pdfErr=null;
try{
 const mod=await import('jspdf');
 jsPDF=mod.jsPDF;
 await import('jspdf-autotable');
}catch(err){pdfErr=String(err&&err.message||err);}
if(!jsPDF){
 ok('jspdf 2.5.2 renders a letter-size report',false,pdfErr);
}else{
 const doc=new jsPDF({unit:'pt',format:'letter',compress:false});
 api.renderVesselPdf(doc,full);
 const buf=Buffer.from(doc.output('arraybuffer'));
 const raw=buf.toString('latin1');
 const pageCount=(raw.match(/\/Type \/Page(?!s)/g)||[]).length;
 const sharpDoc=new jsPDF({unit:'pt',format:'letter',compress:false});
 api.renderVesselPdf(sharpDoc,sharp);
 const sharpRaw=Buffer.from(sharpDoc.output('arraybuffer')).toString('latin1');
 ok('jspdf 2.5.2 renders a letter-size report',
  pageCount>=3
  &&raw.includes('Big Kahuna')
  &&raw.includes('Fictitious demonstration vessel')
  &&raw.includes('Vessel Equipment Report')
  &&raw.includes('A feature of ResearchVessels.org')
  &&raw.includes('Not listed')
  &&raw.includes('Page 1 of')
  &&/MediaBox \[0 0 612\.? 792\.?\]/.test(raw)
  &&buf.length<500000
  &&!raw.includes('CPU Guru')
  &&!raw.includes('cpu-guru.com')
  &&!DASH.test(raw)
  &&sharpRaw.includes('Hugh R. Sharp')
  &&!sharpRaw.includes('Fictitious demonstration vessel')
  &&!sharpRaw.includes('Big Kahuna')
  &&!DASH.test(sharpRaw),
  {bytes:buf.length,pages:pageCount});
}

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('CORE PROFILE REPORT SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
