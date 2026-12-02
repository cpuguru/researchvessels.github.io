// Optional r2r_device_type on equipment categories must be an official R2R device type name.
// Vocabulary: https://service.rvdata.us/api/vocabulary/?type=device-type (36 types, fetched 2026-12-02).
// Same names as the 2026-12-01 RV.org to R2R device type crosswalk. No per-term URI is in that crosswalk.
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const jsonPath=root+'data/equipment_categories.json';
const jsPath=root+'data/equipment_categories.js';
const raw=readFileSync(jsonPath,'utf8');
const cats=JSON.parse(raw);
const jsRaw=readFileSync(jsPath,'utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'equipment_categories.js'});
const fromJs=sandbox.window.RV_EQ_CATS;

/* Official R2R device type names. Ids such as multibeam or USBL are not stored in r2r_device_type. */
const VOCAB=new Set([
  'ADCP','Anemometer','Barometer','CTD','Expendable Probe','Flowmeter','Fluorometer','GNSS',
  'Gravimeter','Gyrocompass','HDSS','Hygrometer','INS','Magnetometer','Met Station','Multibeam Sonar',
  'Nitrate Sensor','Oxygen Sensor','pCO2','pH','PTU','Radiometer','Rain Gauge','Singlebeam Sonar',
  'Speed Log','Splitbeam Sonar','SSV','Sub-bottom profiler','Thermometer, Air','Thermometer, Water',
  'Time Server','Transmissometer','TSG','Ultra Short Baseline Positioning System','Wave Radar','winch'
]);

/* Exact and close matches, except CTD rosette (close, but not auto-mapped). */
const EXPECT={
  multibeam:'Multibeam Sonar',
  singlebeam:'Singlebeam Sonar',
  subbottom:'Sub-bottom profiler',
  adcp:'ADCP',
  fisheries_ek:'Splitbeam Sonar',
  usbl:'Ultra Short Baseline Positioning System',
  underway_seawater:'TSG',
  met_package:'Met Station',
  gravimeter:'Gravimeter',
  magnetometer:'Magnetometer'
};

/* Partial, none, and the rosette row. Winch classes are partial and must stay blank. */
const OMIT=new Set([
  'a_frame','cranes','ctd_winch','trawl_winch','traction_winch','coring','moon_pool',
  'ctd_rosette','seismic','rov','auv','hov','dp','ice_class','labs','science_berths','endurance'
]);

const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;

const rows=[];
(cats.groups||[]).forEach(g=>(g.categories||[]).forEach(c=>rows.push(c)));
const byKey=Object.fromEntries(rows.map(c=>[c.key,c]));

ok('vocabulary has the 36 official device type names',VOCAB.size===36);
ok('category file still has the 27 search categories',rows.length===27&&rows.every(c=>c&&c.key));
ok('generated js matches equipment_categories.json',JSON.stringify(fromJs)===JSON.stringify(cats));
ok('category json has no em or en dash',!DASH.test(raw)&&!DASH.test(jsRaw));

rows.forEach(c=>{
  if(!Object.prototype.hasOwnProperty.call(c,'r2r_device_type'))return;
  ok(c.key+' r2r_device_type is in the R2R vocabulary',VOCAB.has(c.r2r_device_type),c.r2r_device_type);
});

Object.entries(EXPECT).forEach(([key,name])=>{
  const c=byKey[key];
  ok(key+' stores '+name,!!c&&c.r2r_device_type===name&&VOCAB.has(name),c&&c.r2r_device_type);
});

[...OMIT].forEach(key=>{
  const c=byKey[key];
  ok(key+' omits r2r_device_type',!!c&&!Object.prototype.hasOwnProperty.call(c,'r2r_device_type'),c&&c.r2r_device_type);
});

const uris=rows.filter(c=>Object.prototype.hasOwnProperty.call(c,'r2r_device_type_uri'));
ok('no r2r_device_type_uri until the crosswalk has one',uris.length===0,uris.map(c=>c.key));

const py=execFileSync('python3',['-c',`
import importlib.util, json
spec = importlib.util.spec_from_file_location('b', 'tools/build_equipment_capabilities.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
print(json.dumps(m.CATEGORIES, ensure_ascii=False))
`],{encoding:'utf8',cwd:root});
ok('builder CATEGORIES matches the category json',JSON.stringify(JSON.parse(py))===JSON.stringify(cats));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('r2r_device_type_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
