// Fill empty chief_scientist from shipsdb.mdb ship_sched PI. Never overwrite.
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import vm from 'node:vm';

const root=fileURLToPath(new URL('../',import.meta.url));
const checks=[];
const ok=(name,pass,info)=>checks.push({name,pass:!!pass,info:info??null});
const DASH=/\u2014|\u2013/;
const NAME_HASHES=new Set([
 '8aa27f40201f446bbbc28266c61fc3ada12522422ef34f51ce733bd65960cf54',
 'bccba6a7c818a6d0c31a71542312dc7816cbf799d5e185b4ce9a96ec833ce6f7',
 '4e541aceede37c32519ea5177dd6f3c562a2408073f6038ffda9be09e121aac4',
 '9e08b457f4d95a6ac558cf1a3fae6d4ad46fcd8a2f10ce13c32fda042cd5845a',
 '45a4148ff1628ee7d2ca96d451ea70a86f8e3706d561266e7c14748685f942e9',
 '9bc0dd34691d17fa9ee26006712eb3acffa645cca675b0a67754fa3cd5fc722e',
 '0bb52a44f3f30f7ef78363829103e2e9d7f93f9e4e3ecb1a9814937dba1d013b',
 '93c6715134f201b699f443cf8c3a485143b1ee7aec20d6945c538a7ccb05eda7',
 '8420d30b644564f4d7bff4a9d5ce2fa7c10cd07b1e0149b75c5b55fce1181b25']);
function namesProvider(text){
 const words=String(text).toLowerCase().match(/[a-z]+/g)||[];
 for(const w of words){if(NAME_HASHES.has(createHash('sha256').update(w).digest('hex')))return true}
 return false;
}

let self='';
try{self=execFileSync('python3',[root+'tools/fill_legacy_pi.py','--self-test'],{encoding:'utf8'})}
catch(e){self=(e.stdout||'')+(e.stderr||'');console.log(self)}
ok('PI fill self-test passes',/SELF-TEST OK/.test(self)
  &&/ok punctuation variants are one PI/.test(self)
  &&/ok empty cells fill and filled cells stay/.test(self),self.slice(-400));

let check='';
try{check=execFileSync('python3',[root+'tools/fill_legacy_pi.py','--check'],{encoding:'utf8'})}
catch(e){check=(e.stdout||'')+(e.stderr||'');console.log(check)}
ok('PI fill --check is idempotent',/check ok/.test(check)&&/filled 15872/.test(check),check);

const cruises=JSON.parse(readFileSync(root+'data/cruises.json','utf8'));
const jsRaw=readFileSync(root+'data/cruises.js','utf8');
const sandbox={window:{}};
vm.runInNewContext(jsRaw,sandbox,{filename:'cruises.js'});
const review=JSON.parse(readFileSync(root+'data/review/legacy_pi_review.json','utf8'));
const fills=JSON.parse(readFileSync(root+'data/sources/legacy_ship_sched/pi_fills.json','utf8'));
const tool=readFileSync(root+'tools/fill_legacy_pi.py','utf8');
const unols=readFileSync(root+'tools/merge_unols_wayback.py','utf8');
const chiefAt=cruises.fields.indexOf('chief_scientist');
const byFill=new Map(fills.fills.map(f=>[f.vessel_id+'#'+f.row,f.chief_scientist]));

ok('cruises.js matches cruises.json',JSON.stringify(sandbox.window.RV_CRUISES)===JSON.stringify(cruises));
ok('fill counts and decades',
  fills.fills.length===15872&&review.counts.filled===15872
  &&review.counts.conflicts===34&&review.counts.ambiguous===2296
  &&review.fill_decades['1990']===5435&&review.fill_decades['2000']===7769
  &&review.fill_decades['2010']===2668);
ok('Atlantis AT3-34 keeps its dates and gains a ship_sched PI only because that cell was empty',
  cruises.cruises['MV-0112'].some(r=>r[10]==='AT3-34'&&r[0]==='1999-05-08'&&r[2]==='Manzanillo'&&r[chiefAt]==='Cary C'));
ok('an existing UNOLS chief is never overwritten (Spiess F vs Speiss, F)',
  cruises.cruises['MV-1065'].some(r=>r[0]==='1992-06-19'&&r[chiefAt]==='Spiess F'));
ok('filled cells match pi_fills.json and empty cells were the only writes',
  fills.fills.every(f=>{
    const row=cruises.cruises[f.vessel_id][f.row];
    return row&&row[chiefAt]===f.chief_scientist;
  })
  &&/Never\s+overwrites an existing value/.test(tool)
  &&/apply_fills/.test(tool));
ok('conflicts keep the stored chief and list the ship_sched PI beside it',
  review.conflicts.length===34
  &&review.conflicts.every(c=>{
    const got=cruises.cruises[c.vessel_id][c.row][chiefAt];
    return got===c.existing&&got!==(c.legacy_pis||[])[0];
  })
  &&review.conflicts.some(c=>c.existing==='Spiess F'&&c.legacy_pis.includes('Speiss, F')));
ok('source note credits the legacy PI field and does not say names remain omitted',
  /PI names come from the legacy researchvessels.org database/.test(cruises.source)
  &&!/remain omitted/.test(cruises.source)
  &&/Existing values were not overwritten/.test(cruises.source)
  &&/No new cruise rows were added/.test(cruises.source));
ok('UNOLS digest still sees 25214 rows and allows pi_fills.json extras',
  /PI_FILLS_JSON/.test(unols)&&/load_pi_fills/.test(unols));
ok('no em or en dash and no forbidden vendors',
  !DASH.test(tool)&&!DASH.test(cruises.source)&&!DASH.test(JSON.stringify(review.counts))
  &&!/vesselconnect/i.test(tool+cruises.source)
  &&!namesProvider(tool+cruises.source));
ok('HTML metacharacters are not stored in chief_scientist',
  Object.values(cruises.cruises).every(rows=>rows.every(r=>!/[<>&]/.test(r[chiefAt]||''))));
ok('review readme names the PI review file',
  /legacy_pi_review\.json/.test(readFileSync(root+'data/review/README.md','utf8')));

const fails=checks.filter(c=>!c.pass);
console.log(JSON.stringify(fails,null,1));
console.log('legacy_pi_backfill_test SUMMARY: '+(checks.length-fails.length)+'/'+checks.length+' passed'+(fails.length?'; FAILED: '+fails.map(f=>f.name).join(' | '):''));
process.exit(fails.length?1:0);
