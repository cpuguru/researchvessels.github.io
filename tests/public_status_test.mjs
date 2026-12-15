// Public downloads publish the reviewed ship status and keep the old value as legacy_status.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2013|\u2014/;
const LEVELS=['Active','Listed','Probable','Dormant','Unconfirmed','Under Construction','Retired'];
const NO_OVERLAY=['MV-0054','MV-0280','MV-0462','MV-0974','MV-1092','MV-1099'];

function normStatus(value){
  const t=value==null?'':String(value).trim();
  if(LEVELS.includes(t))return t;
  const l=t.toLowerCase();
  if(l==='out of service'||l==='retired'||l==='scrapped'||l==='lost')return 'Retired';
  if(l==='under construction'||l==='in construction'||l==='building')return 'Under Construction';
  return 'Unconfirmed';
}

let self='';
try{self=execFileSync('python3',[root+'tools/apply_public_status.py','--self-test'],{encoding:'utf8'})}
catch(err){self=String(err.stdout||'')+String(err.stderr||err)}
ok('apply_public_status self-test passes',/SELF-TEST OK/.test(self),self.slice(-300));

let check='';
let checkCode=1;
try{
  check=execFileSync('python3',[root+'tools/apply_public_status.py','--check'],{encoding:'utf8'});
  checkCode=0;
}catch(err){
  checkCode=err.status||1;
  check=String(err.stdout||'')+String(err.stderr||err);
}
ok('apply_public_status --check matches the committed files',checkCode===0&&/no change/.test(check),check.slice(-300));

