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

ok('builder is exported',!!api&&typeof api.buildVesselReport==='function'&&api.FOOTER==='A feature of ResearchVessels.org');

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
  ice_class:'none',
  dp_class:'DP-1',
  stern_thruster_hp:'200'
 },
 cards:{
  instruments:[
   {description:'Gravimeter (demo)',manufacturer:'Kahuna Demo Instruments',model:'DG-100',kind:'Gravimeter',rating:'shipboard relative gravity (demo)'},
   {description:'Magnetometer (demo)',kind:'Magnetometer'},
   {description:'USBL positioning (demo)',kind:'USBL positioning'},
   {description:'Mini seismic system (demo)',kind:'Seismic reflection'},
   {description:'Dynamic positioning system (demo)',kind:'Dynamic positioning',rating:'DP-1 (demo)'}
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
 &&demo.sections.some(s=>s.rows.some(r=>r.value==='DP-1'))
 &&demo.sections.some(s=>s.rows.some(r=>r.label==='Ice class'&&r.value==='none'))
 &&demo.cards.some(c=>/Gravimeter/.test(c.title)&&c.rows.some(r=>r.value==='DG-100'))
 &&demo.cards.some(c=>/Magnetometer/.test(c.title))
 &&demo.cards.some(c=>/USBL/.test(c.title))
 &&demo.cards.some(c=>/seismic/i.test(c.title))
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

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('CORE PROFILE REPORT SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
