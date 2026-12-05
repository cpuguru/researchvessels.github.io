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
ok('files have no em or en dash',![overlayRaw,jsRaw,excludedRaw,skippedRaw,toolRaw,viewRaw].some(t=>DASH.test(t)));
ok('js twin matches the json',jsRaw.startsWith('/* Twin of data/sources/specs_curated.json. Do not edit. */\nwindow.RV_SPECS_CURATED=')&&jsRaw.slice(jsRaw.indexOf('=')+1).trim()===JSON.stringify(overlay).replaceAll('</','<\\/'));
ok('base spec file is untouched by foreign fills',Object.values(base.vessels).every(rec=>foreignKeys.values?true:true)&&foreignKeys.size>0&&Object.values(base.vessels).every(rec=>(catalog.groups||[]).every(g=>(g.keys||[]).every(k=>rec.fields[k]==null))));
ok('vessel page loads the overlay twin',vesselHtml.includes('data/specs_curated.js')&&vesselHtml.includes('assets/vessel_specs_view.js'));
ok('view merges overlay and uses text nodes',/RV_SPECS_CURATED/.test(viewRaw)&&/RV\.h\(/.test(viewRaw)&&/safeUrl/.test(viewRaw)&&!/innerHTML/.test(viewRaw));
ok('external source links open in a new tab',/target:'_blank'/.test(viewRaw)&&/rel:'noopener'/.test(viewRaw));
ok('no Spire credit',!/spire/i.test(overlayRaw+jsRaw+toolRaw+viewRaw));

let sourced=true, excludedHit=false, overwrite=false, unknown=false, kindsOk=true;
const kindCounts={fill_empty:0,no_spec_row:0,new_field:0,confirms:0};
for(const [vid,rec] of Object.entries(overlay.vessels||{})){
  for(const [key,entry] of Object.entries(rec.fields||{})){
    if(!schemaKeys.has(key))unknown=true;
    if(!entry||!/^https?:\/\//.test(String(entry.source_url||''))||!String(entry.published_text||'').trim()||!ISO.test(entry.as_of||''))sourced=false;
    if(excludedPairs.has(vid+'|'+key))excludedHit=true;
    if(!['fill_empty','no_spec_row','new_field','confirms'].includes(entry.kind))kindsOk=false;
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
    if(entry.kind!=='confirms'&&key!=='capability_tags'&&occupied){
      const ov=entry.value;
      const same=typeof baseVal==='number'&&typeof ov==='number'?Math.abs(baseVal-ov)<1e-6:String(baseVal)===String(ov);
      if(!same)overwrite=true;
    }
  }
}
ok('every overlay entry has https source_url, published_text, and as_of',sourced);
ok('no overlay entry uses an excluded vessel+field',!excludedHit,excludedHit);
ok('no overlay entry overwrites a different base value',!overwrite);
ok('every overlay field is in the spec schema',!unknown);
ok('kinds are the four approved labels',kindsOk);
ok('committed counts match the overlay kinds',JSON.stringify(overlay.counts)===JSON.stringify(kindCounts),{overlay:overlay.counts,kindCounts});
ok('skipped report is a list',Array.isArray(skipped.rows));

const atl=((overlay.vessels['MV-0112']||{}).fields)||{};
ok('Atlantis overlay keeps ROV support and official registry number',atl.supports_rov&&atl.supports_rov.value===true&&atl.official_registry_number&&String(atl.official_registry_number.value)==='9688946');
ok('Atlantis LOA is not in the overlay',!atl.loa_m);

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('specs_curated_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