const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const jsRaw=readFileSync(root+'data/vessels.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'vessels.js'});
const fromJs=sandbox.window.RV_VESSELS;
const api=JSON.parse(readFileSync(root+'api/v1/vessels.json','utf8'));
const overlay=JSON.parse(readFileSync(root+'data/vessel_status.json','utf8'));
const apiOverlay=JSON.parse(readFileSync(root+'api/v1/vessel_status.json','utf8'));
const index=JSON.parse(readFileSync(root+'api/v1/index.json','utf8'));
const rows=overlay.vessels||{};

ok('vessels.js matches vessels.json',JSON.stringify(fromJs)===JSON.stringify(vessels));
ok('api/v1/vessels.json matches data/vessels.json',JSON.stringify(api)===JSON.stringify(vessels));
ok('api/v1/vessel_status.json matches data/vessel_status.json',JSON.stringify(apiOverlay)===JSON.stringify(overlay));

const ids=vessels.map(v=>v.id);
ok('record ids stay unique and in order',ids.length===1560&&new Set(ids).size===ids.length&&ids.every((id,i)=>i===0||ids[i-1]<id));

const legacyCounts={};
const statusCounts={};
let fieldOk=true;
let matchOk=true;
let legacyOk=true;
const bad=[];
const LEGACY=new Set(['active','out of service','under construction']);
for(const v of vessels){
  legacyCounts[v.legacy_status==null?'null':v.legacy_status]=(legacyCounts[v.legacy_status==null?'null':v.legacy_status]||0)+1;
  statusCounts[v.status]=(statusCounts[v.status]||0)+1;
  if(!('legacy_status' in v)||!('status' in v)||!('status_date' in v)||!('status_source' in v))fieldOk=false;
  if(v.legacy_status!=null&&!LEGACY.has(v.legacy_status))legacyOk=false;
  const st=rows[v.id];
  const expect=st&&st.status!=null?normStatus(st.status):normStatus(v.legacy_status);
  if(v.status!==expect){matchOk=false;if(bad.length<5)bad.push(v.id+':'+v.status+'!='+expect)}
  if(st){
    const date=Object.prototype.hasOwnProperty.call(st,'status_date')&&(st.status_date==null||typeof st.status_date==='string')?st.status_date:null;
    const source=Object.prototype.hasOwnProperty.call(st,'status_source')&&(st.status_source==null||typeof st.status_source==='string')?st.status_source:null;
    if(v.status_date!==date||v.status_source!==source){matchOk=false;if(bad.length<5)bad.push(v.id+' date/source')}
  }else if(v.status_date!=null||v.status_source!=null){
    matchOk=false;if(bad.length<5)bad.push(v.id+' extra date');
  }
}
ok('every record has status, legacy_status, status_date, and status_source',fieldOk);
ok('legacy_status keeps the old vocabulary',legacyOk&&legacyCounts.active===1281&&legacyCounts['out of service']===265&&legacyCounts['under construction']===4&&legacyCounts.null===10,legacyCounts);
ok('download status matches the overlay, and the six with no overlay use normStatus',matchOk&&NO_OVERLAY.every(id=>vessels.find(v=>v.id===id).status==='Unconfirmed'&&vessels.find(v=>v.id===id).legacy_status==='active'),{bad,statusCounts});
ok('reviewed counts are the overlay plus six Unconfirmed',
  statusCounts.Active===23&&statusCounts.Listed===463&&statusCounts.Probable===undefined
  &&statusCounts.Dormant===1&&statusCounts.Unconfirmed===794
  &&statusCounts['Under Construction']===5&&statusCounts.Retired===274,statusCounts);

const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
ok('Taani is Under Construction from the Oregon State University page, without the Rachel Carson MFP row',
  by['MV-1043'].name==='Taani'&&by['MV-1043'].legacy_status==='active'&&by['MV-1043'].status==='Under Construction'
  &&by['MV-1043'].status_date==='2026-12-15'&&by['MV-1043'].status_source==="Oregon State University: R/V Taani"
  &&rows['MV-1043'].status==='Under Construction'
  &&rows['MV-1043'].status_basis==="Oregon State University's R/V Taani page says it is currently under construction. Delivery is estimated for late 2026, with funded science operations planned for 2028."
  &&rows['MV-1043'].status_url==='https://marineops.oregonstate.edu/rv-taani'
  &&!/4720|Endeavour/.test(rows['MV-1043'].status_basis));
ok('Blue Heron and Savannah stay Active on recorded UNOLS MFP departures',
  by['MV-0152'].name==='Blue Heron'&&by['MV-0152'].status==='Active'
  &&by['MV-0152'].status_date==='2026-12-15'
  &&by['MV-0152'].status_source==='UNOLS vessel schedules (Marine Facilities Planning)'
  &&rows['MV-0152'].status_basis==='UNOLS MFP records BH26-20 (MNDNR 2026 Survey) departing Duluth on 2026-10-20.'
  &&rows['MV-0152'].status_url==='https://www.mfp.us/programme/gridtimeline'
  &&by['MV-0923'].name==='Savannah'&&by['MV-0923'].status==='Active'
  &&by['MV-0923'].status_date==='2026-12-15'
  &&rows['MV-0923'].status_basis==='UNOLS MFP records TEAL-SHIPS 6 departing Savannah on 2026-12-04.'
  &&rows['MV-0923'].status_source==='UNOLS vessel schedules (Marine Facilities Planning)'
  &&rows['MV-0923'].status_url==='https://www.mfp.us/programme/gridtimeline'
  &&!DASH.test(rows['MV-1043'].status_basis+rows['MV-0152'].status_basis+rows['MV-0923'].status_basis));
ok('MV-0423 Hugh R. Sharp is Active with the overlay date and the old active value',
  by['MV-0423'].name==='Hugh R. Sharp'&&by['MV-0423'].legacy_status==='active'&&by['MV-0423'].status==='Active'
  &&by['MV-0423'].status_date==='2026-12-14'&&by['MV-0423'].status_source==='R2R cruise catalog (CC0)'
  &&by['MV-0423'].imo==='9388443');
ok('MV-0001 stays out of service in legacy_status and is Retired',
  by['MV-0001'].legacy_status==='out of service'&&by['MV-0001'].status==='Retired'&&by['MV-0001'].status_date==null);
ok('Dormant, Unconfirmed, and Under Construction samples match the overlay',
  by['MV-1198'].status==='Dormant'&&rows['MV-1198'].status==='Dormant'
  &&by['MV-0002'].status==='Unconfirmed'&&by['MV-0002'].legacy_status==='active'
  &&by['MV-1067'].status==='Under Construction'&&by['MV-1067'].legacy_status==='under construction'
  &&by['MV-1067'].status_date===rows['MV-1067'].status_date);
ok('a year-only evidence date is copied as stored',by['MV-0334'].status_date==='2002'&&by['MV-0334'].status==='Retired');

const endpoint=index.endpoints.find(e=>e.id==='vessel_status');
const vesselEndpoint=index.endpoints.find(e=>e.id==='vessels');
ok('api/v1/index.json lists the overlay and the new vessel fields',
  endpoint&&endpoint.href==='/api/v1/vessel_status.json'&&endpoint.source==='/data/vessel_status.json'&&endpoint.count===1554
  &&vesselEndpoint.fields.includes('legacy_status')&&vesselEndpoint.fields.includes('status')
  &&vesselEndpoint.fields.includes('status_date')&&vesselEndpoint.fields.includes('status_source'));

const app=readFileSync(root+'assets/app.js','utf8');
ok('app.js still prefers the overlay and reads legacy_status from the download',
  /const legacyRaw=own\(v,'legacy_status'\)\?v\.legacy_status:v\.status;/.test(app)
  &&/o\.status=normStatus\(st&&st\.status!=null\?st\.status:legacyRaw\)/.test(app));

const copy=[
  'tools/apply_public_status.py',
  'data/schema/Public_Vessel_Status_2026-12-11.md',
  'README.md',
  'api/v1/README.md'
].map(rel=>readFileSync(root+rel,'utf8')).join('\n');
ok('new status copy has no em dash or en dash',!DASH.test(copy)&&!DASH.test(readFileSync(root+'data.html','utf8')));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('public_status_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
