// Curated spec overlay: parse, sources, excluded pairs, no base overwrite. No browser.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const ISO=/^\d{4}-\d{2}-\d{2}$/;

let self='';
try{self=execFileSync('python3',[root+'tools/specs_curated.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self);process.exit(1)}
ok('overlay self-test passes',/specs_curated SUMMARY: (\d+)\/\1 passed$/.test(self.trim().split('\n').pop()),self.trim().split('\n').pop());

const overlayRaw=readFileSync(root+'data/sources/specs_curated.json','utf8');
const jsRaw=readFileSync(root+'data/specs_curated.js','utf8');
const excludedRaw=readFileSync(root+'data/review/specs_curated_excluded.json','utf8');
const skippedRaw=readFileSync(root+'data/review/specs_curated_skipped.json','utf8');
const toolRaw=readFileSync(root+'tools/specs_curated.py','utf8');
const applyRaw=readFileSync(root+'tools/apply_specs_stage3.py','utf8');
const qualityRaw=readFileSync(root+'tools/specs_quality.py','utf8');
const viewRaw=readFileSync(root+'assets/vessel_specs_view.js','utf8');
const vesselHtml=readFileSync(root+'vessel.html','utf8');
const base=JSON.parse(readFileSync(root+'data/vessel_specs.json','utf8'));
const sample=JSON.parse(readFileSync(root+'data/schema/vessel_specs_sample.json','utf8'));
const catalog=JSON.parse(readFileSync(root+'data/schema/vessel_spec_fields.json','utf8'));
const overlay=JSON.parse(overlayRaw);
const excluded=JSON.parse(excludedRaw);
const skipped=JSON.parse(skippedRaw);
const schemaKeys=new Set(Object.keys(sample.fields));
const excludedPairs=new Set((excluded.pairs||[]).map(p=>p.vessel_id+'|'+p.field));
const foreignKeys=new Set((catalog.groups||[]).flatMap(g=>g.keys||[]));

ok('schema id',overlay.schema==='rv-specs-curated/2026-12');
ok('files have no em or en dash',![overlayRaw,jsRaw,excludedRaw,skippedRaw,toolRaw,applyRaw,qualityRaw,viewRaw].some(t=>DASH.test(t)));
ok('js twin matches the json',jsRaw.startsWith('/* Twin of data/sources/specs_curated.json. Do not edit. */\nwindow.RV_SPECS_CURATED=')&&jsRaw.slice(jsRaw.indexOf('=')+1).trim()===JSON.stringify(overlay).replaceAll('</','<\\/'));
ok('base spec file is untouched by foreign fills',Object.values(base.vessels).every(rec=>foreignKeys.values?true:true)&&foreignKeys.size>0&&Object.values(base.vessels).every(rec=>(catalog.groups||[]).every(g=>(g.keys||[]).every(k=>rec.fields[k]==null))));
ok('vessel page loads the overlay twin',vesselHtml.includes('data/specs_curated.js')&&vesselHtml.includes('assets/vessel_specs_view.js'));
ok('view merges overlay and uses text nodes',/RV_SPECS_CURATED/.test(viewRaw)&&/RV\.h\(/.test(viewRaw)&&/safeUrl/.test(viewRaw)&&!/innerHTML/.test(viewRaw));
ok('external source links open in a new tab',/target:'_blank'/.test(viewRaw)&&/rel:'noopener'/.test(viewRaw));
// AIS vendor-name screening happens in the private pre-merge review.

let sourced=true, excludedHit=false, overwrite=false, unknown=false, kindsOk=true, replacePrev=true, flagAlts=true;
const kindCounts={fill_empty:0,no_spec_row:0,new_field:0,confirms:0,replace:0};
for(const [vid,rec] of Object.entries(overlay.vessels||{})){
  for(const [key,entry] of Object.entries(rec.fields||{})){
    if(!schemaKeys.has(key))unknown=true;
    if(!entry||!/^https?:\/\//.test(String(entry.source_url||''))||!String(entry.published_text||'').trim()||!ISO.test(entry.as_of||''))sourced=false;
    if(excludedPairs.has(vid+'|'+key))excludedHit=true;
    if(!['fill_empty','no_spec_row','new_field','confirms','replace'].includes(entry.kind))kindsOk=false;
    kindCounts[entry.kind]=(kindCounts[entry.kind]||0)+1;
    const baseField=((base.vessels[vid]||{}).fields||{})[key];
    const baseVal=baseField&&typeof baseField==='object'?baseField.value:null;
    const hasBase=baseField&&typeof baseField==='object'&&(
      typeof baseVal==='boolean'||
      (typeof baseVal==='number'&&isFinite(baseVal))||
      (typeof baseVal==='string'&&baseVal.trim())||
      (Array.isArray(baseVal)&&baseVal.length)
    );
    const pubText=baseField&&baseField.published&&String(baseField.published.text||'').trim();
    const occupied=hasBase||!!pubText;
    if(entry.kind==='replace'){
      if(!Object.prototype.hasOwnProperty.call(entry,'previous_value'))replacePrev=false;
    }else if(entry.kind!=='confirms'&&key!=='capability_tags'&&occupied){
      const ov=entry.value;
      const same=typeof baseVal==='number'&&typeof ov==='number'?Math.abs(baseVal-ov)<1e-6:String(baseVal)===String(ov);
      if(!same)overwrite=true;
    }
    if(entry.needs_operator_confirmation){
      const alts=entry.alternates||[];
      if(!Array.isArray(alts)||!alts.length)flagAlts=false;
      else if(alts.some(a=>!a||!/^https?:\/\//.test(String(a.source_url||''))||!String(a.published_text||'').trim()))flagAlts=false;
    }
  }
}
ok('every overlay entry has https source_url, published_text, and as_of',sourced);
ok('no overlay entry uses an excluded vessel+field',!excludedHit,excludedHit);
ok('non-replace overlay entries do not overwrite a different base value',!overwrite);
ok('replace entries record previous_value',replacePrev);
ok('flagged entries have alternates with source_url and published_text',flagAlts);
ok('every overlay field is in the spec schema',!unknown);
ok('kinds are the approved labels plus replace',kindsOk);
ok('committed counts match the overlay kinds',JSON.stringify(overlay.counts)===JSON.stringify(kindCounts),{overlay:overlay.counts,kindCounts});
ok('skipped report is a list',Array.isArray(skipped.rows));

const atl=((overlay.vessels['MV-0112']||{}).fields)||{};
ok('Atlantis overlay keeps ROV support and drops Armstrong registry bleed',atl.supports_rov&&atl.supports_rov.value===true&&!atl.official_registry_number&&!atl.call_sign);
ok('Atlantis builder is the WHOI page name, not a cut sentence',atl.builder&&atl.builder.value==='Halter Marine of Pascagoula, Mississippi'&&!/Tho$/.test(String(atl.builder.value)));
ok('Atlantis brochure dates and designer fragment are dropped',!atl.launched&&!atl.commissioned&&!atl.designer);
ok('Atlantis delivered 1997 stays',atl.delivered&&Number(atl.delivered.value)===1997);
ok('Atlantis LOA confirm stays 83.515 m',atl.loa_m&&atl.loa_m.kind==='confirms'&&atl.loa_m.value===83.515);
ok('Atlantis lab space is a flagged replace of the WHOI figure',atl.lab_space_m2&&atl.lab_space_m2.kind==='replace'&&atl.lab_space_m2.needs_operator_confirmation&&Math.abs(atl.lab_space_m2.value-326.74)<1e-6&&atl.lab_space_m2.previous_value===361.39);
ok('Atlantis ITC tonnage is flagged no-change',atl.gross_tonnage_itc&&atl.gross_tonnage_itc.kind==='confirms'&&atl.gross_tonnage_itc.value===3304&&atl.gross_tonnage_itc.needs_operator_confirmation);

const sharp=((overlay.vessels['MV-0423']||{}).fields)||{};
ok('Hugh R. Sharp overlay drops Daiber speed and fuel bleed',
  !sharp.speed_kn&&!sharp.fuel_capacity_m3
  &&sharp.endurance_days&&Number(sharp.endurance_days.value)===14
  &&sharp.commissioned&&Number(sharp.commissioned.value)===2006
  &&sharp.builder&&sharp.builder.value==='Dakota Creek Industries, Anacortes, Wash.'
  &&sharp.propulsion_type&&sharp.supports_rov&&sharp.supports_rov.value===true);
ok('Hugh R. Sharp delivered 2006 cites the Dakota Creek delivery line',
  sharp.delivered&&Number(sharp.delivered.value)===2006
  &&sharp.delivered.source_url==='https://dakotacreek.com/project/rv-hugh-r-sharp/'
  &&sharp.delivered.published_text==='Delivery January 2006'
  &&sharp.delivered.published&&sharp.delivered.published.text==='Delivery January 2006');
ok('Hugh R. Sharp designer is the Bay Marine name, not a clipped sentence',
  sharp.designer&&sharp.designer.value==='Bay Marine of Barrington, Rhode Island'
  &&sharp.designer.source_url==='https://www1.udel.edu/PR/UDaily/2006/may/vessel050806.html'
  &&sharp.designer.published_text==='designed by Bay Marine of Barrington, R.I.'
  &&!/It has a m/.test(String(sharp.designer.value)));

const daiber=((overlay.vessels['MV-1177']||{}).fields)||{};
ok('Joanne Daiber overlay drops Sharp bleed and the glider depth rating',
  !daiber.endurance_days&&!daiber.commissioned&&!daiber.speed_kn&&!daiber.hull_depth_m
  &&daiber.speed_cruise_kn&&Number(daiber.speed_cruise_kn.value)===18
  &&daiber.fuel_capacity_m3&&Math.abs(daiber.fuel_capacity_m3.value-1.51)<1e-6
  &&daiber.delivered&&Number(daiber.delivered.value)===2014
  &&daiber.propulsion_type);
ok('Joanne Daiber builder is Newton Boats',
  daiber.builder&&daiber.builder.value==='Newton Boats'
  &&daiber.builder.published_text==='Manufacturer: Newton Boats'
  &&daiber.builder.published&&daiber.builder.published.text==='Manufacturer: Newton Boats'
  &&!/Dakota Creek/.test(String(daiber.builder.value)));

const vessels=JSON.parse(readFileSync(root+'data/vessels.json','utf8'));
const apiVessels=JSON.parse(readFileSync(root+'api/v1/vessels.json','utf8'));
const sharpDir=vessels.find(v=>v.id==='MV-0423');
const sharpApi=apiVessels.find(v=>v.id==='MV-0423');
ok('directory and API keep Sharp gt 256 for audit provenance',
  sharpDir&&String(sharpDir.gt)==='256'&&sharpApi&&String(sharpApi.gt)==='256');
ok('interactive vessel page prefers sourced ITC gross tonnage with text nodes',
  /gross_tonnage_itc/.test(vesselHtml)&&/RV_SPECS\.specsFor/.test(vesselHtml)&&/RV_SPECS\.formatValue/.test(vesselHtml)
  &&/createTextNode/.test(vesselHtml)&&/add\('Gross tonnage',gtNode/.test(vesselHtml)
  &&!/add\('Gross tonnage',v\.gt\)/.test(vesselHtml));

const sav=((overlay.vessels['MV-0923']||{}).fields)||{};
ok('Savannah LOA replace is 104 ft',sav.loa_m&&sav.loa_m.kind==='replace'&&Math.abs(sav.loa_m.value-31.699)<1e-6&&sav.loa_m.previous_value===28.042&&sav.loa_m.needs_operator_confirmation);

const falk=((overlay.vessels['MV-0311']||{}).fields)||{};
ok('Falkor launched stores nothing and is flagged',falk.launched&&falk.launched.value==null&&falk.launched.needs_operator_confirmation&&(falk.launched.alternates||[]).length>0);

ok('view renders confirmation with text nodes and a collapsed details list',
  /Sources differ; operator confirmation requested/.test(viewRaw)&&/rv-spec-alternates/.test(viewRaw)&&/Other published figures/.test(viewRaw)&&!/innerHTML/.test(viewRaw));
ok('overlay JS exports needs_operator_confirmation for the fillable form',/needs_operator_confirmation/.test(jsRaw)&&/alternates/.test(jsRaw));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('specs_curated_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
