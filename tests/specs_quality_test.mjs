// Sourced-spec text quality: truncation, cross-vessel bleed, published echoes. No browser.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;

let self='';
try{self=execFileSync('python3',[root+'tools/specs_quality.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('quality self-test passes',/specs_quality SUMMARY: (\d+)\/\1 passed$/.test(self.trim().split('\n').pop()),self.trim().split('\n').pop());

let fieldsSelf='';
try{fieldsSelf=execFileSync('python3',[root+'tools/vessel_spec_fields.py','--self-test'],{encoding:'utf8'})}
catch(e){fieldsSelf=(e.stdout||'')+(e.stderr||'');console.log(fieldsSelf);process.exit(1)}
ok('catalog formatter self-test passes',/vessel_spec_fields SUMMARY: (\d+)\/\1 passed$/.test(fieldsSelf.trim().split('\n').pop()),fieldsSelf.trim().split('\n').pop());

const qualityRaw=readFileSync(root+'tools/specs_quality.py','utf8');
const fieldsRaw=readFileSync(root+'tools/vessel_spec_fields.py','utf8');
const viewRaw=readFileSync(root+'assets/vessel_specs_view.js','utf8');
const overlay=JSON.parse(readFileSync(root+'data/sources/specs_curated.json','utf8'));
ok('quality tools have no em or en dash',![qualityRaw,fieldsRaw,viewRaw].some(t=>DASH.test(t)));
ok('no Spire credit',!/\bspire\b/i.test(qualityRaw.split('def self_test')[0]+fieldsRaw+viewRaw));
ok('formatter uses published_adds_information',/published_adds_information/.test(fieldsRaw));
ok('view skips restated published text',/publishedAdds/.test(viewRaw)&&/Launched in/.test(qualityRaw)&&/looksTruncated/.test(viewRaw));

const atl=((overlay.vessels||{})['MV-0112']||{}).fields||{};
ok('Atlantis overlay has no Armstrong call sign or IMO',!atl.call_sign&&!atl.official_registry_number);
ok('Atlantis overlay has no Tioga fuel cell',!atl.fuel_capacity_m3);
ok('Atlantis overlay has no 2004 launch or 1964 commission',!atl.launched&&!atl.commissioned);
ok('Atlantis builder is complete',atl.builder&&atl.builder.value==='Halter Marine of Pascagoula, Mississippi');
ok('Atlantis overlay still sources the WHOI spec page',atl.loa_m&&/ships-atlantis-specifications/.test(atl.loa_m.source_url||''));

const arm=((overlay.vessels||{})['MV-0690']||{}).fields||{};
ok('Armstrong keeps its own call sign WARL',arm.call_sign&&arm.call_sign.value==='WARL');
ok('Armstrong brochure commission is dropped',!arm.commissioned);

const uw=((overlay.vessels||{})['MV-0874']||{}).fields||{};
ok('UW Rachel Carson does not keep MBARI call sign',!uw.call_sign||uw.call_sign.value!=='WDF9370');
ok('UW Rachel Carson keeps the cruise-planning LOA',uw.loa_m&&Math.abs(uw.loa_m.value-21.946)<1e-6);

const too=((overlay.vessels||{})['MV-0312']||{}).fields||{};
const tooFuel=too.fuel_capacity_m3;
ok('Falkor too does not keep original Falkor fuel from rv-falkor',!tooFuel||!/\/rv-falkor\//.test(tooFuel.source_url||''));

const auditRaw=readFileSync(root+'data/review/specs_quality_audit.json','utf8');
const audit=JSON.parse(auditRaw);
ok('audit report exists',audit.schema==='rv-specs-quality-audit/2026-12'&&Array.isArray(audit.changes)&&Array.isArray(audit.flagged));
ok('audit after counts are lower than before',(audit.after&&audit.after.unique_fields)<(audit.before&&audit.before.unique_fields));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('specs_quality_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
