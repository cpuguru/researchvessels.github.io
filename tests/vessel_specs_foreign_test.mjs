// Tier 1 and Tier 2 foreign spec fields: catalog, fictitious fixture, live rows stay null.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;

let self='';
try{self=execFileSync('python3',[root+'tools/vessel_spec_fields.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('catalog self-test passes',/vessel_spec_fields SUMMARY: (\d+)\/\1 passed$/.test(self.trim().split('\n').pop()),self.trim().split('\n').pop());

const catalogRaw=readFileSync(root+'data/schema/vessel_spec_fields.json','utf8');
const catalogJs=readFileSync(root+'data/vessel_spec_fields.js','utf8');
const sampleRaw=readFileSync(root+'data/schema/vessel_specs_sample.json','utf8');
const foreignRaw=readFileSync(root+'data/schema/vessel_specs_foreign_sample.json','utf8');
const schemaRaw=readFileSync(root+'data/schema/Vessel_Specs_2026-12.md','utf8');
const coreRaw=readFileSync(root+'data/schema/Core_Profile_2026-11-30.md','utf8');
const viewRaw=readFileSync(root+'assets/vessel_specs_view.js','utf8');
const vesselsRaw=readFileSync(root+'data/vessels.json','utf8');
const data=JSON.parse(readFileSync(root+'data/vessel_specs.json','utf8'));
const sample=JSON.parse(sampleRaw);
const catalog=JSON.parse(catalogRaw);
const foreign=JSON.parse(foreignRaw);
const vessels=JSON.parse(vesselsRaw.replace(/:NaN/g,':null'));
const keys=Object.keys(catalog.fields);

ok('catalog has 24 fields',keys.length===24,keys.length);
ok('files have no em or en dash',![catalogRaw,catalogJs,foreignRaw,schemaRaw,coreRaw,viewRaw].some(t=>DASH.test(t)));
ok('fictitious fixture is not a directory ship',
  foreign.example_vessel_id==='DEMO-FOREIGN-SPECS'
  &&!vessels.some(v=>v.id==='DEMO-FOREIGN-SPECS'||v.name===foreign.example_name)
  &&!/DEMO-FOREIGN-SPECS/.test(JSON.stringify(data)));
ok('live data is not given the fictitious values',!/example-foreign-specs/.test(JSON.stringify(data)));
ok('every new field is named in the spec schema',keys.every(k=>schemaRaw.includes('`'+k+'`')));
ok('core keys for new scalars are documented',keys.filter(k=>catalog.fields[k].core).every(k=>coreRaw.includes('`'+k+'`')));
ok('Atlantics sample lists the new keys as null',keys.every(k=>Object.prototype.hasOwnProperty.call(sample.fields,k)&&sample.fields[k]===null));
ok('sample field order ends with the new keys',Object.keys(sample.fields).slice(-keys.length).join()===keys.join());
ok('js twin is the catalog',catalogJs.startsWith('/* Twin of data/schema/vessel_spec_fields.json. Do not edit. */\nwindow.RV_VESSEL_SPEC_FIELDS='));

let liveNull=true,shape=true;
for(const rec of Object.values(data.vessels)){
  if(Object.keys(rec.fields).join()!==Object.keys(sample.fields).join())shape=false;
  for(const key of keys){
    if(rec.fields[key]!==null)liveNull=false;
  }
}
ok('live spec rows keep the sample field order',shape);
ok('live values for the new keys stay null',liveNull);
ok('vessels.json was not given these keys',!vessels.some(v=>keys.some(k=>Object.prototype.hasOwnProperty.call(v,k))));
ok('unknown versus none is documented',/JSON null/.test(catalog.unknown||'')&&catalog.none_versus_unknown.dp_imo_class.includes('0 = published none'));
ok('view uses text nodes and safeUrl',/RV\.h\(/.test(viewRaw)&&/safeUrl/.test(viewRaw)&&!/innerHTML/.test(viewRaw));
ok('external source links open in a new tab',/target:'_blank'/.test(viewRaw)&&/rel:'noopener'/.test(viewRaw));

const enums={
  class_society:['LR','DNV','BV','ABS','GL','RINA','NK','CCS','other'],
  ice_class_system:['polar_class','finnish_swedish','class_society','canadian_arctic','other'],
  dp_imo_class:[0,1,2,3],
  lifting_gear_type:['a_frame','j_frame','crane','gantry','sliding_beam','boom'],
  capability_tags:['seismic_2d','seismic_3d','trawl','fisheries_acoustics','coring_piston','multibeam_deep','rov_support','auv_support','hov_support','mooring_ops','ice_operations','drilling','clean_chemistry']
};
ok('enum values match the assessment',Object.entries(enums).every(([name,want])=>JSON.stringify((catalog.enums[name]||[]).map(i=>i.value))===JSON.stringify(want)));
ok('fixture uses allowed enum values',
  catalog.enums.class_society.some(i=>i.value===foreign.fields.class_society.value)
  &&catalog.enums.ice_class_system.some(i=>i.value===foreign.fields.ice_class_system.value)
  &&[0,1,2,3].includes(foreign.fields.dp_imo_class.value)
  &&foreign.fields.capability_tags.value.every(t=>catalog.enums.capability_tags.some(i=>i.value===t)));
ok('boolean false is stored, not omitted',foreign.fields.supports_hov.value===false);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('vessel_specs_foreign_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
