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
// AIS vendor-name screening happens in the private pre-merge review.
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

const overlayBlob=JSON.stringify(overlay);
ok('overlay never stores CFCC typo WDH2987',!overlayBlob.includes('WDH2987'));
ok('Cape Hatteras overlay has no call_sign cell',!(((overlay.vessels||{})['MV-0178']||{}).fields||{}).call_sign);
ok('Point Sur overlay has no expired WDI6566',((((overlay.vessels||{})['MV-0812']||{}).fields||{}).call_sign||{}).value!=='WDI6566'&&!((((overlay.vessels||{})['MV-0812']||{}).fields||{}).call_sign));
ok('JOIDES overlay keeps brochure call sign 5BMM3',((((overlay.vessels||{})['MV-0480']||{}).fields||{}).call_sign||{}).value==='5BMM3');
ok('quality audit does not flag the three resolved call signs',!(audit.flagged||[]).some(r=>['MV-0178','MV-0480','MV-0812'].includes(r.vessel_id)&&r.field==='call_sign'));

const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const by=Object.fromEntries(vessels.map(v=>[v.id,v]));
ok('Cape Hatteras directory uses FCC WDH2897 / 367740000',by['MV-0178'].cs==='WDH2897'&&by['MV-0178'].mmsi==='367740000'&&by['MV-0178'].cs_former==='WRZ8934'&&by['MV-0178'].mmsi_former==='366929330');
ok('Duke/UNC Cape Hatteras row keeps WRZ8934 / 366929330',by['MV-0177'].cs==='WRZ8934'&&by['MV-0177'].mmsi==='366929330');
ok('Point Sur directory uses FCC WDR5050 / 367720010',by['MV-0812'].cs==='WDR5050'&&by['MV-0812'].mmsi==='367720010'&&by['MV-0812'].cs_former==='WDI6566; WSC2276'&&by['MV-0812'].mmsi_former==='366974890');
ok('JOIDES directory uses 5BMM3 with former D5BC',by['MV-0480'].cs==='5BMM3'&&by['MV-0480'].cs_former==='D5BC'&&by['MV-0480'].mmsi==='209489000');
ok('Walton Smith directory uses FCC WDL9255 / 367020910',by['MV-0309'].cs==='WDL9255'&&by['MV-0309'].cs_former==='WCZ6292'&&by['MV-0309'].mmsi==='367020910'&&by['MV-0309'].imo==='8964501');
ok('Hugh R. Sharp directory uses FCC WDL9840 with former WDC6908',by['MV-0423'].cs==='WDL9840'&&by['MV-0423'].cs_former==='WDC6908'&&by['MV-0423'].mmsi==='367063060'&&by['MV-0423'].imo==='9388443'&&by['MV-0423'].cs!=='WDC9608'&&by['MV-0423'].cs_former!=='WDL9840');
ok('quality module documents FCC drop reasons',/3552838/.test(qualityRaw)&&/5377607/.test(qualityRaw)&&/2026-12-06/.test(qualityRaw));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('specs_quality_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
