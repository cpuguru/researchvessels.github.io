// Mined vessel specifications: shape, units, a source on every value, no em or en dash. No browser.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;
const UNITS={
  loa_m:'m',lwl_m:'m',length_m:'m',beam_m:'m',draft_amidships_m:'m',draft_max_m:'m',draft_m:'m',
  hull_depth_m:'m',depth_to_main_deck_m:'m',freeboard_m:'m',side_rail_m:'m',
  lab_main_m2:'m2',lab_wet_m2:'m2',lab_additional_m2:'m2',lab_library_m2:'m2',lab_temperature_controlled_m2:'m2',
  lab_space_m2:'m2',science_storage_m2:'m2',hazmat_storage_m2:'m2',hazmat_storage_m3:'m3',aft_deck_m2:'m2',
  work_deck_m2:'m2',ctd_staging_hangar_m2:'m2',displacement_t:'t',displacement_tons:'tons',max_science_load_t:'t',
  speed_cruise_kn:'kn',speed_max_kn:'kn',speed_emergency_kn:'kn',speed_kn:'kn',range_km:'km',endurance_days:'day',
  fuel_capacity_l:'L',fuel_consumption_l_per_day:'L/day',bow_thruster_hp:'hp',propulsion_hp:'hp'
};

let self='';
try{self=execFileSync('python3',[root+'tools/build_vessel_specs.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('builder self-test passes',/build_vessel_specs SUMMARY: (\d+)\/\1 passed$/.test(self.trim().split('\n').pop()));

const dataRaw=readFileSync(root+'data/vessel_specs.json','utf8');
const jsRaw=readFileSync(root+'data/vessel_specs.js','utf8');
const conflictRaw=readFileSync(root+'data/review/specs_conflicts.json','utf8');
const coverageRaw=readFileSync(root+'data/review/specs_coverage.json','utf8');
const toolRaw=readFileSync(root+'tools/build_vessel_specs.py','utf8');
const vesselsRaw=readFileSync(root+'data/vessels.json','utf8');
const sample=JSON.parse(readFileSync(root+'data/schema/vessel_specs_sample.json','utf8'));
const data=JSON.parse(dataRaw);
const conflicts=JSON.parse(conflictRaw);
const coverage=JSON.parse(coverageRaw);
const vessels=JSON.parse(vesselsRaw.replace(/:NaN/g,':null'));
const keys=Object.keys(sample.fields);

ok('schema id',data.schema==='rv-vessel-specs/2026-12');
ok('files have no em or en dash',![dataRaw,jsRaw,conflictRaw,coverageRaw,toolRaw].some(t=>DASH.test(t)));
ok('js twin matches the json',jsRaw.startsWith('/* Twin of data/vessel_specs.json. Do not edit. */\nwindow.RV_VESSEL_SPECS=')&&jsRaw.slice(jsRaw.indexOf('=')+1).trim()===JSON.stringify(data));
ok('vessels.json was not given this schema',!/rv-vessel-specs/.test(vesselsRaw)&&!vessels.some(v=>Object.prototype.hasOwnProperty.call(v,'vessel_specs')||Object.prototype.hasOwnProperty.call(v,'loa_m')));
ok('conflicts stay out of the timeline file',!readFileSync(root+'data/review/timeline_conflicts.json','utf8').includes('rv-vessel-specs'));
ok('directory size',coverage.directory_ships===vessels.length&&coverage.with_any_spec===Object.keys(data.vessels).length);
ok('histogram sums to the directory',Object.values(coverage.histogram_fields_filled).reduce((a,b)=>a+b,0)===vessels.length);
ok('current UNOLS and NOAA fleets each have a spec',coverage.fleets.unols_current.missing.length===0&&coverage.fleets.noaa_current.missing.length===0&&coverage.fleets.unols_current.ships===17&&coverage.fleets.noaa_current.ships===15);

let shape=true, sourced=true, units=true;
for(const [id,rec] of Object.entries(data.vessels)){
  if(!vessels.some(v=>v.id===id)||Object.keys(rec.fields).join()!==keys.join()) shape=false;
  for(const [key,item] of Object.entries(rec.fields)){
    if(item===null) continue;
    if(!item.source_url||!item.source_url.startsWith('https://')||!ISO.test(item.as_of||'')) sourced=false;
    if(item.value!==null&&Object.prototype.hasOwnProperty.call(UNITS,key)&&item.unit!==UNITS[key]) units=false;
    if(key==='gross_tonnage_itc'&&item.value!==null&&item.unit!==null) units=false;
  }
}
ok('every ship is in the directory and has the schema fields in order',shape);
ok('every stored value has an https source and an as-of date',sourced);
ok('numeric units follow the schema and GT is dimensionless',units);
ok('no personnel contact text',!/Commanding Officer|@[a-z]+\.noaa\.gov|Homeport Phone/.test(dataRaw));
ok('fictitious demo ship is not a data row',!/DEMO-KAHUNA|Big Kahuna/.test(dataRaw));
ok('renamed Moana Wave profile was not copied onto Alpha Crucis',!data.vessels['MV-0051']);
ok('NOAA Pisces is MV-0803',data.vessels['MV-0803']&&!data.vessels['MV-0801']);
ok('UW Rachel Carson is the cruise-planning row',data.vessels['MV-0874']&&!data.vessels['MV-0873']);

const atl=data.vessels['MV-0112'].fields;
ok('Atlantis LOA stays 274 ft',atl.loa_m.value===83.515&&atl.loa_m.unit==='m');
ok('Atlantis displacement is the newer long-ton figure, not GT',atl.displacement_t.published.number===3510&&atl.displacement_t.unit==='t'&&atl.gross_tonnage_itc.value===3304);
ok('Atlantis cold rooms are not summed',atl.lab_temperature_controlled_m2.value===null&&atl.lab_temperature_controlled_m2.components.length===2);

const sette=data.vessels['MV-0764'].fields;
ok('Sette range is the live page figure',sette.range_km.published.number===17487&&sette.range_km.unit==='km');
ok('Sette tons are not converted',sette.displacement_tons.unit==='tons'&&sette.displacement_t===null);
ok('Sette depth to main deck is 22 ft',sette.depth_to_main_deck_m.published.number===22&&sette.depth_to_main_deck_m.unit==='m');

ok('conflicts name the ship, the field, and both sources',conflicts.conflicts.length>0&&conflicts.conflicts.every(c=>c.vessel_id&&c.field&&c.kind&&c.kept_url&&c.kept_url.startsWith('https://')));
ok('Bigelow page range is kept and the longer figure is logged',conflicts.conflicts.some(c=>c.vessel_id==='MV-0403'&&c.field==='range_km'&&c.kept_published==='1200'&&String(c.other_published).includes('12000')));
ok('Armstrong directory length was not overwritten',vessels.find(v=>v.id==='MV-0690').len===83.5&&data.vessels['MV-0690'].fields.loa_m.published.number===238);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('vessel_specs_data_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
