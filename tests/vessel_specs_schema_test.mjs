// Vessel spec schema proposal: conversions, Atlantis sample, no fleet edits. No browser.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;

let self='';
try{self=execFileSync('python3',[root+'tools/vessel_specs_units.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
const summary=self.trim().split('\n').pop();
ok('conversion self-test passes',/vessel_specs_units SUMMARY: (\d+)\/\1 passed$/.test(summary),summary);

const sampleRaw=readFileSync(root+'data/schema/vessel_specs_sample.json','utf8');
const schemaRaw=readFileSync(root+'data/schema/Vessel_Specs_2026-12.md','utf8');
const toolRaw=readFileSync(root+'tools/vessel_specs_units.py','utf8');
const vesselsRaw=readFileSync(root+'data/vessels.json','utf8');
const sample=JSON.parse(sampleRaw);
const vessels=JSON.parse(vesselsRaw.replace(/:NaN/g,':null'));
const atlantis=vessels.find(v=>v.id==='MV-0112');

ok('schema id is rv-vessel-specs/2026-12',sample.schema==='rv-vessel-specs/2026-12');
ok('sample is the registry Atlantis, not the fictitious demo',
  sample.example_vessel_id==='MV-0112'&&sample.example_name==='Atlantis'
  &&atlantis&&atlantis.name==='Atlantis'&&!/DEMO-KAHUNA/.test(sampleRaw));
ok('schema records that Big Kahuna is fictitious',/Big Kahuna is a fictitious/.test(schemaRaw));
ok('proposal files have no em or en dash',!DASH.test(sampleRaw)&&!DASH.test(schemaRaw)&&!DASH.test(toolRaw));
ok('vessels.json is not this schema and has no vessel_specs key',
  !/rv-vessel-specs/.test(vesselsRaw)&&!vessels.some(v=>Object.prototype.hasOwnProperty.call(v,'vessel_specs')||Object.prototype.hasOwnProperty.call(v,'loa_m')));
ok('every sample field is named in the schema',
  Object.keys(sample.fields).every(k=>schemaRaw.includes('`'+k+'`')));
ok('a null means the sheet is silent',sample.fields.ctd_staging_hangar_m2===null&&sample.fields.science_berths===null&&sample.fields.displacement_tons===null);
ok('long tons are converted and unlabeled NOAA tons are not on this ship',
  sample.fields.displacement_t.value===3568.36&&sample.fields.displacement_t.published.unit==='LT'&&sample.fields.gross_tonnage_itc.value===3304&&sample.fields.gross_tonnage_itc.unit===null);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('vessel_specs_schema_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
